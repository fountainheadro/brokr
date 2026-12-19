import {
  METRO_LINE_COLORS,
  type BucharestMetroStation,
} from "../../../core/matching/cfg_matching-metro";
import { formatDistanceShort } from "../../../core/matching/cfg_matching-geo";
import { getMatchingScoreBand } from "../../../core/matching/cfg_matching-score-colors";
import type { MatchingZoneOpportunityItem } from "../../../core/matching/typ_matching";

export function formatShortRadarScore(score: number | null): string {
  if (score === null || Number.isNaN(score)) return "N/A";
  return `${Math.round(score)}%`;
}

export function getRadarScoreColor(score: number | null): string {
  return getMatchingScoreBand(score).hex;
}

/**
 * XSS-safe classic teardrop map pin colored by the canonical 10-band Matching score scale.
 * - Strictly uses document.createElement + textContent (zero innerHTML).
 * - Inner dot (and upright "?" for zone-estimated properties) is always white (#FFFFFF).
 * - Selected state always renders in the primary color (default dark blue #051D35).
 */
export function buildMatchingTeardropPinElement(params: {
  score: number | null;
  titleText: string;
  isSelected: boolean;
  isHovered: boolean;
  isDimmed?: boolean;
  isZoneEstimated?: boolean;
  kind: "cerere" | "property";
}): HTMLElement {
  const fillColor = params.isSelected
    ? "var(--color-primary, #051D35)"
    : getMatchingScoreBand(params.score).hex;

  const wrapper = document.createElement("div");
  wrapper.title = params.titleText;
  wrapper.style.position = "relative";
  wrapper.style.width = "26px";
  wrapper.style.height = "34px";
  wrapper.style.display = "flex";
  wrapper.style.alignItems = "flex-start";
  wrapper.style.justifyContent = "center";
  wrapper.style.transform = params.isSelected
    ? "translate(-50%, -100%) scale(1.22)"
    : params.isHovered
      ? "translate(-50%, -100%) scale(1.14)"
      : "translate(-50%, -100%)";
  wrapper.style.opacity = params.isDimmed ? "0.42" : "1";
  wrapper.style.transition =
    "transform 140ms cubic-bezier(0.16, 1, 0.3, 1), opacity 140ms ease";
  wrapper.style.cursor = "pointer";
  wrapper.style.userSelect = "none";

  const head = document.createElement("div");
  head.style.width = "24px";
  head.style.height = "24px";
  head.style.borderRadius = "50% 50% 50% 0";
  head.style.transform = "rotate(-45deg)";
  head.style.backgroundColor = fillColor;
  head.style.border = "2px solid #FFFFFF";
  head.style.boxShadow = params.isSelected
    ? "0 0 0 3px rgba(5,29,53,0.28), 0 6px 14px rgba(5,29,53,0.42)"
    : params.isHovered
      ? "0 6px 14px rgba(5,29,53,0.42)"
      : "0 2px 7px rgba(5,29,53,0.32)";
  head.style.display = "flex";
  head.style.alignItems = "center";
  head.style.justifyContent = "center";

  if (params.kind === "property" && params.isZoneEstimated) {
    const questionEl = document.createElement("span");
    questionEl.textContent = "?";
    questionEl.style.transform = "rotate(45deg)";
    questionEl.style.color = "#FFFFFF";
    questionEl.style.fontSize = "12px";
    questionEl.style.fontWeight = "800";
    questionEl.style.lineHeight = "1";
    questionEl.style.display = "block";
    head.appendChild(questionEl);
  } else {
    const innerDot = document.createElement("div");
    innerDot.style.width = "8px";
    innerDot.style.height = "8px";
    innerDot.style.borderRadius = "9999px";
    innerDot.style.backgroundColor = "#FFFFFF";
    head.appendChild(innerDot);
  }

  wrapper.appendChild(head);
  return wrapper;
}

