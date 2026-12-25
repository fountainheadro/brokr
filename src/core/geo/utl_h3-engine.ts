import {
  latLngToCell,
  cellToBoundary,
  cellToLatLng,
  gridDisk,
  polygonToCells,
  isValidCell,
  getResolution,
} from "h3-js";
import {
  CARTIER_CATEGORY_META,
  H3_BASE_RESOLUTION,
  TRANSPORT_CATEGORY_META,
  type CityH3Bundle,
  type CityH3GridDoc,
  type CityH3PoisDoc,
  type GeoCartierCategory,
  type GeoCellFeatureTag,
  type GeoPoiItem,
  type GeoTransportCategory,
  type H3PinResolutionResult,
  type H3TestPinAreaSummary,
  type H3TestPinCategoryRow,
  type ResolvedNearbyPoi,
} from "./typ_h3-grid";

/**
 * Pure Unified H3 Resolution-10 Engine.
 *
 * Every function strictly operates on `H3_BASE_RESOLUTION` (10) so all layers,
 * tools, OSM imports, pin lookups, and public share privacy hex clusters align
 * identically with ZERO shift across layers and phases.
 */

export function latLngToBaseCell(lat: number, lng: number): string {
  return latLngToCell(lat, lng, H3_BASE_RESOLUTION);
}

export function isValidBaseCell(cellId: string): boolean {
  if (!cellId || typeof cellId !== "string") return false;
  try {
    return isValidCell(cellId) && getResolution(cellId) === H3_BASE_RESOLUTION;
  } catch {
    return false;
  }
}

const MAX_BOUNDARY_CACHE_SIZE = 12_000;
const boundaryCache = new Map<string, Array<[number, number]>>();

/** Returns polygon vertices as `[lat, lng][]` ready for Leaflet `L.polygon` (bounded O(1) cache). */
export function getBaseCellBoundary(cellId: string): Array<[number, number]> {
  const cached = boundaryCache.get(cellId);
  if (cached) return cached;
  const boundary = cellToBoundary(cellId) as Array<[number, number]>;
  if (boundaryCache.size >= MAX_BOUNDARY_CACHE_SIZE) {
    boundaryCache.clear();
  }
  boundaryCache.set(cellId, boundary);
  return boundary;
}

/** Returns `[lat, lng]` center of a base Res 10 cell. */
export function getBaseCellCenter(cellId: string): [number, number] {
  return cellToLatLng(cellId) as [number, number];
}

/** Returns brush/eraser disk of Res 10 cells around `centerCell` (k=0..18). */
export function getBrushCells(centerCell: string, ringRadius: number): string[] {
  const k = Math.max(0, Math.min(18, Math.floor(ringRadius)));
  return gridDisk(centerCell, k);
}

/**
 * Converts a user-drawn `[lat, lng][]` polygon into every enclosed H3 Res 10 cell.
 * Uses `polygonToCells` directly at `H3_BASE_RESOLUTION` so boundaries never shift.
 */
export function polygonToBaseCells(vertices: Array<[number, number]>, maxCells = 4000): string[] {
  if (!Array.isArray(vertices) || vertices.length < 3) return [];
  const closed = [...vertices];
  const first = closed[0];
  const last = closed[closed.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    closed.push([first[0], first[1]]);
  }
  try {
    const cells = polygonToCells(closed, H3_BASE_RESOLUTION);
    return cells.length > maxCells ? cells.slice(0, maxCells) : cells;
  } catch {
    return [];
  }
}

/**
 * Computes all H3 Res 10 cells visible inside a Leaflet bounding box (used when zoomed in to draw the base grid).
 * Hard-capped so browser rendering stays smooth at 60fps.
 */
export function getVisibleBaseCells(
  bounds: { south: number; west: number; north: number; east: number },
  maxCells = 2400
): string[] {
  const ring: Array<[number, number]> = [
    [bounds.south, bounds.west],
    [bounds.north, bounds.west],
    [bounds.north, bounds.east],
    [bounds.south, bounds.east],
    [bounds.south, bounds.west],
  ];
  try {
    const cells = polygonToCells(ring, H3_BASE_RESOLUTION);
    return cells.length > maxCells ? cells.slice(0, maxCells) : cells;
  } catch {
    return [];
  }
}

