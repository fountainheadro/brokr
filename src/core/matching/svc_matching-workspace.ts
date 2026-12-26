import type { Lead } from "../../services/leadsService";
import { isCerereRecord, isPropertyRecord } from "../../utils/leadClassificationUtils";
import { CrmTenantStoreService } from "../crm/svc_crm-tenant-store";
import { isUneditedGlobalPointer } from "../crm/svc_canonical-lead";
import { NotFoundError, ValidationError } from "../errors/app_error";
import { isValidMatchingScope } from "./cfg_matching-catalog";
import { buildZoneOpportunityBubbles } from "./cfg_matching-geo";
import { MatchingConfigRepository } from "./repo_matching-config";
import {
  MatchingDecisionsRepository,
  buildMatchingDecisionId,
} from "./repo_matching-decisions";
import {
  collectAdjacentZoneNearMisses,
  compareEligibleEvaluations,
  evaluateMatchingBatch,
} from "./svc_matching-engine";
import {
  buildCerereSummary,
  buildPropertySummary,
  countFilledSnapshotAttributes,
  extractMatchingSnapshotFromLead,
  resolveLeadMatchingScope,
} from "./svc_matching-extractor";
import type {
  MatchingDecisionRecord,
  MatchingDiagnosticsPayload,
  MatchingEntitySnapshot,
  MatchingNearMissItem,
  MatchingScope,
  MatchingWorkflowStatus,
  MatchingWorkspaceCerereSummary,
  MatchingWorkspaceMatchItem,
  MatchingWorkspacePayload,
  MatchingWorkspacePropertySummary,
} from "./typ_matching";

const INACTIVE_CERERE_STATUSES = new Set<string>([
  "Sterse",
  "Convertit",
  "Convertite",
  "Pierdut",
  "Pierdute",
  "Inactiv",
  "Inactive",
  "Arhiva",
  "Arhivate",
]);

const INACTIVE_PROPERTY_STATUSES = new Set<string>([
  "Sterse",
  "Convertit",
  "Convertite",
  "Pierdut",
  "Pierdute",
  "Arhiva",
  "Arhivate",
]);

function scopeToTransactionType(scope: MatchingScope): "Închiriere" | "Vânzare" {
  return scope === "rent" ? "Închiriere" : "Vânzare";
}

function isActiveMatchingCerere(lead: Lead, scope: MatchingScope): boolean {
  if (!isCerereRecord(lead)) return false;
  if (resolveLeadMatchingScope(lead) !== scope) return false;
  if (INACTIVE_CERERE_STATUSES.has(String(lead.status || ""))) return false;
  return true;
}

function isActiveMatchingProperty(lead: Lead, scope: MatchingScope): boolean {
  if (!isPropertyRecord(lead)) return false;
  if (resolveLeadMatchingScope(lead) !== scope) return false;
  if (INACTIVE_PROPERTY_STATUSES.has(String(lead.status || ""))) return false;
  return true;
}

async function hydratePointersIfNeeded(
  tenantId: string,
  records: Lead[]
): Promise<Lead[]> {
  const hydrated: Lead[] = [];
  for (const rec of records) {
    if (rec.id && isUneditedGlobalPointer(rec as unknown as Record<string, any>)) {
      try {
        const full = await CrmTenantStoreService.getById(tenantId, "leads", rec.id);
        if (full) {
          hydrated.push(full as unknown as Lead);
          continue;
        }
      } catch {
        // Fallback to raw record if hydration fails
      }
    }
    hydrated.push(rec);
  }
  return hydrated;
}

/**
 * Loads active Cereri and active Proprietăți for a single tenant & scope ("rent" | "sale"),
 * strictly preventing any cross-scope mixing between Închirieri and Vânzări.
 */
async function loadScopedCrmEntities(
  tenantId: string,
  scope: MatchingScope
): Promise<{ cereri: Lead[]; properties: Lead[] }> {
  const txType = scopeToTransactionType(scope);
  const rawDocs = await CrmTenantStoreService.list(tenantId, "leads", {
    transactionType: txType,
    excludeDeleted: true,
    limit: 600,
  });

  const allLeads = rawDocs as unknown as Lead[];
  const activeCereri = allLeads.filter((l) => isActiveMatchingCerere(l, scope));
  const rawProperties = allLeads.filter((l) => isActiveMatchingProperty(l, scope));
  const activeProperties = await hydratePointersIfNeeded(tenantId, rawProperties);

  return {
    cereri: activeCereri,
    properties: activeProperties,
  };
}