export function formatNearMissDeltaText(params: {
  distanceMeters?: number | null;
  budgetDeltaEur?: number | null;
  budgetDeltaPercent?: number | null;
}): string {
  const parts: string[] = [];
  if (
    params.distanceMeters !== null &&
    params.distanceMeters !== undefined &&
    params.distanceMeters > 0
  ) {
    parts.push(`+${formatDistanceShort(params.distanceMeters)}`);
  }
  if (
    params.budgetDeltaEur !== null &&
    params.budgetDeltaEur !== undefined &&
    params.budgetDeltaEur > 0
  ) {
    parts.push(`+${params.budgetDeltaEur.toLocaleString("ro-RO")}€`);
  } else if (
    params.budgetDeltaPercent !== null &&
    params.budgetDeltaPercent !== undefined &&
    params.budgetDeltaPercent > 0
  ) {
    parts.push(`+${Math.round(params.budgetDeltaPercent)}%`);
  }
  return parts.join(" · ");
}

/**
 * XSS-safe DOM builder for a score-coded property pin (strictly textContent, zero innerHTML).
 */
export function buildPropertyPinElement(params: {
  score: number | null;
  priceLabel: string;
  matchCount: number;
  isSelected: boolean;
  isHovered: boolean;
  routeStopNumber: number | null;
  isZoneEstimated?: boolean;
}): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.style.display = "inline-flex";
  wrapper.style.flexDirection = "column";
  wrapper.style.alignItems = "center";
  wrapper.style.transform =
    params.isSelected || params.isHovered
      ? "translate(-50%, -100%) scale(1.08)"
      : "translate(-50%, -100%)";
  wrapper.style.transition = "transform 150ms cubic-bezier(0.16, 1, 0.3, 1)";
  wrapper.style.cursor = "pointer";
  wrapper.style.userSelect = "none";
  if (params.isZoneEstimated) {
    wrapper.title = "Locație estimată după zonă (fără stradă și număr exact)";
  }

  const bg = getRadarScoreColor(params.score);
  const pill = document.createElement("div");
  pill.style.display = "inline-flex";
  pill.style.alignItems = "center";
  pill.style.gap = "5px";
  pill.style.padding = "4px 9px";
  pill.style.borderRadius = "9999px";
  pill.style.backgroundColor = bg;
  pill.style.color = "#FFFFFF";
  pill.style.border = params.isSelected
    ? "2px solid var(--color-brand-gold, #BE9662)"
    : "1.5px solid #FFFFFF";
  pill.style.boxShadow =
    params.isSelected || params.isHovered
      ? "0 8px 20px rgba(var(--brand-primary-rgb, 5, 29, 53), 0.36)"
      : "0 2px 8px rgba(var(--brand-primary-rgb, 5, 29, 53), 0.22)";
  pill.style.fontSize = "11px";
  pill.style.fontWeight = "600";
  pill.style.fontVariantNumeric = "tabular-nums";
  pill.style.lineHeight = "1.15";
  pill.style.whiteSpace = "nowrap";

  if (params.routeStopNumber !== null) {
    const stopBadge = document.createElement("span");
    stopBadge.textContent = String(params.routeStopNumber);
    stopBadge.style.display = "inline-flex";
    stopBadge.style.alignItems = "center";
    stopBadge.style.justifyContent = "center";
    stopBadge.style.width = "16px";
    stopBadge.style.height = "16px";
    stopBadge.style.borderRadius = "9999px";
    stopBadge.style.backgroundColor = "var(--color-brand-gold, #BE9662)";
    stopBadge.style.color = "var(--color-brand-navy, #051D35)";
    stopBadge.style.fontSize = "9.5px";
    stopBadge.style.fontWeight = "700";
    pill.appendChild(stopBadge);
  } else if (params.isZoneEstimated) {
    const qMark = document.createElement("span");
    qMark.textContent = "?";
    qMark.style.display = "inline-flex";
    qMark.style.alignItems = "center";
    qMark.style.justifyContent = "center";
    qMark.style.width = "15px";
    qMark.style.height = "15px";
    qMark.style.borderRadius = "9999px";
    qMark.style.backgroundColor = "rgba(var(--brand-accent-rgb, 190, 150, 98), 0.28)";
    qMark.style.color = "#FDE68A";
    qMark.style.fontSize = "10px";
    qMark.style.fontWeight = "800";
    pill.appendChild(qMark);
  }

  const scoreSpan = document.createElement("span");
  scoreSpan.textContent = formatShortRadarScore(params.score);
  pill.appendChild(scoreSpan);

  if (params.priceLabel) {
    const sep = document.createElement("span");
    sep.textContent = "·";
    sep.style.opacity = "0.55";
    pill.appendChild(sep);

    const priceSpan = document.createElement("span");
    priceSpan.textContent = params.priceLabel;
    priceSpan.style.fontWeight = "500";
    pill.appendChild(priceSpan);
  }

  if (params.matchCount > 1) {
    const countSpan = document.createElement("span");
    countSpan.textContent = `×${params.matchCount}`;
    countSpan.style.padding = "0 4px";
    countSpan.style.borderRadius = "9999px";
    countSpan.style.backgroundColor = "rgba(var(--brand-accent-rgb, 190, 150, 98), 0.28)";
    countSpan.style.color = "#FDE68A";
    countSpan.style.fontSize = "9.5px";
    countSpan.style.fontWeight = "700";
    pill.appendChild(countSpan);
  }

  const pointer = document.createElement("div");
  pointer.style.width = "0";
  pointer.style.height = "0";
  pointer.style.borderLeft = "5px solid transparent";
  pointer.style.borderRight = "5px solid transparent";
  pointer.style.borderTop = `6px solid ${params.isSelected ? "var(--color-brand-gold, #BE9662)" : bg}`;
  pointer.style.marginTop = "-1px";

  wrapper.appendChild(pill);
  wrapper.appendChild(pointer);
  return wrapper;
}

