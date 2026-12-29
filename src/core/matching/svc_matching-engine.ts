import { getMatchingAttributeMap, getMatchingCatalog, getMatchingSectionMap } from "./cfg_matching-catalog";
import { computeDistanceToCerereTargetsMeters } from "./cfg_matching-geo";
import { isMatchingValueFilled, normalizeMatchingToken } from "./svc_matching-extractor";
import {
  formatAvailabilityDisplayDate,
  parseAvailabilityIsoDate,
} from "../../utils/availabilityDateUtils";
import {
  MATCHING_ROUNDS,
  type MatchingAttributeDefinition,
  type MatchingAttributeEvaluation,
  type MatchingAttributeRule,
  type MatchingEntitySnapshot,
  type MatchingEvaluationBatchResult,
  type MatchingNearMissItem,
  type MatchingNumericRangeValue,
  type MatchingPropertyEvaluation,
  type MatchingRound,
  type MatchingRoundEvaluation,
  type MatchingScope,
  type MatchingScopeConfigRecord,
  type MatchingTenantProfilePropertyValue,
  type MatchingWorkspaceCerereSummary,
  type MatchingWorkspacePropertySummary,
} from "./typ_matching";

function roundPercentage(matched: number, filled: number): number | null {
  if (filled <= 0) return null;
  return Number(((matched / filled) * 100).toFixed(2));
}

function isNumericRangeObject(val: unknown): val is MatchingNumericRangeValue {
  return (
    Boolean(val) &&
    typeof val === "object" &&
    !Array.isArray(val) &&
    ("min" in (val as Record<string, unknown>) || "max" in (val as Record<string, unknown>))
  );
}

function isTenantProfilePropertyObject(val: unknown): val is MatchingTenantProfilePropertyValue {
  return (
    Boolean(val) &&
    typeof val === "object" &&
    !Array.isArray(val) &&
    Array.isArray((val as Record<string, unknown>).accepted) &&
    Array.isArray((val as Record<string, unknown>).excluded)
  );
}

function toNormalizedSet(raw: unknown): Set<string> {
  const set = new Set<string>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const norm = normalizeMatchingToken(item);
      if (norm) set.add(norm);
    }
  } else if (typeof raw === "string") {
    for (const part of raw.split(/[,;]+/)) {
      const norm = normalizeMatchingToken(part);
      if (norm) set.add(norm);
    }
  }
  return set;
}

interface CompareOutcome {
  matched: boolean;
  mismatchReason?: string;
}

