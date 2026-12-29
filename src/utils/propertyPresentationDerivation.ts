import type { Lead } from "../services/leadsService";
import { getCleanDisplayImageUrl } from "./imageUtils";
import { getImageIdentityKey } from "./publicContentUtils";
import { formatHeightRegimeDisplay } from "../core/geo/utl_height-regime";

export interface PropertyAddressDetails {
  oras: string;
  sector: string;
  zona: string;
  strada: string;
  fullSummary: string;
}

export interface PropertyPriceParts {
  amount: string;
  symbol: string;
  isRent: boolean;
  fullText: string;
}

export interface DerivedPropertyCharacteristics {
  suprafataUtila: string;
  compartimentare: string;
  etaj: string;
  etajVal: string;
  totalEtaje: string;
  anConstructie: string;
  camere: string;
  bai: string;
  balcoane: string;
  stareInterior: string;
  categorieGeneral: string;
  camereGeneral: string;
  baiGeneral: string;
  etajApartamentGeneral: string;
  etajeTotalBlocGeneral: string;
  mobilareGeneral: string;
  utilareGeneral: string;
  sistemIncalzireGeneral: string;
  metodaIncalzireGeneral: string;
  suprafataConstruitaGeneral: string;
  tipParcareGeneral: string;
  numarLocuriParcareGeneral: string;
  zonaGeneral: string;
  liftGeneral: string;
  gradinaGeneral: string;
  balcoaneTeraseGeneral: string;
  utilitatiGeneral: string;
  serviciiImobilGeneral: string;
}

/**
 * Compiles deduplicated clean display URLs for a property, preserving explicit
 * user-saved `lead.images` ordering first and respecting explicit empty galleries.
 */
export function compilePropertyImages(lead: Lead): string[] {
  const images: string[] = [];
  const seenIds = new Set<string>();
  const addClean = (raw: string | undefined | null) => {
    if (!raw || typeof raw !== "string") return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const identity = getImageIdentityKey(trimmed) || trimmed;
    if (seenIds.has(identity)) return;
    const clean = getCleanDisplayImageUrl(trimmed);
    if (clean) {
      seenIds.add(identity);
      images.push(clean);
    }
  };

  const rawImages = (lead as any)?.images;
  const hasExplicitImagesArray = Array.isArray(rawImages);
  const coverStr = typeof lead?.coverImage === "string" ? lead.coverImage.trim() : "";

  if (hasExplicitImagesArray && rawImages.length === 0 && !coverStr) {
    return [];
  }

  if (hasExplicitImagesArray && rawImages.length > 0) {
    const explicitIds = new Set(
      rawImages
        .map((item: any) => {
          const url = typeof item === "string" ? item : item?.original;
          return getImageIdentityKey(url);
        })
        .filter(Boolean)
    );
    if (coverStr && !explicitIds.has(getImageIdentityKey(coverStr))) {
      addClean(coverStr);
    }
    rawImages.forEach((item: any) => {
      const url = typeof item === "string" ? item : item?.original;
      addClean(url);
    });
  } else if (coverStr) {
    addClean(coverStr);
  }

  const crmImagini = lead?.extractedData?.crmData?.imagini;
  if (crmImagini) {
    const categories = ["living", "camera", "bucatarie", "baie", "alteSpatii"] as const;
    categories.forEach((cat) => {
      const list = crmImagini[cat];
      if (Array.isArray(list)) {
        list.forEach((item: any) => {
          const url = typeof item === "string" ? item : item?.original;
          addClean(url);
        });
      }
    });
  }

  return images;
}

