import { ROMANIAN_CITIES } from "../data/geoRegions";
import { getCityGeoProfile } from "../data/geoCityProfiles";
import { ZONA_OPTIONS } from "../constants";
import { SECTOR_OPTIONS } from "../core/crm/cfg_property-criteria";
import { buildMapsAuthHeaders } from "./propertyFormHelpers";
import type { H3PinResolutionResult } from "../core/geo/typ_h3-grid";
import { importWithRetry } from "./lazyWithRetry";

export interface OsmGeocodeResult {
  label: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  city: string;
  sector: string;
  strada: string;
  numar: string;
  bloc?: string;
  scara?: string;
  zona: string;
}

export interface OsmResolvedLocation {
  lat: number;
  lng: number;
  city?: string;
  sector?: string;
  strada?: string;
  numar?: string;
  bloc?: string;
  scara?: string;
  zona?: string;
  formattedAddress?: string;
  h3Resolution?: H3PinResolutionResult;
}

const stripDiacritics = (value: string): string =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

export function matchRomanianCityOption(rawCity?: string | null): string {
  const cleaned = String(rawCity || "").trim();
  if (!cleaned) return "";
  const target = stripDiacritics(cleaned);
  if (target === "bucharest" || target === "bucuresti" || target.includes("bucuresti")) {
    return "București";
  }
  const exact = ROMANIAN_CITIES.find((c) => stripDiacritics(c) === target);
  if (exact) return exact;
  const partial = ROMANIAN_CITIES.find(
    (c) => target.includes(stripDiacritics(c)) || stripDiacritics(c).includes(target)
  );
  return partial || cleaned;
}

export function matchSectorOption(rawSector?: string | null, city?: string): string {
  const cleaned = String(rawSector || "").trim();
  if (!cleaned) return "";
  const match = cleaned.match(/sector(?:ul)?\s*([1-6])\b/i);
  if (match) {
    const canonical = `Sector ${match[1]}`;
    return SECTOR_OPTIONS.includes(canonical) ? canonical : canonical;
  }
  if (!city || stripDiacritics(city) === "bucuresti") {
    const exact = SECTOR_OPTIONS.find((s) => stripDiacritics(s) === stripDiacritics(cleaned));
    if (exact) return exact;
  }
  return cleaned;
}

export function matchZoneOption(rawZone?: string | null, city?: string): string {
  const cleaned = String(rawZone || "").trim();
  if (!cleaned) return "";
  const target = stripDiacritics(cleaned);
  const cityProfile = city ? getCityGeoProfile(city) : null;
  const zonePool = cityProfile?.zones && cityProfile.zones.length > 0 ? cityProfile.zones : ZONA_OPTIONS;

  const exact = zonePool.find((z) => stripDiacritics(z) === target);
  if (exact) return exact;

  const partial = zonePool.find(
    (z) =>
      target.length >= 4 &&
      (stripDiacritics(z).includes(target) || target.includes(stripDiacritics(z)))
  );
  return partial || cleaned;
}

export function normalizeOsmAddressToCrm(raw: {
  lat: number;
  lng: number;
  city?: string;
  sector?: string;
  strada?: string;
  numar?: string;
  bloc?: string;
  scara?: string;
  zona?: string;
  formattedAddress?: string;
}): OsmResolvedLocation {
  const city = matchRomanianCityOption(raw.city);
  const sector = matchSectorOption(raw.sector, city);
  const zona = matchZoneOption(raw.zona, city);
  const strada = String(raw.strada || "").trim();
  const numar = String(raw.numar || "").trim();
  const bloc = String(raw.bloc || "").trim();
  const scara = String(raw.scara || "").trim();

  return {
    lat: Number(raw.lat.toFixed(6)),
    lng: Number(raw.lng.toFixed(6)),
    ...(city ? { city } : {}),
    ...(sector ? { sector } : {}),
    ...(strada ? { strada } : {}),
    ...(numar ? { numar } : {}),
    ...(bloc ? { bloc } : {}),
    ...(scara ? { scara } : {}),
    ...(zona ? { zona } : {}),
    ...(raw.formattedAddress ? { formattedAddress: raw.formattedAddress } : {}),
  };
}

export async function searchOsmAddresses(
  query: string,
  cityHint?: string,
  signal?: AbortSignal
): Promise<OsmGeocodeResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2 || signal?.aborted) return [];
  try {
    const headers = await buildMapsAuthHeaders();
    if (signal?.aborted) return [];
    const params = new URLSearchParams({ q: trimmed });
    if (cityHint && cityHint.trim()) {
      params.set("city", cityHint.trim());
    }
    const res = await fetch(`/api/maps/search?${params.toString()}`, { headers, signal });
    if (signal?.aborted || !res.ok) return [];
    const payload = await res.json();
    const list = payload?.data?.results;
    return Array.isArray(list) ? list : [];
  } catch (err: any) {
    if (signal?.aborted || err?.name === "AbortError") return [];
    throw err;
  }
}