function compareAttributeValues(
  def: MatchingAttributeDefinition,
  cerereValue: unknown,
  propertyValue: unknown
): CompareOutcome {
  switch (def.operator) {
    case "boolean_eq": {
      if (typeof cerereValue !== "boolean" || typeof propertyValue !== "boolean") {
        return { matched: false, mismatchReason: "Valoare booleană incompatibilă" };
      }
      if (cerereValue === propertyValue) return { matched: true };
      return {
        matched: false,
        mismatchReason: `Cerere: ${cerereValue ? "Da" : "Nu"}, Proprietate: ${propertyValue ? "Da" : "Nu"}`,
      };
    }

    case "lte": {
      if (typeof propertyValue !== "number" || !Number.isFinite(propertyValue)) {
        return { matched: false, mismatchReason: "Valoare numerică lipsă în proprietate" };
      }
      if (isNumericRangeObject(cerereValue)) {
        const minOk = cerereValue.min === null || propertyValue >= cerereValue.min;
        const maxOk = cerereValue.max === null || propertyValue <= cerereValue.max;
        if (minOk && maxOk) return { matched: true };
        return {
          matched: false,
          mismatchReason: `Valoarea proprietății (${propertyValue}) este în afara intervalului cerut`,
        };
      }
      if (typeof cerereValue !== "number" || !Number.isFinite(cerereValue)) {
        return { matched: false, mismatchReason: "Valoare numerică invalidă în cerere" };
      }
      if (propertyValue <= cerereValue) return { matched: true };
      return {
        matched: false,
        mismatchReason: `Valoarea proprietății (${propertyValue}) depășește maximul cerut (${cerereValue})`,
      };
    }

    case "gte": {
      if (
        typeof cerereValue !== "number" ||
        !Number.isFinite(cerereValue) ||
        typeof propertyValue !== "number" ||
        !Number.isFinite(propertyValue)
      ) {
        return { matched: false, mismatchReason: "Valoare numerică incompatibilă" };
      }
      if (propertyValue >= cerereValue) return { matched: true };
      return {
        matched: false,
        mismatchReason: `Valoarea proprietății (${propertyValue}) este sub minimul cerut (${cerereValue})`,
      };
    }

    case "range": {
      if (typeof propertyValue !== "number" || !Number.isFinite(propertyValue)) {
        return { matched: false, mismatchReason: "Valoare numerică lipsă în proprietate" };
      }
      if (isNumericRangeObject(cerereValue)) {
        const minOk = cerereValue.min === null || propertyValue >= cerereValue.min;
        const maxOk = cerereValue.max === null || propertyValue <= cerereValue.max;
        if (minOk && maxOk) return { matched: true };
        const minLabel = cerereValue.min !== null ? String(cerereValue.min) : "—";
        const maxLabel = cerereValue.max !== null ? String(cerereValue.max) : "—";
        return {
          matched: false,
          mismatchReason: `Proprietate (${propertyValue}) în afara intervalului (${minLabel} – ${maxLabel})`,
        };
      }
      if (typeof cerereValue === "number" && Number.isFinite(cerereValue)) {
        return propertyValue >= cerereValue
          ? { matched: true }
          : {
              matched: false,
              mismatchReason: `Proprietate (${propertyValue}) sub valoarea cerută (${cerereValue})`,
            };
      }
      return { matched: false, mismatchReason: "Interval invalid în cerere" };
    }

    case "or_intersect": {
      const reqSet = toNormalizedSet(cerereValue);
      const propSet = toNormalizedSet(propertyValue);
      if (reqSet.size === 0 || propSet.size === 0) {
        return { matched: false, mismatchReason: "Valoare lipsă în proprietate" };
      }
      for (const token of reqSet) {
        if (propSet.has(token)) {
          return { matched: true };
        }
      }
      return {
        matched: false,
        mismatchReason: "Nicio valoare comună între cerere și proprietate",
      };
    }

    case "eq":
    case "eq_norm": {
      const reqIso = parseAvailabilityIsoDate(cerereValue);
      const propIso = parseAvailabilityIsoDate(propertyValue);
      if (reqIso && propIso) {
        if (reqIso === propIso) return { matched: true };
        return {
          matched: false,
          mismatchReason: `Cerere: „${formatAvailabilityDisplayDate(reqIso)}”, Proprietate: „${formatAvailabilityDisplayDate(propIso)}”`,
        };
      }
      const normReq = normalizeMatchingToken(cerereValue);
      const normProp = normalizeMatchingToken(propertyValue);
      if (!normReq || !normProp) {
        return { matched: false, mismatchReason: "Valoare lipsă în proprietate" };
      }
      if (normReq === normProp) return { matched: true };
      const reqDisplay = reqIso ? formatAvailabilityDisplayDate(reqIso) : String(cerereValue);
      const propDisplay = propIso ? formatAvailabilityDisplayDate(propIso) : String(propertyValue);
      return {
        matched: false,
        mismatchReason: `Cerere: „${reqDisplay}”, Proprietate: „${propDisplay}”`,
      };
    }

    case "tenant_profile_compat": {
      const reqSet = toNormalizedSet(cerereValue);
      if (reqSet.size === 0) {
        return { matched: false, mismatchReason: "Profil chiriaș lipsă" };
      }
      const propObj: MatchingTenantProfilePropertyValue = isTenantProfilePropertyObject(propertyValue)
        ? propertyValue
        : { accepted: Array.from(toNormalizedSet(propertyValue)), excluded: [] };
      const acceptedSet = toNormalizedSet(propObj.accepted);
      const excludedSet = toNormalizedSet(propObj.excluded);

      if (acceptedSet.size === 0 && excludedSet.size === 0) {
        return { matched: false, mismatchReason: "Profilul acceptat lipsește din proprietate" };
      }
      for (const token of reqSet) {
        if (excludedSet.has(token)) {
          return { matched: false, mismatchReason: "Categoria chiriașului este exclusă de proprietar" };
        }
      }
      if (acceptedSet.size === 0 || acceptedSet.has("orice") || reqSet.has("orice")) {
        return { matched: true };
      }
      for (const token of reqSet) {
        if (acceptedSet.has(token)) return { matched: true };
      }
      return {
        matched: false,
        mismatchReason: "Categoria chiriașului nu se regăsește în categoriile acceptate",
      };
    }

    case "tenant_pets_compat": {
      const normReq = normalizeMatchingToken(cerereValue);
      const normProp = normalizeMatchingToken(propertyValue);
      if (!normProp) {
        return { matched: false, mismatchReason: "Politica privind animalele lipsește din proprietate" };
      }
      const tenantHasNoPets = normReq === "fara" || normReq === "nu" || normReq === "niciunul";
      if (tenantHasNoPets) {
        return { matched: true };
      }
      const propForbidsPets =
        normProp === "fara" || normProp === "nu" || normProp === "neacceptate" || normProp === "interzis";
      if (propForbidsPets) {
        return { matched: false, mismatchReason: "Proprietatea nu acceptă animale de companie" };
      }
      if (
        normProp === "acceptate" ||
        normProp === "da" ||
        normProp === "orice" ||
        normProp === normReq
      ) {
        return { matched: true };
      }
      return {
        matched: false,
        mismatchReason: `Tip animal neacceptat (${String(cerereValue)} vs ${String(propertyValue)})`,
      };
    }

    case "tenant_smokers_compat": {
      const normReq = normalizeMatchingToken(cerereValue);
      const normProp = normalizeMatchingToken(propertyValue);
      if (!normProp) {
        return { matched: false, mismatchReason: "Politica privind fumătorii lipsește din proprietate" };
      }
      const isNonSmoker = normReq === "nu" || normReq === "nefumator" || normReq === "neacceptati";
      if (isNonSmoker) {
        return { matched: true };
      }
      const propAcceptsSmokers =
        normProp === "acceptati" || normProp === "da" || normProp === "orice";
      if (propAcceptsSmokers) {
        return { matched: true };
      }
      return { matched: false, mismatchReason: "Proprietatea nu acceptă fumători" };
    }

    case "sale_acquisition_compat": {
      const reqSet = toNormalizedSet(cerereValue);
      const propSet = toNormalizedSet(propertyValue);
      if (reqSet.size === 0 || propSet.size === 0) {
        return { matched: false, mismatchReason: "Modalitatea acceptată lipsește din proprietate" };
      }
      if (propSet.has("orice") || reqSet.has("orice")) {
        return { matched: true };
      }
      for (const token of reqSet) {
        if (propSet.has(token)) return { matched: true };
      }
      return {
        matched: false,
        mismatchReason: "Modalitatea de finanțare/achiziție nu este acceptată de proprietar",
      };
    }

    default: {
      const normReq = normalizeMatchingToken(cerereValue);
      const normProp = normalizeMatchingToken(propertyValue);
      return normReq && normReq === normProp
        ? { matched: true }
        : { matched: false, mismatchReason: "Valori incompatibile" };
    }
  }
}

