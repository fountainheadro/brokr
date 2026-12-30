import React, { useMemo } from "react";
import type { Lead } from "../services/leadsService";
import type { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import { detectSelectedCity } from "../data/geoRegions";
import { getCityGeoProfile } from "../data/geoCityProfiles";
import type {
  SelectedContactItem,
  SelectedStaffItem,
  SelectedPropertyItem,
} from "./EntityTagPickers";
import type { ManualContactFormData } from "./ManualContactFields";
import { TagMultiSelect, type TagMultiSelectProps } from "./TagMultiSelect";
import {
  getBuildingTypeFormLabels,
  type PropertyCriteriaFormState,
} from "../core/crm/cfg_property-criteria";
import { useCriteriaFormHandlers } from "../hooks/useCriteriaFormHandlers";
import { CriteriaPeopleSections } from "../ui/organisms/criteria-form/org_criteria-people-sections";
import {
  CriteriaIntroducereSection,
  CriteriaPricingIntroSections,
  CriteriaNotesMediaSections,
} from "../ui/organisms/criteria-form/org_criteria-pricing-media-sections";
import { CriteriaImobilSection } from "../ui/organisms/criteria-form/org_criteria-building-section";
import { CriteriaLocalizareSection } from "../ui/organisms/criteria-form/org_criteria-localizare-section";
import { CriteriaLocationSections } from "../ui/organisms/criteria-form/org_criteria-location-sections";
import { AccordionSection } from "../ui/molecules/common/mol_criteria-form-controls";
import {
  ChiriasDoritFormFields,
  CumparatorDoritFormFields,
} from "./DomainExtraSections";

export { TagMultiSelect, type TagMultiSelectProps };
export type {
  SelectedContactItem,
  SelectedStaffItem,
  SelectedPropertyItem,
  ManualContactFormData,
};
export {
  CETATENIE_OPTIONS,
  ANIMALE_OPTIONS,
  MODALITATE_ACHIZITIE_OPTIONS,
  BUILDING_CATEGORY_OPTIONS,
  TEREN_CATEGORIE_OPTIONS,
  TEREN_CLASIFICARE_OPTIONS,
  COMERCIAL_CATEGORIE_OPTIONS,
  ETAJE_PESTE_PARTER_OPTIONS,
  NUMAR_CAMERE_OPTIONS,
  NUMAR_BAI_OPTIONS,
  MOBILARE_UTILARE_OPTIONS,
  TIP_PARCARE_OPTIONS,
  NUMAR_LOCURI_PARCARE_OPTIONS,
  STARE_INTERIOR_OPTIONS,
  SISTEM_INCALZIRE_OPTIONS,
  METODA_INCALZIRE_OPTIONS,
  SURSA_RACIRE_OPTIONS,
  METODA_RACIRE_OPTIONS,
  LIFT_OPTIONS,
  RAMPE_DIZABILITATI_OPTIONS,
  GRADINA_OPTIONS,
  BALCOANE_TERASE_LOGII_OPTIONS,
  UTILITATI_STANDARD_OPTIONS,
  UTILITATI_TEREN_OPTIONS,
  SERVICII_IMOBIL_OPTIONS,
  BLOC_SPATII_OPTIONS,
  BLOC_DOTARI_OPTIONS,
  BLOC_SERVICII_OPTIONS,
  SECTOR_OPTIONS,
  createInitialPropertyCriteriaState,
  type BuildingCategoryType,
  type PropertyCriteriaFormState,
} from "../core/crm/cfg_property-criteria";
export { MultiSelectDropdown } from "../ui/molecules/common/mol_criteria-form-controls";
export { buildLeadPayloadFromCriteria } from "../utils/criteriaLeadPayload";

export type FormLayoutVariant = "client" | "ownerLead" | "propertyInternal";

interface PropertyCriteriaAccordionFormProps {
  role: "Chirias" | "Cumparator";
  mode?: "lead" | "property";
  formVariant?: FormLayoutVariant;
  state: PropertyCriteriaFormState;
  onChange: React.Dispatch<React.SetStateAction<PropertyCriteriaFormState>>;
  contacts?: Contact[];
  staffMembers?: StaffMember[];
  properties?: Lead[];
  disabled?: boolean;
  firstInputRef?: React.RefObject<HTMLInputElement | null>;
  hideInteresati?: boolean;
  hidePropuse?: boolean;
  hidePersonAdvanced?: boolean;
  showAdditionalSections?: boolean;
  hideComision?: boolean;
  isInchirieriLeadLayout?: boolean;
  isInchirieriCerereLayout?: boolean;
}

const SELECT_CLASS =
  "w-full h-[44px] sm:h-8 px-2.5 text-[13px] sm:text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold bg-white cursor-pointer disabled:opacity-60";
const INPUT_CLASS =
  "w-full h-[44px] sm:h-8 px-2.5 text-[13px] sm:text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold disabled:opacity-60";

export const PropertyCriteriaAccordionForm: React.FC<PropertyCriteriaAccordionFormProps> = ({
  role,
  mode = "lead",
  formVariant,
  state,
  onChange,
  contacts = [],
  staffMembers = [],
  properties = [],
  disabled = false,
  firstInputRef,
  hideInteresati = false,
  hidePersonAdvanced = false,
  hideComision = false,
  isInchirieriLeadLayout = false,
  isInchirieriCerereLayout = false,
}) => {
  const resolvedVariant: FormLayoutVariant =
    formVariant || (mode === "property" ? "propertyInternal" : "client");

  const handlers = useCriteriaFormHandlers(onChange, firstInputRef);

  const isChirias = role === "Chirias";
  const isCumparator = role === "Cumparator";
  const isOwnerVariant = resolvedVariant === "ownerLead" || resolvedVariant === "propertyInternal";
  const isPropertyInternal = resolvedVariant === "propertyInternal";
  const isPropertyMode = isOwnerVariant;

  const personAccordionTitle = isOwnerVariant
    ? isChirias
      ? "Locator"
      : "Proprietar"
    : isChirias
      ? "Chiriaș"
      : "Cumpărător";
  const personAdvancedAccordionTitle = `${personAccordionTitle} avansat`;

  const buildingLabels = useMemo(
    () => getBuildingTypeFormLabels(state.buildingType),
    [state.buildingType]
  );
  const propertyAccordionTitle = buildingLabels.propertySectionTitle;

  const detectedCity = useMemo(
    () => detectSelectedCity({ propertyCity: state.propertyCity, zoneList: state.zoneList }),
    [state.propertyCity, state.zoneList]
  );
  const cityProfile = useMemo(() => getCityGeoProfile(detectedCity), [detectedCity]);

  return (
    <div className="space-y-3">
      <CriteriaPeopleSections
        state={state}
        contacts={contacts}
        staffMembers={staffMembers}
        properties={properties}
        disabled={disabled}
        isChirias={isChirias}
        isCumparator={isCumparator}
        isOwnerVariant={isOwnerVariant}
        isPropertyInternal={isPropertyInternal}
        isPropertyMode={isPropertyMode}
        isInchirieriLeadLayout={isInchirieriLeadLayout}
        isInchirieriCerereLayout={isInchirieriCerereLayout}
        hideInteresati={hideInteresati}
        hidePersonAdvanced={hidePersonAdvanced}
        personAccordionTitle={personAccordionTitle}
        personAdvancedAccordionTitle={personAdvancedAccordionTitle}
        pendingAutoEditKey={handlers.pendingAutoEditKey}
        firstInputRef={firstInputRef}
        isSectionOpen={handlers.isSectionOpen}
        toggleSection={handlers.toggleSection}
        setField={handlers.setField}
        onSelectContacts={handlers.handleSelectContacts}
        onEnableManualContactMode={handlers.handleEnableManualContactMode}
        onBackToContactSearch={handlers.handleBackToContactSearch}
        onManualContactChange={handlers.handleManualContactChange}
        onManualOwnerChangeAt={handlers.handleManualOwnerChangeAt}
        onManualPersonTypeChange={handlers.handleManualPersonTypeChange}
        onAddManualOwner={handlers.handleAddManualOwner}
        onRemoveManualOwner={handlers.handleRemoveManualOwner}
        onResolveDuplicateContact={handlers.handleResolveDuplicateContact}
        onAutoEditHandled={handlers.handleAutoEditHandled}
      />

      {isPropertyInternal && (
        <>
          {isChirias ? (
            <AccordionSection
              title="Profil chiriaș"
              isOpen={handlers.isSectionOpen("chiriasDorit")}
              onToggle={() => handlers.toggleSection("chiriasDorit")}
            >
              <ChiriasDoritFormFields
                values={{
                  chiriasDoritProfil: state.chiriasDoritProfil,
                  chiriasDoritCategoriiEvitat: state.chiriasDoritCategoriiEvitat,
                  chiriasDoritAnimale: state.chiriasDoritAnimale,
                  chiriasDoritFumatori: state.chiriasDoritFumatori,
                  chiriasDoritObservatii: state.chiriasDoritObservatii,
                }}
                profilLabel="Categorii dorite"
                hideCategoriiEvitat={false}
                onChange={(key, val) =>
                  handlers.setField(key, val as PropertyCriteriaFormState[typeof key])
                }
                disabled={disabled}
              />
            </AccordionSection>
          ) : (
            <AccordionSection
              title="Profil cumpărător"
              isOpen={handlers.isSectionOpen("cumparatorDorit")}
              onToggle={() => handlers.toggleSection("cumparatorDorit")}
            >
              <CumparatorDoritFormFields
                values={{
                  cumparatorDoritTipFinantare: state.cumparatorDoritTipFinantare,
                  cumparatorDoritSumaCash: state.cumparatorDoritSumaCash,
                  cumparatorDoritSumaCredit: state.cumparatorDoritSumaCredit,
                  cumparatorDoritStadiuFinantare: state.cumparatorDoritStadiuFinantare,
                }}
                onChange={(key, val) =>
                  handlers.setField(key, val as PropertyCriteriaFormState[typeof key])
                }
                disabled={disabled}
              />
            </AccordionSection>
          )}

          <CriteriaNotesMediaSections
            notes={state.notes}
            manualPhotos={state.manualPhotos}
            selectedPublishingPortals={state.selectedPublishingPortals}
            publishingPortalOptions={state.publishingPortalOptions}
            disabled={disabled}
            isPropertyInternal={false}
            notesTitle="Note"
            isSectionOpen={handlers.isSectionOpen}
            toggleSection={handlers.toggleSection}
            onChangeNotes={handlers.handleChangeNotes}
            onChangePhotos={handlers.handleChangePhotos}
          />
        </>
      )}

      <CriteriaPricingIntroSections
        state={state}
        disabled={disabled}
        isChirias={isChirias}
        isOwnerVariant={isOwnerVariant}
        isPropertyInternal={isPropertyInternal}
        hideComision={hideComision}
        hideIntroducere={isPropertyInternal}
        inputClass={INPUT_CLASS}
        selectClass={SELECT_CLASS}
        isSectionOpen={handlers.isSectionOpen}
        toggleSection={handlers.toggleSection}
        setField={handlers.setField}
      />

      {isPropertyInternal ? (
        <>
          <CriteriaImobilSection
            state={state}
            disabled={disabled}
            isPropertyMode={isPropertyMode}
            propertyAccordionTitle={propertyAccordionTitle}
            detectedCity={detectedCity}
            cityProfile={cityProfile}
            inputClass={INPUT_CLASS}
            selectClass={SELECT_CLASS}
            isSectionOpen={handlers.isSectionOpen}
            toggleSection={handlers.toggleSection}
            setField={handlers.setField}
            onBuildingTypeChange={handlers.handleBuildingTypeChange}
            onPropertyCityChange={handlers.handlePropertyCityChange}
            onZonesChange={handlers.handleZonesChange}
          />

          <CriteriaLocationSections
            state={state}
            disabled={disabled}
            isPropertyMode={isPropertyMode}
            propertyAccordionTitle={propertyAccordionTitle}
            cityProfile={cityProfile}
            inputClass={INPUT_CLASS}
            selectClass={SELECT_CLASS}
            isSectionOpen={handlers.isSectionOpen}
            toggleSection={handlers.toggleSection}
            setField={handlers.setField}
            onBlocListChange={handlers.handleBlocListChange}
          />

          <CriteriaNotesMediaSections
            notes={state.notes}
            manualPhotos={state.manualPhotos}
            selectedPublishingPortals={state.selectedPublishingPortals}
            publishingPortalOptions={state.publishingPortalOptions}
            disabled={disabled}
            isPropertyInternal
            hideNotes
            afterPublishingSlot={
              <>
                <CriteriaLocalizareSection
                  state={state}
                  disabled={disabled}
                  detectedCity={detectedCity}
                  cityProfile={cityProfile}
                  inputClass={INPUT_CLASS}
                  selectClass={SELECT_CLASS}
                  isSectionOpen={handlers.isSectionOpen}
                  toggleSection={handlers.toggleSection}
                  setField={handlers.setField}
                  onPropertyCityChange={handlers.handlePropertyCityChange}
                  onZonesChange={handlers.handleZonesChange}
                  onLocationPinResolved={handlers.handleLocationPinResolved}
                  onApplyH3Data={handlers.handleApplyH3ToListing}
                  onApproxAreaChange={handlers.handleApproxAreaChange}
                  onClearLocationPin={handlers.handleClearLocationPin}
                />
                <CriteriaIntroducereSection
                  state={state}
                  disabled={disabled}
                  inputClass={INPUT_CLASS}
                  isSectionOpen={handlers.isSectionOpen}
                  toggleSection={handlers.toggleSection}
                  setField={handlers.setField}
                />
              </>
            }
            isSectionOpen={handlers.isSectionOpen}
            toggleSection={handlers.toggleSection}
            onChangeNotes={handlers.handleChangeNotes}
            onChangePhotos={handlers.handleChangePhotos}
            onTogglePublishingPortal={(providerId, selected) => {
              onChange((prev) => {
                const current = prev.selectedPublishingPortals || [];
                const next = selected
                  ? Array.from(new Set([...current, providerId]))
                  : current.filter((id) => id !== providerId);
                return { ...prev, selectedPublishingPortals: next };
              });
            }}
            onChangePublishingPortalOption={(providerId, optionKey, value) => {
              onChange((prev) => ({
                ...prev,
                publishingPortalOptions: {
                  ...(prev.publishingPortalOptions || {}),
                  [providerId]: {
                    ...((prev.publishingPortalOptions || {})[providerId] || {}),
                    [optionKey]: value,
                  },
                },
              }));
            }}
          />
        </>
      ) : isInchirieriCerereLayout ? (
        <>
          <CriteriaNotesMediaSections
            notes={state.notes}
            manualPhotos={state.manualPhotos}
            selectedPublishingPortals={state.selectedPublishingPortals}
            publishingPortalOptions={state.publishingPortalOptions}
            disabled={disabled}
            isPropertyInternal={false}
            notesTitle="Note"
            isSectionOpen={handlers.isSectionOpen}
            toggleSection={handlers.toggleSection}
            onChangeNotes={handlers.handleChangeNotes}
            onChangePhotos={handlers.handleChangePhotos}
          />

          <CriteriaImobilSection
            state={state}
            disabled={disabled}
            isPropertyMode={isPropertyMode}
            propertyAccordionTitle={propertyAccordionTitle}
            detectedCity={detectedCity}
            cityProfile={cityProfile}
            inputClass={INPUT_CLASS}
            selectClass={SELECT_CLASS}
            isSectionOpen={handlers.isSectionOpen}
            toggleSection={handlers.toggleSection}
            setField={handlers.setField}
            onBuildingTypeChange={handlers.handleBuildingTypeChange}
            onPropertyCityChange={handlers.handlePropertyCityChange}
            onZonesChange={handlers.handleZonesChange}
          />

          <CriteriaLocationSections
            state={state}
            disabled={disabled}
            isPropertyMode={isPropertyMode}
            propertyAccordionTitle={propertyAccordionTitle}
            cityProfile={cityProfile}
            inputClass={INPUT_CLASS}
            selectClass={SELECT_CLASS}
            isSectionOpen={handlers.isSectionOpen}
            toggleSection={handlers.toggleSection}
            setField={handlers.setField}
            onBlocListChange={handlers.handleBlocListChange}
          />

          <CriteriaLocalizareSection
            state={state}
            disabled={disabled}
            detectedCity={detectedCity}
            cityProfile={cityProfile}
            inputClass={INPUT_CLASS}
            selectClass={SELECT_CLASS}
            isSectionOpen={handlers.isSectionOpen}
            toggleSection={handlers.toggleSection}
            setField={handlers.setField}
            onPropertyCityChange={handlers.handlePropertyCityChange}
            onZonesChange={handlers.handleZonesChange}
            onLocationPinResolved={handlers.handleLocationPinResolved}
            onApplyH3Data={handlers.handleApplyH3ToListing}
            onApproxAreaChange={handlers.handleApproxAreaChange}
            onClearLocationPin={handlers.handleClearLocationPin}
          />
        </>
      ) : (
        <>
          {!isInchirieriLeadLayout && (
            <>
              <CriteriaImobilSection
                state={state}
                disabled={disabled}
                isPropertyMode={isPropertyMode}
                propertyAccordionTitle={propertyAccordionTitle}
                detectedCity={detectedCity}
                cityProfile={cityProfile}
                inputClass={INPUT_CLASS}
                selectClass={SELECT_CLASS}
                isSectionOpen={handlers.isSectionOpen}
                toggleSection={handlers.toggleSection}
                setField={handlers.setField}
                onBuildingTypeChange={handlers.handleBuildingTypeChange}
                onPropertyCityChange={handlers.handlePropertyCityChange}
                onZonesChange={handlers.handleZonesChange}
              />

              <CriteriaLocationSections
                state={state}
                disabled={disabled}
                isPropertyMode={isPropertyMode}
                propertyAccordionTitle={propertyAccordionTitle}
                cityProfile={cityProfile}
                inputClass={INPUT_CLASS}
                selectClass={SELECT_CLASS}
                isSectionOpen={handlers.isSectionOpen}
                toggleSection={handlers.toggleSection}
                setField={handlers.setField}
                onBlocListChange={handlers.handleBlocListChange}
              />
            </>
          )}

          <CriteriaNotesMediaSections
            notes={state.notes}
            manualPhotos={state.manualPhotos}
            selectedPublishingPortals={state.selectedPublishingPortals}
            publishingPortalOptions={state.publishingPortalOptions}
            disabled={disabled}
            isPropertyInternal={false}
            notesTitle={isInchirieriLeadLayout ? "Note" : undefined}
            afterNotesSlot={
              !isInchirieriLeadLayout && isPropertyMode ? (
                <CriteriaLocalizareSection
                  state={state}
                  disabled={disabled}
                  detectedCity={detectedCity}
                  cityProfile={cityProfile}
                  inputClass={INPUT_CLASS}
                  selectClass={SELECT_CLASS}
                  isSectionOpen={handlers.isSectionOpen}
                  toggleSection={handlers.toggleSection}
                  setField={handlers.setField}
                  onPropertyCityChange={handlers.handlePropertyCityChange}
                  onZonesChange={handlers.handleZonesChange}
                  onLocationPinResolved={handlers.handleLocationPinResolved}
                  onApplyH3Data={handlers.handleApplyH3ToListing}
                  onApproxAreaChange={handlers.handleApproxAreaChange}
                  onClearLocationPin={handlers.handleClearLocationPin}
                />
              ) : undefined
            }
            isSectionOpen={handlers.isSectionOpen}
            toggleSection={handlers.toggleSection}
            onChangeNotes={handlers.handleChangeNotes}
            onChangePhotos={handlers.handleChangePhotos}
          />
        </>
      )}
    </div>
  );
};
