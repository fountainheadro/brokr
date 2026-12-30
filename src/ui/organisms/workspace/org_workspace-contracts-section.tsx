import React, { Suspense, useCallback, useMemo } from "react";
import { lazyWithRetry } from "../../../utils/lazyWithRetry";
import type { ContractSubTab } from "../../../components/Sidebar";
import {
  isContractTemplateVisibleToRole,
  type ContractTemplate,
  type GeneratedContract,
} from "../../../types/contracts";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { buildFallbackTemplateFromDraft } from "../../../utils/homeWorkspaceUtils";

const DocumentsOverviewView = lazyWithRetry(() =>
  import("../../../components/contracts/DocumentsOverviewView").then((m) => ({
    default: m.DocumentsOverviewView,
  }))
);
const ContractTemplatesView = lazyWithRetry(() =>
  import("../../../components/contracts/ContractTemplatesView").then((m) => ({
    default: m.ContractTemplatesView,
  }))
);
const GeneratedContractsView = lazyWithRetry(() =>
  import("../../../components/contracts/GeneratedContractsView").then((m) => ({
    default: m.GeneratedContractsView,
  }))
);

export interface OrgWorkspaceContractsSectionProps {
  activeContractSubTab: ContractSubTab;
  contractTemplates: ContractTemplate[];
  generatedContracts: GeneratedContract[];
  totalTemplatesCount?: number;
  totalGeneratedContractsCount?: number;
  generatedContractTabCounts?: Record<string, number> | null;
  agencyName: string;
  isAdmin: boolean;
  hasMoreTemplates: boolean;
  isLoadingMoreTemplates: boolean;
  onLoadMoreTemplates: () => Promise<void>;
  hasMoreGeneratedContracts: boolean;
  isLoadingMoreGenerated: boolean;
  onLoadMoreGeneratedContracts: () => Promise<void>;
  onSelectContractSubTab: (subTab: ContractSubTab) => void;
  onUseTemplate: (template: ContractTemplate, draft: GeneratedContract | null) => void;
}

export const OrgWorkspaceContractsSection: React.FC<OrgWorkspaceContractsSectionProps> = React.memo(
  ({
    activeContractSubTab,
    contractTemplates,
    generatedContracts,
    totalTemplatesCount,
    totalGeneratedContractsCount,
    generatedContractTabCounts,
    agencyName,
    isAdmin,
    hasMoreTemplates,
    isLoadingMoreTemplates,
    onLoadMoreTemplates,
    hasMoreGeneratedContracts,
    isLoadingMoreGenerated,
    onLoadMoreGeneratedContracts,
    onSelectContractSubTab,
    onUseTemplate,
  }) => {
    const { tenantContext } = useTenantContext();

    const visibleTemplates = useMemo(
      () =>
        contractTemplates.filter((tpl) =>
          isContractTemplateVisibleToRole(tpl, tenantContext?.role)
        ),
      [contractTemplates, tenantContext?.role]
    );

    const hiddenLoadedCount = contractTemplates.length - visibleTemplates.length;
    const effectiveTotalTemplatesCount =
      hiddenLoadedCount > 0
        ? hasMoreTemplates
          ? Math.max(
              visibleTemplates.length,
              (totalTemplatesCount ?? contractTemplates.length) - hiddenLoadedCount
            )
          : visibleTemplates.length
        : totalTemplatesCount;

    const handleUseFreshTemplate = useCallback(
      (tpl: ContractTemplate) => {
        onUseTemplate(tpl, null);
      },
      [onUseTemplate]
    );

    const handleResumeDraft = useCallback(
      (draft: GeneratedContract) => {
        const matchedTpl = buildFallbackTemplateFromDraft(draft, contractTemplates);
        onUseTemplate(matchedTpl, draft);
      },
      [contractTemplates, onUseTemplate]
    );

    const handleGoToTemplates = useCallback(
      () => onSelectContractSubTab("Modele"),
      [onSelectContractSubTab]
    );

    const handleGoToGenerated = useCallback(
      () => onSelectContractSubTab("Documente generate"),
      [onSelectContractSubTab]
    );

    const handleLoadMoreTemplatesClick = useCallback(() => {
      void onLoadMoreTemplates();
    }, [onLoadMoreTemplates]);

    const handleLoadMoreGeneratedClick = useCallback(() => {
      void onLoadMoreGeneratedContracts();
    }, [onLoadMoreGeneratedContracts]);

    return (
      <Suspense fallback={null}>
        {activeContractSubTab === "Toate" ? (
          <DocumentsOverviewView
            templates={visibleTemplates}
            contracts={generatedContracts}
            totalTemplatesCount={effectiveTotalTemplatesCount}
            totalContractsCount={totalGeneratedContractsCount}
            agencyName={agencyName}
            onUseContract={handleUseFreshTemplate}
            onGoToTemplates={handleGoToTemplates}
            onGoToGenerated={handleGoToGenerated}
            onResumeDraft={handleResumeDraft}
          />
        ) : activeContractSubTab === "Documente generate" ? (
          <GeneratedContractsView
            contracts={generatedContracts}
            totalCount={totalGeneratedContractsCount}
            tabCounts={generatedContractTabCounts}
            agencyName={agencyName}
            onGoToTemplates={handleGoToTemplates}
            hasMore={hasMoreGeneratedContracts}
            isLoadingMore={isLoadingMoreGenerated}
            onLoadMore={handleLoadMoreGeneratedClick}
            onResumeDraft={handleResumeDraft}
          />
        ) : (
          <ContractTemplatesView
            templates={visibleTemplates}
            totalCount={effectiveTotalTemplatesCount}
            agencyName={agencyName}
            isAdmin={isAdmin}
            hasMore={hasMoreTemplates}
            isLoadingMore={isLoadingMoreTemplates}
            onLoadMore={handleLoadMoreTemplatesClick}
            onUseContract={handleUseFreshTemplate}
          />
        )}
      </Suspense>
    );
  }
);

OrgWorkspaceContractsSection.displayName = "OrgWorkspaceContractsSection";
