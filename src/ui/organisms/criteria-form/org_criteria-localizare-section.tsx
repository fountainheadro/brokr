import React from "react";
import { ZONA_OPTIONS } from "../../../constants";
import { ROMANIAN_CITIES, type CityGeoProfile } from "../../../data/geoRegions";
import {
  SECTOR_OPTIONS,
  getBuildingTypeFormLabels,
  type PropertyCriteriaFormState,
} from "../../../core/crm/cfg_property-criteria";
import { parseCoordValue, type OsmResolvedLocation } from "../../../utils/osmMapsClient";
import type { H3PinResolutionResult } from "../../../core/geo/typ_h3-grid";
import { AccordionSection } from "../../molecules/common/mol_criteria-form-controls";
import { TagMultiSelect } from "../../../components/TagMultiSelect";
import { DashedAccordionDivider } from "../../../components/EntityTagPickers";
import { LocationPublishModeBox } from "../../molecules/common/mol_location-publish-mode-box";
import { OsmLocationMapPicker } from "../../../components/maps/OsmLocationMapPicker";

const FORM_FIELD_LABEL_CLASS =
  "block text-[13px] sm:text-[11px] leading-4 font-semibold text-gray-700 mb-1 select-none";

export interface CriteriaLocalizareSectionProps {
  state: PropertyCriteriaFormState;
  disabled: boolean;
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
  onPropertyCityChange: (nextCity: string) => void;
  onZonesChange: (next: string[], syncZonaString: boolean) => void;
  onLocationPinResolved: (resolved: OsmResolvedLocation) => void;
  onApplyH3Data?: (h3: H3PinResolutionResult) => void | Promise<void>;
  onApproxAreaChange: (area: { lat: number; lng: number; radiusMeters: number }) => void;
  onClearLocationPin: () => void;
}

export const CriteriaLocalizareSection: React.FC<CriteriaLocalizareSectionProps> = React.memo(
  ({
    state,
    disabled,
    detectedCity,
    cityProfile,
    inputClass,
    selectClass,
    isSectionOpen,
    toggleSection,
    setField,
    onPropertyCityChange,
    onZonesChange,
    onLocationPinResolved,
    onApplyH3Data,
    onApproxAreaChange,
    onClearLocationPin,
  }) => {
    const buildingLabels = getBuildingTypeFormLabels(state.buildingType);
    const lat = parseCoordValue(state.latitude);
    const lng = parseCoordValue(state.longitude);
    const approxLat = parseCoordValue(state.approxLatitude);
    const approxLng = parseCoordValue(state.approxLongitude);
    const approxRadius = parseCoordValue(state.approxRadius);

    return (
      <AccordionSection
        title="Localizare"
        isOpen={isSectionOpen("localizare")}
        onToggle={() => toggleSection("localizare")}
      >
        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">Oraș</label>
            <select
              value={state.propertyCity}
              onChange={(e) => onPropertyCityChange(e.target.value)}
              disabled={disabled}
              className={selectClass}
            >
              <option value="">Selectează orașul...</option>
              {ROMANIAN_CITIES.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">Sector</label>
            {!state.propertyCity || detectedCity === "București" ? (
              <select
                value={state.sector}
                onChange={(e) => setField("sector", e.target.value)}
                disabled={disabled}
                className={selectClass}
              >
                <option value="">Selectează sectorul...</option>
                {SECTOR_OPTIONS.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={state.sector}
                onChange={(e) => setField("sector", e.target.value)}
                disabled={disabled}
                placeholder="ex. Sector / Cartier"
                className={inputClass}
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">Strada</label>
            <input
              type="text"
              value={state.strada}
              onChange={(e) => setField("strada", e.target.value)}
              disabled={disabled}
              placeholder="ex. Bd. Aviatorilor"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">Numărul</label>
            <input
              type="text"
              value={state.numar}
              onChange={(e) => setField("numar", e.target.value)}
              disabled={disabled}
              placeholder="ex. 12A"
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              {buildingLabels.addressBlocLabel}
            </label>
            <input
              type="text"
              value={state.bloc}
              onChange={(e) => setField("bloc", e.target.value)}
              disabled={disabled}
              placeholder={buildingLabels.addressBlocPlaceholder}
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              {buildingLabels.addressScaraLabel}
            </label>
            <input
              type="text"
              value={state.scara}
              onChange={(e) => setField("scara", e.target.value)}
              disabled={disabled}
              placeholder={buildingLabels.addressScaraPlaceholder}
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              {buildingLabels.addressEtajLabel}
            </label>
            <input
              type="text"
              value={state.adresaEtaj}
              onChange={(e) => setField("adresaEtaj", e.target.value)}
              disabled={disabled}
              placeholder={buildingLabels.addressEtajPlaceholder}
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              {buildingLabels.addressUnitLabel}
            </label>
            <input
              type="text"
              value={state.apartament}
              onChange={(e) => setField("apartament", e.target.value)}
              disabled={disabled}
              placeholder={buildingLabels.addressUnitPlaceholder}
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2.5 items-start">
          <TagMultiSelect
            label="Zonă"
            options={cityProfile?.zones || ZONA_OPTIONS}
            selected={state.zoneList}
            onChange={(next) => onZonesChange(next, true)}
            placeholder="Caută zonă..."
            requireQueryToOpen={!cityProfile}
            maxVisibleOptions={10}
            allowCustom
            disabled={disabled}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <LocationPublishModeBox
            value={state.locationPublishMode}
            isEditing
            compact
            disabled={disabled}
            onChange={(next) => setField("locationPublishMode", next)}
          />
        </div>

        <DashedAccordionDivider className="-mx-3.5 w-[calc(100%+1.75rem)] my-1" />

        <OsmLocationMapPicker
          lat={lat}
          lng={lng}
          approxLat={approxLat}
          approxLng={approxLng}
          approxRadius={approxRadius}
          publishMode={state.locationPublishMode}
          readOnly={disabled}
          compact
          addressContext={{
            city: state.propertyCity,
            sector: state.sector,
            strada: state.strada,
            numar: state.numar,
            bloc: state.bloc,
            scara: state.scara,
            zona: state.zoneList[0] || state.zona,
          }}
          onPinResolved={onLocationPinResolved}
          onApplyH3Data={onApplyH3Data}
          onApproxAreaChange={onApproxAreaChange}
          onClearPin={onClearLocationPin}
        />
      </AccordionSection>
    );
  }
);
CriteriaLocalizareSection.displayName = "CriteriaLocalizareSection";
