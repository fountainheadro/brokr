import {
  DEFAULT_VAT_RATE,
  PlanQuotas,
  QuotaResourceType,
  QuotaCheckResult,
  TenantEffectiveEntitlements,
  ModuleId,
  resolveWorkloadLimits,
  type ResolvedWorkloadLimits,
} from "./typ_subscription";
import { SubscriptionRepository } from "./repo_subscription";
import { PlanService } from "./svc_plan";
import { ModuleCatalogService } from "./svc_module";
import { CORE_FREE_MODULES, normalizeEffectiveModules } from "./cfg_modules";
import { TenantMembershipService } from "../tenancy/svc_tenant-membership";
import { QuotaExceededError, NotFoundError } from "../errors/app_error";
import { PersistentStoreService } from "../database/svc_persistent-store";
import { StorageMetadataRepository } from "../storage/repo_storage-metadata";

export interface AiQuotaReservation {
  id: string;
  tenantId: string;
  estimatedTokens: number;
  status: "reserved" | "committed" | "refunded";
  createdAt: string;
  expiresAt: string;
}

interface TenantUsageState {
  properties: number;
  leads: number;
  aiTokens: number;
  aiRequests: number;
  storageMb: number;
  scrapeJobs?: number;
  imageJobs?: number;
  pdfJobs?: number;
}

const COL_TENANT_USAGE = "tenant_usage";
const COL_AI_RESERVATIONS = "ai_reservations";

const INITIAL_USAGE: Record<string, TenantUsageState> = {
  ten_brokr_default: {
    properties: 42,
    leads: 118,
    aiTokens: 84200,
    aiRequests: 48,
    storageMb: 1420,
    scrapeJobs: 24,
    imageJobs: 96,
    pdfJobs: 18,
  },
  ten_agency_a: {
    properties: 125,
    leads: 310,
    aiTokens: 620000,
    aiRequests: 412,
    storageMb: 8500,
    scrapeJobs: 185,
    imageJobs: 740,
    pdfJobs: 92,
  },
  ten_agency_b: {
    properties: 12,
    leads: 28,
    aiTokens: 18500,
    aiRequests: 14,
    storageMb: 340,
    scrapeJobs: 8,
    imageJobs: 32,
    pdfJobs: 4,
  },
};

function ensureUsageSeeded(): void {
  // Phase 3: Never seed synthetic demo usage in development or production.
  // Real agencies start cleanly at 0 and accrue real metered AI/scrape/storage usage.
  if (process.env.NODE_ENV !== "test") {
    return;
  }
  PersistentStoreService.seedIfEmpty<TenantUsageState>(
    COL_TENANT_USAGE,
    Object.entries(INITIAL_USAGE).map(([tenantId, state]) => ({
      id: tenantId,
      value: { ...state },
    }))
  );
}

function getUsageValue(
  usage: Required<TenantUsageState> & { agents: number },
  resource: QuotaResourceType
): number {
  switch (resource) {
    case "agents":
      return usage.agents;
    case "properties":
      return usage.properties;
    case "leads":
      return usage.leads;
    case "ai_tokens":
      return usage.aiTokens;
    case "ai_requests":
      return usage.aiRequests;
    case "storage_mb":
      return usage.storageMb;
    case "scrape_jobs":
      return usage.scrapeJobs;
    case "image_jobs":
      return usage.imageJobs;
    case "pdf_jobs":
      return usage.pdfJobs;
  }
}

function addUsageValue(usage: TenantUsageState, resource: Exclude<QuotaResourceType, "agents">, delta: number): void {
  switch (resource) {
    case "properties":
      usage.properties = Math.max(0, (usage.properties || 0) + delta);
      break;
    case "leads":
      usage.leads = Math.max(0, (usage.leads || 0) + delta);
      break;
    case "ai_tokens":
      usage.aiTokens = Math.max(0, (usage.aiTokens || 0) + delta);
      break;
    case "ai_requests":
      usage.aiRequests = Math.max(0, (usage.aiRequests || 0) + delta);
      break;
    case "storage_mb":
      usage.storageMb = Math.max(0, (usage.storageMb || 0) + delta);
      break;
    case "scrape_jobs":
      usage.scrapeJobs = Math.max(0, (usage.scrapeJobs || 0) + delta);
      break;
    case "image_jobs":
      usage.imageJobs = Math.max(0, (usage.imageJobs || 0) + delta);
      break;
    case "pdf_jobs":
      usage.pdfJobs = Math.max(0, (usage.pdfJobs || 0) + delta);
      break;
  }
}

