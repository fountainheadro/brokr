/**
 * Canonical parser, formatter, and color-band classifier for Romanian building height regimes
 * (`Regim înălțime` / `Etaje bloc`), e.g. `S4+D+P+10E+2Er+2M`.
 */

export interface HeightRegimeParts {
  /** Subsol levels (0–9, default 0) */
  subsol: number;
  /** Demisol present */
  demisol: boolean;
  /** Parter is always present in canonical building height regime */
  parter: true;
  /** Standard above-ground floors (0–25, default 0) */
  etaje: number;
  /** Etaje retrase (0–9, default 0) */
  etajeRetrase: number;
  /** Mansardă present */
  mansarda: boolean;
  /** Optional mansardă level count when imported as e.g. `2M` (default 1 when mansarda=true) */
  mansardaCount?: number;
}

export const DEFAULT_HEIGHT_REGIME_PARTS: HeightRegimeParts = {
  subsol: 0,
  demisol: false,
  parter: true,
  etaje: 0,
  etajeRetrase: 0,
  mansarda: false,
};

export type GeoHeightBandId =
  | "h_11_plus"
  | "h_8_10"
  | "h_6_8"
  | "h_4_6"
  | "h_0_4";

export interface GeoHeightBandMeta {
  id: GeoHeightBandId;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  badgeBgClass: string;
  badgeTextClass: string;
  badgeBorderClass: string;
}

export const HEIGHT_BAND_META: ReadonlyArray<GeoHeightBandMeta> = [
  {
    id: "h_11_plus",
    label: "11+ etaje",
    shortLabel: "11+",
    description: "Clădiri înalte (11 etaje sau mai mult)",
    color: "#ff0000",
    badgeBgClass: "bg-red-50",
    badgeTextClass: "text-red-800",
    badgeBorderClass: "border-red-200",
  },
  {
    id: "h_8_10",
    label: "8–10 etaje",
    shortLabel: "8–10",
    description: "Blocuri înalte (9–10 etaje)",
    color: "#f97316",
    badgeBgClass: "bg-orange-50",
    badgeTextClass: "text-orange-800",
    badgeBorderClass: "border-orange-200",
  },
  {
    id: "h_6_8",
    label: "6–8 etaje",
    shortLabel: "6–8",
    description: "Blocuri medii-înalte (7–8 etaje)",
    color: "#eab308",
    badgeBgClass: "bg-yellow-50",
    badgeTextClass: "text-yellow-800",
    badgeBorderClass: "border-yellow-300",
  },
  {
    id: "h_4_6",
    label: "4–6 etaje",
    shortLabel: "4–6",
    description: "Imobile medii (5–6 etaje)",
    color: "#4ade80",
    badgeBgClass: "bg-green-50",
    badgeTextClass: "text-green-800",
    badgeBorderClass: "border-green-200",
  },
  {
    id: "h_0_4",
    label: "0–4 etaje",
    shortLabel: "0–4",
    description: "Imobile joase (Parter până la 4 etaje)",
    color: "#15803d",
    badgeBgClass: "bg-emerald-50",
    badgeTextClass: "text-emerald-900",
    badgeBorderClass: "border-emerald-300",
  },
];

export const HEIGHT_BAND_COLOR_MAP: Record<GeoHeightBandId, string> = HEIGHT_BAND_META.reduce(
  (acc, item) => {
    acc[item.id] = item.color;
    return acc;
  },
  {} as Record<GeoHeightBandId, string>
);

export const HEIGHT_BAND_BY_ID: Record<GeoHeightBandId, GeoHeightBandMeta> = HEIGHT_BAND_META.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<GeoHeightBandId, GeoHeightBandMeta>
);

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

/**
 * Formats structured height regime parts into the canonical pattern:
 * `S4+D+P+10E+2Er+2M` (omitting zero/unchecked segments, always keeping `P`).
 */
