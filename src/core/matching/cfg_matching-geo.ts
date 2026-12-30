import { clampApproximateRadius } from "../../utils/locationPrivacyUtils";
import type {
  MatchingWorkspaceCerereSummary,
  MatchingWorkspacePropertySummary,
} from "./typ_matching";

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface ResolvedPropertyMapPosition {
  lat: number;
  lng: number;
  precision: "exact" | "approximate" | "zone_estimated";
  radiusMeters?: number;
  zoneLabel: string;
}

export interface CerereTargetHalo {
  key: string;
  label: string;
  lat: number;
  lng: number;
  radiusMeters: number;
}

export const DEFAULT_ROMANIA_CENTER: GeoPoint = {
  lat: 44.4396,
  lng: 26.0963,
};

function normalizeGeoKey(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-_./]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function fnv1aHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Deterministic centroid lookup for major Bucharest neighborhoods, Ilfov localities,
 * and Romanian cities. Used for Cerere target halos and zone-estimated fallback pins
 * whenever a listing does not yet have manual GPS coordinates.
 */
const ROMANIA_CITY_CENTROIDS: Record<string, GeoPoint> = {
  bucuresti: { lat: 44.4396, lng: 26.0963 },
  bucharest: { lat: 44.4396, lng: 26.0963 },
  ilfov: { lat: 44.525, lng: 26.12 },
  "cluj napoca": { lat: 46.7712, lng: 23.6236 },
  cluj: { lat: 46.7712, lng: 23.6236 },
  timisoara: { lat: 45.7489, lng: 21.2087 },
  iasi: { lat: 47.1585, lng: 27.6014 },
  brasov: { lat: 45.6579, lng: 25.6012 },
  constanta: { lat: 44.1598, lng: 28.6348 },
  sibiu: { lat: 45.7983, lng: 24.1256 },
  oradea: { lat: 47.0465, lng: 21.9189 },
  craiova: { lat: 44.3302, lng: 23.7949 },
  ploiesti: { lat: 44.9462, lng: 26.0254 },
  arad: { lat: 46.1866, lng: 21.3123 },
  pitesti: { lat: 44.8565, lng: 24.8692 },
  galati: { lat: 45.4353, lng: 28.008 },
  bacau: { lat: 46.567, lng: 26.9146 },
  "targu mures": { lat: 46.5386, lng: 24.5575 },
  suceava: { lat: 47.6635, lng: 26.2732 },
  "baia mare": { lat: 47.6567, lng: 23.585 },
  buzau: { lat: 45.15, lng: 26.8333 },
  voluntari: { lat: 44.4922, lng: 26.1886 },
  "popesti leordeni": { lat: 44.3806, lng: 26.1714 },
  bragadiru: { lat: 44.37, lng: 25.9781 },
  chiajna: { lat: 44.4597, lng: 25.9772 },
  otopeni: { lat: 44.5494, lng: 26.0706 },
  corbeanca: { lat: 44.5986, lng: 26.0408 },
  mogosoaia: { lat: 44.5289, lng: 25.9989 },
  tunari: { lat: 44.5519, lng: 26.1433 },
  pantelimon: { lat: 44.453, lng: 26.2044 },
  chitila: { lat: 44.5067, lng: 25.9844 },
  magurele: { lat: 44.3497, lng: 26.0308 },
};

