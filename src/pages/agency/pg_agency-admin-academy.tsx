import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "react-hot-toast";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  FileEdit,
  GraduationCap,
  Loader2,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { CmpAgencyAdminLayout } from "../../ui/agency/cmp_agency-admin-layout";
import { MolPageHeaderBar } from "../../ui/molecules/common/mol_page-header-bar";
import { AtmPrimaryActionButton } from "../../ui/atoms/common/atm_primary-action-button";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import { academyService } from "../../services/academyService";
import { isAbortError } from "../../lib/apiAuth";
import {
  MAX_ACADEMY_CHAPTERS,
  MAX_ACADEMY_DEPTH,
  MAX_ACADEMY_GUIDE_SUMMARY_LEN,
  MAX_ACADEMY_GUIDE_TITLE_LEN,
  type AcademyChapter,
  type AcademyGuide,
  type AcademyGuideStatus,
} from "../../core/academy/typ_academy";
import {
  computeChapterNumbers,
  createChapterId,
  getChapterBreadcrumb,
  getSubtreeRange,
  normalizeChapterDepths,
} from "../../core/academy/utl_academy-tree";
import { OrgAcademyChapterTree } from "../../ui/organisms/academy/org_academy-chapter-tree";
import { OrgAcademyWysiwygEditor } from "../../ui/organisms/academy/org_academy-wysiwyg-editor";

function createInitialChapter(title = "Introducere"): AcademyChapter {
  return {
    id: createChapterId(),
    title,
    depth: 0,
    contentHtml: "<p></p>",
    updatedAt: new Date().toISOString(),
  };
}

