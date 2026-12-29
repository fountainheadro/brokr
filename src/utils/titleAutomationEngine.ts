import {
  TitleAutomationRule,
  TitleCategoryId,
  normalizeTitleAutomationRule,
} from "../core/automation/typ_title-automation";
import { hasRealNeighborhoodArea } from "./zoneResolutionUtils";
import { formatAvailabilityDisplayDate } from "./availabilityDateUtils";

export interface TitleExtractionInput {
  transactionType?: string;
  categoria?: string;
  camere?: string | number;
  suprafataUtila?: string | number;
  suprafataConstruita?: string | number;
  etaj?: string | number;
  etajeTotal?: string | number;
  zona?: string;
  oras?: string;
  statie?: string;
  distantaStatie?: string;
  numeParc?: string;
  distantaParc?: string;
  numeAtractie?: string;
  distantaAtractie?: string;
  mobilat?: string;
  utilare?: string;
  parcare?: string | boolean;
  petFriendly?: string | boolean;
  propertyId?: string;
  rawTitle?: string;
  rawText?: string;
}

interface ParsedSegment {
  kind: "dynamic" | "filler" | "connector" | "text";
  raw: string;
  tokenKey: string;
  categoryId?: TitleCategoryId;
  tagId?: string;
  value: string;
  dropped?: boolean;
}

const KNOWN_METRO_STATIONS = [
  "Drumul Taberei",
  "Romancierilor",
  "Favorit",
  "Orizont",
  "Academia Militara",
  "Răul Doamnei",
  "Raul Doamnei",
  "Parc Drumul Taberei",
  "Tudor Vladimirescu",
  "Lujerului",
  "Gorjului",
  "Pacii",
  "Preciziei",
  "Politehnica",
  "Grozavesti",
  "Petrache Poenaru",
  "Crangasi",
  "Basarab",
  "Gara de Nord",
  "Eroilor",
  "Izvor",
  "Piata Unirii",
  "Unirii",
  "Universitate",
  "Piata Romana",
  "Romana",
  "Piata Victoriei",
  "Victoriei",
  "Aviatorilor",
  "Aurel Vlaicu",
  "Pipera",
  "Stefan cel Mare",
  "Obor",
  "Iancului",
  "Piata Muncii",
  "Muncii",
  "Dristor",
  "Mihai Bravu",
  "Timpuri Noi",
  "Tineretului",
  "Eroii Revolutiei",
  "Constantin Brancoveanu",
  "Piata Sudului",
  "Aparatorii Patriei",
  "Dimitrie Leonida",
  "Berceni",
  "Tudor Arghezi",
  "Nicolae Grigorescu",
  "Titan",
  "Costin Georgian",
  "Republica",
  "Pantelimon",
  "1 Decembrie 1918",
  "Nicolae Teclu",
  "Anghel Saligny",
  "Izvorul Rece",
  "Gara Basarab",
  "Jiului",
  "Parc Bazilescu",
  "Laminorului",
  "Straulesti",
  "1 Mai",
  "Grivita",
];