export class QuotaService {
  /**
   * Returns current raw usage for a tenant.
   */
  public static getUsage(tenantId: string): Required<TenantUsageState> & { agents: number } {
    ensureUsageSeeded();
    let usage = PersistentStoreService.get<TenantUsageState>(COL_TENANT_USAGE, tenantId);
    if (!usage) {
      usage = {
        properties: 0,
        leads: 0,
        aiTokens: 0,
        aiRequests: 0,
        storageMb: 0,
        scrapeJobs: 0,
        imageJobs: 0,
        pdfJobs: 0,
      };
      PersistentStoreService.setCacheOnly(COL_TENANT_USAGE, tenantId, usage);
    }

    // Agents count is always live from TenantMembershipService
    const members = TenantMembershipService.listTenantMembers(tenantId);
    const activeAgents = members.filter((m) => m.status === "active").length;

    // Storage MB reflects the higher of recorded quota counter or real indexed StorageMetadataRepository bytes
    let indexedStorageMb = 0;
    try {
      const files = StorageMetadataRepository.listByTenant(tenantId);
      let totalBytes = 0;
      for (const file of files) {
        totalBytes += Number(file?.sizeBytes || 0);
      }
      indexedStorageMb = Math.round((totalBytes / (1024 * 1024)) * 100) / 100;
    } catch {
      indexedStorageMb = 0;
    }

    return {
      properties: Number(usage.properties || 0),
      leads: Number(usage.leads || 0),
      aiTokens: Number(usage.aiTokens || 0),
      aiRequests: Number(usage.aiRequests || 0),
      storageMb: Math.max(Number(usage.storageMb || 0), indexedStorageMb),
      scrapeJobs: Number(usage.scrapeJobs || 0),
      imageJobs: Number(usage.imageJobs || 0),
      pdfJobs: Number(usage.pdfJobs || 0),
      agents: activeAgents,
    };
  }

  /**
   * Resolves effective per-agency heavy workload isolation limits (concurrency, monthly caps, timeout).
   */
  public static getEffectiveWorkloadLimits(tenantId: string): ResolvedWorkloadLimits {
    const subscription = SubscriptionRepository.findByTenantId(tenantId);
    const planId = subscription?.planId || "plan_starter";
    const { quotas } = this.getEffectiveQuotas(tenantId);
    return resolveWorkloadLimits(quotas, planId);
  }

