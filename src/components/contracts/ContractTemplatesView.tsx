import React, { useEffect, useMemo, useState } from "react";
import {
  FileSignature,
  NotepadTextDashed,
  Eye,
  Printer,
  Download,
  ArrowLeft,
  Users,
  FileText,
  Sparkles,
  Loader2,
  Search,
} from "lucide-react";
import toast from "react-hot-toast";
import { MolPageHeaderBar } from "../../ui/molecules/common/mol_page-header-bar";
import { MolEmptyState } from "../../ui/molecules/common/mol_empty-state";
import { AtmViewModeSelect, type ListViewMode } from "../../ui/atoms/common/atm_view-mode-select";
import { RESPONSIVE_CARD_GRID_COLS } from "../../utils/responsiveCardGrid";
import {
  AtmSortableTh,
  compareTableValues,
  toggleTableSort,
  type TableSortState,
} from "../../ui/atoms/common/atm_sortable-th";
import { AtmLoadMoreButton } from "../../ui/atoms/common/atm_load-more-button";
import { ContractResponsivePreview } from "./ContractResponsivePreview";
import { ContractTemplateCard } from "./ContractTemplateCard";
import { TemplatePreviewDrawer } from "./TemplatePreviewDrawer";
import {
  contractsService,
  downloadPdfFromBase64,
  printPdfFromBase64,
} from "../../services/contractsService";
import {
  detectTemplatePersonsConfig,
  getRequiredSignerSlotsFromTemplate,
  getTemplateDynamicFields,
  SIGNER_SLOT_COLORS,
  type ContractTemplate,
} from "../../types/contracts";

export interface ContractTemplatesViewProps {
  templates: ContractTemplate[];
  totalCount?: number;
  agencyName?: string;
  isAdmin?: boolean;
  onUseContract: (template: ContractTemplate) => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
}

