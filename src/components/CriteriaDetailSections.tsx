import React, { useEffect, useMemo } from "react";
import { UserCheck } from "lucide-react";
import { isCerereRecord, type Lead } from "../services/leadsService";
import type { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import type { DescriptionPatternConfig } from "../core/automation/typ_title-automation";
import { detectSelectedCity } from "../data/geoRegions";
import { getCityGeoProfile } from "../data/geoCityProfiles";
import {
  BUILDING_CATEGORY_OPTIONS,
  type BuildingCategoryType,
  type PropertyCriteriaFormState,
} from "../core/crm/cfg_property-criteria";
import {
  getCriteriaSectionTitles,
  type CriteriaDetailVariant,
  type CriteriaSectionKey,
} from "../utils/criteriaValueParsers";
import { derivePropertyCriteriaStateFromLead } from "../utils/criteriaStateDerivation";
import { useCriteriaDetailState } from "../hooks/useCriteriaDetailState";
import { DetailPeopleSections } from "../ui/organisms/criteria-detail/org_detail-people-sections";
import {
  DetailPretConditiiSection,
  DetailAlteInformatiiSection,
} from "../ui/organisms/criteria-detail/org_detail-pricing-info-sections";
import { DetailImobilSection } from "../ui/organisms/criteria-detail/org_detail-building-section";
import { DetailLocalizareSection } from "../ui/organisms/criteria-detail/org_detail-localizare-section";
import { DetailLocationSections } from "../ui/organisms/criteria-detail/org_detail-location-sections";
import { SectionActionButtons } from "../ui/molecules/common/mol_detail-section-controls";
import {
  ChiriasDoritDetailFields,
  CumparatorDoritDetailFields,
} from "./DomainExtraSections";
import type { SelectedGeneratedContractItem } from "../ui/molecules/common/mol_generated-contracts-picker";
import type { PortalFieldIssuesMap } from "../core/portals/cfg_portal-field-targets";

export {
  derivePropertyCriteriaStateFromLead,
  getCriteriaSectionTitles,
  type CriteriaSectionKey,
  type CriteriaDetailVariant,
};

export interface CriteriaDetailSectionsProps {
  lead: Lead;
  role: "Chirias" | "Cumparator";
  mode: "lead" | "property";
  detailVariant?: CriteriaDetailVariant;
  isClientLeadLayout?: boolean;
  isInchirieriLeadLayout?: boolean;
  isInchirieriCerereLayout?: boolean;
  showAdditionalSections?: boolean;
  pretConditiiSlot?: React.ReactNode;
  introducereSlot?: React.ReactNode;
  beforeLocalizareSlot?: React.ReactNode;
  fieldIssues?: PortalFieldIssuesMap;
  externalEditRequest?: { section: CriteriaSectionKey; nonce: number } | null;
  onUpdateLead: (updatedData: Partial<Lead>) => void;
  onSectionSaved?: (section: CriteriaSectionKey) => void;
  onBuildingTypeDisplayChange?: (buildingType: BuildingCategoryType) => void;
  onSectionCompletionChange?: (completion: Record<string, number>) => void;
  descriptionLayout?: DescriptionPatternConfig | null;
  contacts?: Contact[];
  staffMembers?: StaffMember[];
  properties?: Lead[];
  allLeads?: Lead[];
  onContactClick?: (contact: Contact) => void;
  onAgentClick?: (agent: StaffMember) => void;
  onSelectProperty?: (property: Lead) => void;
  onContractClick?: (item: SelectedGeneratedContractItem) => void;
}

const CARD_SHELL_CLASS =
  "bg-white rounded-xl border border-gray-200 shadow-2xs font-sans scroll-mt-[104px]";
const CARD_HEADER_CLASS =
  "px-5 py-3.5 bg-gray-50/80 border-b border-gray-200 rounded-t-xl flex items-center justify-between gap-2 select-none";
const ICON_BOX_CLASS =
  "w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center shrink-0";
const LABEL_STYLE = "text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy block select-none";
const PICKER_CONTAINER_STYLE =
  "min-h-[48px] sm:min-h-9 h-auto border border-gray-200 rounded-md p-[5px] bg-gray-50/90 hover:bg-gray-100/70 focus-within:bg-amber-50/35 focus-within:border-brand-gold flex flex-wrap gap-1 items-center transition-colors cursor-text";

export const CriteriaDetailSections: React.FC<CriteriaDetailSectionsProps> = ({
  lead,
  role,
  mode,
  detailVariant,
  isClientLeadLayout = false,
  isInchirieriLeadLayout = false,
  isInchirieriCerereLayout = false,
  pretConditiiSlot,
  introducereSlot,
  beforeLocalizareSlot,
  fieldIssues,
  externalEditRequest,
  onUpdateLead,
  onSectionSaved,
  onBuildingTypeDisplayChange,
  onSectionCompletionChange,
  contacts = [],
  staffMembers = [],
  properties = [],
  allLeads,
  onContactClick,
  onAgentClick,
  onSelectProperty,
  onContractClick,
}) => {
  const ctx = useCriteriaDetailState({
    lead,
    role,
    mode,
    detailVariant,
    isClientLeadLayout,
    isInchirieriLeadLayout,
    contacts,
    staffMembers,
    properties,
    allLeads,
    onUpdateLead,
    onSectionSaved,
    onBuildingTypeDisplayChange,
    onSectionCompletionChange,
  });

  useEffect(() => {
    if (!externalEditRequest) return;
    ctx.startEdit(externalEditRequest.section);
  }, [externalEditRequest?.nonce]);

  const titles = useMemo(
    () =>
      getCriteriaSectionTitles({
        mode,
        role,
        buildingType: ctx.activeState.buildingType,
        detailVariant: ctx.resolvedVariant,
      }),
    [mode, role, ctx.activeState.buildingType, ctx.resolvedVariant]
  );

  const categoryLabel =
    BUILDING_CATEGORY_OPTIONS.find((opt) => opt.value === ctx.activeState.buildingType)?.label ||
    ctx.activeState.buildingType;

  const detectedCity = useMemo(
    () =>
      detectSelectedCity({
        propertyCity: ctx.activeState.propertyCity,
        zoneList: ctx.activeState.zoneList,
        fallbackZone: lead.zone,
      }),
    [ctx.activeState.propertyCity, ctx.activeState.zoneList, lead.zone]
  );

  const cityProfile = useMemo(() => getCityGeoProfile(detectedCity), [detectedCity]);

  const handleSave = (section: CriteriaSectionKey) => {
    void ctx.saveSection(section);
  };

  return (
    <div className="space-y-4">
      <DetailPeopleSections
        activeState={ctx.activeState}
        draft={ctx.draft}
        contacts={ctx.effectiveContacts}
        primaryContactDraft={ctx.primaryContactDraft}
        onUpdatePrimaryContactField={ctx.updatePrimaryContactField}
        staffMembers={staffMembers}
        properties={properties}
        editingSection={ctx.editingSection}
        savingSection={ctx.savingSection}
        isOwnerVariant={ctx.isOwnerVariant}
        isLeadOrCerere={mode === "lead"}
        isInchirieriLeadLayout={isInchirieriLeadLayout}
        isInchirieriCerereLayout={isInchirieriCerereLayout}
        isVanzari={ctx.isVanzari}
        isInchirieri={ctx.isInchirieri}
        persoanaTitle={titles.persoanaTitle}
        agentTitle={titles.agentTitle}
        pendingAutoEditKey={ctx.pendingAutoEditKey}
        resolvedLeadClient={ctx.resolvedLeadClient}
        resolvedLeadAgent={ctx.resolvedLeadAgent}
        cardShellClass={CARD_SHELL_CLASS}
        cardHeaderClass={CARD_HEADER_CLASS}
        iconBoxClass={ICON_BOX_CLASS}
        labelStyle={LABEL_STYLE}
        pickerContainerStyle={PICKER_CONTAINER_STYLE}
        onStartEdit={ctx.startEdit}
        onCancelEdit={ctx.cancelEdit}
        onSaveSection={handleSave}
        setField={ctx.setField}
        onSelectOwnerContacts={ctx.handleSelectOwnerContacts}
        onEnableManualContactMode={ctx.handleEnableManualContactMode}
        onBackToContactSearch={ctx.handleBackToContactSearch}
        onManualPersonTypeChange={ctx.handleManualPersonTypeChange}
        onManualContactChange={ctx.handleManualContactChange}
        onManualOwnerChangeAt={ctx.handleManualOwnerChangeAt}
        onAddManualOwner={ctx.handleAddManualOwner}
        onRemoveManualOwner={ctx.handleRemoveManualOwner}
        onResolveDuplicateContact={ctx.handleResolveDuplicateContact}
        onAutoEditHandled={ctx.handleAutoEditHandled}
        onContactClick={onContactClick}
        onAgentClick={onAgentClick}
        onSelectProperty={onSelectProperty}
        onContractClick={onContractClick}
      />

      {isInchirieriLeadLayout || isInchirieriCerereLayout ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
            {pretConditiiSlot ? (
              pretConditiiSlot
            ) : (
              <DetailPretConditiiSection
                activeState={ctx.activeState}
                draft={ctx.draft}
                isEditing={ctx.editingSection === "pretConditii"}
                isSaving={ctx.savingSection === "pretConditii"}
                isInchirieri={ctx.isInchirieri}
                isOwnerVariant={ctx.isOwnerVariant}
                isLeadOrCerere={mode === "lead"}
                hideComision={isCerereRecord(lead)}
                cardShellClass={`${CARD_SHELL_CLASS} h-full flex flex-col`}
                cardHeaderClass={CARD_HEADER_CLASS}
                iconBoxClass={ICON_BOX_CLASS}
                fieldIssues={fieldIssues}
                onStartEdit={ctx.startEdit}
                onCancelEdit={ctx.cancelEdit}
                onSaveSection={handleSave}
                setField={ctx.setField}
              />
            )}
            <DetailAlteInformatiiSection
              title="Note"
              activeNotes={ctx.activeState.notes}
              draftNotes={ctx.draft.notes}
              isEditing={ctx.editingSection === "alteInformatii"}
              isSaving={ctx.savingSection === "alteInformatii"}
              cardShellClass={`${CARD_SHELL_CLASS} h-full flex flex-col`}
              cardHeaderClass={CARD_HEADER_CLASS}
              iconBoxClass={ICON_BOX_CLASS}
              labelStyle={LABEL_STYLE}
              onStartEdit={ctx.startEdit}
              onCancelEdit={ctx.cancelEdit}
              onSaveSection={handleSave}
              onChangeNotes={(next) => ctx.setField("notes", next)}
            />
          </div>

          {isInchirieriCerereLayout && (
            <>
              <DetailImobilSection
                activeState={ctx.activeState}
                draft={ctx.draft}
                imobilTitle={titles.imobilTitle}
                categoryLabel={categoryLabel}
                isEditing={ctx.editingSection === "imobil"}
                isSaving={ctx.savingSection === "imobil"}
                isOwnerVariant={ctx.isOwnerVariant}
                detectedCity={detectedCity}
                cityProfile={cityProfile}
                cardShellClass={CARD_SHELL_CLASS}
                cardHeaderClass={CARD_HEADER_CLASS}
                iconBoxClass={ICON_BOX_CLASS}
                labelStyle={LABEL_STYLE}
                fieldIssues={fieldIssues}
                onStartEdit={ctx.startEdit}
                onCancelEdit={ctx.cancelEdit}
                onSaveSection={handleSave}
                setField={ctx.setField}
                onPropertyCityChange={ctx.handlePropertyCityChange}
                onZonesChange={ctx.handleZonesChange}
              />

              <DetailLocationSections
                activeState={ctx.activeState}
                draft={ctx.draft}
                imobilTitle={titles.imobilTitle}
                blocTitle={titles.blocTitle}
                imprejurimiTitle={titles.imprejurimiTitle}
                transportTitle={titles.transportTitle}
                editingSection={ctx.editingSection}
                savingSection={ctx.savingSection}
                cityProfile={cityProfile}
                cardShellClass={CARD_SHELL_CLASS}
                cardHeaderClass={CARD_HEADER_CLASS}
                iconBoxClass={ICON_BOX_CLASS}
                onStartEdit={ctx.startEdit}
                onCancelEdit={ctx.cancelEdit}
                onSaveSection={handleSave}
                setField={ctx.setField}
              />

              <DetailLocalizareSection
                activeState={ctx.activeState}
                draft={ctx.draft}
                propertySeed={lead.propertyId || lead.id}
                isEditing={ctx.editingSection === "localizare"}
                isSaving={ctx.savingSection === "localizare"}
                detectedCity={detectedCity}
                cityProfile={cityProfile}
                cardShellClass={CARD_SHELL_CLASS}
                cardHeaderClass={CARD_HEADER_CLASS}
                iconBoxClass={ICON_BOX_CLASS}
                fieldIssues={fieldIssues}
                onStartEdit={ctx.startEdit}
                onCancelEdit={ctx.cancelEdit}
                onSaveSection={handleSave}
                setField={ctx.setField}
                onPropertyCityChange={ctx.handlePropertyCityChange}
                onZonesChange={ctx.handleZonesChange}
                onLocationPinResolved={ctx.handleLocationPinResolved}
                onApplyH3Data={ctx.handleApplyH3ToListing}
                onApproxAreaChange={ctx.handleApproxAreaChange}
                onClearLocationPin={ctx.handleClearLocationPin}
              />
            </>
          )}
        </>
      ) : (
        <>
          {mode === "property" ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                {ctx.isInchirieri ? (
                  <section
                    id="sec-chirias-dorit"
                    className={`${CARD_SHELL_CLASS} h-full flex flex-col`}
                  >
                    <div className={CARD_HEADER_CLASS}>
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={ICON_BOX_CLASS}>
                          <UserCheck size={15} />
                        </div>
                        <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                          Profil chiriaș
                        </h2>
                      </div>
                      <SectionActionButtons
                        isEditing={ctx.editingSection === "chiriasDorit"}
                        isSaving={ctx.savingSection === "chiriasDorit"}
                        onStartEdit={() => ctx.startEdit("chiriasDorit")}
                        onCancel={ctx.cancelEdit}
                        onSave={() => handleSave("chiriasDorit")}
                      />
                    </div>
                    <div className="p-5 flex-1">
                      <ChiriasDoritDetailFields
                        values={ctx.activeState}
                        draft={ctx.draft}
                        isEditing={ctx.editingSection === "chiriasDorit"}
                        disabled={ctx.savingSection === "chiriasDorit"}
                        variant="owner"
                        profilLabel="Categorii dorite"
                        hideCategoriiEvitat={false}
                        onChange={(key, value) =>
                          ctx.setField(key, value as PropertyCriteriaFormState[typeof key])
                        }
                      />
                    </div>
                  </section>
                ) : (
                  <section
                    id="sec-cumparator-dorit"
                    className={`${CARD_SHELL_CLASS} h-full flex flex-col`}
                  >
                    <div className={CARD_HEADER_CLASS}>
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={ICON_BOX_CLASS}>
                          <UserCheck size={15} />
                        </div>
                        <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                          Profil cumpărător
                        </h2>
                      </div>
                      <SectionActionButtons
                        isEditing={ctx.editingSection === "cumparatorDorit"}
                        isSaving={ctx.savingSection === "cumparatorDorit"}
                        onStartEdit={() => ctx.startEdit("cumparatorDorit")}
                        onCancel={ctx.cancelEdit}
                        onSave={() => handleSave("cumparatorDorit")}
                      />
                    </div>
                    <div className="p-5 flex-1">
                      <CumparatorDoritDetailFields
                        values={ctx.activeState}
                        draft={ctx.draft}
                        isEditing={ctx.editingSection === "cumparatorDorit"}
                        disabled={ctx.savingSection === "cumparatorDorit"}
                        onChange={(key, value) =>
                          ctx.setField(key, value as PropertyCriteriaFormState[typeof key])
                        }
                      />
                    </div>
                  </section>
                )}
                <DetailAlteInformatiiSection
                  title="Note"
                  activeNotes={ctx.activeState.notes}
                  draftNotes={ctx.draft.notes}
                  isEditing={ctx.editingSection === "alteInformatii"}
                  isSaving={ctx.savingSection === "alteInformatii"}
                  cardShellClass={`${CARD_SHELL_CLASS} h-full flex flex-col`}
                  cardHeaderClass={CARD_HEADER_CLASS}
                  iconBoxClass={ICON_BOX_CLASS}
                  labelStyle={LABEL_STYLE}
                  onStartEdit={ctx.startEdit}
                  onCancelEdit={ctx.cancelEdit}
                  onSaveSection={handleSave}
                  onChangeNotes={(next) => ctx.setField("notes", next)}
                />
              </div>

              {pretConditiiSlot ? (
                pretConditiiSlot
              ) : (
                <DetailPretConditiiSection
                  activeState={ctx.activeState}
                  draft={ctx.draft}
                  isEditing={ctx.editingSection === "pretConditii"}
                  isSaving={ctx.savingSection === "pretConditii"}
                  isInchirieri={ctx.isInchirieri}
                  isOwnerVariant={ctx.isOwnerVariant}
                  isLeadOrCerere={false}
                  hideComision={isCerereRecord(lead)}
                  cardShellClass={CARD_SHELL_CLASS}
                  cardHeaderClass={CARD_HEADER_CLASS}
                  iconBoxClass={ICON_BOX_CLASS}
                  fieldIssues={fieldIssues}
                  onStartEdit={ctx.startEdit}
                  onCancelEdit={ctx.cancelEdit}
                  onSaveSection={handleSave}
                  setField={ctx.setField}
                />
              )}
            </>
          ) : pretConditiiSlot ? (
            pretConditiiSlot
          ) : (
            <DetailPretConditiiSection
              activeState={ctx.activeState}
              draft={ctx.draft}
              isEditing={ctx.editingSection === "pretConditii"}
              isSaving={ctx.savingSection === "pretConditii"}
              isInchirieri={ctx.isInchirieri}
              isOwnerVariant={ctx.isOwnerVariant}
              isLeadOrCerere={mode === "lead"}
              hideComision={isCerereRecord(lead)}
              cardShellClass={CARD_SHELL_CLASS}
              cardHeaderClass={CARD_HEADER_CLASS}
              iconBoxClass={ICON_BOX_CLASS}
              fieldIssues={fieldIssues}
              onStartEdit={ctx.startEdit}
              onCancelEdit={ctx.cancelEdit}
              onSaveSection={handleSave}
              setField={ctx.setField}
            />
          )}

          {introducereSlot}

          <DetailImobilSection
            activeState={ctx.activeState}
            draft={ctx.draft}
            imobilTitle={titles.imobilTitle}
            categoryLabel={categoryLabel}
            isEditing={ctx.editingSection === "imobil"}
            isSaving={ctx.savingSection === "imobil"}
            isOwnerVariant={ctx.isOwnerVariant}
            detectedCity={detectedCity}
            cityProfile={cityProfile}
            cardShellClass={CARD_SHELL_CLASS}
            cardHeaderClass={CARD_HEADER_CLASS}
            iconBoxClass={ICON_BOX_CLASS}
            labelStyle={LABEL_STYLE}
            fieldIssues={fieldIssues}
            onStartEdit={ctx.startEdit}
            onCancelEdit={ctx.cancelEdit}
            onSaveSection={handleSave}
            setField={ctx.setField}
            onPropertyCityChange={ctx.handlePropertyCityChange}
            onZonesChange={ctx.handleZonesChange}
          />

          <DetailLocationSections
            activeState={ctx.activeState}
            draft={ctx.draft}
            imobilTitle={titles.imobilTitle}
            blocTitle={titles.blocTitle}
            imprejurimiTitle={titles.imprejurimiTitle}
            transportTitle={titles.transportTitle}
            editingSection={ctx.editingSection}
            savingSection={ctx.savingSection}
            cityProfile={cityProfile}
            cardShellClass={CARD_SHELL_CLASS}
            cardHeaderClass={CARD_HEADER_CLASS}
            iconBoxClass={ICON_BOX_CLASS}
            onStartEdit={ctx.startEdit}
            onCancelEdit={ctx.cancelEdit}
            onSaveSection={handleSave}
            setField={ctx.setField}
          />

          {mode !== "property" && (
            <DetailAlteInformatiiSection
              activeNotes={ctx.activeState.notes}
              draftNotes={ctx.draft.notes}
              isEditing={ctx.editingSection === "alteInformatii"}
              isSaving={ctx.savingSection === "alteInformatii"}
              cardShellClass={CARD_SHELL_CLASS}
              cardHeaderClass={CARD_HEADER_CLASS}
              iconBoxClass={ICON_BOX_CLASS}
              labelStyle={LABEL_STYLE}
              onStartEdit={ctx.startEdit}
              onCancelEdit={ctx.cancelEdit}
              onSaveSection={handleSave}
              onChangeNotes={(next) => ctx.setField("notes", next)}
            />
          )}

          {beforeLocalizareSlot}

          {ctx.isOwnerVariant && (
            <DetailLocalizareSection
              activeState={ctx.activeState}
              draft={ctx.draft}
              propertySeed={lead.propertyId || lead.id}
              isEditing={ctx.editingSection === "localizare"}
              isSaving={ctx.savingSection === "localizare"}
              detectedCity={detectedCity}
              cityProfile={cityProfile}
              cardShellClass={CARD_SHELL_CLASS}
              cardHeaderClass={CARD_HEADER_CLASS}
              iconBoxClass={ICON_BOX_CLASS}
              fieldIssues={fieldIssues}
              onStartEdit={ctx.startEdit}
              onCancelEdit={ctx.cancelEdit}
              onSaveSection={handleSave}
              setField={ctx.setField}
              onPropertyCityChange={ctx.handlePropertyCityChange}
              onZonesChange={ctx.handleZonesChange}
              onLocationPinResolved={ctx.handleLocationPinResolved}
              onApplyH3Data={ctx.handleApplyH3ToListing}
              onApproxAreaChange={ctx.handleApproxAreaChange}
              onClearLocationPin={ctx.handleClearLocationPin}
            />
          )}
        </>
      )}
    </div>
  );
};
