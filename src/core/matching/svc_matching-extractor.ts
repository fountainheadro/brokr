import type { Lead } from "../../services/leadsService";
import { getRecordTransactionSection } from "../../utils/leadClassificationUtils";
import { derivePropertyCriteriaStateFromLead } from "../../utils/criteriaStateDerivation";
import { isPlaceholderText } from "../../utils/criteriaValueParsers";
import {
  clampApproximateRadius,
  normalizeLocationPublishMode,
} from "../../utils/locationPrivacyUtils";
import type { PropertyCriteriaFormState } from "../crm/cfg_property-criteria";
import { getHeightRegimeStories } from "../geo/utl_height-regime";
import { getMatchingCatalog } from "./cfg_matching-catalog";
import type {
  MatchingAttributeDefinition,
  MatchingEntitySnapshot,
  MatchingNumericRangeValue,
  MatchingScope,
  MatchingTenantProfilePropertyValue,
  MatchingWorkspaceCerereSummary,
  MatchingWorkspacePropertySummary,
} from "./typ_matching";

/**
 * Normalizes a string for exact diacritic-insensitive, case-insensitive comparison.
 * Does NOT perform fuzzy matching.
 */
export function normalizeMatchingToken(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  return String(raw)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parses numeric values from Romanian CRM strings such as:
 * "1.500 €", "650 EUR/lună", "120.000", "2 luni", "12 luni", "2 locuri", "Fără" -> 0.
 */
export function parseMatchingNumber(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str || isPlaceholderText(str)) return null;

  const norm = normalizeMatchingToken(str);
  if (norm === "fara" || norm === "nu" || norm === "niciunul" || norm === "0") {
    return 0;
  }

  // Match first numeric token supporting dot/space thousands separators and comma/dot decimals
  const match = str.match(/-?\d[\d.\s]*(?:,\d+)?/);
  if (!match) return null;

  let token = match[0].replace(/\s+/g, "");
  if (token.includes(".") && token.includes(",")) {
    // Format like 1.250,50
    token = token.replace(/\./g, "").replace(",", ".");
  } else if (token.includes(",")) {
    // Format like 65,5 or 1,500
    const parts = token.split(",");
    if (parts.length === 2 && parts[1].length === 3 && parts[0].length <= 3) {
      token = parts.join("");
    } else {
      token = token.replace(",", ".");
    }
  } else if (token.includes(".")) {
    // Dot thousands separator (e.g. "1.500", "120.000") vs decimal (e.g. "65.5")
    const dotParts = token.split(".");
    if (dotParts.length > 2 || (dotParts.length === 2 && dotParts[1].length === 3)) {
      token = dotParts.join("");
    }
  }

  const num = Number(token);
  return Number.isFinite(num) ? num : null;
}

/**
 * Parses boolean values cleanly while preserving `false` as a valid filled value.
 */
export function parseMatchingBoolean(raw: unknown): boolean | null {
  if (typeof raw === "boolean") return raw;
  if (raw === null || raw === undefined) return null;
  const norm = normalizeMatchingToken(raw);
  if (!norm || isPlaceholderText(raw)) return null;
  if (norm === "da" || norm === "true" || norm === "yes" || norm === "1") return true;
  if (norm === "nu" || norm === "false" || norm === "no" || norm === "0" || norm === "fara") {
    return false;
  }
  return null;
}

function toCleanStringList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
      const str = String(item ?? "").trim();
      if (!str || isPlaceholderText(str)) continue;
      const norm = normalizeMatchingToken(str);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      out.push(str);
    }
    return out;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed || isPlaceholderText(trimmed)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const part of trimmed.split(/[,;]+/)) {
      const cleaned = part.trim();
      if (!cleaned || isPlaceholderText(cleaned)) continue;
      const norm = normalizeMatchingToken(cleaned);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      out.push(cleaned);
    }
    return out;
  }
  return [];
}

