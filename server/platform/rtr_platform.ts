import { Router, Request, Response } from "express";
import { mwAuthentication } from "../middleware/mw_authentication";
import { mwPlatformAuthorization } from "../middleware/mw_platform-authorization";
import { TenantResolutionService } from "../../src/core/tenancy/svc_tenant-resolution";
import { TenantMembershipService } from "../../src/core/tenancy/svc_tenant-membership";
import { PlatformAdminService } from "../../src/core/platform/svc_platform-admin";
import { PlatformAuditLogRepository } from "../../src/core/platform/repo_platform-audit-log";
import { PlatformSettingsService } from "../../src/core/platform/svc_platform-settings";
import { PlatformGlobalStats } from "../../src/core/platform/typ_platform-admin";
import { createSuccessResponse, createErrorResponse } from "../../src/core/api/api_response";
import { TenantStatus } from "../../src/core/tenancy/typ_tenant-context";
import { PlanService } from "../../src/core/subscription/svc_plan";
import { PlanRepository } from "../../src/core/subscription/repo_plan";
import { SubscriptionService } from "../../src/core/subscription/svc_subscription";
import { SubscriptionRepository } from "../../src/core/subscription/repo_subscription";
import { ModuleCatalogService } from "../../src/core/subscription/svc_module";
import { QuotaService } from "../../src/core/subscription/svc_quota";
import { BillingManager } from "../../src/core/subscription/svc_billing-manager";
import { SubscriptionLifecycleService } from "../../src/core/subscription/svc_subscription-lifecycle";
import { ModuleId } from "../../src/core/subscription/typ_subscription";
import { logger } from "../../src/core/logger/logger";
import { validateProductionEnvironment } from "../../src/core/env/svc_production-config";
import { AutomationConfigRepository } from "../../src/core/automation/repo_automation-config";
import { PersistentStoreService } from "../../src/core/database/svc_persistent-store";
import { SharedLeadStoreService } from "../../src/core/crm/svc_shared-leads-store";
import { AgencySignupService } from "../../src/core/onboarding/svc_agency-signup";
import type { AgencySignupStatus } from "../../src/core/onboarding/typ_agency-signup";
import { getPlatformRootDomain } from "../../src/core/tenancy/svc_tenant-resolution";
import { DomainVerificationService } from "../../src/core/tenancy/svc_domain-verification";
import { AppError } from "../../src/core/errors/app_error";
import {
  invalidateEntityPublicShareCaches,
  schedulePublicSharePrewarmFromRecord,
} from "../cache/svc_share-cache-invalidator";
import {
  backfillAllLeadSummaries,
  backfillTenantLeadSummaries,
} from "../migration/job_backfill-summaries";
import {
  evaluateStageEvolutionGates,
  type MeasuredScaleMetrics,
} from "../../src/core/scale/svc_stage-evolution-gates";
import {
  reconcileAllLeadSummaries,
  reconcileTenantLeadSummaries,
} from "../migration/job_reconcile-summaries";
import {
  PROVENANCE_LABELS,
  TelemetryCollectorService,
} from "../../src/core/telemetry/svc_telemetry-collector";
import { AiUsageEventRepository } from "../../src/core/telemetry/repo_ai-usage-events";
import { PlatformAiBudgetService } from "../../src/core/telemetry/svc_platform-ai-budget";
import {
  isValidAiFeatureId,
  type AiFeatureTabId,
} from "../../src/core/telemetry/typ_ai-usage-events";
import { TransactionalOutboxService } from "../../src/core/jobs/svc_transactional-outbox";
import {
  ALL_WORKLOAD_POOLS,
  HeavyWorkloadOrchestrator,
  type WorkloadPool,
} from "../workers/svc_heavy-workload-orchestrator";
import { ProductionObservabilityService } from "../monitoring/svc_production-observability";
import { platformBillingRouter } from "./rtr_platform-billing";
import { platformMatchingRouter } from "./rtr_platform-matching";
import { platformPortalsRouter } from "./rtr_platform-portals";
import { platformNewsAdminRouter } from "../news/rtr_news";
import { handleOverpassGeoGridImport } from "../maps/hdl_overpass-import";
import { handleAlignReferenceImage } from "../maps/hdl_align-reference-image";
import { handleSeismicRiskParse } from "../maps/hdl_seismic-risk-import";
import { handleSeismicRiskGeocode } from "../maps/hdl_seismic-risk-geocode";

export const platformRouter = Router();

// Protect all /api/platform routes with authentication + platform authorization
platformRouter.use(mwAuthentication, mwPlatformAuthorization);

// Lazily hydrate core platform collections from Cloud Firestore on Super Admin requests
platformRouter.use(async (_req, _res, next) => {
  try {
    if (PersistentStoreService.isRemoteFirestoreConfigured()) {
      await Promise.all([
        TenantResolutionService.hydrateFromFirestore(),
        ModuleCatalogService.hydrateFromFirestore(),
        PersistentStoreService.hydrateCollectionOnce("subscription_plans"),
        PersistentStoreService.hydrateCollectionOnce("subscriptions"),
        PersistentStoreService.hydrateCollectionOnce("tenant_usage"),
        PersistentStoreService.hydrateCollectionOnce("billing_events"),
        PersistentStoreService.hydrateCollectionOnce("platform_settings"),
        PersistentStoreService.hydrateCollectionOnce("matching_configs"),
      ]);
    }
  } catch {
    // Non-fatal hydration fallback
  }
  next();
});

platformRouter.use("/", platformBillingRouter);
platformRouter.use("/matching", platformMatchingRouter);
platformRouter.use("/portals", platformPortalsRouter);
platformRouter.use("/news", platformNewsAdminRouter);
platformRouter.post("/geo-grid/overpass-import", handleOverpassGeoGridImport);
platformRouter.post("/geo-grid/align-reference-image", handleAlignReferenceImage);
platformRouter.post("/geo-grid/seismic-risk/parse", handleSeismicRiskParse);
platformRouter.post("/geo-grid/seismic-risk/geocode", handleSeismicRiskGeocode);

/**
 * GET /api/platform/me
 * Returns the authenticated Platform Super Admin identity (server-verified).
 */
platformRouter.get("/me", (req: Request, res: Response) => {
  res.json(
    createSuccessResponse({
      isPlatformAdmin: true,
      admin: req.platformAdmin || null,
    })
  );
});

interface AgencyAdminNoteRecord {
  id: string;
  tenantId: string;
  author: string;
  content: string;
  createdAt: string;
}

const DEFAULT_PILOT_NOTE: AgencyAdminNoteRecord = {
  id: "note_1",
  tenantId: "ten_brokr_default",
  author: "fountainheadro@gmail.com",
  content: "Agenția pilot principală Brokr. Verificare de securitate periodică validată.",
  createdAt: "2026-02-15T10:30:00.000Z",
};

async function listAgencyAdminNotes(tenantId: string): Promise<AgencyAdminNoteRecord[]> {
  if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
    try {
      const notes = await PersistentStoreService.remoteListAtPath<AgencyAdminNoteRecord>(
        `tenants/${tenantId}/admin_notes`,
        100,
        2,
        { silentOnStatuses: [403] }
      );
      notes.sort((a, b) => Date.parse(b.createdAt || "") - Date.parse(a.createdAt || ""));
      if (notes.length > 0) return notes;
    } catch {
      // Fallback to cached notes if subcollection doesn't exist yet
    }
  }
  const cached = Object.values(
    PersistentStoreService.getAll<AgencyAdminNoteRecord>(`agency_admin_notes__${tenantId}`)
  );
  if (cached.length > 0) {
    cached.sort((a, b) => Date.parse(b.createdAt || "") - Date.parse(a.createdAt || ""));
    return cached;
  }
  return tenantId === "ten_brokr_default" ? [DEFAULT_PILOT_NOTE] : [];
}

