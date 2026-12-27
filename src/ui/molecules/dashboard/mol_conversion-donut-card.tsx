import React, { useMemo, useState } from "react";
import type {
  DashboardEntityChartData,
  DashboardVerticalFilter,
} from "../../../core/news/typ_news";

export interface MolConversionDonutCardProps {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  data: DashboardEntityChartData;
  filter: DashboardVerticalFilter;
  onFilterChange: (next: DashboardVerticalFilter) => void;
  canRent?: boolean;
  canSale?: boolean;
}

const FILTER_OPTIONS: ReadonlyArray<{ key: DashboardVerticalFilter; label: string }> = [
  { key: "total", label: "Total" },
  { key: "rent", label: "Închirieri" },
  { key: "sale", label: "Vânzări" },
];

const RADIUS = 54;
const STROKE_WIDTH = 16;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Donut chart card matching `MolStatusDonutCard`, specialized for Conversion Rate
 * (`Convertit` / `Convertite` vs `Alte statusuri` for the selected period).
 */
export const MolConversionDonutCard: React.FC<MolConversionDonutCardProps> = React.memo(
  ({ title, subtitle, icon, data, filter, onFilterChange, canRent = true, canSale = true }) => {
    const [hoveredStatus, setHoveredStatus] = useState<string | null>(null);
    const distribution = data[filter] || data.total;
    const total = distribution.total;

    const convertedCount = useMemo(() => {
      const seg = distribution.segments.find((s) => s.status === "Convertit");
      return seg ? seg.count : 0;
    }, [distribution.segments]);

    const conversionRatePct = total > 0 ? Math.round((convertedCount / total) * 100) : 0;

    const arcs = useMemo(() => {
      if (total <= 0) return [];
      const nonZero = distribution.segments.filter((s) => s.count > 0);
      let accumulated = 0;
      return nonZero.map((seg) => {
        const fraction = seg.count / total;
        const length = fraction * CIRCUMFERENCE;
        const dashOffset = -accumulated;
        accumulated += length;
        return {
          ...seg,
          percent: Math.round(fraction * 100),
          dashArray: `${Math.max(length - (nonZero.length > 1 ? 1.5 : 0), 1)} ${CIRCUMFERENCE}`,
          dashOffset,
        };
      });
    }, [distribution.segments, total]);

    const activeHovered = useMemo(
      () => arcs.find((a) => a.status === hoveredStatus) || null,
      [arcs, hoveredStatus]
    );

    const visibleFilters = useMemo(
      () =>
        FILTER_OPTIONS.filter((opt) =>
          opt.key === "rent" ? canRent : opt.key === "sale" ? canSale : true
        ),
      [canRent, canSale]
    );

    return (
      <section className="bg-white border border-gray-200 rounded-lg p-4 flex flex-col justify-between shadow-2xs min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy/5 text-brand-navy flex items-center justify-center shrink-0">
              {icon}
            </span>
            <div className="min-w-0">
              <h3 className="font-title text-[16px] sm:text-[14px] font-bold text-brand-navy leading-tight truncate">
                {title}
              </h3>
              <p className="text-[13px] sm:text-[11px] text-gray-500 truncate">{subtitle}</p>
            </div>
          </div>

          <div
            className="inline-flex items-center bg-gray-100 p-0.5 rounded-md border border-gray-200/80 shrink-0"
            role="group"
            aria-label={`Filtru conversie ${title}`}
          >
            {visibleFilters.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => onFilterChange(opt.key)}
                className={`px-2 py-1 text-[13px] sm:text-[11px] rounded font-medium transition-colors cursor-pointer select-none ${
                  filter === opt.key
                    ? "bg-brand-navy text-white shadow-2xs"
                    : "text-gray-600 hover:text-brand-navy"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-4 flex flex-col sm:flex-row items-center gap-4 min-h-[156px]">
          <div className="relative w-[136px] h-[136px] shrink-0 flex items-center justify-center">
            <svg
              viewBox="0 0 140 140"
              className="w-full h-full -rotate-90"
              role="img"
              aria-label={`Rată conversie ${title}: ${conversionRatePct}% (${convertedCount} din ${total})`}
            >
              <circle
                cx="70"
                cy="70"
                r={RADIUS}
                fill="none"
                stroke="#F1F5F9"
                strokeWidth={STROKE_WIDTH}
              />
              {arcs.map((arc) => (
                <circle
                  key={arc.status}
                  cx="70"
                  cy="70"
                  r={RADIUS}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth={hoveredStatus === arc.status ? STROKE_WIDTH + 2 : STROKE_WIDTH}
                  strokeDasharray={arc.dashArray}
                  strokeDashoffset={arc.dashOffset}
                  strokeLinecap="butt"
                  opacity={hoveredStatus !== null && hoveredStatus !== arc.status ? 0.35 : 1}
                  className="transition-all duration-200 cursor-pointer"
                  onMouseEnter={() => setHoveredStatus(arc.status)}
                  onMouseLeave={() => setHoveredStatus(null)}
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
              <span className="font-title text-[26px] sm:text-[22px] font-extrabold text-brand-navy leading-none tabular-nums">
                {activeHovered ? activeHovered.count : `${conversionRatePct}%`}
              </span>
              <span className="text-[12px] sm:text-[10px] font-medium text-gray-500 mt-1 leading-tight truncate max-w-[84px]">
                {activeHovered
                  ? `${activeHovered.label} (${activeHovered.percent}%)`
                  : "Conversie"}
              </span>
            </div>
          </div>

          <div className="flex-1 w-full min-w-0 space-y-1.5">
            {total === 0 ? (
              <p className="text-[14px] sm:text-[12px] text-gray-400 text-center sm:text-left py-2">
                Nu există înregistrări pentru perioada selectată.
              </p>
            ) : (
              <>
                {distribution.segments.map((seg) => {
                  const pct = total > 0 ? Math.round((seg.count / total) * 100) : 0;
                  return (
                    <div
                      key={seg.status}
                      onMouseEnter={() => seg.count > 0 && setHoveredStatus(seg.status)}
                      onMouseLeave={() => setHoveredStatus(null)}
                      className={`flex items-center justify-between gap-2 px-1.5 py-0.5 rounded text-[14px] sm:text-[12px] transition-colors ${
                        hoveredStatus === seg.status ? "bg-gray-100" : ""
                      } ${seg.count === 0 ? "opacity-55" : ""}`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: seg.color }}
                        />
                        <span className="text-gray-700 truncate">{seg.label}</span>
                      </span>
                      <span className="font-semibold text-brand-navy tabular-nums shrink-0">
                        {seg.count}{" "}
                        <span className="text-[12px] sm:text-[10px] font-normal text-gray-400">({pct}%)</span>
                      </span>
                    </div>
                  );
                })}
                <div className="pt-2 mt-2 border-t border-gray-100 flex items-center justify-between gap-2 px-1.5 text-[13px] sm:text-[11px] text-gray-500">
                  <span>Total perioadă</span>
                  <span className="font-semibold text-brand-navy tabular-nums">{total}</span>
                </div>
              </>
            )}
          </div>
        </div>
      </section>
    );
  }
);

MolConversionDonutCard.displayName = "MolConversionDonutCard";
