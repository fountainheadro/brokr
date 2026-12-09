import React from "react";
import { Users, UserPlus, Trash2, Plus } from "lucide-react";
import type { Contact, ContactPersonType } from "../../../services/contactsService";
import type { StaffMember } from "../../../services/staffService";
import type { Lead } from "../../../services/leadsService";
import type { PropertyCriteriaFormState } from "../../../core/crm/cfg_property-criteria";
import { AccordionSection } from "../../molecules/common/mol_criteria-form-controls";
import {
  ContactTagsPicker,
  PropertyTagsPicker,
  StaffSingleSelectPicker,
  DuplicateContactPhoneWarning,
  findExistingContactByPhone,
  type MatchedExistingContact,
  type SelectedContactItem,
} from "../../../components/EntityTagPickers";
import {
  PersonTypeSelectField,
  ManualContactBasicFields,
  ManualContactAdvancedFields,
  ManualContactPJAdvancedFields,
  ManualContactRepresentativesFields,
  formatManualContactFullName,
  MAX_MANUAL_OWNERS,
  type ManualContactFormData,
} from "../../../components/ManualContactFields";
import {
  IntermediereFormFields,
  ChiriasDoritFormFields,
  CumparatorDoritFormFields,
  SituatieActeFormFields,
} from "../../../components/DomainExtraSections";

export interface CriteriaPeopleSectionsProps {
  state: PropertyCriteriaFormState;
  contacts: Contact[];
  staffMembers: StaffMember[];
  properties: Lead[];
  disabled: boolean;
  isChirias: boolean;
  isCumparator: boolean;
  isOwnerVariant: boolean;
  isPropertyInternal: boolean;
  isPropertyMode: boolean;
  hideInteresati: boolean;
  hidePersonAdvanced: boolean;
  personAccordionTitle: string;
  personAdvancedAccordionTitle: string;
  pendingAutoEditKey: string | null;
  firstInputRef?: React.RefObject<HTMLInputElement | null>;
  isSectionOpen: (key: string) => boolean;
  toggleSection: (key: string) => void;
  setField: <K extends keyof PropertyCriteriaFormState>(
    key: K,
    value: PropertyCriteriaFormState[K]
  ) => void;
  onSelectContacts: (nextList: SelectedContactItem[]) => void;
  onEnableManualContactMode: (pendingName?: string) => void;
  onBackToContactSearch: () => void;
  onManualContactChange: (
    updater: (prev: ManualContactFormData) => ManualContactFormData
  ) => void;
  onManualOwnerChangeAt: (
    index: number,
    updater: (prev: ManualContactFormData) => ManualContactFormData
  ) => void;
  onManualPersonTypeChange: (nextType: ContactPersonType) => void;
  onAddManualOwner: () => void;
  onRemoveManualOwner: (index: number) => void;
  onResolveDuplicateContact: (matched: MatchedExistingContact, openEdit: boolean) => void;
  onAutoEditHandled: () => void;
}

