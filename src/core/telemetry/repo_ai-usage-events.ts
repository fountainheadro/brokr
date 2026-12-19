import crypto from "crypto";
import { PersistentStoreService } from "../database/svc_persistent-store";
import { TenantResolutionService } from "../tenancy/svc_tenant-resolution";
import { TenantMembershipService } from "../tenancy/svc_tenant-membership";
import { logger } from "../logger/logger";
import {
  AI_FEATURE_CATALOG,
  AI_FEATURE_MAP,
  estimateGeminiCostUsd,
  extractDetailedGeminiTokens,
  isValidAiFeatureId,
  roundUsd,
  type AiAgencyBreakdownRow,
  type AiErrorAgencyGroup,
  type AiErrorAgentBucket,
  type AiFeatureId,
  type AiFeatureTabId,
  type AiFeatureTabSummary,
  type AiPlatformUsageResponse,
  type AiUsageActor,
  type AiUsageEventRecord,
  type AiUsageStatus,
} from "./typ_ai-usage-events";

/**
 * Stored in the existing tenant-scoped & platform-admin-readable `ai_jobs` collection
 * (`firestore.rules` allows create/update by active tenant members for their own tenant
 * and get/list by Platform Super Admins across all tenants).
 */
export const COL_AI_USAGE_EVENTS = "ai_jobs";

const MAX_QUERY_LIMIT = 500;
const MAX_RETURNED_EVENTS = 250;

function sanitizeShortText(val: unknown, maxLen: number): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function sanitizeErrorMessage(val: unknown): string {
  if (typeof val !== "string") return "";
  return val
    .replace(/AIza[0-9A-Za-z\-_]{10,}/g, "[REDACTED_KEY]")
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 280);
}

function resolveAgencyDisplayName(tenantId: string, provided?: string): string {
  const cleanProvided = sanitizeShortText(provided, 120);
  if (cleanProvided) return cleanProvided;
  const tenant = TenantResolutionService.getTenantById(tenantId);
  if (tenant?.name) return tenant.name;
  return tenantId;
}