const BUCHAREST_ZONE_CENTROIDS: Record<string, GeoPoint> = {
  // North & Business
  aviatiei: { lat: 44.4822, lng: 26.0985 },
  herastrau: { lat: 44.4766, lng: 26.0853 },
  nordului: { lat: 44.4795, lng: 26.0888 },
  "soseaua nordului": { lat: 44.4795, lng: 26.0888 },
  pipera: { lat: 44.4985, lng: 26.1268 },
  "iancu nicolae": { lat: 44.5138, lng: 26.1125 },
  baneasa: { lat: 44.4975, lng: 26.0792 },
  sisesti: { lat: 44.5082, lng: 26.0491 },
  straulesti: { lat: 44.5015, lng: 26.0372 },
  "bucurestii noi": { lat: 44.4872, lng: 26.0405 },
  damaroaia: { lat: 44.4895, lng: 26.0585 },
  pajura: { lat: 44.4812, lng: 26.0558 },
  jiului: { lat: 44.481, lng: 26.0445 },
  "bd gloriei": { lat: 44.4888, lng: 26.045 },
  "bd laminorului": { lat: 44.4958, lng: 26.0352 },
  petricani: { lat: 44.4874, lng: 26.1185 },
  "barbu vacarescu": { lat: 44.4675, lng: 26.1068 },
  floreasca: { lat: 44.4648, lng: 26.0986 },
  primaverii: { lat: 44.4682, lng: 26.0912 },
  aviatorilor: { lat: 44.4658, lng: 26.0865 },
  dorobanti: { lat: 44.4585, lng: 26.0942 },
  "p ta dorobanti": { lat: 44.4608, lng: 26.0942 },
  beller: { lat: 44.4615, lng: 26.0968 },
  capitale: { lat: 44.4602, lng: 26.0884 },
  kiseleff: { lat: 44.4638, lng: 26.0794 },
  "arcul de triumf": { lat: 44.4672, lng: 26.0781 },
  casin: { lat: 44.4678, lng: 26.0715 },
  agronomie: { lat: 44.4712, lng: 26.0695 },
  "p ta presei libere": { lat: 44.4785, lng: 26.0718 },
  domenii: { lat: 44.4665, lng: 26.0642 },
  "1 mai": { lat: 44.4658, lng: 26.0575 },
  chibrit: { lat: 44.4715, lng: 26.0535 },
  clabucet: { lat: 44.4688, lng: 26.0568 },
  turda: { lat: 44.4602, lng: 26.0645 },
  "banu manta": { lat: 44.4545, lng: 26.0732 },
  clucerului: { lat: 44.4615, lng: 26.0748 },
  televiziune: { lat: 44.4636, lng: 26.0908 },
  "lacul tei": { lat: 44.4642, lng: 26.1155 },
  tei: { lat: 44.4612, lng: 26.1185 },
  "teiul doamnei": { lat: 44.4622, lng: 26.1255 },
  "parcul circului": { lat: 44.4562, lng: 26.1105 },
  "doamna ghica": { lat: 44.4598, lng: 26.1358 },
  colentina: { lat: 44.4648, lng: 26.1435 },
  andronache: { lat: 44.4765, lng: 26.1538 },
  fundeni: { lat: 44.4615, lng: 26.1618 },
  nord: { lat: 44.482, lng: 26.088 },
  "nord est": { lat: 44.478, lng: 26.135 },
  "nord vest": { lat: 44.482, lng: 26.042 },

  // Central & Ultracentral
  victoriei: { lat: 44.4522, lng: 26.0862 },
  "p ta victoriei": { lat: 44.4522, lng: 26.0862 },
  "calea victoriei": { lat: 44.4425, lng: 26.0935 },
  titulescu: { lat: 44.4508, lng: 26.0772 },
  basarab: { lat: 44.4502, lng: 26.0682 },
  "gara de nord": { lat: 44.4465, lng: 26.0742 },
  grivita: { lat: 44.4535, lng: 26.0705 },
  romana: { lat: 44.4468, lng: 26.0972 },
  "p ta romana": { lat: 44.4468, lng: 26.0972 },
  amzei: { lat: 44.4445, lng: 26.0942 },
  "p ta amzei": { lat: 44.4445, lng: 26.0942 },
  lahovari: { lat: 44.4462, lng: 26.0998 },
  magheru: { lat: 44.4428, lng: 26.0992 },
  dacia: { lat: 44.4488, lng: 26.1052 },
  polona: { lat: 44.4495, lng: 26.1032 },
  eminescu: { lat: 44.4502, lng: 26.1058 },
  "gradina icoanei": { lat: 44.4448, lng: 26.1045 },
  batistei: { lat: 44.4395, lng: 26.1038 },
  universitate: { lat: 44.4356, lng: 26.1025 },
  "p ta universitatii": { lat: 44.4356, lng: 26.1025 },
  rosetti: { lat: 44.4368, lng: 26.1072 },
  "p ta rosetti": { lat: 44.4368, lng: 26.1072 },
  armeneasca: { lat: 44.4382, lng: 26.1102 },
  "sala palatului": { lat: 44.4392, lng: 26.0952 },
  cismigiu: { lat: 44.4365, lng: 26.0908 },
  "stirbei voda": { lat: 44.4408, lng: 26.0872 },
  brezoianu: { lat: 44.4352, lng: 26.0942 },
  "regina elisabeta": { lat: 44.4348, lng: 26.0955 },
  kogalniceanu: { lat: 44.4342, lng: 26.0882 },
  "p ta operei": { lat: 44.4345, lng: 26.0792 },
  "calea plevnei": { lat: 44.4395, lng: 26.0772 },
  plevnei: { lat: 44.4395, lng: 26.0772 },
  "centrul istoric": { lat: 44.4315, lng: 26.1012 },
  lipscani: { lat: 44.4318, lng: 26.1008 },
  unirii: { lat: 44.4268, lng: 26.1025 },
  "p ta unirii": { lat: 44.4268, lng: 26.1025 },
  "centrul civic": { lat: 44.4262, lng: 26.1088 },
  central: { lat: 44.436, lng: 26.101 },
  ultracentral: { lat: 44.4385, lng: 26.0995 },
  "natiunile unite": { lat: 44.4292, lng: 26.0968 },
  mitropolie: { lat: 44.4242, lng: 26.0978 },
  "stefan cel mare": { lat: 44.4528, lng: 26.1092 },
  lizeanu: { lat: 44.4525, lng: 26.1155 },
  obor: { lat: 44.4495, lng: 26.1248 },
  "bucur obor": { lat: 44.4495, lng: 26.1248 },
  mosilor: { lat: 44.4425, lng: 26.1165 },
  "foisorul de foc": { lat: 44.4402, lng: 26.1205 },
  ferdinand: { lat: 44.4435, lng: 26.1268 },
  "pache protopopescu": { lat: 44.4395, lng: 26.1262 },
  iancului: { lat: 44.4412, lng: 26.1355 },
  "matei voievod": { lat: 44.4388, lng: 26.1312 },
  "vatra luminoasa": { lat: 44.4398, lng: 26.1445 },

  // East & South-East
  muncii: { lat: 44.4318, lng: 26.1382 },
  "p ta muncii": { lat: 44.4318, lng: 26.1382 },
  decebal: { lat: 44.4302, lng: 26.1322 },
  "alba iulia": { lat: 44.4285, lng: 26.1248 },
  "p ta alba iulia": { lat: 44.4285, lng: 26.1248 },
  "calea calarasilor": { lat: 44.4322, lng: 26.1225 },
  "mihai bravu": { lat: 44.4248, lng: 26.1315 },
  dristor: { lat: 44.4192, lng: 26.1408 },
  "baba novac": { lat: 44.4258, lng: 26.1462 },
  "campia libertatii": { lat: 44.4282, lng: 26.1518 },
  titan: { lat: 44.4242, lng: 26.1618 },
  "balta alba": { lat: 44.4212, lng: 26.1655 },
  "nicolae grigorescu": { lat: 44.4138, lng: 26.1592 },
  salajan: { lat: 44.4148, lng: 26.1658 },
  ozana: { lat: 44.4092, lng: 26.1782 },
  "1 decembrie 1918": { lat: 44.4112, lng: 26.1735 },
  "theodor pallady": { lat: 44.4105, lng: 26.1858 },
  pallady: { lat: 44.4105, lng: 26.1858 },
  "nicolae teclu": { lat: 44.4085, lng: 26.1952 },
  "costin georgian": { lat: 44.4352, lng: 26.1695 },
  basarabia: { lat: 44.4355, lng: 26.1562 },
  chisinau: { lat: 44.4388, lng: 26.1595 },
  socului: { lat: 44.4425, lng: 26.1635 },
  morarilor: { lat: 44.4418, lng: 26.1745 },
  "liviu rebreanu": { lat: 44.4202, lng: 26.1558 },
  "camil ressu": { lat: 44.4158, lng: 26.1485 },
  fizicienilor: { lat: 44.4115, lng: 26.1515 },
  vitan: { lat: 44.4158, lng: 26.1315 },
  "vitan mall": { lat: 44.4202, lng: 26.1268 },
  "vitan barzesti": { lat: 44.3982, lng: 26.1445 },
  "vitanul nou": { lat: 44.4125, lng: 26.1355 },
  dudesti: { lat: 44.4235, lng: 26.1288 },
  "nerva traian": { lat: 44.4215, lng: 26.1188 },
  "octavian goga": { lat: 44.4232, lng: 26.1155 },
  "splaiul unirii": { lat: 44.4165, lng: 26.1215 },
  est: { lat: 44.428, lng: 26.162 },
  "sud est": { lat: 44.408, lng: 26.165 },

  // South
  "timpuri noi": { lat: 44.4168, lng: 26.1132 },
  tineretului: { lat: 44.4138, lng: 26.1052 },
  cantemir: { lat: 44.4215, lng: 26.1045 },
  marasesti: { lat: 44.4218, lng: 26.1078 },
  "parcul carol": { lat: 44.4148, lng: 26.0962 },
  vacaresti: { lat: 44.4045, lng: 26.1255 },
  brancoveanu: { lat: 44.3978, lng: 26.1088 },
  "eroii revolutiei": { lat: 44.4042, lng: 26.0965 },
  oltenitei: { lat: 44.3985, lng: 26.1165 },
  "serban voda": { lat: 44.4105, lng: 26.1005 },
  viilor: { lat: 44.4125, lng: 26.0888 },
  pieptanari: { lat: 44.4045, lng: 26.0912 },
  giurgiului: { lat: 44.3935, lng: 26.0955 },
  progresul: { lat: 44.3845, lng: 26.0952 },
  berceni: { lat: 44.3868, lng: 26.1235 },
  "aparatorii patriei": { lat: 44.3792, lng: 26.1352 },
  "alexandru obregia": { lat: 44.3878, lng: 26.1292 },
  metalurgiei: { lat: 44.3738, lng: 26.1268 },
  "p ta resita": { lat: 44.3845, lng: 26.1142 },
  sud: { lat: 44.391, lng: 26.112 },

  // West & South-West
  cotroceni: { lat: 44.4328, lng: 26.0685 },
  panduri: { lat: 44.4265, lng: 26.0695 },
  "13 septembrie": { lat: 44.4222, lng: 26.0725 },
  sebastian: { lat: 44.4175, lng: 26.0715 },
  rahova: { lat: 44.4095, lng: 26.0705 },
  ferentari: { lat: 44.3988, lng: 26.0752 },
  alexandriei: { lat: 44.4055, lng: 26.0625 },
  antiaeriana: { lat: 44.4135, lng: 26.0545 },
  ghencea: { lat: 44.4152, lng: 26.0468 },
  "prelungirea ghencea": { lat: 44.4155, lng: 26.0185 },
  "drumul taberei": { lat: 44.4225, lng: 26.0345 },
  "valea ialomitei": { lat: 44.4192, lng: 26.0268 },
  "valea oltului": { lat: 44.4215, lng: 26.0205 },
  compozitorilor: { lat: 44.4258, lng: 26.0445 },
  "drumul sarii": { lat: 44.4242, lng: 26.0575 },
  "trafic greu": { lat: 44.4195, lng: 26.0825 },
  politehnica: { lat: 44.4358, lng: 26.0545 },
  grozavesti: { lat: 44.4425, lng: 26.0608 },
  regie: { lat: 44.4455, lng: 26.0575 },
  crangasi: { lat: 44.4518, lng: 26.0472 },
  "lacul morii": { lat: 44.4528, lng: 26.0365 },
  giulesti: { lat: 44.4578, lng: 26.0495 },
  lujerului: { lat: 44.4342, lng: 26.0345 },
  militari: { lat: 44.4348, lng: 26.0195 },
  gorjului: { lat: 44.4342, lng: 26.0218 },
  "p ta gorjului": { lat: 44.4342, lng: 26.0218 },
  veteranilor: { lat: 44.4342, lng: 26.0288 },
  pacii: { lat: 44.4338, lng: 26.0042 },
  apusului: { lat: 44.4352, lng: 26.0112 },
  uverturii: { lat: 44.4398, lng: 26.0335 },
  virtutii: { lat: 44.4418, lng: 26.0405 },
  timisoara: { lat: 44.4285, lng: 26.0392 },
  "splaiul independentei": { lat: 44.4388, lng: 26.0685 },
  vest: { lat: 44.432, lng: 26.032 },
  "sud vest": { lat: 44.412, lng: 26.052 },
};

