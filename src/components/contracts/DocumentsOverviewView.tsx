import React, { useEffect, useMemo, useState } from "react";
import {
  FileSignature,
  NotepadTextDashed,
  Signature,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import toast from "react-hot-toast";
import { MolPageHeaderBar } from "../../ui/molecules/common/mol_page-header-bar";
import { MolEmptyState } from "../../ui/molecules/common/mol_empty-state";
import { RESPONSIVE_CARD_GRID_COLS } from "../../utils/responsiveCardGrid";
import { ContractTemplateCard } from "./ContractTemplateCard";
import { TemplatePreviewDrawer } from "./TemplatePreviewDrawer";
import { GeneratedContractsTable } from "./GeneratedContractsView";
import { useLiveContractStatusSync } from "./useLiveContractStatusSync";
import {
  contractsService,
  downloadPdfFromBase64,
  printPdfFromBase64,
} from "../../services/contractsService";
import type {
  ContractTemplate,
  GeneratedContract,
} from "../../types/contracts";

export interface DocumentsOverviewViewProps {
  templates: ContractTemplate[];
  contracts: GeneratedContract[];
  totalTemplatesCount?: number;
  totalContractsCount?: number;
  agencyName?: string;
  onUseContract: (template: ContractTemplate) => void;
  onResumeDraft?: (contract: GeneratedContract) => void;
  onGoToTemplates: () => void;
  onGoToGenerated: () => void;
}

function getTimestampValue(raw: any): number {
  if (!raw) return 0;
  if (typeof raw === "number") return raw;
  if (typeof raw === "string") {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof raw === "object") {
    if (typeof raw.seconds === "number") return raw.seconds * 1000;
    if (typeof raw._seconds === "number") return raw._seconds * 1000;
    if (typeof raw.toMillis === "function") return raw.toMillis();
  }
  return 0;
}

export const DocumentsOverviewView: React.FC<DocumentsOverviewViewProps> = ({
  templates,
  contracts,
  totalTemplatesCount,
  totalContractsCount,
  agencyName = "",
  onUseContract,
  onResumeDraft,
  onGoToTemplates,
  onGoToGenerated,
}) => {
  const [quickViewTemplate, setQuickViewTemplate] = useState<ContractTemplate | null>(null);
  const [hydratedPreviewTemplate, setHydratedPreviewTemplate] = useState<ContractTemplate | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const { syncing, syncNow } = useLiveContractStatusSync(contracts);

  const visibleTemplates = useMemo(() => templates.slice(0, 3), [templates]);

  const latestContracts = useMemo(() => {
    const sorted = [...contracts].sort((a, b) => {
      const aTs =
        getTimestampValue(a.updatedAt) ||
        getTimestampValue(a.createdAt) ||
        getTimestampValue(a.signedAtUtc);
      const bTs =
        getTimestampValue(b.updatedAt) ||
        getTimestampValue(b.createdAt) ||
        getTimestampValue(b.signedAtUtc);
      return bTs - aTs;
    });
    return sorted.slice(0, 8);
  }, [contracts]);

  const resolveFullTemplate = async (tpl: ContractTemplate): Promise<ContractTemplate> => {
    if (Array.isArray(tpl.blocks) && tpl.blocks.length > 0) {
      return tpl;
    }
    if (!tpl.id) return tpl;
    try {
      const full = await contractsService.getTemplateById(tpl.id);
      if (full && Array.isArray(full.blocks) && full.blocks.length > 0) {
        return full;
      }
    } catch {
      // Fallback to provided template object
    }
    return tpl;
  };

  useEffect(() => {
    let cancelled = false;
    if (!quickViewTemplate) {
      setHydratedPreviewTemplate(null);
      setLoadingPreview(false);
      return;
    }

    if (Array.isArray(quickViewTemplate.blocks) && quickViewTemplate.blocks.length > 0) {
      setHydratedPreviewTemplate(quickViewTemplate);
      setLoadingPreview(false);
      return;
    }

    const loadPreview = async () => {
      setLoadingPreview(true);
      try {
        const hydrated = await resolveFullTemplate(quickViewTemplate);
        if (!cancelled) {
          setHydratedPreviewTemplate(hydrated);
        }
      } catch (err: any) {
        if (!cancelled) {
          setHydratedPreviewTemplate(quickViewTemplate);
          toast.error(err?.message || "Nu s-a putut încărca previzualizarea documentului.");
        }
      } finally {
        if (!cancelled) {
          setLoadingPreview(false);
        }
      }
    };

    loadPreview();
    return () => {
      cancelled = true;
    };
  }, [quickViewTemplate]);

  const handlePrintTemplate = async (tpl: ContractTemplate) => {
    const key = `print-${tpl.id || tpl.templateCode}`;
    setBusyActionId(key);
    try {
      const hydrated = await resolveFullTemplate(tpl);
      const res = await contractsService.renderPdf({
        title: hydrated.name,
        documentType: hydrated.documentType,
        documentCode: hydrated.templateCode,
        agencyName,
        blocks: hydrated.blocks || [],
        signatureFields: hydrated.signatureFields || [],
        showSignaturePlaceholders: true,
      });
      await printPdfFromBase64(res.pdfBase64, `${hydrated.templateCode}_${hydrated.name}`);
    } catch (err: any) {
      toast.error(err?.message || "Eroare la printarea modelului.");
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDownloadTemplate = async (tpl: ContractTemplate) => {
    const key = `dl-${tpl.id || tpl.templateCode}`;
    setBusyActionId(key);
    try {
      const hydrated = await resolveFullTemplate(tpl);
      const res = await contractsService.renderPdf({
        title: hydrated.name,
        documentType: hydrated.documentType,
        documentCode: hydrated.templateCode,
        agencyName,
        blocks: hydrated.blocks || [],
        signatureFields: hydrated.signatureFields || [],
        showSignaturePlaceholders: true,
      });
      downloadPdfFromBase64(res.pdfBase64, `${hydrated.templateCode}_${hydrated.name}.pdf`);
      toast.success("PDF-ul modelului a fost descărcat!");
    } catch (err: any) {
      toast.error(err?.message || "Eroare la descărcarea modelului.");
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSyncStatuses = () => {
    void syncNow(false);
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-gray-50 overflow-hidden">
      <MolPageHeaderBar
        icon={<FileSignature size={16} className="text-brand-gold shrink-0" />}
        title="Documente"
        titleClassName="text-gray-900"
        totalCount={totalContractsCount ?? contracts.length}
        rightSlot={
          <button
            type="button"
            onClick={handleSyncStatuses}
            disabled={syncing}
            className="h-[44px] sm:h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw
              size={13}
              className={syncing ? "animate-spin text-brand-gold" : "text-gray-500"}
            />
            <span>Actualizează statusuri</span>
          </button>
        }
      />

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Section 1: Maximum 3 Șabloane */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <NotepadTextDashed size={14} className="text-brand-gold" />
              <h2 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy">Șabloane</h2>
              <span className="px-1.5 py-0.5 rounded bg-gray-200/80 text-gray-700 text-[12px] sm:text-[10px] font-semibold tabular-nums">
                {totalTemplatesCount ?? templates.length}
              </span>
            </div>

            {templates.length > 0 && (
              <button
                type="button"
                onClick={onGoToTemplates}
                className="text-[13px] sm:text-xs font-medium text-brand-navy hover:text-brand-gold flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span>Vezi toate șabloanele</span>
                <ArrowRight size={13} />
              </button>
            )}
          </div>

          {visibleTemplates.length === 0 ? (
            <MolEmptyState
              icon={<NotepadTextDashed size={20} />}
              title="Niciun șablon momentan"
              description="Șabloanele de contract configurate de administratorul agenției vor apărea aici."
              compact
            />
          ) : (
            <div className={`${RESPONSIVE_CARD_GRID_COLS} gap-4`}>
              {visibleTemplates.map((tpl) => {
                const isPrinting = busyActionId === `print-${tpl.id || tpl.templateCode}`;
                const isDownloading = busyActionId === `dl-${tpl.id || tpl.templateCode}`;

                return (
                  <ContractTemplateCard
                    key={tpl.id || tpl.templateCode}
                    template={tpl}
                    isPrinting={isPrinting}
                    isDownloading={isDownloading}
                    busyDisabled={busyActionId !== null}
                    onOpenDetail={setQuickViewTemplate}
                    onQuickView={setQuickViewTemplate}
                    onUseContract={onUseContract}
                    onPrint={handlePrintTemplate}
                    onDownload={handleDownloadTemplate}
                  />
                );
              })}
            </div>
          )}
        </section>

        {/* Section 2: Latest 8 Generated Contracts Table */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Signature size={14} className="text-brand-gold" />
              <h2 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy">
                Generate
              </h2>
              <span className="px-1.5 py-0.5 rounded bg-gray-200/80 text-gray-700 text-[12px] sm:text-[10px] font-semibold tabular-nums">
                {totalContractsCount ?? contracts.length}
              </span>
            </div>

            {contracts.length > 0 && (
              <button
                type="button"
                onClick={onGoToGenerated}
                className="text-[13px] sm:text-xs font-medium text-brand-navy hover:text-brand-gold flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span>Vezi toate generate</span>
                <ArrowRight size={13} />
              </button>
            )}
          </div>

          <GeneratedContractsTable
            contracts={latestContracts}
            agencyName={agencyName}
            onResumeDraft={onResumeDraft}
            onGoToTemplates={onGoToTemplates}
            emptyCompact
          />
        </section>
      </div>

      {/* Quick View Side Drawer (standard fixed drawer width with fluid contract preview) */}
      {quickViewTemplate && (
        <TemplatePreviewDrawer
          template={
            hydratedPreviewTemplate && hydratedPreviewTemplate.id === quickViewTemplate.id
              ? hydratedPreviewTemplate
              : quickViewTemplate
          }
          loading={loadingPreview}
          onClose={() => setQuickViewTemplate(null)}
          onUseContract={onUseContract}
        />
      )}
    </div>
  );
};