function createSkippedRoundEvaluation(round: MatchingRound): MatchingRoundEvaluation {
  return {
    round,
    executed: false,
    filledCount: 0,
    matchedCount: 0,
    mismatchedCount: 0,
    eliminatoryMismatchesCount: 0,
    score: null,
    passed: false,
    eliminatedInThisRound: false,
    attributeDetails: [],
  };
}

function getOrderedRulesByRound(
  scope: MatchingScope,
  config: MatchingScopeConfigRecord
): Record<MatchingRound, Array<{ rule: MatchingAttributeRule; def: MatchingAttributeDefinition }>> {
  const attrMap = getMatchingAttributeMap(scope);
  const sectionMap = getMatchingSectionMap(scope);
  const grouped: Record<
    MatchingRound,
    Array<{ rule: MatchingAttributeRule; def: MatchingAttributeDefinition }>
  > = { 1: [], 2: [], 3: [], 4: [] };

  for (const rule of config.attributes) {
    const def = attrMap.get(rule.attributeId);
    if (!def) continue;
    // Strict scope & section guard: never evaluate cross-scope or cross-section mismatches
    if (def.scope !== scope || rule.sectionId !== def.sectionId) continue;
    grouped[rule.round].push({ rule, def });
  }

  for (const round of MATCHING_ROUNDS) {
    grouped[round].sort((a, b) => {
      const secA = sectionMap.get(a.def.sectionId)?.order ?? 999;
      const secB = sectionMap.get(b.def.sectionId)?.order ?? 999;
      if (secA !== secB) return secA - secB;
      return a.def.defaultOrder - b.def.defaultOrder;
    });
  }

  return grouped;
}

/**
 * Pure, deterministic 4-round evaluator comparing a single Cerere against a single Property
 * strictly following the persisted MatchingScopeConfigRecord for `scope` ("rent" | "sale").
 */