function stripDiacriticsLower(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function sanitizeAdCopy(value: string): string {
  return String(value || "")
    .replace(/\b0\s*%\s*comision\b/gi, "")
    .replace(/\bcomision\s*0\s*%?\b/gi, "")
    .replace(/\b0\s*(?:euro|eur|ron|lei)\s*comision\b/gi, "")
    .replace(/(?:str\.?|strada|bd\.?|bulevardul|sos\.?|soseaua|calea|aleea|splaiul?)\s+[^,|•\n]+/gi, "")
    .replace(/\b(?:nr\.?|numarul)\s*\d+[a-z]?\b/gi, "")
    .replace(/\b(?:bl\.?|bloc)\s*\d+[a-z]?\b/gi, "")
    .replace(/\b(?:sc\.?|scara)\s*\d+[a-z]?\b/gi, "")
    .replace(/\b(?:ap\.?\s*\d+|apartament(?:ul)?\s+nr\.?\s*\d+)\b/gi, "")
    .replace(/\b(?:residence|complex|ansamblul?|towers?|hills?|astorium|cosmopolis|greenfield|militari\s+residence|plaza\s+residence|rotar\s+park|cloud9|belvedere|one\s+floreasca|one\s+herastrau|upground|marmura|novum|exigent)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function cleanFloorLabel(etajRaw: string | number | undefined): { floorLabel: string; inlineTotal: string } {
  const s = String(etajRaw || "").trim();
  if (!s) return { floorLabel: "", inlineTotal: "" };

  const slashMatch = s.match(/^(?:etaj(?:ul)?\s*)?(\d+|p|parter|d|demisol|m|mansarda)\s*\/\s*(\d+)$/i);
  if (slashMatch) {
    const fl = slashMatch[1];
    const tot = slashMatch[2];
    if (/^\d+$/.test(fl)) return { floorLabel: `Etaj ${fl}`, inlineTotal: tot };
    if (/^p/i.test(fl)) return { floorLabel: "Parter", inlineTotal: tot };
    if (/^d/i.test(fl)) return { floorLabel: "Demisol", inlineTotal: tot };
    if (/^m/i.test(fl)) return { floorLabel: "Mansarda", inlineTotal: tot };
    return { floorLabel: fl, inlineTotal: tot };
  }

  const lower = stripDiacriticsLower(s);
  if (lower === "parter" || lower === "p") return { floorLabel: "Parter", inlineTotal: "" };
  if (lower === "demisol" || lower === "d") return { floorLabel: "Demisol", inlineTotal: "" };
  if (lower === "mansarda" || lower === "m") return { floorLabel: "Mansarda", inlineTotal: "" };

  const numOnly = s.match(/^(?:etaj(?:ul)?\s*)?(\d+)$/i);
  if (numOnly) return { floorLabel: `Etaj ${numOnly[1]}`, inlineTotal: "" };

  return { floorLabel: s, inlineTotal: "" };
}

function extractTotalFloors(input: TitleExtractionInput, combinedText: string, inlineTotal: string): string {
  if (input.etajeTotal !== undefined && input.etajeTotal !== null && String(input.etajeTotal).trim()) {
    return String(input.etajeTotal).replace(/[^\d]/g, "");
  }
  if (inlineTotal) return inlineTotal;

  const patterns = [
    /(?:etaj(?:ul)?\s*(?:\d+|parter|demisol)\s*(?:\/|din)\s*)(\d{1,2})\b/i,
    /\b[pP]\s*\+\s*(\d{1,2})\b/,
    /(?:regim\s*inaltime|bloc\s*cu|imobil\s*cu|cladire\s*cu)\s*(?:p\s*\+\s*)?(\d{1,2})\s*etaje\b/i,
    /\b(\d{1,2})\s*etaje\b/i,
  ];
  for (const re of patterns) {
    const m = combinedText.match(re);
    if (m && m[1]) return m[1];
  }
  return "";
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildWordBoundaryRegex(phrase: string): RegExp {
  const normalized = stripDiacriticsLower(phrase);
  const pattern = escapeRegExp(normalized).replace(/\s+/g, "[\\s\\-.,/]+");
  return new RegExp(`(?:^|[^a-z0-9])(${pattern})(?:$|[^a-z0-9])`, "gi");
}

// Sort metro stations longest first so multi-word stations ("Piata Unirii", "Parc Drumul Taberei",
// "1 Decembrie 1918") match before shorter names.
const METRO_STATION_MATCHERS = [...KNOWN_METRO_STATIONS]
  .sort((a, b) => b.length - a.length)
  .map((name) => ({
    name,
    norm: stripDiacriticsLower(name),
    regex: buildWordBoundaryRegex(name),
  }));

const METRO_EXPLICIT_STOPWORDS = new Set([
  "la",
  "in",
  "de",
  "pe",
  "cu",
  "sau",
  "si",
  "din",
  "langa",
  "aproape",
  "direct",
  "acces",
  "rapid",
  "minute",
  "min",
  "mers",
  "distanta",
  "bucuresti",
  "sector",
  "zona",
  "m1",
  "m2",
  "m3",
  "m4",
  "m5",
  "statie",
  "statia",
  "pentru",
  "este",
  "sunt",
  "catre",
  "spre",
  "doar",
  "circa",
  "aproximativ",
]);

const NON_PARK_WORDS = new Set([
  "auto",
  "industrial",
  "logistic",
  "logistica",
  "comercial",
  "rezidential",
  "foto",
  "de",
  "cu",
  "si",
  "la",
  "in",
  "din",
  "pentru",
  "care",
  "este",
  "sunt",
  "sau",
  "nou",
  "mare",
  "mic",
  "propriu",
  "privat",
]);

function extractTransitInfo(input: TitleExtractionInput, combinedText: string): { statie: string; distantaStatie: string } {
  let statie = (input.statie || "").trim();
  let distantaStatie = (input.distantaStatie || "").trim();

  const normText = combinedText;
  const textNoDia = stripDiacriticsLower(normText);

  // Only match metro stations when the original text genuinely mentions "metrou"
  // (never trigger on generic "statie STB / tramvai / autobuz" + an unrelated word like "romana" or "1 mai").
  const metroCueRegex = /\b(?:metrou(?:l)?|statia\s+de\s+metrou|statie\s+de\s+metrou)\b/gi;
  const metroOffsets: number[] = [];
  let cueMatch: RegExpExecArray | null;
  while ((cueMatch = metroCueRegex.exec(textNoDia)) !== null) {
    metroOffsets.push(cueMatch.index);
  }

  if (!statie && metroOffsets.length > 0) {
    // 1. Find the known metro station that appears closest to an actual "metrou" mention (within +/- 50 chars)
    let bestStation = "";
    let bestDistance = Number.POSITIVE_INFINITY;
    let bestLength = 0;

    for (const matcher of METRO_STATION_MATCHERS) {
      matcher.regex.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = matcher.regex.exec(textNoDia)) !== null) {
        const matchPos = m.index + (m[0].length - m[1].length - (m[0].endsWith(m[1]) ? 0 : 1));
        for (const cuePos of metroOffsets) {
          const dist = Math.abs(matchPos - cuePos);
          // Station must appear within the same clause/window (<= 50 chars) and without a sentence break in between
          if (dist <= 50) {
            const between = textNoDia.slice(Math.min(matchPos, cuePos), Math.max(matchPos, cuePos));
            if (/[.\n!?]/.test(between)) continue;
            if (dist < bestDistance || (dist === bestDistance && matcher.norm.length > bestLength)) {
              bestDistance = dist;
              bestLength = matcher.norm.length;
              bestStation = matcher.name;
            }
          }
        }
      }
    }

    if (bestStation) {
      statie = bestStation;
    } else {
      // 2. Fallback: explicit "metrou <Proper Name>" immediately following "metrou", verified against stopwords
      const metrouExplicit = normText.match(
        /\bmetrou\s+([A-ZĂÂÎȘȚ][a-zăâîșțA-ZĂÂÎȘȚ0-9\-]+(?:\s+[A-ZĂÂÎȘȚ][a-zăâîșț0-9\-]+){0,2})/
      );
      if (metrouExplicit && metrouExplicit[1]) {
        const candidate = metrouExplicit[1].trim();
        const words = stripDiacriticsLower(candidate).split(/\s+/).filter(Boolean);
        const firstWord = words[0] || "";
        if (
          words.length > 0 &&
          !METRO_EXPLICIT_STOPWORDS.has(firstWord) &&
          !/^\d+$/.test(firstWord)
        ) {
          // Only accept if it matches a known station or looks like a clean station name (not generic ad copy)
          const matchedKnown = METRO_STATION_MATCHERS.find((st) =>
            stripDiacriticsLower(candidate).includes(st.norm)
          );
          if (matchedKnown) {
            statie = matchedKnown.name;
          }
        }
      }
    }
  }

  if (!distantaStatie && metroOffsets.length > 0) {
    const distMatches = [
      normText.match(/\bmetrou[^\n.,;]{0,45}?\b(?:la|la doar)?\s*(\d{1,2}\s*(?:min(?:ute)?|m))\b/i),
      normText.match(/\b(\d{1,2}\s*(?:min(?:ute)?))\s*(?:de|pana la|mers(?:\s*pe\s*jos)?\s*(?:de|la)?)\s*(?:metrou|statia\s+de\s+metrou|statie\s+de\s+metrou)\b/i),
      normText.match(/\b(\d{2,4}\s*m)\s*(?:de|la)?\s*(?:metrou|statia\s+de\s+metrou|statie\s+de\s+metrou)\b/i),
    ];
    for (const m of distMatches) {
      if (m && m[1]) {
        distantaStatie = m[1].replace(/\bmin\b/i, "minute").replace(/\s+/g, " ").trim();
        break;
      }
    }
  }

  return { statie: sanitizeAdCopy(statie), distantaStatie: sanitizeAdCopy(distantaStatie) };
}

function extractParkInfo(input: TitleExtractionInput, combinedText: string): { numeParc: string; distantaParc: string } {
  let numeParc = (input.numeParc || "").trim();
  let distantaParc = (input.distantaParc || "").trim();

  if (!numeParc) {
    const parkRe = /\bParc(?:ul)?\s+([A-ZĂÂÎȘȚ][a-zăâîșț0-9\-]+(?:\s+[A-ZĂÂÎȘȚ][a-zăâîșț0-9\-]+){0,2})/g;
    let m: RegExpExecArray | null;
    while ((m = parkRe.exec(combinedText)) !== null) {
      const candidate = m[1].trim();
      const firstWord = stripDiacriticsLower(candidate).split(/\s+/)[0] || "";
      if (firstWord && !NON_PARK_WORDS.has(firstWord)) {
        numeParc = `Parcul ${candidate}`;
        break;
      }
    }
    if (!numeParc && /\b(?:langa parc|lângă parc|langa parcul|lângă parcul|vedere la parc|vis-a-vis de parc|vizavi de parc)\b/i.test(combinedText)) {
      numeParc = "Parc";
    }
  }

  if (!distantaParc && numeParc) {
    const dm =
      combinedText.match(/\b(\d{1,2}\s*min(?:ute)?)\s*(?:de|pana la)?\s*(?:parc|parcul)\b/i) ||
      combinedText.match(/\bparc(?:ul)?[^\n.,;]{0,35}?\b(\d{1,2}\s*min(?:ute)?)\b/i);
    if (dm && dm[1]) {
      distantaParc = dm[1].replace(/\bmin\b/i, "minute").trim();
    }
  }

  return { numeParc: sanitizeAdCopy(numeParc), distantaParc: sanitizeAdCopy(distantaParc) };
}

function extractAttractionInfo(input: TitleExtractionInput, combinedText: string): { numeAtractie: string; distantaAtractie: string } {
  let numeAtractie = (input.numeAtractie || "").trim();
  let distantaAtractie = (input.distantaAtractie || "").trim();

  if (!numeAtractie) {
    const attractions = [
      "AFI Cotroceni",
      "Promenada Mall",
      "ParkLake",
      "Mega Mall",
      "Baneasa Shopping City",
      "Plaza Romania",
      "Sun Plaza",
      "Veranda Mall",
      "Centrul Vechi",
      "Piata Unirii",
      "Piata Victoriei",
      "Calea Victoriei",
    ];
    const lower = stripDiacriticsLower(combinedText);
    for (const attr of attractions) {
      const re = buildWordBoundaryRegex(attr);
      if (re.test(lower)) {
        numeAtractie = attr;
        break;
      }
    }
    if (!numeAtractie) {
      const mallMatch = combinedText.match(/\b([A-ZĂÂÎȘȚ][a-zăâîșț]+(?:\s+[A-ZĂÂÎȘȚ][a-zăâîșț]+)?\s+Mall|Mall\s+[A-ZĂÂÎȘȚ][a-zăâîșț]+)\b/);
      if (mallMatch) numeAtractie = mallMatch[1];
    }
  }

  if (!distantaAtractie && numeAtractie) {
    const escaped = escapeRegExp(numeAtractie);
    const dm =
      combinedText.match(new RegExp(`(\\d{1,2}\\s*min(?:ute)?)\\s*(?:de|pana la)?\\s*${escaped}`, "i")) ||
      combinedText.match(new RegExp(`${escaped}[^\\n.,;]{0,30}?(\\d{1,2}\\s*min(?:ute)?)`, "i"));
    if (dm && dm[1]) {
      distantaAtractie = dm[1].replace(/\bmin\b/i, "minute").trim();
    }
  }

  return { numeAtractie: sanitizeAdCopy(numeAtractie), distantaAtractie: sanitizeAdCopy(distantaAtractie) };
}

function isGenericBoilerplateValue(val: string): boolean {
  const norm = stripDiacriticsLower(val);
  if (!norm || norm === "-" || norm === "nespecificat" || norm === "n/a") return true;
  if (norm.includes("statie de metrou in proximitate")) return true;
  if (norm.includes("linii tramvai in zona")) return true;
  if (norm.includes("linii troleibuz in apropiere")) return true;
  if (norm.includes("multiple linii stb in apropiere")) return true;
  if (norm.includes("spatii verzi in apropiere")) return true;
  if (norm.includes("diverse puncte de atrac")) return true;
  if (norm.includes("publica in zona")) return true;
  return false;
}

function cleanUserEnteredValue(val: unknown): string {
  const s = String(val ?? "").trim();
  if (!s || isGenericBoilerplateValue(s)) return "";
  return s;
}

function extractInlineDistanceFromValue(rawVal: string): { text: string; distance: string } {
  const cleaned = cleanUserEnteredValue(rawVal);
  if (!cleaned) return { text: "", distance: "" };
  const distRe = /\b(\d{1,3}\s*(?:min(?:ute)?|m))\b/i;
  const m = cleaned.match(distRe);
  if (!m) return { text: cleaned, distance: "" };
  const distance = m[1].replace(/\bmin\b/i, "minute").replace(/\s+/g, " ").trim();
  const remainder = cleaned
    .replace(distRe, "")
    .replace(/\b(?:la|de|mers|pe\s*jos|distanta|aprox\.?)\b/gi, "")
    .replace(/[,;\-–—()]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return { text: remainder || cleaned, distance };
}

function mapPropertyTypeLabel(categoria: string | undefined, lowerText: string): string {
  const c = stripDiacriticsLower(categoria || "");
  if (c.includes("garsonier") || (!c && /\bgarsonier[aă]?\b/.test(lowerText))) return "Garsoniera";
  if (c.includes("studio") || (!c && /\bstudio\b/.test(lowerText))) return "Studio";
  if (c.includes("cas") || c.includes("vil") || (!c && /\b(?:casa|vila)\b/.test(lowerText))) return "Vila";
  if (c.includes("birou") || c.includes("office") || (!c && /\bspatiu\s*(?:de\s*)?birouri\b/.test(lowerText))) {
    return "Spatiu birouri";
  }
  if (
    c.includes("comercial") ||
    c.includes("magazin") ||
    (!c && /\bspatiu\s*comercial\b/.test(lowerText))
  ) {
    return "Spatiu comercial";
  }
  if (
    c.includes("industrial") ||
    c.includes("hala") ||
    c.includes("depozit") ||
    (!c && /\b(?:spatiu\s*industrial|hala)\b/.test(lowerText))
  ) {
    return "Spatiu industrial";
  }
  if (c.includes("teren") || (!c && /\bteren\b/.test(lowerText))) return "Teren";
  if (c.includes("apartament") || (!c && /\bapartament\b/.test(lowerText))) return "Apartament";
  return "";
}

export function isNegativePropertyValue(
  val: unknown,
  options?: { allowZeroAsNegative?: boolean }
): boolean {
  if (val === false) return true;
  if (val === null || val === undefined) return false;
  const norm = stripDiacriticsLower(String(val)).replace(/\s+/g, " ").trim();
  if (!norm) return false;
  if (/^fara\b/.test(norm)) return true;
  if (
    /\bfara\s+(?:parcare|loc(?:uri)?\s*(?:de\s*)?parcare|garaj|mobil[aă]|mobilier|electrocasnice|utilare|animale|pet|metrou|parc|atracti[ei]|lift|balcon|terasa)\b/.test(
      norm
    )
  ) {
    return true;
  }
  if (
    /^(?:nu|no|none|nimic|niciunul|niciuna|inexistent[aă]?|lips[aă]|nu\s+are|nu\s+exista|nu\s+dispune|nu\s+accepta|nu\s+se\s+accepta|interzis[aă]?)(?:\b|$)/.test(
      norm
    )
  ) {
    return true;
  }
  if (/^(?:nemobilat[aă]?|neutilat[aă]?|neamenajat[aă]?|nefinisat[aă]?)$/.test(norm)) {
    return true;
  }
  const allowZero = options?.allowZeroAsNegative !== false;
  if (
    allowZero &&
    /^0(?:\s*(?:loc(?:uri)?(?:\s+de\s+parcare)?|parcari|mp|m2|m²|balcoane|terase|camere|bai))?$/.test(
      norm
    )
  ) {
    return true;
  }
  return false;
}

interface ResolvedTagEntry {
  value: string;
  categoryId: TitleCategoryId;
  tagId: string;
  missingLabel: string;
  omitted?: boolean;
}

function buildResolvedTagValues(
  rule: TitleAutomationRule,
  input: TitleExtractionInput,
  clearedFields?: Set<string>
): Record<string, ResolvedTagEntry> {
  const isCleared = (field: string): boolean => Boolean(clearedFields?.has(field));
  // Strip `<tag>` placeholders (e.g. `<parcare>`, `<etaj>`) before running text heuristics
  // so missing-tag placeholders in prior titles/descriptions never self-trigger values.
  const stripTagPlaceholders = (text: string): string =>
    text.replace(/<[^>\n]{1,40}>/g, " ");
  const rawTitle = stripTagPlaceholders(String(input.rawTitle || ""));
  const rawText = stripTagPlaceholders(String(input.rawText || ""));
  const combined = `${rawTitle}\n${rawText}`.trim();
  const lower = stripDiacriticsLower(combined);

  const txNorm = stripDiacriticsLower(input.transactionType || "");
  let tipTranzactie = "";
  if (txNorm.includes("inchir") || (!txNorm && /\b(?:inchirier|de\s+inchiriat|chirie)\b/.test(lower))) {
    tipTranzactie = "inchiriat";
  } else if (txNorm.includes("vanz") || (!txNorm && /\b(?:vanzare|de\s+vanzare)\b/.test(lower))) {
    tipTranzactie = "vanzare";
  }

  const tipProprietate = mapPropertyTypeLabel(input.categoria, lower);

  const camereOmitted = isNegativePropertyValue(input.camere);
  let numCamere = camereOmitted
    ? NaN
    : typeof input.camere === "number"
      ? input.camere
      : parseInt(String(input.camere || "").replace(/\D/g, ""), 10);
  if (!camereOmitted && (!Number.isFinite(numCamere) || numCamere <= 0) && /garsonier|studio/i.test(String(input.camere || ""))) {
    numCamere = 1;
  }
  if (!camereOmitted && !isCleared("camere") && (!Number.isFinite(numCamere) || numCamere <= 0)) {
    const camMatch = combined.match(/\b(\d{1,2})\s*cam(?:ere|er[aă])?\b/i);
    if (camMatch && camMatch[1]) {
      numCamere = parseInt(camMatch[1], 10);
    } else if (tipProprietate === "Garsoniera" || tipProprietate === "Studio") {
      numCamere = 1;
    }
  }
  const camereStr =
    !camereOmitted && Number.isFinite(numCamere) && numCamere > 0
      ? numCamere === 1
        ? "1 camera"
        : `${numCamere} camere`
      : "";

  const utilaOmitted = isNegativePropertyValue(input.suprafataUtila);
  let utilaNum = utilaOmitted
    ? NaN
    : parseFloat(String(input.suprafataUtila || "").replace(",", ".").replace(/[^\d.]/g, ""));
  if (!utilaOmitted && !isCleared("suprafataUtila") && (!Number.isFinite(utilaNum) || utilaNum <= 0)) {
    const mpMatch = combined.match(/\b(\d{2,4}(?:[.,]\d{1,2})?)\s*(?:mp|m2|m²)(?:\s*util[iă]?)?\b/i);
    if (mpMatch && mpMatch[1]) {
      utilaNum = parseFloat(mpMatch[1].replace(",", "."));
    }
  }
  const suprafataUtilaStr = !utilaOmitted && Number.isFinite(utilaNum) && utilaNum > 0 ? `${Math.round(utilaNum)}mp` : "";

  const construitaOmitted = isNegativePropertyValue(input.suprafataConstruita);
  let constrInputNum = construitaOmitted
    ? NaN
    : parseFloat(
        String(input.suprafataConstruita || "").replace(",", ".").replace(/[^\d.]/g, "")
      );
  if (!construitaOmitted && !isCleared("suprafataConstruita") && (!Number.isFinite(constrInputNum) || constrInputNum <= 0)) {
    const constrMatch = combined.match(
      /\bsuprafat[aă]\s+construit[aă]\D{0,10}(\d{2,4}(?:[.,]\d{1,2})?)\b/i
    );
    if (constrMatch && constrMatch[1]) {
      constrInputNum = parseFloat(constrMatch[1].replace(",", "."));
    }
  }
  const computedConstr = construitaOmitted
    ? 0
    : Number.isFinite(constrInputNum) && constrInputNum > 0
      ? Math.round(constrInputNum)
      : Number.isFinite(utilaNum) && utilaNum > 0
      ? Math.round(
          utilaNum *
            (tipProprietate === "Apartament" ||
            tipProprietate === "Vila" ||
            tipProprietate === "Garsoniera" ||
            tipProprietate === "Studio"
              ? 1.2
              : 1.1)
        )
      : 0;
  const suprafataConstruitaStr = !construitaOmitted && computedConstr > 0 ? `${computedConstr}mp` : "";

  const etajOmitted = isNegativePropertyValue(input.etaj, { allowZeroAsNegative: false });
  let floorInput = etajOmitted ? "" : input.etaj;
  if (!etajOmitted && !isCleared("etaj") && !String(floorInput ?? "").trim()) {
    const etajSlash = combined.match(/\betaj(?:ul)?\s*(\d{1,2}|parter|demisol|mansard[aă])\s*\/\s*(\d{1,2})\b/i);
    const etajSimple = combined.match(/\betaj(?:ul)?\s*(\d{1,2}|parter|demisol|mansard[aă])\b/i);
    if (etajSlash) {
      floorInput = `${etajSlash[1]}/${etajSlash[2]}`;
    } else if (etajSimple) {
      floorInput = etajSimple[1];
    } else if (/\bparter\b/i.test(combined)) {
      floorInput = "Parter";
    } else if (/\bmansard[aă]\b/i.test(combined)) {
      floorInput = "Mansarda";
    } else if (/\bdemisol\b/i.test(combined)) {
      floorInput = "Demisol";
    }
  }
  const { floorLabel, inlineTotal } =
    etajOmitted || isCleared("etaj")
      ? { floorLabel: "", inlineTotal: "" }
      : cleanFloorLabel(floorInput);
  const etajeTotalOmitted = isNegativePropertyValue(input.etajeTotal);
  const etajeTotalStr =
    etajeTotalOmitted || isCleared("etajeTotal")
      ? ""
      : extractTotalFloors(input, combined, inlineTotal);

  const statieOmitted = isNegativePropertyValue(input.statie);
  const distantaStatieOmitted = statieOmitted || isNegativePropertyValue(input.distantaStatie);
  let statie = "";
  let distantaStatie = "";
  if (!statieOmitted) {
    const inlineStation = extractInlineDistanceFromValue(input.statie || "");
    const cleanTransitInput: TitleExtractionInput = {
      ...input,
      statie: inlineStation.text,
      distantaStatie: distantaStatieOmitted
        ? ""
        : cleanUserEnteredValue(input.distantaStatie) || inlineStation.distance,
    };
    const transit = extractTransitInfo(cleanTransitInput, combined);
    statie = transit.statie;
    distantaStatie = distantaStatieOmitted ? "" : transit.distantaStatie;
  }

  const parcOmitted = isNegativePropertyValue(input.numeParc);
  const distantaParcOmitted = parcOmitted || isNegativePropertyValue(input.distantaParc);
  let numeParc = "";
  let distantaParc = "";
  if (!parcOmitted) {
    const inlinePark = extractInlineDistanceFromValue(input.numeParc || "");
    const cleanParkInput: TitleExtractionInput = {
      ...input,
      numeParc: inlinePark.text,
      distantaParc: distantaParcOmitted
        ? ""
        : cleanUserEnteredValue(input.distantaParc) || inlinePark.distance,
    };
    const park = extractParkInfo(cleanParkInput, combined);
    numeParc = park.numeParc;
    distantaParc = distantaParcOmitted ? "" : park.distantaParc;
  }
  const distSiNumeParc =
    parcOmitted
      ? ""
      : distantaParc && numeParc
        ? `${distantaParc} ${numeParc}`
        : numeParc || distantaParc;

  const atractieOmitted = isNegativePropertyValue(input.numeAtractie);
  const distantaAtractieOmitted = atractieOmitted || isNegativePropertyValue(input.distantaAtractie);
  let numeAtractie = "";
  let distantaAtractie = "";
  if (!atractieOmitted) {
    const inlineAttraction = extractInlineDistanceFromValue(input.numeAtractie || "");
    const cleanAttrInput: TitleExtractionInput = {
      ...input,
      numeAtractie: inlineAttraction.text,
      distantaAtractie: distantaAtractieOmitted
        ? ""
        : cleanUserEnteredValue(input.distantaAtractie) || inlineAttraction.distance,
    };
    const attr = extractAttractionInfo(cleanAttrInput, combined);
    numeAtractie = attr.numeAtractie;
    distantaAtractie = distantaAtractieOmitted ? "" : attr.distantaAtractie;
  }
  const distSiNumeAtractie =
    atractieOmitted
      ? ""
      : distantaAtractie && numeAtractie
        ? `${distantaAtractie} ${numeAtractie}`
        : numeAtractie || distantaAtractie;

  const zonaOmitted = isNegativePropertyValue(input.zona);
  const rawZona = zonaOmitted ? "" : String(input.zona || "").trim();
  const zonaStr = !zonaOmitted && hasRealNeighborhoodArea(rawZona) ? sanitizeAdCopy(rawZona) : "";

  const mobNorm = stripDiacriticsLower(input.mobilat || "");
  let mobilareStr = "";
  let mobilareOmitted = false;
  if (
    isNegativePropertyValue(input.mobilat) ||
    (!mobNorm && /\bnemobilat[aă]?\b/.test(lower))
  ) {
    mobilareStr = "";
    mobilareOmitted = true;
  } else if (
    mobNorm.includes("partial") ||
    mobNorm.includes("semi") ||
    (!mobNorm && /\b(?:semimobilat|partial\s*mobilat)\b/.test(lower))
  ) {
    mobilareStr = "Semimobilat";
  } else if (mobNorm.includes("lux") || (!mobNorm && /\bmobilat\s*lux\b/.test(lower))) {
    mobilareStr = "Mobilat Lux";
  } else if (
    mobNorm.includes("complet") ||
    mobNorm.includes("mobilat") ||
    mobNorm.includes("modern") ||
    (!mobNorm && /\bmobilat\b/.test(lower))
  ) {
    mobilareStr = "Mobilat";
  }

  const utilNorm = stripDiacriticsLower(input.utilare || "");
  let utilareStr = "";
  let utilareOmitted = false;
  if (
    isNegativePropertyValue(input.utilare) ||
    (!utilNorm && /\bneutilat[aă]?\b/.test(lower))
  ) {
    utilareStr = "";
    utilareOmitted = true;
  } else if (
    utilNorm.includes("partial") ||
    utilNorm.includes("semi") ||
    (!utilNorm && /\bpartial\s*utilat\b/.test(lower))
  ) {
    utilareStr = "Partial utilat";
  } else if (
    utilNorm.includes("complet") ||
    utilNorm.includes("utilat") ||
    (!utilNorm && /\butilat[aă]?\b/.test(lower))
  ) {
    utilareStr = "Utilat";
  }

  let parcareStr = "";
  let parcareOmitted = false;
  if (isNegativePropertyValue(input.parcare)) {
    parcareStr = "";
    parcareOmitted = true;
  } else if (isCleared("parcare")) {
    parcareStr = "";
  } else if (typeof input.parcare === "string" && cleanUserEnteredValue(input.parcare)) {
    parcareStr = sanitizeAdCopy(input.parcare);
  } else if (
    !String(input.parcare ?? "").trim() &&
    /\b(?:fara\s+(?:loc(?:uri)?\s*(?:de\s*)?)?parcare|nu\s+are\s+parcare)\b/i.test(lower)
  ) {
    parcareStr = "";
    parcareOmitted = true;
  } else if (
    input.parcare === true ||
    /\b(?:loc\s*de\s*parcare|parcare\s*(?:inclusa|subterana|supraterana|proprie|rezervata|acoperita)?|garaj)\b/i.test(
      lower
    )
  ) {
    parcareStr = /\bgaraj\b/i.test(lower) ? "Garaj" : "Parcare";
  }

  let petStr = "";
  let petOmitted = false;
  if (isNegativePropertyValue(input.petFriendly)) {
    petStr = "";
    petOmitted = true;
  } else if (isCleared("petFriendly")) {
    petStr = "";
  } else if (typeof input.petFriendly === "string" && cleanUserEnteredValue(input.petFriendly)) {
    petStr = sanitizeAdCopy(input.petFriendly);
  } else if (
    input.petFriendly === true ||
    /\b(?:pet\s*friendly|accept[aă]?\s*animale|cu\s*animale|animale\s*de\s*companie\s*acceptate)\b/i.test(
      lower
    )
  ) {
    petStr = "Pet Friendly";
  } else if (
    /\b(?:fara\s*animale|nu\s*accept[aă]?\s*animale|nu\s*se\s*accepta\s*animale)\b/i.test(lower)
  ) {
    petStr = "";
    petOmitted = true;
  }

  const p1Omitted = isNegativePropertyValue(rule.customValues?.personalizat1);
  const p2Omitted = isNegativePropertyValue(rule.customValues?.personalizat2);
  const p3Omitted = isNegativePropertyValue(rule.customValues?.personalizat3);
  const p1 = p1Omitted ? "" : sanitizeAdCopy(rule.customValues?.personalizat1 || "");
  const p2 = p2Omitted ? "" : sanitizeAdCopy(rule.customValues?.personalizat2 || "");
  const p3 = p3Omitted ? "" : sanitizeAdCopy(rule.customValues?.personalizat3 || "");
  const propId = String(input.propertyId || "").trim();

  const map: Record<string, ResolvedTagEntry> = {
    "tip tranzactie": {
      value: tipTranzactie,
      categoryId: "tranzactie",
      tagId: "tip_tranzactie",
      missingLabel: "tip tranzactie",
    },
    "tip proprietate": {
      value: tipProprietate,
      categoryId: "general",
      tagId: "tip",
      missingLabel: "tip",
    },
    tip: { value: tipProprietate, categoryId: "general", tagId: "tip", missingLabel: "tip" },
    camere: {
      value: camereStr,
      categoryId: "general",
      tagId: "camere",
      missingLabel: "camere",
      omitted: camereOmitted,
    },
    "suprafata utila": {
      value: suprafataUtilaStr,
      categoryId: "general",
      tagId: "utila",
      missingLabel: "utila",
      omitted: utilaOmitted,
    },
    utila: {
      value: suprafataUtilaStr,
      categoryId: "general",
      tagId: "utila",
      missingLabel: "utila",
      omitted: utilaOmitted,
    },
    "suprafata construita": {
      value: suprafataConstruitaStr,
      categoryId: "general",
      tagId: "construita",
      missingLabel: "construita",
      omitted: construitaOmitted,
    },
    construita: {
      value: suprafataConstruitaStr,
      categoryId: "general",
      tagId: "construita",
      missingLabel: "construita",
      omitted: construitaOmitted,
    },
    etaj: {
      value: floorLabel,
      categoryId: "general",
      tagId: "etaj",
      missingLabel: "etaj",
      omitted: etajOmitted,
    },
    "etaje in total": {
      value: etajeTotalStr,
      categoryId: "general",
      tagId: "etaje_total",
      missingLabel: "etaje in total",
      omitted: etajeTotalOmitted,
    },
    zona: {
      value: zonaStr,
      categoryId: "general",
      tagId: "zona",
      missingLabel: "zona",
      omitted: zonaOmitted,
    },
    cartier: {
      value: zonaStr,
      categoryId: "general",
      tagId: "zona",
      missingLabel: "zona",
      omitted: zonaOmitted,
    },
    statie: {
      value: statie,
      categoryId: "transport",
      tagId: "statie",
      missingLabel: "statie",
      omitted: statieOmitted,
    },
    "distanta statie": {
      value: distantaStatie,
      categoryId: "transport",
      tagId: "distanta_statie",
      missingLabel: "distanta statie",
      omitted: distantaStatieOmitted,
    },
    "nume parc": {
      value: numeParc,
      categoryId: "relaxare",
      tagId: "nume_parc",
      missingLabel: "nume parc",
      omitted: parcOmitted,
    },
    "distanta si nume parc": {
      value: distSiNumeParc,
      categoryId: "relaxare",
      tagId: "distanta_si_nume_parc",
      missingLabel: "nume parc",
      omitted: parcOmitted,
    },
    "distanta parc": {
      value: distantaParc,
      categoryId: "relaxare",
      tagId: "distanta_parc",
      missingLabel: "distanta parc",
      omitted: distantaParcOmitted,
    },
    "nume atractie": {
      value: numeAtractie,
      categoryId: "atractie",
      tagId: "nume_atractie",
      missingLabel: "nume atractie",
      omitted: atractieOmitted,
    },
    "nume atrctie": {
      value: numeAtractie,
      categoryId: "atractie",
      tagId: "nume_atractie",
      missingLabel: "nume atractie",
      omitted: atractieOmitted,
    },
    "distanta si nume atractie": {
      value: distSiNumeAtractie,
      categoryId: "atractie",
      tagId: "distanta_si_nume_atractie",
      missingLabel: "nume atractie",
      omitted: atractieOmitted,
    },
    "distanta atractie": {
      value: distantaAtractie,
      categoryId: "atractie",
      tagId: "distanta_atractie",
      missingLabel: "distanta atractie",
      omitted: distantaAtractieOmitted,
    },
    mobilare: {
      value: mobilareStr,
      categoryId: "mobilare",
      tagId: "mobilare",
      missingLabel: "mobilare",
      omitted: mobilareOmitted,
    },
    moblare: {
      value: mobilareStr,
      categoryId: "mobilare",
      tagId: "mobilare",
      missingLabel: "mobilare",
      omitted: mobilareOmitted,
    },
    utilare: {
      value: utilareStr,
      categoryId: "utilare",
      tagId: "utilare",
      missingLabel: "utilare",
      omitted: utilareOmitted,
    },
    parcare: {
      value: parcareStr,
      categoryId: "parcare",
      tagId: "parcare",
      missingLabel: "parcare",
      omitted: parcareOmitted,
    },
    pet: {
      value: petStr,
      categoryId: "animal_companie",
      tagId: "situatie_pet",
      missingLabel: "animal companie",
      omitted: petOmitted,
    },
    "animal companie": {
      value: petStr,
      categoryId: "animal_companie",
      tagId: "situatie_pet",
      missingLabel: "animal companie",
      omitted: petOmitted,
    },
    "situatie animal de companie": {
      value: petStr,
      categoryId: "animal_companie",
      tagId: "situatie_pet",
      missingLabel: "animal companie",
      omitted: petOmitted,
    },
    "personalizat 1": {
      value: p1,
      categoryId: "personalizat_1",
      tagId: "personalizat_1",
      missingLabel: "personalizat 1",
      omitted: p1Omitted,
    },
    "personalizat 2": {
      value: p2,
      categoryId: "personalizat_2",
      tagId: "personalizat_2",
      missingLabel: "personalizat 2",
      omitted: p2Omitted,
    },
    "personalizat 3": {
      value: p3,
      categoryId: "personalizat_3",
      tagId: "personalizat_3",
      missingLabel: "personalizat 3",
      omitted: p3Omitted,
    },
    id: { value: propId, categoryId: "identificare", tagId: "id", missingLabel: "id" },
  };

  return map;
}

const FILLER_TOKENS = new Set([" ", "|", "/", "\\", ","]);

function tokenizePattern(
  pattern: string,
  tagValues: Record<string, ResolvedTagEntry>
): ParsedSegment[] {
  const segments: ParsedSegment[] = [];
  const regex = /\[([^\]]+)\]/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(pattern)) !== null) {
    if (match.index > lastIndex) {
      const literal = pattern.slice(lastIndex, match.index);
      if (literal) {
        segments.push({
          kind: literal.trim() === "" ? "filler" : "text",
          raw: literal,
          tokenKey: "",
          value: literal,
        });
      }
    }

    const inner = match[1];
    const innerNorm = stripDiacriticsLower(inner);

    if (FILLER_TOKENS.has(inner)) {
      segments.push({
        kind: "filler",
        raw: match[0],
        tokenKey: inner,
        categoryId: "fillers",
        value: inner,
      });
    } else if (tagValues[innerNorm]) {
      const resolved = tagValues[innerNorm];
      if (resolved.omitted) {
        segments.push({
          kind: "dynamic",
          raw: match[0],
          tokenKey: innerNorm,
          categoryId: resolved.categoryId,
          tagId: resolved.tagId,
          value: "",
          dropped: true,
        });
      } else {
        const realValue = resolved.value.trim();
        segments.push({
          kind: "dynamic",
          raw: match[0],
          tokenKey: innerNorm,
          categoryId: resolved.categoryId,
          tagId: resolved.tagId,
          // If real data is missing, render explicit `<nume tag>` placeholder
          value: realValue.length > 0 ? realValue : `<${resolved.missingLabel}>`,
        });
      }
    } else {
      // Connector token like [De], [la], [si], [din], [cu]
      segments.push({
        kind: "connector",
        raw: match[0],
        tokenKey: innerNorm,
        value: inner,
      });
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < pattern.length) {
    const tail = pattern.slice(lastIndex);
    if (tail) {
      segments.push({
        kind: tail.trim() === "" ? "filler" : "text",
        raw: tail,
        tokenKey: "",
        value: tail,
      });
    }
  }

  return segments;
}

function renderSegments(segments: ParsedSegment[]): string {
  const active = segments.map((seg) => {
    if (seg.kind === "dynamic") return !seg.dropped && seg.value.trim().length > 0;
    return !seg.dropped;
  });

  // Resolve connector tokens ([De], [la], [si], etc.) based on active neighbors
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg.kind !== "connector") continue;

    let hasLeftDynamic = false;
    for (let l = i - 1; l >= 0; l--) {
      if (segments[l].value === "|" || segments[l].value === ",") break;
      if (segments[l].kind === "dynamic") {
        hasLeftDynamic = active[l];
        break;
      }
    }
    let hasRightDynamic = false;
    for (let r = i + 1; r < segments.length; r++) {
      if (segments[r].value === "|" || segments[r].value === ",") break;
      if (segments[r].kind === "dynamic") {
        hasRightDynamic = active[r];
        break;
      }
    }

    const tok = seg.tokenKey;
    if (tok === "de" || tok === "la" || tok === "in" || tok === "cu") {
      active[i] = hasRightDynamic;
    } else if (tok === "si" || tok === "sau" || tok === "din") {
      active[i] = hasLeftDynamic && hasRightDynamic;
    } else {
      active[i] = hasLeftDynamic || hasRightDynamic;
    }
  }

  const kept = segments.filter((_, idx) => active[idx]);

  const cleaned: ParsedSegment[] = [];
  for (let i = 0; i < kept.length; i++) {
    const seg = kept[i];
    const isMajorSep = seg.value === "|" || seg.value === ",";
    const isTightSep = seg.value === "/" || seg.value === "\\";

    if (isTightSep) {
      let prevNonSpace: ParsedSegment | undefined;
      for (let k = cleaned.length - 1; k >= 0; k--) {
        if (cleaned[k].value.trim() !== "") {
          prevNonSpace = cleaned[k];
          break;
        }
      }
      let nextNonSpace: ParsedSegment | undefined;
      for (let k = i + 1; k < kept.length; k++) {
        if (kept[k].value.trim() !== "") {
          nextNonSpace = kept[k];
          break;
        }
      }
      if (!prevNonSpace || prevNonSpace.kind !== "dynamic" || !nextNonSpace || nextNonSpace.kind !== "dynamic") {
        continue;
      }
    }

    if (isMajorSep) {
      let lastMeaningful: ParsedSegment | undefined;
      for (let k = cleaned.length - 1; k >= 0; k--) {
        if (cleaned[k].value.trim() !== "") {
          lastMeaningful = cleaned[k];
          break;
        }
      }
      if (!lastMeaningful || lastMeaningful.value === "|" || lastMeaningful.value === ",") {
        continue;
      }
    }

    cleaned.push(seg);
  }

  while (cleaned.length > 0) {
    const tail = cleaned[cleaned.length - 1];
    if (
      tail.value.trim() === "" ||
      tail.value === "|" ||
      tail.value === "," ||
      tail.value === "/" ||
      tail.value === "\\"
    ) {
      cleaned.pop();
    } else {
      break;
    }
  }

  let output = cleaned.map((s) => s.value).join("");
  output = output
    .replace(/\s*\|\s*/g, " | ")
    .replace(/\s*\/\s*/g, "/")
    .replace(/\s*,\s*/g, ", ")
    .replace(/(?:\s*\|\s*){2,}/g, " | ")
    .replace(/^\s*[|,/\\]+\s*/, "")
    .replace(/\s*[|,/\\]+\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  return output;
}

