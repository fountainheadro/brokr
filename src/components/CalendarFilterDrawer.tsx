import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  RotateCcw,
  SlidersHorizontal,
  Search,
  User,
  Phone,
  Building2,
  Clock,
  FileText,
} from "lucide-react";
import { ACTIVITY_TYPES, type ActivityStatus, type ActivityType } from "../services/activityService";
import type { BaseFilterTag } from "./ActiveFilterTagsBar";
import { CalendarAgentDropdown, type CalendarAgentOption } from "./CalendarAgentDropdown";

export interface CalendarFilters {
  searchText: string;
  types: ActivityType[];
  clientName: string;
  clientPhone: string;
  propertyId: string;
  dateFrom: string;
  dateTo: string;
  hourFrom: string;
  hourTo: string;
  notes: string;
  statuses: ActivityStatus[];
}

export const DEFAULT_CALENDAR_FILTERS: CalendarFilters = {
  searchText: "",
  types: [],
  clientName: "",
  clientPhone: "",
  propertyId: "",
  dateFrom: "",
  dateTo: "",
  hourFrom: "",
  hourTo: "",
  notes: "",
  statuses: [],
};

export const CALENDAR_ACTIVITY_TYPE_OPTIONS: Array<{ value: ActivityType; label: string }> =
  ACTIVITY_TYPES.map((t) => ({ value: t, label: t }));

export const CALENDAR_STATUS_OPTIONS: Array<{ value: ActivityStatus; label: string }> = [
  { value: "Programată", label: "Programată" },
  { value: "Realizată", label: "Realizată" },
  { value: "Anulată", label: "Anulată" },
];

export interface CalendarActiveFilterTag extends BaseFilterTag {
  remove: (prev: CalendarFilters) => CalendarFilters;
}

export function countActiveCalendarFilters(f: CalendarFilters): number {
  let count = 0;
  if (f.searchText.trim()) count += 1;
  if (f.types.length > 0) count += f.types.length;
  if (f.clientName.trim()) count += 1;
  if (f.clientPhone.trim()) count += 1;
  if (f.propertyId.trim()) count += 1;
  if (f.dateFrom || f.dateTo) count += 1;
  if (f.hourFrom || f.hourTo) count += 1;
  if (f.notes.trim()) count += 1;
  if (f.statuses.length > 0) count += f.statuses.length;
  return count;
}

