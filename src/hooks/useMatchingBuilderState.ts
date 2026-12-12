import { useCallback, useMemo, useState } from "react";
import {
  MATCHING_ROUNDS,
  type MatchingAttributeDefinition,
  type MatchingAttributeRule,
  type MatchingRound,
  type MatchingScope,
  type MatchingScopeCatalog,
  type MatchingScopeConfigRecord,
  type MatchingSectionDefinition,
} from "../core/matching/typ_matching";
import {
  buildDefaultAttributeRules,
  createDefaultMatchingConfigRecord,
  getMatchingCatalog,
  isMatchingConfigEqualToDefault,
} from "../core/matching/cfg_matching-catalog";
import { moveMatchingAttributeToRound } from "../core/matching/svc_matching-rule-ops";

export type MatchingBuilderFilterMode = "all" | "eliminatory" | "preferential";

export interface MatchingResolvedAttributeItem {
  definition: MatchingAttributeDefinition;
  rule: MatchingAttributeRule;
}

export interface MatchingRoundStats {
  round: MatchingRound;
  total: number;
  eliminatory: number;
  preferential: number;
}

export interface MatchingSectionRowView {
  section: MatchingSectionDefinition;
  categoryLabel: string;
  cells: Record<MatchingRound, MatchingResolvedAttributeItem[]>;
  totalMatchingFilter: number;
}

export interface MatchingBuilderScopeSummary {
  totalAttributes: number;
  eliminatoryCount: number;
  preferentialCount: number;
  isDefault: boolean;
  isDirty: boolean;
  version: number;
  updatedAt: string;
  updatedBy: string;
}

