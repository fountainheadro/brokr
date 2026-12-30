import type { MatchingWorkspacePropertySummary } from "../matching/typ_matching";
import {
  lookupBucharestZoneOnlyCentroid,
  type GeoPoint,
} from "../matching/cfg_matching-geo";
import {
  cityNameToSlug,
  ROMANIAN_CITY_CENTERS,
  type CityH3Bundle,
} from "./typ_h3-grid";
import type { PropertyMapResolveInput } from "../../utils/osmMapsClient";

export type InternalPropertyPinTier =
  | "exact"
  | "street_center"
  | "zone_center"
  | "sector_center"
  | "city_center"
  | "approximate";

export interface InternalGeocodedPin {
  lat: number;
  lng: number;
  precision: "exact" | "interpolated" | "street" | "zone" | "city";
  label?: string;
}

export interface CityH3TierCentroids {
  cityCenter?: GeoPoint;
  sectorsByDigit: Record<string, GeoPoint>;
  zonesByNormName: Record<string, GeoPoint>;
}

export interface ResolvedInternalPropertyPin {
  lat: number;
  lng: number;
  tier: InternalPropertyPinTier;
  label: string;
  isExact: boolean;
}

/**
 * Geographic centers of Bucharest Sectors 1–6 (used ONLY when city is București
 * and the Super Admin H3 `sector` layer has not been painted for that sector).
 */
export const BUCHAREST_SECTOR_CENTROIDS: Record<string, GeoPoint> = {
  "1": { lat: 44.4795, lng: 26.0665 },
  "2": { lat: 44.4555, lng: 26.1355 },
  "3": { lat: 44.4175, lng: 26.1615 },
  "4": { lat: 44.3895, lng: 26.1155 },
  "5": { lat: 44.4035, lng: 26.0645 },
  "6": { lat: 44.4345, lng: 26.0265 },
};

const EXTRA_CITY_CENTERS: Record<string, GeoPoint> = {
  bucharest: ROMANIAN_CITY_CENTERS.bucuresti,
  cluj: ROMANIAN_CITY_CENTERS["cluj-napoca"],
  ilfov: { lat: 44.525, lng: 26.12 },
  tunari: { lat: 44.5519, lng: 26.1433 },
  chitila: { lat: 44.5067, lng: 25.9844 },
  magurele: { lat: 44.3497, lng: 26.0308 },
  domnesti: { lat: 44.4008, lng: 25.9153 },
  rosu: { lat: 44.4481, lng: 25.9889 },
  dudu: { lat: 44.4547, lng: 25.9842 },
  berceni: { lat: 44.3164, lng: 26.1858 },
  stefanestii: { lat: 44.5333, lng: 26.1972 },
  "stefanestii-de-jos": { lat: 44.5333, lng: 26.1972 },
  snagov: { lat: 44.7008, lng: 26.1742 },
  balotesti: { lat: 44.6214, lng: 26.0906 },
  cernica: { lat: 44.4178, lng: 26.2836 },
  glina: { lat: 44.3847, lng: 26.2492 },
  jilava: { lat: 44.3336, lng: 26.0772 },
  clinceni: { lat: 44.3778, lng: 25.9417 },
  dobroesti: { lat: 44.4525, lng: 26.1819 },
  floresti: { lat: 46.7458, lng: 23.4875 },
  dumbravita: { lat: 45.7989, lng: 21.2464 },
  giroc: { lat: 45.6994, lng: 21.2367 },
  mamaia: { lat: 44.2442, lng: 28.6228 },
  navodari: { lat: 44.3211, lng: 28.6131 },
};

const DATE_STREET_YEARS = new Set([
  "1848",
  "1859",
  "1877",
  "1907",
  "1916",
  "1918",
  "1919",
  "1944",
  "1989",
]);

const ROMANIAN_MONTHS_PATTERN =
  /\b(?:ianuarie|februarie|martie|aprilie|mai|iunie|iulie|august|septembrie|octombrie|noiembrie|decembrie)\b/i;

const ZONE_PREFIX_PATTERN = /^(?:zona|cartier(?:ul)?|piata|sector(?:ul)?)\s+/i;

