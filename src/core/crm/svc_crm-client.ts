import {
  collection,
  documentId,
  limit as firestoreLimit,
  onSnapshot,
  orderBy,
  query,
  QueryConstraint,
  where,
} from "firebase/firestore";
import { auth, db } from "../../lib/firebase";
import { normalizeCrmDocument } from "./svc_crm-normalizer";
import {
  clientDataHub,
  isClientDataHubEnabled,
  type DataHubPageOptions,
  type DataHubPageResult,
  type DataHubSlicePageMeta,
} from "./svc_client-data-hub";
import { getWorkspaceSubdomainHeaders } from "../tenancy/svc_workspace-subdomain";

const TS_KEYS = new Set(["createdAt", "updatedAt", "lastMovedAt", "deletedAt", "created_at", "updated_at"]);

let activeCrmTenantId: string | null = null;
let activeCrmPreviewMode = false;

const COLLECTION_SEARCH_CACHE_TTL_MS = 30_000;
const collectionSearchCache = new Map<string, { items: any[]; cachedAt: number }>();
const collectionSearchInflight = new Map<string, Promise<any[]>>();

/**
 * Publishes the verified active tenantId (and whether Super Admin preview mode is active)
 * so real-time Cloud Firestore `onSnapshot` listeners attach directly to `/tenants/{tenantId}/{col}`
 * via the ref-counted Centralized Client Data Hub with zero 4-second polling storms.
 */
export function getActiveCrmTenantId(): string | null {
  return activeCrmTenantId;
}

export function setActiveCrmTenantContext(tenantId: string | null, isPreviewMode = false): void {
  const changed = activeCrmTenantId !== tenantId || activeCrmPreviewMode !== isPreviewMode;
  activeCrmTenantId = tenantId;
  activeCrmPreviewMode = isPreviewMode;
  if (changed) {
    collectionSearchCache.clear();
    collectionSearchInflight.clear();
  }
  clientDataHub.setContext({
    tenantId,
    uid: auth.currentUser?.uid || null,
    isPreviewMode,
  });
  if (changed && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("brokr:crm-tenant-context-ready", { detail: { tenantId, isPreviewMode } }));
  }
}

/**
 * Hydrates ISO string / number / Firestore-like timestamp values into objects
 * compatible with Date, .toDate(), .toMillis(), and JSON serialization.
 */
export function hydrateTimestampValue(val: any): any {
  if (val === null || val === undefined) return val;
  if (typeof val === "object" && typeof val.toDate === "function" && typeof val.toMillis === "function") {
    return val;
  }

  let ms: number | null = null;
  if (typeof val === "string") {
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) ms = parsed;
  } else if (typeof val === "number") {
    ms = val;
  } else if (typeof val === "object" && typeof val.seconds === "number") {
    ms = val.seconds * 1000 + Math.floor((val.nanoseconds || 0) / 1e6);
  }

  if (ms === null || Number.isNaN(ms)) return val;
  const dateObj = new Date(ms);
  const iso = dateObj.toISOString();

  return {
    seconds: Math.floor(ms / 1000),
    nanoseconds: (ms % 1000) * 1e6,
    toDate: () => new Date(ms!),
    toMillis: () => ms!,
    toISOString: () => iso,
    toJSON: () => iso,
    toString: () => iso,
    valueOf: () => ms!,
  };
}

export function hydrateEntityTimestamps<T extends Record<string, any>>(record: T): T {
  if (!record || typeof record !== "object") return record;
  const copy: Record<string, any> = { ...record };
  for (const key of TS_KEYS) {
    if (copy[key] !== undefined && copy[key] !== null) {
      copy[key] = hydrateTimestampValue(copy[key]);
    }
  }
  return copy as T;
}

const CRM_UPDATE_EVENT = "brokr:crm-collection-updated";

export function emitCrmCollectionUpdated(collectionName: string): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CRM_UPDATE_EVENT, { detail: { collectionName } }));
  }
}

