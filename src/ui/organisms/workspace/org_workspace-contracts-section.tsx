import React, { Suspense, useCallback } from "react";
import { lazyWithRetry } from "../../../utils/lazyWithRetry";
import type { ContractSubTab } from "../../../components/Sidebar";
import type { ContractTemplate, GeneratedContract } from "../../../types/contracts";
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
            templates={contractTemplates}
            contracts={generatedContracts}
            agencyName={agencyName}
            onUseContract={handleUseFreshTemplate}
            onGoToTemplates={handleGoToTemplates}
            onGoToGenerated={handleGoToGenerated}
            onResumeDraft={handleResumeDraft}
          />
        ) : activeContractSubTab === "Documente generate" ? (
          <GeneratedContractsView
            contracts={generatedContracts}
            agencyName={agencyName}
            onGoToTemplates={handleGoToTemplates}
            hasMore={hasMoreGeneratedContracts}
            isLoadingMore={isLoadingMoreGenerated}
            onLoadMore={handleLoadMoreGeneratedClick}
            onResumeDraft={handleResumeDraft}
          />
        ) : (
          <ContractTemplatesView
            templates={contractTemplates}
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