/** Computes great-circle distance in meters between two WGS84 coordinates using the Haversine formula. */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateWalkMinutes(distanceMeters: number): number {
  // ~75 meters/minute urban walking pace (includes crossings)
  return Math.max(1, Math.round(distanceMeters / 75));
}

/**
 * Barrier-aware BFS on the unified H3 Res 10 hex graph.
 *
 * Returns a map of `cellId -> minimum traversable ring steps` from `startCell` up to `maxRings`.
 * Cells marked with `"water"` or `"barrier"` cannot be traversed *through* (preventing false
 * "200m to Metro" results across a lake, river, or railway), though POIs sitting directly on
 * the immediate edge (`k=1`) of the barrier are still reachable.
 */
export function computeBarrierAwareRingMap(
  startCell: string,
  maxRings: number,
  cellFeatures: Record<string, GeoCellFeatureTag[]>
): Map<string, number> {
  const distances = new Map<string, number>();
  distances.set(startCell, 0);
  const queue: Array<{ cell: string; depth: number }> = [{ cell: startCell, depth: 0 }];
  let head = 0;

  const isBlocking = (cellId: string): boolean => {
    const tags = cellFeatures[cellId];
    if (!tags || tags.length === 0) return false;
    return tags.includes("water") || tags.includes("barrier");
  };

  while (head < queue.length) {
    const current = queue[head++];
    if (current.depth >= maxRings) continue;

    const neighbors = gridDisk(current.cell, 1);
    for (const nb of neighbors) {
      if (nb === current.cell || distances.has(nb)) continue;
      const nextDepth = current.depth + 1;
      const blocked = isBlocking(nb);
      // Record distance to the cell itself (so edge POIs/parks/waterfronts are visible),
      // but do NOT expand further across water/barrier cells!
      distances.set(nb, nextDepth);
      if (!blocked) {
        queue.push({ cell: nb, depth: nextDepth });
      }
    }
  }

  return distances;
}

function formatDistanceCompact(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  const rounded = Math.max(20, Math.round(meters / 10) * 10);
  return `${rounded} m`;
}

