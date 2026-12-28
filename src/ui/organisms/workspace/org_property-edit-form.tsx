import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Check, Database } from "lucide-react";
import { toast } from "react-hot-toast";
import type { Lead } from "../../../services/leadsService";
import { DetaliiGeneraleSection } from "../property-form/org_pf-detalii-generale";
import { CaracteristiciSection } from "../property-form/org_pf-caracteristici";
import { UtilitatiSection } from "../property-form/org_pf-utilitati";
import { PretSection } from "../property-form/org_pf-pret";
import { DescriereSection } from "../property-form/org_pf-descriere";
import { ImaginiSection } from "../property-form/org_pf-imagini";
import { FormInput, FormSelect } from "../../../components/FormElements";
import { CATEGORIA_OPTIONS, TRANZACTIE_OPTIONS } from "../../../constants";
import { getThumbnailImageUrl } from "../../../utils/imageUtils";
import {
  type BasicDetailsDraft,
  createBasicDetailsDraft,
} from "../../../utils/homeLeadPatchUtils";
import { MolSectionCard, MolInfoRow } from "../../molecules/common/mol_section-card";

const EDIT_JUMP_SECTIONS = [
  { id: "basicale", label: "De Bază" },
  { id: "detaliigenerale", label: "Detalii Generale" },
  { id: "caracteristici", label: "Caracteristici" },
  { id: "utilitati", label: "Utilități" },
  { id: "pret", label: "Preț" },
  { id: "descriere", label: "Descriere" },
  { id: "imagini", label: "Imagini" },
] as const;

export interface OrgPropertyEditFormProps {
  lead: Lead;
  hasAnyModalOpen: boolean;
  saveActionRef: React.MutableRefObject<(() => Promise<void>) | null>;
  onSaveDetails: (draft: BasicDetailsDraft) => Promise<{ saved: boolean; finalTitle?: string }>;
  onUpdateField: (leadId: string, path: string, val: any) => Promise<void>;
  onCancel: () => void;
}

/**
 * Render-isolated Property Edit Form organism.
 * Keeps all basic-details editing state (`draft`) and scroll section tracking local so typing
 * in edit fields never triggers re-renders in Home, Sidebar, Header, or LeadList.
 */
