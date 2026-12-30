import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  RotateCcw,
  SlidersHorizontal,
  BookOpen,
  AlignLeft,
  FileText,
} from "lucide-react";
import type { StaffMember } from "../services/staffService";
import { StaffTagsPicker } from "./EntityTagPickers";
import type { BaseFilterTag } from "./ActiveFilterTagsBar";

export type AcademyPagesBucket = "" | "single" | "medium" | "large";

export interface AcademyFilters {
  title: string;
  description: string;
  content: string;
  authors: string[];
  pagesBucket: AcademyPagesBucket;
  dateFrom: string;
  dateTo: string;
}

export const DEFAULT_ACADEMY_FILTERS: AcademyFilters = {
  title: "",
  description: "",
  content: "",
  authors: [],
  pagesBucket: "",
  dateFrom: "",
  dateTo: "",
};

const PAGES_BUCKET_OPTIONS: Array<{ value: AcademyPagesBucket; label: string }> = [
  { value: "", label: "Toate" },
  { value: "single", label: "1 pagină" },
  { value: "medium", label: "2–5 pagini" },
  { value: "large", label: "6+ pagini" },
];

const PAGES_BUCKET_LABELS: Record<Exclude<AcademyPagesBucket, "">, string> = {
  single: "1 pagină",
  medium: "2–5 pagini",
  large: "6+ pagini",
};

export interface AcademyActiveFilterTag extends BaseFilterTag {
  remove: (prev: AcademyFilters) => AcademyFilters;
}

export function countActiveAcademyFilters(f: AcademyFilters): number {
  let count = 0;
  if (f.title.trim()) count += 1;
  if (f.description.trim()) count += 1;
  if (f.content.trim()) count += 1;
  if (f.authors.length > 0) count += f.authors.length;
  if (f.pagesBucket) count += 1;
  if (f.dateFrom || f.dateTo) count += 1;
  return count;
}

export function buildAcademyActiveFilterTags(f: AcademyFilters): AcademyActiveFilterTag[] {
  const tags: AcademyActiveFilterTag[] = [];

  if (f.title.trim()) {
    tags.push({
      id: "title",
      label: `Titlu: ${f.title.trim()}`,
      remove: (prev) => ({ ...prev, title: "" }),
    });
  }

  if (f.description.trim()) {
    tags.push({
      id: "description",
      label: `Descriere: ${f.description.trim()}`,
      remove: (prev) => ({ ...prev, description: "" }),
    });
  }

  if (f.content.trim()) {
    tags.push({
      id: "content",
      label: `Conținut: ${f.content.trim()}`,
      remove: (prev) => ({ ...prev, content: "" }),
    });
  }

  for (const author of f.authors) {
    tags.push({
      id: `author:${author}`,
      label: `Autor: ${author}`,
      remove: (prev) => ({ ...prev, authors: prev.authors.filter((a) => a !== author) }),
    });
  }

  if (f.pagesBucket) {
    tags.push({
      id: "pagesBucket",
      label: `Pagini: ${PAGES_BUCKET_LABELS[f.pagesBucket]}`,
      remove: (prev) => ({ ...prev, pagesBucket: "" }),
    });
  }

  if (f.dateFrom || f.dateTo) {
    const label =
      f.dateFrom && f.dateTo
        ? `Dată: ${f.dateFrom} – ${f.dateTo}`
        : f.dateFrom
          ? `Dată ≥ ${f.dateFrom}`
          : `Dată ≤ ${f.dateTo}`;
    tags.push({
      id: "dateRange",
      label,
      remove: (prev) => ({ ...prev, dateFrom: "", dateTo: "" }),
    });
  }

  return tags;
}

function cloneAcademyFilters(f: AcademyFilters): AcademyFilters {
  return {
    ...DEFAULT_ACADEMY_FILTERS,
    ...f,
    authors: [...(f.authors || [])],
  };
}

export interface AcademyFilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  filters: AcademyFilters;
  onChange: (next: AcademyFilters) => void;
  onReset: () => void;
  staffMembers?: StaffMember[];
  extraAuthorNames?: string[];
}

