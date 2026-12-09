import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "../lib/firebase";
import { crmApiClient } from "../core/crm/svc_crm-client";
import {
  DEFAULT_OLX_LEAD_FILTERS,
  OLX_CATEGORY_OPTIONS,
  OLX_COMPARTIMENTARE_OPTIONS,
  OLX_CONSTRUCTIE_OPTIONS,
  OLX_FLOOR_OPTIONS,
  OLX_ROOM_OPTIONS,
  extractNormalizedCategory,
  extractNormalizedCompartimentare,
  extractNormalizedConstructieBuckets,
  extractNormalizedFloor,
  extractNormalizedRooms,
  extractNumericPrice,
  extractNumericSurface,
  matchesOlxLeadFilter,
  normalizeRoText,
  type OlxLeadFilters,
} from "../utils/olxFilterUtils";
import {
  DEFAULT_OLX_MIN_AD_AGE_HOURS,
  DEFAULT_OLX_MAX_AD_AGE_HOURS,
  OLX_MAX_AGE_STEPS,
} from "../components/OlxLeadDrawer";
import {
  normalizeCrawlUrl,
  extractOlxSlugId,
  platformAutoCrawlService,
} from "./platformAutoCrawlService";
import { entityIdService } from "./entityIdService";
import { isDailyLeadId } from "../utils/leadIdUtils";
import { isSummaryLeadRecord } from "../core/crm/svc_lead-projection";
import { applyLeadTitleAndDescriptionRules } from "../utils/applyLeadContentRules";
import { publishPublicShareSnapshot } from "./publicShareService";
import {
  buildAgencyPointerFromGlobalLead,
  hydrateCanonicalLead,
  normalizeCanonicalSourceUrl,
} from "../core/crm/svc_canonical-lead";
import {
  getPropertyCategory,
  leadsService,
  type Lead,
  type LeadStatus,
} from "./leadsService";

export interface AgencyMarketNotice {
  type: "info" | "error" | "success";
  title: string;
  message: string;
  timestamp: number;
}

export type AgencyMarketReviewDecision = "approved" | "rejected";

export interface AgencyMarketAutoImportConfig {
  filters: OlxLeadFilters;
  matchIntervalMinutes: number;
  matchLimit: number;
  minAdAgeHours: number;
  maxAdAgeHours: number;
  lastRunAt: number | null;
  lastNotice: AgencyMarketNotice | null;
  reviewDecisions?: Record<string, AgencyMarketReviewDecision>;
  updatedBy?: string;
  updatedAt?: string;
}

export const DEFAULT_AGENCY_MARKET_CONFIG: AgencyMarketAutoImportConfig = {
  filters: { ...DEFAULT_OLX_LEAD_FILTERS, zones: [] },
  matchIntervalMinutes: 0,
  matchLimit: 6,
  minAdAgeHours: DEFAULT_OLX_MIN_AD_AGE_HOURS,
  maxAdAgeHours: DEFAULT_OLX_MAX_AD_AGE_HOURS,
  lastRunAt: null,
  lastNotice: null,
  reviewDecisions: {},
};

export function getSharedLeadMarketKey(lead: Lead): string {
  return lead.id || lead.url || lead.propertyId || "";
}

const LOCAL_CACHE_PREFIX = "brokr_agency_market_auto_import";
const MARKET_CONFIG_SUBCOLLECTION = "settings";
const MARKET_CONFIG_DOC_ID = "market_auto_import";

