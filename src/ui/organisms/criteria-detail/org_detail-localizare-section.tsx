import React from "react";
import { MapPin } from "lucide-react";
import { ZONA_OPTIONS } from "../../../constants";
import { ROMANIAN_CITIES, type CityGeoProfile } from "../../../data/geoRegions";
import {
  SECTOR_OPTIONS,
  type PropertyCriteriaFormState,
} from "../../../core/crm/cfg_property-criteria";
import type { CriteriaSectionKey } from "../../../utils/criteriaValueParsers";
import { parseCoordValue, type OsmResolvedLocation } from "../../../utils/osmMapsClient";
import type { H3PinResolutionResult } from "../../../core/geo/typ_h3-grid";
import {
  ReadOnlyTagsField,
  SectionActionButtons,
  SectionDashedDivider,
} from "../../molecules/common/mol_detail-section-controls";
import { InlineDetailField } from "../../../components/InlineDetailField";
import { TagMultiSelect } from "../../../components/TagMultiSelect";
import type { PortalFieldIssuesMap } from "../../../core/portals/cfg_portal-field-targets";
import { AtmFieldValidationMessage } from "../../atoms/common/atm_field-validation-message";
import { LocationPublishModeBox } from "../../molecules/common/mol_location-publish-mode-box";
import { OsmLocationMapPicker } from "../../../components/maps/OsmLocationMapPicker";

export interface DetailLocalizareSectionProps {
  activeState: PropertyCriteriaFormState;
  draft: PropertyCriteriaFormState;
  propertySeed?: string;
  isEditing: boolean;
  isSaving: boolean;
  detectedCity: string | null;
  cityProfile: CityGeoProfile | null;
  cardShellClass: string;
  cardHeaderClass: string;
  iconBoxClass: string;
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
  onLocationPinResolved: (resolved: OsmResolvedLocation) => void;
  onApplyH3Data?: (h3: H3PinResolutionResult) => void | Promise<void>;
  onApproxAreaChange: (area: { lat: number; lng: number; radiusMeters: number }) => void;
  onClearLocationPin: () => void;
}

export const DetailLocalizareSection: React.FC<DetailLocalizareSectionProps> = React.memo(
  ({
    activeState,
    draft,
    propertySeed,
    isEditing,
    isSaving,
    detectedCity,
    cityProfile,
    cardShellClass,
    cardHeaderClass,
    iconBoxClass,
    fieldIssues,
    onStartEdit,
    onCancelEdit,
    onSaveSection,
    setField,
    onPropertyCityChange,
    onZonesChange,
    onLocationPinResolved,
    onApplyH3Data,
    onApproxAreaChange,
    onClearLocationPin,
  }) => {
    const viewState = isEditing ? draft : activeState;
    const lat = parseCoordValue(viewState.latitude);
    const lng = parseCoordValue(viewState.longitude);
    const approxLat = parseCoordValue(viewState.approxLatitude);
    const approxLng = parseCoordValue(viewState.approxLongitude);
    const approxRadius = parseCoordValue(viewState.approxRadius);

    return (
      <section id="sec-localizare" className={cardShellClass}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <MapPin size={15} />
            </div>
            <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
              Localizare
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditing}
            isSaving={isSaving}
            onStartEdit={() => onStartEdit("localizare")}
            onCancel={onCancelEdit}
            onSave={() => onSaveSection("localizare")}
          />
        </div>

        <div className="p-5 space-y-4">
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
            {!viewState.propertyCity || detectedCity === "București" ? (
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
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

            <LocationPublishModeBox
              value={viewState.locationPublishMode}
              isEditing={isEditing}
              disabled={isSaving}
              validationIssues={fieldIssues?.locationPublishMode}
              onChange={(next) => setField("locationPublishMode", next)}
            />
          </div>

          <SectionDashedDivider />

          <OsmLocationMapPicker
            lat={lat}
            lng={lng}
            approxLat={approxLat}
            approxLng={approxLng}
            approxRadius={approxRadius}
            publishMode={viewState.locationPublishMode}
            propertySeed={propertySeed}
            readOnly={!isEditing}
            addressContext={{
              city: viewState.propertyCity,
              sector: viewState.sector,
              strada: viewState.strada,
              numar: viewState.numar,
              bloc: viewState.bloc,
              scara: viewState.scara,
              zona: viewState.zoneList[0] || viewState.zona,
            }}
            onPinResolved={onLocationPinResolved}
            onApplyH3Data={onApplyH3Data}
            onApproxAreaChange={onApproxAreaChange}
            onClearPin={onClearLocationPin}
          />
        </div>
      </section>
    );
  }
);
DetailLocalizareSection.displayName = "DetailLocalizareSection";
