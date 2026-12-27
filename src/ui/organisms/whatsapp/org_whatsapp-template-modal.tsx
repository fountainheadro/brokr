import React, { useEffect, useMemo, useState } from "react";
import { FileText, Loader2, Send, Sparkles, X } from "lucide-react";
import type { WhatsAppTemplate } from "../../../core/whatsapp/typ_whatsapp";
import { renderWhatsAppTemplateBody } from "../../../core/whatsapp/utl_whatsapp-phone";

export interface OrgWhatsAppTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  templates: WhatsAppTemplate[];
  defaultContactName?: string;
  defaultAgencyName?: string;
  isSending: boolean;
  onSendTemplate: (payload: {
    templateName: string;
    templateLanguage: string;
    templateParams: string[];
    renderedBody: string;
  }) => Promise<void> | void;
}

export const OrgWhatsAppTemplateModal: React.FC<OrgWhatsAppTemplateModalProps> = React.memo(
  ({
    isOpen,
    onClose,
    templates,
    defaultContactName = "",
    defaultAgencyName = "brokr.",
    isSending,
    onSendTemplate,
  }) => {
    const approvedTemplates = useMemo(
      () => templates.filter((t) => t.status === "APPROVED"),
      [templates]
    );
    const [selectedId, setSelectedId] = useState<string>("");
    const [params, setParams] = useState<string[]>([]);

    const activeTemplate = useMemo(
      () => approvedTemplates.find((t) => t.id === selectedId) || approvedTemplates[0] || null,
      [approvedTemplates, selectedId]
    );

    useEffect(() => {
      if (!isOpen) return;
      if (activeTemplate) {
        setSelectedId(activeTemplate.id);
        setParams(
          activeTemplate.variables.map((label, index) => {
            const lower = label.toLowerCase();
            if (index === 0 || lower.includes("client") || lower.includes("nume")) {
              return defaultContactName || "";
            }
            if (lower.includes("agenț") || lower.includes("agent")) {
              return defaultAgencyName || "brokr.";
            }
            return "";
          })
        );
      }
    }, [isOpen, activeTemplate?.id, defaultContactName, defaultAgencyName]);

    if (!isOpen) return null;

    const renderedPreview = activeTemplate
      ? renderWhatsAppTemplateBody(activeTemplate.bodyText, params)
      : "";

    const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!activeTemplate || isSending) return;
      await onSendTemplate({
        templateName: activeTemplate.name,
        templateLanguage: activeTemplate.language || "ro",
        templateParams: params.map((p) => p.trim()),
        renderedBody: renderedPreview,
      });
    };

    return (
      <div className="fixed inset-0 z-[450] flex items-center justify-center bg-black/40 backdrop-blur-[1px] p-4">
        <div className="bg-white rounded-xl border border-gray-200 shadow-xl w-full max-w-xl overflow-hidden flex flex-col max-h-[88vh]">
          <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center">
                <FileText size={16} className="text-brand-gold" />
              </div>
              <div>
                <h3 className="text-[16px] sm:text-[14px] font-semibold text-brand-navy">
                  Trimite șablon WhatsApp aprobat
                </h3>
                <p className="text-[13px] sm:text-[11px] text-gray-500">
                  Necesar pentru inițierea conversației sau după expirarea ferestrei de 24 ore.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
            {approvedTemplates.length === 0 ? (
              <div className="p-6 text-center text-[15px] sm:text-[13px] text-gray-500 bg-gray-50 rounded-lg border border-gray-200">
                Nu există șabloane aprobate configurate. Le poți adăuga sau sincroniza din
                Administrativ → Configurare → WhatsApp.
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-[14px] sm:text-[12px] font-medium text-gray-700 mb-1.5">
                    Alege șablonul
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {approvedTemplates.map((tpl) => {
                      const isSel = tpl.id === activeTemplate?.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => setSelectedId(tpl.id)}
                          className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                            isSel
                              ? "border-brand-gold bg-brand-gold/5"
                              : "border-gray-200 hover:border-gray-300 bg-white"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                              {tpl.label}
                            </span>
                            <span className="text-[12px] sm:text-[10px] font-medium uppercase px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 shrink-0">
                              {tpl.category}
                            </span>
                          </div>
                          <p className="text-[13px] sm:text-[11px] text-gray-400 font-mono truncate mt-0.5">
                            {tpl.name}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeTemplate && activeTemplate.variables.length > 0 && (
                  <div className="space-y-2.5">
                    <label className="block text-[14px] sm:text-[12px] font-medium text-gray-700">
                      Completează variabilele șablonului
                    </label>
                    {activeTemplate.variables.map((varLabel, idx) => (
                      <div key={`${activeTemplate.id}-${idx}`}>
                        <label className="block text-[13px] sm:text-[11px] text-gray-500 mb-1">
                          {`{{${idx + 1}}}`} — {varLabel}
                        </label>
                        <input
                          type="text"
                          value={params[idx] ?? ""}
                          onChange={(e) => {
                            const next = [...params];
                            next[idx] = e.target.value;
                            setParams(next);
                          }}
                          placeholder={`Introdu ${varLabel.toLowerCase()}...`}
                          className="w-full h-[48px] sm:h-9 px-3 text-[15px] sm:text-[13px] border border-gray-200 rounded-lg focus:outline-none focus:border-brand-navy/50"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {activeTemplate && (
                  <div className="bg-gray-50 border border-gray-200 rounded-lg p-3.5">
                    <div className="flex items-center gap-1.5 text-[13px] sm:text-[11px] font-semibold text-brand-navy mb-1.5">
                      <Sparkles size={12} className="text-brand-gold" />
                      <span>Previzualizare mesaj WhatsApp</span>
                    </div>
                    <div className="bg-white border border-brand-gold/30 rounded-lg p-3 text-[15px] sm:text-[13px] text-gray-800 whitespace-pre-wrap leading-relaxed shadow-2xs">
                      {renderedPreview}
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-lg text-[14px] sm:text-[12px] font-medium text-gray-600 hover:bg-gray-100 cursor-pointer"
              >
                Anulează
              </button>
              <button
                type="submit"
                disabled={!activeTemplate || isSending}
                className="px-4 py-2 rounded-lg bg-brand-navy text-white text-[14px] sm:text-[12px] font-medium hover:bg-brand-navy/90 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                <span>Trimite șablon</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }
);

OrgWhatsAppTemplateModal.displayName = "OrgWhatsAppTemplateModal";
