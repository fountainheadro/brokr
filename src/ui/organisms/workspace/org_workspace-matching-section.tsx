import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  GitCompareArrows,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import toast from "react-hot-toast";
import type { TransactionSection } from "../../../services/leadsService";
import type { MatchingStatusTab } from "../../../components/Sidebar";
import type {
  MatchingScope,
  MatchingWorkflowStatus,
  MatchingWorkspaceMatchItem,
  MatchingWorkspacePayload,
} from "../../../core/matching/typ_matching";
import { matchingWorkspaceService } from "../../../services/matchingWorkspaceService";
import { MolPageHeaderBar } from "../../molecules/common/mol_page-header-bar";
import { MolPageSubmenuBar } from "../../molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs, type SubmenuTabItem } from "../../molecules/common/mol_submenu-tabs";
import { MolEmptyState } from "../../molecules/common/mol_empty-state";
import { MolMatchingResultCard } from "../../molecules/matching/mol_matching-result-card";
import { OrgMatchingEvaluationModal } from "../matching/org_matching-evaluation-modal";
import { OrgMatchingDiagnosticsModal } from "../matching/org_matching-diagnostics-modal";

export interface OrgWorkspaceMatchingSectionProps {
  activeTransactionSection: TransactionSection;
  activeTab: MatchingStatusTab;
  onSelectTab: (tab: MatchingStatusTab) => void;
  tenantId?: string;
  onSelectRecordById?: (recordId: string) => void;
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

/**
 * Live CRM Matching workspace (Închirieri / Vânzări) powered by the 4-round Matching Engine.
 * Strictly isolates "rent" (Închirieri) and "sale" (Vânzări) data, configs, and decisions.
 */
export const OrgWorkspaceMatchingSection: React.FC<OrgWorkspaceMatchingSectionProps> = React.memo(
  ({ activeTransactionSection, activeTab, onSelectTab, tenantId, onSelectRecordById }) => {
    const isRent = activeTransactionSection === "Inchiriere";
    const scope: MatchingScope = isRent ? "rent" : "sale";
    const txLabel = isRent ? "Închirieri" : "Vânzări";

    const [payload, setPayload] = useState<MatchingWorkspacePayload | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [reloadTick, setReloadTick] = useState(0);

    const [selectedCerereId, setSelectedCerereId] = useState<string>("all");
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [updatingMatchKey, setUpdatingMatchKey] = useState<string | null>(null);
    const [inspectedMatch, setInspectedMatch] = useState<MatchingWorkspaceMatchItem | null>(null);
    const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);

    // Reset scope-specific filters & modals cleanly whenever user switches Închirieri ↔ Vânzări
    useEffect(() => {
      setSelectedCerereId("all");
      setSearchQuery("");
      setInspectedMatch(null);
      setIsDiagnosticsOpen(false);
    }, [scope]);

    // Fetch live workspace matches for the active scope
    useEffect(() => {
      const controller = new AbortController();
      setIsLoading(true);
      setError(null);

      matchingWorkspaceService
        .fetchWorkspace(scope, { tenantId, signal: controller.signal })
        .then((data) => {
          if (!controller.signal.aborted) {
            setPayload(data);
          }
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setError(
            err instanceof Error
              ? err.message
              : "Nu am putut încărca potrivirile de Matching."
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsLoading(false);
          }
        });

      return () => controller.abort();
    }, [scope, tenantId, reloadTick]);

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
    }, [cerereFilteredMatches, activeTab, searchQuery]);

    const selectedCerereSummary = useMemo(
      () => scopeCereri.find((c) => c.id === selectedCerereId) || null,
      [scopeCereri, selectedCerereId]
    );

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
            <div className="flex items-center gap-3">
              {payload && payload.scope === scope && (
                <span className="hidden md:inline text-[11px] text-gray-500 tabular-nums">
                  {payload.cereri.length} cereri · {payload.propertiesCount} proprietăți · Config v
                  {payload.configVersion}
                </span>
              )}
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
        </div>

        {/* Main Content Area */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {isLoading ? (
            <div className="space-y-3 max-w-6xl mx-auto">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-24 rounded-xl bg-white border border-gray-200 animate-pulse"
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
          ) : visibleMatches.length === 0 ? (
            <div className="h-full flex items-center justify-center">
              <MolEmptyState
                icon={<GitCompareArrows size={20} />}
                title={activeMeta.emptyTitle}
                description={activeMeta.emptySubtitle}
              />
            </div>
          ) : (
            <div className="space-y-3 max-w-6xl mx-auto pb-6">
              {visibleMatches.map((match) => (
                <MolMatchingResultCard
                  key={match.matchKey}
                  match={match}
                  isUpdating={updatingMatchKey === match.matchKey}
                  onChangeStatus={handleChangeStatus}
                  onInspectEvaluation={setInspectedMatch}
                  onOpenRecord={onSelectRecordById}
                />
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
          cerereId={selectedCerereSummary?.id || null}
          cerereLabel={selectedCerereSummary?.code}
          tenantId={tenantId}
          onClose={() => setIsDiagnosticsOpen(false)}
          onOpenRecord={onSelectRecordById}
        />
      </>
    );
  }
);

OrgWorkspaceMatchingSection.displayName = "OrgWorkspaceMatchingSection";
