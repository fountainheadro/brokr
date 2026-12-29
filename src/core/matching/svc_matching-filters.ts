import type { Lead } from "../../services/leadsService";
import { matchesMultiLeadAgentFilter, type LeadAgentOption } from "../../utils/leadAgentFilterUtils";
import {
  extractNormalizedCategory,
  extractNormalizedCompartimentare,
  extractNormalizedConstructieBuckets,
  extractNormalizedFloor,
  extractNormalizedRooms,
  extractNumericPrice,
  extractNumericSurface,
  hasActiveOlxFilters,
  normalizeRoText,
  type LeadListSortOption,
  type OlxLeadFilters,
} from "../../utils/olxFilterUtils";
import {
  formatDateGroup,
  getPriceRange,
  getTimestampMs,
} from "../../utils/homeWorkspaceUtils";
import { resolveMatchingGroupCode } from "./svc_matching-extractor";
import {
  extractLeadAvailabilityDate,
  parseAvailabilityIsoDate,
} from "../../utils/availabilityDateUtils";
import type {
  MatchingAttributeEvaluation,
  MatchingNearMissItem,
  MatchingScope,
  MatchingWorkspaceCerereSummary,
  MatchingWorkspaceMatchItem,
} from "./typ_matching";

export interface MatchingFilterContext {
  scope: MatchingScope;
  leadsById: Map<string, Lead>;
  agentOptions?: LeadAgentOption[];
}

type FilterableMatchingPair = MatchingWorkspaceMatchItem | MatchingNearMissItem;

function findEvalAttr(
  attrs: readonly MatchingAttributeEvaluation[] | undefined,
  suffix: string
): MatchingAttributeEvaluation | undefined {
  if (!attrs) return undefined;
  return attrs.find((a) => a.attributeId.endsWith(suffix));
}