export async function geocodeOsmAddress(
  address: string,
  signal?: AbortSignal
): Promise<OsmResolvedLocation | null> {
  const trimmed = address.trim();
  if (!trimmed || signal?.aborted) return null;
  try {
    const headers = await buildMapsAuthHeaders();
    if (signal?.aborted) return null;
    const res = await fetch(`/api/maps/geocode?address=${encodeURIComponent(trimmed)}`, {
      headers,
      signal,
    });
    if (signal?.aborted || !res.ok) return null;
    const payload = await res.json();
    const data = payload?.data;
    const loc = data?.location;
    if (!data?.found || !loc || typeof loc.lat !== "number" || typeof loc.lng !== "number") {
      return null;
    }
    return normalizeOsmAddressToCrm({
      lat: loc.lat,
      lng: loc.lng,
      city: data.city,
      sector: data.sector,
      strada: data.strada,
      numar: data.numar,
      bloc: data.bloc,
      scara: data.scara,
      zona: data.zona,
      formattedAddress: data.formattedAddress,
    });
  } catch (err: any) {
    if (signal?.aborted || err?.name === "AbortError") return null;
    throw err;
  }
}

export interface PropertyMapResolveInput {
  id: string;
  city?: string;
  sector?: string;
  zone?: string;
  street?: string;
  number?: string;
  bloc?: string;
}

export interface PropertyMapResolveResult {
  id: string;
  lat: number;
  lng: number;
  precision: "exact" | "interpolated" | "street" | "zone" | "city";
  label?: string;
}

export async function resolvePropertiesMapBatch(
  items: ReadonlyArray<PropertyMapResolveInput>,
  signal?: AbortSignal
): Promise<PropertyMapResolveResult[] | null> {
  if (!items.length || signal?.aborted) return [];
  try {
    const headers = await buildMapsAuthHeaders();
    if (signal?.aborted) return null;
    const res = await fetch("/api/maps/resolve-properties", {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ items }),
      signal,
    });
    if (signal?.aborted || !res.ok) return null;
    const payload = await res.json();
    const list = payload?.data?.resolved;
    return Array.isArray(list) ? list : [];
  } catch (err: any) {
    if (signal?.aborted || err?.name === "AbortError") return null;
    return null;
  }
}

/**
 * Enriches an OSM-resolved pin with the Super Admin Unified H3 Res 10 city grid
 * (authoritative Neighborhood, Sector, Micro-zones, Water/Barrier warning, Priveliște,
 * and barrier-aware nearby Cartier + Transport). Lazy-loads `h3-js` on demand.
 */
export async function enrichLocationWithH3(
  loc: OsmResolvedLocation
): Promise<OsmResolvedLocation> {
  if (!Number.isFinite(loc.lat) || !Number.isFinite(loc.lng)) return loc;
  try {
    const { resolveH3PinForCoords } = await importWithRetry(
      () => import("../core/geo/svc_geo-grid-store"),
      { reloadOnStale: false }
    );
    const h3Res = await resolveH3PinForCoords(loc.lat, loc.lng, loc.city);
    if (!h3Res) return loc;
    return {
      ...loc,
      ...(h3Res.zoneName ? { zona: h3Res.zoneName } : {}),
      ...(h3Res.sector ? { sector: matchSectorOption(h3Res.sector, loc.city || h3Res.cityName) } : {}),
      h3Resolution: h3Res,
    };
  } catch {
    return loc;
  }
}

export async function reverseGeocodeOsmCoords(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<OsmResolvedLocation | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || signal?.aborted) return null;
  try {
    const headers = await buildMapsAuthHeaders();
    if (signal?.aborted) return null;
    const res = await fetch(
      `/api/maps/reverse-geocode?lat=${encodeURIComponent(lat.toFixed(6))}&lng=${encodeURIComponent(lng.toFixed(6))}`,
      { headers, signal }
    );
    if (signal?.aborted || !res.ok) return null;
    const payload = await res.json();
    const data = payload?.data;
    const normalized = normalizeOsmAddressToCrm({
      lat,
      lng,
      city: data?.city,
      sector: data?.sector,
      strada: data?.strada,
      numar: data?.numar,
      bloc: data?.bloc,
      scara: data?.scara,
      zona: data?.zona,
      formattedAddress: data?.formattedAddress,
    });
    const baseResult: OsmResolvedLocation = {
      ...normalized,
      strada: normalized.strada ?? "",
      numar: normalized.numar ?? "",
      bloc: normalized.bloc ?? "",
      scara: normalized.scara ?? "",
    };
    if (signal?.aborted) return baseResult;
    return await enrichLocationWithH3(baseResult);
  } catch (err: any) {
    if (signal?.aborted || err?.name === "AbortError") return null;
    throw err;
  }
}

export function buildOsmExternalMapUrl(params: {
  lat?: number | string | null;
  lng?: number | string | null;
  address?: string | null;
}): string {
  const latNum = params.lat !== undefined && params.lat !== null && params.lat !== "" ? Number(params.lat) : NaN;
  const lngNum = params.lng !== undefined && params.lng !== null && params.lng !== "" ? Number(params.lng) : NaN;
  if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
    const latStr = latNum.toFixed(6);
    const lngStr = lngNum.toFixed(6);
    return `https://www.openstreetmap.org/?mlat=${latStr}&mlon=${lngStr}#map=17/${latStr}/${lngStr}`;
  }
  const addr = String(params.address || "").trim();
  if (addr) {
    return `https://www.openstreetmap.org/search?query=${encodeURIComponent(addr)}`;
  }
  return "https://www.openstreetmap.org/#map=12/44.4268/26.1025";
}

export function parseCoordValue(raw?: string | number | null): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}
