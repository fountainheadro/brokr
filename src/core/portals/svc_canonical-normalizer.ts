import crypto from "crypto";
import { normalizeLocationPublishMode } from "../../utils/locationPrivacyUtils";
import type {
  CanonicalCurrencyCode,
  CanonicalGeoLocation,
  CanonicalOrderedMedia,
  CanonicalPropertyCategory,
  CanonicalPropertySpecs,
  CanonicalTransactionType,
} from "./typ_portal-provider";
import { composePortalDescription } from "./utl_portal-description-append";
import { getHeightRegimeStories } from "../geo/utl_height-regime";

function normalizeDiacritics(input: string): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function parseFirstPositiveNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }
  const str = String(value ?? "").trim();
  if (!str) return null;
  // Handle European thousand separators like "125.000" or "125 000" or "65,5"
  const match = str.match(/(\d{1,3}(?:[.\s]\d{3})+|\d+(?:[.,]\d+)?)/);
  if (!match) return null;
  let numStr = match[1].replace(/\s+/g, "");
  if (/^\d{1,3}(?:\.\d{3})+$/.test(numStr)) {
    numStr = numStr.replace(/\./g, "");
  } else {
    numStr = numStr.replace(",", ".");
  }
  const parsed = Number(numStr);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseIntegerInRange(value: unknown, min: number, max: number): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const rounded = Math.round(value);
    return rounded >= min && rounded <= max ? rounded : null;
  }
  const str = String(value ?? "").trim();
  if (!str) return null;
  const match = str.match(/-?\d+/);
  if (!match) return null;
  const parsed = parseInt(match[0], 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

function parseCurrencyCode(priceRaw: unknown, explicitCurrency?: unknown): CanonicalCurrencyCode {
  const combined = `${String(explicitCurrency || "")} ${String(priceRaw || "")}`.toUpperCase();
  if (combined.includes("RON") || combined.includes("LEI")) return "RON";
  if (combined.includes("USD") || combined.includes("$")) return "USD";
  return "EUR";
}

function parseTransactionType(raw: unknown): CanonicalTransactionType {
  const norm = normalizeDiacritics(String(raw || ""));
  if (norm.includes("inchir") || norm === "rent" || norm.includes("chirie")) {
    return "rent";
  }
  return "sale";
}

function parseCategory(rawCategory: unknown, buildingType?: unknown, roomsCount?: number | null): CanonicalPropertyCategory {
  const combined = normalizeDiacritics(`${String(rawCategory || "")} ${String(buildingType || "")}`);
  if (combined.includes("garsonier") || combined.includes("studio")) return "studio";
  if (combined.includes("apartament")) {
    return roomsCount === 1 ? "studio" : "apartment";
  }
  if (combined.includes("casa") || combined.includes("vila") || combined.includes("duplex")) {
    return "house_villa";
  }
  if (combined.includes("teren")) return "land";
  if (combined.includes("birou") || combined.includes("office")) return "office";
  if (combined.includes("industrial") || combined.includes("hala") || combined.includes("depozit")) {
    return "industrial";
  }
  if (combined.includes("comercial") || combined.includes("magazin") || combined.includes("spatiu")) {
    return "commercial";
  }
  return "other";
}

function parseFloorNumber(rawFloor: unknown): number | null {
  if (typeof rawFloor === "number" && Number.isFinite(rawFloor)) {
    return Math.round(rawFloor);
  }
  const norm = normalizeDiacritics(String(rawFloor || ""));
  if (!norm) return null;
  if (norm.includes("demisol") || norm.includes("subsol")) return -1;
  if (norm.includes("parter")) return 0;
  // e.g. "Etaj 4 / 10" or "4/8"
  const match = norm.match(/(?:etaj\s*)?(\d+)/);
  if (!match) return null;
  const parsed = parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 80 ? parsed : null;
}

function parseTotalFloors(rawTotal: unknown, rawFloor?: unknown): number | null {
  const direct = parseIntegerInRange(rawTotal, 1, 100);
  if (direct !== null) return direct;
  if (rawTotal !== null && rawTotal !== undefined && String(rawTotal).trim()) {
    const regimeStories = getHeightRegimeStories(String(rawTotal));
    if (regimeStories !== null && regimeStories >= 1 && regimeStories <= 100) {
      return regimeStories;
    }
  }
  const floorStr = String(rawFloor || "");
  const slashMatch = floorStr.match(/\/\s*(\d+)/);
  if (slashMatch) {
    const parsed = parseInt(slashMatch[1], 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 100) return parsed;
  }
  const pPlusMatch = floorStr.match(/P\s*\+\s*(\d+)/i);
  if (pPlusMatch) {
    const parsed = parseInt(pPlusMatch[1], 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 100) return parsed;
  }
  return null;
}

const ROMANIAN_CITY_TO_COUNTY: Record<string, string> = {
  bucuresti: "București",
  "cluj-napoca": "Cluj",
  cluj: "Cluj",
  timisoara: "Timiș",
  iasi: "Iași",
  brasov: "Brașov",
  constanta: "Constanța",
  craiova: "Dolj",
  galati: "Galați",
  oradea: "Bihor",
  ploiesti: "Prahova",
  sibiu: "Sibiu",
  arad: "Arad",
  pitesti: "Argeș",
  bacau: "Bacău",
  "targu mures": "Mureș",
  "baia mare": "Maramureș",
  buzau: "Buzău",
  botosani: "Botoșani",
  "satu mare": "Satu Mare",
  "ramnicu valcea": "Vâlcea",
  suceava: "Suceava",
  "piatra neamt": "Neamț",
  "drobeta-turnu severin": "Mehedinți",
  "targu jiu": "Gorj",
  focsani: "Vrancea",
  bistrita: "Bistrița-Năsăud",
  resita: "Caraș-Severin",
  tulcea: "Tulcea",
  "alba iulia": "Alba",
  slatina: "Olt",
  calarasi: "Călărași",
  giurgiu: "Giurgiu",
  deva: "Hunedoara",
  zalau: "Sălaj",
  "sfantu gheorghe": "Covasna",
  vaslui: "Vaslui",
  slobozia: "Ialomița",
  alexandria: "Teleorman",
  "miercurea ciuc": "Harghita",
  braila: "Brăila",
  targoviste: "Dâmbovița",
  otopeni: "Ilfov",
  voluntari: "Ilfov",
  "popesti-leordeni": "Ilfov",
  chiajna: "Ilfov",
  bragadiru: "Ilfov",
  pantelimon: "Ilfov",
  corbeanca: "Ilfov",
  mogosoaia: "Ilfov",
  buftea: "Ilfov",
  ilfov: "Ilfov",
};

function inferCountyFromCity(city: string): string {
  const norm = normalizeDiacritics(city);
  if (!norm) return "";
  if (ROMANIAN_CITY_TO_COUNTY[norm]) return ROMANIAN_CITY_TO_COUNTY[norm];
  if (norm.includes("bucurest") || norm.includes("sector ")) return "București";
  for (const [cityKey, countyName] of Object.entries(ROMANIAN_CITY_TO_COUNTY)) {
    if (norm === cityKey || norm.includes(cityKey)) {
      return countyName;
    }
  }
  return city;
}

function parseGeoLocation(lead: Record<string, any>): CanonicalGeoLocation {
  const crm = lead?.extractedData?.crmData || {};
  const criterii = lead?.criteriiFormular || {};
  const presConfig = lead?.extractedData?.presentationSections?.configuratie || {};
  const detLoc = crm?.detaliiGenerale?.localizare || {};
  const loc = crm?.localizare || crm?.locatie || {};

  const detLocZone = Array.isArray(detLoc?.zona) ? detLoc.zona[0] : detLoc?.zona;
  const zoneRaw = String(
    lead?.zone ||
      lead?.zona ||
      (Array.isArray(lead?.zoneList) ? lead.zoneList[0] : "") ||
      (Array.isArray(criterii?.zoneList) ? criterii.zoneList[0] : "") ||
      criterii?.zona ||
      detLocZone ||
      loc?.zona ||
      presConfig?.["Zonă"] ||
      ""
  ).trim();

  const cityRaw = String(
    lead?.city ||
      lead?.propertyCity ||
      criterii?.propertyCity ||
      detLoc?.oras ||
      loc?.oras ||
      presConfig?.["Oraș"] ||
      ""
  ).trim();

  const countyRaw = String(
    lead?.county ||
      criterii?.judet ||
      detLoc?.judet ||
      loc?.judet ||
      ""
  ).trim();

  let city = cityRaw;
  let county = countyRaw;
  let sector: string | undefined =
    String(
      lead?.sector ||
        criterii?.sector ||
        detLoc?.sector ||
        loc?.sector ||
        presConfig?.["Sector"] ||
        ""
    ).trim() || undefined;

  const sectorMatch = `${zoneRaw} ${cityRaw}`.match(/sector\s*(\d)/i);
  if (sectorMatch && !sector) {
    sector = `Sector ${sectorMatch[1]}`;
  }

  if (
    !city &&
    (sector ||
      normalizeDiacritics(countyRaw).includes("bucuresti") ||
      normalizeDiacritics(zoneRaw).includes("bucuresti"))
  ) {
    city = "București";
  }
  if (!county && city) {
    county = inferCountyFromCity(city);
  }

  const latRaw = Number(
    detLoc?.lat ?? detLoc?.latitude ?? loc?.lat ?? lead?.lat ?? lead?.latitude ?? criterii?.latitude
  );
  const lngRaw = Number(
    detLoc?.lng ?? detLoc?.longitude ?? loc?.lng ?? lead?.lng ?? lead?.longitude ?? criterii?.longitude
  );

  const approxLatRaw = Number(
    detLoc?.approxLat ?? lead?.approxLat ?? criterii?.approxLatitude
  );
  const approxLngRaw = Number(
    detLoc?.approxLng ?? lead?.approxLng ?? criterii?.approxLongitude
  );
  const approxRadiusRaw = Number(
    detLoc?.approxRadius ?? lead?.approxRadius ?? criterii?.approxRadius
  );

  const publishMode = normalizeLocationPublishMode(
    lead?.locationPublishMode ??
      criterii?.locationPublishMode ??
      detLoc?.publicareLocalizare ??
      detLoc?.locationPublishMode ??
      loc?.publicareLocalizare ??
      loc?.locationPublishMode
  );

  return {
    county: county || city || "",
    city: city || county || "",
    ...(sector ? { sector } : {}),
    ...(zoneRaw ? { zone: zoneRaw } : {}),
    ...(Number.isFinite(latRaw) && latRaw !== 0 ? { lat: latRaw } : {}),
    ...(Number.isFinite(lngRaw) && lngRaw !== 0 ? { lng: lngRaw } : {}),
    ...(Number.isFinite(approxLatRaw) && approxLatRaw !== 0 ? { approxLat: approxLatRaw } : {}),
    ...(Number.isFinite(approxLngRaw) && approxLngRaw !== 0 ? { approxLng: approxLngRaw } : {}),
    ...(Number.isFinite(approxRadiusRaw) && approxRadiusRaw > 0
      ? { approxRadius: Math.round(approxRadiusRaw) }
      : {}),
    publishMode,
  };
}

function normalizeMediaCandidateUrl(rawUrl: unknown): string {
  let url = typeof rawUrl === "string" ? rawUrl.trim().replace(/&amp;/gi, "&") : "";
  if (!url) return "";
  if (url.startsWith("//")) url = `https:${url}`;
  return url;
}

function mediaDedupKey(rawUrl: string): string {
  let url = rawUrl;
  if (url.startsWith("/api/proxy-image") || url.includes("/api/proxy-image?")) {
    try {
      const parsed = new URL(url, "https://placeholder.local");
      const inner = parsed.searchParams.get("url");
      if (inner) url = inner.trim().replace(/&amp;/gi, "&");
    } catch {
      // Keep original URL as key
    }
  }
  if (url.startsWith("/api/storage/") || url.startsWith("/uploads/")) {
    const qIdx = url.indexOf("?");
    if (qIdx !== -1) url = url.slice(0, qIdx);
  }
  return url;
}

function extractUrlFromMediaItem(item: unknown): { url: string; category?: string } {
  if (typeof item === "string") {
    return { url: normalizeMediaCandidateUrl(item) };
  }
  if (item && typeof item === "object") {
    const obj = item as Record<string, unknown>;
    const candidate = normalizeMediaCandidateUrl(obj.original || obj.url || obj.src);
    const category =
      typeof obj.category === "string"
        ? obj.category
        : typeof obj.categorie === "string"
          ? obj.categorie
          : undefined;
    return { url: candidate, category };
  }
  return { url: "" };
}

function buildOrderedMedia(lead: Record<string, any>): CanonicalOrderedMedia[] {
  const seen = new Set<string>();
  const result: CanonicalOrderedMedia[] = [];
  const coverUrl = normalizeMediaCandidateUrl(lead?.coverImage);
  const coverKey = coverUrl ? mediaDedupKey(coverUrl) : "";

  const pushUrl = (rawUrl: unknown, category: string) => {
    const url = normalizeMediaCandidateUrl(rawUrl);
    if (!url) return;
    if (!/^https?:\/\/|^\//i.test(url)) return;
    const dedupKey = mediaDedupKey(url);
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    const mediaId = `med_${crypto.createHash("sha256").update(dedupKey).digest("hex").slice(0, 16)}`;
    result.push({
      mediaId,
      url,
      isCover: coverKey ? dedupKey === coverKey : result.length === 0,
      category: category || "Alte Spații",
      sortOrder: result.length,
    });
  };

  if (coverUrl) {
    pushUrl(coverUrl, "Copertă");
  }

  const crmImages = lead?.extractedData?.crmData?.imagini;
  if (Array.isArray(crmImages)) {
    for (const img of crmImages) {
      const { url, category } = extractUrlFromMediaItem(img);
      pushUrl(url, category || "Alte Spații");
    }
  } else if (crmImages && typeof crmImages === "object") {
    const categoryLabels: Record<string, string> = {
      living: "Living",
      camera: "Dormitor",
      bucatarie: "Bucătărie",
      baie: "Baie",
      alteSpatii: "Alte Spații",
    };
    const orderedKeys = [
      "living",
      "camera",
      "bucatarie",
      "baie",
      "alteSpatii",
      ...Object.keys(crmImages).filter((k) => !(k in categoryLabels)),
    ];
    for (const key of orderedKeys) {
      const items = (crmImages as Record<string, unknown>)[key];
      if (!Array.isArray(items)) continue;
      const fallbackCat = categoryLabels[key] || "Alte Spații";
      for (const img of items) {
        const { url, category } = extractUrlFromMediaItem(img);
        pushUrl(url, category || fallbackCat);
      }
    }
  }

  if (Array.isArray(lead?.images)) {
    for (const img of lead.images) {
      const { url, category } = extractUrlFromMediaItem(img);
      pushUrl(url, category || "Alte Spații");
    }
  }

  if (Array.isArray(lead?.extractedData?.images)) {
    for (const img of lead.extractedData.images) {
      const { url, category } = extractUrlFromMediaItem(img);
      pushUrl(url, category || "Alte Spații");
    }
  }

  if (result.length > 0 && !result.some((m) => m.isCover)) {
    result[0].isCover = true;
  }

  return result.slice(0, 60);
}

/**
 * Pure deterministic normalizer converting any BROKR `Lead` / Property document into
 * a typed, portal-ready `CanonicalPropertySpecs` block without altering legacy fields.
 */
export function normalizeLeadToCanonicalSpecs(lead: Record<string, any>): CanonicalPropertySpecs {
  const crm = lead?.extractedData?.crmData || {};
  const general = crm?.general || {};
  const detGen = crm?.detaliiGenerale || {};
  const carac = crm?.caracteristici || {};
  const caracDet = carac?.detalii || {};
  const suprafete = carac?.suprafete || {};
  const alteDetalii = carac?.alteDetalii || {};
  const pretBlock = crm?.pret || {};
  const criterii = lead?.criteriiFormular || {};
  const pres = lead?.extractedData?.presentationSections || {};
  const presPret = pres?.pret_conditii || {};
  const presIntro = pres?.introducere || {};
  const presConfig = pres?.configuratie || {};

  const priceSource =
    lead?.price ||
    presPret?.["Preț"] ||
    criterii?.pret ||
    pretBlock?.pret ||
    criterii?.maxBudget ||
    criterii?.minBudget ||
    "";
  const priceNumeric = parseFirstPositiveNumber(priceSource);
  const currencyCode = parseCurrencyCode(priceSource, pretBlock?.moneda);

  const roomsSource =
    lead?.rooms ||
    (Array.isArray(lead?.selectedRooms) ? lead.selectedRooms[0] : "") ||
    (Array.isArray(criterii?.selectedRooms) ? criterii.selectedRooms[0] : "") ||
    caracDet?.camere ||
    carac?.camere ||
    general?.camere;
  const roomsNorm = normalizeDiacritics(String(roomsSource || ""));
  const roomsCount =
    roomsNorm.includes("garsonier") || roomsNorm.includes("studio")
      ? 1
      : parseIntegerInRange(roomsSource, 1, 50);

  const bathroomsSource =
    lead?.baths ||
    (Array.isArray(lead?.selectedBaths) ? lead.selectedBaths[0] : "") ||
    (Array.isArray(criterii?.selectedBaths) ? criterii.selectedBaths[0] : "") ||
    caracDet?.bai ||
    carac?.bai;
  const bathroomsCount = parseIntegerInRange(bathroomsSource, 1, 20);

  const bedroomsExplicit = parseIntegerInRange(carac?.dormitoare, 0, 30);
  const bedroomsCount =
    bedroomsExplicit !== null
      ? bedroomsExplicit
      : roomsCount !== null
        ? Math.max(0, roomsCount - 1)
        : null;

  const usefulAreaSqm = parseFirstPositiveNumber(
    lead?.usefulArea ||
      lead?.suprafataUtila ||
      criterii?.suprafataUtila ||
      suprafete?.utila ||
      suprafete?.suprafataUtila ||
      presConfig?.["Suprafață utilă"] ||
      lead?.suprafataUtilaMin ||
      criterii?.suprafataUtilaMin
  );
  const builtAreaSqm = parseFirstPositiveNumber(
    lead?.suprafataConstruita ||
      criterii?.suprafataConstruita ||
      suprafete?.construita ||
      suprafete?.suprafataConstruita ||
      presConfig?.["Suprafață construită"] ||
      lead?.suprafataConstruitaMin ||
      criterii?.suprafataConstruitaMin
  );
  const landAreaSqm = parseFirstPositiveNumber(
    lead?.suprafataTeren ||
      criterii?.suprafataTeren ||
      suprafete?.teren ||
      suprafete?.suprafataTeren ||
      lead?.suprafataTerenMin ||
      criterii?.suprafataTerenMin
  );

  const floorSource =
    lead?.floor ||
    (Array.isArray(lead?.selectedFloors) ? lead.selectedFloors[0] : "") ||
    (Array.isArray(criterii?.selectedFloors) ? criterii.selectedFloors[0] : "") ||
    lead?.adresaEtaj ||
    criterii?.adresaEtaj ||
    caracDet?.etaj ||
    carac?.etaj ||
    presConfig?.["Etaj"];
  const floorNumber = parseFloorNumber(floorSource);
  const totalFloors = parseTotalFloors(
    lead?.totalFloors ||
      criterii?.totalFloors ||
      caracDet?.totalEtaje ||
      alteDetalii?.nrEtaje ||
      presConfig?.["Etaje bloc"],
    floorSource
  );

  const constructionYear = parseIntegerInRange(
    lead?.constructionYear ||
      lead?.anulConstructiei ||
      criterii?.anulConstructiei ||
      caracDet?.anConstructie ||
      alteDetalii?.anConstructie ||
      presConfig?.["Anul construcției"] ||
      lead?.anConstructieMin ||
      criterii?.anConstructieMin,
    1850,
    2040
  );

  const category = parseCategory(
    lead?.categoria || detGen?.categoria || general?.categorie,
    lead?.buildingType || criterii?.buildingType,
    roomsCount
  );
  const resolvedRoomsCount =
    roomsCount !== null ? roomsCount : category === "studio" ? 1 : null;
  const resolvedBedroomsCount =
    bedroomsCount !== null
      ? bedroomsCount
      : resolvedRoomsCount !== null
        ? Math.max(0, resolvedRoomsCount - 1)
        : null;

  const transactionType = parseTransactionType(
    lead?.transactionType || detGen?.tranzactie || general?.tranzactie
  );

  const title = String(
    presIntro?.titlu ||
      lead?.title ||
      crm?.descriere?.titlu ||
      criterii?.propertyTitle ||
      lead?.extractedData?.originalTitle ||
      ""
  ).trim();

  const baseDescription = String(
    presIntro?.summary ||
      crm?.descriere?.continut ||
      lead?.extractedData?.markdownMarketing ||
      lead?.extractedData?.description ||
      lead?.extractedData?.summary ||
      criterii?.requirements ||
      lead?.requirements ||
      lead?.notes ||
      ""
  ).trim();
  const description = composePortalDescription(baseDescription, lead);

  const docVersionRaw = Number(lead?.docVersion);
  const docVersion =
    Number.isFinite(docVersionRaw) && docVersionRaw >= 1 ? Math.floor(docVersionRaw) : 1;

  return {
    schemaVersion: 1,
    propertyId: String(lead?.propertyId || lead?.id || "").trim(),
    docVersion,
    transactionType,
    category,
    title,
    description,
    priceNumeric,
    currencyCode,
    roomsCount: resolvedRoomsCount,
    bedroomsCount: resolvedBedroomsCount,
    bathroomsCount,
    usefulAreaSqm,
    builtAreaSqm,
    landAreaSqm,
    floorNumber,
    totalFloors,
    constructionYear,
    partitioning:
      String(
        lead?.compartimentare ||
          lead?.partitioning ||
          criterii?.compartimentare ||
          caracDet?.compartimentare ||
          alteDetalii?.compartimentare ||
          carac?.compartimentare ||
          presConfig?.["Compartimentare"] ||
          ""
      ).trim() || undefined,
    furnishing:
      String(
        lead?.mobilare ||
          criterii?.mobilare ||
          crm?.dotari?.mobilat ||
          presConfig?.["Mobilare"] ||
          ""
      ).trim() || undefined,
    parking:
      String(lead?.parcare || lead?.tipParcare || criterii?.tipParcare || "").trim() || undefined,
    heating:
      (
        [
          lead?.sursaIncalzire,
          criterii?.sursaIncalzire,
          criterii?.sistemIncalzire,
          crm?.utilitati?.sistemIncalzire,
          presConfig?.["Sistem încălzire"],
          presConfig?.["Sursă încălzire"],
        ]
          .flatMap((v) => (Array.isArray(v) ? v : [v]))
          .map((v) => String(v || "").trim())
          .filter(Boolean)
          .join(", ") || undefined
      ),
    energyClass:
      String(
        crm?.performantaEnergetica?.clasaEnergetica ||
          criterii?.acteCertificatEnergetic ||
          ""
      ).trim() || undefined,
    geo: parseGeoLocation(lead),
    orderedMedia: buildOrderedMedia(lead),
    normalizedAt: new Date().toISOString(),
  };
}