  /**
   * Computes effective quotas for a tenant (Plan base scaled by licensed seatCount + Add-ons + Custom).
   */
  public static getEffectiveQuotas(tenantId: string): { quotas: PlanQuotas; modules: ModuleId[] } {
    const subscription = SubscriptionRepository.findByTenantId(tenantId);
    const plan = PlanService.getPlanById(subscription?.planId || "plan_start");

    const baseWorkload = resolveWorkloadLimits(plan.quotas, plan.id);
    const effectiveQuotas: PlanQuotas = { ...plan.quotas, ...baseWorkload };

    // Per-seat plans scale agent capacity and per-agent quotas proportionally by paid seatCount
    if (plan.pricingModel === "per_seat") {
      const members = TenantMembershipService.listTenantMembers(tenantId);
      const activeAgents = members.filter((m) => m.status === "active").length;
      const seatCount = Math.max(1, Number(subscription?.seatCount || 0) || Math.max(1, activeAgents));
      effectiveQuotas.maxAgents = seatCount;
      if (effectiveQuotas.maxProperties !== -1) {
        effectiveQuotas.maxProperties = plan.quotas.maxProperties * seatCount;
      }
      if (effectiveQuotas.maxLeads !== -1) {
        effectiveQuotas.maxLeads = plan.quotas.maxLeads * seatCount;
      }
      effectiveQuotas.storageMb = plan.quotas.storageMb * seatCount;
      effectiveQuotas.monthlyAiTokens = plan.quotas.monthlyAiTokens * seatCount;
      effectiveQuotas.monthlyAiRequests = plan.quotas.monthlyAiRequests * seatCount;
    }

    const isExactMode = subscription?.moduleOverrideMode === "exact";
    const rawModules = new Set<ModuleId>(isExactMode ? [] : plan.includedModules);

    // Apply active add-ons
    if (subscription?.activeAddons) {
      for (const activeAddon of subscription.activeAddons) {
        const addon = ModuleCatalogService.getAddonById(activeAddon.addonId);
        if (addon && addon.isActive) {
          const qty = activeAddon.quantity || 1;
          if (addon.quotaGrant.maxAgents !== undefined && effectiveQuotas.maxAgents !== -1) {
            effectiveQuotas.maxAgents += addon.quotaGrant.maxAgents * qty;
          }
          if (addon.quotaGrant.maxProperties !== undefined && effectiveQuotas.maxProperties !== -1) {
            effectiveQuotas.maxProperties += addon.quotaGrant.maxProperties * qty;
          }
          if (addon.quotaGrant.maxLeads !== undefined && effectiveQuotas.maxLeads !== -1) {
            effectiveQuotas.maxLeads += addon.quotaGrant.maxLeads * qty;
          }
          if (addon.quotaGrant.monthlyAiTokens !== undefined) {
            effectiveQuotas.monthlyAiTokens += addon.quotaGrant.monthlyAiTokens * qty;
          }
          if (addon.quotaGrant.monthlyAiRequests !== undefined) {
            effectiveQuotas.monthlyAiRequests += addon.quotaGrant.monthlyAiRequests * qty;
          }
          if (addon.quotaGrant.storageMb !== undefined) {
            effectiveQuotas.storageMb += addon.quotaGrant.storageMb * qty;
          }
          if (addon.quotaGrant.monthlyScrapes !== undefined && (effectiveQuotas.monthlyScrapes ?? 0) !== -1) {
            effectiveQuotas.monthlyScrapes = (effectiveQuotas.monthlyScrapes ?? 0) + addon.quotaGrant.monthlyScrapes * qty;
          }
          if (addon.quotaGrant.monthlyImageJobs !== undefined && (effectiveQuotas.monthlyImageJobs ?? 0) !== -1) {
            effectiveQuotas.monthlyImageJobs = (effectiveQuotas.monthlyImageJobs ?? 0) + addon.quotaGrant.monthlyImageJobs * qty;
          }
          if (addon.quotaGrant.monthlyPdfJobs !== undefined && (effectiveQuotas.monthlyPdfJobs ?? 0) !== -1) {
            effectiveQuotas.monthlyPdfJobs = (effectiveQuotas.monthlyPdfJobs ?? 0) + addon.quotaGrant.monthlyPdfJobs * qty;
          }
          if (addon.quotaGrant.maxConcurrentJobs !== undefined) {
            effectiveQuotas.maxConcurrentJobs = (effectiveQuotas.maxConcurrentJobs ?? 2) + addon.quotaGrant.maxConcurrentJobs * qty;
          }
          if (addon.quotaGrant.maxConcurrentScrapes !== undefined) {
            effectiveQuotas.maxConcurrentScrapes = (effectiveQuotas.maxConcurrentScrapes ?? 1) + addon.quotaGrant.maxConcurrentScrapes * qty;
          }
          if (addon.includedModules) {
            addon.includedModules.forEach((m) => rawModules.add(m));
          }
        }
      }
    }

    // Apply custom tenant overrides if any
    if (subscription?.customQuotas) {
      Object.assign(effectiveQuotas, subscription.customQuotas);
    }
    if (subscription?.customModules) {
      subscription.customModules.forEach((m) => rawModules.add(m));
    }

    const modules = normalizeEffectiveModules(Array.from(rawModules), {
      exactOverride: isExactMode,
      disabledModules: subscription?.disabledModules,
      globallyDisabledModules: ModuleCatalogService.getGloballyDisabledModules(),
    });

    return {
      quotas: {
        ...effectiveQuotas,
        ...resolveWorkloadLimits(effectiveQuotas, plan.id),
      },
      modules,
    };
  }

