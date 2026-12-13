import crypto from "crypto";
import fs from "fs";
import path from "path";
import axios from "axios";
import { PersistentStoreService } from "../../src/core/database/svc_persistent-store";
import type {
  AgencyNewsCategory,
  AgencyNewsItem,
  PlatformNewsArticle,
  PlatformNewsCategory,
  PlatformNewsStatus,
} from "../../src/core/news/typ_news";

const PLATFORM_NEWS_COLLECTION = "platform_news";
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export const VALID_PLATFORM_NEWS_CATEGORIES: readonly PlatformNewsCategory[] = [
  "Actualizare",
  "Funcționalitate",
  "Anunț",
  "Mentenanță",
];

export const VALID_AGENCY_NEWS_CATEGORIES: readonly AgencyNewsCategory[] = [
  "Anunț administrativ",
  "Noutăți",
  "Obiective",
  "Comunicare internă",
];

let cachedPublicApiKey: string | null = null;

function getFirebaseWebApiKey(): string | null {
  if (cachedPublicApiKey !== null) return cachedPublicApiKey || null;
  try {
    const cfgPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      if (typeof parsed?.apiKey === "string" && parsed.apiKey.trim()) {
        cachedPublicApiKey = parsed.apiKey.trim();
        return cachedPublicApiKey;
      }
    }
  } catch {
    // ignore
  }
  cachedPublicApiKey = "";
  return null;
}

function normalizePlatformNewsDoc(id: string, raw: Record<string, any>): PlatformNewsArticle {
  const category = VALID_PLATFORM_NEWS_CATEGORIES.includes(raw.category)
    ? (raw.category as PlatformNewsCategory)
    : "Anunț";
  const status: PlatformNewsStatus = raw.status === "published" ? "published" : "draft";
  const now = new Date().toISOString();
  return {
    id: String(raw.id || id),
    title: String(raw.title || "").trim(),
    summary: String(raw.summary || "").trim(),
    content: String(raw.content || "").trim(),
    category,
    status,
    isPublic: Boolean(raw.isPublic),
    publishedAt: typeof raw.publishedAt === "string" && raw.publishedAt ? raw.publishedAt : null,
    authorUid: String(raw.authorUid || ""),
    authorName: String(raw.authorName || "Echipa brokr"),
    createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : now,
  };
}

function normalizeAgencyNewsDoc(
  id: string,
  tenantId: string,
  raw: Record<string, any>
): AgencyNewsItem {
  const category = VALID_AGENCY_NEWS_CATEGORIES.includes(raw.category)
    ? (raw.category as AgencyNewsCategory)
    : "Anunț administrativ";
  const now = new Date().toISOString();
  return {
    id: String(raw.id || id),
    tenantId: String(raw.tenantId || tenantId),
    title: String(raw.title || "").trim(),
    content: String(raw.content || "").trim(),
    category,
    pinned: Boolean(raw.pinned),
    authorUid: String(raw.authorUid || ""),
    authorName: String(raw.authorName || "Administrație agenție"),
    authorRole: String(raw.authorRole || "administrator"),
    createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : now,
  };
}

function sortPlatformNews(items: PlatformNewsArticle[]): PlatformNewsArticle[] {
  return [...items].sort((a, b) => {
    const aMs = Date.parse(a.publishedAt || a.createdAt || "") || 0;
    const bMs = Date.parse(b.publishedAt || b.createdAt || "") || 0;
    return bMs - aMs;
  });
}

function sortAgencyNews(items: AgencyNewsItem[]): AgencyNewsItem[] {
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const aMs = Date.parse(a.createdAt || "") || 0;
    const bMs = Date.parse(b.createdAt || "") || 0;
    return bMs - aMs;
  });
}

/**
 * Unauthenticated Firestore REST GET for publicly visible platform news articles
 * (authorized by firestore.rules when status == 'published' && isPublic == true).
 */
