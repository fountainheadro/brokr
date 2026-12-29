import type { Request, Response } from "express";
import axios from "axios";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import { getCityCenterCoords } from "../../src/core/geo/typ_h3-grid";
import { logger } from "../../src/core/logger/logger";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://lz4.overpass-api.de/api/interpreter",
  "https://z.overpass-api.de/api/interpreter",
];
const NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const PHOTON_SEARCH_URL = "https://photon.komoot.io/api/";
const OSM_USER_AGENT = "BrokrGeoGeocoder/2.0 (+https://brokr.ro)";

// Romania bounding box [minLon, minLat, maxLon, maxLat]
const ROMANIA_BBOX = "20.22,43.61,29.75,48.27";
const MAX_BATCH_ITEMS = 40;
const MAX_CITY_RADIUS_KM = 35;

export interface GeocodeInputItem {
  id: string;
  address: string;
  street?: string;
  number?: string;
  bloc?: string;
  sector?: string;
}

export interface SeismicGeocodeResultItem {
  id: string;
  lat: number;
  lng: number;
  precision: "exact" | "interpolated" | "street";
  matchedStreet?: string;
  source?: "overpass" | "nominatim" | "photon";
}

interface OsmStreetEntry {
  canonicalName: string;
  altNames: string[];
  streetType: string;
  tokens: string[];
  distinctiveTokens: string[];
  normCore: string;
  centerLat: number;
  centerLng: number;
  segments: Array<{ lat: number; lng: number }>;
}

interface CityStreetCatalog {
  cityKey: string;
  bbox: string;
  streets: OsmStreetEntry[];
  byToken: Map<string, number[]>;
  expiresAt: number;
}

interface OsmBuildingPoint {
  lat: number;
  lng: number;
  streetName: string;
  rawNumber: string;
  normNumber: string;
  numericValues: number[];
  bloc: string;
  name: string;
}

interface StreetBuildingsCacheEntry {
  points: OsmBuildingPoint[];
  expiresAt: number;
}

interface ItemCacheEntry {
  result: {
    lat: number;
    lng: number;
    precision: "exact" | "interpolated" | "street";
    matchedStreet?: string;
    source: "overpass" | "nominatim" | "photon";
  } | null;
  expiresAt: number;
}

// Approximate geographic centers of Bucharest Sectors 1–6 (for disambiguating duplicate street names)
const BUCHAREST_SECTOR_CENTERS: Record<string, { lat: number; lng: number }> = {
  "1": { lat: 44.462, lng: 26.074 },
  "2": { lat: 44.448, lng: 26.136 },
  "3": { lat: 44.419, lng: 26.147 },
  "4": { lat: 44.388, lng: 26.114 },
  "5": { lat: 44.405, lng: 26.067 },
  "6": { lat: 44.434, lng: 26.033 },
};

const CATALOG_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const BUILDINGS_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const ITEM_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_ITEM_CACHE_ENTRIES = 8000;
const MAX_BUILDINGS_CACHE_ENTRIES = 2500;

const cityCatalogCache = new Map<string, CityStreetCatalog>();
const cityCatalogInflight = new Map<string, Promise<CityStreetCatalog | null>>();
const streetBuildingsCache = new Map<string, StreetBuildingsCacheEntry>();
const itemGeocodeCache = new Map<string, ItemCacheEntry>();

let photonCircuitOpenUntil = 0;
let lastNominatimCallAt = 0;

const STREET_TYPE_STOPWORDS = new Set([
  "strada",
  "str",
  "bulevardul",
  "bulevard",
  "bd",
  "bdul",
  "blvd",
  "calea",
  "cal",
  "soseaua",
  "sosea",
  "sos",
  "aleea",
  "al",
  "piata",
  "pta",
  "splaiul",
  "spl",
  "intrarea",
  "intr",
  "drumul",
  "drm",
  "dr",
  "prelungirea",
  "prel",
  "pasajul",
  "pasaj",
  "fundatura",
  "cheiul",
  "podul",
]);

const HONORIFIC_AND_CONNECTOR_WORDS = new Set([
  "gen",
  "general",
  "generalul",
  "g-ral",
  "gral",
  "col",
  "colonel",
  "lt",
  "locotenent",
  "cpt",
  "capitan",
  "mr",
  "maior",
  "sg",
  "sergent",
  "sold",
  "soldat",
  "maresal",
  "amiral",
  "dr",
  "doctor",
  "prof",
  "profesor",
  "ing",
  "inginer",
  "arh",
  "arhitect",
  "acad",
  "academician",
  "av",
  "avocat",
  "poet",
  "pictor",
  "sculptor",
  "compozitor",
  "scriitor",
  "actor",
  "artist",
  "erou",
  "eroul",
  "sf",
  "sfantul",
  "sfanta",
  "sfintii",
  "sfintele",
  "regele",
  "regina",
  "printul",
  "principesa",
  "domnitor",
  "voievod",
  "voda",
  "de",
  "din",
  "la",
  "cel",
  "cea",
  "lui",
  "al",
  "si",
  "cu",
  "pe",
  "in",
  "nr",
  "sector",
  "sectorul",
  "bucuresti",
  "bucharest",
]);

const COMMON_GIVEN_NAMES = new Set([
  "ion",
  "ioan",
  "gheorghe",
  "nicolae",
  "alexandru",
  "constantin",
  "mihai",
  "mihail",
  "vasile",
  "dumitru",
  "stefan",
  "maria",
  "elena",
  "ana",
  "tudor",
  "barbu",
  "grigore",
  "petre",
  "petru",
  "paul",
  "radu",
  "victor",
  "emil",
  "aurel",
  "eugen",
  "henri",
  "mathias",
  "george",
  "jean",
  "louis",
  "toma",
  "matei",
  "andrei",
  "iuliu",
  "costache",
  "dimitrie",
  "emanuel",
  "dan",
  "mircea",
  "vlad",
]);

function stripDiacritics(input: string): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[șş]/gi, "s")
    .replace(/[țţ]/gi, "t")
    .replace(/[ăâ]/gi, "a")
    .replace(/[î]/gi, "i")
    .toLowerCase()
    .trim();
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function deterministicJitter(id: string, minDeg = 0.000035, spanDeg = 0.00005): {
  dLat: number;
  dLng: number;
} {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const angle = ((hash >>> 0) % 360) * (Math.PI / 180);
  const radius = minDeg + (((hash >>> 8) % 100) / 100) * spanDeg;
  return {
    dLat: Math.sin(angle) * radius,
    dLng: Math.cos(angle) * radius,
  };
}

