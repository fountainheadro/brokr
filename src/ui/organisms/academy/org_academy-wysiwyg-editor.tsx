import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronRight,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Palette,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline,
  Undo2,
  X,
} from "lucide-react";
import {
  MAX_ACADEMY_CHAPTER_TITLE_LEN,
  type AcademyChapter,
} from "../../../core/academy/typ_academy";
import { stripHtmlToPlainText } from "../../../core/academy/utl_academy-tree";
import {
  sanitizeAcademyHtml,
  sanitizeSafeHref,
} from "../../../core/academy/utl_html-sanitizer";

const TEXT_COLORS = [
  { label: "Implicit", value: "#111827" },
  { label: "Bleumarin", value: "#051D35" },
  { label: "Auriu", value: "#9A723A" },
  { label: "Verde", value: "#15803D" },
  { label: "Roșu", value: "#B91C1C" },
  { label: "Gri", value: "#6B7280" },
];

const HIGHLIGHT_COLORS = [
  { label: "Fără evidențiere", value: "transparent" },
  { label: "Galben pal", value: "#FEF3C7" },
  { label: "Verde pal", value: "#DCFCE7" },
  { label: "Albastru pal", value: "#DBEAFE" },
  { label: "Roz pal", value: "#FCE7F3" },
];

export interface OrgAcademyWysiwygEditorProps {
  chapter: AcademyChapter | null;
  chapterNumber: string;
  chapterIndex: number;
  totalChapters: number;
  breadcrumb: Array<{ index: number; chapter: AcademyChapter }>;
  onSelectBreadcrumbIndex: (index: number) => void;
  onChangeTitle: (nextTitle: string) => void;
  onChangeHtml: (nextHtml: string) => void;
}