function getCacheKey(tenantId?: string): string {
  return tenantId ? `${LOCAL_CACHE_PREFIX}_${tenantId}` : LOCAL_CACHE_PREFIX;
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value
      .filter((v) => v !== undefined)
      .map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (typeof value === "object") {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function normalizeAgencyMarketConfig(
  raw: Partial<AgencyMarketAutoImportConfig> | null | undefined
): AgencyMarketAutoImportConfig {
  const filtersRaw = raw?.filters || DEFAULT_OLX_LEAD_FILTERS;
  const interval = Number(raw?.matchIntervalMinutes ?? 0);
  const limit = Number(raw?.matchLimit ?? 6);
  const minAge = Number(raw?.minAdAgeHours ?? DEFAULT_OLX_MIN_AD_AGE_HOURS);
  const maxAge = Number(raw?.maxAdAgeHours ?? DEFAULT_OLX_MAX_AD_AGE_HOURS);

  return {
    filters: {
      ...DEFAULT_OLX_LEAD_FILTERS,
      ...filtersRaw,
      categories: Array.isArray(filtersRaw.categories) ? filtersRaw.categories : [],
      rooms: Array.isArray(filtersRaw.rooms) ? filtersRaw.rooms : [],
      compartimentare: Array.isArray(filtersRaw.compartimentare) ? filtersRaw.compartimentare : [],
      constructie: Array.isArray(filtersRaw.constructie) ? filtersRaw.constructie : [],
      floors: Array.isArray(filtersRaw.floors) ? filtersRaw.floors : [],
      zones: Array.isArray(filtersRaw.zones) ? filtersRaw.zones : [],
    },
    matchIntervalMinutes: [0, 1, 5, 15, 30, 60].includes(interval) ? interval : 0,
    matchLimit: [3, 6, 9, 12, 24, 48].includes(limit) ? limit : 6,
    minAdAgeHours: OLX_MAX_AGE_STEPS.some((s) => s.hours === minAge)
      ? minAge
      : DEFAULT_OLX_MIN_AD_AGE_HOURS,
    maxAdAgeHours: OLX_MAX_AGE_STEPS.some((s) => s.hours === maxAge && s.hours > 0)
      ? maxAge
      : DEFAULT_OLX_MAX_AD_AGE_HOURS,
    lastRunAt: typeof raw?.lastRunAt === "number" ? raw.lastRunAt : null,
    lastNotice: raw?.lastNotice || null,
    reviewDecisions: normalizeReviewDecisions(raw?.reviewDecisions),
    updatedBy: raw?.updatedBy,
    updatedAt: raw?.updatedAt,
  };
}

function normalizeReviewDecisions(
  raw: Record<string, unknown> | null | undefined
): Record<string, AgencyMarketReviewDecision> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, AgencyMarketReviewDecision> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k && (v === "approved" || v === "rejected")) {
      out[k] = v;
    }
  }
  return out;
}

