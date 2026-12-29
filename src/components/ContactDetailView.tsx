import React, { useEffect, useMemo, useState } from "react";
import { Check, Loader2, Mail, MessageSquare, Pencil, Phone, User, X } from "lucide-react";
import type { WhatsAppChatLaunchTarget } from "../core/whatsapp/typ_whatsapp";
import {
  CONTACT_CATEGORY_OPTIONS,
  Contact,
  ContactCategory,
  ContactType,
  contactsService,
  getContactStatusOptions,
  normalizeContactCategory,
  normalizeContactStatusForType,
} from "../services/contactsService";
import { Lead } from "../services/leadsService";
import type { StaffMember } from "../services/staffService";
import { LeadCard } from "./LeadCard";
import { InlineDetailField } from "./InlineDetailField";
import { MolDetailHeaderBar } from "../ui/molecules/common/mol_detail-header-bar";
import { resolveContactDisplayCode } from "../utils/entityIdFormat";
import {
  buildLeadTransactionLookup,
  getContactTypeDisplayLabel,
  resolveEffectiveContactType,
} from "../utils/leadPresentationUtils";
import toast from "react-hot-toast";

const CONTACT_TYPE_OPTIONS: { value: ContactType; label: string }[] = [
  { value: "Landlord", label: "Locator" },
  { value: "Seller", label: "Vânzător" },
  { value: "Buyer", label: "Cumpărător" },
  { value: "Renter", label: "Chiriaș" },
];

interface ContactDetailViewProps {
  contact: Contact;
  leads: Lead[];
  contacts: Contact[];
  staffMembers?: StaffMember[];
  onBack: () => void;
  onContactUpdated: (updated: Contact) => void;
  onSelectLead: (lead: Lead) => void;
  onContactClick?: (contact: Contact) => void;
  onAgentClick?: (agent: StaffMember) => void;
  onOpenWhatsAppChat?: (target: WhatsAppChatLaunchTarget) => void;
}

const resolveDisplayPhone = (c: Contact): string =>
  (
    c.phone ||
    c.companyDetails?.telefonCompanie ||
    c.advancedContact?.telefon ||
    c.legalRepresentative?.telefon ||
    ""
  ).trim();

const resolveDisplayEmail = (c: Contact): string =>
  (
    c.email ||
    c.companyDetails?.emailCompanie ||
    c.advancedContact?.email ||
    c.legalRepresentative?.email ||
    ""
  ).trim();

const resolveCompanyName = (c: Contact): string =>
  (
    c.companyDetails?.denumireSocietate ||
    c.company ||
    `${c.firstName || ""} ${c.lastName || ""}`.trim()
  ).trim();

