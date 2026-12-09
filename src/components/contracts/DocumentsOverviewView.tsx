import React, { useEffect, useMemo, useState } from "react";
import {
  FileSignature,
  FileCheck2,
  Eye,
  Printer,
  Download,
  Users,
  FileText,
  Sparkles,
  Loader2,
  X,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import toast from "react-hot-toast";
import { MolPageHeaderBar } from "../../ui/molecules/common/mol_page-header-bar";
import { ContractPdfPreview } from "./ContractPdfPreview";
import { GeneratedContractsTable } from "./GeneratedContractsView";
import { useLiveContractStatusSync } from "./useLiveContractStatusSync";
import {
  contractsService,
  downloadPdfFromBase64,
  printPdfFromBase64,
} from "../../services/contractsService";
import {
  getRequiredSignerSlotsFromTemplate,
  getTemplateDynamicFields,
  type ContractTemplate,
  type GeneratedContract,
} from "../../types/contracts";

export interface DocumentsOverviewViewProps {
  templates: ContractTemplate[];
  contracts: GeneratedContract[];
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
  agencyName = "",
  onUseContract,
  onResumeDraft,
  onGoToTemplates,
  onGoToGenerated,
}) => {
  const [quickViewTemplate, setQuickViewTemplate] = useState<ContractTemplate | null>(null);
  const [previewPdfBase64, setPreviewPdfBase64] = useState<string | null>(null);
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

  useEffect(() => {
    let cancelled = false;
    if (!quickViewTemplate) {
      setPreviewPdfBase64(null);
      return;
    }

    const loadPreview = async () => {
      setLoadingPreview(true);
      try {
        const res = await contractsService.renderPdf({
          title: quickViewTemplate.name,
          documentType: quickViewTemplate.documentType,
          documentCode: quickViewTemplate.templateCode,
          agencyName,
          blocks: quickViewTemplate.blocks || [],
          signatureFields: quickViewTemplate.signatureFields || [],
          showSignaturePlaceholders: true,
        });
        if (!cancelled) {
          setPreviewPdfBase64(res.pdfBase64);
        }
      } catch (err: any) {
        if (!cancelled) {
          toast.error(err?.message || "Nu s-a putut încărca previzualizarea PDF.");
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
  }, [quickViewTemplate, agencyName]);

  const handlePrintTemplate = async (tpl: ContractTemplate) => {
    const key = `print-${tpl.id || tpl.templateCode}`;
    setBusyActionId(key);
    try {
      const res = await contractsService.renderPdf({
        title: tpl.name,
        documentType: tpl.documentType,
        documentCode: tpl.templateCode,
        agencyName,
        blocks: tpl.blocks || [],
        signatureFields: tpl.signatureFields || [],
        showSignaturePlaceholders: true,
      });
      printPdfFromBase64(res.pdfBase64);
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
      const res = await contractsService.renderPdf({
        title: tpl.name,
        documentType: tpl.documentType,
        documentCode: tpl.templateCode,
        agencyName,
        blocks: tpl.blocks || [],
        signatureFields: tpl.signatureFields || [],
        showSignaturePlaceholders: true,
      });
      downloadPdfFromBase64(res.pdfBase64, `${tpl.templateCode}_${tpl.name}.pdf`);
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
        icon={<FileSignature size={16} className="text-[#BE9662] shrink-0" />}
        title="Documente"
        titleClassName="text-gray-900"
        totalCount={contracts.length}
        rightSlot={
          <button
            type="button"
            onClick={handleSyncStatuses}
            disabled={syncing}
            className="h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw
              size={13}
              className={syncing ? "animate-spin text-[#BE9662]" : "text-gray-500"}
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
              <FileSignature size={14} className="text-[#BE9662]" />
              <h2 className="font-title text-[13px] font-semibold text-[#051D35]">Șabloane</h2>
              <span className="px-1.5 py-0.5 rounded bg-gray-200/80 text-gray-700 text-[10px] font-semibold tabular-nums">
                {templates.length}
              </span>
            </div>

            {templates.length > 0 && (
              <button
                type="button"
                onClick={onGoToTemplates}
                className="text-xs font-medium text-[#051D35] hover:text-[#BE9662] flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span>Vezi toate șabloanele</span>
                <ArrowRight size={13} />
              </button>
            )}
          </div>

          {visibleTemplates.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center bg-white rounded-xl border border-gray-200 p-8">
              <div className="w-10 h-10 rounded-full bg-gray-100 text-[#BE9662] flex items-center justify-center mb-2.5">
                <FileSignature size={18} />
              </div>
              <h3 className="font-title text-sm font-semibold text-gray-900">
                Niciun șablon configurat
              </h3>
              <p className="text-xs text-gray-500 mt-1 max-w-md">
                Șabloanele de contract sunt configurate de administratorul agenției.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleTemplates.map((tpl) => {
                const uniqueSignersCount = getRequiredSignerSlotsFromTemplate(
                  tpl.blocks || [],
                  tpl.signatureFields
                ).length;
                const dynamicFieldsCount = getTemplateDynamicFields(tpl).length;
                const isPrinting = busyActionId === `print-${tpl.id || tpl.templateCode}`;
                const isDownloading = busyActionId === `dl-${tpl.id || tpl.templateCode}`;

                return (
                  <div
                    key={tpl.id || tpl.templateCode}
                    className="bg-white rounded-xl border border-gray-200 hover:border-[#BE9662]/60 shadow-xs hover:shadow-md transition-all flex flex-col overflow-hidden group"
                  >
                    <div className="px-4 py-3 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#051D35]/5 text-[#051D35] border border-[#051D35]/15 text-[11px] font-semibold tabular-nums shrink-0">
                          <FileSignature size={11} className="text-[#051D35]/60 shrink-0" />
                          <span>{tpl.templateCode.replace(/^#+/, "")}</span>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#BE9662]/12 text-[#8B6B3F] border border-[#BE9662]/25 text-[11px] font-medium truncate">
                          {tpl.documentType}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setQuickViewTemplate(tpl);
                        }}
                        title="Previzualizare rapidă (Quick View)"
                        className="p-1.5 rounded-md text-gray-400 hover:text-[#051D35] hover:bg-gray-200/70 transition-colors cursor-pointer shrink-0"
                      >
                        <Eye size={15} />
                      </button>
                    </div>

                    <div
                      onClick={() => setQuickViewTemplate(tpl)}
                      className="p-4 flex-1 cursor-pointer hover:bg-gray-50/40 transition-colors"
                    >
                      <h3 className="font-title text-sm font-semibold text-gray-900 group-hover:text-[#051D35] line-clamp-2 leading-snug">
                        {tpl.name}
                      </h3>

                      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-gray-500">
                        <span className="inline-flex items-center gap-1">
                          <Users size={12} className="text-[#BE9662]" />
                          {uniqueSignersCount || 1}{" "}
                          {(uniqueSignersCount || 1) === 1 ? "semnatar" : "semnatari"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <FileText size={12} className="text-gray-400" />
                          {tpl.pageCount || 1} {(tpl.pageCount || 1) === 1 ? "pagină" : "pagini"}
                        </span>
                        {dynamicFieldsCount > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Sparkles size={11} className="text-[#BE9662]" />
                            {dynamicFieldsCount}{" "}
                            {dynamicFieldsCount === 1 ? "câmp dinamic" : "câmpuri dinamice"}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="px-4 py-3 border-t border-gray-100 bg-white flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onUseContract(tpl)}
                        className="flex-1 h-8 px-3 rounded-md bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <FileSignature size={13} className="text-[#BE9662]" />
                        <span>Folosește contract</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handlePrintTemplate(tpl)}
                        disabled={busyActionId !== null}
                        title="Printează PDF șablon"
                        className="h-8 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        {isPrinting ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Printer size={13} />
                        )}
                        <span className="hidden sm:inline">Printează</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownloadTemplate(tpl)}
                        disabled={busyActionId !== null}
                        title="Descarcă PDF șablon"
                        className="h-8 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        {isDownloading ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Download size={13} />
                        )}
                        <span className="hidden sm:inline">Descarcă</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 2: Latest 8 Generated Contracts Table */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCheck2 size={14} className="text-[#BE9662]" />
              <h2 className="font-title text-[13px] font-semibold text-[#051D35]">
                Generate
              </h2>
              <span className="px-1.5 py-0.5 rounded bg-gray-200/80 text-gray-700 text-[10px] font-semibold tabular-nums">
                {contracts.length}
              </span>
            </div>

            {contracts.length > 0 && (
              <button
                type="button"
                onClick={onGoToGenerated}
                className="text-xs font-medium text-[#051D35] hover:text-[#BE9662] flex items-center gap-1 transition-colors cursor-pointer"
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

      {/* Quick View Side Drawer */}
      {quickViewTemplate && (
        <div className="fixed inset-0 z-[300] flex justify-end bg-black/30 backdrop-blur-xs">
          <div className="absolute inset-0" onClick={() => setQuickViewTemplate(null)} />

          <div className="relative z-10 w-[30%] min-w-[320px] max-w-[30%] bg-white h-full shadow-2xl border-l border-gray-200 flex flex-col">
            <div className="h-12 px-5 border-b border-gray-100 flex items-center justify-between shrink-0 bg-white">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-md bg-[#051D35]/5 border border-[#051D35]/15 flex items-center justify-center text-[#051D35] shrink-0">
                  <FileSignature size={14} />
                </span>
                <h3 className="text-[13px] font-semibold text-[#051D35] truncate">
                  {quickViewTemplate.name}
                </h3>
                <span className="inline-flex items-center gap-1 text-[11px] font-normal px-2 py-0.5 rounded bg-[#051D35]/10 text-[#051D35] tabular-nums shrink-0">
                  <FileSignature size={11} className="text-[#051D35]/60 shrink-0" />
                  <span>{quickViewTemplate.templateCode.replace(/^#+/, "")}</span>
                </span>
              </div>

              <button
                type="button"
                onClick={() => setQuickViewTemplate(null)}
                className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer shrink-0"
                title="Închide meniul"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 bg-gray-100/70 custom-scrollbar">
              <ContractPdfPreview
                pdfBase64={previewPdfBase64}
                loading={loadingPreview}
                signatureFields={quickViewTemplate.signatureFields || []}
                showOverlayMarkers={false}
              />
            </div>

            <div className="p-4 border-t border-gray-200 bg-gray-50/80 shrink-0 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuickViewTemplate(null)}
                className="h-8 px-3 text-[12px] font-normal text-gray-600 hover:text-[#051D35] bg-white border border-gray-200 hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
              >
                Închide
              </button>
              <button
                type="button"
                onClick={() => {
                  const t = quickViewTemplate;
                  setQuickViewTemplate(null);
                  onUseContract(t);
                }}
                className="h-8 px-4 text-[12px] font-semibold bg-[#051D35] hover:bg-[#0a2b4a] text-white rounded-md transition-colors flex items-center gap-2 cursor-pointer shadow-xs"
              >
                <FileSignature size={14} className="text-[#BE9662]" />
                <span>Folosește contract</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