function cleanSingleText(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str || isPlaceholderText(str)) return null;
  return str;
}

function hasExplicitBuildingType(lead: Lead): boolean {
  const cf = lead.criteriiFormular;
  const crmCat = lead.extractedData?.crmData?.detaliiGenerale?.categoria;
  return Boolean(
    cleanSingleText(cf?.buildingType) ||
      cleanSingleText(lead.buildingType) ||
      cleanSingleText(crmCat) ||
      cleanSingleText(lead.categoria)
  );
}

function hasExplicitCity(lead: Lead, criteria: PropertyCriteriaFormState): boolean {
  const cf = lead.criteriiFormular;
  const savedPres = (lead.extractedData as any)?.presentationSections?.configuratie;
  const crmOras = (lead.extractedData?.crmData?.detaliiGenerale?.localizare as any)?.oras;
  return Boolean(
    cleanSingleText(cf?.propertyCity) ||
      cleanSingleText(savedPres?.["Oraș"]) ||
      cleanSingleText(crmOras) ||
      criteria.zoneList.length > 0
  );
}

function extractNumericRange(minRaw: unknown, maxRaw: unknown): MatchingNumericRangeValue | null {
  const min = parseMatchingNumber(minRaw);
  const max = parseMatchingNumber(maxRaw);
  if (min === null && max === null) return null;
  return { min, max };
}

function extractCererePriceValue(
  lead: Lead,
  criteria: PropertyCriteriaFormState
): number | MatchingNumericRangeValue | null {
  const minBudget = parseMatchingNumber(criteria.minBudget || lead.minBudget);
  const maxBudget = parseMatchingNumber(criteria.pret || criteria.maxBudget || lead.maxBudget || lead.price);
  if (minBudget !== null && maxBudget !== null) {
    return { min: minBudget, max: maxBudget };
  }
  if (maxBudget !== null) {
    return maxBudget;
  }
  if (minBudget !== null) {
    return { min: minBudget, max: null };
  }
  return null;
}

function extractAttributeValueFromCriteria(
  attr: MatchingAttributeDefinition,
  role: "cerere" | "property",
  lead: Lead,
  criteria: PropertyCriteriaFormState
): unknown {
  const fieldSpec = role === "cerere" ? attr.cerereSourceField : attr.propertySourceField;

  // Special handling for buildingType so unfilled cereri do not receive fabricated defaults
  if (fieldSpec === "buildingType") {
    if (!hasExplicitBuildingType(lead)) return null;
    return cleanSingleText(criteria.buildingType);
  }

  // Special handling for propertyCity so unfilled cereri do not receive fabricated defaults
  if (fieldSpec === "propertyCity") {
    if (!hasExplicitCity(lead, criteria)) return null;
    return cleanSingleText(criteria.propertyCity);
  }

  // Special handling for price (supports max budget or min..max budget on Cerere)
  if (fieldSpec === "pret") {
    if (role === "cerere") {
      return extractCererePriceValue(lead, criteria);
    }
    return parseMatchingNumber(criteria.pret || lead.price);
  }

  // Special handling for totalFloors formatted as S4+D+P+10E+2Er+2M
  if (fieldSpec === "totalFloors") {
    const stories = getHeightRegimeStories(criteria.totalFloors);
    if (stories !== null) return stories;
    return parseMatchingNumber(criteria.totalFloors);
  }

  // Numeric range fields on Cerere ("minField..maxField")
  if (fieldSpec.includes("..")) {
    const [minField, maxField] = fieldSpec.split("..");
    const criteriaRecord = criteria as unknown as Record<string, unknown>;
    return extractNumericRange(criteriaRecord[minField], criteriaRecord[maxField]);
  }

  // Tenant profile compatibility (accepted + excluded lists on Property)
  if (attr.valueType === "tenant_profile") {
    if (role === "cerere") {
      const list = toCleanStringList(criteria.chiriasDoritProfil);
      return list.length > 0 ? list : null;
    }
    const accepted = toCleanStringList(criteria.chiriasDoritProfil);
    const excluded = toCleanStringList(criteria.chiriasDoritCategoriiEvitat);
    if (accepted.length === 0 && excluded.length === 0) return null;
    const val: MatchingTenantProfilePropertyValue = { accepted, excluded };
    return val;
  }

  // Sale acquisition compatibility (supports combined pipe-separated fields)
  if (attr.valueType === "sale_acquisition") {
    const fields = fieldSpec.split("|").map((s) => s.trim()).filter(Boolean);
    const criteriaRecord = criteria as unknown as Record<string, unknown>;
    const combined: string[] = [];
    const seen = new Set<string>();
    for (const f of fields) {
      for (const token of toCleanStringList(criteriaRecord[f])) {
        const norm = normalizeMatchingToken(token);
        if (norm && !seen.has(norm)) {
          seen.add(norm);
          combined.push(token);
        }
      }
    }
    return combined.length > 0 ? combined : null;
  }

  const criteriaRecord = criteria as unknown as Record<string, unknown>;
  const raw = criteriaRecord[fieldSpec];

  switch (attr.valueType) {
    case "numeric":
    case "numeric_range":
      return parseMatchingNumber(raw);

    case "boolean":
      return parseMatchingBoolean(raw);

    case "multi_select": {
      const list = toCleanStringList(raw);
      return list.length > 0 ? list : null;
    }

    case "single_select":
    case "text":
    case "tenant_pets":
    case "tenant_smokers":
      return cleanSingleText(raw);

    default:
      return cleanSingleText(raw);
  }
}