  /**
   * Retrieves complete tenant entitlements and usage snapshot.
   */
  public static getTenantEntitlements(tenantId: string): TenantEffectiveEntitlements {
    const subscription = SubscriptionRepository.findByTenantId(tenantId);
    if (!subscription) {
      throw new NotFoundError("Abonamentul agenției", tenantId);
    }

    const plan = PlanService.getPlanById(subscription.planId);
    const { quotas, modules } = this.getEffectiveQuotas(tenantId);
    const usage = this.getUsage(tenantId);

    const calcRemaining = (limit: number, current: number): number | null => {
      if (limit === -1) return null; // Unlimited
      return Math.max(0, limit - current);
    };

    const warnings: string[] = [];

    // Warn if > 85% of any limited quota
    if (quotas.maxAgents !== -1 && usage.agents / quotas.maxAgents >= 0.85) {
      warnings.push(`Ați atins ${usage.agents} din ${quotas.maxAgents} conturi de broker permise.`);
    }
    if (quotas.maxProperties !== -1 && usage.properties / quotas.maxProperties >= 0.85) {
      warnings.push(`Portofoliul este aproape de limită (${usage.properties}/${quotas.maxProperties} imobile).`);
    }
    if (quotas.monthlyAiTokens > 0 && usage.aiTokens / quotas.monthlyAiTokens >= 0.85) {
      warnings.push(`Ați consumat peste 85% din tokenii AI lunari (${usage.aiTokens.toLocaleString()}/${quotas.monthlyAiTokens.toLocaleString()}).`);
    }
    const wl = resolveWorkloadLimits(quotas, plan.id);
    if (wl.monthlyScrapes > 0 && usage.scrapeJobs / wl.monthlyScrapes >= 0.85) {
      warnings.push(`Scraping lunar aproape de limită (${usage.scrapeJobs}/${wl.monthlyScrapes} job-uri).`);
    }
    if (wl.monthlyImageJobs > 0 && usage.imageJobs / wl.monthlyImageJobs >= 0.85) {
      warnings.push(`Procesarea imaginilor este aproape de limită (${usage.imageJobs}/${wl.monthlyImageJobs} imagini).`);
    }
    if (wl.monthlyPdfJobs > 0 && usage.pdfJobs / wl.monthlyPdfJobs >= 0.85) {
      warnings.push(`Generarea PDF lunară este aproape de limită (${usage.pdfJobs}/${wl.monthlyPdfJobs} PDF-uri).`);
    }

    const isTrial = subscription.status === "trialing";
    let daysRemainingInTrial: number | undefined;
    if (isTrial && subscription.trialEnd) {
      const msLeft = new Date(subscription.trialEnd).getTime() - Date.now();
      daysRemainingInTrial = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
    }

    const isInGracePeriod =
      subscription.status === "past_due" &&
      !!subscription.gracePeriodEnd &&
      new Date(subscription.gracePeriodEnd).getTime() > Date.now();

    let daysRemainingInGrace: number | undefined;
    if (isInGracePeriod && subscription.gracePeriodEnd) {
      const msLeft = new Date(subscription.gracePeriodEnd).getTime() - Date.now();
      daysRemainingInGrace = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
    }

    const pricingModel = plan.pricingModel || "per_seat";
    const seatCount =
      pricingModel === "per_seat"
        ? Math.max(1, Number(subscription.seatCount || 0) || Math.max(1, usage.agents))
        : Math.max(1, Number(subscription.seatCount || 1));

    const vatRate = typeof plan.vatRate === "number" ? plan.vatRate : DEFAULT_VAT_RATE;
    let unitPriceMonthly = plan.priceMonthly;
    let unitPriceAnnual = plan.priceAnnual;

    if (subscription.moduleOverrideMode === "exact") {
      const paidCustomSum = modules
        .filter((m) => !CORE_FREE_MODULES.includes(m))
        .reduce((sum, modId) => {
          const def = ModuleCatalogService.getModuleById(modId);
          return sum + (def && def.canBePurchasedAsAddon ? Number(def.addonPriceMonthly || 0) : 0);
        }, 0);
      unitPriceMonthly = Math.round(paidCustomSum * 100) / 100;
      unitPriceAnnual = Math.round(paidCustomSum * 10 * 100) / 100;
    }

    const unitForPeriod =
      subscription.billingInterval === "year" ? unitPriceAnnual : unitPriceMonthly;
    const multiplier = pricingModel === "per_seat" ? seatCount : 1;
    const estimatedPeriodNet = Math.round(unitForPeriod * multiplier * 100) / 100;
    const estimatedPeriodVat = Math.round(estimatedPeriodNet * vatRate * 100) / 100;
    const estimatedPeriodGross = Math.round((estimatedPeriodNet + estimatedPeriodVat) * 100) / 100;

    return {
      tenantId,
      subscriptionId: subscription.id,
      planId: plan.id,
      planDisplayName: plan.displayName,
      subscriptionStatus: subscription.status,
      isInGracePeriod,
      isTrial,
      daysRemainingInTrial,
      daysRemainingInGrace,
      billingInterval: subscription.billingInterval,
      pricingModel,
      seatCount,
      currency: plan.currency || "EUR",
      unitPriceMonthly,
      unitPriceAnnual,
      vatRate,
      estimatedPeriodNet,
      estimatedPeriodVat,
      estimatedPeriodGross,
      currentPeriodEnd: subscription.currentPeriodEnd,
      cancelAtPeriodEnd: Boolean(subscription.cancelAtPeriodEnd),
      cancelledAt: subscription.cancelledAt || null,
      effectiveModules: modules,
      moduleOverrideMode: subscription.moduleOverrideMode || "additive",
      customModules: subscription.customModules || [],
      disabledModules: subscription.disabledModules || [],
      effectiveQuotas: quotas,
      currentUsage: usage,
      remainingQuotas: {
        agents: calcRemaining(quotas.maxAgents, usage.agents),
        properties: calcRemaining(quotas.maxProperties, usage.properties),
        leads: calcRemaining(quotas.maxLeads, usage.leads),
        aiTokens: calcRemaining(quotas.monthlyAiTokens, usage.aiTokens),
        aiRequests: calcRemaining(quotas.monthlyAiRequests, usage.aiRequests),
        storageMb: calcRemaining(quotas.storageMb, usage.storageMb),
        scrapeJobs: calcRemaining(wl.monthlyScrapes, usage.scrapeJobs),
        imageJobs: calcRemaining(wl.monthlyImageJobs, usage.imageJobs),
        pdfJobs: calcRemaining(wl.monthlyPdfJobs, usage.pdfJobs),
      },
      warnings,
    };
  }