async function fetchPublicPlatformNewsDocDirect(
  newsId: string
): Promise<PlatformNewsArticle | null> {
  if (!SAFE_ID_REGEX.test(newsId)) return null;
  const { projectId, databaseId } = PersistentStoreService.getFirebaseTarget();
  const apiKey = getFirebaseWebApiKey();
  const query = apiKey ? `?key=${encodeURIComponent(apiKey)}` : "";
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${PLATFORM_NEWS_COLLECTION}/${encodeURIComponent(newsId)}${query}`;
  try {
    const res = await axios.get(url, { timeout: 6000 });
    if (!res.data) return null;
    const decoded = PersistentStoreService.decodeDocument<Record<string, any>>(res.data);
    return normalizePlatformNewsDoc(newsId, decoded);
  } catch (err: any) {
    if (err?.response?.status === 404 || err?.response?.status === 403) {
      return null;
    }
    return null;
  }
}

export class NewsStoreService {
  // -------------------------------------------------------------------------
  // PLATFORM NEWS (Super Admin managed, read by logged-in users and/or public)
  // -------------------------------------------------------------------------

  public static async listAllPlatformNews(): Promise<PlatformNewsArticle[]> {
    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const entries = await PersistentStoreService.remoteListEntriesAtPath<Record<string, any>>(
          PLATFORM_NEWS_COLLECTION,
          100,
          2,
          { silentOnStatuses: [403, 404] }
        );
        const items = entries.map((e) => {
          const normalized = normalizePlatformNewsDoc(e.docId, e.data);
          PersistentStoreService.setCacheOnly(PLATFORM_NEWS_COLLECTION, normalized.id, normalized);
          return normalized;
        });
        return sortPlatformNews(items);
      } catch {
        // Fallback to local cache
      }
    }
    const cached = Object.entries(
      PersistentStoreService.getAll<Record<string, any>>(PLATFORM_NEWS_COLLECTION)
    ).map(([id, data]) => normalizePlatformNewsDoc(id, data));
    return sortPlatformNews(cached);
  }

  public static async listPublishedPlatformNews(limit = 3): Promise<PlatformNewsArticle[]> {
    const safeLimit = Math.max(1, Math.min(limit, 50));
    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const docs = await PersistentStoreService.remoteRunQueryAtPath<Record<string, any>>(
          "",
          {
            from: [{ collectionId: PLATFORM_NEWS_COLLECTION }],
            where: {
              fieldFilter: {
                field: { fieldPath: "status" },
                op: "EQUAL",
                value: { stringValue: "published" },
              },
            },
            limit: 50,
          },
          { silentOnStatuses: [403, 404] }
        );
        const normalized = docs
          .map((entry) => normalizePlatformNewsDoc(entry.docId, entry.data))
          .filter((d) => d.id && d.status === "published");
        for (const item of normalized) {
          PersistentStoreService.setCacheOnly(PLATFORM_NEWS_COLLECTION, item.id, item);
        }
        return sortPlatformNews(normalized).slice(0, safeLimit);
      } catch {
        // Fallback to full list/cache
      }
    }
    const all = await this.listAllPlatformNews();
    return all.filter((item) => item.status === "published").slice(0, safeLimit);
  }

  public static async getPlatformNewsById(
    newsId: string,
    options?: { allowUnauthenticatedPublic?: boolean }
  ): Promise<PlatformNewsArticle | null> {
    if (!SAFE_ID_REGEX.test(newsId)) return null;

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remote = await PersistentStoreService.remoteGetAtPath<Record<string, any>>(
          `${PLATFORM_NEWS_COLLECTION}/${newsId}`,
          { silentOnStatuses: [403, 404] }
        );
        if (remote) {
          const normalized = normalizePlatformNewsDoc(newsId, remote);
          PersistentStoreService.setCacheOnly(PLATFORM_NEWS_COLLECTION, normalized.id, normalized);
          return normalized;
        }
      } catch {
        // Fall through to public direct / cache
      }
    }

    if (process.env.NODE_ENV !== "test" && options?.allowUnauthenticatedPublic) {
      const publicDoc = await fetchPublicPlatformNewsDocDirect(newsId);
      if (publicDoc) {
        PersistentStoreService.setCacheOnly(PLATFORM_NEWS_COLLECTION, publicDoc.id, publicDoc);
        return publicDoc;
      }
    }

    const cached = PersistentStoreService.get<Record<string, any>>(
      PLATFORM_NEWS_COLLECTION,
      newsId
    );
    return cached ? normalizePlatformNewsDoc(newsId, cached) : null;
  }

  public static async createPlatformNews(input: {
    title: string;
    summary: string;
    content: string;
    category: PlatformNewsCategory;
    status: PlatformNewsStatus;
    isPublic: boolean;
    authorUid: string;
    authorName: string;
  }): Promise<PlatformNewsArticle> {
    const now = new Date().toISOString();
    const id = `pnews_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
    const doc: PlatformNewsArticle = {
      id,
      title: input.title.trim(),
      summary: input.summary.trim(),
      content: input.content.trim(),
      category: input.category,
      status: input.status,
      isPublic: Boolean(input.isPublic),
      publishedAt: input.status === "published" ? now : null,
      authorUid: input.authorUid,
      authorName: input.authorName || "Super Admin",
      createdAt: now,
      updatedAt: now,
    };

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      await PersistentStoreService.remoteSetAtPath(`${PLATFORM_NEWS_COLLECTION}/${id}`, doc);
    }
    PersistentStoreService.setCacheOnly(PLATFORM_NEWS_COLLECTION, id, doc);
    return doc;
  }

  public static async updatePlatformNews(
    newsId: string,
    patch: Partial<{
      title: string;
      summary: string;
      content: string;
      category: PlatformNewsCategory;
      status: PlatformNewsStatus;
      isPublic: boolean;
    }>
  ): Promise<PlatformNewsArticle | null> {
    const existing = await this.getPlatformNewsById(newsId);
    if (!existing) return null;

    const now = new Date().toISOString();
    const nextStatus = patch.status ?? existing.status;
    const nextPublishedAt =
      nextStatus === "published"
        ? existing.publishedAt || now
        : null;

    const updated: PlatformNewsArticle = {
      ...existing,
      title: patch.title !== undefined ? patch.title.trim() : existing.title,
      summary: patch.summary !== undefined ? patch.summary.trim() : existing.summary,
      content: patch.content !== undefined ? patch.content.trim() : existing.content,
      category: patch.category ?? existing.category,
      status: nextStatus,
      isPublic: patch.isPublic !== undefined ? Boolean(patch.isPublic) : existing.isPublic,
      publishedAt: nextPublishedAt,
      updatedAt: now,
    };

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      await PersistentStoreService.remoteSetAtPath(`${PLATFORM_NEWS_COLLECTION}/${newsId}`, updated);
    }
    PersistentStoreService.setCacheOnly(PLATFORM_NEWS_COLLECTION, newsId, updated);
    return updated;
  }

  public static async deletePlatformNews(newsId: string): Promise<boolean> {
    if (!SAFE_ID_REGEX.test(newsId)) return false;
    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      await PersistentStoreService.remoteDeleteAtPath(`${PLATFORM_NEWS_COLLECTION}/${newsId}`);
    }
    PersistentStoreService.deleteCacheOnly(PLATFORM_NEWS_COLLECTION, newsId);
    return true;
  }

  // -------------------------------------------------------------------------
  // AGENCY NEWS (Tenant-isolated internal communications + per-user read ack)
  // -------------------------------------------------------------------------

  private static agencyNewsCacheKey(tenantId: string): string {
    return `agency_news__${tenantId}`;
  }

  private static agencyNewsReadsCacheKey(tenantId: string): string {
    return `agency_news_reads__${tenantId}`;
  }

  public static async getUserReadAgencyNewsIds(
    tenantId: string,
    userId: string
  ): Promise<Set<string>> {
    if (!SAFE_ID_REGEX.test(tenantId) || !SAFE_ID_REGEX.test(userId)) {
      return new Set();
    }
    const cacheCol = this.agencyNewsReadsCacheKey(tenantId);
    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remote = await PersistentStoreService.remoteGetAtPath<{
          readNewsIds?: string[];
        }>(`tenants/${tenantId}/agency_news_reads/${userId}`, {
          silentOnStatuses: [403, 404],
        });
        if (remote && Array.isArray(remote.readNewsIds)) {
          PersistentStoreService.setCacheOnly(cacheCol, userId, remote);
          return new Set(remote.readNewsIds.filter((x) => typeof x === "string"));
        }
        return new Set();
      } catch {
        // fallback to cache
      }
    }
    const cached = PersistentStoreService.get<{ readNewsIds?: string[] }>(cacheCol, userId);
    return new Set(
      Array.isArray(cached?.readNewsIds)
        ? cached!.readNewsIds.filter((x) => typeof x === "string")
        : []
    );
  }

  public static async markAgencyNewsRead(
    tenantId: string,
    userId: string,
    newsId: string
  ): Promise<string[]> {
    const existingSet = await this.getUserReadAgencyNewsIds(tenantId, userId);
    existingSet.add(newsId);
    const readNewsIds = Array.from(existingSet).slice(-500);
    const payload = {
      userId,
      tenantId,
      readNewsIds,
      updatedAt: new Date().toISOString(),
    };
    const cacheCol = this.agencyNewsReadsCacheKey(tenantId);
    if (process.env.NODE_ENV !== "test") {
      await PersistentStoreService.remoteSetAtPath(
        `tenants/${tenantId}/agency_news_reads/${userId}`,
        payload
      );
    }
    PersistentStoreService.setCacheOnly(cacheCol, userId, payload);
    return readNewsIds;
  }

  public static async listAgencyNews(
    tenantId: string,
    userId?: string,
    limit = 20
  ): Promise<AgencyNewsItem[]> {
    const safeLimit = Math.max(1, Math.min(limit, 50));
    const cacheCol = this.agencyNewsCacheKey(tenantId);
    let items: AgencyNewsItem[] = [];

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      let loadedFromRemote = false;
      try {
        const entries = await PersistentStoreService.remoteListEntriesAtPath<Record<string, any>>(
          `tenants/${tenantId}/agency_news`,
          50,
          2,
          { silentOnStatuses: [403, 404] }
        );
        items = entries.map((e) => {
          const normalized = normalizeAgencyNewsDoc(e.docId, tenantId, e.data);
          PersistentStoreService.setCacheOnly(cacheCol, normalized.id, normalized);
          return normalized;
        });
        loadedFromRemote = true;
      } catch {
        // Retry via Firestore StructuredQuery (:runQuery) before falling back to cache
        try {
          const queried = await PersistentStoreService.remoteRunQueryAtPath<Record<string, any>>(
            `tenants/${tenantId}`,
            {
              from: [{ collectionId: "agency_news" }],
              limit: 50,
            },
            { silentOnStatuses: [403, 404] }
          );
          items = queried.map((e) => {
            const normalized = normalizeAgencyNewsDoc(e.docId, tenantId, e.data);
            PersistentStoreService.setCacheOnly(cacheCol, normalized.id, normalized);
            return normalized;
          });
          loadedFromRemote = true;
        } catch {
          loadedFromRemote = false;
        }
      }

      if (!loadedFromRemote) {
        items = Object.entries(
          PersistentStoreService.getAll<Record<string, any>>(cacheCol)
        ).map(([id, data]) => normalizeAgencyNewsDoc(id, tenantId, data));
      }
    } else {
      items = Object.entries(
        PersistentStoreService.getAll<Record<string, any>>(cacheCol)
      ).map(([id, data]) => normalizeAgencyNewsDoc(id, tenantId, data));
    }

    const sorted = sortAgencyNews(items).slice(0, safeLimit);
    if (!userId) return sorted;

    const readSet = await this.getUserReadAgencyNewsIds(tenantId, userId);
    return sorted.map((item) => ({
      ...item,
      isRead: readSet.has(item.id),
    }));
  }

  public static async createAgencyNews(input: {
    tenantId: string;
    title: string;
    content: string;
    category: AgencyNewsCategory;
    pinned?: boolean;
    authorUid: string;
    authorName: string;
    authorRole: string;
  }): Promise<AgencyNewsItem> {
    const now = new Date().toISOString();
    const id = `anews_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
    const doc: AgencyNewsItem = {
      id,
      tenantId: input.tenantId,
      title: input.title.trim(),
      content: input.content.trim(),
      category: input.category,
      pinned: Boolean(input.pinned),
      authorUid: input.authorUid,
      authorName: input.authorName || "Administrație",
      authorRole: input.authorRole || "administrator",
      createdAt: now,
      updatedAt: now,
    };

    if (process.env.NODE_ENV !== "test") {
      await PersistentStoreService.remoteSetAtPath(
        `tenants/${input.tenantId}/agency_news/${id}`,
        doc
      );
    }
    PersistentStoreService.setCacheOnly(this.agencyNewsCacheKey(input.tenantId), id, doc);
    return { ...doc, isRead: true };
  }

  public static async updateAgencyNews(
    tenantId: string,
    newsId: string,
    patch: Partial<{
      title: string;
      content: string;
      category: AgencyNewsCategory;
      pinned: boolean;
    }>
  ): Promise<AgencyNewsItem | null> {
    if (!SAFE_ID_REGEX.test(newsId)) return null;
    const cacheCol = this.agencyNewsCacheKey(tenantId);
    let existingRaw: Record<string, any> | null = null;

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      existingRaw = await PersistentStoreService.remoteGetAtPath<Record<string, any>>(
        `tenants/${tenantId}/agency_news/${newsId}`,
        { silentOnStatuses: [403, 404] }
      );
    }
    if (!existingRaw) {
      existingRaw = PersistentStoreService.get<Record<string, any>>(cacheCol, newsId);
    }
    if (!existingRaw) return null;

    const existing = normalizeAgencyNewsDoc(newsId, tenantId, existingRaw);
    const updated: AgencyNewsItem = {
      ...existing,
      title: patch.title !== undefined ? patch.title.trim() : existing.title,
      content: patch.content !== undefined ? patch.content.trim() : existing.content,
      category: patch.category ?? existing.category,
      pinned: patch.pinned !== undefined ? Boolean(patch.pinned) : existing.pinned,
      updatedAt: new Date().toISOString(),
    };

    if (process.env.NODE_ENV !== "test") {
      await PersistentStoreService.remoteSetAtPath(
        `tenants/${tenantId}/agency_news/${newsId}`,
        updated
      );
    }
    PersistentStoreService.setCacheOnly(cacheCol, newsId, updated);
    return updated;
  }

  public static async deleteAgencyNews(tenantId: string, newsId: string): Promise<boolean> {
    if (!SAFE_ID_REGEX.test(newsId)) return false;
    if (process.env.NODE_ENV !== "test") {
      await PersistentStoreService.remoteDeleteAtPath(
        `tenants/${tenantId}/agency_news/${newsId}`
      );
    }
    PersistentStoreService.deleteCacheOnly(this.agencyNewsCacheKey(tenantId), newsId);
    return true;
  }
}
