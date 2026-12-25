import React from "react";
import { User, Users } from "lucide-react";
import type { Contact, ContactPersonType } from "../../../services/contactsService";
import type { StaffMember } from "../../../services/staffService";
import type { Lead } from "../../../services/leadsService";
import type { PropertyCriteriaFormState } from "../../../core/crm/cfg_property-criteria";
import type { CriteriaSectionKey } from "../../../utils/criteriaValueParsers";
import { SectionActionButtons } from "../../molecules/common/mol_detail-section-controls";
import {
  ContactTagsPicker,
  getContactDisplayName,
  type MatchedExistingContact,
  type SelectedContactItem,
} from "../../../components/EntityTagPickers";
import { areContactCodesEquivalent, resolveContactDisplayCode } from "../../../utils/entityIdFormat";
import type { ManualContactFormData } from "../../../components/ManualContactFields";
import { DetailAgentSection } from "./org_detail-agent-section";
import { DetailDomainExtraSections } from "./org_detail-domain-extra-sections";
import type { SelectedGeneratedContractItem } from "../../molecules/common/mol_generated-contracts-picker";
import {
  useEntityNavigation,
  isMeaningfulPersonLabel,
} from "../../../core/crm/ctx_entity-navigation";

export interface ResolvedLeadClientInfo {
  contact: Contact | null;
  idCode: string;
  fullName: string;
  contactTypeLabel: string;
  personTypeLabel: string;
  phone: string;
  email: string;
  extraCount: number;
  allContacts: SelectedContactItem[];
}

export interface ResolvedLeadAgentInfo {
  member: StaffMember | null;
  idCode: string;
  fullName: string;
  phone: string;
  email: string;
  role: string;
}

export interface DetailPeopleSectionsProps {
  activeState: PropertyCriteriaFormState;
  draft: PropertyCriteriaFormState;
  contacts: Contact[];
  staffMembers: StaffMember[];
  properties: Lead[];
  editingSection: CriteriaSectionKey | null;
  savingSection: CriteriaSectionKey | null;
  isOwnerVariant: boolean;
  isLeadOrCerere: boolean;
  isVanzari: boolean;
  isInchirieri: boolean;
  persoanaTitle: string;
  agentTitle: string;
  pendingAutoEditKey: string | null;
  resolvedLeadClient: ResolvedLeadClientInfo;
  resolvedLeadAgent: ResolvedLeadAgentInfo;
  cardShellClass: string;
  cardHeaderClass: string;
  iconBoxClass: string;
  labelStyle: string;
  pickerContainerStyle: string;
  onStartEdit: (section: CriteriaSectionKey) => void;
  onCancelEdit: () => void;
  onSaveSection: (section: CriteriaSectionKey) => void;
  setField: <K extends keyof PropertyCriteriaFormState>(
    key: K,
    value: PropertyCriteriaFormState[K]
  ) => void;
  onSelectOwnerContacts: (nextList: SelectedContactItem[]) => void;
  onEnableManualContactMode: (prefillName?: string) => void;
  onBackToContactSearch: () => void;
  onManualPersonTypeChange: (nextType: ContactPersonType) => void;
  onManualContactChange: (
    updater: (prev: ManualContactFormData) => ManualContactFormData
  ) => void;
  onManualOwnerChangeAt: (
    index: number,
    updater: (prev: ManualContactFormData) => ManualContactFormData
  ) => void;
  onAddManualOwner: () => void;
  onRemoveManualOwner: (index: number) => void;
  onResolveDuplicateContact: (matched: MatchedExistingContact, openEdit: boolean) => void;
  onAutoEditHandled: () => void;
  onContactClick?: (contact: Contact) => void;
  onAgentClick?: (agent: StaffMember) => void;
  onSelectProperty?: (property: Lead) => void;
  onContractClick?: (item: SelectedGeneratedContractItem) => void;
}

const renderLeadInfoRow = (label: string, content: React.ReactNode) => (
  <div className="min-w-0">
    <div className="text-[12px] leading-4 font-semibold text-brand-navy mb-1 select-none">
      {label}
    </div>
    <div className="text-[12px] leading-5 text-gray-800 font-normal break-words">{content}</div>
  </div>
);