export function resolveLeadMatchingScope(lead: Partial<Lead>): MatchingScope {
  return getRecordTransactionSection(lead) === "Inchiriere" ? "rent" : "sale";
}

/**
 * Extracts a canonical MatchingEntitySnapshot directly from an existing CRM Lead
 * (either a Cerere or a Property) without duplicating underlying CRM storage.
 */
export function extractMatchingSnapshotFromLead(
  scope: MatchingScope,
  role: "cerere" | "property",
  lead: Lead
): MatchingEntitySnapshot {
  const catalog = getMatchingCatalog(scope);
  const criteria = derivePropertyCriteriaStateFromLead(lead);
  const values: Record<string, unknown> = {};

  for (const attr of catalog.attributes) {
    values[attr.id] = extractAttributeValueFromCriteria(attr, role, lead, criteria);
  }

  return {
    id: String(lead.id || lead.propertyId || "").trim(),
    scope,
    values,
  };
}

export function countFilledSnapshotAttributes(snapshot: MatchingEntitySnapshot): number {
  let count = 0;
  for (const val of Object.values(snapshot.values)) {
    if (isMatchingValueFilled(val)) count += 1;
  }
  return count;
}

export function isMatchingValueFilled(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  if (typeof val === "boolean") return true; // false is a valid filled value!
  if (typeof val === "number") return Number.isFinite(val);
  if (typeof val === "string") return val.trim().length > 0 && !isPlaceholderText(val);
  if (Array.isArray(val)) return val.length > 0;
  if (typeof val === "object") {
    const rec = val as Record<string, unknown>;
    if ("min" in rec || "max" in rec) {
      return rec.min !== null && rec.min !== undefined
        ? true
        : rec.max !== null && rec.max !== undefined;
    }
    if ("accepted" in rec || "excluded" in rec) {
      const acc = Array.isArray(rec.accepted) ? rec.accepted.length : 0;
      const exc = Array.isArray(rec.excluded) ? rec.excluded.length : 0;
      return acc > 0 || exc > 0;
    }
  }
  return false;
}

function resolveLeadAgentName(lead: Lead): string {
  const fromCriteria = cleanSingleText(lead.criteriiFormular?.agentName);
  if (fromCriteria) return fromCriteria;
  return cleanSingleText(lead.agent) || "";
}

