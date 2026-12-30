import React, { useMemo } from "react";
import { GitCompareArrows } from "lucide-react";
import type { MatchingStatusTab } from "../../../components/Sidebar";
import {
  formatMatchingScorePercent,
  getMatchingScoreBand,
} from "../../../core/matching/cfg_matching-score-colors";
import { resolveMatchingGroupCode } from "../../../core/matching/svc_matching-extractor";
import type {
  MatchingScope,
  MatchingWorkflowStatus,
  MatchingWorkspaceCerereSummary,
  MatchingWorkspaceMatchItem,
} from "../../../core/matching/typ_matching";
import { MolDetailHeaderBar } from "../../molecules/common/mol_detail-header-bar";
import { MolEmptyState } from "../../molecules/common/mol_empty-state";
import { MolPageSubmenuBar } from "../../molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs, type SubmenuTabItem } from "../../molecules/common/mol_submenu-tabs";
import {
  MolMatchingResultCard,
  type MatchingContactClickPayload,
} from "../../molecules/matching/mol_matching-result-card";

const MATCHING_TAB_ORDER: readonly MatchingStatusTab[] = [
  "Noi",
  "Propuse",
  "Vizionare",
  "Respinse",
];

export interface OrgMatchingDetailsPageProps {
  txLabel: string;
  scope: MatchingScope;
  matchingCode?: string;
  cerere: MatchingWorkspaceCerereSummary;
  /** All eligible matches across all tabs for this Cerere */
  allCerereMatches: MatchingWorkspaceMatchItem[];
  activeTab: MatchingStatusTab;
  onSelectTab: (tab: MatchingStatusTab) => void;
  updatingMatchKey: string | null;
  onBack: () => void;
  onChangeStatus: (match: MatchingWorkspaceMatchItem, nextStatus: MatchingWorkflowStatus) => void;
  onOpenRecord?: (recordId: string) => void;
  onOpenContact?: (payload: MatchingContactClickPayload) => void;
  onOpenAgent?: (agentName: string, fallbackRecordId?: string, agentId?: string) => void;
}

/**
 * Dedicated Matching Details page for a consolidated Cerere card.
 * Uses the standardized 42px `MolDetailHeaderBar` layout matching Detalii cerere,
 * with the RM/SM matching ID badge, Cerere title, and matching property cards
 * sorted from highest match % to lowest match %.
 */
