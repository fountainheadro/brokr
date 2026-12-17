/**
 * Canonical 10-band Matching score color scale anchored to the CRM Dashboard donut palette:
 * - Greens from Dashboard donuts: #16A34A (90–100%), #2EC065 (80–89%), #5CD989 (70–79%)
 * - Transition: yellow-green (60–69%), yellow (50–59%), red-yellow (40–49%)
 * - Reds from Dashboard donuts: #DC2626 (30–39%), darker red (20–29%), dark red (10–19%)
 * - Black: #111827 (1–9%)
 *
 * Shared across consolidated Matching cards, Matching Details page cards, and the
 * `Pereche test` split button options.
 */

export type MatchingScoreBandId =
  | "90-100"
  | "80-89"
  | "70-79"
  | "60-69"
  | "50-59"
  | "40-49"
  | "30-39"
  | "20-29"
  | "10-19"
  | "1-9";

export interface MatchingScoreBandConfig {
  id: MatchingScoreBandId;
  min: number;
  max: number;
  label: string;
  shortDescription: string;
  hex: string;
  /** Solid badge styling (for card header % area and detail card score pill) */
  badgeClass: string;
  /** High-contrast text color when rendered on light/white surfaces */
  textClass: string;
  /** Solid fill class for progress bars and dropdown swatches */
  barClass: string;
  /** Subtle border accent class */
  borderClass: string;
}

export const MATCHING_SCORE_BANDS: readonly MatchingScoreBandConfig[] = [
  {
    id: "90-100",
    min: 90,
    max: 100,
    label: "90–100%",
    shortDescription: "Verde intens",
    hex: "#16A34A",
    badgeClass: "bg-[#16A34A] text-white border-[#15803D]",
    textClass: "text-[#15803D]",
    barClass: "bg-[#16A34A]",
    borderClass: "border-[#16A34A]/40",
  },
  {
    id: "80-89",
    min: 80,
    max: 89,
    label: "80–89%",
    shortDescription: "Verde mediu",
    hex: "#2EC065",
    badgeClass: "bg-[#2EC065] text-white border-[#22A554]",
    textClass: "text-[#1E8E4A]",
    barClass: "bg-[#2EC065]",
    borderClass: "border-[#2EC065]/40",
  },
  {
    id: "70-79",
    min: 70,
    max: 79,
    label: "70–79%",
    shortDescription: "Verde deschis",
    hex: "#5CD989",
    badgeClass: "bg-[#5CD989] text-[#052E16] border-[#3EC470]",
    textClass: "text-[#248A4D]",
    barClass: "bg-[#5CD989]",
    borderClass: "border-[#5CD989]/50",
  },
  {
    id: "60-69",
    min: 60,
    max: 69,
    label: "60–69%",
    shortDescription: "Galben-verde",
    hex: "#A3D95B",
    badgeClass: "bg-[#A3D95B] text-[#1A2E05] border-[#84BC3E]",
    textClass: "text-[#4D7C0F]",
    barClass: "bg-[#A3D95B]",
    borderClass: "border-[#A3D95B]/50",
  },
  {
    id: "50-59",
    min: 50,
    max: 59,
    label: "50–59%",
    shortDescription: "Galben",
    hex: "#FACC15",
    badgeClass: "bg-[#FACC15] text-[#422006] border-[#EAB308]",
    textClass: "text-[#A16207]",
    barClass: "bg-[#FACC15]",
    borderClass: "border-[#EAB308]/50",
  },
  {
    id: "40-49",
    min: 40,
    max: 49,
    label: "40–49%",
    shortDescription: "Roșu-galben",
    hex: "#F97316",
    badgeClass: "bg-[#F97316] text-white border-[#EA580C]",
    textClass: "text-[#C2410C]",
    barClass: "bg-[#F97316]",
    borderClass: "border-[#F97316]/45",
  },
  {
    id: "30-39",
    min: 30,
    max: 39,
    label: "30–39%",
    shortDescription: "Roșu",
    hex: "#DC2626",
    badgeClass: "bg-[#DC2626] text-white border-[#B91C1C]",
    textClass: "text-[#DC2626]",
    barClass: "bg-[#DC2626]",
    borderClass: "border-[#DC2626]/40",
  },
  {
    id: "20-29",
    min: 20,
    max: 29,
    label: "20–29%",
    shortDescription: "Roșu mai închis",
    hex: "#B91C1C",
    badgeClass: "bg-[#B91C1C] text-white border-[#991B1B]",
    textClass: "text-[#991B1B]",
    barClass: "bg-[#B91C1C]",
    borderClass: "border-[#B91C1C]/40",
  },
  {
    id: "10-19",
    min: 10,
    max: 19,
    label: "10–19%",
    shortDescription: "Roșu închis",
    hex: "#7F1D1D",
    badgeClass: "bg-[#7F1D1D] text-white border-[#631515]",
    textClass: "text-[#7F1D1D]",
    barClass: "bg-[#7F1D1D]",
    borderClass: "border-[#7F1D1D]/40",
  },
  {
    id: "1-9",
    min: 1,
    max: 9,
    label: "1–9%",
    shortDescription: "Negru",
    hex: "#111827",
    badgeClass: "bg-[#111827] text-white border-[#030712]",
    textClass: "text-[#111827]",
    barClass: "bg-[#111827]",
    borderClass: "border-[#111827]/40",
  },
] as const;

const FALLBACK_NA_BAND: MatchingScoreBandConfig = {
  id: "1-9",
  min: 0,
  max: 0,
  label: "N/A",
  shortDescription: "N/A",
  hex: "#9CA3AF",
  badgeClass: "bg-gray-100 text-gray-500 border-gray-200",
  textClass: "text-gray-400",
  barClass: "bg-gray-300",
  borderClass: "border-gray-200",
};

const BAND_BY_ID = new Map<MatchingScoreBandId, MatchingScoreBandConfig>(
  MATCHING_SCORE_BANDS.map((band) => [band.id, band])
);

export function getMatchingScoreBandById(id: MatchingScoreBandId): MatchingScoreBandConfig {
  return BAND_BY_ID.get(id) || MATCHING_SCORE_BANDS[0];
}

export function getMatchingScoreBand(score: number | null | undefined): MatchingScoreBandConfig {
  if (score === null || score === undefined || !Number.isFinite(score)) {
    return FALLBACK_NA_BAND;
  }
  const rounded = Math.max(0, Math.min(100, Math.round(score)));
  if (rounded >= 90) return MATCHING_SCORE_BANDS[0];
  if (rounded >= 80) return MATCHING_SCORE_BANDS[1];
  if (rounded >= 70) return MATCHING_SCORE_BANDS[2];
  if (rounded >= 60) return MATCHING_SCORE_BANDS[3];
  if (rounded >= 50) return MATCHING_SCORE_BANDS[4];
  if (rounded >= 40) return MATCHING_SCORE_BANDS[5];
  if (rounded >= 30) return MATCHING_SCORE_BANDS[6];
  if (rounded >= 20) return MATCHING_SCORE_BANDS[7];
  if (rounded >= 10) return MATCHING_SCORE_BANDS[8];
  return MATCHING_SCORE_BANDS[9];
}

export function formatMatchingScorePercent(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score)) return "N/A";
  const rounded = Math.round(score);
  return `${rounded}%`;
}