export function hasMissingTitleTagPlaceholder(title: string | undefined | null): boolean {
  if (!title) return false;
  return /<[a-z0-9ăâîșț\s]+>/i.test(title);
}

function countTitlePlaceholders(text: string | undefined | null): number {
  if (!text) return 0;
  const matches = text.match(/<[a-z0-9ăâîșț\s]+>/gi);
  return matches ? matches.length : 0;
}

function pickNonEmptyValue(...values: unknown[]): string {
  for (const val of values) {
    if (val === undefined || val === null) continue;
    if (Array.isArray(val)) {
      const joined = val
        .map((v) => String(v ?? "").trim())
        .filter((s) => {
          const norm = stripDiacriticsLower(s);
          return Boolean(norm) && norm !== "-" && norm !== "nespecificat" && norm !== "n/a";
        })
        .join(", ");
      if (joined) return joined;
      continue;
    }
    const str = String(val).trim();
    const norm = stripDiacriticsLower(str);
    if (norm && norm !== "-" && norm !== "nespecificat" && norm !== "n/a") {
      return str;
    }
  }
  return "";
}

export interface ExtractTitleInputOptions {
  /**
   * When true, structured CRM/form fields take strict precedence over cached `automationSource`
   * so explicitly updated or cleared values are never overshadowed by stale import snapshots.
   */
  preferStructuredFields?: boolean;
}

