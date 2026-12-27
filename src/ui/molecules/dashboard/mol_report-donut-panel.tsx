import React, { useMemo, useState } from "react";
import type { DashboardEntityDistribution } from "../../../core/news/typ_news";

export interface MolReportDonutPanelProps {
  title: string;
  subtitle: string;
  distribution: DashboardEntityDistribution;
  /** `"total"` displays the total count in the donut center; `"rate"` displays the primary segment percentage. */
  mode?: "total" | "rate";
  primarySegmentStatus?: string;
  centerLabel?: string;
  emptyMessage?: string;
  /** Optional right-aligned header slot (e.g., per-chart Total / Închirieri / Vânzări tabs). */
  headerRight?: React.ReactNode;
  /** When true and segments exist, keep legend visible with zero counts even when total === 0. */
  showLegendWhenEmpty?: boolean;
}

const RADIUS = 54;
const STROKE_WIDTH = 16;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Borderless inner donut panel designed to sit inside a gray-divided multi-column report section
 * (`Statusuri`, `Închidere`, `Conversie`), matching Dashboard's 136x136 donut geometry and colors.
 */
export const MolReportDonutPanel: React.FC<MolReportDonutPanelProps> = React.memo(
  ({
    title,
    subtitle,
    distribution,
    mode = "total",
    primarySegmentStatus,
    centerLabel,
    emptyMessage = "Nu există înregistrări pentru filtrul selectat.",
    headerRight,
    showLegendWhenEmpty = false,
  }) => {
    const [hoveredStatus, setHoveredStatus] = useState<string | null>(null);
    const total = distribution.total;

    const primaryCount = useMemo(() => {
      if (!primarySegmentStatus) return 0;
      const seg = distribution.segments.find((s) => s.status === primarySegmentStatus);
      return seg ? seg.count : 0;
    }, [distribution.segments, primarySegmentStatus]);

    const ratePct = total > 0 ? Math.round((primaryCount / total) * 100) : 0;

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

    const defaultCenterValue = mode === "rate" ? `${ratePct}%` : String(total);
    const defaultCenterCaption = centerLabel || (mode === "rate" ? title : "Total");

    return (
      <div className="p-4 flex flex-col justify-between min-w-0">
        <div className="pb-2.5 border-b border-gray-100 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h4 className="font-title text-[15px] sm:text-[13px] font-bold text-brand-navy leading-tight truncate">
              {title}
            </h4>
            <p className="text-[13px] sm:text-[11px] text-gray-500 truncate mt-0.5">{subtitle}</p>
          </div>
          {headerRight && <div className="shrink-0">{headerRight}</div>}
        </div>

        <div className="pt-4 flex flex-col sm:flex-row items-center gap-4 min-h-[156px]">
          <div className="relative w-[132px] h-[132px] shrink-0 flex items-center justify-center">
            <svg
              viewBox="0 0 140 140"
              className="w-full h-full -rotate-90"
              role="img"
              aria-label={`${title}: ${defaultCenterValue}`}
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
              <span className="font-title text-[25px] sm:text-[21px] font-extrabold text-brand-navy leading-none tabular-nums">
                {activeHovered ? activeHovered.count : defaultCenterValue}
              </span>
              <span className="text-[12px] sm:text-[10px] font-medium text-gray-500 mt-1 leading-tight truncate max-w-[82px]">
                {activeHovered
                  ? `${activeHovered.label} (${activeHovered.percent}%)`
                  : defaultCenterCaption}
              </span>
            </div>
          </div>

          <div className="flex-1 w-full min-w-0 space-y-1.5">
            {distribution.segments.length === 0 || (total === 0 && !showLegendWhenEmpty) ? (
              <p className="text-[14px] sm:text-[12px] text-gray-400 text-center sm:text-left py-2">
                {emptyMessage}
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
                        {seg.count}
                        {mode === "rate" && (
                          <span className="text-[12px] sm:text-[10px] font-normal text-gray-400 ml-1">
                            ({pct}%)
                          </span>
                        )}
                      </span>
                    </div>
                  );
                })}
                {mode === "rate" && (
                  <div className="pt-2 mt-2 border-t border-gray-100 flex items-center justify-between gap-2 px-1.5 text-[13px] sm:text-[11px] text-gray-500">
                    <span>Total perioadă</span>
                    <span className="font-semibold text-brand-navy tabular-nums">{total}</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  }
);

MolReportDonutPanel.displayName = "MolReportDonutPanel";