export function normalizeInternalGeoToken(raw?: string | null): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-_./]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isBucharestCityName(city?: string | null): boolean {
  const norm = normalizeInternalGeoToken(city);
  if (!norm) return false;
  return norm === "bucuresti" || norm === "bucharest" || norm.includes("bucuresti");
}

export function extractBucharestSectorDigit(sector?: string | null): string {
  const raw = String(sector || "").trim();
  if (!raw) return "";
  const match = raw.match(/(?:sector(?:ul)?\s*)?([1-6])\b/i);
  return match ? match[1] : "";
}

/**
 * Splits a property's `strada` and `numar` into clean canonical `{ street, number }`.
 * Handles cases where an agent or scraper wrote the house number inside `strada`
 * (e.g. "Bulevardul Decebal nr. 14" or "Calea Victoriei 100"), while protecting
 * Romanian date-named boulevards like "Bulevardul 1 Decembrie 1918" or "Calea 13 Septembrie".
 */
export function parsePropertyStreetAndNumber(
  rawStrada?: string | null,
  rawNumar?: string | null
): { street: string; number: string } {
  const streetInput = String(rawStrada || "").trim();
  const explicitNum = String(rawNumar || "")
    .trim()
    .replace(/^(?:nr\.?|num[aă]rul)\s*/i, "")
    .trim();

  if (!streetInput) {
    return { street: "", number: explicitNum };
  }

  if (explicitNum) {
    // Strip any duplicate trailing "nr. X" from street if numar is already explicitly filled
    const cleanedStreet = streetInput
      .replace(/[\s,]+(?:nr\.?|num[aă]rul)\s*[0-9A-Za-z/-]+.*$/i, "")
      .trim();
    return { street: cleanedStreet || streetInput, number: explicitNum };
  }

  // Case 1: Explicit "nr. 12" / "nr 12A" / "nr. 12-14" inside strada
  const explicitInline = streetInput.match(
    /^(.+?)[\s,]+(?:nr\.?|num[aă]rul)\s*([0-9]+[A-Za-z]?(?:\s*[-/]\s*[0-9]+[A-Za-z]?)?)\b/i
  );
  if (explicitInline && explicitInline[1].trim().length >= 2) {
    return {
      street: explicitInline[1].replace(/[,\s]+$/, "").trim(),
      number: explicitInline[2].replace(/\s+/g, "").trim(),
    };
  }

  // Case 2: Trailing house number at end of strada (e.g. "Calea Victoriei 100" or "Str. X 24A")
  const trailingMatch = streetInput.match(
    /^(.+?)[\s,]+([0-9]{1,4}[A-Za-z]?(?:[-/][0-9]{1,4}[A-Za-z]?)?)$/
  );
  if (trailingMatch) {
    const baseStreet = trailingMatch[1].replace(/[,\s]+$/, "").trim();
    const candidateNum = trailingMatch[2].trim();
    const digitsOnly = candidateNum.replace(/[^0-9]/g, "");
    const isProtectedYear =
      DATE_STREET_YEARS.has(digitsOnly) && ROMANIAN_MONTHS_PATTERN.test(baseStreet);
    const isSectorSuffix = /\bsector(?:ul)?$/i.test(baseStreet);
    if (baseStreet.length >= 3 && !isProtectedYear && !isSectorSuffix) {
      return {
        street: baseStreet,
        number: candidateNum,
      };
    }
  }

  return { street: streetInput, number: "" };
}

export function lookupStaticRomanianCityCenter(city?: string | null): GeoPoint | null {
  const raw = String(city || "").trim();
  if (!raw) return null;
  const slug = cityNameToSlug(raw);
  if (ROMANIAN_CITY_CENTERS[slug]) return ROMANIAN_CITY_CENTERS[slug];
  if (EXTRA_CITY_CENTERS[slug]) return EXTRA_CITY_CENTERS[slug];

  const norm = normalizeInternalGeoToken(raw);
  if (norm === "bucuresti" || norm === "bucharest") {
    return ROMANIAN_CITY_CENTERS.bucuresti;
  }
  for (const [k, pt] of Object.entries(ROMANIAN_CITY_CENTERS)) {
    const kNorm = k.replace(/-/g, " ");
    if (kNorm.length >= 4 && (norm === kNorm || norm.includes(kNorm))) {
      return pt;
    }
  }
  for (const [k, pt] of Object.entries(EXTRA_CITY_CENTERS)) {
    const kNorm = k.replace(/-/g, " ");
    if (kNorm.length >= 4 && (norm === kNorm || norm.includes(kNorm))) {
      return pt;
    }
  }
  return null;
}