export function formatHeightRegime(parts: HeightRegimeParts): string {
  const segments: string[] = [];

  const subsol = clampInt(parts.subsol || 0, 0, 9);
  if (subsol > 0) {
    segments.push(subsol === 1 ? "S" : `S${subsol}`);
  }

  if (parts.demisol) {
    segments.push("D");
  }

  // Parter is always present
  segments.push("P");

  const etaje = clampInt(parts.etaje || 0, 0, 25);
  if (etaje > 0) {
    segments.push(`${etaje}E`);
  }

  const etajeRetrase = clampInt(parts.etajeRetrase || 0, 0, 9);
  if (etajeRetrase > 0) {
    segments.push(etajeRetrase === 1 ? "Er" : `${etajeRetrase}Er`);
  }

  if (parts.mansarda) {
    const mCount = clampInt(parts.mansardaCount ?? 1, 1, 9);
    segments.push(mCount === 1 ? "M" : `${mCount}M`);
  }

  return segments.join("+");
}

/**
 * Parses both structured Romanian height regimes (`S4+D+P+10E+2Er+2M`, `2S+P+8E+M`,
 * `S+P+4`, `D+P+2E+Et.R`, `P+6E+Pod`, `Parter + 4 Etaje`) and legacy integer strings (`"8"`, `"10"`).
 * Returns `null` when the input is empty or cannot be interpreted as a height regime.
 */
export function parseHeightRegime(raw?: string | number | null): HeightRegimeParts | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === "-" || trimmed === "—") return null;

  // Legacy plain integer (e.g. "8" -> P+8E, "0" -> P)
  if (/^\d{1,2}$/.test(trimmed)) {
    const num = Number(trimmed);
    if (num >= 0 && num <= 25) {
      return {
        subsol: 0,
        demisol: false,
        parter: true,
        etaje: num,
        etajeRetrase: 0,
        mansarda: false,
      };
    }
    return null;
  }

  const normalized = trimmed
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/,/g, "+")
    .replace(/\s+/g, " ")
    .trim();

  // Split by `+` or `/` (some official PMB lists write "S+P+4E" or "S + P + 4 Etaje")
  const rawTokens = normalized
    .split(/\s*\+\s*/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (rawTokens.length === 0) return null;

  let subsol = 0;
  let demisol = false;
  let etaje = 0;
  let etajeRetrase = 0;
  let mansarda = false;
  let mansardaCount = 0;
  let matchedAny = false;

  for (const rawToken of rawTokens) {
    // Strip trailing parenthetical notes like "(partial)"
    const tok = rawToken.replace(/\(.*?\)/g, "").trim();
    if (!tok) continue;
    const upper = tok.toUpperCase().replace(/\s+/g, "");

    // Subsol: S, S2, S4, 2S, SUBSOL, 2SUBSOL
    const subMatch = upper.match(/^(?:(\d)?S|S(\d)|(\d)?SUBSOL)$/);
    if (subMatch) {
      const cnt = Number(subMatch[1] || subMatch[2] || subMatch[3] || 1);
      subsol = clampInt(subsol + cnt, 0, 9);
      matchedAny = true;
      continue;
    }

    // Demisol: D, DS, DEMISOL
    if (/^(?:D|DS|DEMISOL|SP|S\.P\.?)$/.test(upper)) {
      demisol = true;
      matchedAny = true;
      continue;
    }

    // Parter: P, PARTER, P.I., P+MZ handled separately
    if (/^(?:P|PARTER|P\.?)$/.test(upper)) {
      matchedAny = true;
      continue;
    }

    // Mezanin: MZ, MEZANIN (count as 1 additional standard level if no explicit etaje collision)
    if (/^(?:MZ|MEZ|MEZANIN)$/.test(upper)) {
      etaje = clampInt(etaje + 1, 0, 25);
      matchedAny = true;
      continue;
    }

    // Etaj retras: Er, 2Er, Er2, EtR, Et.R, R, 2R, ETAJRETRAS, 2ETAJERETRASE
    const erMatch = upper.match(
      /^(?:(\d)?(?:ER|ET\.?R|ETAJ(?:E)?RETRAS(?:E)?|R)|(?:ER|ET\.?R)(\d))$/
    );
    if (erMatch) {
      const cnt = Number(erMatch[1] || erMatch[2] || 1);
      etajeRetrase = clampInt(etajeRetrase + cnt, 0, 9);
      matchedAny = true;
      continue;
    }

    // Mansarda / Pod: M, 2M, M2, MANSARDA, POD, M+POD
    const mMatch = upper.match(/^(?:(\d)?(?:M|MANSARDA|POD)|M(\d))$/);
    if (mMatch) {
      const cnt = Number(mMatch[1] || mMatch[2] || 1);
      mansarda = true;
      mansardaCount = clampInt(mansardaCount + cnt, 1, 9);
      matchedAny = true;
      continue;
    }

    // Standard floors: 10E, 10, 10ET, 10ETAJE, E10, 4-5E (take upper bound)
    const rangeFloorMatch = upper.match(/^(\d{1,2})\s*[-–]\s*(\d{1,2})(?:E|ET\.?|ETAJE)?$/);
    if (rangeFloorMatch) {
      etaje = clampInt(Math.max(etaje, Number(rangeFloorMatch[2])), 0, 25);
      matchedAny = true;
      continue;
    }

    const floorMatch = upper.match(/^(?:(\d{1,2})(?:E|ET\.?|ETAJE)?|E(\d{1,2}))$/);
    if (floorMatch) {
      const cnt = Number(floorMatch[1] || floorMatch[2]);
      if (cnt >= 0 && cnt <= 25) {
        etaje = clampInt(etaje + cnt, 0, 25);
        matchedAny = true;
        continue;
      }
    }

    // Single-floor token "E" / "ET" / "ETAJ"
    if (/^(?:E|ET\.?|ETAJ)$/.test(upper)) {
      etaje = clampInt(etaje + 1, 0, 25);
      matchedAny = true;
      continue;
    }
  }

  if (!matchedAny) return null;

  return {
    subsol,
    demisol,
    parter: true,
    etaje,
    etajeRetrase,
    mansarda,
    ...(mansarda && mansardaCount > 1 ? { mansardaCount } : {}),
  };
}

