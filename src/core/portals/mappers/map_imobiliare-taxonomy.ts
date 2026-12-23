/**
 * Pure, stateless mapper & pre-flight validator between BROKR's canonical
 * property model and the official Imobiliare.ro Publishing API v3
 * (OpenAPI 3.0.2 — `https://www.imobiliare.ro/docs/api/v3/swagger/publishing`).
 *
 * Strictly modular and isolated from Publi24/Romimo, Storia, and OLX mappers.
 */

import type {
  CanonicalPropertySpecs,
  PortalValidationIssue,
  PortalValidationResult,
} from "../typ_portal-provider";
import { resolvePublishableLocation } from "../../../utils/locationPrivacyUtils";

export const IMOBILIARE_LIMITS = {
  CUSTOM_REFERENCE_MAX: 64,
  TITLE_MIN: 5,
  TITLE_MAX: 80,
  DESCRIPTION_MIN: 80,
  DESCRIPTION_MAX: 21_000,
  MAX_IMAGES: 30,
  MAX_PRICE: 1_000_000_000,
} as const;

export interface ImobiliareCategoryInfo {
  category_id: number;
  offer_type: "SELL" | "RENT";
  sub_category_tag?: string | null;
  name?: string;
}

export type ImobiliareCategoriesDictionary = Record<string, ImobiliareCategoryInfo>;

export interface ImobiliareDataPropertySchema {
  key: string;
  options?: string[];
  type?: string;
}

export interface ImobiliareListingPayload {
  custom_reference: string;
  category_api: number;
  offer_type: "sell" | "rent";
  location_id: number;
  agents: number[];
  title: string;
  description: string;
  price: number;
  price_currency: "EUR" | "RON";
  map_marker_type: "pin" | "square_area";
  latitude?: string;
  longitude?: string;
  street_name?: string;
  street_number?: string;
  data_properties: Record<string, unknown>;
}

export interface ImobiliareMapOptions {
  customReference?: string;
  locationId: number;
  agentIds: number[];
  categoriesCatalog?: ImobiliareCategoriesDictionary | null;
  allowedDataProperties?: Record<string, ImobiliareDataPropertySchema> | null;
}

export function stripImobiliareDiacritics(input: string): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export function normImobiliareKey(input: string): string {
  return stripImobiliareDiacritics(input).toLowerCase();
}

function asStringArray(val: unknown): string[] {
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

function parseFirstNumber(val: unknown): number | null {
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
  const cut = clean.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(" ");
  if (lastSpace > Math.floor(maxLen * 0.6)) {
    return cut.slice(0, lastSpace).trim();
  }
  return cut.trim();
}

/**
 * Generates a deterministic, URL-safe `custom_reference` for Imobiliare.ro API v3
 * (`GET/PUT/DELETE /api/v3/listings/{custom_reference}`).
 */
export function buildImobiliareCustomReference(
  propertyId: string,
  rawProperty?: Record<string, any>
): string {
  const raw = String(propertyId || rawProperty?.id || "prop").trim();
  const sanitized = raw.replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_+/g, "_");
  const trimmed = sanitized.slice(0, IMOBILIARE_LIMITS.CUSTOM_REFERENCE_MAX);
  return trimmed || "prop";
}

function resolveRawSubcategoryText(rawProperty?: Record<string, any>): string {
  const criterii = rawProperty?.criteriiFormular || {};
  const crm = rawProperty?.extractedData?.crmData || {};
  return normImobiliareKey(
    `${criterii?.terenCategorie || ""} ${criterii?.terenClasificare || ""} ${criterii?.comercialCategorie || ""} ${criterii?.tipImobil || ""} ${criterii?.tipApartament || ""} ${rawProperty?.categoria || ""} ${crm?.general?.categorie || ""} ${rawProperty?.title || ""}`
  );
}

/**
 * Resolves BROKR canonical category + transaction type into Imobiliare API v3
 * integer `category_api` using the live `/api/v3/categories/listings` dictionary
 * when available, falling back deterministically to OpenAPI 3.0.2 IDs.
 */