function collectEntityAliasIds(record: Record<string, any> | null | undefined, fallbackId?: string): string[] {
  return Array.from(
    new Set(
      [
        fallbackId,
        record?.id,
        record?.propertyId,
        record?.sourcePropertyId,
        record?.contactId,
        record?.clientId,
        record?.staffId,
        record?.personalId,
        record?.activityId,
        record?.tourId,
        record?.documentId,
      ]
        .map((v) => String(v || "").trim())
        .filter(Boolean)
    )
  );
}

async function buildAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...getWorkspaceSubdomainHeaders(),
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    const idToken = await currentUser.getIdToken();
    headers.Authorization = `Bearer ${idToken}`;
  }
  if (typeof localStorage !== "undefined") {
    const previewToken = localStorage.getItem("brokr_preview_token");
    if (previewToken) {
      headers["x-preview-token"] = previewToken;
    }
  }
  return headers;
}

function extractHtmlTitleSnippet(rawText: string): string {
  const match = rawText.match(/<title[^>]*>([^<]{1,100})<\/title>/i);
  return match ? match[1].replace(/\s+/g, " ").trim() : "";
}

function formatNonJsonCrmError(status: number, rawText: string, fallbackLabel: string): string {
  const title = extractHtmlTitleSnippet(rawText);
  if (status === 413 || /413|too large/i.test(title)) {
    return `${fallbackLabel}: datele trimise depășesc dimensiunea maximă permisă (HTTP 413).`;
  }
  if (status === 502 || status === 503 || status === 504) {
    return `${fallbackLabel}: serverul se reîncarcă momentan (HTTP ${status}${title ? ` — ${title}` : ""}). Reîncercați în câteva secunde.`;
  }
  if (status === 401 || status === 403) {
    return `${fallbackLabel}: sesiunea a expirat sau accesul este restricționat (HTTP ${status}).`;
  }
  return `${fallbackLabel}: serverul a returnat un răspuns invalid (HTTP ${status || 502}${title ? ` — ${title}` : ""}). Reîncercați.`;
}

async function fetchCrmJsonSafe(
  url: string,
  init: RequestInit,
  options?: {
    fallbackLabel?: string;
    maxAttempts?: number;
    ignoreAuthErrors?: boolean;
    ignoreNotFound?: boolean;
  }
): Promise<{
  res: Response;
  json: any | null;
  ignored?: boolean;
}> {
  const fallbackLabel = options?.fallbackLabel || "Operațiunea CRM a eșuat";
  const maxAttempts = options?.maxAttempts ?? 3;
  let lastRes: Response | null = null;
  let lastRawText = "";

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, init);
    } catch (networkErr: any) {
      if (attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 900 * (attempt + 1)));
        continue;
      }
      throw new Error(
        networkErr?.message || `${fallbackLabel}: eroare de conexiune cu serverul.`
      );
    }

    lastRes = res;

    if (options?.ignoreAuthErrors && (res.status === 401 || res.status === 403)) {
      return { res, json: null, ignored: true };
    }
    if (options?.ignoreNotFound && res.status === 404) {
      return { res, json: null, ignored: true };
    }

    const rawText = await res.text().catch(() => "");
    lastRawText = rawText;
    const trimmed = rawText.trim();
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const looksLikeHtml =
      contentType.includes("text/html") ||
      trimmed.startsWith("<!") ||
      trimmed.startsWith("<html") ||
      trimmed.startsWith("<HTML");

    if (!looksLikeHtml && trimmed.length > 0) {
      try {
        const parsed = JSON.parse(trimmed);
        return { res, json: parsed };
      } catch {
        // Fall through to retry / clean error below
      }
    }

    const isTransientProxyBlip =
      res.status === 502 ||
      res.status === 503 ||
      res.status === 504 ||
      res.status === 500 ||
      (looksLikeHtml && res.status !== 400 && res.status !== 401 && res.status !== 403 && res.status !== 404 && res.status !== 413);

    if (attempt < maxAttempts - 1 && isTransientProxyBlip) {
      await new Promise((resolve) => setTimeout(resolve, 900 * (attempt + 1)));
      continue;
    }

    throw new Error(formatNonJsonCrmError(res.status, rawText, fallbackLabel));
  }

  throw new Error(formatNonJsonCrmError(lastRes?.status || 502, lastRawText, fallbackLabel));
}