export function evaluateMatchingProperty(
  scope: MatchingScope,
  config: MatchingScopeConfigRecord,
  cerere: MatchingEntitySnapshot,
  property: MatchingEntitySnapshot,
  evaluatedAt: string = new Date().toISOString()
): MatchingPropertyEvaluation {
  if (config.scope !== scope || cerere.scope !== scope || property.scope !== scope) {
    throw new Error(
      `Cross-scope matching violation: expected "${scope}", got config="${config.scope}", cerere="${cerere.scope}", property="${property.scope}".`
    );
  }

  // Ensure catalog exists for scope
  getMatchingCatalog(scope);
  const rulesByRound = getOrderedRulesByRound(scope, config);

  const rounds: Record<MatchingRound, MatchingRoundEvaluation> = {
    1: createSkippedRoundEvaluation(1),
    2: createSkippedRoundEvaluation(2),
    3: createSkippedRoundEvaluation(3),
    4: createSkippedRoundEvaluation(4),
  };

  const allDetails: MatchingAttributeEvaluation[] = [];
  let eliminatedInRound: MatchingRound | null = null;
  let eliminationReason: string | null = null;
  let totalFilled = 0;
  let totalMatched = 0;
  let totalMismatched = 0;

  for (const round of MATCHING_ROUNDS) {
    if (eliminatedInRound !== null) {
      // Property already eliminated in an earlier round -> do not execute subsequent rounds
      rounds[round] = createSkippedRoundEvaluation(round);
      continue;
    }

    const entries = rulesByRound[round];
    const roundDetails: MatchingAttributeEvaluation[] = [];
    let filledCount = 0;
    let matchedCount = 0;
    let mismatchedCount = 0;
    let eliminatoryMismatchesCount = 0;
    const failedElimLabels: string[] = [];

    for (const { rule, def } of entries) {
      const cerereValue = cerere.values[def.id];
      const propertyValue = property.values[def.id];

      const isCerereFilled = isMatchingValueFilled(cerereValue);
      if (!isCerereFilled) {
        // Unfilled attributes in Cerere are ignored (two empty values are NEVER a match)
        roundDetails.push({
          attributeId: def.id,
          attributeLabel: def.label,
          categoryId: def.categoryId,
          sectionId: def.sectionId,
          round,
          isEliminatory: rule.isEliminatory,
          cerereValue: null,
          propertyValue: isMatchingValueFilled(propertyValue) ? propertyValue : null,
          outcome: "skipped",
        });
        continue;
      }

      filledCount += 1;
      const isPropertyFilled = isMatchingValueFilled(propertyValue);
      if (!isPropertyFilled) {
        mismatchedCount += 1;
        if (rule.isEliminatory) {
          eliminatoryMismatchesCount += 1;
          failedElimLabels.push(def.label);
        }
        roundDetails.push({
          attributeId: def.id,
          attributeLabel: def.label,
          categoryId: def.categoryId,
          sectionId: def.sectionId,
          round,
          isEliminatory: rule.isEliminatory,
          cerereValue,
          propertyValue: null,
          outcome: "mismatched",
          mismatchReason: "Valoare lipsă în proprietate",
        });
        continue;
      }

      const comparison = compareAttributeValues(def, cerereValue, propertyValue);
      if (comparison.matched) {
        matchedCount += 1;
        roundDetails.push({
          attributeId: def.id,
          attributeLabel: def.label,
          categoryId: def.categoryId,
          sectionId: def.sectionId,
          round,
          isEliminatory: rule.isEliminatory,
          cerereValue,
          propertyValue,
          outcome: "matched",
        });
      } else {
        mismatchedCount += 1;
        if (rule.isEliminatory) {
          eliminatoryMismatchesCount += 1;
          failedElimLabels.push(def.label);
        }
        roundDetails.push({
          attributeId: def.id,
          attributeLabel: def.label,
          categoryId: def.categoryId,
          sectionId: def.sectionId,
          round,
          isEliminatory: rule.isEliminatory,
          cerereValue,
          propertyValue,
          outcome: "mismatched",
          mismatchReason: comparison.mismatchReason || "Nepotrivire",
        });
      }
    }

    const eliminatedHere = eliminatoryMismatchesCount > 0;
    const roundReason = eliminatedHere
      ? `Eliminată în Runda ${round} (${failedElimLabels.join(", ")})`
      : undefined;

    rounds[round] = {
      round,
      executed: true,
      filledCount,
      matchedCount,
      mismatchedCount,
      eliminatoryMismatchesCount,
      score: roundPercentage(matchedCount, filledCount),
      passed: !eliminatedHere,
      eliminatedInThisRound: eliminatedHere,
      eliminationReason: roundReason,
      attributeDetails: roundDetails,
    };

    allDetails.push(...roundDetails);
    totalFilled += filledCount;
    totalMatched += matchedCount;
    totalMismatched += mismatchedCount;

    if (eliminatedHere) {
      eliminatedInRound = round;
      eliminationReason = roundReason || `Eliminată în Runda ${round}`;
    }
  }

  const eligible = eliminatedInRound === null;

  return {
    scope,
    cerereId: cerere.id,
    propertyId: property.id,
    eligible,
    eliminatedInRound,
    eliminationReason,
    rounds,
    totalFilledAttributes: totalFilled,
    totalMatchedAttributes: totalMatched,
    totalMismatchedAttributes: totalMismatched,
    // Eliminated properties NEVER receive an eligible overallScore
    overallScore: eligible ? roundPercentage(totalMatched, totalFilled) : null,
    attributeDetails: allDetails,
    evaluatedAt,
  };
}

