import { formatHeightRegimeDisplay } from "../geo/utl_height-regime";

export interface PortalDescriptionAppendConfig {
  apartament: boolean;
  bloc: boolean;
  cartier: boolean;
  transport: boolean;
}

export const DEFAULT_PORTAL_DESCRIPTION_APPENDS: PortalDescriptionAppendConfig = {
  apartament: false,
  bloc: false,
  cartier: false,
  transport: false,
};

export function readPortalDescriptionAppends(
  lead: Record<string, any> | null | undefined
): PortalDescriptionAppendConfig {
  const raw =
    lead?.extractedData?.portalDescriptionAppends ||
    lead?.portalDescriptionAppends ||
    null;
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_PORTAL_DESCRIPTION_APPENDS };
  }
  return {
    apartament: raw.apartament === true,
    bloc: raw.bloc === true,
    cartier: raw.cartier === true,
    transport: raw.transport === true,
  };
}

function cleanValue(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  if (Array.isArray(raw)) {
    const items = raw
      .map((item) => cleanValue(item))
      .filter(Boolean);
    return Array.from(new Set(items)).join(", ");
  }
  const str = String(raw).trim();
  if (!str || str === "-" || str === "—" || str.toLowerCase() === "n/a" || str.toLowerCase() === "null") {
    return "";
  }
  return str;
}

function firstNonEmpty(...candidates: unknown[]): string {
  for (const candidate of candidates) {
    const val = cleanValue(candidate);
    if (val) return val;
  }
  return "";
}

function formatMpValue(raw: string): string {
  if (!raw) return "";
  if (/\bmp\b|m²|m2/i.test(raw)) return raw;
  return `${raw} mp`;
}

function formatBuildingCategoryLabel(raw: string): string {
  const norm = raw.trim().toLowerCase();
  if (!norm) return "";
  if (norm === "apartament" || norm === "apartamente") return "Apartament";
  if (norm === "garsoniera" || norm === "garsonieră" || norm === "studio") return "Garsonieră / Studio";
  if (norm === "casa/vila" || norm === "casă / vilă" || norm === "casa / vila" || norm === "case / vile") {
    return "Casă / Vilă";
  }
  if (norm === "birouri" || norm === "birou") return "Birouri";
  if (norm === "spatiu comercial" || norm === "spațiu comercial" || norm === "spatii comerciale") {
    return "Spațiu comercial";
  }
  if (norm === "spatiu industrial" || norm === "spațiu industrial" || norm === "spatii industriale") {
    return "Spațiu industrial";
  }
  if (norm === "teren" || norm === "terenuri") return "Teren";
  return raw;
}

