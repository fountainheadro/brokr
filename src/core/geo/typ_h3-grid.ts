/**
 * Canonical schema & configuration for Brokr's Unified H3 Resolution-10 Base Grid.
 *
 * CRITICAL INVARIANT:
 * Every map, layer, and future phase shares the EXACT same H3 Resolution 10 base grid
 * (~66m edge / ~130m diameter). Cells NEVER shift or change resolution between layers.
 */

export const H3_BASE_RESOLUTION = 10 as const;

export const MAX_ZONES_PER_CITY = 250;
export const MAX_POIS_PER_CITY = 30000;
export const POI_SHARD_MAX_ITEMS = 1000;
export const POI_SHARD_MAX_BYTES = 520_000;
export const MAX_POI_SHARDS_PER_CITY = 35;
export const MAX_SEISMIC_ITEMS_PER_CITY = 20000;
export const SEISMIC_SHARD_MAX_ITEMS = 800;
export const SEISMIC_SHARD_MAX_BYTES = 520_000;
export const MAX_SEISMIC_SHARDS_PER_CITY = 30;
export const MAX_CELL_ZONE_ENTRIES = 25000;
export const MAX_CELL_FEATURE_ENTRIES = 25000;

/** Top-level horizontal tab groups inside a city Map Studio view */
export type GeoParentGroup =
  | "all"
  | "administrativ"
  | "transport"
  | "poi"
  | "risc_seismic"
  | "regim_inaltime";

/** The 4 sub-layers inside the "Administrativ" parent group */
export type GeoAdminLayerType = "oras" | "sector" | "cartier" | "zona";

/** Additional administrative layers persisted alongside the canonical Cartier layer */
export type GeoExtraAdminLayerType = "oras" | "sector" | "zona";

export const ADMIN_LAYER_META: ReadonlyArray<{
  id: GeoAdminLayerType;
  label: string;
  singularLabel: string;
  description: string;
  bucharestOnly?: boolean;
  defaultColor: string;
}> = [
  {
    id: "oras",
    label: "Oraș",
    singularLabel: "Limită oraș",
    description: "Perimetrul general al orașului pe gridul H3 Res 10.",
    defaultColor: "#1e3a8a",
  },
  {
    id: "sector",
    label: "Sector",
    singularLabel: "Sector",
    description: "Limitele oficiale ale Sectoarelor 1–6 (doar București).",
    bucharestOnly: true,
    defaultColor: "#7c3aed",
  },
  {
    id: "cartier",
    label: "Cartier",
    singularLabel: "Cartier",
    description: "Cartierele oficiale ale orașului (păstrează cartierele deja definite).",
    defaultColor: "#2563eb",
  },
  {
    id: "zona",
    label: "Zonă",
    singularLabel: "Zonă / Micro-zonă",
    description: "Micro-zone comerciale / hiper-locale în interiorul cartierelor.",
    defaultColor: "#059669",
  },
];

export type GeoCellFeatureTag =
  | "water"
  | "park"
  | "barrier"
  | "commercial_hub"
  | "office_hub"
  | "industrial"
  | "villas";

export const ALL_GEO_CELL_FEATURES: ReadonlyArray<{
  id: GeoCellFeatureTag;
  label: string;
  shortLabel: string;
  group: "environment" | "urban";
  color: string;
  description: string;
}> = [
  {
    id: "water",
    label: "Apă (Lac / Râu / Mare)",
    shortLabel: "Apă",
    group: "environment",
    color: "#0ea5e9",
    description: "Barieră pietonală + auto-sugestie Priveliște: Lac/Mare + avertizare pin.",
  },
  {
    id: "park",
    label: "Parc / Pădure / Zonă verde",
    shortLabel: "Parc",
    group: "environment",
    color: "#16a34a",
    description: "Auto-sugestie Priveliște: Parc + evidențiere zone verzi.",
  },
  {
    id: "barrier",
    label: "Barieră (Cale ferată / Aeroport / Restr.)",
    shortLabel: "Barieră",
    group: "environment",
    color: "#dc2626",
    description: "Ocolită la calculul distanței pietonale + avertizare plasare pin.",
  },
  {
    id: "commercial_hub",
    label: "Vad comercial / Arteră intensă",
    shortLabel: "Vad comercial",
    group: "urban",
    color: "#f59e0b",
    description: "Profil urban: expunere comercială și trafic pietonal intens.",
  },
  {
    id: "office_hub",
    label: "Pol Office / Business",
    shortLabel: "Office",
    group: "urban",
    color: "#6366f1",
    description: "Profil urban: clădiri de birouri și hub-uri corporate.",
  },
  {
    id: "industrial",
    label: "Industrial / Logistic",
    shortLabel: "Industrial",
    group: "urban",
    color: "#64748b",
    description: "Profil urban: hale, depozite și platforme industriale.",
  },
  {
    id: "villas",
    label: "Zonă de Case / Vile",
    shortLabel: "Case/Vile",
    group: "urban",
    color: "#a855f7",
    description: "Profil urban: micro-zonă preponderent rezidențială de case.",
  },
];

