import type { Lead } from "../services/leadsService";
import { leadsService } from "../services/leadsService";
import type { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import type { PropertyCriteriaFormState } from "../core/crm/cfg_property-criteria";
import { derivePropertyCriteriaStateFromLead } from "./criteriaStateDerivation";
import { buildLeadUpdatePatch } from "./criteriaPatchBuilder";
import { applySyncedTitleAndDescriptionToPatch } from "./titleAutomationEngine";
import { automationSettingsService } from "../services/automationSettingsService";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import {
  geocodeOsmAddress,
  matchRomanianCityOption,
  matchSectorOption,
  matchZoneOption,
  parseCoordValue,
  searchOsmAddresses,
} from "./osmMapsClient";
import {
  buildPublicMapEditorOverlayData,
  type BuildPublicMapOverlayOptions,
  type GeoSeismicBuildingItem,
  type GeoSeismicRiskCategory,
  type H3PinResolutionResult,
} from "../core/geo/typ_h3-grid";
import { formatHeightRegimeDisplay } from "../core/geo/utl_height-regime";
import { matchSeismicBuildingByAddress } from "../core/geo/utl_seismic-risk-parser";
import { clampApproximateRadius } from "./locationPrivacyUtils";
import { importWithRetry } from "./lazyWithRetry";

export interface ExtractedAddressParts {
  strada: string;
  numar: string;
  bloc: string;
  sector: string;
  city: string;
}

export interface MapEditorAutofillResult {
  mergedPatch: Partial<Lead>;
  filledCategories: string[];
  pinWarning?: string;
  matchedBuilding?: GeoSeismicBuildingItem | null;
}

export function mapSeismicCategoryToCrmOption(category?: GeoSeismicRiskCategory | string): string {
  switch (category) {
    case "RsI":
      return "Clasa I";
    case "RsII":
      return "Clasa II";
    case "RsIII":
      return "Clasa III";
    case "RsIV":
      return "Clasa IV";
    case "U1":
      return "Urgenta 1";
    case "U2":
      return "Urgenta 2";
    case "U3":
      return "Urgenta 3";
    default:
      return "";
  }
}

function cleanStr(val: unknown): string {
  if (typeof val !== "string" && typeof val !== "number") return "";
  const trimmed = String(val).trim();
  if (!trimmed || trimmed === "-" || trimmed === "—" || trimmed.toLowerCase() === "nespecificat") {
    return "";
  }
  return trimmed;
}

/**
 * Fallback parser for imported properties where street and number were placed in a single `strada` string
 * (e.g., "Str. Aviatorilor nr. 24", "Calea Victoriei 120A").
 */
function splitEmbeddedStreetAndNumber(rawStreet: string): { strada: string; numar: string } | null {
  const cleaned = rawStreet.trim();
  if (!cleaned) return null;

  const explicitNr = cleaned.match(/^(.*?)[\s,]+(?:nr\.?|numar|număr)\s*([0-9]+[a-zA-Z0-9/-]*)\b/i);
  if (explicitNr) {
    const st = explicitNr[1].replace(/[,\s]+$/, "").trim();
    const nr = explicitNr[2].trim();
    if (st.length >= 2 && /[a-zA-ZăâîșțĂÂÎȘȚ]/.test(st) && /\d/.test(nr)) {
      return { strada: st, numar: nr };
    }
  }

  const trailingNr = cleaned.match(/^(.*\S)\s+([0-9]+[a-zA-Z]?(?:-[0-9]+[a-zA-Z]?)?)$/);
  if (trailingNr) {
    const st = trailingNr[1].replace(/[,\s]+$/, "").trim();
    const nr = trailingNr[2].trim();
    // Avoid misinterpreting "Sector 1" or "Bulevardul 1 Decembrie 1918" as street + number
    if (
      st.length >= 3 &&
      !/^sector(?:ul)?$/i.test(st) &&
      !/\b(?:decembrie|mai|ianuarie|februarie|martie|aprilie|iunie|iulie|august|septembrie|octombrie|noiembrie)$/i.test(
        st
      ) &&
      !/^(19|20)\d{2}$/.test(nr) &&
      /[a-zA-ZăâîșțĂÂÎȘȚ]/.test(st)
    ) {
      return { strada: st, numar: nr };
    }
  }

  return null;
}

export function extractPropertyAddressParts(
  lead: Lead,
  criteria?: PropertyCriteriaFormState | null
): ExtractedAddressParts {
  const cf = lead?.criteriiFormular as unknown as Record<string, unknown> | undefined;
  const crmLoc = (lead?.extractedData as any)?.crmData?.detaliiGenerale?.localizare;
  const presConfig = (lead?.extractedData as any)?.presentationSections?.configuratie;

  let strada =
    cleanStr(criteria?.strada) ||
    cleanStr(cf?.strada) ||
    cleanStr((lead as any)?.strada) ||
    cleanStr(crmLoc?.strada) ||
    cleanStr(presConfig?.["Stradă"]) ||
    cleanStr(presConfig?.["Strada"]);

  let numar =
    cleanStr(criteria?.numar) ||
    cleanStr(cf?.numar) ||
    cleanStr((lead as any)?.numar) ||
    cleanStr(crmLoc?.numar) ||
    cleanStr(presConfig?.["Număr"]) ||
    cleanStr(presConfig?.["Numar"]);

  if (strada && !numar) {
    const parsed = splitEmbeddedStreetAndNumber(strada);
    if (parsed) {
      strada = parsed.strada;
      numar = parsed.numar;
    }
  }

  const bloc =
    cleanStr(criteria?.bloc) ||
    cleanStr(cf?.bloc) ||
    cleanStr((lead as any)?.bloc) ||
    cleanStr(crmLoc?.bloc) ||
    cleanStr(presConfig?.["Bloc"]) ||
    "";

  const sector =
    cleanStr(criteria?.sector) ||
    cleanStr(cf?.sector) ||
    cleanStr((lead as any)?.sector) ||
    cleanStr(crmLoc?.sector) ||
    cleanStr(presConfig?.["Sector"]) ||
    "";

  const city =
    cleanStr(criteria?.propertyCity) ||
    cleanStr(cf?.propertyCity) ||
    cleanStr((lead as any)?.propertyCity) ||
    cleanStr((lead as any)?.city) ||
    cleanStr(crmLoc?.oras) ||
    cleanStr(presConfig?.["Oraș"]) ||
    "";

  return { strada, numar, bloc, sector, city };
}

/**
 * Returns true if the property has at least a street name AND a street number.
 */
export function hasStreetAndNumberAddress(
  lead: Lead,
  criteria?: PropertyCriteriaFormState | null
): boolean {
  const { strada, numar } = extractPropertyAddressParts(lead, criteria);
  if (!strada || !numar) return false;
  const hasStreetLetters = /[a-zA-ZăâîșțĂÂÎȘȚ]{2,}/.test(strada);
  const hasNumberDigits = /\d/.test(numar);
  return hasStreetLetters && hasNumberDigits;
}

/**
 * Looks up the property's street + number (+ optional bloc/sector) in the city's
 * Map Editor `Risc seismic` / building database (cached in memory & localStorage).
 */
export async function lookupPropertySeismicMatch(
  lead: Lead,
  criteria?: PropertyCriteriaFormState | null
): Promise<GeoSeismicBuildingItem | null> {
  if (!hasStreetAndNumberAddress(lead, criteria)) return null;
  const parts = extractPropertyAddressParts(lead, criteria);
  const candidateCity = matchRomanianCityOption(parts.city) || "București";
  try {
    const { loadCityH3Bundle } = await importWithRetry(
      () => import("../core/geo/svc_geo-grid-store"),
      { reloadOnStale: false }
    );
    const { bundle, existsInDb } = await loadCityH3Bundle(candidateCity);
    if (!existsInDb || !Array.isArray(bundle.seismicRisk?.items) || bundle.seismicRisk.items.length === 0) {
      return null;
    }
    return matchSeismicBuildingByAddress(bundle.seismicRisk.items, {
      strada: parts.strada,
      numar: parts.numar,
      bloc: parts.bloc,
      sector: parts.sector,
    });
  } catch {
    return null;
  }
}

function mergeCommaSeparatedValues(...parts: Array<string | undefined>): string {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of parts) {
    if (!part || !part.trim()) continue;
    for (const chunk of part.split(",")) {
      const cleaned = chunk.trim();
      if (!cleaned) continue;
      const key = cleaned
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(cleaned);
    }
  }
  return result.join(", ");
}