export const OrgPropertyEditForm: React.FC<OrgPropertyEditFormProps> = React.memo(
  ({ lead, hasAnyModalOpen, saveActionRef, onSaveDetails, onUpdateField, onCancel }) => {
    const [draft, setDraft] = useState<BasicDetailsDraft>(() => createBasicDetailsDraft(lead));
    const [activeSection, setActiveSection] = useState<string>("basicale");
    const draftRef = useRef<BasicDetailsDraft>(draft);
    draftRef.current = draft;

    // Reset draft when switching to a different property
    useEffect(() => {
      setDraft(createBasicDetailsDraft(lead));
      setActiveSection("basicale");
    }, [lead.id]);

    // Keep title synchronized if auto-title automation updates it via ExtractionViewer field changes
    useEffect(() => {
      if (lead.title && lead.title !== draftRef.current.title) {
        setDraft((prev) => ({ ...prev, title: lead.title || "" }));
      }
    }, [lead.title]);

    // Escape key exits edit mode when no modal is open above it
    useEffect(() => {
      if (hasAnyModalOpen) return;
      const handleEscapeCancelDetails = (e: KeyboardEvent) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        onCancel();
      };
      window.addEventListener("keydown", handleEscapeCancelDetails);
      return () => window.removeEventListener("keydown", handleEscapeCancelDetails);
    }, [hasAnyModalOpen, onCancel]);

    const handleSaveAndClose = useCallback(async () => {
      const result = await onSaveDetails(draftRef.current);
      if (result.finalTitle) {
        setDraft((prev) => ({ ...prev, title: result.finalTitle! }));
      }
      if (result.saved) {
        toast.success("Modificările au fost salvate cu succes!");
        onCancel();
      }
    }, [onSaveDetails, onCancel]);

    const handleBlurAutoSave = useCallback(() => {
      void onSaveDetails(draftRef.current).then((result) => {
        if (result.finalTitle) {
          setDraft((prev) => ({ ...prev, title: result.finalTitle! }));
        }
      });
    }, [onSaveDetails]);

    // Expose save trigger to the parent detail header bar's "Salvează" button
    useEffect(() => {
      saveActionRef.current = handleSaveAndClose;
      return () => {
        saveActionRef.current = null;
      };
    }, [saveActionRef, handleSaveAndClose]);

    const activeSectionsList = useMemo(() => {
      if (lead.extractedData) {
        return [
          ...EDIT_JUMP_SECTIONS,
          { id: "identificare", label: "Identificare" },
          { id: "contactealocate", label: "Contacte Alocate" },
          { id: "vizionaridb", label: "Vizionări" },
        ];
      }
      return [
        { id: "basicale", label: "De Bază" },
        { id: "identificare", label: "Identificare" },
        { id: "contactealocate", label: "Contacte Alocate" },
        { id: "vizionaridb", label: "Vizionări" },
      ];
    }, [lead.extractedData]);

    const handleDetailsScroll = useCallback(
      (e: React.UIEvent<HTMLDivElement>) => {
        const isDesktop = window.innerWidth >= 1024;
        const scrollSections = isDesktop
          ? activeSectionsList.filter(
              (s) => !["identificare", "contactealocate", "vizionaridb"].includes(s.id)
            )
          : activeSectionsList;

        let closestSection = activeSection;
        let minDistance = Infinity;
        const headerOffset = 130;

        for (const sect of scrollSections) {
          const el = document.getElementById(sect.id);
          if (el) {
            const rect = el.getBoundingClientRect();
            if (rect.top <= headerOffset + 24 && rect.bottom > headerOffset) {
              closestSection = sect.id;
              break;
            }
            const distance = Math.abs(rect.top - headerOffset);
            if (distance < minDistance) {
              minDistance = distance;
              closestSection = sect.id;
            }
          }
        }

        const target = e.currentTarget;
        const isAtBottom = Math.abs(target.scrollHeight - target.clientHeight - target.scrollTop) < 20;
        if (isAtBottom && scrollSections.length > 0) {
          closestSection = scrollSections[scrollSections.length - 1].id;
        }

        if (closestSection && closestSection !== activeSection) {
          setActiveSection(closestSection);
        }
      },
      [activeSectionsList, activeSection]
    );

    const wrapFieldUpdate = useCallback(
      (path: string, val: any) => {
        if (lead.id) {
          void onUpdateField(lead.id, path, val);
        }
      },
      [lead.id, onUpdateField]
    );

    const displayCoverImage = useMemo(() => {
      const images = lead.extractedData?.crmData?.imagini;
      const categoriaLower = draft.categoria.toLowerCase();
      const isResidential =
        !categoriaLower.includes("comercial") &&
        !categoriaLower.includes("spatiu") &&
        !categoriaLower.includes("depozit") &&
        !categoriaLower.includes("hala") &&
        !categoriaLower.includes("industrial") &&
        !categoriaLower.includes("birou");

      const rawFirstImage =
        images && typeof images === "object"
          ? isResidential
            ? images?.living?.[0] ||
              images?.camera?.[0] ||
              images?.bucatarie?.[0] ||
              images?.baie?.[0] ||
              images?.alteSpatii?.[0]
            : images?.alteSpatii?.[0] ||
              images?.living?.[0] ||
              images?.camera?.[0] ||
              images?.bucatarie?.[0] ||
              images?.baie?.[0]
          : null;

      return typeof rawFirstImage === "object" && rawFirstImage !== null
        ? rawFirstImage.original
        : typeof rawFirstImage === "string"
          ? rawFirstImage
          : lead.coverImage || null;
    }, [lead.extractedData, lead.coverImage, draft.categoria]);

    const crmData = lead.extractedData?.crmData;

    return (
      <div
        className="flex-1 overflow-y-auto bg-gray-50 flex flex-col font-sans"
        onScroll={handleDetailsScroll}
      >
        {/* Sticky Jump-links bar in Edit Mode */}
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-md border-b border-gray-200 px-4 sm:px-6 h-[48px] min-h-[48px] max-h-[48px] sm:h-12 sm:min-h-12 sm:max-h-12 box-border shrink-0 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            {EDIT_JUMP_SECTIONS.map((sect) => (
              <button
                key={sect.id}
                type="button"
                onClick={() => {
                  const el = document.getElementById(sect.id);
                  el?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className={`h-[32px] sm:h-7 px-3 flex items-center rounded-md text-[13px] sm:text-[11px] font-semibold transition-colors shrink-0 uppercase tracking-wider cursor-pointer ${
                  activeSection === sect.id
                    ? "bg-brand-navy/10 text-brand-navy"
                    : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                }`}
              >
                {sect.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCancel}
              className="h-[32px] sm:h-7 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-semibold transition-colors cursor-pointer"
            >
              Anulează
            </button>
            <button
              type="button"
              onClick={() => void handleSaveAndClose()}
              className="h-[32px] sm:h-7 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              <Check size={13} className="text-brand-gold" />
              <span>Salvează</span>
            </button>
          </div>
        </div>

        {/* Edit Form Content */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 w-full space-y-4">
          <MolSectionCard id="basicale" title="De Bază">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Column 1: Basic Info Fields */}
              <div className="space-y-[16px]">
                <div className="flex flex-col gap-1">
                  <span className="text-[14px] sm:text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider">
                    Titlu Proprietate
                  </span>
                  <FormInput
                    value={draft.title}
                    onChange={(v) => setDraft((prev) => ({ ...prev, title: v }))}
                    onBlur={handleBlurAutoSave}
                    placeholder="Introduceți titlul..."
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-[16px]">
                  <div className="flex flex-col gap-1">
                    <span className="text-[14px] sm:text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider">
                      Nume Contact
                    </span>
                    <FormInput
                      value={draft.name}
                      onChange={(v) => setDraft((prev) => ({ ...prev, name: v }))}
                      onBlur={handleBlurAutoSave}
                      placeholder="Nume..."
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[14px] sm:text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider">
                      Telefon
                    </span>
                    <FormInput
                      value={draft.phone}
                      onChange={(v) => setDraft((prev) => ({ ...prev, phone: v }))}
                      onBlur={handleBlurAutoSave}
                      placeholder="Telefon..."
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-[16px]">
                  <div className="flex flex-col gap-1">
                    <span className="text-[14px] sm:text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider">
                      Zonă
                    </span>
                    <FormInput
                      value={draft.zone}
                      onChange={(v) => setDraft((prev) => ({ ...prev, zone: v }))}
                      onBlur={handleBlurAutoSave}
                      placeholder="Zonă..."
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[14px] sm:text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider">
                      Preț
                    </span>
                    <FormInput
                      value={draft.price}
                      onChange={(v) => setDraft((prev) => ({ ...prev, price: v }))}
                      onBlur={handleBlurAutoSave}
                      placeholder="Preț..."
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-[16px]">
                  <div className="flex flex-col gap-1">
                    <span className="text-[14px] sm:text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider">
                      Tranzacție
                    </span>
                    <FormSelect
                      value={draft.transactionType}
                      onChange={(v) =>
                        setDraft((prev) => ({
                          ...prev,
                          transactionType: v as "Vânzare" | "Închiriere",
                        }))
                      }
                      onBlur={handleBlurAutoSave}
                      options={TRANZACTIE_OPTIONS}
                      showEmpty={false}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[14px] sm:text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider">
                      Categorie
                    </span>
                    <FormSelect
                      value={draft.categoria}
                      onChange={(v) => setDraft((prev) => ({ ...prev, categoria: v }))}
                      onBlur={handleBlurAutoSave}
                      options={CATEGORIA_OPTIONS}
                      showEmpty={false}
                    />
                  </div>
                </div>

                <MolInfoRow label="URL Sursă" value={lead.url || ""} isLink />

                <div className="border border-gray-200 rounded-lg overflow-hidden bg-white shadow-xs mt-4">
                  <details className="group">
                    <summary className="flex items-center justify-between p-3 bg-gray-50 hover:bg-gray-100 cursor-pointer text-[13px] sm:text-xs font-semibold text-gray-800 transition-colors select-none">
                      <span className="flex items-center gap-2">
                        <svg
                          className="w-4 h-4 text-brand-gold"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M4 6h16M4 12h16M4 18h7"
                          />
                        </svg>
                        <span>Descriere Originală din Anunțul Sursă</span>
                      </span>
                      <span className="text-[12px] sm:text-[10px] text-gray-500 font-normal group-open:hidden">
                        Afișează textul original
                      </span>
                      <span className="text-[12px] sm:text-[10px] text-gray-500 font-normal hidden group-open:inline">
                        Ascunde
                      </span>
                    </summary>
                    <div className="p-4 text-[13px] sm:text-xs font-normal text-gray-700 bg-white border-t border-gray-200 max-h-60 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                      {lead.extractedData?.originalDescription ||
                        lead.extractedData?.text ||
                        lead.extractedData?.crmData?.descriere?.continut ||
                        lead.extractedData?.markdownMarketing ||
                        "Niciun text de descriere original preluat din URL-ul sursă."}
                    </div>
                  </details>
                </div>
              </div>

              {/* Column 2: Cover Image */}
              <div>
                <div className="flex flex-col gap-1 h-full">
                  <span className="text-[14px] sm:text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider mb-2">
                    Imagine Principală
                  </span>
                  <div className="relative aspect-square md:aspect-auto md:flex-1 w-full bg-gray-50 rounded-[16px] overflow-hidden border border-gray-100 group/img">
                    {displayCoverImage ? (
                      <img
                        src={getThumbnailImageUrl(displayCoverImage, 800)}
                        alt="Property"
                        decoding="async"
                        className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover/img:scale-110"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-200">
                        <Database size={40} className="mb-2" />
                        <span className="text-[12px] sm:text-[10px] font-semibold uppercase tracking-widest">
                          Nicio imagine
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </MolSectionCard>

          <div className="space-y-4">
            <MolSectionCard id="detaliigenerale" title="Detalii Generale">
              <DetaliiGeneraleSection
                data={crmData?.detaliiGenerale}
                onUpdate={wrapFieldUpdate}
                categoria={crmData?.detaliiGenerale?.categoria}
              />
            </MolSectionCard>
            <MolSectionCard id="caracteristici" title="Caracteristici">
              <CaracteristiciSection
                data={crmData?.caracteristici}
                onUpdate={wrapFieldUpdate}
                categoria={crmData?.detaliiGenerale?.categoria}
              />
            </MolSectionCard>
            <MolSectionCard id="utilitati" title="Utilități">
              <UtilitatiSection
                data={crmData?.utilitati}
                onUpdate={wrapFieldUpdate}
                categoria={crmData?.detaliiGenerale?.categoria}
              />
            </MolSectionCard>
            <MolSectionCard id="pret" title="Preț">
              <PretSection
                data={crmData?.pret}
                tranzactie={crmData?.detaliiGenerale?.tranzactie}
                onUpdate={wrapFieldUpdate}
              />
            </MolSectionCard>
            <MolSectionCard id="descriere" title="Descriere">
              <DescriereSection
                data={crmData?.descriere}
                onUpdate={wrapFieldUpdate}
                fullCRMData={crmData}
                propertyId={lead.propertyId}
              />
            </MolSectionCard>
            <MolSectionCard id="imagini" title="Imagini">
              <ImaginiSection
                data={crmData?.imagini}
                onUpdate={wrapFieldUpdate}
                fullCRMData={crmData}
                propertyId={lead.propertyId}
              />
            </MolSectionCard>
          </div>

          {/* Bottom Save Bar */}
          <div className="pt-4 pb-12 flex items-center justify-end gap-4 border-t border-gray-200">
            <button
              type="button"
              onClick={onCancel}
              className="h-[48px] sm:h-9 px-4 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-semibold transition-colors cursor-pointer"
            >
              Înapoi la Prezentare
            </button>
            <button
              type="button"
              onClick={() => void handleSaveAndClose()}
              className="h-[48px] sm:h-9 px-5 rounded-lg bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              <Check size={14} className="text-brand-gold" />
              <span>Salvează Modificările</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
);

OrgPropertyEditForm.displayName = "OrgPropertyEditForm";
