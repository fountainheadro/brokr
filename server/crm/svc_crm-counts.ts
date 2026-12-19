import { CrmTenantStoreService } from "../../src/core/crm/svc_crm-tenant-store";
import type { ModuleId } from "../../src/core/subscription/typ_subscription";
import {
  aggregateWorkspaceDetailedCounts,
  buildWorkspaceCountsRawSnapshot,
  type TransactionSectionKey,
  type WorkspaceCountsRawSnapshot,
  type WorkspaceDetailedCounts,
} from "../../src/core/crm/svc_workspace-counts";

export type { TransactionSectionKey, WorkspaceDetailedCounts };

const COUNTS_CACHE_TTL_MS = 45_000;
const snapshotCacheByTenant = new Map<string, WorkspaceCountsRawSnapshot>();
const inFlightByTenant = new Map<string, Promise<WorkspaceCountsRawSnapshot>>();

async function buildTenantCountsSnapshot(tenantId: string): Promise<WorkspaceCountsRawSnapshot> {
  // Primary leads query must NOT swallow Firestore errors into fake zeros — let errors propagate
  // as 503/500 so clients fall back cleanly instead of overwriting real numbers with 0.
  const [summariesRaw, contactsRaw, generatedContractsRaw, templatesRaw] = await Promise.all([
    CrmTenantStoreService.listLeadSummaries(tenantId, { limit: 2000 }),
    CrmTenantStoreService.list(tenantId, "contacts", { limit: 2000 }).catch(() => []),
    CrmTenantStoreService.list(tenantId, "generated_contracts", { limit: 2000 }).catch(() => []),
    CrmTenantStoreService.list(tenantId, "contract_templates", { limit: 500 }).catch(() => []),
  ]);

  let leadsSource: Array<Record<string, any>> = summariesRaw as Array<Record<string, any>>;
  if (leadsSource.length === 0) {
    const canonicalFallback = await CrmTenantStoreService.list(tenantId, "leads", {
      limit: 2000,
    });
    if (canonicalFallback.length > 0) {
      leadsSource = canonicalFallback;
    }
  }

  return buildWorkspaceCountsRawSnapshot({
    leads: leadsSource,
    contacts: contactsRaw as Array<Record<string, any>>,
    generatedContracts: generatedContractsRaw as Array<Record<string, any>>,
    contractTemplates: templatesRaw as Array<Record<string, any>>,
  });
}

export function invalidateTenantCountsCache(tenantId: string): void {
  if (!tenantId) return;
  snapshotCacheByTenant.delete(tenantId);
}

export async function computeTenantWorkspaceCounts(
  tenantId: string,
  effectiveModules: ModuleId[],
  options?: { force?: boolean; agentTokens?: string[] }
): Promise<WorkspaceDetailedCounts> {
  const cached = snapshotCacheByTenant.get(tenantId);
  let snapshot: WorkspaceCountsRawSnapshot;

  if (!options?.force && cached && Date.now() - cached.cachedAt < COUNTS_CACHE_TTL_MS) {
    snapshot = cached;
  } else {
    let pending = inFlightByTenant.get(tenantId);
    if (!pending) {
      pending = buildTenantCountsSnapshot(tenantId)
        .then((result) => {
          snapshotCacheByTenant.set(tenantId, result);
          return result;
        })
        .finally(() => {
          inFlightByTenant.delete(tenantId);
        });
      inFlightByTenant.set(tenantId, pending);
    }
    snapshot = await pending;
  }

  return aggregateWorkspaceDetailedCounts(snapshot, {
    effectiveModules,
    agentTokens: options?.agentTokens,
  });
}