export function extractTitleInputFromLead(
  lead: any,
  overrides?: Partial<TitleExtractionInput>,
  options?: ExtractTitleInputOptions
): TitleExtractionInput {
  const extracted = (lead?.extractedData || {}) as any;
  const crmData = extracted?.crmData || {};
  const specs = crmData?.caracteristici || {};
  const utilitati = crmData?.utilitati || {};
  const dotari = crmData?.dotari || utilitati?.dotari || {};
  const pres = extracted?.presentationSections || {};
  const presCfg = pres?.configuratie || {};
  const cf = lead?.criteriiFormular || crmData?.criteriiFormular || {};
  const savedSource = extracted?.automationSource || {};
  const allowSavedFallback = !options?.preferStructuredFields;

  const transactionType = pickNonEmptyValue(
    overrides?.transactionType,
    lead?.transactionType,
    crmData?.detaliiGenerale?.tranzactie,
    savedSource?.transactionType
  );

  const categoria = pickNonEmptyValue(
    overrides?.categoria,
    lead?.categoria,
    lead?.buildingType,
    cf?.buildingType,
    crmData?.detaliiGenerale?.categoria,
    crmData?.detaliiGenerale?.categorie,
    lead?.category,
    presCfg?.["Categorie"],
    allowSavedFallback ? savedSource?.categoria : ""
  );

  const camere = pickNonEmptyValue(
    overrides?.camere,
    lead?.rooms,
    specs?.detalii?.camere,
    specs?.alteDetalii?.nrCamere,
    presCfg?.["Număr camere"],
    presCfg?.["Camere"],
    Array.isArray(lead?.selectedRooms) ? lead.selectedRooms[0] : "",
    Array.isArray(cf?.selectedRooms) ? cf.selectedRooms[0] : "",
    allowSavedFallback ? savedSource?.camere : ""
  );

  const suprafataUtila = pickNonEmptyValue(
    overrides?.suprafataUtila,
    cf?.suprafataUtila,
    lead?.suprafataUtila,
    specs?.suprafete?.utila,
    lead?.usefulArea ? String(lead.usefulArea) : "",
    lead?.suprafataUtilaMin,
    cf?.suprafataUtilaMin,
    presCfg?.["Suprafață utilă"],
    allowSavedFallback ? savedSource?.suprafataUtila : ""
  );

  const suprafataConstruita = pickNonEmptyValue(
    overrides?.suprafataConstruita,
    cf?.suprafataConstruita,
    lead?.suprafataConstruita,
    specs?.suprafete?.construita,
    lead?.suprafataConstruitaMin,
    cf?.suprafataConstruitaMin,
    presCfg?.["Suprafață construită"],
    allowSavedFallback ? savedSource?.suprafataConstruita : ""
  );

  const etaj = pickNonEmptyValue(
    overrides?.etaj,
    lead?.floor,
    specs?.detalii?.etaj,
    specs?.alteDetalii?.etaj,
    presCfg?.["Etaj"],
    presCfg?.["Etaj apartament"],
    Array.isArray(lead?.selectedFloors) ? lead.selectedFloors[0] : "",
    Array.isArray(cf?.selectedFloors) ? cf.selectedFloors[0] : "",
    allowSavedFallback ? savedSource?.etaj : ""
  );

  const etajeTotal = pickNonEmptyValue(
    overrides?.etajeTotal,
    lead?.totalFloors,
    cf?.totalFloors,
    specs?.detalii?.totalEtaje,
    specs?.alteDetalii?.nrEtaje,
    presCfg?.["Etaje total bloc"],
    presCfg?.["Etaje bloc"],
    specs?.alteDetalii?.niveluriConstructie,
    allowSavedFallback ? savedSource?.etajeTotal : ""
  );

  const rawZoneVal =
    cf?.zona ||
    lead?.zona ||
    (Array.isArray(lead?.zoneList) && lead.zoneList.length > 0 ? lead.zoneList[0] : "") ||
    (Array.isArray(cf?.zoneList) && cf.zoneList.length > 0 ? cf.zoneList[0] : "") ||
    (Array.isArray(crmData?.detaliiGenerale?.localizare?.zona)
      ? crmData.detaliiGenerale.localizare.zona[0]
      : crmData?.detaliiGenerale?.localizare?.zona) ||
    presCfg?.["Zonă"] ||
    lead?.zone ||
    (allowSavedFallback ? savedSource?.zona : "") ||
    "";
  const zona = pickNonEmptyValue(overrides?.zona, rawZoneVal);

  const oras = pickNonEmptyValue(
    overrides?.oras,
    cf?.propertyCity,
    crmData?.detaliiGenerale?.localizare?.oras,
    presCfg?.["Oraș"],
    savedSource?.oras,
    "București"
  );

  const presMetrou = cleanUserEnteredValue(pres?.transport?.["Metrou"]);
  const cfMetrou = cleanUserEnteredValue(
    Array.isArray(cf?.transportMetrou)
      ? cf.transportMetrou.join(", ")
      : typeof cf?.transportMetrou === "string"
        ? cf.transportMetrou
        : ""
  );
  const statie = pickNonEmptyValue(
    overrides?.statie,
    presMetrou,
    cfMetrou,
    allowSavedFallback ? cleanUserEnteredValue(savedSource?.statie) : ""
  );
  const distantaStatie = pickNonEmptyValue(
    overrides?.distantaStatie,
    cleanUserEnteredValue(savedSource?.distantaStatie)
  );

  const presRelaxare = cleanUserEnteredValue(pres?.imprejurimi?.["Relaxare"]);
  const cfRelaxare = cleanUserEnteredValue(cf?.imprejurimiRelaxare);
  const numeParc = pickNonEmptyValue(
    overrides?.numeParc,
    presRelaxare,
    cfRelaxare,
    allowSavedFallback ? cleanUserEnteredValue(savedSource?.numeParc) : ""
  );
  const distantaParc = pickNonEmptyValue(
    overrides?.distantaParc,
    cleanUserEnteredValue(savedSource?.distantaParc)
  );

  const presObiective = cleanUserEnteredValue(pres?.imprejurimi?.["Obiective"]);
  const cfObiective = cleanUserEnteredValue(cf?.imprejurimiObiective);
  const numeAtractie = pickNonEmptyValue(
    overrides?.numeAtractie,
    presObiective,
    cfObiective,
    allowSavedFallback ? cleanUserEnteredValue(savedSource?.numeAtractie) : ""
  );
  const distantaAtractie = pickNonEmptyValue(
    overrides?.distantaAtractie,
    cleanUserEnteredValue(savedSource?.distantaAtractie)
  );

  const mobilat = pickNonEmptyValue(
    overrides?.mobilat,
    lead?.mobilare,
    cf?.mobilare,
    presCfg?.["Mobilare"],
    Array.isArray(dotari?.mobilat) ? dotari.mobilat[0] : dotari?.mobilat,
    allowSavedFallback ? savedSource?.mobilat : ""
  );

  const utilare = pickNonEmptyValue(
    overrides?.utilare,
    lead?.utilare,
    cf?.utilare,
    presCfg?.["Utilare"],
    dotari?.utilare,
    allowSavedFallback ? savedSource?.utilare : ""
  );

  const presParcare = cleanUserEnteredValue(pres?.parcare?.["Parcare"]);
  const parcare =
    overrides?.parcare !== undefined
      ? overrides.parcare
      : pickNonEmptyValue(
          cleanUserEnteredValue(lead?.tipParcare),
          cleanUserEnteredValue(cf?.tipParcare),
          cleanUserEnteredValue(lead?.parcare),
          cleanUserEnteredValue(presCfg?.["Tip parcare"]),
          cleanUserEnteredValue(dotari?.tipParcare),
          cleanUserEnteredValue(dotari?.parcare),
          presParcare,
          allowSavedFallback ? cleanUserEnteredValue(savedSource?.parcare) : ""
        );

  const petFriendly =
    overrides?.petFriendly !== undefined
      ? overrides.petFriendly
      : pickNonEmptyValue(
          lead?.animal,
          lead?.animaleList,
          cf?.animal,
          allowSavedFallback ? savedSource?.petFriendly : ""
        );

  const propertyId = pickNonEmptyValue(
    overrides?.propertyId,
    lead?.propertyId,
    crmData?.detaliiGenerale?.idProprietate,
    savedSource?.propertyId
  );

  const rawTitle = pickNonEmptyValue(
    overrides?.rawTitle,
    extracted?.crawledOriginalTitle,
    extracted?.olxMeta?.originalTitle,
    savedSource?.rawTitle
  );

  const rawText = pickNonEmptyValue(
    overrides?.rawText,
    extracted?.crawledOriginalDescription,
    extracted?.originalDescription,
    savedSource?.rawText,
    lead?.notes
  );

  return {
    transactionType,
    categoria,
    camere,
    suprafataUtila,
    suprafataConstruita,
    etaj,
    etajeTotal,
    zona,
    oras,
    statie,
    distantaStatie,
    numeParc,
    distantaParc,
    numeAtractie,
    distantaAtractie,
    mobilat,
    utilare,
    parcare,
    petFriendly,
    propertyId,
    rawTitle,
    rawText,
  };
}

