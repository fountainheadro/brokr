import crypto from "crypto";
import { PersistentStoreService } from "../../src/core/database/svc_persistent-store";
import {
  MAX_ACADEMY_CHAPTERS,
  MAX_ACADEMY_CHAPTER_HTML_LEN,
  MAX_ACADEMY_CHAPTER_TITLE_LEN,
  MAX_ACADEMY_GUIDE_SUMMARY_LEN,
  MAX_ACADEMY_GUIDE_TITLE_LEN,
  type AcademyChapter,
  type AcademyGuide,
  type AcademyGuideDraftInput,
  type AcademyGuideStatus,
} from "../../src/core/academy/typ_academy";
import {
  createChapterId,
  normalizeChapterDepths,
} from "../../src/core/academy/utl_academy-tree";
import { sanitizeAcademyHtml } from "../../src/core/academy/utl_html-sanitizer";

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function normalizeChapters(rawChapters: unknown, now: string): AcademyChapter[] {
  if (!Array.isArray(rawChapters)) return [];
  const mapped: AcademyChapter[] = rawChapters
    .slice(0, MAX_ACADEMY_CHAPTERS)
    .map((item: any, idx: number) => {
      const rawId = typeof item?.id === "string" && SAFE_ID_REGEX.test(item.id.trim())
        ? item.id.trim()
        : `${createChapterId()}_${idx}`;
      const title =
        typeof item?.title === "string"
          ? item.title.trim().slice(0, MAX_ACADEMY_CHAPTER_TITLE_LEN)
          : "";
      const depth = Number.isFinite(Number(item?.depth)) ? Math.floor(Number(item.depth)) : 0;
      const contentHtml = sanitizeAcademyHtml(
        typeof item?.contentHtml === "string"
          ? item.contentHtml.slice(0, MAX_ACADEMY_CHAPTER_HTML_LEN)
          : ""
      );
      const updatedAt =
        typeof item?.updatedAt === "string" && item.updatedAt.trim()
          ? item.updatedAt.trim().slice(0, 64)
          : now;

      return {
        id: rawId,
        title: title || `Capitol ${idx + 1}`,
        depth,
        contentHtml,
        updatedAt,
      };
    });

  return normalizeChapterDepths(mapped);
}

function normalizeAcademyGuideDoc(
  docId: string,
  tenantId: string,
  raw: Record<string, any>
): AcademyGuide {
  const now = new Date().toISOString();
  const status: AcademyGuideStatus = raw.status === "draft" ? "draft" : "published";
  return {
    id: String(raw.id || docId),
    tenantId: String(raw.tenantId || tenantId),
    title: String(raw.title || "")
      .trim()
      .slice(0, MAX_ACADEMY_GUIDE_TITLE_LEN),
    summary: String(raw.summary || "")
      .trim()
      .slice(0, MAX_ACADEMY_GUIDE_SUMMARY_LEN),
    status,
    chapters: normalizeChapters(raw.chapters, now),
    authorUid: String(raw.authorUid || ""),
    authorName: String(raw.authorName || "Administrator").slice(0, 200),
    createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : now,
  };
}

function sortGuides(guides: AcademyGuide[]): AcademyGuide[] {
  return [...guides].sort((a, b) => {
    const aMs = Date.parse(a.updatedAt || a.createdAt || "") || 0;
    const bMs = Date.parse(b.updatedAt || b.createdAt || "") || 0;
    return bMs - aMs;
  });
}

export class AcademyStoreService {
  private static cacheCol(tenantId: string): string {
    return `academy_guides__${tenantId}`;
  }

