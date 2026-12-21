import type { Request, Response } from "express";
import { cellToLatLng, latLngToCell, polygonToCells } from "h3-js";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import {
  cityNameToSlug,
  H3_BASE_RESOLUTION,
  type GeoCartierCategory,
  type GeoCellFeatureTag,
  type GeoPoiItem,
  type GeoTransportCategory,
} from "../../src/core/geo/typ_h3-grid";

const OVERPASS_ENDPOINTS = [
  "https://overpass.openstreetmap.fr/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://lz4.overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

const MAX_LAT_SPAN = 0.25;
const MAX_LNG_SPAN = 0.38;
const MAX_ENV_CELLS_PER_IMPORT = 8000;
const MAX_POIS_PER_IMPORT = 4000;
const CITY_BOUNDARY_TTL_MS = 24 * 60 * 60 * 1000;
const VALID_CITY_ADDRESS_TYPES = new Set(["city", "town", "municipality", "village", "suburb"]);

interface GeoJsonPolygonGeometry {
  type: "Polygon" | "MultiPolygon";
  coordinates: any;
}

interface ResolvedCityAdminBoundary {
  citySlug: string;
  displayName: string;
  osmRelationId: number;
  overpassAreaId: number;
  geojson: GeoJsonPolygonGeometry;
  cachedAt: number;
}

interface OverpassRelationMember {
  type: "node" | "way" | "relation";
  ref: number;
  role?: string;
  geometry?: Array<{ lat: number; lon: number }>;
}

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  bounds?: { minlat: number; minlon: number; maxlat: number; maxlon: number };
  geometry?: Array<{ lat: number; lon: number }>;
  members?: OverpassRelationMember[];
  tags?: Record<string, string>;
}

const cityBoundaryCache = new Map<string, ResolvedCityAdminBoundary>();

