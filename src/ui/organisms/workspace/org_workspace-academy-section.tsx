import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  GraduationCap,
  Loader2,
  RotateCcw,
  User,
} from "lucide-react";
import { academyService } from "../../../services/academyService";
import { isAbortError } from "../../../lib/apiAuth";
import type { StaffMember } from "../../../services/staffService";
import type { AcademyGuide } from "../../../core/academy/typ_academy";
import { stripHtmlToPlainText } from "../../../core/academy/utl_academy-tree";
import { MolPageHeaderBar } from "../../molecules/common/mol_page-header-bar";
import { MolFilterTriggerButton } from "../../molecules/common/mol_filter-trigger-button";
import { AtmViewModeSelect, type ListViewMode } from "../../atoms/common/atm_view-mode-select";
import {
  AtmSortableTh,
  toggleTableSort,
  type TableSortState,
} from "../../atoms/common/atm_sortable-th";
import { ActiveFilterTagsBar } from "../../../components/ActiveFilterTagsBar";
import {
  AcademyFilterDrawer,
  DEFAULT_ACADEMY_FILTERS,
  buildAcademyActiveFilterTags,
  countActiveAcademyFilters,
  type AcademyFilters,
} from "../../../components/AcademyFilterDrawer";
import { normalizeRoText } from "../../../utils/olxFilterUtils";
import { RESPONSIVE_CARD_GRID_COLS } from "../../../utils/responsiveCardGrid";
import { OrgAcademyReader } from "../academy/org_academy-reader";
import {
  useEntityNavigation,
  isMeaningfulPersonLabel,
} from "../../../core/crm/ctx_entity-navigation";

const ACADEMY_VIEW_MODE_STORAGE_KEY = "brokr_academy_view_mode";

type AcademySortKey = "title" | "chapters" | "authorName" | "updatedAt";

export interface AcademyDeepLinkTarget {
  guideId: string;
  chapterId?: string;
}

export interface OrgWorkspaceAcademySectionProps {
  tenantId?: string;
  staffMembers?: StaffMember[];
  focusedTarget?: AcademyDeepLinkTarget | null;
  onConsumeFocusedTarget?: () => void;
}