export function buildTitleFromAutomationRule(
  rawRule: TitleAutomationRule | null | undefined,
  input: TitleExtractionInput,
  clearedFields?: Set<string>
): string {
  const rule = normalizeTitleAutomationRule(rawRule);
  const isRent = stripDiacriticsLower(input.transactionType || "").includes("inchir");
  const pattern = (isRent ? rule.rentPattern : rule.salePattern).trim();
  if (!pattern) return "";

  const tagValues = buildResolvedTagValues(rule, input, clearedFields);
  const segments = tokenizePattern(pattern, tagValues);

  // Every inserted tag in the pattern is rendered (real data or `<nume tag>` when missing).
  const rendered = renderSegments(segments);
  if (!rendered) return "";

  return sanitizeAdCopy(rendered);
}

interface PropertyDescriptionSpecs {
  etajLabel: string;
  etajNum: string;
  etajeTotal: string;
  suprafataUtilaNum: string;
  suprafataConstruitaNum: string;
  camereNum: string;
  baiNum: string;
  compartimentare: string;
  anConstructie: string;
  zona: string;
  price: string;
  avans: string;
  garantie: string;
  comision: string;
  disponibilitate: string;
  propertyId: string;
  mobilare: string;
  utilare: string;
  parcare: string;
  statie: string;
  numeParc: string;
  numeAtractie: string;
  petFriendly: string;
}

function extractDescriptionSpecs(
  lead: any,
  tagMap: Record<string, ResolvedTagEntry>
): PropertyDescriptionSpecs {
  const extracted = (lead?.extractedData || {}) as any;
  const crmData = extracted?.crmData || {};
  const specs = crmData?.caracteristici || {};
  const pres = extracted?.presentationSections || {};
  const presCfg = pres?.configuratie || {};
  const presPret = pres?.pret_conditii || {};
  const presTranz = pres?.tranzactie || {};
  const presActe = pres?.acte || {};
  const pretDetalii = crmData?.pret?.detalii || {};
  const cf = lead?.criteriiFormular || crmData?.criteriiFormular || {};

  const etajLabel = (tagMap.etaj?.value || "").trim();
  const etajNumMatch = etajLabel.match(/^etaj\s+(\d+)$/i);
  const etajNum = etajNumMatch ? etajNumMatch[1] : "";
  const etajeTotal = (tagMap["etaje in total"]?.value || "").trim();

  const utilaVal = (tagMap["suprafata utila"]?.value || "").trim();
  const suprafataUtilaNum = utilaVal.replace(/[^\d.,]/g, "");

  const constrVal = (tagMap["suprafata construita"]?.value || "").trim();
  const suprafataConstruitaNum = constrVal.replace(/[^\d.,]/g, "");

  const camereVal = (tagMap.camere?.value || "").trim();
  const camereNum = camereVal.replace(/\D/g, "");

  const baiRaw = pickNonEmptyValue(
    lead?.baths,
    specs?.detalii?.bai,
    specs?.alteDetalii?.nrBai,
    presCfg?.["Număr băi"],
    presCfg?.["Băi"],
    Array.isArray(lead?.selectedBaths) ? lead.selectedBaths[0] : "",
    Array.isArray(cf?.selectedBaths) ? cf.selectedBaths[0] : ""
  );
  const baiNum = baiRaw.replace(/\D/g, "");

  const compartimentare = pickNonEmptyValue(
    lead?.compartimentare,
    cf?.compartimentare,
    specs?.detalii?.compartimentare,
    presCfg?.["Compartimentare"]
  );

  const anConstructie = pickNonEmptyValue(
    cf?.anulConstructiei,
    lead?.anulConstructiei,
    lead?.constructionYear,
    lead?.anConstructieMin,
    cf?.anConstructieMin,
    specs?.alteDetalii?.anConstructie,
    specs?.detalii?.anConstructie,
    presCfg?.["Anul construcției"],
    presCfg?.["An construcție"]
  );

  const zona = (tagMap.zona?.value || "").trim();
  const price = pickNonEmptyValue(
    presPret?.["Preț"],
    presTranz?.["Preț"],
    lead?.price,
    pretDetalii?.pret
  );
  const avans = pickNonEmptyValue(
    presPret?.["Avans"],
    presActe?.["Avans"],
    pretDetalii?.avans,
    cf?.avans
  );
  const garantie = pickNonEmptyValue(
    presPret?.["Garanție"],
    presActe?.["Garanție"],
    pretDetalii?.garantie,
    cf?.garantie
  );
  const comision = pickNonEmptyValue(
    presPret?.["Comision"],
    presTranz?.["Comision"],
    pretDetalii?.comision,
    pretDetalii?.comisionCumparator,
    pretDetalii?.comisionChirias,
    cf?.comision
  );
  const disponibilitate = formatAvailabilityDisplayDate(
    pickNonEmptyValue(
      presPret?.["Disponibilitate"],
      presActe?.["Disponibilitate"],
      pretDetalii?.disponibilitate,
      cf?.disponibilitate
    )
  );

  return {
    etajLabel,
    etajNum,
    etajeTotal,
    suprafataUtilaNum,
    suprafataConstruitaNum,
    camereNum,
    baiNum,
    compartimentare,
    anConstructie,
    zona,
    price,
    avans,
    garantie,
    comision,
    disponibilitate,
    propertyId: (tagMap.id?.value || "").trim(),
    mobilare: (tagMap.mobilare?.value || "").trim(),
    utilare: (tagMap.utilare?.value || "").trim(),
    parcare: (tagMap.parcare?.value || "").trim(),
    statie: (tagMap.statie?.value || "").trim(),
    numeParc: (tagMap["nume parc"]?.value || "").trim(),
    numeAtractie: (tagMap["nume atractie"]?.value || "").trim(),
    petFriendly: (tagMap.pet?.value || "").trim(),
  };
}

/**
 * Builds a regex that matches `<label>` or `[label]` case-insensitively and diacritic-insensitively.
 */
function buildPlaceholderRegex(label: string): RegExp {
  const norm = stripDiacriticsLower(label);
  const diacriticMap: Record<string, string> = {
    a: "[aăâ]",
    i: "[iî]",
    s: "[sșş]",
    t: "[tțţ]",
  };
  const pattern = norm
    .split("")
    .map((ch) => {
      if (diacriticMap[ch]) return diacriticMap[ch];
      if (/\s/.test(ch)) return "\\s+";
      return escapeRegExp(ch);
    })
    .join("");
  return new RegExp(`(?:<|\\[)\\s*${pattern}\\s*(?:>|\\])`, "gi");
}

const OMITTED_TAG_TITLE_PATTERNS: Record<string, RegExp[]> = {
  parcare: [
    /\b(?:cu\s+)?(?:loc(?:uri)?\s+de\s+)?parcare(?:\s+(?:inclus[aă]|subteran[aă]|suprateran[aă]|proprie|rezervat[aă]|acoperit[aă]|exterioar[aă]|privat[aă]|la\s+subsol|in\s+curte|public[aă]))?\b/gi,
    /\b(?:cu\s+)?garaj(?:\s+inclus)?\b/gi,
    /\bf[aă]r[aă]\s+(?:loc(?:uri)?\s+de\s+)?parcare\b/gi,
  ],
  mobilare: [
    /\b(?:complet\s+|par[tț]ial\s+)?(?:semi\s*)?mobilat[aă]?(?:\s+lux|\s+modern|\s+complet|\s+par[tț]ial)?\b/gi,
    /\bnemobilat[aă]?\b/gi,
  ],
  utilare: [
    /\b(?:complet\s+|par[tț]ial\s+)?utilat[aă]?(?:\s+complet|\s+par[tț]ial)?\b/gi,
    /\bneutilat[aă]?\b/gi,
  ],
  pet: [
    /\bpet\s*friendly\b/gi,
    /\bf[aă]r[aă]\s+animale(?:\s+de\s+companie)?\b/gi,
    /\baccept[aă]\s+animale(?:\s+de\s+companie)?\b/gi,
  ],
};