function normalizeSearchQuery(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function areRuleListsEqual(
  a: readonly MatchingAttributeRule[],
  b: readonly MatchingAttributeRule[]
): boolean {
  if (a.length !== b.length) return false;
  const mapA = new Map(a.map((item) => [item.attributeId, item]));
  for (const itemB of b) {
    const itemA = mapA.get(itemB.attributeId);
    if (!itemA) return false;
    if (
      itemA.sectionId !== itemB.sectionId ||
      itemA.round !== itemB.round ||
      itemA.isEliminatory !== itemB.isEliminatory
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Manages independent Super Admin Matching Builder state for "rent" (Închirieri)
 * and "sale" (Vânzări), keeping mutations strictly isolated per scope and
 * enforcing canonical Proprietăți intra-section attribute ordering.
 */
export function useMatchingBuilderState(initialScope: MatchingScope = "rent") {
  const [activeScope, setActiveScope] = useState<MatchingScope>(initialScope);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [filterMode, setFilterMode] = useState<MatchingBuilderFilterMode>("all");

  const [configsByScope, setConfigsByScope] = useState<
    Record<MatchingScope, MatchingScopeConfigRecord>
  >(() => ({
    rent: createDefaultMatchingConfigRecord("rent", "system", 1),
    sale: createDefaultMatchingConfigRecord("sale", "system", 1),
  }));

  const [baselineRulesByScope, setBaselineRulesByScope] = useState<
    Record<MatchingScope, MatchingAttributeRule[]>
  >(() => ({
    rent: buildDefaultAttributeRules("rent"),
    sale: buildDefaultAttributeRules("sale"),
  }));

  const activeCatalog: MatchingScopeCatalog = useMemo(
    () => getMatchingCatalog(activeScope),
    [activeScope]
  );

  const activeConfig = configsByScope[activeScope];
  const activeBaselineRules = baselineRulesByScope[activeScope];

  const handleSelectScope = useCallback((nextScope: MatchingScope) => {
    setActiveScope(nextScope);
    setSearchQuery("");
    setFilterMode("all");
  }, []);

  const toggleAttributeEliminatory = useCallback(
    (attributeId: string, nextValue?: boolean) => {
      setConfigsByScope((prev) => {
        const currentScopeConfig = prev[activeScope];
        let changed = false;
        const nextAttributes = currentScopeConfig.attributes.map((rule) => {
          if (rule.attributeId !== attributeId) return rule;
          const resolved = typeof nextValue === "boolean" ? nextValue : !rule.isEliminatory;
          if (resolved === rule.isEliminatory) return rule;
          changed = true;
          return { ...rule, isEliminatory: resolved };
        });

        if (!changed) return prev;

        return {
          ...prev,
          [activeScope]: {
            ...currentScopeConfig,
            attributes: nextAttributes,
            isDefault: isMatchingConfigEqualToDefault(activeScope, nextAttributes),
          },
        };
      });
    },
    [activeScope]
  );

  const moveAttributeToRound = useCallback(
    (attributeId: string, targetSectionId: string, targetRound: MatchingRound): boolean => {
      let didMove = false;
      setConfigsByScope((prev) => {
        const currentScopeConfig = prev[activeScope];
        const result = moveMatchingAttributeToRound(activeScope, currentScopeConfig.attributes, {
          attributeId,
          targetSectionId,
          targetRound,
        });

        if (!result.moved) return prev;
        didMove = true;

        return {
          ...prev,
          [activeScope]: {
            ...currentScopeConfig,
            attributes: result.rules,
            isDefault: isMatchingConfigEqualToDefault(activeScope, result.rules),
          },
        };
      });
      return didMove;
    },
    [activeScope]
  );

  const resetActiveScopeToDefault = useCallback(() => {
    const defaultRules = buildDefaultAttributeRules(activeScope);
    setConfigsByScope((prev) => ({
      ...prev,
      [activeScope]: {
        ...prev[activeScope],
        attributes: defaultRules,
        isDefault: true,
      },
    }));
  }, [activeScope]);

  const replaceScopeConfig = useCallback(
    (scope: MatchingScope, nextConfig: MatchingScopeConfigRecord) => {
      setConfigsByScope((prev) => ({
        ...prev,
        [scope]: nextConfig,
      }));
      setBaselineRulesByScope((prev) => ({
        ...prev,
        [scope]: nextConfig.attributes,
      }));
    },
    []
  );

  const hydrateAllScopeConfigs = useCallback(
    (bundles: Record<MatchingScope, { config: MatchingScopeConfigRecord }>) => {
      setConfigsByScope({
        rent: bundles.rent.config,
        sale: bundles.sale.config,
      });
      setBaselineRulesByScope({
        rent: bundles.rent.config.attributes,
        sale: bundles.sale.config.attributes,
      });
    },
    []
  );

  const isDirtyByScope: Record<MatchingScope, boolean> = useMemo(
    () => ({
      rent: !areRuleListsEqual(configsByScope.rent.attributes, baselineRulesByScope.rent),
      sale: !areRuleListsEqual(configsByScope.sale.attributes, baselineRulesByScope.sale),
    }),
    [configsByScope, baselineRulesByScope]
  );

  const { sectionRows, roundStats, summary } = useMemo(() => {
    const categoryLabelById = new Map(
      activeCatalog.categories.map((cat) => [cat.id, cat.label])
    );
    const ruleByAttrId = new Map(
      activeConfig.attributes.map((rule) => [rule.attributeId, rule])
    );

    const stats: Record<MatchingRound, MatchingRoundStats> = {
      1: { round: 1, total: 0, eliminatory: 0, preferential: 0 },
      2: { round: 2, total: 0, eliminatory: 0, preferential: 0 },
      3: { round: 3, total: 0, eliminatory: 0, preferential: 0 },
      4: { round: 4, total: 0, eliminatory: 0, preferential: 0 },
    };

    const grouped = new Map<string, Record<MatchingRound, MatchingResolvedAttributeItem[]>>();
    for (const sec of activeCatalog.sections) {
      grouped.set(sec.id, { 1: [], 2: [], 3: [], 4: [] });
    }

    const normalizedQuery = normalizeSearchQuery(searchQuery);
    let totalEliminatory = 0;

    for (const def of activeCatalog.attributes) {
      const rule: MatchingAttributeRule = ruleByAttrId.get(def.id) || {
        attributeId: def.id,
        sectionId: def.sectionId,
        round: def.defaultRound,
        isEliminatory: def.defaultIsEliminatory,
        order: def.defaultOrder,
      };

      const roundStat = stats[rule.round];
      roundStat.total += 1;
      if (rule.isEliminatory) {
        roundStat.eliminatory += 1;
        totalEliminatory += 1;
      } else {
        roundStat.preferential += 1;
      }

      if (filterMode === "eliminatory" && !rule.isEliminatory) continue;
      if (filterMode === "preferential" && rule.isEliminatory) continue;

      if (normalizedQuery) {
        const sec = activeCatalog.sections.find((s) => s.id === def.sectionId);
        const haystack = normalizeSearchQuery(
          `${def.label} ${sec?.label || ""} ${categoryLabelById.get(def.categoryId) || ""}`
        );
        if (!haystack.includes(normalizedQuery)) continue;
      }

      const sectionCells = grouped.get(def.sectionId);
      if (sectionCells) {
        sectionCells[rule.round].push({ definition: def, rule });
      }
    }

    const sortedSections = [...activeCatalog.sections].sort((a, b) => a.order - b.order);
    const rows: MatchingSectionRowView[] = sortedSections.map((section) => {
      const cells = grouped.get(section.id) || { 1: [], 2: [], 3: [], 4: [] };
      let totalMatchingFilter = 0;
      for (const r of MATCHING_ROUNDS) {
        // Always enforce exact canonical Proprietăți order inside every section cell
        cells[r].sort((a, b) => a.definition.defaultOrder - b.definition.defaultOrder);
        totalMatchingFilter += cells[r].length;
      }

      return {
        section,
        categoryLabel: categoryLabelById.get(section.categoryId) || "",
        cells,
        totalMatchingFilter,
      };
    });

    const isDefault = isMatchingConfigEqualToDefault(activeScope, activeConfig.attributes);
    const isDirty = !areRuleListsEqual(activeConfig.attributes, activeBaselineRules);

    const scopeSummary: MatchingBuilderScopeSummary = {
      totalAttributes: activeCatalog.attributes.length,
      eliminatoryCount: totalEliminatory,
      preferentialCount: activeCatalog.attributes.length - totalEliminatory,
      isDefault,
      isDirty,
      version: activeConfig.version,
      updatedAt: activeConfig.updatedAt,
      updatedBy: activeConfig.updatedBy,
    };

    return {
      sectionRows: rows,
      roundStats: stats,
      summary: scopeSummary,
    };
  }, [
    activeCatalog,
    activeConfig.attributes,
    activeConfig.updatedAt,
    activeConfig.updatedBy,
    activeConfig.version,
    activeBaselineRules,
    activeScope,
    filterMode,
    searchQuery,
  ]);

  return {
    activeScope,
    setActiveScope: handleSelectScope,
    activeCatalog,
    activeConfig,
    configsByScope,
    isDirtyByScope,
    searchQuery,
    setSearchQuery,
    filterMode,
    setFilterMode,
    sectionRows,
    roundStats,
    summary,
    toggleAttributeEliminatory,
    moveAttributeToRound,
    resetActiveScopeToDefault,
    replaceScopeConfig,
    hydrateAllScopeConfigs,
  };
}