function normalizeTextKey(val: string): string {
  return String(val || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function pointInRing(lng: number, lat: number, ring: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isPointInGeoJsonPolygon(
  lat: number,
  lng: number,
  geometry: GeoJsonPolygonGeometry
): boolean {
  const polygons: Array<Array<Array<[number, number]>>> =
    geometry.type === "Polygon"
      ? [geometry.coordinates]
      : geometry.type === "MultiPolygon"
        ? geometry.coordinates
        : [];

  for (const poly of polygons) {
    if (!Array.isArray(poly) || poly.length === 0) continue;
    const outerRing = poly[0];
    if (!Array.isArray(outerRing) || !pointInRing(lng, lat, outerRing)) continue;
    let inHole = false;
    for (let h = 1; h < poly.length; h++) {
      if (Array.isArray(poly[h]) && pointInRing(lng, lat, poly[h])) {
        inHole = true;
        break;
      }
    }
    if (!inHole) return true;
  }
  return false;
}

async function resolveCityAdminBoundary(
  cityName: string
): Promise<ResolvedCityAdminBoundary | null> {
  const cleanName = String(cityName || "").trim();
  if (!cleanName) return null;
  const slug = cityNameToSlug(cleanName);
  if (!slug) return null;

  const cached = cityBoundaryCache.get(slug);
  if (cached && Date.now() - cached.cachedAt < CITY_BOUNDARY_TTL_MS) {
    return cached;
  }

  const queries = [
    `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=ro&polygon_geojson=1&polygon_threshold=0.0002&limit=6&city=${encodeURIComponent(cleanName)}`,
    `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=ro&polygon_geojson=1&polygon_threshold=0.0002&limit=6&q=${encodeURIComponent(`${cleanName}, România`)}`,
  ];

  for (const url of queries) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const resp = await fetch(url, {
        headers: {
          "User-Agent": "BrokrCRM/1.0 (+https://brokr.ro)",
          "Accept-Language": "ro,en",
          Accept: "application/json",
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!resp.ok) continue;
      const items = (await resp.json()) as Array<{
        osm_type?: string;
        osm_id?: number;
        addresstype?: string;
        display_name?: string;
        geojson?: GeoJsonPolygonGeometry;
      }>;
      if (!Array.isArray(items)) continue;

      const polyRelations = items.filter(
        (item) =>
          item.osm_type === "relation" &&
          Number.isFinite(Number(item.osm_id)) &&
          (item.geojson?.type === "Polygon" || item.geojson?.type === "MultiPolygon")
      );
      if (polyRelations.length === 0) continue;

      const picked =
        polyRelations.find((item) => VALID_CITY_ADDRESS_TYPES.has(String(item.addresstype || ""))) ||
        polyRelations.find(
          (item) =>
            String(item.addresstype || "") !== "county" &&
            String(item.addresstype || "") !== "state"
        );
      if (!picked || !picked.geojson) continue;

      const osmRelationId = Number(picked.osm_id);
      const resolved: ResolvedCityAdminBoundary = {
        citySlug: slug,
        displayName: String(picked.display_name || cleanName),
        osmRelationId,
        overpassAreaId: 3_600_000_000 + osmRelationId,
        geojson: picked.geojson,
        cachedAt: Date.now(),
      };
      cityBoundaryCache.set(slug, resolved);
      return resolved;
    } catch {
      clearTimeout(timer);
    }
  }

  return null;
}

function sortLinesNatural(lines: Iterable<string>): string[] {
  const seen = new Map<string, string>();
  for (const raw of lines) {
    const clean = String(raw || "").trim();
    if (!clean || clean.length > 20) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) seen.set(key, clean);
  }
  return Array.from(seen.values())
    .sort((a, b) => a.localeCompare(b, "ro", { numeric: true }))
    .slice(0, 24);
}

/**
 * Extracts explicit transit lines from stop tags (intentionally excluding generic `ref`,
 * which on OSM stops/subway_entrances is usually an entrance letter "A"/"B" or internal stop code).
 */
function parseLinesFromStopTags(tags: Record<string, string>): string[] {
  const raw = [
    tags.route_ref,
    tags["route_ref:bus"],
    tags["route_ref:tram"],
    tags["route_ref:trolleybus"],
    tags["route_ref:subway"],
    tags.lines,
    tags.line,
  ]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(";");
  if (!raw) return [];
  const parts = raw
    .split(/[;,|/]+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && p.length <= 20);
  return sortLinesNatural(parts);
}

function parseRouteRefFromRelation(tags: Record<string, string>): string | null {
  const direct = String(tags.ref || "").trim();
  if (direct && direct.length <= 20) return direct;

  // Fallback: extract e.g. "M1" / "M2" from "Magistrala 2 (...)"
  const name = String(tags.name || "").trim();
  const magMatch = name.match(/\bmagistrala\s*(\d+[a-z]?)\b/i);
  if (magMatch) return `M${magMatch[1].toUpperCase()}`;

  const metroMatch = name.match(/\b(M\d+[a-z]?)\b/i);
  if (metroMatch) return metroMatch[1].toUpperCase();

  return null;
}

function mapOsmRouteTypeToCategory(routeType: string): GeoTransportCategory | null {
  const rt = (routeType || "").toLowerCase();
  if (rt === "subway") return "metrou";
  if (rt === "tram") return "tramvaie";
  if (rt === "trolleybus") return "troleibuze";
  if (rt === "bus") return "autobuze";
  if (rt === "train" || rt === "light_rail" || rt === "railway") return "tren";
  return null;
}

function isSubwayEntranceTags(tags: Record<string, string>): boolean {
  return (tags.railway || "").toLowerCase() === "subway_entrance";
}

function isMetroStationCenterTags(tags: Record<string, string>): boolean {
  if (isSubwayEntranceTags(tags)) return false;
  const station = (tags.station || "").toLowerCase();
  const railway = (tags.railway || "").toLowerCase();
  const pt = (tags.public_transport || "").toLowerCase();
  return (
    station === "subway" ||
    (railway === "station" && tags.subway === "yes") ||
    (pt === "station" && tags.subway === "yes")
  );
}

function isMetroInternalStopTags(tags: Record<string, string>): boolean {
  if (isSubwayEntranceTags(tags) || isMetroStationCenterTags(tags)) return false;
  const pt = (tags.public_transport || "").toLowerCase();
  return tags.subway === "yes" && (pt === "stop_position" || pt === "platform" || !pt);
}

/**
 * Computes Romanian 8-wind cardinal direction of an entrance relative to its metro station center.
 * e.g. "nord", "nord-est", "est", "sud-est", "sud", "sud-vest", "vest", "nord-vest".
 */
function getCardinalDirectionRo(
  centerLat: number,
  centerLng: number,
  targetLat: number,
  targetLng: number
): string {
  const dLat = targetLat - centerLat;
  const dLng = (targetLng - centerLng) * Math.cos((centerLat * Math.PI) / 180);
  if (Math.abs(dLat) < 1e-7 && Math.abs(dLng) < 1e-7) return "centru";
  const angleDeg = ((Math.atan2(dLng, dLat) * 180) / Math.PI + 360) % 360;
  if (angleDeg >= 337.5 || angleDeg < 22.5) return "nord";
  if (angleDeg < 67.5) return "nord-est";
  if (angleDeg < 112.5) return "est";
  if (angleDeg < 157.5) return "sud-est";
  if (angleDeg < 202.5) return "sud";
  if (angleDeg < 247.5) return "sud-vest";
  if (angleDeg < 292.5) return "vest";
  return "nord-vest";
}

function classifyEnvironmentTag(tags: Record<string, string>): GeoCellFeatureTag | null {
  const natural = (tags.natural || "").toLowerCase();
  const waterway = (tags.waterway || "").toLowerCase();
  const landuse = (tags.landuse || "").toLowerCase();
  const leisure = (tags.leisure || "").toLowerCase();
  const railway = (tags.railway || "").toLowerCase();
  const aeroway = (tags.aeroway || "").toLowerCase();
  const amenity = (tags.amenity || "").toLowerCase();

  if (
    natural === "water" ||
    natural === "coastline" ||
    waterway === "riverbank" ||
    waterway === "river" ||
    waterway === "canal" ||
    landuse === "reservoir" ||
    landuse === "basin"
  ) {
    return "water";
  }

  if (
    railway === "rail" ||
    aeroway === "aerodrome" ||
    aeroway === "runway" ||
    landuse === "railway" ||
    landuse === "military" ||
    landuse === "cemetery" ||
    amenity === "grave_yard"
  ) {
    return "barrier";
  }

  if (
    leisure === "park" ||
    leisure === "nature_reserve" ||
    landuse === "forest" ||
    natural === "wood"
  ) {
    return "park";
  }

  return null;
}

function classifyNonMetroTransportCategory(
  tags: Record<string, string>
): GeoTransportCategory | null {
  const railway = (tags.railway || "").toLowerCase();
  const highway = (tags.highway || "").toLowerCase();
  const pt = (tags.public_transport || "").toLowerCase();
  const aeroway = (tags.aeroway || "").toLowerCase();

  if (aeroway === "aerodrome" || aeroway === "terminal") {
    return "aeroport";
  }
  if (
    isSubwayEntranceTags(tags) ||
    isMetroStationCenterTags(tags) ||
    isMetroInternalStopTags(tags)
  ) {
    return null;
  }
  if (railway === "station" || railway === "halt" || tags.train === "yes") {
    return "tren";
  }
  if (railway === "tram_stop" || tags.tram === "yes") {
    return "tramvaie";
  }
  if (tags.trolleybus === "yes") {
    return "troleibuze";
  }
  if (highway === "bus_stop" || tags.bus === "yes" || pt === "platform" || pt === "stop_position") {
    return "autobuze";
  }
  return null;
}

function classifyCartierCategory(tags: Record<string, string>): GeoCartierCategory | null {
  const amenity = (tags.amenity || "").toLowerCase();
  const healthcare = (tags.healthcare || "").toLowerCase();
  const building = (tags.building || "").toLowerCase();
  const shop = (tags.shop || "").toLowerCase();
  const leisure = (tags.leisure || "").toLowerCase();
  const natural = (tags.natural || "").toLowerCase();
  const landuse = (tags.landuse || "").toLowerCase();
  const tourism = (tags.tourism || "").toLowerCase();
  const historic = (tags.historic || "").toLowerCase();

  // 1. Lăcașuri de cult (checked before historic/tourism so historic churches & monasteries classify here)
  if (
    amenity === "place_of_worship" ||
    amenity === "monastery" ||
    historic === "monastery" ||
    historic === "church" ||
    ["church", "cathedral", "chapel", "monastery", "mosque", "synagogue"].includes(building)
  ) {
    return "lacasuri_cult";
  }

  // 2. Benzinării (MUST be checked before shop/comert because gas stations often also carry shop=convenience)
  if (amenity === "fuel" || amenity === "charging_station") {
    return "benzinarii";
  }

  // 3. Sănătate (checked before comert so pharmacies with shop tags classify under Sănătate)
  if (
    ["hospital", "clinic", "pharmacy", "doctors", "dentist"].includes(amenity) ||
    ["hospital", "clinic", "centre", "pharmacy", "doctor", "dentist"].includes(healthcare)
  ) {
    return "sanatate";
  }

  // 4. Educație (creșe, grădinițe, școli, licee, facultăți, biblioteci)
  if (["school", "kindergarten", "childcare", "creche", "university", "college", "library"].includes(amenity)) {
    return "educatie";
  }

  // 5. Relaxare (parcuri, grădini, rezervații naturale, lacuri cu nume, păduri)
  const isFountain = amenity === "fountain" || Boolean(tags.fountain);
  const waterSubtype = (tags.water || "").toLowerCase();
  const isUtilityWater =
    Boolean(tags.industrial) ||
    tags.man_made === "wastewater_plant" ||
    ["pond", "basin", "wastewater", "reservoir_covered", "reflecting_pool"].includes(waterSubtype);
  if (
    ["park", "garden", "playground", "nature_reserve"].includes(leisure) ||
    (natural === "water" && !isFountain && !isUtilityWater) ||
    natural === "wood" ||
    landuse === "forest"
  ) {
    return "relaxare";
  }

  // 6. Sport (săli de fitness, baze sportive, piscine, stadioane, patinoare)
  if (
    ["fitness_centre", "sports_centre", "sports_hall", "swimming_pool", "stadium", "ice_rink", "pitch"].includes(leisure) ||
    building === "stadium"
  ) {
    return "sport";
  }

  // 7. Divertisment (teatre, cinematografe, săli de concerte, centre culturale, parcuri acvatice)
  if (
    [
      "cinema",
      "theatre",
      "concert_hall",
      "music_venue",
      "events_venue",
      "arts_centre",
      "restaurant",
      "cafe",
      "nightclub",
    ].includes(amenity) ||
    ["bowling_alley", "water_park"].includes(leisure)
  ) {
    return "divertisment";
  }

  // 8. Comerț (supermarketuri, hypermarketuri, mall-uri, centre comerciale, piețe)
  if (
    ["supermarket", "hypermarket", "mall", "department_store", "wholesale", "convenience", "bakery"].includes(shop) ||
    amenity === "marketplace"
  ) {
    return "comert";
  }

  // 9. Obiective (monumente, muzee, palate, castele, galerii, zoo, atracții)
  if (
    ["attraction", "museum", "viewpoint", "gallery", "zoo"].includes(tourism) ||
    ["monument", "memorial", "castle", "palace", "ruins"].includes(historic)
  ) {
    return "obiective";
  }
  return null;
}

/**
 * Samples well-spaced perimeter anchor points for large polygon POIs (parks, lakes, forests,
 * malls, hospitals, stadiums, university campuses) so Test Pin proximity matches the nearest
 * edge/entrance rather than only a far-away geometric centroid.
 */
function extractPerimeterPoints(
  el: OverpassElement,
  centerLat: number,
  centerLon: number,
  isInsideCity: (lat: number, lng: number) => boolean
): Array<{ lat: number; lng: number }> | undefined {
  if (el.type !== "way" && el.type !== "relation") return undefined;

  const rawPts: Array<{ lat: number; lon: number }> = [];
  if (Array.isArray(el.geometry) && el.geometry.length >= 3) {
    for (const pt of el.geometry) {
      if (Number.isFinite(pt.lat) && Number.isFinite(pt.lon)) rawPts.push(pt);
    }
  } else if (Array.isArray(el.members)) {
    const outerMembers = el.members.filter(
      (m) => Array.isArray(m.geometry) && m.geometry.length >= 2 && (!m.role || m.role === "outer")
    );
    const geomMembers =
      outerMembers.length > 0
        ? outerMembers
        : el.members.filter((m) => Array.isArray(m.geometry) && m.geometry.length >= 2);
    for (const m of geomMembers) {
      for (const pt of m.geometry || []) {
        if (Number.isFinite(pt.lat) && Number.isFinite(pt.lon)) rawPts.push(pt);
      }
    }
  }

  if (rawPts.length >= 3) {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    let northPt = rawPts[0];
    let southPt = rawPts[0];
    let eastPt = rawPts[0];
    let westPt = rawPts[0];

    for (const pt of rawPts) {
      if (pt.lat < minLat) {
        minLat = pt.lat;
        southPt = pt;
      }
      if (pt.lat > maxLat) {
        maxLat = pt.lat;
        northPt = pt;
      }
      if (pt.lon < minLon) {
        minLon = pt.lon;
        westPt = pt;
      }
      if (pt.lon > maxLon) {
        maxLon = pt.lon;
        eastPt = pt;
      }
    }

    const diagMeters = haversineMeters(minLat, minLon, maxLat, maxLon);
    if (diagMeters < 180) return undefined;

    const spacing = Math.max(150, Math.min(320, diagMeters / 10));
    const chosen: Array<{ lat: number; lng: number }> = [];
    const tryAdd = (lat: number, lng: number) => {
      if (chosen.length >= 16) return;
      if (!isInsideCity(lat, lng)) return;
      for (const prev of chosen) {
        if (haversineMeters(prev.lat, prev.lng, lat, lng) < spacing * 0.85) return;
      }
      chosen.push({ lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) });
    };

    // Prioritize cardinal extremes so every side of a large park/lake has an exact edge anchor
    for (const ext of [northPt, southPt, eastPt, westPt]) {
      tryAdd(ext.lat, ext.lon);
    }
    const stride = rawPts.length > 240 ? Math.floor(rawPts.length / 180) : 1;
    for (let i = 0; i < rawPts.length && chosen.length < 16; i += stride) {
      tryAdd(rawPts[i].lat, rawPts[i].lon);
    }

    return chosen.length > 0 ? chosen : undefined;
  }

  // Fallback for large way/relation POIs fetched with `out center bb;` (e.g. malls, hospitals, stadiums)
  const b = el.bounds;
  if (
    b &&
    Number.isFinite(b.minlat) &&
    Number.isFinite(b.maxlat) &&
    Number.isFinite(b.minlon) &&
    Number.isFinite(b.maxlon)
  ) {
    const diagMeters = haversineMeters(b.minlat, b.minlon, b.maxlat, b.maxlon);
    if (diagMeters < 220) return undefined;
    const candidates: Array<{ lat: number; lng: number }> = [
      { lat: b.maxlat, lng: centerLon },
      { lat: b.minlat, lng: centerLon },
      { lat: centerLat, lng: b.maxlon },
      { lat: centerLat, lng: b.minlon },
    ];
    const chosen: Array<{ lat: number; lng: number }> = [];
    for (const c of candidates) {
      if (!isInsideCity(c.lat, c.lng)) continue;
      if (haversineMeters(centerLat, centerLon, c.lat, c.lng) < 90) continue;
      chosen.push({ lat: Number(c.lat.toFixed(5)), lng: Number(c.lng.toFixed(5)) });
    }
    return chosen.length > 0 ? chosen : undefined;
  }

  return undefined;
}

function buildOverpassQuery(
  bboxStr: string,
  includeEnvironment: boolean,
  includePois: boolean,
  includeTransport: boolean,
  overpassAreaId?: number
): string {
  const areaPrefix = overpassAreaId ? `area(${overpassAreaId})->.cityArea;\n` : "";
  const spatialFilter = overpassAreaId ? `(area.cityArea)(${bboxStr})` : `(${bboxStr})`;

  const otherBlocks: string[] = [];
  const relaxAreaBlocks: string[] = [];
  if (includeEnvironment) {
    otherBlocks.push(
      `way["natural"="water"]${spatialFilter};`,
      `way["waterway"~"river|riverbank|canal"]${spatialFilter};`,
      `way["landuse"~"reservoir|forest|railway|military|cemetery"]${spatialFilter};`,
      `way["leisure"~"park|nature_reserve"]${spatialFilter};`,
      `way["natural"="wood"]${spatialFilter};`,
      `way["railway"="rail"]${spatialFilter};`,
      `way["aeroway"~"aerodrome|runway"]${spatialFilter};`
    );
  }

  if (includePois) {
    otherBlocks.push(
      `nwr["amenity"~"school|kindergarten|childcare|creche|university|college|library|hospital|clinic|doctors|pharmacy|fuel|marketplace|cinema|theatre|concert_hall|music_venue|events_venue|arts_centre|place_of_worship|monastery"]${spatialFilter};`,
      `nwr["healthcare"~"hospital|clinic|centre|pharmacy"]${spatialFilter};`,
      `nwr["building"~"church|cathedral|chapel|monastery|mosque|synagogue|stadium"]${spatialFilter};`,
      `nwr["shop"~"supermarket|hypermarket|mall|department_store|wholesale"]${spatialFilter};`,
      `nwr["leisure"~"park|garden|nature_reserve|fitness_centre|sports_centre|sports_hall|swimming_pool|stadium|ice_rink|bowling_alley|water_park"]${spatialFilter};`,
      `nwr["natural"~"water|wood"]["name"]${spatialFilter};`,
      `nwr["landuse"="forest"]["name"]${spatialFilter};`,
      `nwr["tourism"~"museum|attraction|gallery|viewpoint|zoo"]${spatialFilter};`,
      `nwr["historic"~"monument|memorial|castle|palace|monastery|church"]${spatialFilter};`
    );
    if (!includeEnvironment) {
      relaxAreaBlocks.push(
        `way["leisure"~"park|garden|nature_reserve"]["name"]${spatialFilter};`,
        `relation["leisure"~"park|garden|nature_reserve"]["name"]${spatialFilter};`,
        `way["natural"~"water|wood"]["name"]${spatialFilter};`,
        `relation["natural"~"water|wood"]["name"]${spatialFilter};`,
        `way["landuse"="forest"]["name"]${spatialFilter};`,
        `relation["landuse"="forest"]["name"]${spatialFilter};`
      );
    }
  }

  const sections: string[] = [`[out:json][timeout:25];`];
  if (areaPrefix) sections.push(areaPrefix.trim());

  if (otherBlocks.length > 0) {
    sections.push(`(\n${otherBlocks.join("\n")}\n)->.otherData;`);
    if (includeEnvironment) {
      sections.push(".otherData out geom;");
    } else if (relaxAreaBlocks.length > 0) {
      sections.push(`(\n${relaxAreaBlocks.join("\n")}\n)->.relaxAreas;`);
      sections.push("(.otherData; - .relaxAreas;)->.otherPois;");
      sections.push(".otherPois out bb;");
      sections.push(".relaxAreas out geom;");
    } else {
      sections.push(".otherData out bb;");
    }
  }

  if (includeTransport) {
    const transportBlocks = [
      `nwr["station"="subway"]${spatialFilter};`,
      `nwr["railway"~"subway_entrance|tram_stop|station|halt"]${spatialFilter};`,
      `nwr["aeroway"~"aerodrome|terminal"]${spatialFilter};`,
      `node["highway"="bus_stop"]${spatialFilter};`,
      `node["trolleybus"="yes"]${spatialFilter};`,
      `node["tram"="yes"]${spatialFilter};`,
      `nwr["public_transport"~"platform|stop_position"]${spatialFilter};`,
    ];
    sections.push(
      `(\n${transportBlocks.join("\n")}\n)->.transportStops;`,
      `.transportStops out center;`,
      `rel(bn.transportStops)["public_transport"="stop_area"]->.sa1;`,
      `rel(bw.transportStops)["public_transport"="stop_area"]->.sa2;`,
      `(.sa1; .sa2;)->.stopAreas;`,
      `.stopAreas out;`,
      `(.transportStops; node(r.stopAreas); way(r.stopAreas);)->.allTransportMembers;`,
      `rel(bn.allTransportMembers)["type"="route"]["route"~"bus|trolleybus|tram|subway|light_rail|train"]->.r1;`,
      `rel(bw.allTransportMembers)["type"="route"]["route"~"bus|trolleybus|tram|subway|light_rail|train"]->.r2;`,
      `(.r1; .r2;)->.routes;`,
      `.routes out;`
    );
  }

  return sections.join("\n");
}

async function fetchOverpassJson(query: string): Promise<{ elements?: OverpassElement[] }> {
  let lastErr: Error | null = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          Accept: "application/json",
          "User-Agent": "BrokrCRM/1.0 (+https://brokr.ro)",
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!response.ok) {
        lastErr = new Error(`Overpass HTTP ${response.status} (${endpoint})`);
        continue;
      }
      const rawText = await response.text();
      const trimmed = rawText.trim();
      if (!trimmed.startsWith("{")) {
        lastErr = new Error(`Overpass mirror a returnat un răspuns non-JSON (${endpoint}).`);
        continue;
      }
      const parsed = JSON.parse(trimmed) as { elements?: OverpassElement[]; remark?: string };
      if (!Array.isArray(parsed.elements)) {
        lastErr = new Error(parsed.remark || `Răspuns Overpass invalid (${endpoint}).`);
        continue;
      }
      return parsed;
    } catch (err: any) {
      clearTimeout(timer);
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastErr || new Error("Serviciul OpenStreetMap Overpass este indisponibil momentan.");
}