function dedupeStrings(items: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const cleaned = String(item || "").trim();
    if (!cleaned) continue;
    const key = cleaned
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

/**
 * Applies H3 Res-10 resolved neighborhood, transport, surroundings, and view data
 * onto a `PropertyCriteriaFormState`. When `overwrite` is true (e.g. explicit
 * "Aplică în anunț" click), every non-empty H3-detected field replaces stale values;
 * when false (passive pin move), only empty fields are populated.
 */
export function applyH3ResolutionToCriteriaState(
  current: PropertyCriteriaFormState,
  h3: H3PinResolutionResult,
  options: { overwrite?: boolean } = {}
): { nextState: PropertyCriteriaFormState; filledCategories: string[] } {
  const overwrite = Boolean(options.overwrite);
  const resolvedCity =
    matchRomanianCityOption(h3.cityName || current.propertyCity) || current.propertyCity;
  const matchedSector = h3.sector ? matchSectorOption(h3.sector, resolvedCity) : "";

  const h3Zones = dedupeStrings([
    h3.zoneName ? matchZoneOption(h3.zoneName, resolvedCity) : "",
    ...h3.microZones.map((mz) => matchZoneOption(mz, resolvedCity)),
  ]);

  const shouldApplyText = (prevVal: string, nextVal: string | undefined): string => {
    const cleanNext = (nextVal || "").trim();
    if (!cleanNext) return prevVal;
    if (overwrite || !prevVal.trim()) return cleanNext;
    return prevVal;
  };

  const shouldApplyList = (prevList: string[], nextList: string[]): string[] => {
    if (!nextList || nextList.length === 0) return prevList;
    if (overwrite || prevList.length === 0) return nextList;
    return prevList;
  };

  const h3Relaxare = mergeCommaSeparatedValues(h3.cartierFields.relaxare, h3.cartierFields.sport);
  const h3Obiective = mergeCommaSeparatedValues(
    h3.cartierFields.obiective,
    h3.cartierFields.lacasuri_cult
  );

  const nextZoneList =
    h3Zones.length > 0 && (overwrite || current.zoneList.length === 0)
      ? h3Zones
      : current.zoneList;
  const nextZonaStr = nextZoneList.join(", ") || current.zona;

  const filledCategories: string[] = [];
  if (h3.cityName) filledCategories.push("Oraș");
  if (matchedSector) filledCategories.push("Sector");
  if (h3Zones.length > 0) filledCategories.push("Cartier / Zonă");
  if (
    h3.transportFields.metrou.length > 0 ||
    h3.transportFields.tramvaie.length > 0 ||
    h3.transportFields.autobuze.length > 0 ||
    h3.transportFields.troleibuze.length > 0 ||
    h3.transportFields.tren.length > 0 ||
    h3.transportFields.aeroport.length > 0
  ) {
    filledCategories.push("Transport public");
  }
  if (
    h3.cartierFields.educatie ||
    h3.cartierFields.comert ||
    h3.cartierFields.benzinarii ||
    h3.cartierFields.sanatate ||
    h3Relaxare ||
    h3.cartierFields.divertisment ||
    h3Obiective
  ) {
    filledCategories.push("Împrejurimi & Puncte de interes");
  }
  if (h3.suggestedViews.length > 0) {
    filledCategories.push("Priveliște");
  }

  const nextState: PropertyCriteriaFormState = {
    ...current,
    ...(resolvedCity && (overwrite || !current.propertyCity.trim())
      ? { propertyCity: resolvedCity }
      : {}),
    ...(matchedSector && (overwrite || !current.sector.trim()) ? { sector: matchedSector } : {}),
    ...(h3Zones.length > 0 && (overwrite || current.zoneList.length === 0)
      ? { zoneList: nextZoneList, zona: nextZonaStr }
      : {}),
    imprejurimiEducatie: shouldApplyText(current.imprejurimiEducatie, h3.cartierFields.educatie),
    imprejurimiComert: shouldApplyText(current.imprejurimiComert, h3.cartierFields.comert),
    imprejurimiBenzinarii: shouldApplyText(
      current.imprejurimiBenzinarii,
      h3.cartierFields.benzinarii
    ),
    imprejurimiSanatate: shouldApplyText(current.imprejurimiSanatate, h3.cartierFields.sanatate),
    imprejurimiRelaxare: shouldApplyText(current.imprejurimiRelaxare, h3Relaxare),
    imprejurimiDivertisment: shouldApplyText(
      current.imprejurimiDivertisment,
      h3.cartierFields.divertisment
    ),
    imprejurimiObiective: shouldApplyText(current.imprejurimiObiective, h3Obiective),
    transportMetrou: shouldApplyList(current.transportMetrou, h3.transportFields.metrou),
    transportTramvaie: shouldApplyList(current.transportTramvaie, h3.transportFields.tramvaie),
    transportAutobuze: shouldApplyList(current.transportAutobuze, h3.transportFields.autobuze),
    transportTroleibuze: shouldApplyList(
      current.transportTroleibuze,
      h3.transportFields.troleibuze
    ),
    ...(overwrite ? { mapEditorPublicData: buildPublicMapEditorOverlayData(h3) } : {}),
  };

  return { nextState, filledCategories };
}

/**
 * Merges extra Map Editor H3 fields (Tren, Aeroport, Priveliște) and Map Editor public map
 * overlay data (transport & cartier POIs + neighborhood centroid) into a lead update patch's
 * `extractedData` without losing existing nested properties.
 */
export function applyH3ExtrasToLeadPatch(
  rawPatch: Partial<Lead>,
  h3: H3PinResolutionResult,
  overlayOptions?: BuildPublicMapOverlayOptions
): Partial<Lead> {
  const nextExtracted: any = rawPatch.extractedData ? { ...rawPatch.extractedData } : {};
  nextExtracted.mapEditorPublicData = buildPublicMapEditorOverlayData(h3, overlayOptions);
  if (h3.transportFields.tren.length > 0 || h3.transportFields.aeroport.length > 0) {
    nextExtracted.presentationSections = {
      ...(nextExtracted.presentationSections || {}),
      transport: {
        ...(nextExtracted.presentationSections?.transport || {}),
        ...(h3.transportFields.tren.length > 0
          ? { Tren: h3.transportFields.tren.join(", ") }
          : {}),
        ...(h3.transportFields.aeroport.length > 0
          ? { Aeroport: h3.transportFields.aeroport.join(", ") }
          : {}),
      },
    };
  }
  if (h3.suggestedViews.length > 0) {
    const existingViews: string[] = Array.isArray(nextExtracted.crmData?.dotari?.priveliste)
      ? nextExtracted.crmData.dotari.priveliste
      : [];
    nextExtracted.crmData = {
      ...(nextExtracted.crmData || {}),
      dotari: {
        ...(nextExtracted.crmData?.dotari || {}),
        priveliste: dedupeStrings([...existingViews, ...h3.suggestedViews]),
      },
    };
  }

  return {
    ...rawPatch,
    extractedData: nextExtracted,
  };
}

/**
 * Resolves the property's coordinates and populates all equivalent property fields
 * directly from the Super Admin Map Editor H3 Res-10 database.
 */
export async function autofillPropertyFromMapEditor(params: {
  lead: Lead;
  contacts?: Contact[];
  staffMembers?: StaffMember[];
  properties?: Lead[];
  tenantId?: string;
}): Promise<MapEditorAutofillResult> {
  const { lead, contacts = [], staffMembers = [], properties = [], tenantId } = params;

  const baseState = derivePropertyCriteriaStateFromLead(lead, {
    contacts,
    staffMembers,
    properties,
  });

  const addressParts = extractPropertyAddressParts(lead, baseState);
  if (!addressParts.strada || !addressParts.numar) {
    throw new Error("Adresa proprietății trebuie să conțină cel puțin strada și numărul.");
  }

  let lat = parseCoordValue(baseState.latitude) ?? parseCoordValue((lead as any)?.lat);
  let lng = parseCoordValue(baseState.longitude) ?? parseCoordValue((lead as any)?.lng);
  let geocodedCity = addressParts.city;
  let geocodedSector = "";
  let geocodedZona = "";

  if (lat === null || lng === null) {
    const queryCity = addressParts.city || "București";
    const fullQuery = `${addressParts.strada} ${addressParts.numar}, ${queryCity}, România`;
    const geo = await geocodeOsmAddress(fullQuery);
    if (geo && Number.isFinite(geo.lat) && Number.isFinite(geo.lng)) {
      lat = geo.lat;
      lng = geo.lng;
      if (geo.city) geocodedCity = geo.city;
      if (geo.sector) geocodedSector = geo.sector;
      if (geo.zona) geocodedZona = geo.zona;
    } else {
      const searchHits = await searchOsmAddresses(
        `${addressParts.strada} ${addressParts.numar}`,
        queryCity
      );
      const best = searchHits[0];
      if (best && Number.isFinite(best.lat) && Number.isFinite(best.lng)) {
        lat = best.lat;
        lng = best.lng;
        if (best.city) geocodedCity = best.city;
        if (best.sector) geocodedSector = best.sector;
        if (best.zona) geocodedZona = best.zona;
      }
    }
  }

  const candidateCity = matchRomanianCityOption(geocodedCity || addressParts.city) || "București";

  const [{ loadCityH3Bundle }, { latLngToBaseCell, resolveH3PinContext }] = await Promise.all([
    importWithRetry(() => import("../core/geo/svc_geo-grid-store"), { reloadOnStale: true }),
    importWithRetry(() => import("../core/geo/utl_h3-engine"), { reloadOnStale: true }),
  ]);

  const { bundle, existsInDb } = await loadCityH3Bundle(candidateCity);

  // Match building in Risc seismic / Regim înălțime database by street + number (+ optional bloc/sector)
  const matchedBuilding = matchSeismicBuildingByAddress(bundle.seismicRisk?.items || [], {
    strada: addressParts.strada,
    numar: addressParts.numar,
    bloc: addressParts.bloc,
    sector: geocodedSector || addressParts.sector,
  });

  if ((lat === null || lng === null) && matchedBuilding && typeof matchedBuilding.lat === "number" && typeof matchedBuilding.lng === "number") {
    lat = matchedBuilding.lat;
    lng = matchedBuilding.lng;
  }

  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error(
      "Nu am putut localiza coordonatele adresei pe hartă. Verifică strada, numărul și orașul."
    );
  }

  const hasAnyMapEditorData =
    existsInDb &&
    (Object.keys(bundle.grid.cellZones).length > 0 ||
      Object.keys(bundle.grid.cellFeatures).length > 0 ||
      Object.keys(bundle.adminLayers.oras.cellZones).length > 0 ||
      Object.keys(bundle.adminLayers.sector.cellZones).length > 0 ||
      Object.keys(bundle.adminLayers.zona.cellZones).length > 0 ||
      bundle.pois.pois.length > 0 ||
      bundle.seismicRisk.items.length > 0);

  if (!hasAnyMapEditorData) {
    throw new Error(
      `Nu există încă date configurate în Map Editor pentru orașul ${candidateCity}.`
    );
  }

  const h3Index = latLngToBaseCell(lat, lng);
  const h3 = resolveH3PinContext(lat, lng, bundle.grid, bundle.pois);

  // Resolve all 4 administrative layers (Oraș, Sector, Cartier, Zonă / Micro-zonă)
  const orasZoneId = bundle.adminLayers.oras.cellZones[h3Index];
  const orasZone = orasZoneId
    ? bundle.adminLayers.oras.zones.find((z) => z.id === orasZoneId)
    : undefined;

  const sectorZoneId = bundle.adminLayers.sector.cellZones[h3Index];
  const sectorZone = sectorZoneId
    ? bundle.adminLayers.sector.zones.find((z) => z.id === sectorZoneId)
    : undefined;

  const zonaZoneId = bundle.adminLayers.zona.cellZones[h3Index];
  const zonaZone = zonaZoneId
    ? bundle.adminLayers.zona.zones.find((z) => z.id === zonaZoneId)
    : undefined;

  const resolvedCity =
    matchRomanianCityOption(orasZone?.name || bundle.grid.cityName || candidateCity) ||
    baseState.propertyCity;

  const resolvedSector = matchSectorOption(
    sectorZone?.name || h3.sector || matchedBuilding?.sector || geocodedSector || baseState.sector,
    resolvedCity
  );

  const rawZones = dedupeStrings([
    h3.zoneName ? matchZoneOption(h3.zoneName, resolvedCity) : "",
    zonaZone?.name ? matchZoneOption(zonaZone.name, resolvedCity) : "",
    ...h3.microZones.map((mz) => matchZoneOption(mz, resolvedCity)),
    !h3.zoneName && !zonaZone?.name && geocodedZona
      ? matchZoneOption(geocodedZona, resolvedCity)
      : "",
  ]);

  const nextZoneList = rawZones.length > 0 ? rawZones : baseState.zoneList;
  const nextZonaStr = nextZoneList.join(", ") || baseState.zona;

  // Map Editor POI categories -> Property Împrejurimi fields
  const nextEducatie = h3.cartierFields.educatie || baseState.imprejurimiEducatie;
  const nextComert = h3.cartierFields.comert || baseState.imprejurimiComert;
  const nextBenzinarii = h3.cartierFields.benzinarii || baseState.imprejurimiBenzinarii;
  const nextSanatate = h3.cartierFields.sanatate || baseState.imprejurimiSanatate;
  const nextRelaxare =
    mergeCommaSeparatedValues(h3.cartierFields.relaxare, h3.cartierFields.sport) ||
    baseState.imprejurimiRelaxare;
  const nextDivertisment = h3.cartierFields.divertisment || baseState.imprejurimiDivertisment;
  const nextObiective =
    mergeCommaSeparatedValues(h3.cartierFields.obiective, h3.cartierFields.lacasuri_cult) ||
    baseState.imprejurimiObiective;

  // Map Editor Transport categories -> Property Transport fields
  const nextMetrou =
    h3.transportFields.metrou.length > 0 ? h3.transportFields.metrou : baseState.transportMetrou;
  const nextTramvaie =
    h3.transportFields.tramvaie.length > 0
      ? h3.transportFields.tramvaie
      : baseState.transportTramvaie;
  const nextAutobuze =
    h3.transportFields.autobuze.length > 0
      ? h3.transportFields.autobuze
      : baseState.transportAutobuze;
  const nextTroleibuze =
    h3.transportFields.troleibuze.length > 0
      ? h3.transportFields.troleibuze
      : baseState.transportTroleibuze;

  // Building-level data from matched Risc seismic / Regim înălțime record
  const formattedBuildingHeight = matchedBuilding?.heightRegime
    ? formatHeightRegimeDisplay(matchedBuilding.heightRegime) || matchedBuilding.heightRegime
    : "";
  const nextTotalFloors = formattedBuildingHeight || baseState.totalFloors;
  const nextAnulConstructiei = matchedBuilding?.yearBuilt || baseState.anulConstructiei;
  const nextBloc = baseState.bloc || matchedBuilding?.bloc || "";
  const mappedSeismicOption = matchedBuilding
    ? mapSeismicCategoryToCrmOption(matchedBuilding.category)
    : "";

  const filledCategories: string[] = [];
  if (orasZone?.name || bundle.grid.cityName) filledCategories.push("Oraș");
  if (sectorZone?.name || h3.sector || matchedBuilding?.sector) filledCategories.push("Sector");
  if (rawZones.length > 0) filledCategories.push("Cartier / Zonă");
  if (formattedBuildingHeight) filledCategories.push("Regim înălțime (Etaje bloc)");
  if (matchedBuilding?.yearBuilt) filledCategories.push("An construcție");
  if (mappedSeismicOption) filledCategories.push(`Risc seismic (${matchedBuilding?.category})`);
  if (
    h3.transportFields.metrou.length > 0 ||
    h3.transportFields.tramvaie.length > 0 ||
    h3.transportFields.autobuze.length > 0 ||
    h3.transportFields.troleibuze.length > 0 ||
    h3.transportFields.tren.length > 0 ||
    h3.transportFields.aeroport.length > 0
  ) {
    filledCategories.push("Transport public");
  }
  if (
    h3.cartierFields.educatie ||
    h3.cartierFields.comert ||
    h3.cartierFields.benzinarii ||
    h3.cartierFields.sanatate ||
    h3.cartierFields.relaxare ||
    h3.cartierFields.sport ||
    h3.cartierFields.divertisment ||
    h3.cartierFields.obiective ||
    h3.cartierFields.lacasuri_cult
  ) {
    filledCategories.push("Împrejurimi & Puncte de interes");
  }
  if (h3.suggestedViews.length > 0) {
    filledCategories.push("Priveliște");
  }

  const nextState: PropertyCriteriaFormState = {
    ...baseState,
    propertyCountry: "România",
    propertyCity: resolvedCity,
    sector: resolvedSector,
    strada: addressParts.strada,
    numar: addressParts.numar,
    ...(nextBloc ? { bloc: nextBloc } : {}),
    ...(nextTotalFloors ? { totalFloors: nextTotalFloors } : {}),
    ...(nextAnulConstructiei ? { anulConstructiei: nextAnulConstructiei } : {}),
    zona: nextZonaStr,
    zoneList: nextZoneList,
    latitude: String(Number(lat.toFixed(6))),
    longitude: String(Number(lng.toFixed(6))),
    imprejurimiEducatie: nextEducatie,
    imprejurimiComert: nextComert,
    imprejurimiBenzinarii: nextBenzinarii,
    imprejurimiSanatate: nextSanatate,
    imprejurimiRelaxare: nextRelaxare,
    imprejurimiDivertisment: nextDivertisment,
    imprejurimiObiective: nextObiective,
    transportMetrou: nextMetrou,
    transportTramvaie: nextTramvaie,
    transportAutobuze: nextAutobuze,
    transportTroleibuze: nextTroleibuze,
  };

  const rawPatch = buildLeadUpdatePatch({
    lead,
    state: nextState,
    mode: "property",
    isOwnerVariant: true,
  });

  // Preserve extra Map Editor details (Tren, Aeroport, Priveliște, Risc seismic) and public map overlay layers
  const nextExtracted: any = rawPatch.extractedData ? { ...rawPatch.extractedData } : {};
  const approxLatNum = parseCoordValue(baseState.approxLatitude);
  const approxLngNum = parseCoordValue(baseState.approxLongitude);
  const effectiveAreaRadius = clampApproximateRadius(baseState.approxRadius);
  const useApproxCenter =
    baseState.locationPublishMode === "approximate" &&
    approxLatNum !== null &&
    approxLngNum !== null;
  nextExtracted.mapEditorPublicData = buildPublicMapEditorOverlayData(h3, {
    cityPois: bundle.pois.pois,
    areaCenterLat:
      baseState.locationPublishMode === "none" && h3.zoneCenter
        ? h3.zoneCenter.lat
        : useApproxCenter
          ? (approxLatNum as number)
          : lat,
    areaCenterLng:
      baseState.locationPublishMode === "none" && h3.zoneCenter
        ? h3.zoneCenter.lng
        : useApproxCenter
          ? (approxLngNum as number)
          : lng,
    areaRadiusMeters: effectiveAreaRadius,
  });
  if (h3.transportFields.tren.length > 0 || h3.transportFields.aeroport.length > 0) {
    nextExtracted.presentationSections = {
      ...(nextExtracted.presentationSections || {}),
      transport: {
        ...(nextExtracted.presentationSections?.transport || {}),
        ...(h3.transportFields.tren.length > 0
          ? { Tren: h3.transportFields.tren.join(", ") }
          : {}),
        ...(h3.transportFields.aeroport.length > 0
          ? { Aeroport: h3.transportFields.aeroport.join(", ") }
          : {}),
      },
    };
  }
  if (h3.suggestedViews.length > 0) {
    const existingViews: string[] = Array.isArray(nextExtracted.crmData?.dotari?.priveliste)
      ? nextExtracted.crmData.dotari.priveliste
      : [];
    nextExtracted.crmData = {
      ...(nextExtracted.crmData || {}),
      dotari: {
        ...(nextExtracted.crmData?.dotari || {}),
        priveliste: dedupeStrings([...existingViews, ...h3.suggestedViews]),
      },
    };
  }
  if (matchedBuilding) {
    if (mappedSeismicOption) {
      nextExtracted.crmData = {
        ...(nextExtracted.crmData || {}),
        caracteristici: {
          ...(nextExtracted.crmData?.caracteristici || {}),
          alteDetalii: {
            ...(nextExtracted.crmData?.caracteristici?.alteDetalii || {}),
            riscSeismic: mappedSeismicOption,
          },
        },
      };
    }
    nextExtracted.seismicRiskMatch = {
      id: matchedBuilding.id,
      address: matchedBuilding.address,
      category: matchedBuilding.category,
      ...(matchedBuilding.bloc ? { bloc: matchedBuilding.bloc } : {}),
      ...(matchedBuilding.corp ? { corp: matchedBuilding.corp } : {}),
      ...(matchedBuilding.sector ? { sector: matchedBuilding.sector } : {}),
      ...(matchedBuilding.yearBuilt ? { yearBuilt: matchedBuilding.yearBuilt } : {}),
      ...(formattedBuildingHeight ? { heightRegime: formattedBuildingHeight } : {}),
      ...(matchedBuilding.apartments ? { apartments: matchedBuilding.apartments } : {}),
      ...(matchedBuilding.expertiseYear ? { expertiseYear: matchedBuilding.expertiseYear } : {}),
      ...(matchedBuilding.technicalExpertName
        ? { technicalExpertName: matchedBuilding.technicalExpertName }
        : {}),
      ...(matchedBuilding.previousCategories
        ? { previousCategories: matchedBuilding.previousCategories }
        : {}),
      ...(matchedBuilding.notes ? { notes: matchedBuilding.notes } : {}),
      matchedAt: new Date().toISOString(),
    };
  }
  rawPatch.extractedData = nextExtracted;

  const titleRule = automationSettingsService.getCachedTitleRule(tenantId);
  const syncedPatch = applySyncedTitleAndDescriptionToPatch({
    prevLead: lead,
    patch: rawPatch,
    titleRule,
  });

  const persisted = await leadsService.updateLeadData(lead.id, syncedPatch);
  const mergedPatch: Partial<Lead> = {
    ...syncedPatch,
    ...(persisted?.title ? { title: persisted.title } : {}),
    ...(persisted?.requirements !== undefined ? { requirements: persisted.requirements } : {}),
    ...(persisted?.criteriiFormular ? { criteriiFormular: persisted.criteriiFormular } : {}),
    ...(persisted?.extractedData ? { extractedData: persisted.extractedData } : {}),
    ...(persisted?.propertyId ? { propertyId: persisted.propertyId } : {}),
    ...(persisted?.sourcePropertyId ? { sourcePropertyId: persisted.sourcePropertyId } : {}),
    ...(persisted?.isSharedLead === false ? { isSharedLead: false } : {}),
    ...(persisted?.docVersion !== undefined ? { docVersion: persisted.docVersion } : {}),
    ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
  };

  await publishPublicShareSnapshot(
    { ...lead, ...(persisted || {}), ...mergedPatch, isSummary: false },
    { tenantId: (persisted as any)?.tenantId || tenantId, force: true }
  );

  return {
    mergedPatch,
    filledCategories,
    pinWarning: h3.pinWarning,
    matchedBuilding,
  };
}
