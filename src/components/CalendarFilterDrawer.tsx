import React, { useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  RotateCcw,
  SlidersHorizontal,
  User,
  Phone,
  Building2,
  Clock,
  FileText,
} from "lucide-react";
import type { ActivityStatus, ActivityType } from "../services/activityService";
import type { StaffMember } from "../services/staffService";
import { StaffTagsPicker } from "./EntityTagPickers";
import type { BaseFilterTag } from "./ActiveFilterTagsBar";

export interface CalendarFilters {
  types: ActivityType[];
  clientName: string;
  clientPhone: string;
  propertyId: string;
  staffNames: string[];
  dateFrom: string;
  dateTo: string;
  hourFrom: string;
  hourTo: string;
  notes: string;
  statuses: ActivityStatus[];
}

export const DEFAULT_CALENDAR_FILTERS: CalendarFilters = {
  types: [],
  clientName: "",
  clientPhone: "",
  propertyId: "",
  staffNames: [],
  dateFrom: "",
  dateTo: "",
  hourFrom: "",
  hourTo: "",
  notes: "",
  statuses: [],
};

export const CALENDAR_ACTIVITY_TYPE_OPTIONS: Array<{ value: ActivityType; label: string }> = [
  { value: "Vizionare", label: "Vizionare" },
  { value: "Întâlnire", label: "Întâlnire" },
  { value: "Apel", label: "Apel" },
  { value: "Evaluare", label: "Evaluare" },
  { value: "Semnare", label: "Semnare" },
  { value: "Notă", label: "Notă" },
  { value: "Altele", label: "Altele" },
];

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
  if (f.types.length > 0) count += f.types.length;
  if (f.clientName.trim()) count += 1;
  if (f.clientPhone.trim()) count += 1;
  if (f.propertyId.trim()) count += 1;
  if (f.staffNames.length > 0) count += f.staffNames.length;
  if (f.dateFrom || f.dateTo) count += 1;
  if (f.hourFrom || f.hourTo) count += 1;
  if (f.notes.trim()) count += 1;
  if (f.statuses.length > 0) count += f.statuses.length;
  return count;
}