export const AcademyFilterDrawer: React.FC<AcademyFilterDrawerProps> = ({
  isOpen,
  onClose,
  filters,
  onChange,
  onReset: _onReset,
  staffMembers = [],
  extraAuthorNames = [],
}) => {
  const [draftFilters, setDraftFilters] = useState<AcademyFilters>(() =>
    cloneAcademyFilters(filters)
  );
  const activeCount = countActiveAcademyFilters(draftFilters);

  useEffect(() => {
    if (isOpen) {
      setDraftFilters(cloneAcademyFilters(filters));
    }
  }, [isOpen, filters]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const handleResetDraft = () => {
    setDraftFilters(cloneAcademyFilters(DEFAULT_ACADEMY_FILTERS));
  };

  const handleApplyFilters = () => {
    onChange(cloneAcademyFilters(draftFilters));
    onClose();
  };

  const handleEnterApply = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleApplyFilters();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[300]">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/30 backdrop-blur-xs"
          />

          {/* Right Drawer (matching ProfileDrawer look & feel on mobile) */}
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
            className="fixed inset-y-0 right-0 w-[calc(100vw-3.5rem)] md:w-[30%] md:min-w-[320px] md:max-w-[30%] bg-white shadow-2xl z-[301] flex flex-col border-l border-gray-200 font-sans"
          >
            {/* Header */}
            <div className="h-[64px] sm:h-14 px-4 sm:px-5 border-b border-gray-200 flex items-center justify-between gap-2 shrink-0 bg-white select-none">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 sm:w-7 sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/15 flex items-center justify-center text-brand-navy shrink-0">
                  <SlidersHorizontal size={14} />
                </span>
                <h3 className="text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                  Filtrare Academie
                </h3>
                {activeCount > 0 && (
                  <span className="text-[13px] sm:text-[11px] font-normal px-2 py-0.5 rounded bg-brand-navy/10 text-brand-navy tabular-nums shrink-0">
                    {activeCount}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer shrink-0 focus:outline-none"
                title="Închide meniul"
                aria-label="Închide meniul"
              >
                <X size={15} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar">
              {/* 1. Titlu material */}
              <div className="space-y-1.5">
                <label className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  Titlu material
                </label>
                <div className="relative">
                  <BookOpen
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={draftFilters.title}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, title: e.target.value }))
                    }
                    onKeyDown={handleEnterApply}
                    placeholder="ex. Ghid de onboarding..."
                    className="w-full h-[44px] sm:h-8 pl-8 pr-7 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                  {draftFilters.title && (
                    <button
                      type="button"
                      onClick={() => setDraftFilters((prev) => ({ ...prev, title: "" }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                      title="Șterge filtrul"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* 3. Descriere */}
              <div className="space-y-1.5">
                <label className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  Descriere
                </label>
                <div className="relative">
                  <AlignLeft
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={draftFilters.description}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, description: e.target.value }))
                    }
                    onKeyDown={handleEnterApply}
                    placeholder="Caută în descrierea materialului..."
                    className="w-full h-[44px] sm:h-8 pl-8 pr-7 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                  {draftFilters.description && (
                    <button
                      type="button"
                      onClick={() => setDraftFilters((prev) => ({ ...prev, description: "" }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                      title="Șterge filtrul"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* 4. Conținut / Capitole */}
              <div className="space-y-1.5">
                <label className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  Conținut / Capitole
                </label>
                <div className="relative">
                  <FileText
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={draftFilters.content}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, content: e.target.value }))
                    }
                    onKeyDown={handleEnterApply}
                    placeholder="Caută în titluri de capitole sau conținut..."
                    className="w-full h-[44px] sm:h-8 pl-8 pr-7 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                  {draftFilters.content && (
                    <button
                      type="button"
                      onClick={() => setDraftFilters((prev) => ({ ...prev, content: "" }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                      title="Șterge filtrul"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* 5. Autor (matching StaffTagsPicker layout in Contacte / Leads) */}
              <StaffTagsPicker
                label="Autor"
                staffMembers={staffMembers}
                extraNames={extraAuthorNames}
                selectedNames={draftFilters.authors}
                onChange={(nextNames) =>
                  setDraftFilters((prev) => ({ ...prev, authors: nextNames }))
                }
              />

              {/* 6. Data actualizării (interval, matching Contacte / Calendar date range) */}
              <div className="space-y-1.5">
                <span className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  Data actualizării
                </span>
                <div className="grid grid-cols-1 gap-2">
                  <input
                    type="date"
                    value={draftFilters.dateFrom}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, dateFrom: e.target.value }))
                    }
                    aria-label="Data de la"
                    className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                  <input
                    type="date"
                    value={draftFilters.dateTo}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, dateTo: e.target.value }))
                    }
                    aria-label="Data până la"
                    className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                </div>
              </div>

              {/* 7. Număr pagini / capitole */}
              <div className="space-y-1.5">
                <span className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  Număr pagini
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {PAGES_BUCKET_OPTIONS.map((opt) => {
                    const isActive = draftFilters.pagesBucket === opt.value;
                    return (
                      <button
                        key={opt.value || "__all__"}
                        type="button"
                        onClick={() =>
                          setDraftFilters((prev) => ({ ...prev, pagesBucket: opt.value }))
                        }
                        className={`h-[40px] sm:h-7 px-2.5 text-[14px] sm:text-[12px] font-normal rounded-md border transition-colors cursor-pointer ${
                          isActive
                            ? "bg-brand-navy text-white border-brand-navy font-medium"
                            : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 hover:border-gray-300"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer pinned at base */}
            <div className="p-4 border-t border-gray-200 bg-gray-50/80 shrink-0 flex items-center justify-between gap-2">
              {activeCount > 0 ? (
                <button
                  type="button"
                  onClick={handleResetDraft}
                  className="h-[44px] sm:h-8 px-3 flex items-center gap-1.5 text-[14px] sm:text-[12px] font-normal text-gray-600 hover:text-brand-navy bg-white border border-gray-200 hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                >
                  <RotateCcw size={12} />
                  <span>Resetează</span>
                </button>
              ) : (
                <span className="text-[13px] sm:text-[11px] text-gray-400">
                  Selectează filtrele dorite
                </span>
              )}

              <button
                type="button"
                onClick={handleApplyFilters}
                className="h-[44px] sm:h-8 px-4 text-[14px] sm:text-[12px] font-semibold bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md transition-colors cursor-pointer shadow-xs"
              >
                Aplică filtrare
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
