import React, { useState } from "react";
import { Home } from "lucide-react";
import { COMPARTIMENTARE_OPTIONS, ETAJ_OPTIONS } from "../../../constants";
import type { CityGeoProfile } from "../../../data/geoRegions";
import {
  BUILDING_CATEGORY_OPTIONS,
  NUMAR_CAMERE_OPTIONS,
  NUMAR_BAI_OPTIONS,
  MOBILARE_UTILARE_OPTIONS,
  TIP_PARCARE_OPTIONS,
  NUMAR_LOCURI_PARCARE_OPTIONS,
  SISTEM_INCALZIRE_OPTIONS,
  METODA_INCALZIRE_OPTIONS,
  SURSA_RACIRE_OPTIONS,
  METODA_RACIRE_OPTIONS,
  type BuildingCategoryType,
  type PropertyCriteriaFormState,
} from "../../../core/crm/cfg_property-criteria";
import type { CriteriaSectionKey } from "../../../utils/criteriaValueParsers";
import { MultiSelectDropdown } from "../../molecules/common/mol_criteria-form-controls";
import { SectionActionButtons } from "../../molecules/common/mol_detail-section-controls";
import { InlineDetailField } from "../../../components/InlineDetailField";
import { DetailImobilLocationSpecs } from "./org_detail-building-location-specs";
import type { PortalFieldIssuesMap } from "../../../core/portals/cfg_portal-field-targets";
import { AtmFieldValidationMessage } from "../../atoms/common/atm_field-validation-message";
import { formatHeightRegimeDisplay } from "../../../core/geo/utl_height-regime";
import { MolHeightRegimeInput } from "../../molecules/common/mol_height-regime-input";

export interface DetailImobilSectionProps {
  activeState: PropertyCriteriaFormState;
  draft: PropertyCriteriaFormState;
  imobilTitle: string;
  categoryLabel: string;
  isEditing: boolean;
  isSaving: boolean;
  isOwnerVariant: boolean;
  detectedCity: string | null;
  cityProfile: CityGeoProfile | null;
  cardShellClass: string;
  cardHeaderClass: string;
  iconBoxClass: string;
  labelStyle: string;
  fieldIssues?: PortalFieldIssuesMap;
  onStartEdit: (section: CriteriaSectionKey) => void;
  onCancelEdit: () => void;
  onSaveSection: (section: CriteriaSectionKey) => void;
  setField: <K extends keyof PropertyCriteriaFormState>(
    key: K,
    value: PropertyCriteriaFormState[K]
  ) => void;
  onPropertyCityChange: (nextCity: string) => void;
  onZonesChange: (next: string[], syncZonaString: boolean) => void;
}

