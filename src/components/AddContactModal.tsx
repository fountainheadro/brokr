import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, Loader2, UserPlus, ChevronDown, Plus } from "lucide-react";
import {
  CONTACT_CATEGORY_OPTIONS,
  contactsService,
  type ContactCategory,
  type ContactType,
} from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import toast from "react-hot-toast";
import {
  ManualContactBasicFields,
  ManualContactAdvancedFields,
  ManualContactPJAdvancedFields,
  ManualContactRepresentativesFields,
  createInitialManualContactData,
  buildContactPayloadFromManualData,
  type ManualContactFormData,
} from "./ManualContactFields";
import { useCallCenterSources } from "../hooks/useCallCenterSources";

interface AddContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultPropertyId?: string;
  staffMembers?: StaffMember[];
  defaultResponsible?: string;
  defaultContactType?: ContactType;
}

const ContactAccordionSection: React.FC<{
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ title, isOpen, onToggle, children }) => (
  <div className="border border-gray-200 rounded-lg bg-white">
    <button
      type="button"
      onClick={onToggle}
      className={`w-full h-[48px] sm:h-9 px-3.5 flex items-center justify-between text-left bg-gray-50/80 hover:bg-gray-100/80 transition-[background-color] cursor-pointer outline-none focus:outline-none focus-visible:outline-none border-b ${
        isOpen ? "rounded-t-lg border-gray-200" : "rounded-lg border-transparent"
      }`}
    >
      <span className="text-[14px] sm:text-[12px] font-semibold text-brand-navy">{title}</span>
      <ChevronDown
        size={14}
        className={`text-gray-500 transition-transform duration-150 ${
          isOpen ? "rotate-180 text-brand-gold" : ""
        }`}
      />
    </button>
    {isOpen && <div className="p-3.5 space-y-3">{children}</div>}
  </div>
);

const ADD_CONTACT_TYPE_OPTIONS: Array<{ value: ContactType; label: string }> = [
  { value: "Landlord", label: "Locator" },
  { value: "Seller", label: "Vânzător" },
  { value: "Renter", label: "Chiriaș" },
  { value: "Buyer", label: "Cumpărător" },
];

const normalizeInitialContactType = (raw?: ContactType): ContactType => {
  if (!raw || raw === "Owner") return "Landlord";
  return raw;
};