function extractLeadPublishedMs(lead: Lead): number {
  const candidates: any[] = [
    lead.publishedAt,
    (lead.extractedData as any)?.olxMeta?.publishedAt,
    (lead.extractedData as any)?.olxMeta?.createdTime,
    lead.createdAt,
    lead.updatedAt,
  ];
  for (const val of candidates) {
    if (!val) continue;
    if (typeof val === "number" && Number.isFinite(val)) return val;
    if (typeof val?.toMillis === "function") return val.toMillis();
    if (typeof val?.toDate === "function") return val.toDate().getTime();
    const parsed = Date.parse(String(val));
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

export function matchesAdAgeRange(
  lead: Lead,
  minAdAgeHours: number,
  maxAdAgeHours: number
): boolean {
  const hasMin = minAdAgeHours > DEFAULT_OLX_MIN_AD_AGE_HOURS;
  const hasMax = maxAdAgeHours < DEFAULT_OLX_MAX_AD_AGE_HOURS;
  if (!hasMin && !hasMax) return true;

  const tsMs = extractLeadPublishedMs(lead);
  if (!tsMs) return true;

  const ageHours = Math.max(0, (Date.now() - tsMs) / (1000 * 60 * 60));
  if (hasMin && ageHours < minAdAgeHours) return false;
  if (hasMax && ageHours > maxAdAgeHours) return false;
  return true;
}

export function findAgencyCopyForSharedLead(
  sharedLead: Lead,
  agencyLeads: Lead[]
): Lead | undefined {
  const sid = sharedLead.id || "";
  const sPropId = sharedLead.propertyId || "";
  const sNormUrl =
    sharedLead.normalizedSourceUrl ||
    (sharedLead.url ? normalizeCanonicalSourceUrl(sharedLead.url) : "");
  const sSlug = sharedLead.url ? extractOlxSlugId(sharedLead.url) : "";

  // Intentionally checks ALL agency copies including soft-deleted (`status === "Sterse"`)
  // tombstones so auto-import never re-imports a listing the agency deliberately deleted.
  return agencyLeads.find((l) => {
    if (l.isSharedLead) return false;
    if (sid && (l.id === sid || l.sourceGlobalId === sid || l.sharedLeadId === sid)) return true;
    if (sPropId && l.sourcePropertyId && l.sourcePropertyId === sPropId) return true;
    if (sNormUrl && l.normalizedSourceUrl && l.normalizedSourceUrl === sNormUrl) return true;
    if (l.url) {
      if (sNormUrl && normalizeCanonicalSourceUrl(l.url) === sNormUrl) return true;
      if (sSlug && extractOlxSlugId(l.url) === sSlug) return true;
    }
    return false;
  });
}

export function matchSharedLeadsForAgency(
  sharedLeads: Lead[],
  agencyLeads: Lead[],
  config: AgencyMarketAutoImportConfig
): Lead[] {
  const decisions = config.reviewDecisions || {};
  return sharedLeads.filter((lead) => {
    const key = getSharedLeadMarketKey(lead);
    if (key && decisions[key] === "rejected") return false;
    if (findAgencyCopyForSharedLead(lead, agencyLeads)) return false;
    if (!matchesOlxLeadFilter(lead, config.filters)) return false;
    if (!matchesAdAgeRange(lead, config.minAdAgeHours, config.maxAdAgeHours)) return false;
    return true;
  });
}

export interface AgencyPoolPolicyEvaluation {
  allowed: boolean;
  reasons: string[];
}

export type AgentUrlImportResolution =
  | { outcome: "existing_agency"; lead: Lead }
  | { outcome: "imported_from_global"; lead: Lead; propertyId: string }
  | {
      outcome: "refused_by_policy";
      sharedLead: Lead;
      reasons: string[];
      message: string;
    }
  | { outcome: "not_in_pools" };

function formatAgeHoursLabel(hours: number): string {
  const step = OLX_MAX_AGE_STEPS.find((s) => s.hours === hours);
  if (step?.label) return step.label;
  if (hours >= 24) return `${Math.round(hours / 24)} zile`;
  return `${hours} ore`;
}

/**
 * Evaluates a listing against the Agency Admin's configured pool parameters
 * (`tenants/{tenantId}/settings/market_auto_import`) and returns explicit Romanian
 * explanations for every violated criterion.
 */
export function evaluateAgencyPoolPolicy(
  lead: Lead,
  config: AgencyMarketAutoImportConfig
): AgencyPoolPolicyEvaluation {
  const filters = config?.filters || DEFAULT_OLX_LEAD_FILTERS;
  const reasons: string[] = [];

  if (filters.transactionType) {
    const filterTx = normalizeRoText(filters.transactionType);
    const leadTx = normalizeRoText(
      lead.transactionType || lead.extractedData?.crmData?.detaliiGenerale?.tranzactie || ""
    );
    const txOk =
      Boolean(leadTx) &&
      (!filterTx.includes("inchir") || leadTx.includes("inchir")) &&
      (!filterTx.includes("cump") || leadTx.includes("cump") || leadTx.includes("vanz")) &&
      (!filterTx.includes("vanz") || leadTx.includes("vanz"));
    if (!txOk) {
      reasons.push(
        `Tip tranzacție nepermis: agenția acceptă doar „${filters.transactionType}” (anunțul este „${lead.transactionType || "nespecificat"}”).`
      );
    }
  }

  if (filters.categories.length > 0) {
    const leadCat = extractNormalizedCategory(lead);
    const olxCatId = Number(lead.olxCategoryId || (lead.extractedData as any)?.olxMeta?.categoryId || 0);
    const catOk = filters.categories.some(
      (sel) =>
        leadCat === sel ||
        (olxCatId === 710 && (sel === "Spatiu Birou" || sel === "Spatiu Comercial"))
    );
    if (!catOk) {
      const allowedLabels = filters.categories
        .map((c) => OLX_CATEGORY_OPTIONS.find((o) => o.value === c)?.label || c)
        .join(", ");
      reasons.push(
        `Categorie nepermisă: agenția acceptă doar [${allowedLabels}] (anunțul este „${leadCat || lead.categoria || "nespecificat"}”).`
      );
    }
  }

  if (filters.rooms.length > 0) {
    const leadRooms = extractNormalizedRooms(lead);
    if (!leadRooms || !filters.rooms.includes(leadRooms)) {
      const allowedLabels = filters.rooms
        .map((r) => OLX_ROOM_OPTIONS.find((o) => o.value === r)?.label || `${r} camere`)
        .join(", ");
      reasons.push(
        `Număr de camere nepermis: agenția acceptă doar [${allowedLabels}] (anunțul are „${leadRooms ? `${leadRooms} camere` : "nespecificat"}”).`
      );
    }
  }

  if (filters.compartimentare.length > 0) {
    const leadComp = extractNormalizedCompartimentare(lead);
    if (!leadComp || !filters.compartimentare.includes(leadComp)) {
      const allowedLabels = filters.compartimentare
        .map((c) => OLX_COMPARTIMENTARE_OPTIONS.find((o) => o.value === c)?.label || c)
        .join(", ");
      reasons.push(
        `Compartimentare nepermisă: agenția acceptă doar [${allowedLabels}] (anunțul este „${leadComp || "nespecificat"}”).`
      );
    }
  }

  const priceMinNum = parseFloat(filters.priceMin);
  const priceMaxNum = parseFloat(filters.priceMax);
  if ((!isNaN(priceMinNum) && priceMinNum > 0) || (!isNaN(priceMaxNum) && priceMaxNum > 0)) {
    const leadPrice = extractNumericPrice(lead);
    const rangeLabel =
      !isNaN(priceMinNum) && priceMinNum > 0 && !isNaN(priceMaxNum) && priceMaxNum > 0
        ? `${priceMinNum}–${priceMaxNum} €`
        : !isNaN(priceMinNum) && priceMinNum > 0
          ? `minim ${priceMinNum} €`
          : `maxim ${priceMaxNum} €`;
    if (
      !leadPrice ||
      (!isNaN(priceMinNum) && priceMinNum > 0 && leadPrice < priceMinNum) ||
      (!isNaN(priceMaxNum) && priceMaxNum > 0 && leadPrice > priceMaxNum)
    ) {
      reasons.push(
        `Preț în afara intervalului agenției (${rangeLabel}): anunțul are prețul ${leadPrice ? `${leadPrice} €` : lead.price || "nespecificat"}.`
      );
    }
  }

  const surfMinNum = parseFloat(filters.surfaceMin);
  const surfMaxNum = parseFloat(filters.surfaceMax);
  if ((!isNaN(surfMinNum) && surfMinNum > 0) || (!isNaN(surfMaxNum) && surfMaxNum > 0)) {
    const leadSurface = extractNumericSurface(lead);
    const rangeLabel =
      !isNaN(surfMinNum) && surfMinNum > 0 && !isNaN(surfMaxNum) && surfMaxNum > 0
        ? `${surfMinNum}–${surfMaxNum} mp`
        : !isNaN(surfMinNum) && surfMinNum > 0
          ? `minim ${surfMinNum} mp`
          : `maxim ${surfMaxNum} mp`;
    if (
      !leadSurface ||
      (!isNaN(surfMinNum) && surfMinNum > 0 && leadSurface < surfMinNum) ||
      (!isNaN(surfMaxNum) && surfMaxNum > 0 && leadSurface > surfMaxNum)
    ) {
      reasons.push(
        `Suprafață în afara intervalului agenției (${rangeLabel}): anunțul are ${leadSurface ? `${leadSurface} mp` : "suprafață nespecificată"}.`
      );
    }
  }

  if (filters.constructie.length > 0) {
    const leadBuckets = extractNormalizedConstructieBuckets(lead);
    if (leadBuckets.length === 0 || !filters.constructie.some((b) => leadBuckets.includes(b))) {
      const allowedLabels = filters.constructie
        .map((c) => OLX_CONSTRUCTIE_OPTIONS.find((o) => o.value === c)?.label || c)
        .join(", ");
      reasons.push(`An construcție nepermis: agenția acceptă doar [${allowedLabels}].`);
    }
  }

  if (filters.floors.length > 0) {
    const leadFloor = extractNormalizedFloor(lead);
    if (!leadFloor || !filters.floors.includes(leadFloor)) {
      const allowedLabels = filters.floors
        .map((f) => OLX_FLOOR_OPTIONS.find((o) => o.value === f)?.label || f)
        .join(", ");
      reasons.push(
        `Etaj nepermis: agenția acceptă doar [${allowedLabels}] (anunțul este „${leadFloor || "nespecificat"}”).`
      );
    }
  }

  if ((filters.zones?.length || 0) > 0) {
    const zoneOnlyFilters: OlxLeadFilters = { ...DEFAULT_OLX_LEAD_FILTERS, zones: filters.zones };
    if (!matchesOlxLeadFilter(lead, zoneOnlyFilters)) {
      reasons.push(
        `Zonă nepermisă: agenția acceptă doar zonele [${filters.zones.join(", ")}] (anunțul este în „${lead.zone || "nespecificat"}”).`
      );
    }
  }

  if (filters.searchText.trim()) {
    const textOnlyFilters: OlxLeadFilters = {
      ...DEFAULT_OLX_LEAD_FILTERS,
      searchText: filters.searchText,
    };
    if (!matchesOlxLeadFilter(lead, textOnlyFilters)) {
      reasons.push(
        `Cuvinte cheie obligatorii neîndeplinite: anunțul nu conține „${filters.searchText.trim()}”.`
      );
    }
  }

  if (!matchesAdAgeRange(lead, config.minAdAgeHours, config.maxAdAgeHours)) {
    reasons.push(
      `Vechimea anunțului este în afara intervalului permis de agenție (${formatAgeHoursLabel(config.minAdAgeHours)} – ${formatAgeHoursLabel(config.maxAdAgeHours)}).`
    );
  }

  // Consistency check with canonical matcher
  const canonicalAllowed =
    matchesOlxLeadFilter(lead, filters) &&
    matchesAdAgeRange(lead, config.minAdAgeHours, config.maxAdAgeHours);

  if (!canonicalAllowed && reasons.length === 0) {
    reasons.push("Anunțul nu corespunde parametrilor de filtrare configurați de administratorul agenției.");
  }

  return {
    allowed: canonicalAllowed && reasons.length === 0,
    reasons,
  };
}

export interface AgencyMarketActor {
  name: string;
  email: string;
  uid: string;
}

export interface CopySharedLeadResult {
  lead: Lead;
  propertyId: string;
}

export interface AutoMatchRunResult {
  copiedCount: number;
  totalMatched: number;
  errors: string[];
  notice: AgencyMarketNotice;
}

export const agencyMarketService = {
  getCachedConfig(tenantId?: string): AgencyMarketAutoImportConfig {
    if (typeof window === "undefined") return DEFAULT_AGENCY_MARKET_CONFIG;
    try {
      const raw = window.localStorage.getItem(getCacheKey(tenantId));
      if (!raw) return DEFAULT_AGENCY_MARKET_CONFIG;
      return normalizeAgencyMarketConfig(JSON.parse(raw));
    } catch {
      return DEFAULT_AGENCY_MARKET_CONFIG;
    }
  },

  async loadConfig(tenantId?: string): Promise<AgencyMarketAutoImportConfig> {
    if (!tenantId || !auth.currentUser) {
      return this.getCachedConfig(tenantId);
    }
    try {
      const ref = doc(db, "tenants", tenantId, MARKET_CONFIG_SUBCOLLECTION, MARKET_CONFIG_DOC_ID);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const normalized = normalizeAgencyMarketConfig(
          snap.data() as Partial<AgencyMarketAutoImportConfig>
        );
        try {
          window.localStorage.setItem(getCacheKey(tenantId), JSON.stringify(normalized));
        } catch {}
        return normalized;
      }
      return this.getCachedConfig(tenantId);
    } catch (err) {
      console.warn("[agencyMarketService] loadConfig fallback to cache:", err);
      return this.getCachedConfig(tenantId);
    }
  },

  async saveConfig(
    tenantId: string | undefined,
    config: AgencyMarketAutoImportConfig
  ): Promise<AgencyMarketAutoImportConfig> {
    const normalized = normalizeAgencyMarketConfig(config);
    const payload = stripUndefinedDeep({
      ...normalized,
      updatedBy: auth.currentUser?.email || "agency_admin",
      updatedAt: new Date().toISOString(),
    });

    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(getCacheKey(tenantId), JSON.stringify(payload));
      } catch {}
    }

    if (!tenantId || !auth.currentUser) {
      return payload;
    }

    try {
      const ref = doc(db, "tenants", tenantId, MARKET_CONFIG_SUBCOLLECTION, MARKET_CONFIG_DOC_ID);
      await setDoc(ref, payload, { merge: true });
      return payload;
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `tenants/${tenantId}/${MARKET_CONFIG_SUBCOLLECTION}/${MARKET_CONFIG_DOC_ID}`
      );
      return payload;
    }
  },

  async copySharedLeadToAgencyPool({
    sharedLead,
    actor,
    tenantId,
    mode = "manual",
  }: {
    sharedLead: Lead;
    actor: AgencyMarketActor;
    tenantId?: string;
    mode?: "manual" | "auto";
  }): Promise<CopySharedLeadResult> {
    // Hydrate the full canonical document before bringing it into the agency pool so gallery
    // images, notes, and full CRM extractedData are copied intact.
    let canonicalSharedLead: Lead = sharedLead;
    if (isSummaryLeadRecord(sharedLead) && sharedLead.id) {
      const hydrated = await platformAutoCrawlService.getSharedLeadById(sharedLead.id);
      if (hydrated) {
        canonicalSharedLead = hydrated;
      }
    }

    const sourcePropertyId =
      canonicalSharedLead.propertyId ||
      (isDailyLeadId(canonicalSharedLead.id) ? canonicalSharedLead.id : undefined);

    // Allocate a permanent agency property ID (RP... for Închiriere, SP... for Vânzare) at import time.
    // This ID is immutable from birth to deletion across all status/stage changes.
    const propertyCategory = getPropertyCategory(canonicalSharedLead);
    const agencyPropertyId = await entityIdService.getNextId(
      propertyCategory === "Inchiriere" ? "property_rent" : "property_sale"
    );

    // Process the property immediately upon entering the agency pool (title & description rules).
    const processed = await applyLeadTitleAndDescriptionRules({
      lead: canonicalSharedLead,
      targetKind: "property",
      propertyId: agencyPropertyId,
    });

    const nowIso = new Date().toISOString();
    const agentName = actor.name || "Administrator Agenție";
    const resolvedTx: "Închiriere" | "Vânzare" =
      propertyCategory === "Inchiriere" ? "Închiriere" : "Vânzare";

    // Build a lightweight 1:1 Global Pool pointer (`isDetached: false`) with ZERO duplicated
    // photo arrays or raw extraction specs. The first edit or stage move beyond `Disponibile`
    // triggers Copy-on-Write automatically via `leadsService`.
    const pointerPayload = buildAgencyPointerFromGlobalLead({
      globalLead: canonicalSharedLead,
      propertyId: agencyPropertyId,
      formattedTitle: processed.formattedTitle || canonicalSharedLead.title,
      formattedDescription: processed.formattedDescription || "",
      automationSource: (processed.updatedExtractedData as any)?.automationSource || null,
      transactionType: resolvedTx,
      agent: agentName,
      author: agentName,
      createdByName: agentName,
      createdByEmail: actor.email || "",
      nowIso,
    });

    const payload: Record<string, any> = stripUndefinedDeep({
      ...pointerPayload,
      ...(canonicalSharedLead.id ? { id: canonicalSharedLead.id } : {}),
      ...(sourcePropertyId ? { sourcePropertyId } : {}),
      source: mode === "auto" ? "agency_market_auto_import" : "agency_market_manual_copy",
      agentEmail: actor.email || "",
      agentUid: actor.uid || "",
    });

    const created = await crmApiClient.create<Lead>("leads", payload);
    const resolvedId = created?.propertyId || agencyPropertyId;
    // Hydrate in-memory with global base for immediate UI preview & public share snapshot
    const finalRecord = hydrateCanonicalLead<Lead>(
      { ...created, propertyId: resolvedId },
      canonicalSharedLead
    );

    await publishPublicShareSnapshot(finalRecord, {
      tenantId,
      force: true,
    }).catch(() => {});

    return {
      lead: finalRecord,
      propertyId: resolvedId,
    };
  },

  async runAutoMatchImport({
    sharedLeads,
    agencyLeads,
    config,
    actor,
    tenantId,
  }: {
    sharedLeads: Lead[];
    agencyLeads: Lead[];
    config: AgencyMarketAutoImportConfig;
    actor: AgencyMarketActor;
    tenantId?: string;
  }): Promise<AutoMatchRunResult> {
    const matched = matchSharedLeadsForAgency(sharedLeads, agencyLeads, config);
    if (matched.length === 0) {
      return {
        copiedCount: 0,
        totalMatched: 0,
        errors: [],
        notice: {
          type: "info",
          title: "Niciun anunț nou potrivit filtrelor agenției",
          message:
            "Nu există în acest moment anunțuri necopiate în Piața Imobiliară care să corespundă criteriilor selectate.",
          timestamp: Date.now(),
        },
      };
    }

    const batch = matched.slice(0, Math.max(1, config.matchLimit || 6));
    let copiedCount = 0;
    const errors: string[] = [];

    for (const candidate of batch) {
      try {
        await this.copySharedLeadToAgencyPool({
          sharedLead: candidate,
          actor,
          tenantId,
          mode: "auto",
        });
        copiedCount++;
      } catch (err: any) {
        console.warn("[agencyMarketService] Failed copying matched property:", err);
        errors.push(err?.message || "Eroare la adăugarea proprietății în Proprietăți → Disponibile.");
      }
    }

    let notice: AgencyMarketNotice;
    if (copiedCount > 0 && errors.length === 0) {
      notice = {
        type: "success",
        title: "Import automat din Piața Imobiliară finalizat",
        message: `${copiedCount} ${copiedCount === 1 ? "proprietate potrivită a fost procesată și adăugată" : "proprietăți potrivite au fost procesate și adăugate"} automat în Proprietăți → Disponibile (cu ID unic #RP... / #SP...).`,
        timestamp: Date.now(),
      };
    } else if (copiedCount > 0 && errors.length > 0) {
      notice = {
        type: "error",
        title: "Import parțial finalizat",
        message: `${copiedCount} proprietăți au fost adăugate în Disponibile, dar ${errors.length} au eșuat: ${errors[0]}`,
        timestamp: Date.now(),
      };
    } else {
      notice = {
        type: "error",
        title: "Eroare la importul proprietăților",
        message: errors[0] || "Nu s-au putut adăuga proprietățile potrivite în Proprietăți → Disponibile.",
        timestamp: Date.now(),
      };
    }

    return {
      copiedCount,
      totalMatched: matched.length,
      errors,
      notice,
    };
  },

  /**
   * Resolves an agent's URL import request without redundant crawls or AI calls:
   *  1. Search the Agency Pool first -> if present, redirect the agent to that existing record.
   *  2. Search the Super Admin Global Pool second -> if present, enforce the Agency Admin's
   *     configured pool parameters (`loadConfig(tenantId)`):
   *       - If compliant -> import directly into the agency (0 crawls, 0 AI calls).
   *       - If non-compliant -> refuse with clear criterion-by-criterion explanation.
   *  3. Otherwise return `not_in_pools` so the caller may run a live crawl.
   */
  async resolveAgentUrlImport({
    url,
    tenantId,
    actor,
  }: {
    url: string;
    tenantId?: string;
    actor: AgencyMarketActor;
  }): Promise<AgentUrlImportResolution> {
    const trimmedUrl = String(url || "").trim();
    if (!trimmedUrl) {
      return { outcome: "not_in_pools" };
    }

    // 1. Check Agency Pool first
    const existingAgencyLead = await leadsService.findAgencyLeadByUrl(trimmedUrl);
    if (existingAgencyLead) {
      return {
        outcome: "existing_agency",
        lead: existingAgencyLead,
      };
    }

    // 2. Check Super Admin Global/External Pool second
    const sharedLead = await platformAutoCrawlService.findSharedLeadByUrl(trimmedUrl);
    if (!sharedLead) {
      return { outcome: "not_in_pools" };
    }

    // 3. Enforce Agency Admin's configured pool filter policy before importing
    const agencyConfig = await this.loadConfig(tenantId);
    const evaluation = evaluateAgencyPoolPolicy(sharedLead, agencyConfig);
    if (!evaluation.allowed) {
      return {
        outcome: "refused_by_policy",
        sharedLead,
        reasons: evaluation.reasons,
        message:
          "Acest anunț există în pool-ul global, dar nu respectă parametrii de import configurați de administratorul agenției.",
      };
    }

    // 4. Policy satisfied -> import directly from Super Admin pool into the agency (0 crawl / 0 AI)
    const copied = await this.copySharedLeadToAgencyPool({
      sharedLead,
      actor,
      tenantId,
      mode: "manual",
    });

    return {
      outcome: "imported_from_global",
      lead: copied.lead,
      propertyId: copied.propertyId,
    };
  },
};
