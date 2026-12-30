import {
  extractNormalizedCategory,
  extractNormalizedCompartimentare,
  extractNormalizedConstructieBuckets,
  extractNormalizedFloor,
  extractNormalizedRooms,
  extractNumericPrice,
  extractNumericSurface,
  normalizeRoText,
} from "../../utils/olxFilterUtils";
import { toDisplayLeadStatus } from "./svc_crm-normalizer";
import {
  CERERE_BUY_ID_REGEX,
  CERERE_RENT_ID_REGEX,
  LEAD_BUY_ID_REGEX,
  LEAD_RENT_ID_REGEX,
  PROPERTY_RENT_ID_REGEX,
  PROPERTY_SALE_ID_REGEX,
  isAgencyCerereId,
  isAgencyLeadId,
  isAgencyPropertyId,
  isDailyLeadId,
} from "../../utils/leadIdUtils";
import {
  normalizeCanonicalSourceUrl,
  resolveCanonicalOrigin,
  type CanonicalLeadOrigin,
} from "./svc_canonical-lead";
import {
  normalizeContactCode,
  normalizeSequentialEntityCode,
  normalizeStaffCode,
} from "../../utils/entityIdFormat";
import { extractLeadAvailabilityDate } from "../../utils/availabilityDateUtils";

export const LEAD_SUMMARY_COLLECTION = "leads_summary";
export const SHARED_LEADS_SUMMARY_COLLECTION = "platform_shared_leads_summary";
export const MAX_SUMMARY_BYTES = 2560; // 2.5 KB hard cap (50 leads <= 125 KB)
export const MAX_SEARCH_TOKENS = 30;

export const PRIVATE_SUMMARY_EXCLUDED_FIELDS = [
  "images",
  "extractedData",
  "notes",
  "memoPrivat",
  "notePrivate",
  "rawHtml",
  "description",
  "originalDescription",
  "markdownMarketing",
] as const;

export type LeadSummaryEntityKind = "lead" | "property" | "cerere";

export interface LeadSummary {
  id: string;
  tenantId?: string;
  propertyId: string;
  sourcePropertyId?: string;
  sharedLeadId?: string;
  sourceGlobalId?: string;
  sourceLeadId?: string;
  convertedCerereId?: string;
  url: string;
  normalizedSourceUrl?: string;
  origin?: CanonicalLeadOrigin;
  isDetached?: boolean;
  title: string;
  zone: string;
  city: string;
  price: string;
  priceNumeric: number;
  currency: "EUR" | "RON";
  transactionType: "Vânzare" | "Închiriere";
  categoria: string;
  status: string;
  leadType: string;
  entityKind: LeadSummaryEntityKind;
  rooms: string;
  usefulArea: number;
  compartimentare: string;
  floor: string;
  constructieBuckets: string[];
  zoneList?: string[];
  clientProfile?: string;
  disponibilitate?: string;
  minBudget?: string;
  maxBudget?: string;
  contactId?: string;
  contactCode?: string;
  agentCode?: string;
  interesatDePropertyIds?: string[];
  interesatDeProperties?: Array<{ id: string; code: string; title: string }>;
  olxCategoryId?: number;
  coverThumbUrl: string;
  ownerName: string;
  ownerPhone: string;
  agent: string;
  agentUid: string;
  author: string;
  createdByUid?: string;
  source: string;
  isSharedLead: boolean;
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
  lastMovedAt: string;
  lat?: number;
  lng?: number;
  approxLat?: number;
  approxLng?: number;
  approxRadius?: number;
  locationPublishMode?: "none" | "approximate" | "exact";
  sector?: string;
  strada?: string;
  numar?: string;
  bloc?: string;
  deletedAt: string | null;
  docVersion: number;
  searchTokens: string[];
  isSummary: true;
}

let slimSummaryReadsOverrideForTests: boolean | null = null;

export function setSlimSummaryReadsOverrideForTests(enabled: boolean | null): void {
  slimSummaryReadsOverrideForTests = enabled;
}

/**
 * Feature flag controlling Phase 2 read cutover to slim summary collections
 * (`leads_summary` and `platform_shared_leads_summary`).
 * Defaults to `true` so list/grid views read ~1–2 KB summary projections instead of
 * full canonical documents. Setting `VITE_USE_SLIM_SUMMARY_READS=false` (or
 * `USE_SLIM_SUMMARY_READS=false` server-side) provides instant zero-deploy rollback.
 */
export function isSlimSummaryReadsEnabled(): boolean {
  if (slimSummaryReadsOverrideForTests !== null) {
    return slimSummaryReadsOverrideForTests;
  }
  try {
    const viteFlag = (import.meta as any)?.env?.VITE_USE_SLIM_SUMMARY_READS;
    if (viteFlag !== undefined && viteFlag !== "") {
      return String(viteFlag).toLowerCase() !== "false";
    }
  } catch {
    // ignore outside Vite
  }
  if (typeof process !== "undefined" && process.env) {
    const envFlag =
      process.env.VITE_USE_SLIM_SUMMARY_READS ?? process.env.USE_SLIM_SUMMARY_READS;
    if (envFlag !== undefined && envFlag !== "") {
      return String(envFlag).toLowerCase() !== "false";
    }
  }
  return true;
}

function clampString(val: unknown, maxLen: number, fallback = ""): string {
  if (val === null || val === undefined) return fallback;
  const s = String(val).replace(/\s+/g, " ").trim();
  if (!s) return fallback;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function toIsoStringSafe(raw: unknown, fallback = ""): string {
  if (raw === null || raw === undefined || raw === "") return fallback;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    const ms = Date.parse(trimmed);
    return Number.isNaN(ms) ? trimmed.slice(0, 64) : new Date(ms).toISOString();
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return new Date(raw).toISOString();
  }
  if (typeof raw === "object") {
    const obj = raw as Record<string, any>;
    if (typeof obj.toDate === "function") {
      try {
        return obj.toDate().toISOString();
      } catch {
        return fallback;
      }
    }
    if (typeof obj.toMillis === "function") {
      try {
        return new Date(obj.toMillis()).toISOString();
      } catch {
        return fallback;
      }
    }
    if (typeof obj.seconds === "number") {
      const ms = obj.seconds * 1000 + Math.floor((obj.nanoseconds || 0) / 1e6);
      return new Date(ms).toISOString();
    }
  }
  return fallback;
}