export const AddContactModal: React.FC<AddContactModalProps> = ({
  isOpen,
  onClose,
  defaultPropertyId,
  defaultResponsible,
  defaultContactType = "Landlord",
}) => {
  const [form, setForm] = useState<ManualContactFormData>(() =>
    createInitialManualContactData()
  );
  const [selectedContactType, setSelectedContactType] = useState<ContactType>(() =>
    normalizeInitialContactType(defaultContactType)
  );
  const [selectedCategory, setSelectedCategory] = useState<ContactCategory>("Normal");
  const [selectedSource, setSelectedSource] = useState<string>("");
  const { portals: sourcePortals, socialMedia: sourceSocialMedia, otherSources } =
    useCallCenterSources(isOpen);
  const [openAccordion, setOpenAccordion] = useState<
    "basic" | "advanced" | "pjAdvanced" | "representatives" | null
  >("basic");
  const toggleAccordion = (key: "basic" | "advanced" | "pjAdvanced" | "representatives") => {
    setOpenAccordion((prev) => (prev === key ? null : key));
  };
  const [loading, setLoading] = useState(false);
  const firstInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setForm(createInitialManualContactData());
      setSelectedContactType(normalizeInitialContactType(defaultContactType));
      setSelectedCategory("Normal");
      setSelectedSource("");
      setOpenAccordion("basic");
      const timer = setTimeout(() => {
        firstInputRef.current?.focus();
      }, 160);
      return () => clearTimeout(timer);
    }
  }, [isOpen, defaultContactType]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (form.personType === "juridica") {
      if (!form.denumire.trim()) {
        setOpenAccordion("basic");
        toast.error("Denumirea este obligatorie.");
        return;
      }
    } else if (!form.lastName.trim() || !form.firstName.trim()) {
      setOpenAccordion("basic");
      toast.error("Numele și prenumele sunt obligatorii.");
      return;
    }

    if (!form.phone.trim()) {
      setOpenAccordion("basic");
      toast.error("Numărul de telefon este obligatoriu.");
      return;
    }

    setLoading(true);
    try {
      const payload = buildContactPayloadFromManualData(form, {
        type: selectedContactType,
        propertyId: defaultPropertyId || "",
        responsible: defaultResponsible || "",
      });

      await contactsService.addContact({
        ...payload,
        category: selectedCategory,
        ...(selectedSource ? { source: selectedSource } : {}),
      });
      toast.success("Contactul a fost adăugat cu succes!");
      setForm(createInitialManualContactData());
      setSelectedCategory("Normal");
      setSelectedSource("");
      onClose();
    } catch (error: any) {
      console.error("[AddContactModal] Failed to create contact:", error);
      toast.error(
        `Eroare la salvarea contactului: ${error?.message || "Eroare necunoscută"}`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[300]">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/30 backdrop-blur-xs"
          />

          {/* Right Drawer (matching ProfileDrawer look & feel on mobile) */}
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
            className="fixed inset-y-0 right-0 w-[calc(100vw-3.5rem)] md:w-[30%] md:min-w-[320px] md:max-w-[30%] bg-white shadow-2xl z-[301] flex flex-col border-l border-gray-200 font-sans"
          >
            {/* Header */}
            <div className="h-[64px] sm:h-14 px-4 sm:px-5 border-b border-gray-200 flex items-center justify-between gap-2 shrink-0 bg-white select-none">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 sm:w-7 sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/15 flex items-center justify-center text-brand-navy shrink-0">
                  <UserPlus size={14} />
                </span>
                <h3 className="text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                  Adaugă Contact Nou
                </h3>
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

            {/* Form Body + Sticky Footer */}
            <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto custom-scrollbar p-5">
                <fieldset
                  disabled={loading}
                  className="border-0 p-0 m-0 min-w-0 space-y-3"
                >
                  {/* Accordion 1: Contact */}
                  <ContactAccordionSection
                    title="Contact"
                    isOpen={openAccordion === "basic"}
                    onToggle={() => toggleAccordion("basic")}
                  >
                    <div>
                      <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                        Tip Contact
                      </label>
                      <select
                        value={selectedContactType}
                        onChange={(e) => setSelectedContactType(e.target.value as ContactType)}
                        disabled={loading}
                        className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                      >
                        {ADD_CONTACT_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                        Categorie
                      </label>
                      <select
                        value={selectedCategory}
                        onChange={(e) => setSelectedCategory(e.target.value as ContactCategory)}
                        disabled={loading}
                        className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                      >
                        {CONTACT_CATEGORY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                        Sursă
                      </label>
                      <select
                        value={selectedSource}
                        onChange={(e) => setSelectedSource(e.target.value)}
                        disabled={loading}
                        className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                      >
                        <option value="">Selectează sursa...</option>
                        {sourcePortals.length > 0 && (
                          <optgroup label="Platforme imobiliare">
                            {sourcePortals.map((p) => (
                              <option key={p.providerId} value={p.label}>
                                {p.label}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {sourceSocialMedia.length > 0 && (
                          <optgroup label="Social media">
                            {sourceSocialMedia.map((sm) => (
                              <option key={sm.id} value={sm.label}>
                                {sm.label}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <optgroup label="Alte surse">
                          {otherSources.map((o) => (
                            <option key={o.key} value={o.label}>
                              {o.label}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>
                    <ManualContactBasicFields
                      data={form}
                      onChange={setForm}
                      disabled={loading}
                      firstInputRef={firstInputRef}
                      singleColumn
                    />
                  </ContactAccordionSection>

                  {form.personType === "juridica" ? (
                    <>
                      {/* Accordion 2 (PJ): PJ avansate */}
                      <ContactAccordionSection
                        title="PJ avansate"
                        isOpen={openAccordion === "pjAdvanced"}
                        onToggle={() => toggleAccordion("pjAdvanced")}
                      >
                        <ManualContactPJAdvancedFields
                          data={form}
                          onChange={setForm}
                          disabled={loading}
                        />
                      </ContactAccordionSection>

                      {/* Accordion 3 (PJ): Reprezentant */}
                      <ContactAccordionSection
                        title="Reprezentant"
                        isOpen={openAccordion === "representatives"}
                        onToggle={() => toggleAccordion("representatives")}
                      >
                        <ManualContactRepresentativesFields
                          data={form}
                          onChange={setForm}
                          disabled={loading}
                        />
                      </ContactAccordionSection>
                    </>
                  ) : (
                    /* Accordion 2 (PF): Contact avansate */
                    <ContactAccordionSection
                      title="Contact avansate"
                      isOpen={openAccordion === "advanced"}
                      onToggle={() => toggleAccordion("advanced")}
                    >
                      <ManualContactAdvancedFields
                        data={form}
                        onChange={setForm}
                        disabled={loading}
                      />
                    </ContactAccordionSection>
                  )}
                </fieldset>
              </div>

              {/* Sticky Footer */}
              <div className="p-4 border-t border-gray-200 bg-gray-50/80 shrink-0 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  className="h-[44px] sm:h-8 px-3 text-[14px] sm:text-[12px] font-normal text-gray-600 hover:text-brand-navy bg-white border border-gray-200 hover:bg-gray-100 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Anulează
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="h-[44px] sm:h-8 px-4 text-[14px] sm:text-[12px] font-semibold bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md transition-colors flex items-center gap-2 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {loading ? (
                    <>
                      <Loader2 size={13} className="animate-spin text-brand-gold" />
                      <span>Se salvează...</span>
                    </>
                  ) : (
                    <>
                      <Plus size={14} className="text-brand-gold" />
                      <span>Salvează Contact</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