function isValidGeoCoord(lat: unknown, lng: unknown): lat is number {
  const la = Number(lat);
  const lo = Number(lng);
  return (
    Number.isFinite(la) &&
    Number.isFinite(lo) &&
    la >= 43.5 &&
    la <= 48.4 &&
    lo >= 20.1 &&
    lo <= 29.8
  );
}

/**
 * Computes the geometric center of a set of painted H3 Res-10 cells from the Map Editor.
 * Uniformly samples up to 2,500 cells for large city-wide layers so centroids stay fast and exact.
 */
function computeCellsCentroid(
  cellIds: ReadonlyArray<string>,
  getBaseCellCenter: (cellId: string) => [number, number]
): GeoPoint | undefined {
  if (!cellIds.length) return undefined;
  const step = cellIds.length > 2500 ? Math.ceil(cellIds.length / 2500) : 1;
  let sumLat = 0;
  let sumLng = 0;
  let count = 0;
  for (let i = 0; i < cellIds.length; i += step) {
    try {
      const [cLat, cLng] = getBaseCellCenter(cellIds[i]);
      if (isValidGeoCoord(cLat, cLng)) {
        sumLat += cLat;
        sumLng += cLng;
        count += 1;
      }
    } catch {
      // Ignore malformed H3 cell IDs
    }
  }
  if (count === 0) return undefined;
  return {
    lat: Number((sumLat / count).toFixed(6)),
    lng: Number((sumLng / count).toFixed(6)),
  };
}

function groupCellsByZoneId(cellZones?: Record<string, string>): Map<string, string[]> {
  const grouped = new Map<string, string[]>();
  if (!cellZones) return grouped;
  for (const [cellId, zoneId] of Object.entries(cellZones)) {
    if (!cellId || !zoneId) continue;
    const list = grouped.get(zoneId);
    if (list) list.push(cellId);
    else grouped.set(zoneId, [cellId]);
  }
  return grouped;
}

/**
 * Extracts exact geometric centroids for a city's Map Editor H3 `oras`, `sector`, `cartier`,
 * `zona`, and `microZones` layers using `getBaseCellCenter` (loaded lazily alongside `svc_geo-grid-store`).
 */