  /**
   * Verifies if an agency has sufficient quota for a requested operation.
   * Uses effective plan quotas (defaulting to plan_starter for newly created tenants without a seeded subscription).
   */
  public static checkQuota(tenantId: string, resource: QuotaResourceType, requestedAmount = 1): QuotaCheckResult {
    const { quotas } = this.getEffectiveQuotas(tenantId);
    const wl = resolveWorkloadLimits(quotas);
    const currentUsage = this.getUsage(tenantId);
    const usage = getUsageValue(currentUsage, resource);

    let limit = -1;
    switch (resource) {
      case "agents":
        limit = quotas.maxAgents;
        break;
      case "properties":
        limit = quotas.maxProperties;
        break;
      case "leads":
        limit = quotas.maxLeads;
        break;
      case "ai_tokens":
        limit = quotas.monthlyAiTokens;
        break;
      case "ai_requests":
        limit = quotas.monthlyAiRequests;
        break;
      case "storage_mb":
        limit = quotas.storageMb;
        break;
      case "scrape_jobs":
        limit = wl.monthlyScrapes;
        break;
      case "image_jobs":
        limit = wl.monthlyImageJobs;
        break;
      case "pdf_jobs":
        limit = wl.monthlyPdfJobs;
        break;
    }

    if (limit === -1) {
      return {
        allowed: true,
        resource,
        requested: requestedAmount,
        current: usage,
        limit: -1,
        remaining: Infinity,
      };
    }

    const remaining = Math.max(0, limit - usage);
    const allowed = usage + requestedAmount <= limit;

    return {
      allowed,
      resource,
      requested: requestedAmount,
      current: usage,
      limit,
      remaining,
      reason: allowed
        ? undefined
        : `Limita de ${resource} (${limit}) a fost atinsă. Utilizare curentă: ${usage}, solicitat: ${requestedAmount}.`,
      actionRequired: allowed ? undefined : "upgrade_plan",
    };
  }

