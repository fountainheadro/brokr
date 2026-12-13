import { auth } from "../lib/firebase";
import { getActiveCrmTenantId } from "../core/crm/svc_crm-client";
import { apiFetchJson } from "../lib/apiAuth";
import {
  createAgencyNewsInClientFirestore,
  deleteAgencyNewsInClientFirestore,
  hydrateAgentDashboardFromClientFirestore,
  isDashboardCrmDataEmpty,
  markAgencyNewsReadInClientFirestore,
  readAgencyNewsFromClientFirestore,
  readPublishedPlatformNewsFromClientFirestore,
  updateAgencyNewsInClientFirestore,
} from "./dashboardClientHydration";
import type {
  AgencyNewsCategory,
  AgencyNewsItem,
  AgentDashboardPayload,
  PlatformNewsArticle,
  PlatformNewsCategory,
  PlatformNewsStatus,
} from "../core/news/typ_news";

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error?: {
    code?: string;
    message?: string;
  };
}

function unwrapEnvelope<T>(payload: ApiEnvelope<T>, fallbackError: string): T {
  if (!payload || payload.success !== true || payload.data === undefined) {
    throw new Error(payload?.error?.message || fallbackError);
  }
  return payload.data;
}

function buildTenantHeaders(explicitTenantId?: string): Record<string, string> {
  const tenantId = (explicitTenantId || getActiveCrmTenantId() || "").trim();
  return tenantId ? { "x-tenant-id": tenantId } : {};
}