export function buildH3TierCentroids(
  bundle: CityH3Bundle,
  getBaseCellCenter: (cellId: string) => [number, number]
): CityH3TierCentroids {
  const sectorsByDigit: Record<string, GeoPoint> = {};
  const zonesByNormName: Record<string, GeoPoint> = {};

  const orasLayer = bundle.adminLayers?.oras;
  const sectorLayer = bundle.adminLayers?.sector;
  const cartierLayer = bundle.grid;
  const zonaLayer = bundle.adminLayers?.zona;

  const orasCellsByZone = groupCellsByZoneId(orasLayer?.cellZones);
  const sectorCellsByZone = groupCellsByZoneId(sectorLayer?.cellZones);
  const cartierCellsByZone = groupCellsByZoneId(cartierLayer?.cellZones);
  const zonaCellsByZone = groupCellsByZoneId(zonaLayer?.cellZones);

  // 1. CITY CENTER from Map Editor:
  //    a) `oras` layer (prefer zone matching cityName if painted, else ALL painted `oras` cells)
  //    b) fallback to ALL painted cells across `sector` -> `cartier` -> `zona` layers
  //    c) fallback to `bundle.grid.centerLat / centerLng`
  let cityCenter: GeoPoint | undefined;
  const cityNameNorm = normalizeInternalGeoToken(bundle.grid?.cityName);
  if (orasLayer && Object.keys(orasLayer.cellZones || {}).length > 0) {
    if (cityNameNorm) {
      const matchingOrasZone = orasLayer.zones.find(
        (z) => normalizeInternalGeoToken(z.name) === cityNameNorm && (orasCellsByZone.get(z.id)?.length || 0) > 0
      );
      if (matchingOrasZone) {
        cityCenter = computeCellsCentroid(orasCellsByZone.get(matchingOrasZone.id)!, getBaseCellCenter);
      }
    }
    if (!cityCenter) {
      cityCenter = computeCellsCentroid(Object.keys(orasLayer.cellZones), getBaseCellCenter);
    }
  }
  if (!cityCenter && sectorLayer && Object.keys(sectorLayer.cellZones || {}).length > 0) {
    cityCenter = computeCellsCentroid(Object.keys(sectorLayer.cellZones), getBaseCellCenter);
  }
  if (!cityCenter && cartierLayer && Object.keys(cartierLayer.cellZones || {}).length > 0) {
    cityCenter = computeCellsCentroid(Object.keys(cartierLayer.cellZones), getBaseCellCenter);
  }
  if (!cityCenter && zonaLayer && Object.keys(zonaLayer.cellZones || {}).length > 0) {
    cityCenter = computeCellsCentroid(Object.keys(zonaLayer.cellZones), getBaseCellCenter);
  }
  if (
    !cityCenter &&
    isValidGeoCoord(bundle.grid?.centerLat, bundle.grid?.centerLng)
  ) {
    cityCenter = {
      lat: Number(bundle.grid.centerLat.toFixed(6)),
      lng: Number(bundle.grid.centerLng.toFixed(6)),
    };
  }

  // 2. SECTOR CENTERS from Map Editor:
  //    a) Combine all painted cells in `adminLayers.sector` per sector digit (1..6)
  //    b) For any sector digit missing in `adminLayers.sector`, derive from painted
  //       `cartier` / `zona` cells tagged with that `z.sector` in Map Editor
  if (sectorLayer) {
    const cellsBySectorDigit = new Map<string, string[]>();
    for (const z of sectorLayer.zones) {
      const digit = extractBucharestSectorDigit(z.name);
      if (!digit) continue;
      const cells = sectorCellsByZone.get(z.id);
      if (!cells || cells.length === 0) continue;
      const bucket = cellsBySectorDigit.get(digit);
      if (bucket) bucket.push(...cells);
      else cellsBySectorDigit.set(digit, [...cells]);
    }
    for (const [digit, cells] of cellsBySectorDigit.entries()) {
      const pt = computeCellsCentroid(cells, getBaseCellCenter);
      if (pt) sectorsByDigit[digit] = pt;
    }
  }

  const derivedSectorCells = new Map<string, string[]>();
  const collectSectorTaggedCells = (
    zones: ReadonlyArray<{ id: string; sector?: string }> | undefined,
    cellsByZone: Map<string, string[]>
  ) => {
    if (!zones) return;
    for (const z of zones) {
      const digit = extractBucharestSectorDigit(z.sector);
      if (!digit || sectorsByDigit[digit]) continue;
      const cells = cellsByZone.get(z.id);
      if (!cells || cells.length === 0) continue;
      const bucket = derivedSectorCells.get(digit);
      if (bucket) bucket.push(...cells);
      else derivedSectorCells.set(digit, [...cells]);
    }
  };
  collectSectorTaggedCells(cartierLayer?.zones, cartierCellsByZone);
  collectSectorTaggedCells(zonaLayer?.zones, zonaCellsByZone);
  for (const [digit, cells] of derivedSectorCells.entries()) {
    if (sectorsByDigit[digit]) continue;
    const pt = computeCellsCentroid(cells, getBaseCellCenter);
    if (pt) sectorsByDigit[digit] = pt;
  }

  // 3. ZONA / CARTIER / MICRO-ZONE CENTERS from Map Editor:
  //    Priority inside Map Editor (lowest -> highest):
  //    microZones (cartier) -> microZones (zona) -> cartier zones -> explicit zona layer zones
  const registerZoneCenter = (rawName: string, pt: GeoPoint, overwrite: boolean) => {
    const norm = normalizeInternalGeoToken(rawName);
    if (!norm) return;
    if (overwrite || !zonesByNormName[norm]) {
      zonesByNormName[norm] = pt;
    }
    const stripped = norm.replace(ZONE_PREFIX_PATTERN, "").trim();
    if (stripped && stripped !== norm && !zonesByNormName[stripped]) {
      zonesByNormName[stripped] = pt;
    }
  };

  const cartierCentroidsById = new Map<string, GeoPoint>();
  if (cartierLayer) {
    for (const z of cartierLayer.zones) {
      const cells = cartierCellsByZone.get(z.id);
      if (!cells || cells.length === 0) continue;
      const pt = computeCellsCentroid(cells, getBaseCellCenter);
      if (pt) cartierCentroidsById.set(z.id, pt);
    }
    // Register microZones first (never overwrite explicit cartier/zona polygons)
    for (const z of cartierLayer.zones) {
      const pt = cartierCentroidsById.get(z.id);
      if (!pt || !Array.isArray(z.microZones)) continue;
      for (const mz of z.microZones) {
        registerZoneCenter(mz, pt, false);
      }
    }
  }

  const zonaCentroidsById = new Map<string, GeoPoint>();
  if (zonaLayer) {
    for (const z of zonaLayer.zones) {
      const cells = zonaCellsByZone.get(z.id);
      if (!cells || cells.length === 0) continue;
      const pt = computeCellsCentroid(cells, getBaseCellCenter);
      if (pt) zonaCentroidsById.set(z.id, pt);
    }
    for (const z of zonaLayer.zones) {
      const pt = zonaCentroidsById.get(z.id);
      if (!pt || !Array.isArray(z.microZones)) continue;
      for (const mz of z.microZones) {
        registerZoneCenter(mz, pt, false);
      }
    }
  }

  // Register official Cartier names (overwrite microZone aliases if same name)
  if (cartierLayer) {
    for (const z of cartierLayer.zones) {
      const pt = cartierCentroidsById.get(z.id);
      if (pt) registerZoneCenter(z.name, pt, true);
    }
  }

  // Register explicit Zona layer names (highest priority inside Map Editor)
  if (zonaLayer) {
    for (const z of zonaLayer.zones) {
      const pt = zonaCentroidsById.get(z.id);
      if (pt) registerZoneCenter(z.name, pt, true);
    }
  }

  return { cityCenter, sectorsByDigit, zonesByNormName };
}

