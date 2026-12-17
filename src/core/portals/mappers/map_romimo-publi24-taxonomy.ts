/**
 * Pure, deterministic mapper & pre-flight validator between BROKR's canonical
 * property model / Add Property form fields and the Romimo / Publi24 Import API V2
 * (`SaveArticleDto`).
 *
 * Verified against live Swagger V2 (`services.romimo.ro/swagger/v2/swagger.json`),
 * `/api/Resources/Categories`, `/api/Resources/Properties`, and official Excel specs.
 */

import type {
  CanonicalPropertySpecs,
  PortalCredentialsPayload,
  PortalValidationIssue,
  PortalValidationResult,
} from "../typ_portal-provider";
import { resolvePublishableLocation } from "../../../utils/locationPrivacyUtils";

export interface RomimoPropertyKeyValue {
  key: string;
  value: string;
}

export interface RomimoPictureDto {
  url: string;
  rank: number;
}

export interface RomimoSaveArticleDto {
  user: {
    email: string;
  };
  ad: {
    active: boolean;
    promoted: boolean;
    externalid: string;
    category: number;
    price: number;
    negotiable?: boolean;
    currency: "EUR" | "RON";
    title: string;
    text: string;
    validFrom: string;
    validTo: string;
  };
  contact: {
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    allowWhatsApp: boolean;
  };
  location: {
    countyName: string;
    cityName: string;
    areaName?: string;
    latitude?: number;
    longitude?: number;
  };
  properties: RomimoPropertyKeyValue[];
  pictures: RomimoPictureDto[];
}

export interface RomimoLocationResolved {
  countyName: string;
  cityName: string;
  areaName?: string;
}

export interface RomimoPropertySpec {
  key: string;
  description?: string;
  multipleValuesAllowed?: boolean;
  valueType?: string;
  isRequired?: boolean;
  predefinedValues?: string[] | null;
  multipleValuesSeparator?: string | null;
}

export interface RomimoResolvedContact {
  name?: string;
  email?: string;
  phone?: string;
}

export interface RomimoPublishOptions {
  active?: boolean;
  promoted?: boolean;
  allowWhatsApp?: boolean;
  negotiable?: boolean;
  validityDays?: number;
  resolvedLocation?: RomimoLocationResolved;
  resolvedContact?: RomimoResolvedContact;
  allowedPropertySpecs?: RomimoPropertySpec[];
  resolvedPictures?: RomimoPictureDto[];
  publicBaseUrl?: string;
}

export const ROMIMO_LIMITS = {
  USER_EMAIL_MAX: 120,
  CONTACT_NAME_MAX: 100,
  CONTACT_EMAIL_MAX: 50,
  CONTACT_PHONE_MAX: 50,
  EXTERNAL_ID_MAX: 30,
  TITLE_MAX: 100,
  TEXT_MAX: 8000,
  MAX_PICTURES: 20,
  MAX_PRICE: 1_000_000_000,
  DEFAULT_VALIDITY_DAYS: 365,
} as const;

export function stripDiacritics(input: string): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export function normKey(input: string): string {
  return stripDiacritics(input).toLowerCase();
}