/** Normalizes Romanian/Latin geo names (trimmed, lowercased, diacritics stripped) for stable deduplication. */
export function normalizeGeoTextKey(val: string): string {
  return String(val || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Evaluates POI reachability & minimum distance across both the primary POI coordinate
 * and any sampled `perimeterPoints` (used for large parks, lakes, forests, malls, campuses).
 */
function evaluatePoiProximity(
  pinLat: number,
  pinLng: number,
  poi: GeoPoiItem,
  ringMap: Map<string, number>,
  approxRadiusMeters?: number
): { matched: boolean; distanceMeters: number; ringSteps: number | undefined } {
  let minDist = haversineDistanceMeters(pinLat, pinLng, poi.lat, poi.lng);
  let bestSteps: number | undefined = poi.h3Index ? ringMap.get(poi.h3Index) : undefined;

  // Only recompute live H3 cell when stored h3Index is absent or outside ringMap yet close enough to be a candidate
  const nearThreshold = (approxRadiusMeters ?? 1600) + 220;
  if (bestSteps === undefined && (!poi.h3Index || minDist <= nearThreshold)) {
    const liveCenterCell = latLngToBaseCell(poi.lat, poi.lng);
    const liveCenterSteps = ringMap.get(liveCenterCell);
    if (liveCenterSteps !== undefined) {
      bestSteps = liveCenterSteps;
    }
  }

  let matched =
    bestSteps !== undefined ||
    (approxRadiusMeters !== undefined && minDist <= approxRadiusMeters);

  if (Array.isArray(poi.perimeterPoints) && poi.perimeterPoints.length > 0) {
    for (const pt of poi.perimeterPoints) {
      if (!pt || !Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) continue;
      const d = haversineDistanceMeters(pinLat, pinLng, pt.lat, pt.lng);
      if (d < minDist) minDist = d;
      if (d <= nearThreshold) {
        const pCell = latLngToBaseCell(pt.lat, pt.lng);
        const pSteps = ringMap.get(pCell);
        if (pSteps !== undefined && (bestSteps === undefined || pSteps < bestSteps)) {
          bestSteps = pSteps;
        }
        if (
          pSteps !== undefined ||
          (approxRadiusMeters !== undefined && d <= approxRadiusMeters)
        ) {
          matched = true;
        }
      }
    }
  }

  return { matched, distanceMeters: minDist, ringSteps: bestSteps };
}

/**
 * Resolves full Phase-1 context for a property pin `(lat, lng)` against a city's unified H3 Res 10 grid & POIs.
 *
 * - Exact cell lookup for Neighborhood (`zoneName`), `sector`, `microZones`, and `cellFeatures`
 * - Pin placement warning when pin lands on a `water` or `barrier` cell
 * - Adjacent (`k=1`) detection for `suggestedViews` (`Lac`, `Parc`)
 * - Barrier-aware BFS radial lookup for all 9 `Puncte de interes` categories and 6 `Transport` categories,
 *   sorted by real Haversine distance from the exact pin `(lat, lng)` and capped to Top-N to avoid noise.
 */
/**
 * Computes the geometric centroid `{ lat, lng }` of all H3 Res-10 cells assigned to `zoneId`
 * (sampled up to 240 cells for O(1) speed). Used to center neighborhood-only public maps
 * without ever leaking exact property coordinates.
 */
export function computeH3ZoneCentroid(
  cellZones: Record<string, string>,
  zoneId?: string
): { lat: number; lng: number } | undefined {
  if (!zoneId || !cellZones) return undefined;
  const matchedCells: string[] = [];
  for (const [cellId, zId] of Object.entries(cellZones)) {
    if (zId === zoneId) matchedCells.push(cellId);
  }
  if (matchedCells.length === 0) return undefined;
  const step = matchedCells.length > 240 ? Math.ceil(matchedCells.length / 240) : 1;
  let sumLat = 0;
  let sumLng = 0;
  let count = 0;
  for (let i = 0; i < matchedCells.length; i += step) {
    try {
      const [cLat, cLng] = getBaseCellCenter(matchedCells[i]);
      if (Number.isFinite(cLat) && Number.isFinite(cLng)) {
        sumLat += cLat;
        sumLng += cLng;
        count += 1;
      }
    } catch {
      // Ignore malformed cell IDs
    }
  }
  if (count === 0) return undefined;
  return {
    lat: Number((sumLat / count).toFixed(6)),
    lng: Number((sumLng / count).toFixed(6)),
  };
}

export function resolveH3PinContext(
  lat: number,
  lng: number,
  grid: CityH3GridDoc,
  poisDoc: CityH3PoisDoc | null,
  options?: {
    cartierRingsOverride?: number;
    transportRingsOverride?: number;
  }
): H3PinResolutionResult {
  const h3Index = latLngToBaseCell(lat, lng);
  const zoneId = grid.cellZones[h3Index];
  const zoneDef = zoneId ? grid.zones.find((z) => z.id === zoneId) : undefined;
  const cellFeatures = grid.cellFeatures[h3Index] || [];

  let pinWarning: string | undefined;
  if (cellFeatures.includes("water")) {
    pinWarning = "Atenție: Pinul este plasat pe o celulă marcată ca Apă (lac/râu/mare). Verifică adresa exactă.";
  } else if (cellFeatures.includes("barrier")) {
    pinWarning = "Atenție: Pinul este plasat pe o celulă marcată ca Barieră (cale ferată/aeroport/restricționat).";
  }

  // Adjacent k=1 environmental cells -> auto-suggested Priveliște
  const adjacentCells = gridDisk(h3Index, 1);
  const suggestedViewSet = new Set<string>();
  for (const adj of adjacentCells) {
    const tags = grid.cellFeatures[adj];
    if (!tags) continue;
    if (tags.includes("water")) suggestedViewSet.add("Lac");
    if (tags.includes("park")) suggestedViewSet.add("Parc");
  }

  const maxCartierRing = Math.max(
    options?.cartierRingsOverride ?? 0,
    ...CARTIER_CATEGORY_META.map((c) => c.defaultRings)
  );
  const maxTransportRing = Math.max(
    options?.transportRingsOverride ?? 0,
    ...TRANSPORT_CATEGORY_META.map((c) => c.defaultRings)
  );
  const maxRing = Math.max(maxCartierRing, maxTransportRing);

  const ringMap = computeBarrierAwareRingMap(h3Index, maxRing, grid.cellFeatures);

  // Index POIs inside reachable cells (fast lat/lng pre-filter for point POIs, full check for large polygons)
  const poisList: GeoPoiItem[] = poisDoc?.pois || [];
  const byCategory = new Map<string, ResolvedNearbyPoi[]>();
  const maxRingMeters = Math.round(66 + maxRing * 125) + 250;
  const latMarginDeg = maxRingMeters / 111_000;
  const lngMarginDeg = latMarginDeg / Math.max(0.2, Math.cos((lat * Math.PI) / 180));

  for (const poi of poisList) {
    if (!Number.isFinite(poi.lat) || !Number.isFinite(poi.lng)) continue;
    const hasPerimeter = Array.isArray(poi.perimeterPoints) && poi.perimeterPoints.length > 0;
    if (
      !hasPerimeter &&
      !ringMap.has(poi.h3Index) &&
      (Math.abs(poi.lat - lat) > latMarginDeg || Math.abs(poi.lng - lng) > lngMarginDeg)
    ) {
      continue;
    }
    const prox = evaluatePoiProximity(lat, lng, poi, ringMap);
    if (!prox.matched || prox.ringSteps === undefined) continue;
    const list = byCategory.get(poi.category) || [];
    list.push({
      item: poi,
      distanceMeters: Math.round(prox.distanceMeters),
      ringSteps: prox.ringSteps,
      walkMinutes: estimateWalkMinutes(prox.distanceMeters),
    });
    byCategory.set(poi.category, list);
  }

  const cartierFields = {} as Record<GeoCartierCategory, string>;
  const cartierItems = {} as Record<GeoCartierCategory, ResolvedNearbyPoi[]>;
  let totalMatchedPois = 0;

  for (const meta of CARTIER_CATEGORY_META) {
    const allowedRings = options?.cartierRingsOverride ?? meta.defaultRings;
    const raw = (byCategory.get(meta.id) || [])
      .filter((entry) => entry.ringSteps <= allowedRings)
      .sort((a, b) => a.distanceMeters - b.distanceMeters);

    const deduped: ResolvedNearbyPoi[] = [];
    const seenNames = new Set<string>();
    for (const entry of raw) {
      const key = normalizeGeoTextKey(entry.item.name);
      if (!key || seenNames.has(key)) continue;
      seenNames.add(key);
      deduped.push(entry);
      if (deduped.length >= meta.maxResults) break;
    }

    cartierItems[meta.id] = deduped;
    cartierFields[meta.id] = deduped
      .map((entry) => `${entry.item.name} (${formatDistanceCompact(entry.distanceMeters)})`)
      .join(", ");
    totalMatchedPois += deduped.length;
  }

  const transportFields = {} as Record<GeoTransportCategory, string[]>;
  const transportItems = {} as Record<GeoTransportCategory, ResolvedNearbyPoi[]>;

  for (const meta of TRANSPORT_CATEGORY_META) {
    const allowedRings = options?.transportRingsOverride ?? meta.defaultRings;
    const raw = (byCategory.get(meta.id) || [])
      .filter((entry) => entry.ringSteps <= allowedRings)
      .sort((a, b) => a.distanceMeters - b.distanceMeters);

    const dedupedItems: ResolvedNearbyPoi[] = [];
    const seenStationKeys = new Set<string>();
    const fieldValues: string[] = [];
    const seenFieldKeys = new Set<string>();

    for (const entry of raw) {
      const stKey = normalizeGeoTextKey(entry.item.name);
      if (!stKey || seenStationKeys.has(stKey)) continue;
      seenStationKeys.add(stKey);
      dedupedItems.push(entry);

      if (meta.id === "metrou") {
        const cleanName = entry.item.name.trim();
        const k = normalizeGeoTextKey(cleanName);
        if (k && !seenFieldKeys.has(k)) {
          seenFieldKeys.add(k);
          fieldValues.push(cleanName);
        }
      } else if (Array.isArray(entry.item.lines) && entry.item.lines.length > 0) {
        for (const line of entry.item.lines) {
          const cleanLine = String(line || "").trim();
          const k = normalizeGeoTextKey(cleanLine);
          if (cleanLine && !seenFieldKeys.has(k)) {
            seenFieldKeys.add(k);
            fieldValues.push(cleanLine);
          }
        }
      } else {
        const cleanName = entry.item.name.trim();
        const k = normalizeGeoTextKey(cleanName);
        if (k && !seenFieldKeys.has(k)) {
          seenFieldKeys.add(k);
          fieldValues.push(cleanName);
        }
      }

      if (dedupedItems.length >= meta.maxResults) break;
    }

    transportItems[meta.id] = dedupedItems;
    transportFields[meta.id] = fieldValues.slice(0, meta.maxResults);
    totalMatchedPois += dedupedItems.length;
  }

  const zoneCenter = zoneDef ? computeH3ZoneCentroid(grid.cellZones, zoneDef.id) : undefined;

  return {
    citySlug: grid.citySlug,
    cityName: grid.cityName,
    h3Index,
    resolution: H3_BASE_RESOLUTION,
    zoneId: zoneDef?.id,
    zoneName: zoneDef?.name,
    ...(zoneCenter ? { zoneCenter } : {}),
    sector: zoneDef?.sector || undefined,
    microZones: zoneDef?.microZones || [],
    cellFeatures,
    pinWarning,
    suggestedViews: Array.from(suggestedViewSet),
    cartierFields,
    cartierItems,
    transportFields,
    transportItems,
    totalMatchedPois,
  };
}

/**
 * Builds the Public Share approximate-location privacy cluster strictly on the
 * unified H3 Resolution-10 base grid (zero shift!).
 *
 * Uses the already-anonymized approximate center `(approxLat, approxLng)` — never
 * exposing the exact pin's H3 cell — and returns the Res 10 hex cluster covering
 * `radiusMeters` (k=1 -> ~200m, k=2 -> ~330m, k=3 -> ~460m, etc., clamped to k=1..6).
 */
export function buildPublicH3PrivacyCluster(
  approxLat: number,
  approxLng: number,
  radiusMeters = 260
): { centerCell: string; kRings: number; cells: string[] } {
  const centerCell = latLngToBaseCell(approxLat, approxLng);
  // Each Res 10 ring adds ~114m radial span (center hex ~66m + k * 114m)
  const kRings = Math.max(1, Math.min(6, Math.round(Math.max(0, radiusMeters - 66) / 114)));
  const cells = gridDisk(centerCell, kRings);
  return { centerCell, kRings, cells };
}

function formatPinDistanceCompact(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return "0m";
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)}km`;
  return `${Math.max(1, Math.round(meters))}m`;
}

function formatStationEntry(name: string, distanceMeters: number, lines: Iterable<string>): string {
  const uniqueLines = Array.from(
    new Set(Array.from(lines, (l) => String(l || "").trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, "ro", { numeric: true }));
  const base = `${name} (${formatPinDistanceCompact(distanceMeters)})`;
  return uniqueLines.length > 0 ? `${base} - ${uniqueLines.join(", ")}` : base;
}

/**
 * Aggregates ALL administrative, transport, and POI data strictly inside the highlighted
 * Test Pin H3 ring area (`ringMap`) for the Super Admin Map Studio right-hand inspector.
 */
export function buildH3TestPinAreaSummary(
  lat: number,
  lng: number,
  bundle: CityH3Bundle,
  ringMap: Map<string, number>
): H3TestPinAreaSummary {
  const h3Index = latLngToBaseCell(lat, lng);

  // 1. Administrative hierarchy resolved at the pin cell across all 4 layers
  const orasLayer = bundle.adminLayers.oras;
  const hasCityBoundaryLayer = Object.keys(orasLayer.cellZones).length > 0;
  const orasZoneId = orasLayer.cellZones[h3Index];
  const orasZone = orasZoneId ? orasLayer.zones.find((z) => z.id === orasZoneId) : undefined;

  const sectorLayer = bundle.adminLayers.sector;
  const sectorZoneId = sectorLayer.cellZones[h3Index];
  const sectorZone = sectorZoneId ? sectorLayer.zones.find((z) => z.id === sectorZoneId) : undefined;

  const cartierZoneId = bundle.grid.cellZones[h3Index];
  const cartierZone = cartierZoneId ? bundle.grid.zones.find((z) => z.id === cartierZoneId) : undefined;

  const zonaLayer = bundle.adminLayers.zona;
  const zonaZoneId = zonaLayer.cellZones[h3Index];
  const zonaZone = zonaZoneId ? zonaLayer.zones.find((z) => z.id === zonaZoneId) : undefined;

  const cellFeatures = bundle.grid.cellFeatures[h3Index] || [];
  let pinWarning: string | undefined;
  if (cellFeatures.includes("water")) {
    pinWarning = "Atenție: Pinul este plasat pe o celulă marcată ca Apă (lac/râu/mare).";
  } else if (cellFeatures.includes("barrier")) {
    pinWarning = "Atenție: Pinul este plasat pe o celulă marcată ca Barieră (cale ferată/aeroport/restricționat).";
  }

  let maxRingDepth = 0;
  for (const depth of ringMap.values()) {
    if (depth > maxRingDepth) maxRingDepth = depth;
  }
  const approxRadiusMeters = Math.round(66 + maxRingDepth * 114);

  // 2. Partition all POIs inside the highlighted area (fast lat/lng pre-filter for point POIs; airports & perimeters always evaluated)
  const inAreaByCat = new Map<string, Array<{ poi: GeoPoiItem; distanceMeters: number }>>();
  const cityAirports: Array<{ poi: GeoPoiItem; distanceMeters: number }> = [];
  const latMarginDeg = (approxRadiusMeters + 300) / 111_000;
  const lngMarginDeg = latMarginDeg / Math.max(0.2, Math.cos((lat * Math.PI) / 180));

  for (const poi of bundle.pois.pois) {
    if (!Number.isFinite(poi.lat) || !Number.isFinite(poi.lng)) continue;
    const normalizedKind = poi.kind === "transport" ? "transport" : "cartier";
    const isAirport = normalizedKind === "transport" && poi.category === "aeroport";
    const hasPerimeter = Array.isArray(poi.perimeterPoints) && poi.perimeterPoints.length > 0;
    if (
      !isAirport &&
      !hasPerimeter &&
      !ringMap.has(poi.h3Index) &&
      (Math.abs(poi.lat - lat) > latMarginDeg || Math.abs(poi.lng - lng) > lngMarginDeg)
    ) {
      continue;
    }
    const prox = evaluatePoiProximity(lat, lng, poi, ringMap, approxRadiusMeters);
    if (isAirport) {
      cityAirports.push({ poi, distanceMeters: prox.distanceMeters });
    }
    if (!prox.matched) continue;
    const key = `${normalizedKind}:${poi.category}`;
    const bucket = inAreaByCat.get(key) || [];
    bucket.push({ poi, distanceMeters: prox.distanceMeters });
    inAreaByCat.set(key, bucket);
  }

  // 3. Build Transport rows (one row per category, comma-separated with distances)
  const transportRows: H3TestPinCategoryRow[] = [];
  let totalTransportEntries = 0;
  let airportPresentInArea = false;
  let airportSummary = "Nu";

  for (const meta of TRANSPORT_CATEGORY_META) {
    const raw = inAreaByCat.get(`transport:${meta.id}`) || [];

    if (meta.id !== "aeroport") {
      // Station-centric aggregation: distance to each station, followed by all lines at that station
      // e.g. "Sportului (200m) - 65, 69; Piața Unirii (350m) - 73, 76"
      const byStation = new Map<
        string,
        { name: string; lines: Set<string>; distanceMeters: number }
      >();
      for (const { poi, distanceMeters } of raw) {
        const cleanName = poi.name.trim();
        const k = normalizeGeoTextKey(cleanName);
        if (!k) continue;
        const existing = byStation.get(k);
        if (!existing) {
          const lineSet = new Set<string>(
            (poi.lines || []).map((l) => String(l || "").trim()).filter(Boolean)
          );
          byStation.set(k, { name: cleanName, lines: lineSet, distanceMeters });
        } else {
          if (distanceMeters < existing.distanceMeters) {
            existing.distanceMeters = distanceMeters;
          }
          for (const l of poi.lines || []) {
            const cleanL = String(l || "").trim();
            if (cleanL) existing.lines.add(cleanL);
          }
        }
      }

      const sorted = Array.from(byStation.values()).sort(
        (a, b) =>
          a.distanceMeters - b.distanceMeters ||
          a.name.localeCompare(b.name, "ro", { numeric: true })
      );
      totalTransportEntries += sorted.length;
      transportRows.push({
        id: meta.id,
        label: meta.label,
        color: meta.color,
        count: sorted.length,
        formattedText: sorted
          .map((st) => formatStationEntry(st.name, st.distanceMeters, st.lines))
          .join("; "),
      });
      continue;
    }

    // Aeroport: presence in highlighted area + nearest in city fallback
    const byAirport = new Map<string, { name: string; distanceMeters: number }>();
    for (const { poi, distanceMeters } of raw) {
      const cleanName = poi.name.trim();
      const k = normalizeGeoTextKey(cleanName);
      if (!k) continue;
      const existing = byAirport.get(k);
      if (!existing || distanceMeters < existing.distanceMeters) {
        byAirport.set(k, { name: cleanName, distanceMeters });
      }
    }
    const inAreaAirports = Array.from(byAirport.values()).sort(
      (a, b) => a.distanceMeters - b.distanceMeters
    );

    if (inAreaAirports.length > 0) {
      airportPresentInArea = true;
      totalTransportEntries += inAreaAirports.length;
      airportSummary = `Da — ${inAreaAirports
        .map((a) => `${a.name} (${formatPinDistanceCompact(a.distanceMeters)})`)
        .join(", ")}`;
    } else if (cityAirports.length > 0) {
      cityAirports.sort((a, b) => a.distanceMeters - b.distanceMeters);
      const nearest = cityAirports[0];
      airportPresentInArea = false;
      airportSummary = `Nu în zonă (cel mai apropiat: ${nearest.poi.name}, ${formatPinDistanceCompact(
        nearest.distanceMeters
      )})`;
    } else {
      airportPresentInArea = false;
      airportSummary = "Nu";
    }

    transportRows.push({
      id: meta.id,
      label: meta.label,
      color: meta.color,
      count: inAreaAirports.length,
      formattedText: airportSummary,
    });
  }

  // 4. Build Puncte de interes rows (all 9 categories, comma-separated with distances)
  const poiRows: H3TestPinCategoryRow[] = [];
  let totalPoiEntries = 0;

  for (const meta of CARTIER_CATEGORY_META) {
    const raw = inAreaByCat.get(`cartier:${meta.id}`) || [];
    const byName = new Map<string, { name: string; distanceMeters: number }>();
    for (const { poi, distanceMeters } of raw) {
      const cleanName = poi.name.trim();
      const k = normalizeGeoTextKey(cleanName);
      if (!k) continue;
      const existing = byName.get(k);
      if (!existing || distanceMeters < existing.distanceMeters) {
        byName.set(k, { name: cleanName, distanceMeters });
      }
    }
    const sorted = Array.from(byName.values()).sort(
      (a, b) =>
        a.distanceMeters - b.distanceMeters ||
        a.name.localeCompare(b.name, "ro", { numeric: true })
    );
    totalPoiEntries += sorted.length;
    poiRows.push({
      id: meta.id,
      label: meta.label,
      color: meta.color,
      count: sorted.length,
      formattedText: sorted
        .map((e) => `${e.name} (${formatPinDistanceCompact(e.distanceMeters)})`)
        .join(", "),
    });
  }

  return {
    lat,
    lng,
    h3Index,
    highlightedCellsCount: ringMap.size,
    approxRadiusMeters,
    cityName: orasZone?.name || bundle.grid.cityName,
    cityBoundaryMatched: Boolean(orasZone),
    hasCityBoundaryLayer,
    sectorName: sectorZone?.name || cartierZone?.sector || undefined,
    cartierName: cartierZone?.name || undefined,
    zonaName:
      zonaZone?.name ||
      (cartierZone?.microZones && cartierZone.microZones.length > 0
        ? cartierZone.microZones.join(", ")
        : undefined),
    pinWarning,
    transportRows,
    airportPresentInArea,
    airportSummary,
    poiRows,
    totalTransportEntries,
    totalPoiEntries,
  };
}
