import React from "react";
import { GitCompareArrows, RotateCcw, Save, Search, X } from "lucide-react";
import type { MatchingScope } from "../../../core/matching/typ_matching";
import type {
  MatchingBuilderFilterMode,
  MatchingBuilderScopeSummary,
} from "../../../hooks/useMatchingBuilderState";

export interface OrgMatchingBuilderToolbarProps {
  scope: MatchingScope;
  summary: MatchingBuilderScopeSummary;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  filterMode: MatchingBuilderFilterMode;
  onFilterModeChange: (mode: MatchingBuilderFilterMode) => void;
  onRequestReset: () => void;
  /** Phase 5 persistence save handler; button renders only when provided. */
  onSave?: () => void;
  isLoading?: boolean;
  isSaving?: boolean;
  isResetting?: boolean;
  saveSuccess?: boolean;
}

const FILTER_OPTIONS: ReadonlyArray<{ id: MatchingBuilderFilterMode; label: string }> = [
  { id: "all", label: "Toate" },
  { id: "eliminatory", label: "Eliminatorii" },
  { id: "preferential", label: "Preferențiale" },
];

export const OrgMatchingBuilderToolbar: React.FC<OrgMatchingBuilderToolbarProps> = React.memo(
  ({
    scope,
    summary,
    searchQuery,
    onSearchQueryChange,
    filterMode,
    onFilterModeChange,
    onRequestReset,
    onSave,
    isLoading = false,
    isSaving = false,
    isResetting = false,
    saveSuccess = false,
  }) => {
    const scopeLabel = scope === "rent" ? "Închirieri" : "Vânzări";
    const isBusy = isLoading || isSaving || isResetting;
    const canReset = !isBusy && (!summary.isDefault || summary.isDirty);

    return (
      <div className="bg-white border border-gray-200 rounded-xl px-5 py-4 space-y-3.5 shrink-0">
        {/* Top Row: Scope Context & Primary Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-lg bg-brand-navy text-brand-gold flex items-center justify-center shrink-0">
              <GitCompareArrows size={18} />
            </div>
            <div className="min-w-0">
              <h1 className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy leading-snug">
                Configurare Matching — {scopeLabel}
              </h1>
              <p className="text-[13px] sm:text-xs text-gray-500 mt-0.5 leading-relaxed">
                Mută atributele între cele 4 runde succesive și marchează-le ca{" "}
                <span className="font-medium text-gray-700">eliminatorii</span> sau{" "}
                <span className="font-medium text-gray-700">preferențiale</span>. Ordinea în
                interiorul fiecărei secțiuni oglindește automat pagina Proprietăți — {scopeLabel}.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            {saveSuccess && !summary.isDirty && (
              <span className="text-[13px] sm:text-xs font-medium text-emerald-700 whitespace-nowrap">
                Configurație salvată
              </span>
            )}

            <button
              type="button"
              onClick={onRequestReset}
              disabled={!canReset}
              title={
                summary.isDefault && !summary.isDirty
                  ? `Configurația ${scopeLabel} este deja la valorile implicite`
                  : `Resetează configurația ${scopeLabel} la valorile implicite`
              }
              className="h-[48px] sm:h-9 px-3.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-45 disabled:cursor-not-allowed text-[13px] sm:text-xs font-medium text-gray-700 hover:text-brand-navy transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw size={13} />
              <span>{isResetting ? "Se resetează..." : `Resetează ${scopeLabel}`}</span>
            </button>

            {onSave && (
              <button
                type="button"
                onClick={onSave}
                disabled={isBusy || !summary.isDirty}
                className="h-[48px] sm:h-9 px-4 rounded-lg bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-45 disabled:cursor-not-allowed text-white text-[13px] sm:text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save size={13} className="text-brand-gold" />
                <span>{isSaving ? "Se salvează..." : "Salvează configurația"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Bottom Row: Summary Metadata + Live Search & Segmented Filter */}
        <div className="pt-3 border-t border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 text-[13px] sm:text-xs tabular-nums text-gray-600">
            <span>
              <strong className="font-semibold text-brand-navy">{summary.totalAttributes}</strong>{" "}
              atribute active
            </span>
            <span aria-hidden="true" className="text-gray-300">
              ·
            </span>
            <span>
              <strong className="font-semibold text-rose-700">{summary.eliminatoryCount}</strong>{" "}
              eliminatorii
            </span>
            <span aria-hidden="true" className="text-gray-300">
              ·
            </span>
            <span>
              <strong className="font-semibold text-gray-800">{summary.preferentialCount}</strong>{" "}
              preferențiale
            </span>
            <span aria-hidden="true" className="text-gray-300">
              ·
            </span>
            {summary.isDirty ? (
              <span className="font-medium text-amber-700">Modificări nesalvate</span>
            ) : summary.isDefault ? (
              <span className="text-gray-500">Configurație implicită</span>
            ) : (
              <span className="font-medium text-emerald-700">
                Configurație salvată (v{summary.version})
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            <div className="relative flex-1 sm:flex-initial sm:w-56">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Caută atribut sau secțiune..."
                aria-label="Caută atribut sau secțiune"
                className="w-full h-[44px] sm:h-8 pl-8 pr-7 text-[13px] sm:text-xs text-gray-800 placeholder:text-gray-400 bg-gray-50 border border-gray-200 rounded-lg focus:bg-white focus:outline-none focus:border-brand-gold transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchQueryChange("")}
                  aria-label="Șterge căutarea"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="Filtrare după statut atribut"
              className="inline-flex items-center p-0.5 bg-gray-100 rounded-lg border border-gray-200/80 shrink-0"
            >
              {FILTER_OPTIONS.map((option) => {
                const isActive = filterMode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => onFilterModeChange(option.id)}
                    className={`px-2.5 py-1 text-[13px] sm:text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? "bg-white text-brand-navy shadow-2xs"
                        : "text-gray-600 hover:text-brand-navy"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }
);

OrgMatchingBuilderToolbar.displayName = "OrgMatchingBuilderToolbar";