export function buildCalendarActiveFilterTags(f: CalendarFilters): CalendarActiveFilterTag[] {
  const tags: CalendarActiveFilterTag[] = [];

  if (f.searchText.trim()) {
    tags.push({
      id: "searchText",
      label: `Căutare: ${f.searchText.trim()}`,
      remove: (prev) => ({ ...prev, searchText: "" }),
    });
  }

  for (const t of f.types) {
    tags.push({
      id: `type:${t}`,
      label: `Tip: ${t}`,
      remove: (prev) => ({ ...prev, types: prev.types.filter((x) => x !== t) }),
    });
  }

  if (f.clientName.trim()) {
    tags.push({
      id: "clientName",
      label: `Client: ${f.clientName.trim()}`,
      remove: (prev) => ({ ...prev, clientName: "" }),
    });
  }

  if (f.clientPhone.trim()) {
    tags.push({
      id: "clientPhone",
      label: `Telefon: ${f.clientPhone.trim()}`,
      remove: (prev) => ({ ...prev, clientPhone: "" }),
    });
  }

  if (f.propertyId.trim()) {
    tags.push({
      id: "propertyId",
      label: `Proprietate: ${f.propertyId.trim()}`,
      remove: (prev) => ({ ...prev, propertyId: "" }),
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

  if (f.hourFrom || f.hourTo) {
    const label =
      f.hourFrom && f.hourTo
        ? `Oră: ${f.hourFrom} – ${f.hourTo}`
        : f.hourFrom
          ? `Oră ≥ ${f.hourFrom}`
          : `Oră ≤ ${f.hourTo}`;
    tags.push({
      id: "hourRange",
      label,
      remove: (prev) => ({ ...prev, hourFrom: "", hourTo: "" }),
    });
  }

  if (f.notes.trim()) {
    tags.push({
      id: "notes",
      label: `Observații: ${f.notes.trim()}`,
      remove: (prev) => ({ ...prev, notes: "" }),
    });
  }

  for (const s of f.statuses) {
    tags.push({
      id: `status:${s}`,
      label: `Status: ${s}`,
      remove: (prev) => ({ ...prev, statuses: prev.statuses.filter((x) => x !== s) }),
    });
  }

  return tags;
}

interface CalendarFilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  filters: CalendarFilters;
  onChange: (next: CalendarFilters) => void;
  onReset: () => void;
  agents?: CalendarAgentOption[];
  selectedAgentKey?: string;
  defaultAgentKey?: string;
  onAgentChange?: (nextKey: string) => void;
  isLoadingAgents?: boolean;
}

function cloneCalendarFilters(f: CalendarFilters): CalendarFilters {
  return {
    ...DEFAULT_CALENDAR_FILTERS,
    ...f,
    types: [...(f.types || [])],
    statuses: [...(f.statuses || [])],
  };
}

export const CalendarFilterDrawer: React.FC<CalendarFilterDrawerProps> = ({
  isOpen,
  onClose,
  filters,
  onChange,
  onReset: _onReset,
  agents = [],
  selectedAgentKey = "all",
  defaultAgentKey = "all",
  onAgentChange,
  isLoadingAgents = false,
}) => {
  const [draftFilters, setDraftFilters] = useState<CalendarFilters>(() =>
    cloneCalendarFilters(filters)
  );
  const [draftAgentKey, setDraftAgentKey] = useState<string>(selectedAgentKey);
  const hasCustomAgent = Boolean(
    onAgentChange && draftAgentKey && defaultAgentKey && draftAgentKey !== defaultAgentKey
  );
  const activeCount = countActiveCalendarFilters(draftFilters) + (hasCustomAgent ? 1 : 0);

  useEffect(() => {
    if (isOpen) {
      setDraftFilters(cloneCalendarFilters(filters));
      setDraftAgentKey(selectedAgentKey);
    }
  }, [isOpen, filters, selectedAgentKey]);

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

  const toggleType = (val: ActivityType) => {
    setDraftFilters((prev) => {
      const next = prev.types.includes(val)
        ? prev.types.filter((t) => t !== val)
        : [...prev.types, val];
      return { ...prev, types: next };
    });
  };

  const toggleStatus = (val: ActivityStatus) => {
    setDraftFilters((prev) => {
      const next = prev.statuses.includes(val)
        ? prev.statuses.filter((s) => s !== val)
        : [...prev.statuses, val];
      return { ...prev, statuses: next };
    });
  };

  const handleResetDraft = () => {
    setDraftFilters(cloneCalendarFilters(DEFAULT_CALENDAR_FILTERS));
    if (onAgentChange) {
      setDraftAgentKey(defaultAgentKey);
    }
  };

  const handleApplyFilters = () => {
    onChange(cloneCalendarFilters(draftFilters));
    if (onAgentChange) {
      onAgentChange(draftAgentKey);
    }
    onClose();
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
                  Filtrare Activități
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
              {/* 1. Text de căutat (matches Leads filter drawer) */}
              <div className="space-y-1.5">
                <label className="block text-[14px] sm:text-[12px] leading-4 font-semibold text-brand-navy">
                  Text de căutat
                </label>
                <div className="relative">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={draftFilters.searchText}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, searchText: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleApplyFilters();
                      }
                    }}
                    placeholder="Caută după client, ID (#P...), zonă, agent..."
                    className="w-full h-[44px] sm:h-8 pl-8 pr-7 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                  {draftFilters.searchText && (
                    <button
                      type="button"
                      onClick={() => setDraftFilters((prev) => ({ ...prev, searchText: "" }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                      title="Șterge căutarea"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* 2. Agent (moved from calendar toolbar) */}
              {onAgentChange && (
                <div className="space-y-1.5">
                  <label className="block text-[14px] sm:text-[12px] leading-4 font-semibold text-brand-navy">
                    Agent
                  </label>
                  <CalendarAgentDropdown
                    agents={agents}
                    value={draftAgentKey}
                    onChange={setDraftAgentKey}
                    isLoading={isLoadingAgents}
                    size="md"
                    fullWidth
                  />
                </div>
              )}

              {/* 3. Tip Activitate */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[14px] sm:text-[12px] font-semibold text-brand-navy">Tip Activitate</span>
                  {draftFilters.types.length > 0 && (
                    <span className="text-[13px] sm:text-[11px] font-normal text-brand-gold tabular-nums">
                      {draftFilters.types.length} selectate
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CALENDAR_ACTIVITY_TYPE_OPTIONS.map((opt) => {
                    const isSelected = draftFilters.types.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleType(opt.value)}
                        className={`h-[40px] sm:h-7 px-2.5 text-[14px] sm:text-[12px] font-normal rounded-md border transition-colors cursor-pointer ${
                          isSelected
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

              {/* 2. Nume Client */}
              <div className="space-y-1.5">
                <label className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  Nume Client
                </label>
                <div className="relative">
                  <User
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={draftFilters.clientName}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, clientName: e.target.value }))
                    }
                    placeholder="ex. Maria Ionescu"
                    className="w-full h-[44px] sm:h-8 pl-8 pr-7 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                  {draftFilters.clientName && (
                    <button
                      type="button"
                      onClick={() => setDraftFilters((prev) => ({ ...prev, clientName: "" }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                      title="Șterge filtrul"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* 3. Telefon Client */}
              <div className="space-y-1.5">
                <label className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  Telefon Client
                </label>
                <div className="relative">
                  <Phone
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="tel"
                    value={draftFilters.clientPhone}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, clientPhone: e.target.value }))
                    }
                    placeholder="07xxxxxxxx"
                    className="w-full h-[44px] sm:h-8 pl-8 pr-7 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors tabular-nums"
                  />
                  {draftFilters.clientPhone && (
                    <button
                      type="button"
                      onClick={() => setDraftFilters((prev) => ({ ...prev, clientPhone: "" }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                      title="Șterge filtrul"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* 4. ID Proprietate */}
              <div className="space-y-1.5">
                <label className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  ID Proprietate
                </label>
                <div className="relative">
                  <Building2
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={draftFilters.propertyId}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, propertyId: e.target.value }))
                    }
                    placeholder="ex. P17246 sau ID"
                    className="w-full h-[44px] sm:h-8 pl-8 pr-7 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                  {draftFilters.propertyId && (
                    <button
                      type="button"
                      onClick={() => setDraftFilters((prev) => ({ ...prev, propertyId: "" }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                      title="Șterge filtrul"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* Data (interval) */}
              <div className="space-y-1.5">
                <span className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">Data</span>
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

              {/* 7. Ora (interval) */}
              <div className="space-y-1.5">
                <span className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">Ora</span>
                <div className="grid grid-cols-1 gap-2">
                  <div className="relative w-full">
                    <Clock
                      size={13}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                    />
                    <input
                      type="time"
                      value={draftFilters.hourFrom}
                      onChange={(e) =>
                        setDraftFilters((prev) => ({ ...prev, hourFrom: e.target.value }))
                      }
                      aria-label="Ora de la"
                      className="w-full h-[44px] sm:h-8 pl-8 pr-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                    />
                  </div>
                  <div className="relative w-full">
                    <Clock
                      size={13}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                    />
                    <input
                      type="time"
                      value={draftFilters.hourTo}
                      onChange={(e) =>
                        setDraftFilters((prev) => ({ ...prev, hourTo: e.target.value }))
                      }
                      aria-label="Ora până la"
                      className="w-full h-[44px] sm:h-8 pl-8 pr-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                    />
                  </div>
                </div>
              </div>

              {/* 8. Observații / Detalii */}
              <div className="space-y-1.5">
                <label className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  Observații / Detalii
                </label>
                <div className="relative">
                  <FileText
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={draftFilters.notes}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, notes: e.target.value }))
                    }
                    placeholder="Caută în observații, detalii..."
                    className="w-full h-[44px] sm:h-8 pl-8 pr-7 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                  {draftFilters.notes && (
                    <button
                      type="button"
                      onClick={() => setDraftFilters((prev) => ({ ...prev, notes: "" }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                      title="Șterge filtrul"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* 9. Status Activitate */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[14px] sm:text-[12px] font-semibold text-brand-navy">Status</span>
                  {draftFilters.statuses.length > 0 && (
                    <span className="text-[13px] sm:text-[11px] font-normal text-brand-gold tabular-nums">
                      {draftFilters.statuses.length} selectate
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CALENDAR_STATUS_OPTIONS.map((opt) => {
                    const isSelected = draftFilters.statuses.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleStatus(opt.value)}
                        className={`h-[40px] sm:h-7 px-2.5 text-[14px] sm:text-[12px] font-normal rounded-md border transition-colors cursor-pointer ${
                          isSelected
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
