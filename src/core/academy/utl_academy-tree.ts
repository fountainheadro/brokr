import { MAX_ACADEMY_DEPTH, type AcademyChapter } from "./typ_academy";

/**
 * Generates a unique safe chapter identifier matching Firestore ID rules.
 */
export function createChapterId(): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `ch_${Date.now().toString(36)}_${rand}`;
}

/**
 * Clamps chapter depths so the flat array always encodes a valid hierarchical tree:
 * - First chapter always has depth 0.
 * - Any chapter i can be at most `chapters[i - 1].depth + 1` and at most MAX_ACADEMY_DEPTH.
 */
export function normalizeChapterDepths(chapters: readonly AcademyChapter[]): AcademyChapter[] {
  const result: AcademyChapter[] = [];
  for (let i = 0; i < chapters.length; i++) {
    const item = chapters[i];
    const rawDepth = Number.isFinite(item.depth) ? Math.floor(item.depth) : 0;
    const maxAllowed = i === 0 ? 0 : Math.min(MAX_ACADEMY_DEPTH, result[i - 1].depth + 1);
    const depth = Math.max(0, Math.min(rawDepth, maxAllowed));
    result.push({
      ...item,
      depth,
    });
  }
  return result;
}

/**
 * Returns the inclusive `[start, end]` range of a chapter and all of its nested descendants.
 */
export function getSubtreeRange(
  chapters: readonly AcademyChapter[],
  index: number
): { start: number; end: number } {
  if (index < 0 || index >= chapters.length) {
    return { start: index, end: index };
  }
  const baseDepth = chapters[index].depth;
  let end = index;
  while (end + 1 < chapters.length && chapters[end + 1].depth > baseDepth) {
    end++;
  }
  return { start: index, end };
}

/**
 * Returns how many descendant chapters exist under the chapter at `index`.
 */
export function getDescendantCount(chapters: readonly AcademyChapter[], index: number): number {
  const { start, end } = getSubtreeRange(chapters, index);
  return Math.max(0, end - start);
}

/**
 * Computes the allowed `[minDepth, maxDepth]` when inserting a subtree at `insertIndex`
 * inside `remaining` (the list with the dragged subtree already removed).
 * Mirrors WordPress's classic nav-menu depth bounds so dragging never breaks neighboring subtrees.
 */
export function getAllowedDropDepthRange(
  remaining: readonly AcademyChapter[],
  insertIndex: number,
  subtreeMaxRelativeDepth = 0
): { minDepth: number; maxDepth: number } {
  const clampedIdx = Math.max(0, Math.min(insertIndex, remaining.length));
  const prev = clampedIdx > 0 ? remaining[clampedIdx - 1] : null;
  const next = clampedIdx < remaining.length ? remaining[clampedIdx] : null;

  const maxParentDepth = prev ? prev.depth + 1 : 0;
  const maxByCeiling = Math.max(0, MAX_ACADEMY_DEPTH - Math.max(0, subtreeMaxRelativeDepth));
  const maxDepth = Math.max(0, Math.min(maxParentDepth, maxByCeiling));

  // Keep valid parent linkage for the item immediately following the dropped block
  const rawMin = next ? Math.max(0, next.depth - 1 - Math.max(0, subtreeMaxRelativeDepth)) : 0;
  const minDepth = Math.min(rawMin, maxDepth);

  return { minDepth, maxDepth };
}

/**
 * Moves a chapter (along with its nested descendants) to a new slot in `remaining`
 * and adjusts its nesting level to `desiredDepth` (clamped to valid tree bounds).
 */
