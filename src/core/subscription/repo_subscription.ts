import { AgencySubscriptionRecord, SubscriptionStatus } from "./typ_subscription";
import { PersistentStoreService } from "../database/svc_persistent-store";
import { resolveCanonicalPlanId } from "./repo_plan";

const COL_SUBSCRIPTIONS = "subscriptions";

/**
 * Built-in initial subscriptions for mock/development agencies.
 */
const INITIAL_SUBSCRIPTIONS: AgencySubscriptionRecord[] = [
  {
    id: "sub_ten_brokr_default",
    tenantId: "ten_brokr_default",
    planId: "plan_expert",
    status: "active",
    billingInterval: "month",
    seatCount: 10,
    currentPeriodStart: "2026-01-01T00:00:00.000Z",
    currentPeriodEnd: "2027-01-01T00:00:00.000Z",
    trialEnd: null,
    cancelAtPeriodEnd: false,
    cancelledAt: null,
    suspendedAt: null,
    suspendedReason: null,
    gracePeriodEnd: null,
    activeAddons: [],
    provider: "mock",
    providerSubscriptionId: "sub_mock_brokr_expert",
    providerCustomerId: "cus_mock_brokr",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "sub_ten_agency_a",
    tenantId: "ten_agency_a",
    planId: "plan_pro",
    status: "active",
    billingInterval: "month",
    seatCount: 5,
    currentPeriodStart: "2026-02-01T00:00:00.000Z",
    currentPeriodEnd: "2026-03-01T00:00:00.000Z",
    trialEnd: null,
    cancelAtPeriodEnd: false,
    cancelledAt: null,
    suspendedAt: null,
    suspendedReason: null,
    gracePeriodEnd: null,
    activeAddons: [],
    provider: "mock",
    providerSubscriptionId: "sub_mock_agency_a_pro",
    providerCustomerId: "cus_mock_agency_a",
    createdAt: "2026-02-01T00:00:00.000Z",
    updatedAt: "2026-02-05T10:00:00.000Z",
  },
  {
    id: "sub_ten_agency_b",
    tenantId: "ten_agency_b",
    planId: "plan_start",
    status: "trialing",
    billingInterval: "month",
    seatCount: 3,
    currentPeriodStart: "2026-02-10T00:00:00.000Z",
    currentPeriodEnd: "2026-02-24T00:00:00.000Z",
    trialEnd: "2026-02-24T00:00:00.000Z",
    cancelAtPeriodEnd: false,
    cancelledAt: null,
    suspendedAt: null,
    suspendedReason: null,
    gracePeriodEnd: null,
    activeAddons: [],
    provider: "mock",
    providerSubscriptionId: null,
    providerCustomerId: null,
    createdAt: "2026-02-10T00:00:00.000Z",
    updatedAt: "2026-02-10T00:00:00.000Z",
  },
  {
    id: "sub_ten_suspended_agency",
    tenantId: "ten_suspended_agency",
    planId: "plan_start",
    status: "suspended",
    billingInterval: "month",
    seatCount: 2,
    currentPeriodStart: "2026-01-01T00:00:00.000Z",
    currentPeriodEnd: "2026-02-01T00:00:00.000Z",
    trialEnd: null,
    cancelAtPeriodEnd: false,
    cancelledAt: null,
    suspendedAt: "2026-02-02T12:00:00.000Z",
    suspendedReason: "Plată restantă și refuz debitare recurentă.",
    gracePeriodEnd: "2026-02-10T12:00:00.000Z",
    activeAddons: [],
    provider: "mock",
    providerSubscriptionId: "sub_mock_suspended",
    providerCustomerId: "cus_mock_suspended",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-02-02T12:00:00.000Z",
  },
];

function ensureSeeded(): Record<string, AgencySubscriptionRecord> {
  const existing = PersistentStoreService.getAll<AgencySubscriptionRecord>(COL_SUBSCRIPTIONS);
  // Ensure every built-in agency subscription (including ten_brokr_default) exists in cache
  // without overwriting records already hydrated from Cloud Firestore.
  for (const seed of INITIAL_SUBSCRIPTIONS) {
    if (!existing[seed.tenantId]) {
      PersistentStoreService.setCacheOnly(COL_SUBSCRIPTIONS, seed.tenantId, { ...seed });
    }
  }
  return PersistentStoreService.getAll<AgencySubscriptionRecord>(COL_SUBSCRIPTIONS);
}

