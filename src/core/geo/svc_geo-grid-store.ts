import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, setDoc } from "firebase/firestore";
import { auth, db } from "../../lib/firebase";
import { recordClientFirestoreOps } from "../../utils/clientQuotaTelemetry";
import {
  cityNameToSlug,
  createEmptyAdminLayerDoc,
  createEmptyCityH3Bundle,
  estimateJsonByteSize,
  formatGeoCityId,
  getCityCenterCoords,
  H3_BASE_RESOLUTION,
  MAX_CELL_FEATURE_ENTRIES,
  MAX_CELL_ZONE_ENTRIES,
  MAX_POI_SHARDS_PER_CITY,
  MAX_POIS_PER_CITY,
  MAX_SEISMIC_ITEMS_PER_CITY,
  MAX_SEISMIC_SHARDS_PER_CITY,
  MAX_ZONES_PER_CITY,
  POI_SHARD_MAX_BYTES,
  POI_SHARD_MAX_ITEMS,
  SEISMIC_SHARD_MAX_BYTES,
  SEISMIC_SHARD_MAX_ITEMS,
  type CityH3AdminLayerDoc,
  type CityH3Bundle,
  type CityH3GridDoc,
  type CityH3PoiShardDoc,
  type CityH3PoisDoc,
  type CityH3SeismicRiskDoc,
  type CityH3SeismicRiskShardDoc,
  type ConfiguredH3CitySummary,
  type GeoCellFeatureTag,
  type GeoExtraAdminLayerType,
  type GeoPoiItem,
  type GeoSeismicBuildingItem,
  type GeoZoneDefinition,
  type H3PinResolutionResult,
} from "./typ_h3-grid";
import { isValidSeismicCategory } from "./utl_seismic-risk-parser";
import { isValidBaseCell, latLngToBaseCell, resolveH3PinContext } from "./utl_h3-engine";
import { matchRomanianCity } from "../../data/geoRegions";

export const GEO_H3_CITIES_COLLECTION = "geo_h3_cities";
export const GEO_H3_ADMIN_LAYERS_COLLECTION = "geo_h3_admin_layers";
export const GEO_H3_CITY_POIS_COLLECTION = "geo_h3_city_pois";
export const GEO_H3_SEISMIC_RISK_COLLECTION = "geo_h3_seismic_risk";

const EXTRA_ADMIN_LAYER_TYPES: ReadonlyArray<GeoExtraAdminLayerType> = ["oras", "sector", "zona"];

const MEMORY_CACHE_TTL_MS = 10 * 60 * 1000;
const LOCAL_STORAGE_PREFIX = "brokr_geo_h3_bundle_v3:";

interface CachedBundle {
  bundle: CityH3Bundle;
  existsInDb: boolean;
  fetchedAt: number;
}

const memoryCache = new Map<string, CachedBundle>();

const ALLOWED_FEATURE_SET = new Set<GeoCellFeatureTag>([
  "water",
  "park",
  "barrier",
  "commercial_hub",
  "office_hub",
  "industrial",
  "villas",
]);

function buildAdminLayerDocId(citySlug: string, layerType: GeoExtraAdminLayerType): string {
  return `${citySlug}__${layerType}`;
}

function readLocalCache(citySlug: string): CachedBundle | null {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${citySlug}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedBundle;
    if (
      !parsed?.bundle?.grid ||
      !parsed?.bundle?.adminLayers ||
      !parsed?.bundle?.seismicRisk ||
      parsed.bundle.grid.resolution !== H3_BASE_RESOLUTION
    ) {
      return null;
    }
    if (Date.now() - Number(parsed.fetchedAt || 0) > MEMORY_CACHE_TTL_MS) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalCache(citySlug: string, entry: CachedBundle): void {
  memoryCache.set(citySlug, entry);
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${citySlug}`, JSON.stringify(entry));
  } catch {
    // Ignore localStorage quota overflow for huge city grids
  }
}

export function invalidateCityH3Cache(cityNameOrSlug: string): void {
  const slug = cityNameToSlug(cityNameOrSlug);
  memoryCache.delete(slug);
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}${slug}`);
    } catch {
      // ignore
    }
  }
}

function sanitizeZoneDefinitions(rawZones: GeoZoneDefinition[] | undefined): GeoZoneDefinition[] {
  return (Array.isArray(rawZones) ? rawZones : [])
    .slice(0, MAX_ZONES_PER_CITY)
    .map((z) => ({
      id: String(z.id || "")
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 64),
      name: String(z.name || "").trim().slice(0, 120),
      color: /^#[0-9a-fA-F]{6}$/.test(String(z.color || "").trim())
        ? String(z.color).trim()
        : "#2563eb",
      ...(z.sector && String(z.sector).trim()
        ? { sector: String(z.sector).trim().slice(0, 64) }
        : {}),
      microZones: Array.from(
        new Set(
          (Array.isArray(z.microZones) ? z.microZones : [])
            .map((m) => String(m || "").trim().slice(0, 80))
            .filter(Boolean)
        )
      ).slice(0, 15),
    }))
    .filter((z) => z.id.length > 0 && z.name.length > 0);
}

function sanitizeCellZoneMap(
  rawCellZones: Record<string, string> | undefined,
  validZoneIds: Set<string>
): Record<string, string> {
  const cellZones: Record<string, string> = {};
  let zoneCellCount = 0;
  for (const [cellId, zoneId] of Object.entries(rawCellZones || {})) {
    if (zoneCellCount >= MAX_CELL_ZONE_ENTRIES) break;
    if (!isValidBaseCell(cellId) || !validZoneIds.has(zoneId)) continue;
    cellZones[cellId] = zoneId;
    zoneCellCount++;
  }
  return cellZones;
}

