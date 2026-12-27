import React from "react";

export interface TelemetryKpiCardProps {
  label: string;
  value: string;
  subtext?: string;
  provenanceLabel: string;
  tone?: "default" | "success" | "warning" | "danger";
}

const VALUE_TONE_CLASSES: Record<NonNullable<TelemetryKpiCardProps["tone"]>, string> = {
  default: "text-brand-navy",
  success: "text-emerald-700",
  warning: "text-amber-700",
  danger: "text-rose-700",
};

/**
 * Single-elevation telemetry KPI card with JetBrains Mono tabular numerals
 * and an unboxed provenance metadata footer (`Core API · Measured`, etc.).
 */
export const MolTelemetryKpiCard: React.FC<TelemetryKpiCardProps> = React.memo(({
  label,
  value,
  subtext,
  provenanceLabel,
  tone = "default",
}) => {
  return (
    <div className="bg-white rounded-xl border border-gray-200 hover:border-brand-gold/50 hover:shadow-md transition-all group flex flex-col overflow-hidden shadow-xs">
      <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
        <span className="font-title text-[14px] sm:text-[12px] font-normal text-gray-900 truncate">
          {label}
        </span>
      </div>

      <div className="p-4 flex-1 flex flex-col justify-center bg-white">
        <p className={`text-[25px] sm:text-2xl font-semibold tabular-nums tracking-tight ${VALUE_TONE_CLASSES[tone]}`}>
          {value}
        </p>
        {subtext && (
          <p className="text-[13px] sm:text-[11px] text-gray-500 mt-1 tabular-nums truncate" title={subtext}>
            {subtext}
          </p>
        )}
      </div>

      <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-500 font-normal truncate">
        {provenanceLabel}
      </div>
    </div>
  );
});

MolTelemetryKpiCard.displayName = "MolTelemetryKpiCard";
