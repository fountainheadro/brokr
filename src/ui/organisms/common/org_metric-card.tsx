import React from "react";
import { TrendingUp, TrendingDown } from "lucide-react";

export interface OrgMetricCardProps {
  label: string;
  value: string | number;
  trend?: {
    value: string;
    isPositive: boolean;
  };
  icon?: React.ReactNode;
  subtitle?: string;
  className?: string;
}

/**
 * Memoized KPI metric card following the LeadCard visual grammar
 * (subtle meta header, primary numeric body, optional trend/subtitle footer).
 */
export const OrgMetricCard: React.FC<OrgMetricCardProps> = React.memo(({
  label,
  value,
  trend,
  icon,
  subtitle,
  className = "",
}) => {
  return (
    <div
      className={`bg-white rounded-xl border border-gray-200 hover:border-brand-gold/50 hover:shadow-md transition-all group flex flex-col overflow-hidden shadow-xs ${className}`}
    >
      {/* Top Meta Header Bar (LeadCard pattern) */}
      <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
        <span className="font-title text-[14px] sm:text-[12px] font-normal text-gray-900 truncate">
          {label}
        </span>
        {icon && (
          <span className="text-brand-gold shrink-0 flex items-center justify-center">
            {icon}
          </span>
        )}
      </div>

      {/* Main Value Body */}
      <div className="p-4 flex-1 flex flex-col justify-center bg-white">
        <div className="text-[21px] sm:text-xl font-semibold text-brand-navy tabular-nums tracking-tight">
          {value}
        </div>
      </div>

      {/* Bottom Footer Bar (LeadCard pattern) */}
      {(trend || subtitle) && (
        <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between gap-2 text-[13px] sm:text-[11px]">
          {subtitle ? (
            <span className="text-gray-500 font-normal truncate">{subtitle}</span>
          ) : (
            <span />
          )}
          {trend && (
            <span
              className={`font-title inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-normal px-2 py-0.5 leading-snug rounded border shrink-0 ${
                trend.isPositive
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-rose-50 text-rose-700 border-rose-200"
              }`}
            >
              {trend.isPositive ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
              {trend.value}
            </span>
          )}
        </div>
      )}
    </div>
  );
});

OrgMetricCard.displayName = "OrgMetricCard";