export function moveChapterSubtree(
  chapters: readonly AcademyChapter[],
  sourceIndex: number,
  targetInsertIndexInRemaining: number,
  desiredDepth: number
): AcademyChapter[] {
  if (sourceIndex < 0 || sourceIndex >= chapters.length) {
    return normalizeChapterDepths(chapters);
  }

  const { start, end } = getSubtreeRange(chapters, sourceIndex);
  const subtree = chapters.slice(start, end + 1);
  const remaining = [...chapters.slice(0, start), ...chapters.slice(end + 1)];

  const baseDepth = subtree[0].depth;
  let maxRelativeDepth = 0;
  for (const ch of subtree) {
    const rel = ch.depth - baseDepth;
    if (rel > maxRelativeDepth) maxRelativeDepth = rel;
  }

  const insertIdx = Math.max(0, Math.min(targetInsertIndexInRemaining, remaining.length));
  const { minDepth, maxDepth } = getAllowedDropDepthRange(remaining, insertIdx, maxRelativeDepth);
  const targetDepth = Math.max(minDepth, Math.min(Math.round(desiredDepth), maxDepth));
  const depthDelta = targetDepth - baseDepth;

  const shiftedSubtree = subtree.map((ch) => ({
    ...ch,
    depth: Math.max(0, Math.min(MAX_ACADEMY_DEPTH, ch.depth + depthDelta)),
  }));

  const merged = [
    ...remaining.slice(0, insertIdx),
    ...shiftedSubtree,
    ...remaining.slice(insertIdx),
  ];

  return normalizeChapterDepths(merged);
}

/**
 * Indents a chapter (and its subtree) one level deeper, making it a child of the preceding item.
 */
export function indentChapter(chapters: readonly AcademyChapter[], index: number): AcademyChapter[] {
  if (index <= 0 || index >= chapters.length) return normalizeChapterDepths(chapters);
  const prevDepth = chapters[index - 1].depth;
  const currentDepth = chapters[index].depth;
  if (currentDepth >= prevDepth + 1 || currentDepth >= MAX_ACADEMY_DEPTH) {
    return normalizeChapterDepths(chapters);
  }
  const { start, end } = getSubtreeRange(chapters, index);
  const next = chapters.map((ch, idx) =>
    idx >= start && idx <= end
      ? { ...ch, depth: Math.min(MAX_ACADEMY_DEPTH, ch.depth + 1) }
      : ch
  );
  return normalizeChapterDepths(next);
}

/**
 * Outdents a chapter (and its subtree) one level up toward the root.
 * Moves the chapter after any remaining siblings under its former parent so sibling nesting stays intact.
 */
export function outdentChapter(chapters: readonly AcademyChapter[], index: number): AcademyChapter[] {
  if (index <= 0 || index >= chapters.length) return normalizeChapterDepths(chapters);
  const currentDepth = chapters[index].depth;
  if (currentDepth <= 0) return normalizeChapterDepths(chapters);

  const { start, end } = getSubtreeRange(chapters, index);
  const subtree = chapters.slice(start, end + 1);
  const remaining = [...chapters.slice(0, start), ...chapters.slice(end + 1)];

  // Skip over remaining siblings that belonged to the same parent (depth >= currentDepth)
  let insertIdx = start;
  while (insertIdx < remaining.length && remaining[insertIdx].depth >= currentDepth) {
    insertIdx++;
  }

  const shifted = subtree.map((ch) => ({
    ...ch,
    depth: Math.max(0, ch.depth - 1),
  }));

  return normalizeChapterDepths([
    ...remaining.slice(0, insertIdx),
    ...shifted,
    ...remaining.slice(insertIdx),
  ]);
}

/**
 * Moves a chapter (and its subtree) one visual position upward.
 */
export function moveChapterUp(chapters: readonly AcademyChapter[], index: number): AcademyChapter[] {
  if (index <= 0 || index >= chapters.length) return normalizeChapterDepths(chapters);
  const currentDepth = chapters[index].depth;
  // Find preceding item at the same depth or shallower
  let targetIdx = index - 1;
  while (targetIdx > 0 && chapters[targetIdx].depth > currentDepth) {
    targetIdx--;
  }
  return moveChapterSubtree(chapters, index, targetIdx, Math.min(currentDepth, targetIdx === 0 ? 0 : chapters[targetIdx - 1].depth + 1));
}

/**
 * Moves a chapter (and its subtree) one visual position downward.
 */
export function moveChapterDown(chapters: readonly AcademyChapter[], index: number): AcademyChapter[] {
  if (index < 0 || index >= chapters.length) return normalizeChapterDepths(chapters);
  const { start, end } = getSubtreeRange(chapters, index);
  if (end >= chapters.length - 1) return normalizeChapterDepths(chapters);

  const nextSubtree = getSubtreeRange(chapters, end + 1);
  const remainingLengthBeforeNextEnd = nextSubtree.end - (end - start);
  return moveChapterSubtree(chapters, index, remainingLengthBeforeNextEnd, chapters[index].depth);
}