function addCellFeature(
  map: Record<string, GeoCellFeatureTag[]>,
  cellId: string,
  tag: GeoCellFeatureTag
): void {
  const existing = map[cellId];
  if (!existing) {
    map[cellId] = [tag];
    return;
  }
  if (!existing.includes(tag)) {
    existing.push(tag);
  }
}

function addModeLine(
  map: Map<GeoTransportCategory, Set<string>>,
  cat: GeoTransportCategory,
  line: string
): void {
  let set = map.get(cat);
  if (!set) {
    set = new Set<string>();
    map.set(cat, set);
  }
  set.add(line);
}

function mergeModeLines(
  target: Map<GeoTransportCategory, Set<string>>,
  source?: Map<GeoTransportCategory, Set<string>>
): void {
  if (!source) return;
  for (const [cat, lines] of source.entries()) {
    for (const line of lines) {
      addModeLine(target, cat, line);
    }
  }
}

interface MetroStationCenterRef {
  key: string;
  name: string;
  normName: string;
  lat: number;
  lng: number;
  lines: Set<string>;
  stopAreaIds: Set<number>;
}

interface MetroEntranceCandidate {
  el: OverpassElement;
  key: string;
  rawName: string;
  refCode: string;
  isElevator: boolean;
  lat: number;
  lng: number;
  stopAreaIds: number[];
  directLines: Set<string>;
}