function formatDateRo(iso: string): string {
  const ms = Date.parse(iso || "");
  if (!Number.isFinite(ms)) return "—";
  return new Date(ms).toLocaleDateString("ro-RO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function toIsoDateYmd(iso: string): string {
  const ms = Date.parse(iso || "");
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getGuideExcerpt(guide: AcademyGuide): string {
  if (guide.summary?.trim()) return guide.summary.trim();
  const firstWithContent = guide.chapters.find((c) => stripHtmlToPlainText(c.contentHtml));
  if (firstWithContent) {
    const plain = stripHtmlToPlainText(firstWithContent.contentHtml);
    return plain.length > 140 ? `${plain.slice(0, 140)}…` : plain;
  }
  return guide.chapters.length > 0
    ? `Include ${guide.chapters.length} ${guide.chapters.length === 1 ? "capitol" : "capitole"} structurate.`
    : "Material de instruire al agenției.";
}

export const OrgWorkspaceAcademySection: React.FC<OrgWorkspaceAcademySectionProps> = ({
  tenantId,
  staffMembers = [],
  focusedTarget = null,
  onConsumeFocusedTarget,
}) => {
  const entityNav = useEntityNavigation();
  const [guides, setGuides] = useState<AcademyGuide[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filters, setFilters] = useState<AcademyFilters>({ ...DEFAULT_ACADEMY_FILTERS });
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [selectedGuide, setSelectedGuide] = useState<AcademyGuide | null>(null);
  const [selectedChapterId, setSelectedChapterId] = useState<string | undefined>(undefined);
  const [sortState, setSortState] = useState<TableSortState<AcademySortKey>>({
    key: "updatedAt",
    direction: "desc",
  });

  const [viewMode, setViewMode] = useState<ListViewMode>(() => {
    try {
      const saved = localStorage.getItem(ACADEMY_VIEW_MODE_STORAGE_KEY);
      return saved === "table" ? "table" : "cards";
    } catch {
      return "cards";
    }
  });

  const handleViewModeChange = (next: ListViewMode) => {
    setViewMode(next);
    try {
      localStorage.setItem(ACADEMY_VIEW_MODE_STORAGE_KEY, next);
    } catch {
      // ignore storage restrictions
    }
  };

  const fetchGuides = useCallback(async () => {
    if (!tenantId) {
      setGuides([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const list = await academyService.listGuides({
        tenantId,
        includeDrafts: false,
      });
      setGuides(list);
      setSelectedGuide((prev) => (prev ? list.find((g) => g.id === prev.id) || null : null));
    } catch (err) {
      if (isAbortError(err)) return;
      console.error("[OrgWorkspaceAcademySection] Failed to load guides:", err);
    } finally {
      setIsLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void fetchGuides();
    const unsub = academyService.subscribeUpdates(() => {
      void fetchGuides();
    });
    return () => unsub();
  }, [fetchGuides]);

  // Open target guide & chapter automatically when navigated from an Academy notification
  useEffect(() => {
    if (!focusedTarget?.guideId || guides.length === 0) return;
    const matched = guides.find((g) => g.id === focusedTarget.guideId);
    if (matched) {
      setSelectedGuide(matched);
      setSelectedChapterId(focusedTarget.chapterId);
      onConsumeFocusedTarget?.();
    }
  }, [focusedTarget, guides, onConsumeFocusedTarget]);

  const handleSort = (key: AcademySortKey) => {
    setSortState((prev) => toggleTableSort(prev, key));
  };

  const extraAuthorNames = useMemo(() => {
    const names = new Set<string>();
    for (const g of guides) {
      if (g.authorName?.trim()) names.add(g.authorName.trim());
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, "ro"));
  }, [guides]);

  const activeFilterCount = useMemo(() => countActiveAcademyFilters(filters), [filters]);
  const activeFilterTags = useMemo(() => buildAcademyActiveFilterTags(filters), [filters]);

  const filteredAndSortedGuides = useMemo(() => {
    const titleQuery = normalizeRoText(filters.title);
    const descQuery = normalizeRoText(filters.description);
    const contentQuery = normalizeRoText(filters.content);
    const normalizedAuthors = filters.authors.map((a) => normalizeRoText(a));

    const filtered = guides.filter((g) => {
      const titleNorm = normalizeRoText(g.title || "");
      const summaryNorm = normalizeRoText(g.summary || "");
      const authorNorm = normalizeRoText(g.authorName || "");
      const chaptersTextNorm = contentQuery
        ? normalizeRoText(
            g.chapters
              .map((ch) => `${ch.title || ""} ${stripHtmlToPlainText(ch.contentHtml)}`)
              .join(" ")
          )
        : "";

      if (titleQuery && !titleNorm.includes(titleQuery)) return false;

      if (descQuery && !summaryNorm.includes(descQuery)) return false;

      if (contentQuery && !chaptersTextNorm.includes(contentQuery)) return false;

      if (normalizedAuthors.length > 0) {
        const matchedAuthor =
          Boolean(authorNorm) &&
          normalizedAuthors.some((a) => authorNorm.includes(a) || a.includes(authorNorm));
        if (!matchedAuthor) return false;
      }

      if (filters.pagesBucket) {
        const count = g.chapters.length;
        if (filters.pagesBucket === "single" && count !== 1) return false;
        if (filters.pagesBucket === "medium" && (count < 2 || count > 5)) return false;
        if (filters.pagesBucket === "large" && count < 6) return false;
      }

      if (filters.dateFrom || filters.dateTo) {
        const guideDate = toIsoDateYmd(g.updatedAt || g.createdAt);
        if (!guideDate) return false;
        if (filters.dateFrom && guideDate < filters.dateFrom) return false;
        if (filters.dateTo && guideDate > filters.dateTo) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortState.key === "title") {
        cmp = a.title.localeCompare(b.title, "ro");
      } else if (sortState.key === "chapters") {
        cmp = a.chapters.length - b.chapters.length;
      } else if (sortState.key === "authorName") {
        cmp = (a.authorName || "").localeCompare(b.authorName || "", "ro");
      } else {
        cmp = (Date.parse(a.updatedAt) || 0) - (Date.parse(b.updatedAt) || 0);
      }
      return sortState.direction === "asc" ? cmp : -cmp;
    });
  }, [guides, filters, sortState]);

  if (selectedGuide) {
    return (
      <OrgAcademyReader
        guide={selectedGuide}
        initialChapterId={selectedChapterId}
        onBack={() => {
          setSelectedGuide(null);
          setSelectedChapterId(undefined);
        }}
      />
    );
  }

  return (
    <div className="h-full flex flex-col bg-gray-50 overflow-hidden">
      <MolPageHeaderBar
        icon={<GraduationCap size={16} className="text-brand-gold shrink-0" />}
        title="Academie"
        totalCount={filteredAndSortedGuides.length}
        countSuffix={filteredAndSortedGuides.length === 1 ? "material" : "materiale"}
        rightSlot={
          <div className="flex items-center justify-end gap-2 min-w-0">
            <ActiveFilterTagsBar
              tags={activeFilterTags}
              onRemoveTag={(tag) => setFilters((prev) => tag.remove(prev))}
              onOpenDrawer={() => setIsFilterOpen(true)}
            />
            <MolFilterTriggerButton
              size="sm"
              isOpen={isFilterOpen}
              activeCount={activeFilterCount}
              title="Filtrare materiale Academie"
              onClick={() => setIsFilterOpen((prev) => !prev)}
            />
            <AtmViewModeSelect value={viewMode} onChange={handleViewModeChange} size="sm" />
          </div>
        }
      />

      <AcademyFilterDrawer
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters({ ...DEFAULT_ACADEMY_FILTERS })}
        staffMembers={staffMembers}
        extraAuthorNames={extraAuthorNames}
      />

      <div className="flex-1 overflow-y-auto p-6">
        {isLoading ? (
          <div className="h-64 flex items-center justify-center">
            <Loader2 size={20} className="animate-spin text-brand-gold" />
          </div>
        ) : filteredAndSortedGuides.length === 0 ? (
          <div className="max-w-lg mx-auto mt-10 bg-white border border-gray-200 rounded-lg p-10 text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-lg bg-brand-navy/5 border border-brand-navy/10 flex items-center justify-center text-brand-gold mb-4">
              <GraduationCap size={24} />
            </div>
            <h3 className="font-title text-[16px] sm:text-base font-semibold text-brand-navy">
              {activeFilterCount > 0
                ? "Niciun material nu corespunde filtrelor"
                : "Academia agenției nu are încă materiale publicate"}
            </h3>
            <p className="text-[13px] sm:text-xs text-gray-500 mt-1.5 leading-relaxed">
              {activeFilterCount > 0
                ? "Ajustează sau resetează filtrele active pentru a vedea toate materialele disponibile."
                : "Administratorul agenției poate crea și publica ghiduri interactive cu capitole structurate din zona de Administrare Agenție."}
            </p>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => setFilters({ ...DEFAULT_ACADEMY_FILTERS })}
                className="mt-5 h-[44px] sm:h-8 px-3.5 inline-flex items-center gap-1.5 rounded-md bg-white border border-gray-200 hover:bg-gray-100 text-[13px] sm:text-xs font-semibold text-brand-navy cursor-pointer transition-colors"
              >
                <RotateCcw size={12} />
                <span>Resetează filtrele</span>
              </button>
            )}
          </div>
        ) : viewMode === "cards" ? (
          <div className={`grid ${RESPONSIVE_CARD_GRID_COLS} gap-4`}>
            {filteredAndSortedGuides.map((guide) => {
              const rootChaptersCount = guide.chapters.filter((c) => c.depth === 0).length;
              return (
                <div
                  key={guide.id}
                  onClick={() => setSelectedGuide(guide)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedGuide(guide);
                    }
                  }}
                  className="group bg-white border border-gray-200 hover:border-brand-gold rounded-lg overflow-hidden shadow-2xs hover:shadow-md transition-all cursor-pointer flex flex-col"
                >
                  <div className="p-4 flex-1 flex flex-col">
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-md bg-brand-navy/5 border border-brand-navy/10 flex items-center justify-center text-brand-gold shrink-0">
                        <GraduationCap size={18} />
                      </div>
                      <span className="text-[13px] sm:text-[11px] font-medium px-2 py-0.5 rounded bg-gray-100 text-gray-600 tabular-nums shrink-0">
                        {guide.chapters.length}{" "}
                        {guide.chapters.length === 1 ? "pagină" : "pagini"}
                      </span>
                    </div>

                    <h3 className="font-title text-[17px] sm:text-[15px] font-semibold text-brand-navy group-hover:text-brand-navy-hover leading-snug line-clamp-2">
                      {guide.title}
                    </h3>

                    <p className="text-[13px] sm:text-xs text-gray-500 leading-relaxed mt-2 line-clamp-3 flex-1">
                      {getGuideExcerpt(guide)}
                    </p>

                    <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between gap-2 text-[13px] sm:text-[11px] text-gray-400">
                      <span className="inline-flex items-center gap-1 truncate">
                        <BookOpen size={12} className="text-brand-gold shrink-0" />
                        <span>
                          {rootChaptersCount}{" "}
                          {rootChaptersCount === 1 ? "capitol principal" : "capitole principale"}
                        </span>
                      </span>
                      <span className="tabular-nums shrink-0">
                        {formatDateRo(guide.updatedAt)}
                      </span>
                    </div>
                  </div>

                  <div className="px-4 py-2.5 bg-gray-50/80 border-t border-gray-100 flex items-center justify-between text-[13px] sm:text-xs font-semibold text-brand-navy group-hover:bg-brand-navy group-hover:text-white transition-colors">
                    <span>Deschide ghidul</span>
                    <ArrowRight size={14} className="text-brand-gold" />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white border border-gray-200 rounded-lg overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                    <AtmSortableTh<AcademySortKey>
                      label="Titlu material"
                      sortKey="title"
                      activeSort={sortState}
                      onSort={handleSort}
                    />
                    <AtmSortableTh<AcademySortKey>
                      label="Capitole / Pagini"
                      sortKey="chapters"
                      activeSort={sortState}
                      onSort={handleSort}
                    />
                    <AtmSortableTh<AcademySortKey>
                      label="Autor"
                      sortKey="authorName"
                      activeSort={sortState}
                      onSort={handleSort}
                    />
                    <AtmSortableTh<AcademySortKey>
                      label="Actualizat"
                      sortKey="updatedAt"
                      activeSort={sortState}
                      onSort={handleSort}
                    />
                    <th className="px-4 py-2.5 text-right text-[13px] sm:text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                      Acțiune
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-[13px] sm:text-xs">
                  {filteredAndSortedGuides.map((guide) => (
                    <tr
                      key={guide.id}
                      onClick={() => setSelectedGuide(guide)}
                      className="hover:bg-gray-50/90 transition-colors cursor-pointer"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-start gap-2.5">
                          <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-md bg-brand-navy/5 flex items-center justify-center text-brand-gold shrink-0 mt-0.5">
                            <GraduationCap size={16} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-brand-navy truncate max-w-md">
                              {guide.title}
                            </p>
                            <p className="text-[13px] sm:text-[11px] text-gray-500 truncate max-w-md mt-0.5">
                              {getGuideExcerpt(guide)}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-gray-700 font-medium">
                        {guide.chapters.length}{" "}
                        {guide.chapters.length === 1 ? "pagină" : "pagini"}
                      </td>
                      <td className="px-4 py-3 text-gray-600" onClick={(e) => e.stopPropagation()}>
                        {entityNav.isAvailable && isMeaningfulPersonLabel(guide.authorName) ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              entityNav.openStaff({
                                userId: guide.authorUid,
                                name: guide.authorName,
                              });
                            }}
                            className="inline-flex items-center gap-1.5 hover:text-brand-navy hover:underline cursor-pointer text-left"
                            title={`Deschide detalii membru: ${guide.authorName}`}
                          >
                            <User size={12} className="text-gray-400 shrink-0" />
                            <span>{guide.authorName}</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            <User size={12} className="text-gray-400 shrink-0" />
                            <span>{guide.authorName}</span>
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-500 tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar size={12} className="text-gray-400" />
                          {formatDateRo(guide.updatedAt)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedGuide(guide);
                          }}
                          className="h-[40px] sm:h-7 px-3 inline-flex items-center gap-1.5 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-semibold cursor-pointer transition-colors"
                        >
                          <span>Citește</span>
                          <ArrowRight size={12} className="text-brand-gold" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
