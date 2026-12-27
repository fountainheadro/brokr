import React, { useMemo, useRef, useState, useEffect, useCallback } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CornerDownRight,
  FileText,
  GripVertical,
  Plus,
  Trash2,
} from "lucide-react";
import { MAX_ACADEMY_CHAPTERS, MAX_ACADEMY_DEPTH, type AcademyChapter } from "../../../core/academy/typ_academy";
import {
  computeChapterNumbers,
  deleteChapterAt,
  getAllowedDropDepthRange,
  getDescendantCount,
  getSubtreeRange,
  indentChapter,
  moveChapterDown,
  moveChapterSubtree,
  moveChapterUp,
  outdentChapter,
} from "../../../core/academy/utl_academy-tree";

const INDENT_STEP_PX = 24;
const DRAG_ACTIVATION_THRESHOLD_PX = 5;

interface DragSession {
  sourceIndex: number;
  subtreeStart: number;
  subtreeEnd: number;
  subtreeMaxRelativeDepth: number;
  sourceDepth: number;
  startX: number;
  startY: number;
  pointerX: number;
  pointerY: number;
  active: boolean;
  targetInsertIndex: number;
  targetDepth: number;
}

export interface OrgAcademyChapterTreeProps {
  chapters: AcademyChapter[];
  activeChapterId: string | null;
  onSelectChapter: (chapterId: string) => void;
  onChangeChapters: (nextChapters: AcademyChapter[]) => void;
  onAddChapter: (asChildOfActive?: boolean) => void;
}

