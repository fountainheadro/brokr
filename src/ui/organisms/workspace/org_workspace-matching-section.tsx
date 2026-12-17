import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  GitCompareArrows,
  LayoutGrid,
  Map as MapIcon,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import toast from "react-hot-toast";
import type { TransactionSection } from "../../../services/leadsService";
import type { MatchingStatusTab } from "../../../components/Sidebar";
import type { MatchingScoreBandId } from "../../../core/matching/cfg_matching-score-colors";
import type {
  MatchingScope,
  MatchingWorkflowStatus,
  MatchingWorkspaceMatchItem,
  MatchingWorkspacePayload,
} from "../../../core/matching/typ_matching";
import { resolveMatchingGroupCode } from "../../../core/matching/svc_matching-extractor";
import { matchingWorkspaceService } from "../../../services/matchingWorkspaceService";
import { createMatchingTestPair } from "../../../services/matchingTestSeedService";
import { isAbortError } from "../../../lib/apiAuth";
import { RESPONSIVE_CARD_GRID_COLS } from "../../../utils/responsiveCardGrid";
import { MolPageHeaderBar } from "../../molecules/common/mol_page-header-bar";
import { MolPageSubmenuBar } from "../../molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs, type SubmenuTabItem } from "../../molecules/common/mol_submenu-tabs";
import { MolEmptyState } from "../../molecules/common/mol_empty-state";
import {
  MolMatchingCerereCard,
  type ConsolidatedCerereMatchesGroup,
} from "../../molecules/matching/mol_matching-cerere-card";
import { MolMatchingTestPairSplitButton } from "../../molecules/matching/mol_matching-test-pair-split-button";
import type { MatchingContactClickPayload } from "../../molecules/matching/mol_matching-result-card";
import { OrgMatchingDetailsPage } from "../matching/org_matching-details-page";
import { OrgMatchingEvaluationModal } from "../matching/org_matching-evaluation-modal";
import { OrgMatchingDiagnosticsModal } from "../matching/org_matching-diagnostics-modal";

const LazyOrgMatchingRadarMap = React.lazy(() =>
  import("../matching/org_matching-radar-map").then((m) => ({
    default: m.OrgMatchingRadarMap,
  }))
);

type MatchingViewMode = "cards" | "map";

// In-memory cache per tenant+scope so returning via Back to Matching Details renders immediately without flicker
const matchingWorkspacePayloadCache = new Map<string, MatchingWorkspacePayload>();

export interface OrgWorkspaceMatchingSectionProps {
  activeTransactionSection: TransactionSection;
  activeTab: MatchingStatusTab;
  onSelectTab: (tab: MatchingStatusTab) => void;
  tenantId?: string;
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