function getCandidateZones(property: MatchingWorkspacePropertySummary): string[] {
  if (Array.isArray(property.zoneList) && property.zoneList.length > 0) {
    return property.zoneList.map((z) => String(z || "").trim()).filter(Boolean);
  }
  if (property.zone) {
    return property.zone
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function lookupH3ZoneCentroid(
  zone: string,
  h3Centroids?: CityH3TierCentroids | null
): GeoPoint | null {
  if (!h3Centroids) return null;
  const norm = normalizeInternalGeoToken(zone);
  if (!norm) return null;
  if (h3Centroids.zonesByNormName[norm]) return h3Centroids.zonesByNormName[norm];

  const stripped = norm.replace(ZONE_PREFIX_PATTERN, "").trim();
  if (stripped && h3Centroids.zonesByNormName[stripped]) {
    return h3Centroids.zonesByNormName[stripped];
  }

  let bestMatch: { keyLen: number; pt: GeoPoint } | null = null;
  for (const [k, pt] of Object.entries(h3Centroids.zonesByNormName)) {
    if (k.length < 4) continue;
    const matchesNorm = norm.includes(k) || k.includes(norm);
    const matchesStripped = Boolean(stripped && stripped.length >= 4 && (stripped.includes(k) || k.includes(stripped)));
    if ((matchesNorm || matchesStripped) && (!bestMatch || k.length > bestMatch.keyLen)) {
      bestMatch = { keyLen: k.length, pt };
    }
  }
  return bestMatch ? bestMatch.pt : null;
}

/**
 * Infers the effective Map Editor city for a property (defaults to București when
 * sector is set or when city is empty and a zone belongs to Bucharest).
 */
export function inferEffectivePropertyCity(property: MatchingWorkspacePropertySummary): string {
  const rawCity = String(property.city || "").trim();
  if (rawCity) return isBucharestCityName(rawCity) ? "București" : rawCity;
  if (extractBucharestSectorDigit(property.sector)) return "București";
  const zones = getCandidateZones(property);
  if (zones.some((z) => Boolean(lookupBucharestZoneOnlyCentroid(z)))) {
    return "București";
  }
  return "";
}

/**
 * Builds a stable server-geocoding cache key & input payload when a property needs
 * OpenStreetMap Overpass/Nominatim resolution (street+number placement when no manual
 * pin is set, street-only center, or zone/city centers absent from Map Editor data).
 */
export function buildPropertyMapResolveRequest(
  property: MatchingWorkspacePropertySummary,
  h3Centroids?: CityH3TierCentroids | null
): { cacheKey: string; input: PropertyMapResolveInput; isStreetRequest: boolean } | null {
  // Agent's manual pin positioning ALWAYS takes top priority — no geocoding needed.
  if (isValidGeoCoord(property.latitude, property.longitude)) {
    return null;
  }

  const { street, number } = parsePropertyStreetAndNumber(property.strada, property.numar);
  const rawCity = String(property.city || "").trim();
  const sectorDigit = extractBucharestSectorDigit(property.sector);
  const effectiveCity = inferEffectivePropertyCity(property);
  const isBucharest = isBucharestCityName(effectiveCity);
  const effectiveSector = isBucharest && sectorDigit ? `Sector ${sectorDigit}` : "";
  const zones = getCandidateZones(property);
  const primaryZone = zones[0] || "";
  const bloc = String(property.bloc || "").trim();

  // 1. Property without manual pin that has a street name (with or without house number)
  if (street) {
    const cacheKey = [
      "street",
      normalizeInternalGeoToken(effectiveCity || rawCity || "bucuresti"),
      effectiveSector ? `s${sectorDigit}` : "",
      normalizeInternalGeoToken(street),
      normalizeInternalGeoToken(number),
      normalizeInternalGeoToken(bloc),
    ].join("|");
    return {
      cacheKey,
      isStreetRequest: true,
      input: {
        id: cacheKey,
        city: effectiveCity || rawCity || "București",
        ...(effectiveSector ? { sector: effectiveSector } : {}),
        ...(primaryZone ? { zone: primaryZone } : {}),
        street,
        ...(number ? { number } : {}),
        ...(bloc ? { bloc } : {}),
      },
    };
  }

  // 2. Zone-only property whose zone isn't already known in Map Editor data or Bucharest dictionary
  if (primaryZone) {
    const hasLocalZone =
      zones.some((z) => Boolean(lookupH3ZoneCentroid(z, h3Centroids))) ||
      (isBucharest && zones.some((z) => Boolean(lookupBucharestZoneOnlyCentroid(z))));
    if (!hasLocalZone) {
      const cacheKey = [
        "zone",
        normalizeInternalGeoToken(effectiveCity),
        effectiveSector ? `s${sectorDigit}` : "",
        normalizeInternalGeoToken(primaryZone),
      ].join("|");
      return {
        cacheKey,
        isStreetRequest: false,
        input: {
          id: cacheKey,
          ...(effectiveCity ? { city: effectiveCity } : {}),
          ...(effectiveSector ? { sector: effectiveSector } : {}),
          zone: primaryZone,
        },
      };
    }
    return null;
  }

  // 3. Sector-only in Bucharest is resolved locally (Map Editor first, static fallback)
  if (isBucharest && sectorDigit) return null;

  // 4. City-only property for a city/town absent from both Map Editor and static centers
  if (effectiveCity) {
    const hasLocalCity =
      Boolean(h3Centroids?.cityCenter) || Boolean(lookupStaticRomanianCityCenter(effectiveCity));
    if (!hasLocalCity) {
      const cacheKey = ["city", normalizeInternalGeoToken(effectiveCity)].join("|");
      return {
        cacheKey,
        isStreetRequest: false,
        input: {
          id: cacheKey,
          city: effectiveCity,
        },
      };
    }
  }

  return null;
}

/**
 * Resolves a property's pin location strictly for INTERNAL agency map views:
 *   1a. Agent's manual pin positioning (`latitude`/`longitude`) — HIGHEST PRIORITY even if
 *       `street` + `number` are present and do not match OSM geocoding.
 *   1b. Exact street + number (via OSM exact/interpolated lookup when no manual pin is saved)
 *   2.  Street center (when street name exists without a house number)
 *   3.  Zona / Cartier center (Map Editor H3 data FIRST -> Bucharest dictionary -> OSM zone)
 *   4.  Sector center (STRICTLY București ONLY; Map Editor H3 data FIRST -> static sector)
 *   5.  City center (Map Editor H3 data FIRST -> Romanian cities table -> OSM city)
 *   6.  Last-resort approximate area coords if no structured location exists
 *
 * Applies ZERO random jitter so single pins land on the exact center of their tier.
 */
export function resolveInternalPropertyPin(
  property: MatchingWorkspacePropertySummary,
  geocoded?: InternalGeocodedPin | null,
  h3Centroids?: CityH3TierCentroids | null
): ResolvedInternalPropertyPin | null {
  const { street, number } = parsePropertyStreetAndNumber(property.strada, property.numar);
  const sectorDigit = extractBucharestSectorDigit(property.sector);
  const effectiveCity = inferEffectivePropertyCity(property);
  const isBucharest = isBucharestCityName(effectiveCity);
  const zones = getCandidateZones(property);
  const primaryZone = zones[0] || "";

  const hasSavedExact = isValidGeoCoord(property.latitude, property.longitude);
  const savedExactPoint: GeoPoint | null = hasSavedExact
    ? { lat: Number(property.latitude), lng: Number(property.longitude) }
    : null;

  const validGeocoded =
    geocoded && isValidGeoCoord(geocoded.lat, geocoded.lng) ? geocoded : null;

  // TIER 1a (HIGHEST PRIORITY): Manual pin positioned by the agent ALWAYS takes priority,
  // even when street & number are present and do not match OSM geocoding.
  if (savedExactPoint) {
    const label =
      street && number
        ? `${street} nr. ${number}`
        : street || primaryZone || effectiveCity || "Locație exactă";
    return {
      lat: savedExactPoint.lat,
      lng: savedExactPoint.lng,
      tier: "exact",
      label,
      isExact: true,
    };
  }

  // TIER 1b: Exact Street + Number via OSM geocoding (when no manual pin is set)
  if (street && number) {
    const exactLabel = `${street} nr. ${number}`;
    if (
      validGeocoded &&
      (validGeocoded.precision === "exact" || validGeocoded.precision === "interpolated")
    ) {
      return {
        lat: validGeocoded.lat,
        lng: validGeocoded.lng,
        tier: "exact",
        label: exactLabel,
        isExact: true,
      };
    }
    if (validGeocoded && validGeocoded.precision === "street") {
      return {
        lat: validGeocoded.lat,
        lng: validGeocoded.lng,
        tier: "street_center",
        label: street,
        isExact: false,
      };
    }
  }

  // TIER 2: Street Name without Number -> Center of that street
  if (street) {
    if (
      validGeocoded &&
      (validGeocoded.precision === "street" ||
        validGeocoded.precision === "exact" ||
        validGeocoded.precision === "interpolated")
    ) {
      return {
        lat: validGeocoded.lat,
        lng: validGeocoded.lng,
        tier: "street_center",
        label: street,
        isExact: false,
      };
    }
  }

  // TIER 3: Zona / Cartier center (Map Editor data FIRST)
  for (const z of zones) {
    const h3ZonePt = lookupH3ZoneCentroid(z, h3Centroids);
    if (h3ZonePt) {
      return {
        lat: h3ZonePt.lat,
        lng: h3ZonePt.lng,
        tier: "zone_center",
        label: z,
        isExact: false,
      };
    }
  }
  for (const z of zones) {
    if (isBucharest) {
      const staticZonePt = lookupBucharestZoneOnlyCentroid(z);
      if (staticZonePt) {
        return {
          lat: staticZonePt.lat,
          lng: staticZonePt.lng,
          tier: "zone_center",
          label: z,
          isExact: false,
        };
      }
    }
  }
  if (primaryZone && validGeocoded && validGeocoded.precision === "zone") {
    return {
      lat: validGeocoded.lat,
      lng: validGeocoded.lng,
      tier: "zone_center",
      label: primaryZone,
      isExact: false,
    };
  }

  // TIER 4: Sector center (strictly București ONLY — Map Editor data FIRST)
  if (isBucharest && sectorDigit) {
    const sectorPt =
      h3Centroids?.sectorsByDigit[sectorDigit] || BUCHAREST_SECTOR_CENTROIDS[sectorDigit];
    if (sectorPt) {
      return {
        lat: sectorPt.lat,
        lng: sectorPt.lng,
        tier: "sector_center",
        label: `Sector ${sectorDigit}`,
        isExact: false,
      };
    }
  }

  // TIER 5: City center (Map Editor data FIRST)
  if (effectiveCity) {
    if (h3Centroids?.cityCenter) {
      return {
        lat: h3Centroids.cityCenter.lat,
        lng: h3Centroids.cityCenter.lng,
        tier: "city_center",
        label: effectiveCity,
        isExact: false,
      };
    }
    const staticCityPt = lookupStaticRomanianCityCenter(effectiveCity);
    if (staticCityPt) {
      return {
        lat: staticCityPt.lat,
        lng: staticCityPt.lng,
        tier: "city_center",
        label: effectiveCity,
        isExact: false,
      };
    }
    if (validGeocoded && validGeocoded.precision === "city") {
      return {
        lat: validGeocoded.lat,
        lng: validGeocoded.lng,
        tier: "city_center",
        label: effectiveCity,
        isExact: false,
      };
    }
  }

  // TIER 6: Last-resort fallback to saved approximate coordinates
  if (isValidGeoCoord(property.approxLatitude, property.approxLongitude)) {
    return {
      lat: Number(property.approxLatitude),
      lng: Number(property.approxLongitude),
      tier: "approximate",
      label: primaryZone || effectiveCity || "Zonă estimată",
      isExact: false,
    };
  }

  return null;
}

/**
 * Applies a tiny micro-ring separation ONLY when two or more pins resolve to the exact
 * same coordinate (5-decimal collision), keeping every lone pin at 0m offset (exact center).
 */
export function spreadCollidingInternalPins<
  T extends { position: ResolvedInternalPropertyPin },
>(items: T[]): T[] {
  const groups = new Map<string, number[]>();
  for (let i = 0; i < items.length; i++) {
    const pos = items[i].position;
    const key = `${pos.lat.toFixed(5)},${pos.lng.toFixed(5)}`;
    const list = groups.get(key);
    if (list) list.push(i);
    else groups.set(key, [i]);
  }

  const out = items.slice();
  for (const indices of groups.values()) {
    if (indices.length <= 1) continue;
    const base = items[indices[0]].position;
    const radiusMeters = base.isExact ? 6 : 16;
    const metersPerDegLat = 111_320;
    const metersPerDegLng = Math.max(10_000, 111_320 * Math.cos((base.lat * Math.PI) / 180));
    const stepAngle = (Math.PI * 2) / indices.length;

    for (let k = 0; k < indices.length; k++) {
      const idx = indices[k];
      const angle = k * stepAngle;
      const item = items[idx];
      out[idx] = {
        ...item,
        position: {
          ...item.position,
          lat: Number((base.lat + (Math.sin(angle) * radiusMeters) / metersPerDegLat).toFixed(6)),
          lng: Number((base.lng + (Math.cos(angle) * radiusMeters) / metersPerDegLng).toFixed(6)),
        },
      };
    }
  }
  return out;
}

export function getInternalPinTierDisplayLabel(tier: InternalPropertyPinTier): string {
  switch (tier) {
    case "exact":
      return "";
    case "street_center":
      return "centru stradă";
    case "zone_center":
      return "centru zonă";
    case "sector_center":
      return "centru sector";
    case "city_center":
      return "centru oraș";
    case "approximate":
      return "zonă estimată";
  }
}