export function buildCalendarActiveFilterTags(f: CalendarFilters): CalendarActiveFilterTag[] {
  const tags: CalendarActiveFilterTag[] = [];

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

  for (const name of f.staffNames) {
    tags.push({
      id: `staff:${name}`,
      label: `Agent: ${name}`,
      remove: (prev) => ({ ...prev, staffNames: prev.staffNames.filter((x) => x !== name) }),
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
  staffMembers?: StaffMember[];
  extraStaffNames?: string[];
}

export const CalendarFilterDrawer: React.FC<CalendarFilterDrawerProps> = ({
  isOpen,
  onClose,
  filters,
  onChange,
  onReset,
  staffMembers = [],
  extraStaffNames = [],
}) => {
  const activeCount = countActiveCalendarFilters(filters);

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
    const next = filters.types.includes(val)
      ? filters.types.filter((t) => t !== val)
      : [...filters.types, val];
    onChange({ ...filters, types: next });
  };

  const toggleStatus = (val: ActivityStatus) => {
    const next = filters.statuses.includes(val)
      ? filters.statuses.filter((s) => s !== val)
      : [...filters.statuses, val];
    onChange({ ...filters, statuses: next });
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

          {/* Right Drawer (matching ContactFilterDrawer & OlxLeadDrawer style) */}
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
            className="fixed inset-y-0 right-0 w-[calc(100vw-48px)] md:w-full md:max-w-[420px] bg-white shadow-2xl z-[301] flex flex-col border-l border-gray-200"
          >
            {/* Header */}
            <div className="h-12 px-5 border-b border-gray-100 flex items-center justify-between shrink-0 bg-white">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-md bg-[#051D35]/5 border border-[#051D35]/15 flex items-center justify-center text-[#051D35] shrink-0">
                  <SlidersHorizontal size={14} />
                </span>
                <h3 className="text-[13px] font-semibold text-[#051D35] truncate">
                  Filtrare Activități
                </h3>
                {activeCount > 0 && (
                  <span className="text-[11px] font-normal px-2 py-0.5 rounded bg-[#051D35]/10 text-[#051D35] tabular-nums shrink-0">
                    {activeCount}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                title="Închide meniul"
              >
                <X size={16} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar">
              {/* 1. Tip Activitate */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[#051D35]">Tip Activitate</span>
                  {filters.types.length > 0 && (
                    <span className="text-[11px] font-normal text-[#BE9662] tabular-nums">
                      {filters.types.length} selectate
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CALENDAR_ACTIVITY_TYPE_OPTIONS.map((opt) => {
                    const isSelected = filters.types.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleType(opt.value)}
                        className={`h-7 px-2.5 text-[12px] font-normal rounded-md border transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[#051D35] text-white border-[#051D35] font-medium"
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
                <label className="block text-[12px] font-semibold text-[#051D35]">
                  Nume Client
                </label>
                <div className="relative">
                  <User
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={filters.clientName}
                    onChange={(e) => onChange({ ...filters, clientName: e.target.value })}
                    placeholder="ex. Maria Ionescu"
                    className="w-full h-8 pl-8 pr-7 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors"
                  />
                  {filters.clientName && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...filters, clientName: "" })}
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
                <label className="block text-[12px] font-semibold text-[#051D35]">
                  Telefon Client
                </label>
                <div className="relative">
                  <Phone
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="tel"
                    value={filters.clientPhone}
                    onChange={(e) => onChange({ ...filters, clientPhone: e.target.value })}
                    placeholder="07xxxxxxxx"
                    className="w-full h-8 pl-8 pr-7 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors tabular-nums"
                  />
                  {filters.clientPhone && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...filters, clientPhone: "" })}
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
                <label className="block text-[12px] font-semibold text-[#051D35]">
                  ID Proprietate
                </label>
                <div className="relative">
                  <Building2
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={filters.propertyId}
                    onChange={(e) => onChange({ ...filters, propertyId: e.target.value })}
                    placeholder="ex. P17246 sau ID"
                    className="w-full h-8 pl-8 pr-7 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors"
                  />
                  {filters.propertyId && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...filters, propertyId: "" })}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                      title="Șterge filtrul"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* 5. Agent / Responsabil */}
              <StaffTagsPicker
                label="Agent / Responsabil"
                staffMembers={staffMembers}
                extraNames={extraStaffNames}
                selectedNames={filters.staffNames}
                onChange={(nextNames) => onChange({ ...filters, staffNames: nextNames })}
              />

              {/* 6. Data (interval) */}
              <div className="space-y-1.5">
                <span className="block text-[12px] font-semibold text-[#051D35]">Data</span>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={filters.dateFrom}
                    onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
                    aria-label="Data de la"
                    className="w-1/2 h-8 px-2.5 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors"
                  />
                  <input
                    type="date"
                    value={filters.dateTo}
                    onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
                    aria-label="Data până la"
                    className="w-1/2 h-8 px-2.5 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors"
                  />
                </div>
              </div>

              {/* 7. Ora (interval) */}
              <div className="space-y-1.5">
                <span className="block text-[12px] font-semibold text-[#051D35]">Ora</span>
                <div className="flex items-center gap-2">
                  <div className="relative w-1/2">
                    <Clock
                      size={13}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                    />
                    <input
                      type="time"
                      value={filters.hourFrom}
                      onChange={(e) => onChange({ ...filters, hourFrom: e.target.value })}
                      aria-label="Ora de la"
                      className="w-full h-8 pl-8 pr-2.5 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors"
                    />
                  </div>
                  <div className="relative w-1/2">
                    <Clock
                      size={13}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                    />
                    <input
                      type="time"
                      value={filters.hourTo}
                      onChange={(e) => onChange({ ...filters, hourTo: e.target.value })}
                      aria-label="Ora până la"
                      className="w-full h-8 pl-8 pr-2.5 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors"
                    />
                  </div>
                </div>
              </div>

              {/* 8. Observații / Detalii */}
              <div className="space-y-1.5">
                <label className="block text-[12px] font-semibold text-[#051D35]">
                  Observații / Detalii
                </label>
                <div className="relative">
                  <FileText
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={filters.notes}
                    onChange={(e) => onChange({ ...filters, notes: e.target.value })}
                    placeholder="Caută în observații, detalii..."
                    className="w-full h-8 pl-8 pr-7 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors"
                  />
                  {filters.notes && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...filters, notes: "" })}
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
                  <span className="text-[12px] font-semibold text-[#051D35]">Status</span>
                  {filters.statuses.length > 0 && (
                    <span className="text-[11px] font-normal text-[#BE9662] tabular-nums">
                      {filters.statuses.length} selectate
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CALENDAR_STATUS_OPTIONS.map((opt) => {
                    const isSelected = filters.statuses.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleStatus(opt.value)}
                        className={`h-7 px-2.5 text-[12px] font-normal rounded-md border transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[#051D35] text-white border-[#051D35] font-medium"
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
                  onClick={onReset}
                  className="h-8 px-3 flex items-center gap-1.5 text-[12px] font-normal text-gray-600 hover:text-[#051D35] bg-white border border-gray-200 hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                >
                  <RotateCcw size={12} />
                  <span>Resetează</span>
                </button>
              ) : (
                <span className="text-[11px] text-gray-400">
                  Selectează filtrele dorite
                </span>
              )}

              <button
                type="button"
                onClick={onClose}
                className="h-8 px-4 text-[12px] font-semibold bg-[#051D35] hover:bg-[#0a2b4a] text-white rounded-md transition-colors cursor-pointer"
              >
                Închide
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