function resolveAgentDisplayInfo(
  tenantId: string,
  actor?: Partial<AiUsageActor>
): { agentUserId: string; agentName: string; agentEmail: string } {
  const agentUserId = sanitizeShortText(actor?.agentUserId, 128) || "system";
  let agentName = sanitizeShortText(actor?.agentName, 120);
  let agentEmail = sanitizeShortText(actor?.agentEmail, 180);

  if ((!agentName || !agentEmail) && agentUserId && agentUserId !== "system") {
    try {
      const members = TenantMembershipService.listTenantMembers(tenantId);
      const match = members.find(
        (m) =>
          m.userId === agentUserId ||
          (agentEmail && m.email?.toLowerCase() === agentEmail.toLowerCase())
      );
      if (match) {
        if (!agentEmail && match.email) agentEmail = sanitizeShortText(match.email, 180);
        if (!agentName) {
          const fromParts = `${match.firstName || ""} ${match.lastName || ""}`.trim();
          agentName = sanitizeShortText(match.name || fromParts, 120);
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }

  if (!agentName) {
    agentName = agentEmail ? agentEmail.split("@")[0] : agentUserId === "system" ? "Sistem" : "Agent";
  }

  return { agentUserId, agentName, agentEmail };
}

export interface RecordAiUsageEventInput {
  featureId: AiFeatureId;
  actor: AiUsageActor;
  model: string;
  isBatch?: boolean;
  promptTokens: number;
  outputTokens: number;
  totalTokens?: number;
  costUsd?: number;
  usedExactMetadata?: boolean;
  status?: AiUsageStatus;
  errorCode?: string;
  errorMessage?: string;
  httpStatus?: number;
  propertyId?: string;
  durationMs?: number;
  createdAt?: string;
}

export class AiUsageEventRepository {
  /**
   * Persists a single AI usage event to Firestore (`ai_jobs/{id}`) and local cache.
   * Never throws into the caller — telemetry failures are logged silently.
   */
  public static record(input: RecordAiUsageEventInput): AiUsageEventRecord {
    const feature = AI_FEATURE_MAP[input.featureId];
    const tenantId = sanitizeShortText(input.actor?.tenantId, 128) || "ten_brokr_default";
    const agencyName = resolveAgencyDisplayName(tenantId, input.actor?.agencyName);
    const { agentUserId, agentName, agentEmail } = resolveAgentDisplayInfo(tenantId, input.actor);
    const model = sanitizeShortText(input.model || feature.defaultModel, 80);
    const isBatch = Boolean(input.isBatch ?? feature.isBatchDiscount);
    const status: AiUsageStatus = input.status || "success";
    const promptTokens = status === "success" ? Math.max(0, Math.floor(Number(input.promptTokens) || 0)) : 0;
    const outputTokens = status === "success" ? Math.max(0, Math.floor(Number(input.outputTokens) || 0)) : 0;
    const totalTokens =
      status === "success"
        ? Math.max(Math.floor(Number(input.totalTokens) || 0), promptTokens + outputTokens)
        : 0;
    const costUsd =
      status === "success"
        ? input.costUsd !== undefined && Number.isFinite(input.costUsd)
          ? roundUsd(input.costUsd, 6)
          : estimateGeminiCostUsd({ model, promptTokens, outputTokens, isBatch })
        : 0;

    const nowIso = input.createdAt || new Date().toISOString();
    const id = `aiu_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

    const record: AiUsageEventRecord = {
      id,
      kind: "ai_usage_event",
      featureId: input.featureId,
      featureLabel: feature.label,
      tenantId,
      agencyName,
      agentUserId,
      agentName,
      agentEmail,
      model,
      isBatch,
      promptTokens,
      outputTokens,
      totalTokens,
      costUsd,
      usedExactMetadata: Boolean(input.usedExactMetadata),
      status,
      ...(input.errorCode ? { errorCode: sanitizeShortText(input.errorCode, 64) } : {}),
      ...(input.errorMessage ? { errorMessage: sanitizeErrorMessage(input.errorMessage) } : {}),
      ...(typeof input.httpStatus === "number" && Number.isFinite(input.httpStatus) && input.httpStatus > 0
        ? { httpStatus: Math.round(input.httpStatus) }
        : {}),
      ...(input.propertyId ? { propertyId: sanitizeShortText(input.propertyId, 80) } : {}),
      ...(typeof input.durationMs === "number" && Number.isFinite(input.durationMs)
        ? { durationMs: Math.max(0, Math.round(input.durationMs)) }
        : {}),
      createdAt: nowIso,
    };

    try {
      PersistentStoreService.set(COL_AI_USAGE_EVENTS, record.id, record);
    } catch (err: any) {
      logger.warn(`[AiUsageEventRepository] Failed to persist AI usage event: ${err?.message || err}`, {
        module: "telemetry",
      });
    }

    return record;
  }

  /**
   * Convenience wrapper that extracts token counts from either `generateContent`
   * (`response.usageMetadata`) or `interactions.create` (`interaction.usage`),
   * calculates USD cost (with 50% Batch discount if applicable), and records the event.
   */
  public static recordFromGeminiResponse(params: {
    featureId: AiFeatureId;
    actor: AiUsageActor;
    model: string;
    response: any;
    isBatch?: boolean;
    fallbackPromptChars?: number;
    fallbackOutputChars?: number;
    isImageOutput?: boolean;
    propertyId?: string;
    durationMs?: number;
  }): AiUsageEventRecord {
    const tokens = extractDetailedGeminiTokens({
      model: params.model,
      response: params.response,
      isBatch: params.isBatch,
      fallbackPromptChars: params.fallbackPromptChars,
      fallbackOutputChars: params.fallbackOutputChars,
      isImageOutput: params.isImageOutput,
    });

    return this.record({
      featureId: params.featureId,
      actor: params.actor,
      model: params.model,
      isBatch: params.isBatch,
      promptTokens: tokens.promptTokens,
      outputTokens: tokens.outputTokens,
      totalTokens: tokens.totalTokens,
      costUsd: tokens.costUsd,
      usedExactMetadata: tokens.usedExactMetadata,
      status: "success",
      propertyId: params.propertyId,
      durationMs: params.durationMs,
    });
  }

  /**
   * Loads recent AI usage events from Firestore (falling back to local store cache).
   */
  public static async listRawEvents(maxDocs = MAX_QUERY_LIMIT): Promise<AiUsageEventRecord[]> {
    const safeLimit = Math.min(MAX_QUERY_LIMIT, Math.max(20, Math.floor(maxDocs)));
    const byId = new Map<string, AiUsageEventRecord>();

    // Always include local in-memory / disk cached entries so recent writes appear instantaneously
    const localAll = PersistentStoreService.getAll<any>(COL_AI_USAGE_EVENTS);
    for (const item of Object.values(localAll)) {
      if (item && item.kind === "ai_usage_event" && isValidAiFeatureId(item.featureId) && item.createdAt) {
        byId.set(item.id, item as AiUsageEventRecord);
      }
    }

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remote = await PersistentStoreService.remoteRunQueryAtPath<AiUsageEventRecord>("", {
          from: [{ collectionId: COL_AI_USAGE_EVENTS }],
          orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
          limit: safeLimit,
        });
        for (const row of remote) {
          const d = row.data;
          if (d && d.kind === "ai_usage_event" && isValidAiFeatureId(d.featureId) && d.createdAt) {
            byId.set(d.id, d);
          }
        }
      } catch {
        try {
          const hydrated = await PersistentStoreService.hydrateCollectionOnce<any>(
            COL_AI_USAGE_EVENTS,
            10_000
          );
          for (const item of Object.values(hydrated)) {
            if (
              item &&
              item.kind === "ai_usage_event" &&
              isValidAiFeatureId(item.featureId) &&
              item.createdAt
            ) {
              byId.set(item.id, item as AiUsageEventRecord);
            }
          }
        } catch {
          // Keep local entries only
        }
      }
    }

    return Array.from(byId.values()).sort(
      (a, b) => Date.parse(b.createdAt || "") - Date.parse(a.createdAt || "")
    );
  }

  /**
   * Builds the complete Super Admin → AI response:
   * - Summary metrics for EVERY AI functionality tab (for tab counts & overview)
   * - Filtered event log (agency, agent, when, tokens, USD cost) for the active tab
   * - Per-agency breakdown for the active tab
   */
  public static async queryPlatformAiUsage(options?: {
    featureId?: AiFeatureTabId;
    tenantId?: string;
    search?: string;
    days?: number;
    limit?: number;
  }): Promise<AiPlatformUsageResponse> {
    const activeFeature: AiFeatureTabId =
      options?.featureId === "errors" || options?.featureId === "monitor"
        ? options.featureId
        : options?.featureId && options.featureId !== "all" && isValidAiFeatureId(options.featureId)
          ? options.featureId
          : "all";
    const tenantFilter = sanitizeShortText(options?.tenantId, 128);
    const searchQuery = sanitizeShortText(options?.search, 120).toLowerCase();
    const days =
      typeof options?.days === "number" && Number.isFinite(options.days) && options.days > 0
        ? Math.min(365, Math.floor(options.days))
        : 0;
    const cutoffMs = days > 0 ? Date.now() - days * 86_400_000 : 0;
    const limit = Math.min(MAX_RETURNED_EVENTS, Math.max(10, Math.floor(options?.limit ?? 150)));

    const allEvents = await this.listRawEvents(MAX_QUERY_LIMIT);

    // Resolve agency names cleanly against latest TenantResolutionService registry
    const knownAgencies = TenantResolutionService.getAllTenants();
    const agencyNameMap = new Map<string, string>();
    for (const a of knownAgencies) {
      agencyNameMap.set(a.id, a.name);
    }

    const normalizedEvents = allEvents.map((ev) => ({
      ...ev,
      agencyName: agencyNameMap.get(ev.tenantId) || ev.agencyName || ev.tenantId,
      featureLabel: AI_FEATURE_MAP[ev.featureId]?.label || ev.featureLabel || ev.featureId,
    }));

    // Time-range & agency & search filters applied across all tabs so tab counters reflect current filter scope
    const baseFiltered = normalizedEvents.filter((ev) => {
      if (cutoffMs > 0) {
        const ts = Date.parse(ev.createdAt || "");
        if (!Number.isFinite(ts) || ts < cutoffMs) return false;
      }
      if (tenantFilter && tenantFilter !== "all" && ev.tenantId !== tenantFilter) {
        return false;
      }
      if (searchQuery) {
        const hay =
          `${ev.agencyName} ${ev.agentName} ${ev.agentEmail} ${ev.model} ${ev.featureLabel} ${ev.propertyId || ""} ${ev.errorCode || ""} ${ev.errorMessage || ""}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      return true;
    });

    // Build per-feature summaries across all 7 AI functionalities
    const featureSummaries: AiFeatureTabSummary[] = AI_FEATURE_CATALOG.map((def) => {
      const matching = baseFiltered.filter((ev) => ev.featureId === def.id);
      const agenciesSet = new Set<string>();
      const agentsSet = new Set<string>();
      let successCount = 0;
      let rateLimitedCount = 0;
      let errorCount = 0;
      let promptTokens = 0;
      let outputTokens = 0;
      let totalTokens = 0;
      let costUsd = 0;

      for (const ev of matching) {
        agenciesSet.add(ev.tenantId);
        agentsSet.add(`${ev.tenantId}:${ev.agentEmail || ev.agentUserId}`);
        if (ev.status === "rate_limited") rateLimitedCount++;
        else if (ev.status === "error") errorCount++;
        else successCount++;
        promptTokens += ev.promptTokens || 0;
        outputTokens += ev.outputTokens || 0;
        totalTokens += ev.totalTokens || 0;
        costUsd += ev.costUsd || 0;
      }

      return {
        featureId: def.id,
        label: def.label,
        shortLabel: def.shortLabel,
        description: def.description,
        defaultModel: def.defaultModel,
        requestsCount: matching.length,
        successCount,
        rateLimitedCount,
        errorCount,
        promptTokens,
        outputTokens,
        totalTokens,
        costUsd: roundUsd(costUsd, 6),
        uniqueAgenciesCount: agenciesSet.size,
        uniqueAgentsCount: agentsSet.size,
        lastUsedAt: matching[0]?.createdAt ?? null,
      };
    });

    // Build hierarchical Agency > Agent error groups across baseFiltered events
    const allFilteredErrors = baseFiltered.filter((ev) => ev.status !== "success");
    const errorAgencyMap = new Map<
      string,
      {
        tenantId: string;
        agencyName: string;
        totalErrors: number;
        rateLimitedCount: number;
        otherErrorsCount: number;
        lastErrorAt: string;
        agentsMap: Map<string, AiErrorAgentBucket>;
      }
    >();

    for (const ev of allFilteredErrors) {
      let agGroup = errorAgencyMap.get(ev.tenantId);
      if (!agGroup) {
        agGroup = {
          tenantId: ev.tenantId,
          agencyName: ev.agencyName,
          totalErrors: 0,
          rateLimitedCount: 0,
          otherErrorsCount: 0,
          lastErrorAt: ev.createdAt,
          agentsMap: new Map<string, AiErrorAgentBucket>(),
        };
        errorAgencyMap.set(ev.tenantId, agGroup);
      }
      agGroup.totalErrors += 1;
      if (ev.status === "rate_limited") agGroup.rateLimitedCount += 1;
      else agGroup.otherErrorsCount += 1;

      const agentKey = `${ev.agentUserId || "unknown"}:${(ev.agentEmail || "").toLowerCase()}`;
      let agBucket = agGroup.agentsMap.get(agentKey);
      if (!agBucket) {
        agBucket = {
          agentKey,
          agentUserId: ev.agentUserId,
          agentName: ev.agentName || "Agent",
          agentEmail: ev.agentEmail || "",
          errorCount: 0,
          rateLimitedCount: 0,
          lastErrorAt: ev.createdAt,
          lastErrorMessage:
            ev.errorMessage ||
            (ev.status === "rate_limited"
              ? "Limita de solicitări Gemini a fost atinsă temporar. Reîncercați peste câteva momente."
              : ev.errorCode || "Eroare apel AI"),
          lastErrorCode: ev.errorCode || (ev.status === "rate_limited" ? "GEMINI_QUOTA_EXCEEDED" : "AI_ERROR"),
          events: [],
        };
        agGroup.agentsMap.set(agentKey, agBucket);
      }
      agBucket.errorCount += 1;
      if (ev.status === "rate_limited") agBucket.rateLimitedCount += 1;
      if (agBucket.events.length < 50) {
        agBucket.events.push(ev);
      }
    }

    const errorGroupsByAgency: AiErrorAgencyGroup[] = Array.from(errorAgencyMap.values())
      .map((g) => ({
        tenantId: g.tenantId,
        agencyName: g.agencyName,
        totalErrors: g.totalErrors,
        rateLimitedCount: g.rateLimitedCount,
        otherErrorsCount: g.otherErrorsCount,
        affectedAgentsCount: g.agentsMap.size,
        lastErrorAt: g.lastErrorAt,
        agents: Array.from(g.agentsMap.values()).sort(
          (a, b) => Date.parse(b.lastErrorAt) - Date.parse(a.lastErrorAt)
        ),
      }))
      .sort((a, b) => Date.parse(b.lastErrorAt) - Date.parse(a.lastErrorAt));

    // Active tab events
    const tabEvents =
      activeFeature === "errors"
        ? allFilteredErrors
        : activeFeature === "all" || activeFeature === "monitor"
          ? baseFiltered
          : baseFiltered.filter((ev) => ev.featureId === activeFeature);

    const activeAgenciesSet = new Set<string>();
    const activeAgentsSet = new Set<string>();
    let totalSuccess = 0;
    let totalRateLimited = 0;
    let totalError = 0;
    let totalPrompt = 0;
    let totalOutput = 0;
    let totalTokens = 0;
    let totalCostUsd = 0;

    const agencyAgg = new Map<
      string,
      {
        tenantId: string;
        agencyName: string;
        requestsCount: number;
        promptTokens: number;
        outputTokens: number;
        totalTokens: number;
        costUsd: number;
        agents: Set<string>;
        modelCounts: Record<string, number>;
        lastUsedAt: string | null;
      }
    >();

    for (const ev of tabEvents) {
      activeAgenciesSet.add(ev.tenantId);
      activeAgentsSet.add(`${ev.tenantId}:${ev.agentEmail || ev.agentUserId}`);
      if (ev.status === "rate_limited") totalRateLimited++;
      else if (ev.status === "error") totalError++;
      else totalSuccess++;
      totalPrompt += ev.promptTokens || 0;
      totalOutput += ev.outputTokens || 0;
      totalTokens += ev.totalTokens || 0;
      totalCostUsd += ev.costUsd || 0;

      let bucket = agencyAgg.get(ev.tenantId);
      if (!bucket) {
        bucket = {
          tenantId: ev.tenantId,
          agencyName: ev.agencyName,
          requestsCount: 0,
          promptTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          costUsd: 0,
          agents: new Set<string>(),
          modelCounts: {},
          lastUsedAt: ev.createdAt,
        };
        agencyAgg.set(ev.tenantId, bucket);
      }
      bucket.requestsCount += 1;
      bucket.promptTokens += ev.promptTokens || 0;
      bucket.outputTokens += ev.outputTokens || 0;
      bucket.totalTokens += ev.totalTokens || 0;
      bucket.costUsd += ev.costUsd || 0;
      bucket.agents.add(ev.agentEmail || ev.agentUserId);
      bucket.modelCounts[ev.model] = (bucket.modelCounts[ev.model] || 0) + 1;
    }

    const agencyBreakdown: AiAgencyBreakdownRow[] = Array.from(agencyAgg.values())
      .map((b) => {
        let topModel = "—";
        let topCount = -1;
        for (const [m, c] of Object.entries(b.modelCounts)) {
          if (c > topCount) {
            topCount = c;
            topModel = m;
          }
        }
        return {
          tenantId: b.tenantId,
          agencyName: b.agencyName,
          requestsCount: b.requestsCount,
          promptTokens: b.promptTokens,
          outputTokens: b.outputTokens,
          totalTokens: b.totalTokens,
          costUsd: roundUsd(b.costUsd, 6),
          uniqueAgentsCount: b.agents.size,
          topModel,
          lastUsedAt: b.lastUsedAt,
        };
      })
      .sort((a, b) => b.costUsd - a.costUsd || b.totalTokens - a.totalTokens);

    // Filter dropdown options for all known agencies + any tenantId appearing in events
    const agencyOptionsMap = new Map<string, string>();
    for (const a of knownAgencies) {
      agencyOptionsMap.set(a.id, a.name);
    }
    for (const ev of normalizedEvents) {
      if (!agencyOptionsMap.has(ev.tenantId)) {
        agencyOptionsMap.set(ev.tenantId, ev.agencyName);
      }
    }
    const agenciesFilterOptions = Array.from(agencyOptionsMap.entries())
      .map(([tenantId, agencyName]) => ({ tenantId, agencyName }))
      .sort((a, b) => a.agencyName.localeCompare(b.agencyName, "ro"));

    return {
      activeFeature,
      totals: {
        requestsCount: tabEvents.length,
        successCount: totalSuccess,
        rateLimitedCount: totalRateLimited,
        errorCount: totalError,
        promptTokens: totalPrompt,
        outputTokens: totalOutput,
        totalTokens,
        costUsd: roundUsd(totalCostUsd, 6),
        uniqueAgenciesCount: activeAgenciesSet.size,
        uniqueAgentsCount: activeAgentsSet.size,
      },
      features: featureSummaries,
      agencyBreakdown,
      agenciesFilterOptions,
      events: tabEvents.slice(0, limit),
      totalMatchingEvents: tabEvents.length,
      totalErrorsCount: allFilteredErrors.length,
      errorGroupsByAgency,
    };
  }
}
