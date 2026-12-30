/**
 * Canonical types for the CRM Matching Engine & Super Admin Configuration Builder.
 *
 * Architectural guarantees:
 * - Strict separation between "rent" (Închirieri) and "sale" (Vânzări).
 * - Four sequential evaluation rounds (1 -> 2 -> 3 -> 4).
 * - Stable attribute, section, and category identifiers.
 * - Full auditability of every attribute evaluation and round score.
 */

export type MatchingScope = "rent" | "sale";

export type MatchingRound = 1 | 2 | 3 | 4;

export const MATCHING_SCOPES: readonly MatchingScope[] = ["rent", "sale"] as const;

export const MATCHING_ROUNDS: readonly MatchingRound[] = [1, 2, 3, 4] as const;

export const MATCHING_CONFIG_SCHEMA_VERSION = 1;

export type MatchingValueType =
  | "numeric"
  | "numeric_range"
  | "single_select"
  | "multi_select"
  | "boolean"
  | "text"
  | "tenant_profile"
  | "tenant_pets"
  | "tenant_smokers"
  | "sale_acquisition";

export type MatchingComparisonOperator =
  | "eq"
  | "eq_norm"
  | "lte"
  | "gte"
  | "range"
  | "or_intersect"
  | "boolean_eq"
  | "tenant_profile_compat"
  | "tenant_pets_compat"
  | "tenant_smokers_compat"
  | "sale_acquisition_compat";

export interface MatchingCategoryDefinition {
  id: string;
  scope: MatchingScope;
  label: string;
  order: number;
}

export interface MatchingSectionDefinition {
  id: string;
  scope: MatchingScope;
  categoryId: string;
  label: string;
  order: number;
}

export interface MatchingAttributeDefinition {
  /** Globally unique stable attribute identifier (e.g. "rent_attr_pret_maxim"). */
  id: string;
  scope: MatchingScope;
  categoryId: string;
  sectionId: string;
  label: string;
  valueType: MatchingValueType;
  operator: MatchingComparisonOperator;
  /** Source field descriptor on the canonical Cerere criteria state. */
  cerereSourceField: string;
  /** Source field descriptor on the canonical Property criteria state. */
  propertySourceField: string;
  defaultRound: MatchingRound;
  defaultIsEliminatory: boolean;
  defaultOrder: number;
}

export interface MatchingScopeCatalog {
  scope: MatchingScope;
  label: string;
  transactionType: "Închiriere" | "Vânzare";
  categories: readonly MatchingCategoryDefinition[];
  sections: readonly MatchingSectionDefinition[];
  attributes: readonly MatchingAttributeDefinition[];
}

/**
 * Editable rule assigned to a single attribute inside a saved Matching config.
 */
export interface MatchingAttributeRule {
  attributeId: string;
  sectionId: string;
  round: MatchingRound;
  isEliminatory: boolean;
  order: number;
}

/**
 * Persisted configuration document stored in Firestore `matching_configs/{scope}`.
 */
export interface MatchingScopeConfigRecord {
  id: string;
  scope: MatchingScope;
  schemaVersion: number;
  version: number;
  isDefault: boolean;
  attributes: MatchingAttributeRule[];
  updatedBy: string;
  updatedAt: string;
}

export interface MatchingConfigPayloadInput {
  attributes: Array<{
    attributeId: string;
    sectionId?: string;
    round: number;
    isEliminatory: boolean;
    order?: number;
  }>;
}

export interface MatchingConfigValidationError {
  code:
    | "INVALID_PAYLOAD"
    | "INVALID_SCOPE"
    | "UNKNOWN_ATTRIBUTE"
    | "DUPLICATE_ATTRIBUTE"
    | "MISSING_ATTRIBUTE"
    | "INVALID_SECTION"
    | "INVALID_ROUND"
    | "INVALID_ELIMINATORY_FLAG"
    | "INVALID_ORDER";
  attributeId?: string;
  message: string;
}

export interface MatchingConfigValidationResult {
  valid: boolean;
  rules: MatchingAttributeRule[];
  errors: MatchingConfigValidationError[];
}

/* ============================================================================
 * EVALUATION RESULT CONTRACTS (Consumed by Phase 6 Matching Engine)
 * ============================================================================ */

export type MatchingAttributeOutcome = "matched" | "mismatched" | "skipped";

export interface MatchingAttributeEvaluation {
  attributeId: string;
  attributeLabel: string;
  categoryId: string;
  sectionId: string;
  round: MatchingRound;
  isEliminatory: boolean;
  cerereValue: unknown;
  propertyValue: unknown;
  outcome: MatchingAttributeOutcome;
  mismatchReason?: string;
}

export interface MatchingRoundEvaluation {
  round: MatchingRound;
  executed: boolean;
  filledCount: number;
  matchedCount: number;
  mismatchedCount: number;
  eliminatoryMismatchesCount: number;
  /** Percentage 0..100 when filledCount > 0, or null (N/A) when filledCount === 0. */
  score: number | null;
  passed: boolean;
  eliminatedInThisRound: boolean;
  eliminationReason?: string;
  attributeDetails: MatchingAttributeEvaluation[];
}

export interface MatchingPropertyEvaluation {
  scope: MatchingScope;
  cerereId: string;
  propertyId: string;
  eligible: boolean;
  eliminatedInRound: MatchingRound | null;
  eliminationReason: string | null;
  rounds: Record<MatchingRound, MatchingRoundEvaluation>;
  totalFilledAttributes: number;
  totalMatchedAttributes: number;
  totalMismatchedAttributes: number;
  /**
   * Percentage 0..100 when eligible and totalFilledAttributes > 0,
   * or null if eliminated or when the cerere has zero filled matching attributes.
   */
  overallScore: number | null;
  attributeDetails: MatchingAttributeEvaluation[];
  evaluatedAt: string;
}