/**
 * Smart cluster bubble for overlapping properties at lower zoom levels.
 */
export function buildClusterPinElement(params: {
  count: number;
  minScore: number | null;
  maxScore: number | null;
  hasSelected: boolean;
}): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.style.display = "inline-flex";
  wrapper.style.alignItems = "center";
  wrapper.style.gap = "5px";
  wrapper.style.padding = "5px 10px";
  wrapper.style.borderRadius = "9999px";
  wrapper.style.backgroundColor = "var(--color-brand-navy, #051D35)";
  wrapper.style.color = "#FFFFFF";
  wrapper.style.border = params.hasSelected
    ? "2px solid var(--color-brand-gold, #BE9662)"
    : "2px solid rgba(var(--brand-accent-rgb, 190, 150, 98), 0.85)";
  wrapper.style.boxShadow = "0 6px 16px rgba(var(--brand-primary-rgb, 5, 29, 53), 0.32)";
  wrapper.style.fontSize = "11px";
  wrapper.style.fontWeight = "600";
  wrapper.style.fontVariantNumeric = "tabular-nums";
  wrapper.style.whiteSpace = "nowrap";
  wrapper.style.transform = "translate(-50%, -50%)";
  wrapper.style.cursor = "pointer";
  wrapper.style.userSelect = "none";

  const countCircle = document.createElement("span");
  countCircle.textContent = String(params.count);
  countCircle.style.display = "inline-flex";
  countCircle.style.alignItems = "center";
  countCircle.style.justifyContent = "center";
  countCircle.style.minWidth = "18px";
  countCircle.style.height = "18px";
  countCircle.style.padding = "0 4px";
  countCircle.style.borderRadius = "9999px";
  countCircle.style.backgroundColor = "var(--color-brand-gold, #BE9662)";
  countCircle.style.color = "var(--color-brand-navy, #051D35)";
  countCircle.style.fontSize = "10px";
  countCircle.style.fontWeight = "700";
  wrapper.appendChild(countCircle);

  const label = document.createElement("span");
  if (params.minScore !== null && params.maxScore !== null) {
    const lo = Math.round(params.minScore);
    const hi = Math.round(params.maxScore);
    label.textContent = lo === hi ? `oferte · ${hi}%` : `oferte · ${lo}–${hi}%`;
  } else {
    label.textContent = "oferte";
  }
  wrapper.appendChild(label);

  return wrapper;
}

/**
 * Ghosted dashed pin for Deal-Stretcher unlocked near-miss properties (zone / budget / both).
 */