export const ContactDetailView: React.FC<ContactDetailViewProps> = ({
  contact,
  leads,
  contacts,
  staffMembers = [],
  onBack,
  onContactUpdated,
  onSelectLead,
  onContactClick,
  onAgentClick,
  onOpenWhatsAppChat,
}) => {
  const isCompany = contact.personType === "juridica";
  const resolvedPhone = resolveDisplayPhone(contact);
  const resolvedEmail = resolveDisplayEmail(contact);
  const resolvedCompanyName = resolveCompanyName(contact);

  const leadTransactionByKey = useMemo(() => buildLeadTransactionLookup(leads), [leads]);
  const resolvedContactTypeLabel = useMemo(
    () => getContactTypeDisplayLabel(contact, leadTransactionByKey),
    [contact, leadTransactionByKey]
  );
  const resolvedEffectiveType = useMemo(
    () => resolveEffectiveContactType(contact, leadTransactionByKey),
    [contact, leadTransactionByKey]
  );

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [firstNameDraft, setFirstNameDraft] = useState(contact.firstName || "");
  const [lastNameDraft, setLastNameDraft] = useState(contact.lastName || "");
  const [companyNameDraft, setCompanyNameDraft] = useState(resolvedCompanyName);
  const [phoneDraft, setPhoneDraft] = useState(resolvedPhone);
  const [emailDraft, setEmailDraft] = useState(resolvedEmail);
  const [typeDraft, setTypeDraft] = useState<string>(resolvedContactTypeLabel || "Locator");
  const [categoryDraft, setCategoryDraft] = useState<ContactCategory>(
    normalizeContactCategory(contact.category)
  );
  const [statusDraft, setStatusDraft] = useState<string>(
    normalizeContactStatusForType(contact.status, contact.type)
  );
  const [propertyIdDraft, setPropertyIdDraft] = useState(contact.propertyId || "");
  const [commissionDraft, setCommissionDraft] = useState(contact.commissionValue || "");

  useEffect(() => {
    setIsEditing(false);
    setFirstNameDraft(contact.firstName || "");
    setLastNameDraft(contact.lastName || "");
    setCompanyNameDraft(resolvedCompanyName);
    setPhoneDraft(resolvedPhone);
    setEmailDraft(resolvedEmail);
    setTypeDraft(resolvedContactTypeLabel || "Locator");
    setCategoryDraft(normalizeContactCategory(contact.category));
    setStatusDraft(normalizeContactStatusForType(contact.status, contact.type));
    setPropertyIdDraft(contact.propertyId || "");
    setCommissionDraft(contact.commissionValue || "");
  }, [
    contact.id,
    contact.firstName,
    contact.lastName,
    resolvedCompanyName,
    resolvedPhone,
    resolvedEmail,
    resolvedContactTypeLabel,
    contact.type,
    contact.category,
    contact.status,
    contact.propertyId,
    contact.commissionValue,
  ]);

  const activeDraftTypeValue: ContactType = useMemo(() => {
    return (
      CONTACT_TYPE_OPTIONS.find((opt) => opt.label === typeDraft)?.value ||
      (resolvedEffectiveType !== "Agent" ? resolvedEffectiveType : "Landlord")
    );
  }, [typeDraft, resolvedEffectiveType]);

  const statusOptionsForActiveType = useMemo(
    () => getContactStatusOptions(isEditing ? activeDraftTypeValue : contact.type),
    [isEditing, activeDraftTypeValue, contact.type]
  );

  const handleTypeDraftChange = (nextLabel: string) => {
    setTypeDraft(nextLabel);
    const nextTypeVal =
      CONTACT_TYPE_OPTIONS.find((opt) => opt.label === nextLabel)?.value || "Landlord";
    setStatusDraft((prev) => normalizeContactStatusForType(prev, nextTypeVal));
  };

  const startEdit = () => {
    setFirstNameDraft(contact.firstName || "");
    setLastNameDraft(contact.lastName || "");
    setCompanyNameDraft(resolvedCompanyName);
    setPhoneDraft(resolvedPhone);
    setEmailDraft(resolvedEmail);
    setTypeDraft(resolvedContactTypeLabel || "Locator");
    setCategoryDraft(normalizeContactCategory(contact.category));
    setStatusDraft(normalizeContactStatusForType(contact.status, contact.type));
    setPropertyIdDraft(contact.propertyId || "");
    setCommissionDraft(contact.commissionValue || "");
    setIsEditing(true);
  };

  const cancelEdit = () => {
    setIsEditing(false);
  };

  useEffect(() => {
    if (!isEditing || isSaving) return;
    const handleEscapeCancel = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setIsEditing(false);
    };
    window.addEventListener("keydown", handleEscapeCancel);
    return () => window.removeEventListener("keydown", handleEscapeCancel);
  }, [isEditing, isSaving]);

  const handleSave = async () => {
    if (!contact.id) {
      setIsEditing(false);
      return;
    }

    const mappedType =
      CONTACT_TYPE_OPTIONS.find((opt) => opt.label === typeDraft)?.value ||
      (resolvedEffectiveType !== "Agent" ? resolvedEffectiveType : "Landlord");
    const normalizedCategory = normalizeContactCategory(categoryDraft);
    const normalizedStatus = normalizeContactStatusForType(statusDraft, mappedType);
    const cleanPhone = phoneDraft.trim();
    const cleanEmail = emailDraft.trim();

    setIsSaving(true);
    try {
      const updates: Partial<Contact> = isCompany
        ? {
            firstName: "",
            lastName: companyNameDraft.trim(),
            company: companyNameDraft.trim(),
            phone: cleanPhone,
            email: cleanEmail,
            type: mappedType,
            category: normalizedCategory,
            status: normalizedStatus,
            propertyId: propertyIdDraft.trim(),
            commissionValue: commissionDraft.trim(),
            companyDetails: {
              ...(contact.companyDetails || {
                denumireSocietate: "",
                cuiCif: "",
                nrRegCom: "",
                tipSocietate: "",
                taraInregistrare: "România",
                telefonCompanie: "",
                emailCompanie: "",
                website: "",
                dataInfiintarii: "",
                codCaenPrincipal: "",
              }),
              denumireSocietate: companyNameDraft.trim(),
              telefonCompanie: cleanPhone,
              emailCompanie: cleanEmail,
            },
          }
        : {
            firstName: firstNameDraft.trim(),
            lastName: lastNameDraft.trim(),
            phone: cleanPhone,
            email: cleanEmail,
            type: mappedType,
            category: normalizedCategory,
            status: normalizedStatus,
            propertyId: propertyIdDraft.trim(),
            commissionValue: commissionDraft.trim(),
            ...(contact.advancedContact
              ? {
                  advancedContact: {
                    ...contact.advancedContact,
                    telefon: cleanPhone,
                    email: cleanEmail,
                  },
                }
              : {}),
          };
      const persisted = await contactsService.updateContact(contact.id, updates);
      onContactUpdated({ ...contact, ...updates, ...persisted });
      setIsEditing(false);
      toast.success("Datele contactului au fost salvate!");
    } catch (err) {
      console.error("Failed to update contact:", err);
      toast.error("Eroare la salvarea contactului.");
    } finally {
      setIsSaving(false);
    }
  };

  const associatedLead = leads.find(
    (l) => l.id === contact.propertyId || (l.propertyId && l.propertyId === contact.propertyId)
  );

  const headerTitle = isCompany
    ? resolvedCompanyName || "Societate fără nume"
    : `${contact.firstName || ""} ${contact.lastName || ""}`.trim() || "Contact fără nume";

  return (
    <div className="w-full h-full flex flex-col bg-gray-50 overflow-hidden font-sans">
      {/* Top Sticky Header */}
      <MolDetailHeaderBar
        onBack={onBack}
        backTitle="Înapoi la listă"
        title={headerTitle}
        entityId={resolveContactDisplayCode(contact.contactId) || contact.contactId}
        rightSlot={
          resolvedPhone && onOpenWhatsAppChat ? (
            <div className="flex items-center px-4 h-full shrink-0">
              <button
                type="button"
                onClick={() =>
                  onOpenWhatsAppChat({
                    phone: resolvedPhone,
                    contactName: headerTitle,
                    contactId: contact.id,
                    contactCode: contact.contactId || null,
                  })
                }
                className="h-[40px] sm:h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-brand-navy hover:text-white hover:border-brand-navy text-brand-navy text-[14px] sm:text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                title={`Scrie pe WhatsApp către ${resolvedPhone}`}
              >
                <MessageSquare size={13} className="text-brand-gold shrink-0" />
                <span>Scrie pe WhatsApp</span>
              </button>
            </div>
          ) : undefined
        }
      />

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
        <div className="max-w-4xl mx-auto space-y-4">
          {/* Contact Details Card */}
          <div className="p-5 sm:p-6 bg-white border border-gray-200 rounded-xl shadow-2xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <User size={14} className="text-brand-gold" />
                <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  Date Contact
                </h3>
              </div>

              {isEditing ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={cancelEdit}
                    className="h-[40px] sm:h-7 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[13px] sm:text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <X size={12} />
                    <span>Anulează</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleSave()}
                    className="h-[40px] sm:h-7 px-3 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-semibold flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer shadow-2xs"
                  >
                    {isSaving ? (
                      <Loader2 size={12} className="animate-spin text-brand-gold" />
                    ) : (
                      <Check size={12} className="text-brand-gold" />
                    )}
                    <span>{isSaving ? "Se salvează..." : "Salvează"}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={startEdit}
                  className="h-[40px] sm:h-7 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy text-[13px] sm:text-[11px] font-semibold flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
                >
                  <Pencil size={11} className="text-brand-gold" />
                  <span>Modifică</span>
                </button>
              )}
            </div>

            <div className={`grid grid-cols-1 md:grid-cols-2 ${isEditing ? "gap-[16px]" : "gap-4"}`}>
              {isCompany ? (
                <InlineDetailField
                  label="Denumire societate"
                  value={resolvedCompanyName || "-"}
                  editValue={companyNameDraft}
                  isEditing={isEditing}
                  onChange={setCompanyNameDraft}
                  placeholder="Denumire societate"
                  valueClassName="text-brand-navy font-normal"
                />
              ) : (
                <>
                  <InlineDetailField
                    label="Prenume"
                    value={contact.firstName || "-"}
                    editValue={firstNameDraft}
                    isEditing={isEditing}
                    onChange={setFirstNameDraft}
                    placeholder="Prenume"
                    valueClassName="text-brand-navy font-normal"
                  />

                  <InlineDetailField
                    label="Nume"
                    value={contact.lastName || "-"}
                    editValue={lastNameDraft}
                    isEditing={isEditing}
                    onChange={setLastNameDraft}
                    placeholder="Nume"
                    valueClassName="text-brand-navy font-normal"
                  />
                </>
              )}

              <InlineDetailField
                label="Telefon"
                type="tel"
                value={resolvedPhone || "-"}
                editValue={phoneDraft}
                isEditing={isEditing}
                onChange={setPhoneDraft}
                placeholder="07xx xxx xxx"
                valueClassName="text-gray-900 font-normal tabular-nums"
                viewActions={
                  resolvedPhone ? (
                    <a
                      href={`tel:${resolvedPhone}`}
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center justify-center w-6 h-6 rounded-md bg-white border border-gray-200 text-gray-400 hover:text-brand-gold hover:border-gray-300 shadow-2xs transition-colors"
                      title="Apelează"
                    >
                      <Phone size={11} />
                    </a>
                  ) : undefined
                }
              />

              <InlineDetailField
                label="Email"
                type="email"
                value={resolvedEmail || "-"}
                editValue={emailDraft}
                isEditing={isEditing}
                onChange={setEmailDraft}
                placeholder="email@domeniu.ro"
                valueClassName="text-gray-900 font-normal break-all"
                viewActions={
                  resolvedEmail ? (
                    <a
                      href={`mailto:${resolvedEmail}`}
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center justify-center w-6 h-6 rounded-md bg-white border border-gray-200 text-gray-400 hover:text-brand-gold hover:border-gray-300 shadow-2xs transition-colors"
                      title="Trimite email"
                    >
                      <Mail size={11} />
                    </a>
                  ) : undefined
                }
              />

              <InlineDetailField
                label="Tip Contact"
                value={resolvedContactTypeLabel || "-"}
                editValue={typeDraft}
                isEditing={isEditing}
                onChange={handleTypeDraftChange}
                options={CONTACT_TYPE_OPTIONS.map((o) => o.label)}
              />

              <InlineDetailField
                label="Categorie"
                value={normalizeContactCategory(contact.category)}
                editValue={categoryDraft}
                isEditing={isEditing}
                onChange={(val) => setCategoryDraft(normalizeContactCategory(val))}
                options={CONTACT_CATEGORY_OPTIONS.map((o) => o.label)}
              />

              <InlineDetailField
                label="Status Contact"
                value={normalizeContactStatusForType(contact.status, contact.type)}
                editValue={statusDraft}
                isEditing={isEditing}
                onChange={setStatusDraft}
                options={statusOptionsForActiveType.map((o) => o.label)}
              />

              <InlineDetailField
                label="ID Proprietate Asociată"
                value={contact.propertyId || "-"}
                editValue={propertyIdDraft}
                isEditing={isEditing}
                onChange={setPropertyIdDraft}
                placeholder="Ex: P1001"
                valueClassName="text-gray-800 font-normal tabular-nums"
              />

              <InlineDetailField
                label="Comision"
                value={contact.commissionValue || "-"}
                editValue={commissionDraft}
                isEditing={isEditing}
                onChange={setCommissionDraft}
                placeholder="Ex: 2% / 50%"
                valueClassName="text-gray-800 font-normal tabular-nums"
              />
            </div>
          </div>

          {/* Associated Property */}
          {associatedLead && (
            <div className="space-y-4">
              <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy px-1">
                Proprietate Asociată
              </h3>
              <LeadCard
                lead={associatedLead}
                contacts={contacts.filter(
                  (c) =>
                    c.propertyId === associatedLead.id ||
                    (associatedLead.propertyId && c.propertyId === associatedLead.propertyId)
                )}
                staffMembers={staffMembers}
                onClick={() => onSelectLead(associatedLead)}
                onContactClick={onContactClick}
                onAgentClick={onAgentClick}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
