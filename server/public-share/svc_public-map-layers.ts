import fs from "fs";
import path from "path";
import axios from "axios";
import { PersistentStoreService } from "../../src/core/database/svc_persistent-store";
import { DailyQuotaTracker } from "../monitoring/svc_daily-quota-tracker";
import {
  CARTIER_CATEGORY_META,
  TRANSPORT_CATEGORY_META,
  cityNameToSlug,
  sanitizePublicMapEditorOverlayData,
  type GeoPoiCategory,
  type GeoPoiItem,
  type PublicMapEditorOverlayData,
  type PublicMapPoiPoint,
} from "../../src/core/geo/typ_h3-grid";
import { clampApproximateRadius } from "../../src/utils/locationPrivacyUtils";
import {
  haversineDistanceMeters,
  normalizeGeoTextKey,
} from "../../src/core/geo/utl_h3-engine";

const CITY_POIS_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CITY_POIS_CACHE = 40;
const cityPoisCache = new Map<string, { expiresAt: number; pois: GeoPoiItem[]; cityName: string }>();

function setCityPoisCacheEntry(
  slug: string,
  entry: { expiresAt: number; pois: GeoPoiItem[]; cityName: string }
): void {
  if (cityPoisCache.has(slug)) {
    cityPoisCache.delete(slug);
  } else if (cityPoisCache.size >= MAX_CITY_POIS_CACHE) {
    const oldestKey = cityPoisCache.keys().next().value;
    if (oldestKey !== undefined) {
      cityPoisCache.delete(oldestKey);
    }
  }
  cityPoisCache.set(slug, entry);
}

const VALID_TRANSPORT_CATEGORIES = new Set<string>(TRANSPORT_CATEGORY_META.map((m) => m.id));
const VALID_CARTIER_CATEGORIES = new Set<string>(CARTIER_CATEGORY_META.map((m) => m.id));

function parseFirestoreValue(fieldObj: any): any {
  if (!fieldObj || typeof fieldObj !== "object") return fieldObj;
  if ("stringValue" in fieldObj) return fieldObj.stringValue;
  if ("integerValue" in fieldObj) return Number(fieldObj.integerValue);
  if ("doubleValue" in fieldObj) return Number(fieldObj.doubleValue);
  if ("booleanValue" in fieldObj) return fieldObj.booleanValue;
  if ("timestampValue" in fieldObj) return fieldObj.timestampValue;
  if ("nullValue" in fieldObj) return null;
  if ("mapValue" in fieldObj) {
    const out: Record<string, any> = {};
    const fields = fieldObj.mapValue?.fields || {};
    for (const k of Object.keys(fields)) {
      out[k] = parseFirestoreValue(fields[k]);
    }
    return out;
  }
  if ("arrayValue" in fieldObj) {
    const values = fieldObj.arrayValue?.values || [];
    return values.map((v: any) => parseFirestoreValue(v));
  }
  return fieldObj;
}

function parseFirestoreDoc(docObj: any): Record<string, any> {
  const result: Record<string, any> = {};
  const fields = docObj?.fields || {};
  for (const k of Object.keys(fields)) {
    result[k] = parseFirestoreValue(fields[k]);
  }
  return result;
}

function normalizeNameKey(raw: string): string {
  return normalizeGeoTextKey(raw).replace(/\s+/g, " ");
}