interface SurfaceStopCandidate {
  el: OverpassElement;
  key: string;
  name: string;
  normName: string;
  lat: number;
  lng: number;
  isStopPositionOnly: boolean;
  tags: Record<string, string>;
  linesByMode: Map<GeoTransportCategory, Set<string>>;
}

export async function handleOverpassGeoGridImport(req: Request, res: Response): Promise<void> {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const bbox = body.bbox && typeof body.bbox === "object" ? body.bbox : null;
    const south = Number(bbox?.south);
    const west = Number(bbox?.west);
    const north = Number(bbox?.north);
    const east = Number(bbox?.east);

    if (
      !Number.isFinite(south) ||
      !Number.isFinite(west) ||
      !Number.isFinite(north) ||
      !Number.isFinite(east) ||
      south >= north ||
      west >= east
    ) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Bounding box invalid."));
      return;
    }

    const latSpan = north - south;
    const lngSpan = east - west;
    if (latSpan > MAX_LAT_SPAN || lngSpan > MAX_LNG_SPAN) {
      res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Zona vizibilă pe hartă este prea mare pentru importul OSM. Fă zoom mai aproape (nivel cartier / ~5-10 km) și încearcă din nou."
          )
        );
      return;
    }

    const includeEnvironment = body.includeEnvironment !== false;
    const includePois = body.includePois !== false;
    const includeTransport = body.includeTransport !== false;

    if (!includeEnvironment && !includePois && !includeTransport) {
      res
        .status(400)
        .json(createErrorResponse("VALIDATION_ERROR", "Selectează cel puțin un strat pentru import OSM."));
      return;
    }

    const cityName = typeof body.cityName === "string" ? body.cityName.trim() : "";
    const cityBoundary = cityName ? await resolveCityAdminBoundary(cityName) : null;
    if (cityName && !cityBoundary) {
      res
        .status(502)
        .json(
          createErrorResponse(
            "INTERNAL_ERROR",
            `Nu s-a putut determina limita administrativă oficială pentru „${cityName}”. Încearcă din nou.`
          )
        );
      return;
    }

    const isInsideCity = (lat: number, lng: number): boolean => {
      if (!cityBoundary) return true;
      return isPointInGeoJsonPolygon(lat, lng, cityBoundary.geojson);
    };

    const bboxStr = `${south.toFixed(6)},${west.toFixed(6)},${north.toFixed(6)},${east.toFixed(6)}`;
    const query = buildOverpassQuery(
      bboxStr,
      includeEnvironment,
      includePois,
      includeTransport,
      cityBoundary?.overpassAreaId
    );
    const payload = await fetchOverpassJson(query);
    const elements = Array.isArray(payload.elements) ? payload.elements : [];

    // -------------------------------------------------------------------------
    // PASS 1: Index OSM route relations & stop_area relations (for transport lines + metro grouping)
    // -------------------------------------------------------------------------
    const memberRouteLines = new Map<string, Map<GeoTransportCategory, Set<string>>>();
    const stopAreaMembers = new Map<number, { name: string; memberKeys: string[] }>();
    const memberToStopAreas = new Map<string, number[]>();

    if (includeTransport) {
      for (const el of elements) {
        if (el.type !== "relation" || !el.tags || !Array.isArray(el.members)) continue;

        if (el.tags.type === "route") {
          const cat = mapOsmRouteTypeToCategory(el.tags.route || "");
          const lineRef = parseRouteRefFromRelation(el.tags);
          if (!cat || !lineRef) continue;
          for (const m of el.members) {
            if (m.type !== "node" && m.type !== "way") continue;
            const role = (m.role || "").toLowerCase();
            // Skip plain street way segments in bus/tram routes — only attach to stops/platforms/stations
            if (m.type === "way" && !role.includes("platform") && !role.includes("stop")) continue;
            const mKey = `${m.type}/${m.ref}`;
            let modeMap = memberRouteLines.get(mKey);
            if (!modeMap) {
              modeMap = new Map<GeoTransportCategory, Set<string>>();
              memberRouteLines.set(mKey, modeMap);
            }
            addModeLine(modeMap, cat, lineRef);
          }
          continue;
        }

        if (el.tags.public_transport === "stop_area") {
          const saName = String(el.tags.name || el.tags["name:ro"] || "").trim();
          const mKeys: string[] = [];
          for (const m of el.members) {
            if (m.type !== "node" && m.type !== "way") continue;
            const mKey = `${m.type}/${m.ref}`;
            mKeys.push(mKey);
            const list = memberToStopAreas.get(mKey) || [];
            list.push(el.id);
            memberToStopAreas.set(mKey, list);
          }
          stopAreaMembers.set(el.id, { name: saName, memberKeys: mKeys });
        }
      }
    }

    // Aggregate all route lines per stop_area so entrances & platforms inherit stop_position routes
    const stopAreaLines = new Map<number, Map<GeoTransportCategory, Set<string>>>();
    for (const [saId, sa] of stopAreaMembers.entries()) {
      const agg = new Map<GeoTransportCategory, Set<string>>();
      for (const mKey of sa.memberKeys) {
        mergeModeLines(agg, memberRouteLines.get(mKey));
      }
      if (agg.size > 0) {
        stopAreaLines.set(saId, agg);
      }
    }

    // -------------------------------------------------------------------------
    // PASS 2: Extract Environment cells, Cartier POIs, and collect Transport candidates
    // -------------------------------------------------------------------------
    const cellFeatures: Record<string, GeoCellFeatureTag[]> = {};
    let envCellCount = 0;

    const pois: GeoPoiItem[] = [];
    const poiByDedupeKey = new Map<string, GeoPoiItem>();

    const metroStations: MetroStationCenterRef[] = [];
    const metroStationsByStopArea = new Map<number, MetroStationCenterRef[]>();
    const metroEntrances: MetroEntranceCandidate[] = [];
    const surfaceStops: SurfaceStopCandidate[] = [];

    for (const el of elements) {
      const tags = el.tags;
      if (!tags || typeof tags !== "object") continue;

      // Skip pure route / stop_area relations in element scan
      if (
        el.type === "relation" &&
        (tags.type === "route" || tags.public_transport === "stop_area")
      ) {
        continue;
      }

      // 1. Environment H3 Res 10 cell classification (strictly clipped to city boundary)
      if (includeEnvironment && envCellCount < MAX_ENV_CELLS_PER_IMPORT) {
        const envTag = classifyEnvironmentTag(tags);
        if (envTag) {
          const geom = Array.isArray(el.geometry) ? el.geometry : [];
          if (geom.length >= 3) {
            const first = geom[0];
            const last = geom[geom.length - 1];
            const isClosed =
              Math.abs(first.lat - last.lat) < 0.0002 && Math.abs(first.lon - last.lon) < 0.0002;

            const step = geom.length > 120 ? Math.ceil(geom.length / 120) : 1;
            for (let i = 0; i < geom.length; i += step) {
              const pt = geom[i];
              if (!Number.isFinite(pt.lat) || !Number.isFinite(pt.lon)) continue;
              if (!isInsideCity(pt.lat, pt.lon)) continue;
              const cellId = latLngToCell(pt.lat, pt.lon, H3_BASE_RESOLUTION);
              if (!cellFeatures[cellId]) envCellCount++;
              addCellFeature(cellFeatures, cellId, envTag);
              if (envCellCount >= MAX_ENV_CELLS_PER_IMPORT) break;
            }

            if (isClosed && geom.length >= 4 && envCellCount < MAX_ENV_CELLS_PER_IMPORT) {
              try {
                const ring = geom.map((pt) => [pt.lat, pt.lon] as [number, number]);
                const filled = polygonToCells([ring], H3_BASE_RESOLUTION, false);
                for (const cellId of filled) {
                  if (cityBoundary) {
                    const [cLat, cLng] = cellToLatLng(cellId);
                    if (!isInsideCity(cLat, cLng)) continue;
                  }
                  if (!cellFeatures[cellId]) envCellCount++;
                  addCellFeature(cellFeatures, cellId, envTag);
                  if (envCellCount >= MAX_ENV_CELLS_PER_IMPORT) break;
                }
              } catch {
                // Boundary vertices already captured above
              }
            }
          } else {
            const ptLat =
              el.lat ??
              el.center?.lat ??
              (el.bounds ? (el.bounds.minlat + el.bounds.maxlat) / 2 : undefined);
            const ptLon =
              el.lon ??
              el.center?.lon ??
              (el.bounds ? (el.bounds.minlon + el.bounds.maxlon) / 2 : undefined);
            if (Number.isFinite(ptLat) && Number.isFinite(ptLon) && isInsideCity(ptLat!, ptLon!)) {
              const cellId = latLngToCell(ptLat!, ptLon!, H3_BASE_RESOLUTION);
              if (!cellFeatures[cellId]) envCellCount++;
              addCellFeature(cellFeatures, cellId, envTag);
            }
          }
        }
      }

      const lat =
        el.lat ??
        el.center?.lat ??
        (el.bounds ? (el.bounds.minlat + el.bounds.maxlat) / 2 : undefined);
      const lon =
        el.lon ??
        el.center?.lon ??
        (el.bounds ? (el.bounds.minlon + el.bounds.maxlon) / 2 : undefined);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      // For nodes enforce exact viewport bbox; for ways/relations (large parks, lakes, malls, hospitals)
      // Overpass already intersected them with (area.cityArea)(bbox), so keep them as long as inside city limits
      if (
        el.type === "node" &&
        (lat! < south || lat! > north || lon! < west || lon! > east)
      ) {
        continue;
      }
      if (!isInsideCity(lat!, lon!)) continue;

      const elKey = `${el.type}/${el.id}`;
      const rawName = String(
        tags.name || tags["name:ro"] || tags.brand || tags.operator || ""
      ).trim();

      // 2A. Transport collection (Metro handled exclusively via entrances; Surface via route lines)
      if (includeTransport) {
        if (isMetroStationCenterTags(tags)) {
          const saIds = memberToStopAreas.get(elKey) || [];
          const stationLines = new Set<string>();
          for (const l of parseLinesFromStopTags(tags)) stationLines.add(l);
          const directMetro = memberRouteLines.get(elKey)?.get("metrou");
          if (directMetro) for (const l of directMetro) stationLines.add(l);
          for (const saId of saIds) {
            const saMetro = stopAreaLines.get(saId)?.get("metrou");
            if (saMetro) for (const l of saMetro) stationLines.add(l);
          }
          const stName =
            rawName ||
            saIds.map((id) => stopAreaMembers.get(id)?.name || "").find(Boolean) ||
            "Metrou";
          const stationRef: MetroStationCenterRef = {
            key: elKey,
            name: stName,
            normName: normalizeTextKey(stName),
            lat: lat!,
            lng: lon!,
            lines: stationLines,
            stopAreaIds: new Set<number>(saIds),
          };
          metroStations.push(stationRef);
          for (const saId of saIds) {
            const list = metroStationsByStopArea.get(saId) || [];
            list.push(stationRef);
            metroStationsByStopArea.set(saId, list);
          }
          continue;
        }

        if (isSubwayEntranceTags(tags)) {
          const saIds = memberToStopAreas.get(elKey) || [];
          const directLines = new Set<string>();
          for (const l of parseLinesFromStopTags(tags)) directLines.add(l);
          const directMetro = memberRouteLines.get(elKey)?.get("metrou");
          if (directMetro) for (const l of directMetro) directLines.add(l);
          for (const saId of saIds) {
            const saMetro = stopAreaLines.get(saId)?.get("metrou");
            if (saMetro) for (const l of saMetro) directLines.add(l);
          }
          metroEntrances.push({
            el,
            key: elKey,
            rawName,
            refCode: String(tags.ref || "").trim(),
            isElevator: (tags.highway || "").toLowerCase() === "elevator",
            lat: lat!,
            lng: lon!,
            stopAreaIds: saIds,
            directLines,
          });
          continue;
        }

        if (isMetroInternalStopTags(tags)) {
          // Do not emit underground metro stop_positions / platforms as map pins;
          // propagate any lines they carry to their stop_area metro station centers.
          const metroLines = memberRouteLines.get(elKey)?.get("metrou");
          if (metroLines && metroLines.size > 0) {
            for (const saId of memberToStopAreas.get(elKey) || []) {
              const stationsInSa = metroStationsByStopArea.get(saId) || [];
              for (const st of stationsInSa) {
                for (const l of metroLines) st.lines.add(l);
              }
            }
          }
          continue;
        }

        const nonMetroCat = classifyNonMetroTransportCategory(tags);
        if (nonMetroCat) {
          const saIds = memberToStopAreas.get(elKey) || [];
          const linesByMode = new Map<GeoTransportCategory, Set<string>>();
          mergeModeLines(linesByMode, memberRouteLines.get(elKey));
          for (const saId of saIds) {
            mergeModeLines(linesByMode, stopAreaLines.get(saId));
          }
          // Strip metrou from surface stop lines if a multimodal stop_area also contained a metro station
          linesByMode.delete("metrou");

          const tagLines = parseLinesFromStopTags(tags);
          if (tagLines.length > 0) {
            for (const l of tagLines) {
              addModeLine(linesByMode, nonMetroCat, l);
            }
          }

          const pt = (tags.public_transport || "").toLowerCase();
          const isStopPositionOnly =
            pt === "stop_position" &&
            (tags.highway || "").toLowerCase() !== "bus_stop" &&
            (tags.railway || "").toLowerCase() !== "tram_stop" &&
            (tags.railway || "").toLowerCase() !== "station" &&
            (tags.railway || "").toLowerCase() !== "halt";

          const stopName =
            rawName ||
            saIds.map((id) => stopAreaMembers.get(id)?.name || "").find(Boolean) ||
            "";

          surfaceStops.push({
            el,
            key: elKey,
            name: stopName,
            normName: normalizeTextKey(stopName),
            lat: lat!,
            lng: lon!,
            isStopPositionOnly,
            tags,
            linesByMode,
          });
          continue;
        }
      }

      // 2B. Puncte de interes (Cartier POIs)
      if (includePois && pois.length < MAX_POIS_PER_IMPORT) {
        if (!rawName || rawName.length < 2) continue;
        const cartierCat = classifyCartierCategory(tags);
        if (cartierCat) {
          const h3Index = latLngToCell(lat!, lon!, H3_BASE_RESOLUTION);
          const normName = normalizeTextKey(rawName);
          const dedupeKey = `c|${cartierCat}|${normName}|${h3Index}`;
          const perimeterPoints = extractPerimeterPoints(el, lat!, lon!, isInsideCity);
          const existingPoi = poiByDedupeKey.get(dedupeKey);
          if (!existingPoi) {
            const item: GeoPoiItem = {
              id: `osm_${el.type}_${el.id}_${cartierCat}`,
              h3Index,
              kind: "cartier",
              category: cartierCat,
              name: rawName.slice(0, 120),
              lat: Number(lat!.toFixed(6)),
              lng: Number(lon!.toFixed(6)),
              ...(perimeterPoints && perimeterPoints.length > 0 ? { perimeterPoints } : {}),
              source: "osm",
              manualLocked: false,
              osmId: elKey,
            };
            poiByDedupeKey.set(dedupeKey, item);
            pois.push(item);
          } else if (
            perimeterPoints &&
            perimeterPoints.length > (existingPoi.perimeterPoints?.length || 0)
          ) {
            existingPoi.perimeterPoints = perimeterPoints;
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    // PASS 3: Finalize Transport POIs
    //   A. Metro: ONLY entrances (never generic station center), named relative to station center
    //   B. Surface stops: bridge nearby stop_position route lines -> platforms/bus_stops, emit per mode
    // -------------------------------------------------------------------------
    if (includeTransport) {
      // --- 3A. Metro Entrances ---
      // Enrich metro station centers with lines from any nearby underground subway stop_position
      for (const el of elements) {
        if (!el.tags || !isMetroInternalStopTags(el.tags)) continue;
        const elKey = `${el.type}/${el.id}`;
        const mLines = memberRouteLines.get(elKey)?.get("metrou");
        if (!mLines || mLines.size === 0) continue;
        const sLat = el.lat ?? el.center?.lat;
        const sLon = el.lon ?? el.center?.lon;
        if (!Number.isFinite(sLat) || !Number.isFinite(sLon)) continue;
        let closest: MetroStationCenterRef | null = null;
        let closestDist = 180;
        for (const st of metroStations) {
          const d = haversineMeters(sLat!, sLon!, st.lat, st.lng);
          if (d < closestDist) {
            closestDist = d;
            closest = st;
          }
        }
        if (closest) {
          for (const l of mLines) closest.lines.add(l);
        }
      }

      // Associate each subway_entrance with its parent station (or fallback cluster)
      interface ResolvedEntrance {
        candidate: MetroEntranceCandidate;
        stationName: string;
        stationKey: string;
        centerLat: number;
        centerLng: number;
        lines: Set<string>;
        direction: string;
      }

      // Build fallback centroids for entrances whose station center is outside bbox
      const fallbackGroups = new Map<string, MetroEntranceCandidate[]>();
      const preMatched: Array<{
        candidate: MetroEntranceCandidate;
        station: MetroStationCenterRef | null;
      }> = [];

      for (const ent of metroEntrances) {
        let matchedStation: MetroStationCenterRef | null = null;
        const entNorm = ent.rawName ? normalizeTextKey(ent.rawName) : "";

        // Priority 1: Shared stop_area relation (prefer exact name match inside interchange stop_areas)
        const saCandidates: MetroStationCenterRef[] = [];
        for (const saId of ent.stopAreaIds) {
          const list = metroStationsByStopArea.get(saId);
          if (list) saCandidates.push(...list);
        }
        if (saCandidates.length > 0) {
          if (entNorm) {
            const exact = saCandidates
              .filter((st) => st.normName === entNorm)
              .sort(
                (a, b) =>
                  haversineMeters(ent.lat, ent.lng, a.lat, a.lng) -
                  haversineMeters(ent.lat, ent.lng, b.lat, b.lng)
              );
            if (exact.length > 0) matchedStation = exact[0];
          }
          if (!matchedStation) {
            saCandidates.sort(
              (a, b) =>
                haversineMeters(ent.lat, ent.lng, a.lat, a.lng) -
                haversineMeters(ent.lat, ent.lng, b.lat, b.lng)
            );
            matchedStation = saCandidates[0];
          }
        }

        // Priority 2: Same normalized name within 500m
        if (!matchedStation && entNorm) {
          let bestDist = 500;
          for (const st of metroStations) {
            if (st.normName === entNorm) {
              const d = haversineMeters(ent.lat, ent.lng, st.lat, st.lng);
              if (d < bestDist) {
                bestDist = d;
                matchedStation = st;
              }
            }
          }
        }

        // Priority 3: Nearest metro station center within 320m
        if (!matchedStation) {
          let bestDist = 320;
          for (const st of metroStations) {
            const d = haversineMeters(ent.lat, ent.lng, st.lat, st.lng);
            if (d < bestDist) {
              bestDist = d;
              matchedStation = st;
            }
          }
        }

        preMatched.push({ candidate: ent, station: matchedStation });
        if (!matchedStation) {
          const saName = ent.stopAreaIds
            .map((id) => stopAreaMembers.get(id)?.name || "")
            .find(Boolean);
          const groupName = ent.rawName || saName || "Metrou";
          const gKey = normalizeTextKey(groupName);
          const arr = fallbackGroups.get(gKey) || [];
          arr.push(ent);
          fallbackGroups.set(gKey, arr);
        }
      }

      const resolvedEntrances: ResolvedEntrance[] = [];
      for (const { candidate, station } of preMatched) {
        if (station) {
          const combinedLines = new Set<string>([...station.lines, ...candidate.directLines]);
          const dir = getCardinalDirectionRo(
            station.lat,
            station.lng,
            candidate.lat,
            candidate.lng
          );
          resolvedEntrances.push({
            candidate,
            stationName: station.name,
            stationKey: station.key,
            centerLat: station.lat,
            centerLng: station.lng,
            lines: combinedLines,
            direction: dir,
          });
        } else {
          const saName = candidate.stopAreaIds
            .map((id) => stopAreaMembers.get(id)?.name || "")
            .find(Boolean);
          const stationName = candidate.rawName || saName || "Metrou";
          const gKey = normalizeTextKey(stationName);
          const siblings = fallbackGroups.get(gKey) || [candidate];
          const avgLat = siblings.reduce((acc, s) => acc + s.lat, 0) / siblings.length;
          const avgLng = siblings.reduce((acc, s) => acc + s.lng, 0) / siblings.length;
          const combinedLines = new Set<string>(candidate.directLines);
          for (const sib of siblings) {
            for (const l of sib.directLines) combinedLines.add(l);
          }
          const dir =
            siblings.length > 1
              ? getCardinalDirectionRo(avgLat, avgLng, candidate.lat, candidate.lng)
              : "principală";
          resolvedEntrances.push({
            candidate,
            stationName,
            stationKey: `fallback:${gKey}`,
            centerLat: avgLat,
            centerLng: avgLng,
            lines: combinedLines,
            direction: dir,
          });
        }
      }

      // Skip standalone elevator nodes sitting near (<55m) a stair entrance of the same station
      const filteredEntrances = resolvedEntrances.filter((entry) => {
        if (!entry.candidate.isElevator) return true;
        return !resolvedEntrances.some(
          (other) =>
            other !== entry &&
            !other.candidate.isElevator &&
            other.stationKey === entry.stationKey &&
            haversineMeters(
              entry.candidate.lat,
              entry.candidate.lng,
              other.candidate.lat,
              other.candidate.lng
            ) < 55
        );
      });

      // Group by (stationKey, direction) to disambiguate only if multiple distinct entrances share the exact same direction
      const dirGroups = new Map<string, ResolvedEntrance[]>();
      for (const entry of filteredEntrances) {
        const key = `${entry.stationKey}|${entry.direction}`;
        const list = dirGroups.get(key) || [];
        list.push(entry);
        dirGroups.set(key, list);
      }

      for (const group of dirGroups.values()) {
        // Deduplicate double-mapped adjacent staircases of the same station & direction within 32m
        const kept: ResolvedEntrance[] = [];
        for (const entry of group) {
          const tooClose = kept.some(
            (k) =>
              haversineMeters(
                entry.candidate.lat,
                entry.candidate.lng,
                k.candidate.lat,
                k.candidate.lng
              ) < 32
          );
          if (!tooClose) kept.push(entry);
        }

        const needsSuffix = kept.length > 1;
        kept.forEach((entry, idx) => {
          if (pois.length >= MAX_POIS_PER_IMPORT) return;
          const baseClean = entry.stationName.replace(/\s*\(intrare[^)]*\)\s*$/i, "").trim();
          const refLabel = entry.candidate.refCode;
          let finalName = `${baseClean} (Intrare ${entry.direction})`;
          if (needsSuffix) {
            finalName =
              refLabel &&
              kept.filter((k) => k.candidate.refCode === refLabel).length === 1
                ? `${baseClean} (Intrare ${entry.direction} · ${refLabel})`
                : `${baseClean} (Intrare ${entry.direction} ${idx + 1})`;
          }

          const h3Index = latLngToCell(
            entry.candidate.lat,
            entry.candidate.lng,
            H3_BASE_RESOLUTION
          );
          const sortedLines = sortLinesNatural(entry.lines);
          const item: GeoPoiItem = {
            id: `osm_${entry.candidate.el.type}_${entry.candidate.el.id}_metrou`,
            h3Index,
            kind: "transport",
            category: "metrou",
            name: finalName.slice(0, 120),
            lat: Number(entry.candidate.lat.toFixed(6)),
            lng: Number(entry.candidate.lng.toFixed(6)),
            ...(sortedLines.length > 0 ? { lines: sortedLines } : {}),
            source: "osm",
            manualLocked: false,
            osmId: entry.candidate.key,
          };
          pois.push(item);
        });
      }

      // --- 3B. Surface Transport Stops (Tramvai, Troleibuz, Autobuz, Tren, Aeroport) ---
      const primaryStops = surfaceStops.filter((s) => !s.isStopPositionOnly);
      const stopPositions = surfaceStops.filter((s) => s.isStopPositionOnly);

      // Bridge route lines from nearby stop_position nodes onto their paired bus_stop / tram_stop / platform
      for (const sp of stopPositions) {
        if (sp.linesByMode.size === 0) continue;
        let bestTarget: SurfaceStopCandidate | null = null;
        let bestDist = 45;
        for (const ps of primaryStops) {
          const d = haversineMeters(sp.lat, sp.lng, ps.lat, ps.lng);
          if (d >= bestDist) continue;
          const sameName = Boolean(sp.normName && ps.normName && sp.normName === ps.normName);
          if (sameName || d <= 25) {
            bestDist = d;
            bestTarget = ps;
          }
        }
        if (bestTarget) {
          mergeModeLines(bestTarget.linesByMode, sp.linesByMode);
        }
      }

      const emitSurfaceStop = (stop: SurfaceStopCandidate) => {
        if (!stop.name || stop.name.length < 2) return;
        const h3Index = latLngToCell(stop.lat, stop.lng, H3_BASE_RESOLUTION);
        const fallbackCat = classifyNonMetroTransportCategory(stop.tags);

        // Determine every transport category served at this stop
        const categoriesToEmit: Array<{ cat: GeoTransportCategory; lines: string[] }> = [];
        if (stop.linesByMode.size > 0) {
          for (const [cat, lineSet] of stop.linesByMode.entries()) {
            if (cat === "metrou") continue;
            categoriesToEmit.push({ cat, lines: sortLinesNatural(lineSet) });
          }
        } else if (fallbackCat) {
          categoriesToEmit.push({ cat: fallbackCat, lines: [] });
        }

        for (const { cat, lines } of categoriesToEmit) {
          if (pois.length >= MAX_POIS_PER_IMPORT) return;
          const dedupeKey = `t|${cat}|${stop.normName}|${h3Index}`;
          const existing = poiByDedupeKey.get(dedupeKey);
          if (existing) {
            // Merge lines from same-cell / opposite-direction stops with the same name
            if (lines.length > 0) {
              const merged = sortLinesNatural([...(existing.lines || []), ...lines]);
              if (merged.length > 0) existing.lines = merged;
            }
            continue;
          }

          const item: GeoPoiItem = {
            id: `osm_${stop.el.type}_${stop.el.id}_${cat}`,
            h3Index,
            kind: "transport",
            category: cat,
            name: stop.name.slice(0, 120),
            lat: Number(stop.lat.toFixed(6)),
            lng: Number(stop.lng.toFixed(6)),
            ...(lines.length > 0 ? { lines } : {}),
            source: "osm",
            manualLocked: false,
            osmId: stop.key,
          };
          poiByDedupeKey.set(dedupeKey, item);
          pois.push(item);
        }
      };

      for (const ps of primaryStops) {
        emitSurfaceStop(ps);
      }

      // Emit named stop_positions ONLY if no primary stop of the same name already exists within 45m
      for (const sp of stopPositions) {
        if (!sp.name || sp.name.length < 2) continue;
        const hasNearbyPrimary = primaryStops.some(
          (ps) =>
            ps.normName === sp.normName &&
            haversineMeters(sp.lat, sp.lng, ps.lat, ps.lng) <= 45
        );
        if (!hasNearbyPrimary) {
          emitSurfaceStop(sp);
        }
      }
    }

    const transportCount = pois.filter((p) => p.kind === "transport").length;
    const cartierCount = pois.length - transportCount;

    res.json(
      createSuccessResponse({
        resolution: H3_BASE_RESOLUTION,
        cellFeatures,
        pois,
        stats: {
          rawElements: elements.length,
          environmentCells: Object.keys(cellFeatures).length,
          cartierPois: cartierCount,
          transportPois: transportCount,
          cityBoundaryApplied: Boolean(cityBoundary),
          cityBoundaryName: cityBoundary?.displayName || null,
        },
      })
    );
  } catch (err: any) {
    res
      .status(502)
      .json(
        createErrorResponse(
          "INTERNAL_ERROR",
          err?.message || "Nu s-au putut importa datele OpenStreetMap Overpass."
        )
      );
  }
}