export const DetailPeopleSections: React.FC<DetailPeopleSectionsProps> = React.memo(
  ({
    activeState,
    draft,
    contacts,
    staffMembers,
    properties,
    editingSection,
    savingSection,
    isOwnerVariant,
    isLeadOrCerere,
    isVanzari,
    isInchirieri,
    persoanaTitle,
    agentTitle,
    pendingAutoEditKey,
    resolvedLeadClient,
    resolvedLeadAgent,
    cardShellClass,
    cardHeaderClass,
    iconBoxClass,
    labelStyle,
    pickerContainerStyle,
    onStartEdit,
    onCancelEdit,
    onSaveSection,
    setField,
    onSelectOwnerContacts,
    onAutoEditHandled,
    onContactClick,
    onAgentClick,
    onSelectProperty,
    onContractClick,
  }) => {
    const entityNav = useEntityNavigation();
    const isEditingPersoana = editingSection === "persoana";
    const isEditingAgent = editingSection === "agent";

    const canClickPrimaryContact = Boolean(
      (resolvedLeadClient.contact && onContactClick) ||
        (entityNav.isAvailable &&
          (resolvedLeadClient.idCode || isMeaningfulPersonLabel(resolvedLeadClient.fullName)))
    );

    const handleOpenPrimaryContact = () => {
      if (resolvedLeadClient.contact && onContactClick) {
        onContactClick(resolvedLeadClient.contact);
        return;
      }
      if (!entityNav.isAvailable) return;
      const firstSelected = activeState.selectedContacts?.[0];
      entityNav.openContact({
        contact: resolvedLeadClient.contact,
        id: firstSelected?.id,
        code: resolvedLeadClient.idCode || firstSelected?.code,
        name: resolvedLeadClient.fullName || firstSelected?.name,
        phone: resolvedLeadClient.phone || firstSelected?.phone,
        email: resolvedLeadClient.email || firstSelected?.email,
        roleHint: isOwnerVariant ? "owner" : "client",
        transactionHint: isVanzari ? "Vanzare" : "Inchiriere",
      });
    };

    const persoanaSection = (
      <section id="sec-persoana" className={`${cardShellClass} h-full flex flex-col`}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <User size={15} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-brand-navy truncate">
              {persoanaTitle}
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditingPersoana}
            isSaving={savingSection === "persoana"}
            onStartEdit={() => onStartEdit("persoana")}
            onCancel={onCancelEdit}
            onSave={() => onSaveSection("persoana")}
          />
        </div>
        <div className="p-5 flex-1 space-y-4">
          {isEditingPersoana && (
            <ContactTagsPicker
              label={`Selectează ${persoanaTitle.toLowerCase()}`}
              placeholder={`Caută ${persoanaTitle.toLowerCase()}...`}
              entityLabel={persoanaTitle}
              defaultContactType={
                isOwnerVariant
                  ? isInchirieri
                    ? "Landlord"
                    : "Seller"
                  : isInchirieri
                    ? "Renter"
                    : "Buyer"
              }
              contacts={contacts}
              selected={draft.selectedContacts}
              onChange={(next) =>
                isOwnerVariant
                  ? onSelectOwnerContacts(next)
                  : setField("selectedContacts", next)
              }
              disabled={savingSection === "persoana"}
              allowInlineEdit
              allowInlineCreate
              singleSelect={!isOwnerVariant}
              autoEditContactKey={isOwnerVariant ? pendingAutoEditKey : null}
              onAutoEditHandled={onAutoEditHandled}
              labelClassName={labelStyle}
              containerClassName={pickerContainerStyle}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
            {renderLeadInfoRow(
              "ID",
              resolvedLeadClient.idCode ? (
                canClickPrimaryContact ? (
                  <button
                    type="button"
                    onClick={handleOpenPrimaryContact}
                    className="table-id-badge-interactive"
                  >
                    <Users size={11} className="text-gray-400 shrink-0" />
                    <span>{resolvedLeadClient.idCode.replace(/^#+/, "")}</span>
                  </button>
                ) : (
                  <span className="table-id-badge">
                    <Users size={11} className="text-gray-400 shrink-0" />
                    <span>{resolvedLeadClient.idCode.replace(/^#+/, "")}</span>
                  </span>
                )
              ) : (
                <span className="text-gray-400">-</span>
              )
            )}
            {renderLeadInfoRow(
              "Nume și prenume",
              resolvedLeadClient.fullName ? (
                canClickPrimaryContact ? (
                  <button
                    type="button"
                    onClick={handleOpenPrimaryContact}
                    className="text-left text-gray-800 hover:text-brand-navy hover:underline font-medium cursor-pointer"
                  >
                    {resolvedLeadClient.fullName}
                  </button>
                ) : (
                  <span className="font-medium text-gray-800">
                    {resolvedLeadClient.fullName}
                  </span>
                )
              ) : (
                <span className="text-gray-400">-</span>
              )
            )}
            {renderLeadInfoRow(
              "Tip contact",
              resolvedLeadClient.contactTypeLabel ? (
                <span>{resolvedLeadClient.contactTypeLabel}</span>
              ) : (
                <span className="text-gray-400">-</span>
              )
            )}
            {renderLeadInfoRow(
              "Tip persoană",
              resolvedLeadClient.personTypeLabel ? (
                <span>{resolvedLeadClient.personTypeLabel}</span>
              ) : (
                <span className="text-gray-400">-</span>
              )
            )}
            {renderLeadInfoRow(
              "Telefon",
              resolvedLeadClient.phone ? (
                <a
                  href={`tel:${resolvedLeadClient.phone.replace(/\s+/g, "")}`}
                  className="text-brand-navy hover:underline tabular-nums"
                >
                  {resolvedLeadClient.phone}
                </a>
              ) : (
                <span className="text-gray-400">-</span>
              )
            )}
            {renderLeadInfoRow(
              "Email",
              resolvedLeadClient.email ? (
                <a
                  href={`mailto:${resolvedLeadClient.email}`}
                  className="text-brand-navy hover:underline break-all"
                >
                  {resolvedLeadClient.email}
                </a>
              ) : (
                <span className="text-gray-400">-</span>
              )
            )}
          </div>

          {resolvedLeadClient.extraCount > 0 && (
            <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-gray-500 mr-1">
                Alte contacte:
              </span>
              {resolvedLeadClient.allContacts.slice(1).map((c, idx) => {
                const matchedIdx = contacts.findIndex(
                  (ct, cIdx) =>
                    (c.id && ct.id === c.id) ||
                    (c.code &&
                      areContactCodesEquivalent(
                        resolveContactDisplayCode(ct.contactId, cIdx),
                        c.code
                      ))
                );
                const matchedContact = matchedIdx >= 0 ? contacts[matchedIdx] : undefined;
                const chipCode = matchedContact
                  ? resolveContactDisplayCode(matchedContact.contactId, matchedIdx)
                  : resolveContactDisplayCode(c.code) || c.code;
                const chipName = matchedContact
                  ? getContactDisplayName(matchedContact)
                  : c.name;
                const chipInner = (
                  <>
                    <Users size={11} className="text-gray-400 shrink-0" />
                    {chipCode && (
                      <span className="tabular-nums">
                        {chipCode.replace(/^#+/, "")}
                      </span>
                    )}
                    <span>{chipName}</span>
                  </>
                );
                const canClickChip = Boolean(
                  (matchedContact && onContactClick) ||
                    (entityNav.isAvailable &&
                      (c.id || chipCode || isMeaningfulPersonLabel(chipName)))
                );
                return canClickChip ? (
                  <button
                    key={c.id || c.code || `${c.name}_${idx}`}
                    type="button"
                    onClick={() => {
                      if (matchedContact && onContactClick) {
                        onContactClick(matchedContact);
                      } else if (entityNav.isAvailable) {
                        entityNav.openContact({
                          contact: matchedContact,
                          id: c.id,
                          code: chipCode,
                          name: chipName,
                          phone: c.phone,
                          email: c.email,
                          roleHint: isOwnerVariant ? "owner" : "client",
                          transactionHint: isVanzari ? "Vanzare" : "Inchiriere",
                        });
                      }
                    }}
                    className="table-id-badge-interactive"
                  >
                    {chipInner}
                  </button>
                ) : (
                  <span
                    key={c.id || c.code || `${c.name}_${idx}`}
                    className="table-id-badge"
                  >
                    {chipInner}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </section>
    );

    const agentSection = (
      <DetailAgentSection
        draft={draft}
        staffMembers={staffMembers}
        agentTitle={agentTitle}
        isEditing={isEditingAgent}
        isSaving={savingSection === "agent"}
        resolvedLeadAgent={resolvedLeadAgent}
        cardShellClass={cardShellClass}
        cardHeaderClass={cardHeaderClass}
        iconBoxClass={iconBoxClass}
        labelStyle={labelStyle}
        pickerContainerStyle={pickerContainerStyle}
        onStartEdit={onStartEdit}
        onCancelEdit={onCancelEdit}
        onSaveSection={onSaveSection}
        setField={setField}
        onAgentClick={onAgentClick}
      />
    );

    return (
      <DetailDomainExtraSections
        agentSection={agentSection}
        persoanaSection={persoanaSection}
        activeState={activeState}
        draft={draft}
        properties={properties}
        editingSection={editingSection}
        savingSection={savingSection}
        isOwnerVariant={isOwnerVariant}
        isLeadOrCerere={isLeadOrCerere}
        isVanzari={isVanzari}
        isInchirieri={isInchirieri}
        cardShellClass={cardShellClass}
        cardHeaderClass={cardHeaderClass}
        iconBoxClass={iconBoxClass}
        labelStyle={labelStyle}
        pickerContainerStyle={pickerContainerStyle}
        onStartEdit={onStartEdit}
        onCancelEdit={onCancelEdit}
        onSaveSection={onSaveSection}
        setField={setField}
        onSelectProperty={onSelectProperty}
        onContractClick={onContractClick}
      />
    );
  }
);
DetailPeopleSections.displayName = "DetailPeopleSections";
