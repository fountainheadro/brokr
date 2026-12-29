import { getActiveCrmTenantId } from "../core/crm/svc_crm-client";
import { computeMatchingItemActivityMs } from "../core/matching/svc_matching-extractor";
import type {
  MatchingDecisionRecord,
  MatchingDiagnosticsPayload,
  MatchingNewMatchMeta,
  MatchingScope,
  MatchingWorkflowStatus,
  MatchingWorkspacePayload,
} from "../core/matching/typ_matching";
import { ApiRequestError, apiFetchJson, isAbortError } from "../lib/apiAuth";
import { auth } from "../lib/firebase";
import {
  fetchMatchingCountsFromClientFirestore,
  fetchMatchingDiagnosticsFromClientFirestore,
  fetchMatchingWorkspaceFromClientFirestore,
  updateMatchingDecisionFromClientFirestore,
} from "./matchingClientFallback";

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error?: {
    code?: string;
    message?: string;
  };
}

interface RawMatchingCountsResponse extends MatchingSidebarCounts {
  clientFallbackRequired?: boolean;
  allowedScopes?: {
    rent?: boolean;
    sale?: boolean;
  };
}

function unwrapEnvelope<T>(payload: ApiEnvelope<T>, fallbackError: string): T {
  if (!payload || payload.success !== true || !payload.data) {
    throw new Error(payload?.error?.message || fallbackError);
  }
  return payload.data;
}

function buildTenantHeaders(explicitTenantId?: string): Record<string, string> {
  const tenantId = (explicitTenantId || getActiveCrmTenantId() || "").trim();
  return tenantId ? { "x-tenant-id": tenantId } : {};
}

/**
 * Returns true ONLY when the backend failed with a user-scoped Firestore REST 403
 * AFTER passing authentication, tenant membership, and subscription module checks.
 * Never triggers on `MODULE_DISABLED`, unauthenticated requests, or Cloud Run ADC production.
 */
function isUserScopedFirestoreRest403(err: unknown): boolean {
  if (!(err instanceof ApiRequestError) || err.status !== 403) return false;
  const payload = err.payload as { error?: { code?: string; message?: string } } | null;
  if (payload?.error?.code === "MODULE_DISABLED") return false;
  const msg = String(payload?.error?.message || err.message || "");
  return msg.includes("Firestore: acces refuzat de regulile de securitate");
}

export interface MatchingSidebarCounts {
  rent: number;
  sale: number;
  total: number;
  rentNewMatchKeys: string[];
  saleNewMatchKeys: string[];
  rentNewMatches?: MatchingNewMatchMeta[];
  saleNewMatches?: MatchingNewMatchMeta[];
  loaded?: boolean;
}

export interface UpdateMatchingDecisionInput {
  cerereId: string;
  propertyId: string;
  status: MatchingWorkflowStatus;
  note?: string;
  tenantId?: string;
}

const COUNTS_CACHE_TTL_MS = 30_000;

interface CountsCacheEntry {
  tenantId: string;
  cachedAt: number;
  counts: MatchingSidebarCounts;
}

type CountsListener = (tenantId: string, counts: MatchingSidebarCounts) => void;

let countsCache: CountsCacheEntry | null = null;
const lastKnownCountsByTenant = new Map<string, MatchingSidebarCounts>();
let inFlightCounts: { tenantId: string; promise: Promise<MatchingSidebarCounts> } | null = null;
const countsListeners = new Set<CountsListener>();

function createEmptyCounts(): MatchingSidebarCounts {
  return {
    rent: 0,
    sale: 0,
    total: 0,
    rentNewMatchKeys: [],
    saleNewMatchKeys: [],
    rentNewMatches: [],
    saleNewMatches: [],
    loaded: false,
  };
}

function normalizeNewMatchMetaList(
  rawMatches: unknown,
  fallbackKeys: string[]
): MatchingNewMatchMeta[] {
  if (Array.isArray(rawMatches)) {
    return rawMatches
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const rec = item as { matchKey?: unknown; activityAtMs?: unknown };
        const matchKey = String(rec.matchKey || "").trim();
        if (!matchKey) return null;
        const ts = Number(rec.activityAtMs);
        return {
          matchKey,
          activityAtMs: Number.isFinite(ts) && ts > 0 ? ts : 0,
        };
      })
      .filter((item): item is MatchingNewMatchMeta => item !== null);
  }
  return fallbackKeys.map((matchKey) => ({ matchKey, activityAtMs: 0 }));
}

function resolveEffectiveTenantId(explicitTenantId?: string): string {
  return (explicitTenantId || getActiveCrmTenantId() || "").trim();
}