export interface MatchingEvaluationBatchResult {
  scope: MatchingScope;
  cerereId: string;
  configVersion: number;
  eligibleResults: MatchingPropertyEvaluation[];
  eliminatedResults: MatchingPropertyEvaluation[];
  totalEvaluated: number;
}

/* ============================================================================
 * PHASE 6 WORKFLOW & CRM INTEGRATION CONTRACTS
 * ============================================================================ */

export type MatchingWorkflowStatus = "Noi" | "Propuse" | "Vizionare" | "Respinse";

export const MATCHING_WORKFLOW_STATUSES: readonly MatchingWorkflowStatus[] = [
  "Noi",
  "Propuse",
  "Vizionare",
  "Respinse",
] as const;

export interface MatchingNumericRangeValue {
  min: number | null;
  max: number | null;
}

export interface MatchingTenantProfilePropertyValue {
  accepted: string[];
  excluded: string[];
}

export interface MatchingEntitySnapshot {
  id: string;
  scope: MatchingScope;
  /** Canonical extracted values keyed strictly by stable attributeId. */
  values: Record<string, unknown>;
}

/**
 * Persisted workflow decision for a (cerereId, propertyId) pair in a tenant.
 * Stored in Firestore at `/tenants/{tenantId}/matching_decisions/{id}`.
 */
export interface MatchingDecisionRecord {
  id: string;
  tenantId: string;
  scope: MatchingScope;
  cerereId: string;
  propertyId: string;
  status: MatchingWorkflowStatus;
  note?: string;
  updatedByUid: string;
  updatedByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface MatchingWorkspaceCerereSummary {
  id: string;
  code: string;
  /** Matching entity ID using RM<n> (rent) / SM<n> (sale) pattern. */
  matchingCode?: string;
  title: string;
  contactId?: string;
  clientName: string;
  clientPhone: string;
  agentId?: string;
  agentName?: string;
  city?: string;
  zone: string;
  zoneList?: string[];
  price: string;
  priceMin?: string;
  priceMax?: string;
  priceRange?: string;
  rooms: string;
  status: string;
  filledAttributesCount: number;
  eligibleCount: number;
  eliminatedCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface MatchingWorkspacePropertySummary {
  id: string;
  code: string;
  title: string;
  contactId?: string;
  ownerName?: string;
  ownerPhone?: string;
  agentId?: string;
  agentName?: string;
  city?: string;
  sector?: string;
  zone: string;
  zoneList?: string[];
  latitude?: number | null;
  longitude?: number | null;
  approxLatitude?: number | null;
  approxLongitude?: number | null;
  approxRadius?: number | null;
  locationPublishMode?: "none" | "approximate" | "exact";
  strada?: string;
  numar?: string;
  bloc?: string;
  price: string;
  rooms: string;
  usefulArea: string;
  floor: string;
  status: string;
  coverThumbUrl: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface MatchingNewMatchMeta {
  matchKey: string;
  /** Epoch ms of the latest underlying cerere/property/decision activity that formed this match. */
  activityAtMs: number;
}

export interface MatchingWorkspaceMatchItem {
  matchKey: string;
  scope: MatchingScope;
  cerereId: string;
  propertyId: string;
  workflowStatus: MatchingWorkflowStatus;
  decisionNote?: string;
  decisionUpdatedAt?: string;
  cerere: MatchingWorkspaceCerereSummary;
  property: MatchingWorkspacePropertySummary;
  evaluation: MatchingPropertyEvaluation;
}

export type MatchingNearMissReason = "zone" | "budget" | "zone_and_budget";

export interface MatchingNearMissItem {
  matchKey: string;
  scope: MatchingScope;
  cerereId: string;
  propertyId: string;
  cerere: MatchingWorkspaceCerereSummary;
  property: MatchingWorkspacePropertySummary;
  evaluation: MatchingPropertyEvaluation;
  distanceToTargetMeters?: number | null;
  nearMissReason?: MatchingNearMissReason;
  budgetDeltaEur?: number | null;
  budgetDeltaPercent?: number | null;
}

export interface MatchingZoneOpportunityItem {
  zoneKey: string;
  zoneLabel: string;
  lat: number;
  lng: number;
  cereriCount: number;
  propertiesCount: number;
  gapScore: number;
  cerereIds: string[];
  propertyIds: string[];
}

export interface MatchingWorkspacePayload {
  scope: MatchingScope;
  configVersion: number;
  configUpdatedAt: string;
  isDefaultConfig: boolean;
  cereri: MatchingWorkspaceCerereSummary[];
  propertiesCount: number;
  matches: MatchingWorkspaceMatchItem[];
  nearMisses?: MatchingNearMissItem[];
  zoneSupplyDemand?: MatchingZoneOpportunityItem[];
  countsByTab: Record<MatchingWorkflowStatus, number>;
  evaluatedAt: string;
}

export interface MatchingDiagnosticsPayload {
  scope: MatchingScope;
  configVersion: number;
  cerere: MatchingWorkspaceCerereSummary;
  eligible: Array<{
    property: MatchingWorkspacePropertySummary;
    evaluation: MatchingPropertyEvaluation;
  }>;
  eliminated: Array<{
    property: MatchingWorkspacePropertySummary;
    evaluation: MatchingPropertyEvaluation;
  }>;
  totalEvaluated: number;
  evaluatedAt: string;
}