export class NewsArticleFetchError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const dashboardService = {
  async fetchAgentDashboard(options: {
    tenantId?: string;
    signal?: AbortSignal;
  } = {}): Promise<AgentDashboardPayload> {
    const resolvedTenantId = (options.tenantId || getActiveCrmTenantId() || "").trim();
    let serverPayload: AgentDashboardPayload | null = null;
    let serverError: unknown = null;

    try {
      const res = await apiFetchJson<ApiEnvelope<AgentDashboardPayload>>(
        "/api/tenant/dashboard/agent",
        {
          method: "GET",
          headers: buildTenantHeaders(resolvedTenantId),
          signal: options.signal,
        }
      );
      serverPayload = unwrapEnvelope(res, "Nu am putut încărca datele pentru Dashboard.");
    } catch (err: any) {
      if (err?.name === "AbortError" || options.signal?.aborted) {
        throw err;
      }
      serverError = err;
    }

    if (options.signal?.aborted) {
      const abortErr = new Error("Aborted");
      abortErr.name = "AbortError";
      throw abortErr;
    }

    if ((!serverPayload || isDashboardCrmDataEmpty(serverPayload)) && resolvedTenantId) {
      const hydrated = await hydrateAgentDashboardFromClientFirestore({
        tenantId: resolvedTenantId,
        basePayload: serverPayload,
      }).catch(() => null);

      if (options.signal?.aborted) {
        const abortErr = new Error("Aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      }

      if (
        hydrated &&
        (!serverPayload ||
          !isDashboardCrmDataEmpty(hydrated) ||
          hydrated.agencyNews.length > 0 ||
          hydrated.platformNews.length > 0)
      ) {
        return hydrated;
      }
    }

    if (serverPayload && resolvedTenantId) {
      const needsAgencyNews = serverPayload.agencyNews.length === 0;
      const needsPlatformNews = serverPayload.platformNews.length === 0;
      if (needsAgencyNews || needsPlatformNews) {
        const [clientAgencyNews, clientPlatformNews] = await Promise.all([
          needsAgencyNews
            ? readAgencyNewsFromClientFirestore(resolvedTenantId, 20).catch(() => [])
            : Promise.resolve(serverPayload.agencyNews),
          needsPlatformNews
            ? readPublishedPlatformNewsFromClientFirestore(3).catch(() => [])
            : Promise.resolve(serverPayload.platformNews),
        ]);

        if (options.signal?.aborted) {
          const abortErr = new Error("Aborted");
          abortErr.name = "AbortError";
          throw abortErr;
        }

        return {
          ...serverPayload,
          agencyNews:
            serverPayload.agencyNews.length > 0 ? serverPayload.agencyNews : clientAgencyNews,
          platformNews:
            serverPayload.platformNews.length > 0 ? serverPayload.platformNews : clientPlatformNews,
        };
      }
      return serverPayload;
    }

    if (serverPayload) {
      return serverPayload;
    }
    throw serverError instanceof Error
      ? serverError
      : new Error("Nu am putut încărca datele pentru Dashboard.");
  },

  // -------------------------------------------------------------------------
  // Agency News (Tenant-scoped, with authenticated Client Firestore fallback)
  // -------------------------------------------------------------------------
  async createAgencyNews(
    input: {
      title: string;
      content: string;
      category: AgencyNewsCategory;
      pinned?: boolean;
    },
    tenantId?: string
  ): Promise<AgencyNewsItem> {
    const resolvedTenantId = (tenantId || getActiveCrmTenantId() || "").trim();
    try {
      const res = await apiFetchJson<ApiEnvelope<AgencyNewsItem>>("/api/tenant/agency-news", {
        method: "POST",
        headers: buildTenantHeaders(resolvedTenantId),
        body: input,
      });
      return unwrapEnvelope(res, "Nu am putut publica știrea agenției.");
    } catch (serverErr) {
      if (resolvedTenantId && auth.currentUser) {
        return createAgencyNewsInClientFirestore(resolvedTenantId, input);
      }
      throw serverErr;
    }
  },

  async updateAgencyNews(
    newsId: string,
    input: Partial<{
      title: string;
      content: string;
      category: AgencyNewsCategory;
      pinned: boolean;
    }>,
    tenantId?: string
  ): Promise<AgencyNewsItem> {
    const resolvedTenantId = (tenantId || getActiveCrmTenantId() || "").trim();
    try {
      const res = await apiFetchJson<ApiEnvelope<AgencyNewsItem>>(
        `/api/tenant/agency-news/${encodeURIComponent(newsId)}`,
        {
          method: "PATCH",
          headers: buildTenantHeaders(resolvedTenantId),
          body: input,
        }
      );
      return unwrapEnvelope(res, "Nu am putut actualiza știrea agenției.");
    } catch (serverErr) {
      if (resolvedTenantId && auth.currentUser) {
        return updateAgencyNewsInClientFirestore(resolvedTenantId, newsId, input);
      }
      throw serverErr;
    }
  },

  async deleteAgencyNews(newsId: string, tenantId?: string): Promise<void> {
    const resolvedTenantId = (tenantId || getActiveCrmTenantId() || "").trim();
    try {
      const res = await apiFetchJson<ApiEnvelope<{ deleted: boolean }>>(
        `/api/tenant/agency-news/${encodeURIComponent(newsId)}`,
        {
          method: "DELETE",
          headers: buildTenantHeaders(resolvedTenantId),
        }
      );
      unwrapEnvelope(res, "Nu am putut șterge știrea agenției.");
    } catch (serverErr) {
      if (resolvedTenantId && auth.currentUser) {
        await deleteAgencyNewsInClientFirestore(resolvedTenantId, newsId);
        return;
      }
      throw serverErr;
    }
  },

  async markAgencyNewsRead(newsId: string, tenantId?: string): Promise<void> {
    const resolvedTenantId = (tenantId || getActiveCrmTenantId() || "").trim();
    try {
      const res = await apiFetchJson<ApiEnvelope<{ isRead: boolean }>>(
        `/api/tenant/agency-news/${encodeURIComponent(newsId)}/read`,
        {
          method: "POST",
          headers: buildTenantHeaders(resolvedTenantId),
        }
      );
      unwrapEnvelope(res, "Nu am putut confirma citirea anunțului.");
    } catch (serverErr) {
      if (resolvedTenantId && auth.currentUser) {
        await markAgencyNewsReadInClientFirestore(resolvedTenantId, newsId);
        return;
      }
      throw serverErr;
    }
  },

  // -------------------------------------------------------------------------
  // Platform News (Public & Authenticated reader)
  // -------------------------------------------------------------------------
  async fetchPlatformNewsArticle(newsId: string): Promise<PlatformNewsArticle> {
    const headers: Record<string, string> = {};
    try {
      const token = await auth.currentUser?.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    } catch {
      // Unauthenticated visitor reading a public article
    }

    const res = await fetch(`/api/news/platform/${encodeURIComponent(newsId)}`, {
      method: "GET",
      headers,
    });

    const body = (await res.json().catch(() => ({}))) as ApiEnvelope<PlatformNewsArticle>;
    if (!res.ok || !body?.success || !body?.data) {
      throw new NewsArticleFetchError(
        body?.error?.message || "Articolul nu a putut fi încărcat.",
        res.status,
        body?.error?.code || (res.status === 401 ? "UNAUTHORIZED" : "NOT_FOUND")
      );
    }
    return body.data;
  },

  // -------------------------------------------------------------------------
  // Platform News (Super Admin CRUD)
  // -------------------------------------------------------------------------
  async listPlatformNewsAdmin(): Promise<PlatformNewsArticle[]> {
    const res = await apiFetchJson<ApiEnvelope<PlatformNewsArticle[]>>("/api/platform/news", {
      method: "GET",
    });
    return unwrapEnvelope(res, "Nu am putut încărca lista de știri platformă.");
  },

  async createPlatformNewsAdmin(input: {
    title: string;
    summary: string;
    content: string;
    category: PlatformNewsCategory;
    status: PlatformNewsStatus;
    isPublic: boolean;
  }): Promise<PlatformNewsArticle> {
    const res = await apiFetchJson<ApiEnvelope<PlatformNewsArticle>>("/api/platform/news", {
      method: "POST",
      body: input,
    });
    return unwrapEnvelope(res, "Nu am putut crea știrea platformei.");
  },

  async updatePlatformNewsAdmin(
    newsId: string,
    input: Partial<{
      title: string;
      summary: string;
      content: string;
      category: PlatformNewsCategory;
      status: PlatformNewsStatus;
      isPublic: boolean;
    }>
  ): Promise<PlatformNewsArticle> {
    const res = await apiFetchJson<ApiEnvelope<PlatformNewsArticle>>(
      `/api/platform/news/${encodeURIComponent(newsId)}`,
      {
        method: "PATCH",
        body: input,
      }
    );
    return unwrapEnvelope(res, "Nu am putut actualiza știrea platformei.");
  },

  async deletePlatformNewsAdmin(newsId: string): Promise<void> {
    const res = await apiFetchJson<ApiEnvelope<{ deleted: boolean }>>(
      `/api/platform/news/${encodeURIComponent(newsId)}`,
      {
        method: "DELETE",
      }
    );
    unwrapEnvelope(res, "Nu am putut șterge știrea platformei.");
  },
};