export class MatchingWorkspaceService {
  /**
   * Computes live Matching results for `Matching > Închirieri` (scope="rent")
   * or `Matching > Vânzări` (scope="sale") strictly using the persisted platform
   * Matching configuration and real tenant CRM records.
   */
  public static async getWorkspacePayloadAsync(
    tenantId: string,
    scope: MatchingScope
  ): Promise<MatchingWorkspacePayload> {
    if (!isValidMatchingScope(scope)) {
      throw new ValidationError(`Scope invalid: ${String(scope)}`);
    }

    const [config, entities, decisions] = await Promise.all([
      MatchingConfigRepository.getConfigAsync(scope),
      loadScopedCrmEntities(tenantId, scope),
      MatchingDecisionsRepository.listByScopeAsync(tenantId, scope),
    ]);

    const evaluatedAt = new Date().toISOString();
    const decisionByKey = new Map<string, MatchingDecisionRecord>();
    for (const dec of decisions) {
      decisionByKey.set(`${dec.cerereId}__${dec.propertyId}`, dec);
    }

    const propertySnapshots = entities.properties.map((prop) =>
      extractMatchingSnapshotFromLead(scope, "property", prop)
    );
    const propertySnapshotById = new Map<string, MatchingEntitySnapshot>();
    const propertySummaryById = new Map<string, MatchingWorkspacePropertySummary>();
    for (let i = 0; i < entities.properties.length; i++) {
      const summary = buildPropertySummary(entities.properties[i]);
      propertySnapshotById.set(propertySnapshots[i].id, propertySnapshots[i]);
      propertySummaryById.set(propertySnapshots[i].id, summary);
    }

    const cereriSummaries: MatchingWorkspaceCerereSummary[] = [];
    const matches: MatchingWorkspaceMatchItem[] = [];
    const nearMisses: MatchingNearMissItem[] = [];
    const countsByTab: Record<MatchingWorkflowStatus, number> = {
      Noi: 0,
      Propuse: 0,
      Vizionare: 0,
      Respinse: 0,
    };

    for (const cerereLead of entities.cereri) {
      const cerereSnapshot = extractMatchingSnapshotFromLead(scope, "cerere", cerereLead);
      const filledAttributesCount = countFilledSnapshotAttributes(cerereSnapshot);
      const batch = evaluateMatchingBatch(
        scope,
        config,
        cerereSnapshot,
        propertySnapshots,
        evaluatedAt
      );

      const cerereSummary = buildCerereSummary(cerereLead, {
        filledAttributesCount,
        eligibleCount: batch.eligibleResults.length,
        eliminatedCount: batch.eliminatedResults.length,
        scope,
        matchingSequence: cereriSummaries.length + 1,
      });
      cereriSummaries.push(cerereSummary);

      // Only ELIGIBLE properties appear in the workspace match results (never eliminated ones!)
      for (const evaluation of batch.eligibleResults) {
        const propSummary = propertySummaryById.get(evaluation.propertyId);
        if (!propSummary) continue;

        const matchKey = `${cerereSnapshot.id}__${evaluation.propertyId}`;
        const decision = decisionByKey.get(matchKey);
        const workflowStatus: MatchingWorkflowStatus = decision?.status || "Noi";
        countsByTab[workflowStatus] += 1;

        matches.push({
          matchKey,
          scope,
          cerereId: cerereSnapshot.id,
          propertyId: evaluation.propertyId,
          workflowStatus,
          decisionNote: decision?.note,
          decisionUpdatedAt: decision?.updatedAt,
          cerere: cerereSummary,
          property: propSummary,
          evaluation,
        });
      }

      const cerereNearMisses = collectAdjacentZoneNearMisses({
        scope,
        config,
        cerereSnapshot,
        cerereSummary,
        eliminatedResults: batch.eliminatedResults,
        propertySnapshotById,
        propertySummaryById,
        evaluatedAt,
      });
      nearMisses.push(...cerereNearMisses);
    }

    // Sort all eligible matches globally by the exact deterministic engine comparator
    matches.sort((a, b) => {
      const cmp = compareEligibleEvaluations(a.evaluation, b.evaluation);
      if (cmp !== 0) return cmp;
      return a.cerereId.localeCompare(b.cerereId);
    });

    nearMisses.sort((a, b) => {
      const dA = a.distanceToTargetMeters ?? Number.MAX_SAFE_INTEGER;
      const dB = b.distanceToTargetMeters ?? Number.MAX_SAFE_INTEGER;
      if (dA !== dB) return dA - dB;
      return compareEligibleEvaluations(a.evaluation, b.evaluation);
    });

    cereriSummaries.sort((a, b) => {
      if (b.eligibleCount !== a.eligibleCount) return b.eligibleCount - a.eligibleCount;
      return a.code.localeCompare(b.code);
    });

    const zoneSupplyDemand = buildZoneOpportunityBubbles(
      cereriSummaries,
      Array.from(propertySummaryById.values())
    );

    return {
      scope,
      configVersion: config.version,
      configUpdatedAt: config.updatedAt,
      isDefaultConfig: config.isDefault,
      cereri: cereriSummaries,
      propertiesCount: entities.properties.length,
      matches,
      nearMisses,
      zoneSupplyDemand,
      countsByTab,
      evaluatedAt,
    };
  }

