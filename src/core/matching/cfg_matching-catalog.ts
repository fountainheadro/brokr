import {
  MATCHING_CONFIG_SCHEMA_VERSION,
  type MatchingAttributeDefinition,
  type MatchingAttributeRule,
  type MatchingScope,
  type MatchingScopeCatalog,
  type MatchingScopeConfigRecord,
  type MatchingSectionDefinition,
} from "./typ_matching";
import { RENT_MATCHING_CATALOG } from "./cfg_matching-catalog-rent";
import { SALE_MATCHING_CATALOG } from "./cfg_matching-catalog-sale";

const CATALOG_BY_SCOPE: Record<MatchingScope, MatchingScopeCatalog> = {
  rent: RENT_MATCHING_CATALOG,
  sale: SALE_MATCHING_CATALOG,
};

export function isValidMatchingScope(value: unknown): value is MatchingScope {
  return value === "rent" || value === "sale";
}

export function getMatchingCatalog(scope: MatchingScope): MatchingScopeCatalog {
  return CATALOG_BY_SCOPE[scope];
}

export function getMatchingAttributeMap(
  scope: MatchingScope
): ReadonlyMap<string, MatchingAttributeDefinition> {
  const catalog = getMatchingCatalog(scope);
  return new Map(catalog.attributes.map((attr) => [attr.id, attr]));
}

export function getMatchingSectionMap(
  scope: MatchingScope
): ReadonlyMap<string, MatchingSectionDefinition> {
  const catalog = getMatchingCatalog(scope);
  return new Map(catalog.sections.map((sec) => [sec.id, sec]));
}

export function buildDefaultAttributeRules(scope: MatchingScope): MatchingAttributeRule[] {
  const catalog = getMatchingCatalog(scope);
  return catalog.attributes.map((attr) => ({
    attributeId: attr.id,
    sectionId: attr.sectionId,
    round: attr.defaultRound,
    isEliminatory: attr.defaultIsEliminatory,
    order: attr.defaultOrder,
  }));
}

export function createDefaultMatchingConfigRecord(
  scope: MatchingScope,
  updatedBy = "system",
  version = 1
): MatchingScopeConfigRecord {
  return {
    id: `matching_${scope}`,
    scope,
    schemaVersion: MATCHING_CONFIG_SCHEMA_VERSION,
    version,
    isDefault: true,
    attributes: buildDefaultAttributeRules(scope),
    updatedBy,
    updatedAt: new Date().toISOString(),
  };
}

export function isMatchingConfigEqualToDefault(
  scope: MatchingScope,
  rules: readonly MatchingAttributeRule[]
): boolean {
  const defaults = buildDefaultAttributeRules(scope);
  if (rules.length !== defaults.length) return false;
  const byId = new Map(rules.map((r) => [r.attributeId, r]));
  for (const def of defaults) {
    const cur = byId.get(def.attributeId);
    if (!cur) return false;
    if (
      cur.sectionId !== def.sectionId ||
      cur.round !== def.round ||
      cur.isEliminatory !== def.isEliminatory ||
      cur.order !== def.order
    ) {
      return false;
    }
  }
  return true;
}
