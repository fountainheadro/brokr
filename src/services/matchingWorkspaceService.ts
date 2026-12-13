import { getActiveCrmTenantId } from "../core/crm/svc_crm-client";
import type {
  MatchingDecisionRecord,
  MatchingDiagnosticsPayload,
  MatchingScope,
  MatchingWorkflowStatus,
  MatchingWorkspacePayload,
} from "../core/matching/typ_matching";
import { apiFetchJson } from "../lib/apiAuth";

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error?: {
    code?: string;
    message?: string;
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

export interface MatchingSidebarCounts {
  rent: number;
  sale: number;
  total: number;
  rentNewMatchKeys: string[];
  saleNewMatchKeys: string[];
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
let inFlightCounts: { tenantId: string; promise: Promise<MatchingSidebarCounts> } | null = null;
const countsListeners = new Set<CountsListener>();

function resolveEffectiveTenantId(explicitTenantId?: string): string {
  return (explicitTenantId || getActiveCrmTenantId() || "").trim();
}

function emitCountsUpdate(tenantId: string, counts: MatchingSidebarCounts): void {
  countsCache = {
    tenantId,
    cachedAt: Date.now(),
    counts,
  };
  for (const listener of countsListeners) {
    try {
      listener(tenantId, counts);
    } catch {
      // Ignore individual listener errors
    }
  }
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

  async fetchCounts(
    options: { tenantId?: string; force?: boolean; signal?: AbortSignal } = {}
  ): Promise<MatchingSidebarCounts> {
    const tenantId = resolveEffectiveTenantId(options.tenantId);
    if (!tenantId) {
      return { rent: 0, sale: 0, total: 0, rentNewMatchKeys: [], saleNewMatchKeys: [] };
    }

    if (
      !options.force &&
      countsCache &&
      countsCache.tenantId === tenantId &&
      Date.now() - countsCache.cachedAt < COUNTS_CACHE_TTL_MS
    ) {
      return countsCache.counts;
    }

    if (!options.force && inFlightCounts && inFlightCounts.tenantId === tenantId) {
      return inFlightCounts.promise;
    }

    const requestPromise = apiFetchJson<ApiEnvelope<MatchingSidebarCounts>>(
      "/api/tenant/matching/counts",
      {
        method: "GET",
        headers: buildTenantHeaders(tenantId),
        signal: options.signal,
      }
    )
      .then((res) => {
        const data = unwrapEnvelope(res, "Nu am putut încărca numărul de potriviri Matching.");
        const normalized: MatchingSidebarCounts = {
          rent: Number.isFinite(data.rent) ? Math.max(0, Math.floor(data.rent)) : 0,
          sale: Number.isFinite(data.sale) ? Math.max(0, Math.floor(data.sale)) : 0,
          total: 0,
          rentNewMatchKeys: Array.isArray(data.rentNewMatchKeys)
            ? data.rentNewMatchKeys.map((k) => String(k))
            : [],
          saleNewMatchKeys: Array.isArray(data.saleNewMatchKeys)
            ? data.saleNewMatchKeys.map((k) => String(k))
            : [],
        };
        normalized.total = normalized.rent + normalized.sale;
        emitCountsUpdate(tenantId, normalized);
        return normalized;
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
    const res = await apiFetchJson<ApiEnvelope<MatchingWorkspacePayload>>(
      `/api/tenant/matching/workspace/${scope}`,
      {
        method: "GET",
        headers: buildTenantHeaders(tenantId),
        signal: options.signal,
      }
    );
    const payload = unwrapEnvelope(
      res,
      scope === "rent"
        ? "Nu am putut încărca potrivirile pentru Închirieri."
        : "Nu am putut încărca potrivirile pentru Vânzări."
    );

    if (tenantId) {
      const prev =
        countsCache && countsCache.tenantId === tenantId
          ? countsCache.counts
          : { rent: 0, sale: 0, total: 0, rentNewMatchKeys: [], saleNewMatchKeys: [] };
      const scopeNewKeys = payload.matches
        .filter((m) => m.workflowStatus === "Noi")
        .map((m) => m.matchKey);
      const next: MatchingSidebarCounts = {
        rent: scope === "rent" ? payload.matches.length : prev.rent,
        sale: scope === "sale" ? payload.matches.length : prev.sale,
        total: 0,
        rentNewMatchKeys: scope === "rent" ? scopeNewKeys : prev.rentNewMatchKeys,
        saleNewMatchKeys: scope === "sale" ? scopeNewKeys : prev.saleNewMatchKeys,
      };
      next.total = next.rent + next.sale;
      emitCountsUpdate(tenantId, next);
    }

    return payload;
  },

  async fetchDiagnostics(
    scope: MatchingScope,
    cerereId: string,
    options: { tenantId?: string; signal?: AbortSignal } = {}
  ): Promise<MatchingDiagnosticsPayload> {
    const res = await apiFetchJson<ApiEnvelope<MatchingDiagnosticsPayload>>(
      `/api/tenant/matching/diagnostics/${scope}/${encodeURIComponent(cerereId)}`,
      {
        method: "GET",
        headers: buildTenantHeaders(options.tenantId),
        signal: options.signal,
      }
    );
    return unwrapEnvelope(res, "Nu am putut încărca diagnosticul de evaluare.");
  },

  async updateDecision(
    scope: MatchingScope,
    input: UpdateMatchingDecisionInput
  ): Promise<MatchingDecisionRecord> {
    const res = await apiFetchJson<ApiEnvelope<MatchingDecisionRecord>>(
      `/api/tenant/matching/decisions/${scope}`,
      {
        method: "PUT",
        headers: buildTenantHeaders(input.tenantId),
        body: {
          cerereId: input.cerereId,
          propertyId: input.propertyId,
          status: input.status,
          note: input.note,
        },
      }
    );
    return unwrapEnvelope(res, "Nu am putut actualiza statusul potrivirii.");
  },
};
