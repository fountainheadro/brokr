import React from "react";
import { Bus, MapPin } from "lucide-react";
import type { CityGeoProfile } from "../../../data/geoRegions";
import type { PropertyCriteriaFormState } from "../../../core/crm/cfg_property-criteria";
import type { CriteriaSectionKey } from "../../../utils/criteriaValueParsers";
import {
  SectionActionButtons,
  ReadOnlyTagsField,
} from "../../molecules/common/mol_detail-section-controls";
import { TagMultiSelect } from "../../../components/TagMultiSelect";

export interface DetailTransportSectionProps {
  activeState: PropertyCriteriaFormState;
  draft: PropertyCriteriaFormState;
  imobilTitle: string;
  transportTitle: string;
  isEditing: boolean;
  isSaving: boolean;
  cityProfile: CityGeoProfile | null;
  cardShellClass: string;
  cardHeaderClass: string;
  iconBoxClass: string;
  onStartEdit: (section: CriteriaSectionKey) => void;
  onCancelEdit: () => void;
  onSaveSection: (section: CriteriaSectionKey) => void;
  setField: <K extends keyof PropertyCriteriaFormState>(
    key: K,
    value: PropertyCriteriaFormState[K]
  ) => void;
}

export const DetailTransportSection: React.FC<DetailTransportSectionProps> = React.memo(
  ({
    activeState,
    draft,
    imobilTitle,
    transportTitle,
    isEditing,
    isSaving,
    cityProfile,
    cardShellClass,
    cardHeaderClass,
    iconBoxClass,
    onStartEdit,
    onCancelEdit,
    onSaveSection,
    setField,
  }) => (
    <section id="sec-transport" className={cardShellClass}>
      <div className={cardHeaderClass}>
        <div className="flex items-center gap-3 min-w-0">
          <div className={iconBoxClass}>
            <Bus size={15} />
          </div>
          <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
            {transportTitle}
          </h2>
        </div>
        <SectionActionButtons
          isEditing={isEditing}
          isSaving={isSaving}
          onStartEdit={() => onStartEdit("transport")}
          onCancel={onCancelEdit}
          onSave={() => onSaveSection("transport")}
        />
      </div>
      <div className="p-5 space-y-4">
        {isEditing && !cityProfile && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[13px] sm:text-xs text-amber-800">
            <MapPin size={14} className="shrink-0 text-amber-600" />
            <span>
              Selectează mai întâi <strong>Orașul</strong> în {imobilTitle} pentru a încărca
              liniile de transport specifice.
            </span>
          </div>
        )}
        {cityProfile && (
          <div className="flex items-center gap-1.5 text-[13px] sm:text-[11px] text-gray-500">
            <MapPin size={12} className="text-brand-gold shrink-0" />
            <span>
              Transport public pentru{" "}
              <strong className="text-brand-navy">{cityProfile.city}</strong>
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {isEditing ? (
            <TagMultiSelect
              label="Tramvaie"
              options={cityProfile?.transport.tramvaie || []}
              selected={draft.transportTramvaie}
              onChange={(next) => setField("transportTramvaie", next)}
              placeholder={
                !cityProfile
                  ? "Selectează orașul mai întâi"
                  : cityProfile.transport.tramvaie.length === 0
                    ? `Indisponibil în ${cityProfile.city}`
                    : "Caută tramvaie..."
              }
              disabled={isSaving || !cityProfile || cityProfile.transport.tramvaie.length === 0}
              allowCustom={Boolean(cityProfile && cityProfile.transport.tramvaie.length > 0)}
            />
          ) : (
            <ReadOnlyTagsField label="Tramvaie" items={activeState.transportTramvaie} />
          )}

          {isEditing ? (
            <TagMultiSelect
              label="Autobuze"
              options={cityProfile?.transport.autobuze || []}
              selected={draft.transportAutobuze}
              onChange={(next) => setField("transportAutobuze", next)}
              placeholder={
                !cityProfile ? "Selectează orașul mai întâi" : "Caută autobuze..."
              }
              disabled={isSaving || !cityProfile}
              allowCustom={Boolean(cityProfile)}
            />
          ) : (
            <ReadOnlyTagsField label="Autobuze" items={activeState.transportAutobuze} />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {isEditing ? (
            <TagMultiSelect
              label="Troleibuze"
              options={cityProfile?.transport.troleibuze || []}
              selected={draft.transportTroleibuze}
              onChange={(next) => setField("transportTroleibuze", next)}
              placeholder={
                !cityProfile
                  ? "Selectează orașul mai întâi"
                  : cityProfile.transport.troleibuze.length === 0
                    ? `Indisponibil în ${cityProfile.city}`
                    : "Caută troleibuze..."
              }
              disabled={isSaving || !cityProfile || cityProfile.transport.troleibuze.length === 0}
              allowCustom={Boolean(cityProfile && cityProfile.transport.troleibuze.length > 0)}
            />
          ) : (
            <ReadOnlyTagsField label="Troleibuze" items={activeState.transportTroleibuze} />
          )}

          {isEditing ? (
            <TagMultiSelect
              label="Metrou"
              options={cityProfile?.transport.metrou || []}
              selected={draft.transportMetrou}
              onChange={(next) => setField("transportMetrou", next)}
              placeholder={
                !cityProfile
                  ? "Selectează orașul mai întâi"
                  : cityProfile.transport.metrou.length === 0
                    ? `Indisponibil în ${cityProfile.city}`
                    : "Caută metrou..."
              }
              disabled={isSaving || !cityProfile || cityProfile.transport.metrou.length === 0}
              allowCustom={Boolean(cityProfile && cityProfile.transport.metrou.length > 0)}
            />
          ) : (
            <ReadOnlyTagsField label="Metrou" items={activeState.transportMetrou} />
          )}
        </div>
      </div>
    </section>
  )
);
DetailTransportSection.displayName = "DetailTransportSection";
