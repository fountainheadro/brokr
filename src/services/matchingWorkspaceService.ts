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

export interface UpdateMatchingDecisionInput {
  cerereId: string;
  propertyId: string;
  status: MatchingWorkflowStatus;
  note?: string;
  tenantId?: string;
}

/**
 * Tenant-scoped API client for the CRM Matching workspace (Închirieri / Vânzări).
 * Evaluates live CRM Cereri & Proprietăți using persisted Super Admin configs
 * and stores workflow decisions in Firestore (zero localStorage).
 */
export const matchingWorkspaceService = {
  async fetchWorkspace(
    scope: MatchingScope,
    options: { tenantId?: string; signal?: AbortSignal } = {}
  ): Promise<MatchingWorkspacePayload> {
    const res = await apiFetchJson<ApiEnvelope<MatchingWorkspacePayload>>(
      `/api/tenant/matching/workspace/${scope}`,
      {
        method: "GET",
        headers: buildTenantHeaders(options.tenantId),
        signal: options.signal,
      }
    );
    return unwrapEnvelope(
      res,
      scope === "rent"
        ? "Nu am putut încărca potrivirile pentru Închirieri."
        : "Nu am putut încărca potrivirile pentru Vânzări."
    );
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