function shouldIncludeLandArea(rawCategory: string, formattedCategory: string): boolean {
  const norm = `${rawCategory} ${formattedCategory}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return /\b(casa|case|vila|vile|teren|terenuri)\b/.test(norm);
}

function buildSectionBlock(heading: string, rows: Array<[string, string]>): string {
  const lines = rows
    .filter(([, value]) => Boolean(value && value.trim()))
    .map(([label, value]) => `${label}: ${value.trim()}`);
  if (lines.length === 0) return "";
  return `${heading}\n\n${lines.join("\n")}`;
}

/**
 * Formats the enabled property detail sections (APARTAMENT, BLOC, CARTIER, TRANSPORT)
 * to be appended to the listing description when publishing to real estate platforms.
 */
export function buildPortalDescriptionAppendedBlocks(
  lead: Record<string, any> | null | undefined,
  configOverride?: PortalDescriptionAppendConfig
): string[] {
  if (!lead || typeof lead !== "object") return [];
  const config = configOverride ?? readPortalDescriptionAppends(lead);
  if (!config.apartament && !config.bloc && !config.cartier && !config.transport) {
    return [];
  }

  const crm = lead?.extractedData?.crmData || {};
  const carac = crm?.caracteristici || {};
  const caracDet = carac?.detalii || {};
  const suprafete = carac?.suprafete || {};
  const alteDetalii = carac?.alteDetalii || {};
  const dotari = crm?.dotari || {};
  const utilitati = crm?.utilitati || {};
  const criterii = lead?.criteriiFormular || crm?.criteriiFormular || {};
  const pres = lead?.extractedData?.presentationSections || {};
  const presConfig = pres?.configuratie || {};
  const presBloc = pres?.bloc || {};
  const presImprejurimi = pres?.imprejurimi || pres?.cartier || {};
  const presTransport = pres?.transport || {};

  const blocks: string[] = [];

  if (config.apartament) {
    const rawBuildingType = firstNonEmpty(
      criterii?.buildingType,
      lead?.buildingType,
      lead?.categoria,
      crm?.detaliiGenerale?.categoria,
      presConfig?.["Categorie"]
    );
    const categorie = formatBuildingCategoryLabel(rawBuildingType);
    const compartimentare = firstNonEmpty(
      criterii?.compartimentare,
      lead?.compartimentare,
      caracDet?.compartimentare,
      alteDetalii?.compartimentare,
      presConfig?.["Compartimentare"]
    );
    const camere = firstNonEmpty(
      criterii?.selectedRooms,
      lead?.selectedRooms,
      lead?.rooms,
      caracDet?.camere,
      presConfig?.["Număr camere"],
      presConfig?.["Camere"]
    );
    const bai = firstNonEmpty(
      criterii?.selectedBaths,
      lead?.selectedBaths,
      lead?.baths,
      caracDet?.bai,
      presConfig?.["Număr băi"],
      presConfig?.["Băi"]
    );
    const etaj = firstNonEmpty(
      criterii?.selectedFloors,
      lead?.selectedFloors,
      lead?.floor,
      caracDet?.etaj,
      presConfig?.["Etaj"]
    );
    const etajeBloc = firstNonEmpty(
      criterii?.totalFloors,
      lead?.totalFloors,
      caracDet?.totalEtaje,
      alteDetalii?.nrEtaje,
      presConfig?.["Etaje bloc"],
      presConfig?.["Etaje total bloc"]
    );
    const mobilare = firstNonEmpty(
      criterii?.mobilare,
      lead?.mobilare,
      dotari?.mobilat,
      presConfig?.["Mobilare"]
    );
    const utilare = firstNonEmpty(
      criterii?.utilare,
      lead?.utilare,
      dotari?.utilare,
      presConfig?.["Utilare"]
    );
    const tipParcare = firstNonEmpty(
      criterii?.tipParcare,
      lead?.tipParcare,
      dotari?.tipParcare,
      lead?.parcare,
      dotari?.parcare,
      presConfig?.["Tip parcare"]
    );
    const locuriParcare = firstNonEmpty(
      criterii?.numarLocuriParcare,
      dotari?.numarLocuriParcare,
      presConfig?.["Locuri parcare"]
    );
    const anConstructie = firstNonEmpty(
      criterii?.anulConstructiei,
      lead?.anulConstructiei,
      lead?.constructionYear,
      alteDetalii?.anConstructie,
      caracDet?.anConstructie,
      presConfig?.["Anul construcției"],
      presConfig?.["An construcție"]
    );
    const anRenovare = firstNonEmpty(
      criterii?.anulUltimeiRenovari,
      alteDetalii?.anRenovare,
      presConfig?.["Anul ultimei renovări"]
    );
    const suprafataUtila = formatMpValue(
      firstNonEmpty(
        criterii?.suprafataUtila,
        lead?.suprafataUtila,
        lead?.usefulArea,
        suprafete?.utila,
        suprafete?.suprafataUtila,
        presConfig?.["Suprafață utilă"]
      )
    );
    const suprafataConstruita = formatMpValue(
      firstNonEmpty(
        criterii?.suprafataConstruita,
        lead?.suprafataConstruita,
        suprafete?.construita,
        suprafete?.suprafataConstruita,
        presConfig?.["Suprafață construită"]
      )
    );
    const suprafataTeren = shouldIncludeLandArea(rawBuildingType, categorie)
      ? formatMpValue(
          firstNonEmpty(
            criterii?.suprafataTeren,
            lead?.suprafataTeren,
            suprafete?.teren,
            suprafete?.suprafataTeren
          )
        )
      : "";
    const sursaIncalzire = firstNonEmpty(
      criterii?.sistemIncalzire,
      lead?.sursaIncalzire,
      utilitati?.sistemIncalzire,
      presConfig?.["Sursă încălzire"],
      presConfig?.["Sistem încălzire"]
    );
    const metodaIncalzire = firstNonEmpty(
      criterii?.metodaIncalzire,
      lead?.modIncalzire,
      presConfig?.["Metodă încălzire"]
    );
    const sursaRacire = firstNonEmpty(
      criterii?.sursaRacire,
      utilitati?.climatizare,
      presConfig?.["Sursă răcire"]
    );
    const metodaRacire = firstNonEmpty(
      criterii?.metodaRacire,
      presConfig?.["Metodă răcire"]
    );

    const block = buildSectionBlock("APARTAMENT", [
      ["Categorie", categorie],
      ["Compartimentare", compartimentare],
      ["Camere", camere],
      ["Băi", bai],
      ["Etaj", etaj],
      ["Etaje bloc", formatHeightRegimeDisplay(etajeBloc) || etajeBloc],
      ["Mobilare", mobilare],
      ["Utilare", utilare],
      ["Tip parcare", tipParcare],
      ["Locuri parcare", locuriParcare],
      ["Anul construcției", anConstructie],
      ["Anul ultimei renovări", anRenovare],
      ["Suprafață utilă", suprafataUtila],
      ["Suprafață construită", suprafataConstruita],
      ["Suprafață teren", suprafataTeren],
      ["Sursă încălzire", sursaIncalzire],
      ["Metodă încălzire", metodaIncalzire],
      ["Sursă răcire", sursaRacire],
      ["Metodă răcire", metodaRacire],
    ]);
    if (block) blocks.push(block);
  }

  if (config.bloc) {
    const lift = firstNonEmpty(
      criterii?.lift,
      lead?.lift,
      alteDetalii?.lift,
      presBloc?.["Lift"]
    );
    const rampe = firstNonEmpty(
      criterii?.rampeDizabilitati,
      lead?.rampeDizabilitati,
      alteDetalii?.rampeDizabilitati,
      presBloc?.["Rampe acces dizabilități"],
      presBloc?.["Rampe persoane dizabilități"]
    );
    const acces = firstNonEmpty(
      criterii?.blocAcces,
      presBloc?.["Acces"]
    );
    const spatii = firstNonEmpty(
      criterii?.blocSpatiiList,
      criterii?.blocSpatii,
      presBloc?.["Spații"]
    );
    const blocDotari = firstNonEmpty(
      criterii?.blocDotariList,
      criterii?.blocDotari,
      presBloc?.["Dotări"]
    );
    const servicii = firstNonEmpty(
      criterii?.blocServiciiList,
      criterii?.blocServicii,
      presBloc?.["Servicii"]
    );

    const block = buildSectionBlock("BLOC", [
      ["Lift", lift],
      ["Rampe acces dizabilități", rampe],
      ["Acces", acces],
      ["Spații", spatii],
      ["Dotări", blocDotari],
      ["Servicii", servicii],
    ]);
    if (block) blocks.push(block);
  }

  if (config.cartier) {
    const educatie = firstNonEmpty(
      criterii?.imprejurimiEducatie,
      presImprejurimi?.["Educație"],
      presImprejurimi?.["Educatie"]
    );
    const comert = firstNonEmpty(
      criterii?.imprejurimiComert,
      presImprejurimi?.["Comerț"],
      presImprejurimi?.["Comert"]
    );
    const benzinarii = firstNonEmpty(
      criterii?.imprejurimiBenzinarii,
      presImprejurimi?.["Benzinării"],
      presImprejurimi?.["Benzinarii"]
    );
    const sanatate = firstNonEmpty(
      criterii?.imprejurimiSanatate,
      presImprejurimi?.["Sănătate"],
      presImprejurimi?.["Sanatate"]
    );
    const relaxare = firstNonEmpty(
      criterii?.imprejurimiRelaxare,
      presImprejurimi?.["Relaxare"]
    );
    const divertisment = firstNonEmpty(
      criterii?.imprejurimiDivertisment,
      presImprejurimi?.["Divertisment"]
    );
    const obiective = firstNonEmpty(
      criterii?.imprejurimiObiective,
      presImprejurimi?.["Obiective"]
    );

    const block = buildSectionBlock("CARTIER", [
      ["Educație", educatie],
      ["Comerț", comert],
      ["Benzinării", benzinarii],
      ["Sănătate", sanatate],
      ["Relaxare", relaxare],
      ["Divertisment", divertisment],
      ["Obiective", obiective],
    ]);
    if (block) blocks.push(block);
  }

  if (config.transport) {
    const metrou = firstNonEmpty(
      criterii?.transportMetrou,
      presTransport?.["Metrou"]
    );
    const tramvai = firstNonEmpty(
      criterii?.transportTramvaie,
      presTransport?.["Tramvaie"],
      presTransport?.["Tramvai"]
    );
    const autobuz = firstNonEmpty(
      criterii?.transportAutobuze,
      presTransport?.["Autobuze"],
      presTransport?.["Autobuz"]
    );
    const troleibuz = firstNonEmpty(
      criterii?.transportTroleibuze,
      presTransport?.["Troleibuze"],
      presTransport?.["Troleibuz"]
    );
    const tren = firstNonEmpty(presTransport?.["Tren"]);
    const aeroport = firstNonEmpty(presTransport?.["Aeroport"]);

    const block = buildSectionBlock("TRANSPORT", [
      ["Metrou", metrou],
      ["Tramvai", tramvai],
      ["Autobuz", autobuz],
      ["Troleibuz", troleibuz],
      ["Tren", tren],
      ["Aeroport", aeroport],
    ]);
    if (block) blocks.push(block);
  }

  return blocks;
}

/**
 * Returns the final description string sent to real estate platforms by appending
 * any enabled structured sections (APARTAMENT / BLOC / CARTIER / TRANSPORT) after
 * the property's base description.
 */
export function composePortalDescription(
  baseDescription: string,
  lead: Record<string, any> | null | undefined,
  configOverride?: PortalDescriptionAppendConfig
): string {
  const cleanBase = String(baseDescription || "").trim();
  const appendedBlocks = buildPortalDescriptionAppendedBlocks(lead, configOverride);
  if (appendedBlocks.length === 0) return cleanBase;
  const suffix = appendedBlocks.join("\n\n");
  return cleanBase ? `${cleanBase}\n\n${suffix}` : suffix;
}