/**
 * Normalizes any valid height regime or legacy floor count into the canonical display string
 * (`S4+D+P+10E+2Er+2M`). Returns the original trimmed string if non-standard, or `""` if empty.
 */
export function formatHeightRegimeDisplay(raw?: string | number | null): string {
  if (raw === null || raw === undefined) return "";
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === "-" || trimmed === "—") return "";
  const parsed = parseHeightRegime(trimmed);
  if (!parsed) return trimmed;
  return formatHeightRegime(parsed);
}

/**
 * Extracts the total above-ground story count (Etaje + Etaje retrase + Mansarde)
 * used for height-regime map coloring, portal syndication, and numeric comparisons.
 * Examples: `P` -> 0, `P+4E` -> 4, `S+P+8E` -> 8, `S4+D+P+10E+2Er+2M` -> 14.
 */
export function getHeightRegimeStories(raw?: string | number | null): number | null {
  const parsed = parseHeightRegime(raw);
  if (!parsed) return null;
  const mStories = parsed.mansarda ? (parsed.mansardaCount ?? 1) : 0;
  return Math.max(0, parsed.etaje + parsed.etajeRetrase + mStories);
}

/**
 * Maps a height regime string or story count to one of the 5 Map Studio height bands:
 * - 11+ stories -> `#ff0000` (h_11_plus)
 * - 8-10 stories (9..10) -> Orange (h_8_10)
 * - 6-8 stories (7..8) -> Yellow (h_6_8)
 * - 4-6 stories (5..6) -> Light green (h_4_6)
 * - 0-4 stories (0..4) -> Dark green (h_0_4)
 */
export function getHeightBandForRegime(raw?: string | number | null): GeoHeightBandId | null {
  const stories =
    typeof raw === "number" && Number.isFinite(raw) ? raw : getHeightRegimeStories(raw);
  if (stories === null) return null;
  if (stories >= 11) return "h_11_plus";
  if (stories >= 9) return "h_8_10";
  if (stories >= 7) return "h_6_8";
  if (stories >= 5) return "h_4_6";
  return "h_0_4";
}