/**
 * Deterministic comparator for eligible Matching results:
 * 1. overallScore descending (null last)
 * 2. totalMatchedAttributes descending
 * 3. Round 1 -> Round 2 -> Round 3 -> Round 4 score descending
 * 4. propertyId ascending (stable tie-breaker, zero arbitrary bonuses)
 */
export function compareEligibleEvaluations(
  a: MatchingPropertyEvaluation,
  b: MatchingPropertyEvaluation
): number {
  const scoreA = a.overallScore ?? -1;
  const scoreB = b.overallScore ?? -1;
  if (scoreB !== scoreA) return scoreB - scoreA;

  if (b.totalMatchedAttributes !== a.totalMatchedAttributes) {
    return b.totalMatchedAttributes - a.totalMatchedAttributes;
  }

  for (const r of MATCHING_ROUNDS) {
    const rA = a.rounds[r].score ?? -1;
    const rB = b.rounds[r].score ?? -1;
    if (rB !== rA) return rB - rA;
  }

  return a.propertyId.localeCompare(b.propertyId);
}

/**
 * Evaluates a single Cerere against all candidate Properties in the same scope,
 * separating eligible results (sorted descending by overallScore) from eliminated results
 * (kept strictly separate for diagnostics and audit).
 */
export function evaluateMatchingBatch(
  scope: MatchingScope,
  config: MatchingScopeConfigRecord,
  cerere: MatchingEntitySnapshot,
  properties: readonly MatchingEntitySnapshot[],
  evaluatedAt: string = new Date().toISOString()
): MatchingEvaluationBatchResult {
  const eligibleResults: MatchingPropertyEvaluation[] = [];
  const eliminatedResults: MatchingPropertyEvaluation[] = [];

  for (const property of properties) {
    const evaluation = evaluateMatchingProperty(scope, config, cerere, property, evaluatedAt);
    if (evaluation.eligible) {
      eligibleResults.push(evaluation);
    } else {
      eliminatedResults.push(evaluation);
    }
  }

  eligibleResults.sort(compareEligibleEvaluations);
  eliminatedResults.sort((a, b) => {
    const rA = a.eliminatedInRound ?? 99;
    const rB = b.eliminatedInRound ?? 99;
    if (rA !== rB) return rA - rB;
    return a.propertyId.localeCompare(b.propertyId);
  });

  return {
    scope,
    cerereId: cerere.id,
    configVersion: config.version,
    eligibleResults,
    eliminatedResults,
    totalEvaluated: properties.length,
  };
}

const MAX_NEAR_MISS_DISTANCE_METERS = 4_500;
const MAX_NEAR_MISS_BUDGET_STRETCH_PCT = 15;

function computeBudgetOverrun(
  cerereVal: unknown,
  propertyVal: unknown
): { deltaEur: number; deltaPercent: number } | null {
  if (typeof propertyVal !== "number" || !Number.isFinite(propertyVal) || propertyVal <= 0) {
    return null;
  }
  let maxBudget: number | null = null;
  if (typeof cerereVal === "number" && Number.isFinite(cerereVal) && cerereVal > 0) {
    maxBudget = cerereVal;
  } else if (isNumericRangeObject(cerereVal) && typeof cerereVal.max === "number" && cerereVal.max > 0) {
    maxBudget = cerereVal.max;
  }
  if (maxBudget === null || propertyVal <= maxBudget) return null;

  const deltaEur = Math.round(propertyVal - maxBudget);
  const deltaPercent = Number((((propertyVal - maxBudget) / maxBudget) * 100).toFixed(1));
  return { deltaEur, deltaPercent };
}