function emitCountsUpdate(tenantId: string, counts: MatchingSidebarCounts): void {
  countsCache = {
    tenantId,
    cachedAt: Date.now(),
    counts,
  };
  lastKnownCountsByTenant.set(tenantId, counts);
  for (const listener of countsListeners) {
    try {
      listener(tenantId, counts);
    } catch {
      // Ignore individual listener errors
    }
  }
}

function syncCountsFromWorkspacePayload(
  tenantId: string,
  scope: MatchingScope,
  payload: MatchingWorkspacePayload
): void {
  if (!tenantId) return;
  const prev =
    (countsCache && countsCache.tenantId === tenantId ? countsCache.counts : null) ||
    lastKnownCountsByTenant.get(tenantId) ||
    createEmptyCounts();
  const scopeNewMatches: MatchingNewMatchMeta[] = payload.matches
    .filter((m) => m.workflowStatus === "Noi")
    .map((m) => ({
      matchKey: m.matchKey,
      activityAtMs: computeMatchingItemActivityMs(m),
    }));
  const scopeNewKeys = scopeNewMatches.map((m) => m.matchKey);
  const next: MatchingSidebarCounts = {
    rent: scope === "rent" ? payload.matches.length : prev.rent,
    sale: scope === "sale" ? payload.matches.length : prev.sale,
    total: 0,
    rentNewMatchKeys: scope === "rent" ? scopeNewKeys : prev.rentNewMatchKeys,
    saleNewMatchKeys: scope === "sale" ? scopeNewKeys : prev.saleNewMatchKeys,
    rentNewMatches: scope === "rent" ? scopeNewMatches : prev.rentNewMatches || [],
    saleNewMatches: scope === "sale" ? scopeNewMatches : prev.saleNewMatches || [],
    loaded: true,
  };
  next.total = next.rent + next.sale;
  emitCountsUpdate(tenantId, next);
}

/**
 * Tenant-scoped API client for the CRM Matching workspace (Închirieri / Vânzări).
 * Evaluates live CRM Cereri & Proprietăți using persisted Super Admin configs
 * and stores workflow decisions in Firestore (zero localStorage).
 */