  /**
   * Hydrates a tenant's subscription, plan catalogue, module catalogue, and metered usage
   * from Cloud Firestore so cold restarts never reset plan limits or accrued quota usage.
   */
  public static async hydrateTenantStateAsync(tenantId: string): Promise<void> {
    if (!tenantId || !PersistentStoreService.isRemoteFirestoreConfigured()) return;

    await Promise.all([
      SubscriptionRepository.findByTenantIdAsync(tenantId).catch(() => null),
      PersistentStoreService.hydrateCollectionOnce("subscription_plans").catch(() => {}),
      ModuleCatalogService.hydrateFromFirestore().catch(() => {}),
      PersistentStoreService.remoteGet<TenantUsageState>(COL_TENANT_USAGE, tenantId)
        .then((remote) => {
          if (remote) {
            PersistentStoreService.setCacheOnly(COL_TENANT_USAGE, tenantId, remote);
          }
        })
        .catch(() => {}),
    ]);
  }

  /**
   * Consumes quota atomically. Throws QuotaExceededError if limit is reached.
   */
  public static consumeQuota(tenantId: string, resource: QuotaResourceType, amount = 1): void {
    const check = this.checkQuota(tenantId, resource, amount);
    if (!check.allowed) {
      throw new QuotaExceededError(
        check.reason || `Limita resursei ${resource} a fost depășită.`,
        { current: check.current, max: check.limit, metric: resource },
        tenantId
      );
    }

    if (resource !== "agents") {
      const usage = this.getUsage(tenantId);
      const { agents: _agents, ...persisted } = usage;
      addUsageValue(persisted, resource, amount);
      PersistentStoreService.set(COL_TENANT_USAGE, tenantId, persisted);
    }
  }

  public static async consumeQuotaAsync(
    tenantId: string,
    resource: QuotaResourceType,
    amount = 1
  ): Promise<void> {
    await this.hydrateTenantStateAsync(tenantId);
    const check = this.checkQuota(tenantId, resource, amount);
    if (!check.allowed) {
      throw new QuotaExceededError(
        check.reason || `Limita resursei ${resource} a fost depășită.`,
        { current: check.current, max: check.limit, metric: resource },
        tenantId
      );
    }

    if (resource !== "agents") {
      const usage = this.getUsage(tenantId);
      const { agents: _agents, ...persisted } = usage;
      addUsageValue(persisted, resource, amount);
      await PersistentStoreService.setAsync(COL_TENANT_USAGE, tenantId, persisted);
    }
  }

  /**
   * Decrements or frees a quota count (e.g. when a property is deleted).
   */
  public static releaseQuota(tenantId: string, resource: QuotaResourceType, amount = 1): void {
    if (resource === "agents") return; // Agents handled by membership

    const usage = this.getUsage(tenantId);
    const { agents: _agents, ...persisted } = usage;
    addUsageValue(persisted, resource, -amount);
    PersistentStoreService.set(COL_TENANT_USAGE, tenantId, persisted);
  }