function resolveCoverThumbUrl(canonical: Record<string, any>): string {
  const direct =
    typeof canonical.coverThumbUrl === "string" && canonical.coverThumbUrl.trim()
      ? canonical.coverThumbUrl.trim()
      : typeof canonical.coverImage === "string" && canonical.coverImage.trim()
      ? canonical.coverImage.trim()
      : "";
  if (direct) return direct.slice(0, 512);

  if (Array.isArray(canonical.images) && canonical.images.length > 0) {
    const first = canonical.images[0];
    if (typeof first === "string" && first.trim()) return first.trim().slice(0, 512);
    if (first && typeof first === "object" && typeof first.original === "string") {
      return first.original.trim().slice(0, 512);
    }
  }

  const crmImgs = canonical.extractedData?.crmData?.imagini;
  if (crmImgs && typeof crmImgs === "object") {
    const groups = ["living", "camera", "bucatarie", "baie", "alteSpatii"];
    for (const g of groups) {
      const arr = crmImgs[g];
      if (Array.isArray(arr) && arr.length > 0) {
        const first = arr[0];
        if (typeof first === "string" && first.trim()) return first.trim().slice(0, 512);
        if (first && typeof first === "object" && typeof first.original === "string") {
          return first.original.trim().slice(0, 512);
        }
      }
    }
  }

  return "";
}

function detectEntityKind(canonical: Record<string, any>, status: string): LeadSummaryEntityKind {
  const propId = String(canonical.propertyId || "").trim().toUpperCase();
  if (canonical.entityKind === "cerere" || isAgencyCerereId(propId)) return "cerere";
  if (canonical.entityKind === "lead") return "lead";
  if (canonical.entityKind === "property") return "property";
  if (isAgencyPropertyId(propId)) return "property";
  if (isAgencyLeadId(propId)) return "lead";

  const leadTypeNorm = normalizeRoText(canonical.leadType || "");
  if (leadTypeNorm.includes("chirias") || leadTypeNorm.includes("cumparator")) {
    return "lead";
  }

  if (
    status === "Disponibile" ||
    status === "Prospectare" ||
    status === "Portofoliu" ||
    status === "Convertite" ||
    status === "Arhivate" ||
    status === "Noua" ||
    status === "Colaborare" ||
    status === "Vizionare" ||
    status === "Ofertare" ||
    status === "Antecontract" ||
    status === "Contract" ||
    status === "Activa" ||
    status === "InNegociere" ||
    status === "Finalizata" ||
    status === "Arhiva"
  ) {
    return "property";
  }

  if (canonical.isSharedLead === true || isDailyLeadId(propId)) {
    return "lead";
  }

  return "property";
}

export interface ParsedLeadSearchQuery {
  normalizedQuery: string;
  tokens: string[];
  bestToken: string | null;
  idPrefix: string | null;
  phoneDigits: string | null;
}

/**
 * Extracts normalized search tokens, best `array-contains` token, optional `#ID` prefix,
 * and optional phone-digit prefix from a user's raw Global Search query.
 */
