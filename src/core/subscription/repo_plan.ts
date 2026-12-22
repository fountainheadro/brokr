import {
  DEFAULT_VAT_RATE,
  SubscriptionPlanRecord,
  resolveWorkloadLimits,
} from "./typ_subscription";
import { normalizeEffectiveModules } from "./cfg_modules";
import { PersistentStoreService } from "../database/svc_persistent-store";

const COL_PLANS = "subscription_plans";

/**
 * Backwards-compatible mapping from legacy provisional plan IDs to the 4 official EUR per-agent tiers.
 */
export const LEGACY_PLAN_ID_ALIAS: Record<string, string> = {
  plan_starter: "plan_start",
  plan_professional: "plan_pro",
  plan_scale: "plan_pro",
  plan_enterprise: "plan_expert",
};

export function resolveCanonicalPlanId(rawPlanId: string | null | undefined): string {
  const clean = String(rawPlanId || "").trim().toLowerCase();
  if (!clean) return "plan_start";
  return LEGACY_PLAN_ID_ALIAS[clean] || clean;
}

/**
 * Official 4-tier EUR + TVA per-agent pricing catalog:
 * 1. START  – 5 €/agent/lună + TVA  (Anual: 4,17 €/agent/lună = 50 €/an + TVA)
 * 2. BASIC  – 10 €/agent/lună + TVA (Anual: 8,33 €/agent/lună = 100 €/an + TVA)
 * 3. PRO    – 15 €/agent/lună + TVA (Anual: 12,50 €/agent/lună = 150 €/an + TVA)
 * 4. EXPERT – 20 €/agent/lună + TVA (Anual: 16,67 €/agent/lună = 200 €/an + TVA) — includes AI modules
 */
