import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import { apiFetchJson, ApiRequestError, isAbortError } from "../lib/apiAuth";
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
} from "../core/academy/typ_academy";
import {
  createChapterId,
  normalizeChapterDepths,
} from "../core/academy/utl_academy-tree";
import { sanitizeAcademyHtml } from "../core/academy/utl_html-sanitizer";

const ACADEMY_UPDATED_EVENT = "brokr:academy-updated";

function emitAcademyUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(ACADEMY_UPDATED_EVENT));
  }
}

function normalizeClientChapters(rawChapters: unknown, now: string): AcademyChapter[] {
  if (!Array.isArray(rawChapters)) return [];
  const mapped: AcademyChapter[] = rawChapters
    .slice(0, MAX_ACADEMY_CHAPTERS)
    .map((item: any, idx: number) => ({
      id:
        typeof item?.id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(item.id.trim())
          ? item.id.trim()
          : `${createChapterId()}_${idx}`,
      title:
        typeof item?.title === "string" && item.title.trim()
          ? item.title.trim().slice(0, MAX_ACADEMY_CHAPTER_TITLE_LEN)
          : `Capitol ${idx + 1}`,
      depth: Number.isFinite(Number(item?.depth)) ? Math.floor(Number(item.depth)) : 0,
      contentHtml: sanitizeAcademyHtml(
        typeof item?.contentHtml === "string"
          ? item.contentHtml.slice(0, MAX_ACADEMY_CHAPTER_HTML_LEN)
          : ""
      ),
      updatedAt:
        typeof item?.updatedAt === "string" && item.updatedAt.trim()
          ? item.updatedAt.trim().slice(0, 64)
          : now,
    }));
  return normalizeChapterDepths(mapped);
}