/**
 * Identifies Deal-Stretcher near-miss properties for the Match Radar map:
 * properties eliminated ONLY by `zone` (within 4.5 km), ONLY by `pret_maxim`
 * (within +15% above budget), or by both together — while passing all other
 * eliminatory rules (city, category, rooms, furnishing, etc.).
 */
export function collectAdjacentZoneNearMisses(params: {
  scope: MatchingScope;
  config: MatchingScopeConfigRecord;
  cerereSnapshot: MatchingEntitySnapshot;
  cerereSummary: MatchingWorkspaceCerereSummary;
  eliminatedResults: MatchingPropertyEvaluation[];
  propertySnapshotById: Map<string, MatchingEntitySnapshot>;
  propertySummaryById: Map<string, MatchingWorkspacePropertySummary>;
  evaluatedAt: string;
}): MatchingNearMissItem[] {
  const {
    scope,
    config,
    cerereSnapshot,
    cerereSummary,
    eliminatedResults,
    propertySnapshotById,
    propertySummaryById,
    evaluatedAt,
  } = params;

  const zoneAttrId = scope === "rent" ? "rent_attr_zone" : "sale_attr_zone";
  const priceAttrId = scope === "rent" ? "rent_attr_pret_maxim" : "sale_attr_pret_maxim";
  const stretchableIds = new Set<string>([zoneAttrId, priceAttrId]);

  const relaxedConfig: MatchingScopeConfigRecord = {
    ...config,
    attributes: config.attributes.map((rule) =>
      stretchableIds.has(rule.attributeId) ? { ...rule, isEliminatory: false } : rule
    ),
  };

  const results: MatchingNearMissItem[] = [];
  for (const eliminated of eliminatedResults) {
    const elimMismatches = eliminated.attributeDetails.filter(
      (a) => a.isEliminatory && a.outcome === "mismatched"
    );
    if (
      elimMismatches.length === 0 ||
      !elimMismatches.every((a) => stretchableIds.has(a.attributeId))
    ) {
      continue;
    }

    const propSnapshot = propertySnapshotById.get(eliminated.propertyId);
    const propSummary = propertySummaryById.get(eliminated.propertyId);
    if (!propSnapshot || !propSummary) continue;

    // Re-evaluate with zone + price non-eliminatory to verify Round 2/3/4 eliminatory rules also pass
    const relaxedEval = evaluateMatchingProperty(
      scope,
      relaxedConfig,
      cerereSnapshot,
      propSnapshot,
      evaluatedAt
    );
    if (!relaxedEval.eligible) continue;

    const failedZone = relaxedEval.attributeDetails.some(
      (a) => a.attributeId === zoneAttrId && a.outcome === "mismatched"
    );
    const failedBudget = relaxedEval.attributeDetails.some(
      (a) => a.attributeId === priceAttrId && a.outcome === "mismatched"
    );
    if (!failedZone && !failedBudget) continue;

    let distanceToTargetMeters: number | null = null;
    if (failedZone) {
      distanceToTargetMeters = computeDistanceToCerereTargetsMeters(cerereSummary, propSummary);
      if (
        distanceToTargetMeters !== null &&
        distanceToTargetMeters > MAX_NEAR_MISS_DISTANCE_METERS
      ) {
        continue;
      }
    }

    let budgetDeltaEur: number | null = null;
    let budgetDeltaPercent: number | null = null;
    if (failedBudget) {
      const overrun = computeBudgetOverrun(
        cerereSnapshot.values[priceAttrId],
        propSnapshot.values[priceAttrId]
      );
      if (!overrun || overrun.deltaPercent > MAX_NEAR_MISS_BUDGET_STRETCH_PCT) {
        continue;
      }
      budgetDeltaEur = overrun.deltaEur;
      budgetDeltaPercent = overrun.deltaPercent;
    }

    const nearMissReason =
      failedZone && failedBudget ? "zone_and_budget" : failedBudget ? "budget" : "zone";

    results.push({
      matchKey: `${cerereSnapshot.id}__${eliminated.propertyId}`,
      scope,
      cerereId: cerereSnapshot.id,
      propertyId: eliminated.propertyId,
      cerere: cerereSummary,
      property: propSummary,
      evaluation: relaxedEval,
      distanceToTargetMeters,
      nearMissReason,
      budgetDeltaEur,
      budgetDeltaPercent,
    });
  }

  return results;
}