function cleanupTitleAfterTagRemoval(title: string): string {
  let out = title;
  // Iteratively strip dangling connectors adjacent to separators or title boundaries
  for (let pass = 0; pass < 3; pass++) {
    const next = out
      .replace(/\s*\|\s*/g, " | ")
      .replace(/(?:^|\|\s*|,\s*)(?:si|și|sau|cu|la|de|din|in|în)(?=\s*(?:\||,|$))/gi, (m) => {
        if (m.startsWith("|")) return "|";
        if (m.startsWith(",")) return ",";
        return "";
      })
      .replace(/(^|\|\s*|,\s*)(?:si|și|sau)\s+/gi, "$1")
      .replace(/\s+(?:si|și|sau|cu|la|de|din|in|în)\s*(?=\||,|$)/gi, " ")
      .replace(/(?:^|\|\s*|,\s*)\/\s*/g, (m) => (m.startsWith("|") ? "| " : m.startsWith(",") ? ", " : ""))
      .replace(/\s*\/(?=\s*(?:\||,|$))/g, "")
      .replace(/(?:\s*\|\s*){2,}/g, " | ")
      .replace(/(?:\s*,\s*){2,}/g, ", ")
      .replace(/\s*,\s*\|\s*/g, " | ")
      .replace(/\s*\|\s*,\s*/g, " | ")
      .replace(/^\s*[|,/\\\-–—]+\s*/, "")
      .replace(/\s*[|,/\\\-–—]+\s*$/, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (next === out) break;
    out = next;
  }
  return out;
}

function replacePlaceholdersAndChangedTagValuesInTitle(
  currentTitle: string,
  prevTagMap: Record<string, ResolvedTagEntry>,
  nextTagMap: Record<string, ResolvedTagEntry>
): string {
  let updated = currentTitle;
  let hadOmission = false;
  // Two-pass sentinel substitution prevents cascading overwrites
  // (e.g., utila 65mp -> 78mp followed by auto-derived construita 78mp -> 94mp).
  const sentinels: Array<{ token: string; value: string }> = [];
  const makeSentinel = (value: string): string => {
    const token = `__SYNC_TITLE_TOK_${sentinels.length}__`;
    sentinels.push({ token, value });
    return token;
  };

  // 1. Replace any explicit `<tag>` or `[tag]` placeholders for all tags that now have real values or are omitted
  const seenKeys = new Set<string>();
  for (const [tokenKey, entry] of Object.entries(nextTagMap)) {
    const val = (entry.value || "").trim();
    if (!val && !entry.omitted) continue;
    const labelsToTry = [tokenKey, entry.missingLabel];
    for (const lbl of labelsToTry) {
      const normLbl = stripDiacriticsLower(lbl);
      if (!normLbl || seenKeys.has(normLbl)) continue;
      seenKeys.add(normLbl);
      const re = buildPlaceholderRegex(lbl);
      if (re.test(updated)) {
        if (entry.omitted) {
          updated = updated.replace(re, "");
          hadOmission = true;
        } else {
          updated = updated.replace(re, () => makeSentinel(val));
        }
      }
    }
  }

  // 2. Replace previously rendered tag values when a tag's value changed or became omitted
  const prevFloor = (prevTagMap.etaj?.value || "").trim();
  const nextFloor = (nextTagMap.etaj?.value || "").trim();
  const nextFloorOmitted = Boolean(nextTagMap.etaj?.omitted);
  const prevTotal = (prevTagMap["etaje in total"]?.value || "").trim();
  const nextTotal = (nextTagMap["etaje in total"]?.value || "").trim();
  const nextTotalOmitted = Boolean(nextTagMap["etaje in total"]?.omitted);

  // Handle combined floor/total pair first (e.g. `Etaj 2/8` -> `Etaj 4/10` or `Etaj 2/<etaje in total>` -> `Etaj 4/10`)
  if (
    (prevFloor !== nextFloor || prevTotal !== nextTotal || nextFloorOmitted || nextTotalOmitted) &&
    (prevFloor || prevTotal)
  ) {
    if (prevFloor && prevTotal) {
      const pairRe = new RegExp(
        `${escapeRegExp(prevFloor)}\\s*\\/\\s*${escapeRegExp(prevTotal)}\\b`,
        "gi"
      );
      if (pairRe.test(updated)) {
        if (nextFloorOmitted && nextTotalOmitted) {
          updated = updated.replace(pairRe, "");
          hadOmission = true;
        } else if (nextFloorOmitted) {
          updated = updated.replace(pairRe, () => makeSentinel(nextTotal || ""));
          hadOmission = true;
        } else if (nextTotalOmitted) {
          updated = updated.replace(pairRe, () => makeSentinel(nextFloor || "<etaj>"));
          hadOmission = true;
        } else {
          const replacement = `${nextFloor || "<etaj>"}/${nextTotal || "<etaje in total>"}`;
          updated = updated.replace(pairRe, () => makeSentinel(replacement));
        }
      }
    }
    if (prevFloor && (prevFloor !== nextFloor || nextFloorOmitted)) {
      const floorRe = new RegExp(`(?<![a-z0-9ăâîșț])${escapeRegExp(prevFloor)}(?![a-z0-9ăâîșț])`, "gi");
      if (floorRe.test(updated)) {
        if (nextFloorOmitted) {
          updated = updated.replace(floorRe, "");
          hadOmission = true;
        } else {
          updated = updated.replace(floorRe, () => makeSentinel(nextFloor || "<etaj>"));
        }
      }
    }
    if (prevTotal && (prevTotal !== nextTotal || nextTotalOmitted) && nextFloor) {
      const slashTotalRe = new RegExp(
        `(${escapeRegExp(nextFloor)}\\s*\\/\\s*)${escapeRegExp(prevTotal)}\\b`,
        "gi"
      );
      if (slashTotalRe.test(updated)) {
        if (nextTotalOmitted) {
          updated = updated.replace(slashTotalRe, () => makeSentinel(nextFloor));
          hadOmission = true;
        } else {
          updated = updated.replace(slashTotalRe, (_m, prefix: string) =>
            makeSentinel(`${prefix}${nextTotal || "<etaje in total>"}`)
          );
        }
      }
    }
  }

  // Other non-numeric-collision tags (safe to replace by exact token value or strip when omitted)
  const replaceableTagKeys = [
    "suprafata utila",
    "suprafata construita",
    "camere",
    "tip proprietate",
    "tip tranzactie",
    "zona",
    "statie",
    "distanta statie",
    "nume parc",
    "distanta parc",
    "nume atractie",
    "distanta atractie",
    "mobilare",
    "utilare",
    "parcare",
    "pet",
    "id",
  ];
  for (const key of replaceableTagKeys) {
    const prevVal = (prevTagMap[key]?.value || "").trim();
    const nextEntry = nextTagMap[key];
    const nextVal = (nextEntry?.value || "").trim();
    const isOmitted = Boolean(nextEntry?.omitted);
    const missingLabel = nextEntry?.missingLabel || key;

    if (isOmitted) {
      if (prevVal) {
        const re = new RegExp(`(?<![a-z0-9ăâîșț])${escapeRegExp(prevVal)}(?![a-z0-9ăâîșț])`, "gi");
        if (re.test(updated)) {
          updated = updated.replace(re, "");
          hadOmission = true;
        }
      }
      const phrasePatterns = OMITTED_TAG_TITLE_PATTERNS[key];
      if (phrasePatterns) {
        for (const phraseRe of phrasePatterns) {
          phraseRe.lastIndex = 0;
          if (phraseRe.test(updated)) {
            phraseRe.lastIndex = 0;
            updated = updated.replace(phraseRe, "");
            hadOmission = true;
          }
        }
      }
      continue;
    }

    if (!prevVal || prevVal === nextVal) continue;
    const re = new RegExp(`(?<![a-z0-9ăâîșț])${escapeRegExp(prevVal)}(?![a-z0-9ăâîșț])`, "gi");
    if (re.test(updated)) {
      updated = updated.replace(re, () => makeSentinel(nextVal || `<${missingLabel}>`));
    }
  }

  for (const { token, value } of sentinels) {
    updated = updated.split(token).join(value);
  }

  if (hadOmission) {
    return cleanupTitleAfterTagRemoval(updated);
  }
  return updated.replace(/\s{2,}/g, " ").trim();
}

function formatFloorForDescriptionBullet(etajLabel: string, etajeTotal: string): string {
  if (!etajLabel) return "";
  const lower = stripDiacriticsLower(etajLabel);
  const base = lower.startsWith("etaj ")
    ? `etaj ${etajLabel.slice(5).trim()}`
    : lower === "parter" || lower === "demisol" || lower === "mansarda" || lower === "subsol"
      ? etajLabel.toLowerCase()
      : `etaj ${etajLabel}`;
  return etajeTotal ? `${base} / ${etajeTotal}` : base;
}

function formatFloorForDescriptionProse(etajLabel: string, etajeTotal: string): string {
  if (!etajLabel) return "";
  const lower = stripDiacriticsLower(etajLabel);
  if (lower === "parter") return etajeTotal ? `la parter (din ${etajeTotal} etaje)` : "la parter";
  if (lower === "demisol") return etajeTotal ? `la demisol (din ${etajeTotal} etaje)` : "la demisol";
  if (lower === "mansarda") return etajeTotal ? `la mansardă (din ${etajeTotal} etaje)` : "la mansardă";
  if (lower === "subsol") return "la subsol";
  const num = lower.startsWith("etaj ") ? etajLabel.slice(5).trim() : etajLabel.trim();
  return etajeTotal ? `la etajul ${num} din ${etajeTotal}` : `la etajul ${num}`;
}

function updateHeaderLinesInDescription(
  description: string,
  prevTitle: string,
  nextTitle: string,
  propertyId: string
): string {
  let out = description;
  if (propertyId) {
    out = out
      .replace(/^(📌\s*ID\s*Proprietate:\s*).*$/m, `$1${propertyId}`)
      .replace(/^(📌\s*ID\s+)(?!Proprietate:).*$/m, `$1${propertyId}`);
  }
  if (nextTitle) {
    if (/^((?:📌[^\n]*\n)?(?:🏡|🏢)\s*).+$/m.test(out)) {
      out = out.replace(/^((?:📌[^\n]*\n)?(?:🏡|🏢)\s*).+$/m, `$1${nextTitle}`);
    }
    if (prevTitle && prevTitle !== nextTitle && out.includes(prevTitle)) {
      out = out.split(prevTitle).join(nextTitle);
    }
  }
  return out;
}

function syncDescriptionBodyWithUpdatedSpecs(
  description: string,
  prevTagMap: Record<string, ResolvedTagEntry>,
  nextTagMap: Record<string, ResolvedTagEntry>,
  prevSpecs: PropertyDescriptionSpecs,
  nextSpecs: PropertyDescriptionSpecs,
  prevTitle: string,
  nextTitle: string
): string {
  if (!description || !description.trim()) return description;

  // 1. Sync top ID and title header line first
  let full = updateHeaderLinesInDescription(description, prevTitle, nextTitle, nextSpecs.propertyId);

  // Separate optional header block (📌 ID ... + 🏡/🏢 Title ...) from body so body regexes never corrupt the title line
  const headerMatch = full.match(/^((?:📌[^\n]*\n)?(?:🏡|🏢)[^\n]*\n?)/);
  const headerPrefix = headerMatch ? headerMatch[1] : "";
  let body = headerMatch ? full.slice(headerPrefix.length) : full;

  // 2. Replace explicit `<tag>` or `[tag]` placeholders inside description body
  const floorShortNoPrefix = nextSpecs.etajNum
    ? nextSpecs.etajNum
    : nextSpecs.etajLabel.toLowerCase();
  const floorProse = formatFloorForDescriptionProse(nextSpecs.etajLabel, nextSpecs.etajeTotal);
  const floorBullet = formatFloorForDescriptionBullet(nextSpecs.etajLabel, nextSpecs.etajeTotal);

  let floorPlaceholderReplaced = false;
  if (nextSpecs.etajLabel) {
    // Context-aware floor placeholder replacements (avoid "etaj Etaj 4" or "la etajul Parter")
    const etajPh = "(?:<|\\[)\\s*etaj\\s*(?:>|\\])";
    if (new RegExp(etajPh, "i").test(body)) {
      floorPlaceholderReplaced = true;
    }
    body = body.replace(
      new RegExp(`\\bla\\s+etajul\\s+${etajPh}`, "gi"),
      nextSpecs.etajNum ? `la etajul ${nextSpecs.etajNum}` : `la ${floorShortNoPrefix}`
    );
    body = body.replace(
      new RegExp(`\\betajul\\s+${etajPh}`, "gi"),
      nextSpecs.etajNum ? `etajul ${nextSpecs.etajNum}` : floorShortNoPrefix
    );
    body = body.replace(
      new RegExp(`\\betaj\\s+${etajPh}`, "gi"),
      nextSpecs.etajNum ? `etaj ${nextSpecs.etajNum}` : floorShortNoPrefix
    );
    body = body.replace(new RegExp(etajPh, "gi"), nextSpecs.etajLabel);
  }

  if (nextSpecs.suprafataUtilaNum) {
    const utilaPh = "(?:<|\\[)\\s*(?:suprafat[aă]\\s+util[aă]|util[aă])\\s*(?:>|\\])";
    body = body.replace(new RegExp(`${utilaPh}\\s*(?:mp|m2|m²)`, "gi"), `${nextSpecs.suprafataUtilaNum} mp`);
    body = body.replace(new RegExp(utilaPh, "gi"), `${nextSpecs.suprafataUtilaNum} mp`);
  }

  if (nextSpecs.suprafataConstruitaNum) {
    const constrPh = "(?:<|\\[)\\s*(?:suprafat[aă]\\s+construit[aă]|construit[aă])\\s*(?:>|\\])";
    body = body.replace(
      new RegExp(`${constrPh}\\s*(?:mp|m2|m²)`, "gi"),
      `${nextSpecs.suprafataConstruitaNum} mp`
    );
    body = body.replace(new RegExp(constrPh, "gi"), `${nextSpecs.suprafataConstruitaNum} mp`);
  }

  // Generic placeholder replacement for all remaining title & description tags
  const extraDescriptionPlaceholders: Array<[string, string]> = [
    ["pret", nextSpecs.price],
    ["avans", nextSpecs.avans],
    ["garantie", nextSpecs.garantie],
    ["comision", nextSpecs.comision],
    ["disponibilitate", nextSpecs.disponibilitate],
    ["compartimentare", nextSpecs.compartimentare],
    ["bai", nextSpecs.baiNum ? (nextSpecs.baiNum === "1" ? "1 baie" : `${nextSpecs.baiNum} băi`) : ""],
    ["an constructie", nextSpecs.anConstructie],
  ];
  const seenPlaceholderKeys = new Set<string>(["etaj", "utila", "suprafata utila", "construita", "suprafata construita"]);
  for (const [tokenKey, entry] of Object.entries(nextTagMap)) {
    const val = (entry.value || "").trim();
    if (!val && !entry.omitted) continue;
    for (const lbl of [tokenKey, entry.missingLabel]) {
      const normLbl = stripDiacriticsLower(lbl);
      if (!normLbl || seenPlaceholderKeys.has(normLbl)) continue;
      seenPlaceholderKeys.add(normLbl);
      const re = buildPlaceholderRegex(lbl);
      if (re.test(body)) {
        body = body.replace(re, entry.omitted ? "" : val);
      }
    }
  }
  for (const [lbl, val] of extraDescriptionPlaceholders) {
    if (!val) continue;
    const re = buildPlaceholderRegex(lbl);
    if (re.test(body)) {
      body = body.replace(re, val);
    }
  }

  // 3. Update structured & prose mentions inside body ONLY for fields that changed
  const floorChanged =
    prevSpecs.etajLabel !== nextSpecs.etajLabel || prevSpecs.etajeTotal !== nextSpecs.etajeTotal;
  if (floorChanged && nextSpecs.etajLabel) {
    let floorUpdatedInBody = false;

    // 3a. Bullet/label floor lines (e.g. "- etaj -", "- etaj 2 / 8", "-etaj 2", "Etaj: 2/8", "- parter / 8")
    const bulletFloorRe =
      /^(\s*-\s*)(?:etaj(?:ul)?\s*(?::\s*)?(?:-|nespecificat|\d{1,2}|parter|demisol|mansard[aă]|subsol)(?:\s*(?:\/|din)\s*(?:-|\d{1,2}))?|(?:parter|demisol|mansard[aă]|subsol)(?:\s*(?:\/|din)\s*(?:-|\d{1,2}))?)\s*$/gim;
    if (bulletFloorRe.test(body)) {
      body = body.replace(bulletFloorRe, `$1${floorBullet}`);
      floorUpdatedInBody = true;
    }

    // 3b. Prose floor mentions (e.g. "la etajul 2", "la etajul 2 din 8", "la etajul 2/8", "la parter (din 8 etaje)")
    const proseFloorRe =
      /\bla\s+(?:etajul\s+(?:\d{1,2}|-)(?:\s*(?:\/|din)\s*\d{1,2})?|(?:parter|demisol|mansard[aă]|subsol)(?:\s*\(din\s+\d{1,2}\s+etaje\))?)\b/gi;
    if (proseFloorRe.test(body)) {
      body = body.replace(proseFloorRe, floorProse);
      floorUpdatedInBody = true;
    }

    // 3c. Explicit "Etaj: ..." label lines
    const labelFloorRe = /^(\s*etaj\s*:\s*).*$/gim;
    if (!floorUpdatedInBody && labelFloorRe.test(body)) {
      body = body.replace(labelFloorRe, `$1${nextSpecs.etajeTotal ? `${nextSpecs.etajLabel} / ${nextSpecs.etajeTotal}` : nextSpecs.etajLabel}`);
      floorUpdatedInBody = true;
    }

    // 3d. Floor was completely missing from the description body before -> insert cleanly in the right section!
    if (!floorUpdatedInBody && !floorPlaceholderReplaced) {
      if (/🛠️\s*SPAȚIUL/i.test(body)) {
        body = body.replace(
          /(🛠️\s*SPAȚIUL[\s\S]*?(?=\n\s*━|\n\s*📍|$))/,
          (section) => `${section.trimEnd()}\n- ${floorBullet}\n`
        );
      } else if (/⭐\s*AVANTAJE PRINCIPALE/i.test(body)) {
        body = body.replace(
          /(⭐\s*AVANTAJE PRINCIPALE[\s\S]*?(?=\n\s*━|\n\s*🛋️|$))/,
          (section) => `${section.trimEnd()}\n-${floorBullet}\n`
        );
      } else if (/compartimentat[ăa]?\s+[a-zăâîșț\-]+/i.test(body)) {
        body = body.replace(
          /(compartimentat[ăa]?\s+[a-zăâîșț\-]+)/i,
          `$1, situat ${floorProse}`
        );
      } else if (body.trim().length > 0) {
        // Plain narrative description without standard template headers
        body = body.replace(/(\.?\s*)$/, (end) => {
          const suffix = end.includes(".") ? ` Situat ${floorProse}.` : `, situat ${floorProse}.`;
          return suffix;
        });
      }
    }
  }

  // 4. Useful area update
  if (prevSpecs.suprafataUtilaNum !== nextSpecs.suprafataUtilaNum && nextSpecs.suprafataUtilaNum) {
    let areaUpdated = false;
    if (prevSpecs.suprafataUtilaNum) {
      const oldAreaRe = new RegExp(
        `\\b${escapeRegExp(prevSpecs.suprafataUtilaNum)}(\\s*)(mp|m2|m²)(\\s*util[iă]?)?\\b`,
        "gi"
      );
      if (oldAreaRe.test(body)) {
        body = body.replace(oldAreaRe, `${nextSpecs.suprafataUtilaNum}$1$2$3`);
        areaUpdated = true;
      }
    }
    if (!areaUpdated && /\bsuprafață\s+eficientă\b/i.test(body)) {
      body = body.replace(/\bsuprafață\s+eficientă\b/gi, `${nextSpecs.suprafataUtilaNum} mp utili`);
      areaUpdated = true;
    }
    if (!areaUpdated && /\bspațiu\s+generos\b/i.test(body)) {
      body = body.replace(/\bspațiu\s+generos\b/gi, `${nextSpecs.suprafataUtilaNum} mp utili`);
      areaUpdated = true;
    }
    if (!areaUpdated && !/\b\d+(?:[.,]\d+)?\s*(?:mp|m2|m²)\b/i.test(body)) {
      if (/\b\d+\s*camere\b/i.test(body)) {
        body = body.replace(/(\b\d+\s*camere\b)/i, `$1, ${nextSpecs.suprafataUtilaNum} mp utili`);
      } else if (/⭐\s*AVANTAJE PRINCIPALE/i.test(body)) {
        body = body.replace(
          /(⭐\s*AVANTAJE PRINCIPALE[\s\S]*?(?=\n\s*━|\n\s*🛋️|$))/,
          (section) => `${section.trimEnd()}\n-${nextSpecs.suprafataUtilaNum} mp utili\n`
        );
      }
    }
  }

  // 5. Built area update
  if (
    prevSpecs.suprafataConstruitaNum !== nextSpecs.suprafataConstruitaNum &&
    nextSpecs.suprafataConstruitaNum
  ) {
    const constrLineRe = /suprafaț[aă]\s+construit[aă]\s*(?::\s*|\s+)\d+(?:[.,]\d+)?\s*(?:mp|m2|m²)?/gi;
    if (constrLineRe.test(body)) {
      body = body.replace(constrLineRe, `suprafață construită ${nextSpecs.suprafataConstruitaNum} mp`);
    }
  }

  // 6. Rooms update
  if (prevSpecs.camereNum !== nextSpecs.camereNum && nextSpecs.camereNum && prevSpecs.camereNum) {
    const roomsRe = new RegExp(
      `\\b${escapeRegExp(prevSpecs.camereNum)}\\s*(camere|camer[aă]|încăperi|incaperi)\\b`,
      "gi"
    );
    body = body.replace(roomsRe, (_m, unit: string) => {
      const lowerUnit = stripDiacriticsLower(unit);
      if (lowerUnit.startsWith("incaper")) {
        return `${nextSpecs.camereNum} ${nextSpecs.camereNum === "1" ? "încăpere" : "încăperi"}`;
      }
      return `${nextSpecs.camereNum} ${nextSpecs.camereNum === "1" ? "cameră" : "camere"}`;
    });
  }

  // 7. Baths update
  if (prevSpecs.baiNum !== nextSpecs.baiNum && nextSpecs.baiNum && prevSpecs.baiNum) {
    const bathsRe =
      prevSpecs.baiNum === "1"
        ? /\b(?:1\s*b[aă]i?|o\s+baie)\b/gi
        : new RegExp(`\\b${escapeRegExp(prevSpecs.baiNum)}\\s*b[aă]i\\b`, "gi");
    body = body.replace(bathsRe, nextSpecs.baiNum === "1" ? "1 baie" : `${nextSpecs.baiNum} băi`);
  }

  // 8. Compartimentare update
  if (
    prevSpecs.compartimentare &&
    nextSpecs.compartimentare &&
    stripDiacriticsLower(prevSpecs.compartimentare) !== stripDiacriticsLower(nextSpecs.compartimentare)
  ) {
    const compBulletRe = new RegExp(
      `^(\\s*-\\s*)${escapeRegExp(prevSpecs.compartimentare)}\\s*$`,
      "gim"
    );
    body = body.replace(compBulletRe, `$1${nextSpecs.compartimentare.toLowerCase()}`);
    const compProseRe = new RegExp(
      `(compartimentat[ăa]?\\s+)${escapeRegExp(prevSpecs.compartimentare)}\\b`,
      "gi"
    );
    body = body.replace(compProseRe, `$1${nextSpecs.compartimentare.toLowerCase()}`);
  }

  // 9. Construction year update
  if (prevSpecs.anConstructie && nextSpecs.anConstructie && prevSpecs.anConstructie !== nextSpecs.anConstructie) {
    body = body.replace(
      new RegExp(`(bloc\\s+din\\s+)${escapeRegExp(prevSpecs.anConstructie)}\\b`, "gi"),
      `$1${nextSpecs.anConstructie}`
    );
    body = body.replace(
      new RegExp(`(an(?:ul)?\\s+construcți(?:e|ei)\\s*[:\\s]+)${escapeRegExp(prevSpecs.anConstructie)}\\b`, "gi"),
      `$1${nextSpecs.anConstructie}`
    );
  }

  // 10. Zone update
  if (prevSpecs.zona && nextSpecs.zona && stripDiacriticsLower(prevSpecs.zona) !== stripDiacriticsLower(nextSpecs.zona)) {
    body = body.replace(
      new RegExp(`(zona\\s+)${escapeRegExp(prevSpecs.zona)}(?![a-z0-9ăâîșț])`, "gi"),
      `$1${nextSpecs.zona}`
    );
    body = body.replace(
      new RegExp(`(situat[ăa]?\\s+în\\s+)${escapeRegExp(prevSpecs.zona)}(?![a-z0-9ăâîșț])`, "gi"),
      `$1${nextSpecs.zona}`
    );
  }

  // 11. Financial & condition details (Preț, Garanție, Comision, Disponibilitate)
  if (prevSpecs.price !== nextSpecs.price && nextSpecs.price) {
    const prevPriceNum = prevSpecs.price.match(/[\d.,]+/)?.[0] || "";
    const nextPriceNum = nextSpecs.price.match(/[\d.,]+/)?.[0] || "";
    if (prevSpecs.price && body.includes(prevSpecs.price)) {
      body = body.split(prevSpecs.price).join(nextSpecs.price);
    } else if (prevPriceNum && nextPriceNum && prevPriceNum !== nextPriceNum) {
      const flexiblePriceRe = new RegExp(
        `\\b${escapeRegExp(prevPriceNum)}(\\s*(?:€|EUR|euro))`,
        "gi"
      );
      if (flexiblePriceRe.test(body)) {
        body = body.replace(flexiblePriceRe, `${nextPriceNum}$1`);
      } else {
        body = body.replace(/(\b(?:chirie|preț)\s*:\s*)(?:N\/A|nespecificat|-)/gi, `$1${nextSpecs.price}`);
      }
    } else {
      body = body.replace(/(\b(?:chirie|preț)\s*:\s*)(?:N\/A|nespecificat|-)/gi, `$1${nextSpecs.price}`);
    }
  }
  if (prevSpecs.garantie !== nextSpecs.garantie && nextSpecs.garantie) {
    const garantieText = /garan[tț]ie/i.test(nextSpecs.garantie)
      ? nextSpecs.garantie
      : `${nextSpecs.garantie} garanție`;
    body = body.replace(/^(\s*-\s*garanție\s*:\s*).*$/gim, `$1${nextSpecs.garantie}`);
    body = body.replace(/^(\s*)(?:\d+\s*lun[iă]\s*garan[tț]ie|o\s+lun[aă]\s+garan[tț]ie)\s*$/gim, `$1${garantieText}`);
  }
  if (prevSpecs.comision !== nextSpecs.comision && nextSpecs.comision) {
    body = body.replace(/^(\s*Comision\s+).*$/gim, `$1${nextSpecs.comision}`);
  }
  if (prevSpecs.disponibilitate !== nextSpecs.disponibilitate && nextSpecs.disponibilitate) {
    body = body.replace(/^(\s*-\s*disponibilitate\s*:\s*).*$/gim, `$1${nextSpecs.disponibilitate}`);
    body = body.replace(/^(\s*Disponibil\s+).*$/gim, `$1${nextSpecs.disponibilitate}`);
  }

  // 12. Remaining tag value replacements & omission cleanup (metrou/statie, parc, atractie, parcare, mobilare, utilare, pet)
  const extraValuePairs: Array<[string, string, string]> = [
    ["statie", prevSpecs.statie, nextSpecs.statie],
    ["nume parc", prevSpecs.numeParc, nextSpecs.numeParc],
    ["nume atractie", prevSpecs.numeAtractie, nextSpecs.numeAtractie],
    ["parcare", prevSpecs.parcare, nextSpecs.parcare],
    ["mobilare", prevSpecs.mobilare, nextSpecs.mobilare],
    ["utilare", prevSpecs.utilare, nextSpecs.utilare],
    ["pet", prevSpecs.petFriendly, nextSpecs.petFriendly],
  ];
  const omittedBulletPatterns: Record<string, RegExp[]> = {
    parcare: [
      /^\s*-\s*(?:loc(?:uri)?\s+de\s+)?parcare[^\n]*\n?/gim,
      /^\s*-\s*garaj[^\n]*\n?/gim,
    ],
    mobilare: [
      /^\s*-\s*(?:complet\s+|par[tț]ial\s+)?(?:semi\s*)?mobilat[^\n]*\n?/gim,
    ],
    utilare: [
      /^\s*-\s*(?:complet\s+|par[tț]ial\s+)?utilat[^\n]*\n?/gim,
    ],
    pet: [
      /^\s*-\s*(?:pet\s*friendly|accept[aă]\s+animale)[^\n]*\n?/gim,
    ],
  };
  for (const [tagKey, prevVal, nextVal] of extraValuePairs) {
    const isOmitted = Boolean(nextTagMap[tagKey]?.omitted);
    if (isOmitted) {
      if (prevVal) {
        const bulletPrevRe = new RegExp(`^\\s*-\\s*${escapeRegExp(prevVal)}[^\\n]*\\n?`, "gim");
        body = body.replace(bulletPrevRe, "");
      }
      const patterns = omittedBulletPatterns[tagKey];
      if (patterns) {
        for (const pRe of patterns) {
          body = body.replace(pRe, "");
        }
      }
      continue;
    }
    if (!prevVal || !nextVal || stripDiacriticsLower(prevVal) === stripDiacriticsLower(nextVal)) continue;
    const re = new RegExp(`(?<![a-z0-9ăâîșț])${escapeRegExp(prevVal)}(?![a-z0-9ăâîșț])`, "gi");
    if (re.test(body)) {
      body = body.replace(re, nextVal);
    }
  }

  body = body.replace(/\n{3,}/g, "\n\n");

  return `${headerPrefix}${body}`;
}

export interface SyncPropertyContentParams {
  prevLead: any;
  nextLead: any;
  titleRule: TitleAutomationRule | null | undefined;
  userEditedTitleDirectly?: boolean;
  userEditedDescriptionDirectly?: boolean;
}

export interface SyncPropertyContentResult {
  title: string;
  description: string;
  titleChanged: boolean;
  descriptionChanged: boolean;
  updatedAutomationSource: TitleExtractionInput;
}

/**
 * Synchronizes a property's title and description whenever any property detail
 * (square meters, floor, total floors, rooms, zone, parking, metro, price, etc.)
 * is filled in or updated after import.
 *
 * - Replaces missing `<tag>` placeholders (e.g. `<etaj>` -> `Etaj 4`, `<utila>` -> `75mp`)
 * - Updates already-filled tag values in both title and description when changed
 * - Works for any user (agent, agency admin, super admin) and preserves custom wording
 *   when the title/description was manually edited.
 */
export function buildSyncedTitleAndDescription(
  params: SyncPropertyContentParams
): SyncPropertyContentResult {
  const {
    prevLead,
    nextLead,
    titleRule,
    userEditedTitleDirectly = false,
    userEditedDescriptionDirectly = false,
  } = params;

  const rule = normalizeTitleAutomationRule(titleRule);
  const prevInput = extractTitleInputFromLead(prevLead);
  const nextInput = extractTitleInputFromLead(nextLead, undefined, {
    preferStructuredFields: true,
  });

  // Track fields explicitly cleared by the user so stale rawText heuristics do not resurrect them
  const clearedFields = new Set<string>();
  const clearableKeys: Array<keyof TitleExtractionInput> = [
    "camere",
    "suprafataUtila",
    "suprafataConstruita",
    "etaj",
    "etajeTotal",
    "parcare",
    "petFriendly",
  ];
  for (const key of clearableKeys) {
    const prevStr = String(prevInput[key] ?? "").trim();
    const nextStr = String(nextInput[key] ?? "").trim();
    if (prevStr && !nextStr) {
      clearedFields.add(key);
    }
  }

  const prevTagMap = buildResolvedTagValues(rule, prevInput);
  const nextTagMap = buildResolvedTagValues(rule, nextInput, clearedFields);

  const prevSpecs = extractDescriptionSpecs(prevLead, prevTagMap);
  const nextSpecs = extractDescriptionSpecs(nextLead, nextTagMap);

  const currentTitle = String(
    nextLead?.title ||
      nextLead?.extractedData?.crmData?.descriere?.titlu ||
      nextLead?.extractedData?.presentationSections?.introducere?.titlu ||
      prevLead?.title ||
      prevLead?.extractedData?.crmData?.descriere?.titlu ||
      ""
  ).trim();

  let nextTitle = currentTitle;
  if (!userEditedTitleDirectly) {
    const prevAutoTitle = rule.enabled ? buildTitleFromAutomationRule(rule, prevInput) : "";
    const nextAutoTitle = rule.enabled
      ? buildTitleFromAutomationRule(rule, nextInput, clearedFields)
      : "";

    // Check if any tag value actually changed, became omitted (negative value), or if current title still has placeholders
    let anyTagChanged = false;
    let anyFieldCleared = false;
    let anyFieldOmitted = false;
    for (const key of Object.keys(nextTagMap)) {
      const pVal = (prevTagMap[key]?.value || "").trim();
      const nVal = (nextTagMap[key]?.value || "").trim();
      const pOmitted = Boolean(prevTagMap[key]?.omitted);
      const nOmitted = Boolean(nextTagMap[key]?.omitted);
      if (pVal !== nVal || pOmitted !== nOmitted) {
        anyTagChanged = true;
        if (pVal && !nVal) anyFieldCleared = true;
        if (nOmitted) anyFieldOmitted = true;
      }
    }

    const isTitleManuallyEdited = Boolean(prevLead?.extractedData?.titleManuallyEdited);
    const matchesPrevAuto = Boolean(prevAutoTitle) && currentTitle === prevAutoTitle;
    const canUseFullAutoRebuild =
      Boolean(nextAutoTitle) &&
      (!currentTitle ||
        matchesPrevAuto ||
        (!isTitleManuallyEdited &&
          (anyFieldCleared ||
            anyFieldOmitted ||
            countTitlePlaceholders(nextAutoTitle) <= countTitlePlaceholders(currentTitle))));

    if (anyTagChanged || anyFieldOmitted || hasMissingTitleTagPlaceholder(currentTitle)) {
      if (canUseFullAutoRebuild) {
        nextTitle = nextAutoTitle;
      } else if (currentTitle) {
        nextTitle = replacePlaceholdersAndChangedTagValuesInTitle(
          currentTitle,
          prevTagMap,
          nextTagMap
        );
      }
    }
  }

  const currentDescription = String(
    nextLead?.extractedData?.presentationSections?.introducere?.summary ||
      nextLead?.extractedData?.crmData?.descriere?.continut ||
      nextLead?.extractedData?.markdownMarketing ||
      nextLead?.extractedData?.originalDescription ||
      prevLead?.extractedData?.presentationSections?.introducere?.summary ||
      prevLead?.extractedData?.crmData?.descriere?.continut ||
      prevLead?.extractedData?.markdownMarketing ||
      prevLead?.extractedData?.originalDescription ||
      ""
  );

  let nextDescription = currentDescription;
  if (!userEditedDescriptionDirectly && currentDescription.trim()) {
    nextDescription = syncDescriptionBodyWithUpdatedSpecs(
      currentDescription,
      prevTagMap,
      nextTagMap,
      prevSpecs,
      nextSpecs,
      currentTitle,
      nextTitle
    );
  }

  const updatedAutomationSource: TitleExtractionInput = {
    ...(nextLead?.extractedData?.automationSource || prevLead?.extractedData?.automationSource || {}),
    ...nextInput,
  };

  return {
    title: nextTitle,
    description: nextDescription,
    titleChanged: Boolean(nextTitle) && nextTitle !== currentTitle,
    descriptionChanged: nextDescription !== currentDescription,
    updatedAutomationSource,
  };
}

/**
 * Applies synced title, description, and automationSource onto a property update patch
 * (used by CriteriaDetailSections and other full-object patch builders) while preserving
 * `titleManuallyEdited` / `descriptionManuallyEdited` flags accurately.
 */
export function applySyncedTitleAndDescriptionToPatch<T extends Record<string, any>>(params: {
  prevLead: any;
  patch: T;
  titleRule: TitleAutomationRule | null | undefined;
  userEditedTitleDirectly?: boolean;
  userEditedDescriptionDirectly?: boolean;
}): T {
  const { prevLead, patch, titleRule, userEditedTitleDirectly, userEditedDescriptionDirectly } = params;

  const mergedExtracted = {
    ...(prevLead?.extractedData || {}),
    ...(patch?.extractedData || {}),
    crmData: {
      ...(prevLead?.extractedData?.crmData || {}),
      ...(patch?.extractedData?.crmData || {}),
    },
    presentationSections: {
      ...(prevLead?.extractedData?.presentationSections || {}),
      ...(patch?.extractedData?.presentationSections || {}),
    },
  };

  const simulatedNextLead = {
    ...prevLead,
    ...patch,
    criteriiFormular: patch?.criteriiFormular
      ? { ...(prevLead?.criteriiFormular || {}), ...patch.criteriiFormular }
      : prevLead?.criteriiFormular,
    extractedData: mergedExtracted,
  };

  const synced = buildSyncedTitleAndDescription({
    prevLead,
    nextLead: simulatedNextLead,
    titleRule,
    userEditedTitleDirectly,
    userEditedDescriptionDirectly,
  });

  const nextPatch: Record<string, any> = {
    ...patch,
  };

  const nextExtracted: Record<string, any> = {
    ...mergedExtracted,
    automationSource: synced.updatedAutomationSource,
    // Explicitly preserve manual-edit flags so backend normalization does not flip them on auto-sync
    titleManuallyEdited: userEditedTitleDirectly
      ? true
      : Boolean(prevLead?.extractedData?.titleManuallyEdited),
    descriptionManuallyEdited: userEditedDescriptionDirectly
      ? true
      : Boolean(prevLead?.extractedData?.descriptionManuallyEdited),
  };

  if (synced.titleChanged && synced.title) {
    nextPatch.title = synced.title;
    nextExtracted.originalTitle = synced.title;
    if (nextExtracted.olxMeta && typeof nextExtracted.olxMeta === "object") {
      nextExtracted.olxMeta = {
        ...nextExtracted.olxMeta,
        originalTitle: synced.title,
      };
    }
    nextExtracted.crmData = {
      ...(nextExtracted.crmData || {}),
      descriere: {
        ...(nextExtracted.crmData?.descriere || {}),
        titlu: synced.title,
      },
    };
    nextExtracted.presentationSections = {
      ...(nextExtracted.presentationSections || {}),
      introducere: {
        ...(nextExtracted.presentationSections?.introducere || {}),
        titlu: synced.title,
      },
    };
    if (nextPatch.criteriiFormular && typeof nextPatch.criteriiFormular === "object") {
      nextPatch.criteriiFormular = {
        ...nextPatch.criteriiFormular,
        propertyTitle: synced.title,
      };
      if (nextExtracted.crmData?.criteriiFormular) {
        nextExtracted.crmData = {
          ...nextExtracted.crmData,
          criteriiFormular: {
            ...nextExtracted.crmData.criteriiFormular,
            propertyTitle: synced.title,
          },
        };
      }
    }
  }

  if (synced.descriptionChanged) {
    nextPatch.requirements = synced.description;
    nextExtracted.originalDescription = synced.description;
    nextExtracted.markdownMarketing = synced.description;
    nextExtracted.summary = synced.description.slice(0, 300);
    nextExtracted.crmData = {
      ...(nextExtracted.crmData || {}),
      descriere: {
        ...(nextExtracted.crmData?.descriere || {}),
        continut: synced.description,
      },
    };
    nextExtracted.presentationSections = {
      ...(nextExtracted.presentationSections || {}),
      introducere: {
        ...(nextExtracted.presentationSections?.introducere || {}),
        summary: synced.description,
      },
    };
    if (nextPatch.criteriiFormular && typeof nextPatch.criteriiFormular === "object") {
      nextPatch.criteriiFormular = {
        ...nextPatch.criteriiFormular,
        requirements: synced.description,
      };
      if (nextExtracted.crmData?.criteriiFormular) {
        nextExtracted.crmData = {
          ...nextExtracted.crmData,
          criteriiFormular: {
            ...nextExtracted.crmData.criteriiFormular,
            requirements: synced.description,
          },
        };
      }
    }
  }

  nextPatch.extractedData = nextExtracted;
  return nextPatch as T;
}
