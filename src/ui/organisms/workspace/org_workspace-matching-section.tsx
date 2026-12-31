import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  AlertCircle,
  GitCompareArrows,
  LayoutGrid,
  Map as MapIcon,
  RefreshCw,
  Table2,
} from "lucide-react";
import toast from "react-hot-toast";
import type { Lead, TransactionSection } from "../../../services/leadsService";
import type { StaffMember } from "../../../services/staffService";
import type { MatchingStatusTab } from "../../../components/Sidebar";
import { OlxLeadDrawer } from "../../../components/OlxLeadDrawer";
import { ActiveFilterTagsBar } from "../../../components/ActiveFilterTagsBar";
import type { LeadAgentOption } from "../../../utils/leadAgentFilterUtils";
import {
  DEFAULT_OLX_LEAD_FILTERS,
  countActiveOlxFilters,
  getActiveFilterTags,
  type LeadListSortOption,
  type OlxLeadFilters,
} from "../../../utils/olxFilterUtils";
import type { MatchingScoreBandId } from "../../../core/matching/cfg_matching-score-colors";
import { pageSlideTransition } from "../../../utils/homeWorkspaceUtils";
import type {
  MatchingScope,
  MatchingWorkflowStatus,
  MatchingWorkspaceMatchItem,
  MatchingWorkspacePayload,
} from "../../../core/matching/typ_matching";
import { resolveMatchingGroupCode } from "../../../core/matching/svc_matching-extractor";
import {
  buildMatchingSearchableLeads,
  compareMatchingGroupsWithSort,
  groupMatchingCerereGroups,
  matchesMatchingItemFilters,
} from "../../../core/matching/svc_matching-filters";
import { matchingWorkspaceService } from "../../../services/matchingWorkspaceService";
import { createMatchingTestPair } from "../../../services/matchingTestSeedService";
import { isAbortError } from "../../../lib/apiAuth";
import { RESPONSIVE_CARD_GRID_COLS } from "../../../utils/responsiveCardGrid";
import { MolPageHeaderBar } from "../../molecules/common/mol_page-header-bar";
import { MolPageSubmenuBar } from "../../molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs, type SubmenuTabItem } from "../../molecules/common/mol_submenu-tabs";
import { MolEmptyState } from "../../molecules/common/mol_empty-state";
import { MolFilterTriggerButton } from "../../molecules/common/mol_filter-trigger-button";
import type { ConsolidatedCerereMatchesGroup } from "../../molecules/matching/mol_matching-request-card";
import { MolMatchingTestPairSplitButton } from "../../molecules/matching/mol_matching-test-pair-split-button";
import type { MatchingContactClickPayload } from "../../molecules/matching/mol_matching-result-card";
import { OrgMatchingDetailsPage } from "../matching/org_matching-details-page";
import { OrgMatchingListView } from "../matching/org_matching-list-view";

const LazyOrgMatchingRadarMap = React.lazy(() =>
  import("../matching/org_matching-radar-map").then((m) => ({
    default: m.OrgMatchingRadarMap,
  }))
);

type MatchingViewMode = "cards" | "table" | "map";

// In-memory cache per tenant+scope so returning via Back to Matching Details renders immediately without flicker
const matchingWorkspacePayloadCache = new Map<string, MatchingWorkspacePayload>();

export interface OrgWorkspaceMatchingSectionProps {
  activeTransactionSection: TransactionSection;
  activeTab: MatchingStatusTab;
  onSelectTab: (tab: MatchingStatusTab) => void;
  tenantId?: string;
  leads?: Lead[];
  personal?: StaffMember[];
  leadAgentOptions?: LeadAgentOption[];
  extraAgentNames?: string[];
  detailsCerereId?: string | null;
  onChangeDetailsCerereId?: (cerereId: string | null) => void;
  onSelectRecordById?: (recordId: string) => void;
  onSelectContact?: (payload: MatchingContactClickPayload) => void;
  onSelectAgentByName?: (agentName: string, fallbackRecordId?: string, agentId?: string) => void;
}

const MATCHING_TAB_META: Record<
  MatchingStatusTab,
  { label: string; emptyTitle: string; emptySubtitle: string }