export function buildNearMissPinElement(params: {
  score: number | null;
  deltaText: string;
  isSelected: boolean;
}): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.style.display = "inline-flex";
  wrapper.style.alignItems = "center";
  wrapper.style.gap = "4px";
  wrapper.style.padding = "3px 8px";
  wrapper.style.borderRadius = "9999px";
  wrapper.style.backgroundColor = params.isSelected
    ? "rgba(254, 243, 199, 0.98)"
    : "rgba(255, 255, 255, 0.94)";
  wrapper.style.color = "#92400E";
  wrapper.style.border = params.isSelected ? "2px solid #B45309" : "1.5px dashed #D97706";
  wrapper.style.boxShadow = params.isSelected
    ? "0 6px 14px rgba(180,83,9,0.28)"
    : "0 2px 6px rgba(146,64,14,0.16)";
  wrapper.style.fontSize = "10.5px";
  wrapper.style.fontWeight = "600";
  wrapper.style.fontVariantNumeric = "tabular-nums";
  wrapper.style.whiteSpace = "nowrap";
  wrapper.style.transform = params.isSelected
    ? "translate(-50%, -50%) scale(1.06)"
    : "translate(-50%, -50%)";
  wrapper.style.cursor = "pointer";
  wrapper.style.userSelect = "none";

  const label = document.createElement("span");
  label.textContent = params.deltaText
    ? `~${formatShortRadarScore(params.score)} · ${params.deltaText}`
    : `~${formatShortRadarScore(params.score)}`;
  wrapper.appendChild(label);
  return wrapper;
}

/**
 * Clean floating label stamped at the apex of a curved Match Beam.
 */
export function buildBeamDeltaLabelElement(text: string, tone: "match" | "nearmiss"): HTMLElement {
  const el = document.createElement("div");
  el.textContent = text;
  el.style.padding = "1px 6px";
  el.style.borderRadius = "9999px";
  el.style.backgroundColor = tone === "nearmiss" ? "#FEF3C7" : "rgba(255,255,255,0.95)";
  el.style.border =
    tone === "nearmiss"
      ? "1px solid #D97706"
      : "1px solid rgba(var(--brand-primary-rgb, 5, 29, 53), 0.18)";
  el.style.color = tone === "nearmiss" ? "#92400E" : "var(--color-brand-navy, #051D35)";
  el.style.fontSize = "9.5px";
  el.style.fontWeight = "600";
  el.style.fontVariantNumeric = "tabular-nums";
  el.style.whiteSpace = "nowrap";
  el.style.transform = "translate(-50%, -50%)";
  el.style.boxShadow = "0 2px 6px rgba(var(--brand-primary-rgb, 5, 29, 53), 0.14)";
  el.style.pointerEvents = "none";
  return el;
}

/**
 * Subtle M1–M5 Bucharest Metro station dot with crisp hover title.
 */
export function buildMetroDotElement(station: BucharestMetroStation, showName: boolean): HTMLElement {
  const container = document.createElement("div");
  container.style.display = "inline-flex";
  container.style.alignItems = "center";
  container.style.gap = "3px";
  container.style.transform = "translate(-50%, -50%)";
  container.style.pointerEvents = "auto";
  container.title = `Metrou ${station.name} (${station.lines.join("/")})`;

  const dot = document.createElement("span");
  dot.textContent = "M";
  dot.style.display = "inline-flex";
  dot.style.alignItems = "center";
  dot.style.justifyContent = "center";
  dot.style.width = "15px";
  dot.style.height = "15px";
  dot.style.borderRadius = "9999px";
  dot.style.backgroundColor = METRO_LINE_COLORS[station.lines[0]];
  dot.style.color = "#FFFFFF";
  dot.style.border = "1.5px solid #FFFFFF";
  dot.style.boxShadow = "0 1px 4px rgba(15,23,42,0.28)";
  dot.style.fontSize = "8.5px";
  dot.style.fontWeight = "700";
  dot.style.lineHeight = "1";
  container.appendChild(dot);

  if (showName) {
    const nameEl = document.createElement("span");
    nameEl.textContent = station.name;
    nameEl.style.padding = "1px 4px";
    nameEl.style.borderRadius = "4px";
    nameEl.style.backgroundColor = "rgba(255,255,255,0.88)";
    nameEl.style.color = "#334155";
    nameEl.style.fontSize = "9px";
    nameEl.style.fontWeight = "600";
    nameEl.style.whiteSpace = "nowrap";
    nameEl.style.boxShadow = "0 1px 3px rgba(15,23,42,0.12)";
    container.appendChild(nameEl);
  }

  return container;
}

/**
 * Dual-metric Opportunity Radar bubble ("Cerere vs. Ofertă" lens).
 * Highlights acquisition hotspots in gold where client demand exceeds available supply.
 */