export function derivePropertyAddressDetails(lead: Lead): PropertyAddressDetails {
  const loc = lead?.extractedData?.crmData?.detaliiGenerale?.localizare;
  const rawZone = Array.isArray(loc?.zona)
    ? loc.zona.join(", ")
    : loc?.zona || lead?.zone || "";

  let sector = "";
  const searchString = `${rawZone} ${loc?.strada || ""} ${lead?.title || ""}`.toLowerCase();
  const sectorMatch =
    searchString.match(/sector\s*([1-6])/i) || searchString.match(/s([1-6])\b/i);
  if (sectorMatch) {
    sector = `Sector ${sectorMatch[1]}`;
  } else if (
    rawZone.toLowerCase().includes("nord") ||
    rawZone.toLowerCase().includes("aviatiei") ||
    rawZone.toLowerCase().includes("floreasca") ||
    rawZone.toLowerCase().includes("baneasa")
  ) {
    sector = "Sector 1";
  } else if (
    rawZone.toLowerCase().includes("teclu") ||
    rawZone.toLowerCase().includes("titan") ||
    rawZone.toLowerCase().includes("dristor") ||
    rawZone.toLowerCase().includes("pallady")
  ) {
    sector = "Sector 3";
  } else if (rawZone.toLowerCase().includes("pipera")) {
    sector = "Ilfov / Nord";
  } else {
    sector = "Sector 1 / Central";
  }

  const oras = loc?.oras || "București";
  const zona = rawZone || "Aviației / Nord";
  const strada = loc?.strada || "Str. Șoseaua Pipera / Zonă rezidențială";

  return {
    oras,
    sector,
    zona,
    strada,
    fullSummary: `${strada}, ${zona}, ${sector}, ${oras}`,
  };
}

export function extractDigitsOnlyPrice(raw: unknown): string {
  const str = String(raw ?? "").trim();
  if (!str || str === "-" || str.toUpperCase() === "N/A" || str === "null") return "";
  const withoutZeroCents = str.replace(/[.,]00(?=\s*(?:€|eur|euro|ron|lei|\/|$))/gi, "");
  return withoutZeroCents.replace(/\D+/g, "");
}

export function derivePropertyPriceParts(lead: Lead, isRent: boolean): PropertyPriceParts {
  const crmData = lead?.extractedData?.crmData;
  const normalizeCandidate = (val: unknown): string => {
    if (val === null || val === undefined) return "";
    const s = String(val).trim();
    if (!s || s === "-" || s.toUpperCase() === "N/A") return "";
    return s;
  };

  const topLevelPrice = normalizeCandidate(lead?.price);
  const crmPrice = normalizeCandidate(crmData?.pret?.detalii?.pret);
  const rawStr = topLevelPrice || crmPrice || (isRent ? "775" : "145.000");

  let numOnly = rawStr
    .replace(/\s*(?:EUR|eur|euro|Euro|lei|RON|ron|€|\/.*|pe\s+lun[aă])/gi, "")
    .trim();

  if (!numOnly) {
    numOnly = isRent ? "775" : "145.000";
  }

  return {
    amount: numOnly,
    symbol: "€",
    isRent,
    fullText: `${numOnly} €${isRent ? " / lună" : ""}`,
  };
}