function sortCrmItems<T extends Record<string, any>>(items: T[], collectionName: string): T[] {
  return [...items].sort((a, b) => {
    if (collectionName === "activities" || collectionName === "viewings") {
      return String(a.date || "").localeCompare(String(b.date || ""));
    }
    const getMs = (v: any) => {
      if (!v) return 0;
      if (typeof v.toMillis === "function") return v.toMillis();
      if (typeof v === "number") return v;
      const parsed = Date.parse(String(v));
      return Number.isNaN(parsed) ? 0 : parsed;
    };
    return getMs(b.updatedAt || b.createdAt) - getMs(a.updatedAt || a.createdAt);
  });
}

export const crmApiClient = {
  async list<T = Record<string, any>>(
    collectionName: string,
    queryOpts?: {
      propertyId?: string;
      status?: string;
      onlyMine?: boolean;
      entityKind?: "lead" | "property" | "cerere";
      transactionType?: "Închiriere" | "Vânzare";
      excludeDeleted?: boolean;
      limit?: number;
    }
  ): Promise<T[]> {
    if (collectionName === "users") {
      const headers = await buildAuthHeaders();
      const { res, json, ignored } = await fetchCrmJsonSafe(
        "/api/tenant/members",
        { headers, cache: "no-store" },
        { fallbackLabel: "Eroare citire membri", ignoreAuthErrors: true, maxAttempts: 2 }
      );
      if (ignored || !res.ok || !json?.success) return [];
      return Array.isArray(json.data) ? (json.data as T[]) : [];
    }

    const params = new URLSearchParams();
    if (queryOpts?.propertyId) params.set("propertyId", queryOpts.propertyId);
    if (queryOpts?.status) params.set("status", queryOpts.status);
    if (queryOpts?.onlyMine) params.set("onlyMine", "true");
    if (queryOpts?.entityKind) params.set("entityKind", queryOpts.entityKind);
    if (queryOpts?.transactionType) params.set("transactionType", queryOpts.transactionType);
    if (queryOpts?.excludeDeleted) params.set("excludeDeleted", "true");
    if (queryOpts?.limit) params.set("limit", String(queryOpts.limit));
    const qs = params.toString();
    const url = `/api/crm/${encodeURIComponent(collectionName)}${qs ? `?${qs}` : ""}`;

    const headers = await buildAuthHeaders();
    const { res, json, ignored } = await fetchCrmJsonSafe(
      url,
      { headers, cache: "no-store" },
      { fallbackLabel: `Eroare citire ${collectionName}`, ignoreAuthErrors: true, maxAttempts: 2 }
    );
    if (ignored) {
      return [];
    }
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || `Eroare citire ${collectionName}`);
    }
    return (Array.isArray(json.data) ? json.data : []).map((item: any) =>
      hydrateEntityTimestamps(item)
    );
  },

  async listPage<T = Record<string, any>>(
    collectionName: string,
    pageOpts?: DataHubPageOptions
  ): Promise<DataHubPageResult<T>> {
    return clientDataHub.fetchCollectionPage<T>(collectionName, pageOpts, "tenant");
  },

  async searchLeads<T = Record<string, any>>(
    queryText: string,
    options?: { limit?: number }
  ): Promise<T[]> {
    const trimmed = String(queryText || "").trim();
    if (trimmed.length < 2 || !auth.currentUser) return [];
    const safeLimit = Math.min(40, Math.max(1, options?.limit ?? 20));

    const apiSearchFallback = async (q: string, lim: number): Promise<T[]> => {
      const headers = await buildAuthHeaders();
      const params = new URLSearchParams();
      params.set("search", q);
      params.set("limit", String(lim));
      const { res, json, ignored } = await fetchCrmJsonSafe(
        `/api/crm/leads?${params.toString()}`,
        { headers },
        { fallbackLabel: "Eroare căutare lead-uri", ignoreAuthErrors: true, maxAttempts: 2 }
      );
      if (ignored || !res.ok || !json?.success) return [];
      return (Array.isArray(json.data) ? json.data : []).map((item: any) =>
        hydrateEntityTimestamps(item)
      ) as T[];
    };

    if (isClientDataHubEnabled()) {
      return clientDataHub.searchTenantLeads<T>(trimmed, {
        limit: safeLimit,
        apiSearchFallback,
      });
    }

    return apiSearchFallback(trimmed, safeLimit);
  },

  async searchCollection<T = Record<string, any>>(
    collectionName: string,
    queryText: string,
    options?: { limit?: number }
  ): Promise<T[]> {
    const trimmed = String(queryText || "").trim();
    if (trimmed.length < 2 || !auth.currentUser) return [];
    const safeLimit = Math.min(30, Math.max(1, options?.limit ?? 15));
    const tenantId = getActiveCrmTenantId() || "default";
    const cacheKey = `${tenantId}:${collectionName}:${trimmed.toLowerCase()}:${safeLimit}`;
    const now = Date.now();
    const cached = collectionSearchCache.get(cacheKey);
    if (cached && now - cached.cachedAt < COLLECTION_SEARCH_CACHE_TTL_MS) {
      return cached.items as T[];
    }
    const existingInflight = collectionSearchInflight.get(cacheKey);
    if (existingInflight) {
      return existingInflight as Promise<T[]>;
    }

    const reqPromise = (async () => {
      try {
        const headers = await buildAuthHeaders();
        const params = new URLSearchParams();
        params.set("search", trimmed);
        params.set("limit", String(safeLimit));
        const { res, json, ignored } = await fetchCrmJsonSafe(
          `/api/crm/${encodeURIComponent(collectionName)}?${params.toString()}`,
          { headers },
          {
            fallbackLabel: `Eroare căutare ${collectionName}`,
            ignoreAuthErrors: true,
            maxAttempts: 2,
          }
        );
        if (ignored || !res.ok || !json?.success) return [];
        const hydrated = (Array.isArray(json.data) ? json.data : []).map((item: any) =>
          hydrateEntityTimestamps(item)
        ) as T[];
        if (collectionSearchCache.size >= 100) {
          const oldest = collectionSearchCache.keys().next().value;
          if (oldest) collectionSearchCache.delete(oldest);
        }
        collectionSearchCache.set(cacheKey, { items: hydrated, cachedAt: Date.now() });
        return hydrated;
      } catch {
        return [];
      } finally {
        collectionSearchInflight.delete(cacheKey);
      }
    })();

    collectionSearchInflight.set(cacheKey, reqPromise);
    return reqPromise;
  },

  async getById<T = Record<string, any>>(collectionName: string, id: string): Promise<T | null> {
    if (!auth.currentUser) return null;
    const fetchDirect = async (): Promise<T | null> => {
      const headers = await buildAuthHeaders();
      const { res, json, ignored } = await fetchCrmJsonSafe(
        `/api/crm/${encodeURIComponent(collectionName)}/${encodeURIComponent(id)}`,
        { headers },
        {
          fallbackLabel: `Eroare citire ${collectionName}`,
          ignoreAuthErrors: true,
          ignoreNotFound: true,
          maxAttempts: 2,
        }
      );
      if (ignored || !res.ok || !json?.success) return null;
      return hydrateEntityTimestamps(json.data) as T;
    };

    if (isClientDataHubEnabled()) {
      return clientDataHub.getDocumentById<T>(collectionName, id, fetchDirect);
    }
    return fetchDirect();
  },

  async create<T = Record<string, any>>(
    collectionName: string,
    payload: Record<string, any>
  ): Promise<T & { id: string }> {
    const headers = await buildAuthHeaders();
    const { res, json } = await fetchCrmJsonSafe(
      `/api/crm/${encodeURIComponent(collectionName)}`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      },
      { fallbackLabel: `Eroare creare în ${collectionName}` }
    );
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || `Eroare creare în ${collectionName}`);
    }
    const hydrated = hydrateEntityTimestamps(json.data) as T & { id: string };
    const extraIds = collectEntityAliasIds(hydrated, hydrated?.id);
    emitCrmCollectionUpdated(collectionName);
    clientDataHub.notifyMutation(collectionName, hydrated?.id, {
      updatedDoc: hydrated,
      extraIds,
    });
    if (collectionName === "activities") {
      emitCrmCollectionUpdated("tours");
      emitCrmCollectionUpdated("viewings");
      clientDataHub.notifyMutation("tours", hydrated?.id ? `tour_${hydrated.id}` : undefined);
      clientDataHub.notifyMutation("viewings", hydrated?.id ? `view_${hydrated.id}` : undefined);
    } else if (collectionName === "staff") {
      emitCrmCollectionUpdated("personal");
      clientDataHub.notifyMutation("personal", hydrated?.id, {
        updatedDoc: hydrated,
        extraIds,
      });
    } else if (collectionName === "personal") {
      emitCrmCollectionUpdated("staff");
      clientDataHub.notifyMutation("staff", hydrated?.id, {
        updatedDoc: hydrated,
        extraIds,
      });
    }
    return hydrated;
  },

  async update<T = Record<string, any>>(
    collectionName: string,
    id: string,
    patch: Record<string, any>
  ): Promise<T> {
    const headers = await buildAuthHeaders();
    const { res, json } = await fetchCrmJsonSafe(
      `/api/crm/${encodeURIComponent(collectionName)}/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify(patch),
      },
      { fallbackLabel: `Eroare actualizare în ${collectionName}` }
    );
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || `Eroare actualizare în ${collectionName}`);
    }
    const hydrated = hydrateEntityTimestamps(json.data) as T & { id?: string };
    const targetId = hydrated?.id || id;
    const extraIds = collectEntityAliasIds(hydrated, id);
    emitCrmCollectionUpdated(collectionName);
    clientDataHub.notifyMutation(collectionName, targetId, {
      updatedDoc: hydrated,
      extraIds,
    });
    if (collectionName === "activities") {
      emitCrmCollectionUpdated("tours");
      emitCrmCollectionUpdated("viewings");
      clientDataHub.notifyMutation("tours", `tour_${targetId}`);
      clientDataHub.notifyMutation("viewings", `view_${targetId}`);
    } else if (collectionName === "viewings" && targetId.startsWith("view_")) {
      const mirroredActId = targetId.slice("view_".length);
      emitCrmCollectionUpdated("activities");
      emitCrmCollectionUpdated("tours");
      clientDataHub.notifyMutation("activities", mirroredActId);
      clientDataHub.notifyMutation("tours", `tour_${mirroredActId}`);
    } else if (collectionName === "staff") {
      emitCrmCollectionUpdated("personal");
      clientDataHub.notifyMutation("personal", targetId, {
        updatedDoc: hydrated,
        extraIds,
      });
    } else if (collectionName === "personal") {
      emitCrmCollectionUpdated("staff");
      clientDataHub.notifyMutation("staff", targetId, {
        updatedDoc: hydrated,
        extraIds,
      });
    }
    return hydrated;
  },

  async remove(collectionName: string, id: string): Promise<void> {
    const headers = await buildAuthHeaders();
    const { res, json } = await fetchCrmJsonSafe(
      `/api/crm/${encodeURIComponent(collectionName)}/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers,
      },
      { fallbackLabel: `Eroare ștergere în ${collectionName}` }
    );
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || `Eroare ștergere în ${collectionName}`);
    }
    emitCrmCollectionUpdated(collectionName);
    clientDataHub.notifyMutation(collectionName, id, { deleted: true });
    if (collectionName === "activities") {
      emitCrmCollectionUpdated("tours");
      emitCrmCollectionUpdated("viewings");
      clientDataHub.notifyMutation("tours", `tour_${id}`, { deleted: true });
      clientDataHub.notifyMutation("viewings", `view_${id}`, { deleted: true });
    } else if (collectionName === "viewings" && id.startsWith("view_")) {
      const mirroredActId = id.slice("view_".length);
      emitCrmCollectionUpdated("activities");
      emitCrmCollectionUpdated("tours");
      clientDataHub.notifyMutation("activities", mirroredActId, { deleted: true });
      clientDataHub.notifyMutation("tours", `tour_${mirroredActId}`, { deleted: true });
    } else if (collectionName === "staff") {
      emitCrmCollectionUpdated("personal");
      clientDataHub.notifyMutation("personal", id, { deleted: true });
    } else if (collectionName === "personal") {
      emitCrmCollectionUpdated("staff");
      clientDataHub.notifyMutation("staff", id, { deleted: true });
    }
  },

  async clearLeads(): Promise<void> {
    const headers = await buildAuthHeaders();
    const { res, json } = await fetchCrmJsonSafe(
      `/api/crm/leads`,
      {
        method: "DELETE",
        headers,
      },
      { fallbackLabel: "Eroare ștergere lead-uri" }
    );
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || "Eroare ștergere lead-uri");
    }
    emitCrmCollectionUpdated("leads");
    clientDataHub.notifyMutation("leads");
  },

  async getNextId(type: string): Promise<string> {
    const headers = await buildAuthHeaders();
    const { res, json } = await fetchCrmJsonSafe(
      `/api/crm/counters/next-id`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ type }),
      },
      { fallbackLabel: `Eroare generare ID ${type}` }
    );
    if (!res.ok || !json?.success || !json?.data?.nextId) {
      throw new Error(json?.error?.message || `Eroare generare ID ${type}`);
    }
    return json.data.nextId;
  },

  async upsertFcmToken(payload: Record<string, any>): Promise<void> {
    const headers = await buildAuthHeaders();
    if (!headers.Authorization) {
      return;
    }

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(`/api/crm/fcm-tokens`, {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
        });
        if (res.ok || res.status === 401 || res.status === 403) {
          return;
        }
        lastErr = new Error(`HTTP ${res.status} while registering FCM token`);
      } catch (err) {
        lastErr = err;
      }
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    }

    if (lastErr) {
      throw lastErr;
    }
  },

  async deleteFcmToken(token: string): Promise<void> {
    const headers = await buildAuthHeaders();
    if (!headers.Authorization) {
      return;
    }
    await fetch(`/api/crm/fcm-tokens/${encodeURIComponent(token)}`, {
      method: "DELETE",
      headers,
    });
  },

  /**
   * High-scale real-time subscription:
   * - Attaches a live Cloud Firestore `onSnapshot` push listener directly on
   *   `/tenants/{tenantId}/{collectionName}` with indexed `where` + bounded `limit`,
   *   eliminating periodic polling storms for agencies with hundreds/thousands of agents.
   * - Falls back cleanly to `/api/crm/...` fetch (on mutation events + 30s gentle sync)
   *   only while tenant membership is bootstrapping or in Super Admin preview mode.
   */
  subscribe<T = Record<string, any>>(
    collectionName: string,
    callback: (items: T[]) => void,
    options?: {
      propertyId?: string;
      onlyMine?: boolean;
      entityKind?: "lead" | "property" | "cerere";
      transactionType?: "Închiriere" | "Vânzare";
      excludeDeleted?: boolean;
      limit?: number;
      transform?: (items: T[]) => T[];
      onPageMeta?: (meta: DataHubSlicePageMeta) => void;
    }
  ): () => void {
    if (isClientDataHubEnabled()) {
      return clientDataHub.subscribeCollection<T>(collectionName, callback, options, "tenant");
    }

    let active = true;
    let inFlight = false;
    let unsubFirestore: (() => void) | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let visibilityHandler: (() => void) | null = null;
    let tenantWaitTimer: ReturnType<typeof setTimeout> | null = null;
    let usingLiveSnapshot = false;
    let fallbackStep = 0;
    let lastFallbackPullAt = 0;
    const FALLBACK_DELAYS_MS = [30_000, 60_000, 120_000, 180_000];
    const QUOTA_BACKOFF_MS = 300_000;

    const deliver = (items: T[]) => {
      if (!active) return;
      callback(options?.transform ? options.transform(items) : items);
    };

    const clearTenantWaitTimer = () => {
      if (tenantWaitTimer) {
        clearTimeout(tenantWaitTimer);
        tenantWaitTimer = null;
      }
    };

    const pullViaApi = async (): Promise<"ok" | "quota" | "error"> => {
      if (!active || inFlight || !auth.currentUser) return "ok";
      inFlight = true;
      lastFallbackPullAt = Date.now();
      try {
        const items = await crmApiClient.list<T>(collectionName, {
          propertyId: options?.propertyId,
          onlyMine: options?.onlyMine,
          entityKind: options?.entityKind,
          transactionType: options?.transactionType,
          excludeDeleted: options?.excludeDeleted,
          limit: options?.limit,
        });
        deliver(items);
        return "ok";
      } catch (err: any) {
        const msg = String(err?.message || "").toLowerCase();
        if (err?.status === 429 || msg.includes("429") || msg.includes("quota")) {
          return "quota";
        }
        console.warn(`[crmApiClient] Sync error for ${collectionName}:`, err);
        return "error";
      } finally {
        inFlight = false;
      }
    };

    const stopFallbackPolling = () => {
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (visibilityHandler && typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", visibilityHandler);
        visibilityHandler = null;
      }
      fallbackStep = 0;
    };

    const scheduleFallbackTick = (overrideDelayMs?: number) => {
      if (!active || usingLiveSnapshot) return;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      const delayMs =
        overrideDelayMs ??
        FALLBACK_DELAYS_MS[Math.min(fallbackStep, FALLBACK_DELAYS_MS.length - 1)];
      fallbackTimer = setTimeout(async () => {
        fallbackTimer = null;
        if (!active || usingLiveSnapshot) return;
        if (typeof document !== "undefined" && document.hidden) {
          scheduleFallbackTick(FALLBACK_DELAYS_MS[FALLBACK_DELAYS_MS.length - 1]);
          return;
        }
        const outcome = await pullViaApi();
        if (outcome === "quota") {
          fallbackStep = FALLBACK_DELAYS_MS.length - 1;
          scheduleFallbackTick(QUOTA_BACKOFF_MS);
        } else {
          fallbackStep = Math.min(fallbackStep + 1, FALLBACK_DELAYS_MS.length - 1);
          scheduleFallbackTick();
        }
      }, delayMs);
    };

    const startFallbackPolling = () => {
      if (fallbackTimer || !active) return;
      if (!visibilityHandler && typeof document !== "undefined") {
        visibilityHandler = () => {
          if (!active || usingLiveSnapshot || document.hidden) return;
          if (Date.now() - lastFallbackPullAt >= 60_000) {
            fallbackStep = 0;
            void pullViaApi().then((outcome) => {
              scheduleFallbackTick(outcome === "quota" ? QUOTA_BACKOFF_MS : undefined);
            });
          }
        };
        document.addEventListener("visibilitychange", visibilityHandler);
      }
      scheduleFallbackTick();
    };

    const detachFirestore = () => {
      const fn = unsubFirestore;
      unsubFirestore = null;
      usingLiveSnapshot = false;
      if (fn) {
        try {
          fn();
        } catch {
          // ignore cleanup errors
        }
      }
    };

    const attachSubscription = () => {
      if (!active) return;
      detachFirestore();
      clearTenantWaitTimer();

      const currentUser = auth.currentUser;
      if (!currentUser) {
        stopFallbackPolling();
        return;
      }

      const tenantId = activeCrmTenantId;
      const canUseDirectSnapshot = Boolean(tenantId) && !activeCrmPreviewMode;

      if (canUseDirectSnapshot && tenantId) {
        try {
          const colRef = collection(db, "tenants", tenantId, collectionName);
          const constraints: QueryConstraint[] = [];
          if (options?.propertyId) {
            constraints.push(where("propertyId", "==", options.propertyId));
          } else if (collectionName === "notifications" && options?.onlyMine) {
            constraints.push(where("userId", "==", currentUser.uid));
          } else if (
            collectionName === "generated_contracts" ||
            collectionName === "contract_templates" ||
            collectionName === "contacts"
          ) {
            constraints.push(orderBy("updatedAt", "desc"));
            constraints.push(orderBy(documentId(), "desc"));
          }
          constraints.push(firestoreLimit(Math.min(2000, Math.max(1, options?.limit ?? 1000))));

          const q = query(colRef, ...constraints);
          usingLiveSnapshot = true;
          stopFallbackPolling();

          unsubFirestore = onSnapshot(
            q,
            (snapshot) => {
              if (!active) return;
              const normalized = snapshot.docs.map((docSnap) => {
                const raw = { id: docSnap.id, ...docSnap.data() };
                const norm = normalizeCrmDocument(raw, collectionName);
                return hydrateEntityTimestamps(norm) as T;
              });
              deliver(sortCrmItems(normalized as any[], collectionName) as unknown as T[]);
            },
            (err) => {
              // Firestore already terminated this rejected listener; clear ref without synchronously re-entering unsub()
              unsubFirestore = null;
              usingLiveSnapshot = false;
              console.warn(`[crmApiClient] Falling back to API sync for ${collectionName}:`, err?.code || err?.message);
              void pullViaApi();
              startFallbackPolling();
            }
          );
          return;
        } catch {
          detachFirestore();
        }
      }

      // While TenantContext is still resolving on initial page load, wait briefly for
      // `brokr:crm-tenant-context-ready` before falling back to API polling so we avoid
      // premature parallel /api/crm/* bursts before tenant membership finishes bootstrapping.
      if (!tenantId && !activeCrmPreviewMode) {
        tenantWaitTimer = setTimeout(() => {
          tenantWaitTimer = null;
          if (!active || usingLiveSnapshot) return;
          void pullViaApi();
          startFallbackPolling();
        }, 1500);
        return;
      }

      // Preview mode or staff legacy merge fallback
      void pullViaApi();
      startFallbackPolling();
    };

    const unsubAuth = auth.onAuthStateChanged((u) => {
      if (!active) return;
      if (u) {
        attachSubscription();
      } else {
        clearTenantWaitTimer();
        detachFirestore();
        stopFallbackPolling();
      }
    });

    const onLocalUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!usingLiveSnapshot && (!detail?.collectionName || detail.collectionName === collectionName)) {
        void pullViaApi();
      }
    };

    const onTenantChange = () => {
      attachSubscription();
    };

    if (typeof window !== "undefined") {
      window.addEventListener(CRM_UPDATE_EVENT, onLocalUpdate);
      window.addEventListener("brokr:tenant-changed", onTenantChange);
      window.addEventListener("brokr:crm-tenant-context-ready", onTenantChange);
    }

    if (auth.currentUser) {
      attachSubscription();
    }

    return () => {
      active = false;
      clearTenantWaitTimer();
      detachFirestore();
      stopFallbackPolling();
      unsubAuth();
      if (typeof window !== "undefined") {
        window.removeEventListener(CRM_UPDATE_EVENT, onLocalUpdate);
        window.removeEventListener("brokr:tenant-changed", onTenantChange);
        window.removeEventListener("brokr:crm-tenant-context-ready", onTenantChange);
      }
    };
  },
};

clientDataHub.configureRuntimeHelpers({
  apiListFallback: (collectionName, opts) => crmApiClient.list(collectionName, opts),
  hydrateRecord: hydrateEntityTimestamps,
});