export const DEFAULT_PLANS: SubscriptionPlanRecord[] = [
  {
    id: "plan_start",
    name: "START",
    displayName: "START",
    description: "Pachet esențial per agent pentru gestionarea completă a închirierilor, vânzărilor și contactelor.",
    priceMonthly: 5,
    priceAnnual: 50,
    priceAnnualMonthlyEquivalent: 4.17,
    currency: "EUR",
    pricingModel: "per_seat",
    vatRate: DEFAULT_VAT_RATE,
    billingInterval: "month",
    status: "active",
    trialAvailable: true,
    trialDays: 14,
    includedModules: [
      "mod_contacts",
      "mod_rentals",
      "mod_sales",
      "mod_leads",
      "mod_requests",
      "mod_properties",
    ],
    quotas: {
      maxAgents: 1, // Scaled dynamically by subscription.seatCount
      maxProperties: 200,
      maxLeads: 500,
      monthlyAiTokens: 0,
      monthlyAiRequests: 0,
      storageMb: 2048, // 2 GB / agent
      maxConcurrentJobs: 2,
      maxConcurrentScrapes: 1,
      monthlyScrapes: 100,
      monthlyImageJobs: 400,
      monthlyPdfJobs: 50,
      jobTimeoutSec: 45,
    },
    features: [
      "Închirieri (Lead-uri, Cereri, Proprietăți)",
      "Vânzări (Lead-uri, Cereri, Proprietăți)",
      "Contacte centralizate (inclus gratuit)",
      "Tarifare flexibilă per agent (+ TVA)",
    ],
    displayOrder: 1,
    metadata: { verticalExplicit: true, tierRank: 1 },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "plan_basic",
    name: "BASIC",
    displayName: "BASIC",
    description: "Tot ce include START plus Documente electronice și Calendar activități per agent.",
    priceMonthly: 10,
    priceAnnual: 100,
    priceAnnualMonthlyEquivalent: 8.33,
    currency: "EUR",
    pricingModel: "per_seat",
    vatRate: DEFAULT_VAT_RATE,
    billingInterval: "month",
    status: "active",
    trialAvailable: true,
    trialDays: 14,
    includedModules: [
      "mod_contacts",
      "mod_rentals",
      "mod_sales",
      "mod_leads",
      "mod_requests",
      "mod_properties",
      "mod_documents",
      "mod_calendar",
    ],
    quotas: {
      maxAgents: 1,
      maxProperties: 500,
      maxLeads: 1200,
      monthlyAiTokens: 0,
      monthlyAiRequests: 0,
      storageMb: 5120, // 5 GB / agent
      maxConcurrentJobs: 3,
      maxConcurrentScrapes: 1,
      monthlyScrapes: 250,
      monthlyImageJobs: 800,
      monthlyPdfJobs: 300,
      jobTimeoutSec: 50,
    },
    features: [
      "Tot ce include pachetul START",
      "Documente (fișe vizionare, contracte, semnare)",
      "Calendar activități & vizionări",
      "5 GB stocare / agent (+ TVA)",
    ],
    displayOrder: 2,
    metadata: { verticalExplicit: true, tierRank: 2 },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "plan_pro",
    name: "PRO",
    displayName: "PRO",
    description: "Pentru echipe profesioniste: adaugă Baza de cunoștințe a agenției și Prezentare proprietăți.",
    priceMonthly: 15,
    priceAnnual: 150,
    priceAnnualMonthlyEquivalent: 12.5,
    currency: "EUR",
    pricingModel: "per_seat",
    vatRate: DEFAULT_VAT_RATE,
    billingInterval: "month",
    status: "active",
    trialAvailable: true,
    trialDays: 14,
    includedModules: [
      "mod_contacts",
      "mod_rentals",
      "mod_sales",
      "mod_leads",
      "mod_requests",
      "mod_properties",
      "mod_documents",
      "mod_calendar",
      "mod_knowledge_base",
      "mod_public_share",
    ],
    quotas: {
      maxAgents: 1,
      maxProperties: 1500,
      maxLeads: 3500,
      monthlyAiTokens: 0,
      monthlyAiRequests: 0,
      storageMb: 10240, // 10 GB / agent
      maxConcurrentJobs: 4,
      maxConcurrentScrapes: 2,
      monthlyScrapes: 600,
      monthlyImageJobs: 2000,
      monthlyPdfJobs: 800,
      jobTimeoutSec: 60,
    },
    features: [
      "Tot ce include pachetul BASIC",
      "Bază de cunoștințe agenție",
      "Prezentare proprietăți (link-uri publice branded)",
      "10 GB stocare / agent (+ TVA)",
    ],
    displayOrder: 3,
    metadata: { verticalExplicit: true, tierRank: 3 },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "plan_expert",
    name: "EXPERT",
    displayName: "EXPERT",
    description: "Pachetul complet cu Chat intern, Matching automat, Site agenție și funcțiile AI incluse.",
    priceMonthly: 20,
    priceAnnual: 200,
    priceAnnualMonthlyEquivalent: 16.67,
    currency: "EUR",
    pricingModel: "per_seat",
    vatRate: DEFAULT_VAT_RATE,
    billingInterval: "month",
    status: "active",
    trialAvailable: true,
    trialDays: 14,
    includedModules: [
      "mod_contacts",
      "mod_rentals",
      "mod_sales",
      "mod_leads",
      "mod_requests",
      "mod_properties",
      "mod_documents",
      "mod_calendar",
      "mod_knowledge_base",
      "mod_public_share",
      "mod_internal_chat",
      "mod_matching",
      "mod_agency_website",
      "mod_ai_extraction",
      "mod_ai_voice",
      "mod_ai_assistant",
    ],
    quotas: {
      maxAgents: 1,
      maxProperties: -1, // Nelimitat
      maxLeads: -1, // Nelimitat
      monthlyAiTokens: 500000, // 500k tokeni AI / agent / lună
      monthlyAiRequests: 600, // 600 apeluri AI / agent / lună
      storageMb: 25600, // 25 GB / agent
      maxConcurrentJobs: 8,
      maxConcurrentScrapes: 4,
      monthlyScrapes: 2500,
      monthlyImageJobs: 10000,
      monthlyPdfJobs: 3000,
      jobTimeoutSec: 90,
    },
    features: [
      "Tot ce include pachetul PRO",
      "Chat intern & Matching automat",
      "Site agenție integrat",
      "Funcții AI incluse (Extragere AI + Asistent Vocal AI)",
      "500.000 tokeni AI & 25 GB stocare / agent",
    ],
    displayOrder: 4,
    metadata: { verticalExplicit: true, tierRank: 4 },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

const OFFICIAL_PLAN_IDS = new Set(DEFAULT_PLANS.map((p) => p.id));

function ensureSeeded(): Record<string, SubscriptionPlanRecord> {
  const existing = PersistentStoreService.getAll<SubscriptionPlanRecord>(COL_PLANS);
  // Always ensure the 4 official plans exist in memory cache
  for (const def of DEFAULT_PLANS) {
    if (!existing[def.id]) {
      PersistentStoreService.setCacheOnly(COL_PLANS, def.id, { ...def });
    }
  }
  return PersistentStoreService.getAll<SubscriptionPlanRecord>(COL_PLANS);
}

function normalizePlan(plan: SubscriptionPlanRecord): SubscriptionPlanRecord {
  const wl = resolveWorkloadLimits(plan.quotas, plan.id);
  const explicitVerticalConfigured = Boolean(
    plan.metadata && (plan.metadata as Record<string, unknown>).verticalExplicit === true
  );
  const priceAnnual =
    typeof plan.priceAnnual === "number" ? plan.priceAnnual : Math.round(plan.priceMonthly * 10 * 100) / 100;
  const priceAnnualMonthlyEquivalent =
    typeof plan.priceAnnualMonthlyEquivalent === "number"
      ? plan.priceAnnualMonthlyEquivalent
      : Math.round((priceAnnual / 12) * 100) / 100;

  return {
    ...plan,
    currency: plan.currency || "EUR",
    pricingModel: plan.pricingModel || "per_seat",
    vatRate: typeof plan.vatRate === "number" ? plan.vatRate : DEFAULT_VAT_RATE,
    priceAnnual,
    priceAnnualMonthlyEquivalent,
    includedModules: normalizeEffectiveModules(plan.includedModules, {
      exactOverride: explicitVerticalConfigured,
    }),
    quotas: {
      ...plan.quotas,
      ...wl,
    },
  };
}

export class PlanRepository {
  public static async hydrateAsync(): Promise<void> {
    if (PersistentStoreService.isRemoteFirestoreConfigured()) {
      await PersistentStoreService.hydrateCollectionOnce(COL_PLANS);
    }
  }

  public static list(statusFilter?: string): SubscriptionPlanRecord[] {
    const allMap = ensureSeeded();
    const hasOfficial = DEFAULT_PLANS.every((p) => Boolean(allMap[p.id]));
    const values = Object.values(allMap)
      // Hide legacy provisional RON plan rows once official 4-tier EUR catalog is active
      .filter((p) => !(hasOfficial && p.id in LEGACY_PLAN_ID_ALIAS && !OFFICIAL_PLAN_IDS.has(p.id)))
      .map(normalizePlan)
      .sort((a, b) => a.displayOrder - b.displayOrder);

    if (!statusFilter || statusFilter === "all") {
      return values;
    }
    return values.filter((p) => p.status === statusFilter);
  }

  public static findById(id: string): SubscriptionPlanRecord | null {
    ensureSeeded();
    const canonical = resolveCanonicalPlanId(id);
    const direct =
      PersistentStoreService.get<SubscriptionPlanRecord>(COL_PLANS, canonical) ||
      PersistentStoreService.get<SubscriptionPlanRecord>(COL_PLANS, id);
    return direct ? normalizePlan(direct) : null;
  }

  public static create(plan: SubscriptionPlanRecord): SubscriptionPlanRecord {
    ensureSeeded();
    if (PersistentStoreService.get<SubscriptionPlanRecord>(COL_PLANS, plan.id)) {
      throw new Error(`Planul cu ID-ul ${plan.id} există deja.`);
    }
    PersistentStoreService.set(COL_PLANS, plan.id, { ...plan });
    return normalizePlan(plan);
  }

  public static async createAsync(plan: SubscriptionPlanRecord): Promise<SubscriptionPlanRecord> {
    await this.hydrateAsync();
    ensureSeeded();
    if (PersistentStoreService.get<SubscriptionPlanRecord>(COL_PLANS, plan.id)) {
      throw new Error(`Planul cu ID-ul ${plan.id} există deja.`);
    }
    await PersistentStoreService.setAsync(COL_PLANS, plan.id, { ...plan });
    return normalizePlan(plan);
  }

  public static update(id: string, updates: Partial<SubscriptionPlanRecord>): SubscriptionPlanRecord {
    ensureSeeded();
    const canonical = resolveCanonicalPlanId(id);
    const existing = PersistentStoreService.get<SubscriptionPlanRecord>(COL_PLANS, canonical);
    if (!existing) {
      throw new Error(`Planul cu ID-ul ${id} nu a fost găsit.`);
    }

    const updated: SubscriptionPlanRecord = {
      ...existing,
      ...updates,
      id: existing.id, // ID is immutable
      updatedAt: new Date().toISOString(),
    };

    PersistentStoreService.set(COL_PLANS, existing.id, updated);
    return normalizePlan(updated);
  }

  public static async updateAsync(
    id: string,
    updates: Partial<SubscriptionPlanRecord>
  ): Promise<SubscriptionPlanRecord> {
    await this.hydrateAsync();
    ensureSeeded();
    const canonical = resolveCanonicalPlanId(id);
    const existing = PersistentStoreService.get<SubscriptionPlanRecord>(COL_PLANS, canonical);
    if (!existing) {
      throw new Error(`Planul cu ID-ul ${id} nu a fost găsit.`);
    }

    const updated: SubscriptionPlanRecord = {
      ...existing,
      ...updates,
      id: existing.id, // ID is immutable
      updatedAt: new Date().toISOString(),
    };

    await PersistentStoreService.setAsync(COL_PLANS, existing.id, updated);
    return normalizePlan(updated);
  }

  public static resetDefaults(): void {
    PersistentStoreService.clearCollection(COL_PLANS);
    for (const p of DEFAULT_PLANS) {
      PersistentStoreService.set(COL_PLANS, p.id, { ...p });
    }
  }
}
