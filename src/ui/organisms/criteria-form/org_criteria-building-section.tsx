import React, { useState } from "react";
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
  getBuildingTypeFormLabels,
  type BuildingCategoryType,
  type PropertyCriteriaFormState,
} from "../../../core/crm/cfg_property-criteria";
import {
  AccordionSection,
  MultiSelectDropdown,
} from "../../molecules/common/mol_criteria-form-controls";
import { DashedAccordionDivider } from "../../../components/EntityTagPickers";
import { CriteriaImobilAddressFields } from "./org_criteria-building-address-fields";

const FORM_FIELD_LABEL_CLASS =
  "block text-[12px] sm:text-[11px] leading-4 font-semibold text-gray-700 mb-1 select-none";

export interface CriteriaImobilSectionProps {
  state: PropertyCriteriaFormState;
  disabled: boolean;
  isPropertyMode: boolean;
  propertyAccordionTitle: string;
  detectedCity: string | null;
  cityProfile: CityGeoProfile | null;
  inputClass: string;
  selectClass: string;
  isSectionOpen: (key: string) => boolean;
  toggleSection: (key: string) => void;
  setField: <K extends keyof PropertyCriteriaFormState>(
    key: K,
    value: PropertyCriteriaFormState[K]
  ) => void;
  onBuildingTypeChange: (nextType: BuildingCategoryType) => void;
  onPropertyCityChange: (nextCity: string) => void;
  onZonesChange: (next: string[], syncZonaString: boolean) => void;
}

