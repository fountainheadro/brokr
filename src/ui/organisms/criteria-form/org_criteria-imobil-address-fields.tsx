import React from "react";
import { Lock } from "lucide-react";
import { ZONA_OPTIONS } from "../../../constants";
import { ROMANIAN_CITIES, type CityGeoProfile } from "../../../data/geoRegions";
import {
  SECTOR_OPTIONS,
  type PropertyCriteriaFormState,
} from "../../../core/crm/cfg_property-criteria";
import { TagMultiSelect } from "../../../components/TagMultiSelect";
import { DashedAccordionDivider } from "../../../components/EntityTagPickers";

const FORM_FIELD_LABEL_CLASS =
  "block text-[11px] leading-4 font-semibold text-gray-700 mb-1 select-none";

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
    if (!isPropertyMode) {
      return (
        <>
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">Țară</label>
              <div className="relative">
                <input
                  type="text"
                  value="România"
                  disabled
                  readOnly
                  className="w-full h-8 pl-2.5 pr-7 text-xs font-normal border border-gray-200 rounded-md bg-gray-100 text-gray-500 cursor-not-allowed"
                />
                <Lock
                  size={12}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">Oraș</label>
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
        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">Oraș</label>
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
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">Sector</label>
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
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">Strada</label>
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
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">Numărul</label>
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
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">Bloc</label>
            <input
              type="text"
              value={state.bloc}
              onChange={(e) => setField("bloc", e.target.value)}
              disabled={disabled}
              placeholder="ex. B2"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">Scară</label>
            <input
              type="text"
              value={state.scara}
              onChange={(e) => setField("scara", e.target.value)}
              disabled={disabled}
              placeholder="ex. A"
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">Etaj</label>
            <input
              type="text"
              value={state.adresaEtaj}
              onChange={(e) => setField("adresaEtaj", e.target.value)}
              disabled={disabled}
              placeholder="ex. 4"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">Apartament</label>
            <input
              type="text"
              value={state.apartament}
              onChange={(e) => setField("apartament", e.target.value)}
              disabled={disabled}
              placeholder="ex. 18"
              className={inputClass}
            />
          </div>
        </div>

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

        <DashedAccordionDivider className="-mx-3.5 w-[calc(100%+1.75rem)] my-1" />

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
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
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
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
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Suprafață utilă (mp)
            </label>
            <input
              type="number"
              min={0}
              value={state.suprafataUtila}
              onChange={(e) => setField("suprafataUtila", e.target.value)}
              placeholder="ex. 55"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Suprafață construită (mp)
            </label>
            <input
              type="number"
              min={0}
              value={state.suprafataConstruita}
              onChange={(e) => setField("suprafataConstruita", e.target.value)}
              placeholder="ex. 66"
              className={inputClass}
            />
          </div>
        </div>
      </>
    );
  }
);
CriteriaImobilAddressFields.displayName = "CriteriaImobilAddressFields";
