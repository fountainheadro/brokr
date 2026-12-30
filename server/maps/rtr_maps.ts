import { Router, type Request, type Response } from "express";
import axios from "axios";
import { mwAuthentication } from "../middleware/mw_authentication";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import { geocodeSeismicBatch, type GeocodeInputItem } from "./hdl_seismic-risk-geocode";

/**
 * Authenticated OpenStreetMap geocoding & address search proxy.
 * Uses Photon (Komoot) for fast address autocomplete, Nominatim for Romanian
 * address hierarchy, and the official OpenStreetMap v0.6 vector map API for
 * exact building-footprint, block ("bloc"), entrance ("scară"), and street/number
 * detection under the user's pin. Requires zero paid API keys.
 */
export const mapsRouter = Router();

const PHOTON_SEARCH_URL = "https://photon.komoot.io/api/";
const PHOTON_REVERSE_URL = "https://photon.komoot.io/reverse";
const NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";
const OSM_VECTOR_MAP_URL = "https://api.openstreetmap.org/api/0.6/map.json";

const OSM_USER_AGENT = "BrokrCRM/1.0 (+https://brokr.ro)";

// Romania bounding box [minLon, minLat, maxLon, maxLat]
const ROMANIA_BBOX = "20.22,43.61,29.75,48.27";
const BUCHAREST_CENTER = { lat: 44.4268, lng: 26.1025 };