export function derivePropertyCharacteristics(
  lead: Lead,
  addressDetails: PropertyAddressDetails
): DerivedPropertyCharacteristics {
  const crmData = lead?.extractedData?.crmData;
  const rawDescText = `${crmData?.descriere?.continut || ""} ${(lead as any)?.description || ""} ${lead?.title || ""} ${lead?.notes || ""}`;

  const suprafataUtilaRaw =
    crmData?.caracteristici?.suprafete?.utila ||
    (lead as any)?.surface ||
    (lead as any)?.suprafata ||
    (lead as any)?.area;
  let suprafataFromText = "";
  if (!suprafataUtilaRaw) {
    const m = rawDescText.match(/(\d+)\s*(?:mp|m2|mp\b)/i);
    if (m) suprafataFromText = m[1];
  }
  const suprafataUtila = suprafataUtilaRaw
    ? String(suprafataUtilaRaw).includes("mp")
      ? String(suprafataUtilaRaw)
      : `${suprafataUtilaRaw} mp`
    : suprafataFromText
      ? `${suprafataFromText} mp`
      : "-";

  let compFromText = "";
  const leadCompRaw =
    crmData?.caracteristici?.detalii?.compartimentare ||
    (lead as any)?.compartimentare ||
    (lead as any)?.partitioning;
  if (!leadCompRaw) {
    const textLower = rawDescText.toLowerCase();
    if (textLower.includes("semidecomandat")) compFromText = "Semidecomandat";
    else if (textLower.includes("decomandat")) compFromText = "Decomandat";
    else if (textLower.includes("nedecomandat")) compFromText = "Nedecomandat";
    else if (textLower.includes("circular")) compFromText = "Circular";
    else if (textLower.includes("open space") || textLower.includes("openspace"))
      compFromText = "Open space";
  }
  const compartimentare = leadCompRaw || compFromText || "Decomandat";

  let etajFromText = "";
  const leadEtajRaw =
    crmData?.caracteristici?.detalii?.etaj ||
    (lead as any)?.floor ||
    (lead as any)?.etaj;
  if (!leadEtajRaw) {
    const m =
      rawDescText.match(/etaj(?:ul)?\s*(\d+)(?:\s*(?:\/|din|\s)\s*(\d+))?/i) ||
      rawDescText.match(/et\.?\s*(\d+)/i) ||
      rawDescText.match(/\betaj\s*(\d+)\b/i);
    if (m) etajFromText = m[2] ? `${m[1]} / ${m[2]}` : `${m[1]}`;
  }
  const etajVal = String(leadEtajRaw || etajFromText || "");
  const totalEtaje = String(
    (crmData?.caracteristici?.detalii as any)?.totalEtaje ||
      crmData?.caracteristici?.alteDetalii?.niveluriConstructie ||
      (lead as any)?.totalEtaje ||
      (lead as any)?.totalFloors ||
      ""
  );
  const etaj = etajVal
    ? totalEtaje && !etajVal.includes(totalEtaje)
      ? `${etajVal} / ${totalEtaje}`
      : etajVal
    : "-";

  let anFromText = "";
  const leadAnRaw =
    crmData?.caracteristici?.alteDetalii?.anConstructie ||
    (lead as any)?.year ||
    (lead as any)?.an ||
    (lead as any)?.anConstructie ||
    (lead as any)?.constructionYear;
  if (!leadAnRaw) {
    const m =
      rawDescText.match(/(?:anul?|construit|bloc)\s*(?:în|in)?\s*(19\d{2}|20\d{2})/i) ||
      rawDescText.match(/\b(19\d{2}|20[0-2]\d)\b/);
    if (m) anFromText = m[1];
  }
  const anConstructie = String(leadAnRaw || anFromText || "-");

  let camereFromText = "";
  const leadCamereRaw =
    crmData?.caracteristici?.detalii?.camere ||
    (lead as any)?.rooms ||
    (lead as any)?.camere ||
    (lead as any)?.bedrooms;
  if (!leadCamereRaw) {
    const m = rawDescText.match(/(\d+)\s*camere/i);
    if (m) camereFromText = m[1];
    else if (
      rawDescText.toLowerCase().includes("garsonieră") ||
      rawDescText.toLowerCase().includes("studio")
    ) {
      camereFromText = "1";
    }
  }
  const camere = String(leadCamereRaw || camereFromText || "-");

  let baiFromText = "";
  const leadBaiRaw =
    crmData?.caracteristici?.detalii?.bai ||
    (lead as any)?.bathrooms ||
    (lead as any)?.bai;
  if (!leadBaiRaw) {
    const m = rawDescText.match(/(\d+)\s*b[aă]i/i);
    if (m) baiFromText = m[1];
  }
  const bai = String(leadBaiRaw || baiFromText || "-");

  let balcoaneFromText = "";
  const leadBalcoaneRaw =
    crmData?.caracteristici?.suprafete?.balcoane ||
    (crmData?.caracteristici?.detalii as any)?.balcoane ||
    (lead as any)?.balconies ||
    (lead as any)?.balcoane;
  if (!leadBalcoaneRaw) {
    const m = rawDescText.match(/(\d+)\s*balco?ane?/i);
    if (m) balcoaneFromText = m[1];
  }
  const balcoaneRaw = leadBalcoaneRaw || balcoaneFromText;
  const balcoane = balcoaneRaw ? String(balcoaneRaw) : "-";

  const cfGeneral = (lead.criteriiFormular || (crmData as any)?.criteriiFormular || {}) as any;
  const leadStareRaw =
    cfGeneral?.stareInterior ||
    (lead as any)?.stareInterior ||
    (crmData?.caracteristici?.alteDetalii as any)?.stareInterior ||
    (crmData?.utilitati?.finisaje?.stare && crmData.utilitati.finisaje.stare.length > 0
      ? Array.isArray(crmData.utilitati.finisaje.stare)
        ? crmData.utilitati.finisaje.stare.join(", ")
        : String(crmData.utilitati.finisaje.stare)
      : crmData?.caracteristici?.alteDetalii?.stadiuConstructie ||
        (lead as any)?.stare ||
        (lead as any)?.condition);
  const stareInterior = String(leadStareRaw || "Buna");

  const dotariCrmGeneral =
    (crmData as any)?.dotari || (crmData?.utilitati as any)?.dotari || {};
  const rawCategorieGeneral = String(
    cfGeneral?.buildingType ||
      lead.buildingType ||
      crmData?.detaliiGenerale?.categoria ||
      lead.categoria ||
      "Apartament"
  ).trim();
  const categorieGeneral =
    rawCategorieGeneral === "Casa/Vila"
      ? "Casă / Vilă"
      : rawCategorieGeneral === "Spatiu Comercial"
        ? "Spațiu Comercial"
        : rawCategorieGeneral || "Apartament";
  const camereGeneral =
    (Array.isArray(cfGeneral?.selectedRooms) && cfGeneral.selectedRooms.length > 0
      ? cfGeneral.selectedRooms.join(", ")
      : "") || camere;
  const baiGeneral =
    (Array.isArray(cfGeneral?.selectedBaths) && cfGeneral.selectedBaths.length > 0
      ? cfGeneral.selectedBaths.join(", ")
      : "") ||
    (lead as any)?.baths ||
    bai;
  const etajApartamentGeneral =
    (Array.isArray(cfGeneral?.selectedFloors) && cfGeneral.selectedFloors.length > 0
      ? cfGeneral.selectedFloors.join(", ")
      : "") || (etajVal || "-");
  const rawEtajeTotalBlocGeneral =
    (cfGeneral?.totalFloors ? String(cfGeneral.totalFloors) : "") || (totalEtaje || "");
  const etajeTotalBlocGeneral =
    formatHeightRegimeDisplay(rawEtajeTotalBlocGeneral) || rawEtajeTotalBlocGeneral || "-";
  const mobilareGeneral =
    cfGeneral?.mobilare ||
    (lead as any)?.mobilare ||
    (Array.isArray(dotariCrmGeneral?.mobilat)
      ? dotariCrmGeneral.mobilat.join(", ")
      : dotariCrmGeneral?.mobilat) ||
    "-";
  const utilareGeneral =
    cfGeneral?.utilare || (lead as any)?.utilare || dotariCrmGeneral?.utilare || "-";
  const sistemIncalzireGeneral =
    cfGeneral?.sistemIncalzire ||
    (lead as any)?.sursaIncalzire ||
    (Array.isArray(crmData?.utilitati?.sistemIncalzire)
      ? crmData.utilitati.sistemIncalzire.join(", ")
      : crmData?.utilitati?.sistemIncalzire) ||
    "-";
  const metodaIncalzireGeneral =
    cfGeneral?.metodaIncalzire ||
    (lead as any)?.modIncalzire ||
    (crmData?.utilitati as any)?.metodaIncalzire ||
    "-";
  const rawSuprafataConstruita = String(
    cfGeneral?.suprafataConstruitaMin ||
      (lead as any)?.suprafataConstruitaMin ||
      crmData?.caracteristici?.suprafete?.construita ||
      ""
  ).trim();
  const suprafataConstruitaGeneral = rawSuprafataConstruita
    ? /mp/i.test(rawSuprafataConstruita)
      ? rawSuprafataConstruita
      : `${rawSuprafataConstruita} mp`
    : "-";
  const tipParcareGeneral =
    cfGeneral?.tipParcare || (lead as any)?.tipParcare || dotariCrmGeneral?.tipParcare || "-";
  const numarLocuriParcareGeneral =
    cfGeneral?.numarLocuriParcare ||
    (lead as any)?.numarLocuriParcare ||
    dotariCrmGeneral?.numarLocuriParcare ||
    "-";
  const zonaGeneral =
    (Array.isArray(cfGeneral?.zoneList) && cfGeneral.zoneList.length > 0
      ? cfGeneral.zoneList.join(", ")
      : Array.isArray(lead.zoneList) && lead.zoneList.length > 0
        ? lead.zoneList.join(", ")
        : lead.zone && lead.zone !== "București"
          ? lead.zone
          : addressDetails.zona !== "Nespecificat"
            ? addressDetails.zona
            : lead.zone || "-") || "-";
  const liftGeneral =
    cfGeneral?.lift ||
    (lead as any)?.lift ||
    (crmData?.caracteristici?.alteDetalii as any)?.lift ||
    "-";
  const gradinaGeneral =
    cfGeneral?.gradina ||
    (lead as any)?.gradina ||
    (crmData?.caracteristici?.alteDetalii as any)?.gradina ||
    "-";
  const balcoaneTeraseGeneral =
    (Array.isArray(cfGeneral?.balcoaneTeraseLogii) && cfGeneral.balcoaneTeraseLogii.length > 0
      ? cfGeneral.balcoaneTeraseLogii.join(", ")
      : "") ||
    (Array.isArray((lead as any)?.balcoaneTeraseLogii) &&
    (lead as any).balcoaneTeraseLogii.length > 0
      ? (lead as any).balcoaneTeraseLogii.join(", ")
      : "") ||
    balcoane;
  const utilitatiGeneral =
    (Array.isArray(cfGeneral?.utilitati) && cfGeneral.utilitati.length > 0
      ? cfGeneral.utilitati.join(", ")
      : "") ||
    (Array.isArray((lead as any)?.utilitati) && (lead as any).utilitati.length > 0
      ? (lead as any).utilitati.join(", ")
      : "") ||
    (Array.isArray(crmData?.utilitati?.general) && crmData.utilitati.general.length > 0
      ? crmData.utilitati.general.join(", ")
      : Array.isArray((crmData?.utilitati as any)?.generale) &&
          (crmData?.utilitati as any).generale.length > 0
        ? (crmData?.utilitati as any).generale.join(", ")
        : "") ||
    "-";
  const serviciiImobilGeneral =
    (Array.isArray(cfGeneral?.serviciiImobil) && cfGeneral.serviciiImobil.length > 0
      ? cfGeneral.serviciiImobil.join(", ")
      : "") ||
    (Array.isArray((lead as any)?.serviciiImobil) && (lead as any).serviciiImobil.length > 0
      ? (lead as any).serviciiImobil.join(", ")
      : "") ||
    (Array.isArray(dotariCrmGeneral?.serviciiImobil) &&
    dotariCrmGeneral.serviciiImobil.length > 0
      ? dotariCrmGeneral.serviciiImobil.join(", ")
      : "") ||
    "-";

  return {
    suprafataUtila,
    compartimentare,
    etaj,
    etajVal,
    totalEtaje,
    anConstructie,
    camere,
    bai,
    balcoane,
    stareInterior,
    categorieGeneral,
    camereGeneral,
    baiGeneral,
    etajApartamentGeneral,
    etajeTotalBlocGeneral,
    mobilareGeneral,
    utilareGeneral,
    sistemIncalzireGeneral,
    metodaIncalzireGeneral,
    suprafataConstruitaGeneral,
    tipParcareGeneral,
    numarLocuriParcareGeneral,
    zonaGeneral,
    liftGeneral,
    gradinaGeneral,
    balcoaneTeraseGeneral,
    utilitatiGeneral,
    serviciiImobilGeneral,
  };
}