export const OrgAcademyChapterTree: React.FC<OrgAcademyChapterTreeProps> = ({
  chapters,
  activeChapterId,
  onSelectChapter,
  onChangeChapters,
  onAddChapter,
}) => {
  const [drag, setDrag] = useState<DragSession | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  dragRef.current = drag;

  const chaptersRef = useRef(chapters);
  chaptersRef.current = chapters;

  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const listContainerRef = useRef<HTMLDivElement>(null);

  const chapterNumbers = useMemo(() => computeChapterNumbers(chapters), [chapters]);

  const registerRowRef = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) {
      rowRefs.current.set(id, el);
    } else {
      rowRefs.current.delete(id);
    }
  }, []);

  const remainingDuringDrag = useMemo(() => {
    if (!drag || !drag.active) return chapters;
    return [
      ...chapters.slice(0, drag.subtreeStart),
      ...chapters.slice(drag.subtreeEnd + 1),
    ];
  }, [chapters, drag]);

  useEffect(() => {
    if (!drag) return;

    const handlePointerMove = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return;

      const dx = e.clientX - current.startX;
      const dy = e.clientY - current.startY;
      const activated =
        current.active ||
        Math.hypot(dx, dy) >= DRAG_ACTIVATION_THRESHOLD_PX;

      if (!activated) return;

      const list = chaptersRef.current;
      const remaining = [
        ...list.slice(0, current.subtreeStart),
        ...list.slice(current.subtreeEnd + 1),
      ];

      // Determine vertical insertion index in `remaining` based on pointer Y vs item midpoints
      let insertIdx = remaining.length;
      for (let i = 0; i < remaining.length; i++) {
        const el = rowRefs.current.get(remaining[i].id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        if (e.clientY < midY) {
          insertIdx = i;
          break;
        }
      }

      // WordPress-style horizontal drag right/left shifts parent/child depth live
      const depthShift = Math.round(dx / INDENT_STEP_PX);
      const rawDesiredDepth = current.sourceDepth + depthShift;
      const { minDepth, maxDepth } = getAllowedDropDepthRange(
        remaining,
        insertIdx,
        current.subtreeMaxRelativeDepth
      );
      const targetDepth = Math.max(minDepth, Math.min(rawDesiredDepth, maxDepth));

      setDrag((prev) =>
        prev
          ? {
              ...prev,
              active: true,
              pointerX: e.clientX,
              pointerY: e.clientY,
              targetInsertIndex: insertIdx,
              targetDepth,
            }
          : null
      );
    };

    const handlePointerUp = () => {
      const current = dragRef.current;
      setDrag(null);
      if (!current || !current.active) return;

      const next = moveChapterSubtree(
        chaptersRef.current,
        current.sourceIndex,
        current.targetInsertIndex,
        current.targetDepth
      );
      onChangeChapters(next);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [Boolean(drag), onChangeChapters]);

  const startDrag = (index: number, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const { start, end } = getSubtreeRange(chapters, index);
    const baseDepth = chapters[start].depth;
    let maxRel = 0;
    for (let i = start; i <= end; i++) {
      const rel = chapters[i].depth - baseDepth;
      if (rel > maxRel) maxRel = rel;
    }

    setDrag({
      sourceIndex: index,
      subtreeStart: start,
      subtreeEnd: end,
      subtreeMaxRelativeDepth: maxRel,
      sourceDepth: baseDepth,
      startX: e.clientX,
      startY: e.clientY,
      pointerX: e.clientX,
      pointerY: e.clientY,
      active: false,
      targetInsertIndex: start,
      targetDepth: baseDepth,
    });
  };

  const handleDelete = (index: number) => {
    if (chapters.length <= 1) return;
    const deletingId = chapters[index]?.id;
    const next = deleteChapterAt(chapters, index, false);
    onChangeChapters(next);
    if (deletingId === activeChapterId && next.length > 0) {
      const fallback = next[Math.max(0, index - 1)] || next[0];
      onSelectChapter(fallback.id);
    }
  };

  const draggedChapter = drag?.active ? chapters[drag.sourceIndex] : null;
  const draggedChildrenCount = drag?.active ? drag.subtreeEnd - drag.subtreeStart : 0;
  const canAddMore = chapters.length < MAX_ACADEMY_CHAPTERS;

  const renderDropPlaceholder = (slotIndex: number) => {
    if (!drag || !drag.active || drag.targetInsertIndex !== slotIndex) return null;
    const offsetPx = drag.targetDepth * INDENT_STEP_PX;
    return (
      <div
        key={`drop-slot-${slotIndex}`}
        style={{ marginLeft: `${offsetPx}px` }}
        className="my-1.5 h-[48px] sm:h-10 rounded-md border-2 border-dashed border-brand-gold bg-brand-gold/10 flex items-center justify-between px-3 text-[13px] sm:text-[11px] font-medium text-[#8a6534] transition-all duration-100 select-none"
      >
        <span className="truncate">
          {drag.targetDepth === 0
            ? "Capitol principal (nivel 1)"
            : `Sub-capitol (nivel ${drag.targetDepth + 1})`}
        </span>
        <span className="text-[12px] sm:text-[10px] uppercase tracking-wider font-semibold shrink-0 ml-2">
          Eliberează aici
        </span>
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col bg-gray-50/80 border-r border-gray-200 select-none">
      {/* Column Header */}
      <div className="px-4 py-3 bg-white border-b border-gray-200 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[13px] sm:text-xs font-semibold uppercase tracking-wider text-brand-navy">
              Structură & Capitole
            </h3>
            <p className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
              {chapters.length} {chapters.length === 1 ? "pagină" : "pagini"} în ghid
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={!canAddMore || !activeChapterId}
              onClick={() => onAddChapter(true)}
              title="Adaugă un sub-capitol copil sub pagina selectată"
              className="h-[40px] sm:h-7 px-2 inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-[11px] font-medium text-gray-700 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <CornerDownRight size={12} className="text-brand-gold" />
              <span>Sub-capitol</span>
            </button>
            <button
              type="button"
              disabled={!canAddMore}
              onClick={() => onAddChapter(false)}
              title="Adaugă un capitol principal nou"
              className="h-[40px] sm:h-7 px-2.5 inline-flex items-center gap-1 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-[13px] sm:text-[11px] font-medium text-white disabled:opacity-40 cursor-pointer transition-colors"
            >
              <Plus size={13} />
              <span>Capitol</span>
            </button>
          </div>
        </div>
        <p className="mt-2 text-[13px] sm:text-[11px] text-gray-500 bg-gray-50 border border-gray-200/80 rounded px-2.5 py-1.5 leading-snug">
          Trage <strong className="font-medium text-gray-700">sus/jos</strong> pentru ordine sau{" "}
          <strong className="font-medium text-gray-700">dreapta/stânga</strong> pentru a seta relația părinte &rsaquo; copil.
        </p>
      </div>

      {/* Scrollable WordPress-style Menu Tree */}
      <div
        ref={listContainerRef}
        className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5"
      >
        {drag?.active ? (
          <>
            {remainingDuringDrag.map((ch, remIdx) => {
              const originalIndex = chapters.findIndex((item) => item.id === ch.id);
              const numberLabel = originalIndex >= 0 ? chapterNumbers[originalIndex] : "";
              const isSelected = ch.id === activeChapterId;
              const offsetPx = ch.depth * INDENT_STEP_PX;

              return (
                <React.Fragment key={ch.id}>
                  {renderDropPlaceholder(remIdx)}
                  <div
                    ref={(el) => registerRowRef(ch.id, el)}
                    style={{ marginLeft: `${offsetPx}px` }}
                    className={`rounded-md border px-2.5 py-2 flex items-center gap-2 transition-colors ${
                      isSelected
                        ? "bg-white border-brand-gold shadow-2xs"
                        : "bg-white border-gray-200"
                    }`}
                  >
                    <GripVertical size={14} className="text-gray-300 shrink-0" />
                    <span className="text-[13px] sm:text-[11px] font-mono text-gray-400 shrink-0">
                      {numberLabel}
                    </span>
                    <span className="text-[13px] sm:text-xs font-medium text-brand-navy truncate">
                      {ch.title || "Capitol fără titlu"}
                    </span>
                  </div>
                </React.Fragment>
              );
            })}
            {renderDropPlaceholder(remainingDuringDrag.length)}
          </>
        ) : (
          chapters.map((ch, idx) => {
            const isSelected = ch.id === activeChapterId;
            const offsetPx = ch.depth * INDENT_STEP_PX;
            const descendants = getDescendantCount(chapters, idx);
            const canIndent =
              idx > 0 &&
              ch.depth <= chapters[idx - 1].depth &&
              ch.depth < MAX_ACADEMY_DEPTH;
            const canOutdent = ch.depth > 0;
            const canMoveUp = idx > 0;
            const canMoveDown = idx + descendants < chapters.length - 1;

            return (
              <div
                key={ch.id}
                ref={(el) => registerRowRef(ch.id, el)}
                style={{ marginLeft: `${offsetPx}px` }}
                className="relative group"
              >
                {/* Visual vertical tree connector for nested children */}
                {ch.depth > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -left-3.5 top-0 bottom-0 w-3 border-l border-b border-gray-300 rounded-bl-sm h-5 pointer-events-none"
                  />
                )}

                <div
                  onClick={() => onSelectChapter(ch.id)}
                  className={`rounded-md border transition-all cursor-pointer ${
                    isSelected
                      ? "bg-white border-brand-gold ring-1 ring-brand-gold/30 shadow-xs"
                      : "bg-white border-gray-200 hover:border-gray-300 hover:shadow-2xs"
                  }`}
                >
                  <div className="px-2 py-2 flex items-center gap-1.5">
                    {/* WordPress Drag Handle */}
                    <button
                      type="button"
                      onPointerDown={(e) => startDrag(idx, e)}
                      onClick={(e) => e.stopPropagation()}
                      title="Trage sus/jos pentru ordine, dreapta/stânga pentru nivel ierarhic"
                      aria-label={`Mută capitolul ${ch.title}`}
                      className="w-6 h-6 flex items-center justify-center rounded text-gray-400 hover:text-brand-navy hover:bg-gray-100 cursor-grab active:cursor-grabbing shrink-0 touch-none"
                    >
                      <GripVertical size={14} />
                    </button>

                    <FileText
                      size={13}
                      className={isSelected ? "text-brand-gold shrink-0" : "text-gray-400 shrink-0"}
                    />

                    <span
                      className={`text-[13px] sm:text-[11px] font-mono tabular-nums shrink-0 ${
                        isSelected ? "text-brand-gold font-semibold" : "text-gray-400"
                      }`}
                    >
                      {chapterNumbers[idx]}
                    </span>

                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-[13px] sm:text-xs truncate ${
                          isSelected ? "font-semibold text-brand-navy" : "font-medium text-gray-800"
                        }`}
                      >
                        {ch.title || "Capitol fără titlu"}
                      </p>
                    </div>

                    {descendants > 0 && (
                      <span
                        title={`${descendants} sub-capitole`}
                        className="text-[12px] sm:text-[10px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 tabular-nums shrink-0"
                      >
                        +{descendants}
                      </span>
                    )}
                  </div>

                  {/* Compact quick hierarchy & order controls (visible on hover or when active) */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={`px-2 pb-1.5 pt-0.5 border-t border-gray-100 flex items-center justify-between gap-1 ${
                      isSelected ? "flex" : "hidden group-hover:flex"
                    }`}
                  >
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        disabled={!canOutdent}
                        onClick={() => onChangeChapters(outdentChapter(chapters, idx))}
                        title="Mută spre stânga (nivel superior / părinte)"
                        className="w-6 h-6 inline-flex items-center justify-center rounded text-gray-500 hover:text-brand-navy hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowLeft size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={!canIndent}
                        onClick={() => onChangeChapters(indentChapter(chapters, idx))}
                        title="Mută spre dreapta (sub-capitol al elementului anterior)"
                        className="w-6 h-6 inline-flex items-center justify-center rounded text-gray-500 hover:text-brand-navy hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowRight size={12} />
                      </button>
                      <span className="w-px h-3.5 bg-gray-200 mx-0.5" />
                      <button
                        type="button"
                        disabled={!canMoveUp}
                        onClick={() => onChangeChapters(moveChapterUp(chapters, idx))}
                        title="Mută mai sus"
                        className="w-6 h-6 inline-flex items-center justify-center rounded text-gray-500 hover:text-brand-navy hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={!canMoveDown}
                        onClick={() => onChangeChapters(moveChapterDown(chapters, idx))}
                        title="Mută mai jos"
                        className="w-6 h-6 inline-flex items-center justify-center rounded text-gray-500 hover:text-brand-navy hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown size={12} />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-[12px] sm:text-[10px] text-gray-400">
                        {ch.depth === 0 ? "Principal" : `Nivel ${ch.depth + 1}`}
                      </span>
                      <button
                        type="button"
                        disabled={chapters.length <= 1}
                        onClick={() => handleDelete(idx)}
                        title={
                          chapters.length <= 1
                            ? "Ghidul trebuie să aibă cel puțin un capitol"
                            : "Șterge capitolul (sub-capitolele vor fi promovate un nivel)"
                        }
                        className="w-6 h-6 inline-flex items-center justify-center rounded text-gray-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Floating WordPress drag badge following cursor */}
      {drag?.active && draggedChapter && (
        <div
          style={{
            position: "fixed",
            left: `${drag.pointerX + 14}px`,
            top: `${drag.pointerY - 18}px`,
            zIndex: 9999,
          }}
          className="pointer-events-none bg-brand-navy text-white rounded-md shadow-lg px-3 py-2 flex items-center gap-2 max-w-[260px] border border-brand-gold/60"
        >
          <GripVertical size={13} className="text-brand-gold shrink-0" />
          <div className="min-w-0">
            <p className="text-[13px] sm:text-xs font-semibold truncate">
              {draggedChapter.title || "Capitol"}
            </p>
            <p className="text-[12px] sm:text-[10px] text-white/75">
              {drag.targetDepth === 0
                ? "Capitol principal"
                : `Sub-capitol nivel ${drag.targetDepth + 1}`}
              {draggedChildrenCount > 0 ? ` (+${draggedChildrenCount} copii)` : ""}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