function normalizeClientGuide(
  id: string,
  tenantId: string,
  raw: Record<string, any>
): AcademyGuide {
  const now = new Date().toISOString();
  const status: AcademyGuideStatus = raw.status === "draft" ? "draft" : "published";
  return {
    id: String(raw.id || id),
    tenantId: String(raw.tenantId || tenantId),
    title: String(raw.title || "")
      .trim()
      .slice(0, MAX_ACADEMY_GUIDE_TITLE_LEN),
    summary: String(raw.summary || "")
      .trim()
      .slice(0, MAX_ACADEMY_GUIDE_SUMMARY_LEN),
    status,
    chapters: normalizeClientChapters(raw.chapters, now),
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

async function readGuidesFromClientFirestore(
  tenantId: string,
  includeDrafts: boolean
): Promise<AcademyGuide[]> {
  if (!auth.currentUser || !tenantId) return [];
  try {
    const colRef = collection(db, "tenants", tenantId, "academy_guides");
    const q = includeDrafts
      ? query(colRef, limit(100))
      : query(colRef, where("status", "==", "published"), limit(100));
    const snap = await getDocs(q);
    const items = snap.docs
      .map((d) => normalizeClientGuide(d.id, tenantId, d.data() as Record<string, any>))
      .filter((g) => Boolean(g.id && g.title));
    const filtered = includeDrafts ? items : items.filter((g) => g.status === "published");
    return sortGuides(filtered);
  } catch {
    return [];
  }
}

export const academyService = {
  /**
   * Lists Academy guides for the active agency.
   * Uses the authenticated Core API and merges/falls back to the client Firestore SDK for reliability.
   */
  async listGuides(options?: {
    tenantId?: string;
    includeDrafts?: boolean;
    signal?: AbortSignal;
  }): Promise<AcademyGuide[]> {
    if (options?.signal?.aborted) {
      return [];
    }

    const includeDrafts = Boolean(options?.includeDrafts);
    const querySuffix = includeDrafts ? "?includeDrafts=true" : "";
    let serverGuides: AcademyGuide[] | null = null;

    try {
      const json = await apiFetchJson<{ success?: boolean; data?: AcademyGuide[] }>(
        `/api/tenant/academy/guides${querySuffix}`,
        {
          method: "GET",
          signal: options?.signal,
        }
      );
      if (json?.success && Array.isArray(json.data)) {
        serverGuides = json.data;
      }
    } catch (err: unknown) {
      if (options?.signal?.aborted || isAbortError(err)) {
        return [];
      }
    }

    if (options?.signal?.aborted) {
      return [];
    }

    if (serverGuides && serverGuides.length > 0) {
      return sortGuides(serverGuides);
    }

    if (options?.tenantId) {
      const clientGuides = await readGuidesFromClientFirestore(options.tenantId, includeDrafts);
      if (options?.signal?.aborted) {
        return [];
      }
      if (clientGuides.length > 0) {
        return clientGuides;
      }
    }

    return serverGuides ? sortGuides(serverGuides) : [];
  },

  /**
   * Creates a new Academy guide. Persists via Core API with direct client Firestore SDK fallback.
   */
  async createGuide(
    tenantId: string,
    draft: AcademyGuideDraftInput
  ): Promise<AcademyGuide> {
    const sanitizedDraft: AcademyGuideDraftInput = {
      title: draft.title.trim().slice(0, MAX_ACADEMY_GUIDE_TITLE_LEN),
      summary: (draft.summary || "").trim().slice(0, MAX_ACADEMY_GUIDE_SUMMARY_LEN),
      status: draft.status === "draft" ? "draft" : "published",
      chapters: normalizeClientChapters(draft.chapters, new Date().toISOString()),
    };

    try {
      const json = await apiFetchJson<{ success?: boolean; data?: AcademyGuide }>(
        "/api/tenant/academy/guides",
        {
          method: "POST",
          body: sanitizedDraft,
        }
      );
      if (json?.success && json.data) {
        emitAcademyUpdated();
        return json.data;
      }
    } catch (err: any) {
      if (err instanceof ApiRequestError && (err.status === 400 || err.status === 403)) {
        throw err;
      }
      // Fallback to authenticated client Firestore SDK write
    }

    const currentUser = auth.currentUser;
    if (!currentUser || !tenantId) {
      throw new Error("Nu s-a putut salva ghidul. Verificați autentificarea.");
    }

    const now = new Date().toISOString();
    const id = `guide_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
    const guide: AcademyGuide = {
      id,
      tenantId,
      title: sanitizedDraft.title,
      summary: sanitizedDraft.summary || "",
      status: sanitizedDraft.status || "published",
      chapters: normalizeClientChapters(sanitizedDraft.chapters, now),
      authorUid: currentUser.uid,
      authorName: (currentUser.displayName || currentUser.email || "Administrator").slice(0, 200),
      createdAt: now,
      updatedAt: now,
    };

    await setDoc(doc(db, "tenants", tenantId, "academy_guides", id), guide);
    emitAcademyUpdated();
    return guide;
  },

  /**
   * Updates an existing Academy guide. Persists via Core API with direct client Firestore SDK fallback.
   */
  async updateGuide(
    tenantId: string,
    guide: AcademyGuide,
    draft: AcademyGuideDraftInput
  ): Promise<AcademyGuide> {
    const now = new Date().toISOString();
    const sanitizedDraft: AcademyGuideDraftInput = {
      title: draft.title.trim().slice(0, MAX_ACADEMY_GUIDE_TITLE_LEN),
      summary: (draft.summary || "").trim().slice(0, MAX_ACADEMY_GUIDE_SUMMARY_LEN),
      status: draft.status === "draft" ? "draft" : "published",
      chapters: normalizeClientChapters(draft.chapters, now),
    };

    try {
      const json = await apiFetchJson<{ success?: boolean; data?: AcademyGuide }>(
        `/api/tenant/academy/guides/${encodeURIComponent(guide.id)}`,
        {
          method: "PUT",
          body: sanitizedDraft,
        }
      );
      if (json?.success && json.data) {
        emitAcademyUpdated();
        return json.data;
      }
    } catch (err: any) {
      if (err instanceof ApiRequestError && (err.status === 400 || err.status === 403)) {
        throw err;
      }
    }

    const currentUser = auth.currentUser;
    if (!currentUser || !tenantId) {
      throw new Error("Nu s-a putut actualiza ghidul. Verificați autentificarea.");
    }

    const updated: AcademyGuide = {
      ...guide,
      tenantId,
      title: sanitizedDraft.title,
      summary: sanitizedDraft.summary || "",
      status: sanitizedDraft.status || "published",
      chapters: normalizeClientChapters(sanitizedDraft.chapters, now),
      updatedAt: now,
    };

    await setDoc(doc(db, "tenants", tenantId, "academy_guides", guide.id), updated);
    emitAcademyUpdated();
    return updated;
  },

  /**
   * Deletes an Academy guide.
   */
  async deleteGuide(tenantId: string, guideId: string): Promise<void> {
    let deletedOnServer = false;
    try {
      await apiFetchJson(`/api/tenant/academy/guides/${encodeURIComponent(guideId)}`, {
        method: "DELETE",
      });
      deletedOnServer = true;
    } catch (err: any) {
      if (err instanceof ApiRequestError && err.status === 403) {
        throw err;
      }
    }

    if (!deletedOnServer && auth.currentUser && tenantId) {
      await deleteDoc(doc(db, "tenants", tenantId, "academy_guides", guideId));
    }

    emitAcademyUpdated();
  },

  subscribeUpdates(listener: () => void): () => void {
    if (typeof window === "undefined") return () => {};
    window.addEventListener(ACADEMY_UPDATED_EVENT, listener);
    return () => window.removeEventListener(ACADEMY_UPDATED_EVENT, listener);
  },
};