/**
 * Deletes a chapter. By default promotes any direct/nested children up by 1 level
 * so child pages are never accidentally destroyed when removing a section heading.
 */
export function deleteChapterAt(
  chapters: readonly AcademyChapter[],
  index: number,
  deleteChildren = false
): AcademyChapter[] {
  if (index < 0 || index >= chapters.length) return normalizeChapterDepths(chapters);
  const { start, end } = getSubtreeRange(chapters, index);
  if (deleteChildren) {
    return normalizeChapterDepths([...chapters.slice(0, start), ...chapters.slice(end + 1)]);
  }
  const promotedChildren = chapters.slice(start + 1, end + 1).map((ch) => ({
    ...ch,
    depth: Math.max(0, ch.depth - 1),
  }));
  return normalizeChapterDepths([
    ...chapters.slice(0, start),
    ...promotedChildren,
    ...chapters.slice(end + 1),
  ]);
}

/**
 * Computes hierarchical display numbers (e.g. "1", "1.1", "1.2", "2", "2.1")
 * corresponding 1-to-1 with each chapter in the normalized tree.
 */
export function computeChapterNumbers(chapters: readonly AcademyChapter[]): string[] {
  const counters: number[] = [];
  return chapters.map((ch) => {
    const d = Math.max(0, Math.min(MAX_ACADEMY_DEPTH, Math.floor(ch.depth || 0)));
    counters.length = d + 1;
    for (let i = 0; i < d; i++) {
      if (!counters[i]) counters[i] = 1;
    }
    counters[d] = (counters[d] || 0) + 1;
    return counters.join(".");
  });
}

/**
 * Returns the ancestor breadcrumb trail ending with the chapter at `index`.
 */
export function getChapterBreadcrumb(
  chapters: readonly AcademyChapter[],
  index: number
): Array<{ index: number; chapter: AcademyChapter }> {
  if (index < 0 || index >= chapters.length) return [];
  const trail: Array<{ index: number; chapter: AcademyChapter }> = [
    { index, chapter: chapters[index] },
  ];
  let neededDepth = chapters[index].depth - 1;
  for (let i = index - 1; i >= 0 && neededDepth >= 0; i--) {
    if (chapters[i].depth === neededDepth) {
      trail.unshift({ index: i, chapter: chapters[i] });
      neededDepth--;
    }
  }
  return trail;
}

export interface ChapterNavigationState {
  currentIndex: number;
  total: number;
  prev: { index: number; chapter: AcademyChapter; numberLabel: string } | null;
  next: { index: number; chapter: AcademyChapter; numberLabel: string } | null;
  breadcrumb: Array<{ index: number; chapter: AcademyChapter }>;
}

/**
 * Resolves depth-first chronological navigation:
 * - Next goes to the first child -> next sibling -> next parent chapter when finishing the last sibling.
 * - Previous goes to the preceding article in reading chronology.
 */
export function getChapterNavigation(
  chapters: readonly AcademyChapter[],
  activeIndex: number
): ChapterNavigationState {
  const safeIndex = Math.max(0, Math.min(activeIndex, Math.max(0, chapters.length - 1)));
  const numbers = computeChapterNumbers(chapters);

  const prev =
    safeIndex > 0 && chapters[safeIndex - 1]
      ? {
          index: safeIndex - 1,
          chapter: chapters[safeIndex - 1],
          numberLabel: numbers[safeIndex - 1] || "",
        }
      : null;

  const next =
    safeIndex + 1 < chapters.length && chapters[safeIndex + 1]
      ? {
          index: safeIndex + 1,
          chapter: chapters[safeIndex + 1],
          numberLabel: numbers[safeIndex + 1] || "",
        }
      : null;

  return {
    currentIndex: safeIndex,
    total: chapters.length,
    prev,
    next,
    breadcrumb: getChapterBreadcrumb(chapters, safeIndex),
  };
}

/**
 * Converts chapter HTML to plain text for search, excerpts, and reading-time estimates.
 */
export function stripHtmlToPlainText(html: string): string {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|blockquote|tr)>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}
