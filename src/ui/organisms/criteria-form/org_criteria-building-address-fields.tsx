import React from "react";
import { Lock } from "lucide-react";
import { ZONA_OPTIONS } from "../../../constants";
import { ROMANIAN_CITIES, type CityGeoProfile } from "../../../data/geoRegions";
import {
  getBuildingTypeFormLabels,
  type PropertyCriteriaFormState,
} from "../../../core/crm/cfg_property-criteria";
import { TagMultiSelect } from "../../../components/TagMultiSelect";
import { DashedAccordionDivider } from "../../../components/EntityTagPickers";

const FORM_FIELD_LABEL_CLASS =
  "block text-[13px] sm:text-[11px] leading-4 font-semibold text-gray-700 mb-1 select-none";

export interface CriteriaImobilAddressFieldsProps {
  state: PropertyCriteriaFormState;
  disabled: boolean;
  isPropertyMode: boolean;
  detectedCity: string | null;
  cityProfile: CityGeoProfile | null;
  inputClass: string;
  selectClass: string;
  setField: <K extends keyof PropertyCriteriaFormState>(
    key: K,
    value: PropertyCriteriaFormState[K]
  ) => void;
  onPropertyCityChange: (nextCity: string) => void;
  onZonesChange: (next: string[], syncZonaString: boolean) => void;
}

export const CriteriaImobilAddressFields: React.FC<CriteriaImobilAddressFieldsProps> = React.memo(
  ({
    state,
    disabled,
    isPropertyMode,
    detectedCity,
    cityProfile,
    inputClass,
    selectClass,
    setField,
    onPropertyCityChange,
    onZonesChange,
  }) => {
    const buildingLabels = getBuildingTypeFormLabels(state.buildingType);

    if (!isPropertyMode) {
      return (
        <>
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">Țară</label>
              <div className="relative">
                <input
                  type="text"
                  value="România"
                  disabled
                  readOnly
                  className="w-full h-[44px] sm:h-8 pl-2.5 pr-7 text-[13px] sm:text-xs font-normal border border-gray-200 rounded-md bg-gray-100 text-gray-500 cursor-not-allowed"
                />
                <Lock
                  size={12}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
                />
              </div>
            </div>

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
          </div>

          <TagMultiSelect
            label="Zone preferate"
            options={cityProfile?.zones || ZONA_OPTIONS}
            selected={state.zoneList}
            onChange={(next) => onZonesChange(next, false)}
            placeholder="Caută zone..."
            requireQueryToOpen={!cityProfile}
            maxVisibleOptions={10}
            allowCustom
            disabled={disabled}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </>
      );
    }

    return (
      <>
        <DashedAccordionDivider className="-mx-3.5 w-[calc(100%+1.75rem)] my-1" />

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Anul construcției
            </label>
            <input
              type="number"
              min={1900}
              max={2035}
              value={state.anulConstructiei}
              onChange={(e) => setField("anulConstructiei", e.target.value)}
              placeholder="ex. 2018"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Anul ultimei renovări
            </label>
            <input
              type="number"
              min={1900}
              max={2035}
              value={state.anulUltimeiRenovari}
              onChange={(e) => setField("anulUltimeiRenovari", e.target.value)}
              placeholder="ex. 2024"
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Suprafață utilă (mp)
            </label>
            <input
              type="number"
              min={0}
              value={state.suprafataUtila}
              onChange={(e) => setField("suprafataUtila", e.target.value)}
              placeholder={buildingLabels.usefulAreaPlaceholder}
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Suprafață construită (mp)
            </label>
            <input
              type="number"
              min={0}
              value={state.suprafataConstruita}
              onChange={(e) => setField("suprafataConstruita", e.target.value)}
              placeholder={buildingLabels.builtAreaPlaceholder}
              className={inputClass}
            />
          </div>
        </div>

        {state.buildingType === "Casa/Vila" && (
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                Suprafață teren (mp)
              </label>
              <input
                type="number"
                min={0}
                value={state.suprafataTeren}
                onChange={(e) => setField("suprafataTeren", e.target.value)}
                placeholder="ex. 350"
                className={inputClass}
              />
            </div>
          </div>
        )}
      </>
    );
  }
);
CriteriaImobilAddressFields.displayName = "CriteriaImobilAddressFields";
