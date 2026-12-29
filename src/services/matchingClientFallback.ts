import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
} from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import { normalizeCrmDocument } from "../core/crm/svc_crm-normalizer";
import {
  hydrateCanonicalLead,
  isUneditedGlobalPointer,
} from "../core/crm/svc_canonical-lead";
import {
  createDefaultMatchingConfigRecord,
  isValidMatchingScope,
} from "../core/matching/cfg_matching-catalog";
import { buildZoneOpportunityBubbles } from "../core/matching/cfg_matching-geo";
import { reconcileStoredMatchingConfig } from "../core/matching/svc_matching-config-validator";
import {
  collectAdjacentZoneNearMisses,
  compareEligibleEvaluations,
  evaluateMatchingBatch,
} from "../core/matching/svc_matching-engine";
import {
  buildCerereSummary,
  buildPropertySummary,
  computeMatchingItemActivityMs,
  countFilledSnapshotAttributes,
  extractMatchingSnapshotFromLead,
  resolveLeadMatchingScope,
} from "../core/matching/svc_matching-extractor";
import {
  MATCHING_WORKFLOW_STATUSES,
  type MatchingDecisionRecord,
  type MatchingDiagnosticsPayload,
  type MatchingEntitySnapshot,
  type MatchingNearMissItem,
  type MatchingNewMatchMeta,
  type MatchingScope,
  type MatchingScopeConfigRecord,
  type MatchingWorkflowStatus,
  type MatchingWorkspaceCerereSummary,
  type MatchingWorkspaceMatchItem,
  type MatchingWorkspacePayload,
  type MatchingWorkspacePropertySummary,
} from "../core/matching/typ_matching";
import {
  isCerereRecord,
  isPropertyRecord,
  type Lead,
} from "./leadsService";

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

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

function isValidWorkflowStatus(val: unknown): val is MatchingWorkflowStatus {
  return (
    typeof val === "string" &&
    (MATCHING_WORKFLOW_STATUSES as readonly string[]).includes(val)
  );
}

function isActiveMatchingCerere(lead: Lead, scope: MatchingScope): boolean {
  if (!isCerereRecord(lead)) return false;
  if (lead.deletedAt) return false;
  if (resolveLeadMatchingScope(lead) !== scope) return false;
  if (INACTIVE_CERERE_STATUSES.has(String(lead.status || ""))) return false;
  return true;
}

function isActiveMatchingProperty(lead: Lead, scope: MatchingScope): boolean {
  if (!isPropertyRecord(lead)) return false;
  if (lead.deletedAt) return false;
  if (resolveLeadMatchingScope(lead) !== scope) return false;
  if (INACTIVE_PROPERTY_STATUSES.has(String(lead.status || ""))) return false;
  return true;
}