    const [selectedCerereId, setSelectedCerereId] = useState<string>("all");
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [viewMode, setViewMode] = useState<MatchingViewMode>("cards");
    const [updatingMatchKey, setUpdatingMatchKey] = useState<string | null>(null);
    const [isCreatingTestPair, setIsCreatingTestPair] = useState(false);
    const [internalDetailsCerereId, setInternalDetailsCerereId] = useState<string | null>(null);
    const [inspectedMatch, setInspectedMatch] = useState<MatchingWorkspaceMatchItem | null>(null);
    const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);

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

    // Reset scope-specific filters, details page & modals ONLY when user actually switches Închirieri ↔ Vânzări
    // (never on initial remount after returning via Back from Contact/Staff/Record details)
    useEffect(() => {
      if (prevScopeRef.current === scope) return;
      prevScopeRef.current = scope;
      setSelectedCerereId("all");
      setSearchQuery("");
      setDetailsCerereId(null);
      setInspectedMatch(null);
      setIsDiagnosticsOpen(false);
      setPayload(matchingWorkspacePayloadCache.get(payloadCacheKey) || null);
    }, [scope, payloadCacheKey, setDetailsCerereId]);

    // Fetch live workspace matches for the active scope
    useEffect(() => {
      const controller = new AbortController();
      const cached = matchingWorkspacePayloadCache.get(payloadCacheKey) || null;
      if (cached) {
        setPayload(cached);
        setIsLoading(false);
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

    const cerereFilteredMatches = useMemo(() => {
      if (selectedCerereId === "all") return scopeMatches;
      return scopeMatches.filter((item) => item.cerereId === selectedCerereId);
    }, [scopeMatches, selectedCerereId]);

    const countsByTab = useMemo(
      () => computeCountsByTab(cerereFilteredMatches),
      [cerereFilteredMatches]
    );

    const visibleMatches = useMemo(() => {
      const normalizedSearch = searchQuery.trim().toLowerCase();
      return cerereFilteredMatches.filter((item) => {
        if (item.workflowStatus !== activeTab) return false;
        if (!normalizedSearch) return true;
        const matchingCode =
          item.cerere.matchingCode || resolveMatchingGroupCode(scope, item.cerere.code);
        const haystack = [
          matchingCode,
          item.property.code,
          item.property.title,
          item.property.zone,
          item.property.price,
          item.cerere.code,
          item.cerere.title,
          item.cerere.clientName,
          item.cerere.zone,
          item.cerere.priceRange || item.cerere.price,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(normalizedSearch);
      });
    }, [cerereFilteredMatches, activeTab, searchQuery, scope]);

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

      groups.sort((a, b) => compareMatchItemsByScoreDesc(a.topMatch, b.topMatch));
      return groups;
    }, [visibleMatches, scope]);

    const visibleNearMisses = useMemo(() => {
      if (!payload || payload.scope !== scope || !Array.isArray(payload.nearMisses)) return [];
      const normalizedSearch = searchQuery.trim().toLowerCase();
      return payload.nearMisses.filter((item) => {
        if (selectedCerereId !== "all" && item.cerereId !== selectedCerereId) return false;
        if (!normalizedSearch) return true;
        const haystack = [
          item.property.code,
          item.property.title,
          item.property.zone,
          item.property.price,
          item.cerere.code,
          item.cerere.title,
          item.cerere.clientName,
          item.cerere.zone,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(normalizedSearch);
      });
    }, [payload, scope, selectedCerereId, searchQuery]);

    const selectedCerereSummary = useMemo(
      () => scopeCereri.find((c) => c.id === selectedCerereId) || null,
      [scopeCereri, selectedCerereId]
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
            return {
              ...prev,
              matches: nextMatches,
              countsByTab: computeCountsByTab(nextMatches),
            };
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
      [scope, tenantId]
    );

    const handleCreateTestPair = useCallback(
      async (bandId: MatchingScoreBandId) => {
        if (isCreatingTestPair) return;
        setIsCreatingTestPair(true);
        try {
          const created = await createMatchingTestPair(scope, tenantId, bandId);
          matchingWorkspaceService.invalidateCounts();
          setSelectedCerereId("all");
          setSearchQuery("");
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
      [isCreatingTestPair, onSelectTab, scope, tenantId]
    );

    const handleOpenDetailsForGroup = useCallback(
      (group: ConsolidatedCerereMatchesGroup) => {
        setDetailsCerereId(group.cerereId);
      },
      [setDetailsCerereId]
    );

    const diagnosticsCerere = detailsCerereSummary || selectedCerereSummary;

    // Prevent list flash while restoring Matching Details page on initial cold load
    if (detailsCerereId && !detailsCerereSummary && isLoading) {
      return (
        <div className="flex flex-col h-full overflow-hidden p-4 sm:p-6 gap-4">
          <div className="h-10 rounded-lg bg-white border border-gray-200 animate-pulse" />
          <div className="h-64 rounded-xl bg-white border border-gray-200 animate-pulse" />
        </div>
      );
    }

    // Dedicated Matching Details Page when a consolidated Cerere card is opened
    if (detailsCerereId && detailsCerereSummary) {
      const detailsMatchingCode =
        detailsCerereSummary.matchingCode ||
        resolveMatchingGroupCode(scope, detailsCerereSummary.code);

      return (
        <>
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
            onInspectEvaluation={setInspectedMatch}
            onOpenRecord={onSelectRecordById}
            onOpenContact={onSelectContact}
            onOpenAgent={onSelectAgentByName}
          />

          <OrgMatchingEvaluationModal
            match={inspectedMatch}
            onClose={() => setInspectedMatch(null)}
          />

          <OrgMatchingDiagnosticsModal
            isOpen={isDiagnosticsOpen}
            scope={scope}
            cerereId={diagnosticsCerere?.id || null}
            cerereLabel={diagnosticsCerere?.code}
            tenantId={tenantId}
            onClose={() => setIsDiagnosticsOpen(false)}
            onOpenRecord={onSelectRecordById}
          />
        </>
      );
    }

    const activeMeta = MATCHING_TAB_META[activeTab];
    const totalEligibleCount = cerereFilteredMatches.length;

    return (
      <>
        <MolPageHeaderBar
          icon={<GitCompareArrows size={16} className="text-[#BE9662]" />}
          title={`Matching — ${txLabel}`}
          totalCount={totalEligibleCount}
          countSuffix="eligibile"
          rightSlot={
            <div className="flex items-center gap-2.5">
              {payload && payload.scope === scope && (
                <span className="hidden md:inline text-[11px] text-gray-500 tabular-nums">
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
                className="h-7 px-2.5 rounded-lg border border-gray-200 bg-white text-[11.5px] font-medium text-[#051D35] hover:bg-gray-50 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                title="Recalculează potrivirile cu datele curente din CRM"
              >
                <RefreshCw size={12} className={isLoading ? "animate-spin text-[#BE9662]" : ""} />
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
          />
        </MolPageSubmenuBar>

        {/* Filter & Diagnostics Toolbar */}
        <div className="px-6 py-2.5 bg-gray-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
            <select
              aria-label="Filtrează după cerere"
              value={selectedCerereId}
              onChange={(e) => setSelectedCerereId(e.target.value)}
              className="h-8 max-w-xs w-full sm:w-auto px-2.5 rounded-lg border border-gray-200 bg-white text-[12px] text-[#051D35] focus:outline-none focus:ring-2 focus:ring-[#BE9662]/40"
            >
              <option value="all">Toate cererile active ({scopeCereri.length})</option>
              {scopeCereri.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.clientName || c.title} ({c.eligibleCount} eligibile)
                </option>
              ))}
            </select>

            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Caută cod, zonă, client..."
                className="w-full h-8 pl-8 pr-3 rounded-lg border border-gray-200 bg-white text-[12px] text-[#051D35] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#BE9662]/40"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {selectedCerereSummary && (
              <button
                type="button"
                onClick={() => setIsDiagnosticsOpen(true)}
                className="h-8 px-3 rounded-lg border border-gray-200 bg-white text-[11.5px] font-medium text-[#051D35] hover:bg-gray-50 transition-colors inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <ShieldAlert size={13} className="text-[#BE9662]" />
                <span>
                  Diagnostic eliminări ({selectedCerereSummary.eliminatedCount})
                </span>
              </button>
            )}

            {/* View Mode Switcher: Carduri | Hartă (Match Radar) */}
            <div
              role="group"
              aria-label="Mod de afișare Matching"
              className="h-8 p-0.5 rounded-lg border border-gray-200 bg-white inline-flex items-center gap-0.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`h-full px-2.5 rounded-md text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === "cards"
                    ? "bg-[#051D35] text-white shadow-2xs"
                    : "text-gray-600 hover:text-[#051D35] hover:bg-gray-50"
                }`}
                title="Afișare tip carduri"
              >
                <LayoutGrid size={12} />
                <span>Carduri</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("map")}
                className={`h-full px-2.5 rounded-md text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === "map"
                    ? "bg-[#051D35] text-white shadow-2xs"
                    : "text-gray-600 hover:text-[#051D35] hover:bg-gray-50"
                }`}
                title="Afișare interactivă pe hartă (Match Radar)"
              >
                <MapIcon size={12} className={viewMode === "map" ? "text-[#BE9662]" : ""} />
                <span>Hartă</span>
              </button>
            </div>
          </div>
        </div>

        {/* Main Content Area */}
        <div
          className={`flex-1 ${
            viewMode === "map"
              ? "overflow-y-auto lg:overflow-hidden px-4 sm:px-6 py-4"
              : "overflow-y-auto p-4 custom-scrollbar"
          }`}
        >
          {isLoading ? (
            <div className={`${RESPONSIVE_CARD_GRID_COLS} gap-4`}>
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-52 rounded-xl bg-white border border-gray-200 animate-pulse"
                />
              ))}
            </div>
          ) : error ? (
            <div className="h-full flex flex-col items-center justify-center text-center gap-3 py-12">
              <AlertCircle size={24} className="text-rose-600" />
              <p className="text-sm font-medium text-[#051D35]">{error}</p>
              <button
                type="button"
                onClick={() => setReloadTick((prev) => prev + 1)}
                className="h-8 px-4 rounded-lg bg-[#051D35] text-white text-xs font-medium hover:bg-[#0b2a4a] transition-colors cursor-pointer"
              >
                Reîncearcă
              </button>
            </div>
          ) : visibleMatches.length === 0 &&
            (viewMode === "cards" ||
              (visibleNearMisses.length === 0 &&
                (!payload?.zoneSupplyDemand || payload.zoneSupplyDemand.length === 0))) ? (
            <div className="h-full flex items-center justify-center">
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
                selectedCerereSummary={selectedCerereSummary}
                updatingMatchKey={updatingMatchKey}
                onChangeStatus={handleChangeStatus}
                onInspectEvaluation={setInspectedMatch}
                onOpenRecord={onSelectRecordById}
                onOpenCerereDetails={setDetailsCerereId}
              />
            </Suspense>
          ) : (
            <div className={`${RESPONSIVE_CARD_GRID_COLS} gap-4 pb-6`}>
              {consolidatedCerereGroups.map((group) => (
                <div key={group.cerereId} className="h-full">
                  <MolMatchingCerereCard
                    group={group}
                    onOpenDetails={handleOpenDetailsForGroup}
                    onOpenRecord={onSelectRecordById}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <OrgMatchingEvaluationModal
          match={inspectedMatch}
          onClose={() => setInspectedMatch(null)}
        />

        <OrgMatchingDiagnosticsModal
          isOpen={isDiagnosticsOpen}
          scope={scope}
          cerereId={diagnosticsCerere?.id || null}
          cerereLabel={diagnosticsCerere?.code}
          tenantId={tenantId}
          onClose={() => setIsDiagnosticsOpen(false)}
          onOpenRecord={onSelectRecordById}
        />
      </>
    );
  }
);

OrgWorkspaceMatchingSection.displayName = "OrgWorkspaceMatchingSection";
