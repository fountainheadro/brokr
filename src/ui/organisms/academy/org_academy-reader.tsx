import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  FileText,
  GraduationCap,
} from "lucide-react";
import type { AcademyGuide } from "../../../core/academy/typ_academy";
import {
  computeChapterNumbers,
  getChapterNavigation,
  normalizeChapterDepths,
  stripHtmlToPlainText,
} from "../../../core/academy/utl_academy-tree";
import { sanitizeAcademyHtml } from "../../../core/academy/utl_html-sanitizer";

export interface OrgAcademyReaderProps {
  guide: AcademyGuide;
  onBack: () => void;
}

export const OrgAcademyReader: React.FC<OrgAcademyReaderProps> = ({ guide, onBack }) => {
  const chapters = useMemo(() => normalizeChapterDepths(guide.chapters || []), [guide.chapters]);
  const chapterNumbers = useMemo(() => computeChapterNumbers(chapters), [chapters]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [visitedIds, setVisitedIds] = useState<Set<string>>(() =>
    new Set(chapters[0]?.id ? [chapters[0].id] : [])
  );
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Reset when switching guides
  useEffect(() => {
    setActiveIndex(0);
    setVisitedIds(new Set(chapters[0]?.id ? [chapters[0].id] : []));
  }, [guide.id, chapters]);

  // Mark visited & scroll reader cleanly to top on chapter navigation
  useEffect(() => {
    const active = chapters[activeIndex];
    if (active?.id) {
      setVisitedIds((prev) => {
        if (prev.has(active.id)) return prev;
        const next = new Set(prev);
        next.add(active.id);
        return next;
      });
    }
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [activeIndex, chapters]);

  const navState = useMemo(
    () => getChapterNavigation(chapters, activeIndex),
    [chapters, activeIndex]
  );

  const currentChapter = chapters[navState.currentIndex] || null;
  const sanitizedHtml = useMemo(
    () => sanitizeAcademyHtml(currentChapter?.contentHtml || ""),
    [currentChapter?.contentHtml]
  );

  const readingMinutes = useMemo(() => {
    const plain = stripHtmlToPlainText(sanitizedHtml);
    const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
    return Math.max(1, Math.ceil(words / 200));
  }, [sanitizedHtml]);

  const progressPercent =
    chapters.length > 0 ? Math.round(((navState.currentIndex + 1) / chapters.length) * 100) : 0;

  // Determine helpful contextual label for the "Următorul" button
  const nextRelationLabel = useMemo(() => {
    if (!navState.next || !currentChapter) return "Următorul";
    if (navState.next.chapter.depth > currentChapter.depth) {
      return "Sub-capitolul următor";
    }
    if (navState.next.chapter.depth < currentChapter.depth) {
      return "Secțiunea următoare";
    }
    return "Articolul următor";
  }, [navState.next, currentChapter]);

  return (
    <div className="h-full flex flex-col bg-gray-50 overflow-hidden">
      {/* Top Reader Bar */}
      <div className="bg-white border-b border-gray-200 px-5 h-12 shrink-0 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-medium text-gray-700 hover:text-[#051D35] cursor-pointer transition-colors shrink-0"
          >
            <ArrowLeft size={13} className="text-[#BE9662]" />
            <span>Înapoi la Academie</span>
          </button>
          <span className="h-4 w-px bg-gray-200 shrink-0" />
          <div className="flex items-center gap-2 min-w-0">
            <GraduationCap size={16} className="text-[#BE9662] shrink-0" />
            <h2 className="font-title text-sm font-semibold text-[#051D35] truncate">
              {guide.title}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-[11px] text-gray-500 tabular-nums">
            Pagina <strong className="text-[#051D35]">{navState.currentIndex + 1}</strong> din{" "}
            {chapters.length}
          </span>
          <div className="hidden sm:block w-24 h-1.5 bg-gray-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#BE9662] transition-all duration-200"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Split Layout: Left Hierarchical Table of Contents + Right Article Content */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {/* Left Table of Contents */}
        <aside className="w-full md:w-[280px] lg:w-[310px] shrink-0 bg-white border-b md:border-b-0 md:border-r border-gray-200 flex flex-col max-h-[210px] md:max-h-none overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between shrink-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
              <BookOpen size={13} className="text-[#BE9662]" />
              Cuprins ghid
            </span>
            <span className="text-[11px] text-gray-400 tabular-nums">
              {chapters.length} {chapters.length === 1 ? "capitol" : "capitole"}
            </span>
          </div>

          <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5">
            {chapters.map((ch, idx) => {
              const isActive = idx === navState.currentIndex;
              const isVisited = visitedIds.has(ch.id) && !isActive;
              const indentPx = ch.depth * 16;

              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  style={{ paddingLeft: `${10 + indentPx}px` }}
                  className={`w-full pr-3 py-2 rounded-md text-left flex items-start gap-2 transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[#051D35]/5 text-[#051D35] font-semibold border-l-2 border-l-[#BE9662]"
                      : "text-gray-600 hover:bg-gray-50 hover:text-[#051D35] border-l-2 border-l-transparent"
                  }`}
                >
                  <span
                    className={`text-[11px] font-mono tabular-nums mt-0.5 shrink-0 ${
                      isActive ? "text-[#BE9662] font-semibold" : "text-gray-400"
                    }`}
                  >
                    {chapterNumbers[idx]}
                  </span>
                  <span className="text-xs leading-snug flex-1 min-w-0 break-words">
                    {ch.title || "Capitol"}
                  </span>
                  {isVisited && (
                    <Check size={12} className="text-emerald-600 mt-0.5 shrink-0" />
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Scrollable Document Reader */}
        <div
          ref={scrollContainerRef}
          className="flex-1 min-w-0 overflow-y-auto px-4 sm:px-8 py-6"
        >
          {currentChapter ? (
            <div className="max-w-[840px] mx-auto space-y-6 pb-8">
              <article className="bg-white border border-gray-200 rounded-lg shadow-2xs overflow-hidden">
                {/* Chapter Header */}
                <div className="px-6 sm:px-10 pt-7 pb-5 border-b border-gray-100">
                  {navState.breadcrumb.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1 text-[11px] text-gray-400 mb-2.5">
                      {navState.breadcrumb.map((crumb, idx) => (
                        <React.Fragment key={crumb.chapter.id}>
                          {idx > 0 && <ChevronRight size={11} className="text-gray-300" />}
                          <button
                            type="button"
                            onClick={() => setActiveIndex(crumb.index)}
                            className={`hover:text-[#051D35] cursor-pointer ${
                              idx === navState.breadcrumb.length - 1
                                ? "text-[#BE9662] font-medium"
                                : ""
                            }`}
                          >
                            {crumb.chapter.title}
                          </button>
                        </React.Fragment>
                      ))}
                    </div>
                  )}

                  <div className="flex items-baseline gap-2.5">
                    <span className="text-sm font-mono font-semibold text-[#BE9662] shrink-0">
                      {chapterNumbers[navState.currentIndex]}
                    </span>
                    <h1 className="font-title text-2xl font-bold text-[#051D35] leading-snug">
                      {currentChapter.title || "Capitol"}
                    </h1>
                  </div>
                  <p className="text-[11px] text-gray-400 mt-2">
                    Timp estimat de citire: ~{readingMinutes} min
                  </p>
                </div>

                {/* Sanitized Rich-Text Content */}
                <div className="px-6 sm:px-10 py-7">
                  {sanitizedHtml && stripHtmlToPlainText(sanitizedHtml) ? (
                    <div
                      className="text-[14px] leading-relaxed text-gray-800 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-[#051D35] [&_h1]:mt-5 [&_h1]:mb-2.5 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-[#051D35] [&_h2]:mt-4 [&_h2]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-[#051D35] [&_h3]:mt-3.5 [&_h3]:mb-1.5 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-3 [&_li]:mb-1 [&_blockquote]:border-l-4 [&_blockquote]:border-[#BE9662] [&_blockquote]:pl-4 [&_blockquote]:py-1 [&_blockquote]:my-3 [&_blockquote]:italic [&_blockquote]:text-gray-600 [&_blockquote]:bg-gray-50/70 [&_a]:text-[#051D35] [&_a]:underline [&_a]:decoration-[#BE9662] [&_hr]:my-5 [&_hr]:border-gray-200"
                      dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
                    />
                  ) : (
                    <div className="py-10 text-center text-xs text-gray-400 flex flex-col items-center gap-2">
                      <FileText size={20} className="text-gray-300" />
                      <span>Acest capitol nu are conținut redactat încă.</span>
                    </div>
                  )}
                </div>
              </article>

              {/* Chronological Back / Next Navigation Bar at Bottom of Scroll */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {navState.prev ? (
                  <button
                    type="button"
                    onClick={() => setActiveIndex(navState.prev!.index)}
                    className="group bg-white border border-gray-200 hover:border-[#BE9662] rounded-lg px-4 py-3.5 text-left transition-all cursor-pointer shadow-2xs flex items-center gap-3"
                  >
                    <div className="w-8 h-8 rounded-md bg-gray-50 group-hover:bg-[#051D35] group-hover:text-white text-gray-500 flex items-center justify-center shrink-0 transition-colors">
                      <ArrowLeft size={15} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                        Înapoi
                      </p>
                      <p className="text-xs font-semibold text-[#051D35] truncate mt-0.5">
                        {navState.prev.numberLabel}. {navState.prev.chapter.title}
                      </p>
                    </div>
                  </button>
                ) : (
                  <div />
                )}

                {navState.next ? (
                  <button
                    type="button"
                    onClick={() => setActiveIndex(navState.next!.index)}
                    className="group bg-white border border-gray-200 hover:border-[#BE9662] rounded-lg px-4 py-3.5 text-right transition-all cursor-pointer shadow-2xs flex items-center justify-end gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#BE9662]">
                        {nextRelationLabel}
                      </p>
                      <p className="text-xs font-semibold text-[#051D35] truncate mt-0.5">
                        {navState.next.numberLabel}. {navState.next.chapter.title}
                      </p>
                    </div>
                    <div className="w-8 h-8 rounded-md bg-[#051D35] group-hover:bg-[#0a2b4a] text-white flex items-center justify-center shrink-0 transition-colors">
                      <ArrowRight size={15} />
                    </div>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onBack}
                    className="group bg-[#051D35] hover:bg-[#0a2b4a] text-white rounded-lg px-4 py-3.5 text-right transition-colors cursor-pointer shadow-2xs flex items-center justify-end gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#BE9662]">
                        Final ghid
                      </p>
                      <p className="text-xs font-semibold truncate mt-0.5">
                        Revino la toate materialele
                      </p>
                    </div>
                    <div className="w-8 h-8 rounded-md bg-white/10 text-[#BE9662] flex items-center justify-center shrink-0">
                      <Check size={15} />
                    </div>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-gray-400">
              Acest ghid nu conține capitole.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