function parsePositiveNumber(raw: unknown): number {
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? raw : 0;
  if (typeof raw !== "string") return 0;
  const cleaned = raw.replace(/\s+/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", ".");
  const match = cleaned.match(/(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  const num = parseFloat(match[1]);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function extractRangeNumbers(value: unknown): number[] {
  if (value === null || value === undefined) return [];
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return [value];
  if (typeof value === "string") {
    const parsed = parsePositiveNumber(value);
    return parsed > 0 ? [parsed] : [];
  }
  if (typeof value === "object" && !Array.isArray(value)) {
    const rec = value as Record<string, unknown>;
    const out: number[] = [];
    if (typeof rec.min === "number" && rec.min > 0) out.push(rec.min);
    if (typeof rec.max === "number" && rec.max > 0) out.push(rec.max);
    return out;
  }
  return [];
}

function normalizeCategoryToken(raw: unknown): string {
  const norm = normalizeRoText(raw);
  if (!norm) return "";
  if (norm.includes("apartament") || norm.includes("garsonier") || norm.includes("studio")) {
    return "Apartament";
  }
  if (norm.includes("casa") || norm.includes("vila")) return "Casa/Vila";
  if (norm.includes("birou") || norm.includes("office")) return "Spatiu Birou";
  if (norm.includes("comercial") || norm.includes("magazin")) return "Spatiu Comercial";
  if (norm.includes("industrial") || norm.includes("hala") || norm.includes("depozit")) {
    return "Spatiu Industrial";
  }
  if (norm.includes("teren")) return "Teren";
  if (norm.includes("alte")) return "Alte proprietati";
  return "";
}

function normalizeRoomTokens(raw: unknown): string[] {
  const out = new Set<string>();
  const items = Array.isArray(raw) ? raw : [raw];
  for (const entry of items) {
    const str = normalizeRoText(entry);
    if (!str) continue;
    if (str.includes("garsonier") || str.includes("studio")) {
      out.add("1");
      continue;
    }
    const matches = str.matchAll(/(\d+)/g);
    for (const m of matches) {
      const n = parseInt(m[1], 10);
      if (n === 1) out.add("1");
      else if (n === 2) out.add("2");
      else if (n === 3) out.add("3");
      else if (n >= 4) out.add("4+");
    }
  }
  return Array.from(out);
}

function normalizeCompartimentareToken(raw: unknown): string {
  const norm = normalizeRoText(raw);
  if (!norm) return "";
  if (norm.includes("semidecomandat")) return "semidecomandat";
  if (norm.includes("nedecomandat")) return "nedecomandat";
  if (norm.includes("circular")) return "circular";
  if (norm.includes("decomandat")) return "decomandat";
  return "";
}

function normalizeConstructieBuckets(raw: unknown): string[] {
  const buckets = new Set<string>();
  const addYear = (year: number) => {
    if (!Number.isFinite(year) || year < 1800 || year > 2100) return;
    if (year < 1977) buckets.add("inainte-de-1977");
    else if (year >= 1977 && year < 1990) buckets.add("1977-1990");
    else if (year >= 1990 && year <= 2000) buckets.add("1990-2000");
    else if (year > 2000) buckets.add("dupa-2000");
  };

  if (typeof raw === "number") {
    addYear(raw);
  } else if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    const minY = typeof rec.min === "number" ? rec.min : null;
    const maxY = typeof rec.max === "number" ? rec.max : null;
    if (minY !== null && maxY !== null) {
      if (minY < 1977) buckets.add("inainte-de-1977");
      if (minY <= 1989 && maxY >= 1977) buckets.add("1977-1990");
      if (minY <= 2000 && maxY >= 1990) buckets.add("1990-2000");
      if (maxY > 2000) buckets.add("dupa-2000");
    } else if (minY !== null) {
      if (minY < 1977) buckets.add("inainte-de-1977");
      if (minY <= 1989) buckets.add("1977-1990");
      if (minY <= 2000) buckets.add("1990-2000");
      buckets.add("dupa-2000");
    } else if (maxY !== null) {
      buckets.add("inainte-de-1977");
      if (maxY >= 1977) buckets.add("1977-1990");
      if (maxY >= 1990) buckets.add("1990-2000");
      if (maxY > 2000) buckets.add("dupa-2000");
    }
  } else if (typeof raw === "string") {
    const norm = normalizeRoText(raw);
    const m = norm.match(/\b(19\d{2}|20\d{2})\b/);
    if (m) addYear(parseInt(m[1], 10));
  }
  return Array.from(buckets);
}

function normalizeFloorTokens(raw: unknown): string[] {
  const out = new Set<string>();
  const items = Array.isArray(raw) ? raw : [raw];
  for (const entry of items) {
    const norm = normalizeRoText(entry);
    if (!norm) continue;
    if (norm.includes("demisol") || norm === "d") {
      out.add("demisol");
      continue;
    }
    if (norm.includes("parter") || norm === "p") {
      out.add("parter");
      continue;
    }
    if (norm.includes("mansard")) {
      out.add("mansarda");
      continue;
    }
    if (/^fl_\d+$/.test(norm)) {
      const n = parseInt(norm.replace("fl_", ""), 10);
      out.add(n >= 10 ? "fl_10" : `fl_${n}`);
      continue;
    }
    const m = norm.match(/(?:etaj(?:ul)?\s*)?(\d+)/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n === 0) out.add("parter");
      else if (n >= 10) out.add("fl_10");
      else if (n >= 1 && n <= 9) out.add(`fl_${n}`);
    }
  }
  return Array.from(out);
}

function matchesSelectedZones(selectedZones: string[], rawHaystackParts: unknown[]): boolean {
  const fullHaystack = normalizeRoText(rawHaystackParts.filter(Boolean).join(" "))
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  if (!fullHaystack) return false;

  return selectedZones.some((rawZone) => {
    const zoneClean = normalizeRoText(rawZone);
    if (!zoneClean) return false;
    const variants = new Set<string>();
    const baseNoParens = zoneClean.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    if (baseNoParens) variants.add(baseNoParens.replace(/[^a-z0-9]+/g, " ").trim());
    const parenMatch = zoneClean.match(/\(([^)]+)\)/);
    if (parenMatch?.[1]) {
      variants.add(parenMatch[1].replace(/[^a-z0-9]+/g, " ").trim());
    }
    if (baseNoParens.startsWith("p-ta ") || baseNoParens.startsWith("p ta ")) {
      const rest = baseNoParens.replace(/^p[-\s]ta\s+/, "").trim();
      if (rest) {
        variants.add(`piata ${rest}`.replace(/[^a-z0-9]+/g, " ").trim());
        if (rest.length >= 4) variants.add(rest.replace(/[^a-z0-9]+/g, " ").trim());
      }
    }
    variants.add(zoneClean.replace(/[^a-z0-9]+/g, " ").trim());

    for (const variant of variants) {
      if (!variant) continue;
      const escaped = variant.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const wordRegex = new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`);
      if (wordRegex.test(fullHaystack)) return true;
    }
    return false;
  });
}

/**
 * Evaluates a Matching pair against the exact same `OlxLeadFilters` schema used in Cereri.
 */
export function matchesMatchingItemFilters(
  item: FilterableMatchingPair,
  filters: OlxLeadFilters,
  ctx: MatchingFilterContext
): boolean {
  if (!hasActiveOlxFilters(filters)) return true;

  const { scope, leadsById, agentOptions } = ctx;
  const cerereLead = leadsById.get(item.cerereId);
  const propertyLead = leadsById.get(item.propertyId);
  const evalAttrs = item.evaluation?.attributeDetails || [];

  // 1. Text de căutat
  if (filters.searchText.trim()) {
    const queryTokens = normalizeRoText(filters.searchText).split(" ").filter(Boolean);
    const matchingCode =
      item.cerere.matchingCode || resolveMatchingGroupCode(scope, item.cerere.code);
    const haystack = normalizeRoText(
      [
        matchingCode,
        item.cerere.code,
        item.cerere.title,
        item.cerere.clientName,
        item.cerere.clientPhone,
        item.cerere.agentName,
        item.cerere.city,
        item.cerere.zone,
        ...(item.cerere.zoneList || []),
        item.cerere.priceRange || item.cerere.price,
        item.property.code,
        item.property.title,
        item.property.ownerName,
        item.property.ownerPhone,
        item.property.agentName,
        item.property.city,
        item.property.zone,
        ...(item.property.zoneList || []),
        item.property.price,
        cerereLead?.notes,
        propertyLead?.notes,
      ]
        .filter(Boolean)
        .join(" ")
    );
    if (!queryTokens.every((t) => haystack.includes(t))) return false;
  }

  // 2. Agent (multi-select)
  if ((filters.agents?.length || 0) > 0) {
    const cerereAgentTarget: Lead =
      cerereLead ||
      ({
        agentId: item.cerere.agentId,
        agentName: item.cerere.agentName,
      } as unknown as Lead);
    const propertyAgentTarget: Lead =
      propertyLead ||
      ({
        agentId: item.property.agentId,
        agentName: item.property.agentName,
      } as unknown as Lead);
    const matchesAgent =
      matchesMultiLeadAgentFilter(cerereAgentTarget, filters.agents, agentOptions) ||
      matchesMultiLeadAgentFilter(propertyAgentTarget, filters.agents, agentOptions);
    if (!matchesAgent) return false;
  }

  // 3. Tip tranzacție
  if (filters.transactionType) {
    const filterTx = normalizeRoText(filters.transactionType);
    if (filterTx.includes("inchir") && scope !== "rent") return false;
    if ((filterTx.includes("vanz") || filterTx.includes("cump")) && scope !== "sale") {
      return false;
    }
  }

  // 4. Preț (€)
  const priceMinNum = parseFloat(filters.priceMin);
  const priceMaxNum = parseFloat(filters.priceMax);
  const hasPriceMin = !Number.isNaN(priceMinNum) && priceMinNum > 0;
  const hasPriceMax = !Number.isNaN(priceMaxNum) && priceMaxNum > 0;
  if (hasPriceMin || hasPriceMax) {
    const priceAttr = findEvalAttr(evalAttrs, "_pret_maxim");
    const candidatePrices = [
      ...extractRangeNumbers(priceAttr?.cerereValue),
      ...extractRangeNumbers(priceAttr?.propertyValue),
      parsePositiveNumber(item.cerere.priceMax),
      parsePositiveNumber(item.cerere.priceMin),
      parsePositiveNumber(item.cerere.price),
      parsePositiveNumber(item.property.price),
      cerereLead ? extractNumericPrice(cerereLead) : 0,
      propertyLead ? extractNumericPrice(propertyLead) : 0,
    ].filter((n) => n > 0);

    if (candidatePrices.length === 0) return false;
    const matchesPrice = candidatePrices.some(
      (p) => (!hasPriceMin || p >= priceMinNum) && (!hasPriceMax || p <= priceMaxNum)
    );
    if (!matchesPrice) return false;
  }

  // 4b. Disponibilitate (dată exactă)
  const filterDispIso = parseAvailabilityIsoDate(filters.disponibilitate);
  if (filterDispIso) {
    const dispAttr = findEvalAttr(evalAttrs, "_disponibilitate");
    const candidateDates = new Set<string>(
      [
        parseAvailabilityIsoDate(dispAttr?.cerereValue),
        parseAvailabilityIsoDate(dispAttr?.propertyValue),
        cerereLead ? extractLeadAvailabilityDate(cerereLead) : "",
        propertyLead ? extractLeadAvailabilityDate(propertyLead) : "",
      ].filter(Boolean)
    );
    if (!candidateDates.has(filterDispIso)) {
      return false;
    }
  }

  // 5. Suprafață utilă (mp)
  const surfMinNum = parseFloat(filters.surfaceMin);
  const surfMaxNum = parseFloat(filters.surfaceMax);
  const hasSurfMin = !Number.isNaN(surfMinNum) && surfMinNum > 0;
  const hasSurfMax = !Number.isNaN(surfMaxNum) && surfMaxNum > 0;
  if (hasSurfMin || hasSurfMax) {
    const surfAttr = findEvalAttr(evalAttrs, "_suprafata_utila");
    const candidateSurfaces = [
      ...extractRangeNumbers(surfAttr?.cerereValue),
      ...extractRangeNumbers(surfAttr?.propertyValue),
      parsePositiveNumber(item.property.usefulArea),
      cerereLead ? extractNumericSurface(cerereLead) : 0,
      propertyLead ? extractNumericSurface(propertyLead) : 0,
    ].filter((n) => n > 0);

    if (candidateSurfaces.length === 0) return false;
    const matchesSurface = candidateSurfaces.some(
      (s) => (!hasSurfMin || s >= surfMinNum) && (!hasSurfMax || s <= surfMaxNum)
    );
    if (!matchesSurface) return false;
  }

  // 6. Categoria imobilului (multi-select)
  if (filters.categories.length > 0) {
    const catAttr = findEvalAttr(evalAttrs, "_categorie");
    const candidateCats = new Set<string>(
      [
        normalizeCategoryToken(catAttr?.cerereValue),
        normalizeCategoryToken(catAttr?.propertyValue),
        cerereLead ? extractNormalizedCategory(cerereLead) : "",
        propertyLead ? extractNormalizedCategory(propertyLead) : "",
        normalizeCategoryToken(item.cerere.title),
        normalizeCategoryToken(item.property.title),
      ].filter(Boolean)
    );
    if (
      candidateCats.size === 0 ||
      !filters.categories.some((selected) => candidateCats.has(selected))
    ) {
      return false;
    }
  }

  // 7. Subcategoria (camere) (multi-select)
  if (filters.rooms.length > 0) {
    const roomsAttr = findEvalAttr(evalAttrs, "_numar_camere");
    const candidateRooms = new Set<string>([
      ...normalizeRoomTokens(roomsAttr?.cerereValue),
      ...normalizeRoomTokens(roomsAttr?.propertyValue),
      ...normalizeRoomTokens(item.cerere.rooms),
      ...normalizeRoomTokens(item.property.rooms),
      ...(cerereLead ? [extractNormalizedRooms(cerereLead)].filter(Boolean) : []),
      ...(propertyLead ? [extractNormalizedRooms(propertyLead)].filter(Boolean) : []),
    ]);
    if (
      candidateRooms.size === 0 ||
      !filters.rooms.some((selected) => candidateRooms.has(selected))
    ) {
      return false;
    }
  }

  // 8. Compartimentare (multi-select)
  if (filters.compartimentare.length > 0) {
    const compAttr = findEvalAttr(evalAttrs, "_compartimentare");
    const candidateComps = new Set<string>(
      [
        normalizeCompartimentareToken(compAttr?.cerereValue),
        normalizeCompartimentareToken(compAttr?.propertyValue),
        cerereLead ? extractNormalizedCompartimentare(cerereLead) : "",
        propertyLead ? extractNormalizedCompartimentare(propertyLead) : "",
      ].filter(Boolean)
    );
    if (
      candidateComps.size === 0 ||
      !filters.compartimentare.some((selected) => candidateComps.has(selected))
    ) {
      return false;
    }
  }

  // 9. An construcție (multi-select)
  if (filters.constructie.length > 0) {
    const yearAttr = findEvalAttr(evalAttrs, "_an_constructie");
    const candidateBuckets = new Set<string>([
      ...normalizeConstructieBuckets(yearAttr?.cerereValue),
      ...normalizeConstructieBuckets(yearAttr?.propertyValue),
      ...(cerereLead ? extractNormalizedConstructieBuckets(cerereLead) : []),
      ...(propertyLead ? extractNormalizedConstructieBuckets(propertyLead) : []),
    ]);
    if (
      candidateBuckets.size === 0 ||
      !filters.constructie.some((selected) => candidateBuckets.has(selected))
    ) {
      return false;
    }
  }

  // 10. Etaj (multi-select)
  if (filters.floors.length > 0) {
    const floorAttr = findEvalAttr(evalAttrs, "_etaj");
    const candidateFloors = new Set<string>([
      ...normalizeFloorTokens(floorAttr?.cerereValue),
      ...normalizeFloorTokens(floorAttr?.propertyValue),
      ...normalizeFloorTokens(item.property.floor),
      ...(cerereLead ? [extractNormalizedFloor(cerereLead)].filter(Boolean) : []),
      ...(propertyLead ? [extractNormalizedFloor(propertyLead)].filter(Boolean) : []),
    ]);
    if (
      candidateFloors.size === 0 ||
      !filters.floors.some((selected) => candidateFloors.has(selected))
    ) {
      return false;
    }
  }

  // 11. Zone (multi-select)
  const selectedZones = Array.isArray(filters.zones) ? filters.zones.filter(Boolean) : [];
  if (selectedZones.length > 0) {
    const zoneAttr = findEvalAttr(evalAttrs, "_zone");
    const ok = matchesSelectedZones(selectedZones, [
      item.cerere.zone,
      ...(item.cerere.zoneList || []),
      item.cerere.city,
      item.property.zone,
      ...(item.property.zoneList || []),
      item.property.city,
      Array.isArray(zoneAttr?.cerereValue) ? zoneAttr.cerereValue.join(" ") : zoneAttr?.cerereValue,
      Array.isArray(zoneAttr?.propertyValue)
        ? zoneAttr.propertyValue.join(" ")
        : zoneAttr?.propertyValue,
      item.cerere.title,
      item.property.title,
      cerereLead?.zone,
      propertyLead?.zone,
    ]);
    if (!ok) return false;
  }

  return true;
}

/**
 * Builds searchable `Lead`-compatible items for the Matching filter drawer autocomplete.
 */
export function buildMatchingSearchableLeads(
  scope: MatchingScope,
  cereri: readonly MatchingWorkspaceCerereSummary[],
  leadsById: Map<string, Lead>
): Lead[] {
  return cereri.map((cerere) => {
    const matchingCode = cerere.matchingCode || resolveMatchingGroupCode(scope, cerere.code);
    const existing = leadsById.get(cerere.id);
    if (existing) {
      return {
        ...existing,
        propertyId: matchingCode,
        title: existing.title || cerere.title,
        ownerName: existing.ownerName || cerere.clientName,
        ownerPhone: existing.ownerPhone || cerere.clientPhone,
        zone: existing.zone || cerere.zone,
        price: existing.price || cerere.priceRange || cerere.price,
      };
    }
    return {
      id: cerere.id,
      propertyId: matchingCode,
      title: cerere.title || `Cerere ${cerere.code}`,
      ownerName: cerere.clientName || "",
      ownerPhone: cerere.clientPhone || "",
      zone: cerere.zone || "",
      price: cerere.priceRange || cerere.price || "",
      status: cerere.status || "Activa",
      url: "",
      notes: cerere.code || "",
      isCerere: true,
      transactionType: scope === "rent" ? "Închiriere" : "Vânzare",
      createdAt: "",
      updatedAt: "",
    } as unknown as Lead;
  });
}

export function getMatchingGroupPriceForSort(
  cerere: MatchingWorkspaceCerereSummary,
  topMatch: MatchingWorkspaceMatchItem,
  leadsById: Map<string, Lead>
): number {
  const cerereLead = leadsById.get(cerere.id);
  const price =
    parsePositiveNumber(cerere.priceMax) ||
    parsePositiveNumber(cerere.price) ||
    parsePositiveNumber(cerere.priceMin) ||
    (cerereLead ? extractNumericPrice(cerereLead) : 0) ||
    parsePositiveNumber(topMatch.property.price);
  return price;
}

export function getMatchingGroupTimestampForSort(
  cerereId: string,
  topMatch: MatchingWorkspaceMatchItem,
  leadsById: Map<string, Lead>,
  cerere?: MatchingWorkspaceCerereSummary,
  matches?: readonly MatchingWorkspaceMatchItem[]
): number {
  let latestDecisionMs = 0;
  if (matches && matches.length > 0) {
    for (const m of matches) {
      const ms = getTimestampMs(m.decisionUpdatedAt);
      if (ms > latestDecisionMs) latestDecisionMs = ms;
    }
  } else {
    latestDecisionMs = getTimestampMs(topMatch.decisionUpdatedAt);
  }
  if (latestDecisionMs > 0) return latestDecisionMs;

  const cerereLead = leadsById.get(cerereId);
  const effectiveCerere = cerere || topMatch.cerere;
  return (
    getTimestampMs(effectiveCerere?.updatedAt) ||
    getTimestampMs(cerereLead?.updatedAt) ||
    getTimestampMs(effectiveCerere?.createdAt) ||
    getTimestampMs(cerereLead?.createdAt) ||
    getTimestampMs(topMatch.evaluation?.evaluatedAt) ||
    0
  );
}

export function compareMatchingGroupsWithSort<
  T extends {
    cerereId: string;
    cerere: MatchingWorkspaceCerereSummary;
    topMatch: MatchingWorkspaceMatchItem;
    matches?: readonly MatchingWorkspaceMatchItem[];
  },
>(
  a: T,
  b: T,
  sortOption: LeadListSortOption,
  leadsById: Map<string, Lead>,
  fallbackCompare: (x: MatchingWorkspaceMatchItem, y: MatchingWorkspaceMatchItem) => number
): number {
  if (sortOption === "expensive" || sortOption === "cheap") {
    const priceA = getMatchingGroupPriceForSort(a.cerere, a.topMatch, leadsById);
    const priceB = getMatchingGroupPriceForSort(b.cerere, b.topMatch, leadsById);
    if (priceA !== priceB) {
      return sortOption === "expensive" ? priceB - priceA : priceA - priceB;
    }
  } else if (sortOption === "newest" || sortOption === "oldest") {
    const timeA = getMatchingGroupTimestampForSort(
      a.cerereId,
      a.topMatch,
      leadsById,
      a.cerere,
      a.matches
    );
    const timeB = getMatchingGroupTimestampForSort(
      b.cerereId,
      b.topMatch,
      leadsById,
      b.cerere,
      b.matches
    );
    if (timeA !== timeB) {
      return sortOption === "newest" ? timeB - timeA : timeA - timeB;
    }
  }
  return fallbackCompare(a.topMatch, b.topMatch);
}

/**
 * Groups already-sorted consolidated Matching groups by day (for newest/oldest)
 * or price range (for expensive/cheap), matching the exact layout & bucket rules of Cereri.
 */
export function groupMatchingCerereGroups<
  T extends {
    cerereId: string;
    cerere: MatchingWorkspaceCerereSummary;
    topMatch: MatchingWorkspaceMatchItem;
    matches?: readonly MatchingWorkspaceMatchItem[];
  },
>(
  groups: readonly T[],
  sortOption: LeadListSortOption,
  leadsById: Map<string, Lead>
): Record<string, T[]> {
  const grouped: Record<string, T[]> = {};
  for (const group of groups) {
    let groupKey: string;
    if (sortOption === "newest" || sortOption === "oldest") {
      const ts = getMatchingGroupTimestampForSort(
        group.cerereId,
        group.topMatch,
        leadsById,
        group.cerere,
        group.matches
      );
      groupKey = formatDateGroup(ts || null);
    } else {
      const price = getMatchingGroupPriceForSort(group.cerere, group.topMatch, leadsById);
      groupKey = getPriceRange(price);
    }
    if (!grouped[groupKey]) {
      grouped[groupKey] = [];
    }
    grouped[groupKey].push(group);
  }
  return grouped;
}
