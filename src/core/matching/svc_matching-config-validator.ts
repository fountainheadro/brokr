import {
  MATCHING_CONFIG_SCHEMA_VERSION,
  MATCHING_ROUNDS,
  type MatchingAttributeRule,
  type MatchingConfigValidationError,
  type MatchingConfigValidationResult,
  type MatchingRound,
  type MatchingScope,
  type MatchingScopeConfigRecord,
} from "./typ_matching";
import {
  createDefaultMatchingConfigRecord,
  getMatchingAttributeMap,
  getMatchingCatalog,
  isMatchingConfigEqualToDefault,
  isValidMatchingScope,
} from "./cfg_matching-catalog";

function isValidRound(value: unknown): value is MatchingRound {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    (MATCHING_ROUNDS as readonly number[]).includes(value)
  );
}

/**
 * Enforces canonical intra-section ordering matching the exact field order in
 * `Închirieri/Vânzări > Proprietăți`. Admins can only move attributes between rounds
 * (columns), never reorder them manually inside a section.
 */
export function normalizeAttributeRuleOrdering(
  scope: MatchingScope,
  rules: readonly MatchingAttributeRule[]
): MatchingAttributeRule[] {
  const catalog = getMatchingCatalog(scope);
  const attrMap = getMatchingAttributeMap(scope);
  const sectionOrderMap = new Map(catalog.sections.map((s) => [s.id, s.order]));

  const normalized: MatchingAttributeRule[] = rules.map((rule) => {
    const def = attrMap.get(rule.attributeId);
    return {
      attributeId: rule.attributeId,
      sectionId: def ? def.sectionId : rule.sectionId,
      round: rule.round,
      isEliminatory: rule.isEliminatory,
      order: def ? def.defaultOrder : rule.order,
    };
  });

  normalized.sort((a, b) => {
    const secDiff = (sectionOrderMap.get(a.sectionId) ?? 999) - (sectionOrderMap.get(b.sectionId) ?? 999);
    if (secDiff !== 0) return secDiff;
    if (a.round !== b.round) return a.round - b.round;
    return a.order - b.order;
  });

  return normalized;
}

/**
 * Strictly validates an untrusted Matching config payload before persistence.
 * Enforces:
 * - Valid scope ("rent" | "sale")
 * - Known attributes belonging strictly to `scope` (blocks cross-scope injection)
 * - No duplicates, no missing canonical attributes
 * - Attribute cannot move outside its canonical section
 * - Round strictly in {1, 2, 3, 4}
 * - isEliminatory strictly boolean
 * - order finite integer 0..999 (if supplied)
 */