export const DetailImobilSection: React.FC<DetailImobilSectionProps> = React.memo(
  ({
    activeState,
    draft,
    imobilTitle,
    categoryLabel,
    isEditing,
    isSaving,
    isOwnerVariant,
    detectedCity,
    cityProfile,
    cardShellClass,
    cardHeaderClass,
    iconBoxClass,
    labelStyle,
    fieldIssues,
    onStartEdit,
    onCancelEdit,
    onSaveSection,
    setField,
    onPropertyCityChange,
    onZonesChange,
  }) => {
    const [openMultiDropdown, setOpenMultiDropdown] = useState<
      "rooms" | "baths" | "floors" | null
    >(null);

    const handleCancel = () => {
      setOpenMultiDropdown(null);
      onCancelEdit();
    };

    const handleSave = () => {
      setOpenMultiDropdown(null);
      onSaveSection("imobil");
    };

    return (
      <section id="sec-imobil" className={cardShellClass}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <Home size={15} />
            </div>
            <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
              {imobilTitle}
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditing}
            isSaving={isSaving}
            onStartEdit={() => {
              setOpenMultiDropdown(null);
              onStartEdit("imobil");
            }}
            onCancel={handleCancel}
            onSave={handleSave}
          />
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Categorie"
              isEditing={isEditing}
              value={categoryLabel}
              editValue={
                BUILDING_CATEGORY_OPTIONS.find((o) => o.value === draft.buildingType)?.label ||
                draft.buildingType
              }
              options={BUILDING_CATEGORY_OPTIONS.map((o) => o.label)}
              onChange={(labelVal) => {
                const matched = BUILDING_CATEGORY_OPTIONS.find((o) => o.label === labelVal);
                setField("buildingType", (matched?.value || "Apartament") as BuildingCategoryType);
              }}
            />
            <InlineDetailField
              label="Compartimentare"
              isEditing={isEditing}
              value={activeState.compartimentare || "-"}
              editValue={draft.compartimentare}
              options={COMPARTIMENTARE_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("compartimentare", v)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isEditing ? (
              <div id="prop-field-roomsCount" className="scroll-mt-28 rounded-lg transition-shadow">
                <MultiSelectDropdown
                  label="Camere"
                  options={NUMAR_CAMERE_OPTIONS}
                  selected={draft.selectedRooms}
                  onChange={(next) => setField("selectedRooms", next)}
                  placeholder="Selectează..."
                  disabled={isSaving}
                  isOpen={openMultiDropdown === "rooms"}
                  onToggleOpen={() =>
                    setOpenMultiDropdown((prev) => (prev === "rooms" ? null : "rooms"))
                  }
                  onClose={() => setOpenMultiDropdown((prev) => (prev === "rooms" ? null : prev))}
                />
                <AtmFieldValidationMessage issues={fieldIssues?.roomsCount} />
              </div>
            ) : (
              <InlineDetailField
                label="Camere"
                fieldId="prop-field-roomsCount"
                validationIssues={fieldIssues?.roomsCount}
                isEditing={false}
                value={activeState.selectedRooms.join(", ") || "-"}
              />
            )}

            {isEditing ? (
              <MultiSelectDropdown
                label="Băi"
                options={NUMAR_BAI_OPTIONS}
                selected={draft.selectedBaths}
                onChange={(next) => setField("selectedBaths", next)}
                placeholder="Selectează..."
                disabled={isSaving}
                isOpen={openMultiDropdown === "baths"}
                onToggleOpen={() =>
                  setOpenMultiDropdown((prev) => (prev === "baths" ? null : "baths"))
                }
                onClose={() => setOpenMultiDropdown((prev) => (prev === "baths" ? null : prev))}
              />
            ) : (
              <InlineDetailField
                label="Băi"
                isEditing={false}
                value={activeState.selectedBaths.join(", ") || "-"}
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isEditing ? (
              <div id="prop-field-floorNumber" className="scroll-mt-28 rounded-lg transition-shadow">
                <MultiSelectDropdown
                  label="Etaj"
                  options={ETAJ_OPTIONS}
                  selected={draft.selectedFloors}
                  onChange={(next) => setField("selectedFloors", next)}
                  placeholder="Selectează..."
                  disabled={isSaving}
                  isOpen={openMultiDropdown === "floors"}
                  onToggleOpen={() =>
                    setOpenMultiDropdown((prev) => (prev === "floors" ? null : "floors"))
                  }
                  onClose={() => setOpenMultiDropdown((prev) => (prev === "floors" ? null : prev))}
                />
                <AtmFieldValidationMessage issues={fieldIssues?.floorNumber} />
              </div>
            ) : (
              <InlineDetailField
                label="Etaj"
                fieldId="prop-field-floorNumber"
                validationIssues={fieldIssues?.floorNumber}
                isEditing={false}
                value={activeState.selectedFloors.join(", ") || "-"}
              />
            )}

            {isEditing ? (
              <div className="min-w-0 font-sans">
                <div className="text-[13px] sm:text-[11px] font-medium text-gray-500 mb-1">
                  Etaje bloc
                </div>
                <MolHeightRegimeInput
                  value={draft.totalFloors}
                  onChange={(v) => setField("totalFloors", v)}
                  disabled={isSaving}
                  compact
                />
              </div>
            ) : (
              <InlineDetailField
                label="Etaje bloc"
                isEditing={false}
                value={formatHeightRegimeDisplay(activeState.totalFloors) || "-"}
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Mobilare"
              isEditing={isEditing}
              value={activeState.mobilare || "-"}
              editValue={draft.mobilare}
              options={MOBILARE_UTILARE_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("mobilare", v)}
            />
            <InlineDetailField
              label="Utilare"
              isEditing={isEditing}
              value={activeState.utilare || "-"}
              editValue={draft.utilare}
              options={MOBILARE_UTILARE_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("utilare", v)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Tip parcare"
              isEditing={isEditing}
              value={activeState.tipParcare || "-"}
              editValue={draft.tipParcare}
              options={TIP_PARCARE_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("tipParcare", v)}
            />
            <InlineDetailField
              label="Locuri parcare"
              isEditing={isEditing}
              value={activeState.numarLocuriParcare || "-"}
              editValue={draft.numarLocuriParcare}
              options={NUMAR_LOCURI_PARCARE_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("numarLocuriParcare", v)}
            />
          </div>

          <DetailImobilLocationSpecs
            activeState={activeState}
            draft={draft}
            isEditing={isEditing}
            isSaving={isSaving}
            isOwnerVariant={isOwnerVariant}
            detectedCity={detectedCity}
            cityProfile={cityProfile}
            labelStyle={labelStyle}
            fieldIssues={fieldIssues}
            setField={setField}
            onPropertyCityChange={onPropertyCityChange}
            onZonesChange={onZonesChange}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Sursă încălzire"
              isEditing={isEditing}
              value={activeState.sistemIncalzire || "-"}
              editValue={draft.sistemIncalzire}
              options={SISTEM_INCALZIRE_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("sistemIncalzire", v)}
            />
            <InlineDetailField
              label="Metodă încălzire"
              isEditing={isEditing}
              value={activeState.metodaIncalzire || "-"}
              editValue={draft.metodaIncalzire}
              options={METODA_INCALZIRE_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("metodaIncalzire", v)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Sursă răcire"
              isEditing={isEditing}
              value={activeState.sursaRacire || "-"}
              editValue={draft.sursaRacire}
              options={SURSA_RACIRE_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("sursaRacire", v)}
            />
            <InlineDetailField
              label="Metodă răcire"
              isEditing={isEditing}
              value={activeState.metodaRacire || "-"}
              editValue={draft.metodaRacire}
              options={METODA_RACIRE_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("metodaRacire", v)}
            />
          </div>
        </div>
      </section>
    );
  }
);
DetailImobilSection.displayName = "DetailImobilSection";