> = {
  Noi: {
    label: "Noi",
    emptyTitle: "Nicio potrivire nouă",
    emptySubtitle: "Potrivirile noi identificate între cereri și proprietăți vor apărea aici.",
  },
  Propuse: {
    label: "Propuse",
    emptyTitle: "Nicio ofertă propusă",
    emptySubtitle: "Potrivirile trimise către clienți vor apărea în această secțiune.",
  },
  Vizionare: {
    label: "Vizionare",
    emptyTitle: "Nicio vizionare din matching",
    emptySubtitle: "Potrivirile ajunse în etapa de vizionare vor apărea aici.",
  },
  Respinse: {
    label: "Respinse",
    emptyTitle: "Nicio potrivire respinsă",
    emptySubtitle: "Ofertele refuzate de clienți vor fi arhivate în această secțiune.",
  },
};

const MATCHING_TAB_ORDER: readonly MatchingStatusTab[] = [
  "Noi",
  "Propuse",
  "Vizionare",
  "Respinse",
];

function computeCountsByTab(
  items: readonly MatchingWorkspaceMatchItem[]
): Record<MatchingWorkflowStatus, number> {
  const counts: Record<MatchingWorkflowStatus, number> = {
    Noi: 0,
    Propuse: 0,
    Vizionare: 0,
    Respinse: 0,
  };
  for (const item of items) {
    counts[item.workflowStatus] += 1;
  }
  return counts;
}

function compareMatchItemsByScoreDesc(
  a: MatchingWorkspaceMatchItem,
  b: MatchingWorkspaceMatchItem
): number {
  const scoreA = a.evaluation.overallScore ?? -1;
  const scoreB = b.evaluation.overallScore ?? -1;
  if (scoreB !== scoreA) return scoreB - scoreA;
  if (b.evaluation.totalMatchedAttributes !== a.evaluation.totalMatchedAttributes) {
    return b.evaluation.totalMatchedAttributes - a.evaluation.totalMatchedAttributes;
  }
  return (a.property.code || a.propertyId).localeCompare(b.property.code || b.propertyId);
}

/**
 * Live CRM Matching workspace (Închirieri / Vânzări) powered by the 4-round Matching Engine.
 * Strictly isolates "rent" (Închirieri) and "sale" (Vânzări) data, configs, and decisions.
 * - Card view displays consolidated Cerere match cards in the classic CRM property card grid.
 * - Clicking a card opens the dedicated Matching Details page listing every matched property
 *   sorted descending by match score using the full 3-column comparison cards.
 */
