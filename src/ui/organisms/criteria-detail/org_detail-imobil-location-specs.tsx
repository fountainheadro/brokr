import React from "react";
import { Lock } from "lucide-react";
import { ZONA_OPTIONS } from "../../../constants";
import { ROMANIAN_CITIES, type CityGeoProfile } from "../../../data/geoRegions";
import {
  SECTOR_OPTIONS,
  type PropertyCriteriaFormState,
} from "../../../core/crm/cfg_property-criteria";
import {
  SectionDashedDivider,
  ReadOnlyTagsField,
} from "../../molecules/common/mol_detail-section-controls";
import { InlineDetailField } from "../../../components/InlineDetailField";
import { TagMultiSelect } from "../../../components/TagMultiSelect";
import type { PortalFieldIssuesMap } from "../../../core/portals/cfg_portal-field-targets";
import { AtmFieldValidationMessage } from "../../atoms/common/atm_field-validation-message";

const formatMpView = (val: string) => (val.trim() ? `${val.trim()} mp` : "-");

export interface DetailImobilLocationSpecsProps {
  activeState: PropertyCriteriaFormState;
  draft: PropertyCriteriaFormState;
  isEditing: boolean;
  isSaving: boolean;
  isOwnerVariant: boolean;
  detectedCity: string | null;
  cityProfile: CityGeoProfile | null;
  labelStyle: string;
  fieldIssues?: PortalFieldIssuesMap;
  setField: <K extends keyof PropertyCriteriaFormState>(
    key: K,
    value: PropertyCriteriaFormState[K]
  ) => void;
  onPropertyCityChange: (nextCity: string) => void;
  onZonesChange: (next: string[], syncZonaString: boolean) => void;
}