async function buildClientMatchingDecisionId(
  scope: MatchingScope,
  cerereId: string,
  propertyId: string
): Promise<string> {
  const safeCerere = String(cerereId || "").trim();
  const safeProperty = String(propertyId || "").trim();
  if (!SAFE_ID_REGEX.test(safeCerere) || !SAFE_ID_REGEX.test(safeProperty)) {
    throw new Error("cerereId și propertyId trebuie să fie valide.");
  }
  const direct = `${scope}_${safeCerere}_${safeProperty}`;
  if (direct.length <= 120 && SAFE_ID_REGEX.test(direct)) {
    return direct;
  }
  const data = new TextEncoder().encode(`${scope}::${safeCerere}::${safeProperty}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 40);
  return `${scope}_md_${hex}`;
}

export async function readMatchingConfigFromClientFirestore(
  scope: MatchingScope
): Promise<MatchingScopeConfigRecord> {
  if (!auth.currentUser) {
    return createDefaultMatchingConfigRecord(scope);
  }
  try {
    const snap = await getDoc(doc(db, "matching_configs", scope));
    if (snap.exists()) {
      const data = snap.data() as Partial<MatchingScopeConfigRecord>;
      if (Array.isArray(data?.attributes)) {
        return reconcileStoredMatchingConfig(scope, data);
      }
    }
  } catch {
    // Fall back to default catalog config
  }
  return createDefaultMatchingConfigRecord(scope);
}

export async function readTenantMatchingDecisionsFromClientFirestore(
  tenantId: string,
  scope: MatchingScope
): Promise<MatchingDecisionRecord[]> {
  const cleanTenant = String(tenantId || "").trim();
  if (!auth.currentUser || !cleanTenant) return [];
  try {
    const snap = await getDocs(
      query(collection(db, "tenants", cleanTenant, "matching_decisions"), limit(300))
    );
    const items: MatchingDecisionRecord[] = [];
    for (const d of snap.docs) {
      const raw = { id: d.id, ...(d.data() as Record<string, unknown>) } as unknown as MatchingDecisionRecord;
      if (
        raw &&
        raw.tenantId === cleanTenant &&
        raw.scope === scope &&
        isValidWorkflowStatus(raw.status)
      ) {
        items.push(raw);
      }
    }
    return items;
  } catch {
    return [];
  }
}

async function readNormalizedTenantLeads(tenantId: string): Promise<Lead[]> {
  const snap = await getDocs(
    query(collection(db, "tenants", tenantId, "leads"), limit(600))
  );
  return snap.docs.map(
    (d) =>
      normalizeCrmDocument(
        { id: d.id, ...(d.data() as Record<string, any>) },
        "leads"
      ) as unknown as Lead
  );
}

async function hydrateClientGlobalPointers(records: Lead[]): Promise<Lead[]> {
  const pointers = records.filter((rec) =>
    isUneditedGlobalPointer(rec as unknown as Record<string, any>)
  );
  if (pointers.length === 0) return records;

  const globalIds = Array.from(
    new Set(
      pointers
        .map((rec) => String((rec as any).sourceGlobalId || (rec as any).sharedLeadId || "").trim())
        .filter((id) => Boolean(id && SAFE_ID_REGEX.test(id)))
    )
  );

  const globalById = new Map<string, Record<string, any>>();
  const chunkSize = 15;
  for (let i = 0; i < globalIds.length; i += chunkSize) {
    const chunk = globalIds.slice(i, i + chunkSize);
    const results = await Promise.all(
      chunk.map((gid) =>
        getDoc(doc(db, "platform_shared_leads", gid))
          .then((snap) => (snap.exists() ? { id: snap.id, ...(snap.data() as Record<string, any>) } : null))
          .catch(() => null)
      )
    );
    for (const docData of results) {
      if (docData && docData.id) {
        globalById.set(docData.id, docData);
      }
    }
  }

  return records.map((rec) => {
    if (!isUneditedGlobalPointer(rec as unknown as Record<string, any>)) return rec;
    const gid = String((rec as any).sourceGlobalId || (rec as any).sharedLeadId || "").trim();
    const globalBase = gid ? globalById.get(gid) : undefined;
    return globalBase ? (hydrateCanonicalLead(rec as any, globalBase) as Lead) : rec;
  });
}

/**
 * Pure deterministic Matching workspace evaluator mirroring `MatchingWorkspaceService.getWorkspacePayloadAsync`.
 * Reusable by both the Matching pages fallback and the Agent Dashboard client hydration.
 */
export function evaluateMatchingWorkspaceFromLeads(params: {
  scope: MatchingScope;
  config: MatchingScopeConfigRecord;
  allLeads: Lead[];
  decisions: MatchingDecisionRecord[];
}): MatchingWorkspacePayload {
  const { scope, config, allLeads, decisions } = params;
  const activeCereri = allLeads.filter((l) => isActiveMatchingCerere(l, scope));
  const activeProperties = allLeads.filter((l) => isActiveMatchingProperty(l, scope));

  const evaluatedAt = new Date().toISOString();
  const decisionByKey = new Map<string, MatchingDecisionRecord>();
  for (const dec of decisions) {
    decisionByKey.set(`${dec.cerereId}__${dec.propertyId}`, dec);
  }

  const propertySnapshots = activeProperties.map((prop) =>
    extractMatchingSnapshotFromLead(scope, "property", prop)
  );
  const propertySnapshotById = new Map<string, MatchingEntitySnapshot>();
  const propertySummaryById = new Map<string, MatchingWorkspacePropertySummary>();
  for (let i = 0; i < activeProperties.length; i++) {
    propertySnapshotById.set(propertySnapshots[i].id, propertySnapshots[i]);
    propertySummaryById.set(propertySnapshots[i].id, buildPropertySummary(activeProperties[i]));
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

  for (const cerereLead of activeCereri) {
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
    propertiesCount: activeProperties.length,
    matches,
    nearMisses,
    zoneSupplyDemand,
    countsByTab,
    evaluatedAt,
  };
}

/**
 * Authenticated Client Firestore SDK fallback for Matching Workspace.
 * Triggered ONLY when the backend user-scoped Firestore REST API returns 403
 * (e.g. AI Studio dev environment with `USE_GCP_METADATA_AUTH=false`).
 * Never affects Cloud Run production (`app.highline.ro`) or cross-tenant isolation.
 */
export async function fetchMatchingWorkspaceFromClientFirestore(
  tenantId: string,
  scope: MatchingScope
): Promise<MatchingWorkspacePayload> {
  const cleanTenant = String(tenantId || "").trim();
  if (!auth.currentUser || !cleanTenant || !isValidMatchingScope(scope)) {
    throw new Error("Autentificare necesară pentru încărcarea potrivirilor Matching.");
  }

  const [config, rawLeads, decisions] = await Promise.all([
    readMatchingConfigFromClientFirestore(scope),
    readNormalizedTenantLeads(cleanTenant),
    readTenantMatchingDecisionsFromClientFirestore(cleanTenant, scope),
  ]);

  const scopedProps = rawLeads.filter((l) => isActiveMatchingProperty(l, scope));
  const hydratedProps = await hydrateClientGlobalPointers(scopedProps);
  const hydratedById = new Map<string, Lead>();
  for (const p of hydratedProps) {
    if (p.id) hydratedById.set(p.id, p);
  }
  const mergedLeads = rawLeads.map((l) => (l.id && hydratedById.has(l.id) ? hydratedById.get(l.id)! : l));

  return evaluateMatchingWorkspaceFromLeads({
    scope,
    config,
    allLeads: mergedLeads,
    decisions,
  });
}

export async function fetchMatchingCountsFromClientFirestore(
  tenantId: string,
  allowedScopes: { rent: boolean; sale: boolean }
): Promise<{
  rent: number;
  sale: number;
  total: number;
  rentNewMatchKeys: string[];
  saleNewMatchKeys: string[];
  rentNewMatches: MatchingNewMatchMeta[];
  saleNewMatches: MatchingNewMatchMeta[];
  loaded: boolean;
}> {
  const cleanTenant = String(tenantId || "").trim();
  if (!auth.currentUser || !cleanTenant) {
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

  const [rawLeads, rentConfig, saleConfig, rentDecisions, saleDecisions] = await Promise.all([
    readNormalizedTenantLeads(cleanTenant),
    allowedScopes.rent ? readMatchingConfigFromClientFirestore("rent") : Promise.resolve(null),
    allowedScopes.sale ? readMatchingConfigFromClientFirestore("sale") : Promise.resolve(null),
    allowedScopes.rent
      ? readTenantMatchingDecisionsFromClientFirestore(cleanTenant, "rent")
      : Promise.resolve([]),
    allowedScopes.sale
      ? readTenantMatchingDecisionsFromClientFirestore(cleanTenant, "sale")
      : Promise.resolve([]),
  ]);

  const activeProps = rawLeads.filter(
    (l) =>
      (allowedScopes.rent && isActiveMatchingProperty(l, "rent")) ||
      (allowedScopes.sale && isActiveMatchingProperty(l, "sale"))
  );
  const hydratedProps = await hydrateClientGlobalPointers(activeProps);
  const hydratedById = new Map<string, Lead>();
  for (const p of hydratedProps) {
    if (p.id) hydratedById.set(p.id, p);
  }
  const mergedLeads = rawLeads.map((l) => (l.id && hydratedById.has(l.id) ? hydratedById.get(l.id)! : l));

  const rentPayload =
    allowedScopes.rent && rentConfig
      ? evaluateMatchingWorkspaceFromLeads({
          scope: "rent",
          config: rentConfig,
          allLeads: mergedLeads,
          decisions: rentDecisions,
        })
      : null;

  const salePayload =
    allowedScopes.sale && saleConfig
      ? evaluateMatchingWorkspaceFromLeads({
          scope: "sale",
          config: saleConfig,
          allLeads: mergedLeads,
          decisions: saleDecisions,
        })
      : null;

  const rentNewMatches: MatchingNewMatchMeta[] = rentPayload
    ? rentPayload.matches
        .filter((m) => m.workflowStatus === "Noi")
        .map((m) => ({
          matchKey: m.matchKey,
          activityAtMs: computeMatchingItemActivityMs(m),
        }))
    : [];
  const saleNewMatches: MatchingNewMatchMeta[] = salePayload
    ? salePayload.matches
        .filter((m) => m.workflowStatus === "Noi")
        .map((m) => ({
          matchKey: m.matchKey,
          activityAtMs: computeMatchingItemActivityMs(m),
        }))
    : [];
  const rentNewMatchKeys = rentNewMatches.map((m) => m.matchKey);
  const saleNewMatchKeys = saleNewMatches.map((m) => m.matchKey);
  const rent = rentPayload ? rentPayload.matches.length : 0;
  const sale = salePayload ? salePayload.matches.length : 0;

  return {
    rent,
    sale,
    total: rent + sale,
    rentNewMatchKeys,
    saleNewMatchKeys,
    rentNewMatches,
    saleNewMatches,
    loaded: true,
  };
}

export async function fetchMatchingDiagnosticsFromClientFirestore(
  tenantId: string,
  scope: MatchingScope,
  cerereId: string
): Promise<MatchingDiagnosticsPayload> {
  const cleanTenant = String(tenantId || "").trim();
  if (!auth.currentUser || !cleanTenant || !isValidMatchingScope(scope)) {
    throw new Error("Autentificare necesară pentru diagnosticul de evaluare.");
  }

  const [config, rawLeads] = await Promise.all([
    readMatchingConfigFromClientFirestore(scope),
    readNormalizedTenantLeads(cleanTenant),
  ]);

  const activeCereri = rawLeads.filter((l) => isActiveMatchingCerere(l, scope));
  const cerereLead = activeCereri.find(
    (c) => String(c.id || "") === cerereId || String(c.propertyId || "") === cerereId
  );
  if (!cerereLead) {
    throw new Error(
      `Cererea "${cerereId}" nu a fost găsită în modulul ${scope === "rent" ? "Închirieri" : "Vânzări"}.`
    );
  }

  const activeProperties = await hydrateClientGlobalPointers(
    rawLeads.filter((l) => isActiveMatchingProperty(l, scope))
  );

  const evaluatedAt = new Date().toISOString();
  const cerereSnapshot = extractMatchingSnapshotFromLead(scope, "cerere", cerereLead);
  const propertySnapshots = activeProperties.map((prop) =>
    extractMatchingSnapshotFromLead(scope, "property", prop)
  );
  const propertySummaryById = new Map<string, MatchingWorkspacePropertySummary>();
  for (let i = 0; i < activeProperties.length; i++) {
    propertySummaryById.set(propertySnapshots[i].id, buildPropertySummary(activeProperties[i]));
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

export async function updateMatchingDecisionFromClientFirestore(
  tenantId: string,
  scope: MatchingScope,
  input: {
    cerereId: string;
    propertyId: string;
    status: MatchingWorkflowStatus;
    note?: string;
  }
): Promise<MatchingDecisionRecord> {
  const currentUser = auth.currentUser;
  const cleanTenant = String(tenantId || "").trim();
  if (!currentUser || !cleanTenant || !isValidMatchingScope(scope)) {
    throw new Error("Autentificare necesară pentru salvarea statusului de Matching.");
  }
  if (!isValidWorkflowStatus(input.status)) {
    throw new Error("Status invalid. Valori permise: Noi, Propuse, Vizionare, Respinse.");
  }

  const safeCerereId = String(input.cerereId || "").trim();
  const safePropertyId = String(input.propertyId || "").trim();
  const decisionId = await buildClientMatchingDecisionId(scope, safeCerereId, safePropertyId);

  const [cerereSnap, propSnap, existingSnap] = await Promise.all([
    getDoc(doc(db, "tenants", cleanTenant, "leads", safeCerereId)),
    getDoc(doc(db, "tenants", cleanTenant, "leads", safePropertyId)),
    getDoc(doc(db, "tenants", cleanTenant, "matching_decisions", decisionId)).catch(() => null),
  ]);

  if (!cerereSnap.exists()) {
    throw new Error("Cererea specificată nu există în agenția curentă.");
  }
  if (!propSnap.exists()) {
    throw new Error("Proprietatea specificată nu există în agenția curentă.");
  }

  const cerereLead = normalizeCrmDocument(
    { id: cerereSnap.id, ...(cerereSnap.data() as Record<string, any>) },
    "leads"
  ) as unknown as Lead;
  const propLead = normalizeCrmDocument(
    { id: propSnap.id, ...(propSnap.data() as Record<string, any>) },
    "leads"
  ) as unknown as Lead;

  if (!isCerereRecord(cerereLead) || !isPropertyRecord(propLead)) {
    throw new Error("Înregistrările selectate nu sunt valide pentru Matching.");
  }
  if (
    resolveLeadMatchingScope(cerereLead) !== scope ||
    resolveLeadMatchingScope(propLead) !== scope
  ) {
    throw new Error(
      "Cererea și proprietatea trebuie să aparțină aceluiași modul (Închirieri sau Vânzări)."
    );
  }

  const existing = existingSnap?.exists()
    ? (existingSnap.data() as Partial<MatchingDecisionRecord>)
    : null;
  const now = new Date().toISOString();
  const cleanNote =
    typeof input.note === "string"
      ? input.note.trim().slice(0, 500)
      : typeof existing?.note === "string"
        ? existing.note.trim().slice(0, 500)
        : "";

  const record: MatchingDecisionRecord = {
    id: decisionId,
    tenantId: cleanTenant,
    scope,
    cerereId: safeCerereId,
    propertyId: safePropertyId,
    status: input.status,
    ...(cleanNote ? { note: cleanNote } : {}),
    updatedByUid: currentUser.uid.slice(0, 128),
    updatedByEmail: String(currentUser.email || "").trim().slice(0, 200),
    createdAt:
      typeof existing?.createdAt === "string" && existing.createdAt.length >= 10
        ? existing.createdAt
        : now,
    updatedAt: now,
  };

  await setDoc(doc(db, "tenants", cleanTenant, "matching_decisions", decisionId), record);
  return record;
}