/**
 * GET /api/platform/dashboard/stats
 * Aggregates live platform metrics across all registered agencies and members.
 */
platformRouter.get("/dashboard/stats", async (_req: Request, res: Response) => {
  const agencies = TenantResolutionService.getAllTenants();

  let activeAgencies = 0;
  let trialAgencies = 0;
  let suspendedAgencies = 0;
  let cancelledAgencies = 0;
  let totalUsers = 0;
  let activeUsers = 0;

  for (const agency of agencies) {
    if (agency.status === "active") activeAgencies++;
    else if (agency.status === "trial") trialAgencies++;
    else if (agency.status === "suspended") suspendedAgencies++;
    else if (agency.status === "cancelled") cancelledAgencies++;

    const members = await TenantMembershipService.listTenantMembersAsync(agency.id);
    totalUsers += members.length;
    activeUsers += members.filter((m) => m.status === "active").length;
  }

  const [snapshot, auditSummary] = await Promise.all([
    TelemetryCollectorService.buildPerformanceSnapshot(),
    PlatformAuditLogRepository.list({ limit: 250 }),
  ]);

  const stats: PlatformGlobalStats = {
    totalAgencies: agencies.length,
    activeAgencies,
    trialAgencies,
    suspendedAgencies,
    cancelledAgencies,
    totalUsers,
    activeUsers,
    totalStorageMb: snapshot.summary.totalStorageMb,
    totalAiTokensUsed: snapshot.summary.aiTotalTokens,
    totalAiRequests: snapshot.summary.aiRequests,
    estimatedAiCostEur: snapshot.summary.estimatedAiCostEur,
    recentActivityCount: auditSummary.total,
    provenance: "core_api_measured",
    provenanceLabel: PROVENANCE_LABELS.core_api_measured,
  };

  res.json(createSuccessResponse(stats));
});

/**
 * GET /api/platform/agencies
 * Lists all agencies with search, status filtering, and pagination.
 */
platformRouter.get("/agencies", async (req: Request, res: Response) => {
  let agencies = TenantResolutionService.getAllTenants();

  const searchQuery = (req.query.q as string)?.toLowerCase().trim();
  const statusFilter = req.query.status as string;

  if (searchQuery) {
    agencies = agencies.filter(
      (a) =>
        a.name.toLowerCase().includes(searchQuery) ||
        a.subdomain.toLowerCase().includes(searchQuery) ||
        a.id.toLowerCase().includes(searchQuery)
    );
  }

  if (statusFilter && statusFilter !== "all") {
    agencies = agencies.filter((a) => a.status === statusFilter);
  }

  // Enrich agencies with member counts and administrative metadata from Firestore
  const enriched = await Promise.all(
    agencies.map(async (a) => {
      const [members, notes] = await Promise.all([
        TenantMembershipService.listTenantMembersAsync(a.id),
        listAgencyAdminNotes(a.id),
      ]);
      return {
        ...a,
        membersCount: members.length,
        activeMembersCount: members.filter((m) => m.status === "active").length,
        notesCount: notes.length,
      };
    })
  );

  res.json(createSuccessResponse(enriched, { total: enriched.length }));
});

/**
 * GET /api/platform/agencies/:tenantId
 * Retrieves detailed agency record with members, domain info, and notes.
 */
platformRouter.get("/agencies/:tenantId", async (req: Request, res: Response) => {
  const tenantId = req.params.tenantId;
  const agency = TenantResolutionService.getTenantById(tenantId);

  if (!agency) {
    res.status(404).json(createErrorResponse("NOT_FOUND", `Agenția "${tenantId}" nu a fost găsită.`));
    return;
  }

  const [members, notes] = await Promise.all([
    TenantMembershipService.listTenantMembersAsync(tenantId),
    listAgencyAdminNotes(tenantId),
  ]);

  res.json(
    createSuccessResponse({
      agency,
      members,
      notes,
    })
  );
});

/**
 * POST /api/platform/agencies/:tenantId/status
 * Updates agency lifecycle status (active, suspended, trial, cancelled) permanently in Firestore.
 * Audited operation.
 */
platformRouter.post("/agencies/:tenantId/status", async (req: Request, res: Response) => {
  const tenantId = req.params.tenantId;
  const { status, reason } = req.body;

  const validStatuses: TenantStatus[] = ["active", "suspended", "trial", "pending", "cancelled"];
  if (!status || !validStatuses.includes(status)) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Status de agenție invalid."));
    return;
  }

  const agency = TenantResolutionService.getTenantById(tenantId);
  if (!agency) {
    res.status(404).json(createErrorResponse("NOT_FOUND", `Agenția "${tenantId}" nu a fost găsită.`));
    return;
  }

  const oldStatus = agency.status;
  const updatedAgency = await TenantResolutionService.saveTenantAsync({
    ...agency,
    status,
    updatedAt: new Date().toISOString(),
  });

  // Record audit log
  await PlatformAuditLogRepository.record({
    actorUserId: req.authUser!.uid,
    actorEmail: req.authUser!.email,
    actorRole: req.platformAdmin?.role || "super_admin",
    action: status === "suspended" ? "agency_suspended" : "agency_reactivated",
    targetType: "agency",
    targetId: tenantId,
    targetName: updatedAgency.name,
    details: { oldStatus, newStatus: status, reason: reason || "Actualizare administrativă" },
    result: "success",
  });

  res.json(createSuccessResponse(updatedAgency));
});

/**
 * POST /api/platform/agencies/:tenantId/notes
 * Adds an administrative note to an agency permanently in Firestore `/tenants/{tenantId}/admin_notes/{noteId}`.
 * Audited operation.
 */