function parseOptionalCoord(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw !== 0 ? raw : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim().replace(",", ".");
    if (!trimmed) return null;
    const num = Number(trimmed);
    return Number.isFinite(num) && num !== 0 ? num : null;
  }
  return null;
}

function formatBudgetAmountForMatching(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const cleanNumStr = trimmed
    .replace(/[€\s]/g, "")
    .replace(/eur/gi, "")
    .replace(/,/g, ".");
  const parsed = Number(cleanNumStr.replace(/\.(?=\d{3}(?:\D|$))/g, ""));
  if (Number.isFinite(parsed) && parsed > 0 && /^[\d.,\s€eur]+$/i.test(trimmed)) {
    return parsed >= 10000
      ? Math.round(parsed).toLocaleString("ro-RO")
      : String(Math.round(parsed));
  }
  return trimmed.replace(/\s*€\s*$/, "").trim();
}

export function buildCererePriceRangeDisplay(params: {
  priceMin?: string | null;
  priceMax?: string | null;
  directPrice?: string | null;
}): string {
  const priceMin = cleanSingleText(params.priceMin);
  const priceMax = cleanSingleText(params.priceMax);
  const directPrice = cleanSingleText(params.directPrice);

  if (priceMin && priceMax) {
    const fMin = formatBudgetAmountForMatching(priceMin);
    const fMax = formatBudgetAmountForMatching(priceMax);
    return `${fMin} - ${fMax} €`;
  }
  if (priceMin && !priceMax) {
    if (directPrice && directPrice !== priceMin && !/[-–]/.test(directPrice)) {
      const fMin = formatBudgetAmountForMatching(priceMin);
      const fMax = formatBudgetAmountForMatching(directPrice);
      if (fMax && fMax !== fMin) {
        return `${fMin} - ${fMax} €`;
      }
    }
    const fMin = formatBudgetAmountForMatching(priceMin);
    return `de la ${fMin} €`;
  }
  if (!priceMin && priceMax) {
    const fMax = formatBudgetAmountForMatching(priceMax);
    return `până la ${fMax} €`;
  }
  if (directPrice) {
    if (/[-–]/.test(directPrice)) {
      return /€|eur/i.test(directPrice)
        ? directPrice.replace(/\s*\b(?:eur|euro)\b/gi, " €").replace(/\s{2,}/g, " ").trim()
        : `${directPrice} €`;
    }
    if (/\d/.test(directPrice)) {
      const fMax = formatBudgetAmountForMatching(directPrice);
      return fMax ? `până la ${fMax} €` : directPrice;
    }
    return directPrice;
  }
  return "Preț la cerere";
}

/**
 * Resolves the stable Matching entity ID for a Cerere group using:
 * - `RM<n>` for rent (Închirieri)
 * - `SM<n>` for sale (Vânzări)
 */