export const GEO_FEATURE_COLOR_MAP: Record<GeoCellFeatureTag, string> = ALL_GEO_CELL_FEATURES.reduce(
  (acc, item) => {
    acc[item.id] = item.color;
    return acc;
  },
  {} as Record<GeoCellFeatureTag, string>
);

/** Puncte de interes — 9 categories aligned with Property Details & Map Studio */
export type GeoCartierCategory =
  | "educatie"
  | "benzinarii"
  | "relaxare"
  | "comert"
  | "sanatate"
  | "sport"
  | "divertisment"
  | "obiective"
  | "lacasuri_cult";

/** Transport — 6 categories: Tramvai, Troleibuz, Autobuz, Metrou, Tren, Aeroport */
export type GeoTransportCategory =
  | "tramvaie"
  | "troleibuze"
  | "autobuze"
  | "metrou"
  | "tren"
  | "aeroport";

export type GeoPoiKind = "cartier" | "transport";

export type GeoPoiCategory = GeoCartierCategory | GeoTransportCategory;

export const CARTIER_CATEGORY_META: ReadonlyArray<{
  id: GeoCartierCategory;
  label: string;
  color: string;
  defaultRings: number;
  maxResults: number;
}> = [
  { id: "educatie", label: "Educație", color: "#2563eb", defaultRings: 6, maxResults: 5 },
  { id: "benzinarii", label: "Benzinării", color: "#ca8a04", defaultRings: 7, maxResults: 3 },
  { id: "relaxare", label: "Relaxare", color: "#16a34a", defaultRings: 7, maxResults: 4 },
  { id: "comert", label: "Comerț", color: "#ea580c", defaultRings: 5, maxResults: 5 },
  { id: "sanatate", label: "Sănătate", color: "#e11d48", defaultRings: 6, maxResults: 4 },
  { id: "sport", label: "Sport", color: "#0d9488", defaultRings: 7, maxResults: 4 },
  { id: "divertisment", label: "Divertisment", color: "#9333ea", defaultRings: 7, maxResults: 4 },
  { id: "obiective", label: "Obiective", color: "#0284c7", defaultRings: 8, maxResults: 4 },
  { id: "lacasuri_cult", label: "Lăcașuri de cult", color: "#b45309", defaultRings: 7, maxResults: 4 },
];

export const TRANSPORT_CATEGORY_META: ReadonlyArray<{
  id: GeoTransportCategory;
  label: string;
  color: string;
  defaultRings: number;
  maxResults: number;
}> = [
  { id: "tramvaie", label: "Tramvai", color: "#d97706", defaultRings: 5, maxResults: 6 },
  { id: "troleibuze", label: "Troleibuz", color: "#7c3aed", defaultRings: 5, maxResults: 6 },
  { id: "autobuze", label: "Autobuz", color: "#059669", defaultRings: 5, maxResults: 8 },
  { id: "metrou", label: "Metrou", color: "#1d4ed8", defaultRings: 9, maxResults: 3 },
  { id: "tren", label: "Tren", color: "#475569", defaultRings: 10, maxResults: 2 },
  { id: "aeroport", label: "Aeroport", color: "#0369a1", defaultRings: 12, maxResults: 2 },
];

/** Risc seismic — official Romanian seismic risk classes & urgency categories */
export type GeoSeismicRiskCategory =
  | "RsI"
  | "RsII"
  | "RsIII"
  | "RsIV"
  | "U1"
  | "U2"
  | "U3"
  | "Consolidat"
  | "Necategorizat";

export type GeoSeismicImportSourceType = "url" | "file" | "text" | "manual";