export const OrgWorkspaceMatchingSection: React.FC<OrgWorkspaceMatchingSectionProps> = React.memo(
  ({
    activeTransactionSection,
    activeTab,
    onSelectTab,
    tenantId,
    leads = [],
    personal = [],
    leadAgentOptions,
    extraAgentNames = [],
    detailsCerereId: controlledDetailsCerereId,
    onChangeDetailsCerereId,
    onSelectRecordById,
    onSelectContact,
    onSelectAgentByName,
  }) => {
    const isRent = activeTransactionSection === "Inchiriere";
    const scope: MatchingScope = isRent ? "rent" : "sale";
    const txLabel = isRent ? "Închirieri" : "Vânzări";
    const payloadCacheKey = `${tenantId || "default"}:${scope}`;

    const [payload, setPayload] = useState<MatchingWorkspacePayload | null>(
      () => matchingWorkspacePayloadCache.get(payloadCacheKey) || null
    );
    const [isLoading, setIsLoading] = useState(
      () => !matchingWorkspacePayloadCache.has(payloadCacheKey)
    );
    const [error, setError] = useState<string | null>(null);
    const [reloadTick, setReloadTick] = useState(0);

    const [activeFilters, setActiveFilters] = useState<OlxLeadFilters>(() => ({
      ...DEFAULT_OLX_LEAD_FILTERS,
    }));
    const [sortOption, setSortOption] = useState<LeadListSortOption>("newest");
    const [isFilterOpen, setIsFilterOpen] = useState(false);
    const [viewMode, setViewMode] = useState<MatchingViewMode>("cards");
    const [updatingMatchKey, setUpdatingMatchKey] = useState<string | null>(null);
    const [isCreatingTestPair, setIsCreatingTestPair] = useState(false);
    const [internalDetailsCerereId, setInternalDetailsCerereId] = useState<string | null>(null);

    const isDetailsControlled = onChangeDetailsCerereId !== undefined;
    const detailsCerereId = isDetailsControlled
      ? (controlledDetailsCerereId ?? null)
      : internalDetailsCerereId;
    const setDetailsCerereId = useCallback(
      (nextId: string | null) => {
        if (onChangeDetailsCerereId) {
          onChangeDetailsCerereId(nextId);
        } else {
          setInternalDetailsCerereId(nextId);
        }
      },
      [onChangeDetailsCerereId]
    );

    const prevScopeRef = useRef<MatchingScope>(scope);

    // Reset scope-specific filters, details page & drawer ONLY when user actually switches Închirieri ↔ Vânzări
    // (never on initial remount after returning via Back from Contact/Staff/Record details)
    useEffect(() => {
      if (prevScopeRef.current === scope) return;
      prevScopeRef.current = scope;
      setActiveFilters({ ...DEFAULT_OLX_LEAD_FILTERS });
      setSortOption("newest");
      setIsFilterOpen(false);
      if (!isDetailsControlled) {
        setDetailsCerereId(null);
      }
      setPayload(matchingWorkspacePayloadCache.get(payloadCacheKey) || null);
    }, [scope, payloadCacheKey, isDetailsControlled, setDetailsCerereId]);

    // Close filter drawer when opening Matching Details
    useEffect(() => {
      if (detailsCerereId) {
        setIsFilterOpen(false);
      }
    }, [detailsCerereId]);

    // Fetch live workspace matches for the active scope
    useEffect(() => {
      const controller = new AbortController();
      const cached = matchingWorkspacePayloadCache.get(payloadCacheKey) || null;
      if (cached) {
        setPayload(cached);
        setIsLoading(false);
        matchingWorkspaceService.syncFromWorkspacePayload(tenantId, scope, cached);
      } else {
        setIsLoading(true);
      }
      setError(null);

      matchingWorkspaceService
        .fetchWorkspace(scope, { tenantId, signal: controller.signal })
        .then((data) => {
          if (!controller.signal.aborted) {
            matchingWorkspacePayloadCache.set(payloadCacheKey, data);
            setPayload(data);
          }
        })
        .catch((err) => {
          if (controller.signal.aborted || isAbortError(err)) return;
          if (!cached) {
            setError(
              err instanceof Error
                ? err.message
                : "Nu am putut încărca potrivirile de Matching."
            );
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsLoading(false);
          }
        });

      return () => controller.abort();
    }, [scope, tenantId, payloadCacheKey, reloadTick]);

    const scopeMatches = useMemo(() => {
      if (!payload || payload.scope !== scope) return [];
      return payload.matches;
    }, [payload, scope]);

    const scopeCereri = useMemo(() => {
      if (!payload || payload.scope !== scope) return [];
      return payload.cereri;
    }, [payload, scope]);

    const leadsById = useMemo(() => {
      const map = new Map<string, Lead>();
      for (const lead of leads) {
        if (lead?.id) map.set(lead.id, lead);
      }
      return map;
    }, [leads]);

    const filteredMatches = useMemo(() => {
      const ctx = { scope, leadsById, agentOptions: leadAgentOptions };
      return scopeMatches.filter((item) => matchesMatchingItemFilters(item, activeFilters, ctx));
    }, [scopeMatches, activeFilters, scope, leadsById, leadAgentOptions]);

    const countsByTab = useMemo(() => computeCountsByTab(filteredMatches), [filteredMatches]);

    const visibleMatches = useMemo(
      () => filteredMatches.filter((item) => item.workflowStatus === activeTab),
      [filteredMatches, activeTab]
    );

    // Consolidate multiple matched properties for the same Cerere into a single classic card
    const consolidatedCerereGroups = useMemo<ConsolidatedCerereMatchesGroup[]>(() => {
      const byCerere = new Map<string, MatchingWorkspaceMatchItem[]>();
      for (const match of visibleMatches) {
        const list = byCerere.get(match.cerereId);
        if (list) list.push(match);
        else byCerere.set(match.cerereId, [match]);
      }

      const groups: ConsolidatedCerereMatchesGroup[] = [];
      let fallbackSeq = 1;
      for (const [cerereId, items] of byCerere.entries()) {
        const sorted = items.slice().sort(compareMatchItemsByScoreDesc);
        if (sorted.length === 0) continue;
        const cerere = sorted[0].cerere;
        const matchingCode =
          cerere.matchingCode || resolveMatchingGroupCode(scope, cerere.code, fallbackSeq);
        fallbackSeq += 1;
        groups.push({
          cerereId,
          matchingCode,
          cerere,
          matches: sorted,
          topMatch: sorted[0],
        });
      }

      groups.sort((a, b) =>
        compareMatchingGroupsWithSort(a, b, sortOption, leadsById, compareMatchItemsByScoreDesc)
      );
      return groups;
    }, [visibleMatches, scope, sortOption, leadsById]);

    const groupedCerereMatches = useMemo(
      () => groupMatchingCerereGroups(consolidatedCerereGroups, sortOption, leadsById),
      [consolidatedCerereGroups, sortOption, leadsById]
    );

    const visibleNearMisses = useMemo(() => {
      if (!payload || payload.scope !== scope || !Array.isArray(payload.nearMisses)) return [];
      const ctx = { scope, leadsById, agentOptions: leadAgentOptions };
      return payload.nearMisses.filter((item) =>
        matchesMatchingItemFilters(item, activeFilters, ctx)
      );
    }, [payload, scope, activeFilters, leadsById, leadAgentOptions]);

    const activeFilterTags = useMemo(
      () => getActiveFilterTags(activeFilters, activeTransactionSection),
      [activeFilters, activeTransactionSection]
    );

    const activeFilterCount = useMemo(
      () => countActiveOlxFilters(activeFilters),
      [activeFilters]
    );

    const searchableItems = useMemo(
      () => buildMatchingSearchableLeads(scope, scopeCereri, leadsById),
      [scope, scopeCereri, leadsById]
    );

    const detailsCerereSummary = useMemo(() => {
      if (!detailsCerereId) return null;
      return (
        scopeCereri.find((c) => c.id === detailsCerereId) ||
        scopeMatches.find((m) => m.cerereId === detailsCerereId)?.cerere ||
        null
      );
    }, [detailsCerereId, scopeCereri, scopeMatches]);

    const detailsCerereAllMatches = useMemo(() => {
      if (!detailsCerereId) return [];
      return scopeMatches.filter((m) => m.cerereId === detailsCerereId);
    }, [detailsCerereId, scopeMatches]);

    const tabs = useMemo<SubmenuTabItem<MatchingStatusTab>[]>(
      () =>
        MATCHING_TAB_ORDER.map((id) => ({
          id,
          label: MATCHING_TAB_META[id].label,
          count: countsByTab[id],
        })),
      [countsByTab]
    );

    const handleChangeStatus = useCallback(
      async (match: MatchingWorkspaceMatchItem, nextStatus: MatchingWorkflowStatus) => {
        setUpdatingMatchKey(match.matchKey);
        try {
          const updated = await matchingWorkspaceService.updateDecision(scope, {
            cerereId: match.cerereId,
            propertyId: match.propertyId,
            status: nextStatus,
            tenantId,
          });
          setPayload((prev) => {
            if (!prev || prev.scope !== scope) return prev;
            const nextMatches = prev.matches.map((item) =>
              item.matchKey === match.matchKey
                ? {
                    ...item,
                    workflowStatus: updated.status,
                    decisionUpdatedAt: updated.updatedAt,
                  }
                : item
            );
            const nextPayload: MatchingWorkspacePayload = {
              ...prev,
              matches: nextMatches,
              countsByTab: computeCountsByTab(nextMatches),
            };
            matchingWorkspacePayloadCache.set(payloadCacheKey, nextPayload);
            matchingWorkspaceService.syncFromWorkspacePayload(tenantId, scope, nextPayload);
            return nextPayload;
          });
          toast.success(`Potrivirea ${match.property.code} a fost mutată în „${nextStatus}”.`);
        } catch (err) {
          toast.error(
            err instanceof Error ? err.message : "Nu am putut actualiza statusul potrivirii."
          );
        } finally {
          setUpdatingMatchKey(null);
        }
      },
      [scope, tenantId, payloadCacheKey]
    );

    const handleCreateTestPair = useCallback(
      async (bandId: MatchingScoreBandId) => {
        if (isCreatingTestPair) return;
        setIsCreatingTestPair(true);
        try {
          const created = await createMatchingTestPair(scope, tenantId, bandId);
          matchingWorkspaceService.invalidateCounts();
          setActiveFilters({ ...DEFAULT_OLX_LEAD_FILTERS });
          setSortOption("newest");
          setDetailsCerereId(null);
          onSelectTab("Noi");
          setReloadTick((prev) => prev + 1);
          toast.success(
            `Pereche test creată (${created.bandLabel}): ${created.cerereCode} cu ${created.propertyCode}.`
          );
        } catch (err) {
          toast.error(
            err instanceof Error
              ? err.message
              : "Nu am putut crea perechea de test pentru Matching."
          );
        } finally {
          setIsCreatingTestPair(false);
        }
      },
      [isCreatingTestPair, onSelectTab, scope, setDetailsCerereId, tenantId]
    );

    const handleOpenDetailsForGroup = useCallback(
      (group: ConsolidatedCerereMatchesGroup) => {
        setDetailsCerereId(group.cerereId);
      },
      [setDetailsCerereId]
    );

    const handleToggleFilter = useCallback(() => {
      setIsFilterOpen((prev) => !prev);
    }, []);

    const handleCloseFilter = useCallback(() => {
      setIsFilterOpen(false);
    }, []);

    const handleResetFilter = useCallback(() => {
      setActiveFilters({ ...DEFAULT_OLX_LEAD_FILTERS });
      setSortOption("newest");
    }, []);

    const handleSelectDrawerItem = useCallback(
      (item: Lead) => {
        setIsFilterOpen(false);
        if (item?.id) {
          setDetailsCerereId(item.id);
        }
      },
      [setDetailsCerereId]
    );

    const isShowingDetails = Boolean(detailsCerereId && (detailsCerereSummary || isLoading));
    const detailsMatchingCode = detailsCerereSummary
      ? detailsCerereSummary.matchingCode ||
        resolveMatchingGroupCode(scope, detailsCerereSummary.code)
      : "";

    const activeMeta = MATCHING_TAB_META[activeTab];
    const totalEligibleCount = filteredMatches.length;

    return (
      <div className="relative flex-1 min-h-0 w-full h-full overflow-hidden">
        {/* Layer 1: Matching List / Map View */}
        <motion.div
          initial={false}
          animate={{ x: isShowingDetails ? "-100%" : "0%" }}
          transition={pageSlideTransition}
          className={`absolute inset-0 w-full h-full flex flex-col bg-gray-50 overflow-hidden will-change-transform ${
            isShowingDetails ? "pointer-events-none" : ""
          }`}
        >
          <MolPageHeaderBar
            icon={<GitCompareArrows size={16} className="text-brand-gold" />}
            title={`Matching — ${txLabel}`}
            totalCount={totalEligibleCount}
            countSuffix="eligibile"
            rightSlot={
              <div className="flex items-center gap-2.5">
                {payload && payload.scope === scope && (
                  <span className="hidden md:inline text-[13px] sm:text-[11px] text-gray-500 tabular-nums">
                    {payload.cereri.length} cereri · {payload.propertiesCount} proprietăți · Config v
                    {payload.configVersion}
                  </span>
                )}
                <MolMatchingTestPairSplitButton
                  txLabel={txLabel}
                  isCreating={isCreatingTestPair}
                  disabled={isLoading}
                  onCreateTestPair={handleCreateTestPair}
                />
                <button
                  type="button"
                  onClick={() => setReloadTick((prev) => prev + 1)}
                  disabled={isLoading}
                  className="h-[40px] sm:h-7 px-2.5 rounded-lg border border-gray-200 bg-white text-[14px] sm:text-[11.5px] font-medium text-brand-navy hover:bg-gray-50 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  title="Recalculează potrivirile cu datele curente din CRM"
                >
                  <RefreshCw size={12} className={isLoading ? "animate-spin text-brand-gold" : ""} />
                  <span>Actualizează</span>
                </button>
              </div>
            }
          />

          <MolPageSubmenuBar surface="transparent">
            <MolSubmenuTabs<MatchingStatusTab>
              activeId={activeTab}
              onSelect={onSelectTab}
              tabs={tabs}
              mobileDropdown
              mobileAriaLabel="Filtrează potrivirile după status"
            />

            <div
              className={`flex items-center justify-end gap-2 ${
                activeFilterTags.length > 0 ? "flex-1 min-w-0" : "shrink-0"
              }`}
            >
              <ActiveFilterTagsBar
                tags={activeFilterTags}
                onRemoveTag={(tag) => setActiveFilters((prev) => tag.remove(prev))}
                onOpenDrawer={() => setIsFilterOpen(true)}
              />

              <MolFilterTriggerButton
                isOpen={isFilterOpen}
                activeCount={activeFilterCount}
                title="Filtrare matching"
                onClick={handleToggleFilter}
              />

              <div
                className="inline-flex items-center h-[32px] sm:h-7 p-0.5 rounded-md border border-gray-200 bg-gray-50 shrink-0"
                role="group"
                aria-label="Mod de afișare Matching"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("cards")}
                  title="Vizualizare Carduri"
                  aria-label="Vizualizare Carduri"
                  className={`h-6 w-6 inline-flex items-center justify-center rounded transition-colors cursor-pointer ${
                    viewMode === "cards"
                      ? "bg-brand-navy text-white"
                      : "text-gray-600 hover:text-brand-navy"
                  }`}
                >
                  <LayoutGrid size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  title="Vizualizare Tabel"
                  aria-label="Vizualizare Tabel"
                  className={`h-6 w-6 inline-flex items-center justify-center rounded transition-colors cursor-pointer ${
                    viewMode === "table"
                      ? "bg-brand-navy text-white"
                      : "text-gray-600 hover:text-brand-navy"
                  }`}
                >
                  <Table2 size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("map")}
                  title="Vizualizare Hartă"
                  aria-label="Vizualizare Hartă"
                  className={`h-6 w-6 inline-flex items-center justify-center rounded transition-colors cursor-pointer ${
                    viewMode === "map"
                      ? "bg-brand-navy text-white"
                      : "text-gray-600 hover:text-brand-navy"
                  }`}
                >
                  <MapIcon size={13} className={viewMode === "map" ? "text-brand-gold" : ""} />
                </button>
              </div>
            </div>
          </MolPageSubmenuBar>

          <OlxLeadDrawer
            isOpen={isFilterOpen}
            mode="filter"
            pageContext="Matching"
            onClose={handleCloseFilter}
            filters={activeFilters}
            onChange={setActiveFilters}
            onReset={handleResetFilter}
            searchableItems={searchableItems}
            onSelectSearchItem={handleSelectDrawerItem}
            staffMembers={personal}
            extraAgentNames={extraAgentNames}
            sortOption={sortOption}
            onSortChange={setSortOption}
            transactionSection={activeTransactionSection}
          />

          {/* Main Content Area */}
          <div
            className={`flex-1 ${
              viewMode === "map"
                ? "overflow-y-auto lg:overflow-hidden px-4 sm:px-6 py-4"
                : "overflow-hidden relative"
            }`}
          >
            {isLoading ? (
              viewMode === "table" ? (
                <div className="p-6 h-full overflow-hidden">
                  <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs">
                    <div className="h-[48px] sm:h-10 bg-gray-50/80 border-b border-gray-200 animate-pulse" />
                    {[0, 1, 2, 3, 4].map((idx) => (
                      <div
                        key={idx}
                        className="h-13 border-b border-gray-100 last:border-b-0 bg-white animate-pulse"
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className={`p-4 ${RESPONSIVE_CARD_GRID_COLS} gap-4`}>
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="h-52 rounded-xl bg-white border border-gray-200 animate-pulse"
                    />
                  ))}
                </div>
              )
            ) : error ? (
              <div className="h-full flex flex-col items-center justify-center text-center gap-3 p-6">
                <AlertCircle size={24} className="text-rose-600" />
                <p className="text-[14px] sm:text-sm font-medium text-brand-navy">{error}</p>
                <button
                  type="button"
                  onClick={() => setReloadTick((prev) => prev + 1)}
                  className="h-[44px] sm:h-8 px-4 rounded-lg bg-brand-navy text-white text-[13px] sm:text-xs font-medium hover:bg-brand-navy-hover transition-colors cursor-pointer"
                >
                  Reîncearcă
                </button>
              </div>
            ) : visibleMatches.length === 0 &&
              (viewMode !== "map" ||
                (visibleNearMisses.length === 0 &&
                  (!payload?.zoneSupplyDemand || payload.zoneSupplyDemand.length === 0))) ? (
              <div className="h-full flex items-center justify-center px-4">
                <MolEmptyState
                  icon={<GitCompareArrows size={20} />}
                  title={activeMeta.emptyTitle}
                  description={activeMeta.emptySubtitle}
                />
              </div>
            ) : viewMode === "map" ? (
              <Suspense
                fallback={
                  <div className="h-full min-h-[540px] rounded-xl bg-white border border-gray-200 animate-pulse" />
                }
              >
                <LazyOrgMatchingRadarMap
                  scope={scope}
                  visibleMatches={visibleMatches}
                  nearMisses={visibleNearMisses}
                  allCereri={scopeCereri}
                  zoneSupplyDemand={payload?.zoneSupplyDemand || []}
                  updatingMatchKey={updatingMatchKey}
                  onChangeStatus={handleChangeStatus}
                  onOpenRecord={onSelectRecordById}
                  onOpenCerereDetails={setDetailsCerereId}
                />
              </Suspense>
            ) : (
              <OrgMatchingListView
                groupedMatches={groupedCerereMatches}
                viewMode={viewMode === "table" ? "table" : "cards"}
                leadsById={leadsById}
                onOpenDetails={handleOpenDetailsForGroup}
                onOpenRecord={onSelectRecordById}
                onSelectContact={onSelectContact}
                onSelectAgentByName={onSelectAgentByName}
              />
            )}
          </div>
        </motion.div>

        {/* Layer 2: Matching Details View — same slide transition as Cereri / Property detail pages */}
        <AnimatePresence initial={false}>
          {isShowingDetails && (
            <motion.div
              key={`matching-detail-${detailsCerereId}`}
              initial={{ x: "100%" }}
              animate={{ x: "0%" }}
              exit={{ x: "100%" }}
              transition={pageSlideTransition}
              className="absolute inset-0 w-full h-full bg-gray-50 overflow-hidden flex flex-col z-20 will-change-transform"
            >
              {detailsCerereSummary ? (
                <OrgMatchingDetailsPage
                  txLabel={txLabel}
                  scope={scope}
                  matchingCode={detailsMatchingCode}
                  cerere={detailsCerereSummary}
                  allCerereMatches={detailsCerereAllMatches}
                  activeTab={activeTab}
                  onSelectTab={onSelectTab}
                  updatingMatchKey={updatingMatchKey}
                  onBack={() => setDetailsCerereId(null)}
                  onChangeStatus={handleChangeStatus}
                  onOpenRecord={onSelectRecordById}
                  onOpenContact={onSelectContact}
                  onOpenAgent={onSelectAgentByName}
                />
              ) : (
                <div className="flex flex-col h-full overflow-hidden p-4 sm:p-6 gap-4">
                  <div className="h-[48px] sm:h-10 rounded-lg bg-white border border-gray-200 animate-pulse" />
                  <div className="h-64 rounded-xl bg-white border border-gray-200 animate-pulse" />
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }
);

OrgWorkspaceMatchingSection.displayName = "OrgWorkspaceMatchingSection";