export interface NormalizedOsmAddress {
  label: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  city: string;
  sector: string;
  strada: string;
  numar: string;
  bloc: string;
  scara: string;
  zona: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;
const responseCache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) {
      responseCache.delete(oldestKey);
    }
  }
  responseCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function stripDiacritics(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function extractSector(...candidates: Array<string | undefined | null>): string {
  for (const raw of candidates) {
    if (!raw) continue;
    const match = String(raw).match(/sector(?:ul)?\s*([1-6])\b/i);
    if (match) {
      return `Sector ${match[1]}`;
    }
  }
  return "";
}

function normalizeCityName(rawCity?: string | null, rawState?: string | null): string {
  const combined = `${rawCity || ""} ${rawState || ""}`;
  const norm = stripDiacritics(combined);
  if (norm.includes("bucuresti") || norm.includes("bucharest")) {
    return "București";
  }

  let cleaned = String(rawCity || "").trim();
  cleaned = cleaned
    .replace(/^Municipiul\s+/i, "")
    .replace(/^Orașul\s+/i, "")
    .replace(/^Orasul\s+/i, "")
    .replace(/^Comuna\s+/i, "")
    .trim();

  if (!cleaned && rawState) {
    const cleanedState = String(rawState)
      .replace(/^Județul\s+/i, "")
      .replace(/^Judetul\s+/i, "")
      .trim();
    if (stripDiacritics(cleanedState).includes("bucuresti")) {
      return "București";
    }
    return cleanedState;
  }

  return cleaned;
}

function isSectorString(val: string): boolean {
  return /^sector(?:ul)?\s*[1-6]$/i.test(val.trim());
}

function isCityOrCountryNoise(val: string, city: string): boolean {
  const n = stripDiacritics(val);
  if (!n) return true;
  if (n === "romania" || n === "bucuresti" || n === "bucharest") return true;
  if (city && n === stripDiacritics(city)) return true;
  if (isSectorString(val)) return true;
  return false;
}

const NON_BLOCK_BUILDING_WORDS = new Set([
  "parcare",
  "parking",
  "garaj",
  "scoala",
  "gradinita",
  "liceu",
  "spital",
  "clinica",
  "biserica",
  "capela",
  "magazin",
  "supermarket",
  "market",
  "farmacie",
  "banca",
  "restaurant",
  "cafenea",
  "hotel",
  "birouri",
  "office",
  "plaza",
  "mall",
  "centrala",
  "post",
  "transformator",
  "statie",
  "terminal",
  "stb",
  "metrou",
  "mega",
  "lidl",
  "kaufland",
  "profi",
  "carrefour",
]);

/**
 * Extracts a clean Romanian building/block code (e.g. "TEI12", "B2", "H3Bis", "C4", "101")
 * from an OSM label such as "Bloc TEI12", "Bl. B2", "Corp A", "TEI10", etc.
 */
function extractBlocFromText(raw?: string | null, options?: { allowBareCode?: boolean }): string {
  const text = String(raw || "").trim();
  if (!text) return "";

  // Explicit Romanian prefixes: Bloc / Bl. / Bl / Corp / Tronson / Imobil / Turn / Vila / Clădirea
  const explicitMatch = text.match(
    /(?:^|[\s,;(-])(?:bloc(?:ul)?|bl\.?|corp(?:ul)?|tronson(?:ul)?|imobil(?:ul)?|turn(?:ul)?|cl[aă]direa?)\s*[:#-]?\s*([A-Za-z0-9][A-Za-z0-9./-]{0,14}(?:\s*bis)?)/i
  );
  if (explicitMatch && explicitMatch[1]) {
    const code = explicitMatch[1].replace(/[.,;)]+$/, "").trim();
    if (code && !NON_BLOCK_BUILDING_WORDS.has(stripDiacritics(code))) {
      return code;
    }
  }

  // Bare building code on a residential/apartment building (e.g. "TEI10", "B2", "A1", "P12", "34A")
  if (options?.allowBareCode) {
    const cleaned = text.replace(/^[#]+/, "").trim();
    const norm = stripDiacritics(cleaned);
    if (
      cleaned.length >= 1 &&
      cleaned.length <= 14 &&
      !/\s{2,}/.test(cleaned) &&
      !NON_BLOCK_BUILDING_WORDS.has(norm) &&
      // Must look like a compact building code: contains at least one digit, OR is a single uppercase code like "A" / "B1" / "TEI10" / "C3Bis"
      (/^[A-Za-z0-9][A-Za-z0-9./-]{0,13}$/.test(cleaned) &&
        (/\d/.test(cleaned) || /^[A-Z]{1,3}$/.test(cleaned)))
    ) {
      return cleaned;
    }
  }

  return "";
}

/**
 * Extracts a clean Romanian entrance/staircase ("scară") code (e.g. "A", "1", "5", "B2")
 * from OSM tags like `addr:unit`, `name: "Sc. 5"`, `name: "Scara A"`, or `ref: "2"` on an entrance node.
 */
function extractScaraFromText(raw?: string | null, options?: { allowBareCode?: boolean }): string {
  const text = String(raw || "").trim();
  if (!text) return "";

  const explicitMatch = text.match(
    /(?:^|[\s,;(-])(?:scar[aă]|sc\.?|intrare(?:a)?|tronson(?:ul)?)\s*[:#-]?\s*([A-Za-z0-9]{1,5})/i
  );
  if (explicitMatch && explicitMatch[1]) {
    return explicitMatch[1].replace(/[.,;)]+$/, "").trim();
  }

  if (options?.allowBareCode) {
    const cleaned = text.trim();
    if (/^[A-Za-z0-9]{1,4}$/.test(cleaned)) {
      return cleaned;
    }
  }

  return "";
}

function buildFormattedLabel(parts: {
  strada: string;
  numar: string;
  bloc?: string;
  scara?: string;
  zona: string;
  sector: string;
  city: string;
  fallbackName?: string;
}): string {
  const streetPart = [parts.strada, parts.numar].filter(Boolean).join(" ").trim();
  const blocPart = parts.bloc ? `Bl. ${parts.bloc}` : "";
  const scaraPart = parts.scara ? `Sc. ${parts.scara}` : "";
  const segments = [
    streetPart || parts.fallbackName || "",
    blocPart,
    scaraPart,
    parts.zona,
    parts.sector,
    parts.city,
  ].filter(Boolean);
  const deduped: string[] = [];
  for (const seg of segments) {
    if (!deduped.some((existing) => stripDiacritics(existing) === stripDiacritics(seg))) {
      deduped.push(seg);
    }
  }
  return deduped.join(", ");
}

function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isPointInPolygon(lat: number, lon: number, ring: Array<{ lat: number; lon: number }>): boolean {
  if (ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].lon;
    const yi = ring[i].lat;
    const xj = ring[j].lon;
    const yj = ring[j].lat;

    const intersect =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distancePointToSegmentMeters(
  pLat: number,
  pLon: number,
  aLat: number,
  aLon: number,
  bLat: number,
  bLon: number
): number {
  const cosLat = Math.cos((pLat * Math.PI) / 180);
  const px = pLon * cosLat;
  const py = pLat;
  const ax = aLon * cosLat;
  const ay = aLat;
  const bx = bLon * cosLat;
  const by = bLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 0) {
    t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  }
  const projLon = (ax + t * dx) / (cosLat || 1);
  const projLat = ay + t * dy;
  return distanceMeters(pLat, pLon, projLat, projLon);
}

function distancePointToWayMeters(
  lat: number,
  lon: number,
  pts: Array<{ lat: number; lon: number }>
): number {
  if (pts.length === 0) return Infinity;
  if (pts.length === 1) return distanceMeters(lat, lon, pts[0].lat, pts[0].lon);
  let minD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distancePointToSegmentMeters(lat, lon, pts[i].lat, pts[i].lon, pts[i + 1].lat, pts[i + 1].lon);
    if (d < minD) minD = d;
  }
  return minD;
}

interface OsmVectorBuildingEnrichment {
  strada: string;
  numar: string;
  bloc: string;
  scara: string;
  city: string;
  zona: string;
  matchedBuildingLabel: string;
}

const VECTOR_TILE_TTL_MS = 15 * 60 * 1000;
const MAX_VECTOR_TILES = 60;
const vectorTileCache = new Map<string, CacheEntry<any[]>>();

async function fetchOsmVectorTileElements(lat: number, lng: number): Promise<any[]> {
  // ~155m grid cell with ~39m overlap on each edge so buildings near borders are complete
  const latStep = 0.0014;
  const lonStep = 0.002;
  const padLat = 0.00035;
  const padLon = 0.0005;

  const cellLat = Math.floor(lat / latStep);
  const cellLon = Math.floor(lng / lonStep);
  const tileKey = `${cellLat}:${cellLon}`;

  const cached = vectorTileCache.get(tileKey);
  if (cached && Date.now() <= cached.expiresAt) {
    return cached.value;
  }

  const minLat = cellLat * latStep - padLat;
  const maxLat = (cellLat + 1) * latStep + padLat;
  const minLon = cellLon * lonStep - padLon;
  const maxLon = (cellLon + 1) * lonStep + padLon;
  const bbox = `${minLon.toFixed(6)},${minLat.toFixed(6)},${maxLon.toFixed(6)},${maxLat.toFixed(6)}`;

  const response = await axios.get(OSM_VECTOR_MAP_URL, {
    params: { bbox },
    headers: {
      "User-Agent": OSM_USER_AGENT,
      Accept: "application/json",
    },
    timeout: 5_500,
  });

  const elements = Array.isArray(response.data?.elements) ? response.data.elements : [];
  if (vectorTileCache.size >= MAX_VECTOR_TILES) {
    const oldestKey = vectorTileCache.keys().next().value;
    if (oldestKey !== undefined) vectorTileCache.delete(oldestKey);
  }
  vectorTileCache.set(tileKey, {
    value: elements,
    expiresAt: Date.now() + VECTOR_TILE_TTL_MS,
  });
  return elements;
}

/**
 * Fetches exact OpenStreetMap vector geometries (buildings, entrances, address nodes, streets)
 * around `(lat, lng)` from the official OSM v0.6 map API to read visual labels like
 * `Bloc TEI12`, `Bl. B2`, `Sc. 5`, `addr:housenumber`, and `addr:street` that Nominatim misses.
 */
async function enrichFromOsmVectorMap(
  lat: number,
  lng: number
): Promise<OsmVectorBuildingEnrichment | null> {
  try {
    const elements = await fetchOsmVectorTileElements(lat, lng);
    if (elements.length === 0) return null;

    const nodesById = new Map<number, { id: number; lat: number; lon: number; tags?: Record<string, string> }>();
    const taggedNodes: Array<{ id: number; lat: number; lon: number; tags: Record<string, string> }> = [];
    const ways: Array<{ id: number; nodes: number[]; tags?: Record<string, string> }> = [];

    for (const el of elements) {
      if (el.type === "node" && typeof el.lat === "number" && typeof el.lon === "number") {
        nodesById.set(el.id, el);
        if (el.tags && Object.keys(el.tags).length > 0) {
          taggedNodes.push(el);
        }
      } else if (el.type === "way" && Array.isArray(el.nodes)) {
        ways.push(el);
      }
    }

    // 1. Find building polygon containing the pin (or closest building within 25m)
    type BuildingCandidate = {
      way: { id: number; nodes: number[]; tags: Record<string, string> };
      pts: Array<{ lat: number; lon: number }>;
      nodeIdSet: Set<number>;
      inside: boolean;
      dist: number;
      hasUsefulInfo: boolean;
    };

    const buildingCandidates: BuildingCandidate[] = [];
    for (const w of ways) {
      const tags = w.tags;
      if (!tags) continue;
      const isBuilding =
        (Boolean(tags.building) && tags.building !== "no") ||
        Boolean(tags["building:part"]) ||
        Boolean(tags["addr:housenumber"]) ||
        Boolean(tags["addr:housename"]) ||
        Boolean(tags["addr:block"]);
      if (!isBuilding) continue;

      const pts = w.nodes
        .map((id) => nodesById.get(id))
        .filter((n): n is NonNullable<typeof n> => Boolean(n))
        .map((n) => ({ lat: n.lat, lon: n.lon }));
      if (pts.length < 3) continue;

      const inside = isPointInPolygon(lat, lng, pts);
      const dist = inside ? 0 : distancePointToWayMeters(lat, lng, pts);
      if (!inside && dist > 25) continue;

      const hasUsefulInfo = Boolean(
        tags.name ||
          tags["name:ro"] ||
          tags.ref ||
          tags["addr:housenumber"] ||
          tags["addr:housename"] ||
          tags["addr:street"] ||
          tags["addr:block"]
      );

      buildingCandidates.push({
        way: { id: w.id, nodes: w.nodes, tags },
        pts,
        nodeIdSet: new Set(w.nodes),
        inside,
        dist,
        hasUsefulInfo,
      });
    }

    // Sort: strictly inside first, then those with useful labels/addresses, then closest distance
    buildingCandidates.sort((a, b) => {
      if (a.inside !== b.inside) return a.inside ? -1 : 1;
      if (a.inside && b.inside && a.hasUsefulInfo !== b.hasUsefulInfo) {
        return a.hasUsefulInfo ? -1 : 1;
      }
      if (Math.abs(a.dist - b.dist) <= 4 && a.hasUsefulInfo !== b.hasUsefulInfo) {
        return a.hasUsefulInfo ? -1 : 1;
      }
      return a.dist - b.dist;
    });

    const matchedBuilding = buildingCandidates[0] || null;
    const bTags = matchedBuilding?.way.tags || {};

    let strada = String(bTags["addr:street"] || "").trim();
    let numar = String(bTags["addr:housenumber"] || "").trim();
    let city = String(bTags["addr:city"] || "").trim();
    let zona = String(bTags["addr:suburb"] || bTags["addr:quarter"] || "").trim();
    let bloc = "";
    let scara = "";

    // Check explicit block tags & visual labels on the matched building
    if (bTags["addr:block"]) {
      bloc = extractBlocFromText(bTags["addr:block"], { allowBareCode: true }) || String(bTags["addr:block"]).trim();
    }
    const isCommercialPoi = Boolean(
      bTags.shop || bTags.amenity || bTags.tourism || bTags.leisure || bTags.office
    );
    const allowBareBuildingCode = !isCommercialPoi;

    if (!bloc) {
      for (const cand of [bTags["addr:housename"], bTags["name:ro"], bTags.name, bTags.ref]) {
        if (!cand) continue;
        const parsed = extractBlocFromText(cand, { allowBareCode: allowBareBuildingCode });
        if (parsed) {
          bloc = parsed;
          break;
        }
      }
    }

    // Check if the building itself also mentions a scară (e.g. "Bloc B2 Scara A")
    for (const cand of [bTags["addr:unit"], bTags["addr:housename"], bTags.name]) {
      if (!cand) continue;
      const parsedSc = extractScaraFromText(cand, { allowBareCode: Boolean(bTags["addr:unit"] === cand) });
      if (parsedSc) {
        scara = parsedSc;
        break;
      }
    }

    // 2. Inspect address nodes & entrance nodes attached to the matched building or very close to the pin
    const relevantNodes = taggedNodes
      .map((n) => {
        const dist = distanceMeters(lat, lng, n.lat, n.lon);
        const onBuilding = matchedBuilding
          ? matchedBuilding.nodeIdSet.has(n.id) || isPointInPolygon(n.lat, n.lon, matchedBuilding.pts)
          : false;
        return { node: n, dist, onBuilding };
      })
      .filter((item) => item.onBuilding || item.dist <= 22)
      .sort((a, b) => {
        if (a.onBuilding !== b.onBuilding) return a.onBuilding ? -1 : 1;
        return a.dist - b.dist;
      });

    for (const { node, dist, onBuilding } of relevantNodes) {
      const t = node.tags;

      // Address details from node on/inside building or within 18m
      if (onBuilding || dist <= 18) {
        if (!strada && t["addr:street"]) strada = String(t["addr:street"]).trim();
        if (!numar && t["addr:housenumber"]) numar = String(t["addr:housenumber"]).trim();
        if (!city && t["addr:city"]) city = String(t["addr:city"]).trim();
        if (!bloc && t["addr:block"]) {
          bloc = extractBlocFromText(t["addr:block"], { allowBareCode: true }) || String(t["addr:block"]).trim();
        }
        if (!bloc && (t["addr:housename"] || (t.name && !t.entrance && !t.shop && !t.amenity && !t.highway))) {
          const parsedB = extractBlocFromText(t["addr:housename"] || t.name, {
            allowBareCode: Boolean(t["addr:housename"]),
          });
          if (parsedB) bloc = parsedB;
        }
      }

      // Entrance / Scară detection: prioritize closest entrance node on the matched building or within 18m
      if (!scara && (t.entrance || t["addr:unit"] || (t.name && /\b(?:sc\.?|scar[aă])\b/i.test(t.name)))) {
        if (dist <= 20 || (onBuilding && dist <= 30)) {
          const fromUnit = extractScaraFromText(t["addr:unit"], { allowBareCode: true });
          const fromName = extractScaraFromText(t.name, { allowBareCode: false });
          const fromRef = t.entrance ? extractScaraFromText(t.ref, { allowBareCode: true }) : "";
          const foundScara = fromUnit || fromName || fromRef;
          if (foundScara) {
            scara = foundScara;
          }
        }
      }
    }

    // 3. Check enclosing residential/neighbourhood polygons (e.g. "Teilor (Greenfield)" or "Greenfield Residence")
    for (const w of ways) {
      const tags = w.tags;
      if (!tags) continue;
      if (tags.building && tags.building !== "no") continue;
      const isArea =
        tags.landuse === "residential" ||
        tags.place === "suburb" ||
        tags.place === "neighbourhood" ||
        tags.place === "quarter";
      if (!isArea) continue;

      const pts = w.nodes
        .map((id) => nodesById.get(id))
        .filter((n): n is NonNullable<typeof n> => Boolean(n))
        .map((n) => ({ lat: n.lat, lon: n.lon }));
      if (pts.length < 3 || !isPointInPolygon(lat, lng, pts)) continue;

      if (!city && tags["addr:city"]) city = String(tags["addr:city"]).trim();
      // Do NOT override a building's own street/number with a huge complex's main gate address unless nothing else exists
      if (!zona && tags.name && !isCityOrCountryNoise(tags.name, city)) {
        zona = String(tags.name).trim();
      }
    }

    // 4. Nearest named street fallback if neither building nor address nodes had `addr:street`
    if (!strada) {
      let bestRoadDist = 45;
      for (const w of ways) {
        const tags = w.tags;
        if (!tags?.highway || !tags.name) continue;
        if (tags.highway === "footway" || tags.highway === "steps" || tags.highway === "path") continue;
        const pts = w.nodes
          .map((id) => nodesById.get(id))
          .filter((n): n is NonNullable<typeof n> => Boolean(n))
          .map((n) => ({ lat: n.lat, lon: n.lon }));
        const d = distancePointToWayMeters(lat, lng, pts);
        if (d < bestRoadDist) {
          bestRoadDist = d;
          strada = String(tags.name).trim();
        }
      }
    }

    const matchedBuildingLabel = String(
      bTags["name:ro"] || bTags.name || bTags["addr:housename"] || ""
    ).trim();

    if (!strada && !numar && !bloc && !scara && !city && !zona) {
      return null;
    }

    return {
      strada,
      numar,
      bloc,
      scara,
      city: normalizeCityName(city),
      zona,
      matchedBuildingLabel,
    };
  } catch {
    return null;
  }
}

function parsePhotonFeature(feature: any): NormalizedOsmAddress | null {
  const coords = feature?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const lng = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const props = feature?.properties || {};
  const countryCode = String(props.countrycode || "").toUpperCase();
  if (countryCode && countryCode !== "RO") return null;

  const rawCity = props.city || props.town || props.village || props.county || "";
  const rawState = props.state || "";
  const sector = extractSector(props.district, props.suburb, props.city, props.county, props.name);
  const city =
    normalizeCityName(rawCity, rawState) || (sector ? "București" : "");

  const osmKey = String(props.osm_key || "");
  const osmValue = String(props.osm_value || "");
  const rawStreet = String(props.street || "").trim();
  const rawName = String(props.name || "").trim();
  const strada =
    rawStreet ||
    (osmKey === "highway" || osmValue === "residential" || osmValue === "primary" ? rawName : "");
  const numar = String(props.housenumber || "").trim();
  const bloc = extractBlocFromText(rawName, {
    allowBareCode: osmKey === "building",
  });
  const scara = extractScaraFromText(rawName, { allowBareCode: false });

  const zonaCandidates = [props.district, props.locality, props.suburb, props.county];
  let zona = "";
  for (const cand of zonaCandidates) {
    const s = String(cand || "").trim();
    if (s && !isCityOrCountryNoise(s, city)) {
      zona = s;
      break;
    }
  }
  if (
    !zona &&
    rawName &&
    rawName !== strada &&
    !bloc &&
    (osmValue === "suburb" || osmValue === "neighbourhood" || osmValue === "quarter") &&
    !isCityOrCountryNoise(rawName, city)
  ) {
    zona = rawName;
  }

  const label =
    buildFormattedLabel({
      strada,
      numar,
      bloc,
      scara,
      zona,
      sector,
      city,
      fallbackName: rawName,
    }) || rawName || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

  return {
    label,
    formattedAddress: label,
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    city,
    sector,
    strada,
    numar,
    bloc,
    scara,
    zona,
  };
}

function parseNominatimResult(item: any): NormalizedOsmAddress | null {
  const lat = Number(item?.lat);
  const lng = Number(item?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const addr = item?.address || {};
  const rawCity =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.municipality ||
    addr.county ||
    "";
  const rawState = addr.state || addr.region || "";
  const sector = extractSector(
    addr.city_district,
    addr.suburb,
    addr.borough,
    addr.quarter,
    addr.municipality,
    item?.display_name
  );
  const city =
    normalizeCityName(rawCity, rawState) || (sector ? "București" : "");

  const strada = String(
    addr.road || addr.pedestrian || addr.footway || addr.residential || addr.path || ""
  ).trim();
  const numar = String(addr.house_number || "").trim();

  const itemName = String(item?.name || item?.namedetails?.name || addr.building || addr.house_name || "").trim();
  const isBuildingItem = item?.category === "building" || item?.addresstype === "building";
  const bloc =
    extractBlocFromText(addr.house_name, { allowBareCode: true }) ||
    extractBlocFromText(itemName, { allowBareCode: isBuildingItem });
  const scara =
    extractScaraFromText(addr.unit, { allowBareCode: true }) ||
    extractScaraFromText(itemName, { allowBareCode: false });

  const zonaCandidates = [
    addr.neighbourhood,
    addr.quarter,
    addr.suburb,
    addr.city_district,
    addr.borough,
    addr.hamlet,
  ];
  let zona = "";
  for (const cand of zonaCandidates) {
    const s = String(cand || "").trim();
    if (s && !isCityOrCountryNoise(s, city)) {
      zona = s;
      break;
    }
  }

  const built = buildFormattedLabel({
    strada,
    numar,
    bloc,
    scara,
    zona,
    sector,
    city,
    fallbackName: itemName,
  });
  const formattedAddress = built || String(item?.display_name || "").trim();

  return {
    label: formattedAddress,
    formattedAddress,
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    city,
    sector,
    strada,
    numar,
    bloc,
    scara,
    zona,
  };
}

async function queryPhotonSearch(
  query: string,
  limit = 6,
  biasLat = BUCHAREST_CENTER.lat,
  biasLng = BUCHAREST_CENTER.lng
): Promise<NormalizedOsmAddress[]> {
  const response = await axios.get(PHOTON_SEARCH_URL, {
    params: {
      q: query,
      limit: Math.min(10, Math.max(1, limit)),
      bbox: ROMANIA_BBOX,
      lat: biasLat,
      lon: biasLng,
    },
    headers: {
      "User-Agent": OSM_USER_AGENT,
      Accept: "application/json",
    },
    timeout: 7_000,
  });

  const features = Array.isArray(response.data?.features) ? response.data.features : [];
  const results: NormalizedOsmAddress[] = [];
  const seen = new Set<string>();

  for (const f of features) {
    const parsed = parsePhotonFeature(f);
    if (!parsed) continue;
    const dedupeKey = `${stripDiacritics(parsed.label)}_${parsed.lat.toFixed(4)}_${parsed.lng.toFixed(4)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    results.push(parsed);
  }
  return results;
}

async function queryNominatimSearch(
  query: string,
  limit = 6
): Promise<NormalizedOsmAddress[]> {
  const response = await axios.get(NOMINATIM_SEARCH_URL, {
    params: {
      q: query,
      format: "jsonv2",
      addressdetails: 1,
      namedetails: 1,
      countrycodes: "ro",
      limit: Math.min(10, Math.max(1, limit)),
      "accept-language": "ro",
    },
    headers: {
      "User-Agent": OSM_USER_AGENT,
      Accept: "application/json",
    },
    timeout: 8_000,
  });

  const items = Array.isArray(response.data) ? response.data : [];
  const results: NormalizedOsmAddress[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const parsed = parseNominatimResult(item);
    if (!parsed) continue;
    const dedupeKey = `${stripDiacritics(parsed.label)}_${parsed.lat.toFixed(4)}_${parsed.lng.toFixed(4)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    results.push(parsed);
  }
  return results;
}

mapsRouter.use(mwAuthentication);

/**
 * Returns OpenStreetMap runtime config (no external paid API key required).
 */
mapsRouter.get("/config", (_req: Request, res: Response) => {
  res.setHeader("Cache-Control", "private, max-age=300");
  res.json(
    createSuccessResponse({
      provider: "openstreetmap",
      configured: true,
    })
  );
});

/**
 * Address autocomplete search via Photon (with Nominatim fallback), scoped to Romania.
 */
mapsRouter.get("/search", async (req: Request, res: Response) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const cityHint = typeof req.query.city === "string" ? req.query.city.trim() : "";
  if (!q || q.length < 2 || q.length > 250) {
    res
      .status(400)
      .json(createErrorResponse("VALIDATION_ERROR", "Parametrul q trebuie să aibă între 2 și 250 caractere."));
    return;
  }

  const effectiveQuery =
    cityHint && !stripDiacritics(q).includes(stripDiacritics(cityHint))
      ? `${q}, ${cityHint}`
      : q;

  const cacheKey = `search:${stripDiacritics(effectiveQuery)}`;
  const cached = getCached<NormalizedOsmAddress[]>(cacheKey);
  if (cached) {
    res.json(createSuccessResponse({ results: cached }));
    return;
  }

  try {
    let results: NormalizedOsmAddress[] = [];
    try {
      results = await queryPhotonSearch(effectiveQuery, 6);
    } catch {
      results = [];
    }

    if (results.length === 0) {
      results = await queryNominatimSearch(effectiveQuery, 6);
    }

    setCached(cacheKey, results);
    res.json(createSuccessResponse({ results }));
  } catch (err: any) {
    const httpStatus = err?.response?.status === 429 ? 429 : 502;
    res
      .status(httpStatus)
      .json(
        createErrorResponse(
          httpStatus === 429 ? "RATE_LIMIT_EXCEEDED" : "INTERNAL_ERROR",
          "Nu s-au putut căuta adresele prin OpenStreetMap."
        )
      );
  }
});

/**
 * Forward Geocoding proxy: converts a partial or full Romanian address into coordinates + structured fields.
 */
mapsRouter.get("/geocode", async (req: Request, res: Response) => {
  const address = typeof req.query.address === "string" ? req.query.address.trim() : "";
  if (!address || address.length > 300) {
    res
      .status(400)
      .json(createErrorResponse("VALIDATION_ERROR", "Parametrul address este obligatoriu (max 300 caractere)."));
    return;
  }

  const cacheKey = `geocode:${stripDiacritics(address)}`;
  const cached = getCached<any>(cacheKey);
  if (cached) {
    res.json(createSuccessResponse(cached));
    return;
  }

  try {
    let best: NormalizedOsmAddress | null = null;

    try {
      const nomResults = await queryNominatimSearch(address, 3);
      best = nomResults[0] || null;
    } catch {
      best = null;
    }

    if (!best) {
      try {
        const photonResults = await queryPhotonSearch(address, 3);
        best = photonResults[0] || null;
      } catch {
        best = null;
      }
    }

    if (!best) {
      const emptyPayload = { found: false, location: null };
      setCached(cacheKey, emptyPayload);
      res.json(createSuccessResponse(emptyPayload));
      return;
    }

    const payload = {
      found: true,
      location: { lat: best.lat, lng: best.lng },
      formattedAddress: best.formattedAddress,
      city: best.city,
      sector: best.sector,
      strada: best.strada,
      numar: best.numar,
      bloc: best.bloc,
      scara: best.scara,
      zona: best.zona,
    };
    setCached(cacheKey, payload);
    res.json(createSuccessResponse(payload));
  } catch (err: any) {
    const httpStatus = err?.response?.status === 429 ? 429 : 502;
    res
      .status(httpStatus)
      .json(
        createErrorResponse(
          httpStatus === 429 ? "RATE_LIMIT_EXCEEDED" : "INTERNAL_ERROR",
          "Nu s-a putut geocoda adresa prin OpenStreetMap."
        )
      );
  }
});

/**
 * Reverse Geocoding proxy: converts { lat, lng } into structured Romanian address fields
 * { city, sector, strada, numar, bloc, scara, zona, formattedAddress }.
 * Combines Nominatim/Photon address hierarchy with live OSM v0.6 vector building/entrance lookup
 * so visual map labels (e.g. "Bloc TEI12", "Bl. B2", "Sc. 5") are reliably extracted.
 */
mapsRouter.get("/reverse-geocode", async (req: Request, res: Response) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    res
      .status(400)
      .json(createErrorResponse("VALIDATION_ERROR", "Coordonatele lat/lng sunt invalide."));
    return;
  }

  const cacheKey = `reverse:v2:${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = getCached<any>(cacheKey);
  if (cached) {
    res.json(createSuccessResponse(cached));
    return;
  }

  try {
    const [nominatimSettled, vectorSettled] = await Promise.allSettled([
      axios.get(NOMINATIM_REVERSE_URL, {
        params: {
          lat: lat.toFixed(6),
          lon: lng.toFixed(6),
          format: "jsonv2",
          zoom: 18,
          addressdetails: 1,
          extratags: 1,
          namedetails: 1,
          "accept-language": "ro",
        },
        headers: {
          "User-Agent": OSM_USER_AGENT,
          Accept: "application/json",
        },
        timeout: 8_000,
      }),
      enrichFromOsmVectorMap(lat, lng),
    ]);

    let parsed: NormalizedOsmAddress | null = null;
    if (
      nominatimSettled.status === "fulfilled" &&
      nominatimSettled.value.data &&
      !nominatimSettled.value.data.error
    ) {
      parsed = parseNominatimResult(nominatimSettled.value.data);
    }

    // Fallback to Photon /reverse if Nominatim didn't respond
    if (!parsed) {
      try {
        const photonRes = await axios.get(PHOTON_REVERSE_URL, {
          params: {
            lat: lat.toFixed(6),
            lon: lng.toFixed(6),
          },
          headers: {
            "User-Agent": OSM_USER_AGENT,
            Accept: "application/json",
          },
          timeout: 7_000,
        });
        const firstFeature = Array.isArray(photonRes.data?.features)
          ? photonRes.data.features[0]
          : null;
        if (firstFeature) {
          parsed = parsePhotonFeature(firstFeature);
        }
      } catch {
        parsed = null;
      }
    }

    const vector = vectorSettled.status === "fulfilled" ? vectorSettled.value : null;

    const city = parsed?.city || vector?.city || "";
    const sector = parsed?.sector || "";
    const strada = vector?.strada || parsed?.strada || "";
    const numar = vector?.numar || parsed?.numar || "";
    const bloc = vector?.bloc || parsed?.bloc || "";
    const scara = vector?.scara || parsed?.scara || "";
    const zona = parsed?.zona || vector?.zona || "";

    const formattedAddress =
      buildFormattedLabel({
        strada,
        numar,
        bloc,
        scara,
        zona,
        sector,
        city,
        fallbackName: vector?.matchedBuildingLabel,
      }) ||
      parsed?.formattedAddress ||
      "";

    const found = Boolean(strada || numar || bloc || scara || city || zona || formattedAddress);

    const payload = {
      found,
      location: { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) },
      city,
      sector,
      strada,
      numar,
      bloc,
      scara,
      zona,
      formattedAddress,
    };

    setCached(cacheKey, payload);
    res.json(createSuccessResponse(payload));
  } catch (err: any) {
    const httpStatus = err?.response?.status === 429 ? 429 : 502;
    res
      .status(httpStatus)
      .json(
        createErrorResponse(
          httpStatus === 429 ? "RATE_LIMIT_EXCEEDED" : "INTERNAL_ERROR",
          "Nu s-a putut identifica adresa pentru coordonatele selectate."
        )
      );
  }
});

interface PropertyResolveInputItem {
  id: string;
  city?: string;
  sector?: string;
  zone?: string;
  street?: string;
  number?: string;
  bloc?: string;
}

interface PropertyResolveOutputItem {
  id: string;
  lat: number;
  lng: number;
  precision: "exact" | "interpolated" | "street" | "zone" | "city";
  label?: string;
}

function isBucharestCityStr(rawCity?: string): boolean {
  const norm = stripDiacritics(String(rawCity || ""));
  return norm === "bucuresti" || norm === "bucharest" || norm.includes("bucuresti");
}

function isWithinRomaniaBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 43.5 &&
    lat <= 48.4 &&
    lng >= 20.1 &&
    lng <= 29.8
  );
}

/**
 * POST /api/maps/resolve-properties
 * Authenticated batch resolver for internal CRM Properties Map View:
 * - Resolves street + number (and street-only centers) via the multi-tier OSM Overpass
 *   street catalog + building footprint + parity interpolation + Nominatim/Photon engine.
 * - Resolves non-hardcoded zone or city centers via Nominatim/Photon when needed.
 * - Applies Bucharest Sector disambiguation strictly for București only.
 */
mapsRouter.post("/resolve-properties", async (req: Request, res: Response) => {
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
  if (rawItems.length === 0) {
    res.json(createSuccessResponse({ resolved: [] }));
    return;
  }

  const items: PropertyResolveInputItem[] = [];
  const seenIds = new Set<string>();
  for (const raw of rawItems.slice(0, 40)) {
    const id = String(raw?.id || "").trim().slice(0, 128);
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    items.push({
      id,
      city: String(raw?.city || "").trim().slice(0, 100),
      sector: String(raw?.sector || "").trim().slice(0, 32),
      zone: String(raw?.zone || "").trim().slice(0, 120),
      street: String(raw?.street || "").trim().slice(0, 140),
      number: String(raw?.number || "").trim().slice(0, 32),
      bloc: String(raw?.bloc || "").trim().slice(0, 32),
    });
  }

  try {
    const resolvedMap = new Map<string, PropertyResolveOutputItem>();

    // 1. Group items with street names by city and run the high-precision OSM Overpass/Nominatim/Photon batch engine
    const streetGroupsByCity = new Map<string, { cityName: string; items: GeocodeInputItem[] }>();
    for (const item of items) {
      if (!item.street) continue;
      const cityName = item.city || (item.sector ? "București" : "București");
      const cityKey = stripDiacritics(cityName) || "bucuresti";
      const sectorForCity = isBucharestCityStr(cityName) ? item.sector : "";
      const streetLine = [
        item.street,
        item.number ? `nr. ${item.number}` : "",
        item.bloc ? `bl. ${item.bloc}` : "",
      ]
        .filter(Boolean)
        .join(" ");

      let group = streetGroupsByCity.get(cityKey);
      if (!group) {
        group = { cityName, items: [] };
        streetGroupsByCity.set(cityKey, group);
      }
      group.items.push({
        id: item.id,
        address: streetLine,
        street: item.street,
        number: item.number || undefined,
        bloc: item.bloc || undefined,
        sector: sectorForCity || undefined,
      });
    }

    for (const group of streetGroupsByCity.values()) {
      try {
        const batchResult = await geocodeSeismicBatch({
          cityName: group.cityName,
          items: group.items,
        });
        for (const r of batchResult.resolved) {
          if (!isWithinRomaniaBounds(r.lat, r.lng)) continue;
          resolvedMap.set(r.id, {
            id: r.id,
            lat: r.lat,
            lng: r.lng,
            precision: r.precision,
            ...(r.matchedStreet ? { label: r.matchedStreet } : {}),
          });
        }
      } catch {
        // Continue to next city / tier fallback
      }
    }

    // 2. Resolve zone-only or unknown-city-only items (or unresolved street items that still have a zone/city)
    let fallbackLookupBudget = 12;
    for (const item of items) {
      if (resolvedMap.has(item.id)) continue;
      if (fallbackLookupBudget <= 0) break;

      const cityName = item.city || "";
      const sectorForCity = isBucharestCityStr(cityName) ? item.sector : "";
      const targetTier: "zone" | "city" | null = item.zone
        ? "zone"
        : cityName
          ? "city"
          : null;
      if (!targetTier) continue;

      const query =
        targetTier === "zone"
          ? [item.zone, sectorForCity, cityName, "România"].filter(Boolean).join(", ")
          : [cityName, "România"].filter(Boolean).join(", ");

      const cacheKey = `prop_tier:${targetTier}:${stripDiacritics(query)}`;
      const cached = getCached<{ lat: number; lng: number } | null>(cacheKey);
      if (cached !== null) {
        if (cached && isWithinRomaniaBounds(cached.lat, cached.lng)) {
          resolvedMap.set(item.id, {
            id: item.id,
            lat: cached.lat,
            lng: cached.lng,
            precision: targetTier,
            label: targetTier === "zone" ? item.zone : cityName,
          });
        }
        continue;
      }

      fallbackLookupBudget--;
      let hit: NormalizedOsmAddress | null = null;
      try {
        const nom = await queryNominatimSearch(query, 2);
        hit = nom[0] || null;
      } catch {
        hit = null;
      }
      if (!hit) {
        try {
          const pho = await queryPhotonSearch(query, 2);
          hit = pho[0] || null;
        } catch {
          hit = null;
        }
      }

      if (hit && isWithinRomaniaBounds(hit.lat, hit.lng)) {
        const pt = { lat: hit.lat, lng: hit.lng };
        setCached(cacheKey, pt);
        resolvedMap.set(item.id, {
          id: item.id,
          lat: pt.lat,
          lng: pt.lng,
          precision: targetTier,
          label: targetTier === "zone" ? item.zone : cityName,
        });
      } else {
        setCached(cacheKey, { lat: 0, lng: 0 });
      }
    }

    res.json(createSuccessResponse({ resolved: Array.from(resolvedMap.values()) }));
  } catch (err: any) {
    const httpStatus = err?.response?.status === 429 ? 429 : 502;
    res
      .status(httpStatus)
      .json(
        createErrorResponse(
          httpStatus === 429 ? "RATE_LIMIT_EXCEEDED" : "INTERNAL_ERROR",
          "Nu s-au putut rezolva coordonatele proprietăților."
        )
      );
  }
});
