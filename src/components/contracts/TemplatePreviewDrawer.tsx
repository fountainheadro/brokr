import React, { useEffect } from "react";
import { motion } from "motion/react";
import { FileSignature, X } from "lucide-react";
import { ContractResponsivePreview } from "./ContractResponsivePreview";
import type { ContractTemplate } from "../../types/contracts";

export interface TemplatePreviewDrawerProps {
  template: ContractTemplate;
  loading: boolean;
  onClose: () => void;
  onUseContract: (template: ContractTemplate) => void;
}

/**
 * Standard fixed-width preview drawer for Documente > Șabloane.
 * Renders the contract fluidly adapted to the drawer width using card-matched typography
 * (11px body text & pagination, 12px titles), wrapping lines and stacking signature spots
 * automatically when they do not fit side by side, with no document header.
 */
export const TemplatePreviewDrawer: React.FC<TemplatePreviewDrawerProps> = ({
  template,
  loading,
  onClose,
  onUseContract,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[300]">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/30 backdrop-blur-xs"
      />

      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
        className="fixed inset-y-0 right-0 z-[301] w-[calc(100vw-3.5rem)] md:w-[30%] md:min-w-[320px] md:max-w-[30%] bg-white shadow-2xl border-l border-gray-200 flex flex-col overflow-hidden font-sans"
      >
        {/* Header */}
        <div className="h-[64px] sm:h-14 px-4 sm:px-5 border-b border-gray-200 flex items-center justify-between gap-2 shrink-0 bg-white select-none">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 sm:w-7 sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/15 flex items-center justify-center text-brand-navy shrink-0">
              <FileSignature size={14} />
            </span>
            <h3 className="text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate" title={template.name}>
              {template.name}
            </h3>
            <span className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-normal px-2 py-0.5 rounded bg-brand-navy/10 text-brand-navy tabular-nums shrink-0">
              <FileSignature size={11} className="text-brand-navy/60 shrink-0" />
              <span>{template.templateCode.replace(/^#+/, "")}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer shrink-0 focus:outline-none"
            title="Închide meniul"
            aria-label="Închide meniul"
          >
            <X size={15} />
          </button>
        </div>

        {/* Fluid width-adaptive paginated contract preview */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 bg-gray-100/70 custom-scrollbar">
          <ContractResponsivePreview template={template} loading={loading} />
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-gray-200 bg-gray-50/80 shrink-0 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-[44px] sm:h-8 px-3 text-[14px] sm:text-[12px] font-normal text-gray-600 hover:text-brand-navy bg-white border border-gray-200 hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
          >
            Închide
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onUseContract(template);
            }}
            className="h-[44px] sm:h-8 px-4 text-[14px] sm:text-[12px] font-semibold bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md transition-colors flex items-center gap-2 cursor-pointer shadow-xs"
          >
            <FileSignature size={14} className="text-brand-gold" />
            <span>Folosește</span>
          </button>
        </div>
      </motion.aside>
    </div>
  );
};