export function validateMatchingConfigInput(
  scope: unknown,
  rawPayload: unknown
): MatchingConfigValidationResult {
  const errors: MatchingConfigValidationError[] = [];

  if (!isValidMatchingScope(scope)) {
    return {
      valid: false,
      rules: [],
      errors: [
        {
          code: "INVALID_SCOPE",
          message: `Scope-ul "${String(scope)}" este invalid. Sunt acceptate exclusiv "rent" și "sale".`,
        },
      ],
    };
  }

  if (!rawPayload || typeof rawPayload !== "object") {
    return {
      valid: false,
      rules: [],
      errors: [
        {
          code: "INVALID_PAYLOAD",
          message: "Payload-ul configurației de Matching trebuie să fie un obiect valid.",
        },
      ],
    };
  }

  const rawAttributes = (rawPayload as { attributes?: unknown }).attributes;
  if (!Array.isArray(rawAttributes)) {
    return {
      valid: false,
      rules: [],
      errors: [
        {
          code: "INVALID_PAYLOAD",
          message: "Câmpul 'attributes' trebuie să fie o listă de reguli de atribute.",
        },
      ],
    };
  }

  const catalog = getMatchingCatalog(scope);
  const attrMap = getMatchingAttributeMap(scope);
  const seenIds = new Set<string>();
  const collected: MatchingAttributeRule[] = [];

  rawAttributes.forEach((rawItem, index) => {
    if (!rawItem || typeof rawItem !== "object") {
      errors.push({
        code: "INVALID_PAYLOAD",
        message: `Elementul de la indexul ${index} nu este un obiect valid.`,
      });
      return;
    }

    const item = rawItem as Record<string, unknown>;
    const attributeId = typeof item.attributeId === "string" ? item.attributeId.trim() : "";

    if (!attributeId || !attrMap.has(attributeId)) {
      errors.push({
        code: "UNKNOWN_ATTRIBUTE",
        attributeId: attributeId || undefined,
        message: `Atributul "${attributeId || "(gol)"}" nu există în catalogul "${scope}".`,
      });
      return;
    }

    if (seenIds.has(attributeId)) {
      errors.push({
        code: "DUPLICATE_ATTRIBUTE",
        attributeId,
        message: `Atributul "${attributeId}" apare de mai multe ori în configurație.`,
      });
      return;
    }
    seenIds.add(attributeId);

    const def = attrMap.get(attributeId)!;

    if (item.sectionId !== undefined && item.sectionId !== def.sectionId) {
      errors.push({
        code: "INVALID_SECTION",
        attributeId,
        message: `Atributul "${attributeId}" nu poate fi mutat în secțiunea "${String(item.sectionId)}"; secțiunea sa canonică este "${def.sectionId}".`,
      });
      return;
    }

    if (!isValidRound(item.round)) {
      errors.push({
        code: "INVALID_ROUND",
        attributeId,
        message: `Runda "${String(item.round)}" pentru atributul "${attributeId}" este invalidă (permise: 1, 2, 3, 4).`,
      });
      return;
    }

    if (typeof item.isEliminatory !== "boolean") {
      errors.push({
        code: "INVALID_ELIMINATORY_FLAG",
        attributeId,
        message: `Flag-ul 'isEliminatory' pentru atributul "${attributeId}" trebuie să fie boolean.`,
      });
      return;
    }

    let order = index;
    if (item.order !== undefined) {
      if (
        typeof item.order !== "number" ||
        !Number.isInteger(item.order) ||
        item.order < 0 ||
        item.order > 999
      ) {
        errors.push({
          code: "INVALID_ORDER",
          attributeId,
          message: `Ordinea "${String(item.order)}" pentru atributul "${attributeId}" trebuie să fie un întreg între 0 și 999.`,
        });
        return;
      }
      order = item.order;
    }

    collected.push({
      attributeId: def.id,
      sectionId: def.sectionId,
      round: item.round,
      isEliminatory: item.isEliminatory,
      order,
    });
  });

  // Ensure zero missing attributes (no attribute may be deleted from the catalog)
  for (const def of catalog.attributes) {
    if (!seenIds.has(def.id)) {
      errors.push({
        code: "MISSING_ATTRIBUTE",
        attributeId: def.id,
        message: `Atributul obligatoriu "${def.id}" (${def.label}) lipsește din configurația "${scope}".`,
      });
    }
  }

  if (errors.length > 0) {
    return { valid: false, rules: [], errors };
  }

  return {
    valid: true,
    rules: normalizeAttributeRuleOrdering(scope, collected),
    errors: [],
  };
}

/**
 * Reconciles a persisted Firestore record against the current static catalog.
 * Preserves every valid saved round/eliminatory/order setting while gracefully
 * attaching defaults for any newly introduced catalog attributes.
 */
export function reconcileStoredMatchingConfig(
  scope: MatchingScope,
  stored: Partial<MatchingScopeConfigRecord> | null | undefined
): MatchingScopeConfigRecord {
  if (!stored || !Array.isArray(stored.attributes)) {
    return createDefaultMatchingConfigRecord(scope);
  }

  const catalog = getMatchingCatalog(scope);
  const attrMap = getMatchingAttributeMap(scope);
  const savedById = new Map<string, MatchingAttributeRule>();

  for (const raw of stored.attributes) {
    if (!raw || typeof raw !== "object") continue;
    const def = attrMap.get(String(raw.attributeId || ""));
    if (!def) continue;
    if (savedById.has(def.id)) continue;
    const round: MatchingRound = isValidRound(raw.round) ? raw.round : def.defaultRound;
    const isEliminatory =
      typeof raw.isEliminatory === "boolean" ? raw.isEliminatory : def.defaultIsEliminatory;
    const order =
      typeof raw.order === "number" && Number.isInteger(raw.order) && raw.order >= 0
        ? raw.order
        : def.defaultOrder;

    savedById.set(def.id, {
      attributeId: def.id,
      sectionId: def.sectionId,
      round,
      isEliminatory,
      order,
    });
  }

  const merged: MatchingAttributeRule[] = catalog.attributes.map((def) => {
    const existing = savedById.get(def.id);
    if (existing) return existing;
    return {
      attributeId: def.id,
      sectionId: def.sectionId,
      round: def.defaultRound,
      isEliminatory: def.defaultIsEliminatory,
      order: def.defaultOrder + 100,
    };
  });

  const normalizedRules = normalizeAttributeRuleOrdering(scope, merged);

  return {
    id: `matching_${scope}`,
    scope,
    schemaVersion: MATCHING_CONFIG_SCHEMA_VERSION,
    version: typeof stored.version === "number" && stored.version >= 1 ? stored.version : 1,
    isDefault: isMatchingConfigEqualToDefault(scope, normalizedRules),
    attributes: normalizedRules,
    updatedBy: typeof stored.updatedBy === "string" && stored.updatedBy.trim() ? stored.updatedBy : "system",
    updatedAt:
      typeof stored.updatedAt === "string" && stored.updatedAt.trim()
        ? stored.updatedAt
        : new Date().toISOString(),
  };
}