export function lookupBucharestZoneOnlyCentroid(zone?: string): GeoPoint | null {
  const zKey = normalizeGeoKey(zone || "");
  if (!zKey) return null;
  if (BUCHAREST_ZONE_CENTROIDS[zKey]) return BUCHAREST_ZONE_CENTROIDS[zKey];
  for (const [k, pt] of Object.entries(BUCHAREST_ZONE_CENTROIDS)) {
    if (k.length >= 4 && (zKey.includes(k) || k.includes(zKey))) {
      return pt;
    }
  }
  return null;
}

export function lookupGeoCentroid(zone?: string, city?: string): GeoPoint | null {
  const zKey = normalizeGeoKey(zone || "");
  if (zKey) {
    if (BUCHAREST_ZONE_CENTROIDS[zKey]) return BUCHAREST_ZONE_CENTROIDS[zKey];
    if (ROMANIA_CITY_CENTROIDS[zKey]) return ROMANIA_CITY_CENTROIDS[zKey];
    // Partial prefix/contains match for compound labels like "Aviației - Herăstrău" or "Zona Pipera"
    for (const [k, pt] of Object.entries(BUCHAREST_ZONE_CENTROIDS)) {
      if (k.length >= 4 && (zKey.includes(k) || k.includes(zKey))) {
        return pt;
      }
    }
  }

  const cKey = normalizeGeoKey(city || "");
  if (cKey) {
    if (ROMANIA_CITY_CENTROIDS[cKey]) return ROMANIA_CITY_CENTROIDS[cKey];
    for (const [k, pt] of Object.entries(ROMANIA_CITY_CENTROIDS)) {
      if (k.length >= 4 && (cKey.includes(k) || k.includes(cKey))) {
        return pt;
      }
    }
  }

  return null;
}