export const SEISMIC_RISK_CATEGORY_META: ReadonlyArray<{
  id: GeoSeismicRiskCategory;
  label: string;
  shortLabel: string;
  color: string;
  badgeBgClass: string;
  badgeTextClass: string;
  badgeBorderClass: string;
}> = [
  {
    id: "RsI",
    label: "Clasa I (RsI)",
    shortLabel: "RsI",
    color: "#dc2626",
    badgeBgClass: "bg-red-50",
    badgeTextClass: "text-red-800",
    badgeBorderClass: "border-red-200",
  },
  {
    id: "RsII",
    label: "Clasa II (RsII)",
    shortLabel: "RsII",
    color: "#ea580c",
    badgeBgClass: "bg-orange-50",
    badgeTextClass: "text-orange-800",
    badgeBorderClass: "border-orange-200",
  },
  {
    id: "RsIII",
    label: "Clasa III (RsIII)",
    shortLabel: "RsIII",
    color: "#d97706",
    badgeBgClass: "bg-amber-50",
    badgeTextClass: "text-amber-800",
    badgeBorderClass: "border-amber-200",
  },
  {
    id: "RsIV",
    label: "Clasa IV (RsIV)",
    shortLabel: "RsIV",
    color: "#2563eb",
    badgeBgClass: "bg-blue-50",
    badgeTextClass: "text-blue-800",
    badgeBorderClass: "border-blue-200",
  },
  {
    id: "U1",
    label: "Urgență U1",
    shortLabel: "U1",
    color: "#991b1b",
    badgeBgClass: "bg-rose-50",
    badgeTextClass: "text-rose-900",
    badgeBorderClass: "border-rose-300",
  },
  {
    id: "U2",
    label: "Urgență U2",
    shortLabel: "U2",
    color: "#b91c1c",
    badgeBgClass: "bg-rose-50",
    badgeTextClass: "text-rose-800",
    badgeBorderClass: "border-rose-200",
  },
  {
    id: "U3",
    label: "Urgență U3",
    shortLabel: "U3",
    color: "#c2410c",
    badgeBgClass: "bg-orange-50",
    badgeTextClass: "text-orange-900",
    badgeBorderClass: "border-orange-300",
  },
  {
    id: "Consolidat",
    label: "Consolidat",
    shortLabel: "Consolidat",
    color: "#16a34a",
    badgeBgClass: "bg-emerald-50",
    badgeTextClass: "text-emerald-800",
    badgeBorderClass: "border-emerald-200",
  },
  {
    id: "Necategorizat",
    label: "Necategorizat",
    shortLabel: "Altele",
    color: "#64748b",
    badgeBgClass: "bg-slate-100",
    badgeTextClass: "text-slate-700",
    badgeBorderClass: "border-slate-200",
  },
];

export const SEISMIC_RISK_COLOR_MAP: Record<GeoSeismicRiskCategory, string> =
  SEISMIC_RISK_CATEGORY_META.reduce(
    (acc, item) => {
      acc[item.id] = item.color;
      return acc;
    },
    {} as Record<GeoSeismicRiskCategory, string>
  );

export const DEFAULT_ZONE_COLORS: ReadonlyArray<string> = [
  "#2563eb",
  "#059669",
  "#d97706",
  "#dc2626",
  "#7c3aed",
  "#0891b2",
  "#db2777",
  "#4f46e5",
  "#65a30d",
  "#ea580c",
  "#0d9488",
  "#9333ea",
  "#e11d48",
  "#0284c7",
  "#ca8a04",
  "#15803d",
];

export interface GeoZoneDefinition {
  id: string;
  name: string;
  color: string;
  sector?: string;
  microZones: string[];
}

export interface GeoPoiItem {
  id: string;
  h3Index: string;
  kind: GeoPoiKind;
  category: GeoPoiCategory;
  name: string;
  lat: number;
  lng: number;
  /** Optional transit lines (e.g. ["M1", "M2"] or ["131", "335"]) */
  lines?: string[];
  /** Optional sampled perimeter coordinates for large area POIs (parks, lakes, forests, malls, campuses) */
  perimeterPoints?: Array<{ lat: number; lng: number }>;
  source: "osm" | "manual";
  /** Protected from future OSM Overpass overwrites */
  manualLocked?: boolean;
  osmId?: string;
}

export interface CityH3GridDoc {
  citySlug: string;
  cityName: string;
  resolution: typeof H3_BASE_RESOLUTION;
  centerLat: number;
  centerLng: number;
  /** Canonical "Cartier" layer zones (backwards compatible with existing data) */
  zones: GeoZoneDefinition[];
  /** Unified H3 Res 10 cellId -> cartier zoneId */
  cellZones: Record<string, string>;
  /** Unified H3 Res 10 cellId -> environment/urban tags */
  cellFeatures: Record<string, GeoCellFeatureTag[]>;
  updatedBy: string;
  updatedAt: string;
}

export interface CityH3AdminLayerDoc {
  citySlug: string;
  cityName: string;
  layerType: GeoExtraAdminLayerType;
  resolution: typeof H3_BASE_RESOLUTION;
  zones: GeoZoneDefinition[];
  cellZones: Record<string, string>;
  updatedBy: string;
  updatedAt: string;
}

export interface CityH3PoisDoc {
  citySlug: string;
  cityName: string;
  resolution: typeof H3_BASE_RESOLUTION;
  pois: GeoPoiItem[];
  /** Number of overflow shard docs stored in geo_h3_city_pois/{citySlug}/shards/{0..shardCount-1} */
  shardCount?: number;
  /** Exact total count across primary doc + all overflow shards (for O(1) City Cards listing) */
  totalCount?: number;
  transportCount?: number;
  poiCount?: number;
  totalBytes?: number;
  updatedBy: string;
  updatedAt: string;
}

