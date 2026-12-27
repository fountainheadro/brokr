import React, { useId, useMemo, useState } from "react";
import type { AgentReportEvolutionPoint } from "../../../core/agency/svc_admin-workspace-reports";

export interface MolReportEvolutionAreaChartProps {
  title?: string;
  subtitle?: string;
  points: AgentReportEvolutionPoint[];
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

const SERIES_COLORS = {
  total: "#1E293B",
  rent: "#C9A227",
  sale: "#2563EB",
} as const;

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

function buildAreaPath(
  coords: Array<{ x: number; y: number }>,
  baselineY: number
): string {
  if (coords.length === 0) return "";
  if (coords.length === 1) {
    const { x, y } = coords[0];
    return `M ${(x - 16).toFixed(1)} ${baselineY.toFixed(1)} L ${(x - 16).toFixed(1)} ${y.toFixed(1)} L ${(x + 16).toFixed(1)} ${y.toFixed(1)} L ${(x + 16).toFixed(1)} ${baselineY.toFixed(1)} Z`;
  }
  const line = buildSmoothLinePath(coords);
  const first = coords[0];
  const last = coords[coords.length - 1];
  return `${line} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
}

/**
 * Full-width responsive SVG Area Chart for `Evoluție` displaying Total, Închirieri, and Vânzări
 * over the selected time period with interactive hover crosshair and tooltip.
 */
export const MolReportEvolutionAreaChart: React.FC<MolReportEvolutionAreaChartProps> = React.memo(
  ({
    title = "Evoluție",
    subtitle = "Evoluție în timp (Total, Închirieri, Vânzări)",
    points,
    canRent = true,
    canSale = true,
  }) => {
    const uid = useId().replace(/:/g, "");
    const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

    const hasAnyValues = useMemo(
      () => points.some((p) => p.total > 0 || p.rent > 0 || p.sale > 0),
      [points]
    );

    const seriesTotals = useMemo(() => {
      let total = 0;
      let rent = 0;
      let sale = 0;
      for (const p of points) {
        total += p.total;
        rent += p.rent;
        sale += p.sale;
      }
      return { total, rent, sale };
    }, [points]);

    const geometry = useMemo(() => {
      const count = points.length;
      if (count === 0) {
        return {
          yTicks: [0, 1, 2, 3, 4],
          maxY: 4,
          totalCoords: [] as Array<{ x: number; y: number }>,
          rentCoords: [] as Array<{ x: number; y: number }>,
          saleCoords: [] as Array<{ x: number; y: number }>,
          xLabelIndices: new Set<number>(),
        };
      }

      let rawMax = 0;
      for (const p of points) {
        if (p.total > rawMax) rawMax = p.total;
        if (canRent && p.rent > rawMax) rawMax = p.rent;
        if (canSale && p.sale > rawMax) rawMax = p.sale;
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

      const totalCoords = points.map((p, i) => ({ x: getX(i), y: getY(p.total) }));
      const rentCoords = points.map((p, i) => ({ x: getX(i), y: getY(p.rent) }));
      const saleCoords = points.map((p, i) => ({ x: getX(i), y: getY(p.sale) }));

      // Show up to 8 evenly spaced X-axis labels so text never collides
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

      return { yTicks, maxY, totalCoords, rentCoords, saleCoords, xLabelIndices };
    }, [points, canRent, canSale]);

    const baselineY = PAD_TOP + PLOT_H;
    const activePoint = hoveredIdx !== null ? points[hoveredIdx] || null : null;
    const activeX =
      hoveredIdx !== null && geometry.totalCoords[hoveredIdx]
        ? geometry.totalCoords[hoveredIdx].x
        : 0;
    const tooltipAlignRight = activeX > CHART_WIDTH * 0.68;

    return (
      <div className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div className="min-w-0">
            <h4 className="font-title text-[14px] sm:text-[13px] font-bold text-brand-navy leading-tight truncate">
              {title}
            </h4>
            <p className="text-[12px] sm:text-[11px] text-gray-500 truncate mt-0.5">{subtitle}</p>
          </div>

          {/* Series legend */}
          <div className="flex flex-wrap items-center gap-3 text-[12px] sm:text-[11px] shrink-0">
            <span className="inline-flex items-center gap-1.5 text-gray-700">
              <span
                className="w-2.5 h-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: SERIES_COLORS.total }}
              />
              <span>Total</span>
              <span className="font-semibold text-brand-navy tabular-nums">
                ({seriesTotals.total})
              </span>
            </span>
            {canRent && (
              <span className="inline-flex items-center gap-1.5 text-gray-700">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: SERIES_COLORS.rent }}
                />
                <span>Închirieri</span>
                <span className="font-semibold text-brand-navy tabular-nums">
                  ({seriesTotals.rent})
                </span>
              </span>
            )}
            {canSale && (
              <span className="inline-flex items-center gap-1.5 text-gray-700">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: SERIES_COLORS.sale }}
                />
                <span>Vânzări</span>
                <span className="font-semibold text-brand-navy tabular-nums">
                  ({seriesTotals.sale})
                </span>
              </span>
            )}
          </div>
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
              aria-label={`${title}: ${seriesTotals.total} total`}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <defs>
                <linearGradient id={`grad-total-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={SERIES_COLORS.total} stopOpacity="0.18" />
                  <stop offset="100%" stopColor={SERIES_COLORS.total} stopOpacity="0.01" />
                </linearGradient>
                <linearGradient id={`grad-rent-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={SERIES_COLORS.rent} stopOpacity="0.24" />
                  <stop offset="100%" stopColor={SERIES_COLORS.rent} stopOpacity="0.02" />
                </linearGradient>
                <linearGradient id={`grad-sale-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={SERIES_COLORS.sale} stopOpacity="0.22" />
                  <stop offset="100%" stopColor={SERIES_COLORS.sale} stopOpacity="0.02" />
                </linearGradient>
              </defs>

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

              {/* Area fills */}
              <path
                d={buildAreaPath(geometry.totalCoords, baselineY)}
                fill={`url(#grad-total-${uid})`}
              />
              {canRent && (
                <path
                  d={buildAreaPath(geometry.rentCoords, baselineY)}
                  fill={`url(#grad-rent-${uid})`}
                />
              )}
              {canSale && (
                <path
                  d={buildAreaPath(geometry.saleCoords, baselineY)}
                  fill={`url(#grad-sale-${uid})`}
                />
              )}

              {/* Stroke lines */}
              <path
                d={buildSmoothLinePath(geometry.totalCoords)}
                fill="none"
                stroke={SERIES_COLORS.total}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {canRent && (
                <path
                  d={buildSmoothLinePath(geometry.rentCoords)}
                  fill="none"
                  stroke={SERIES_COLORS.rent}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {canSale && (
                <path
                  d={buildSmoothLinePath(geometry.saleCoords)}
                  fill="none"
                  stroke={SERIES_COLORS.sale}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* X-axis tick labels */}
              {points.map((pt, idx) => {
                if (!geometry.xLabelIndices.has(idx)) return null;
                const x = geometry.totalCoords[idx]?.x ?? PAD_LEFT;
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
              {hoveredIdx !== null && geometry.totalCoords[hoveredIdx] && (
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
                  <circle
                    cx={geometry.totalCoords[hoveredIdx].x}
                    cy={geometry.totalCoords[hoveredIdx].y}
                    r={4}
                    fill="#FFFFFF"
                    stroke={SERIES_COLORS.total}
                    strokeWidth={2}
                  />
                  {canRent && geometry.rentCoords[hoveredIdx] && (
                    <circle
                      cx={geometry.rentCoords[hoveredIdx].x}
                      cy={geometry.rentCoords[hoveredIdx].y}
                      r={3.5}
                      fill="#FFFFFF"
                      stroke={SERIES_COLORS.rent}
                      strokeWidth={2}
                    />
                  )}
                  {canSale && geometry.saleCoords[hoveredIdx] && (
                    <circle
                      cx={geometry.saleCoords[hoveredIdx].x}
                      cy={geometry.saleCoords[hoveredIdx].y}
                      r={3.5}
                      fill="#FFFFFF"
                      stroke={SERIES_COLORS.sale}
                      strokeWidth={2}
                    />
                  )}
                </g>
              )}

              {/* Invisible interactive hit columns */}
              {points.map((pt, idx) => {
                const x = geometry.totalCoords[idx]?.x ?? PAD_LEFT;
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

            {/* Floating tooltip */}
            {activePoint && hoveredIdx !== null && (
              <div
                className="pointer-events-none absolute top-2 z-10 bg-white/95 backdrop-blur-xs border border-gray-200 rounded-md shadow-md px-2.5 py-2 text-[12px] sm:text-[11px] min-w-[136px]"
                style={{
                  left: tooltipAlignRight
                    ? undefined
                    : `calc(${(activeX / CHART_WIDTH) * 100}% + 10px)`,
                  right: tooltipAlignRight
                    ? `calc(${((CHART_WIDTH - activeX) / CHART_WIDTH) * 100}% + 10px)`
                    : undefined,
                }}
              >
                <div className="font-semibold text-brand-navy pb-1 mb-1 border-b border-gray-100">
                  {activePoint.label}
                </div>
                <div className="space-y-0.5 tabular-nums">
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-gray-600">
                      <span
                        className="w-2 h-2 rounded-xs"
                        style={{ backgroundColor: SERIES_COLORS.total }}
                      />
                      Total
                    </span>
                    <span className="font-semibold text-brand-navy">{activePoint.total}</span>
                  </div>
                  {canRent && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1.5 text-gray-600">
                        <span
                          className="w-2 h-2 rounded-xs"
                          style={{ backgroundColor: SERIES_COLORS.rent }}
                        />
                        Închirieri
                      </span>
                      <span className="font-semibold text-brand-navy">{activePoint.rent}</span>
                    </div>
                  )}
                  {canSale && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1.5 text-gray-600">
                        <span
                          className="w-2 h-2 rounded-xs"
                          style={{ backgroundColor: SERIES_COLORS.sale }}
                        />
                        Vânzări
                      </span>
                      <span className="font-semibold text-brand-navy">{activePoint.sale}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
);

MolReportEvolutionAreaChart.displayName = "MolReportEvolutionAreaChart";
