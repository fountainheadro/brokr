import React from "react";
import {
  FileSignature,
  Eye,
  Printer,
  Download,
  Users,
  FileText,
  Sparkles,
  Loader2,
} from "lucide-react";
import {
  getRequiredSignerSlotsFromTemplate,
  getTemplateDynamicFields,
  type ContractTemplate,
} from "../../types/contracts";

export interface ContractTemplateCardProps {
  template: ContractTemplate;
  isPrinting?: boolean;
  isDownloading?: boolean;
  busyDisabled?: boolean;
  onOpenDetail: (template: ContractTemplate) => void;
  onQuickView: (template: ContractTemplate) => void;
  onUseContract: (template: ContractTemplate) => void;
  onPrint: (template: ContractTemplate) => void;
  onDownload: (template: ContractTemplate) => void;
}

export const ContractTemplateCard: React.FC<ContractTemplateCardProps> = ({
  template,
  isPrinting = false,
  isDownloading = false,
  busyDisabled = false,
  onOpenDetail,
  onQuickView,
  onUseContract,
  onPrint,
  onDownload,
}) => {
  const uniqueSignersCount =
    getRequiredSignerSlotsFromTemplate(template.blocks || [], template.signatureFields).length || 1;
  const pageCount = template.pageCount || 1;
  const dynamicFieldsCount = getTemplateDynamicFields(template).length;
  const displayCode = (template.templateCode || "").replace(/^#+/, "");

  return (
    <div className="bg-white rounded-xl border border-gray-200 hover:border-brand-gold/50 hover:shadow-md hover:-translate-y-[1px] transition-all duration-150 cursor-pointer group h-full flex flex-col overflow-hidden shadow-xs">
      {/* Top Meta Bar (matches LeadCard header layout, colors, borders & tags) */}
      <div
        onClick={() => onOpenDetail(template)}
        className="px-4 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2"
      >
        <span className="table-id-badge-interactive">
          <FileSignature size={11} className="text-gray-400 shrink-0" />
          <span>{displayCode}</span>
        </span>
        <span
          className="table-id-badge shrink-0 ml-auto truncate max-w-[65%]"
          title={template.documentType}
        >
          {template.documentType}
        </span>
      </div>

      {/* Main Content Area (matches LeadCard body container, title & vertical attribute list) */}
      <div
        onClick={() => onOpenDetail(template)}
        className="p-4 flex-1 flex flex-col justify-start gap-1.5 bg-white hover:bg-gray-50/30 transition-colors"
      >
        <h3
          className="font-title text-[13px] sm:text-[12px] font-semibold text-gray-900 group-hover:text-brand-navy transition-colors leading-snug line-clamp-2"
          title={template.name}
        >
          {template.name}
        </h3>

        <div
          className="flex items-center gap-1.5 text-[12px] sm:text-[11px] text-gray-700 font-normal leading-snug min-w-0"
          title={`Semnatari: ${uniqueSignersCount}`}
        >
          <Users size={11} className="text-brand-gold shrink-0" />
          <span className="truncate">
            {uniqueSignersCount} {uniqueSignersCount === 1 ? "semnatar" : "semnatari"}
          </span>
        </div>

        <div
          className="flex items-center gap-1.5 text-[12px] sm:text-[11px] text-gray-700 font-normal leading-snug min-w-0"
          title={`Pagini: ${pageCount}`}
        >
          <FileText size={11} className="text-brand-gold shrink-0" />
          <span className="truncate">
            {pageCount} {pageCount === 1 ? "pagină" : "pagini"}
          </span>
        </div>

        <div
          className="flex items-center gap-1.5 text-[12px] sm:text-[11px] text-gray-700 font-normal leading-snug min-w-0"
          title={`Câmpuri dinamice: ${dynamicFieldsCount}`}
        >
          <Sparkles size={11} className="text-brand-gold shrink-0" />
          <span className={`truncate ${dynamicFieldsCount === 0 ? "text-gray-400" : ""}`}>
            {dynamicFieldsCount > 0
              ? `${dynamicFieldsCount} ${dynamicFieldsCount === 1 ? "câmp dinamic" : "câmpuri dinamice"}`
              : "0 câmpuri"}
          </span>
        </div>
      </div>

      {/* Footer Area (matches LeadCard footer bar & icon-only buttons + primary Folosește CTA) */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          onQuickView(template);
        }}
        className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between gap-2 hover:bg-gray-100/60 transition-all text-[12px] sm:text-[11px] select-none"
      >
        <div
          className="flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onQuickView(template)}
            className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-brand-navy hover:bg-gray-200/60 transition-colors cursor-pointer"
            title="Previzualizare rapidă (Quick View)"
            aria-label="Previzualizare rapidă"
          >
            <Eye size={13} />
          </button>

          <button
            type="button"
            onClick={() => onPrint(template)}
            disabled={busyDisabled}
            className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-brand-navy hover:bg-gray-200/60 disabled:text-gray-300 disabled:cursor-not-allowed transition-colors cursor-pointer"
            title="Printează PDF model"
            aria-label="Printează PDF model"
          >
            {isPrinting ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
          </button>

          <button
            type="button"
            onClick={() => onDownload(template)}
            disabled={busyDisabled}
            className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-brand-navy hover:bg-gray-200/60 disabled:text-gray-300 disabled:cursor-not-allowed transition-colors cursor-pointer"
            title="Descarcă PDF model"
            aria-label="Descarcă PDF model"
          >
            {isDownloading ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Download size={13} />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onUseContract(template);
          }}
          className="h-6 px-2.5 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[12px] sm:text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          title="Folosește șablonul"
        >
          <FileSignature size={11} className="text-brand-gold shrink-0" />
          <span>Folosește</span>
        </button>
      </div>
    </div>
  );
};