export function resolveMatchingGroupCode(
  scope: MatchingScope,
  cerereCode?: string | null,
  fallbackSequence = 1
): string {
  const prefix = scope === "rent" ? "RM" : "SM";
  const cleaned = String(cerereCode || "")
    .trim()
    .replace(/^#+/, "");

  const prefixedMatch = cleaned.match(/^(?:RR|SR|RM|SM|R|C)0*(\d+)$/i);
  if (prefixedMatch && prefixedMatch[1]) {
    const num = parseInt(prefixedMatch[1], 10);
    if (Number.isFinite(num) && num >= 1) {
      return `${prefix}${num}`;
    }
  }

  const trailingDigitsMatch = cleaned.match(/(\d+)$/);
  if (trailingDigitsMatch && trailingDigitsMatch[1]) {
    const num = parseInt(trailingDigitsMatch[1], 10);
    if (Number.isFinite(num) && num >= 1) {
      return `${prefix}${num}`;
    }
  }

  const safeFallback =
    Number.isFinite(fallbackSequence) && fallbackSequence >= 1
      ? Math.floor(fallbackSequence)
      : 1;
  return `${prefix}${safeFallback}`;
}

function resolveLeadPrimaryContactId(lead: Lead): string {
  const raw = lead as unknown as Record<string, any>;
  const cf = (raw.criteriiFormular || {}) as Record<string, any>;
  const firstSelected =
    Array.isArray(cf.selectedContacts) && cf.selectedContacts.length > 0
      ? cf.selectedContacts[0]
      : null;
  const firstCfId =
    Array.isArray(cf.contactIds) && cf.contactIds.length > 0 ? cf.contactIds[0] : "";
  const firstLeadId =
    Array.isArray(raw.contactIds) && raw.contactIds.length > 0 ? raw.contactIds[0] : "";
  return (
    cleanSingleText(cf.contactId) ||
    cleanSingleText(firstSelected?.id) ||
    cleanSingleText(raw.contactId) ||
    cleanSingleText(firstCfId) ||
    cleanSingleText(firstLeadId) ||
    ""
  );
}

function resolveLeadAgentId(lead: Lead): string {
  const raw = lead as unknown as Record<string, any>;
  const cf = (raw.criteriiFormular || {}) as Record<string, any>;
  return (
    cleanSingleText(cf.agentId) ||
    cleanSingleText(raw.agentId) ||
    cleanSingleText(lead.agentUid) ||
    ""
  );
}

function serializeSummaryTimestamp(raw: unknown): string | undefined {
  if (!raw) return undefined;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed && !Number.isNaN(Date.parse(trimmed)) ? trimmed : undefined;
  }
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return new Date(raw).toISOString();
  }
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? undefined : raw.toISOString();
  }
  if (typeof raw === "object") {
    const rec = raw as { toDate?: () => Date; toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof rec.toDate === "function") {
      const d = rec.toDate();
      return d && !Number.isNaN(d.getTime()) ? d.toISOString() : undefined;
    }
    if (typeof rec.toMillis === "function") {
      const ms = rec.toMillis();
      return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
    }
    if (typeof rec.seconds === "number") {
      const ms = rec.seconds * 1000 + Math.floor((rec.nanoseconds || 0) / 1_000_000);
      return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
    }
  }
  return undefined;
}