export function buildOpportunityBubbleElement(
  item: MatchingZoneOpportunityItem,
  isSelected: boolean
): HTMLElement {
  const isHotspot = item.cereriCount > item.propertiesCount;
  const wrapper = document.createElement("div");
  wrapper.style.display = "inline-flex";
  wrapper.style.flexDirection = "column";
  wrapper.style.alignItems = "center";
  wrapper.style.padding = "5px 9px";
  wrapper.style.borderRadius = "10px";
  wrapper.style.backgroundColor = isHotspot
    ? "rgba(var(--brand-primary-rgb, 5, 29, 53), 0.94)"
    : "rgba(255, 255, 255, 0.95)";
  wrapper.style.color = isHotspot ? "#FFFFFF" : "var(--color-brand-navy, #051D35)";
  wrapper.style.border = isSelected
    ? "2px solid var(--color-brand-gold, #BE9662)"
    : isHotspot
      ? "1.5px solid var(--color-brand-gold, #BE9662)"
      : "1.5px solid #CBD5E1";
  wrapper.style.boxShadow = isSelected
    ? "0 8px 20px rgba(var(--brand-primary-rgb, 5, 29, 53), 0.34)"
    : "0 3px 10px rgba(var(--brand-primary-rgb, 5, 29, 53), 0.18)";
  wrapper.style.transform = isSelected
    ? "translate(-50%, -50%) scale(1.06)"
    : "translate(-50%, -50%)";
  wrapper.style.cursor = "pointer";
  wrapper.style.userSelect = "none";
  wrapper.style.whiteSpace = "nowrap";

  const titleEl = document.createElement("div");
  titleEl.textContent = item.zoneLabel;
  titleEl.style.fontSize = "10.5px";
  titleEl.style.fontWeight = "600";
  titleEl.style.lineHeight = "1.2";
  wrapper.appendChild(titleEl);

  const metricsEl = document.createElement("div");
  metricsEl.style.display = "inline-flex";
  metricsEl.style.alignItems = "center";
  metricsEl.style.gap = "5px";
  metricsEl.style.marginTop = "2px";
  metricsEl.style.fontSize = "9.5px";
  metricsEl.style.fontVariantNumeric = "tabular-nums";

  const demandSpan = document.createElement("span");
  demandSpan.textContent = `${item.cereriCount} cer.`;
  demandSpan.style.color = isHotspot ? "#FDE68A" : "#8A6738";
  demandSpan.style.fontWeight = "700";

  const sep = document.createElement("span");
  sep.textContent = "/";
  sep.style.opacity = "0.5";

  const supplySpan = document.createElement("span");
  supplySpan.textContent = `${item.propertiesCount} of.`;
  supplySpan.style.color = isHotspot ? "#CBD5E1" : "#475569";
  supplySpan.style.fontWeight = "500";

  metricsEl.appendChild(demandSpan);
  metricsEl.appendChild(sep);
  metricsEl.appendChild(supplySpan);
  wrapper.appendChild(metricsEl);

  return wrapper;
}

export function buildHaloLabelElement(label: string): HTMLElement {
  const el = document.createElement("div");
  el.textContent = label;
  el.style.padding = "2px 7px";
  el.style.borderRadius = "9999px";
  el.style.backgroundColor = "rgba(255,255,255,0.92)";
  el.style.border = "1px solid rgba(var(--brand-accent-rgb, 190, 150, 98), 0.6)";
  el.style.color = "var(--color-brand-gold, #BE9662)";
  el.style.fontSize = "9.5px";
  el.style.fontWeight = "600";
  el.style.whiteSpace = "nowrap";
  el.style.transform = "translate(-50%, -50%)";
  el.style.pointerEvents = "none";
  return el;
}

export function buildRouteLegLabelElement(distLabel: string): HTMLElement {
  const el = document.createElement("div");
  el.textContent = distLabel;
  el.style.padding = "2px 7px";
  el.style.borderRadius = "9999px";
  el.style.backgroundColor = "var(--color-brand-navy, #051D35)";
  el.style.color = "var(--color-brand-gold, #BE9662)";
  el.style.fontSize = "9.5px";
  el.style.fontWeight = "600";
  el.style.fontVariantNumeric = "tabular-nums";
  el.style.whiteSpace = "nowrap";
  el.style.transform = "translate(-50%, -50%)";
  el.style.boxShadow = "0 2px 6px rgba(var(--brand-primary-rgb, 5, 29, 53), 0.28)";
  el.style.pointerEvents = "none";
  return el;
}
