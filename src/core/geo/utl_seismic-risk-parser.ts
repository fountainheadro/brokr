import {
  type GeoSeismicBuildingItem,
  type GeoSeismicImportSourceType,
  type GeoSeismicRiskCategory,
} from "./typ_h3-grid";
import { formatHeightRegimeDisplay } from "./utl_height-regime";

export interface ParsedSeismicBuildingCandidate {
  addressKey: string;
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
}

export interface SeismicFieldDiff {
  field:
    | "category"
    | "previousCategories"
    | "address"
    | "bloc"
    | "corp"
    | "sector"
    | "yearBuilt"
    | "heightRegime"
    | "apartments"
    | "expertiseYear"
    | "technicalExpertName"
    | "notes"
    | "coords";
  label: string;
  before: string;
  after: string;
}

export interface SeismicUpdatedEntry {
  existing: GeoSeismicBuildingItem;
  next: GeoSeismicBuildingItem;
  changes: SeismicFieldDiff[];
}

export interface SeismicRiskDiffResult {
  isInitialImport: boolean;
  totalParsed: number;
  added: GeoSeismicBuildingItem[];
  updated: SeismicUpdatedEntry[];
  lockedSkipped: Array<{
    existing: GeoSeismicBuildingItem;
    candidate: ParsedSeismicBuildingCandidate;
    changes: SeismicFieldDiff[];
  }>;
  removed: GeoSeismicBuildingItem[];
  unchangedCount: number;
}

export interface SeismicParseResult {
  items: ParsedSeismicBuildingCandidate[];
  detectedFormat: "json" | "table" | "text";
  totalLinesScanned: number;
  skippedLines: number;
  categoryBreakdown: Record<GeoSeismicRiskCategory, number>;
}

const VALID_SEISMIC_CATEGORIES = new Set<GeoSeismicRiskCategory>([
  "RsI",
  "RsII",
  "RsIII",
  "RsIV",
  "U1",
  "U2",
  "U3",
  "Consolidat",
  "Necategorizat",
]);

export function stripRoDiacritics(input: string): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[șş]/gi, "s")
    .replace(/[țţ]/gi, "t")
    .replace(/[ăâ]/gi, "a")
    .replace(/[î]/gi, "i");
}