export const CriteriaPeopleSections: React.FC<CriteriaPeopleSectionsProps> = React.memo(
  ({
    state,
    contacts,
    staffMembers,
    properties,
    disabled,
    isChirias,
    isCumparator,
    isOwnerVariant,
    isPropertyInternal,
    isPropertyMode,
    hideInteresati,
    hidePersonAdvanced,
    personAccordionTitle,
    personAdvancedAccordionTitle,
    pendingAutoEditKey,
    firstInputRef,
    isSectionOpen,
    toggleSection,
    setField,
    onSelectContacts,
    onEnableManualContactMode,
    onBackToContactSearch,
    onManualContactChange,
    onManualOwnerChangeAt,
    onManualPersonTypeChange,
    onAddManualOwner,
    onRemoveManualOwner,
    onResolveDuplicateContact,
    onAutoEditHandled,
  }) => {
    const renderManualPhoneWarning = (phoneValue: string) => {
      const matched = findExistingContactByPhone(contacts, phoneValue);
      if (!matched) return null;
      return (
        <DuplicateContactPhoneWarning
          matched={matched}
          disabled={disabled}
          onUse={(m) => onResolveDuplicateContact(m, false)}
          onEdit={(m) => onResolveDuplicateContact(m, true)}
        />
      );
    };

    const manualOwners =
      state.manualContacts && state.manualContacts.length > 0
        ? state.manualContacts
        : [state.manualContact];
    const ownerSingular = "Contact";
    const ownerSingularLower = "contact";

    return (
      <>
        <div className="grid grid-cols-1 gap-3">
          <AccordionSection
            title={personAccordionTitle}
            isOpen={isSectionOpen("persoana")}
            onToggle={() => toggleSection("persoana")}
          >
            <div className="grid grid-cols-2 gap-1 bg-gray-100 p-1 rounded-lg">
              <button
                type="button"
                disabled={disabled}
                onClick={onBackToContactSearch}
                className={`h-7 px-2 text-[11px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                  !state.manualContactMode
                    ? "bg-white text-[#051D35] shadow-xs"
                    : "text-gray-600 hover:text-[#051D35]"
                }`}
              >
                <Users size={12} />
                <span>Contact existent</span>
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onEnableManualContactMode()}
                className={`h-7 px-2 text-[11px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                  state.manualContactMode
                    ? "bg-white text-[#051D35] shadow-xs"
                    : "text-gray-600 hover:text-[#051D35]"
                }`}
              >
                <UserPlus size={12} />
                <span>Introducere manuală</span>
              </button>
            </div>

            {!state.manualContactMode ? (
              <ContactTagsPicker
                label="Contact"
                placeholder={`Caută ${personAccordionTitle.toLowerCase()}...`}
                entityLabel={personAccordionTitle}
                defaultContactType={
                  isOwnerVariant
                    ? isCumparator
                      ? "Seller"
                      : "Landlord"
                    : isChirias
                      ? "Renter"
                      : "Buyer"
                }
                contacts={contacts}
                selected={state.selectedContacts}
                onChange={onSelectContacts}
                disabled={disabled}
                allowInlineEdit
                singleColumn
                autoEditContactKey={pendingAutoEditKey}
                onAutoEditHandled={onAutoEditHandled}
                onSwitchToManual={(pending) => onEnableManualContactMode(pending)}
                firstInputRef={firstInputRef}
              />
            ) : isPropertyMode && state.manualContact.personType === "fizica" ? (
              <div className="space-y-3">
                <PersonTypeSelectField
                  value={state.manualContact.personType}
                  onChange={onManualPersonTypeChange}
                  disabled={disabled}
                />

                {manualOwners.length === 1 ? (
                  <ManualContactBasicFields
                    data={manualOwners[0]}
                    onChange={(updater) => onManualOwnerChangeAt(0, updater)}
                    disabled={disabled}
                    firstInputRef={firstInputRef}
                    hidePersonType
                    singleColumn
                    phoneWarning={renderManualPhoneWarning(manualOwners[0].phone)}
                  />
                ) : (
                  <div className="space-y-3">
                    {manualOwners.map((owner, idx) => {
                      const namePreview = formatManualContactFullName(owner);
                      return (
                        <div
                          key={`manual-owner-basic-${idx}`}
                          className="rounded-lg border border-gray-200 bg-gray-50/40 p-3 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-gray-200/80">
                            <span className="text-[11px] font-semibold text-[#051D35] truncate">
                              {ownerSingular} {idx + 1}
                              {namePreview ? ` — ${namePreview}` : ""}
                            </span>
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => onRemoveManualOwner(idx)}
                              title={`Șterge ${ownerSingularLower}`}
                              aria-label={`Șterge ${ownerSingularLower} ${idx + 1}`}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-gray-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 size={12} />
                              <span>Șterge</span>
                            </button>
                          </div>
                          <ManualContactBasicFields
                            data={owner}
                            onChange={(updater) => onManualOwnerChangeAt(idx, updater)}
                            disabled={disabled}
                            firstInputRef={idx === 0 ? firstInputRef : undefined}
                            hidePersonType
                            singleColumn
                            phoneWarning={renderManualPhoneWarning(owner.phone)}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  disabled={disabled || manualOwners.length >= MAX_MANUAL_OWNERS}
                  onClick={onAddManualOwner}
                  className="w-full h-8 px-3 rounded-md border border-dashed border-gray-300 hover:border-[#BE9662] bg-gray-50/60 hover:bg-[#BE9662]/5 text-[11px] font-semibold text-[#051D35] flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-300 disabled:hover:bg-gray-50/60"
                >
                  <Plus size={13} className="text-[#BE9662]" />
                  <span>
                    Adaugă {ownerSingularLower} ({manualOwners.length}/{MAX_MANUAL_OWNERS})
                  </span>
                </button>
              </div>
            ) : (
              <ManualContactBasicFields
                data={state.manualContact}
                onChange={onManualContactChange}
                disabled={disabled}
                firstInputRef={firstInputRef}
                singleColumn
                phoneWarning={renderManualPhoneWarning(state.manualContact.phone)}
              />
            )}
          </AccordionSection>

          <AccordionSection
            title="Agent"
            isOpen={isSectionOpen("agent")}
            onToggle={() => toggleSection("agent")}
          >
            <StaffSingleSelectPicker
              label="ID și nume agent *"
              staffMembers={staffMembers}
              value={state.selectedAgent}
              onChange={(next) => setField("selectedAgent", next)}
              disabled={disabled}
            />
          </AccordionSection>
        </div>

        {!hidePersonAdvanced &&
          state.manualContactMode &&
          state.manualContact.personType === "juridica" && (
            <>
              <AccordionSection
                title="PJ avansate"
                isOpen={isSectionOpen("pjAvansat")}
                onToggle={() => toggleSection("pjAvansat")}
              >
                <ManualContactPJAdvancedFields
                  data={state.manualContact}
                  onChange={onManualContactChange}
                  disabled={disabled}
                />
              </AccordionSection>

              <AccordionSection
                title="Reprezentant"
                isOpen={isSectionOpen("reprezentant")}
                onToggle={() => toggleSection("reprezentant")}
              >
                <ManualContactRepresentativesFields
                  data={state.manualContact}
                  onChange={onManualContactChange}
                  disabled={disabled}
                />
              </AccordionSection>
            </>
          )}

        {!hidePersonAdvanced &&
          state.manualContactMode &&
          isPropertyMode &&
          state.manualContact.personType === "fizica" && (
            <AccordionSection
              title={personAdvancedAccordionTitle}
              isOpen={isSectionOpen("persoanaAvansat")}
              onToggle={() => toggleSection("persoanaAvansat")}
            >
              {manualOwners.length === 1 ? (
                <ManualContactAdvancedFields
                  data={manualOwners[0]}
                  onChange={(updater) => onManualOwnerChangeAt(0, updater)}
                  disabled={disabled}
                />
              ) : (
                <div className="space-y-3">
                  {manualOwners.map((owner, idx) => {
                    const namePreview = formatManualContactFullName(owner);
                    return (
                      <div
                        key={`manual-owner-adv-${idx}`}
                        className="rounded-lg border border-gray-200 bg-gray-50/40 p-3 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-gray-200/80">
                          <span className="text-[11px] font-semibold text-[#051D35] truncate">
                            {ownerSingular} {idx + 1}
                            {namePreview ? ` — ${namePreview}` : ""}
                          </span>
                        </div>
                        <ManualContactAdvancedFields
                          data={owner}
                          onChange={(updater) => onManualOwnerChangeAt(idx, updater)}
                          disabled={disabled}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </AccordionSection>
          )}

        {isCumparator && !isPropertyInternal && (
          <AccordionSection
            title="Profil cumpărător"
            isOpen={isSectionOpen("cumparatorDorit")}
            onToggle={() => toggleSection("cumparatorDorit")}
          >
            <CumparatorDoritFormFields
              values={{
                cumparatorDoritTipFinantare: state.cumparatorDoritTipFinantare,
                cumparatorDoritSumaCash: state.cumparatorDoritSumaCash,
                cumparatorDoritSumaCredit: state.cumparatorDoritSumaCredit,
                cumparatorDoritStadiuFinantare: state.cumparatorDoritStadiuFinantare,
              }}
              onChange={(key, val) =>
                setField(key, val as PropertyCriteriaFormState[typeof key])
              }
              disabled={disabled}
            />
          </AccordionSection>
        )}

        {isCumparator && !isPropertyInternal && !isOwnerVariant && !hideInteresati && (
          <AccordionSection
            title="Interesat de"
            isOpen={isSectionOpen("interesati")}
            onToggle={() => toggleSection("interesati")}
          >
            <PropertyTagsPicker
              label="Proprietăți"
              placeholder="Caută proprietate după ID sau titlu..."
              properties={properties}
              selected={state.interesatDeProperties}
              onChange={(next) => setField("interesatDeProperties", next)}
              disabled={disabled}
              transactionType="Vânzare"
              enableRemoteSearch
            />
          </AccordionSection>
        )}

        {isCumparator && (
          <AccordionSection
            title="Intermediere"
            isOpen={isSectionOpen("intermediere")}
            onToggle={() => toggleSection("intermediere")}
          >
            <IntermediereFormFields
              values={{
                intermediereTip: state.intermediereTip,
                intermediereComision: state.intermediereComision,
                intermediereContract: state.intermediereContract,
                intermediereObservatii: state.intermediereObservatii,
              }}
              onChange={(key, val) => setField(key, val)}
              disabled={disabled}
            />
          </AccordionSection>
        )}

        {isCumparator && isOwnerVariant && (
          <AccordionSection
            title="Situație acte"
            isOpen={isSectionOpen("situatieActe")}
            onToggle={() => toggleSection("situatieActe")}
          >
            <SituatieActeFormFields
              values={{
                acteTipProprietate: state.acteTipProprietate,
                acteCadastruIntabulare: state.acteCadastruIntabulare,
                acteCertificatEnergetic: state.acteCertificatEnergetic,
                acteSarciniIpoteci: state.acteSarciniIpoteci,
                acteObservatii: state.acteObservatii,
              }}
              onChange={(key, val) => setField(key, val)}
              disabled={disabled}
            />
          </AccordionSection>
        )}

        {isCumparator && isPropertyInternal && (
          <AccordionSection
            title="Profil cumpărător"
            isOpen={isSectionOpen("cumparatorDorit")}
            onToggle={() => toggleSection("cumparatorDorit")}
          >
            <CumparatorDoritFormFields
              values={{
                cumparatorDoritTipFinantare: state.cumparatorDoritTipFinantare,
                cumparatorDoritSumaCash: state.cumparatorDoritSumaCash,
                cumparatorDoritSumaCredit: state.cumparatorDoritSumaCredit,
                cumparatorDoritStadiuFinantare: state.cumparatorDoritStadiuFinantare,
              }}
              onChange={(key, val) =>
                setField(key, val as PropertyCriteriaFormState[typeof key])
              }
              disabled={disabled}
            />
          </AccordionSection>
        )}

        {isChirias && (
          <AccordionSection
            title="Profil chiriaș"
            isOpen={isSectionOpen("chiriasDorit")}
            onToggle={() => toggleSection("chiriasDorit")}
          >
            <ChiriasDoritFormFields
              values={{
                chiriasDoritProfil: state.chiriasDoritProfil,
                chiriasDoritCategoriiEvitat: state.chiriasDoritCategoriiEvitat,
                chiriasDoritAnimale: state.chiriasDoritAnimale,
                chiriasDoritFumatori: state.chiriasDoritFumatori,
                chiriasDoritObservatii: state.chiriasDoritObservatii,
              }}
              profilLabel={isPropertyInternal ? "Categorii dorite" : "Categorie"}
              hideCategoriiEvitat={!isPropertyInternal}
              onChange={(key, val) =>
                setField(key, val as PropertyCriteriaFormState[typeof key])
              }
              disabled={disabled}
            />
          </AccordionSection>
        )}

        {isChirias && !isPropertyInternal && !isOwnerVariant && !hideInteresati && (
          <AccordionSection
            title="Interesat de"
            isOpen={isSectionOpen("interesati")}
            onToggle={() => toggleSection("interesati")}
          >
            <PropertyTagsPicker
              label="Proprietăți"
              placeholder="Caută proprietate după ID sau titlu..."
              properties={properties}
              selected={state.interesatDeProperties}
              onChange={(next) => setField("interesatDeProperties", next)}
              disabled={disabled}
              transactionType="Închiriere"
              enableRemoteSearch
            />
          </AccordionSection>
        )}
      </>
    );
  }
);