export const CriteriaImobilSection: React.FC<CriteriaImobilSectionProps> = React.memo(
  ({
    state,
    disabled,
    isPropertyMode,
    propertyAccordionTitle,
    detectedCity,
    cityProfile,
    inputClass,
    selectClass,
    isSectionOpen,
    toggleSection,
    setField,
    onBuildingTypeChange,
    onPropertyCityChange,
    onZonesChange,
  }) => {
    const [openMultiDropdown, setOpenMultiDropdown] = useState<
      "rooms" | "baths" | "floors" | null
    >(null);

    const buildingLabels = getBuildingTypeFormLabels(state.buildingType);

    const handleBuildingTypeSelect = (nextType: BuildingCategoryType) => {
      setOpenMultiDropdown(null);
      onBuildingTypeChange(nextType);
    };

    const advancedSurfaceFields = (
      <>
        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Suprafață utilă minimă (mp)
            </label>
            <input
              type="number"
              min={0}
              value={state.suprafataUtilaMin}
              onChange={(e) => setField("suprafataUtilaMin", e.target.value)}
              placeholder="ex. 50"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Suprafață utilă maximă (mp)
            </label>
            <input
              type="number"
              min={0}
              value={state.suprafataUtilaMax}
              onChange={(e) => setField("suprafataUtilaMax", e.target.value)}
              placeholder="ex. 90"
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Suprafață construită minimă (mp)
            </label>
            <input
              type="number"
              min={0}
              value={state.suprafataConstruitaMin}
              onChange={(e) => setField("suprafataConstruitaMin", e.target.value)}
              placeholder="ex. 60"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Suprafață construită maximă (mp)
            </label>
            <input
              type="number"
              min={0}
              value={state.suprafataConstruitaMax}
              onChange={(e) => setField("suprafataConstruitaMax", e.target.value)}
              placeholder="ex. 110"
              className={inputClass}
            />
          </div>
        </div>
      </>
    );

    const heatingCoolingFields = (
      <>
        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Sursă încălzire
            </label>
            <select
              value={state.sistemIncalzire}
              onChange={(e) => setField("sistemIncalzire", e.target.value)}
              className={selectClass}
            >
              <option value="">Selectează...</option>
              {SISTEM_INCALZIRE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Metodă încălzire
            </label>
            <select
              value={state.metodaIncalzire}
              onChange={(e) => setField("metodaIncalzire", e.target.value)}
              className={selectClass}
            >
              <option value="">Selectează...</option>
              {METODA_INCALZIRE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Sursă răcire
            </label>
            <select
              value={state.sursaRacire}
              onChange={(e) => setField("sursaRacire", e.target.value)}
              className={selectClass}
            >
              <option value="">Selectează...</option>
              {SURSA_RACIRE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Metodă răcire
            </label>
            <select
              value={state.metodaRacire}
              onChange={(e) => setField("metodaRacire", e.target.value)}
              className={selectClass}
            >
              <option value="">Selectează...</option>
              {METODA_RACIRE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>
      </>
    );

    return (
      <>
        <AccordionSection
          title={propertyAccordionTitle}
          isOpen={isSectionOpen("imobil")}
          onToggle={() => toggleSection("imobil")}
        >
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                Categorie
              </label>
              <select
                value={state.buildingType}
                onChange={(e) => handleBuildingTypeSelect(e.target.value as BuildingCategoryType)}
                className={selectClass}
              >
                {BUILDING_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                Compartimentare
              </label>
              <select
                value={state.compartimentare}
                onChange={(e) => setField("compartimentare", e.target.value)}
                className={selectClass}
              >
                <option value="">Selectează...</option>
                {COMPARTIMENTARE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <MultiSelectDropdown
              label={buildingLabels.roomsLabel}
              options={NUMAR_CAMERE_OPTIONS}
              selected={state.selectedRooms}
              onChange={(next) => setField("selectedRooms", next)}
              isOpen={openMultiDropdown === "rooms"}
              onToggleOpen={() =>
                setOpenMultiDropdown((prev) => (prev === "rooms" ? null : "rooms"))
              }
              onClose={() => setOpenMultiDropdown((prev) => (prev === "rooms" ? null : prev))}
              disabled={disabled}
              size="sm"
              labelClassName={FORM_FIELD_LABEL_CLASS}
            />

            <MultiSelectDropdown
              label="Băi"
              options={NUMAR_BAI_OPTIONS}
              selected={state.selectedBaths}
              onChange={(next) => setField("selectedBaths", next)}
              isOpen={openMultiDropdown === "baths"}
              onToggleOpen={() =>
                setOpenMultiDropdown((prev) => (prev === "baths" ? null : "baths"))
              }
              onClose={() => setOpenMultiDropdown((prev) => (prev === "baths" ? null : prev))}
              disabled={disabled}
              size="sm"
              labelClassName={FORM_FIELD_LABEL_CLASS}
            />
          </div>

          <div className="grid grid-cols-1 gap-3">
            <MultiSelectDropdown
              label={buildingLabels.floorLabel}
              options={ETAJ_OPTIONS}
              selected={state.selectedFloors}
              onChange={(next) => setField("selectedFloors", next)}
              isOpen={openMultiDropdown === "floors"}
              onToggleOpen={() =>
                setOpenMultiDropdown((prev) => (prev === "floors" ? null : "floors"))
              }
              onClose={() => setOpenMultiDropdown((prev) => (prev === "floors" ? null : prev))}
              disabled={disabled}
              size="sm"
              labelClassName={FORM_FIELD_LABEL_CLASS}
            />

            <div>
              <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                {buildingLabels.totalFloorsLabel}
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={state.totalFloors}
                onChange={(e) => setField("totalFloors", e.target.value)}
                placeholder={buildingLabels.totalFloorsPlaceholder}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                Mobilare
              </label>
              <select
                value={state.mobilare}
                onChange={(e) => setField("mobilare", e.target.value)}
                className={selectClass}
              >
                <option value="">Selectează...</option>
                {MOBILARE_UTILARE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                Utilare
              </label>
              <select
                value={state.utilare}
                onChange={(e) => setField("utilare", e.target.value)}
                className={selectClass}
              >
                <option value="">Selectează...</option>
                {MOBILARE_UTILARE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                Tip parcare
              </label>
              <select
                value={state.tipParcare}
                onChange={(e) => setField("tipParcare", e.target.value)}
                className={selectClass}
              >
                <option value="">Selectează...</option>
                {TIP_PARCARE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                Locuri parcare
              </label>
              <select
                value={state.numarLocuriParcare}
                onChange={(e) => setField("numarLocuriParcare", e.target.value)}
                className={selectClass}
              >
                <option value="">Selectează...</option>
                {NUMAR_LOCURI_PARCARE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <CriteriaImobilAddressFields
            state={state}
            disabled={disabled}
            isPropertyMode={isPropertyMode}
            detectedCity={detectedCity}
            cityProfile={cityProfile}
            inputClass={inputClass}
            selectClass={selectClass}
            setField={setField}
            onPropertyCityChange={onPropertyCityChange}
            onZonesChange={onZonesChange}
          />

          {isPropertyMode ? (
            heatingCoolingFields
          ) : (
            <>
              <DashedAccordionDivider className="-mx-3.5 w-[calc(100%+1.75rem)] my-1" />
              {advancedSurfaceFields}
              {heatingCoolingFields}
            </>
          )}
        </AccordionSection>
      </>
    );
  }
);
CriteriaImobilSection.displayName = "CriteriaImobilSection";
