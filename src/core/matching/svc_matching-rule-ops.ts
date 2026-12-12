import {
  MATCHING_ROUNDS,
  type MatchingAttributeRule,
  type MatchingRound,
  type MatchingScope,
} from "./typ_matching";
import { getMatchingAttributeMap } from "./cfg_matching-catalog";
import { normalizeAttributeRuleOrdering } from "./svc_matching-config-validator";

export interface MoveMatchingAttributeParams {
  attributeId: string;
  targetSectionId: string;
  targetRound: MatchingRound;
}

export interface MoveMatchingAttributeResult {
  moved: boolean;
  reason?:
    | "UNKNOWN_ATTRIBUTE"
    | "INVALID_ROUND"
    | "SECTION_MISMATCH"
    | "SAME_ROUND";
  rules: MatchingAttributeRule[];
}

/**
 * Pure, immutable state transition for moving a Matching attribute across rounds
 * strictly within its own canonical section.
 *
 * Invariants enforced:
 * - Cross-section moves are unconditionally rejected (`SECTION_MISMATCH`).
 * - Unknown / cross-scope attribute IDs are rejected (`UNKNOWN_ATTRIBUTE`).
 * - Attributes are never deleted or duplicated; total count is invariant.
 * - `isEliminatory` flag is preserved across round moves.
 * - Bucket `order` indices are deterministically normalized (0..N-1).
 */
export function moveMatchingAttributeToRound(
  scope: MatchingScope,
  rules: readonly MatchingAttributeRule[],
  params: MoveMatchingAttributeParams
): MoveMatchingAttributeResult {
  const { attributeId, targetSectionId, targetRound } = params;

  if (!(MATCHING_ROUNDS as readonly number[]).includes(targetRound)) {
    return { moved: false, reason: "INVALID_ROUND", rules: [...rules] };
  }

  const attrMap = getMatchingAttributeMap(scope);
  const definition = attrMap.get(attributeId);
  if (!definition) {
    return { moved: false, reason: "UNKNOWN_ATTRIBUTE", rules: [...rules] };
  }

  // Hard section lock: an attribute can NEVER leave its canonical section
  if (targetSectionId !== definition.sectionId) {
    return { moved: false, reason: "SECTION_MISMATCH", rules: [...rules] };
  }

  const currentRule = rules.find((r) => r.attributeId === attributeId);
  if (!currentRule) {
    return { moved: false, reason: "UNKNOWN_ATTRIBUTE", rules: [...rules] };
  }

  if (currentRule.sectionId !== definition.sectionId) {
    return { moved: false, reason: "SECTION_MISMATCH", rules: [...rules] };
  }

  if (currentRule.round === targetRound) {
    return { moved: false, reason: "SAME_ROUND", rules: [...rules] };
  }

  const updated = rules.map((r) =>
    r.attributeId === attributeId
      ? {
          ...r,
          sectionId: definition.sectionId,
          round: targetRound,
          order: definition.defaultOrder,
        }
      : r
  );

  return {
    moved: true,
    rules: normalizeAttributeRuleOrdering(scope, updated),
  };
}