export const ContractTemplatesView: React.FC<ContractTemplatesViewProps> = ({
  templates,
  totalCount,
  agencyName = "",
  onUseContract,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<ListViewMode>("cards");
  const [sortState, setSortState] = useState<
    TableSortState<"id" | "name" | "type" | "signers" | "pages" | "variables"> | null
  >(null);
  const [selectedDetailTemplate, setSelectedDetailTemplate] = useState<ContractTemplate | null>(null);
  const [quickViewTemplate, setQuickViewTemplate] = useState<ContractTemplate | null>(null);
  const [hydratedPreviewTemplate, setHydratedPreviewTemplate] = useState<ContractTemplate | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = !q
      ? templates
      : templates.filter(
          (t) =>
            (t.name || "").toLowerCase().includes(q) ||
            (t.documentType || "").toLowerCase().includes(q) ||
            (t.templateCode || "").toLowerCase().includes(q)
        );

    if (!sortState) return list;

    const { key, direction } = sortState;
    return [...list].sort((a, b) => {
      switch (key) {
        case "id":
          return compareTableValues(a.templateCode, b.templateCode, direction);
        case "name":
          return compareTableValues(a.name, b.name, direction);
        case "type":
          return compareTableValues(a.documentType, b.documentType, direction);
        case "signers": {
          const aCount = getRequiredSignerSlotsFromTemplate(a.blocks || [], a.signatureFields).length || 1;
          const bCount = getRequiredSignerSlotsFromTemplate(b.blocks || [], b.signatureFields).length || 1;
          return compareTableValues(aCount, bCount, direction);
        }
        case "pages":
          return compareTableValues(a.pageCount || 1, b.pageCount || 1, direction);
        case "variables":
          return compareTableValues(
            getTemplateDynamicFields(a).length,
            getTemplateDynamicFields(b).length,
            direction
          );
        default:
          return 0;
      }
    });
  }, [templates, searchQuery, sortState]);

  const handleSort = (key: "id" | "name" | "type" | "signers" | "pages" | "variables") => {
    setSortState((prev) => toggleTableSort(prev, key));
  };

  // Hydrate full template blocks whenever Quick View OR Detail View opens
  const activePreviewTemplate = selectedDetailTemplate || quickViewTemplate;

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
    if (!activePreviewTemplate) {
      setHydratedPreviewTemplate(null);
      setLoadingPreview(false);
      return;
    }

    if (Array.isArray(activePreviewTemplate.blocks) && activePreviewTemplate.blocks.length > 0) {
      setHydratedPreviewTemplate(activePreviewTemplate);
      setLoadingPreview(false);
      return;
    }

    const loadPreview = async () => {
      setLoadingPreview(true);
      try {
        const hydrated = await resolveFullTemplate(activePreviewTemplate);
        if (!cancelled) {
          setHydratedPreviewTemplate(hydrated);
        }
      } catch (err: any) {
        if (!cancelled) {
          setHydratedPreviewTemplate(activePreviewTemplate);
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
  }, [activePreviewTemplate]);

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

  // Dedicated Template Detail / Preview Page
  if (selectedDetailTemplate) {
    const resolvedDetailTemplate =
      hydratedPreviewTemplate && hydratedPreviewTemplate.id === selectedDetailTemplate.id
        ? hydratedPreviewTemplate
        : selectedDetailTemplate;
    const detectedDetail = detectTemplatePersonsConfig(resolvedDetailTemplate);
    const detailSlots = detectedDetail.enabledSigners;
    const fieldBySlot = new Map(
      (resolvedDetailTemplate.signatureFields || []).map((f) => [f.signerIndex, f])
    );
    const uniqueSigners = detailSlots.map((signerIndex) => ({
      signerIndex,
      label:
        detectedDetail.signerLabels[signerIndex] ||
        fieldBySlot.get(signerIndex)?.label ||
        `Persoana ${signerIndex}`,
      pageNumber: fieldBySlot.get(signerIndex)?.pageNumber,
    }));
    const detailDynamicFields = getTemplateDynamicFields(resolvedDetailTemplate);

    return (
      <div className="flex-1 flex flex-col h-full bg-gray-50 overflow-hidden">
        {/* Detail Header */}
        <div className="h-[64px] sm:h-14 shrink-0 bg-white border-b border-gray-200 pl-0 pr-4 md:px-6 flex items-center justify-between gap-3 md:gap-4">
          <div className="flex items-center gap-3 h-full min-w-0">
            <button
              type="button"
              onClick={() => setSelectedDetailTemplate(null)}
              title="Înapoi la Șabloane"
              aria-label="Înapoi la Șabloane"
              className="h-full aspect-square md:aspect-auto md:h-8 md:w-auto md:px-2.5 rounded-none md:rounded-md border-r border-gray-200 md:border bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft size={16} className="md:hidden text-gray-500" />
              <ArrowLeft size={14} className="hidden md:block" />
              <span className="hidden md:inline">Înapoi la Șabloane</span>
            </button>

            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-brand-navy/5 text-brand-navy border border-brand-navy/15 text-[13px] sm:text-[11px] font-semibold shrink-0 tabular-nums">
              <FileSignature size={11} className="text-brand-navy/60 shrink-0" />
              <span>{selectedDetailTemplate.templateCode.replace(/^#+/, "")}</span>
            </span>
            <span className="px-2 py-0.5 rounded bg-brand-gold/15 text-[#8B6B3F] text-[13px] sm:text-[11px] font-medium shrink-0">
              {selectedDetailTemplate.documentType}
            </span>
            <h1 className="font-title text-[14px] sm:text-sm font-semibold text-gray-900 truncate">
              {selectedDetailTemplate.name}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handlePrintTemplate(selectedDetailTemplate)}
              disabled={busyActionId !== null}
              className="h-[44px] sm:h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Printer size={13} />
              <span>Printează</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadTemplate(selectedDetailTemplate)}
              disabled={busyActionId !== null}
              className="h-[44px] sm:h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download size={13} />
              <span>Descarcă</span>
            </button>
            <button
              type="button"
              onClick={() => onUseContract(selectedDetailTemplate)}
              className="h-[44px] sm:h-8 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileSignature size={14} className="text-brand-gold" />
              <span>Folosește</span>
            </button>
          </div>
        </div>

        {/* Detail Content */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 bg-gray-100/70 border border-gray-200 rounded-xl p-4 shadow-xs">
              <ContractResponsivePreview
                template={resolvedDetailTemplate}
                loading={loadingPreview}
              />
            </div>

            <div className="lg:col-span-4 space-y-4">
              <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4 shadow-xs">
                <h2 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy uppercase tracking-wide">
                  Configurație șablon
                </h2>

                <div className="space-y-2 text-[13px] sm:text-xs">
                  <div className="flex justify-between py-1.5 border-b border-gray-100">
                    <span className="text-gray-500">ID Șablon</span>
                    <span className="font-semibold text-gray-900">#{selectedDetailTemplate.templateCode}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-gray-100">
                    <span className="text-gray-500">Tip document</span>
                    <span className="font-medium text-gray-900">{selectedDetailTemplate.documentType}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-gray-100">
                    <span className="text-gray-500">Pagini</span>
                    <span className="font-medium text-gray-900">{selectedDetailTemplate.pageCount || 1}</span>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <span className="text-gray-500">Fișier sursă</span>
                    <span className="font-medium text-gray-700 truncate max-w-[180px]">
                      {selectedDetailTemplate.fileName || "document.docx"}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-gray-100">
                  <h3 className="text-[13px] sm:text-[11px] font-semibold text-gray-600 mb-2">
                    Semnatari configurați ({uniqueSigners.length})
                  </h3>
                  <div className="space-y-1.5">
                    {uniqueSigners.map((s) => {
                      const palette = SIGNER_SLOT_COLORS[s.signerIndex] || SIGNER_SLOT_COLORS[1];
                      return (
                        <div
                          key={s.signerIndex}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-gray-50 border border-gray-100 text-[13px] sm:text-xs"
                        >
                          <span className={`px-1.5 py-0.5 rounded text-[12px] sm:text-[10px] font-bold ${palette.badge}`}>
                            S{s.signerIndex}
                          </span>
                          <span className="font-medium text-gray-800 truncate flex-1 ml-2">{s.label}</span>
                          <span className="text-[12px] sm:text-[10px] text-gray-400">
                            {s.pageNumber ? `Pag. ${s.pageNumber}` : "Inline"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-gray-100">
                  <h3 className="text-[13px] sm:text-[11px] font-semibold text-gray-600 mb-2 flex items-center gap-1">
                    <Sparkles size={11} className="text-brand-gold" />
                    <span>Câmpuri dinamice ({detailDynamicFields.length})</span>
                  </h3>
                  {detailDynamicFields.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {detailDynamicFields.map((field) => (
                        <span
                          key={field.tokenKey}
                          className="px-2 py-0.5 rounded bg-gray-100 text-gray-700 text-[13px] sm:text-[11px] font-mono"
                        >
                          {field.displayToken}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[13px] sm:text-[11px] text-gray-400">Niciun câmp dinamic configurat.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-gray-50 overflow-hidden">
      {/* Top Page Header */}
      <MolPageHeaderBar
        icon={<NotepadTextDashed size={16} className="text-brand-gold shrink-0" />}
        title="Documente — Șabloane"
        titleClassName="text-gray-900"
        totalCount={totalCount ?? templates.length}
        rightSlot={
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Caută șablon..."
                className="h-[40px] sm:h-8 w-52 pl-8 pr-3 rounded-md border border-gray-200 bg-white text-[13px] sm:text-xs text-gray-800 focus:outline-none focus:border-brand-gold"
              />
            </div>
            <AtmViewModeSelect value={viewMode} onChange={setViewMode} size="md" />
          </div>
        }
      />

      {/* Grid of Template Cards */}
      <div
        className={`flex-1 overflow-y-auto ${filteredTemplates.length === 0 ? "flex items-center justify-center" : "p-6"}`}
      >
        {filteredTemplates.length === 0 ? (
          <MolEmptyState
            icon={<NotepadTextDashed size={20} />}
            title={templates.length === 0 ? "Niciun șablon momentan" : "Niciun șablon găsit"}
            description={
              templates.length === 0
                ? "Șabloanele de contract configurate de administratorul agenției vor apărea aici."
                : "Nu există niciun șablon care să corespundă căutării active."
            }
          />
        ) : viewMode === "table" ? (
          <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto shadow-xs">
            <table className="w-full table-auto text-left border-collapse text-[13px] sm:text-xs">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                  <AtmSortableTh label="ID" sortKey="id" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Nume Șablon" sortKey="name" activeSort={sortState} onSort={handleSort} />
                  <AtmSortableTh label="Tip Document" sortKey="type" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Semnatari" sortKey="signers" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Pagini" sortKey="pages" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Câmpuri dinamice" sortKey="variables" activeSort={sortState} onSort={handleSort} compact />
                  <th className="py-3 px-4 text-right whitespace-nowrap w-[1%]">Acțiuni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredTemplates.map((tpl) => {
                  const uniqueSignersCount =
                    getRequiredSignerSlotsFromTemplate(tpl.blocks || [], tpl.signatureFields).length || 1;
                  const variablesCount = getTemplateDynamicFields(tpl).length;
                  const isPrinting = busyActionId === `print-${tpl.id || tpl.templateCode}`;
                  const isDownloading = busyActionId === `dl-${tpl.id || tpl.templateCode}`;

                  return (
                    <tr
                      key={tpl.id || tpl.templateCode}
                      onClick={() => setSelectedDetailTemplate(tpl)}
                      className="hover:bg-gray-50/70 transition-colors group cursor-pointer"
                    >
                      <td className="py-3 px-4 font-normal text-gray-900 tabular-nums whitespace-nowrap w-[1%]">
                        <span className="table-id-badge">
                          <FileSignature size={11} className="text-gray-400 shrink-0" />
                          <span>{tpl.templateCode.replace(/^#+/, "")}</span>
                        </span>
                      </td>

                      <td className="py-3 px-4 font-normal text-gray-900">
                        <div className="table-cell-clamp max-w-[260px]" title={tpl.name}>
                          {tpl.name}
                        </div>
                      </td>

                      <td className="py-3 px-4 font-normal text-gray-700 whitespace-nowrap w-[1%]">
                        {tpl.documentType}
                      </td>

                      <td className="py-3 px-4 font-normal text-gray-700 tabular-nums whitespace-nowrap w-[1%]">
                        <span className="inline-flex items-center gap-1.5">
                          <Users size={12} className="text-gray-400 shrink-0" />
                          <span>
                            {uniqueSignersCount} {uniqueSignersCount === 1 ? "semnatar" : "semnatari"}
                          </span>
                        </span>
                      </td>

                      <td className="py-3 px-4 font-normal text-gray-700 tabular-nums whitespace-nowrap w-[1%]">
                        <span className="inline-flex items-center gap-1.5">
                          <FileText size={12} className="text-gray-400 shrink-0" />
                          <span>
                            {tpl.pageCount || 1} {(tpl.pageCount || 1) === 1 ? "pagină" : "pagini"}
                          </span>
                        </span>
                      </td>

                      <td className="py-3 px-4 font-normal text-gray-700 tabular-nums whitespace-nowrap w-[1%]">
                        {variablesCount > 0 ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Sparkles size={12} className="text-gray-400 shrink-0" />
                            <span>
                              {variablesCount} {variablesCount === 1 ? "câmp dinamic" : "câmpuri dinamice"}
                            </span>
                          </span>
                        ) : (
                          <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                        )}
                      </td>

                      <td
                        className="py-3 px-4 text-right whitespace-nowrap w-[1%] table-cell-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onUseContract(tpl)}
                            className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                            title="Folosește"
                          >
                            <FileSignature size={13} />
                          </button>

                          <button
                            type="button"
                            onClick={() => setQuickViewTemplate(tpl)}
                            className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                            title="Previzualizare rapidă (Quick View)"
                          >
                            <Eye size={13} />
                          </button>

                          <button
                            type="button"
                            onClick={() => handlePrintTemplate(tpl)}
                            disabled={busyActionId !== null}
                            className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                            title="Printează PDF model"
                          >
                            {isPrinting ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDownloadTemplate(tpl)}
                            disabled={busyActionId !== null}
                            className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                            title="Descarcă PDF model"
                          >
                            {isDownloading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={`${RESPONSIVE_CARD_GRID_COLS} gap-4`}>
            {filteredTemplates.map((tpl) => {
              const isPrinting = busyActionId === `print-${tpl.id || tpl.templateCode}`;
              const isDownloading = busyActionId === `dl-${tpl.id || tpl.templateCode}`;

              return (
                <ContractTemplateCard
                  key={tpl.id || tpl.templateCode}
                  template={tpl}
                  isPrinting={isPrinting}
                  isDownloading={isDownloading}
                  busyDisabled={busyActionId !== null}
                  onOpenDetail={setSelectedDetailTemplate}
                  onQuickView={setQuickViewTemplate}
                  onUseContract={onUseContract}
                  onPrint={handlePrintTemplate}
                  onDownload={handleDownloadTemplate}
                />
              );
            })}
          </div>
        )}
        {onLoadMore && (
          <AtmLoadMoreButton
            hasMore={hasMore}
            isLoading={isLoadingMore}
            onLoadMore={onLoadMore}
          />
        )}
      </div>

      {/* Quick View Side Drawer (standard fixed drawer width with fluid contract preview) */}
      {quickViewTemplate && !selectedDetailTemplate && (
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