function formatDateTimeRo(iso: string): string {
  const ms = Date.parse(iso || "");
  if (!Number.isFinite(ms)) return "—";
  return new Date(ms).toLocaleDateString("ro-RO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export interface PgAgencyAdminAcademyProps {
  embedded?: boolean;
  /** Optional guide (and chapter) selected from Administrativ search to open directly in studio */
  initialGuideToEdit?: { guide: AcademyGuide; chapterId?: string; requestId: number } | null;
}

export const PgAgencyAdminAcademy: React.FC<PgAgencyAdminAcademyProps> = ({
  embedded = false,
  initialGuideToEdit = null,
}) => {
  const { tenantContext } = useTenantContext();
  const tenantId = tenantContext?.tenantId || "";

  const [guides, setGuides] = useState<AcademyGuide[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Active editor state (null = list of guides)
  const [editingGuide, setEditingGuide] = useState<AcademyGuide | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftSummary, setDraftSummary] = useState("");
  const [draftStatus, setDraftStatus] = useState<AcademyGuideStatus>("published");
  const [draftChapters, setDraftChapters] = useState<AcademyChapter[]>([]);
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  // Inline delete confirmation modal
  const [pendingDeleteGuide, setPendingDeleteGuide] = useState<AcademyGuide | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadGuides = useCallback(async () => {
    if (!tenantId) {
      setGuides([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const list = await academyService.listGuides({
        tenantId,
        includeDrafts: true,
      });
      setGuides(list);
    } catch (err) {
      if (isAbortError(err)) return;
      console.error("[PgAgencyAdminAcademy] Failed to load guides:", err);
      toast.error("Nu s-au putut încărca ghidurile Academiei.");
    } finally {
      setIsLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void loadGuides();
  }, [loadGuides]);

  const openNewGuideStudio = () => {
    const firstChapter = createInitialChapter("Capitolul 1 — Introducere");
    setEditingGuide(null);
    setIsCreatingNew(true);
    setDraftTitle("");
    setDraftSummary("");
    setDraftStatus("published");
    setDraftChapters([firstChapter]);
    setActiveChapterId(firstChapter.id);
    setIsDirty(false);
  };

  const openExistingGuideStudio = (guide: AcademyGuide) => {
    const chapters =
      guide.chapters.length > 0
        ? normalizeChapterDepths(guide.chapters)
        : [createInitialChapter("Capitolul 1")];
    setEditingGuide(guide);
    setIsCreatingNew(false);
    setDraftTitle(guide.title);
    setDraftSummary(guide.summary || "");
    setDraftStatus(guide.status);
    setDraftChapters(chapters);
    setActiveChapterId(chapters[0]?.id || null);
    setIsDirty(false);
  };

  useEffect(() => {
    const req = initialGuideToEdit;
    if (!req?.guide) return;
    const guide = req.guide;
    const chapters =
      guide.chapters.length > 0
        ? normalizeChapterDepths(guide.chapters)
        : [createInitialChapter("Capitolul 1")];
    setEditingGuide(guide);
    setIsCreatingNew(false);
    setDraftTitle(guide.title);
    setDraftSummary(guide.summary || "");
    setDraftStatus(guide.status);
    setDraftChapters(chapters);
    const matchedChapter = req.chapterId
      ? chapters.find((ch) => ch.id === req.chapterId)
      : undefined;
    setActiveChapterId(matchedChapter?.id || chapters[0]?.id || null);
    setIsDirty(false);
  }, [initialGuideToEdit]);

  const closeStudio = () => {
    setEditingGuide(null);
    setIsCreatingNew(false);
    setIsDirty(false);
  };

  const handleAddChapter = useCallback(
    (asChildOfActive = false) => {
      setDraftChapters((prev) => {
        if (prev.length >= MAX_ACADEMY_CHAPTERS) {
          toast.error(`Un ghid poate avea maxim ${MAX_ACADEMY_CHAPTERS} capitole.`);
          return prev;
        }
        const now = new Date().toISOString();
        const activeIdx = prev.findIndex((c) => c.id === activeChapterId);

        if (asChildOfActive && activeIdx >= 0) {
          const parent = prev[activeIdx];
          const childDepth = Math.min(MAX_ACADEMY_DEPTH, parent.depth + 1);
          const { end } = getSubtreeRange(prev, activeIdx);
          const newChild: AcademyChapter = {
            id: createChapterId(),
            title: `Sub-capitol nou`,
            depth: childDepth,
            contentHtml: "<p></p>",
            updatedAt: now,
          };
          const next = normalizeChapterDepths([
            ...prev.slice(0, end + 1),
            newChild,
            ...prev.slice(end + 1),
          ]);
          setActiveChapterId(newChild.id);
          return next;
        }

        const newRoot: AcademyChapter = {
          id: createChapterId(),
          title: `Capitol ${prev.filter((c) => c.depth === 0).length + 1}`,
          depth: 0,
          contentHtml: "<p></p>",
          updatedAt: now,
        };
        const next = normalizeChapterDepths([...prev, newRoot]);
        setActiveChapterId(newRoot.id);
        return next;
      });
      setIsDirty(true);
    },
    [activeChapterId]
  );

  const handleChaptersChange = useCallback((nextChapters: AcademyChapter[]) => {
    setDraftChapters(nextChapters);
    setIsDirty(true);
  }, []);

  const handleActiveChapterTitleChange = useCallback(
    (nextTitle: string) => {
      if (!activeChapterId) return;
      setDraftChapters((prev) =>
        prev.map((ch) =>
          ch.id === activeChapterId
            ? { ...ch, title: nextTitle, updatedAt: new Date().toISOString() }
            : ch
        )
      );
      setIsDirty(true);
    },
    [activeChapterId]
  );

  const handleActiveChapterHtmlChange = useCallback(
    (nextHtml: string) => {
      if (!activeChapterId) return;
      setDraftChapters((prev) =>
        prev.map((ch) =>
          ch.id === activeChapterId
            ? { ...ch, contentHtml: nextHtml, updatedAt: new Date().toISOString() }
            : ch
        )
      );
      setIsDirty(true);
    },
    [activeChapterId]
  );

  const handleSaveGuide = async () => {
    const cleanTitle = draftTitle.trim();
    if (!cleanTitle) {
      toast.error("Introduceți un titlu pentru ghid înainte de salvare.");
      return;
    }
    if (draftChapters.length === 0) {
      toast.error("Adăugați cel puțin un capitol în ghid.");
      return;
    }
    if (!tenantId) {
      toast.error("Contextul agenției nu este activ.");
      return;
    }

    setIsSaving(true);
    try {
      const normalized = normalizeChapterDepths(draftChapters);
      if (editingGuide) {
        const updated = await academyService.updateGuide(tenantId, editingGuide, {
          title: cleanTitle,
          summary: draftSummary.trim(),
          status: draftStatus,
          chapters: normalized,
        });
        setEditingGuide(updated);
        setDraftChapters(updated.chapters);
        setGuides((prev) =>
          prev
            .map((g) => (g.id === updated.id ? updated : g))
            .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
        );
        setIsDirty(false);
        toast.success("Ghidul a fost actualizat și salvat.");
      } else {
        const created = await academyService.createGuide(tenantId, {
          title: cleanTitle,
          summary: draftSummary.trim(),
          status: draftStatus,
          chapters: normalized,
        });
        setEditingGuide(created);
        setIsCreatingNew(false);
        setDraftChapters(created.chapters);
        setGuides((prev) => [created, ...prev]);
        setIsDirty(false);
        toast.success("Ghidul a fost salvat în Academie.");
      }
    } catch (err: any) {
      console.error("[PgAgencyAdminAcademy] Save failed:", err);
      toast.error(err?.message || "Nu s-a putut salva ghidul.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteGuide || !tenantId) return;
    setIsDeleting(true);
    try {
      await academyService.deleteGuide(tenantId, pendingDeleteGuide.id);
      setGuides((prev) => prev.filter((g) => g.id !== pendingDeleteGuide.id));
      if (editingGuide?.id === pendingDeleteGuide.id) {
        closeStudio();
      }
      toast.success("Ghidul a fost șters.");
      setPendingDeleteGuide(null);
    } catch (err: any) {
      console.error("[PgAgencyAdminAcademy] Delete failed:", err);
      toast.error(err?.message || "Nu s-a putut șterge ghidul.");
    } finally {
      setIsDeleting(false);
    }
  };

  const isInStudio = isCreatingNew || Boolean(editingGuide);
  const chapterNumbers = useMemo(() => computeChapterNumbers(draftChapters), [draftChapters]);
  const activeChapterIndex = useMemo(() => {
    const idx = draftChapters.findIndex((c) => c.id === activeChapterId);
    return idx >= 0 ? idx : 0;
  }, [draftChapters, activeChapterId]);

  const activeChapter = draftChapters[activeChapterIndex] || null;
  const activeBreadcrumb = useMemo(
    () => getChapterBreadcrumb(draftChapters, activeChapterIndex),
    [draftChapters, activeChapterIndex]
  );

  const newGuideButton = (
    <button
      type="button"
      onClick={openNewGuideStudio}
      className="h-[44px] sm:h-8 px-3 inline-flex items-center gap-1.5 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold cursor-pointer transition-colors shadow-2xs"
    >
      <Plus size={14} />
      <span>Ghid nou</span>
    </button>
  );

  const bodyContent = (
    <>
      {isInStudio ? (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-white">
          {/* Studio Top Control Bar */}
          <div className="px-4 py-2.5 border-b border-gray-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 flex-1 min-w-[260px]">
              <button
                type="button"
                onClick={closeStudio}
                className="h-[44px] sm:h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-gray-200 text-[13px] sm:text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer shrink-0"
              >
                <ArrowLeft size={14} />
                <span>Toate ghidurile</span>
              </button>

              <div className="flex-1 min-w-0 grid grid-cols-1 lg:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={draftTitle}
                  maxLength={MAX_ACADEMY_GUIDE_TITLE_LEN}
                  onChange={(e) => {
                    setDraftTitle(e.target.value);
                    setIsDirty(true);
                  }}
                  placeholder="Titlul materialului / ghidului (ex: Ghid Onboarding Agenți)..."
                  className="h-[44px] sm:h-8 px-3 text-[13px] sm:text-xs font-semibold text-brand-navy bg-gray-50 border border-gray-200 rounded-md focus:bg-white focus:outline-none focus:border-brand-gold"
                />
                <input
                  type="text"
                  value={draftSummary}
                  maxLength={MAX_ACADEMY_GUIDE_SUMMARY_LEN}
                  onChange={(e) => {
                    setDraftSummary(e.target.value);
                    setIsDirty(true);
                  }}
                  placeholder="Descriere scurtă opțională (afișată pe cardul din Academie)..."
                  className="h-[44px] sm:h-8 px-3 text-[13px] sm:text-xs text-gray-700 bg-gray-50 border border-gray-200 rounded-md focus:bg-white focus:outline-none focus:border-brand-gold"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isDirty && (
                <span className="text-[13px] sm:text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-1 rounded">
                  Modificări nesalvate
                </span>
              )}

              <select
                aria-label="Status publicare ghid"
                value={draftStatus}
                onChange={(e) => {
                  setDraftStatus(e.target.value === "draft" ? "draft" : "published");
                  setIsDirty(true);
                }}
                className="h-[44px] sm:h-8 px-2.5 rounded-md border border-gray-200 bg-white text-[13px] sm:text-xs font-medium text-gray-700 focus:outline-none focus:border-brand-gold cursor-pointer"
              >
                <option value="published">Publicat (vizibil echipei)</option>
                <option value="draft">Ciornă (doar admin)</option>
              </select>

              {editingGuide && (
                <button
                  type="button"
                  onClick={() => setPendingDeleteGuide(editingGuide)}
                  title="Șterge ghidul"
                  className="h-[44px] sm:h-8 w-[44px] sm:w-8 inline-flex items-center justify-center rounded-md border border-gray-200 text-gray-500 hover:text-red-600 hover:bg-red-50 hover:border-red-200 cursor-pointer transition-colors"
                >
                  <Trash2 size={14} />
                </button>
              )}

              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSaveGuide()}
                className="h-[44px] sm:h-8 px-4 inline-flex items-center gap-1.5 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold disabled:opacity-60 cursor-pointer transition-colors shadow-2xs"
              >
                {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>Salvează ghidul</span>
              </button>
            </div>
          </div>

          {/* 2-Column Workspace: Left WordPress Tree Builder + Right Word WYSIWYG Editor */}
          <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
            <div className="w-full md:w-[340px] lg:w-[380px] shrink-0 h-[280px] md:h-full overflow-hidden">
              <OrgAcademyChapterTree
                chapters={draftChapters}
                activeChapterId={activeChapter?.id || null}
                onSelectChapter={setActiveChapterId}
                onChangeChapters={handleChaptersChange}
                onAddChapter={handleAddChapter}
              />
            </div>

            <div className="flex-1 min-w-0 min-h-0 overflow-hidden">
              <OrgAcademyWysiwygEditor
                chapter={activeChapter}
                chapterNumber={chapterNumbers[activeChapterIndex] || "1"}
                chapterIndex={activeChapterIndex}
                totalChapters={draftChapters.length}
                breadcrumb={activeBreadcrumb}
                onSelectBreadcrumbIndex={(idx) => {
                  const target = draftChapters[idx];
                  if (target) setActiveChapterId(target.id);
                }}
                onChangeTitle={handleActiveChapterTitleChange}
                onChangeHtml={handleActiveChapterHtmlChange}
              />
            </div>
          </div>
        </div>
      ) : (
        /* Guides Overview List in Agency Admin */
        <div className="space-y-4">
          {isLoading ? (
            <div className="bg-white border border-gray-200 rounded-lg p-12 flex items-center justify-center">
              <Loader2 size={20} className="animate-spin text-brand-gold" />
            </div>
          ) : guides.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-lg p-10 text-center flex flex-col items-center">
              <div className="w-12 h-12 rounded-lg bg-brand-navy/5 border border-brand-navy/10 flex items-center justify-center text-brand-gold mb-4">
                <GraduationCap size={24} />
              </div>
              <h3 className="font-title text-[16px] sm:text-base font-semibold text-brand-navy">
                Nu există încă niciun ghid în Academie
              </h3>
              <p className="text-[13px] sm:text-xs text-gray-500 mt-1.5 max-w-md">
                Creează primul material de instruire cu capitole ordonate ierarhic și pagini formatate bogat. După salvare, va apărea automat în secțiunea <strong>Academie</strong> pentru întreaga echipă.
              </p>
              <button
                type="button"
                onClick={openNewGuideStudio}
                className="mt-5 h-[48px] sm:h-9 px-4 inline-flex items-center gap-2 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold cursor-pointer transition-colors"
              >
                <Plus size={14} />
                <span>Creează primul ghid</span>
              </button>
            </div>
          ) : (
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                      <th className="px-4 py-3">Titlu Ghid</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Capitole</th>
                      <th className="px-4 py-3">Autor</th>
                      <th className="px-4 py-3">Actualizat</th>
                      <th className="px-4 py-3 text-right">Acțiuni</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-[13px] sm:text-xs">
                    {guides.map((guide) => (
                      <tr
                        key={guide.id}
                        onClick={() => openExistingGuideStudio(guide)}
                        className="hover:bg-gray-50/80 transition-colors cursor-pointer"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-start gap-2.5">
                            <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-md bg-brand-navy/5 flex items-center justify-center text-brand-gold shrink-0 mt-0.5">
                              <BookOpen size={15} />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-brand-navy truncate max-w-md">
                                {guide.title}
                              </p>
                              {guide.summary && (
                                <p className="text-[13px] sm:text-[11px] text-gray-500 truncate max-w-md mt-0.5">
                                  {guide.summary}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {guide.status === "published" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[13px] sm:text-[11px] font-medium">
                              <CheckCircle2 size={11} />
                              Publicat
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-gray-100 text-gray-600 border border-gray-200 text-[13px] sm:text-[11px] font-medium">
                              <FileEdit size={11} />
                              Ciornă
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-gray-700 font-medium">
                          {guide.chapters.length}
                        </td>
                        <td className="px-4 py-3 text-gray-600">{guide.authorName}</td>
                        <td className="px-4 py-3 text-gray-500 tabular-nums">
                          {formatDateTimeRo(guide.updatedAt)}
                        </td>
                        <td
                          className="px-4 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openExistingGuideStudio(guide)}
                              className="h-[40px] sm:h-7 px-2.5 rounded border border-gray-200 bg-white hover:bg-gray-50 text-brand-navy font-medium cursor-pointer"
                            >
                              Editează
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteGuide(guide)}
                              title="Șterge ghid"
                              className="h-[40px] sm:h-7 w-[40px] sm:w-7 inline-flex items-center justify-center rounded border border-gray-200 text-gray-400 hover:text-red-600 hover:bg-red-50 hover:border-red-200 cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {pendingDeleteGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => !isDeleting && setPendingDeleteGuide(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-lg border border-gray-200 shadow-xl p-6 space-y-4"
          >
            <h3 className="font-title text-[16px] sm:text-base font-semibold text-brand-navy">
              Ștergi ghidul „{pendingDeleteGuide.title}”?
            </h3>
            <p className="text-[13px] sm:text-xs text-gray-600 leading-relaxed">
              Această acțiune va elimina definitiv ghidul și toate cele{" "}
              <strong>{pendingDeleteGuide.chapters.length}</strong> capitole ale sale din Academie.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setPendingDeleteGuide(null)}
                className="h-[44px] sm:h-8 px-3 rounded-md border border-gray-200 text-[13px] sm:text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Anulează
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="h-[44px] sm:h-8 px-3.5 inline-flex items-center gap-1.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-[13px] sm:text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {isDeleting && <Loader2 size={13} className="animate-spin" />}
                <span>Șterge definitiv</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  if (embedded) {
    if (isInStudio) {
      return (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white">
          {bodyContent}
        </div>
      );
    }
    return (
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-gray-50">
        <MolPageHeaderBar
          icon={<GraduationCap size={16} className="text-brand-gold shrink-0" />}
          title="Academie"
          titleClassName="text-gray-900"
          totalCount={guides.length}
          countSuffix={guides.length === 1 ? "ghid" : "ghiduri"}
          rightSlot={<AtmPrimaryActionButton label="Ghid nou" onClick={openNewGuideStudio} />}
        />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar bg-gray-50">
          <div className="max-w-5xl mx-auto">{bodyContent}</div>
        </main>
      </div>
    );
  }

  return (
    <CmpAgencyAdminLayout
      title="Academie — Editor Ghiduri"
      fullBleed={isInStudio}
      rightActions={!isInStudio ? newGuideButton : undefined}
    >
      {bodyContent}
    </CmpAgencyAdminLayout>
  );
};