export function resolveImobiliareCategoryApi(
  canonical: CanonicalPropertySpecs,
  rawProperty?: Record<string, any>,
  categoriesCatalog?: ImobiliareCategoriesDictionary | null
): { categoryApi: number; categoryId?: number; offerType: "sell" | "rent" } {
  const isRent = canonical.transactionType === "rent";
  const offerType: "sell" | "rent" = isRent ? "rent" : "sell";
  const offerUpper: "SELL" | "RENT" = isRent ? "RENT" : "SELL";
  const subRaw = resolveRawSubcategoryText(rawProperty);

  // Static fallback IDs verified directly from Imobiliare API v3 OpenAPI 3.0.2 examples
  const staticFallback = (): number => {
    if (canonical.category === "studio") {
      return isRent ? 203 : 103;
    }
    if (canonical.category === "apartment") {
      if (!isRent && subRaw.includes("penthouse")) return 104;
      return isRent ? 202 : 102;
    }
    if (canonical.category === "house_villa") {
      if (subRaw.includes("duplex")) return isRent ? 208 : 108;
      if (subRaw.includes("individual")) return isRent ? 207 : 107;
      return isRent ? 206 : 106;
    }
    if (canonical.category === "land") {
      if (subRaw.includes("agricol")) return isRent ? 219 : 111;
      if (subRaw.includes("investit")) return isRent ? 218 : 118;
      if (subRaw.includes("construct")) return isRent ? 220 : 112;
      return isRent ? 220 : 110;
    }
    if (canonical.category === "commercial") {
      if (!isRent && (subRaw.includes("hotel") || subRaw.includes("pensiun"))) return 119;
      return isRent ? 215 : 115;
    }
    if (canonical.category === "industrial") {
      return isRent ? 216 : 116;
    }
    if (canonical.category === "office") {
      return isRent ? 221 : 120;
    }
    return isRent ? 202 : 102;
  };

  if (categoriesCatalog && Object.keys(categoriesCatalog).length > 0) {
    const entries = Object.entries(categoriesCatalog)
      .map(([k, v]) => ({ apiId: Number(k), info: v }))
      .filter((item) => Number.isFinite(item.apiId) && item.info?.offer_type === offerUpper);

    const findByTag = (tag: string) =>
      entries.find((e) => String(e.info.sub_category_tag || "").toUpperCase() === tag);

    const findByName = (keywords: string[]) =>
      entries.find((e) => {
        const name = normImobiliareKey(e.info.name || "");
        return keywords.some((kw) => name.includes(kw));
      });

    let matched: { apiId: number; info: ImobiliareCategoryInfo } | undefined;

    if (canonical.category === "studio") {
      matched =
        entries.find((e) => e.apiId === (isRent ? 203 : 103)) ||
        findByName(["garsonier", "studio"]);
    } else if (canonical.category === "apartment") {
      if (!isRent && subRaw.includes("penthouse")) {
        matched = entries.find((e) => e.apiId === 104) || findByName(["penthouse"]);
      }
      if (!matched) {
        matched =
          entries.find((e) => e.apiId === (isRent ? 202 : 102)) ||
          findByName(["apartament"]);
      }
    } else if (canonical.category === "house_villa") {
      if (subRaw.includes("duplex")) {
        matched = entries.find((e) => e.apiId === (isRent ? 208 : 108)) || findByName(["duplex"]);
      }
      if (!matched) {
        matched =
          entries.find((e) => e.apiId === (isRent ? 206 : 106)) ||
          findByName(["casa", "vila"]);
      }
    } else if (canonical.category === "land") {
      if (subRaw.includes("agricol")) matched = findByTag("FARM_LAND") || findByName(["agricol"]);
      else if (subRaw.includes("investit")) matched = findByTag("INVESTMENT_LAND") || findByName(["investit"]);
      else matched = findByTag("CONSTRUCTION_LAND") || findByName(["construct", "teren"]);
    } else if (canonical.category === "commercial") {
      if (!isRent && (subRaw.includes("hotel") || subRaw.includes("pensiun"))) {
        matched = findByTag("HOTELS_GUESTHOUSES") || findByName(["hotel", "pensiun"]);
      }
      if (!matched) matched = findByTag("COMMERCIAL_SPACES") || findByName(["comercial"]);
    } else if (canonical.category === "industrial") {
      matched = findByTag("INDUSTRIAL_SPACES") || findByName(["industrial", "hala", "depozit"]);
    } else if (canonical.category === "office") {
      matched = findByTag("OFFICES") || findByName(["birou", "birouri", "office"]);
    }

    if (matched) {
      return {
        categoryApi: matched.apiId,
        categoryId: matched.info.category_id,
        offerType,
      };
    }
  }

  return {
    categoryApi: staticFallback(),
    offerType,
  };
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

export function mapImobiliareFloorNumber(
  floorNumber: number | null,
  rawFloorStr?: string
): string | null {
  const norm = normImobiliareKey(rawFloorStr || "");
  if (norm.includes("mansard")) return "attic";
  if (norm.includes("demisol") || norm.includes("subsol") || floorNumber === -1) return "below-ground";
  if (norm.includes("parter") || floorNumber === 0) return "ground-floor";
  if (floorNumber !== null && floorNumber >= 1) {
    return String(Math.min(50, Math.round(floorNumber)));
  }
  return null;
}

function resolveRawPartitioning(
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

export function mapImobiliareCompartmentalization(raw?: string): string | null {
  const n = normImobiliareKey(raw || "");
  if (!n) return null;
  if (n.includes("semidecomand")) return "semi-detached";
  if (n.includes("nedecomand")) return "non-detached";
  if (n.includes("decomand")) return "detached";
  if (n.includes("circular")) return "circular";
  if (n.includes("vagon")) return "wagon";
  return null;
}

function mapConstructionPeriod(year: number | null): string | null {
  if (!year || !Number.isFinite(year)) return null;
  if (year < 1941) return "before-1941";
  if (year <= 1977) return "1941-1977";
  if (year <= 1990) return "1978-1990";
  if (year <= 2000) return "1991-2000";
  if (year <= 2010) return "2001-2010";
  return "after-2010";
}

function mapConstructionStage(raw?: string): string | null {
  const n = normImobiliareKey(raw || "");
  if (!n) return "completed";
  if (n.includes("proiect")) return "project";
  if (n.includes("construct") || n.includes("lucru")) return "under-construction";
  if (n.includes("gri")) return "to-gray";
  if (n.includes("rosu")) return "to-red";
  if (n.includes("finalizat") || n.includes("exist")) return "completed";
  return "completed";
}

function mapBuildingStructure(raw?: string): string | null {
  const n = normImobiliareKey(raw || "");
  if (!n) return null;
  if (n.includes("caramid")) return "brick";
  if (n.includes("beton")) return "concrete";
  if (n.includes("bca")) return "bca";
  if (n.includes("lemn")) return "wood";
  if (n.includes("metal")) return "metal";
  return null;
}

function mapComfort(raw?: string): string | null {
  const n = normImobiliareKey(raw || "");
  if (!n) return null;
  if (n.includes("lux")) return "luxury";
  if (n.includes("1") || n === "i") return "1";
  if (n.includes("2") || n === "ii") return "2";
  if (n.includes("3") || n === "iii") return "3";
  return null;
}

function mapAmenitiesGeneral(rawUtils: string[]): string[] {
  const out = new Set<string>();
  for (const item of rawUtils) {
    const n = normImobiliareKey(item);
    if (n.includes("apa")) out.add("water");
    if (n.includes("canal")) out.add("sewerage");
    if (n.includes("trifaz")) out.add("three-phase-power");
    else if (n.includes("curent") || n.includes("electric")) out.add("power");
    if (n.includes("gaz")) out.add("gas");
    if (n.includes("catv") || n.includes("cablu")) out.add("catv");
    if (n.includes("telefon")) out.add("phone");
    if (n.includes("fosa")) out.add("septic-tank");
  }
  return Array.from(out);
}

function mapAmenitiesHeating(rawSystems: string[], rawMethods: string[]): string[] {
  const out = new Set<string>();
  for (const item of [...rawSystems, ...rawMethods]) {
    const n = normImobiliareKey(item);
    if (n.includes("centrala proprie") || n.includes("proprie")) out.add("central-heating");
    if (n.includes("centrala imobil") || n.includes("centrala bloc")) out.add("central-building");
    if (n.includes("termofic") || n.includes("centralizat")) out.add("district-heating");
    if (n.includes("calorifer")) out.add("radiators");
    if (n.includes("pardoseal")) out.add("underfloor-heating");
    if (n.includes("convector")) out.add("gas-convector");
    if (n.includes("soba") || n.includes("teracot")) out.add("tile-stove");
    if (n.includes("infrarosu")) out.add("infrared-panels");
    if (n.includes("electric")) out.add("other-electrical-methods");
  }
  return Array.from(out);
}

function mapAmenitiesConditioning(rawCooling: string[], rawMethods: string[]): string[] {
  const out = new Set<string>();
  for (const item of [...rawCooling, ...rawMethods]) {
    const n = normImobiliareKey(item);
    if (n.includes("aer conditionat") || n.includes("split") || n.includes("multisplit")) {
      out.add("air-conditioning");
    }
    if (n.includes("ventiloconvect")) out.add("fan-coil-units");
    if (n.includes("aeroterm")) out.add("air-heaters");
  }
  return Array.from(out);
}

function mapMappedList(rawValues: string[], rules: Array<[string[], string]>): string[] {
  const out = new Set<string>();
  for (const raw of rawValues) {
    const n = normImobiliareKey(raw);
    if (!n) continue;
    for (const [needles, slug] of rules) {
      if (needles.some((needle) => n.includes(needle))) {
        out.add(slug);
      }
    }
  }
  return Array.from(out);
}

/**
 * Filters `data_properties` against the live `/api/v3/data-properties` schema
 * for the target offer_type & category_id so undocumented keys or unsupported
 * option slugs are cleanly omitted instead of causing HTTP 422 rejections.
 */
export function filterImobiliareDataPropertiesBySchema(
  props: Record<string, unknown>,
  allowedSchema?: Record<string, ImobiliareDataPropertySchema> | null
): Record<string, unknown> {
  if (!allowedSchema || Object.keys(allowedSchema).length === 0) {
    return props;
  }

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(props)) {
    if (val === undefined || val === null) continue;
    const spec = allowedSchema[key];
    if (!spec) continue;

    if (Array.isArray(spec.options) && spec.options.length > 0) {
      const allowedSet = new Set(spec.options.map((o) => String(o).toLowerCase()));
      const canonicalMap = new Map(spec.options.map((o) => [String(o).toLowerCase(), o]));
      if (Array.isArray(val)) {
        const filtered = val
          .map((item) => canonicalMap.get(String(item).toLowerCase()))
          .filter((item): item is string => Boolean(item));
        if (filtered.length > 0) out[key] = Array.from(new Set(filtered));
      } else {
        const matched = canonicalMap.get(String(val).toLowerCase());
        if (matched && allowedSet.has(matched.toLowerCase())) {
          out[key] = matched;
        }
      }
      continue;
    }

    out[key] = val;
  }
  return out;
}

/**
 * Builds the `data_properties` dictionary strictly adhering to Imobiliare.ro API v3
 * schemas & examples across Apartment, Studio, House/Villa, Land, Commercial,
 * Industrial, and Office categories.
 */
export function buildImobiliareDataProperties(
  canonical: CanonicalPropertySpecs,
  rawProperty?: Record<string, any>,
  allowedSchema?: Record<string, ImobiliareDataPropertySchema> | null
): Record<string, unknown> {
  const dp: Record<string, unknown> = {};
  const setIf = (key: string, value: unknown) => {
    if (value === null || value === undefined) return;
    if (typeof value === "string" && !value.trim()) return;
    if (Array.isArray(value) && value.length === 0) return;
    dp[key] = value;
  };

  const crm = rawProperty?.extractedData?.crmData || {};
  const carac = crm?.caracteristici || {};
  const alteDetalii = carac?.alteDetalii || {};
  const utilitati = crm?.utilitati || {};
  const finisaje = crm?.finisaje || {};
  const dotari = crm?.dotari || {};
  const criterii = rawProperty?.criteriiFormular || {};

  const isLand = canonical.category === "land";
  const isApartmentLike = canonical.category === "apartment" || canonical.category === "studio";
  const isHouse = canonical.category === "house_villa";
  const isCommercialLike =
    canonical.category === "commercial" ||
    canonical.category === "industrial" ||
    canonical.category === "office";

  // 1. Surfaces & dimensions
  if (!isLand && canonical.usefulAreaSqm && canonical.usefulAreaSqm > 0) {
    const rounded = String(Math.round(canonical.usefulAreaSqm * 100) / 100);
    setIf("usable_surface", rounded);
    setIf("total_usable_surface", rounded);
  }
  if (canonical.builtAreaSqm && canonical.builtAreaSqm > 0) {
    setIf("built_area", String(Math.round(canonical.builtAreaSqm * 100) / 100));
  }
  if (canonical.landAreaSqm && canonical.landAreaSqm > 0 && (isLand || isHouse || isCommercialLike)) {
    setIf("land_area", String(Math.round(canonical.landAreaSqm * 100) / 100));
    if (isLand) {
      setIf("area_unit", "mp");
    }
  }

  // 2. Rooms, bathrooms, balconies, terraces, parking
  if (canonical.category === "studio") {
    setIf("bedroom_count", "1");
  } else if ((isApartmentLike || isHouse) && canonical.roomsCount && canonical.roomsCount >= 1) {
    setIf("bedroom_count", String(Math.round(canonical.roomsCount)));
  }

  if (!isLand && canonical.bathroomsCount && canonical.bathroomsCount >= 1) {
    setIf("bathroom_count", String(Math.round(canonical.bathroomsCount)));
  }

  if (!isLand) {
    const balcList = asStringArray(criterii?.balcoaneTeraseLogii);
    const balcCount =
      parseFirstNumber(carac?.suprafete?.balcoane) ??
      (balcList.length > 0 ? parseFirstNumber(balcList[0]) : null);
    if (balcCount && balcCount > 0) {
      setIf("balcony_count", String(Math.round(balcCount)));
    }

    const terrCount = parseFirstNumber(carac?.suprafete?.terase);
    if (terrCount && terrCount > 0) {
      setIf("terrace_count", String(Math.round(terrCount)));
    }

    const parkingCount = parseFirstNumber(criterii?.numarLocuriParcare || canonical.parking);
    if (parkingCount && parkingCount > 0) {
      setIf("parking_space_count", String(Math.round(parkingCount)));
    } else if (normImobiliareKey(criterii?.tipParcare || "").includes("garaj")) {
      setIf("garage_count", "1");
    }
  }

  // 3. Floor, building height, year built, structure, stage, comfort
  if (isApartmentLike) {
    const rawFloor = resolveRawFloorString(rawProperty);
    setIf("floor_number", mapImobiliareFloorNumber(canonical.floorNumber, rawFloor));
    setIf(
      "compartmentalization_type",
      mapImobiliareCompartmentalization(resolveRawPartitioning(canonical, rawProperty))
    );
    setIf("housing_type", canonical.category === "studio" ? "studio" : "apartment");
    setIf("building_type", "apartment-building");
    setIf("comfort", mapComfort(criterii?.confort || carac?.detalii?.confort));
  } else if (isHouse) {
    setIf("building_type", "house-villa");
  } else if (canonical.category === "office") {
    setIf("building_type", "office-building");
  }

  if (!isLand && canonical.totalFloors && canonical.totalFloors >= 1) {
    setIf("number_of_floors", String(Math.round(canonical.totalFloors)));
  }

  if (!isLand && canonical.constructionYear) {
    setIf("year_built", String(Math.round(canonical.constructionYear)));
    setIf("construction_period", mapConstructionPeriod(canonical.constructionYear));
  }

  if (!isLand) {
    setIf("construction_stage", mapConstructionStage(alteDetalii?.stadiuConstructie || criterii?.stadiuConstructie));
    setIf("building_structure", mapBuildingStructure(alteDetalii?.structuraRezistenta || criterii?.structura));
  }

  // 4. Energy certification class (lowercase a-g per OpenAPI v3)
  const energy = String(canonical.energyClass || criterii?.acteCertificatEnergetic || "")
    .trim()
    .toLowerCase();
  if (/^[a-g]$/.test(energy)) {
    setIf("energy_certification_class", energy);
  }

  // 5. Land-specific metadata
  if (isLand) {
    const subRaw = resolveRawSubcategoryText(rawProperty);
    setIf("land_classification", subRaw.includes("extravilan") ? "out-of-town" : "town");
    if (subRaw.includes("agricol")) setIf("land_type", "agricultural");
    else if (subRaw.includes("padur")) setIf("land_type", "forest");
    else if (subRaw.includes("livad")) setIf("land_type", "orchard");
    else setIf("land_type", "construction");

    const frontStradal = parseFirstNumber(criterii?.frontStradal);
    if (frontStradal && frontStradal > 0) {
      setIf("street_front_distance", String(Math.round(frontStradal)));
    }
  } else if (isHouse) {
    const frontStradal = parseFirstNumber(criterii?.frontStradal);
    if (frontStradal && frontStradal > 0) {
      setIf("street_front_distance", String(Math.round(frontStradal)));
    }
  }

  // 6. General utilities (excluding internet per project rules)
  const genUtils = mapAmenitiesGeneral([
    ...asStringArray(criterii?.utilitati),
    ...asStringArray(utilitati?.generale),
  ]);
  setIf("amenities_general", genUtils);

  // 7. Heating & Cooling
  if (!isLand) {
    const rawHeatingSources = [
      ...asStringArray(canonical.heating),
      ...asStringArray(criterii?.sursaIncalzire),
      ...asStringArray(criterii?.sistemIncalzire),
      ...asStringArray(utilitati?.sistemIncalzire),
    ];
    const rawHeatingMethods = asStringArray(criterii?.metodaIncalzire);
    setIf("amenities_heating", mapAmenitiesHeating(rawHeatingSources, rawHeatingMethods));

    const cooling = mapAmenitiesConditioning(
      [...asStringArray(criterii?.sursaRacire), ...asStringArray(utilitati?.climatizare)],
      asStringArray(criterii?.metodaRacire)
    );
    setIf("amenities_conditioning", cooling);
  }

  // 8. Finishes & Furnishing
  if (!isLand) {
    setIf(
      "amenities_double_pane_windows",
      mapMappedList(asStringArray(finisaje?.ferestre), [
        [["pvc"], "pvc"],
        [["lemn"], "wood"],
        [["aluminiu"], "aluminum"],
      ])
    );
    setIf(
      "amenities_entrance_door",
      mapMappedList(asStringArray(finisaje?.usaIntrare), [
        [["metal"], "metal"],
        [["lemn"], "wood"],
        [["pvc"], "pvc"],
        [["pal"], "pal"],
      ])
    );
    setIf(
      "amenities_interior_doors",
      mapMappedList(asStringArray(finisaje?.usiInterior), [
        [["celular"], "cell-phones"],
        [["lemn"], "wood"],
        [["panel"], "panel"],
        [["pvc"], "pvc"],
        [["sticla"], "glass"],
      ])
    );
    setIf(
      "amenities_thermal_insulation",
      mapMappedList(asStringArray(finisaje?.izolatii), [
        [["exterior", "izolat"], "exterior"],
        [["interior"], "interior"],
      ])
    );
    setIf(
      "amenities_flooring",
      mapMappedList(asStringArray(finisaje?.podele), [
        [["parchet"], "parquet"],
        [["gresie"], "floor-tiles"],
        [["marmur"], "marble"],
        [["mochet"], "carpet"],
        [["linoleum"], "linoleum"],
        [["dusumea"], "floor"],
      ])
    );
    setIf(
      "amenities_walls",
      mapMappedList(asStringArray(finisaje?.pereti), [
        [["lavabil"], "washable-paint"],
        [["faiant"], "faience"],
        [["tapet"], "wallpaper"],
        [["var"], "lime"],
        [["lambriu"], "paneling"],
        [["vinarom"], "vinarom"],
      ])
    );
    setIf(
      "amenities_interior_condition",
      mapMappedList(asStringArray(criterii?.stareInterior || finisaje?.stareInterior), [
        [["renovat"], "renewed"],
        [["buna", "nou", "modern"], "good-condition"],
        [["necesita"], "needs-renovation"],
      ])
    );

    const furnRaw = normImobiliareKey(String(canonical.furnishing || criterii?.mobilare || ""));
    if (furnRaw.includes("lux")) setIf("amenities_furnished", ["luxury"]);
    else if (furnRaw.includes("nemobilat") || furnRaw === "fara") setIf("amenities_furnished", ["unfurnished"]);
    else if (furnRaw.includes("partial")) setIf("amenities_furnished", ["partially"]);
    else if (furnRaw.includes("complet") || furnRaw.includes("mobilat")) setIf("amenities_furnished", ["completely"]);

    setIf(
      "amenities_kitchen",
      mapMappedList([...asStringArray(dotari?.bucatarie), ...asStringArray(criterii?.utilare)], [
        [["partial mobilat"], "partially-furnished"],
        [["mobilat"], "furnished"],
        [["partial utilat"], "partially-equipped"],
        [["utilat"], "equipped"],
      ])
    );

    setIf(
      "amenities_meters",
      mapMappedList(asStringArray(dotari?.contorizare), [
        [["apometr"], "water-meter"],
        [["gaz"], "gas-meter"],
        [["caldur"], "heat-meter"],
      ])
    );

    setIf(
      "amenities_appliances",
      mapMappedList(asStringArray(dotari?.electrocasnice), [
        [["spalat rufe"], "washing-machine"],
        [["spalat vase"], "dishwasher"],
        [["frigider"], "fridge"],
        [["microunde"], "microwave"],
        [["aragaz", "plita"], "stove"],
        [["hota"], "hood"],
        [["aspirator"], "vacuum-cleaner"],
        [["cafetier", "cafea"], "coffee-maker"],
        [["tv", "televizor"], "tv"],
      ])
    );

    const facilities = new Set<string>();
    const rawEquip = [...asStringArray(criterii?.blocDotariList), ...asStringArray(criterii?.blocDotari)];
    if (normImobiliareKey(criterii?.lift || "") === "da") facilities.add("elevator");
    if (normImobiliareKey(criterii?.gradina || "").includes("proprie")) facilities.add("garden");
    for (const item of rawEquip) {
      const n = normImobiliareKey(item);
      if (n.includes("lift")) facilities.add("elevator");
      if (n.includes("interfon")) facilities.add("intercom");
      if (n.includes("gradin") || n.includes("curte")) facilities.add("garden");
      if (n.includes("piscin")) facilities.add("outdoor-pool");
    }
    setIf("amenities_real_estate_facilities", Array.from(facilities));

    const utilitySpaces = new Set<string>();
    for (const sp of [...asStringArray(criterii?.blocSpatiiList), ...asStringArray(criterii?.blocSpatii)]) {
      const n = normImobiliareKey(sp);
      if (n.includes("boxa") || n.includes("beci")) utilitySpaces.add("basement-storage");
      if (n.includes("debara") || n.includes("depozit")) utilitySpaces.add("closet");
      if (n.includes("teras")) utilitySpaces.add("terrace");
    }
    setIf("amenities_utility_spaces", Array.from(utilitySpaces));

    setIf(
      "amenities_real_estate_services",
      mapMappedList(
        [
          ...asStringArray(criterii?.serviciiImobil),
          ...asStringArray(criterii?.blocServiciiList),
          ...asStringArray(criterii?.blocServicii),
        ],
        [
          [["administr"], "administration"],
          [["menaj"], "housekeeping"],
          [["paza"], "security"],
          [["supraveghere", "video"], "video-surveillance"],
        ]
      )
    );
  }

  // 9. Commercial compliance & availability
  dp.commission_zero = false;
  if (criterii?.disponibilitate) {
    setIf("property_availability", smartTrim(String(criterii.disponibilitate), 200));
  }

  return filterImobiliareDataPropertiesBySchema(dp, allowedSchema);
}

/**
 * Pre-flight validates a BROKR property against Imobiliare.ro Publishing API v3 rules.
 */
export function validateForImobiliare(
  canonical: CanonicalPropertySpecs,
  rawProperty?: Record<string, any>
): PortalValidationResult {
  const issues: PortalValidationIssue[] = [];

  const title = String(canonical.title || "").trim();
  if (title.length < IMOBILIARE_LIMITS.TITLE_MIN) {
    issues.push({
      field: "title",
      code: "TITLE_REQUIRED",
      message: `Titlul proprietății este obligatoriu (minim ${IMOBILIARE_LIMITS.TITLE_MIN} caractere).`,
      severity: "error",
    });
  } else if (title.length > IMOBILIARE_LIMITS.TITLE_MAX) {
    issues.push({
      field: "title",
      code: "TITLE_WILL_TRUNCATE",
      message: `Imobiliare.ro acceptă maxim ${IMOBILIARE_LIMITS.TITLE_MAX} caractere în titlu; titlul va fi trunchiat automat la publicare.`,
      severity: "warning",
    });
  }

  const description = String(canonical.description || "").trim();
  if (description.length < IMOBILIARE_LIMITS.DESCRIPTION_MIN) {
    issues.push({
      field: "description",
      code: "DESCRIPTION_TOO_SHORT",
      message: `Descrierea pentru Imobiliare.ro necesită minim ${IMOBILIARE_LIMITS.DESCRIPTION_MIN} caractere.`,
      severity: "error",
    });
  }

  if (
    !canonical.priceNumeric ||
    canonical.priceNumeric <= 0 ||
    canonical.priceNumeric > IMOBILIARE_LIMITS.MAX_PRICE
  ) {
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
      message: "Imobiliare.ro acceptă EUR sau RON; moneda va fi convertită la EUR.",
      severity: "warning",
    });
  }

  if (!canonical.geo.city) {
    issues.push({
      field: "city",
      code: "CITY_REQUIRED",
      message: "Orașul proprietății este obligatoriu pentru rezolvarea location_id pe Imobiliare.ro.",
      severity: "error",
    });
  } else if (!canonical.geo.county) {
    issues.push({
      field: "county",
      code: "COUNTY_REQUIRED",
      message: "Județul proprietății este obligatoriu pentru rezolvarea location_id pe Imobiliare.ro.",
      severity: "error",
    });
  }

  const isLand = canonical.category === "land";
  const isApartmentLike = canonical.category === "apartment" || canonical.category === "studio";
  const isHouse = canonical.category === "house_villa";

  if (!isLand && (!canonical.usefulAreaSqm || canonical.usefulAreaSqm <= 0)) {
    issues.push({
      field: "usefulAreaSqm",
      code: "USABLE_SURFACE_REQUIRED",
      message: "Suprafața utilă (mp) este obligatorie pentru această categorie pe Imobiliare.ro.",
      severity: "error",
    });
  }

  if (isLand && (!canonical.landAreaSqm || canonical.landAreaSqm <= 0)) {
    issues.push({
      field: "landAreaSqm",
      code: "LAND_AREA_REQUIRED",
      message: "Suprafața terenului (mp) este obligatorie pentru categoria Teren pe Imobiliare.ro.",
      severity: "error",
    });
  }

  if ((canonical.category === "apartment" || isHouse) && (!canonical.roomsCount || canonical.roomsCount < 1)) {
    issues.push({
      field: "roomsCount",
      code: "ROOMS_REQUIRED",
      message: "Numărul de camere este obligatoriu pentru această categorie pe Imobiliare.ro.",
      severity: "error",
    });
  }

  if (isApartmentLike) {
    const rawFloor = resolveRawFloorString(rawProperty);
    if (!mapImobiliareFloorNumber(canonical.floorNumber, rawFloor)) {
      issues.push({
        field: "floorNumber",
        code: "FLOOR_REQUIRED",
        message: "Etajul este obligatoriu pentru apartamente și garsoniere pe Imobiliare.ro.",
        severity: "error",
      });
    }
  }

  if (!isLand && !canonical.constructionYear) {
    issues.push({
      field: "constructionYear",
      code: "CONSTRUCTION_YEAR_RECOMMENDED",
      message: "Anul construcției este recomandat pentru publicarea completă pe Imobiliare.ro.",
      severity: "warning",
    });
  }

  const validMediaCount = canonical.orderedMedia.filter(
    (m) => m.url && !m.url.startsWith("data:") && !m.url.startsWith("blob:")
  ).length;
  if (validMediaCount === 0) {
    issues.push({
      field: "pictures",
      code: "PICTURES_REQUIRED",
      message: "Adăugați cel puțin o fotografie pentru publicarea pe Imobiliare.ro.",
      severity: "error",
    });
  } else if (validMediaCount > IMOBILIARE_LIMITS.MAX_IMAGES) {
    issues.push({
      field: "pictures",
      code: "PICTURES_CAPPED",
      message: `Imobiliare.ro va primi primele ${IMOBILIARE_LIMITS.MAX_IMAGES} fotografii din galerie.`,
      severity: "warning",
    });
  }

  return {
    valid: !issues.some((i) => i.severity === "error"),
    issues,
  };
}