  /**
   * AI Usage: Reserves tokens prior to calling Gemini SDK.
   */
  public static reserveAiQuota(tenantId: string, estimatedTokens: number): string {
    const check = this.checkQuota(tenantId, "ai_tokens", estimatedTokens);
    if (!check.allowed) {
      throw new QuotaExceededError(
        `Alocarea lunară de tokeni AI este insuficientă pentru această operațiune (estimat: ${estimatedTokens.toLocaleString()} tokeni).`,
        { current: check.current, max: check.limit, metric: "ai_tokens" },
        tenantId
      );
    }

    const reservationId = `res_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 min TTL

    const record: AiQuotaReservation = {
      id: reservationId,
      tenantId,
      estimatedTokens,
      status: "reserved",
      createdAt: new Date().toISOString(),
      expiresAt,
    };

    if (PersistentStoreService.isUsingUserScopedToken()) {
      // Transient 5-minute reservation; ai_reservations is platform-admin-only in firestore.rules
      PersistentStoreService.setCacheOnly(COL_AI_RESERVATIONS, reservationId, record);
    } else {
      PersistentStoreService.set(COL_AI_RESERVATIONS, reservationId, record);
    }

    return reservationId;
  }

  /**
   * AI Usage: Commits actual tokens used after operation succeeds.
   */
  public static commitAiQuota(reservationId: string, actualTokens: number): void {
    const reservation = PersistentStoreService.get<AiQuotaReservation>(
      COL_AI_RESERVATIONS,
      reservationId
    );
    if (!reservation) {
      return;
    }

    if (reservation.status !== "reserved") {
      return; // Already committed or refunded
    }

    reservation.status = "committed";
    if (PersistentStoreService.isUsingUserScopedToken()) {
      PersistentStoreService.setCacheOnly(COL_AI_RESERVATIONS, reservationId, reservation);
    } else {
      PersistentStoreService.set(COL_AI_RESERVATIONS, reservationId, reservation);
    }

    // Consume the actual tokens used
    const usage = this.getUsage(reservation.tenantId);
    usage.aiTokens += actualTokens;
    usage.aiRequests += 1;
    const { agents: _agents, ...persisted } = usage;
    PersistentStoreService.set(COL_TENANT_USAGE, reservation.tenantId, persisted);
  }

  public static async commitAiQuotaAsync(
    reservationId: string,
    actualTokens: number
  ): Promise<void> {
    const reservation = PersistentStoreService.get<AiQuotaReservation>(
      COL_AI_RESERVATIONS,
      reservationId
    );
    if (!reservation || reservation.status !== "reserved") {
      return;
    }

    reservation.status = "committed";
    if (PersistentStoreService.isUsingUserScopedToken()) {
      PersistentStoreService.setCacheOnly(COL_AI_RESERVATIONS, reservationId, reservation);
    } else {
      await PersistentStoreService.setAsync(COL_AI_RESERVATIONS, reservationId, reservation);
    }

    await this.hydrateTenantStateAsync(reservation.tenantId);
    const usage = this.getUsage(reservation.tenantId);
    usage.aiTokens += actualTokens;
    usage.aiRequests += 1;
    const { agents: _agents, ...persisted } = usage;
    await PersistentStoreService.setAsync(COL_TENANT_USAGE, reservation.tenantId, persisted);
  }

  /**
   * AI Usage: Refunds reservation if AI generation fails or is aborted.
   */
  public static refundAiQuota(reservationId: string): void {
    const reservation = PersistentStoreService.get<AiQuotaReservation>(
      COL_AI_RESERVATIONS,
      reservationId
    );
    if (!reservation) return;

    if (reservation.status === "reserved") {
      reservation.status = "refunded";
      if (PersistentStoreService.isUsingUserScopedToken()) {
        PersistentStoreService.setCacheOnly(COL_AI_RESERVATIONS, reservationId, reservation);
      } else {
        PersistentStoreService.set(COL_AI_RESERVATIONS, reservationId, reservation);
      }
    }
  }

  /**
   * Downgrade Safety Policy:
   * When an agency downgrades plan, existing data is NEVER deleted.
   * If usage > new limit, further creations are blocked until upgraded or cleaned up.
   */
  public static verifyDowngradeImpact(
    tenantId: string,
    newPlanId: string
  ): { safe: boolean; exceededResources: Array<{ resource: QuotaResourceType; current: number; newLimit: number }> } {
    const newPlan = PlanService.getPlanById(newPlanId);
    const usage = this.getUsage(tenantId);
    const exceeded: Array<{ resource: QuotaResourceType; current: number; newLimit: number }> = [];

    if (newPlan.quotas.maxAgents !== -1 && usage.agents > newPlan.quotas.maxAgents) {
      exceeded.push({ resource: "agents", current: usage.agents, newLimit: newPlan.quotas.maxAgents });
    }
    if (newPlan.quotas.maxProperties !== -1 && usage.properties > newPlan.quotas.maxProperties) {
      exceeded.push({ resource: "properties", current: usage.properties, newLimit: newPlan.quotas.maxProperties });
    }
    if (newPlan.quotas.maxLeads !== -1 && usage.leads > newPlan.quotas.maxLeads) {
      exceeded.push({ resource: "leads", current: usage.leads, newLimit: newPlan.quotas.maxLeads });
    }

    return {
      safe: exceeded.length === 0,
      exceededResources: exceeded,
    };
  }

  public static resetDefaults(): void {
    PersistentStoreService.clearCollection(COL_TENANT_USAGE);
    PersistentStoreService.clearCollection(COL_AI_RESERVATIONS);
    if (process.env.NODE_ENV === "test") {
      for (const [tenantId, state] of Object.entries(INITIAL_USAGE)) {
        PersistentStoreService.set(COL_TENANT_USAGE, tenantId, { ...state });
      }
    }
  }
}