platformRouter.post("/agencies/:tenantId/notes", async (req: Request, res: Response) => {
  const tenantId = req.params.tenantId;
  const { content } = req.body;

  if (!content || typeof content !== "string" || content.trim() === "") {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Conținutul notei este obligatoriu."));
    return;
  }

  const agency = TenantResolutionService.getTenantById(tenantId);
  if (!agency) {
    res.status(404).json(createErrorResponse("NOT_FOUND", `Agenția "${tenantId}" nu a fost găsită.`));
    return;
  }

  const newNote: AgencyAdminNoteRecord = {
    id: `note_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    tenantId,
    author: req.authUser!.email,
    content: content.trim(),
    createdAt: new Date().toISOString(),
  };

  if (process.env.NODE_ENV !== "test" || PersistentStoreService.isRemoteFirestoreConfigured()) {
    await PersistentStoreService.remoteSetAtPath(
      `tenants/${tenantId}/admin_notes/${newNote.id}`,
      newNote
    );
  }
  PersistentStoreService.setCacheOnly(`agency_admin_notes__${tenantId}`, newNote.id, newNote);

  await PlatformAuditLogRepository.record({
    actorUserId: req.authUser!.uid,
    actorEmail: req.authUser!.email,
    actorRole: req.platformAdmin?.role || "super_admin",
    action: "agency_note_added",
    targetType: "agency",
    targetId: tenantId,
    targetName: agency.name,
    details: { noteId: newNote.id },
    result: "success",
  });

  res.status(201).json(createSuccessResponse(newNote));
});

/**
 * GET /api/platform/users
 * Lists platform administrators.
 */
platformRouter.get("/users", (req: Request, res: Response) => {
  const admins = PlatformAdminService.listPlatformAdmins();
  res.json(createSuccessResponse(admins, { total: admins.length }));
});

/**
 * GET /api/platform/domains
 * Lists all registered platform domains and live DNS verification states.
 */
platformRouter.get("/domains", async (req: Request, res: Response) => {
  await TenantResolutionService.hydrateFromFirestore();
  const agencies = TenantResolutionService.getAllTenants();
  const settings = PlatformSettingsService.getSettings();
  const rawHost =
    (req.headers["x-forwarded-host"] as string) ||
    (req.headers.host as string) ||
    req.hostname ||
    "";

  const domainList: Array<Record<string, any>> = [
    {
      domain: settings.configuredRootDomain ? settings.configuredRootDomain : "Domeniu rădăcină neconfigurat",
      type: "platform_root",
      status: settings.configuredRootDomain ? "active" : "pending_configuration",
      target: "Platform Website",
      isCustom: false,
    },
    {
      domain: settings.configuredRootDomain
        ? `${settings.adminSubdomain}.${settings.configuredRootDomain}`
        : `${settings.adminSubdomain}.[root-domain]`,
      type: "platform_admin",
      status: settings.configuredRootDomain ? "active" : "pending_configuration",
      target: "Platform Super Admin",
      isCustom: false,
    },
  ];

  for (const a of agencies) {
    const summary = DomainVerificationService.getAgencyDomainSummary(a.id, rawHost);
    domainList.push({
      tenantId: a.id,
      subdomain: a.subdomain,
      customDomain: summary.customDomain,
      domain: `${a.subdomain}.${summary.rootDomain}`,
      type: "agency_subdomain",
      status: a.status === "active" ? "active" : a.status === "suspended" ? "suspended" : "trial",
      target: a.name,
      isCustom: false,
    });

    if (summary.customDomain) {
      domainList.push({
        tenantId: a.id,
        subdomain: a.subdomain,
        customDomain: summary.customDomain,
        domain: summary.customDomain,
        type: "agency_custom",
        status:
          a.status === "suspended"
            ? "suspended"
            : summary.customDomainStatus || "unverified",
        customDomainStatus: summary.customDomainStatus || "unverified",
        verificationToken: summary.verificationToken,
        lastCheckedAt: summary.customDomainLastCheckedAt,
        verifiedAt: summary.customDomainVerifiedAt,
        lastError: summary.customDomainLastError,
        dnsInstructions: summary.dnsInstructions,
        target: a.name,
        isCustom: true,
      });
    }
  }

  res.json(createSuccessResponse(domainList, { total: domainList.length }));
});

/**
 * PUT /api/platform/domains/:tenantId
 * Allows Platform Super Admin to update an agency's subdomain or custom domain with collision validation.
 */
platformRouter.put("/domains/:tenantId", async (req: Request, res: Response) => {
  try {
    const tenantId = req.params.tenantId;
    const actorEmail = req.platformAdmin?.email || "platform_admin";
    const rawHost =
      (req.headers["x-forwarded-host"] as string) ||
      (req.headers.host as string) ||
      req.hostname ||
      "";

    const summary = await DomainVerificationService.updatePlatformTenantDomainAsync(
      tenantId,
      {
        ...(req.body?.subdomain !== undefined ? { subdomain: String(req.body.subdomain) } : {}),
        ...(req.body?.customDomain !== undefined
          ? { customDomain: req.body.customDomain === null ? null : String(req.body.customDomain) }
          : {}),
      },
      actorEmail,
      rawHost
    );

    res.json(createSuccessResponse(summary));
  } catch (err: any) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la actualizarea domeniului agenției."));
  }
});

/**
 * POST /api/platform/domains/:tenantId/verify
 * Triggers live DNS CNAME/TXT verification for a custom agency domain, or optional manual force-verify by Super Admin.
 */
platformRouter.post("/domains/:tenantId/verify", async (req: Request, res: Response) => {
  try {
    const tenantId = req.params.tenantId;
    const actorEmail = req.platformAdmin?.email || "platform_admin";
    const forceVerify = req.body?.forceVerify === true;
    const rawHost =
      (req.headers["x-forwarded-host"] as string) ||
      (req.headers.host as string) ||
      req.hostname ||
      "";

    const result = await DomainVerificationService.verifyAgencyCustomDomainAsync(tenantId, {
      forceVerify,
      actorEmail,
      requestHost: rawHost,
    });

    res.json(createSuccessResponse(result));
  } catch (err: any) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la verificarea DNS a domeniului."));
  }
});

/**
 * GET /api/platform/analytics
 * Returns global platform metrics.
 */
platformRouter.get("/analytics", async (_req: Request, res: Response) => {
  const snapshot = await TelemetryCollectorService.buildPerformanceSnapshot();
  const totalStorageLimitMb = snapshot.agencies.reduce((sum, a) => {
    const { quotas } = QuotaService.getEffectiveQuotas(a.tenantId);
    return sum + (quotas.storageMb > 0 ? quotas.storageMb : 0);
  }, 0);
  const totalAiTokenLimit = snapshot.agencies.reduce((sum, a) => sum + Math.max(0, a.aiTokenLimit), 0);

  const storageUtilizationPercent =
    totalStorageLimitMb > 0
      ? Math.min(100, Math.round((snapshot.summary.totalStorageMb / totalStorageLimitMb) * 100))
      : 0;
  const aiTokensMonthlyUtilizationPercent =
    totalAiTokenLimit > 0
      ? Math.min(100, Math.round((snapshot.summary.aiTotalTokens / totalAiTokenLimit) * 100))
      : 0;
  const monthlyActiveAgents = snapshot.agencies.reduce((sum, a) => sum + a.activeAgents, 0);

  const metrics = {
    totalAgencies: snapshot.summary.totalAgencies,
    activeAgencies: snapshot.summary.activeAgencies,
    trialAgencies: snapshot.summary.trialAgencies,
    suspendedAgencies: snapshot.summary.suspendedAgencies,
    agenciesGrowthRate: `${snapshot.summary.activeAgencies}/${snapshot.summary.totalAgencies} active`,
    monthlyActiveAgents,
    storageUtilizationPercent,
    aiTokensMonthlyUtilizationPercent,
    provenance: "core_api_measured",
    provenanceLabel: PROVENANCE_LABELS.core_api_measured,
  };

  res.json(createSuccessResponse(metrics));
});

/**
 * GET /api/platform/ai-usage
 * Returns real measured Gemini AI consumption by agency (`Core API · Measured`).
 */
platformRouter.get("/ai-usage", (_req: Request, res: Response) => {
  const usageByAgency = TelemetryCollectorService.getRealAgencyAiUsage();
  res.json(createSuccessResponse(usageByAgency));
});

/**
 * GET /api/platform/ai/events
 * Super Admin AI section: per-functionality tabs, per-agency breakdown, and granular
 * event log (agency, agent, timestamp, model, tokens, cost in USD).
 */
platformRouter.get("/ai/events", async (req: Request, res: Response) => {
  try {
    const rawFeature = typeof req.query.feature === "string" ? req.query.feature.trim() : "all";
    const featureId: AiFeatureTabId =
      rawFeature === "all" ||
      rawFeature === "errors" ||
      rawFeature === "monitor" ||
      isValidAiFeatureId(rawFeature)
        ? rawFeature
        : "all";
    const tenantId = typeof req.query.tenantId === "string" ? req.query.tenantId.trim() : undefined;
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 120) : undefined;
    const parsedDays = Number(req.query.days);
    const days = Number.isFinite(parsedDays) && parsedDays > 0 ? Math.min(365, Math.floor(parsedDays)) : 0;
    const parsedLimit = Number(req.query.limit);
    const limit =
      Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(250, Math.floor(parsedLimit)) : 150;

    const payload = await AiUsageEventRepository.queryPlatformAiUsage({
      featureId,
      tenantId,
      search,
      days,
      limit,
    });
    res.json(createSuccessResponse(payload));
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la încărcarea datelor AI."));
  }
});

/**
 * GET /api/platform/ai/health
 * Real-time CRM-level AI health monitor: remaining daily tokens & requests, monthly USD budget,
 * live 429/error alerts, per-agency quota watchlist, and direct billing/quota links.
 */
platformRouter.get("/ai/health", async (_req: Request, res: Response) => {
  try {
    const snapshot = await PlatformAiBudgetService.buildHealthSnapshot();
    res.json(createSuccessResponse(snapshot));
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la încărcarea stării AI."));
  }
});

/**
 * PUT /api/platform/ai/budget
 * Updates CRM-level AI budget, daily limits, preventive warning thresholds, and billing portal link.
 */
platformRouter.put("/ai/budget", async (req: Request, res: Response) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const actorUserId = req.platformAdmin?.userId || req.authUser?.uid || "super_admin";

    if (
      typeof body.billingPortalUrl === "string" &&
      body.billingPortalUrl.trim() !== ""
    ) {
      let validHttps = false;
      try {
        const parsed = new URL(body.billingPortalUrl.trim());
        validHttps = parsed.protocol === "https:";
      } catch {
        validHttps = false;
      }
      if (!validHttps) {
        return res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Link-ul personalizat de plăți trebuie să fie un URL valid https://."
            )
          );
      }
    }

    const updated = await PlatformAiBudgetService.updateConfigAsync(
      {
        monthlyBudgetUsd: body.monthlyBudgetUsd,
        dailyTokenLimit: body.dailyTokenLimit,
        dailyRequestLimit: body.dailyRequestLimit,
        warningThresholdPct: body.warningThresholdPct,
        criticalThresholdPct: body.criticalThresholdPct,
        billingPortalUrl:
          typeof body.billingPortalUrl === "string" ? body.billingPortalUrl : undefined,
        autoRecommendBatchOn429:
          typeof body.autoRecommendBatchOn429 === "boolean"
            ? body.autoRecommendBatchOn429
            : undefined,
      },
      actorUserId
    );

    await PlatformAuditLogRepository.record({
      actorUserId,
      actorEmail: req.platformAdmin?.email || req.authUser?.email || "super_admin",
      actorRole: req.platformAdmin?.role || "super_admin",
      action: "platform_settings_updated",
      targetType: "settings",
      targetId: updated.id,
      targetName: "AI Budget & Quotas",
      details: {
        monthlyBudgetUsd: updated.monthlyBudgetUsd,
        dailyTokenLimit: updated.dailyTokenLimit,
        dailyRequestLimit: updated.dailyRequestLimit,
        warningThresholdPct: updated.warningThresholdPct,
        criticalThresholdPct: updated.criticalThresholdPct,
      },
      result: "success",
    });

    const snapshot = await PlatformAiBudgetService.buildHealthSnapshot();
    res.json(createSuccessResponse(snapshot));
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Nu s-a putut salva bugetul AI."));
  }
});

/**
 * GET /api/platform/audit-logs
 * Retrieves platform audit logs.
 */
platformRouter.get("/audit-logs", async (req: Request, res: Response) => {
  const limit = parseInt(req.query.limit as string) || 50;
  const targetType = req.query.targetType as string;
  const action = req.query.action as string;

  const result = await PlatformAuditLogRepository.list({ limit, targetType, action });
  res.json(createSuccessResponse(result.items, { total: result.total }));
});

/**
 * GET /api/platform/settings
 * Retrieves platform configuration settings directly from Firestore.
 */
platformRouter.get("/settings", async (req: Request, res: Response) => {
  const settings = await PlatformSettingsService.getSettingsAsync();
  res.json(createSuccessResponse(settings));
});

/**
 * PUT /api/platform/settings
 * Updates platform configuration settings permanently in Firestore. Audited operation.
 */
platformRouter.put("/settings", async (req: Request, res: Response) => {
  const updates = req.body;
  const updated = await PlatformSettingsService.updateSettingsAsync(updates, req.authUser!.uid);

  await PlatformAuditLogRepository.record({
    actorUserId: req.authUser!.uid,
    actorEmail: req.authUser!.email,
    actorRole: req.platformAdmin?.role || "super_admin",
    action: "platform_settings_updated",
    targetType: "settings",
    targetId: updated.id,
    targetName: "Platform Settings",
    details: { updates },
    result: "success",
  });

  res.json(createSuccessResponse(updated));
});

/**
 * GET /api/platform/automation/title-rule
 * Retrieves the platform-wide default external ad title automation rule (Super Admin).
 */
platformRouter.get("/automation/title-rule", async (req: Request, res: Response) => {
  try {
    const record = await AutomationConfigRepository.getPlatformDefaultRecordAsync();
    res.json(createSuccessResponse(record));
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la încărcarea regulii implicite."));
  }
});

/**
 * PUT /api/platform/automation/title-rule
 * Updates the platform-wide default external ad title automation rule permanently in Firestore.
 */
platformRouter.put("/automation/title-rule", async (req: Request, res: Response) => {
  try {
    const payload = req.body?.titleRule || req.body;
    const updated = await AutomationConfigRepository.savePlatformDefaultTitleRuleAsync(
      payload,
      req.authUser!.email
    );

    await PlatformAuditLogRepository.record({
      actorUserId: req.authUser!.uid,
      actorEmail: req.authUser!.email,
      actorRole: req.platformAdmin?.role || "super_admin",
      action: "platform_automation_default_updated",
      targetType: "settings",
      targetId: updated.id,
      targetName: "Default External Ad Title Rule",
      details: {
        minChars: updated.titleRule.minChars,
        maxChars: updated.titleRule.maxChars,
        enabled: updated.titleRule.enabled,
      },
      result: "success",
    });

    res.json(createSuccessResponse(updated));
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la salvarea regulii implicite."));
  }
});

/**
 * POST /api/platform/automation/title-rule/reset
 * Resets the platform-wide default title automation rule back to built-in system defaults permanently in Firestore.
 */
platformRouter.post("/automation/title-rule/reset", async (req: Request, res: Response) => {
  try {
    const reset = await AutomationConfigRepository.resetPlatformDefaultTitleRuleAsync(
      req.authUser!.email
    );

    await PlatformAuditLogRepository.record({
      actorUserId: req.authUser!.uid,
      actorEmail: req.authUser!.email,
      actorRole: req.platformAdmin?.role || "super_admin",
      action: "platform_automation_default_reset",
      targetType: "settings",
      targetId: reset.id,
      targetName: "Default External Ad Title Rule",
      details: {},
      result: "success",
    });

    res.json(createSuccessResponse(reset));
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la resetarea regulii implicite."));
  }
});

/* ========================================================================== */
/* PHASE 5: PLANS, SUBSCRIPTIONS, MODULES, USAGE, AND BILLING ENDPOINTS        */
/* ========================================================================== */

/**
 * GET /api/platform/plans
 * Lists all subscription plans.
 */
platformRouter.get("/plans", (req: Request, res: Response) => {
  const statusFilter = req.query.status as string | undefined;
  const plans = PlanService.listPlans(statusFilter);
  res.json(createSuccessResponse(plans));
});

/**
 * POST /api/platform/plans
 * Creates a new subscription plan permanently in Cloud Firestore.
 */
platformRouter.post("/plans", async (req: Request, res: Response) => {
  try {
    const created = await PlanService.createPlanAsync(req.body);

    await PlatformAuditLogRepository.record({
      actorUserId: req.authUser!.uid,
      actorEmail: req.authUser!.email,
      actorRole: req.platformAdmin?.role || "super_admin",
      action: "platform_plan_created",
      targetType: "plan",
      targetId: created.id,
      targetName: created.displayName,
      details: { plan: created },
      result: "success",
    });

    res.status(201).json(createSuccessResponse(created));
  } catch (err: any) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * GET /api/platform/plans/:id
 * Retrieves a specific subscription plan.
 */
platformRouter.get("/plans/:id", (req: Request, res: Response) => {
  try {
    const plan = PlanService.getPlanById(req.params.id);
    res.json(createSuccessResponse(plan));
  } catch (err: any) {
    res.status(404).json(createErrorResponse("NOT_FOUND", err?.message || String(err)));
  }
});

/**
 * PUT /api/platform/plans/:id
 * Updates an existing subscription plan permanently in Cloud Firestore.
 */
platformRouter.put("/plans/:id", async (req: Request, res: Response) => {
  try {
    const updated = await PlanService.updatePlanAsync(req.params.id, req.body);

    await PlatformAuditLogRepository.record({
      actorUserId: req.authUser!.uid,
      actorEmail: req.authUser!.email,
      actorRole: req.platformAdmin?.role || "super_admin",
      action: "platform_plan_updated",
      targetType: "plan",
      targetId: updated.id,
      targetName: updated.displayName,
      details: { updates: req.body },
      result: "success",
    });

    res.json(createSuccessResponse(updated));
  } catch (err: any) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * PATCH /api/platform/plans/:id/status
 * Updates plan status (active, inactive, archived) permanently in Cloud Firestore.
 */
platformRouter.patch("/plans/:id/status", async (req: Request, res: Response) => {
  try {
    const { status } = req.body;
    if (!["active", "inactive", "archived"].includes(status)) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Status invalid. Valori permise: active, inactive, archived."));
      return;
    }

    const updated = await PlanService.setPlanStatusAsync(req.params.id, status);

    await PlatformAuditLogRepository.record({
      actorUserId: req.authUser!.uid,
      actorEmail: req.authUser!.email,
      actorRole: req.platformAdmin?.role || "super_admin",
      action: "platform_plan_status_changed",
      targetType: "plan",
      targetId: updated.id,
      targetName: updated.displayName,
      details: { newStatus: status },
      result: "success",
    });

    res.json(createSuccessResponse(updated));
  } catch (err: any) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * GET /api/platform/subscriptions
 * Lists subscriptions across all agencies with filtering.
 */
platformRouter.get("/subscriptions", async (req: Request, res: Response) => {
  const status = req.query.status as string | undefined;
  const planId = req.query.planId as string | undefined;

  await Promise.all([
    TenantResolutionService.hydrateFromFirestore().catch(() => {}),
    SubscriptionRepository.hydrateAsync().catch(() => {}),
    PlanRepository.hydrateAsync().catch(() => {}),
    ModuleCatalogService.hydrateFromFirestore().catch(() => {}),
  ]);

  // Ensure every registered agency (including ten_brokr_default and newly registered Firestore agencies)
  // has a manageable subscription record before listing.
  const allAgencies = TenantResolutionService.getAllTenants();
  for (const agency of allAgencies) {
    SubscriptionRepository.ensureForTenant(agency);
  }

  const subs = SubscriptionService.listSubscriptions({ status, planId });
  subs.sort((a, b) => {
    if (a.tenantId === "ten_brokr_default") return -1;
    if (b.tenantId === "ten_brokr_default") return 1;
    return a.tenantId.localeCompare(b.tenantId);
  });

  const enriched = subs.map((s) => {
    const agency = TenantResolutionService.getTenantById(s.tenantId);
    const plan = PlanService.getPlanById(s.planId);
    const usage = QuotaService.getUsage(s.tenantId);
    const { modules: effectiveModules } = QuotaService.getEffectiveQuotas(s.tenantId);
    const entitlements = QuotaService.getTenantEntitlements(s.tenantId);
    return {
      ...s,
      seatCount: entitlements.seatCount,
      pricingModel: entitlements.pricingModel,
      agencyName: agency?.name || s.tenantId,
      subdomain: agency?.subdomain || "",
      planDisplayName: plan?.displayName || s.planId,
      currency: plan?.currency || "EUR",
      priceMonthly: plan?.priceMonthly || 0,
      estimatedPeriodNet: entitlements.estimatedPeriodNet,
      estimatedPeriodGross: entitlements.estimatedPeriodGross,
      daysRemainingInGrace: entitlements.daysRemainingInGrace,
      effectiveModules,
      moduleOverrideMode: s.moduleOverrideMode || "additive",
      customModules: s.customModules || [],
      disabledModules: s.disabledModules || [],
      usage,
    };
  });

  res.json(createSuccessResponse(enriched));
});

async function ensureTenantSubscriptionHydrated(tenantId: string): Promise<void> {
  await QuotaService.hydrateTenantStateAsync(tenantId);
  const agency =
    (await TenantResolutionService.hydrateSingleTenantFromFirestore(tenantId).catch(() => null)) ||
    TenantResolutionService.getTenantById(tenantId);
  if (agency) {
    SubscriptionRepository.ensureForTenant(agency);
  }
}

/**
 * GET /api/platform/subscriptions/:tenantId
 * Retrieves detailed subscription and entitlement breakdown for a specific agency.
 */
platformRouter.get("/subscriptions/:tenantId", async (req: Request, res: Response) => {
  try {
    const tenantId = req.params.tenantId;
    await ensureTenantSubscriptionHydrated(tenantId);
    const entitlements = QuotaService.getTenantEntitlements(tenantId);
    const subscription = SubscriptionService.getByTenantId(tenantId);
    res.json(createSuccessResponse({ subscription, entitlements }));
  } catch (err: any) {
    res.status(404).json(createErrorResponse("NOT_FOUND", err?.message || String(err)));
  }
});

/**
 * PATCH /api/platform/subscriptions/:tenantId/plan
 * Super Admin administrative plan change for an agency (persisted durably in Cloud Firestore).
 */
platformRouter.patch("/subscriptions/:tenantId/plan", async (req: Request, res: Response) => {
  try {
    const { planId, billingInterval = "month", seatCount } = req.body;
    if (!planId) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "planId este obligatoriu."));
      return;
    }

    await ensureTenantSubscriptionHydrated(req.params.tenantId);

    const updated = await SubscriptionService.changePlanAsync(
      req.params.tenantId,
      planId,
      billingInterval,
      req.authUser!.email,
      seatCount !== undefined ? Number(seatCount) : undefined
    );

    res.json(createSuccessResponse(updated));
  } catch (err: any) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * PATCH /api/platform/subscriptions/:tenantId/seats
 * Super Admin updates licensed agent seat count for an agency with active-member floor validation.
 */
platformRouter.patch("/subscriptions/:tenantId/seats", async (req: Request, res: Response) => {
  try {
    await ensureTenantSubscriptionHydrated(req.params.tenantId);
    const seatCount = Number(req.body?.seatCount);
    const updated = await SubscriptionLifecycleService.updateSeatCountAsync(
      req.params.tenantId,
      seatCount,
      req.authUser!.email
    );
    const entitlements = QuotaService.getTenantEntitlements(req.params.tenantId);
    res.json(createSuccessResponse({ subscription: updated, entitlements }));
  } catch (err: any) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * POST /api/platform/subscriptions/lifecycle-sweep
 * Evaluates all subscriptions for expired trials (trialing -> past_due) and expired grace periods (past_due -> suspended).
 */
platformRouter.post("/subscriptions/lifecycle-sweep", async (req: Request, res: Response) => {
  try {
    const result = await SubscriptionLifecycleService.runLifecycleSweepAsync(
      req.platformAdmin?.email || req.authUser?.email || "platform_admin"
    );
    res.json(createSuccessResponse(result));
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la rularea verificării de ciclu de viață."));
  }
});

/**
 * PATCH /api/platform/subscriptions/:tenantId/status
 * Super Admin administrative status change (active, past_due, suspended, cancelled).
 */
platformRouter.patch("/subscriptions/:tenantId/status", async (req: Request, res: Response) => {
  try {
    const { status, reason } = req.body;
    if (!status || !reason) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "status și reason sunt obligatorii."));
      return;
    }

    await ensureTenantSubscriptionHydrated(req.params.tenantId);

    const updated = await SubscriptionService.updateStatusAsync(
      req.params.tenantId,
      status,
      reason,
      req.authUser!.email
    );

    res.json(createSuccessResponse(updated));
  } catch (err: any) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * POST /api/platform/subscriptions/:tenantId/addons
 * Super Admin adds an add-on to an agency (persisted durably in Cloud Firestore).
 */
platformRouter.post("/subscriptions/:tenantId/addons", async (req: Request, res: Response) => {
  try {
    const { addonId, quantity = 1 } = req.body;
    if (!addonId) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "addonId este obligatoriu."));
      return;
    }

    await ensureTenantSubscriptionHydrated(req.params.tenantId);

    const updated = await SubscriptionService.addAddonAsync(
      req.params.tenantId,
      addonId,
      Number(quantity),
      req.authUser!.email
    );

    res.json(createSuccessResponse(updated));
  } catch (err: any) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * DELETE /api/platform/subscriptions/:tenantId/addons/:addonId
 * Super Admin removes an add-on from an agency (persisted durably in Cloud Firestore).
 */
platformRouter.delete("/subscriptions/:tenantId/addons/:addonId", async (req: Request, res: Response) => {
  try {
    await ensureTenantSubscriptionHydrated(req.params.tenantId);

    const updated = await SubscriptionService.removeAddonAsync(
      req.params.tenantId,
      req.params.addonId,
      req.authUser!.email
    );
    res.json(createSuccessResponse(updated));
  } catch (err: any) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * PATCH /api/platform/subscriptions/:tenantId/modules
 * Super Admin configures custom per-agency modules (additive or exact custom bundle).
 */
platformRouter.patch("/subscriptions/:tenantId/modules", async (req: Request, res: Response) => {
  try {
    await ensureTenantSubscriptionHydrated(req.params.tenantId);

    const { moduleOverrideMode = "additive", customModules = [], disabledModules = [] } = req.body || {};
    const updated = await SubscriptionService.updateCustomModulesAsync(
      req.params.tenantId,
      {
        moduleOverrideMode,
        customModules,
        disabledModules,
      },
      req.authUser!.email
    );
    const { modules: effectiveModules } = QuotaService.getEffectiveQuotas(req.params.tenantId);
    res.json(createSuccessResponse({ ...updated, effectiveModules }));
  } catch (err: any) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * GET /api/platform/modules
 * Lists central module catalogue and available add-ons hydrated from Cloud Firestore.
 */
platformRouter.get("/modules", async (_req: Request, res: Response) => {
  await ModuleCatalogService.hydrateFromFirestore();
  const modules = ModuleCatalogService.getAllModules();
  const addons = ModuleCatalogService.getAllAddons();
  const plans = PlanService.listPlans();

  // Annotate modules with which plans include them
  const enrichedModules = modules.map((m) => {
    const includedInPlans = plans
      .filter((p) => p.includedModules.includes(m.id))
      .map((p) => ({ id: p.id, displayName: p.displayName }));
    return {
      ...m,
      includedInPlans,
    };
  });

  res.json(createSuccessResponse({ modules: enrichedModules, addons }));
});

/**
 * PATCH /api/platform/modules/:id
 * Toggles module active status or add-on eligibility permanently in Cloud Firestore.
 */
platformRouter.patch("/modules/:id", async (req: Request, res: Response) => {
  try {
    const { isActive, canBePurchasedAsAddon, addonPriceMonthly } = req.body || {};
    const existing = ModuleCatalogService.getModuleById(req.params.id as ModuleId);
    if (!existing) {
      res.status(404).json(createErrorResponse("NOT_FOUND", `Modulul ${req.params.id} nu a fost găsit.`));
      return;
    }

    const parsedPrice =
      addonPriceMonthly !== undefined && addonPriceMonthly !== ""
        ? Number(addonPriceMonthly)
        : undefined;
    if (parsedPrice !== undefined && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Prețul lunar trebuie să fie un număr pozitiv."));
      return;
    }

    const updated = await ModuleCatalogService.updateModuleStatusAsync(
      req.params.id as ModuleId,
      isActive !== undefined ? Boolean(isActive) : existing.isActive,
      canBePurchasedAsAddon !== undefined ? Boolean(canBePurchasedAsAddon) : undefined,
      parsedPrice
    );

    await PlatformAuditLogRepository.record({
      actorUserId: req.authUser!.uid,
      actorEmail: req.authUser!.email,
      actorRole: req.platformAdmin?.role || "super_admin",
      action: "platform_module_updated",
      targetType: "module",
      targetId: updated.id,
      targetName: updated.name,
      details: {
        isActive: updated.isActive,
        canBePurchasedAsAddon: updated.canBePurchasedAsAddon,
        addonPriceMonthly: updated.addonPriceMonthly,
      },
      result: "success",
    });

    res.json(createSuccessResponse(updated));
  } catch (err: any) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * GET /api/platform/usage
 * Global overview of resource quotas and consumption across agencies.
 */
platformRouter.get("/usage", (req: Request, res: Response) => {
  const agencies = TenantResolutionService.getAllTenants();
  const rows = agencies.map((agency) => {
    const workload = HeavyWorkloadOrchestrator.getTenantWorkloadSnapshot(agency.id);
    try {
      const entitlements = QuotaService.getTenantEntitlements(agency.id);
      return {
        tenantId: agency.id,
        agencyName: agency.name,
        subdomain: agency.subdomain,
        planDisplayName: entitlements.planDisplayName,
        status: entitlements.subscriptionStatus,
        usage: entitlements.currentUsage,
        quotas: entitlements.effectiveQuotas,
        warnings: entitlements.warnings,
        workload,
      };
    } catch {
      return {
        tenantId: agency.id,
        agencyName: agency.name,
        subdomain: agency.subdomain,
        planDisplayName: "Nedefinit",
        status: agency.status,
        usage: {
          agents: 0,
          properties: 0,
          leads: 0,
          aiTokens: 0,
          aiRequests: 0,
          storageMb: 0,
          scrapeJobs: 0,
          imageJobs: 0,
          pdfJobs: 0,
        },
        quotas: {
          maxAgents: 0,
          maxProperties: 0,
          maxLeads: 0,
          monthlyAiTokens: 0,
          monthlyAiRequests: 0,
          storageMb: 0,
          maxConcurrentJobs: workload.limits.maxConcurrentJobs,
          maxConcurrentScrapes: workload.limits.maxConcurrentScrapes,
          monthlyScrapes: workload.limits.monthlyScrapes,
          monthlyImageJobs: workload.limits.monthlyImageJobs,
          monthlyPdfJobs: workload.limits.monthlyPdfJobs,
          jobTimeoutSec: workload.limits.jobTimeoutSec,
        },
        warnings: [],
        workload,
      };
    }
  });

  res.json(createSuccessResponse(rows));
});

/**
 * GET /api/platform/usage/pools
 * Live status of the 4 isolated heavy workload pools (scrape, media, ai, pdf) and recent failures.
 */
platformRouter.get("/usage/pools", (_req: Request, res: Response) => {
  res.json(
    createSuccessResponse({
      pools: HeavyWorkloadOrchestrator.getPoolSnapshots(),
      recentFailures: HeavyWorkloadOrchestrator.getRecentFailures(25),
    })
  );
});

/**
 * POST /api/platform/usage/:tenantId/reset-circuit
 * Super Admin 1-click reset for an agency's isolated worker circuit breaker(s).
 */
platformRouter.post("/usage/:tenantId/reset-circuit", (req: Request, res: Response) => {
  const tenantId = String(req.params.tenantId || "").trim();
  if (!tenantId) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", "tenantId lipsește."));
    return;
  }
  const rawPool = typeof req.body?.pool === "string" ? req.body.pool.trim() : "";
  const pool = ALL_WORKLOAD_POOLS.includes(rawPool as WorkloadPool)
    ? (rawPool as WorkloadPool)
    : undefined;
  const result = HeavyWorkloadOrchestrator.resetCircuit(tenantId, pool);
  res.json(
    createSuccessResponse({
      tenantId,
      resetPools: result.resetPools,
      workload: HeavyWorkloadOrchestrator.getTenantWorkloadSnapshot(tenantId),
    })
  );
});

/* Billing status, invoices, PDFs & transactional emails are mounted via platformBillingRouter */

/**
 * GET /api/platform/observability/metrics
 * Exposes structured operational counters, API latency metrics, and production readiness checks
 * strictly for Platform Super Admins.
 */
platformRouter.get("/observability/metrics", (_req: Request, res: Response) => {
  const operational = logger.getOperationalMetrics();
  const environmentValidation = validateProductionEnvironment();
  const alerts = ProductionObservabilityService.evaluateAlerts();
  res.json(
    createSuccessResponse({
      operational,
      environmentValidation,
      observability: alerts,
    })
  );
});

/**
 * GET /api/platform/observability/alerts
 * Returns live SLO/quota alerts, deduplicated client/server error groups, and SLO window metrics.
 */
platformRouter.get("/observability/alerts", (_req: Request, res: Response) => {
  const snapshot = ProductionObservabilityService.evaluateAlerts();
  res.json(createSuccessResponse(snapshot));
});

/**
 * POST /api/platform/observability/alerts/:alertId/ack
 * Acknowledges an active observability alert (Super Admin only, audited).
 */
platformRouter.post("/observability/alerts/:alertId/ack", async (req: Request, res: Response) => {
  const alertId = String(req.params.alertId || "").trim();
  if (!alertId || alertId.length > 100) {
    res.status(400).json(createErrorResponse("VALIDATION_ERROR", "alertId invalid."));
    return;
  }

  const acked = ProductionObservabilityService.acknowledgeAlert(
    alertId,
    req.authUser?.email || "platform_admin"
  );
  if (!acked) {
    res.status(404).json(createErrorResponse("NOT_FOUND", "Alerta nu este activă sau nu există."));
    return;
  }

  await PlatformAuditLogRepository.record({
    actorUserId: req.authUser!.uid,
    actorEmail: req.authUser!.email,
    actorRole: req.platformAdmin?.role || "super_admin",
    action: "telemetry_rollup_flushed",
    targetType: "telemetry",
    targetId: alertId,
    targetName: `Alert Ack: ${acked.title}`,
    details: {
      alertId,
      severity: acked.severity,
      category: acked.category,
      metricValue: acked.metricValue,
    },
    result: "success",
  }).catch(() => {});

  res.json(createSuccessResponse(acked));
});

/* ========================================================================== */
/* PHASE 9: SUPER ADMIN PILOT PERFORMANCE, TRAFFIC & AGENCY ATTRIBUTION       */
/* ========================================================================== */

/**
 * GET /api/platform/performance
 * Returns the complete Phase 9 Pilot Performance & Traffic snapshot (Super Admin only).
 * Gated behind `ENABLE_PLATFORM_PERFORMANCE_DASHBOARD`.
 */
platformRouter.get("/performance", async (_req: Request, res: Response) => {
  try {
    if (!TelemetryCollectorService.isDashboardEnabled()) {
      res.json(
        createSuccessResponse({
          dashboardEnabled: false,
          collectedAt: new Date().toISOString(),
          message:
            "Tabloul de bord Performanță & Trafic este dezactivat prin flag-ul ENABLE_PLATFORM_PERFORMANCE_DASHBOARD=false.",
        })
      );
      return;
    }

    const snapshot = await TelemetryCollectorService.buildPerformanceSnapshot();
    res.json(createSuccessResponse(snapshot));
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la colectarea datelor de performanță."));
  }
});

/**
 * POST /api/platform/performance/flush
 * Manually triggers a PII-free 5-minute rollup flush to Firestore (audited).
 */
platformRouter.post("/performance/flush", async (req: Request, res: Response) => {
  try {
    const result = await TelemetryCollectorService.flushRollups();

    await PlatformAuditLogRepository.record({
      actorUserId: req.authUser!.uid,
      actorEmail: req.authUser!.email,
      actorRole: req.platformAdmin?.role || "super_admin",
      action: "telemetry_rollup_flushed",
      targetType: "telemetry",
      targetId: result.bucketId,
      targetName: "Platform Telemetry Rollup",
      details: {
        flushed: result.flushed,
        writtenDocs: result.writtenDocs,
        skippedReason: result.skippedReason || null,
      },
      result: "success",
    });

    res.json(createSuccessResponse(result));
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la salvarea rollup-ului de telemetrie."));
  }
});

/**
 * POST /api/platform/performance/outbox/:eventId/replay
 * Audited manual replay of a dead-lettered background job from the Super Admin dashboard.
 */
platformRouter.post("/performance/outbox/:eventId/replay", async (req: Request, res: Response) => {
  try {
    const eventId = String(req.params.eventId || "").trim();
    if (!eventId) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "eventId este obligatoriu."));
      return;
    }

    const replayed = await TransactionalOutboxService.replayDeadLetterEvent({
      eventId,
      replayedBy: req.authUser!.email,
    });

    await PlatformAuditLogRepository.record({
      actorUserId: req.authUser!.uid,
      actorEmail: req.authUser!.email,
      actorRole: req.platformAdmin?.role || "super_admin",
      action: "outbox_dead_letter_replayed",
      targetType: "outbox",
      targetId: replayed.id,
      targetName: replayed.eventType,
      tenantId: replayed.tenantId,
      details: {
        eventType: replayed.eventType,
        replayCount: replayed.replayCount,
        previousErrorKind: replayed.lastErrorKind || null,
      },
      result: "success",
    });

    res.json(createSuccessResponse(replayed));
  } catch (err: any) {
    const statusCode = Number(err?.statusCode) || 500;
    const code = err?.code || (statusCode === 404 ? "NOT_FOUND" : statusCode === 400 ? "VALIDATION_ERROR" : "INTERNAL_ERROR");
    res
      .status(statusCode)
      .json(createErrorResponse(code, err?.message || "Eroare la reluarea job-ului dead-letter."));
  }
});

/* ========================================================================== */
/* PHASE 2: SHARED LEADS ATOMIC DUAL-WRITE & SUMMARY MIGRATION ENDPOINTS      */
/* ========================================================================== */

/**
 * POST /api/platform/shared-leads
 * Authoritatively persists a global shared lead and its slim `platform_shared_leads_summary`
 * projection in a single atomic Firestore `:commit` batch (Super Admin only).
 */
platformRouter.post("/shared-leads", async (req: Request, res: Response) => {
  try {
    const result = await SharedLeadStoreService.upsertSharedLead(req.body || {});
    invalidateEntityPublicShareCaches(
      [
        result?.canonical?.id,
        result?.canonical?.propertyId,
        (result?.canonical as any)?.sourcePropertyId,
        result?.summary?.id,
        result?.summary?.propertyId,
        req.body?.id,
        req.body?.propertyId,
        req.body?.sourcePropertyId,
      ].filter(Boolean)
    );
    schedulePublicSharePrewarmFromRecord(result?.canonical as any, result?.canonical?.id);
    res.status(201).json(createSuccessResponse(result));
  } catch (err: any) {
    const status = err?.statusCode || 400;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * DELETE /api/platform/shared-leads/:id
 * Soft-archives a global shared lead (removes slim summary, keeps canonical doc for unedited agency pointers)
 * unless ?hard=true is explicitly requested (Super Admin only).
 */
platformRouter.delete("/shared-leads/:id", async (req: Request, res: Response) => {
  try {
    const hardDelete = req.query.hard === "true";
    if (hardDelete) {
      await SharedLeadStoreService.deleteSharedLead(req.params.id);
    } else {
      await SharedLeadStoreService.archiveSharedLead(req.params.id);
    }
    invalidateEntityPublicShareCaches([req.params.id]);
    res.json(createSuccessResponse({ deleted: true, archived: !hardDelete, id: req.params.id }));
  } catch (err: any) {
    const status = err?.statusCode || 400;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * DELETE /api/platform/shared-leads
 * Soft-archives all active global shared leads (removes slim summaries, preserves canonical docs for unedited agency pointers)
 * unless ?hard=true is explicitly requested (Super Admin only).
 */
platformRouter.delete("/shared-leads", async (req: Request, res: Response) => {
  try {
    const hardDelete = req.query.hard === "true";
    const deletedCount = hardDelete
      ? await SharedLeadStoreService.clearAllSharedLeads()
      : await SharedLeadStoreService.archiveAllSharedLeads();
    invalidateEntityPublicShareCaches(null);
    res.json(createSuccessResponse({ deletedCount, archived: !hardDelete }));
  } catch (err: any) {
    const status = err?.statusCode || 500;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || String(err)));
  }
});

/**
 * POST /api/platform/migrations/backfill-summaries
 * Idempotent Phase 2 backfill of `leads_summary` (all tenants or `?tenantId=...`) and `platform_shared_leads_summary`.
 */
platformRouter.post("/migrations/backfill-summaries", async (req: Request, res: Response) => {
  try {
    const dryRun = Boolean(req.body?.dryRun);
    const tenantId =
      typeof req.body?.tenantId === "string" && req.body.tenantId.trim()
        ? req.body.tenantId.trim()
        : undefined;

    const report = tenantId
      ? await backfillTenantLeadSummaries(tenantId, { dryRun })
      : await backfillAllLeadSummaries({ dryRun });
    res.json(createSuccessResponse(report));
  } catch (err: any) {
    const status = err?.statusCode || 500;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || String(err)));
  }
});

/**
 * GET /api/platform/migrations/reconcile-summaries
 * Checks canonical vs slim summary count & checksum parity across tenants and platform shared leads.
 */
platformRouter.get("/migrations/reconcile-summaries", async (req: Request, res: Response) => {
  try {
    const autoRepair = req.query.repair === "true";
    const tenantId =
      typeof req.query.tenantId === "string" && req.query.tenantId.trim()
        ? req.query.tenantId.trim()
        : undefined;

    const report = tenantId
      ? await reconcileTenantLeadSummaries(tenantId, { autoRepair })
      : await reconcileAllLeadSummaries({ autoRepair });
    res.json(createSuccessResponse(report));
  } catch (err: any) {
    const status = err?.statusCode || 500;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || String(err)));
  }
});

/* ========================================================================== */
/* PHASE 10: SCALE VALIDATION & TRIGGER-BASED STAGE B/C READINESS ENDPOINT    */
/* ========================================================================== */

/**
 * GET /api/platform/scale/readiness
 * Evaluates objective Stage B/C infrastructure upgrade gates against live
 * measured telemetry (Super Admin only; never exposes tenant PII).
 */
platformRouter.get("/scale/readiness", async (req: Request, res: Response) => {
  try {
    const snapshot = await TelemetryCollectorService.buildPerformanceSnapshot();

    const parseOptionalNum = (raw: unknown): number | undefined => {
      if (raw === undefined || raw === null || raw === "") return undefined;
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    };

    const overrides: Partial<MeasuredScaleMetrics> = {
      activeAgencies: Math.max(1, snapshot.summary.activeAgencies || snapshot.summary.totalAgencies || 1),
      coreApiP95Ms: snapshot.summary.latencyP95Ms || 120,
      monthlyCloudSpendUsd:
        parseOptionalNum(req.query.monthlyCloudSpendUsd) ??
        Number(Math.max(12, snapshot.summary.estimatedAiCostEur * 30 + 12).toFixed(2)),
    };

    const sustainedInstances = parseOptionalNum(req.query.sustainedCloudRunInstances);
    if (sustainedInstances !== undefined) overrides.sustainedCloudRunInstances = sustainedInstances;
    const scrapesPerDay = parseOptionalNum(req.query.scrapesPerDay);
    if (scrapesPerDay !== undefined) overrides.scrapesPerDay = scrapesPerDay;
    const publicEgressGib = parseOptionalNum(req.query.publicMediaEgressGibPerMonth);
    if (publicEgressGib !== undefined) overrides.publicMediaEgressGibPerMonth = publicEgressGib;
    const maxRecords = parseOptionalNum(req.query.maxAgencyActiveRecords);
    if (maxRecords !== undefined) overrides.maxAgencyActiveRecords = maxRecords;

    const report = evaluateStageEvolutionGates(overrides);
    res.json(createSuccessResponse(report));
  } catch (err: any) {
    const status = err?.statusCode || 500;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || String(err)));
  }
});

/* ========================================================================== */
/* PHASE 2: AGENCY SIGNUP APPROVAL QUEUE & ATOMIC PROVISIONING ENDPOINTS      */
/* ========================================================================== */

/**
 * GET /api/platform/approvals
 * Lists agency onboarding/signup requests with status filter and counts.
 */
platformRouter.get("/approvals", async (req: Request, res: Response) => {
  try {
    const rawStatus = String(req.query.status || "all").trim().toLowerCase();
    const validStatuses: Array<AgencySignupStatus | "all"> = ["all", "pending", "approved", "rejected"];
    const statusFilter = validStatuses.includes(rawStatus as AgencySignupStatus | "all")
      ? (rawStatus as AgencySignupStatus | "all")
      : "all";

    const all = await AgencySignupService.listAllSignupsAsync("all");
    const filtered = statusFilter === "all" ? all : all.filter((s) => s.status === statusFilter);
    const counts = {
      all: all.length,
      pending: all.filter((s) => s.status === "pending").length,
      approved: all.filter((s) => s.status === "approved").length,
      rejected: all.filter((s) => s.status === "rejected").length,
    };

    res.json(
      createSuccessResponse({
        items: filtered,
        counts,
        rootDomain: getPlatformRootDomain() || "highline.ro",
      })
    );
  } catch (err: any) {
    const status = Number(err?.statusCode) || 500;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || "Eroare la încărcarea cererilor."));
  }
});

/**
 * POST /api/platform/approvals/:signupId/approve
 * Approves a pending agency registration and atomically provisions tenant, subscription, and owner admin.
 */
platformRouter.post("/approvals/:signupId/approve", async (req: Request, res: Response) => {
  try {
    const signupId = String(req.params.signupId || "").trim();
    const result = await AgencySignupService.approveSignupAsync(
      signupId,
      req.body || {},
      {
        uid: req.authUser!.uid,
        email: req.authUser!.email,
        role: req.platformAdmin?.role || "super_admin",
      }
    );

    res.json(createSuccessResponse(result));
  } catch (err: any) {
    const status = Number(err?.statusCode) || 400;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "VALIDATION_ERROR", err?.message || "Aprobarea a eșuat."));
  }
});

/**
 * POST /api/platform/approvals/:signupId/reject
 * Rejects a pending agency registration request with an explicit reason.
 */
platformRouter.post("/approvals/:signupId/reject", async (req: Request, res: Response) => {
  try {
    const signupId = String(req.params.signupId || "").trim();
    const reason = String(req.body?.reason || "").trim();
    const updated = await AgencySignupService.rejectSignupAsync(signupId, reason, {
      uid: req.authUser!.uid,
      email: req.authUser!.email,
      role: req.platformAdmin?.role || "super_admin",
    });

    res.json(createSuccessResponse(updated));
  } catch (err: any) {
    const status = Number(err?.statusCode) || 400;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "VALIDATION_ERROR", err?.message || "Respingerea a eșuat."));
  }
});