/**
 * Builds the complete Imobiliare.ro API v3 `POST /api/v3/listings` & `PUT /api/v3/listings/{custom_reference}` payload.
 */
export function mapCanonicalToImobiliarePayload(params: {
  canonical: CanonicalPropertySpecs;
  rawProperty?: Record<string, any>;
  options: ImobiliareMapOptions;
}): ImobiliareListingPayload {
  const { canonical, rawProperty, options } = params;
  const { categoryApi, offerType } = resolveImobiliareCategoryApi(
    canonical,
    rawProperty,
    options.categoriesCatalog
  );

  const customReference =
    options.customReference || buildImobiliareCustomReference(canonical.propertyId, rawProperty);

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

  const isExactMode = canonical.geo.publishMode === "exact";
  const mapMarkerType: "pin" | "square_area" = isExactMode ? "pin" : "square_area";

  const currency: "EUR" | "RON" = canonical.currencyCode === "RON" ? "RON" : "EUR";
  const roundedPrice =
    Math.round(Math.max(0, Math.min(IMOBILIARE_LIMITS.MAX_PRICE, canonical.priceNumeric || 0)) * 100) /
    100;

  const dataProperties = buildImobiliareDataProperties(
    canonical,
    rawProperty,
    options.allowedDataProperties
  );

  // Respect exact-location privacy setting in Imobiliare data_properties too
  if (!isExactMode) {
    dataProperties.hide_exact_location = true;
  }

  const rawStreetName = String(
    rawProperty?.extractedData?.crmData?.localizare?.strada ||
      rawProperty?.criteriiFormular?.adresaStrada ||
      rawProperty?.strada ||
      ""
  ).trim();

  return {
    custom_reference: customReference,
    category_api: categoryApi,
    offer_type: offerType,
    location_id: options.locationId,
    agents: options.agentIds,
    title: smartTrim(canonical.title, IMOBILIARE_LIMITS.TITLE_MAX),
    description: String(canonical.description || "").trim().slice(0, IMOBILIARE_LIMITS.DESCRIPTION_MAX),
    price: roundedPrice,
    price_currency: currency,
    map_marker_type: mapMarkerType,
    ...(hasValidCoords
      ? {
          latitude: String(publishableCoords.lat),
          longitude: String(publishableCoords.lng),
        }
      : {}),
    ...(isExactMode && rawStreetName ? { street_name: rawStreetName.slice(0, 120) } : {}),
    data_properties: dataProperties,
  };
}

