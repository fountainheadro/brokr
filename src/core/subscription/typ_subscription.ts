import { ModuleId } from "../../../packages/pkg_types/src";

export type { ModuleId };

export type BillingInterval = "month" | "year";

export type CurrencyCode = "RON" | "EUR" | "USD";

export type PlanStatus = "active" | "inactive" | "archived";

export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "suspended"
  | "cancelled"
  | "expired"
  | "incomplete";

export interface PlanQuotas {
  maxAgents: number; // -1 = unlimited
  maxProperties: number; // -1 = unlimited
  maxLeads: number; // -1 = unlimited
  monthlyAiTokens: number;
  monthlyAiRequests: number;
  storageMb: number;
  // Per-agency heavy worker isolation & fair-share limits
  maxConcurrentJobs?: number; // Max simultaneous heavy jobs across all pools
  maxConcurrentScrapes?: number; // Max simultaneous headless browser / scraping jobs
  monthlyScrapes?: number; // -1 = unlimited
  monthlyImageJobs?: number; // -1 = unlimited
  monthlyPdfJobs?: number; // -1 = unlimited
  jobTimeoutSec?: number; // Hard per-job timeout in seconds (10-180)
}

export interface ResolvedWorkloadLimits {
  maxConcurrentJobs: number;
  maxConcurrentScrapes: number;
  monthlyScrapes: number;
  monthlyImageJobs: number;
  monthlyPdfJobs: number;
  jobTimeoutSec: number;
}

export const DEFAULT_WORKLOAD_LIMITS_BY_PLAN: Record<string, ResolvedWorkloadLimits> = {
  plan_starter: {
    maxConcurrentJobs: 2,
    maxConcurrentScrapes: 1,
    monthlyScrapes: 200,
    monthlyImageJobs: 600,
    monthlyPdfJobs: 150,
    jobTimeoutSec: 45,
  },
  plan_professional: {
    maxConcurrentJobs: 4,
    maxConcurrentScrapes: 2,
    monthlyScrapes: 1000,
    monthlyImageJobs: 3000,
    monthlyPdfJobs: 800,
    jobTimeoutSec: 60,
  },
  plan_enterprise: {
    maxConcurrentJobs: 8,
    maxConcurrentScrapes: 4,
    monthlyScrapes: 5000,
    monthlyImageJobs: 15000,
    monthlyPdfJobs: 4000,
    jobTimeoutSec: 90,
  },
};

export function resolveWorkloadLimits(
  quotas?: Partial<PlanQuotas> | null,
  planId?: string
): ResolvedWorkloadLimits {
  const base =
    (planId && DEFAULT_WORKLOAD_LIMITS_BY_PLAN[planId]) ||
    DEFAULT_WORKLOAD_LIMITS_BY_PLAN.plan_starter;
  const pickPos = (val: unknown, fallback: number, min: number, max: number) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= min ? Math.min(max, Math.round(n)) : fallback;
  };
  const pickQuota = (val: unknown, fallback: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    if (n === -1) return -1;
    return n >= 0 ? Math.round(n) : fallback;
  };
  return {
    maxConcurrentJobs: pickPos(quotas?.maxConcurrentJobs, base.maxConcurrentJobs, 1, 32),
    maxConcurrentScrapes: pickPos(quotas?.maxConcurrentScrapes, base.maxConcurrentScrapes, 1, 16),
    monthlyScrapes: pickQuota(quotas?.monthlyScrapes, base.monthlyScrapes),
    monthlyImageJobs: pickQuota(quotas?.monthlyImageJobs, base.monthlyImageJobs),
    monthlyPdfJobs: pickQuota(quotas?.monthlyPdfJobs, base.monthlyPdfJobs),
    jobTimeoutSec: pickPos(quotas?.jobTimeoutSec, base.jobTimeoutSec, 10, 180),
  };
}

export interface SubscriptionPlanRecord {
  id: string; // e.g. "plan_starter", "plan_professional", "plan_enterprise"
  name: string;
  displayName: string;
  description: string;
  priceMonthly: number; // in configured currency (e.g. RON)
  priceAnnual: number;
  currency: CurrencyCode;
  billingInterval: BillingInterval;
  status: PlanStatus;
  trialAvailable: boolean;
  trialDays: number;
  includedModules: ModuleId[];
  quotas: PlanQuotas;
  features: string[];
  displayOrder: number;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ModuleDefinition {
  id: ModuleId;
  name: string;
  description: string;
  category: "core" | "sales" | "marketing" | "ai" | "integration";
  isActive: boolean;
  canBePurchasedAsAddon: boolean;
  dependencies?: ModuleId[];
  defaultQuotaGrant?: Partial<PlanQuotas>;
}

export interface AddonDefinition {
  id: string; // e.g. "addon_extra_agents_5", "addon_ai_tokens_500k"
  name: string;
  description: string;
  priceMonthly: number;
  currency: CurrencyCode;
  isActive: boolean;
  quotaGrant: Partial<PlanQuotas>;
  includedModules?: ModuleId[];
}

export interface ActiveAddonRecord {
  addonId: string;
  quantity: number;
  activatedAt: string;
}

export interface AgencySubscriptionRecord {
  id: string; // e.g. "sub_ten_brokr_01"
  tenantId: string;
  planId: string;
  status: SubscriptionStatus;
  billingInterval: BillingInterval;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  trialEnd: string | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: string | null;
  suspendedAt: string | null;
  suspendedReason: string | null;
  gracePeriodEnd: string | null;
  activeAddons: ActiveAddonRecord[];
  customQuotas?: Partial<PlanQuotas>;
  customModules?: ModuleId[];
  provider: "mock" | "stripe" | "netopia";
  providerSubscriptionId: string | null;
  providerCustomerId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TenantEffectiveEntitlements {
  tenantId: string;
  subscriptionId: string;
  planId: string;
  planDisplayName: string;
  subscriptionStatus: SubscriptionStatus;
  isInGracePeriod: boolean;
  isTrial: boolean;
  daysRemainingInTrial?: number;
  billingInterval: BillingInterval;
  currentPeriodEnd: string;
  effectiveModules: ModuleId[];
  effectiveQuotas: PlanQuotas;
  currentUsage: {
    agents: number;
    properties: number;
    leads: number;
    aiTokens: number;
    aiRequests: number;
    storageMb: number;
    scrapeJobs: number;
    imageJobs: number;
    pdfJobs: number;
  };
  remainingQuotas: {
    agents: number | null; // null = unlimited
    properties: number | null;
    leads: number | null;
    aiTokens: number | null;
    aiRequests: number | null;
    storageMb: number | null;
    scrapeJobs: number | null;
    imageJobs: number | null;
    pdfJobs: number | null;
  };
  warnings: string[];
}

export type QuotaResourceType =
  | "agents"
  | "properties"
  | "leads"
  | "ai_tokens"
  | "ai_requests"
  | "storage_mb"
  | "scrape_jobs"
  | "image_jobs"
  | "pdf_jobs";

export interface QuotaCheckResult {
  allowed: boolean;
  resource: QuotaResourceType;
  requested: number;
  current: number;
  limit: number; // -1 = unlimited
  remaining: number;
  reason?: string;
  actionRequired?: "upgrade_plan" | "purchase_addon" | "clean_data";
}