  /**
   * Computes full audit diagnostics (both eligible and eliminated properties with reasons)
   * for a single Cerere within a single scope.
   */
  public static async getDiagnosticsPayloadAsync(
    tenantId: string,
    scope: MatchingScope,
    cerereId: string
  ): Promise<MatchingDiagnosticsPayload> {
    if (!isValidMatchingScope(scope)) {
      throw new ValidationError(`Scope invalid: ${String(scope)}`);
    }

    const [config, entities] = await Promise.all([
      MatchingConfigRepository.getConfigAsync(scope),
      loadScopedCrmEntities(tenantId, scope),
    ]);

    const cerereLead = entities.cereri.find(
      (c) => String(c.id || "") === cerereId || String(c.propertyId || "") === cerereId
    );
    if (!cerereLead) {
      throw new NotFoundError(
        `Cererea "${cerereId}" nu a fost găsită în modulul ${scope === "rent" ? "Închirieri" : "Vânzări"}.`
      );
    }

    const evaluatedAt = new Date().toISOString();
    const cerereSnapshot = extractMatchingSnapshotFromLead(scope, "cerere", cerereLead);
    const propertySnapshots = entities.properties.map((prop) =>
      extractMatchingSnapshotFromLead(scope, "property", prop)
    );
    const propertySummaryById = new Map<string, MatchingWorkspacePropertySummary>();
    for (let i = 0; i < entities.properties.length; i++) {
      propertySummaryById.set(propertySnapshots[i].id, buildPropertySummary(entities.properties[i]));
    }

    const batch = evaluateMatchingBatch(
      scope,
      config,
      cerereSnapshot,
      propertySnapshots,
      evaluatedAt
    );

    const cerereSummary = buildCerereSummary(cerereLead, {
      filledAttributesCount: countFilledSnapshotAttributes(cerereSnapshot),
      eligibleCount: batch.eligibleResults.length,
      eliminatedCount: batch.eliminatedResults.length,
      scope,
    });

    return {
      scope,
      configVersion: config.version,
      cerere: cerereSummary,
      eligible: batch.eligibleResults
        .map((evaluation) => {
          const property = propertySummaryById.get(evaluation.propertyId);
          return property ? { property, evaluation } : null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
      eliminated: batch.eliminatedResults
        .map((evaluation) => {
          const property = propertySummaryById.get(evaluation.propertyId);
          return property ? { property, evaluation } : null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
      totalEvaluated: batch.totalEvaluated,
      evaluatedAt,
    };
  }

  /**
   * Validates ownership & scope of both records before persisting a workflow status transition
   * (Noi -> Propuse / Vizionare / Respinse) in Firestore.
   */
  public static async updateMatchDecisionAsync(params: {
    tenantId: string;
    scope: MatchingScope;
    cerereId: string;
    propertyId: string;
    status: MatchingWorkflowStatus;
    note?: string;
    actorUid: string;
    actorEmail?: string;
  }): Promise<MatchingDecisionRecord> {
    if (!isValidMatchingScope(params.scope)) {
      throw new ValidationError(`Scope invalid: ${String(params.scope)}`);
    }

    const [cerereDoc, propDoc] = await Promise.all([
      CrmTenantStoreService.getById(params.tenantId, "leads", params.cerereId),
      CrmTenantStoreService.getById(params.tenantId, "leads", params.propertyId),
    ]);

    if (!cerereDoc || !isCerereRecord(cerereDoc as unknown as Lead)) {
      throw new NotFoundError("Cererea specificată nu există în agenția curentă.");
    }
    if (!propDoc || !isPropertyRecord(propDoc as unknown as Lead)) {
      throw new NotFoundError("Proprietatea specificată nu există în agenția curentă.");
    }

    const cerereScope = resolveLeadMatchingScope(cerereDoc as unknown as Lead);
    const propScope = resolveLeadMatchingScope(propDoc as unknown as Lead);
    if (cerereScope !== params.scope || propScope !== params.scope) {
      throw new ValidationError(
        "Cererea și proprietatea trebuie să aparțină aceluiași modul (Închirieri sau Vânzări)."
      );
    }

    // Ensure deterministic ID generation & strict tenant write
    buildMatchingDecisionId(params.scope, params.cerereId, params.propertyId);

    return MatchingDecisionsRepository.upsertDecisionAsync(params);
  }
}