function detectStreetType(raw: string): string {
  const norm = stripDiacritics(raw);
  if (/^(?:b-?dul\.?|b\.\s*dul\.?|bdul\.?|bd\.?|bulevard(?:ul)?|blvd\.?)\b/.test(norm)) {
    return "bulevardul";
  }
  if (/^(?:cal(?:ea)?\.?)\b/.test(norm)) return "calea";
  if (/^(?:sos(?:eaua)?\.?)\b/.test(norm)) return "soseaua";
  if (/^(?:spl(?:aiul)?\.?|s-?dul\.?)\b/.test(norm)) return "splaiul";
  if (/^(?:p-?ta\.?|pta\.?|piata)\b/.test(norm)) return "piata";
  if (/^(?:intr(?:area)?\.?)\b/.test(norm)) return "intrarea";
  if (/^(?:al(?:eea)?\.?)\b/.test(norm)) return "aleea";
  if (/^(?:dr(?:umul)?\.?|drm\.?)\b/.test(norm)) return "drumul";
  if (/^(?:prel(?:ungirea)?\.?)\b/.test(norm)) return "prelungirea";
  if (/^(?:pasaj(?:ul)?)\b/.test(norm)) return "pasajul";
  if (/^(?:fundatura)\b/.test(norm)) return "fundatura";
  if (/^(?:str(?:ada)?\.?)\b/.test(norm)) return "strada";
  return "";
}

function expandRomanianStreetPrefix(raw: string): string {
  let s = String(raw || "").trim();
  if (!s) return "";

  // Remove parenthetical remarks like "(fost ...)" or "(colt cu ...)"
  s = s.replace(/\([^)]*\)/g, " ");
  // Remove trailing block / corp / scara / sector / apartament metadata (strict boundary so words like "Apusului", "Blanari", "Scala" are NEVER truncated!)
  s = s.replace(
    /\b(?:bloc(?:ul)?|bl\.|corp(?:ul)?|scar[aă]|sc\.|tronson(?:ul)?|etaj(?:ul)?|et\.|apartament(?:ul)?|ap\.|sector(?:ul)?)\s*[:#.-]?\s*[A-Za-z0-9./-]+/gi,
    " "
  );
  s = s.replace(
    /\b(?:bl|sc|et|ap)\s+(?=[A-Z0-9][A-Za-z0-9./-]*\b)[A-Za-z0-9./-]+/gi,
    " "
  );
  // Remove "colt cu ..." suffix when cleaning primary street
  s = s.replace(/\bcol[tțţ]\s+cu\b.*$/i, " ");
  // Remove explicit "nr." and everything after it if embedded
  s = s.replace(/\b(?:nr\.?|num[aă]rul)\s*[0-9]+[A-Za-z0-9\-\/\s]*(?:bis)?\b.*$/i, " ");
  // Expand standard Romanian thoroughfare abbreviations
  s = s
    .replace(/^(?:b-?dul\.?|b\.\s*dul\.?|bdul\.?|bd\.?|bulev\.?|blvd\.?)\s+/i, "Bulevardul ")
    .replace(/^(?:s-?dul\.?|spl\.?)\s+/i, "Splaiul ")
    .replace(/^(?:[sșş]os\.?)\s+/i, "Șoseaua ")
    .replace(/^(?:str\.?)\s+/i, "Strada ")
    .replace(/^(?:cal\.?)\s+/i, "Calea ")
    .replace(/^(?:al\.?)\s+/i, "Aleea ")
    .replace(/^(?:p-?[tțţ]a\.?|pta\.?)\s+/i, "Piața ")
    .replace(/^(?:intr\.?)\s+/i, "Intrarea ")
    .replace(/^(?:dr\.?|drm\.?)\s+/i, "Drumul ")
    .replace(/^(?:prel\.?)\s+/i, "Prelungirea ");

  return s.replace(/[,;]+/g, " ").replace(/\s+/g, " ").trim();
}

function tokenizeStreetName(rawStreet: string): {
  streetType: string;
  allTokens: string[];
  distinctiveTokens: string[];
  normCore: string;
} {
  const streetType = detectStreetType(rawStreet);
  const norm = stripDiacritics(rawStreet)
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(?:g-ral|b-dul|p-ta|s-dul)\b/g, (m) => m.replace("-", ""))
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const rawParts = norm.split(" ").filter(Boolean);
  const allTokens: string[] = [];
  for (const tok of rawParts) {
    if (STREET_TYPE_STOPWORDS.has(tok)) continue;
    if (HONORIFIC_AND_CONNECTOR_WORDS.has(tok)) continue;
    // Keep roman numerals like "i", "ii", "iii" only when paired with other tokens; skip single letters
    if (tok.length === 1 && !/^\d$/.test(tok)) continue;
    allTokens.push(tok);
  }

  const distinctive = allTokens.filter(
    (t) => t.length >= 3 && !COMMON_GIVEN_NAMES.has(t) && !/^\d+$/.test(t)
  );
  const distinctiveTokens =
    distinctive.length > 0
      ? distinctive
      : allTokens.filter((t) => t.length >= 2);

  const normCore = [...allTokens].sort().join(" ");
  return { streetType, allTokens, distinctiveTokens, normCore };
}