function asArray(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.map((v) => String(v || "").trim()).filter(Boolean);
  }
  if (typeof val === "string" && val.trim()) {
    return val
      .split(/[,;|]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function parseFirstNum(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  const s = String(val ?? "").trim();
  if (!s) return null;
  const m = s.match(/\d+(?:[.,]\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function smartTrim(text: string, maxLen: number): string {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(" ");
  if (lastSpace > Math.floor(maxLen * 0.6)) {
    return cut.slice(0, lastSpace).trim();
  }
  return cut.trim();
}

/**
 * Resolves BROKR canonical transaction + category + room count + subcategories
 * into Romimo Import API V2 integer Category ID.
 */
export function resolveRomimoCategoryId(
  canonical: CanonicalPropertySpecs,
  rawProperty?: Record<string, any>
): number {
  const isRent = canonical.transactionType === "rent";
  const criterii = rawProperty?.criteriiFormular || {};
  const crm = rawProperty?.extractedData?.crmData || {};
  const subRaw = normKey(
    `${criterii?.terenCategorie || ""} ${criterii?.terenClasificare || ""} ${criterii?.comercialCategorie || ""} ${rawProperty?.categoria || ""} ${crm?.general?.categorie || ""}`
  );

  // Studio / Garsonieră
  if (canonical.category === "studio") {
    return isRent ? 318 : 343;
  }

  // Apartments by room count (1..6)
  if (canonical.category === "apartment") {
    const rooms = canonical.roomsCount ?? 2;
    if (isRent) {
      if (rooms <= 1) return 312;
      if (rooms === 2) return 313;
      if (rooms === 3) return 314;
      if (rooms === 4) return 315;
      if (rooms === 5) return 316;
      return 317;
    } else {
      if (rooms <= 1) return 337;
      if (rooms === 2) return 338;
      if (rooms === 3) return 339;
      if (rooms === 4) return 340;
      if (rooms === 5) return 341;
      return 342;
    }
  }

  // Houses / Villas
  if (canonical.category === "house_villa") {
    if (!isRent && subRaw.includes("vacanta")) return 345;
    return isRent ? 44 : 347;
  }

  // Land
  if (canonical.category === "land") {
    if (subRaw.includes("agricol")) return isRent ? 326 : 351;
    if (subRaw.includes("livad")) return isRent ? 324 : 349;
    if (subRaw.includes("padur")) return isRent ? 325 : 350;
    if (subRaw.includes("gradin")) return isRent ? 323 : 348;
    if (subRaw.includes("industrial")) return isRent ? 328 : 353;
    if (subRaw.includes("extravilan")) return isRent ? 327 : 352;
    if (subRaw.includes("construct") || subRaw.includes("casa")) return isRent ? 330 : 355;
    return isRent ? 329 : 354; // teren intravilan default
  }

  // Offices
  if (canonical.category === "office") {
    return isRent ? 331 : 356;
  }

  // Industrial / Warehouse
  if (canonical.category === "industrial") {
    if (subRaw.includes("depozit")) return isRent ? 332 : 357;
    return isRent ? 333 : 358; // hala industriala
  }

  // Commercial / Hotel / Pensiune
  if (canonical.category === "commercial" || subRaw.includes("hotel") || subRaw.includes("pensiun")) {
    if (subRaw.includes("pensiun")) return isRent ? 335 : 360;
    if (subRaw.includes("hotel") || subRaw.includes("motel")) return isRent ? 334 : 359;
    return isRent ? 336 : 361; // spatiu comercial
  }

  return isRent ? 313 : 338;
}

function mapRoomNoValue(rooms: number | null): string | null {
  if (!rooms || rooms < 1) return null;
  if (rooms === 1) return "1 camera";
  if (rooms === 2) return "2 camere";
  if (rooms === 3) return "3 camere";
  if (rooms === 4) return "4 camere";
  if (rooms === 5) return "5 camere";
  return "6 camere sau mai multe";
}

function resolveRoomNoForCategory(
  categoryId: number,
  canonical: CanonicalPropertySpecs
): string | null {
  switch (categoryId) {
    case 312:
    case 318:
    case 337:
    case 343:
      return "1 camera";
    case 313:
    case 338:
      return "2 camere";
    case 314:
    case 339:
      return "3 camere";
    case 315:
    case 340:
      return "4 camere";
    case 316:
    case 341:
      return "5 camere";
    case 317:
    case 342:
      return "6 camere sau mai multe";
    default:
      return mapRoomNoValue(canonical.roomsCount);
  }
}

function resolveRawFloorString(rawProperty?: Record<string, any>): string {
  const criterii = rawProperty?.criteriiFormular || {};
  const carac = rawProperty?.extractedData?.crmData?.caracteristici || {};
  const presConfig = rawProperty?.extractedData?.presentationSections?.configuratie || {};
  return String(
    rawProperty?.floor ||
      (Array.isArray(rawProperty?.selectedFloors) ? rawProperty.selectedFloors[0] : "") ||
      (Array.isArray(criterii?.selectedFloors) ? criterii.selectedFloors[0] : "") ||
      rawProperty?.adresaEtaj ||
      criterii?.adresaEtaj ||
      carac?.detalii?.etaj ||
      carac?.etaj ||
      presConfig?.["Etaj"] ||
      ""
  ).trim();
}

function mapStoreyValue(
  floorNumber: number | null,
  totalFloors: number | null,
  rawFloorStr?: string
): string | null {
  const norm = normKey(rawFloorStr || "");
  if (norm.includes("mansard")) return "Mansarda";
  if (norm.includes("ultim")) return "Ultimul etaj";
  if (norm.includes("demisol") || norm.includes("subsol") || floorNumber === -1) return "Demisol";
  if (norm.includes("parter") || floorNumber === 0) return "Parter";
  if (floorNumber !== null && floorNumber >= 1) {
    if (totalFloors !== null && floorNumber === totalFloors && floorNumber > 20) {
      return "Ultimul etaj";
    }
    const clamped = Math.min(20, floorNumber);
    return `Etaj ${clamped}`;
  }
  return null;
}

function resolveRawPartitioningString(
  canonical: CanonicalPropertySpecs,
  rawProperty?: Record<string, any>
): string {
  const criterii = rawProperty?.criteriiFormular || {};
  const carac = rawProperty?.extractedData?.crmData?.caracteristici || {};
  const presConfig = rawProperty?.extractedData?.presentationSections?.configuratie || {};
  return String(
    canonical.partitioning ||
      rawProperty?.compartimentare ||
      criterii?.compartimentare ||
      carac?.detalii?.compartimentare ||
      carac?.alteDetalii?.compartimentare ||
      carac?.compartimentare ||
      presConfig?.["Compartimentare"] ||
      ""
  ).trim();
}

function mapPartitioningValue(raw?: string): string | null {
  const n = normKey(raw || "");
  if (!n) return null;
  if (n.includes("semidecomand")) return "Semidecomandat";
  if (n.includes("nedecomand")) return "Nedecomandat";
  if (n.includes("decomand")) return "Decomandat";
  if (n.includes("circular")) return "Circular";
  if (n.includes("vagon")) return "Vagon";
  return null;
}

function mapHeatingRequiredValue(rawHeating: string[]): string | null {
  const joined = normKey(rawHeating.join(" "));
  if (!joined) return null;
  if (joined.includes("centrala proprie") || joined.includes("proprie")) return "Centrala proprie";
  if (joined.includes("centrala imobil") || joined.includes("centrala bloc")) return "Centrala bloc";
  if (joined.includes("termofic") || joined.includes("centralizat")) return "Incalzire centralizata";
  if (joined.includes("convector")) return "Convector";
  if (joined.includes("panouri solare") || joined.includes("solar")) return "Panouri solare";
  if (joined.includes("gaz")) return "Gaz";
  if (joined.includes("lemn")) return "Lemn";
  if (joined.includes("cazan")) return "Cazan";
  return "Altele";
}

function mapHeatingSystemValues(rawSystems: string[], rawMethods: string[]): string[] {
  const out = new Set<string>();
  for (const item of [...rawSystems, ...rawMethods]) {
    const n = normKey(item);
    if (n.includes("centrala proprie")) out.add("Centrala proprie");
    if (n.includes("centrala imobil") || n.includes("centrala bloc")) out.add("Centrala imobil");
    if (n.includes("termofic")) out.add("Termoficare");
    if (n.includes("calorifer")) out.add("Calorifere");
    if (n.includes("pardoseal")) out.add("Incalzire prin pardoseala");
    if (n.includes("soba") || n.includes("teracot")) out.add("Soba/Teracota");
  }
  return Array.from(out);
}

function mapClimaValues(rawCooling: string[], rawMethods: string[]): string[] {
  const out = new Set<string>();
  for (const item of [...rawCooling, ...rawMethods]) {
    const n = normKey(item);
    if (n.includes("aer conditionat") || n.includes("split") || n.includes("multisplit")) {
      out.add("Aer conditionat");
    }
    if (n.includes("ventiloconvect")) out.add("Ventiloconvertoare");
    if (n.includes("aeroterm")) out.add("Aeroterme");
  }
  return Array.from(out);
}

function mapInnerStateValue(raw?: string): string | null {
  const n = normKey(raw || "");
  if (!n) return null;
  if (n.includes("necesita") || n.includes("renovar")) return "Necesita renovare";
  if (n.includes("renovat")) return "Renovat";
  if (n.includes("buna") || n.includes("nou") || n.includes("modern")) return "Buna";
  return null;
}

function mapFurnitureValue(raw?: string): string | null {
  const n = normKey(raw || "");
  if (!n) return null;
  if (n.includes("lux")) return "Lux";
  if (n.includes("nemobilat") || n === "fara") return "Nemobilat";
  if (n.includes("partial")) return "Partial";
  if (n.includes("complet") || n.includes("mobilat")) return "Complet";
  return null;
}

function mapGeneralUtilities(rawUtils: string[]): string[] {
  const out = new Set<string>();
  for (const item of rawUtils) {
    const n = normKey(item);
    if (n.includes("apa")) out.add("Apa");
    if (n.includes("canal")) out.add("Canalizare");
    if (n.includes("curent") || n.includes("electric")) out.add("Curent");
    if (n.includes("gaz")) out.add("Gaz");
    if (n.includes("catv") || n.includes("cablu")) out.add("CATV");
    if (n.includes("telefon")) out.add("Telefon");
  }
  return Array.from(out);
}

function mapMultiFromAllowlist(rawValues: string[], allowlist: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of rawValues) {
    const nr = normKey(raw);
    if (!nr) continue;
    for (const candidate of allowlist) {
      const nc = normKey(candidate);
      if (nr === nc || nr.includes(nc) || nc.includes(nr)) {
        out.add(candidate);
      }
    }
  }
  return Array.from(out);
}

const ROMIMO_WINDOWS = ["Aluminiu", "Lemn", "PVC"] as const;
const ROMIMO_DOOROUT = ["Lemn", "Metal", "Pal", "Parchet", "PVC"] as const;
const ROMIMO_DOORIN = ["Celulare", "Lemn", "Panel", "PVC", "Sticla"] as const;
const ROMIMO_INSULATION = ["Bloc izolat termic", "Exterior", "Interior"] as const;
const ROMIMO_FLOORING = ["Dusumea", "Gresie", "Linoleum", "Marmura", "Mocheta", "Parchet"] as const;
const ROMIMO_WALLS = ["Faianta", "Huma", "Lambriu", "Tapet", "Var", "Vinarom", "Vopsea lavabila"] as const;
const ROMIMO_KITCHEN = ["Mobilata", "Partial mobilata", "Partial utilata", "Utilata"] as const;
const ROMIMO_ACCOUNTING = ["Apometre", "Contor caldura", "Contor gaz"] as const;
const ROMIMO_APPLIANCES = [
  "Aragaz",
  "Aspirator",
  "Cafetiera",
  "Cuptor cu microunde",
  "Frigider",
  "Hota",
  "Masina de spalat rufe",
  "Masina de spalat vase",
  "TV",
] as const;
const ROMIMO_SERVICES = ["Administrare", "Menaj", "Paza", "Supraveghere video"] as const;

function matchPredefinedValue(raw: string, predefined: string[]): string | null {
  const target = normKey(raw);
  if (!target) return null;
  for (const candidate of predefined) {
    if (normKey(candidate) === target) return candidate;
  }
  return null;
}

/**
 * Filters and normalizes `properties[]` against the live Romimo category schema
 * (`/api/Resources/Properties?CategoryId=...`) so unsupported keys or invalid
 * predefined values are never sent to `POST /api/Article`.
 */
export function filterRomimoPropertiesBySpecs(
  props: RomimoPropertyKeyValue[],
  specs?: RomimoPropertySpec[]
): RomimoPropertyKeyValue[] {
  if (!Array.isArray(specs) || specs.length === 0) return props;
  const specMap = new Map<string, RomimoPropertySpec>();
  for (const s of specs) {
    if (s?.key) specMap.set(normKey(s.key), s);
  }

  const out: RomimoPropertyKeyValue[] = [];
  for (const item of props) {
    const spec = specMap.get(normKey(item.key));
    if (!spec) continue;

    let value = String(item.value || "").trim();
    if (!value) continue;

    const valueType = normKey(spec.valueType || "");
    if (valueType === "integer") {
      const n = Number(value.replace(",", "."));
      if (!Number.isFinite(n)) continue;
      value = String(Math.round(n));
    } else if (valueType === "decimal") {
      const n = Number(value.replace(",", "."));
      if (!Number.isFinite(n)) continue;
      value = String(Math.round(n * 100) / 100);
    }

    if (Array.isArray(spec.predefinedValues) && spec.predefinedValues.length > 0) {
      if (spec.multipleValuesAllowed) {
        const sep = spec.multipleValuesSeparator || ",";
        const parts = value
          .split(sep)
          .map((p) => matchPredefinedValue(p, spec.predefinedValues!))
          .filter((p): p is string => Boolean(p));
        const unique = Array.from(new Set(parts));
        if (unique.length === 0) continue;
        value = unique.join(sep);
      } else {
        const matched = matchPredefinedValue(value, spec.predefinedValues);
        if (!matched) continue;
        value = matched;
      }
    }

    out.push({ key: spec.key, value });
  }
  return out;
}

/**
 * Extracts Romimo `properties[]` array from BROKR's canonical + raw CRM/Add-Property fields.
 */
export function buildRomimoPropertiesArray(
  canonical: CanonicalPropertySpecs,
  rawProperty?: Record<string, any>,
  allowedPropertySpecs?: RomimoPropertySpec[]
): RomimoPropertyKeyValue[] {
  const props: RomimoPropertyKeyValue[] = [];
  const push = (key: string, value: string | number | null | undefined) => {
    if (value === null || value === undefined) return;
    const str = String(value).trim();
    if (!str) return;
    if (!props.some((p) => p.key === key)) {
      props.push({ key, value: str });
    }
  };

  const crm = rawProperty?.extractedData?.crmData || {};
  const carac = crm?.caracteristici || {};
  const alteDetalii = carac?.alteDetalii || {};
  const utilitati = crm?.utilitati || {};
  const finisaje = crm?.finisaje || {};
  const dotari = crm?.dotari || {};
  const criterii = rawProperty?.criteriiFormular || {};

  const categoryId = resolveRomimoCategoryId(canonical, rawProperty);
  const isResidential =
    canonical.category === "apartment" ||
    canonical.category === "studio" ||
    canonical.category === "house_villa";
  const isApartmentLike = canonical.category === "apartment" || canonical.category === "studio";
  const isLand = canonical.category === "land";
  const supportsUsedSpace = !isLand && !isApartmentLike;
  const supportsStage = !isLand && !isApartmentLike && categoryId !== 44;
  const supportsFrontStreet = isLand || canonical.category === "house_villa";

  // 1. Core dimensions
  if (canonical.usefulAreaSqm && !isLand) {
    push("livingspace", Math.round(canonical.usefulAreaSqm * 100) / 100);
  }
  if (canonical.builtAreaSqm && supportsUsedSpace) {
    push("usedspace", Math.round(canonical.builtAreaSqm * 100) / 100);
  }
  if (canonical.landAreaSqm && (isLand || canonical.category === "house_villa")) {
    push("propertyspace", Math.round(canonical.landAreaSqm * 100) / 100);
  }

  // 2. Rooms, Baths, Year, Floor, Partitioning
  if (isResidential || canonical.category === "office") {
    push("roomno", resolveRoomNoForCategory(categoryId, canonical));
  }
  if (canonical.bathroomsCount) {
    push("bathroomno", canonical.bathroomsCount);
  }
  if (canonical.constructionYear && !isLand) {
    push("yearofbuilding", canonical.constructionYear);
  }
  if (isApartmentLike) {
    const rawFloorStr = resolveRawFloorString(rawProperty);
    push("storey", mapStoreyValue(canonical.floorNumber, canonical.totalFloors, rawFloorStr));
    push("resfeatures", mapPartitioningValue(resolveRawPartitioningString(canonical, rawProperty)));
  }
  if (canonical.totalFloors && !isLand) {
    push("levelno", String(canonical.totalFloors));
  }

  // 3. Heating
  const rawHeatingSources = [
    ...asArray(canonical.heating),
    ...asArray(criterii?.sursaIncalzire),
    ...asArray(criterii?.sistemIncalzire),
    ...asArray(utilitati?.sistemIncalzire),
  ];
  const rawHeatingMethods = [...asArray(criterii?.metodaIncalzire)];
  if (!isLand) {
    push("heating", mapHeatingRequiredValue(rawHeatingSources));
    const hs = mapHeatingSystemValues(rawHeatingSources, rawHeatingMethods);
    if (hs.length > 0) push("heatingsystem", hs.join(","));
  }

  // 4. Utilities & Cooling
  const genUtils = mapGeneralUtilities([
    ...asArray(criterii?.utilitati),
    ...asArray(utilitati?.generale),
  ]);
  if (genUtils.length > 0) push("generalutilities", genUtils.join(","));

  const climaVals = mapClimaValues(
    [...asArray(criterii?.sursaRacire), ...asArray(utilitati?.climatizare)],
    asArray(criterii?.metodaRacire)
  );
  if (climaVals.length > 0) push("clima", climaVals.join(","));

  // 5. Balconies, Terraces, Parking, Front Stradal
  const balcList = asArray(criterii?.balcoaneTeraseLogii);
  const balcCount = parseFirstNum(carac?.suprafete?.balcoane) ?? (balcList.length > 0 ? parseFirstNum(balcList[0]) : null);
  if (balcCount && balcCount > 0) push("balconyno", Math.round(balcCount));

  const terrCount = parseFirstNum(carac?.suprafete?.terase);
  if (terrCount && terrCount > 0) push("terraceno", Math.round(terrCount));

  const parkingCount = parseFirstNum(criterii?.numarLocuriParcare || canonical.parking);
  if (parkingCount && parkingCount > 0) {
    push("parking", String(Math.round(parkingCount)));
  } else if (normKey(criterii?.tipParcare || "").includes("garaj")) {
    push("garageno", 1);
  }

  if (supportsFrontStreet) {
    const frontStradal = parseFirstNum(criterii?.frontStradal);
    if (frontStradal && frontStradal > 0) push("frontstreet", Math.round(frontStradal));
  }

  // 6. State, Stage, Comfort, Energy Class
  push("innerstate", mapInnerStateValue(criterii?.stareInterior || finisaje?.stareInterior));
  if (supportsStage) {
    const stageNorm = normKey(alteDetalii?.stadiuConstructie || "");
    if (stageNorm.includes("finalizat")) push("stage", "Finalizat");
    else if (stageNorm.includes("gri")) push("stage", "Gri");
    else if (stageNorm.includes("rosu")) push("stage", "Rosu");
  }

  const energy = String(
    canonical.energyClass || criterii?.acteCertificatEnergetic || ""
  )
    .trim()
    .toUpperCase();
  if (/^[A-G]$/.test(energy)) push("energy_class", energy);

  // 7. Furnishing, Kitchen, Finishes, Metering, Appliances
  push("furniture", mapFurnitureValue(canonical.furnishing || criterii?.mobilare));

  const kitchenVals = mapMultiFromAllowlist(
    [...asArray(dotari?.bucatarie), ...asArray(criterii?.utilare)],
    ROMIMO_KITCHEN
  );
  if (kitchenVals.length > 0) push("kitchen", kitchenVals.join(","));

  const winVals = mapMultiFromAllowlist(asArray(finisaje?.ferestre), ROMIMO_WINDOWS);
  if (winVals.length > 0) push("windows", winVals.join(","));

  const doorOutVals = mapMultiFromAllowlist(asArray(finisaje?.usaIntrare), ROMIMO_DOOROUT);
  if (doorOutVals.length > 0) push("doorout", doorOutVals.join(","));

  const doorInVals = mapMultiFromAllowlist(asArray(finisaje?.usiInterior), ROMIMO_DOORIN);
  if (doorInVals.length > 0) push("doorin", doorInVals.join(","));

  const insulVals = mapMultiFromAllowlist(asArray(finisaje?.izolatii), ROMIMO_INSULATION);
  if (insulVals.length > 0) push("insulation", insulVals.join(","));

  const floorVals = mapMultiFromAllowlist(asArray(finisaje?.podele), ROMIMO_FLOORING);
  if (floorVals.length > 0) push("flooring", floorVals.join(","));

  const wallVals = mapMultiFromAllowlist(asArray(finisaje?.pereti), ROMIMO_WALLS);
  if (wallVals.length > 0) push("walls", wallVals.join(","));

  const acctVals = mapMultiFromAllowlist(asArray(dotari?.contorizare), ROMIMO_ACCOUNTING);
  if (acctVals.length > 0) push("accounting", acctVals.join(","));

  const appVals = mapMultiFromAllowlist(asArray(dotari?.electrocasnice), ROMIMO_APPLIANCES);
  if (appVals.length > 0) push("appliances", appVals.join(","));

  // 8. Building Equipment, Useful Spaces & Services
  const equipSet = new Set<string>();
  const rawEquip = [...asArray(criterii?.blocDotariList), ...asArray(criterii?.blocDotari)];
  if (normKey(criterii?.lift || "") === "da") equipSet.add("Lift");
  if (normKey(criterii?.gradina || "").includes("proprie")) equipSet.add("Gradina");
  if (normKey(criterii?.gradina || "").includes("comun")) equipSet.add("Curte comuna");
  for (const item of rawEquip) {
    const n = normKey(item);
    if (n.includes("lift")) equipSet.add("Lift");
    if (n.includes("interfon")) equipSet.add("Interfon");
    if (n.includes("acoperis")) equipSet.add("Acoperis");
    if (n.includes("curte")) equipSet.add("Curte");
    if (n.includes("piscin")) equipSet.add("Piscina exterioara");
  }
  if (equipSet.size > 0) push("equipment", Array.from(equipSet).join(","));

  const usefulSet = new Set<string>();
  for (const sp of [...asArray(criterii?.blocSpatiiList), ...asArray(criterii?.blocSpatii)]) {
    const n = normKey(sp);
    if (n.includes("boxa") || n.includes("beci")) usefulSet.add("Boxa la subsol");
    if (n.includes("debara") || n.includes("depozitare")) usefulSet.add("Debara");
  }
  if (usefulSet.size > 0) push("usefulspaces", Array.from(usefulSet).join(","));

  const svcVals = mapMultiFromAllowlist(
    [
      ...asArray(criterii?.serviciiImobil),
      ...asArray(criterii?.blocServiciiList),
      ...asArray(criterii?.blocServicii),
    ],
    ROMIMO_SERVICES
  );
  if (svcVals.length > 0) push("realestateservices", svcVals.join(","));

  // 9. Availability, Code, Neighborhoods
  if (criterii?.disponibilitate) push("availability", String(criterii.disponibilitate).trim());
  if (canonical.propertyId) push("code", canonical.propertyId.slice(0, 30));

  const neighParts = [
    criterii?.imprejurimiEducatie,
    criterii?.imprejurimiComert,
    criterii?.imprejurimiSanatate,
    criterii?.imprejurimiRelaxare,
  ]
    .map((s) => String(s || "").trim())
    .filter(Boolean);
  if (neighParts.length > 0) {
    push("neighborhoods", smartTrim(neighParts.join("; "), 250));
  }

  return filterRomimoPropertiesBySpecs(props, allowedPropertySpecs);
}

const ROMIMO_EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export function normalizeRomimoEmail(raw: unknown, maxLen: number): string {
  const lowered = String(raw || "").trim().toLowerCase().slice(0, maxLen);
  return ROMIMO_EMAIL_RE.test(lowered) ? lowered : "";
}

/**
 * Resolves contact block: if the agency configured a `defaultContactName`,
 * always use it for every published ad; otherwise fall back to the assigned
 * agent's name (including staff lookup).
 */
export function resolveRomimoContact(
  rawProperty: Record<string, any> | undefined,
  credentials: PortalCredentialsPayload,
  resolvedContact?: RomimoResolvedContact
): RomimoSaveArticleDto["contact"] {
  const criterii = rawProperty?.criteriiFormular || {};
  const agent = criterii?.selectedAgent || {};
  const accountEmail = normalizeRomimoEmail(
    credentials.accountEmail,
    ROMIMO_LIMITS.CONTACT_EMAIL_MAX
  );
  const configuredDefaultName = String(credentials.defaultContactName || "").trim();
  const fallbackPhone = String(credentials.defaultContactPhone || "").trim();

  const agentDisplayName = String(
    resolvedContact?.name ||
      agent?.name ||
      criterii?.agentName ||
      rawProperty?.agentName ||
      rawProperty?.agent ||
      ""
  ).trim();
  const rawName = configuredDefaultName || agentDisplayName || "Echipa Agenției";
  const contactName = smartTrim(
    rawName || "Agent Imobiliar",
    ROMIMO_LIMITS.CONTACT_NAME_MAX
  );

  const candidateEmail =
    normalizeRomimoEmail(resolvedContact?.email, ROMIMO_LIMITS.CONTACT_EMAIL_MAX) ||
    normalizeRomimoEmail(agent?.email, ROMIMO_LIMITS.CONTACT_EMAIL_MAX) ||
    normalizeRomimoEmail(criterii?.agentEmail, ROMIMO_LIMITS.CONTACT_EMAIL_MAX) ||
    normalizeRomimoEmail(rawProperty?.agentEmail, ROMIMO_LIMITS.CONTACT_EMAIL_MAX) ||
    accountEmail;

  const contactPhone = String(
    resolvedContact?.phone ||
      agent?.phone ||
      criterii?.agentPhone ||
      rawProperty?.agentPhone ||
      fallbackPhone ||
      ""
  )
    .trim()
    .slice(0, ROMIMO_LIMITS.CONTACT_PHONE_MAX);

  return {
    contactName,
    contactEmail: candidateEmail,
    contactPhone,
    allowWhatsApp: true,
  };
}

/**
 * Unwraps `/api/proxy-image?url=...` wrappers (relative or absolute) into their
 * underlying public external URL. Returns the cleaned URL string.
 */
export function unwrapPortalImageUrl(rawUrl: string): string {
  let url = String(rawUrl || "").trim().replace(/&amp;/gi, "&");
  if (!url) return "";

  for (let depth = 0; depth < 3; depth++) {
    if (url.startsWith("/api/proxy-image") || url.includes("/api/proxy-image?")) {
      try {
        const parsed = new URL(url, "https://placeholder.local");
        const inner = parsed.searchParams.get("url");
        if (inner && inner.trim()) {
          url = inner.trim().replace(/&amp;/gi, "&");
          continue;
        }
      } catch {
        break;
      }
    }
    break;
  }

  if (url.startsWith("//")) {
    url = `https:${url}`;
  }
  return url;
}

/**
 * Rewrites BROKR `/api/storage/media/...` paths to strip display `?w=` query params
 * and request `.jpg` JPEG delivery (Romimo / Publi24 expects standard JPEG URLs).
 */
export function normalizeStorageMediaUrlForPortal(url: string): string {
  if (!url.includes("/api/storage/media/")) return url;
  try {
    const isAbsolute = /^https?:\/\//i.test(url);
    const parsed = new URL(url, "https://placeholder.local");
    parsed.searchParams.delete("w");
    parsed.searchParams.delete("format");
    if (/\.webp$/i.test(parsed.pathname)) {
      parsed.pathname = parsed.pathname.replace(/\.webp$/i, ".jpg");
    }
    const qs = parsed.searchParams.toString();
    const pathWithQs = qs ? `${parsed.pathname}?${qs}` : parsed.pathname;
    return isAbsolute ? `${parsed.origin}${pathWithQs}` : pathWithQs;
  } catch {
    return url;
  }
}

/**
 * Extracts up to 20 publicly downloadable HTTPS picture URLs ordered with cover first.
 */
export function buildRomimoPictures(
  canonical: CanonicalPropertySpecs,
  publicBaseUrl?: string
): RomimoPictureDto[] {
  const origin = String(
    publicBaseUrl ||
      process.env.PUBLIC_MEDIA_BASE_URL ||
      process.env.PLATFORM_PUBLIC_URL ||
      process.env.APP_URL ||
      ""
  )
    .trim()
    .replace(/\/+$/, "");

  const ordered = [...canonical.orderedMedia].sort((a, b) => {
    if (a.isCover !== b.isCover) return a.isCover ? -1 : 1;
    return a.sortOrder - b.sortOrder;
  });

  const seen = new Set<string>();
  const pictures: RomimoPictureDto[] = [];
  for (const item of ordered) {
    if (pictures.length >= ROMIMO_LIMITS.MAX_PICTURES) break;
    let url = unwrapPortalImageUrl(item.url);
    if (!url || url.startsWith("data:") || url.startsWith("blob:")) continue;
    url = normalizeStorageMediaUrlForPortal(url);
    if (url.startsWith("/") && origin) {
      url = `${origin}${url}`;
    }
    if (!/^https?:\/\//i.test(url)) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    pictures.push({ url, rank: pictures.length + 1 });
  }
  return pictures;
}

/**
 * Pre-flight validates a BROKR property against Romimo / Publi24 API V2 rules.
 */
export function validateForRomimoPubli24(
  canonical: CanonicalPropertySpecs,
  rawProperty?: Record<string, any>
): PortalValidationResult {
  const issues: PortalValidationIssue[] = [];

  if (!canonical.title || canonical.title.trim().length < 5) {
    issues.push({
      field: "title",
      code: "TITLE_REQUIRED",
      message: "Titlul proprietății este obligatoriu (minim 5 caractere).",
      severity: "error",
    });
  } else if (canonical.title.trim().length > ROMIMO_LIMITS.TITLE_MAX) {
    issues.push({
      field: "title",
      code: "TITLE_WILL_TRUNCATE",
      message: `Titlul depășește ${ROMIMO_LIMITS.TITLE_MAX} caractere și va fi trunchiat automat la publicare.`,
      severity: "warning",
    });
  }

  if (!canonical.description || canonical.description.trim().length < 20) {
    issues.push({
      field: "description",
      code: "DESCRIPTION_REQUIRED",
      message: "Descrierea anunțului este obligatorie (minim 20 caractere).",
      severity: "error",
    });
  }

  if (!canonical.priceNumeric || canonical.priceNumeric <= 0 || canonical.priceNumeric > ROMIMO_LIMITS.MAX_PRICE) {
    issues.push({
      field: "price",
      code: "PRICE_REQUIRED",
      message: "Prețul trebuie să fie o valoare pozitivă validă.",
      severity: "error",
    });
  }

  if (canonical.currencyCode !== "EUR" && canonical.currencyCode !== "RON") {
    issues.push({
      field: "currency",
      code: "CURRENCY_UNSUPPORTED",
      message: "Publi24 / Romimo acceptă doar EUR sau RON; moneda va fi convertită la EUR.",
      severity: "warning",
    });
  }

  if (!canonical.geo.city) {
    issues.push({
      field: "city",
      code: "CITY_REQUIRED",
      message: "Orașul proprietății este obligatoriu pentru localizarea pe Publi24 / Romimo.",
      severity: "error",
    });
  } else if (!canonical.geo.county) {
    issues.push({
      field: "county",
      code: "COUNTY_REQUIRED",
      message: "Județul proprietății este obligatoriu pentru localizarea pe Publi24 / Romimo.",
      severity: "error",
    });
  }

  const isLand = canonical.category === "land";
  const isApartmentLike = canonical.category === "apartment" || canonical.category === "studio";
  const isHouse = canonical.category === "house_villa";

  if (!isLand && (!canonical.usefulAreaSqm || canonical.usefulAreaSqm <= 0)) {
    issues.push({
      field: "usefulAreaSqm",
      code: "LIVING_SPACE_REQUIRED",
      message: "Suprafața utilă (mp) este obligatorie pentru această categorie pe Publi24 / Romimo.",
      severity: "error",
    });
  }
  if ((isLand || isHouse) && (!canonical.landAreaSqm || canonical.landAreaSqm <= 0)) {
    issues.push({
      field: "landAreaSqm",
      code: "LAND_SPACE_REQUIRED",
      message: isLand
        ? "Suprafața terenului (mp) este obligatorie pentru categoria Teren."
        : "Suprafața terenului (mp) este obligatorie pentru Case / Vile pe Publi24 / Romimo.",
      severity: "error",
    });
  }

  if ((canonical.category === "apartment" || isHouse) && (!canonical.roomsCount || canonical.roomsCount < 1)) {
    issues.push({
      field: "roomsCount",
      code: "ROOMS_REQUIRED",
      message: "Numărul de camere este obligatoriu pentru această categorie pe Publi24 / Romimo.",
      severity: "error",
    });
  }

  if (!isLand && !canonical.constructionYear) {
    issues.push({
      field: "constructionYear",
      code: "CONSTRUCTION_YEAR_REQUIRED",
      message: "Anul construcției este obligatoriu pentru publicarea pe Publi24 / Romimo.",
      severity: "error",
    });
  }

  if (isApartmentLike) {
    const rawFloorStr = resolveRawFloorString(rawProperty);
    const resolvedStorey = mapStoreyValue(canonical.floorNumber, canonical.totalFloors, rawFloorStr);
    if (!resolvedStorey) {
      issues.push({
        field: "floorNumber",
        code: "STOREY_REQUIRED",
        message: "Etajul este obligatoriu pentru apartamente și garsoniere pe Publi24 / Romimo.",
        severity: "error",
      });
    }

    const resolvedPartitioning = mapPartitioningValue(
      resolveRawPartitioningString(canonical, rawProperty)
    );
    if (!resolvedPartitioning) {
      issues.push({
        field: "partitioning",
        code: "PARTITIONING_REQUIRED",
        message:
          "Compartimentarea (ex: Decomandat, Semidecomandat, Nedecomandat) este obligatorie pentru apartamente pe Publi24 / Romimo.",
        severity: "error",
      });
    }
  }

  if (isHouse) {
    const criterii = rawProperty?.criteriiFormular || {};
    const utilitati = rawProperty?.extractedData?.crmData?.utilitati || {};
    const rawHeatingSources = [
      ...asArray(canonical.heating),
      ...asArray(criterii?.sursaIncalzire),
      ...asArray(criterii?.sistemIncalzire),
      ...asArray(utilitati?.sistemIncalzire),
    ];
    if (!mapHeatingRequiredValue(rawHeatingSources)) {
      issues.push({
        field: "heating",
        code: "HEATING_REQUIRED",
        message: "Sistemul de încălzire este obligatoriu pentru Case / Vile pe Publi24 / Romimo.",
        severity: "error",
      });
    }
  }

  const pictures = buildRomimoPictures(canonical);
  if (pictures.length === 0) {
    issues.push({
      field: "pictures",
      code: "PICTURES_REQUIRED",
      message: "Adăugați cel puțin o fotografie publică pentru publicarea pe Publi24 / Romimo.",
      severity: "error",
    });
  } else if (canonical.orderedMedia.length > ROMIMO_LIMITS.MAX_PICTURES) {
    issues.push({
      field: "pictures",
      code: "PICTURES_CAPPED",
      message: `Publi24 / Romimo acceptă maxim ${ROMIMO_LIMITS.MAX_PICTURES} fotografii; se vor trimite primele ${ROMIMO_LIMITS.MAX_PICTURES}.`,
      severity: "warning",
    });
  }

  return {
    valid: !issues.some((i) => i.severity === "error"),
    issues,
  };
}

/**
 * Builds the complete Romimo / Publi24 Import API V2 `SaveArticleDto` JSON payload.
 */
export function mapCanonicalToRomimoPayload(params: {
  canonical: CanonicalPropertySpecs;
  rawProperty?: Record<string, any>;
  credentials: PortalCredentialsPayload;
  options?: RomimoPublishOptions;
}): RomimoSaveArticleDto {
  const { canonical, rawProperty, credentials, options = {} } = params;
  const ext = (rawProperty?.portalExtensions?.publi24_romimo || {}) as Record<string, unknown>;

  const accountEmail =
    normalizeRomimoEmail(credentials.accountEmail, ROMIMO_LIMITS.USER_EMAIL_MAX) ||
    String(credentials.accountEmail || "")
      .trim()
      .toLowerCase()
      .slice(0, ROMIMO_LIMITS.USER_EMAIL_MAX);

  const now = new Date();
  const validDays =
    typeof options.validityDays === "number" && options.validityDays >= 1
      ? Math.min(options.validityDays, 1460)
      : ROMIMO_LIMITS.DEFAULT_VALIDITY_DAYS;
  const validToDate = new Date(now.getTime() + validDays * 86_400_000);

  const promoted =
    typeof options.promoted === "boolean"
      ? options.promoted
      : typeof ext.promoted === "boolean"
        ? ext.promoted
        : false;
  const allowWhatsApp =
    typeof options.allowWhatsApp === "boolean"
      ? options.allowWhatsApp
      : typeof ext.allowWhatsApp === "boolean"
        ? ext.allowWhatsApp
        : true;
  const negotiable =
    typeof options.negotiable === "boolean"
      ? options.negotiable
      : typeof ext.negotiable === "boolean"
        ? ext.negotiable
        : undefined;

  const contact = resolveRomimoContact(rawProperty, credentials, options.resolvedContact);
  contact.allowWhatsApp = allowWhatsApp;

  const countyFallback = stripDiacritics(canonical.geo.county || canonical.geo.city || "Bucuresti");
  const cityFallback = stripDiacritics(canonical.geo.city || canonical.geo.county || "Bucuresti");
  const areaFallback = stripDiacritics(canonical.geo.zone || canonical.geo.sector || "");

  const resolvedLoc = options.resolvedLocation;
  const effectiveAreaName = resolvedLoc ? resolvedLoc.areaName : areaFallback || undefined;

  const publishableCoords = resolvePublishableLocation({
    lat: canonical.geo.lat,
    lng: canonical.geo.lng,
    approxLat: canonical.geo.approxLat,
    approxLng: canonical.geo.approxLng,
    approxRadius: canonical.geo.approxRadius,
    mode: canonical.geo.publishMode,
    seed: canonical.propertyId || rawProperty?.id,
  });
  const hasValidCoords =
    typeof publishableCoords.lat === "number" &&
    Number.isFinite(publishableCoords.lat) &&
    publishableCoords.lat >= -90 &&
    publishableCoords.lat <= 90 &&
    typeof publishableCoords.lng === "number" &&
    Number.isFinite(publishableCoords.lng) &&
    publishableCoords.lng >= -180 &&
    publishableCoords.lng <= 180;

  const location: RomimoSaveArticleDto["location"] = {
    countyName: resolvedLoc?.countyName || countyFallback,
    cityName: resolvedLoc?.cityName || cityFallback,
    ...(effectiveAreaName ? { areaName: effectiveAreaName } : {}),
    ...(hasValidCoords
      ? { latitude: publishableCoords.lat, longitude: publishableCoords.lng }
      : {}),
  };

  const currency: "EUR" | "RON" = canonical.currencyCode === "RON" ? "RON" : "EUR";
  const roundedPrice = Math.round(
    Math.max(0, Math.min(ROMIMO_LIMITS.MAX_PRICE, canonical.priceNumeric || 0)) * 100
  ) / 100;

  return {
    user: {
      email: accountEmail,
    },
    ad: {
      active: options.active !== undefined ? options.active : true,
      promoted,
      externalid: String(canonical.propertyId || rawProperty?.id || "prop")
        .trim()
        .slice(0, ROMIMO_LIMITS.EXTERNAL_ID_MAX),
      category: resolveRomimoCategoryId(canonical, rawProperty),
      price: roundedPrice,
      ...(negotiable !== undefined ? { negotiable } : {}),
      currency,
      title: smartTrim(canonical.title, ROMIMO_LIMITS.TITLE_MAX),
      text: String(canonical.description || "").trim().slice(0, ROMIMO_LIMITS.TEXT_MAX),
      validFrom: now.toISOString(),
      validTo: validToDate.toISOString(),
    },
    contact,
    location,
    properties: buildRomimoPropertiesArray(
      canonical,
      rawProperty,
      options.allowedPropertySpecs
    ),
    pictures: options.resolvedPictures ?? buildRomimoPictures(canonical, options.publicBaseUrl),
  };
}