/**
 * Sanitizes & clamps CityH3GridDoc strictly within `firebase-blueprint.json` & `firestore.rules` bounds.
 */
export function sanitizeGridForWrite(grid: CityH3GridDoc, actorEmail: string): CityH3GridDoc {
  const citySlug = cityNameToSlug(grid.citySlug || grid.cityName) || "bucuresti";
  const center = getCityCenterCoords(grid.cityName || citySlug);
  const zones = sanitizeZoneDefinitions(grid.zones);
  const validZoneIds = new Set(zones.map((z) => z.id));
  const cellZones = sanitizeCellZoneMap(grid.cellZones, validZoneIds);

  const cellFeatures: Record<string, GeoCellFeatureTag[]> = {};
  let featCellCount = 0;
  for (const [cellId, rawTags] of Object.entries(grid.cellFeatures || {})) {
    if (featCellCount >= MAX_CELL_FEATURE_ENTRIES) break;
    if (!isValidBaseCell(cellId) || !Array.isArray(rawTags)) continue;
    const cleaned = Array.from(
      new Set(rawTags.filter((t): t is GeoCellFeatureTag => ALLOWED_FEATURE_SET.has(t)))
    ).slice(0, 7);
    if (cleaned.length > 0) {
      cellFeatures[cellId] = cleaned;
      featCellCount++;
    }
  }

  return {
    citySlug,
    cityName: String(grid.cityName || citySlug).trim().slice(0, 100),
    resolution: H3_BASE_RESOLUTION,
    centerLat: Number.isFinite(grid.centerLat) ? Number(grid.centerLat.toFixed(6)) : center.lat,
    centerLng: Number.isFinite(grid.centerLng) ? Number(grid.centerLng.toFixed(6)) : center.lng,
    zones,
    cellZones,
    cellFeatures,
    updatedBy: String(actorEmail || grid.updatedBy || "super_admin").trim().slice(0, 160),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Sanitizes & clamps an extra Administrative layer doc (`oras` | `sector` | `zona`)
 * strictly within `firebase-blueprint.json` & `firestore.rules` bounds.
 */
export function sanitizeAdminLayerForWrite(
  layerDoc: CityH3AdminLayerDoc,
  actorEmail: string
): CityH3AdminLayerDoc {
  const citySlug = cityNameToSlug(layerDoc.citySlug || layerDoc.cityName) || "bucuresti";
  const zones = sanitizeZoneDefinitions(layerDoc.zones);
  const validZoneIds = new Set(zones.map((z) => z.id));
  const cellZones = sanitizeCellZoneMap(layerDoc.cellZones, validZoneIds);

  return {
    citySlug,
    cityName: String(layerDoc.cityName || citySlug).trim().slice(0, 100),
    layerType: layerDoc.layerType,
    resolution: H3_BASE_RESOLUTION,
    zones,
    cellZones,
    updatedBy: String(actorEmail || layerDoc.updatedBy || "super_admin").trim().slice(0, 160),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Splits a sanitized POI array into Firestore-safe chunks that stay strictly below both
 * the per-document item cap and Firestore's 1 MiB document size limit.
 */
export function splitPoisIntoShards(pois: GeoPoiItem[]): GeoPoiItem[][] {
  if (pois.length === 0) return [[]];
  const chunks: GeoPoiItem[][] = [];
  let current: GeoPoiItem[] = [];
  let currentBytes = 0;

  for (const poi of pois) {
    const itemBytes = estimateJsonByteSize(poi) + 8;
    const wouldExceedItems = current.length >= POI_SHARD_MAX_ITEMS;
    const wouldExceedBytes = current.length > 0 && currentBytes + itemBytes > POI_SHARD_MAX_BYTES;

    if (wouldExceedItems || wouldExceedBytes) {
      chunks.push(current);
      if (chunks.length >= 1 + MAX_POI_SHARDS_PER_CITY) {
        return chunks;
      }
      current = [];
      currentBytes = 0;
    }

    current.push(poi);
    currentBytes += itemBytes;
  }

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks.length > 0 ? chunks : [[]];
}

/**
 * Sanitizes & clamps CityH3PoisDoc strictly within `firebase-blueprint.json` & `firestore.rules` bounds.
 */
export function sanitizePoisForWrite(poisDoc: CityH3PoisDoc, actorEmail: string): CityH3PoisDoc {
  const citySlug = cityNameToSlug(poisDoc.citySlug || poisDoc.cityName) || "bucuresti";
  const cleanedPois: GeoPoiItem[] = (Array.isArray(poisDoc.pois) ? poisDoc.pois : [])
    .slice(0, MAX_POIS_PER_CITY)
    .map((poi) => {
      const latNum = Number(poi.lat);
      const lngNum = Number(poi.lng);
      const rawH3 = String(poi.h3Index || "").trim();
      const validH3 = isValidBaseCell(rawH3)
        ? rawH3
        : Number.isFinite(latNum) && Number.isFinite(lngNum)
          ? latLngToBaseCell(latNum, lngNum)
          : "";
      const cleanLines = Array.isArray(poi.lines)
        ? Array.from(
            new Set(poi.lines.map((l) => String(l || "").trim().slice(0, 32)).filter(Boolean))
          ).slice(0, 20)
        : undefined;
      const cleanPerimeter = Array.isArray(poi.perimeterPoints)
        ? poi.perimeterPoints
            .filter((pt) => pt && Number.isFinite(Number(pt.lat)) && Number.isFinite(Number(pt.lng)))
            .slice(0, 16)
            .map((pt) => ({
              lat: Number(Number(pt.lat).toFixed(5)),
              lng: Number(Number(pt.lng).toFixed(5)),
            }))
        : undefined;
      return {
        id: String(poi.id || "")
          .trim()
          .replace(/[^a-zA-Z0-9_:-]/g, "")
          .slice(0, 80),
        h3Index: validH3,
        kind: poi.kind === "transport" ? ("transport" as const) : ("cartier" as const),
        category: poi.category,
        name: String(poi.name || "").trim().slice(0, 140),
        lat: Number(latNum.toFixed(6)),
        lng: Number(lngNum.toFixed(6)),
        ...(cleanLines && cleanLines.length > 0 ? { lines: cleanLines } : {}),
        ...(cleanPerimeter && cleanPerimeter.length > 0
          ? { perimeterPoints: cleanPerimeter }
          : {}),
        source: poi.source === "manual" ? ("manual" as const) : ("osm" as const),
        ...(poi.manualLocked ? { manualLocked: true } : {}),
        ...(poi.osmId ? { osmId: String(poi.osmId).trim().slice(0, 64) } : {}),
      };
    })
    .filter(
      (poi) =>
        poi.id.length > 0 &&
        poi.name.length > 0 &&
        isValidBaseCell(poi.h3Index) &&
        Number.isFinite(poi.lat) &&
        Number.isFinite(poi.lng)
    );

  return {
    citySlug,
    cityName: String(poisDoc.cityName || citySlug).trim().slice(0, 100),
    resolution: H3_BASE_RESOLUTION,
    pois: cleanedPois,
    updatedBy: String(actorEmail || poisDoc.updatedBy || "super_admin").trim().slice(0, 160),
    updatedAt: new Date().toISOString(),
  };
}

export function splitSeismicItemsIntoShards(
  items: GeoSeismicBuildingItem[]
): GeoSeismicBuildingItem[][] {
  if (items.length === 0) return [[]];
  const chunks: GeoSeismicBuildingItem[][] = [];
  let current: GeoSeismicBuildingItem[] = [];
  let currentBytes = 0;

  for (const item of items) {
    const itemBytes = estimateJsonByteSize(item) + 8;
    const wouldExceedItems = current.length >= SEISMIC_SHARD_MAX_ITEMS;
    const wouldExceedBytes = current.length > 0 && currentBytes + itemBytes > SEISMIC_SHARD_MAX_BYTES;

    if (wouldExceedItems || wouldExceedBytes) {
      chunks.push(current);
      if (chunks.length >= 1 + MAX_SEISMIC_SHARDS_PER_CITY) {
        return chunks;
      }
      current = [];
      currentBytes = 0;
    }

    current.push(item);
    currentBytes += itemBytes;
  }

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks.length > 0 ? chunks : [[]];
}

export function sanitizeSeismicRiskForWrite(
  seismicDoc: CityH3SeismicRiskDoc | undefined,
  citySlugFallback: string,
  cityNameFallback: string,
  actorEmail: string
): CityH3SeismicRiskDoc {
  const citySlug =
    cityNameToSlug(seismicDoc?.citySlug || seismicDoc?.cityName || citySlugFallback) ||
    "bucuresti";
  const now = new Date().toISOString();

  const cleanedItems: GeoSeismicBuildingItem[] = (
    Array.isArray(seismicDoc?.items) ? seismicDoc!.items : []
  )
    .slice(0, MAX_SEISMIC_ITEMS_PER_CITY)
    .map((item) => {
      const id = String(item.id || "")
        .trim()
        .replace(/[^a-zA-Z0-9_:-]/g, "")
        .slice(0, 80);
      const addressKey = String(item.addressKey || "").trim().slice(0, 160);
      const address = String(item.address || "").trim().slice(0, 220);
      const latNum = typeof item.lat === "number" ? Number(item.lat) : NaN;
      const lngNum = typeof item.lng === "number" ? Number(item.lng) : NaN;
      const hasCoords = Number.isFinite(latNum) && Number.isFinite(lngNum);
      const rawH3 = String(item.h3Index || "").trim();
      const validH3 = isValidBaseCell(rawH3)
        ? rawH3
        : hasCoords
          ? latLngToBaseCell(latNum, lngNum)
          : "";
      const sourceType =
        item.sourceType === "url" ||
        item.sourceType === "file" ||
        item.sourceType === "text" ||
        item.sourceType === "manual"
          ? item.sourceType
          : "text";

      return {
        id,
        addressKey,
        address,
        ...(item.street ? { street: String(item.street).trim().slice(0, 140) } : {}),
        ...(item.number ? { number: String(item.number).trim().slice(0, 40) } : {}),
        ...(item.bloc ? { bloc: String(item.bloc).trim().slice(0, 32) } : {}),
        ...(item.corp ? { corp: String(item.corp).trim().slice(0, 32) } : {}),
        ...(item.sector ? { sector: String(item.sector).trim().slice(0, 32) } : {}),
        category: isValidSeismicCategory(item.category) ? item.category : "Necategorizat",
        ...(item.previousCategories
          ? { previousCategories: String(item.previousCategories).trim().slice(0, 120) }
          : {}),
        ...(item.yearBuilt ? { yearBuilt: String(item.yearBuilt).trim().slice(0, 16) } : {}),
        ...(item.heightRegime
          ? { heightRegime: String(item.heightRegime).trim().slice(0, 48) }
          : {}),
        ...(item.apartments ? { apartments: String(item.apartments).trim().slice(0, 16) } : {}),
        ...(item.expertiseYear
          ? { expertiseYear: String(item.expertiseYear).trim().slice(0, 16) }
          : {}),
        ...(item.technicalExpertName
          ? { technicalExpertName: String(item.technicalExpertName).trim().slice(0, 140) }
          : {}),
        ...(item.notes ? { notes: String(item.notes).trim().slice(0, 240) } : {}),
        ...(hasCoords
          ? {
              lat: Number(latNum.toFixed(6)),
              lng: Number(lngNum.toFixed(6)),
              ...(validH3 ? { h3Index: validH3 } : {}),
            }
          : {}),
        sourceType,
        ...(item.sourceLabel
          ? { sourceLabel: String(item.sourceLabel).trim().slice(0, 160) }
          : {}),
        ...(item.manualLocked ? { manualLocked: true } : {}),
        createdAt: String(item.createdAt || now).trim().slice(0, 64),
        updatedAt: String(item.updatedAt || now).trim().slice(0, 64),
      };
    })
    .filter((item) => item.id.length > 0 && item.addressKey.length > 0 && item.address.length > 0);

  return {
    citySlug,
    cityName: String(seismicDoc?.cityName || cityNameFallback || citySlug).trim().slice(0, 100),
    resolution: H3_BASE_RESOLUTION,
    items: cleanedItems,
    ...(seismicDoc?.lastSourceUrl
      ? { lastSourceUrl: String(seismicDoc.lastSourceUrl).trim().slice(0, 1024) }
      : {}),
    ...(seismicDoc?.lastImportMethod
      ? { lastImportMethod: seismicDoc.lastImportMethod }
      : {}),
    ...(seismicDoc?.lastImportSummary
      ? { lastImportSummary: String(seismicDoc.lastImportSummary).trim().slice(0, 500) }
      : {}),
    updatedBy: String(actorEmail || seismicDoc?.updatedBy || "super_admin").trim().slice(0, 160),
    updatedAt: now,
  };
}

export async function loadCityH3Bundle(
  cityName: string,
  options?: { forceRefresh?: boolean }
): Promise<{ bundle: CityH3Bundle; existsInDb: boolean }> {
  const canonicalCity = matchRomanianCity(cityName) || cityName || "București";
  const citySlug = cityNameToSlug(canonicalCity) || "bucuresti";

  if (!options?.forceRefresh) {
    const mem = memoryCache.get(citySlug);
    if (mem && Date.now() - mem.fetchedAt <= MEMORY_CACHE_TTL_MS) {
      return { bundle: mem.bundle, existsInDb: mem.existsInDb };
    }
    const ls = readLocalCache(citySlug);
    if (ls) {
      memoryCache.set(citySlug, ls);
      return { bundle: ls.bundle, existsInDb: ls.existsInDb };
    }
  }

  if (!auth.currentUser) {
    return { bundle: createEmptyCityH3Bundle(canonicalCity), existsInDb: false };
  }

  try {
    const [gridSnap, poisSnap, seismicSnap, ...extraAdminSnaps] = await Promise.all([
      getDoc(doc(db, GEO_H3_CITIES_COLLECTION, citySlug)),
      getDoc(doc(db, GEO_H3_CITY_POIS_COLLECTION, citySlug)),
      getDoc(doc(db, GEO_H3_SEISMIC_RISK_COLLECTION, citySlug)).catch(() => null),
      ...EXTRA_ADMIN_LAYER_TYPES.map((lt) =>
        getDoc(doc(db, GEO_H3_ADMIN_LAYERS_COLLECTION, buildAdminLayerDocId(citySlug, lt))).catch(
          () => null
        )
      ),
    ]);
    recordClientFirestoreOps({ reads: 3 + EXTRA_ADMIN_LAYER_TYPES.length });

    const fallback = createEmptyCityH3Bundle(canonicalCity);
    const existsInDb =
      gridSnap.exists() ||
      poisSnap.exists() ||
      Boolean(seismicSnap && seismicSnap.exists()) ||
      extraAdminSnaps.some((s) => Boolean(s && s.exists()));

    const grid: CityH3GridDoc = gridSnap.exists()
      ? {
          ...fallback.grid,
          ...(gridSnap.data() as Partial<CityH3GridDoc>),
          citySlug,
          resolution: H3_BASE_RESOLUTION,
          zones: Array.isArray((gridSnap.data() as any)?.zones)
            ? (gridSnap.data() as any).zones
            : [],
          cellZones:
            (gridSnap.data() as any)?.cellZones &&
            typeof (gridSnap.data() as any).cellZones === "object"
              ? (gridSnap.data() as any).cellZones
              : {},
          cellFeatures:
            (gridSnap.data() as any)?.cellFeatures &&
            typeof (gridSnap.data() as any).cellFeatures === "object"
              ? (gridSnap.data() as any).cellFeatures
              : {},
        }
      : fallback.grid;

    const adminLayers = { ...fallback.adminLayers };
    EXTRA_ADMIN_LAYER_TYPES.forEach((lt, idx) => {
      const snap = extraAdminSnaps[idx];
      if (snap && snap.exists()) {
        const raw = snap.data() as Partial<CityH3AdminLayerDoc>;
        adminLayers[lt] = {
          ...createEmptyAdminLayerDoc(grid.cityName, lt),
          ...raw,
          citySlug,
          cityName: grid.cityName,
          layerType: lt,
          resolution: H3_BASE_RESOLUTION,
          zones: Array.isArray(raw.zones) ? raw.zones : [],
          cellZones: raw.cellZones && typeof raw.cellZones === "object" ? raw.cellZones : {},
        };
      }
    });

    let pois: CityH3PoisDoc = fallback.pois;
    if (poisSnap.exists()) {
      const rawPoisDoc = poisSnap.data() as Partial<CityH3PoisDoc>;
      const primaryPois: GeoPoiItem[] = Array.isArray(rawPoisDoc?.pois) ? rawPoisDoc.pois : [];
      const shardCount = Math.max(
        0,
        Math.min(MAX_POI_SHARDS_PER_CITY, Math.floor(Number(rawPoisDoc?.shardCount || 0)))
      );

      let allPois: GeoPoiItem[] = primaryPois;
      if (shardCount > 0) {
        const shardSnaps = await Promise.all(
          Array.from({ length: shardCount }, (_, idx) =>
            getDoc(
              doc(db, GEO_H3_CITY_POIS_COLLECTION, citySlug, "shards", String(idx))
            ).catch(() => null)
          )
        );
        recordClientFirestoreOps({ reads: shardCount });
        const merged: GeoPoiItem[] = [...primaryPois];
        for (const sSnap of shardSnaps) {
          if (sSnap && sSnap.exists()) {
            const sData = sSnap.data() as Partial<CityH3PoiShardDoc>;
            if (Array.isArray(sData?.pois)) {
              merged.push(...sData.pois);
            }
          }
        }
        allPois = merged;
      }

      pois = {
        ...fallback.pois,
        ...rawPoisDoc,
        citySlug,
        resolution: H3_BASE_RESOLUTION,
        pois: allPois,
        shardCount,
      };
    }

    let seismicRisk: CityH3SeismicRiskDoc = fallback.seismicRisk;
    if (seismicSnap && seismicSnap.exists()) {
      const rawSeismicDoc = seismicSnap.data() as Partial<CityH3SeismicRiskDoc>;
      const primaryItems: GeoSeismicBuildingItem[] = Array.isArray(rawSeismicDoc?.items)
        ? rawSeismicDoc.items
        : [];
      const seismicShardCount = Math.max(
        0,
        Math.min(MAX_SEISMIC_SHARDS_PER_CITY, Math.floor(Number(rawSeismicDoc?.shardCount || 0)))
      );

      let allSeismicItems: GeoSeismicBuildingItem[] = primaryItems;
      if (seismicShardCount > 0) {
        const sSnaps = await Promise.all(
          Array.from({ length: seismicShardCount }, (_, idx) =>
            getDoc(
              doc(db, GEO_H3_SEISMIC_RISK_COLLECTION, citySlug, "shards", String(idx))
            ).catch(() => null)
          )
        );
        recordClientFirestoreOps({ reads: seismicShardCount });
        const merged: GeoSeismicBuildingItem[] = [...primaryItems];
        for (const sSnap of sSnaps) {
          if (sSnap && sSnap.exists()) {
            const sData = sSnap.data() as Partial<CityH3SeismicRiskShardDoc>;
            if (Array.isArray(sData?.items)) {
              merged.push(...sData.items);
            }
          }
        }
        allSeismicItems = merged;
      }

      seismicRisk = {
        ...fallback.seismicRisk,
        ...rawSeismicDoc,
        citySlug,
        cityName: grid.cityName,
        resolution: H3_BASE_RESOLUTION,
        items: allSeismicItems,
        shardCount: seismicShardCount,
      };
    }

    const bundle: CityH3Bundle = { grid, adminLayers, pois, seismicRisk };
    writeLocalCache(citySlug, { bundle, existsInDb, fetchedAt: Date.now() });
    return { bundle, existsInDb };
  } catch (err) {
    console.warn(`[GeoH3Store] Failed to load H3 grid for ${citySlug}:`, err);
    return { bundle: createEmptyCityH3Bundle(canonicalCity), existsInDb: false };
  }
}

export async function saveCityH3Bundle(bundle: CityH3Bundle): Promise<CityH3Bundle> {
  const actorEmail = auth.currentUser?.email || auth.currentUser?.uid || "super_admin";
  const cleanGrid = sanitizeGridForWrite(bundle.grid, actorEmail);
  const cleanPois = sanitizePoisForWrite(bundle.pois, actorEmail);
  const cleanSeismic = sanitizeSeismicRiskForWrite(
    bundle.seismicRisk,
    cleanGrid.citySlug,
    cleanGrid.cityName,
    actorEmail
  );

  const cleanAdminLayers: Record<GeoExtraAdminLayerType, CityH3AdminLayerDoc> = {
    oras: sanitizeAdminLayerForWrite(
      bundle.adminLayers?.oras || createEmptyAdminLayerDoc(cleanGrid.cityName, "oras", actorEmail),
      actorEmail
    ),
    sector: sanitizeAdminLayerForWrite(
      bundle.adminLayers?.sector || createEmptyAdminLayerDoc(cleanGrid.cityName, "sector", actorEmail),
      actorEmail
    ),
    zona: sanitizeAdminLayerForWrite(
      bundle.adminLayers?.zona || createEmptyAdminLayerDoc(cleanGrid.cityName, "zona", actorEmail),
      actorEmail
    ),
  };

  // Split POIs into Firestore-safe chunks (<= 1,000 items & <= 520 KB each) so large cities never truncate or exceed 1 MiB
  const poiChunks = splitPoisIntoShards(cleanPois.pois);
  const primaryChunk = poiChunks[0] || [];
  const overflowChunks = poiChunks.slice(1);
  const persistedAllPois = poiChunks.flat();

  let transportCount = 0;
  let poiCount = 0;
  for (const item of persistedAllPois) {
    if (item.kind === "transport") transportCount++;
    else poiCount++;
  }

  const overflowShardDocs: CityH3PoiShardDoc[] = overflowChunks.map((chunk, idx) => ({
    citySlug: cleanPois.citySlug,
    shardIndex: idx,
    resolution: H3_BASE_RESOLUTION,
    pois: chunk,
    updatedBy: cleanPois.updatedBy,
    updatedAt: cleanPois.updatedAt,
  }));

  const primaryBytes = estimateJsonByteSize({
    citySlug: cleanPois.citySlug,
    cityName: cleanPois.cityName,
    resolution: H3_BASE_RESOLUTION,
    pois: primaryChunk,
    updatedBy: cleanPois.updatedBy,
    updatedAt: cleanPois.updatedAt,
  });
  const overflowBytes = overflowShardDocs.reduce((sum, s) => sum + estimateJsonByteSize(s), 0);
  const totalBytes = Math.min(50_000_000, primaryBytes + overflowBytes);

  const primaryPoisDoc: CityH3PoisDoc = {
    citySlug: cleanPois.citySlug,
    cityName: cleanPois.cityName,
    resolution: H3_BASE_RESOLUTION,
    pois: primaryChunk,
    shardCount: overflowShardDocs.length,
    totalCount: persistedAllPois.length,
    transportCount,
    poiCount,
    totalBytes,
    updatedBy: cleanPois.updatedBy,
    updatedAt: cleanPois.updatedAt,
  };

  // Split Seismic Risk items into Firestore-safe chunks
  const seismicChunks = splitSeismicItemsIntoShards(cleanSeismic.items);
  const primarySeismicChunk = seismicChunks[0] || [];
  const overflowSeismicChunks = seismicChunks.slice(1);
  const persistedAllSeismic = seismicChunks.flat();

  const overflowSeismicShardDocs: CityH3SeismicRiskShardDoc[] = overflowSeismicChunks.map(
    (chunk, idx) => ({
      citySlug: cleanSeismic.citySlug,
      shardIndex: idx,
      resolution: H3_BASE_RESOLUTION,
      items: chunk,
      updatedBy: cleanSeismic.updatedBy,
      updatedAt: cleanSeismic.updatedAt,
    })
  );

  const primarySeismicBytes = estimateJsonByteSize({
    citySlug: cleanSeismic.citySlug,
    cityName: cleanSeismic.cityName,
    resolution: H3_BASE_RESOLUTION,
    items: primarySeismicChunk,
    updatedBy: cleanSeismic.updatedBy,
    updatedAt: cleanSeismic.updatedAt,
  });
  const overflowSeismicBytes = overflowSeismicShardDocs.reduce(
    (sum, s) => sum + estimateJsonByteSize(s),
    0
  );
  const totalSeismicBytes = Math.min(50_000_000, primarySeismicBytes + overflowSeismicBytes);

  const primarySeismicDoc: CityH3SeismicRiskDoc = {
    citySlug: cleanSeismic.citySlug,
    cityName: cleanSeismic.cityName,
    resolution: H3_BASE_RESOLUTION,
    items: primarySeismicChunk,
    shardCount: overflowSeismicShardDocs.length,
    totalCount: persistedAllSeismic.length,
    totalBytes: totalSeismicBytes,
    ...(cleanSeismic.lastSourceUrl ? { lastSourceUrl: cleanSeismic.lastSourceUrl } : {}),
    ...(cleanSeismic.lastImportMethod ? { lastImportMethod: cleanSeismic.lastImportMethod } : {}),
    ...(cleanSeismic.lastImportSummary
      ? { lastImportSummary: cleanSeismic.lastImportSummary }
      : {}),
    updatedBy: cleanSeismic.updatedBy,
    updatedAt: cleanSeismic.updatedAt,
  };

  const prevShardCount = Math.max(
    Math.floor(Number(bundle.pois?.shardCount || 0)),
    Math.floor(Number(memoryCache.get(cleanPois.citySlug)?.bundle?.pois?.shardCount || 0))
  );
  const prevSeismicShardCount = Math.max(
    Math.floor(Number(bundle.seismicRisk?.shardCount || 0)),
    Math.floor(Number(memoryCache.get(cleanSeismic.citySlug)?.bundle?.seismicRisk?.shardCount || 0))
  );

  const writes: Array<Promise<void>> = [
    setDoc(doc(db, GEO_H3_CITIES_COLLECTION, cleanGrid.citySlug), cleanGrid),
    setDoc(doc(db, GEO_H3_CITY_POIS_COLLECTION, cleanPois.citySlug), primaryPoisDoc),
    ...overflowShardDocs.map((shardDoc) =>
      setDoc(
        doc(
          db,
          GEO_H3_CITY_POIS_COLLECTION,
          cleanPois.citySlug,
          "shards",
          String(shardDoc.shardIndex)
        ),
        shardDoc
      )
    ),
  ];

  // Persist seismic risk doc if it has items, metadata, or previously existed in cache/bundle
  const shouldPersistSeismic =
    persistedAllSeismic.length > 0 ||
    Boolean(cleanSeismic.lastSourceUrl) ||
    Boolean(cleanSeismic.lastImportSummary) ||
    prevSeismicShardCount > 0 ||
    Boolean(memoryCache.get(cleanSeismic.citySlug)?.bundle?.seismicRisk?.totalCount);

  if (shouldPersistSeismic) {
    writes.push(
      setDoc(doc(db, GEO_H3_SEISMIC_RISK_COLLECTION, cleanSeismic.citySlug), primarySeismicDoc),
      ...overflowSeismicShardDocs.map((shardDoc) =>
        setDoc(
          doc(
            db,
            GEO_H3_SEISMIC_RISK_COLLECTION,
            cleanSeismic.citySlug,
            "shards",
            String(shardDoc.shardIndex)
          ),
          shardDoc
        )
      )
    );
  }

  // Clean up any excess stale shards if the city shrunk below previous shardCount
  for (let staleIdx = overflowShardDocs.length; staleIdx < prevShardCount; staleIdx++) {
    writes.push(
      deleteDoc(
        doc(db, GEO_H3_CITY_POIS_COLLECTION, cleanPois.citySlug, "shards", String(staleIdx))
      ).catch(() => {})
    );
  }
  for (
    let staleIdx = overflowSeismicShardDocs.length;
    staleIdx < prevSeismicShardCount;
    staleIdx++
  ) {
    writes.push(
      deleteDoc(
        doc(db, GEO_H3_SEISMIC_RISK_COLLECTION, cleanSeismic.citySlug, "shards", String(staleIdx))
      ).catch(() => {})
    );
  }

  // Persist extra administrative layers that contain definitions or cells
  for (const lt of EXTRA_ADMIN_LAYER_TYPES) {
    const layerDoc = cleanAdminLayers[lt];
    if (layerDoc.zones.length > 0 || Object.keys(layerDoc.cellZones).length > 0) {
      writes.push(
        setDoc(
          doc(db, GEO_H3_ADMIN_LAYERS_COLLECTION, buildAdminLayerDocId(cleanGrid.citySlug, lt)),
          layerDoc
        )
      );
    }
  }

  await Promise.all(writes);
  recordClientFirestoreOps({ writes: writes.length });

  const saved: CityH3Bundle = {
    grid: cleanGrid,
    adminLayers: cleanAdminLayers,
    pois: {
      ...cleanPois,
      pois: persistedAllPois,
      shardCount: overflowShardDocs.length,
      totalCount: persistedAllPois.length,
      transportCount,
      poiCount,
      totalBytes,
    },
    seismicRisk: {
      ...cleanSeismic,
      items: persistedAllSeismic,
      shardCount: overflowSeismicShardDocs.length,
      totalCount: persistedAllSeismic.length,
      totalBytes: totalSeismicBytes,
    },
  };
  writeLocalCache(cleanGrid.citySlug, {
    bundle: saved,
    existsInDb: true,
    fetchedAt: Date.now(),
  });
  return saved;
}

/** Creates and persists a new city document so it immediately appears as a card. */
export async function createCityH3Entry(cityName: string): Promise<CityH3Bundle> {
  const canonicalCity = matchRomanianCity(cityName) || cityName.trim();
  const actorEmail = auth.currentUser?.email || auth.currentUser?.uid || "super_admin";
  const emptyBundle = createEmptyCityH3Bundle(canonicalCity, actorEmail);
  return saveCityH3Bundle(emptyBundle);
}

/**
 * Lists all configured cities for the Super Admin City Cards screen,
 * aggregating exact counts for Administrativ, Transport, Puncte de interes,
 * and serialized data size (bytes -> KB / MB).
 */
export async function listConfiguredH3Cities(): Promise<ConfiguredH3CitySummary[]> {
  if (!auth.currentUser) return [];
  try {
    const [citiesSnap, poisSnap, adminLayersSnap, seismicSnap] = await Promise.all([
      getDocs(query(collection(db, GEO_H3_CITIES_COLLECTION), limit(60))),
      getDocs(query(collection(db, GEO_H3_CITY_POIS_COLLECTION), limit(60))).catch(() => null),
      getDocs(query(collection(db, GEO_H3_ADMIN_LAYERS_COLLECTION), limit(180))).catch(() => null),
      getDocs(query(collection(db, GEO_H3_SEISMIC_RISK_COLLECTION), limit(60))).catch(() => null),
    ]);

    const readCount =
      Math.max(1, citiesSnap.size) +
      (poisSnap ? Math.max(1, poisSnap.size) : 0) +
      (adminLayersSnap ? Math.max(1, adminLayersSnap.size) : 0) +
      (seismicSnap ? Math.max(1, seismicSnap.size) : 0);
    recordClientFirestoreOps({ reads: readCount });

    const poisByCity = new Map<
      string,
      { transportCount: number; poiCount: number; bytes: number; updatedAt: string }
    >();
    if (poisSnap) {
      for (const d of poisSnap.docs) {
        const data = d.data() as Partial<CityH3PoisDoc>;
        const hasShardedTotals =
          typeof data.transportCount === "number" && typeof data.poiCount === "number";
        let transportCount = 0;
        let poiCount = 0;
        if (hasShardedTotals) {
          transportCount = data.transportCount || 0;
          poiCount = data.poiCount || 0;
        } else {
          const list = Array.isArray(data.pois) ? data.pois : [];
          for (const item of list) {
            if (item?.kind === "transport") transportCount++;
            else poiCount++;
          }
        }
        poisByCity.set(d.id, {
          transportCount,
          poiCount,
          bytes: typeof data.totalBytes === "number" ? data.totalBytes : estimateJsonByteSize(data),
          updatedAt: data.updatedAt || "",
        });
      }
    }

    const seismicByCity = new Map<
      string,
      { count: number; heightCount: number; bytes: number; updatedAt: string }
    >();
    if (seismicSnap) {
      for (const d of seismicSnap.docs) {
        const data = d.data() as Partial<CityH3SeismicRiskDoc>;
        const itemsList = Array.isArray(data.items) ? data.items : [];
        const count =
          typeof data.totalCount === "number"
            ? data.totalCount
            : itemsList.length;
        const primaryHeightCount = itemsList.filter((it) => Boolean(it?.heightRegime)).length;
        const heightCount =
          typeof data.totalCount === "number" && itemsList.length > 0 && data.totalCount > itemsList.length
            ? Math.round((primaryHeightCount / itemsList.length) * data.totalCount)
            : primaryHeightCount;
        seismicByCity.set(d.id, {
          count,
          heightCount,
          bytes: typeof data.totalBytes === "number" ? data.totalBytes : estimateJsonByteSize(data),
          updatedAt: data.updatedAt || "",
        });
      }
    }

    const extraAdminByCity = new Map<
      string,
      { extraZones: number; extraCells: number; bytes: number; updatedAt: string }
    >();
    if (adminLayersSnap) {
      for (const d of adminLayersSnap.docs) {
        const data = d.data() as Partial<CityH3AdminLayerDoc>;
        const slug = data.citySlug || d.id.split("__")[0];
        if (!slug) continue;
        const prev = extraAdminByCity.get(slug) || {
          extraZones: 0,
          extraCells: 0,
          bytes: 0,
          updatedAt: "",
        };
        const zLen = Array.isArray(data.zones) ? data.zones.length : 0;
        const cLen = data.cellZones ? Object.keys(data.cellZones).length : 0;
        extraAdminByCity.set(slug, {
          extraZones: prev.extraZones + zLen,
          extraCells: prev.extraCells + cLen,
          bytes: prev.bytes + estimateJsonByteSize(data),
          updatedAt:
            (data.updatedAt || "") > prev.updatedAt ? data.updatedAt || "" : prev.updatedAt,
        });
      }
    }

    const summaries: ConfiguredH3CitySummary[] = citiesSnap.docs.map((d) => {
      const data = d.data() as Partial<CityH3GridDoc>;
      const cartierZonesCount = Array.isArray(data.zones) ? data.zones.length : 0;
      const cartierCellsCount = data.cellZones ? Object.keys(data.cellZones).length : 0;
      const gridBytes = estimateJsonByteSize(data);

      const extraAdmin = extraAdminByCity.get(d.id);
      const poisInfo = poisByCity.get(d.id);
      const seismicInfo = seismicByCity.get(d.id);

      const adminCount = cartierZonesCount + (extraAdmin?.extraZones || 0);
      const transportCount = poisInfo?.transportCount || 0;
      const poiCount = poisInfo?.poiCount || 0;
      const seismicRiskCount = seismicInfo?.count || 0;
      const heightRegimeCount = seismicInfo?.heightCount || 0;
      const dataSizeBytes =
        gridBytes +
        (extraAdmin?.bytes || 0) +
        (poisInfo?.bytes || 0) +
        (seismicInfo?.bytes || 0);

      const latestUpdatedAt = [
        data.updatedAt || "",
        extraAdmin?.updatedAt || "",
        poisInfo?.updatedAt || "",
        seismicInfo?.updatedAt || "",
      ]
        .filter(Boolean)
        .sort()
        .pop() || "";

      return {
        cityId: formatGeoCityId(d.id),
        citySlug: d.id,
        cityName: data.cityName || d.id,
        adminCount,
        transportCount,
        poiCount,
        seismicRiskCount,
        heightRegimeCount,
        zoneCount: cartierZonesCount,
        cellCount: cartierCellsCount + (extraAdmin?.extraCells || 0),
        dataSizeBytes,
        updatedAt: latestUpdatedAt,
      };
    });

    // Sort București first, then by total elements descending, then alphabetically
    summaries.sort((a, b) => {
      if (a.citySlug === "bucuresti" && b.citySlug !== "bucuresti") return -1;
      if (b.citySlug === "bucuresti" && a.citySlug !== "bucuresti") return 1;
      const totalA = a.adminCount + a.transportCount + a.poiCount + (a.seismicRiskCount || 0);
      const totalB = b.adminCount + b.transportCount + b.poiCount + (b.seismicRiskCount || 0);
      if (totalB !== totalA) return totalB - totalA;
      return a.cityName.localeCompare(b.cityName, "ro");
    });

    return summaries;
  } catch (err) {
    console.warn("[GeoH3Store] Failed to list configured H3 cities:", err);
    return [];
  }
}

/**
 * Resolves a property pin `(lat, lng)` against the Super Admin H3 Res 10 city grid.
 * Returns `null` if no H3 grid has been configured for the city yet.
 */
export async function resolveH3PinForCoords(
  lat: number,
  lng: number,
  cityHint?: string | null
): Promise<H3PinResolutionResult | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !auth.currentUser) return null;
  const candidateCity = matchRomanianCity(cityHint) || "București";
  const { bundle, existsInDb } = await loadCityH3Bundle(candidateCity);
  if (!existsInDb) return null;
  const hasAnyGridData =
    Object.keys(bundle.grid.cellZones).length > 0 ||
    Object.keys(bundle.grid.cellFeatures).length > 0 ||
    bundle.pois.pois.length > 0;
  if (!hasAnyGridData) return null;
  return resolveH3PinContext(lat, lng, bundle.grid, bundle.pois);
}
