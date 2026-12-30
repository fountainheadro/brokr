import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Calendar, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import {
  EMPTY_AGENT_REPORT_DATE_FILTER,
  detectMatchingDatePreset,
  resolveDatePresetRange,
  type AgentReportDateFilter,
  type AgentReportDatePresetId,
} from "../../../core/agency/svc_admin-workspace-reports";
import { normalizeDateRange } from "../../../core/agency/utl_agent-reports-aggregator";

export interface OrgAdministrativAgentReportFilterDrawerProps {
  isOpen: boolean;
  filter: AgentReportDateFilter;
  onClose: () => void;
  onApply: (nextFilter: AgentReportDateFilter) => void;
}

const DATE_PRESETS: Array<{
  id: Exclude<AgentReportDatePresetId, "custom">;
  label: string;
}> = [
  { id: "all", label: "Toată perioada" },
  { id: "today", label: "Astăzi" },
  { id: "yesterday", label: "Ieri" },
  { id: "last_7_days", label: "Ultimele 7 zile" },
  { id: "last_30_days", label: "Ultimele 30 zile" },
  { id: "this_month", label: "Luna curentă" },
  { id: "last_month", label: "Luna trecută" },
  { id: "this_year", label: "Anul curent" },
];

export const OrgAdministrativAgentReportFilterDrawer: React.FC<OrgAdministrativAgentReportFilterDrawerProps> =
  React.memo(({ isOpen, filter, onClose, onApply }) => {
    const [draft, setDraft] = useState<AgentReportDateFilter>(filter);

    useEffect(() => {
      if (isOpen) {
        setDraft({ dateFrom: filter.dateFrom, dateTo: filter.dateTo });
      }
    }, [isOpen, filter.dateFrom, filter.dateTo]);

    useEffect(() => {
      if (!isOpen) return;
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") onClose();
      };
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, onClose]);

    const activePreset = detectMatchingDatePreset(draft);
    const isSingleDate = Boolean(draft.dateFrom && draft.dateFrom === draft.dateTo);
    const hasDraftFilter = Boolean(draft.dateFrom || draft.dateTo);

    const handleSelectPreset = (presetId: Exclude<AgentReportDatePresetId, "custom">) => {
      setDraft(resolveDatePresetRange(presetId));
    };

    const handleExactDateChange = (isoDate: string) => {
      setDraft({ dateFrom: isoDate, dateTo: isoDate });
    };

    const handleResetDraft = () => {
      setDraft({ ...EMPTY_AGENT_REPORT_DATE_FILTER });
    };

    const handleSubmit = () => {
      onApply(normalizeDateRange(draft.dateFrom, draft.dateTo));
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

            {/* Right Slide-Over Drawer (matching ProfileDrawer look & feel on mobile) */}
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
              className="fixed inset-y-0 right-0 w-[calc(100vw-3.5rem)] md:w-[30%] md:min-w-[320px] md:max-w-[420px] bg-white shadow-2xl z-[301] flex flex-col border-l border-gray-200 font-sans"
            >
              {/* Header */}
              <div className="h-[64px] sm:h-14 px-4 sm:px-5 border-b border-gray-200 flex items-center justify-between gap-2 shrink-0 bg-white select-none">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 sm:w-7 sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/15 flex items-center justify-center text-brand-navy shrink-0">
                    <SlidersHorizontal size={14} />
                  </span>
                  <h3 className="text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                    Filtrare Perioadă
                  </h3>
                  {hasDraftFilter && (
                    <span className="text-[13px] sm:text-[11px] font-normal px-2 py-0.5 rounded bg-brand-navy/10 text-brand-navy tabular-nums shrink-0">
                      1
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer shrink-0 focus:outline-none"
                  title="Închide filtrul"
                  aria-label="Închide filtrul"
                >
                  <X size={15} />
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-5 custom-scrollbar">
                {/* Quick Presets */}
                <div className="space-y-2">
                  <label className="block text-[14px] sm:text-[12px] leading-4 font-semibold text-brand-navy">
                    Interval rapid
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {DATE_PRESETS.map((preset) => {
                      const isActive = activePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleSelectPreset(preset.id)}
                          className={`h-[44px] sm:h-8 px-2.5 rounded-md border text-[14px] sm:text-[12px] text-left transition-colors cursor-pointer truncate ${
                            isActive
                              ? "bg-brand-navy text-white border-brand-navy font-medium"
                              : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 hover:text-brand-navy font-normal"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Single exact date */}
                <div className="space-y-1.5 pt-2 border-t border-gray-100">
                  <label
                    htmlFor="agent-report-exact-date"
                    className="flex items-center gap-1.5 text-[14px] sm:text-[12px] leading-4 font-semibold text-brand-navy"
                  >
                    <Calendar size={13} className="text-gray-400 shrink-0" />
                    <span>Zi exactă</span>
                  </label>
                  <input
                    id="agent-report-exact-date"
                    type="date"
                    value={isSingleDate ? draft.dateFrom : ""}
                    onChange={(e) => handleExactDateChange(e.target.value)}
                    className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                  <p className="text-[13px] sm:text-[11px] text-gray-400">
                    Selectează o singură zi pentru a vedea totalurile din acea dată.
                  </p>
                </div>

                {/* Custom date interval */}
                <div className="space-y-2.5 pt-2 border-t border-gray-100">
                  <label className="block text-[14px] sm:text-[12px] leading-4 font-semibold text-brand-navy">
                    Interval personalizat
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label
                        htmlFor="agent-report-date-from"
                        className="block text-[13px] sm:text-[11px] font-medium text-gray-500"
                      >
                        De la data
                      </label>
                      <input
                        id="agent-report-date-from"
                        type="date"
                        value={draft.dateFrom}
                        max={draft.dateTo || undefined}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, dateFrom: e.target.value }))
                        }
                        className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="agent-report-date-to"
                        className="block text-[13px] sm:text-[11px] font-medium text-gray-500"
                      >
                        Până la data
                      </label>
                      <input
                        id="agent-report-date-to"
                        type="date"
                        value={draft.dateTo}
                        min={draft.dateFrom || undefined}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, dateTo: e.target.value }))
                        }
                        className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="px-5 py-3 border-t border-gray-100 bg-gray-50/70 flex items-center justify-between gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handleResetDraft}
                  disabled={!hasDraftFilter}
                  className="h-[44px] sm:h-8 px-3 rounded-md border border-gray-200 bg-white text-[14px] sm:text-[12px] font-medium text-gray-600 hover:text-brand-navy hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw size={12} />
                  <span>Resetează</span>
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  className="h-[44px] sm:h-8 px-4 rounded-md bg-brand-navy text-white text-[14px] sm:text-[12px] font-semibold hover:bg-brand-navy/90 transition-colors cursor-pointer"
                >
                  Aplică filtre
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    );
  });

OrgAdministrativAgentReportFilterDrawer.displayName = "OrgAdministrativAgentReportFilterDrawer";