/**
 * Translates Imobiliare.ro API v3 422/400 validation errors (`{ message, errors: { field: [msg] } }`)
 * into structured BROKR `PortalValidationIssue[]`.
 */
export function mapImobiliareRemoteErrorsToIssues(payload: unknown): PortalValidationIssue[] {
  const issues: PortalValidationIssue[] = [];
  if (!payload || typeof payload !== "object") return issues;
  const obj = payload as Record<string, any>;

  const mapFieldName = (rawKey: string): string => {
    const k = String(rawKey || "").trim().toLowerCase();
    if (k.includes("title")) return "title";
    if (k.includes("description")) return "description";
    if (k.includes("price") || k.includes("currency")) return "price";
    if (k.includes("location")) return "city";
    if (k.includes("latitude") || k.includes("longitude") || k.includes("marker")) {
      return "locationPublishMode";
    }
    if (k.includes("usable_surface") || k.includes("land_area") || k.includes("built_area")) {
      return "usefulAreaSqm";
    }
    if (k.includes("bedroom_count") || k.includes("room")) return "roomsCount";
    if (k.includes("floor_number")) return "floorNumber";
    if (k.includes("year_built")) return "constructionYear";
    if (k.includes("compartmentalization")) return "partitioning";
    if (k.includes("heating")) return "heating";
    if (k.includes("agent")) return "contactPhone";
    if (k.includes("image") || k.includes("media")) return "pictures";
    return rawKey || "payload";
  };

  if (obj.errors && typeof obj.errors === "object" && !Array.isArray(obj.errors)) {
    for (const [rawField, rawMessages] of Object.entries(obj.errors as Record<string, unknown>)) {
      const msgList = Array.isArray(rawMessages) ? rawMessages : [rawMessages];
      for (const m of msgList) {
        const text = String(m || "").trim();
        if (!text) continue;
        issues.push({
          field: mapFieldName(rawField),
          code: "IMOBILIARE_REMOTE_VALIDATION",
          message: text,
          severity: "error",
        });
      }
    }
  } else if (Array.isArray(obj.errors)) {
    for (const item of obj.errors) {
      const text =
        typeof item === "string"
          ? item
          : String(item?.message || item?.detail || "").trim();
      const rawField = typeof item === "object" && item ? String(item.field || item.path || "payload") : "payload";
      if (text) {
        issues.push({
          field: mapFieldName(rawField),
          code: "IMOBILIARE_REMOTE_VALIDATION",
          message: text,
          severity: "error",
        });
      }
    }
  }

  if (issues.length === 0 && typeof obj.message === "string" && obj.message.trim()) {
    issues.push({
      field: "payload",
      code: "IMOBILIARE_REMOTE_ERROR",
      message: obj.message.trim(),
      severity: "error",
    });
  }

  return issues;
}
