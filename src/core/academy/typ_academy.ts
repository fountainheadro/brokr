export type AcademyGuideStatus = "draft" | "published";

export interface AcademyChapter {
  id: string;
  title: string;
  /** Nesting level: 0 = top-level parent chapter, 1 = child, 2..4 = deeper sub-chapters */
  depth: number;
  /** Strictly sanitized rich-text HTML authored in the WYSIWYG editor */
  contentHtml: string;
  updatedAt: string;
}

export interface AcademyGuide {
  id: string;
  tenantId: string;
  title: string;
  summary: string;
  status: AcademyGuideStatus;
  chapters: AcademyChapter[];
  authorUid: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

export interface AcademyGuideDraftInput {
  title: string;
  summary?: string;
  status?: AcademyGuideStatus;
  chapters: Array<{
    id?: string;
    title: string;
    depth: number;
    contentHtml: string;
    updatedAt?: string;
  }>;
}

export const MAX_ACADEMY_GUIDE_TITLE_LEN = 220;
export const MAX_ACADEMY_GUIDE_SUMMARY_LEN = 600;
export const MAX_ACADEMY_CHAPTERS = 120;
export const MAX_ACADEMY_CHAPTER_TITLE_LEN = 220;
export const MAX_ACADEMY_CHAPTER_HTML_LEN = 50000;
export const MAX_ACADEMY_DEPTH = 4;