export const OrgAcademyWysiwygEditor: React.FC<OrgAcademyWysiwygEditorProps> = ({
  chapter,
  chapterNumber,
  chapterIndex,
  totalChapters,
  breadcrumb,
  onSelectBreadcrumbIndex,
  onChangeTitle,
  onChangeHtml,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const loadedChapterIdRef = useRef<string | null>(null);
  const savedRangeRef = useRef<Range | null>(null);

  const [blockFormat, setBlockFormat] = useState<string>("p");
  const [showTextColorMenu, setShowTextColorMenu] = useState(false);
  const [showHighlightMenu, setShowHighlightMenu] = useState(false);
  const [showLinkPopover, setShowLinkPopover] = useState(false);
  const [linkUrl, setLinkUrl] = useState("https://");
  const [linkError, setLinkError] = useState<string | null>(null);

  // Sync editor DOM cleanly only when switching to a different chapter
  useEffect(() => {
    const el = editorRef.current;
    if (!el || !chapter) return;
    if (loadedChapterIdRef.current !== chapter.id) {
      el.innerHTML = sanitizeAcademyHtml(chapter.contentHtml);
      loadedChapterIdRef.current = chapter.id;
      setShowLinkPopover(false);
      setShowTextColorMenu(false);
      setShowHighlightMenu(false);
    }
  }, [chapter?.id]);

  // Reset loaded ref if chapter becomes null
  useEffect(() => {
    if (!chapter) {
      loadedChapterIdRef.current = null;
    }
  }, [chapter]);

  const emitSanitizedHtml = () => {
    const el = editorRef.current;
    if (!el) return;
    const sanitized = sanitizeAcademyHtml(el.innerHTML);
    onChangeHtml(sanitized);
  };

  const saveCurrentSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  };

  const execCmd = (command: string, value?: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    try {
      document.execCommand(command, false, value);
    } catch {
      // ignore unsupported execCommand in exotic browsers
    }
    emitSanitizedHtml();
  };

  const handleBlockFormatChange = (tag: string) => {
    setBlockFormat(tag);
    execCmd("formatBlock", tag === "p" ? "<p>" : `<${tag}>`);
  };

  const handleOpenLinkPopover = () => {
    saveCurrentSelection();
    setLinkUrl("https://");
    setLinkError(null);
    setShowTextColorMenu(false);
    setShowHighlightMenu(false);
    setShowLinkPopover((prev) => !prev);
  };

  const handleInsertLink = (e: React.FormEvent) => {
    e.preventDefault();
    const safe = sanitizeSafeHref(linkUrl);
    if (!safe) {
      setLinkError("Introduceți un link valid care începe cu https://, http:// sau mailto:.");
      return;
    }
    restoreSelection();
    try {
      document.execCommand("createLink", false, safe);
      // Enforce target=_blank and rel=noopener noreferrer on inserted links
      const anchors = editorRef.current?.querySelectorAll("a");
      anchors?.forEach((a) => {
        a.setAttribute("target", "_blank");
        a.setAttribute("rel", "noopener noreferrer");
      });
    } catch {
      // ignore
    }
    emitSanitizedHtml();
    setShowLinkPopover(false);
    setLinkError(null);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const htmlData = e.clipboardData.getData("text/html");
    const plainText = e.clipboardData.getData("text/plain");
    if (htmlData) {
      const cleaned = sanitizeAcademyHtml(htmlData);
      document.execCommand("insertHTML", false, cleaned);
    } else if (plainText) {
      document.execCommand("insertText", false, plainText);
    }
    emitSanitizedHtml();
  };

  const stats = useMemo(() => {
    const plain = stripHtmlToPlainText(chapter?.contentHtml || "");
    const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
    const minutes = Math.max(1, Math.ceil(words / 200));
    return { words, minutes };
  }, [chapter?.contentHtml]);

  if (!chapter) {
    return (
      <div className="h-full flex items-center justify-center text-[14px] sm:text-sm text-gray-500 p-8">
        Selectează un capitol din stânga pentru a-i edita conținutul.
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-gray-100/70 min-w-0">
      {/* Microsoft Word-style Formatting Ribbon */}
      <div className="bg-white border-b border-gray-200 px-4 py-2 flex flex-wrap items-center gap-1 shrink-0 relative">
        {/* Block Style Selector */}
        <select
          aria-label="Stil paragraf"
          value={blockFormat}
          onChange={(e) => handleBlockFormatChange(e.target.value)}
          className="h-[40px] sm:h-7 px-2 pr-6 rounded border border-gray-200 bg-gray-50 text-[13px] sm:text-xs font-medium text-gray-700 hover:bg-gray-100 focus:outline-none focus:border-brand-gold cursor-pointer"
        >
          <option value="p">Paragraf</option>
          <option value="h1">Titlu 1</option>
          <option value="h2">Titlu 2</option>
          <option value="h3">Titlu 3</option>
          <option value="blockquote">Citat</option>
        </select>

        <span className="w-px h-5 bg-gray-200 mx-1" />

        {/* Inline Styles */}
        <ToolbarBtn title="Bold (Ctrl+B)" onClick={() => execCmd("bold")}>
          <Bold size={14} />
        </ToolbarBtn>
        <ToolbarBtn title="Italic (Ctrl+I)" onClick={() => execCmd("italic")}>
          <Italic size={14} />
        </ToolbarBtn>
        <ToolbarBtn title="Subliniat (Ctrl+U)" onClick={() => execCmd("underline")}>
          <Underline size={14} />
        </ToolbarBtn>
        <ToolbarBtn title="Tăiat" onClick={() => execCmd("strikeThrough")}>
          <Strikethrough size={14} />
        </ToolbarBtn>

        {/* Text Color */}
        <div className="relative">
          <ToolbarBtn
            title="Culoare text"
            active={showTextColorMenu}
            onClick={() => {
              saveCurrentSelection();
              setShowHighlightMenu(false);
              setShowLinkPopover(false);
              setShowTextColorMenu((prev) => !prev);
            }}
          >
            <Palette size={14} />
          </ToolbarBtn>
          {showTextColorMenu && (
            <div className="absolute left-0 top-full mt-1 z-30 bg-white border border-gray-200 rounded-md shadow-md p-2 flex items-center gap-1.5">
              {TEXT_COLORS.map((swatch) => (
                <button
                  key={swatch.value}
                  type="button"
                  title={swatch.label}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    restoreSelection();
                    execCmd("foreColor", swatch.value);
                    setShowTextColorMenu(false);
                  }}
                  style={{ backgroundColor: swatch.value }}
                  className="w-5 h-5 rounded-full border border-gray-300 cursor-pointer hover:scale-110 transition-transform"
                />
              ))}
            </div>
          )}
        </div>

        {/* Highlight Color */}
        <div className="relative">
          <ToolbarBtn
            title="Evidențiere text"
            active={showHighlightMenu}
            onClick={() => {
              saveCurrentSelection();
              setShowTextColorMenu(false);
              setShowLinkPopover(false);
              setShowHighlightMenu((prev) => !prev);
            }}
          >
            <Highlighter size={14} />
          </ToolbarBtn>
          {showHighlightMenu && (
            <div className="absolute left-0 top-full mt-1 z-30 bg-white border border-gray-200 rounded-md shadow-md p-2 flex items-center gap-1.5">
              {HIGHLIGHT_COLORS.map((swatch) => (
                <button
                  key={swatch.value}
                  type="button"
                  title={swatch.label}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    restoreSelection();
                    execCmd("hiliteColor", swatch.value);
                    setShowHighlightMenu(false);
                  }}
                  style={{
                    backgroundColor: swatch.value === "transparent" ? "#FFFFFF" : swatch.value,
                  }}
                  className="w-5 h-5 rounded border border-gray-300 cursor-pointer hover:scale-110 transition-transform flex items-center justify-center text-[12px] sm:text-[10px] text-gray-400"
                >
                  {swatch.value === "transparent" ? "×" : ""}
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="w-px h-5 bg-gray-200 mx-1" />

        {/* Lists & Quote */}
        <ToolbarBtn title="Listă cu puncte" onClick={() => execCmd("insertUnorderedList")}>
          <List size={14} />
        </ToolbarBtn>
        <ToolbarBtn title="Listă numerotată" onClick={() => execCmd("insertOrderedList")}>
          <ListOrdered size={14} />
        </ToolbarBtn>
        <ToolbarBtn title="Citat" onClick={() => execCmd("formatBlock", "<blockquote>")}>
          <Quote size={14} />
        </ToolbarBtn>

        <span className="w-px h-5 bg-gray-200 mx-1" />

        {/* Alignment */}
        <ToolbarBtn title="Aliniere stânga" onClick={() => execCmd("justifyLeft")}>
          <AlignLeft size={14} />
        </ToolbarBtn>
        <ToolbarBtn title="Centrat" onClick={() => execCmd("justifyCenter")}>
          <AlignCenter size={14} />
        </ToolbarBtn>
        <ToolbarBtn title="Aliniere dreapta" onClick={() => execCmd("justifyRight")}>
          <AlignRight size={14} />
        </ToolbarBtn>

        <span className="w-px h-5 bg-gray-200 mx-1" />

        {/* Link & Horizontal Rule */}
        <div className="relative">
          <ToolbarBtn
            title="Inserează link"
            active={showLinkPopover}
            onClick={handleOpenLinkPopover}
          >
            <Link2 size={14} />
          </ToolbarBtn>
          {showLinkPopover && (
            <form
              onSubmit={handleInsertLink}
              className="absolute left-0 top-full mt-1 z-30 w-72 bg-white border border-gray-200 rounded-md shadow-lg p-3 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-[13px] sm:text-xs font-semibold text-brand-navy">Inserează link</span>
                <button
                  type="button"
                  onClick={() => setShowLinkPopover(false)}
                  className="text-gray-400 hover:text-gray-600 cursor-pointer"
                >
                  <X size={13} />
                </button>
              </div>
              <input
                type="url"
                value={linkUrl}
                onChange={(e) => {
                  setLinkUrl(e.target.value);
                  setLinkError(null);
                }}
                placeholder="https://exemplu.ro"
                className="w-full h-[44px] sm:h-8 px-2.5 text-[13px] sm:text-xs border border-gray-300 rounded focus:outline-none focus:border-brand-gold"
              />
              {linkError && <p className="text-[13px] sm:text-[11px] text-red-600">{linkError}</p>}
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowLinkPopover(false)}
                  className="h-[40px] sm:h-7 px-2.5 text-[13px] sm:text-xs text-gray-600 hover:bg-gray-100 rounded cursor-pointer"
                >
                  Anulează
                </button>
                <button
                  type="submit"
                  className="h-[40px] sm:h-7 px-3 text-[13px] sm:text-xs font-medium bg-brand-navy text-white hover:bg-brand-navy-hover rounded cursor-pointer"
                >
                  Aplică
                </button>
              </div>
            </form>
          )}
        </div>

        <ToolbarBtn title="Linie separatoare" onClick={() => execCmd("insertHorizontalRule")}>
          <Minus size={14} />
        </ToolbarBtn>

        <span className="w-px h-5 bg-gray-200 mx-1" />

        {/* History & Clear Formatting */}
        <ToolbarBtn title="Anulează (Undo)" onClick={() => execCmd("undo")}>
          <Undo2 size={14} />
        </ToolbarBtn>
        <ToolbarBtn title="Refă (Redo)" onClick={() => execCmd("redo")}>
          <Redo2 size={14} />
        </ToolbarBtn>
        <ToolbarBtn title="Curăță formatarea" onClick={() => execCmd("removeFormat")}>
          <RemoveFormatting size={14} />
        </ToolbarBtn>
      </div>

      {/* Document Page Canvas */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-[840px] mx-auto bg-white border border-gray-200 rounded-lg shadow-2xs min-h-[540px] flex flex-col">
          {/* Document Header & Breadcrumb */}
          <div className="px-6 sm:px-10 pt-7 pb-4 border-b border-gray-100">
            {breadcrumb.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 text-[13px] sm:text-[11px] text-gray-400 mb-3">
                {breadcrumb.map((item, bIdx) => (
                  <React.Fragment key={item.chapter.id}>
                    {bIdx > 0 && <ChevronRight size={11} className="text-gray-300" />}
                    <button
                      type="button"
                      onClick={() => onSelectBreadcrumbIndex(item.index)}
                      className={`hover:text-brand-navy cursor-pointer truncate max-w-[200px] ${
                        bIdx === breadcrumb.length - 1 ? "text-brand-gold font-medium" : ""
                      }`}
                    >
                      {item.chapter.title || "Capitol"}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}

            <div className="flex items-baseline gap-2.5">
              <span className="text-[14px] sm:text-sm font-mono font-semibold text-brand-gold shrink-0">
                {chapterNumber}
              </span>
              <input
                type="text"
                value={chapter.title}
                maxLength={MAX_ACADEMY_CHAPTER_TITLE_LEN}
                onChange={(e) => onChangeTitle(e.target.value)}
                placeholder="Titlu capitol / pagină..."
                className="w-full font-title text-[25px] sm:text-2xl font-bold text-brand-navy placeholder:text-gray-300 bg-transparent border-0 focus:outline-none focus:ring-0 p-0"
              />
            </div>
          </div>

          {/* Rich Text Editable Document Body */}
          <div className="flex-1 px-6 sm:px-10 py-6">
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              role="textbox"
              aria-multiline="true"
              aria-label="Conținut capitol"
              onInput={emitSanitizedHtml}
              onBlur={emitSanitizedHtml}
              onPaste={handlePaste}
              data-placeholder="Începe să scrii conținutul acestui capitol ca într-un document Word..."
              className="min-h-[380px] text-[16px] sm:text-[14px] leading-relaxed text-gray-800 focus:outline-none empty:before:content-[attr(data-placeholder)] empty:before:text-gray-300 empty:before:pointer-events-none [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-brand-navy [&_h1]:mt-5 [&_h1]:mb-2.5 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-brand-navy [&_h2]:mt-4 [&_h2]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-brand-navy [&_h3]:mt-3.5 [&_h3]:mb-1.5 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-3 [&_li]:mb-1 [&_blockquote]:border-l-4 [&_blockquote]:border-brand-gold [&_blockquote]:pl-4 [&_blockquote]:py-1 [&_blockquote]:my-3 [&_blockquote]:italic [&_blockquote]:text-gray-600 [&_blockquote]:bg-gray-50/70 [&_a]:text-brand-navy [&_a]:underline [&_a]:decoration-brand-gold [&_hr]:my-5 [&_hr]:border-gray-200"
            />
          </div>

          {/* Document Footer Status Bar */}
          <div className="px-6 sm:px-10 py-2.5 border-t border-gray-100 bg-gray-50/60 rounded-b-lg flex items-center justify-between text-[13px] sm:text-[11px] text-gray-500">
            <span>
              Pagina {chapterIndex + 1} din {totalChapters}
            </span>
            <span className="tabular-nums">
              {stats.words} {stats.words === 1 ? "cuvânt" : "cuvinte"} &middot; ~{stats.minutes} min citire
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

interface ToolbarBtnProps {
  title: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

const ToolbarBtn: React.FC<ToolbarBtnProps> = ({ title, active, onClick, children }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    onMouseDown={(e) => e.preventDefault()}
    onClick={onClick}
    className={`w-[40px] sm:w-7 h-[40px] sm:h-7 inline-flex items-center justify-center rounded transition-colors cursor-pointer ${
      active
        ? "bg-brand-navy text-white"
        : "text-gray-600 hover:bg-gray-100 hover:text-brand-navy"
    }`}
  >
    {children}
  </button>
);