function extractHouseNumbers(rawNumber?: string, fallbackAddress?: string): {
  raw: string;
  primary: string;
  candidates: string[];
  numericValues: number[];
} {
  let raw = String(rawNumber || "").trim();
  if (!raw && fallbackAddress) {
    const nrMatch = fallbackAddress.match(
      /\b(?:nr\.?|num[aă]rul)\s*([0-9]+[A-Za-z0-9\-\/]*(?:\s*[-–/,]\s*[0-9]+[A-Za-z0-9]*)*(?:\s*bis)?)/i
    );
    if (nrMatch) {
      raw = nrMatch[1].trim();
    } else {
      const cleanedAddr = fallbackAddress
        .replace(/\([^)]*\)/g, " ")
        .replace(/\b(?:bloc(?:ul)?|bl\.|corp(?:ul)?|sc\.|scar[aă]|sector(?:ul)?)\s*[:#.-]?\s*[A-Za-z0-9./-]+/gi, " ")
        .replace(/\b(?:bl|sc)\s+[A-Za-z0-9./-]+/gi, " ")
        .trim();
      const trail = cleanedAddr.match(/(?:^|[\s,])(\d+[A-Za-z]?(?:\s*[-–/]\s*\d+[A-Za-z]?)?)\s*$/);
      if (trail) raw = trail[1].trim();
    }
  }

  const normRaw = stripDiacritics(raw).replace(/\s+/g, "");
  const candSet = new Set<string>();
  const numSet = new Set<number>();

  if (normRaw) {
    candSet.add(normRaw);
    // Split ranges like "30-34", "3a-3b", "14,16", "14/16"
    const parts = normRaw.split(/[-–/,;+]+/).filter(Boolean);
    for (const p of parts) {
      candSet.add(p);
      const numMatch = p.match(/^(\d+)/);
      if (numMatch) {
        const n = parseInt(numMatch[1], 10);
        if (Number.isFinite(n) && n > 0 && n < 10000) {
          numSet.add(n);
          candSet.add(String(n));
        }
      }
    }
    // Expand small even/odd range like 30-34 -> 30, 32, 34
    const rangeMatch = normRaw.match(/^(\d+)[-–](\d+)$/);
    if (rangeMatch) {
      const a = parseInt(rangeMatch[1], 10);
      const b = parseInt(rangeMatch[2], 10);
      if (Number.isFinite(a) && Number.isFinite(b) && b > a && b - a <= 12) {
        const step = (b - a) % 2 === 0 ? 2 : 1;
        for (let v = a; v <= b; v += step) {
          numSet.add(v);
          candSet.add(String(v));
        }
      }
    }
  }

  const candidates = Array.from(candSet);
  const numericValues = Array.from(numSet).sort((a, b) => a - b);
  const primary = candidates[0] || (numericValues[0] ? String(numericValues[0]) : "");
  return { raw, primary, candidates, numericValues };
}

function extractSectorDigit(sector?: string, address?: string): string {
  const m = `${sector || ""} ${address || ""}`.match(/sector(?:ul)?\s*[:#.-]?\s*([1-6])\b/i);
  return m ? m[1] : "";
}

function normalizeBlocCode(raw?: string): string {
  return stripDiacritics(String(raw || ""))
    .replace(/^(?:bloc(?:ul)?|bl\.?)\s*[:#.-]?\s*/i, "")
    .replace(/[^a-z0-9]/g, "");
}

function diceBigramSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const bigramsA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) || 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const count = bigramsA.get(bg) || 0;
    if (count > 0) {
      intersection++;
      bigramsA.set(bg, count - 1);
    }
  }
  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

function escapeOverpassRegex(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function tokenToDiacriticRegex(token: string): string {
  return escapeOverpassRegex(token)
    .replace(/a/gi, "[aăâ]")
    .replace(/i/gi, "[iî]")
    .replace(/s/gi, "[sșş]")
    .replace(/t/gi, "[tțţ]");
}

async function runOverpassQuery(query: string, timeoutMs = 24_000): Promise<any[]> {
  let lastError: any = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await axios.post(endpoint, `data=${encodeURIComponent(query)}`, {
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": OSM_USER_AGENT,
          Accept: "application/json",
        },
        timeout: timeoutMs,
      });
      if (Array.isArray(response.data?.elements)) {
        return response.data.elements;
      }
    } catch (err: any) {
      lastError = err;
    }
  }
  if (lastError) {
    logger.warn("Overpass query failed across all mirrors", {
      message: lastError?.message,
      status: lastError?.response?.status,
    });
  }
  return [];
}

function buildCityBbox(center: { lat: number; lng: number }): string {
  const south = (center.lat - 0.14).toFixed(4);
  const north = (center.lat + 0.14).toFixed(4);
  const west = (center.lng - 0.19).toFixed(4);
  const east = (center.lng + 0.19).toFixed(4);
  return `${south},${west},${north},${east}`;
}

/**
 * Loads (once per 2h) the complete OpenStreetMap named street catalog for the city
 * (e.g. ~6,100 streets in Bucharest in ~600ms), enabling instant local fuzzy & reversed-word
 * resolution of messy Romanian PMB/AMCCRS street names to exact canonical OSM `addr:street` names.
 */
async function getOrLoadCityStreetCatalog(
  cityName: string,
  center: { lat: number; lng: number }
): Promise<CityStreetCatalog | null> {
  const cityKey = `${stripDiacritics(cityName)}|${center.lat.toFixed(2)},${center.lng.toFixed(2)}`;
  const cached = cityCatalogCache.get(cityKey);
  if (cached && Date.now() <= cached.expiresAt) {
    return cached;
  }

  const inflight = cityCatalogInflight.get(cityKey);
  if (inflight) return inflight;

  const promise = (async (): Promise<CityStreetCatalog | null> => {
    const bbox = buildCityBbox(center);
    const query = `[out:json][timeout:30];
(
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|service|road)$"]["name"](${bbox});
  nwr["place"="square"]["name"](${bbox});
);
out center tags;`;

    const elements = await runOverpassQuery(query, 28_000);
    if (elements.length === 0) return null;

    const grouped = new Map<
      string,
      {
        canonicalName: string;
        altNames: Set<string>;
        segments: Array<{ lat: number; lng: number }>;
      }
    >();

    for (const el of elements) {
      const name = String(el?.tags?.name || "").trim();
      const lat = Number(el?.center?.lat ?? el?.lat);
      const lng = Number(el?.center?.lon ?? el?.lon);
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const key = stripDiacritics(name);
      let entry = grouped.get(key);
      if (!entry) {
        entry = {
          canonicalName: name,
          altNames: new Set<string>(),
          segments: [],
        };
        grouped.set(key, entry);
      }
      if (el.tags?.old_name) entry.altNames.add(String(el.tags.old_name).trim());
      if (el.tags?.alt_name) entry.altNames.add(String(el.tags.alt_name).trim());
      if (el.tags?.["name:ro"]) entry.altNames.add(String(el.tags["name:ro"]).trim());
      entry.segments.push({ lat, lng });
    }

    const streets: OsmStreetEntry[] = [];
    const byToken = new Map<string, number[]>();

    for (const g of grouped.values()) {
      const tokInfo = tokenizeStreetName(g.canonicalName);
      let sumLat = 0;
      let sumLng = 0;
      for (const seg of g.segments) {
        sumLat += seg.lat;
        sumLng += seg.lng;
      }
      const idx = streets.length;
      const altList = Array.from(g.altNames);
      streets.push({
        canonicalName: g.canonicalName,
        altNames: altList,
        streetType: tokInfo.streetType,
        tokens: tokInfo.allTokens,
        distinctiveTokens: tokInfo.distinctiveTokens,
        normCore: tokInfo.normCore,
        centerLat: Number((sumLat / g.segments.length).toFixed(6)),
        centerLng: Number((sumLng / g.segments.length).toFixed(6)),
        segments: g.segments,
      });

      const indexTokens = new Set<string>([...tokInfo.allTokens, ...tokInfo.distinctiveTokens]);
      for (const alt of altList) {
        const altTok = tokenizeStreetName(alt);
        for (const t of altTok.allTokens) indexTokens.add(t);
      }
      for (const t of indexTokens) {
        if (t.length < 2) continue;
        let arr = byToken.get(t);
        if (!arr) {
          arr = [];
          byToken.set(t, arr);
        }
        arr.push(idx);
      }
    }

    const catalog: CityStreetCatalog = {
      cityKey,
      bbox,
      streets,
      byToken,
      expiresAt: Date.now() + CATALOG_TTL_MS,
    };
    cityCatalogCache.set(cityKey, catalog);
    return catalog;
  })();

  cityCatalogInflight.set(cityKey, promise);
  try {
    return await promise;
  } finally {
    cityCatalogInflight.delete(cityKey);
  }
}

function scoreStreetMatch(
  queryInfo: ReturnType<typeof tokenizeStreetName>,
  street: OsmStreetEntry,
  sectorDigit: string
): number {
  if (queryInfo.allTokens.length === 0) return 0;

  // Evaluate against canonical name and any old_name/alt_name
  const candidateTokenSets: Array<{ tokens: string[]; normCore: string; streetType: string }> = [
    { tokens: street.tokens, normCore: street.normCore, streetType: street.streetType },
    ...street.altNames.map((alt) => {
      const info = tokenizeStreetName(alt);
      return { tokens: info.allTokens, normCore: info.normCore, streetType: info.streetType };
    }),
  ];

  let bestNameScore = 0;

  for (const cand of candidateTokenSets) {
    if (cand.tokens.length === 0) continue;

    // Exact sorted token set match (instantly matches reversed names: "Magheru Gheorghe" == "Gheorghe Magheru")
    if (queryInfo.normCore && queryInfo.normCore === cand.normCore) {
      bestNameScore = Math.max(bestNameScore, 100);
      continue;
    }

    let matchedQueryTokens = 0;
    let matchedDistinctive = 0;
    let fuzzySum = 0;

    for (const qTok of queryInfo.allTokens) {
      let bestTokSim = 0;
      for (const cTok of cand.tokens) {
        if (qTok === cTok) {
          bestTokSim = 1;
          break;
        }
        if (
          qTok.length >= 4 &&
          cTok.length >= 4 &&
          (cTok.startsWith(qTok) || qTok.startsWith(cTok))
        ) {
          bestTokSim = Math.max(bestTokSim, 0.9);
        } else if (qTok.length >= 4 && cTok.length >= 4) {
          const sim = diceBigramSimilarity(qTok, cTok);
          if (sim >= 0.72) {
            bestTokSim = Math.max(bestTokSim, sim);
          }
        }
      }
      if (bestTokSim >= 0.72) {
        matchedQueryTokens++;
        fuzzySum += bestTokSim;
        if (queryInfo.distinctiveTokens.includes(qTok)) {
          matchedDistinctive++;
        }
      }
    }

    if (matchedQueryTokens === 0) continue;
    if (queryInfo.distinctiveTokens.length > 0 && matchedDistinctive === 0) continue;

    const queryCoverage = fuzzySum / queryInfo.allTokens.length;
    const candCoverage = matchedQueryTokens / Math.max(1, cand.tokens.length);
    const distinctiveCoverage =
      queryInfo.distinctiveTokens.length > 0
        ? matchedDistinctive / queryInfo.distinctiveTokens.length
        : queryCoverage;

    const combined =
      distinctiveCoverage * 55 + queryCoverage * 30 + candCoverage * 15;
    bestNameScore = Math.max(bestNameScore, combined);
  }

  if (bestNameScore < 48) return 0;

  // Street type alignment bonus / gentle penalty
  let score = bestNameScore;
  if (queryInfo.streetType && street.streetType) {
    if (queryInfo.streetType === street.streetType) {
      score += 12;
    } else if (
      (queryInfo.streetType === "strada" && street.streetType === "intrarea") ||
      (queryInfo.streetType === "intrarea" && street.streetType === "strada") ||
      (queryInfo.streetType === "bulevardul" && street.streetType === "strada")
    ) {
      score -= 4;
    } else {
      score -= 8;
    }
  }

  // Soft Bucharest sector proximity tie-breaker
  if (sectorDigit && BUCHAREST_SECTOR_CENTERS[sectorDigit]) {
    const sCenter = BUCHAREST_SECTOR_CENTERS[sectorDigit];
    const dKm = haversineKm(sCenter.lat, sCenter.lng, street.centerLat, street.centerLng);
    score += Math.max(0, 6 - dKm * 0.5);
  }

  return score;
}

/**
 * Matches a messy Romanian address string to the top 1–3 candidate canonical OSM streets
 * from the city's cached Overpass street catalog.
 */
function findMatchingOsmStreets(
  catalog: CityStreetCatalog,
  cleanStreet: string,
  sectorDigit: string
): OsmStreetEntry[] {
  const queryInfo = tokenizeStreetName(cleanStreet);
  if (queryInfo.allTokens.length === 0) return [];

  // Fast candidate gather via inverted token index
  const candidateIdxSet = new Set<number>();
  for (const tok of [...queryInfo.distinctiveTokens, ...queryInfo.allTokens]) {
    const hits = catalog.byToken.get(tok);
    if (hits) {
      for (const idx of hits) candidateIdxSet.add(idx);
    }
  }

  const scored: Array<{ street: OsmStreetEntry; score: number }> = [];
  const evalIndices =
    candidateIdxSet.size > 0
      ? Array.from(candidateIdxSet)
      : catalog.streets.map((_, idx) => idx); // Full fuzzy scan (~6k streets = <4ms) when OCR typo breaks exact token lookup

  for (const idx of evalIndices) {
    const street = catalog.streets[idx];
    const score = scoreStreetMatch(queryInfo, street, sectorDigit);
    if (score >= 52) {
      scored.push({ street, score });
    }
  }

  // If inverted index produced only weak matches (< 75), also run a fast full fuzzy scan for OCR typos (e.g. "Stirbey" -> "Știrbei", "Lipscany" -> "Lipscani")
  if (
    candidateIdxSet.size > 0 &&
    (scored.length === 0 || Math.max(...scored.map((s) => s.score)) < 75)
  ) {
    for (let idx = 0; idx < catalog.streets.length; idx++) {
      if (candidateIdxSet.has(idx)) continue;
      const street = catalog.streets[idx];
      const score = scoreStreetMatch(queryInfo, street, sectorDigit);
      if (score >= 66) {
        scored.push({ street, score });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
  if (scored.length === 0) return [];

  const topScore = scored[0].score;
  return scored
    .filter((s) => s.score >= topScore - 14)
    .slice(0, 3)
    .map((s) => s.street);
}

function parseOsmBuildingElement(el: any): OsmBuildingPoint | null {
  const tags = el?.tags;
  if (!tags) return null;
  const streetName = String(tags["addr:street"] || "").trim();
  const rawNumber = String(tags["addr:housenumber"] || "").trim();
  const bloc = normalizeBlocCode(
    tags["addr:block"] ||
      (tags.name && /\b(?:bloc|bl\.?)\b/i.test(tags.name) ? tags.name : "")
  );
  if (!streetName || (!rawNumber && !bloc)) return null;

  const lat = Number(el?.center?.lat ?? el?.lat);
  const lng = Number(el?.center?.lon ?? el?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const numInfo = extractHouseNumbers(rawNumber);
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    streetName,
    rawNumber,
    normNumber: stripDiacritics(rawNumber).replace(/\s+/g, ""),
    numericValues: numInfo.numericValues,
    bloc,
    name: String(tags.name || tags["addr:housename"] || "").trim(),
  };
}

/**
 * Fetches & caches all OSM buildings/address-nodes (`addr:street` + `addr:housenumber` / `addr:block`)
 * for a set of canonical OSM street names in ONE fast Overpass call (~250ms).
 */
async function fetchBuildingsForCanonicalStreets(
  cityKey: string,
  bbox: string,
  canonicalStreetNames: string[]
): Promise<Map<string, OsmBuildingPoint[]>> {
  const result = new Map<string, OsmBuildingPoint[]>();
  const uncachedNames: string[] = [];

  for (const name of canonicalStreetNames) {
    const cacheKey = `${cityKey}|${stripDiacritics(name)}`;
    const cached = streetBuildingsCache.get(cacheKey);
    if (cached && Date.now() <= cached.expiresAt) {
      result.set(stripDiacritics(name), cached.points);
    } else {
      uncachedNames.push(name);
    }
  }

  if (uncachedNames.length === 0) return result;

  // Query Overpass in chunks of max 25 exact street names per request
  const CHUNK_SIZE = 25;
  for (let i = 0; i < uncachedNames.length; i += CHUNK_SIZE) {
    const chunk = uncachedNames.slice(i, i + CHUNK_SIZE);
    const exactRegex = chunk.map((n) => escapeOverpassRegex(n)).join("|");
    const query = `[out:json][timeout:25];
nwr["addr:street"~"^(${exactRegex})$",i](${bbox});
out center tags;`;

    const elements = await runOverpassQuery(query, 24_000);
    const grouped = new Map<string, OsmBuildingPoint[]>();
    for (const n of chunk) {
      grouped.set(stripDiacritics(n), []);
    }

    for (const el of elements) {
      const pt = parseOsmBuildingElement(el);
      if (!pt) continue;
      const key = stripDiacritics(pt.streetName);
      let arr = grouped.get(key);
      if (!arr) {
        arr = [];
        grouped.set(key, arr);
      }
      arr.push(pt);
    }

    for (const [normName, points] of grouped.entries()) {
      result.set(normName, points);
      const cacheKey = `${cityKey}|${normName}`;
      if (streetBuildingsCache.size >= MAX_BUILDINGS_CACHE_ENTRIES) {
        const oldest = streetBuildingsCache.keys().next().value;
        if (oldest !== undefined) streetBuildingsCache.delete(oldest);
      }
      streetBuildingsCache.set(cacheKey, {
        points,
        expiresAt: Date.now() + BUILDINGS_TTL_MS,
      });
    }
  }

  return result;
}

/**
 * Matches a seismic building's house number / block against the OSM building points
 * on its matched canonical street(s):
 *  1. Exact house number + optional block match -> "exact"
 *  2. Numeric range / letter-stripped exact match -> "exact"
 *  3. Same-street parity-aware linear interpolation between closest lower & upper house numbers -> "interpolated"
 *  4. Nearest numbered building or street-way centroid with tiny deterministic jitter -> "street"
 */
function resolvePointOnMatchedStreets(
  item: GeocodeInputItem,
  matchedStreets: OsmStreetEntry[],
  buildingsByStreet: Map<string, OsmBuildingPoint[]>,
  center: { lat: number; lng: number },
  sectorDigit: string
): {
  lat: number;
  lng: number;
  precision: "exact" | "interpolated" | "street";
  matchedStreet: string;
} | null {
  if (matchedStreets.length === 0) return null;

  const numInfo = extractHouseNumbers(item.number, item.address);
  const targetBloc = normalizeBlocCode(item.bloc);
  const hasSectorAnchor = Boolean(sectorDigit && BUCHAREST_SECTOR_CENTERS[sectorDigit]);
  const anchorRef = hasSectorAnchor ? BUCHAREST_SECTOR_CENTERS[sectorDigit] : center;

  // When a Bucharest sector is known and the matched street has segments inside
  // that sector's 8.5 km radius, filter out identically-named suburban buildings
  // (e.g. Strada Apusului in Popești-Leordeni vs Strada Apusului in Sector 6).
  const filterBySectorRadius = (
    rawPts: OsmBuildingPoint[],
    streetHasLocalSegments: boolean
  ): OsmBuildingPoint[] => {
    if (!hasSectorAnchor || rawPts.length === 0) return rawPts;
    const localPts = rawPts.filter(
      (pt) => haversineKm(anchorRef.lat, anchorRef.lng, pt.lat, pt.lng) <= 8.5
    );
    if (localPts.length > 0) return localPts;
    return streetHasLocalSegments ? [] : rawPts;
  };

  // Pass 1: Exact house number or exact block match across matched candidate streets
  for (const street of matchedStreets) {
    const rawPts = buildingsByStreet.get(stripDiacritics(street.canonicalName)) || [];
    const hasLocalSeg =
      hasSectorAnchor &&
      street.segments.some(
        (s) => haversineKm(anchorRef.lat, anchorRef.lng, s.lat, s.lng) <= 8.5
      );
    const pts = filterBySectorRadius(rawPts, hasLocalSeg);
    if (pts.length === 0) continue;

    let bestPt: OsmBuildingPoint | null = null;
    let bestScore = 0;

    for (const pt of pts) {
      let score = 0;
      if (numInfo.primary && pt.normNumber === numInfo.primary) {
        score = 120;
      } else if (
        numInfo.candidates.length > 0 &&
        numInfo.candidates.some((c) => c === pt.normNumber)
      ) {
        score = 110;
      } else if (
        numInfo.numericValues.length > 0 &&
        pt.numericValues.length > 0 &&
        numInfo.numericValues.some((nv) => pt.numericValues.includes(nv))
      ) {
        score = 95;
      }

      if (targetBloc && pt.bloc && pt.bloc === targetBloc) {
        score += 45;
      }

      if (score >= 95) {
        const distKm = haversineKm(anchorRef.lat, anchorRef.lng, pt.lat, pt.lng);
        score += Math.max(0, 14 - distKm * 1.1);
      }

      if (score > bestScore) {
        bestScore = score;
        bestPt = pt;
      }
    }

    if (bestPt && bestScore >= 95) {
      return {
        lat: bestPt.lat,
        lng: bestPt.lng,
        precision: "exact",
        matchedStreet: street.canonicalName,
      };
    }
  }

  // Pass 2: Same-street linear interpolation using numbered OSM buildings on the primary matched street
  const targetNum = numInfo.numericValues[0];
  if (typeof targetNum === "number" && Number.isFinite(targetNum)) {
    for (const street of matchedStreets) {
      const rawPts = buildingsByStreet.get(stripDiacritics(street.canonicalName)) || [];
      const hasLocalSeg =
        hasSectorAnchor &&
        street.segments.some(
          (s) => haversineKm(anchorRef.lat, anchorRef.lng, s.lat, s.lng) <= 8.5
        );
      const pts = filterBySectorRadius(rawPts, hasLocalSeg);
      const numbered: Array<{ n: number; lat: number; lng: number }> = [];
      for (const pt of pts) {
        if (pt.numericValues.length > 0) {
          numbered.push({ n: pt.numericValues[0], lat: pt.lat, lng: pt.lng });
        }
      }
      if (numbered.length === 0) continue;

      const sameParity = numbered.filter((x) => x.n % 2 === targetNum % 2);
      const pool = sameParity.length >= 2 ? sameParity : numbered;

      let lower: { n: number; lat: number; lng: number } | null = null;
      let upper: { n: number; lat: number; lng: number } | null = null;

      for (const p of pool) {
        if (p.n < targetNum && (!lower || p.n > lower.n)) {
          lower = p;
        }
        if (p.n > targetNum && (!upper || p.n < upper.n)) {
          upper = p;
        }
      }

      if (lower && upper && upper.n > lower.n) {
        const spanKm = haversineKm(lower.lat, lower.lng, upper.lat, upper.lng);
        if (spanKm <= 1.8) {
          const t = (targetNum - lower.n) / (upper.n - lower.n);
          const lat = lower.lat + (upper.lat - lower.lat) * t;
          const lng = lower.lng + (upper.lng - lower.lng) * t;
          return {
            lat: Number(lat.toFixed(6)),
            lng: Number(lng.toFixed(6)),
            precision: "interpolated",
            matchedStreet: street.canonicalName,
          };
        }
      }

      // Single closest neighbor on the exact same street (if within 16 house numbers)
      const nearest = pool.reduce((best, cur) =>
        Math.abs(cur.n - targetNum) < Math.abs(best.n - targetNum) ? cur : best
      );
      if (Math.abs(nearest.n - targetNum) <= 16) {
        const jitter = deterministicJitter(item.id, 0.00004, 0.00004);
        return {
          lat: Number((nearest.lat + jitter.dLat).toFixed(6)),
          lng: Number((nearest.lng + jitter.dLng).toFixed(6)),
          precision: "interpolated",
          matchedStreet: street.canonicalName,
        };
      }
    }
  }

  // Pass 3: Street-way midpoint / segment anchor from the OSM highway catalog
  const primaryStreet = matchedStreets[0];
  const localSegments = hasSectorAnchor
    ? primaryStreet.segments.filter(
        (s) => haversineKm(anchorRef.lat, anchorRef.lng, s.lat, s.lng) <= 8.5
      )
    : [];
  const candidateSegments =
    localSegments.length > 0 ? localSegments : primaryStreet.segments;
  const segIdx =
    candidateSegments.length > 0
      ? Math.abs(
          Array.from(item.id).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
        ) % candidateSegments.length
      : -1;
  const anchor =
    segIdx >= 0
      ? candidateSegments[segIdx]
      : { lat: primaryStreet.centerLat, lng: primaryStreet.centerLng };
  const jitter = deterministicJitter(item.id, 0.00003, 0.00004);
  return {
    lat: Number((anchor.lat + jitter.dLat).toFixed(6)),
    lng: Number((anchor.lng + jitter.dLng).toFixed(6)),
    precision: "street",
    matchedStreet: primaryStreet.canonicalName,
  };
}

/**
 * Tier 2 fallback: Overpass direct `addr:street` regex search (catches plazas, passages,
 * or pedestrian/renamed streets whose `addr:street` tag differs from `highway.name`).
 */
async function queryOverpassDirectAddrStreet(
  cleanStreet: string,
  item: GeocodeInputItem,
  bbox: string,
  center: { lat: number; lng: number },
  sectorDigit: string
): Promise<{
  lat: number;
  lng: number;
  precision: "exact" | "interpolated" | "street";
  matchedStreet: string;
} | null> {
  const info = tokenizeStreetName(cleanStreet);
  const stem = [...info.distinctiveTokens].sort((a, b) => b.length - a.length)[0];
  if (!stem || stem.length < 4) return null;

  const rx = tokenToDiacriticRegex(stem);
  const query = `[out:json][timeout:18];
nwr["addr:street"~"${rx}",i](${bbox});
out center tags;`;

  const elements = await runOverpassQuery(query, 18_000);
  if (elements.length === 0) return null;

  const pts: OsmBuildingPoint[] = [];
  for (const el of elements) {
    const pt = parseOsmBuildingElement(el);
    if (pt) pts.push(pt);
  }
  if (pts.length === 0) return null;

  const streetName = pts[0].streetName;
  const fakeEntry: OsmStreetEntry = {
    canonicalName: streetName,
    altNames: [],
    streetType: detectStreetType(streetName),
    tokens: tokenizeStreetName(streetName).allTokens,
    distinctiveTokens: tokenizeStreetName(streetName).distinctiveTokens,
    normCore: tokenizeStreetName(streetName).normCore,
    centerLat: pts[0].lat,
    centerLng: pts[0].lng,
    segments: pts.slice(0, 10).map((p) => ({ lat: p.lat, lng: p.lng })),
  };
  const map = new Map<string, OsmBuildingPoint[]>([[stripDiacritics(streetName), pts]]);
  return resolvePointOnMatchedStreets(item, [fakeEntry], map, center, sectorDigit);
}

/**
 * Tier 3 fallback: OpenStreetMap Nominatim structured + free-text search (polite pacing).
 */
async function queryNominatimMultiVariant(
  cleanStreet: string,
  numInfo: ReturnType<typeof extractHouseNumbers>,
  cityName: string,
  center: { lat: number; lng: number }
): Promise<{
  lat: number;
  lng: number;
  precision: "exact" | "street";
  matchedStreet?: string;
} | null> {
  const info = tokenizeStreetName(cleanStreet);
  const reversedTokens =
    info.allTokens.length >= 2 ? [...info.allTokens].reverse().join(" ") : "";

  const variants: Array<Record<string, string | number>> = [];
  if (numInfo.primary) {
    variants.push({
      street: `${numInfo.primary} ${cleanStreet}`,
      city: cityName,
      country: "Romania",
    });
    if (reversedTokens) {
      variants.push({
        q: `${reversedTokens} ${numInfo.primary}, ${cityName}, Romania`,
      });
    }
  }
  variants.push({
    q: `${cleanStreet}, ${cityName}, Romania`,
  });

  for (const params of variants) {
    const waitMs = Math.max(0, 850 - (Date.now() - lastNominatimCallAt));
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastNominatimCallAt = Date.now();

    try {
      const response = await axios.get(NOMINATIM_SEARCH_URL, {
        params: {
          ...params,
          format: "jsonv2",
          addressdetails: 1,
          countrycodes: "ro",
          limit: 4,
          "accept-language": "ro",
        },
        headers: {
          "User-Agent": OSM_USER_AGENT,
          Accept: "application/json",
        },
        timeout: 7_500,
      });

      const results = Array.isArray(response.data) ? response.data : [];
      for (const hit of results) {
        const lat = Number(hit?.lat);
        const lng = Number(hit?.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        if (haversineKm(center.lat, center.lng, lat, lng) > MAX_CITY_RADIUS_KM) continue;

        const road = String(hit?.address?.road || hit?.address?.pedestrian || hit?.address?.square || hit?.name || "");
        const candTokens = tokenizeStreetName(road).allTokens;
        const hasAnyToken =
          info.distinctiveTokens.length === 0 ||
          info.distinctiveTokens.some((t) =>
            candTokens.some(
              (ct) => ct === t || (t.length >= 4 && ct.length >= 4 && diceBigramSimilarity(t, ct) >= 0.72)
            )
          );
        if (!hasAnyToken) continue;

        const candNum = stripDiacritics(String(hit?.address?.house_number || "")).replace(
          /\s+/g,
          ""
        );
        const isExact = Boolean(
          numInfo.candidates.length > 0 &&
            candNum &&
            numInfo.candidates.some((c) => c === candNum || candNum.startsWith(c))
        );

        return {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          precision: isExact ? "exact" : "street",
          matchedStreet: String(hit?.address?.road || cleanStreet),
        };
      }
    } catch {
      // Try next variant
    }
  }

  return null;
}

/**
 * Tier 4 fallback: Photon (Komoot) with automatic 5xx circuit breaker so outages cost 0ms.
 */
async function queryPhotonOpportunistic(
  cleanStreet: string,
  numInfo: ReturnType<typeof extractHouseNumbers>,
  cityName: string,
  center: { lat: number; lng: number }
): Promise<{
  lat: number;
  lng: number;
  precision: "exact" | "street";
  matchedStreet?: string;
} | null> {
  if (Date.now() < photonCircuitOpenUntil) return null;

  const query = numInfo.primary
    ? `${cleanStreet} ${numInfo.primary}, ${cityName}`
    : `${cleanStreet}, ${cityName}`;

  try {
    const response = await axios.get(PHOTON_SEARCH_URL, {
      params: {
        q: query,
        limit: 5,
        bbox: ROMANIA_BBOX,
        lat: center.lat,
        lon: center.lng,
      },
      headers: {
        "User-Agent": OSM_USER_AGENT,
        Accept: "application/json",
      },
      timeout: 5_000,
    });

    const features = Array.isArray(response.data?.features) ? response.data.features : [];
    const info = tokenizeStreetName(cleanStreet);

    for (const f of features) {
      const coords = f?.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;
      const lng = Number(coords[0]);
      const lat = Number(coords[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      if (haversineKm(center.lat, center.lng, lat, lng) > MAX_CITY_RADIUS_KM) continue;

      const props = f?.properties || {};
      const candStreet = String(props.street || props.name || "");
      const candNorm = stripDiacritics(candStreet);
      if (
        info.distinctiveTokens.length > 0 &&
        !info.distinctiveTokens.some((t) => candNorm.includes(t))
      ) {
        continue;
      }

      const candNum = stripDiacritics(String(props.housenumber || "")).replace(/\s+/g, "");
      const isExact = Boolean(
        numInfo.candidates.length > 0 &&
          candNum &&
          numInfo.candidates.some((c) => c === candNum || candNum.startsWith(c))
      );

      return {
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        precision: isExact ? "exact" : "street",
        matchedStreet: candStreet || cleanStreet,
      };
    }
    return null;
  } catch (err: any) {
    const status = err?.response?.status;
    if (!status || status >= 500 || status === 429) {
      // Trip 3-minute circuit breaker so subsequent items skip Photon immediately
      photonCircuitOpenUntil = Date.now() + 3 * 60 * 1000;
    }
    return null;
  }
}

function getItemCacheKey(cityName: string, cleanStreet: string, numPrimary: string, bloc: string): string {
  return `${stripDiacritics(cityName)}|${stripDiacritics(cleanStreet)}|${stripDiacritics(numPrimary)}|${bloc}`;
}

function getCachedItem(key: string): ItemCacheEntry["result"] | undefined {
  const entry = itemGeocodeCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    itemGeocodeCache.delete(key);
    return undefined;
  }
  return entry.result;
}

function setCachedItem(key: string, result: ItemCacheEntry["result"]): void {
  if (itemGeocodeCache.size >= MAX_ITEM_CACHE_ENTRIES) {
    const oldest = itemGeocodeCache.keys().next().value;
    if (oldest !== undefined) itemGeocodeCache.delete(oldest);
  }
  itemGeocodeCache.set(key, { result, expiresAt: Date.now() + ITEM_CACHE_TTL_MS });
}

/**
 * Core batch geocoder shared by the HTTP route and test scripts.
 * Interrogates OpenStreetMap Overpass (full city street catalog + exact `addr:street`/`addr:housenumber`
 * lookup + parity-aware linear interpolation), then falls back to Overpass direct `addr:street`,
 * Nominatim multi-variant search, and Photon (circuit-breaker protected).
 */
export async function geocodeSeismicBatch(params: {
  cityName: string;
  centerLat?: number;
  centerLng?: number;
  items: GeocodeInputItem[];
}): Promise<{
  resolved: SeismicGeocodeResultItem[];
  unresolvedIds: string[];
}> {
  const cityName = params.cityName.trim() || "București";
  const fallbackCenter = getCityCenterCoords(cityName);
  const center = {
    lat: Number.isFinite(params.centerLat) ? Number(params.centerLat) : fallbackCenter.lat,
    lng: Number.isFinite(params.centerLng) ? Number(params.centerLng) : fallbackCenter.lng,
  };
  const items = params.items.slice(0, MAX_BATCH_ITEMS);
  if (items.length === 0) {
    return { resolved: [], unresolvedIds: [] };
  }

  const resolved: SeismicGeocodeResultItem[] = [];
  const pending: Array<{
    item: GeocodeInputItem;
    cleanStreet: string;
    numInfo: ReturnType<typeof extractHouseNumbers>;
    sectorDigit: string;
    blocNorm: string;
    cacheKey: string;
  }> = [];

  for (const item of items) {
    const rawStreet =
      item.street && item.street.trim().length >= 3 ? item.street : item.address;
    const cleanStreet = expandRomanianStreetPrefix(rawStreet);
    const numInfo = extractHouseNumbers(item.number, item.address);
    const sectorDigit = extractSectorDigit(item.sector, item.address);
    const blocNorm = normalizeBlocCode(item.bloc);
    const cacheKey = getItemCacheKey(cityName, cleanStreet, numInfo.primary, blocNorm);

    const cached = getCachedItem(cacheKey);
    if (cached !== undefined) {
      if (cached) {
        if (cached.precision === "street") {
          const j = deterministicJitter(item.id, 0.00003, 0.00004);
          resolved.push({
            id: item.id,
            lat: Number((cached.lat + j.dLat).toFixed(6)),
            lng: Number((cached.lng + j.dLng).toFixed(6)),
            precision: "street",
            matchedStreet: cached.matchedStreet,
            source: cached.source,
          });
        } else {
          resolved.push({ id: item.id, ...cached });
        }
      } else {
        // Still unresolved in cache; skip re-querying inside TTL
      }
      continue;
    }

    if (!cleanStreet || cleanStreet.length < 2) {
      continue;
    }

    pending.push({ item, cleanStreet, numInfo, sectorDigit, blocNorm, cacheKey });
  }

  const resolvedIds = new Set(resolved.map((r) => r.id));

  if (pending.length > 0) {
    // TIER 1: Overpass Full-City Street Catalog + Batch Exact Building Lookup
    const catalog = await getOrLoadCityStreetCatalog(cityName, center);
    const matchedStreetsByItem = new Map<string, OsmStreetEntry[]>();
    const canonicalNamesToFetch = new Set<string>();

    if (catalog) {
      for (const p of pending) {
        const matches = findMatchingOsmStreets(catalog, p.cleanStreet, p.sectorDigit);
        if (matches.length > 0) {
          matchedStreetsByItem.set(p.item.id, matches);
          for (const m of matches) {
            canonicalNamesToFetch.add(m.canonicalName);
          }
        }
      }

      if (canonicalNamesToFetch.size > 0) {
        const buildingsByStreet = await fetchBuildingsForCanonicalStreets(
          catalog.cityKey,
          catalog.bbox,
          Array.from(canonicalNamesToFetch)
        );

        for (const p of pending) {
          const matches = matchedStreetsByItem.get(p.item.id);
          if (!matches || matches.length === 0) continue;
          const hit = resolvePointOnMatchedStreets(
            p.item,
            matches,
            buildingsByStreet,
            center,
            p.sectorDigit
          );
          if (hit) {
            const payload = { ...hit, source: "overpass" as const };
            setCachedItem(p.cacheKey, payload);
            resolved.push({ id: p.item.id, ...payload });
            resolvedIds.add(p.item.id);
          }
        }
      }
    }

    // TIERS 2, 3, 4: Remaining unmatched items -> Overpass direct addr:street -> Nominatim -> Photon
    const remaining = pending.filter((p) => !resolvedIds.has(p.item.id));
    const bbox = catalog?.bbox || buildCityBbox(center);
    let nominatimBudget = 12;

    for (const p of remaining) {
      // Tier 2: Direct Overpass addr:street search (catches pedestrian squares / renamed streets)
      let hit: {
        lat: number;
        lng: number;
        precision: "exact" | "interpolated" | "street";
        matchedStreet?: string;
        source: "overpass" | "nominatim" | "photon";
      } | null = null;

      const directOverpass = await queryOverpassDirectAddrStreet(
        p.cleanStreet,
        p.item,
        bbox,
        center,
        p.sectorDigit
      );
      if (directOverpass) {
        hit = { ...directOverpass, source: "overpass" };
      }

      // Tier 3: Nominatim multi-variant (structured + reversed tokens + street-only)
      if (!hit && nominatimBudget > 0) {
        nominatimBudget--;
        const nom = await queryNominatimMultiVariant(p.cleanStreet, p.numInfo, cityName, center);
        if (nom) {
          hit = { ...nom, source: "nominatim" };
        }
      }

      // Tier 4: Photon opportunistic (skipped instantly if circuit breaker open)
      if (!hit) {
        const pho = await queryPhotonOpportunistic(p.cleanStreet, p.numInfo, cityName, center);
        if (pho) {
          hit = { ...pho, source: "photon" };
        }
      }

      setCachedItem(p.cacheKey, hit);
      if (hit) {
        resolved.push({ id: p.item.id, ...hit });
        resolvedIds.add(p.item.id);
      }
    }
  }

  const unresolvedIds = items.filter((it) => !resolvedIds.has(it.id)).map((it) => it.id);
  return { resolved, unresolvedIds };
}

/**
 * POST /api/platform/geo-grid/seismic-risk/geocode
 * Super Admin batch geocoder: resolves Romanian street addresses from imported
 * Risc seismic records into lat/lng coordinates using OpenStreetMap Overpass
 * (city street catalog + exact building footprints + linear interpolation),
 * Nominatim, and Photon fallbacks.
 */
export async function handleSeismicRiskGeocode(req: Request, res: Response): Promise<void> {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const cityName =
      typeof body.cityName === "string" && body.cityName.trim()
        ? body.cityName.trim().slice(0, 100)
        : "București";

    const rawCenterLat = Number(body.centerLat);
    const rawCenterLng = Number(body.centerLng);
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    const items: GeocodeInputItem[] = rawItems
      .slice(0, MAX_BATCH_ITEMS)
      .map((raw: any) => ({
        id: String(raw?.id || "").trim(),
        address: String(raw?.address || "").trim(),
        ...(raw?.street ? { street: String(raw.street).trim() } : {}),
        ...(raw?.number ? { number: String(raw.number).trim() } : {}),
        ...(raw?.bloc ? { bloc: String(raw.bloc).trim() } : {}),
        ...(raw?.sector ? { sector: String(raw.sector).trim() } : {}),
      }))
      .filter((it) => it.id.length > 0 && it.address.length > 0);

    if (items.length === 0) {
      res.json(createSuccessResponse({ resolved: [], unresolvedIds: [] }));
      return;
    }

    const result = await geocodeSeismicBatch({
      cityName,
      centerLat: Number.isFinite(rawCenterLat) ? rawCenterLat : undefined,
      centerLng: Number.isFinite(rawCenterLng) ? rawCenterLng : undefined,
      items,
    });

    res.json(createSuccessResponse(result));
  } catch (err: any) {
    logger.warn("Seismic risk batch geocode error", { message: err?.message });
    res
      .status(500)
      .json(
        createErrorResponse(
          "INTERNAL_ERROR",
          "Nu s-au putut geocoda adresele din stratul Risc seismic."
        )
      );
  }
}
