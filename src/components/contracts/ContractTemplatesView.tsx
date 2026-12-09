import React, { useEffect, useMemo, useState } from "react";
import {
  FileSignature,
  Eye,
  Printer,
  Download,
  ArrowLeft,
  Users,
  FileText,
  Sparkles,
  Loader2,
  X,
  Search,
} from "lucide-react";
import toast from "react-hot-toast";
import { MolPageHeaderBar } from "../../ui/molecules/common/mol_page-header-bar";
import { AtmViewModeSelect, type ListViewMode } from "../../ui/atoms/common/atm_view-mode-select";
import {
  AtmSortableTh,
  compareTableValues,
  toggleTableSort,
  type TableSortState,
} from "../../ui/atoms/common/atm_sortable-th";
import { AtmLoadMoreButton } from "../../ui/atoms/common/atm_load-more-button";
import { ContractPdfPreview } from "./ContractPdfPreview";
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
  agencyName?: string;
  isAdmin?: boolean;
  onUseContract: (template: ContractTemplate) => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
}

export const ContractTemplatesView: React.FC<ContractTemplatesViewProps> = ({
  templates,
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
  const [previewPdfBase64, setPreviewPdfBase64] = useState<string | null>(null);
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

  // Render PDF whenever Quick View OR Detail View opens
  const activePreviewTemplate = selectedDetailTemplate || quickViewTemplate;

  useEffect(() => {
    let cancelled = false;
    if (!activePreviewTemplate) {
      setPreviewPdfBase64(null);
      return;
    }

    const loadPreview = async () => {
      setLoadingPreview(true);
      try {
        const res = await contractsService.renderPdf({
          title: activePreviewTemplate.name,
          documentType: activePreviewTemplate.documentType,
          documentCode: activePreviewTemplate.templateCode,
          agencyName,
          blocks: activePreviewTemplate.blocks || [],
          signatureFields: activePreviewTemplate.signatureFields || [],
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
  }, [activePreviewTemplate, agencyName]);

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

  // Dedicated Template Detail / Preview Page
  if (selectedDetailTemplate) {
    const detectedDetail = detectTemplatePersonsConfig(selectedDetailTemplate);
    const detailSlots = detectedDetail.enabledSigners;
    const fieldBySlot = new Map(
      (selectedDetailTemplate.signatureFields || []).map((f) => [f.signerIndex, f])
    );
    const uniqueSigners = detailSlots.map((signerIndex) => ({
      signerIndex,
      label:
        detectedDetail.signerLabels[signerIndex] ||
        fieldBySlot.get(signerIndex)?.label ||
        `Persoana ${signerIndex}`,
      pageNumber: fieldBySlot.get(signerIndex)?.pageNumber,
    }));
    const detailDynamicFields = getTemplateDynamicFields(selectedDetailTemplate);

    return (
      <div className="flex-1 flex flex-col h-full bg-gray-50 overflow-hidden">
        {/* Detail Header */}
        <div className="h-14 shrink-0 bg-white border-b border-gray-200 px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedDetailTemplate(null)}
              className="h-8 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft size={14} />
              <span>Înapoi la Șabloane</span>
            </button>

            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#051D35]/5 text-[#051D35] border border-[#051D35]/15 text-[11px] font-semibold shrink-0 tabular-nums">
              <FileSignature size={11} className="text-[#051D35]/60 shrink-0" />
              <span>{selectedDetailTemplate.templateCode.replace(/^#+/, "")}</span>
            </span>
            <span className="px-2 py-0.5 rounded bg-[#BE9662]/15 text-[#8B6B3F] text-[11px] font-medium shrink-0">
              {selectedDetailTemplate.documentType}
            </span>
            <h1 className="font-title text-sm font-semibold text-gray-900 truncate">
              {selectedDetailTemplate.name}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handlePrintTemplate(selectedDetailTemplate)}
              disabled={busyActionId !== null}
              className="h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Printer size={13} />
              <span>Printează</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadTemplate(selectedDetailTemplate)}
              disabled={busyActionId !== null}
              className="h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download size={13} />
              <span>Descarcă</span>
            </button>
            <button
              type="button"
              onClick={() => onUseContract(selectedDetailTemplate)}
              className="h-8 px-4 rounded-md bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileSignature size={14} className="text-[#BE9662]" />
              <span>Folosește contract</span>
            </button>
          </div>
        </div>

        {/* Detail Content */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 bg-white border border-gray-200 rounded-xl p-6 shadow-xs">
              <ContractPdfPreview
                pdfBase64={previewPdfBase64}
                loading={loadingPreview}
                signatureFields={selectedDetailTemplate.signatureFields || []}
                showOverlayMarkers={false}
              />
            </div>

            <div className="lg:col-span-4 space-y-4">
              <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4 shadow-xs">
                <h2 className="font-title text-xs font-semibold text-[#051D35] uppercase tracking-wide">
                  Configurație șablon
                </h2>

                <div className="space-y-2 text-xs">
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
                  <h3 className="text-[11px] font-semibold text-gray-600 mb-2">
                    Semnatari configurați ({uniqueSigners.length})
                  </h3>
                  <div className="space-y-1.5">
                    {uniqueSigners.map((s) => {
                      const palette = SIGNER_SLOT_COLORS[s.signerIndex] || SIGNER_SLOT_COLORS[1];
                      return (
                        <div
                          key={s.signerIndex}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-gray-50 border border-gray-100 text-xs"
                        >
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${palette.badge}`}>
                            S{s.signerIndex}
                          </span>
                          <span className="font-medium text-gray-800 truncate flex-1 ml-2">{s.label}</span>
                          <span className="text-[10px] text-gray-400">
                            {s.pageNumber ? `Pag. ${s.pageNumber}` : "Inline"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-gray-100">
                  <h3 className="text-[11px] font-semibold text-gray-600 mb-2 flex items-center gap-1">
                    <Sparkles size={11} className="text-[#BE9662]" />
                    <span>Câmpuri dinamice ({detailDynamicFields.length})</span>
                  </h3>
                  {detailDynamicFields.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {detailDynamicFields.map((field) => (
                        <span
                          key={field.tokenKey}
                          className="px-2 py-0.5 rounded bg-gray-100 text-gray-700 text-[11px] font-mono"
                        >
                          {field.displayToken}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-gray-400">Niciun câmp dinamic configurat.</p>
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
        icon={<FileSignature size={16} className="text-[#BE9662] shrink-0" />}
        title="Documente — Șabloane"
        titleClassName="text-gray-900"
        totalCount={templates.length}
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
                className="h-8 w-52 pl-8 pr-3 rounded-md border border-gray-200 bg-white text-xs text-gray-800 focus:outline-none focus:border-[#BE9662]"
              />
            </div>
            <AtmViewModeSelect value={viewMode} onChange={setViewMode} size="md" />
          </div>
        }
      />

      {/* Grid of Template Cards */}
      <div className="flex-1 overflow-y-auto p-6">
        {filteredTemplates.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-72 text-center bg-white rounded-xl border border-gray-200 p-8">
            <div className="w-12 h-12 rounded-full bg-gray-100 text-[#BE9662] flex items-center justify-center mb-3">
              <FileSignature size={22} />
            </div>
            <h3 className="font-title text-sm font-semibold text-gray-900">
              {templates.length === 0 ? "Niciun șablon de contract configurat" : "Niciun șablon găsit"}
            </h3>
            <p className="text-xs text-gray-500 mt-1 max-w-md">
              {templates.length === 0
                ? "Șabloanele de contract sunt configurate de administratorul agenției."
                : "Încearcă un alt termen de căutare."}
            </p>
          </div>
        ) : viewMode === "table" ? (
          <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto shadow-xs">
            <table className="w-full table-auto text-left border-collapse text-xs">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[11px] font-semibold text-gray-500">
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
                          <span className="text-gray-400 italic text-[11px]">-</span>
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
                            className="p-2 text-gray-400 hover:text-[#051D35] hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                            title="Folosește contract"
                          >
                            <FileSignature size={13} />
                          </button>

                          <button
                            type="button"
                            onClick={() => setQuickViewTemplate(tpl)}
                            className="p-2 text-gray-400 hover:text-[#051D35] hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                            title="Previzualizare rapidă (Quick View)"
                          >
                            <Eye size={13} />
                          </button>

                          <button
                            type="button"
                            onClick={() => handlePrintTemplate(tpl)}
                            disabled={busyActionId !== null}
                            className="p-2 text-gray-400 hover:text-[#051D35] hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                            title="Printează PDF model"
                          >
                            {isPrinting ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDownloadTemplate(tpl)}
                            disabled={busyActionId !== null}
                            className="p-2 text-gray-400 hover:text-[#051D35] hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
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
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredTemplates.map((tpl) => {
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
                  {/* Header Card: ID șablon + Tip contract + Quick View (eye icon) */}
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

                  {/* Body Card: Denumirea documentului (clickable -> dedicated detail page) */}
                  <div
                    onClick={() => setSelectedDetailTemplate(tpl)}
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

                  {/* Footer Card: 3 action buttons */}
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
                      title="Printează PDF model"
                      className="h-8 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      {isPrinting ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
                      <span className="hidden sm:inline">Printează</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadTemplate(tpl)}
                      disabled={busyActionId !== null}
                      title="Descarcă PDF model"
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
        {onLoadMore && (
          <AtmLoadMoreButton
            hasMore={hasMore}
            isLoading={isLoadingMore}
            onLoadMore={onLoadMore}
          />
        )}
      </div>

      {/* Quick View Side Drawer (PDF preview including signature placement markers) */}
      {quickViewTemplate && !selectedDetailTemplate && (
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
