import React, { useMemo } from "react";
import type { DashboardVerticalFilter } from "../../../core/news/typ_news";

export interface MolReportVerticalTabsProps {
  value: DashboardVerticalFilter;
  onChange: (next: DashboardVerticalFilter) => void;
  ariaLabel: string;
  canRent?: boolean;
  canSale?: boolean;
  compact?: boolean;
}

const FILTER_OPTIONS: ReadonlyArray<{ key: DashboardVerticalFilter; label: string }> = [
  { key: "total", label: "Total" },
  { key: "rent", label: "Închirieri" },
  { key: "sale", label: "Vânzări" },
];

/**
 * Canonical segmented `Total | Închirieri | Vânzări` tab control shared across
 * Dashboard, Agent Report Detail, and Call Center Report Detail charts.
 */
export const MolReportVerticalTabs: React.FC<MolReportVerticalTabsProps> = React.memo(
  ({ value, onChange, ariaLabel, canRent = true, canSale = true, compact = false }) => {
    const visibleFilters = useMemo(
      () =>
        FILTER_OPTIONS.filter((opt) =>
          opt.key === "rent" ? canRent : opt.key === "sale" ? canSale : true
        ),
      [canRent, canSale]
    );

    return (
      <div
        className="inline-flex items-center bg-gray-100 p-0.5 rounded-md border border-gray-200/80 shrink-0"
        role="group"
        aria-label={ariaLabel}
      >
        {visibleFilters.map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => onChange(opt.key)}
            className={`${
              compact ? "px-1.5 py-0.5 text-[12px] sm:text-[10px]" : "px-2 py-1 text-[13px] sm:text-[11px]"
            } rounded font-medium transition-colors cursor-pointer select-none ${
              value === opt.key
                ? "bg-brand-navy text-white shadow-2xs"
                : "text-gray-600 hover:text-brand-navy"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    );
  }
);

MolReportVerticalTabs.displayName = "MolReportVerticalTabs";