export const DetailImobilLocationSpecs: React.FC<DetailImobilLocationSpecsProps> = React.memo(
  ({
    activeState,
    draft,
    isEditing,
    isSaving,
    isOwnerVariant,
    detectedCity,
    cityProfile,
    labelStyle,
    fieldIssues,
    setField,
    onPropertyCityChange,
    onZonesChange,
  }) => {
    if (!isOwnerVariant) {
      return (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isEditing ? (
              <div>
                <label className={labelStyle}>Țară</label>
                <div className="relative">
                  <input
                    type="text"
                    value="România"
                    disabled
                    readOnly
                    className="w-full h-9 pl-3 pr-8 text-[13px] font-normal border border-gray-200 rounded-md bg-gray-100 text-gray-500 cursor-not-allowed"
                  />
                  <Lock
                    size={13}
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                </div>
              </div>
            ) : (
              <InlineDetailField
                label="Țară"
                isEditing={false}
                value={activeState.propertyCountry || "România"}
              />
            )}

            <InlineDetailField
              label="Oraș"
              isEditing={isEditing}
              value={activeState.propertyCity || "-"}
              editValue={draft.propertyCity}
              options={ROMANIAN_CITIES}
              emptyOptionLabel="Selectează orașul..."
              onChange={onPropertyCityChange}
            />
          </div>

          {isEditing ? (
            <TagMultiSelect
              label="Zone preferate"
              options={cityProfile?.zones || ZONA_OPTIONS}
              selected={draft.zoneList}
              onChange={(next) => onZonesChange(next, false)}
              placeholder="Caută zone..."
              disabled={isSaving}
              allowCustom
            />
          ) : (
            <ReadOnlyTagsField label="Zone preferate" items={activeState.zoneList} />
          )}

          <SectionDashedDivider />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Anul construcției minim"
              type="text"
              isEditing={isEditing}
              value={activeState.anConstructieMin || "-"}
              editValue={draft.anConstructieMin}
              placeholder="ex. 2000"
              onChange={(v) => setField("anConstructieMin", v)}
            />
            <InlineDetailField
              label="Anul construcției maxim"
              type="text"
              isEditing={isEditing}
              value={activeState.anConstructieMax || "-"}
              editValue={draft.anConstructieMax}
              placeholder="ex. 2025"
              onChange={(v) => setField("anConstructieMax", v)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Suprafață utilă minimă (mp)"
              type="text"
              isEditing={isEditing}
              value={formatMpView(activeState.suprafataUtilaMin)}
              editValue={draft.suprafataUtilaMin}
              placeholder="ex. 50"
              onChange={(v) => setField("suprafataUtilaMin", v)}
            />
            <InlineDetailField
              label="Suprafață utilă maximă (mp)"
              type="text"
              isEditing={isEditing}
              value={formatMpView(activeState.suprafataUtilaMax)}
              editValue={draft.suprafataUtilaMax}
              placeholder="ex. 90"
              onChange={(v) => setField("suprafataUtilaMax", v)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Suprafață construită minimă (mp)"
              type="text"
              isEditing={isEditing}
              value={formatMpView(activeState.suprafataConstruitaMin)}
              editValue={draft.suprafataConstruitaMin}
              placeholder="ex. 60"
              onChange={(v) => setField("suprafataConstruitaMin", v)}
            />
            <InlineDetailField
              label="Suprafață construită maximă (mp)"
              type="text"
              isEditing={isEditing}
              value={formatMpView(activeState.suprafataConstruitaMax)}
              editValue={draft.suprafataConstruitaMax}
              placeholder="ex. 110"
              onChange={(v) => setField("suprafataConstruitaMax", v)}
            />
          </div>
        </>
      );
    }

    return (
      <>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InlineDetailField
            label="Oraș"
            fieldId="prop-field-city"
            validationIssues={fieldIssues?.city}
            isEditing={isEditing}
            value={activeState.propertyCity || "-"}
            editValue={draft.propertyCity}
            options={ROMANIAN_CITIES}
            emptyOptionLabel="Selectează orașul..."
            onChange={onPropertyCityChange}
          />
          {!activeState.propertyCity || detectedCity === "București" ? (
            <InlineDetailField
              label="Sector"
              isEditing={isEditing}
              value={activeState.sector || "-"}
              editValue={draft.sector}
              options={SECTOR_OPTIONS}
              emptyOptionLabel="Selectează sectorul..."
              onChange={(v) => setField("sector", v)}
            />
          ) : (
            <InlineDetailField
              label="Sector"
              type="text"
              isEditing={isEditing}
              value={activeState.sector || "-"}
              editValue={draft.sector}
              placeholder="ex. Sector / Cartier"
              onChange={(v) => setField("sector", v)}
            />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InlineDetailField
            label="Strada"
            type="text"
            isEditing={isEditing}
            value={activeState.strada || "-"}
            editValue={draft.strada}
            placeholder="ex. Bd. Aviatorilor"
            onChange={(v) => setField("strada", v)}
          />
          <InlineDetailField
            label="Numărul"
            type="text"
            isEditing={isEditing}
            value={activeState.numar || "-"}
            editValue={draft.numar}
            placeholder="ex. 12A"
            onChange={(v) => setField("numar", v)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InlineDetailField
            label="Bloc"
            type="text"
            isEditing={isEditing}
            value={activeState.bloc || "-"}
            editValue={draft.bloc}
            placeholder="ex. B2"
            onChange={(v) => setField("bloc", v)}
          />
          <InlineDetailField
            label="Scară"
            type="text"
            isEditing={isEditing}
            value={activeState.scara || "-"}
            editValue={draft.scara}
            placeholder="ex. A"
            onChange={(v) => setField("scara", v)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InlineDetailField
            label="Etaj"
            type="text"
            isEditing={isEditing}
            value={activeState.adresaEtaj || "-"}
            editValue={draft.adresaEtaj}
            placeholder="ex. 4"
            onChange={(v) => setField("adresaEtaj", v)}
          />
          <InlineDetailField
            label="Apartament"
            type="text"
            isEditing={isEditing}
            value={activeState.apartament || "-"}
            editValue={draft.apartament}
            placeholder="ex. 18"
            onChange={(v) => setField("apartament", v)}
          />
        </div>

        <div id="prop-field-zone" className="scroll-mt-28 rounded-lg transition-shadow">
          {isEditing ? (
            <TagMultiSelect
              label="Zonă"
              options={cityProfile?.zones || ZONA_OPTIONS}
              selected={draft.zoneList}
              onChange={(next) => onZonesChange(next, true)}
              placeholder="Caută zonă..."
              disabled={isSaving}
              allowCustom
            />
          ) : (
            <ReadOnlyTagsField label="Zonă" items={activeState.zoneList} />
          )}
          <AtmFieldValidationMessage issues={fieldIssues?.zone} />
        </div>

        <SectionDashedDivider />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InlineDetailField
            label="Anul construcției"
            fieldId="prop-field-constructionYear"
            validationIssues={fieldIssues?.constructionYear}
            type="text"
            isEditing={isEditing}
            value={activeState.anulConstructiei || "-"}
            editValue={draft.anulConstructiei}
            placeholder="ex. 2018"
            onChange={(v) => setField("anulConstructiei", v)}
          />
          <InlineDetailField
            label="Anul ultimei renovări"
            type="text"
            isEditing={isEditing}
            value={activeState.anulUltimeiRenovari || "-"}
            editValue={draft.anulUltimeiRenovari}
            placeholder="ex. 2024"
            onChange={(v) => setField("anulUltimeiRenovari", v)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InlineDetailField
            label="Suprafață utilă (mp)"
            fieldId="prop-field-usefulAreaSqm"
            validationIssues={fieldIssues?.usefulAreaSqm}
            type="text"
            isEditing={isEditing}
            value={formatMpView(activeState.suprafataUtila)}
            editValue={draft.suprafataUtila}
            placeholder="ex. 55"
            onChange={(v) => setField("suprafataUtila", v)}
          />
          <InlineDetailField
            label="Suprafață construită (mp)"
            type="text"
            isEditing={isEditing}
            value={formatMpView(activeState.suprafataConstruita)}
            editValue={draft.suprafataConstruita}
            placeholder="ex. 66"
            onChange={(v) => setField("suprafataConstruita", v)}
          />
        </div>
      </>
    );
  }
);
DetailImobilLocationSpecs.displayName = "DetailImobilLocationSpecs";