export const OrgMatchingDetailsPage: React.FC<OrgMatchingDetailsPageProps> = React.memo(
  ({
    txLabel,
    scope,
    matchingCode: explicitMatchingCode,
    cerere,
    allCerereMatches,
    activeTab,
    onSelectTab,
    updatingMatchKey,
    onBack,
    onChangeStatus,
    onOpenRecord,
    onOpenContact,
    onOpenAgent,
  }) => {
    const countsByTab = useMemo(() => {
      const counts: Record<MatchingWorkflowStatus, number> = {
        Noi: 0,
        Propuse: 0,
        Vizionare: 0,
        Respinse: 0,
      };
      for (const item of allCerereMatches) {
        counts[item.workflowStatus] += 1;
      }
      return counts;
    }, [allCerereMatches]);

    const sortedTabMatches = useMemo(() => {
      return allCerereMatches
        .filter((item) => item.workflowStatus === activeTab)
        .slice()
        .sort((a, b) => {
          const scoreA = a.evaluation.overallScore ?? -1;
          const scoreB = b.evaluation.overallScore ?? -1;
          if (scoreB !== scoreA) return scoreB - scoreA;
          if (b.evaluation.totalMatchedAttributes !== a.evaluation.totalMatchedAttributes) {
            return b.evaluation.totalMatchedAttributes - a.evaluation.totalMatchedAttributes;
          }
          return (a.property.code || a.propertyId).localeCompare(b.property.code || b.propertyId);
        });
    }, [allCerereMatches, activeTab]);

    const tabs = useMemo<SubmenuTabItem<MatchingStatusTab>[]>(
      () =>
        MATCHING_TAB_ORDER.map((id) => ({
          id,
          label: id,
          count: countsByTab[id],
        })),
      [countsByTab]
    );

    const matchingCode =
      explicitMatchingCode ||
      cerere.matchingCode ||
      resolveMatchingGroupCode(scope, cerere.code);
    const bestScore = sortedTabMatches[0]?.evaluation.overallScore ?? null;
    const bestScoreBand = getMatchingScoreBand(bestScore);

    return (
      <div className="flex flex-col h-full overflow-hidden">
        {/* Standardized simple detail header matching Detalii cerere */}
        <MolDetailHeaderBar
          sticky={false}
          zClass="z-30"
          onBack={onBack}
          backTitle={`Înapoi la Matching — ${txLabel}`}
          centerSlot={
            <div className="flex items-center gap-2.5 min-w-0 flex-1 px-4">
              <span
                className="table-id-badge shrink-0 select-text"
                title={`ID Matching ${matchingCode}`}
              >
                <GitCompareArrows size={11} className="text-gray-400 shrink-0" />
                <span>{matchingCode}</span>
              </span>

              <div className="flex-1 min-w-0 flex items-center gap-2">
                <h2
                  className="font-title text-[15px] sm:text-[13px] font-semibold text-gray-900 truncate tracking-tight leading-tight"
                  title={cerere.title}
                >
                  {cerere.title}
                </h2>
              </div>
            </div>
          }
          rightSlot={
            bestScore !== null ? (
              <div className="flex items-center gap-2.5 px-4 h-full shrink-0">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded border text-[13px] sm:text-[11px] font-semibold tabular-nums shrink-0 ${bestScoreBand.badgeClass}`}
                  title={`Potrivire maximă în tab-ul ${activeTab}`}
                >
                  {formatMatchingScorePercent(bestScore)}
                </span>
              </div>
            ) : undefined
          }
        />

        {/* Cerere-scoped Status Tabs */}
        <MolPageSubmenuBar variant="detail" surface="transparent">
          <MolSubmenuTabs<MatchingStatusTab>
            size="detail"
            activeId={activeTab}
            onSelect={onSelectTab}
            tabs={tabs}
            mobileDropdown
            mobileLabel="Status curent:"
            mobileAriaLabel="Filtrează proprietățile potrivite după status"
          />
          <div className="ml-auto hidden sm:flex items-center text-[13px] sm:text-[11px] text-gray-500 tabular-nums shrink-0">
            {sortedTabMatches.length}{" "}
            {sortedTabMatches.length === 1 ? "proprietate potrivită" : "proprietăți potrivite"} ·
            sortate descrescător după potrivire
          </div>
        </MolPageSubmenuBar>

        {/* Matching Property Detail Cards (Sorted highest -> lowest %) */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 custom-scrollbar">
          {sortedTabMatches.length === 0 ? (
            <div className="h-full flex items-center justify-center">
              <MolEmptyState
                icon={<GitCompareArrows size={20} />}
                title={`Nicio proprietate în „${activeTab}”`}
                description={`Nu există proprietăți potrivite pentru ${matchingCode} în etapa „${activeTab}”. Poți schimba tab-ul de mai sus sau reveni la lista de Matching.`}
              />
            </div>
          ) : (
            <div className="space-y-3 max-w-6xl mx-auto pb-6">
              {sortedTabMatches.map((match) => (
                <MolMatchingResultCard
                  key={match.matchKey}
                  match={match}
                  isUpdating={updatingMatchKey === match.matchKey}
                  onChangeStatus={onChangeStatus}
                  onOpenRecord={onOpenRecord}
                  onOpenContact={onOpenContact}
                  onOpenAgent={onOpenAgent}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }
);

OrgMatchingDetailsPage.displayName = "OrgMatchingDetailsPage";