export interface CityH3PoiShardDoc {
  citySlug: string;
  shardIndex: number;
  resolution: typeof H3_BASE_RESOLUTION;
  pois: GeoPoiItem[];
  updatedBy: string;
  updatedAt: string;
}

export interface GeoSeismicBuildingItem {
  id: string;
  /** Normalized canonical address key for deterministic diffing across imports */
  addressKey: string;
  /** Full display address (e.g. "Str. Blănari Nr. 14") */
  address: string;
  street?: string;
  number?: string;
  bloc?: string;
  corp?: string;
  sector?: string;
  category: GeoSeismicRiskCategory;
  previousCategories?: string;
  yearBuilt?: string;
  heightRegime?: string;
  apartments?: string;
  expertiseYear?: string;
  technicalExpertName?: string;
  notes?: string;
  lat?: number;
  lng?: number;
  h3Index?: string;
  sourceType: GeoSeismicImportSourceType;
  sourceLabel?: string;
  /** Protected from automatic updates on future re-imports */
  manualLocked?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CityH3SeismicRiskDoc {
  citySlug: string;
  cityName: string;
  resolution: typeof H3_BASE_RESOLUTION;
  items: GeoSeismicBuildingItem[];
  shardCount?: number;
  totalCount?: number;
  totalBytes?: number;
  lastSourceUrl?: string;
  lastImportMethod?: "url" | "file" | "text";
  lastImportSummary?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface CityH3SeismicRiskShardDoc {
  citySlug: string;
  shardIndex: number;
  resolution: typeof H3_BASE_RESOLUTION;
  items: GeoSeismicBuildingItem[];
  updatedBy: string;
  updatedAt: string;
}

export interface CityH3Bundle {
  grid: CityH3GridDoc;
  adminLayers: Record<GeoExtraAdminLayerType, CityH3AdminLayerDoc>;
  pois: CityH3PoisDoc;
  seismicRisk: CityH3SeismicRiskDoc;
}

/** Summary card DTO rendered on the first screen of Super Admin > Hartă Zone & H3 */
export interface ConfiguredH3CitySummary {
  cityId: string;
  citySlug: string;
  cityName: string;
  /** Total items across Administrativ (Oraș + Sector + Cartier + Zonă) */
  adminCount: number;
  /** Total items in Transport (Tramvai, Troleibuz, Autobuz, Metrou, Tren, Aeroport) */
  transportCount: number;
  /** Total items in Puncte de interes (9 categories including Lăcașuri de cult) */
  poiCount: number;
  /** Total buildings in Risc seismic layer */
  seismicRiskCount?: number;
  /** Total buildings with parsed height regime (Regim înălțime layer) */
  heightRegimeCount?: number;
  /** Legacy compatibility counts */
  zoneCount: number;
  cellCount: number;
  /** Total estimated serialized data size in bytes across all documents for this city */
  dataSizeBytes: number;
  updatedAt: string;
}

export interface ResolvedNearbyPoi {
  item: GeoPoiItem;
  distanceMeters: number;
  ringSteps: number;
  walkMinutes: number;
}

export interface PublicMapPoiPoint {
  id: string;
  kind: GeoPoiKind;
  category: GeoPoiCategory;
  name: string;
  lat: number;
  lng: number;
  lines?: string[];
}

export interface PublicMapEditorOverlayData {
  imported: true;
  importedAt: string;
  cityName?: string;
  zoneName?: string;
  neighborhoodCenter?: { lat: number; lng: number };
  transport: PublicMapPoiPoint[];
  cartier: PublicMapPoiPoint[];
}

export interface H3PinResolutionResult {
  citySlug: string;
  cityName: string;
  h3Index: string;
  resolution: typeof H3_BASE_RESOLUTION;
  zoneId?: string;
  zoneName?: string;
  /** Geometric centroid of the resolved neighborhood/cartier cells (safe for neighborhood-only display) */
  zoneCenter?: { lat: number; lng: number };
  sector?: string;
  microZones: string[];
  cellFeatures: GeoCellFeatureTag[];
  /** Non-empty when pin lands on a water or barrier cell */
  pinWarning?: string;
  /** Suggested Priveliște values derived from adjacent (k=1) water/park cells */
  suggestedViews: string[];
  /** Formatted comma-separated strings for the 9 Puncte de interes fields */
  cartierFields: Record<GeoCartierCategory, string>;
  /** Detailed sorted Top-N POIs per Puncte de interes category */
  cartierItems: Record<GeoCartierCategory, ResolvedNearbyPoi[]>;
  /** Clean deduplicated arrays for the 6 Transport fields */
  transportFields: Record<GeoTransportCategory, string[]>;
  /** Detailed sorted Top-N Transport POIs */
  transportItems: Record<GeoTransportCategory, ResolvedNearbyPoi[]>;
  /** Total matched POIs/stations */
  totalMatchedPois: number;
}

export interface H3TestPinCategoryRow {
  id: string;
  label: string;
  color: string;
  /** Comma-separated plain text summary, e.g. "1 (20m), 5 (29m)" or "Spitalul 1 (200m), Spitalul 2 (350m)" */
  formattedText: string;
  /** Number of distinct entries matched in the highlighted area */
  count: number;
}

export interface H3TestPinAreaSummary {
  lat: number;
  lng: number;
  h3Index: string;
  highlightedCellsCount: number;
  approxRadiusMeters: number;
  /** Resolved administrative hierarchy at the pin cell */
  cityName: string;
  cityBoundaryMatched: boolean;
  hasCityBoundaryLayer: boolean;
  sectorName?: string;
  cartierName?: string;
  zonaName?: string;
  pinWarning?: string;
  /** Transport rows in canonical order (Tramvai, Troleibuz, Autobuz, Metrou, Tren, Aeroport) */
  transportRows: H3TestPinCategoryRow[];
  /** Airport presence summary ("Da — ..." / "Nu (...)" / "Nu") */
  airportPresentInArea: boolean;
  airportSummary: string;
  /** Puncte de interes rows in canonical order (all 9 categories) */
  poiRows: H3TestPinCategoryRow[];
  totalTransportEntries: number;
  totalPoiEntries: number;
}

export function cityNameToSlug(cityName: string): string {
  return String(cityName || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

const CITY_ID_CODE_MAP: Record<string, string> = {
  bucuresti: "OR-BUC",
  "cluj-napoca": "OR-CLJ",
  iasi: "OR-IAS",
  constanta: "OR-CTA",
  timisoara: "OR-TIM",
  brasov: "OR-BRV",
  craiova: "OR-CRV",
  galati: "OR-GAL",
  oradea: "OR-ORA",
  ploiesti: "OR-PLO",
  braila: "OR-BRA",
  arad: "OR-ARA",
  pitesti: "OR-PIT",
  bacau: "OR-BAC",
  sibiu: "OR-SIB",
  "targu-mures": "OR-TGM",
};

/** Deterministic short display ID for a city map card (e.g. "OR-BUC", "OR-CLJ") */
export function formatGeoCityId(citySlugOrName: string): string {
  const slug = cityNameToSlug(citySlugOrName) || "bucuresti";
  if (CITY_ID_CODE_MAP[slug]) return CITY_ID_CODE_MAP[slug];
  const letters = slug.replace(/[^a-z0-9]/g, "").slice(0, 3).toUpperCase() || "LOC";
  return `OR-${letters}`;
}

/** Human-readable byte formatter (B / KB / MB) for city map cards */
export function formatGeoDataSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

/** Estimates UTF-8 byte length of a Firestore document payload */
export function estimateJsonByteSize(value: unknown): number {
  try {
    const json = JSON.stringify(value);
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(json).length;
    }
    return json.length;
  } catch {
    return 0;
  }
}

/** Top 16 cities in Romania by population (INS census order), with București as default. */
export const TOP_16_ROMANIAN_CITIES: ReadonlyArray<string> = [
  "București",
  "Cluj-Napoca",
  "Iași",
  "Constanța",
  "Timișoara",
  "Brașov",
  "Craiova",
  "Galați",
  "Oradea",
  "Ploiești",
  "Brăila",
  "Arad",
  "Pitești",
  "Bacău",
  "Sibiu",
  "Târgu Mureș",
];

export const BUCHAREST_SECTORS: ReadonlyArray<string> = [
  "Sector 1",
  "Sector 2",
  "Sector 3",
  "Sector 4",
  "Sector 5",
  "Sector 6",
];

export function isBucharestCity(cityName: string): boolean {
  return cityNameToSlug(cityName) === "bucuresti";
}

export const ROMANIAN_CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  bucuresti: { lat: 44.4268, lng: 26.1025 },
  "cluj-napoca": { lat: 46.7712, lng: 23.6236 },
  timisoara: { lat: 45.7489, lng: 21.2087 },
  iasi: { lat: 47.1585, lng: 27.6014 },
  brasov: { lat: 45.6427, lng: 25.5887 },
  constanta: { lat: 44.1598, lng: 28.6348 },
  craiova: { lat: 44.3302, lng: 23.7949 },
  galati: { lat: 45.4353, lng: 28.008 },
  oradea: { lat: 47.0465, lng: 21.9189 },
  ploiesti: { lat: 44.9462, lng: 26.0254 },
  sibiu: { lat: 45.7983, lng: 24.1256 },
  arad: { lat: 46.1866, lng: 21.3123 },
  pitesti: { lat: 44.8565, lng: 24.8692 },
  bacau: { lat: 46.567, lng: 26.9146 },
  "targu-mures": { lat: 46.5386, lng: 24.5514 },
  "baia-mare": { lat: 47.6567, lng: 23.585 },
  buzau: { lat: 45.1517, lng: 26.8236 },
  botosani: { lat: 47.7487, lng: 26.6694 },
  "satu-mare": { lat: 47.7925, lng: 22.8857 },
  "ramnicu-valcea": { lat: 45.0997, lng: 24.3693 },
  suceava: { lat: 47.6635, lng: 26.2732 },
  "piatra-neamt": { lat: 46.9275, lng: 26.3708 },
  "drobeta-turnu-severin": { lat: 44.6369, lng: 22.6597 },
  "targu-jiu": { lat: 45.0314, lng: 23.2689 },
  focsani: { lat: 45.6967, lng: 27.1833 },
  bistrita: { lat: 47.1325, lng: 24.5009 },
  resita: { lat: 45.3008, lng: 21.8892 },
  tulcea: { lat: 45.1716, lng: 28.7914 },
  "alba-iulia": { lat: 46.0733, lng: 23.5805 },
  slatina: { lat: 44.4304, lng: 24.3646 },
  calarasi: { lat: 44.2051, lng: 27.3136 },
  giurgiu: { lat: 43.9037, lng: 25.9699 },
  deva: { lat: 45.8833, lng: 22.9 },
  zalau: { lat: 47.1773, lng: 23.0572 },
  "sfantu-gheorghe": { lat: 45.8636, lng: 25.7875 },
  vaslui: { lat: 46.6407, lng: 27.7276 },
  slobozia: { lat: 44.5639, lng: 27.3661 },
  alexandria: { lat: 43.972, lng: 25.333 },
  "miercurea-ciuc": { lat: 46.3594, lng: 25.8016 },
  braila: { lat: 45.2692, lng: 27.9575 },
  targoviste: { lat: 44.9254, lng: 25.4567 },
  otopeni: { lat: 44.5504, lng: 26.0706 },
  voluntari: { lat: 44.4926, lng: 26.1912 },
  "popesti-leordeni": { lat: 44.3802, lng: 26.1714 },
  chiajna: { lat: 44.4581, lng: 25.9739 },
  bragadiru: { lat: 44.3702, lng: 25.9765 },
  pantelimon: { lat: 44.4539, lng: 26.2039 },
  corbeanca: { lat: 44.5964, lng: 26.0468 },
  mogosoaia: { lat: 44.5316, lng: 26.0044 },
  buftea: { lat: 44.5698, lng: 25.9462 },
};

export function getCityCenterCoords(cityName: string): { lat: number; lng: number } {
  const slug = cityNameToSlug(cityName);
  return ROMANIAN_CITY_CENTERS[slug] || ROMANIAN_CITY_CENTERS.bucuresti;
}

export function createEmptyAdminLayerDoc(
  cityName: string,
  layerType: GeoExtraAdminLayerType,
  updatedBy = ""
): CityH3AdminLayerDoc {
  const citySlug = cityNameToSlug(cityName) || "bucuresti";
  return {
    citySlug,
    cityName: cityName || "București",
    layerType,
    resolution: H3_BASE_RESOLUTION,
    zones: [],
    cellZones: {},
    updatedBy,
    updatedAt: new Date().toISOString(),
  };
}

export function createEmptyCityH3Bundle(cityName: string, updatedBy = ""): CityH3Bundle {
  const citySlug = cityNameToSlug(cityName) || "bucuresti";
  const center = getCityCenterCoords(cityName);
  const now = new Date().toISOString();
  return {
    grid: {
      citySlug,
      cityName: cityName || "București",
      resolution: H3_BASE_RESOLUTION,
      centerLat: center.lat,
      centerLng: center.lng,
      zones: [],
      cellZones: {},
      cellFeatures: {},
      updatedBy,
      updatedAt: now,
    },
    adminLayers: {
      oras: createEmptyAdminLayerDoc(cityName, "oras", updatedBy),
      sector: createEmptyAdminLayerDoc(cityName, "sector", updatedBy),
      zona: createEmptyAdminLayerDoc(cityName, "zona", updatedBy),
    },
    pois: {
      citySlug,
      cityName: cityName || "București",
      resolution: H3_BASE_RESOLUTION,
      pois: [],
      updatedBy,
      updatedAt: now,
    },
    seismicRisk: {
      citySlug,
      cityName: cityName || "București",
      resolution: H3_BASE_RESOLUTION,
      items: [],
      updatedBy,
      updatedAt: now,
    },
  };
}

/**
 * Resolves the zones and H3 cell-to-zone mapping for a given Administrative layer
 * (`cartier` lives on `bundle.grid`; `oras`, `sector`, and `zona` live on `bundle.adminLayers`).
 */
export function getAdminLayerData(
  bundle: CityH3Bundle,
  layer: GeoAdminLayerType
): { zones: GeoZoneDefinition[]; cellZones: Record<string, string> } {
  if (layer === "cartier") {
    return { zones: bundle.grid.zones, cellZones: bundle.grid.cellZones };
  }
  const extra = bundle.adminLayers[layer];
  return {
    zones: extra?.zones || [],
    cellZones: extra?.cellZones || {},
  };
}

const VALID_TRANSPORT_CATEGORIES = new Set<string>(TRANSPORT_CATEGORY_META.map((m) => m.id));
const VALID_CARTIER_CATEGORIES = new Set<string>(CARTIER_CATEGORY_META.map((m) => m.id));

function simpleHaversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface BuildPublicMapOverlayOptions {
  /** Optional full city POI catalog so EVERY Map Editor POI inside the circle area is also included */
  cityPois?: GeoPoiItem[];
  /** Public-safe circle center (exact pin for `exact`, approx center for `approximate`, zone center for `none`) */
  areaCenterLat?: number;
  areaCenterLng?: number;
  /** Area radius in meters (default 350m, expanded gently for nearby POIs) */
  areaRadiusMeters?: number;
}

/**
 * Converts an `H3PinResolutionResult` (and optional city POI catalog around the published area)
 * into a compact, privacy-safe public map overlay snapshot.
 * Never includes exact property pin coordinates or distance-from-pin values (preventing triangulation).
 */
export function buildPublicMapEditorOverlayData(
  h3: H3PinResolutionResult,
  options?: BuildPublicMapOverlayOptions
): PublicMapEditorOverlayData {
  const MAX_TRANSPORT = 160;
  const MAX_CARTIER = 200;
  const transport: PublicMapPoiPoint[] = [];
  const seenTransport = new Set<string>();
  const cartier: PublicMapPoiPoint[] = [];
  const seenCartier = new Set<string>();

  const pushPoi = (poi: GeoPoiItem | undefined | null) => {
    if (!poi || !Number.isFinite(poi.lat) || !Number.isFinite(poi.lng)) return;
    if (poi.lat === 0 && poi.lng === 0) return;
    const cleanName = String(poi.name || "").trim();
    if (!cleanName) return;
    const isTransport = poi.kind === "transport" || VALID_TRANSPORT_CATEGORIES.has(poi.category);
    if (isTransport) {
      if (!VALID_TRANSPORT_CATEGORIES.has(poi.category) || transport.length >= MAX_TRANSPORT) return;
      const dedupeKey = `${poi.category}:${cleanName.toLowerCase()}:${poi.lat.toFixed(4)},${poi.lng.toFixed(4)}`;
      if (seenTransport.has(dedupeKey)) return;
      seenTransport.add(dedupeKey);
      const cleanLines = Array.isArray(poi.lines)
        ? Array.from(new Set(poi.lines.map((l) => String(l || "").trim()).filter(Boolean))).slice(0, 12)
        : undefined;
      transport.push({
        id: String(poi.id || `${poi.category}_${transport.length}`).slice(0, 64),
        kind: "transport",
        category: poi.category,
        name: cleanName.slice(0, 120),
        lat: Number(poi.lat.toFixed(6)),
        lng: Number(poi.lng.toFixed(6)),
        ...(cleanLines && cleanLines.length > 0 ? { lines: cleanLines } : {}),
      });
    } else {
      if (!VALID_CARTIER_CATEGORIES.has(poi.category) || cartier.length >= MAX_CARTIER) return;
      const dedupeKey = `${poi.category}:${cleanName.toLowerCase()}:${poi.lat.toFixed(4)},${poi.lng.toFixed(4)}`;
      if (seenCartier.has(dedupeKey)) return;
      seenCartier.add(dedupeKey);
      cartier.push({
        id: String(poi.id || `${poi.category}_${cartier.length}`).slice(0, 64),
        kind: "cartier",
        category: poi.category,
        name: cleanName.slice(0, 120),
        lat: Number(poi.lat.toFixed(6)),
        lng: Number(poi.lng.toFixed(6)),
      });
    }
  };

  // 1. Always include every auto-filled Transport & Cartier POI from H3 resolution
  for (const meta of TRANSPORT_CATEGORY_META) {
    for (const entry of h3.transportItems?.[meta.id] || []) {
      pushPoi(entry?.item);
    }
  }
  for (const meta of CARTIER_CATEGORY_META) {
    for (const entry of h3.cartierItems?.[meta.id] || []) {
      pushPoi(entry?.item);
    }
  }

  // 2. Also include ALL Map Editor POIs inside the area circle around the location
  const cLat = options?.areaCenterLat;
  const cLng = options?.areaCenterLng;
  if (
    Array.isArray(options?.cityPois) &&
    options.cityPois.length > 0 &&
    typeof cLat === "number" &&
    typeof cLng === "number" &&
    Number.isFinite(cLat) &&
    Number.isFinite(cLng) &&
    (cLat !== 0 || cLng !== 0)
  ) {
    const effectiveRadius = Math.max(260, Math.min(2200, Number(options.areaRadiusMeters || 350)));
    const latMargin = (effectiveRadius + 150) / 111_000;
    const lngMargin = latMargin / Math.max(0.2, Math.cos((cLat * Math.PI) / 180));

    const inArea: Array<{ poi: GeoPoiItem; dist: number }> = [];
    for (const poi of options.cityPois) {
      if (!poi || !Number.isFinite(poi.lat) || !Number.isFinite(poi.lng)) continue;
      if (Math.abs(poi.lat - cLat) > latMargin || Math.abs(poi.lng - cLng) > lngMargin) continue;
      const dist = simpleHaversineMeters(cLat, cLng, poi.lat, poi.lng);
      if (dist <= effectiveRadius) {
        inArea.push({ poi, dist });
      }
    }
    inArea.sort((a, b) => a.dist - b.dist);
    for (const { poi } of inArea) {
      pushPoi(poi);
    }
  }

  const nbCenter =
    h3.zoneCenter && Number.isFinite(h3.zoneCenter.lat) && Number.isFinite(h3.zoneCenter.lng)
      ? {
          lat: Number(h3.zoneCenter.lat.toFixed(6)),
          lng: Number(h3.zoneCenter.lng.toFixed(6)),
        }
      : undefined;

  return {
    imported: true,
    importedAt: new Date().toISOString(),
    ...(h3.cityName ? { cityName: String(h3.cityName).trim().slice(0, 80) } : {}),
    ...(h3.zoneName ? { zoneName: String(h3.zoneName).trim().slice(0, 120) } : {}),
    ...(nbCenter ? { neighborhoodCenter: nbCenter } : {}),
    transport,
    cartier,
  };
}

/**
 * Validates and sanitizes an untrusted/stored `PublicMapEditorOverlayData` payload so only
 * strictly public-safe Map Editor transport & cartier POIs are exposed on `/share/:id`.
 */
export function sanitizePublicMapEditorOverlayData(
  raw: unknown
): PublicMapEditorOverlayData | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, any>;
  if (obj.imported !== true) return undefined;

  const sanitizePointList = (
    list: unknown,
    expectedKind: GeoPoiKind,
    validCats: Set<string>,
    maxLen: number
  ): PublicMapPoiPoint[] => {
    if (!Array.isArray(list)) return [];
    const out: PublicMapPoiPoint[] = [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const cat = String(item.category || "").trim();
      const name = String(item.name || "").trim();
      const lat = Number(item.lat);
      const lng = Number(item.lng);
      if (!validCats.has(cat) || !name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      if (lat === 0 && lng === 0) continue;
      const lines =
        expectedKind === "transport" && Array.isArray(item.lines)
          ? item.lines
              .map((l: unknown) => String(l || "").trim().slice(0, 24))
              .filter(Boolean)
              .slice(0, 12)
          : undefined;
      out.push({
        id: String(item.id || `${cat}_${out.length}`).slice(0, 64),
        kind: expectedKind,
        category: cat as GeoPoiCategory,
        name: name.slice(0, 120),
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        ...(lines && lines.length > 0 ? { lines } : {}),
      });
      if (out.length >= maxLen) break;
    }
    return out;
  };

  const nbRaw = obj.neighborhoodCenter;
  const nbLat = Number(nbRaw?.lat);
  const nbLng = Number(nbRaw?.lng);
  const neighborhoodCenter =
    nbRaw && Number.isFinite(nbLat) && Number.isFinite(nbLng) && (nbLat !== 0 || nbLng !== 0)
      ? { lat: Number(nbLat.toFixed(6)), lng: Number(nbLng.toFixed(6)) }
      : undefined;

  const transport = sanitizePointList(obj.transport, "transport", VALID_TRANSPORT_CATEGORIES, 160);
  const cartier = sanitizePointList(obj.cartier, "cartier", VALID_CARTIER_CATEGORIES, 200);

  return {
    imported: true,
    importedAt:
      typeof obj.importedAt === "string" && obj.importedAt.trim()
        ? obj.importedAt.trim().slice(0, 64)
        : "",
    ...(typeof obj.cityName === "string" && obj.cityName.trim()
      ? { cityName: obj.cityName.trim().slice(0, 80) }
      : {}),
    ...(typeof obj.zoneName === "string" && obj.zoneName.trim()
      ? { zoneName: obj.zoneName.trim().slice(0, 120) }
      : {}),
    ...(neighborhoodCenter ? { neighborhoodCenter } : {}),
    transport,
    cartier,
  };
}