async function fetchCityPoisServerCached(
  cityName: string
): Promise<{ pois: GeoPoiItem[]; cityName: string }> {
  const slug = cityNameToSlug(cityName) || "bucuresti";
  const now = Date.now();
  const cached = cityPoisCache.get(slug);
  if (cached && cached.expiresAt > now) {
    return { pois: cached.pois, cityName: cached.cityName };
  }

  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (!fs.existsSync(configPath)) {
    return { pois: [], cityName: cityName || "București" };
  }
  let fbConfig: any = null;
  try {
    fbConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));
  } catch {
    return { pois: [], cityName: cityName || "București" };
  }
  if (!fbConfig?.projectId) {
    return { pois: [], cityName: cityName || "București" };
  }

  const dbId = fbConfig.firestoreDatabaseId || "(default)";
  const googleToken = await PersistentStoreService.getGoogleAccessToken();
  const headers: Record<string, string> = {};
  let authQuery = "";
  if (googleToken) {
    headers.Authorization = `Bearer ${googleToken}`;
  } else if (fbConfig.apiKey) {
    authQuery = `?key=${fbConfig.apiKey}`;
  }

  const getDocRest = async (docPath: string): Promise<Record<string, any> | null> => {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${fbConfig.projectId}/databases/${dbId}/documents/${docPath}${authQuery}`;
      const res = await axios.get(url, { headers, timeout: 6000 });
      DailyQuotaTracker.recordFirestoreOps({ reads: 1, source: "server" });
      return res.data ? parseFirestoreDoc(res.data) : null;
    } catch {
      return null;
    }
  };

  const primary = await getDocRest(`geo_h3_city_pois/${encodeURIComponent(slug)}`);
  if (!primary) {
    setCityPoisCacheEntry(slug, {
      expiresAt: now + 5 * 60 * 1000,
      pois: [],
      cityName: cityName || "București",
    });
    return { pois: [], cityName: cityName || "București" };
  }

  const allPois: GeoPoiItem[] = Array.isArray(primary.pois) ? [...primary.pois] : [];
  const shardCount = Math.max(0, Math.min(35, Math.floor(Number(primary.shardCount || 0))));
  if (shardCount > 0) {
    const shardResults = await Promise.all(
      Array.from({ length: shardCount }, (_, idx) =>
        getDocRest(`geo_h3_city_pois/${encodeURIComponent(slug)}/shards/${idx}`)
      )
    );
    for (const sDoc of shardResults) {
      if (sDoc && Array.isArray(sDoc.pois)) {
        for (const item of sDoc.pois) {
          allPois.push(item);
        }
      }
    }
  }

  const resolvedCityName = String(primary.cityName || cityName || "București").trim();
  setCityPoisCacheEntry(slug, {
    expiresAt: now + CITY_POIS_CACHE_TTL_MS,
    pois: allPois,
    cityName: resolvedCityName,
  });
  return { pois: allPois, cityName: resolvedCityName };
}

/**
 * Extracts normalized POI/station names that appear in a property's Cartier & Transport fields
 * (stripped of trailing `(180 m)` / `(1.2 km)` distance tags added by Map Editor auto-fill).
 */
function extractAutoFilledEntityNames(payload: any): {
  hasDistanceFormattedCartier: boolean;
  cartierNames: Set<string>;
  transportNames: Set<string>;
} {
  const cf = payload?.criteriiFormular || payload?.extractedData?.crmData?.criteriiFormular || {};
  const pres = payload?.extractedData?.presentationSections || {};
  const cartierStrings: string[] = [
    cf?.imprejurimiEducatie,
    cf?.imprejurimiComert,
    cf?.imprejurimiBenzinarii,
    cf?.imprejurimiSanatate,
    cf?.imprejurimiRelaxare,
    cf?.imprejurimiDivertisment,
    cf?.imprejurimiObiective,
    ...(pres?.imprejurimi && typeof pres.imprejurimi === "object"
      ? Object.values(pres.imprejurimi)
      : []),
    ...(pres?.cartier && typeof pres.cartier === "object" ? Object.values(pres.cartier) : []),
  ]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0);

  const DISTANCE_PATTERN = /\(\s*\d+(?:[.,]\d+)?\s*(?:m|km)\s*\)/i;
  let hasDistanceFormattedCartier = false;
  const cartierNames = new Set<string>();

  for (const rawStr of cartierStrings) {
    if (DISTANCE_PATTERN.test(rawStr)) {
      hasDistanceFormattedCartier = true;
    }
    for (const chunk of rawStr.split(",")) {
      const stripped = chunk.replace(/\(\s*\d+(?:[.,]\d+)?\s*(?:m|km)\s*\)/gi, "").trim();
      const key = normalizeNameKey(stripped);
      if (key.length >= 2) cartierNames.add(key);
    }
  }

  const transportNames = new Set<string>();
  const addTransportList = (val: unknown) => {
    if (Array.isArray(val)) {
      for (const item of val) {
        const key = normalizeNameKey(String(item || ""));
        if (key) transportNames.add(key);
      }
    } else if (typeof val === "string") {
      for (const chunk of val.split(/[,;]/)) {
        const cleaned = chunk.replace(/\(\s*\d+(?:[.,]\d+)?\s*(?:m|km)\s*\)/gi, "").trim();
        const key = normalizeNameKey(cleaned);
        if (key) transportNames.add(key);
      }
    }
  };
  addTransportList(cf?.transportMetrou);
  addTransportList(cf?.transportTramvaie);
  addTransportList(cf?.transportAutobuze);
  addTransportList(cf?.transportTroleibuze);
  if (pres?.transport && typeof pres.transport === "object") {
    for (const v of Object.values(pres.transport)) {
      addTransportList(v);
    }
  }

  return { hasDistanceFormattedCartier, cartierNames, transportNames };
}

/**
 * Enriches a sanitized public property payload with Map Editor Transport & Cartier POIs
 * around the public-safe location area for unauthenticated general public visitors,
 * ONLY when:
 *  - The agent explicitly imported Map Editor data (`mapEditorPublicData.imported === true`), OR
 *  - The property's Cartier fields contain Map Editor auto-fill distance signatures (`Name (210 m)`), OR
 *  - The agent set `locationPublishMode === "exact"` (exact mode always uses Map Editor data around that location).
 *
 * Strictly privacy-safe: queries ONLY around the already-public `publicLocation.lat/lng`
 * (never around hidden exact coordinates when `mode` is `approximate` or `none`).
 */
export async function enrichPublicPropertyMapEditorLayers(payload: any): Promise<void> {
  if (!payload || typeof payload !== "object") return;
  const pubLoc = payload.publicLocation;
  if (!pubLoc || typeof pubLoc !== "object") return;

  const centerLat = Number(pubLoc.lat);
  const centerLng = Number(pubLoc.lng);
  if (!Number.isFinite(centerLat) || !Number.isFinite(centerLng) || (centerLat === 0 && centerLng === 0)) {
    return;
  }

  const existing = sanitizePublicMapEditorOverlayData(payload.extractedData?.mapEditorPublicData);
  const { hasDistanceFormattedCartier, cartierNames, transportNames } =
    extractAutoFilledEntityNames(payload);

  const shouldUseMapEditorData =
    Boolean(existing?.imported) ||
    pubLoc.mode === "exact" ||
    hasDistanceFormattedCartier;

  if (!shouldUseMapEditorData) {
    return;
  }

  const cf = payload.criteriiFormular || payload.extractedData?.crmData?.criteriiFormular || {};
  const loc = payload.extractedData?.crmData?.detaliiGenerale?.localizare || {};
  const cityName =
    String(
      existing?.cityName ||
        payload.propertyCity ||
        payload.city ||
        cf?.propertyCity ||
        loc?.oras ||
        ""
    ).trim() || "București";

  const { pois: cityPois, cityName: resolvedCity } = await fetchCityPoisServerCached(cityName);
  if (cityPois.length === 0 && existing) {
    return;
  }

  // Area radius matching the public map circle (or neighborhood radius for `none`)
  const circleRadius =
    pubLoc.mode === "none"
      ? 650
      : clampApproximateRadius(pubLoc.radiusMeters);
  // Show ALL POIs strictly inside the circle area, plus any auto-filled POI by name within 1100m
  const maxSearchRadius = Math.max(circleRadius, 1100);
  const latMargin = (maxSearchRadius + 150) / 111_000;
  const lngMargin = latMargin / Math.max(0.2, Math.cos((centerLat * Math.PI) / 180));

  const transport: PublicMapPoiPoint[] = [];
  const seenTransport = new Set<string>();
  const cartier: PublicMapPoiPoint[] = [];
  const seenCartier = new Set<string>();

  const pushPoint = (pt: PublicMapPoiPoint) => {
    const cleanName = String(pt.name || "").trim();
    if (!cleanName || !Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) return;
    if (pt.kind === "transport") {
      if (!VALID_TRANSPORT_CATEGORIES.has(pt.category) || transport.length >= 160) return;
      const key = `${pt.category}:${cleanName.toLowerCase()}:${pt.lat.toFixed(4)},${pt.lng.toFixed(4)}`;
      if (seenTransport.has(key)) return;
      seenTransport.add(key);
      transport.push(pt);
    } else {
      if (!VALID_CARTIER_CATEGORIES.has(pt.category) || cartier.length >= 200) return;
      const key = `${pt.category}:${cleanName.toLowerCase()}:${pt.lat.toFixed(4)},${pt.lng.toFixed(4)}`;
      if (seenCartier.has(key)) return;
      seenCartier.add(key);
      cartier.push(pt);
    }
  };

  // 1. Seed with any existing persisted Map Editor points (guaranteed to keep explicit imports)
  if (existing) {
    for (const pt of existing.transport) pushPoint(pt);
    for (const pt of existing.cartier) pushPoint(pt);
  }

  // 2. Scan city POIs around the public-safe center (circle center for exact/approx, neighborhood center for none)
  const candidates: Array<{ poi: GeoPoiItem; dist: number; isTransport: boolean }> = [];
  for (const poi of cityPois) {
    if (!poi || !Number.isFinite(poi.lat) || !Number.isFinite(poi.lng)) continue;
    if (Math.abs(poi.lat - centerLat) > latMargin || Math.abs(poi.lng - centerLng) > lngMargin) {
      continue;
    }
    const dist = haversineDistanceMeters(centerLat, centerLng, poi.lat, poi.lng);
    const isTransport = poi.kind === "transport" || VALID_TRANSPORT_CATEGORIES.has(poi.category);
    const insideCircle = dist <= circleRadius;

    let matchesAutoFilled = false;
    if (!insideCircle && dist <= maxSearchRadius) {
      const nameKey = normalizeNameKey(poi.name);
      if (isTransport) {
        if (transportNames.has(nameKey)) {
          matchesAutoFilled = true;
        } else if (Array.isArray(poi.lines)) {
          for (const line of poi.lines) {
            if (transportNames.has(normalizeNameKey(String(line || "")))) {
              matchesAutoFilled = true;
              break;
            }
          }
        }
      } else if (cartierNames.has(nameKey)) {
        matchesAutoFilled = true;
      }
    }

    if (insideCircle || matchesAutoFilled) {
      candidates.push({ poi, dist, isTransport });
    }
  }

  candidates.sort((a, b) => a.dist - b.dist);
  for (const { poi, isTransport } of candidates) {
    const cleanName = String(poi.name || "").trim();
    if (!cleanName) continue;
    if (isTransport) {
      if (!VALID_TRANSPORT_CATEGORIES.has(poi.category)) continue;
      const lines = Array.isArray(poi.lines)
        ? Array.from(new Set(poi.lines.map((l) => String(l || "").trim()).filter(Boolean))).slice(0, 12)
        : undefined;
      pushPoint({
        id: String(poi.id || `${poi.category}_${transport.length}`).slice(0, 64),
        kind: "transport",
        category: poi.category as GeoPoiCategory,
        name: cleanName.slice(0, 120),
        lat: Number(poi.lat.toFixed(6)),
        lng: Number(poi.lng.toFixed(6)),
        ...(lines && lines.length > 0 ? { lines } : {}),
      });
    } else {
      if (!VALID_CARTIER_CATEGORIES.has(poi.category)) continue;
      pushPoint({
        id: String(poi.id || `${poi.category}_${cartier.length}`).slice(0, 64),
        kind: "cartier",
        category: poi.category as GeoPoiCategory,
        name: cleanName.slice(0, 120),
        lat: Number(poi.lat.toFixed(6)),
        lng: Number(poi.lng.toFixed(6)),
      });
    }
  }

  if (transport.length === 0 && cartier.length === 0 && !existing) {
    return;
  }

  const enriched: PublicMapEditorOverlayData = {
    imported: true,
    importedAt: existing?.importedAt || new Date().toISOString(),
    cityName: existing?.cityName || resolvedCity,
    ...(existing?.zoneName ? { zoneName: existing.zoneName } : {}),
    ...(existing?.neighborhoodCenter ? { neighborhoodCenter: existing.neighborhoodCenter } : {}),
    transport,
    cartier,
  };

  payload.extractedData = {
    ...(payload.extractedData && typeof payload.extractedData === "object" ? payload.extractedData : {}),
    mapEditorPublicData: enriched,
  };
}