  public static async listGuides(
    tenantId: string,
    options?: { includeDrafts?: boolean; limit?: number }
  ): Promise<AcademyGuide[]> {
    const safeLimit = Math.max(1, Math.min(options?.limit ?? 100, 100));
    const cacheCol = this.cacheCol(tenantId);
    let items: AcademyGuide[] = [];

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      let loadedFromRemote = false;
      try {
        const entries = await PersistentStoreService.remoteListEntriesAtPath<Record<string, any>>(
          `tenants/${tenantId}/academy_guides`,
          100,
          2,
          { silentOnStatuses: [403, 404] }
        );
        items = entries.map((e) => {
          const normalized = normalizeAcademyGuideDoc(e.docId, tenantId, e.data);
          PersistentStoreService.setCacheOnly(cacheCol, normalized.id, normalized);
          return normalized;
        });
        loadedFromRemote = true;
      } catch {
        try {
          const queried = await PersistentStoreService.remoteRunQueryAtPath<Record<string, any>>(
            `tenants/${tenantId}`,
            {
              from: [{ collectionId: "academy_guides" }],
              limit: 100,
            },
            { silentOnStatuses: [403, 404] }
          );
          items = queried.map((e) => {
            const normalized = normalizeAcademyGuideDoc(e.docId, tenantId, e.data);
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
        ).map(([id, data]) => normalizeAcademyGuideDoc(id, tenantId, data));
      }
    } else {
      items = Object.entries(
        PersistentStoreService.getAll<Record<string, any>>(cacheCol)
      ).map(([id, data]) => normalizeAcademyGuideDoc(id, tenantId, data));
    }

    const filtered = options?.includeDrafts
      ? items
      : items.filter((g) => g.status === "published");

    return sortGuides(filtered).slice(0, safeLimit);
  }

  public static async getGuideById(
    tenantId: string,
    guideId: string
  ): Promise<AcademyGuide | null> {
    if (!SAFE_ID_REGEX.test(tenantId) || !SAFE_ID_REGEX.test(guideId)) return null;
    const cacheCol = this.cacheCol(tenantId);

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remote = await PersistentStoreService.remoteGetAtPath<Record<string, any>>(
          `tenants/${tenantId}/academy_guides/${guideId}`,
          { silentOnStatuses: [403, 404] }
        );
        if (remote) {
          const normalized = normalizeAcademyGuideDoc(guideId, tenantId, remote);
          PersistentStoreService.setCacheOnly(cacheCol, normalized.id, normalized);
          return normalized;
        }
      } catch {
        // Fallback to cache
      }
    }

    const cached = PersistentStoreService.get<Record<string, any>>(cacheCol, guideId);
    return cached ? normalizeAcademyGuideDoc(guideId, tenantId, cached) : null;
  }

  public static async createGuide(input: {
    tenantId: string;
    draft: AcademyGuideDraftInput;
    authorUid: string;
    authorName: string;
  }): Promise<AcademyGuide> {
    const now = new Date().toISOString();
    const id = `guide_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
    const doc: AcademyGuide = {
      id,
      tenantId: input.tenantId,
      title: input.draft.title.trim().slice(0, MAX_ACADEMY_GUIDE_TITLE_LEN),
      summary: String(input.draft.summary || "")
        .trim()
        .slice(0, MAX_ACADEMY_GUIDE_SUMMARY_LEN),
      status: input.draft.status === "draft" ? "draft" : "published",
      chapters: normalizeChapters(input.draft.chapters, now),
      authorUid: input.authorUid,
      authorName: (input.authorName || "Administrator").slice(0, 200),
      createdAt: now,
      updatedAt: now,
    };

    if (process.env.NODE_ENV !== "test") {
      await PersistentStoreService.remoteSetAtPath(
        `tenants/${input.tenantId}/academy_guides/${id}`,
        doc
      );
    }
    PersistentStoreService.setCacheOnly(this.cacheCol(input.tenantId), id, doc);
    return doc;
  }

  public static async updateGuide(
    tenantId: string,
    guideId: string,
    draft: Partial<AcademyGuideDraftInput>
  ): Promise<AcademyGuide | null> {
    if (!SAFE_ID_REGEX.test(tenantId) || !SAFE_ID_REGEX.test(guideId)) return null;
    const existing = await this.getGuideById(tenantId, guideId);
    if (!existing) return null;

    const now = new Date().toISOString();
    const updated: AcademyGuide = {
      ...existing,
      title:
        draft.title !== undefined
          ? draft.title.trim().slice(0, MAX_ACADEMY_GUIDE_TITLE_LEN)
          : existing.title,
      summary:
        draft.summary !== undefined
          ? draft.summary.trim().slice(0, MAX_ACADEMY_GUIDE_SUMMARY_LEN)
          : existing.summary,
      status:
        draft.status === "draft" || draft.status === "published"
          ? draft.status
          : existing.status,
      chapters:
        draft.chapters !== undefined
          ? normalizeChapters(draft.chapters, now)
          : existing.chapters,
      updatedAt: now,
    };

    if (process.env.NODE_ENV !== "test") {
      await PersistentStoreService.remoteSetAtPath(
        `tenants/${tenantId}/academy_guides/${guideId}`,
        updated
      );
    }
    PersistentStoreService.setCacheOnly(this.cacheCol(tenantId), guideId, updated);
    return updated;
  }

  public static async deleteGuide(tenantId: string, guideId: string): Promise<boolean> {
    if (!SAFE_ID_REGEX.test(tenantId) || !SAFE_ID_REGEX.test(guideId)) return false;
    if (process.env.NODE_ENV !== "test") {
      await PersistentStoreService.remoteDeleteAtPath(
        `tenants/${tenantId}/academy_guides/${guideId}`
      );
    }
    PersistentStoreService.deleteCacheOnly(this.cacheCol(tenantId), guideId);
    return true;
  }
}