function mapTenantStatusToSubscriptionStatus(tenantStatus?: string): SubscriptionStatus {
  if (tenantStatus === "trial") return "trialing";
  if (tenantStatus === "suspended") return "suspended";
  if (tenantStatus === "cancelled") return "cancelled";
  return "active";
}

export class SubscriptionRepository {
  public static async hydrateAsync(): Promise<void> {
    if (PersistentStoreService.isRemoteFirestoreConfigured()) {
      await PersistentStoreService.hydrateCollectionOnce(COL_SUBSCRIPTIONS);
    }
    ensureSeeded();
  }

  /**
   * Ensures any registered agency (built-in or Firestore-created) has an active subscription
   * record in memory cache even before its first administrative write to Firestore.
   */
  public static ensureForTenant(tenant: {
    id: string;
    planId?: string;
    status?: string;
    createdAt?: string;
  }): AgencySubscriptionRecord {
    const existing = this.findByTenantId(tenant.id);
    if (existing) {
      return existing;
    }

    const nowIso = new Date().toISOString();
    const createdAt = tenant.createdAt || nowIso;
    const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const status = mapTenantStatusToSubscriptionStatus(tenant.status);

    const synthesized: AgencySubscriptionRecord = {
      id: `sub_${tenant.id}`,
      tenantId: tenant.id,
      planId: resolveCanonicalPlanId(tenant.planId),
      status,
      billingInterval: "month",
      seatCount: 1,
      currentPeriodStart: createdAt,
      currentPeriodEnd: periodEnd,
      trialEnd: status === "trialing" ? periodEnd : null,
      cancelAtPeriodEnd: false,
      cancelledAt: status === "cancelled" ? nowIso : null,
      suspendedAt: status === "suspended" ? nowIso : null,
      suspendedReason: null,
      gracePeriodEnd: null,
      activeAddons: [],
      provider: "mock",
      providerSubscriptionId: null,
      providerCustomerId: null,
      createdAt,
      updatedAt: nowIso,
    };

    PersistentStoreService.setCacheOnly(COL_SUBSCRIPTIONS, tenant.id, synthesized);
    return synthesized;
  }

  public static list(filter?: { status?: string; planId?: string }): AgencySubscriptionRecord[] {
    let list = Object.values(ensureSeeded());
    if (filter?.status && filter.status !== "all") {
      list = list.filter((s) => s.status === filter.status);
    }
    if (filter?.planId && filter.planId !== "all") {
      list = list.filter((s) => s.planId === filter.planId);
    }
    return list;
  }

  public static findByTenantId(tenantId: string): AgencySubscriptionRecord | null {
    ensureSeeded();
    return PersistentStoreService.get<AgencySubscriptionRecord>(COL_SUBSCRIPTIONS, tenantId);
  }

  public static async findByTenantIdAsync(
    tenantId: string
  ): Promise<AgencySubscriptionRecord | null> {
    if (PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remote = await PersistentStoreService.remoteGet<AgencySubscriptionRecord>(
          COL_SUBSCRIPTIONS,
          tenantId
        );
        if (remote) {
          PersistentStoreService.setCacheOnly(COL_SUBSCRIPTIONS, tenantId, remote);
          return remote;
        }
      } catch {
        // Fallback to cached/default if absent
      }
    }
    return this.findByTenantId(tenantId);
  }

  public static findById(id: string): AgencySubscriptionRecord | null {
    const all = Object.values(ensureSeeded());
    for (const sub of all) {
      if (sub.id === id) return sub;
    }
    return null;
  }

  public static save(subscription: AgencySubscriptionRecord): AgencySubscriptionRecord {
    ensureSeeded();
    const updated: AgencySubscriptionRecord = {
      ...subscription,
      updatedAt: new Date().toISOString(),
    };
    PersistentStoreService.set(COL_SUBSCRIPTIONS, subscription.tenantId, updated);
    return updated;
  }

  public static async saveAsync(
    subscription: AgencySubscriptionRecord
  ): Promise<AgencySubscriptionRecord> {
    ensureSeeded();
    const updated: AgencySubscriptionRecord = {
      ...subscription,
      updatedAt: new Date().toISOString(),
    };
    await PersistentStoreService.setAsync(COL_SUBSCRIPTIONS, subscription.tenantId, updated);
    return updated;
  }

  public static resetDefaults(): void {
    PersistentStoreService.clearCollection(COL_SUBSCRIPTIONS);
    for (const seed of INITIAL_SUBSCRIPTIONS) {
      PersistentStoreService.set(COL_SUBSCRIPTIONS, seed.tenantId, { ...seed });
    }
  }
}