export function buildCerereSummary(
  lead: Lead,
  stats: {
    filledAttributesCount: number;
    eligibleCount: number;
    eliminatedCount: number;
    scope?: MatchingScope;
    matchingSequence?: number;
  }
): MatchingWorkspaceCerereSummary {
  const criteria = derivePropertyCriteriaStateFromLead(lead);
  const code = String(lead.propertyId || lead.id || "").trim();
  const resolvedScope: MatchingScope = stats.scope || resolveLeadMatchingScope(lead);
  const matchingCode = resolveMatchingGroupCode(
    resolvedScope,
    code,
    stats.matchingSequence || 1
  );
  const zoneList =
    criteria.zoneList.length > 0
      ? criteria.zoneList
      : cleanSingleText(lead.zone)
        ? String(lead.zone)
            .split(/[,;]+/)
            .map((z) => z.trim())
            .filter(Boolean)
        : [];
  const zone = zoneList.join(", ");
  const city = cleanSingleText(criteria.propertyCity) || cleanSingleText(lead.city) || "";
  const priceMin = cleanSingleText(criteria.minBudget) || cleanSingleText(lead.minBudget) || "";
  const priceMax = cleanSingleText(criteria.maxBudget) || cleanSingleText(lead.maxBudget) || "";
  const directPrice = cleanSingleText(criteria.pret) || cleanSingleText(lead.price) || "";
  const price = directPrice || priceMax || priceMin || "";
  const priceRange = buildCererePriceRangeDisplay({
    priceMin,
    priceMax,
    directPrice,
  });
  const rooms =
    criteria.selectedRooms.length > 0
      ? criteria.selectedRooms.join(", ")
      : cleanSingleText(lead.rooms) || "";
  const contactId = resolveLeadPrimaryContactId(lead);
  const agentId = resolveLeadAgentId(lead);
  const createdAt = serializeSummaryTimestamp(lead.createdAt);
  const updatedAt = serializeSummaryTimestamp(lead.updatedAt) || createdAt;

  return {
    id: String(lead.id || code),
    code,
    matchingCode,
    title: cleanSingleText(lead.title) || `Cerere ${code}`,
    ...(contactId ? { contactId } : {}),
    clientName: criteria.clientName || cleanSingleText(lead.ownerName) || "Client nespecificat",
    clientPhone: criteria.clientPhone || cleanSingleText(lead.ownerPhone) || "",
    ...(agentId ? { agentId } : {}),
    agentName: resolveLeadAgentName(lead),
    city,
    zone,
    zoneList,
    price,
    ...(priceMin ? { priceMin } : {}),
    ...(priceMax ? { priceMax } : {}),
    priceRange,
    rooms,
    status: String(lead.status || "Nou"),
    filledAttributesCount: stats.filledAttributesCount,
    eligibleCount: stats.eligibleCount,
    eliminatedCount: stats.eliminatedCount,
    ...(createdAt ? { createdAt } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

export function sanitizeSafeMatchingMediaUrl(raw: unknown): string {
  const cleaned = cleanSingleText(raw);
  if (!cleaned) return "";
  if (cleaned.startsWith("/") && !cleaned.startsWith("//")) {
    return cleaned;
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return cleaned;
    }
  } catch {
    return "";
  }
  return "";
}

export function buildPropertySummary(lead: Lead): MatchingWorkspacePropertySummary {
  const criteria = derivePropertyCriteriaStateFromLead(lead);
  const code = String(lead.propertyId || lead.id || "").trim();
  const zoneList =
    criteria.zoneList.length > 0
      ? criteria.zoneList
      : cleanSingleText(lead.zone)
        ? String(lead.zone)
            .split(/[,;]+/)
            .map((z) => z.trim())
            .filter(Boolean)
        : [];
  const zone = zoneList.join(", ");
  const city = cleanSingleText(criteria.propertyCity) || cleanSingleText(lead.city) || "";
  const price = cleanSingleText(criteria.pret) || cleanSingleText(lead.price) || "";
  const rooms =
    criteria.selectedRooms.length > 0
      ? criteria.selectedRooms.join(", ")
      : cleanSingleText(lead.rooms) || "";
  const usefulArea =
    cleanSingleText(criteria.suprafataUtila) ||
    (lead.usefulArea ? `${lead.usefulArea} mp` : "");
  const floor =
    criteria.selectedFloors.length > 0
      ? criteria.selectedFloors.join(", ")
      : cleanSingleText(lead.floor) || "";
  const coverThumbUrl =
    sanitizeSafeMatchingMediaUrl(lead.coverThumbUrl) ||
    (Array.isArray(lead.images) && lead.images.length > 0
      ? sanitizeSafeMatchingMediaUrl(lead.images[0])
      : "");

  const crmLoc = (lead.extractedData?.crmData?.detaliiGenerale?.localizare || {}) as Record<
    string,
    unknown
  >;
  const latitude =
    parseOptionalCoord(criteria.latitude) ??
    parseOptionalCoord((lead as any).latitude) ??
    parseOptionalCoord((lead as any).lat) ??
    parseOptionalCoord(crmLoc.lat) ??
    parseOptionalCoord(crmLoc.latitude);
  const longitude =
    parseOptionalCoord(criteria.longitude) ??
    parseOptionalCoord((lead as any).longitude) ??
    parseOptionalCoord((lead as any).lng) ??
    parseOptionalCoord(crmLoc.lng) ??
    parseOptionalCoord(crmLoc.longitude);
  const approxLatitude =
    parseOptionalCoord(criteria.approxLatitude) ??
    parseOptionalCoord((lead as any).approxLatitude) ??
    parseOptionalCoord((lead as any).approxLat) ??
    parseOptionalCoord(crmLoc.approxLat);
  const approxLongitude =
    parseOptionalCoord(criteria.approxLongitude) ??
    parseOptionalCoord((lead as any).approxLongitude) ??
    parseOptionalCoord((lead as any).approxLng) ??
    parseOptionalCoord(crmLoc.approxLng);
  const rawApproxRadius =
    parseOptionalCoord(criteria.approxRadius) ??
    parseOptionalCoord((lead as any).approxRadius) ??
    parseOptionalCoord(crmLoc.approxRadius);
  const approxRadius =
    rawApproxRadius !== null ? clampApproximateRadius(rawApproxRadius) : null;
  const locationPublishMode = normalizeLocationPublishMode(
    criteria.locationPublishMode ||
      (lead as any).locationPublishMode ||
      crmLoc.publicareLocalizare ||
      crmLoc.locationPublishMode
  );
  const sector =
    cleanSingleText(criteria.sector) ||
    cleanSingleText((lead as any).sector) ||
    cleanSingleText(crmLoc.sector) ||
    "";
  const strada =
    cleanSingleText(criteria.strada) ||
    cleanSingleText((lead as any).strada) ||
    cleanSingleText(crmLoc.strada) ||
    "";
  const numar =
    cleanSingleText(criteria.numar) ||
    cleanSingleText((lead as any).numar) ||
    cleanSingleText(crmLoc.numar) ||
    "";
  const bloc =
    cleanSingleText(criteria.bloc) ||
    cleanSingleText((lead as any).bloc) ||
    cleanSingleText(crmLoc.bloc) ||
    "";

  const contactId = resolveLeadPrimaryContactId(lead);
  const agentId = resolveLeadAgentId(lead);
  const createdAt = serializeSummaryTimestamp(lead.createdAt);
  const updatedAt = serializeSummaryTimestamp(lead.updatedAt) || createdAt;

  return {
    id: String(lead.id || code),
    code,
    title: cleanSingleText(lead.title) || `Proprietate ${code}`,
    ...(contactId ? { contactId } : {}),
    ownerName: criteria.clientName || cleanSingleText(lead.ownerName) || "",
    ownerPhone: criteria.clientPhone || cleanSingleText(lead.ownerPhone) || "",
    ...(agentId ? { agentId } : {}),
    agentName: resolveLeadAgentName(lead),
    city,
    ...(sector ? { sector } : {}),
    zone,
    zoneList,
    latitude,
    longitude,
    approxLatitude,
    approxLongitude,
    approxRadius,
    locationPublishMode,
    ...(strada ? { strada } : {}),
    ...(numar ? { numar } : {}),
    ...(bloc ? { bloc } : {}),
    price,
    rooms,
    usefulArea,
    floor,
    status: String(lead.status || "Disponibile"),
    coverThumbUrl,
    ...(createdAt ? { createdAt } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

/**
 * Computes the latest activity timestamp (epoch ms) for a Matching pair across
 * its decision, Cerere, and Property timestamps (returns 0 if unavailable).
 */
export function computeMatchingItemActivityMs(item: {
  decisionUpdatedAt?: string;
  cerere?: { createdAt?: string; updatedAt?: string };
  property?: { createdAt?: string; updatedAt?: string };
}): number {
  const parseMs = (raw?: string): number => {
    if (!raw) return 0;
    const ms = Date.parse(raw);
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  };
  const decisionMs = parseMs(item.decisionUpdatedAt);
  const cerereMs = Math.max(parseMs(item.cerere?.updatedAt), parseMs(item.cerere?.createdAt));
  const propertyMs = Math.max(parseMs(item.property?.updatedAt), parseMs(item.property?.createdAt));
  return Math.max(decisionMs, cerereMs, propertyMs);
}