function applyDeterministicJitter(base: GeoPoint, seed: string, minMeters = 45, maxMeters = 190): GeoPoint {
  const h1 = fnv1aHash(`brokr:radar:a:${seed}`);
  const h2 = fnv1aHash(`brokr:radar:d:${seed}`);
  const angle = ((h1 % 3600) / 3600) * Math.PI * 2;
  const dist = minMeters + ((h2 % 1000) / 1000) * (maxMeters - minMeters);
  const metersPerDegLat = 111_320;
  const metersPerDegLng = Math.max(10_000, 111_320 * Math.cos((base.lat * Math.PI) / 180));
  return {
    lat: Number((base.lat + (Math.sin(angle) * dist) / metersPerDegLat).toFixed(6)),
    lng: Number((base.lng + (Math.cos(angle) * dist) / metersPerDegLng).toFixed(6)),
  };
}

export function haversineDistanceMeters(a: GeoPoint, b: GeoPoint): number {
  const R = 6_371_000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return Math.round(2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

export function formatDistanceShort(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters) || meters < 0) {
    return "";
  }
  if (meters < 1000) {
    return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

export function hasExactPropertyStreetAddress(
  property: Pick<MatchingWorkspacePropertySummary, "strada" | "numar" | "bloc">
): boolean {
  const street = String(property.strada || "").trim();
  const num = String(property.numar || "").trim();
  const bloc = String(property.bloc || "").trim();
  return Boolean(street && (num || bloc));
}

export function buildExactPropertyAddressQuery(
  property: Pick<
    MatchingWorkspacePropertySummary,
    "strada" | "numar" | "bloc" | "zone" | "zoneList" | "city"
  >
): string | null {
  if (!hasExactPropertyStreetAddress(property)) return null;
  const streetLine = [
    String(property.strada || "").trim(),
    String(property.numar || "").trim(),
    property.bloc ? `Bloc ${String(property.bloc).trim()}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const zone =
    (Array.isArray(property.zoneList) && property.zoneList[0]) || property.zone || "";
  const city = property.city || "București";
  return [streetLine, zone, city, "România"].filter(Boolean).join(", ");
}

export function resolvePropertyMapPosition(
  property: MatchingWorkspacePropertySummary,
  geocodedExactCoords?: GeoPoint | null
): ResolvedPropertyMapPosition | null {
  const primaryZone =
    (Array.isArray(property.zoneList) && property.zoneList[0]) ||
    property.zone ||
    property.city ||
    "Zonă";

  const hasExact =
    typeof property.latitude === "number" &&
    typeof property.longitude === "number" &&
    Number.isFinite(property.latitude) &&
    Number.isFinite(property.longitude) &&
    property.latitude !== 0 &&
    property.longitude !== 0;

  const hasApprox =
    typeof property.approxLatitude === "number" &&
    typeof property.approxLongitude === "number" &&
    Number.isFinite(property.approxLatitude) &&
    Number.isFinite(property.approxLongitude) &&
    property.approxLatitude !== 0 &&
    property.approxLongitude !== 0;

  // 1. Internal CRM & Matching ALWAYS reflect the exact location set in Details > Location
  //    (external `locationPublishMode` applies strictly to public shares / portals, never hiding the pin internally).
  if (hasExact) {
    return {
      lat: property.latitude as number,
      lng: property.longitude as number,
      precision: "exact",
      zoneLabel: primaryZone,
    };
  }

  // 2. If exact street + number/bloc was entered without saved GPS coordinates, use the geocoded exact point
  if (
    geocodedExactCoords &&
    Number.isFinite(geocodedExactCoords.lat) &&
    Number.isFinite(geocodedExactCoords.lng) &&
    geocodedExactCoords.lat !== 0 &&
    geocodedExactCoords.lng !== 0
  ) {
    return {
      lat: geocodedExactCoords.lat,
      lng: geocodedExactCoords.lng,
      precision: "exact",
      zoneLabel: primaryZone,
    };
  }

  // 3. If only an approximate area center was saved (no exact street/number/pin), render as approximate/zone-estimated
  if (hasApprox) {
    return {
      lat: property.approxLatitude as number,
      lng: property.approxLongitude as number,
      precision: "approximate",
      radiusMeters: clampApproximateRadius(property.approxRadius ?? null),
      zoneLabel: primaryZone,
    };
  }

  // 4. No exact coordinates or street+number -> fall back to zone/city centroid with deterministic jitter
  const candidateZones =
    Array.isArray(property.zoneList) && property.zoneList.length > 0
      ? property.zoneList
      : property.zone
        ? property.zone.split(/[,;]+/).map((s) => s.trim()).filter(Boolean)
        : [];

  let base: GeoPoint | null = null;
  for (const z of candidateZones) {
    base = lookupGeoCentroid(z, property.city);
    if (base) break;
  }
  if (!base) {
    base = lookupGeoCentroid(undefined, property.city);
  }
  if (!base) return null;

  const jittered = applyDeterministicJitter(base, property.id || property.code || primaryZone);
  return {
    lat: jittered.lat,
    lng: jittered.lng,
    precision: "zone_estimated",
    radiusMeters: 380,
    zoneLabel: primaryZone,
  };
}

export function resolveCerereTargetHalos(cerere: MatchingWorkspaceCerereSummary): CerereTargetHalo[] {
  const rawZones =
    Array.isArray(cerere.zoneList) && cerere.zoneList.length > 0
      ? cerere.zoneList
      : cerere.zone
        ? cerere.zone.split(/[,;]+/).map((s) => s.trim()).filter(Boolean)
        : [];

  const halos: CerereTargetHalo[] = [];
  const seen = new Set<string>();

  for (const z of rawZones) {
    const key = normalizeGeoKey(z);
    if (!key || seen.has(key)) continue;
    const pt = lookupGeoCentroid(z, cerere.city);
    if (!pt) continue;
    seen.add(key);
    halos.push({
      key: `${cerere.id}:${key}`,
      label: z,
      lat: pt.lat,
      lng: pt.lng,
      radiusMeters: 700,
    });
  }

  if (halos.length === 0 && cerere.city) {
    const cityPt = lookupGeoCentroid(undefined, cerere.city);
    if (cityPt) {
      halos.push({
        key: `${cerere.id}:city:${normalizeGeoKey(cerere.city)}`,
        label: cerere.city,
        lat: cityPt.lat,
        lng: cityPt.lng,
        radiusMeters: 2200,
      });
    }
  }

  return halos;
}

export function resolveCerereMapPosition(
  cerere: MatchingWorkspaceCerereSummary,
  fallbackPoints?: readonly GeoPoint[]
): { lat: number; lng: number; zoneLabel: string } {
  const halos = resolveCerereTargetHalos(cerere);
  if (halos.length > 0) {
    const primary = halos[0];
    const jittered = applyDeterministicJitter(
      { lat: primary.lat, lng: primary.lng },
      `cerere:${cerere.id || cerere.code || primary.label}`,
      35,
      140
    );
    return {
      lat: jittered.lat,
      lng: jittered.lng,
      zoneLabel: primary.label,
    };
  }

  if (fallbackPoints && fallbackPoints.length > 0) {
    const avgLat = fallbackPoints.reduce((acc, pt) => acc + pt.lat, 0) / fallbackPoints.length;
    const avgLng = fallbackPoints.reduce((acc, pt) => acc + pt.lng, 0) / fallbackPoints.length;
    const jittered = applyDeterministicJitter(
      { lat: avgLat, lng: avgLng },
      `cerere:${cerere.id || cerere.code || "avg"}`,
      35,
      120
    );
    return {
      lat: jittered.lat,
      lng: jittered.lng,
      zoneLabel: cerere.zone || cerere.city || "Zonă",
    };
  }

  const cityBase = lookupGeoCentroid(undefined, cerere.city) || DEFAULT_ROMANIA_CENTER;
  const jittered = applyDeterministicJitter(
    cityBase,
    `cerere:${cerere.id || cerere.code || "default"}`,
    50,
    180
  );
  return {
    lat: jittered.lat,
    lng: jittered.lng,
    zoneLabel: cerere.zone || cerere.city || "București",
  };
}

export function computeDistanceToCerereTargetsMeters(
  cerere: MatchingWorkspaceCerereSummary,
  property: MatchingWorkspacePropertySummary
): number | null {
  const propPos = resolvePropertyMapPosition(property);
  if (!propPos) return null;
  const halos = resolveCerereTargetHalos(cerere);
  if (halos.length === 0) return null;

  let minMeters = Infinity;
  for (const halo of halos) {
    const d = haversineDistanceMeters(propPos, halo);
    if (d < minMeters) minMeters = d;
  }
  return Number.isFinite(minMeters) ? minMeters : null;
}

/**
 * Generates a smooth quadratic Bezier arc between two geographic points
 * for visual Demand -> Supply "Match Beams" on the Match Radar canvas.
 */
export function generateBezierArcPoints(
  from: GeoPoint,
  to: GeoPoint,
  steps = 24,
  curvature = 0.18
): { points: GeoPoint[]; midPoint: GeoPoint } {
  const midLat = (from.lat + to.lat) / 2;
  const midLng = (from.lng + to.lng) / 2;
  const dLat = to.lat - from.lat;
  const dLng = to.lng - from.lng;

  // Perpendicular normal offset so the curve arches gracefully upward/sideways
  const ctrlLat = midLat - dLng * curvature;
  const ctrlLng = midLng + dLat * curvature;

  const points: GeoPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const lat = inv * inv * from.lat + 2 * inv * t * ctrlLat + t * t * to.lat;
    const lng = inv * inv * from.lng + 2 * inv * t * ctrlLng + t * t * to.lng;
    points.push({ lat, lng });
  }

  const apex = {
    lat: 0.25 * from.lat + 0.5 * ctrlLat + 0.25 * to.lat,
    lng: 0.25 * from.lng + 0.5 * ctrlLng + 0.25 * to.lng,
  };
  return { points, midPoint: apex };
}

/**
 * Aggregates Cereri demand vs. Property supply per geographic zone for the
 * "Cerere vs. Ofertă" Opportunity Radar lens (highlighting underserved acquisition hotspots).
 */
export function buildZoneOpportunityBubbles(
  cereri: readonly MatchingWorkspaceCerereSummary[],
  properties: readonly MatchingWorkspacePropertySummary[]
): Array<{
  zoneKey: string;
  zoneLabel: string;
  lat: number;
  lng: number;
  cereriCount: number;
  propertiesCount: number;
  gapScore: number;
  cerereIds: string[];
  propertyIds: string[];
}> {
  const buckets = new Map<
    string,
    {
      zoneKey: string;
      zoneLabel: string;
      lat: number;
      lng: number;
      cerereIds: Set<string>;
      propertyIds: Set<string>;
    }
  >();

  const ensureBucket = (rawLabel: string, city?: string) => {
    const key = normalizeGeoKey(rawLabel);
    if (!key) return null;
    const existing = buckets.get(key);
    if (existing) return existing;
    const pt = lookupGeoCentroid(rawLabel, city);
    if (!pt) return null;
    const created = {
      zoneKey: key,
      zoneLabel: rawLabel.trim(),
      lat: pt.lat,
      lng: pt.lng,
      cerereIds: new Set<string>(),
      propertyIds: new Set<string>(),
    };
    buckets.set(key, created);
    return created;
  };

  for (const cerere of cereri) {
    const zones =
      Array.isArray(cerere.zoneList) && cerere.zoneList.length > 0
        ? cerere.zoneList
        : cerere.zone
          ? cerere.zone.split(/[,;]+/).map((s) => s.trim()).filter(Boolean)
          : [];
    for (const z of zones) {
      const b = ensureBucket(z, cerere.city);
      if (b) b.cerereIds.add(cerere.id);
    }
  }

  for (const prop of properties) {
    const zones =
      Array.isArray(prop.zoneList) && prop.zoneList.length > 0
        ? prop.zoneList
        : prop.zone
          ? prop.zone.split(/[,;]+/).map((s) => s.trim()).filter(Boolean)
          : [];
    for (const z of zones) {
      const b = ensureBucket(z, prop.city);
      if (b) b.propertyIds.add(prop.id);
    }
  }

  return Array.from(buckets.values())
    .map((b) => ({
      zoneKey: b.zoneKey,
      zoneLabel: b.zoneLabel,
      lat: b.lat,
      lng: b.lng,
      cereriCount: b.cerereIds.size,
      propertiesCount: b.propertyIds.size,
      gapScore: b.cerereIds.size - b.propertyIds.size,
      cerereIds: Array.from(b.cerereIds),
      propertyIds: Array.from(b.propertyIds),
    }))
    .sort((a, b) => {
      if (b.gapScore !== a.gapScore) return b.gapScore - a.gapScore;
      return b.cereriCount + b.propertiesCount - (a.cereriCount + a.propertiesCount);
    });
}