export function extractQuerySearchTokens(rawQuery: string): ParsedLeadSearchQuery {
  const trimmed = String(rawQuery || "").trim();
  const normalizedQuery = normalizeRoText(trimmed);
  if (!normalizedQuery) {
    return {
      normalizedQuery: "",
      tokens: [],
      bestToken: null,
      idPrefix: null,
      phoneDigits: null,
    };
  }

  const rawWords = normalizedQuery.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  const tokens = Array.from(new Set(rawWords.map((w) => w.slice(0, 24))));

  // Pick the most selective token for Firestore `array-contains` (prefer code/digits, then longest word)
  let bestToken: string | null = null;
  for (const t of tokens) {
    if (!bestToken) {
      bestToken = t;
      continue;
    }
    const tHasDigit = /\d/.test(t);
    const bestHasDigit = /\d/.test(bestToken);
    if (tHasDigit && !bestHasDigit) {
      bestToken = t;
    } else if (tHasDigit === bestHasDigit && t.length > bestToken.length) {
      bestToken = t;
    }
  }

  // Detect property/lead/cerere ID prefix like "#RP10", "RP104", "SL", "RR12", "P123", "L12"
  const compactUpper = trimmed.replace(/^#+/, "").replace(/\s+/g, "").toUpperCase();
  const idPrefix =
    compactUpper.length >= 2 &&
    compactUpper.length <= 16 &&
    /^(RP|RL|RR|SP|SL|SR|P\d|L\d|C\d|A\d|D\d)[A-Z0-9-]*$/.test(compactUpper)
      ? compactUpper
      : null;

  // Detect phone-number fragment (>= 3 digits)
  const digitsOnly = trimmed.replace(/\D+/g, "");
  const phoneDigits = digitsOnly.length >= 3 && digitsOnly.length <= 15 ? digitsOnly : null;

  return {
    normalizedQuery,
    tokens,
    bestToken,
    idPrefix,
    phoneDigits,
  };
}

/**
 * Diacritic-insensitive multi-field substring check used to refine bounded search results
 * returned by indexed Firestore queries or API search.
 */
export function matchesLeadSearchQuery(
  lead: Record<string, any> | null | undefined,
  rawQuery: string
): boolean {
  if (!lead) return false;
  const trimmed = String(rawQuery || "").trim();
  if (!trimmed) return true;
  const normRaw = normalizeRoText(trimmed);
  const normQ = normRaw.replace(/^#+/, "").trim();
  if (!normQ) return true;

  const cf = lead.criteriiFormular && typeof lead.criteriiFormular === "object"
    ? lead.criteriiFormular
    : null;
  const crmData =
    lead.extractedData && typeof lead.extractedData === "object" && lead.extractedData.crmData
      ? lead.extractedData.crmData
      : null;

  const selectedContacts = Array.isArray(cf?.selectedContacts) ? cf.selectedContacts : [];
  const selectedContactParts: string[] = [];
  const phonePool: string[] = [
    String(lead.ownerPhone || ""),
    String(cf?.telefon || ""),
    String(cf?.phone || ""),
    String(crmData?.detaliiGenerale?.contacteAditionale || ""),
    String((lead.extractedData as any)?.ownerPhone || ""),
  ];

  for (const sc of selectedContacts) {
    if (!sc || typeof sc !== "object") continue;
    if (sc.name) selectedContactParts.push(String(sc.name));
    if (sc.code) selectedContactParts.push(String(sc.code).replace(/^#+/, ""));
    if (sc.email) selectedContactParts.push(String(sc.email));
    if (sc.phone) {
      selectedContactParts.push(String(sc.phone));
      phonePool.push(String(sc.phone));
    }
  }

  const normalizedPhoneDigits = phonePool
    .map((p) => {
      const d = p.replace(/\D+/g, "");
      if (d.length < 3) return "";
      if (d.startsWith("40") && d.length === 11) return `${d} 0${d.slice(2)}`;
      if (d.startsWith("0") && d.length === 10) return `${d} 40${d.slice(1)}`;
      return d;
    })
    .filter(Boolean)
    .join(" ");

  const haystack = normalizeRoText(
    [
      lead.title,
      lead.description,
      lead.zone,
      Array.isArray(lead.zoneList) ? lead.zoneList.join(" ") : "",
      lead.city,
      lead.price,
      lead.priceNumeric ? String(lead.priceNumeric) : "",
      lead.minBudget,
      lead.maxBudget,
      lead.ownerName,
      lead.ownerPhone,
      lead.ownerEmail,
      normalizedPhoneDigits,
      lead.propertyId,
      lead.sourcePropertyId,
      lead.id,
      lead.categoria,
      lead.transactionType,
      lead.status,
      lead.leadType,
      lead.rooms ? `${lead.rooms} camere` : "",
      lead.usefulArea ? `${lead.usefulArea} mp` : "",
      lead.compartimentare,
      lead.floor,
      lead.agent,
      lead.agentCode,
      lead.agentEmail,
      lead.author,
      lead.createdByName,
      lead.createdByEmail,
      lead.contactId,
      lead.contactCode,
      lead.clientProfile,
      lead.notes,
      lead.url,
      lead.source,
      cf?.email,
      cf?.telefon,
      cf?.phone,
      cf?.agentName,
      cf?.agentEmail,
      cf?.agentCode,
      cf?.requirements,
      cf?.strada,
      cf?.adresa,
      cf?.buildingType,
      cf?.comercialCategorie,
      Array.isArray(cf?.chiriasDoritProfil) ? cf.chiriasDoritProfil.join(" ") : "",
      Array.isArray(cf?.chiriasDoritCategoriiEvitat)
        ? cf.chiriasDoritCategoriiEvitat.join(" ")
        : "",
      cf?.chiriasDoritAnimale,
      cf?.chiriasDoritFumatori,
      cf?.chiriasDoritObservatii,
      Array.isArray(cf?.cumparatorDoritTipFinantare)
        ? cf.cumparatorDoritTipFinantare.join(" ")
        : cf?.cumparatorDoritTipFinantare,
      cf?.cumparatorDoritStadiuFinantare,
      cf?.cumparatorDoritSumaCash,
      cf?.cumparatorDoritSumaCredit,
      ...selectedContactParts,
      crmData?.detaliiGenerale?.contacteAditionale,
      crmData?.detaliiGenerale?.localizare?.zona,
      crmData?.detaliiGenerale?.localizare?.oras,
      crmData?.detaliiGenerale?.localizare?.strada,
      crmData?.detaliiGenerale?.localizare?.adresa,
      crmData?.descriere?.titlu,
      crmData?.descriere?.continut,
      lead.extractedData?.originalDescription,
      lead.extractedData?.markdownMarketing,
    ]
      .filter(Boolean)
      .join(" ")
  );

  if (haystack.includes(normQ)) return true;

  // Multi-token AND match (stripping leading `#` from each token)
  const spaceTokens = normRaw
    .split(/\s+/)
    .map((t) => t.replace(/^#+/, ""))
    .filter(Boolean);
  if (spaceTokens.length > 0) {
    const allMatch = spaceTokens.every((t) => {
      if (haystack.includes(t)) return true;
      const tDigits = t.replace(/\D+/g, "");
      if (tDigits.length >= 3 && normalizedPhoneDigits.includes(tDigits)) return true;
      return false;
    });
    if (allMatch) return true;
  }

  // Phone digits fallback (ignoring spaces/dashes and +40/0 prefix)
  const digitsOnly = trimmed.replace(/\D+/g, "");
  if (digitsOnly.length >= 3) {
    if (normalizedPhoneDigits.includes(digitsOnly)) return true;
    if (digitsOnly.startsWith("40") && digitsOnly.length === 11) {
      if (normalizedPhoneDigits.includes(`0${digitsOnly.slice(2)}`)) return true;
    } else if (digitsOnly.startsWith("0") && digitsOnly.length === 10) {
      if (normalizedPhoneDigits.includes(`40${digitsOnly.slice(1)}`)) return true;
    }
  }

  return false;
}

function buildSearchTokens(
  parts: Array<unknown>,
  maxTokens = MAX_SEARCH_TOKENS,
  prefixSourceParts: Array<unknown> = []
): string[] {
  const tokenSet = new Set<string>();

  // Pass 1: Always preserve exact normalized words first (never drop a full word for a prefix)
  for (const part of parts) {
    if (part === null || part === undefined) continue;
    const norm = normalizeRoText(part);
    if (!norm) continue;
    const words = norm.split(/[^a-z0-9]+/).filter(Boolean);
    for (const w of words) {
      if (w.length < 2) continue;
      tokenSet.add(w.slice(0, 24));
      if (tokenSet.size >= maxTokens) {
        return Array.from(tokenSet);
      }
    }
  }

  // Pass 2: Use remaining slots (up to 30) for high-value prefixes (IDs, phone chunks, zones, names)
  for (const part of prefixSourceParts) {
    if (tokenSet.size >= maxTokens) break;
    if (part === null || part === undefined) continue;
    const norm = normalizeRoText(part);
    if (!norm) continue;
    const words = norm.split(/[^a-z0-9]+/).filter(Boolean);
    for (const w of words) {
      if (tokenSet.size >= maxTokens) break;
      if (/^\d{6,}$/.test(w)) {
        // Phone number: add first 4 & last 4 digits for fast partial lookup
        tokenSet.add(w.slice(0, 4));
        if (tokenSet.size < maxTokens) tokenSet.add(w.slice(-4));
        continue;
      }
      if (w.length >= 4) {
        tokenSet.add(w.slice(0, 3));
        if (tokenSet.size < maxTokens && w.length >= 5) {
          tokenSet.add(w.slice(0, 4));
        }
      }
    }
  }

  return Array.from(tokenSet);
}

function isMeaningfulCompactValue(val: string): boolean {
  const norm = normalizeRoText(val);
  return Boolean(
    norm &&
      norm !== "-" &&
      norm !== "nespecificat" &&
      norm !== "nespecificata" &&
      norm !== "zona nespecificata" &&
      norm !== "n/a" &&
      norm !== "none"
  );
}

function extractCompactZoneList(canonical: Record<string, any>, primaryZone: string): string[] {
  const cf = canonical?.criteriiFormular;
  const crmZona = canonical?.extractedData?.crmData?.detaliiGenerale?.localizare?.zona;
  const rawItems: string[] = [];
  const pushList = (val: unknown) => {
    if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === "string") {
          item.split(",").forEach((part) => rawItems.push(part.trim()));
        }
      }
    } else if (typeof val === "string") {
      val.split(",").forEach((part) => rawItems.push(part.trim()));
    }
  };
  pushList(cf?.zoneList);
  pushList(canonical?.zoneList);
  pushList(crmZona);
  pushList(cf?.zona);
  pushList(canonical?.zona);
  if (rawItems.length === 0 && primaryZone) {
    pushList(primaryZone);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawItems) {
    if (!isMeaningfulCompactValue(item)) continue;
    const key = normalizeRoText(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(clampString(item, 40));
    if (out.length >= 5) break;
  }
  return out;
}

function extractCompactClientProfile(canonical: Record<string, any>): string {
  const existing = clampString(canonical?.clientProfile, 120);
  const cf = canonical?.criteriiFormular;
  if (!cf || typeof cf !== "object") return existing;

  const leadTypeNorm = normalizeRoText(canonical?.leadType || "");
  const isChirias = leadTypeNorm.includes("chirias");
  const isCumparator = leadTypeNorm.includes("cumparator");
  if (!isChirias && !isCumparator) return existing;

  const rawItems: string[] = [];
  const pushItem = (val: unknown) => {
    if (!val) return;
    if (Array.isArray(val)) {
      val.forEach((v) => pushItem(v));
      return;
    }
    String(val)
      .split(",")
      .map((s) => s.trim())
      .filter((s) => isMeaningfulCompactValue(s))
      .forEach((s) => rawItems.push(s));
  };

  if (isChirias) {
    if (Array.isArray(cf.chiriasDoritProfil)) {
      pushItem(cf.chiriasDoritProfil);
    } else {
      pushItem(cf.profil);
      pushItem(cf.cetatenieList);
      pushItem(cf.cetatenie);
    }
    const animaleRaw = String(cf.chiriasDoritAnimale || cf.animal || "").trim();
    const animaleNorm = normalizeRoText(animaleRaw);
    if (
      animaleRaw &&
      isMeaningfulCompactValue(animaleRaw) &&
      animaleNorm !== "fara" &&
      animaleNorm !== "nu" &&
      animaleNorm !== "nu accept" &&
      animaleNorm !== "neacceptate"
    ) {
      rawItems.push(`Animale: ${animaleRaw}`);
    }
    const fumatoriRaw = String(cf.chiriasDoritFumatori || "").trim();
    const fumatoriNorm = normalizeRoText(fumatoriRaw);
    if (fumatoriNorm === "da" || fumatoriNorm === "acceptati") {
      rawItems.push("Fumător");
    } else if (fumatoriNorm === "doar pe balcon") {
      rawItems.push("Fumător (balcon)");
    }
  } else if (isCumparator) {
    pushItem(cf.cumparatorDoritTipFinantare);
    pushItem(cf.cumparatorDoritStadiuFinantare);
    pushItem(cf.cumparatorDoritTip);
    pushItem(cf.cumparatorDoritPlata);
    pushItem(cf.modalitateAchizitie);
    pushItem(cf.tipAchizitieAcceptat);
    pushItem(cf.profil);
  }

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const item of rawItems) {
    const key = normalizeRoText(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  const built = unique.join(", ");
  return built ? clampString(built, 120) : existing;
}

function extractCompactInteresatDeProperties(canonical: Record<string, any>): {
  interesatDePropertyIds: string[];
  interesatDeProperties: Array<{ id: string; code: string; title: string }>;
} {
  const cf = canonical?.criteriiFormular;
  const rawObjects = Array.isArray(cf?.interesatDeProperties) && cf.interesatDeProperties.length > 0
    ? cf.interesatDeProperties
    : Array.isArray(canonical?.interesatDeProperties) && canonical.interesatDeProperties.length > 0
      ? canonical.interesatDeProperties
      : [];

  const seenKeys = new Set<string>();
  const items: Array<{ id: string; code: string; title: string }> = [];
  const ids: string[] = [];
  const seenIds = new Set<string>();

  const pushId = (rawId: unknown) => {
    const clean = clampString(rawId, 64, "");
    if (!clean || seenIds.has(clean)) return;
    seenIds.add(clean);
    if (ids.length < 10) ids.push(clean);
  };

  for (const raw of rawObjects) {
    if (!raw || typeof raw !== "object") continue;
    const id = clampString((raw as any).id, 64, "");
    const rawCode = clampString((raw as any).code, 24, "").replace(/^#/, "");
    const code = rawCode ? normalizeSequentialEntityCode(rawCode) || rawCode : "";
    const title = clampString((raw as any).title, 80, code ? `Proprietate #${code}` : "");
    if (!id && !code && !title) continue;
    const dedupKey = id || code || title.toLowerCase();
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    if (items.length < 10) {
      items.push({ id, code, title });
    }
    pushId(id || code);
  }

  const rawIdList = Array.isArray(canonical?.interesatDePropertyIds)
    ? canonical.interesatDePropertyIds
    : [];
  for (const rawId of rawIdList) {
    const clean = clampString(rawId, 64, "");
    if (!clean) continue;
    pushId(clean);
    if (items.length < 10 && !seenKeys.has(clean)) {
      const normalizedCode = normalizeSequentialEntityCode(clean.replace(/^#/, ""));
      const looksLikeCode = /^(RP|SP|P)\d+$/i.test(normalizedCode);
      const key = normalizedCode || clean;
      if (!seenKeys.has(key)) {
        seenKeys.add(clean);
        seenKeys.add(key);
        items.push({
          id: looksLikeCode ? "" : clean,
          code: looksLikeCode ? normalizedCode : "",
          title: looksLikeCode ? `Proprietate #${normalizedCode}` : clean,
        });
      }
    }
  }

  return {
    interesatDePropertyIds: ids,
    interesatDeProperties: items,
  };
}


export function estimateUtf8Bytes(value: unknown): number {
  const json = JSON.stringify(value);
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(json).length;
  }
  // Pure fallback UTF-8 byte counter
  let bytes = 0;
  for (let i = 0; i < json.length; i++) {
    const code = json.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

/**
 * Pure, deterministic projection builder from a canonical `leads` or `platform_shared_leads`
 * document to a slim, list/filter/card-ready `LeadSummary` guaranteed to be <= 2.5 KB.
 * Strictly strips heavy and private fields (`images`, `extractedData`, `notes`, `memoPrivat`, `notePrivate`).
 */
export function projectLeadToSummary(
  canonical: Record<string, any>,
  opts?: {
    tenantId?: string;
    isSharedLead?: boolean;
    docVersion?: number;
  }
): LeadSummary {
  const id = clampString(canonical?.id, 128);
  const rawTenantId = opts?.tenantId ?? canonical?.tenantId ?? canonical?.tenant_id;
  const tenantId = rawTenantId ? clampString(rawTenantId, 128) : undefined;
  const isSharedLead = Boolean(opts?.isSharedLead ?? canonical?.isSharedLead ?? false);

  const normalizedStatus = clampString(
    toDisplayLeadStatus(String(canonical?.status || (isSharedLead ? "Noi" : "Noua"))) ||
      canonical?.status,
    64,
    isSharedLead ? "Noi" : "Noua"
  );

  const rawPrice = clampString(
    canonical?.price || canonical?.extractedData?.crmData?.pret?.detalii?.pret,
    48,
    "N/A"
  );
  const rawPriceNumeric = extractNumericPrice(canonical);
  const priceNumeric = Number.isFinite(rawPriceNumeric) ? rawPriceNumeric : 0;
  const lowerPrice = rawPrice.toLowerCase();
  const currency: "EUR" | "RON" =
    lowerPrice.includes("ron") || lowerPrice.includes("lei") ? "RON" : "EUR";

  const rawRoleTx = normalizeRoText(
    canonical?.leadType || canonical?.role || canonical?.clientType || canonical?.tipLead || ""
  );
  const rawTx = normalizeRoText(
    canonical?.transactionType ||
      canonical?.extractedData?.crmData?.detaliiGenerale?.tranzactie ||
      ""
  );
  const rawCodeForTx = String(canonical?.propertyId || "").trim().toUpperCase();
  const transactionType: "Vânzare" | "Închiriere" = (() => {
    if (rawRoleTx.includes("chirias") || rawRoleTx === "renter") return "Închiriere";
    if (rawRoleTx.includes("cumparator") || rawRoleTx === "buyer") return "Vânzare";
    if (rawTx.includes("inchir")) return "Închiriere";
    if (rawTx.includes("vanz") || rawTx.includes("cump")) return "Vânzare";
    if (
      LEAD_RENT_ID_REGEX.test(rawCodeForTx) ||
      CERERE_RENT_ID_REGEX.test(rawCodeForTx) ||
      PROPERTY_RENT_ID_REGEX.test(rawCodeForTx)
    ) {
      return "Închiriere";
    }
    if (
      LEAD_BUY_ID_REGEX.test(rawCodeForTx) ||
      CERERE_BUY_ID_REGEX.test(rawCodeForTx) ||
      PROPERTY_SALE_ID_REGEX.test(rawCodeForTx)
    ) {
      return "Vânzare";
    }
    return "Închiriere";
  })();

  const title = clampString(
    canonical?.title || canonical?.extractedData?.crmData?.descriere?.titlu,
    180,
    "Proprietate"
  );
  const zone = clampString(
    canonical?.zone ||
      (Array.isArray(canonical?.extractedData?.crmData?.detaliiGenerale?.localizare?.zona)
        ? canonical.extractedData.crmData.detaliiGenerale.localizare.zona[0]
        : ""),
    100,
    ""
  );
  const city = clampString(
    canonical?.city ||
      canonical?.extractedData?.crmData?.detaliiGenerale?.localizare?.oras ||
      "București",
    64,
    "București"
  );

  const categoria = clampString(
    extractNormalizedCategory(canonical) || canonical?.categoria,
    64,
    "Apartament"
  );
  const rawPropertyId = clampString(canonical?.propertyId, 64, "");
  const propertyId = rawPropertyId ? normalizeSequentialEntityCode(rawPropertyId) : "";
  const sourcePropertyId = canonical?.sourcePropertyId
    ? normalizeSequentialEntityCode(clampString(canonical.sourcePropertyId, 64))
    : undefined;
  const sharedLeadId = canonical?.sharedLeadId
    ? clampString(canonical.sharedLeadId, 128)
    : undefined;
  const sourceGlobalId = canonical?.sourceGlobalId
    ? clampString(canonical.sourceGlobalId, 128)
    : sharedLeadId;
  const normalizedSourceUrlRaw =
    canonical?.normalizedSourceUrl ||
    (canonical?.url ? normalizeCanonicalSourceUrl(canonical.url) : "");
  const normalizedSourceUrl = normalizedSourceUrlRaw
    ? clampString(normalizedSourceUrlRaw, 256)
    : undefined;
  const origin: CanonicalLeadOrigin | undefined = !isSharedLead
    ? resolveCanonicalOrigin(canonical || {})
    : undefined;
  const isDetached: boolean | undefined = !isSharedLead
    ? canonical?.isDetached === false
      ? false
      : true
    : undefined;

  const rooms = clampString(extractNormalizedRooms(canonical), 16, "");
  const rawUsefulArea = extractNumericSurface(canonical);
  const usefulArea = Number.isFinite(rawUsefulArea)
    ? Math.round(rawUsefulArea * 100) / 100
    : 0;
  const compartimentare = clampString(extractNormalizedCompartimentare(canonical), 32, "");
  const floor = clampString(extractNormalizedFloor(canonical), 24, "");
  const constructieBuckets = extractNormalizedConstructieBuckets(canonical).slice(0, 4);
  const rawOlxCat = Number(
    canonical?.olxCategoryId ?? canonical?.extractedData?.olxMeta?.categoryId ?? 0
  );
  const olxCategoryId = Number.isFinite(rawOlxCat) && rawOlxCat > 0 ? Math.floor(rawOlxCat) : undefined;

  const entityKind = detectEntityKind(canonical || {}, normalizedStatus);
  const nowFallback = "1970-01-01T00:00:00.000Z";
  const createdAt = toIsoStringSafe(canonical?.createdAt, nowFallback);
  const updatedAt = toIsoStringSafe(canonical?.updatedAt, createdAt);
  const lastMovedAt = toIsoStringSafe(canonical?.lastMovedAt, updatedAt);
  const publishedAt = toIsoStringSafe(
    canonical?.publishedAt ||
      canonical?.extractedData?.olxMeta?.publishedAt ||
      canonical?.extractedData?.olxMeta?.createdTime,
    createdAt
  );

  const deletedAt =
    normalizedStatus === "Sterse"
      ? toIsoStringSafe(canonical?.deletedAt, updatedAt)
      : null;

  const rawVersion = Number(opts?.docVersion ?? canonical?.docVersion ?? 1);
  const docVersion =
    Number.isFinite(rawVersion) && rawVersion >= 1 ? Math.floor(rawVersion) : 1;

  const ownerName = clampString(canonical?.ownerName, 80, "");
  const ownerPhone = clampString(canonical?.ownerPhone, 32, "");
  const ownerEmail = clampString(
    canonical?.ownerEmail || canonical?.criteriiFormular?.email,
    96,
    ""
  );
  const hasExplicitAgentField = Object.prototype.hasOwnProperty.call(canonical || {}, "agent");
  const hasExplicitAgentUidField = Object.prototype.hasOwnProperty.call(canonical || {}, "agentUid");
  const agent = clampString(
    hasExplicitAgentField
      ? canonical?.agent
      : canonical?.agent || canonical?.author || canonical?.createdByName,
    80,
    ""
  );
  const agentUid = clampString(
    hasExplicitAgentUidField
      ? canonical?.agentUid
      : canonical?.agentUid || canonical?.createdByUid,
    128,
    ""
  );
  const author = clampString(canonical?.author || canonical?.createdByName || agent, 80, "");
  const createdByUid = clampString(canonical?.createdByUid, 128, "");
  const source = clampString(canonical?.source, 64, "");
  const url = clampString(canonical?.url, 512, "");
  const coverThumbUrl = resolveCoverThumbUrl(canonical || {});

  const cf = canonical?.criteriiFormular;
  const firstSelectedContact = Array.isArray(cf?.selectedContacts) ? cf.selectedContacts[0] : undefined;
  const zoneList = extractCompactZoneList(canonical || {}, zone);
  const clientProfile = extractCompactClientProfile(canonical || {});
  const minBudget = clampString(cf?.minBudget ?? canonical?.minBudget, 24, "");
  const maxBudget = clampString(cf?.maxBudget ?? canonical?.maxBudget, 24, "");
  const contactId = clampString(canonical?.contactId ?? firstSelectedContact?.id, 64, "");
  const rawContactCode = clampString(
    canonical?.contactCode ?? firstSelectedContact?.code,
    24,
    ""
  ).replace(/^#/, "");
  const contactCode = normalizeContactCode(rawContactCode) || rawContactCode;
  const rawAgentCode = clampString(cf?.agentCode ?? canonical?.agentCode, 24, "").replace(/^#/, "");
  const agentCode = normalizeStaffCode(rawAgentCode) || rawAgentCode;
  const { interesatDePropertyIds, interesatDeProperties } =
    extractCompactInteresatDeProperties(canonical || {});

  const cleanPhoneDigits = ownerPhone.replace(/\D+/g, "");
  const rawSearchParts: Array<unknown> = [
    propertyId,
    sourcePropertyId,
    ownerPhone,
    cleanPhoneDigits,
    ownerName,
    ownerEmail,
    zone,
    ...zoneList,
    priceNumeric > 0 ? String(Math.round(priceNumeric)) : "",
    title,
    city,
    categoria,
    transactionType,
    agent,
    agentCode,
    contactCode,
    clientProfile,
    ...interesatDeProperties.flatMap((p) => [p.code, p.title]),
    rooms ? `${rooms} camere` : "",
    compartimentare,
  ];

  const prefixSourceParts: Array<unknown> = [
    propertyId,
    sourcePropertyId,
    cleanPhoneDigits,
    ownerName,
    zone,
    ...zoneList,
    title,
  ];

  const searchTokens = buildSearchTokens(rawSearchParts, MAX_SEARCH_TOKENS, prefixSourceParts);

  const sourceLeadId = clampString(canonical?.sourceLeadId, 128, "");
  const convertedCerereId = clampString(canonical?.convertedCerereId, 128, "");

  // Compact internal CRM location fields (so Properties Map View reflects Details > Location immediately)
  const localizareCrm = canonical?.extractedData?.crmData?.detaliiGenerale?.localizare;
  const parseSummaryCoord = (raw: unknown): number | undefined => {
    if (raw === null || raw === undefined || raw === "") return undefined;
    const n = Number(String(raw).trim().replace(",", "."));
    return Number.isFinite(n) && n !== 0 ? Number(n.toFixed(6)) : undefined;
  };
  const summaryLat =
    parseSummaryCoord(cf?.latitude) ??
    parseSummaryCoord(canonical?.latitude) ??
    parseSummaryCoord(canonical?.lat) ??
    parseSummaryCoord(localizareCrm?.lat) ??
    parseSummaryCoord(localizareCrm?.latitude);
  const summaryLng =
    parseSummaryCoord(cf?.longitude) ??
    parseSummaryCoord(canonical?.longitude) ??
    parseSummaryCoord(canonical?.lng) ??
    parseSummaryCoord(localizareCrm?.lng) ??
    parseSummaryCoord(localizareCrm?.longitude);
  const summaryApproxLat =
    parseSummaryCoord(cf?.approxLatitude) ??
    parseSummaryCoord(canonical?.approxLat) ??
    parseSummaryCoord(canonical?.approxLatitude) ??
    parseSummaryCoord(localizareCrm?.approxLat);
  const summaryApproxLng =
    parseSummaryCoord(cf?.approxLongitude) ??
    parseSummaryCoord(canonical?.approxLng) ??
    parseSummaryCoord(canonical?.approxLongitude) ??
    parseSummaryCoord(localizareCrm?.approxLng);
  const rawSummaryRadius = Number(
    cf?.approxRadius ?? canonical?.approxRadius ?? localizareCrm?.approxRadius ?? NaN
  );
  const summaryApproxRadius =
    Number.isFinite(rawSummaryRadius) && rawSummaryRadius > 0
      ? Math.round(rawSummaryRadius)
      : undefined;
  const rawLocPubMode = String(
    cf?.locationPublishMode ??
      canonical?.locationPublishMode ??
      localizareCrm?.publicareLocalizare ??
      localizareCrm?.locationPublishMode ??
      ""
  )
    .trim()
    .toLowerCase();
  const summaryLocationPublishMode: "none" | "approximate" | "exact" | undefined =
    rawLocPubMode === "exact" || rawLocPubMode === "approximate" || rawLocPubMode === "none"
      ? rawLocPubMode
      : undefined;
  const summarySector = clampString(
    cf?.sector ?? canonical?.sector ?? localizareCrm?.sector,
    32,
    ""
  );
  const summaryStrada = clampString(
    cf?.strada ?? canonical?.strada ?? localizareCrm?.strada,
    80,
    ""
  );
  const summaryNumar = clampString(
    cf?.numar ?? canonical?.numar ?? localizareCrm?.numar,
    24,
    ""
  );
  const summaryBloc = clampString(
    cf?.bloc ?? canonical?.bloc ?? localizareCrm?.bloc,
    24,
    ""
  );

  const disponibilitate = extractLeadAvailabilityDate(canonical);

  const summary: LeadSummary = {
    id,
    ...(tenantId && !isSharedLead ? { tenantId } : {}),
    propertyId,
    ...(sourcePropertyId ? { sourcePropertyId } : {}),
    ...(sharedLeadId ? { sharedLeadId } : {}),
    ...(sourceGlobalId && !isSharedLead ? { sourceGlobalId } : {}),
    ...(sourceLeadId ? { sourceLeadId } : {}),
    ...(convertedCerereId ? { convertedCerereId } : {}),
    url,
    ...(normalizedSourceUrl ? { normalizedSourceUrl } : {}),
    ...(origin ? { origin } : {}),
    ...(typeof isDetached === "boolean" ? { isDetached } : {}),
    title,
    zone,
    ...(zoneList.length > 0 ? { zoneList } : {}),
    ...(clientProfile ? { clientProfile } : {}),
    ...(disponibilitate ? { disponibilitate } : {}),
    ...(minBudget ? { minBudget } : {}),
    ...(maxBudget ? { maxBudget } : {}),
    ...(contactId ? { contactId } : {}),
    ...(contactCode ? { contactCode } : {}),
    ...(agentCode ? { agentCode } : {}),
    ...(interesatDePropertyIds.length > 0 ? { interesatDePropertyIds } : {}),
    ...(interesatDeProperties.length > 0 ? { interesatDeProperties } : {}),
    city,
    price: rawPrice,
    priceNumeric,
    currency,
    transactionType,
    categoria,
    status: normalizedStatus,
    leadType: clampString(canonical?.leadType, 32, entityKind === "property" ? "Proprietar" : ""),
    entityKind,
    rooms,
    usefulArea,
    compartimentare,
    floor,
    constructieBuckets,
    ...(olxCategoryId ? { olxCategoryId } : {}),
    coverThumbUrl,
    ownerName,
    ownerPhone,
    agent,
    agentUid,
    author,
    ...(createdByUid ? { createdByUid } : {}),
    source,
    isSharedLead,
    publishedAt,
    createdAt,
    updatedAt,
    lastMovedAt,
    ...(summaryLat !== undefined && summaryLng !== undefined
      ? { lat: summaryLat, lng: summaryLng }
      : {}),
    ...(summaryApproxLat !== undefined && summaryApproxLng !== undefined
      ? { approxLat: summaryApproxLat, approxLng: summaryApproxLng }
      : {}),
    ...(summaryApproxRadius !== undefined ? { approxRadius: summaryApproxRadius } : {}),
    ...(summaryLocationPublishMode ? { locationPublishMode: summaryLocationPublishMode } : {}),
    ...(summarySector ? { sector: summarySector } : {}),
    ...(summaryStrada ? { strada: summaryStrada } : {}),
    ...(summaryNumar ? { numar: summaryNumar } : {}),
    ...(summaryBloc ? { bloc: summaryBloc } : {}),
    deletedAt,
    docVersion,
    searchTokens,
    isSummary: true,
  };

  // Enforce strict <= 2.5 KB UTF-8 ceiling deterministically
  if (estimateUtf8Bytes(summary) > MAX_SUMMARY_BYTES) {
    summary.url = summary.url.slice(0, 240);
    if (summary.normalizedSourceUrl && summary.normalizedSourceUrl.length > 180) {
      summary.normalizedSourceUrl = summary.normalizedSourceUrl.slice(0, 180);
    }
    summary.coverThumbUrl = summary.coverThumbUrl.slice(0, 240);
    summary.title = summary.title.slice(0, 120);
    if (summary.clientProfile && summary.clientProfile.length > 64) {
      summary.clientProfile = summary.clientProfile.slice(0, 64);
    }
    if (summary.zoneList && summary.zoneList.length > 3) {
      summary.zoneList = summary.zoneList.slice(0, 3);
    }
    if (summary.interesatDeProperties && summary.interesatDeProperties.length > 0) {
      summary.interesatDeProperties = summary.interesatDeProperties.slice(0, 5).map((p) => ({
        id: p.id,
        code: p.code,
        title: p.title.slice(0, 48),
      }));
    }
    while (summary.searchTokens.length > 0 && estimateUtf8Bytes(summary) > MAX_SUMMARY_BYTES) {
      summary.searchTokens.pop();
    }
    while (
      summary.interesatDeProperties &&
      summary.interesatDeProperties.length > 1 &&
      estimateUtf8Bytes(summary) > MAX_SUMMARY_BYTES
    ) {
      summary.interesatDeProperties.pop();
    }
  }

  return summary;
}

/**
 * Adapts a `LeadSummary` document into a `Lead`-compatible list/card object for UI consumers
 * (`LeadCard`, `LeadList`, `olxFilterUtils`, `agencyMarketService`) while marking `isSummary: true`
 * so detail views know to lazily hydrate the full canonical document on open.
 */
export function summaryToLeadRecord<T extends Record<string, any> = Record<string, any>>(
  summary: LeadSummary & Record<string, any>
): T {
  const coverImage = summary.coverThumbUrl || summary.coverImage || undefined;
  return {
    ...summary,
    coverImage,
    camere: summary.rooms || undefined,
    suprafataUtila: summary.usefulArea || undefined,
    isSummary: true,
  } as unknown as T;
}

/**
 * Returns true if the given lead object is a slim summary projection that has not yet been
 * hydrated with the full canonical document (`extractedData` / `images` / `notes`).
 */
export function isSummaryLeadRecord(lead: unknown): boolean {
  if (!lead || typeof lead !== "object") return false;
  const rec = lead as Record<string, any>;
  if (rec.isSummary === true && !rec.extractedData) {
    return true;
  }
  return false;
}

/**
 * Returns true when a lead/property requires canonical hydration via `leadsService.getLead(id)`:
 * either because it is a slim `leads_summary` projection OR because it is an unedited 1:1
 * Global Pool agency pointer (`isDetached === false`) whose global base has not yet been merged.
 */
export function needsCanonicalHydration(lead: unknown): boolean {
  if (!lead || typeof lead !== "object") return false;
  if (isSummaryLeadRecord(lead)) return true;
  const rec = lead as Record<string, any>;
  if (
    rec.isDetached === false &&
    Boolean(rec.sourceGlobalId || rec.sharedLeadId) &&
    rec._globalHydrated !== true
  ) {
    return true;
  }
  return false;
}

/**
 * Pure, deterministic checksum across all critical summary fields for parity reconciliation
 * between canonical `leads` and `leads_summary` (and `platform_shared_leads` vs summary).
 */
export function computeSummaryParityChecksum(summary: LeadSummary): string {
  const canonicalPayload = JSON.stringify([
    summary.id || "",
    summary.tenantId || "",
    summary.propertyId || "",
    summary.title || "",
    summary.zone || "",
    summary.city || "",
    summary.price || "",
    summary.priceNumeric || 0,
    summary.transactionType || "",
    summary.categoria || "",
    summary.status || "",
    summary.entityKind || "",
    summary.rooms || "",
    summary.usefulArea || 0,
    summary.compartimentare || "",
    summary.floor || "",
    [...(summary.constructieBuckets || [])].sort(),
    summary.coverThumbUrl || "",
    summary.ownerName || "",
    summary.ownerPhone || "",
    summary.agent || "",
    summary.clientProfile || "",
    summary.disponibilitate || "",
    summary.minBudget || "",
    summary.maxBudget || "",
    summary.contactId || "",
    summary.interesatDePropertyIds || [],
    summary.deletedAt || null,
    summary.docVersion || 1,
  ]);

  // Dual 32-bit FNV-1a for collision-resistant deterministic 16-char hex digest (browser & Node safe)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canonicalPayload.length; i++) {
    const ch = canonicalPayload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i & 0xff) << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const p2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `${p1}${p2}`;
}