export const matchingWorkspaceService = {
  subscribeCounts(listener: CountsListener): () => void {
    countsListeners.add(listener);
    return () => {
      countsListeners.delete(listener);
    };
  },

  invalidateCounts(): void {
    countsCache = null;
  },

  syncFromWorkspacePayload(
    explicitTenantId: string | undefined,
    scope: MatchingScope,
    payload: MatchingWorkspacePayload
  ): void {
    const tenantId = resolveEffectiveTenantId(explicitTenantId);
    if (!tenantId) return;
    syncCountsFromWorkspacePayload(tenantId, scope, payload);
  },

  async fetchCounts(
    options: { tenantId?: string; force?: boolean; signal?: AbortSignal } = {}
  ): Promise<MatchingSidebarCounts> {
    const tenantId = resolveEffectiveTenantId(options.tenantId);
    if (!tenantId) {
      return createEmptyCounts();
    }

    if (
      !options.force &&
      countsCache &&
      countsCache.tenantId === tenantId &&
      Date.now() - countsCache.cachedAt < COUNTS_CACHE_TTL_MS
    ) {
      return countsCache.counts;
    }

    if (options.signal?.aborted) {
      return (
        (countsCache && countsCache.tenantId === tenantId ? countsCache.counts : null) ||
        lastKnownCountsByTenant.get(tenantId) ||
        createEmptyCounts()
      );
    }

    if (!options.force && inFlightCounts && inFlightCounts.tenantId === tenantId) {
      return inFlightCounts.promise;
    }

    // Intentionally do NOT pass a single caller's AbortSignal to the shared in-flight request:
    // under React StrictMode or concurrent consumers, unmounting one subscriber must not abort
    // the shared counts request for active subscribers.
    const requestPromise = apiFetchJson<ApiEnvelope<RawMatchingCountsResponse>>(
      "/api/tenant/matching/counts",
      {
        method: "GET",
        headers: buildTenantHeaders(tenantId),
      }
    )
      .then(async (res) => {
        const data = unwrapEnvelope(res, "Nu am putut încărca numărul de potriviri Matching.");
        if (data.clientFallbackRequired && auth.currentUser) {
          const clientCounts = await fetchMatchingCountsFromClientFirestore(tenantId, {
            rent: data.allowedScopes?.rent !== false,
            sale: data.allowedScopes?.sale !== false,
          });
          emitCountsUpdate(tenantId, clientCounts);
          return clientCounts;
        }
        const rentNewMatchKeys = Array.isArray(data.rentNewMatchKeys)
          ? data.rentNewMatchKeys.map((k) => String(k))
          : [];
        const saleNewMatchKeys = Array.isArray(data.saleNewMatchKeys)
          ? data.saleNewMatchKeys.map((k) => String(k))
          : [];
        const normalized: MatchingSidebarCounts = {
          rent: Number.isFinite(data.rent) ? Math.max(0, Math.floor(data.rent)) : 0,
          sale: Number.isFinite(data.sale) ? Math.max(0, Math.floor(data.sale)) : 0,
          total: 0,
          rentNewMatchKeys,
          saleNewMatchKeys,
          rentNewMatches: normalizeNewMatchMetaList(data.rentNewMatches, rentNewMatchKeys),
          saleNewMatches: normalizeNewMatchMetaList(data.saleNewMatches, saleNewMatchKeys),
          loaded: true,
        };
        normalized.total = normalized.rent + normalized.sale;
        emitCountsUpdate(tenantId, normalized);
        return normalized;
      })
      .catch(async (err) => {
        if (isUserScopedFirestoreRest403(err) && auth.currentUser) {
          const clientCounts = await fetchMatchingCountsFromClientFirestore(tenantId, {
            rent: true,
            sale: true,
          });
          emitCountsUpdate(tenantId, clientCounts);
          return clientCounts;
        }
        throw err;
      })
      .finally(() => {
        if (inFlightCounts && inFlightCounts.promise === requestPromise) {
          inFlightCounts = null;
        }
      });

    inFlightCounts = { tenantId, promise: requestPromise };
    return requestPromise;
  },

  async fetchWorkspace(
    scope: MatchingScope,
    options: { tenantId?: string; signal?: AbortSignal } = {}
  ): Promise<MatchingWorkspacePayload> {
    const tenantId = resolveEffectiveTenantId(options.tenantId);
    let payload: MatchingWorkspacePayload;
    try {
      const res = await apiFetchJson<ApiEnvelope<MatchingWorkspacePayload>>(
        `/api/tenant/matching/workspace/${scope}`,
        {
          method: "GET",
          headers: buildTenantHeaders(tenantId),
          signal: options.signal,
        }
      );
      payload = unwrapEnvelope(
        res,
        scope === "rent"
          ? "Nu am putut încărca potrivirile pentru Închirieri."
          : "Nu am putut încărca potrivirile pentru Vânzări."
      );
    } catch (err) {
      if (isAbortError(err) || options.signal?.aborted) {
        throw err;
      }
      if (isUserScopedFirestoreRest403(err) && tenantId && auth.currentUser) {
        payload = await fetchMatchingWorkspaceFromClientFirestore(tenantId, scope);
      } else {
        throw err;
      }
    }

    if (!options.signal?.aborted) {
      syncCountsFromWorkspacePayload(tenantId, scope, payload);
    }
    return payload;
  },

  async fetchDiagnostics(
    scope: MatchingScope,
    cerereId: string,
    options: { tenantId?: string; signal?: AbortSignal } = {}
  ): Promise<MatchingDiagnosticsPayload> {
    const tenantId = resolveEffectiveTenantId(options.tenantId);
    try {
      const res = await apiFetchJson<ApiEnvelope<MatchingDiagnosticsPayload>>(
        `/api/tenant/matching/diagnostics/${scope}/${encodeURIComponent(cerereId)}`,
        {
          method: "GET",
          headers: buildTenantHeaders(tenantId),
          signal: options.signal,
        }
      );
      return unwrapEnvelope(res, "Nu am putut încărca diagnosticul de evaluare.");
    } catch (err) {
      if (isAbortError(err) || options.signal?.aborted) {
        throw err;
      }
      if (isUserScopedFirestoreRest403(err) && tenantId && auth.currentUser) {
        return fetchMatchingDiagnosticsFromClientFirestore(tenantId, scope, cerereId);
      }
      throw err;
    }
  },

  async updateDecision(
    scope: MatchingScope,
    input: UpdateMatchingDecisionInput
  ): Promise<MatchingDecisionRecord> {
    const tenantId = resolveEffectiveTenantId(input.tenantId);
    try {
      const res = await apiFetchJson<ApiEnvelope<MatchingDecisionRecord>>(
        `/api/tenant/matching/decisions/${scope}`,
        {
          method: "PUT",
          headers: buildTenantHeaders(tenantId),
          body: {
            cerereId: input.cerereId,
            propertyId: input.propertyId,
            status: input.status,
            note: input.note,
          },
        }
      );
      return unwrapEnvelope(res, "Nu am putut actualiza statusul potrivirii.");
    } catch (err) {
      if (isUserScopedFirestoreRest403(err) && tenantId && auth.currentUser) {
        return updateMatchingDecisionFromClientFirestore(tenantId, scope, {
          cerereId: input.cerereId,
          propertyId: input.propertyId,
          status: input.status,
          note: input.note,
        });
      }
      throw err;
    }
  },
};