function cleanWhitespace(val: string): string {
  return String(val || "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normalizes a Romanian building address into a deterministic canonical key so repeated
 * imports from PMB/AMCCRS PDFs, web pages, CSVs, or pasted tables match reliably.
 */
export function normalizeSeismicAddressKey(address: string, sector?: string): string {
  let norm = stripRoDiacritics(address).toLowerCase();

  // Canonicalize street prefixes
  norm = norm
    .replace(/\b(?:b-dul|b\.\s*dul|bdul|bulevardul|blvd\.?|bd\.)\b/g, "bd")
    .replace(/\b(?:strada|str\.)\b/g, "str")
    .replace(/\b(?:soseaua|sos\.)\b/g, "sos")
    .replace(/\b(?:intrarea|intr\.)\b/g, "intr")
    .replace(/\b(?:aleea|al\.)\b/g, "aleea")
    .replace(/\b(?:p-ta|piata)\b/g, "piata")
    .replace(/\b(?:splaiul|spl\.)\b/g, "spl")
    .replace(/\b(?:calea|cal\.)\b/g, "calea")
    .replace(/\b(?:drumul|drm\.)\b/g, "drumul")
    .replace(/\b(?:prelungirea|prel\.)\b/g, "prel")
    .replace(/\b(?:numarul|nr\.)\b/g, "nr")
    .replace(/\b(?:blocul|bloc|bl\.)\b/g, "bl")
    .replace(/\b(?:scara|sc\.)\b/g, "sc")
    .replace(/\b(?:corpul|corp)\b/g, "corp");

  // Remove embedded sector mentions from the address part (sector is appended deterministically)
  const embeddedSectorMatch = norm.match(/\bsector(?:ul)?\s*([1-6])\b/);
  norm = norm.replace(/\bsector(?:ul)?\s*[1-6]\b/g, " ");

  norm = norm
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Remove standalone "nr" before a number so "str blanari nr 14" == "str blanari 14"
  norm = norm.replace(/\bnr\s+(?=\d)/g, "");

  const normSector = normalizeSector(sector || (embeddedSectorMatch ? embeddedSectorMatch[1] : ""));
  const sectorSuffix = normSector ? `|s${normSector.replace(/\D/g, "")}` : "";
  return `${norm}${sectorSuffix}`.slice(0, 160);
}

/**
 * Strips the optional `|sN` suffix for fallback matching when one source omits Sector.
 */
function baseAddressKeyWithoutSector(addressKey: string): string {
  return addressKey.replace(/\|s[1-6]$/, "");
}

export function normalizeSector(raw?: string | null): string {
  if (!raw) return "";
  const cleaned = stripRoDiacritics(String(raw)).trim();
  const match = cleaned.match(/(?:sector(?:ul)?|sect\.?|s)\s*[:#.-]?\s*([1-6])\b/i);
  if (match) return `Sector ${match[1]}`;
  if (/^[1-6]$/.test(cleaned)) return `Sector ${cleaned}`;
  return "";
}

/**
 * Detects a Romanian seismic risk category from a token, table cell, or section heading.
 */
export function parseSeismicRiskCategory(
  raw?: string | null,
  options?: { allowBareRoman?: boolean }
): GeoSeismicRiskCategory | null {
  if (!raw) return null;
  const text = cleanWhitespace(stripRoDiacritics(String(raw)));
  if (!text) return null;

  if (/\bconsolidat[aăei]?\b/i.test(text)) return "Consolidat";

  // Urgency categories (U1, U2, U3)
  const uMatch = text.match(
    /\b(?:urg(?:enta)?\s*|cat(?:egoria)?\.?\s*(?:de\s*)?urg(?:enta)?\s*)?u\s*[-]?\s*([123])\b/i
  );
  if (uMatch) {
    return `U${uMatch[1]}` as GeoSeismicRiskCategory;
  }

  // Explicit RsI / Rs II / RS1 / Clasa I de risc seismic
  if (
    /\b(?:rs\s*[-]?\s*(?:iv|4)|clasa\s*(?:a\s*)?(?:iv|4)(?:\s*[-a]*)?(?:\s*de\s*risc\s*seismic)?|risc\s*seismic\s*(?:clasa\s*)?(?:iv|4))\b/i.test(
      text
    )
  ) {
    return "RsIV";
  }
  if (
    /\b(?:rs\s*[-]?\s*(?:iii|3)|clasa\s*(?:a\s*)?(?:iii|3)(?:\s*[-a]*)?(?:\s*de\s*risc\s*seismic)?|risc\s*seismic\s*(?:clasa\s*)?(?:iii|3))\b/i.test(
      text
    )
  ) {
    return "RsIII";
  }
  if (
    /\b(?:rs\s*[-]?\s*(?:ii|2)|clasa\s*(?:a\s*)?(?:ii|2)(?:\s*[-a]*)?(?:\s*de\s*risc\s*seismic)?|risc\s*seismic\s*(?:clasa\s*)?(?:ii|2))\b/i.test(
      text
    )
  ) {
    return "RsII";
  }
  if (
    /\b(?:rs\s*[-]?\s*(?:i|1)|clasa\s*(?:a\s*)?(?:i|1)(?:\s*[-a]*)?(?:\s*de\s*risc\s*seismic)?|risc\s*seismic\s*(?:clasa\s*)?(?:i|1))\b/i.test(
      text
    )
  ) {
    return "RsI";
  }

  if (options?.allowBareRoman) {
    const upper = text.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (upper === "I" || upper === "1") return "RsI";
    if (upper === "II" || upper === "2") return "RsII";
    if (upper === "III" || upper === "3") return "RsIII";
    if (upper === "IV" || upper === "4") return "RsIV";
  }

  return null;
}

export function isValidSeismicCategory(val: unknown): val is GeoSeismicRiskCategory {
  return typeof val === "string" && VALID_SEISMIC_CATEGORIES.has(val as GeoSeismicRiskCategory);
}

const STREET_PREFIX_RE =
  /\b(?:str(?:ada)?\.?|b(?:-?dul|d\.?|ulevardul|lvd\.?)|cal(?:ea)?\.?|s(?:os|oseaua)\.?|ș(?:os|oseaua)\.?|intr(?:area)?\.?|al(?:eea)?\.?|p(?:-?ta|iata|iața)\.?|spl(?:aiul)?\.?|dr(?:umul|m)\.?|prel(?:ungirea)?\.?|pasaj(?:ul)?|fundatura|fundătura)\b/i;

const HEIGHT_REGIME_RE =
  /\b(?:(?:[0-9]?\s*(?:S|D|Ds|Demisol|Subsol)\s*\+\s*)?(?:P|Parter)(?:\s*\+\s*(?:Mz|Mezanin))?(?:\s*\+\s*[0-9]{1,2}\s*(?:E|Et|Etaje)?)?(?:\s*\+\s*(?:M|Mansarda|Pod|R|Et\.?\s*R|Etaj\s*Retras|T|Terasa))?)\b/i;

function extractHeightRegime(text: string): string {
  const m = text.match(
    /\b(?:[1-9]?S[1-9]?\+|D\+|Ds\+)*P(?:\+Mz)?(?:\+\d{1,2}E?)(?:\+\d?(?:Er|Et\.?R|R))?(?:\+\d?(?:M|Pod|T|Mansard[aă]))?\b/i
  );
  if (m) return formatHeightRegimeDisplay(m[0].replace(/\s+/g, ""));
  const m2 = text.match(/\b(?:[1-9]?S[1-9]?\+|D\+|Ds\+)?P(?:\+(?:M|Pod|\d{1,2}E?|\d?Er))+\b/i);
  if (m2) return formatHeightRegimeDisplay(m2[0].replace(/\s+/g, ""));
  return "";
}

function extractBlocAndCorp(text: string): { bloc?: string; corp?: string } {
  const clean = cleanWhitespace(text);
  const blocMatch = clean.match(/\b(?:bloc(?:ul)?|bl\.?)\s*[:#.-]?\s*([A-Za-z0-9][A-Za-z0-9\-/]*)/i);
  const corpMatch = clean.match(
    /\b(?:corp(?:ul)?(?:\s*cl[aă]dire)?|tronson(?:ul)?)\s*[:#.-]?\s*([A-Za-z0-9][A-Za-z0-9\-/]*)/i
  );
  return {
    ...(blocMatch?.[1] ? { bloc: blocMatch[1].trim().slice(0, 32) } : {}),
    ...(corpMatch?.[1] ? { corp: corpMatch[1].trim().slice(0, 32) } : {}),
  };
}

function extractStreetAndNumber(rawAddress: string): {
  address: string;
  street?: string;
  number?: string;
  bloc?: string;
  corp?: string;
} {
  const clean = cleanWhitespace(rawAddress)
    .replace(/^[\d]+\s*[.)-]\s+(?=[A-Za-zĂÂÎȘȚăâîșț])/, "")
    .replace(/[,;]+$/, "")
    .trim();

  const { bloc, corp } = extractBlocAndCorp(clean);

  // Strip embedded bloc/corp/scara when isolating pure street & number
  const withoutBlocCorp = cleanWhitespace(
    clean
      .replace(/\b(?:bloc(?:ul)?|bl\.?)\s*[:#.-]?\s*[A-Za-z0-9][A-Za-z0-9\-/]*/gi, " ")
      .replace(/\b(?:corp(?:ul)?(?:\s*cl[aă]dire)?|tronson(?:ul)?)\s*[:#.-]?\s*[A-Za-z0-9][A-Za-z0-9\-/]*/gi, " ")
      .replace(/\b(?:scara|sc\.?)\s*[:#.-]?\s*[A-Za-z0-9]+/gi, " ")
      .replace(/,\s*,+/g, ",")
      .replace(/^[,;\s]+|[,;\s]+$/g, "")
  );

  const nrMatch = withoutBlocCorp.match(
    /^(.*?)(?:,?\s*\b(?:nr\.?|numarul)\s*([0-9]+[a-zA-Z0-9\-\/]*(?:\s*bis)?))(.*)$/i
  );
  if (nrMatch) {
    const street = cleanWhitespace(nrMatch[1]).replace(/,$/, "");
    const num = cleanWhitespace(nrMatch[2]);
    return {
      address: clean,
      ...(street ? { street } : {}),
      ...(num ? { number: num } : {}),
      ...(bloc ? { bloc } : {}),
      ...(corp ? { corp } : {}),
    };
  }

  const trailingNum = withoutBlocCorp.match(/^(.*?)[,\s]+(\d+[a-zA-Z]?(?:-\d+[a-zA-Z]?)?)$/);
  if (trailingNum && trailingNum[1].length >= 3) {
    return {
      address: clean,
      street: cleanWhitespace(trailingNum[1]).replace(/,$/, ""),
      number: trailingNum[2],
      ...(bloc ? { bloc } : {}),
      ...(corp ? { corp } : {}),
    };
  }

  return {
    address: clean,
    ...(withoutBlocCorp.length >= 3 ? { street: withoutBlocCorp } : {}),
    ...(bloc ? { bloc } : {}),
    ...(corp ? { corp } : {}),
  };
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cleanWhitespace(current));
      current = "";
    } else {
      current += ch;
    }
  }
  out.push(cleanWhitespace(current));
  return out;
}

function detectDelimiter(lines: string[]): string | null {
  const sample = lines.slice(0, Math.min(25, lines.length));
  const candidates = ["\t", ";", "|", ","];
  let bestDelim: string | null = null;
  let bestScore = 0;

  for (const delim of candidates) {
    const counts = sample.map((l) => parseCsvLine(l, delim).length);
    const multiColLines = counts.filter((c) => c >= 2).length;
    if (multiColLines < Math.max(2, Math.floor(sample.length * 0.4))) continue;
    const avgCols = counts.reduce((a, b) => a + b, 0) / Math.max(1, counts.length);
    // Prefer tab/semicolon/pipe over comma when columns are consistent (addresses often contain commas)
    const weight = delim === "\t" ? 1.4 : delim === ";" || delim === "|" ? 1.25 : 0.9;
    const score = (multiColLines / sample.length) * Math.min(avgCols, 10) * weight;
    if (score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }

  return bestDelim;
}

function tryParseJsonInput(raw: string): ParsedSeismicBuildingCandidate[] | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("[") && !trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed);
    const rows: unknown[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray((parsed as any)?.items)
        ? (parsed as any).items
        : Array.isArray((parsed as any)?.buildings)
          ? (parsed as any).buildings
          : Array.isArray((parsed as any)?.data)
            ? (parsed as any).data
            : Array.isArray((parsed as any)?.features)
              ? (parsed as any).features
              : [];

    if (!Array.isArray(rows) || rows.length === 0) return null;

    const candidates: ParsedSeismicBuildingCandidate[] = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const r = (row as any).properties && typeof (row as any).properties === "object"
        ? { ...(row as any).properties, geometry: (row as any).geometry }
        : (row as Record<string, any>);

      const street = cleanWhitespace(
        r.street || r.strada || r.adresa_strada || r.artera || ""
      );
      const num = cleanWhitespace(
        r.number || r.numar || r.nr || r.nr_strada || r.numar_postal || ""
      );
      const rawBloc = cleanWhitespace(r.bloc || r.bl || r.numar_bloc || "");
      const rawCorp = cleanWhitespace(r.corp || r.corp_cladire || r.tronson || "");
      const rawAddr = cleanWhitespace(
        r.address ||
          r.adresa ||
          r.Adresa ||
          r.locatie ||
          (street ? `${street}${num ? ` Nr. ${num}` : ""}` : "")
      );
      if (!rawAddr || rawAddr.length < 3) continue;

      const sector = normalizeSector(r.sector || r.Sector || rawAddr);
      const cat =
        parseSeismicRiskCategory(
          r.category ||
            r.categorie ||
            r.ultima_incadrare ||
            r.ultimaIncadrare ||
            r.clasa ||
            r.clasa_risc ||
            r.risc ||
            r.risc_seismic ||
            r.incadrare ||
            "",
          { allowBareRoman: true }
        ) || "Necategorizat";

      const addrParts = extractStreetAndNumber(rawAddr);
      const finalStreet = street || addrParts.street;
      const finalNumber = num || addrParts.number;
      const finalBloc = rawBloc || addrParts.bloc;
      const finalCorp = rawCorp || addrParts.corp;
      const fullAddress = cleanWhitespace(
        [
          addrParts.address,
          finalNumber && !addrParts.address.includes(finalNumber) ? `Nr. ${finalNumber}` : "",
          finalBloc && !/\bbl(?:oc)?\.?\b/i.test(addrParts.address) ? `Bl. ${finalBloc}` : "",
          finalCorp && !/\bcorp\b/i.test(addrParts.address) ? `Corp ${finalCorp}` : "",
        ]
          .filter(Boolean)
          .join(", ")
      );
      const addressKey = normalizeSeismicAddressKey(fullAddress, sector);
      if (!addressKey) continue;

      let lat = Number(r.lat ?? r.latitude ?? r.y);
      let lng = Number(r.lng ?? r.lon ?? r.longitude ?? r.x);
      if (
        (!Number.isFinite(lat) || !Number.isFinite(lng)) &&
        Array.isArray(r.geometry?.coordinates) &&
        r.geometry.coordinates.length >= 2
      ) {
        lng = Number(r.geometry.coordinates[0]);
        lat = Number(r.geometry.coordinates[1]);
      }
      const hasCoords =
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= 43 &&
        lat <= 49 &&
        lng >= 20 &&
        lng <= 30;

      const yearBuilt = cleanWhitespace(
        String(r.yearBuilt || r.an_constructie || r.anul_construirii || r.anConstructie || r.an || "")
      ).match(/\b(18\d{2}|19\d{2}|20[0-2]\d)\b/)?.[1];
      const expertiseYear = cleanWhitespace(
        String(r.expertiseYear || r.an_expertiza || r.anul_expertizei || r.anExpertiza || "")
      ).match(/\b(19\d{2}|20[0-3]\d)\b/)?.[1];
      const technicalExpertName = cleanWhitespace(
        String(
          r.technicalExpertName ||
            r.nume_expert ||
            r.nume_expert_tehnic ||
            r.expert_tehnic ||
            r.expert ||
            ""
        )
      ).slice(0, 140);
      const previousCategories = cleanWhitespace(
        String(
          r.previousCategories ||
            r.incadrari_anterioare ||
            r.incadrariAnterioare ||
            r.clasa_anterioara ||
            ""
        )
      ).slice(0, 120);
      const rawHeight = cleanWhitespace(
        String(
          r.heightRegime ||
            r.regim_inaltime ||
            r.regimul_de_inaltime ||
            r.regimInaltime ||
            r.regim ||
            ""
        )
      ).slice(0, 48);
      const heightRegime = formatHeightRegimeDisplay(rawHeight) || rawHeight;
      const apartments = cleanWhitespace(
        String(r.apartments || r.nr_apartamente || r.numar_apartamente || r.apartamente || "")
      ).match(/\d{1,4}/)?.[0];
      const notes = cleanWhitespace(String(r.notes || r.observatii || r.mentiuni || "")).slice(
        0,
        240
      );

      candidates.push({
        addressKey,
        address: fullAddress.slice(0, 220),
        ...(finalStreet ? { street: finalStreet.slice(0, 140) } : {}),
        ...(finalNumber ? { number: finalNumber.slice(0, 40) } : {}),
        ...(finalBloc ? { bloc: finalBloc.slice(0, 32) } : {}),
        ...(finalCorp ? { corp: finalCorp.slice(0, 32) } : {}),
        ...(sector ? { sector } : {}),
        category: cat,
        ...(previousCategories ? { previousCategories } : {}),
        ...(yearBuilt ? { yearBuilt } : {}),
        ...(heightRegime ? { heightRegime } : {}),
        ...(apartments ? { apartments } : {}),
        ...(expertiseYear ? { expertiseYear } : {}),
        ...(technicalExpertName ? { technicalExpertName } : {}),
        ...(notes ? { notes } : {}),
        ...(hasCoords ? { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) } : {}),
      });
    }

    return candidates.length > 0 ? candidates : null;
  } catch {
    return null;
  }
}

interface ColumnMap {
  addressIdx: number;
  streetIdx: number;
  numberIdx: number;
  blocIdx: number;
  corpIdx: number;
  sectorIdx: number;
  categoryIdx: number;
  previousCategoriesIdx: number;
  yearBuiltIdx: number;
  heightIdx: number;
  apartmentsIdx: number;
  expertiseYearIdx: number;
  technicalExpertIdx: number;
  notesIdx: number;
  latIdx: number;
  lngIdx: number;
}

function detectHeaderColumnMap(cells: string[]): ColumnMap | null {
  const norm = cells.map((c) => stripRoDiacritics(c).toLowerCase());
  const findIdx = (patterns: RegExp[], exclude?: RegExp) =>
    norm.findIndex(
      (c) => (!exclude || !exclude.test(c)) && patterns.some((re) => re.test(c))
    );

  const addressIdx = findIdx([/^adresa/, /adresa\s*imobil/, /locatie/, /amplasament/]);
  const streetIdx = findIdx([/^strada/, /^artera/, /denumire\s*artera/, /tip\s*artera/]);
  const numberIdx = findIdx(
    [/^nr\.?$/, /^numar(?:\s*strad|\s*postal|\s*imobil)?$/, /nr\.?\s*strad/, /nr\.?\s*postal/, /nr\.?\s*imobil/],
    /apartament|crt|expert/
  );
  const blocIdx = findIdx([/^bl\.?$/, /^bloc/, /nr\.?\s*bloc/, /numar\s*bloc/]);
  const corpIdx = findIdx([/^corp/, /corp\s*cladire/, /tronson/]);
  const sectorIdx = findIdx([/^sector/, /sect\.?$/]);
  const previousCategoriesIdx = findIdx([
    /anterior/,
    /anterioare/,
    /incadrari\s*anterioare/,
    /istoric.*incadrare/,
    /clasa.*anterioar/,
  ]);
  const categoryIdx = findIdx(
    [
      /ultima.*incadrare/,
      /incadrare.*curent/,
      /clasa.*risc/,
      /risc.*seismic/,
      /clasa/,
      /risc/,
      /categorie/,
      /incadrare/,
      /urgenta/,
      /grad/,
    ],
    /anterior|anterioare|istoric/
  );
  const yearBuiltIdx = findIdx([/an.*constr/, /anul.*constr/, /an.*edif/, /an.*pif/, /^an$/]);
  const heightIdx = findIdx([/regim/, /inaltime/, /etaje/, /nivel/]);
  const apartmentsIdx = findIdx([/apartament/, /nr\.?\s*ap/, /numar\s*ap/, /unitati\s*loc/]);
  const expertiseYearIdx = findIdx(
    [/an.*expert/, /anul.*expert/, /data.*expert/],
    /nume|expert\s*tehnic$/
  );
  const technicalExpertIdx = findIdx([
    /nume\s*expert/,
    /expert\s*tehnic/,
    /evaluator/,
    /inginer\s*expert/,
  ]);
  const notesIdx = findIdx([/observat/, /mentiun/, /note/, /stadiu/, /consolid/]);
  const latIdx = findIdx([/^lat/, /latitud/]);
  const lngIdx = findIdx([/^lng/, /^lon/, /longitud/]);

  const matchedCount = [
    addressIdx,
    streetIdx,
    categoryIdx,
    sectorIdx,
    yearBuiltIdx,
    heightIdx,
    technicalExpertIdx,
    previousCategoriesIdx,
  ].filter((i) => i >= 0).length;

  if (matchedCount >= 2 || addressIdx >= 0 || (streetIdx >= 0 && categoryIdx >= 0)) {
    return {
      addressIdx,
      streetIdx,
      numberIdx,
      blocIdx,
      corpIdx,
      sectorIdx,
      categoryIdx,
      previousCategoriesIdx,
      yearBuiltIdx,
      heightIdx,
      apartmentsIdx,
      expertiseYearIdx,
      technicalExpertIdx,
      notesIdx,
      latIdx,
      lngIdx,
    };
  }
  return null;
}

function isSectionHeadingLine(line: string): GeoSeismicRiskCategory | null {
  const clean = cleanWhitespace(line);
  if (clean.length < 4 || clean.length > 160) return null;
  // Headings don't look like street addresses with street numbers
  if (STREET_PREFIX_RE.test(clean) && /\d/.test(clean)) return null;
  if (
    /\b(?:lista|clasa|categoria|imobile|cladiri|clădiri|risc\s*seismic|urgenta|urgență|consolidat)/i.test(
      clean
    )
  ) {
    return parseSeismicRiskCategory(clean);
  }
  return null;
}

function parseSingleFreeLine(
  line: string,
  inheritedCategory: GeoSeismicRiskCategory | null
): ParsedSeismicBuildingCandidate | null {
  const clean = cleanWhitespace(line);
  if (clean.length < 6) return null;

  // Skip pure headers / page numbers / footers
  const normLower = stripRoDiacritics(clean).toLowerCase();
  if (
    /^(?:pagina|page|nr\.?\s*crt|total|lista\s+imobilelor|primaria\s+municipiului|amccrs|anexa)/i.test(
      normLower
    ) &&
    !STREET_PREFIX_RE.test(clean)
  ) {
    return null;
  }

  const inlineCategory = parseSeismicRiskCategory(clean);
  const category = inlineCategory || inheritedCategory;

  const sector = normalizeSector(clean);
  const hasStreetPrefix = STREET_PREFIX_RE.test(clean);

  // Must have either a recognizable Romanian street prefix, OR both an inline seismic category and a street number
  if (!hasStreetPrefix && !(inlineCategory && /\b\d+[a-z]?\b/i.test(clean))) {
    return null;
  }
  if (!category) return null;

  const heightRegime = extractHeightRegime(clean);

  // Extract 4-digit years (construction year vs expertise year)
  const years = Array.from(clean.matchAll(/\b(18\d{2}|19\d{2}|20[0-2]\d)\b/g)).map((m) => m[1]);
  let yearBuilt = "";
  let expertiseYear = "";
  if (years.length === 1) {
    const yNum = Number(years[0]);
    if (yNum <= 1995) yearBuilt = years[0];
    else expertiseYear = years[0];
  } else if (years.length >= 2) {
    const sorted = [...years].map(Number).sort((a, b) => a - b);
    yearBuilt = String(sorted[0]);
    const latest = sorted[sorted.length - 1];
    if (latest >= 1990 && latest !== sorted[0]) {
      expertiseYear = String(latest);
    }
  }

  // Apartments count if explicitly labeled
  const aptMatch = clean.match(/\b(\d{1,4})\s*(?:ap\.?|apartamente|unitati)\b/i);
  const apartments = aptMatch ? aptMatch[1] : "";

  // Strip trailing metadata tokens to isolate a clean street + number address
  let addrCandidate = clean
    .replace(/^\d{1,5}\s*[.)|\t-]\s+/, "")
    .replace(/\b(?:clasa\s*(?:a\s*)?(?:iv|iii|ii|i)|rs\s*[-]?\s*(?:iv|iii|ii|i|[1-4])|risc\s*seismic\s*(?:clasa\s*)?(?:iv|iii|ii|i|[1-4])|cat(?:egoria)?\.?\s*(?:de\s*)?urg(?:enta)?\s*u\s*[1-3]|u\s*[1-3]|consolidat[aăei]?)\b/gi, " ")
    .replace(/\bsector(?:ul)?\s*[1-6]\b/gi, " ")
    .replace(/\b(?:[1-3]?S\+|D\+|Ds\+)?P(?:\+Mz)?(?:\+\d{1,2}E?)(?:\+(?:M|R|Pod|Et\.?R|T|Mansard[aă]))?\b/gi, " ")
    .replace(/\b\d{1,4}\s*(?:ap\.?|apartamente)\b/gi, " ")
    .replace(/\b(?:an\s*(?:constructie|expertiza)?\s*[:.-]?\s*)?(?:18\d{2}|19\d{2}|20[0-2]\d)\b/gi, " ")
    .replace(/[|;\t]+/g, ", ")
    .replace(/\s*,\s*,+/g, ", ")
    .replace(/^[\s,;:\-–—]+|[\s,;:\-–—]+$/g, "");

  addrCandidate = cleanWhitespace(addrCandidate);
  if (addrCandidate.length < 4 || !/[a-zA-ZĂÂÎȘȚăâîșț]{3,}/.test(addrCandidate)) {
    return null;
  }

  const parts = extractStreetAndNumber(addrCandidate);
  const addressKey = normalizeSeismicAddressKey(parts.address, sector);
  if (!addressKey || addressKey.length < 4) return null;

  return {
    addressKey,
    address: parts.address.slice(0, 220),
    ...(parts.street ? { street: parts.street.slice(0, 140) } : {}),
    ...(parts.number ? { number: parts.number.slice(0, 40) } : {}),
    ...(parts.bloc ? { bloc: parts.bloc.slice(0, 32) } : {}),
    ...(parts.corp ? { corp: parts.corp.slice(0, 32) } : {}),
    ...(sector ? { sector } : {}),
    category,
    ...(yearBuilt ? { yearBuilt } : {}),
    ...(heightRegime ? { heightRegime } : {}),
    ...(apartments ? { apartments } : {}),
    ...(expertiseYear ? { expertiseYear } : {}),
  };
}

function deduplicateCandidates(
  candidates: ParsedSeismicBuildingCandidate[]
): ParsedSeismicBuildingCandidate[] {
  const byKey = new Map<string, ParsedSeismicBuildingCandidate>();
  for (const item of candidates) {
    const existing = byKey.get(item.addressKey);
    if (!existing) {
      byKey.set(item.addressKey, item);
      continue;
    }
    // Merge richer details if same address appears twice in the same file
    byKey.set(item.addressKey, {
      ...existing,
      category:
        existing.category === "Necategorizat" && item.category !== "Necategorizat"
          ? item.category
          : item.category !== "Necategorizat"
            ? item.category
            : existing.category,
      previousCategories: existing.previousCategories || item.previousCategories,
      sector: existing.sector || item.sector,
      street: existing.street || item.street,
      number: existing.number || item.number,
      bloc: existing.bloc || item.bloc,
      corp: existing.corp || item.corp,
      yearBuilt: existing.yearBuilt || item.yearBuilt,
      heightRegime: existing.heightRegime || item.heightRegime,
      apartments: existing.apartments || item.apartments,
      expertiseYear: existing.expertiseYear || item.expertiseYear,
      technicalExpertName: existing.technicalExpertName || item.technicalExpertName,
      notes: existing.notes || item.notes,
      lat: existing.lat ?? item.lat,
      lng: existing.lng ?? item.lng,
    });
  }
  return Array.from(byKey.values());
}

function buildCategoryBreakdown(
  items: ParsedSeismicBuildingCandidate[]
): Record<GeoSeismicRiskCategory, number> {
  const counts: Record<GeoSeismicRiskCategory, number> = {
    RsI: 0,
    RsII: 0,
    RsIII: 0,
    RsIV: 0,
    U1: 0,
    U2: 0,
    U3: 0,
    Consolidat: 0,
    Necategorizat: 0,
  };
  for (const it of items) {
    counts[it.category] = (counts[it.category] || 0) + 1;
  }
  return counts;
}

/**
 * Parses raw text (extracted from URL HTML, PDF, CSV/TSV/TXT/JSON file, or pasted by admin)
 * into structured Romanian seismic risk building records.
 */
export function parseSeismicRiskText(rawText: string): SeismicParseResult {
  const text = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (!text.trim()) {
    return {
      items: [],
      detectedFormat: "text",
      totalLinesScanned: 0,
      skippedLines: 0,
      categoryBreakdown: buildCategoryBreakdown([]),
    };
  }

  // 1. JSON array / GeoJSON detection
  const jsonItems = tryParseJsonInput(text);
  if (jsonItems && jsonItems.length > 0) {
    const deduped = deduplicateCandidates(jsonItems);
    return {
      items: deduped,
      detectedFormat: "json",
      totalLinesScanned: jsonItems.length,
      skippedLines: 0,
      categoryBreakdown: buildCategoryBreakdown(deduped),
    };
  }

  const rawLines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  // 2. Structured delimited table detection (TSV / CSV / semicolon / pipe)
  const delimiter = detectDelimiter(rawLines);
  if (delimiter) {
    let colMap: ColumnMap | null = null;
    let startIdx = 0;
    let activeSectionCategory: GeoSeismicRiskCategory | null = null;

    for (let i = 0; i < Math.min(12, rawLines.length); i++) {
      const headingCat = isSectionHeadingLine(rawLines[i]);
      if (headingCat) {
        activeSectionCategory = headingCat;
        continue;
      }
      const cols = parseCsvLine(rawLines[i], delimiter);
      const detected = detectHeaderColumnMap(cols);
      if (detected) {
        colMap = detected;
        startIdx = i + 1;
        break;
      }
    }

    const tableCandidates: ParsedSeismicBuildingCandidate[] = [];
    let skipped = 0;

    for (let i = startIdx; i < rawLines.length; i++) {
      const line = rawLines[i];
      const headingCat = isSectionHeadingLine(line);
      if (headingCat) {
        activeSectionCategory = headingCat;
        continue;
      }

      const cols = parseCsvLine(line, delimiter);
      if (cols.length < 2) {
        const fallback = parseSingleFreeLine(line, activeSectionCategory);
        if (fallback) tableCandidates.push(fallback);
        else skipped++;
        continue;
      }

      if (colMap) {
        const rawStreet = colMap.streetIdx >= 0 ? cols[colMap.streetIdx] || "" : "";
        const rawNum = colMap.numberIdx >= 0 ? cols[colMap.numberIdx] || "" : "";
        const rawBlocCol = colMap.blocIdx >= 0 ? cols[colMap.blocIdx] || "" : "";
        const rawCorpCol = colMap.corpIdx >= 0 ? cols[colMap.corpIdx] || "" : "";
        let rawAddr = colMap.addressIdx >= 0 ? cols[colMap.addressIdx] || "" : "";
        if (!rawAddr && rawStreet) {
          rawAddr = rawNum ? `${rawStreet} Nr. ${rawNum}` : rawStreet;
        }
        if (!rawAddr) {
          // Fallback: pick first cell with a street prefix or longest text cell
          rawAddr =
            cols.find((c) => STREET_PREFIX_RE.test(c)) ||
            cols.find((c) => c.length >= 6 && /[a-zA-ZĂÂÎȘȚăâîșț]/.test(c)) ||
            "";
        }
        if (!rawAddr || rawAddr.length < 3) {
          skipped++;
          continue;
        }

        const sector = normalizeSector(
          (colMap.sectorIdx >= 0 ? cols[colMap.sectorIdx] : "") || rawAddr
        );
        const catCell = colMap.categoryIdx >= 0 ? cols[colMap.categoryIdx] : "";
        const category =
          parseSeismicRiskCategory(catCell, { allowBareRoman: true }) ||
          parseSeismicRiskCategory(
            cols
              .filter((_, idx) => idx !== colMap!.previousCategoriesIdx)
              .join(" ")
          ) ||
          activeSectionCategory ||
          "Necategorizat";

        const previousCategories = cleanWhitespace(
          colMap.previousCategoriesIdx >= 0 ? cols[colMap.previousCategoriesIdx] : ""
        ).slice(0, 120);
        const yearBuilt = (colMap.yearBuiltIdx >= 0 ? cols[colMap.yearBuiltIdx] : "").match(
          /\b(18\d{2}|19\d{2}|20[0-2]\d)\b/
        )?.[1];
        const expertiseYear = (
          colMap.expertiseYearIdx >= 0 ? cols[colMap.expertiseYearIdx] : ""
        ).match(/\b(19\d{2}|20[0-3]\d)\b/)?.[1];
        const technicalExpertName = cleanWhitespace(
          colMap.technicalExpertIdx >= 0 ? cols[colMap.technicalExpertIdx] : ""
        ).slice(0, 140);
        const rawHeightCell = cleanWhitespace(
          colMap.heightIdx >= 0 ? cols[colMap.heightIdx] : extractHeightRegime(cols.join(" "))
        ).slice(0, 48);
        const heightRegime = formatHeightRegimeDisplay(rawHeightCell) || rawHeightCell;
        const apartments = (
          colMap.apartmentsIdx >= 0 ? cols[colMap.apartmentsIdx] : ""
        ).match(/\d{1,4}/)?.[0];
        const notes = cleanWhitespace(colMap.notesIdx >= 0 ? cols[colMap.notesIdx] : "").slice(
          0,
          240
        );

        const lat = colMap.latIdx >= 0 ? Number(cols[colMap.latIdx].replace(",", ".")) : NaN;
        const lng = colMap.lngIdx >= 0 ? Number(cols[colMap.lngIdx].replace(",", ".")) : NaN;
        const hasCoords =
          Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          lat >= 43 &&
          lat <= 49 &&
          lng >= 20 &&
          lng <= 30;

        const parts = extractStreetAndNumber(rawAddr);
        const finalStreet = rawStreet || parts.street;
        const finalNumber = rawNum || parts.number;
        const finalBloc = cleanWhitespace(rawBlocCol) || parts.bloc;
        const finalCorp = cleanWhitespace(rawCorpCol) || parts.corp;
        const displayAddress = cleanWhitespace(
          [
            parts.address,
            finalNumber && !parts.address.includes(finalNumber) ? `Nr. ${finalNumber}` : "",
            finalBloc && !/\bbl(?:oc)?\.?\b/i.test(parts.address) ? `Bl. ${finalBloc}` : "",
            finalCorp && !/\bcorp\b/i.test(parts.address) ? `Corp ${finalCorp}` : "",
          ]
            .filter(Boolean)
            .join(", ")
        );
        const addressKey = normalizeSeismicAddressKey(displayAddress, sector);
        if (!addressKey || addressKey.length < 3) {
          skipped++;
          continue;
        }

        tableCandidates.push({
          addressKey,
          address: displayAddress.slice(0, 220),
          ...(finalStreet ? { street: finalStreet.slice(0, 140) } : {}),
          ...(finalNumber ? { number: finalNumber.slice(0, 40) } : {}),
          ...(finalBloc ? { bloc: finalBloc.slice(0, 32) } : {}),
          ...(finalCorp ? { corp: finalCorp.slice(0, 32) } : {}),
          ...(sector ? { sector } : {}),
          category,
          ...(previousCategories ? { previousCategories } : {}),
          ...(yearBuilt ? { yearBuilt } : {}),
          ...(heightRegime ? { heightRegime } : {}),
          ...(apartments ? { apartments } : {}),
          ...(expertiseYear ? { expertiseYear } : {}),
          ...(technicalExpertName ? { technicalExpertName } : {}),
          ...(notes ? { notes } : {}),
          ...(hasCoords ? { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) } : {}),
        });
      } else {
        // Headerless delimited rows (e.g. copied table rows without header)
        let cat: GeoSeismicRiskCategory | null = null;
        let sector = "";
        let addrCell = "";
        let numCell = "";
        let yearBuilt = "";
        let expertiseYear = "";
        let heightRegime = "";
        let apartments = "";

        for (const cell of cols) {
          if (!cat) {
            const c = parseSeismicRiskCategory(cell, { allowBareRoman: cols.length >= 3 });
            if (c) {
              cat = c;
              continue;
            }
          }
          if (!sector && /^(?:sector(?:ul)?\s*)?[1-6]$/i.test(cell)) {
            sector = normalizeSector(cell);
            continue;
          }
          if (!heightRegime && HEIGHT_REGIME_RE.test(cell) && /\+/.test(cell)) {
            heightRegime = cell.slice(0, 40);
            continue;
          }
          if (!addrCell && STREET_PREFIX_RE.test(cell)) {
            addrCell = cell;
            continue;
          }
          if (addrCell && !numCell && /^(?:nr\.?\s*)?\d+[a-zA-Z0-9\-\/]*$/i.test(cell)) {
            numCell = cell.replace(/^nr\.?\s*/i, "");
            continue;
          }
          if (/^(18\d{2}|19\d{2}|20[0-2]\d)$/.test(cell)) {
            if (!yearBuilt && Number(cell) <= 1995) yearBuilt = cell;
            else if (!expertiseYear) expertiseYear = cell;
            continue;
          }
          if (!apartments && /^\d{1,3}$/.test(cell) && Number(cell) > 0 && Number(cell) < 600) {
            apartments = cell;
            continue;
          }
        }

        if (!addrCell) {
          addrCell =
            cols.find(
              (c) =>
                c.length >= 5 &&
                /[a-zA-ZĂÂÎȘȚăâîșț]{3,}/.test(c) &&
                !parseSeismicRiskCategory(c, { allowBareRoman: true })
            ) || "";
        }

        if (addrCell && (cat || activeSectionCategory)) {
          const fullAddr =
            numCell && !addrCell.includes(numCell) ? `${addrCell} Nr. ${numCell}` : addrCell;
          const parts = extractStreetAndNumber(fullAddr);
          const addressKey = normalizeSeismicAddressKey(parts.address, sector);
          const normHeight = formatHeightRegimeDisplay(heightRegime) || heightRegime;
          if (addressKey.length >= 3) {
            tableCandidates.push({
              addressKey,
              address: parts.address.slice(0, 220),
              ...(parts.street ? { street: parts.street.slice(0, 140) } : {}),
              ...(numCell || parts.number
                ? { number: (numCell || parts.number)!.slice(0, 40) }
                : {}),
              ...(parts.bloc ? { bloc: parts.bloc.slice(0, 32) } : {}),
              ...(parts.corp ? { corp: parts.corp.slice(0, 32) } : {}),
              ...(sector ? { sector } : {}),
              category: cat || activeSectionCategory || "Necategorizat",
              ...(yearBuilt ? { yearBuilt } : {}),
              ...(normHeight ? { heightRegime: normHeight } : {}),
              ...(apartments ? { apartments } : {}),
              ...(expertiseYear ? { expertiseYear } : {}),
            });
            continue;
          }
        }

        const fallback = parseSingleFreeLine(cols.join(" "), activeSectionCategory);
        if (fallback) tableCandidates.push(fallback);
        else skipped++;
      }
    }

    if (tableCandidates.length > 0) {
      const deduped = deduplicateCandidates(tableCandidates);
      return {
        items: deduped,
        detectedFormat: "table",
        totalLinesScanned: rawLines.length,
        skippedLines: skipped,
        categoryBreakdown: buildCategoryBreakdown(deduped),
      };
    }
  }

  // 3. Free-form / PDF-extracted text lines
  let activeSectionCategory: GeoSeismicRiskCategory | null = null;
  const freeCandidates: ParsedSeismicBuildingCandidate[] = [];
  let skipped = 0;

  // Pre-join continuation lines (e.g. PDF row wrapped onto 2 lines where line 2 starts with Nr./Sector/RsI)
  const mergedLines: string[] = [];
  for (const line of rawLines) {
    const headingCat = isSectionHeadingLine(line);
    if (headingCat) {
      mergedLines.push(line);
      continue;
    }
    const prev = mergedLines[mergedLines.length - 1];
    const isContinuation =
      Boolean(prev) &&
      !STREET_PREFIX_RE.test(line) &&
      !/^\d{1,5}\s*[.)-]\s+/.test(line) &&
      STREET_PREFIX_RE.test(prev) &&
      !parseSeismicRiskCategory(prev) &&
      (Boolean(parseSeismicRiskCategory(line)) ||
        /^(?:nr\.?|sector|s\+|p\+)/i.test(stripRoDiacritics(line)));
    if (isContinuation) {
      mergedLines[mergedLines.length - 1] = `${prev} ${line}`;
    } else {
      mergedLines.push(line);
    }
  }

  for (const line of mergedLines) {
    const headingCat = isSectionHeadingLine(line);
    if (headingCat) {
      activeSectionCategory = headingCat;
      continue;
    }
    const parsed = parseSingleFreeLine(line, activeSectionCategory);
    if (parsed) {
      freeCandidates.push(parsed);
    } else {
      skipped++;
    }
  }

  const deduped = deduplicateCandidates(freeCandidates);
  return {
    items: deduped,
    detectedFormat: "text",
    totalLinesScanned: rawLines.length,
    skippedLines: skipped,
    categoryBreakdown: buildCategoryBreakdown(deduped),
  };
}

function makeStableSeismicId(addressKey: string): string {
  // Deterministic FNV-1a 32-bit hash + short readable slug
  let hash = 2166136261;
  for (let i = 0; i < addressKey.length; i++) {
    hash ^= addressKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(36);
  const slug = addressKey
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 36);
  return `rs_${slug || "item"}_${hex}`.slice(0, 64);
}

function compareBuildingFields(
  existing: GeoSeismicBuildingItem,
  candidate: ParsedSeismicBuildingCandidate
): SeismicFieldDiff[] {
  const diffs: SeismicFieldDiff[] = [];

  if (candidate.category !== existing.category) {
    diffs.push({
      field: "category",
      label: "Clasă risc",
      before: existing.category,
      after: candidate.category,
    });
  }
  if (
    candidate.previousCategories &&
    candidate.previousCategories !== (existing.previousCategories || "")
  ) {
    diffs.push({
      field: "previousCategories",
      label: "Încadrări anterioare",
      before: existing.previousCategories || "—",
      after: candidate.previousCategories,
    });
  }
  if (candidate.bloc && candidate.bloc !== (existing.bloc || "")) {
    diffs.push({
      field: "bloc",
      label: "Bloc",
      before: existing.bloc || "—",
      after: candidate.bloc,
    });
  }
  if (candidate.corp && candidate.corp !== (existing.corp || "")) {
    diffs.push({
      field: "corp",
      label: "Corp clădire",
      before: existing.corp || "—",
      after: candidate.corp,
    });
  }
  if (candidate.sector && candidate.sector !== (existing.sector || "")) {
    diffs.push({
      field: "sector",
      label: "Sector",
      before: existing.sector || "—",
      after: candidate.sector,
    });
  }
  if (candidate.yearBuilt && candidate.yearBuilt !== (existing.yearBuilt || "")) {
    diffs.push({
      field: "yearBuilt",
      label: "An construcție",
      before: existing.yearBuilt || "—",
      after: candidate.yearBuilt,
    });
  }
  if (candidate.heightRegime && candidate.heightRegime !== (existing.heightRegime || "")) {
    diffs.push({
      field: "heightRegime",
      label: "Regim înălțime",
      before: existing.heightRegime || "—",
      after: candidate.heightRegime,
    });
  }
  if (candidate.apartments && candidate.apartments !== (existing.apartments || "")) {
    diffs.push({
      field: "apartments",
      label: "Apartamente",
      before: existing.apartments || "—",
      after: candidate.apartments,
    });
  }
  if (candidate.expertiseYear && candidate.expertiseYear !== (existing.expertiseYear || "")) {
    diffs.push({
      field: "expertiseYear",
      label: "An expertiză",
      before: existing.expertiseYear || "—",
      after: candidate.expertiseYear,
    });
  }
  if (
    candidate.technicalExpertName &&
    candidate.technicalExpertName !== (existing.technicalExpertName || "")
  ) {
    diffs.push({
      field: "technicalExpertName",
      label: "Expert tehnic",
      before: existing.technicalExpertName || "—",
      after: candidate.technicalExpertName,
    });
  }
  if (candidate.notes && candidate.notes !== (existing.notes || "")) {
    diffs.push({
      field: "notes",
      label: "Observații",
      before: existing.notes || "—",
      after: candidate.notes,
    });
  }
  if (
    typeof candidate.lat === "number" &&
    typeof candidate.lng === "number" &&
    (existing.lat !== candidate.lat || existing.lng !== candidate.lng)
  ) {
    diffs.push({
      field: "coords",
      label: "Coordonate",
      before:
        typeof existing.lat === "number" && typeof existing.lng === "number"
          ? `${existing.lat}, ${existing.lng}`
          : "—",
      after: `${candidate.lat}, ${candidate.lng}`,
    });
  }

  return diffs;
}

/**
 * Computes an exact incremental diff between already-saved seismic risk buildings
 * and newly parsed candidates:
 * - First import (`existingItems.length === 0`): all parsed records become `added`.
 * - Subsequent imports: detects exact `added`, `updated` (with per-field before/after),
 *   `lockedSkipped`, `unchangedCount`, and `removed` (missing from new source).
 */
export function computeSeismicRiskDiff(
  existingItems: GeoSeismicBuildingItem[],
  candidates: ParsedSeismicBuildingCandidate[],
  sourceMeta: {
    sourceType: GeoSeismicImportSourceType;
    sourceLabel?: string;
    computeH3Index?: (lat: number, lng: number) => string;
  }
): SeismicRiskDiffResult {
  const now = new Date().toISOString();
  const isInitialImport = existingItems.length === 0;

  const existingByKey = new Map<string, GeoSeismicBuildingItem>();
  const existingByBaseKey = new Map<string, GeoSeismicBuildingItem[]>();
  for (const item of existingItems) {
    existingByKey.set(item.addressKey, item);
    const base = baseAddressKeyWithoutSector(item.addressKey);
    const arr = existingByBaseKey.get(base) || [];
    arr.push(item);
    existingByBaseKey.set(base, arr);
  }

  const matchedExistingIds = new Set<string>();
  const added: GeoSeismicBuildingItem[] = [];
  const updated: SeismicUpdatedEntry[] = [];
  const lockedSkipped: SeismicRiskDiffResult["lockedSkipped"] = [];
  let unchangedCount = 0;

  for (const cand of candidates) {
    let existing = existingByKey.get(cand.addressKey);
    if (!existing) {
      const baseMatches = existingByBaseKey.get(baseAddressKeyWithoutSector(cand.addressKey));
      if (baseMatches && baseMatches.length === 1) {
        const onlyMatch = baseMatches[0];
        // Allow sectorless-to-sector match only when there is no conflicting sector
        if (!cand.sector || !onlyMatch.sector || cand.sector === onlyMatch.sector) {
          existing = onlyMatch;
        }
      }
    }

    const resolvedH3 =
      typeof cand.lat === "number" &&
      typeof cand.lng === "number" &&
      sourceMeta.computeH3Index
        ? sourceMeta.computeH3Index(cand.lat, cand.lng)
        : undefined;

    if (!existing) {
      added.push({
        id: makeStableSeismicId(cand.addressKey),
        addressKey: cand.addressKey,
        address: cand.address,
        ...(cand.street ? { street: cand.street } : {}),
        ...(cand.number ? { number: cand.number } : {}),
        ...(cand.bloc ? { bloc: cand.bloc } : {}),
        ...(cand.corp ? { corp: cand.corp } : {}),
        ...(cand.sector ? { sector: cand.sector } : {}),
        category: cand.category,
        ...(cand.previousCategories ? { previousCategories: cand.previousCategories } : {}),
        ...(cand.yearBuilt ? { yearBuilt: cand.yearBuilt } : {}),
        ...(cand.heightRegime ? { heightRegime: cand.heightRegime } : {}),
        ...(cand.apartments ? { apartments: cand.apartments } : {}),
        ...(cand.expertiseYear ? { expertiseYear: cand.expertiseYear } : {}),
        ...(cand.technicalExpertName ? { technicalExpertName: cand.technicalExpertName } : {}),
        ...(cand.notes ? { notes: cand.notes } : {}),
        ...(typeof cand.lat === "number" && typeof cand.lng === "number"
          ? { lat: cand.lat, lng: cand.lng, ...(resolvedH3 ? { h3Index: resolvedH3 } : {}) }
          : {}),
        sourceType: sourceMeta.sourceType,
        ...(sourceMeta.sourceLabel ? { sourceLabel: sourceMeta.sourceLabel.slice(0, 160) } : {}),
        createdAt: now,
        updatedAt: now,
      });
      continue;
    }

    matchedExistingIds.add(existing.id);
    const changes = compareBuildingFields(existing, cand);
    if (changes.length === 0) {
      unchangedCount++;
      continue;
    }

    if (existing.manualLocked) {
      lockedSkipped.push({ existing, candidate: cand, changes });
      continue;
    }

    const nextItem: GeoSeismicBuildingItem = {
      ...existing,
      addressKey: cand.sector ? cand.addressKey : existing.addressKey,
      address: cand.address.length >= existing.address.length ? cand.address : existing.address,
      street: cand.street || existing.street,
      number: cand.number || existing.number,
      bloc: cand.bloc || existing.bloc,
      corp: cand.corp || existing.corp,
      sector: cand.sector || existing.sector,
      category: cand.category,
      previousCategories: cand.previousCategories || existing.previousCategories,
      yearBuilt: cand.yearBuilt || existing.yearBuilt,
      heightRegime: cand.heightRegime || existing.heightRegime,
      apartments: cand.apartments || existing.apartments,
      expertiseYear: cand.expertiseYear || existing.expertiseYear,
      technicalExpertName: cand.technicalExpertName || existing.technicalExpertName,
      notes: cand.notes || existing.notes,
      ...(typeof cand.lat === "number" && typeof cand.lng === "number"
        ? { lat: cand.lat, lng: cand.lng, ...(resolvedH3 ? { h3Index: resolvedH3 } : {}) }
        : {}),
      sourceType: sourceMeta.sourceType,
      sourceLabel: sourceMeta.sourceLabel?.slice(0, 160) || existing.sourceLabel,
      updatedAt: now,
    };

    updated.push({ existing, next: nextItem, changes });
  }

  const removed = isInitialImport
    ? []
    : existingItems.filter((item) => !matchedExistingIds.has(item.id) && !item.manualLocked);

  return {
    isInitialImport,
    totalParsed: candidates.length,
    added,
    updated,
    lockedSkipped,
    removed,
    unchangedCount,
  };
}

/**
 * Applies a computed `SeismicRiskDiffResult` onto `existingItems`.
 */
export function applySeismicRiskDiff(
  existingItems: GeoSeismicBuildingItem[],
  diff: SeismicRiskDiffResult,
  options?: { removeMissing?: boolean }
): GeoSeismicBuildingItem[] {
  const updatedById = new Map<string, GeoSeismicBuildingItem>();
  for (const u of diff.updated) {
    updatedById.set(u.existing.id, u.next);
  }
  const removedIds = new Set<string>(
    options?.removeMissing ? diff.removed.map((r) => r.id) : []
  );

  const merged: GeoSeismicBuildingItem[] = [];
  for (const item of existingItems) {
    if (removedIds.has(item.id)) continue;
    merged.push(updatedById.get(item.id) || item);
  }
  for (const addedItem of diff.added) {
    merged.push(addedItem);
  }

  return merged;
}

function normalizeStreetNameForMatch(raw?: string | null): string {
  if (!raw) return "";
  let s = stripRoDiacritics(String(raw)).toLowerCase();
  // Strip common Romanian road type prefixes so "Blănari" matches "Str. Blănari"
  s = s
    .replace(
      /\b(?:b-dul|b\.\s*dul|bdul|bulevardul|blvd\.?|bd\.?|strada|str\.?|soseaua|sos\.?|intrarea|intr\.?|aleea|al\.?|p-ta|piata|splaiul|spl\.?|calea|cal\.?|drumul|drm\.?|prelungirea|prel\.?|pasajul|pasaj|fundatura)\b/g,
      " "
    )
    .replace(/\bsector(?:ul)?\s*[1-6]\b/g, " ")
    .replace(/\b(?:nr\.?|numarul)\s*[0-9a-z\-\/]+/g, " ")
    .replace(/\b(?:bl\.?|bloc(?:ul)?)\s*[0-9a-z\-\/]+/g, " ")
    .replace(/\b(?:corp(?:ul)?|tronson(?:ul)?)\s*[0-9a-z\-\/]+/g, " ")
    .replace(/\b(?:sc\.?|scara)\s*[0-9a-z]+/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return s;
}

function normalizeNumberTokens(raw?: string | null): string[] {
  if (!raw) return [];
  const clean = stripRoDiacritics(String(raw))
    .toLowerCase()
    .replace(/\b(?:nr\.?|numarul)\b/g, "")
    .trim();
  if (!clean) return [];
  const tokens = new Set<string>();
  const compact = clean.replace(/[^a-z0-9\-\/]+/g, "");
  if (compact) tokens.add(compact);
  // Split ranges like "14-16" or "14/16" or "14A" -> add exact parts + leading numeric stem
  for (const part of compact.split(/[-/]+/).filter(Boolean)) {
    tokens.add(part);
  }
  return Array.from(tokens);
}

function normalizeUnitCode(raw?: string | null): string {
  if (!raw) return "";
  return stripRoDiacritics(String(raw))
    .toLowerCase()
    .replace(/\b(?:bl\.?|bloc(?:ul)?|corp(?:ul)?|tronson(?:ul)?)\b/g, "")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

export interface SeismicAddressLookupQuery {
  strada?: string | null;
  numar?: string | null;
  bloc?: string | null;
  corp?: string | null;
  sector?: string | null;
  fullAddress?: string | null;
}

/**
 * Deterministically matches a property address (`strada` + `numar` + optional `bloc`/`corp`/`sector`)
 * against a city's imported `Risc seismic` buildings list.
 */
export function matchSeismicBuildingByAddress(
  items: GeoSeismicBuildingItem[],
  query: SeismicAddressLookupQuery
): GeoSeismicBuildingItem | null {
  if (!Array.isArray(items) || items.length === 0) return null;

  const parsedFromFull = query.fullAddress ? extractStreetAndNumber(query.fullAddress) : null;
  const rawStreet = cleanWhitespace(query.strada || parsedFromFull?.street || "");
  const rawNum = cleanWhitespace(query.numar || parsedFromFull?.number || "");
  const rawBloc = cleanWhitespace(query.bloc || parsedFromFull?.bloc || "");
  const rawCorp = cleanWhitespace(query.corp || parsedFromFull?.corp || "");
  const qSector = normalizeSector(query.sector || query.fullAddress || "");

  const qStreetNorm = normalizeStreetNameForMatch(rawStreet);
  const qNumTokens = normalizeNumberTokens(rawNum);
  const qBlocNorm = normalizeUnitCode(rawBloc);
  const qCorpNorm = normalizeUnitCode(rawCorp);

  // Require both a street name (min 3 chars) and a street number so we never produce false positives
  if (qStreetNorm.length < 3 || qNumTokens.length === 0) return null;

  const composedKey = normalizeSeismicAddressKey(
    `${rawStreet} Nr. ${rawNum}${rawBloc ? ` Bl. ${rawBloc}` : ""}${rawCorp ? ` Corp ${rawCorp}` : ""}`,
    qSector
  );
  const composedBaseKey = baseAddressKeyWithoutSector(composedKey);

  let bestItem: GeoSeismicBuildingItem | null = null;
  let bestScore = 0;

  for (const item of items) {
    if (!item || !item.address) continue;

    // Fast exact canonical key match
    if (composedKey && item.addressKey === composedKey) {
      return item;
    }

    const itemParts =
      item.street && item.number
        ? { street: item.street, number: item.number, bloc: item.bloc, corp: item.corp }
        : extractStreetAndNumber(item.address);

    const iStreetNorm = normalizeStreetNameForMatch(item.street || itemParts.street || item.address);
    const iNumTokens = normalizeNumberTokens(item.number || itemParts.number);
    if (!iStreetNorm || iNumTokens.length === 0) continue;

    // Street name match: exact normalized street or unambiguous token-boundary match
    let streetScore = 0;
    if (iStreetNorm === qStreetNorm) {
      streetScore = 100;
    } else if (
      iStreetNorm.length >= 5 &&
      qStreetNorm.length >= 5 &&
      (` ${iStreetNorm} `.includes(` ${qStreetNorm} `) ||
        ` ${qStreetNorm} `.includes(` ${iStreetNorm} `))
    ) {
      streetScore = 75;
    } else if (composedBaseKey && baseAddressKeyWithoutSector(item.addressKey) === composedBaseKey) {
      streetScore = 95;
    } else {
      continue;
    }

    // Street number match: require exact token overlap (e.g. "14" == "14", or "14" in "14-16")
    const primaryQNum = qNumTokens[0];
    const primaryINum = iNumTokens[0];
    let numScore = 0;
    if (primaryQNum === primaryINum) {
      numScore = 60;
    } else if (qNumTokens.some((qt) => iNumTokens.includes(qt))) {
      numScore = 45;
    } else {
      continue;
    }

    // Sector check: if both sides have a sector and they conflict, skip
    const iSector = normalizeSector(item.sector || item.address);
    if (qSector && iSector && qSector !== iSector) {
      continue;
    }
    const sectorBonus = qSector && iSector && qSector === iSector ? 20 : 0;

    // Bloc & Corp disambiguation
    const iBlocNorm = normalizeUnitCode(item.bloc || itemParts.bloc);
    const iCorpNorm = normalizeUnitCode(item.corp || itemParts.corp);
    if (qBlocNorm && iBlocNorm && qBlocNorm !== iBlocNorm) {
      continue;
    }
    if (qCorpNorm && iCorpNorm && qCorpNorm !== iCorpNorm) {
      continue;
    }
    const blocBonus = qBlocNorm && iBlocNorm && qBlocNorm === iBlocNorm ? 25 : 0;
    const corpBonus = qCorpNorm && iCorpNorm && qCorpNorm === iCorpNorm ? 15 : 0;

    // Slight preference for records that carry richer building data
    const richnessBonus =
      (item.heightRegime ? 2 : 0) +
      (item.yearBuilt ? 2 : 0) +
      (item.category !== "Necategorizat" ? 3 : 0);

    const totalScore = streetScore + numScore + sectorBonus + blocBonus + corpBonus + richnessBonus;
    if (totalScore > bestScore) {
      bestScore = totalScore;
      bestItem = item;
    }
  }

  return bestItem;
}

