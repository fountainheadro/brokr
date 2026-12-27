import React, { useMemo, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import type { DashboardVerticalFilter } from "../../../core/news/typ_news";
import { CALL_CENTER_CATEGORY_META } from "../../../core/agency/cfg_social-media-platforms";
import type { CallCenterEvolutionByTransaction } from "../../../core/agency/utl_report-time-buckets";
import { MolReportVerticalTabs } from "./mol_report-vertical-tabs";

export interface MolReportCategoryEvolutionChartProps {
  title?: string;
  subtitle: string;
  evolution: CallCenterEvolutionByTransaction;
  canRent?: boolean;
  canSale?: boolean;
}

const CHART_WIDTH = 960;
const CHART_HEIGHT = 210;
const PAD_LEFT = 36;
const PAD_RIGHT = 18;
const PAD_TOP = 16;
const PAD_BOTTOM = 30;
const PLOT_W = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_H = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

const SERIES_LIST = [
  CALL_CENTER_CATEGORY_META.portals,
  CALL_CENTER_CATEGORY_META.socialMedia,
  CALL_CENTER_CATEGORY_META.otherSources,
] as const;

function buildSmoothLinePath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return "";
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const midX = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${midX} ${p0.y.toFixed(1)}, ${midX} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function formatDeltaBadge(current: number, previous: number): {
  text: string;
  className: string;
} {
  if (previous === 0) {
    if (current === 0) {
      return { text: "0%", className: "bg-gray-100 text-gray-600 border-gray-200" };
    }
    return { text: "+100%", className: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct > 0) {
    return { text: `+${pct}%`, className: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  }
  if (pct < 0) {
    return { text: `${pct}%`, className: "bg-rose-50 text-rose-700 border-rose-200" };
  }
  return { text: "0%", className: "bg-gray-100 text-gray-600 border-gray-200" };
}

/**
 * Full-width responsive SVG line chart for Call Center `Evoluție` rows matching
 * `MolReportEvolutionAreaChart` geometry and look & feel, with:
 * - Own `Total | Închirieri | Vânzări` tabs
 * - Legend for the 3 main source categories (`Platforme imobiliare`, `Social media`, `Alte surse`)
 * - Previous-period comparison toggle (dashed reference curves + period-over-period delta & tooltip)
 */
export const MolReportCategoryEvolutionChart: React.FC<MolReportCategoryEvolutionChartProps> =
  React.memo(({ title = "Evoluție", subtitle, evolution, canRent = true, canSale = true }) => {
    const [filter, setFilter] = useState<DashboardVerticalFilter>("total");
    const [comparePrevious, setComparePrevious] = useState(false);
    const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

    const activeSeries = evolution[filter] || evolution.total;
    const points = activeSeries.current;
    const prevPoints = activeSeries.previous;
    const canCompare = activeSeries.canCompare && prevPoints.length === points.length && points.length > 0;
    const isComparing = comparePrevious && canCompare;

    const totals = useMemo(() => {
      const cur = { portals: 0, socialMedia: 0, otherSources: 0, total: 0 };
      const prev = { portals: 0, socialMedia: 0, otherSources: 0, total: 0 };
      for (const p of points) {
        cur.portals += p.portals;
        cur.socialMedia += p.socialMedia;
        cur.otherSources += p.otherSources;
        cur.total += p.total;
      }
      if (isComparing) {
        for (const p of prevPoints) {
          prev.portals += p.portals;
          prev.socialMedia += p.socialMedia;
          prev.otherSources += p.otherSources;
          prev.total += p.total;
        }
      }
      return { cur, prev };
    }, [points, prevPoints, isComparing]);

    const hasAnyValues = useMemo(
      () =>
        points.some((p) => p.portals > 0 || p.socialMedia > 0 || p.otherSources > 0) ||
        (isComparing &&
          prevPoints.some((p) => p.portals > 0 || p.socialMedia > 0 || p.otherSources > 0)),
      [points, prevPoints, isComparing]
    );

    const geometry = useMemo(() => {
      const count = points.length;
      if (count === 0) {
        return {
          yTicks: [0, 1, 2, 3, 4],
          maxY: 4,
          currentCoords: {
            portals: [] as Array<{ x: number; y: number }>,
            socialMedia: [] as Array<{ x: number; y: number }>,
            otherSources: [] as Array<{ x: number; y: number }>,
          },
          previousCoords: {
            portals: [] as Array<{ x: number; y: number }>,
            socialMedia: [] as Array<{ x: number; y: number }>,
            otherSources: [] as Array<{ x: number; y: number }>,
          },
          xLabelIndices: new Set<number>(),
        };
      }

      let rawMax = 0;
      for (const p of points) {
        if (p.portals > rawMax) rawMax = p.portals;
        if (p.socialMedia > rawMax) rawMax = p.socialMedia;
        if (p.otherSources > rawMax) rawMax = p.otherSources;
      }
      if (isComparing) {
        for (const p of prevPoints) {
          if (p.portals > rawMax) rawMax = p.portals;
          if (p.socialMedia > rawMax) rawMax = p.socialMedia;
          if (p.otherSources > rawMax) rawMax = p.otherSources;
        }
      }

      const step =
        rawMax <= 4
          ? 1
          : rawMax <= 12
            ? Math.ceil(rawMax / 4)
            : Math.ceil(rawMax / 4 / 5) * 5;
      const maxY = Math.max(4, step * 4);
      const yTicks = [0, step, step * 2, step * 3, maxY];

      const getX = (idx: number) =>
        count === 1 ? PAD_LEFT + PLOT_W / 2 : PAD_LEFT + (idx / (count - 1)) * PLOT_W;
      const getY = (val: number) => PAD_TOP + PLOT_H - (val / maxY) * PLOT_H;

      const currentCoords = {
        portals: points.map((p, i) => ({ x: getX(i), y: getY(p.portals) })),
        socialMedia: points.map((p, i) => ({ x: getX(i), y: getY(p.socialMedia) })),
        otherSources: points.map((p, i) => ({ x: getX(i), y: getY(p.otherSources) })),
      };

      const previousCoords = {
        portals: isComparing ? prevPoints.map((p, i) => ({ x: getX(i), y: getY(p.portals) })) : [],
        socialMedia: isComparing
          ? prevPoints.map((p, i) => ({ x: getX(i), y: getY(p.socialMedia) }))
          : [],
        otherSources: isComparing
          ? prevPoints.map((p, i) => ({ x: getX(i), y: getY(p.otherSources) }))
          : [],
      };

      const maxLabels = 8;
      const xLabelIndices = new Set<number>();
      if (count <= maxLabels) {
        for (let i = 0; i < count; i++) xLabelIndices.add(i);
      } else {
        const stride = (count - 1) / (maxLabels - 1);
        for (let k = 0; k < maxLabels; k++) {
          xLabelIndices.add(Math.round(k * stride));
        }
      }

      return { yTicks, maxY, currentCoords, previousCoords, xLabelIndices };
    }, [points, prevPoints, isComparing]);

    const baselineY = PAD_TOP + PLOT_H;
    const activePoint = hoveredIdx !== null ? points[hoveredIdx] || null : null;
    const activePrevPoint =
      hoveredIdx !== null && isComparing ? prevPoints[hoveredIdx] || null : null;
    const activeX =
      hoveredIdx !== null && geometry.currentCoords.portals[hoveredIdx]
        ? geometry.currentCoords.portals[hoveredIdx].x
        : 0;
    const tooltipAlignRight = activeX > CHART_WIDTH * 0.65;
    const overallDelta = isComparing ? formatDeltaBadge(totals.cur.total, totals.prev.total) : null;

    return (
      <div className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-title text-[14px] sm:text-[13px] font-bold text-brand-navy leading-tight truncate">
                {title}
              </h4>
              {isComparing && overallDelta && (
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] sm:text-[10px] font-semibold tabular-nums ${overallDelta.className}`}
                  title={`Comparație față de perioada precedentă (${activeSeries.previousPeriodLabel}): ${totals.cur.total} vs ${totals.prev.total}`}
                >
                  <span>{overallDelta.text}</span>
                  <span className="font-normal opacity-80">
                    vs. {activeSeries.previousPeriodLabel}
                  </span>
                </span>
              )}
            </div>
            <p className="text-[12px] sm:text-[11px] text-gray-500 truncate mt-0.5">{subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!canCompare}
              onClick={() => setComparePrevious((prev) => !prev)}
              title={
                canCompare
                  ? `Compară cu perioada precedentă (${activeSeries.previousPeriodLabel})`
                  : "Selectează o perioadă din filtru pentru a compara cu perioada precedentă"
              }
              className={`h-[26px] px-2 rounded-md border text-[12px] sm:text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors select-none ${
                !canCompare
                  ? "bg-gray-50 text-gray-400 border-gray-200 cursor-not-allowed opacity-70"
                  : isComparing
                    ? "bg-brand-navy/10 text-brand-navy border-brand-navy/30 cursor-pointer"
                    : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50 hover:text-brand-navy cursor-pointer"
              }`}
            >
              <ArrowLeftRight size={11} className="shrink-0" />
              <span>Compară perioada precedentă</span>
            </button>

            <MolReportVerticalTabs
              value={filter}
              onChange={setFilter}
              ariaLabel={`Filtru ${title}`}
              canRent={canRent}
              canSale={canSale}
            />
          </div>
        </div>

        {/* Series legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 text-[12px] sm:text-[11px]">
          <div className="flex flex-wrap items-center gap-3">
            {SERIES_LIST.map((series) => {
              const curVal = totals.cur[series.key];
              const prevVal = totals.prev[series.key];
              return (
                <span key={series.key} className="inline-flex items-center gap-1.5 text-gray-700">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: series.color }}
                  />
                  <span>{series.label}</span>
                  <span className="font-semibold text-brand-navy tabular-nums">({curVal})</span>
                  {isComparing && (
                    <span className="text-[11px] sm:text-[10px] text-gray-400 tabular-nums">
                      ant. {prevVal}
                    </span>
                  )}
                </span>
              );
            })}
          </div>

          {isComparing && (
            <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-[10px] text-gray-500">
              <span className="w-4 border-t border-dashed border-gray-400 inline-block" />
              <span>Linie întreruptă = perioada precedentă ({activeSeries.previousPeriodLabel})</span>
            </span>
          )}
        </div>

        {points.length === 0 || !hasAnyValues ? (
          <div className="h-[150px] rounded-md bg-gray-50/70 border border-dashed border-gray-200 flex items-center justify-center text-[13px] sm:text-[12px] text-gray-400">
            Nu există înregistrări pentru graficul de evoluție în perioada selectată.
          </div>
        ) : (
          <div className="relative w-full">
            <svg
              viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
              className="w-full h-[196px] overflow-visible select-none"
              role="img"
              aria-label={`${title}: ${totals.cur.total} total`}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {/* Horizontal gridlines & Y ticks */}
              {geometry.yTicks.map((tick) => {
                const y = PAD_TOP + PLOT_H - (tick / geometry.maxY) * PLOT_H;
                return (
                  <g key={`y-${tick}`}>
                    <line
                      x1={PAD_LEFT}
                      x2={CHART_WIDTH - PAD_RIGHT}
                      y1={y}
                      y2={y}
                      stroke={tick === 0 ? "#E2E8F0" : "#F1F5F9"}
                      strokeDasharray={tick === 0 ? undefined : "3 3"}
                      strokeWidth={1}
                    />
                    <text
                      x={PAD_LEFT - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-gray-400 text-[11px] sm:text-[10px] tabular-nums"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {/* Previous period dashed comparison lines */}
              {isComparing &&
                SERIES_LIST.map((series) => (
                  <path
                    key={`prev-${series.key}`}
                    d={buildSmoothLinePath(geometry.previousCoords[series.key])}
                    fill="none"
                    stroke={series.color}
                    strokeWidth={1.5}
                    strokeDasharray="4 3"
                    strokeOpacity={0.45}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}

              {/* Current period solid line paths */}
              {SERIES_LIST.map((series) => (
                <path
                  key={`cur-${series.key}`}
                  d={buildSmoothLinePath(geometry.currentCoords[series.key])}
                  fill="none"
                  stroke={series.color}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}

              {/* X-axis tick labels */}
              {points.map((pt, idx) => {
                if (!geometry.xLabelIndices.has(idx)) return null;
                const x = geometry.currentCoords.portals[idx]?.x ?? PAD_LEFT;
                return (
                  <text
                    key={`x-${pt.key}`}
                    x={x}
                    y={CHART_HEIGHT - 8}
                    textAnchor="middle"
                    className="fill-gray-400 text-[11px] sm:text-[10px] tabular-nums"
                  >
                    {pt.label}
                  </text>
                );
              })}

              {/* Hover crosshair and active dots */}
              {hoveredIdx !== null && geometry.currentCoords.portals[hoveredIdx] && (
                <g pointerEvents="none">
                  <line
                    x1={activeX}
                    x2={activeX}
                    y1={PAD_TOP}
                    y2={baselineY}
                    stroke="#CBD5E1"
                    strokeDasharray="3 3"
                    strokeWidth={1}
                  />
                  {SERIES_LIST.map((series) => {
                    const coord = geometry.currentCoords[series.key][hoveredIdx];
                    if (!coord) return null;
                    return (
                      <circle
                        key={`dot-${series.key}`}
                        cx={coord.x}
                        cy={coord.y}
                        r={3.5}
                        fill="#FFFFFF"
                        stroke={series.color}
                        strokeWidth={2}
                      />
                    );
                  })}
                </g>
              )}

              {/* Invisible interactive hit columns */}
              {points.map((pt, idx) => {
                const x = geometry.currentCoords.portals[idx]?.x ?? PAD_LEFT;
                const colWidth = points.length === 1 ? PLOT_W : PLOT_W / (points.length - 1);
                const rectX = Math.max(PAD_LEFT, x - colWidth / 2);
                const rectW = Math.min(CHART_WIDTH - PAD_RIGHT - rectX, colWidth);
                return (
                  <rect
                    key={`hit-${pt.key}`}
                    x={rectX}
                    y={PAD_TOP}
                    width={Math.max(8, rectW)}
                    height={PLOT_H}
                    fill="transparent"
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoveredIdx(idx)}
                  />
                );
              })}
            </svg>

            {/* Floating hover tooltip */}
            {activePoint && hoveredIdx !== null && (
              <div
                className="pointer-events-none absolute top-2 z-10 bg-white/95 backdrop-blur-xs border border-gray-200 rounded-md shadow-md px-2.5 py-2 text-[12px] sm:text-[11px] min-w-[184px]"
                style={{
                  left: tooltipAlignRight
                    ? undefined
                    : `calc(${(activeX / CHART_WIDTH) * 100}% + 10px)`,
                  right: tooltipAlignRight
                    ? `calc(${((CHART_WIDTH - activeX) / CHART_WIDTH) * 100}% + 10px)`
                    : undefined,
                }}
              >
                <div className="font-semibold text-brand-navy pb-1 mb-1 border-b border-gray-100 flex items-center justify-between gap-2">
                  <span>{activePoint.label}</span>
                  {activePrevPoint && (
                    <span className="text-[11px] sm:text-[10px] font-normal text-gray-400">
                      vs. {activePrevPoint.label}
                    </span>
                  )}
                </div>
                <div className="space-y-1 tabular-nums">
                  {SERIES_LIST.map((series) => (
                    <div key={`tip-${series.key}`} className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1.5 text-gray-600">
                        <span
                          className="w-2 h-2 rounded-xs"
                          style={{ backgroundColor: series.color }}
                        />
                        {series.label}
                      </span>
                      <span className="font-semibold text-brand-navy">
                        {activePoint[series.key]}
                        {activePrevPoint && (
                          <span className="text-[11px] sm:text-[10px] font-normal text-gray-400 ml-1">
                            (ant. {activePrevPoint[series.key]})
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  });

MolReportCategoryEvolutionChart.displayName = "MolReportCategoryEvolutionChart";
