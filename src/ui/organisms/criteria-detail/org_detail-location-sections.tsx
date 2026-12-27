import React from "react";
import { Building2, Compass, MapPin } from "lucide-react";
import type { CityGeoProfile } from "../../../data/geoRegions";
import {
  LIFT_OPTIONS,
  RAMPE_DIZABILITATI_OPTIONS,
  BLOC_SPATII_OPTIONS,
  BLOC_DOTARI_OPTIONS,
  BLOC_SERVICII_OPTIONS,
  type PropertyCriteriaFormState,
} from "../../../core/crm/cfg_property-criteria";
import type { CriteriaSectionKey } from "../../../utils/criteriaValueParsers";
import {
  SectionActionButtons,
  ReadOnlyTagsField,
} from "../../molecules/common/mol_detail-section-controls";
import { InlineDetailField } from "../../../components/InlineDetailField";
import { TagMultiSelect } from "../../../components/TagMultiSelect";
import { DetailTransportSection } from "./org_detail-transport-section";

const splitCsvValues = (raw: string): string[] =>
  String(raw || "")
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

export interface DetailLocationSectionsProps {
  activeState: PropertyCriteriaFormState;
  draft: PropertyCriteriaFormState;
  imobilTitle: string;
  blocTitle: string;
  imprejurimiTitle: string;
  transportTitle: string;
  editingSection: CriteriaSectionKey | null;
  savingSection: CriteriaSectionKey | null;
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

export const DetailLocationSections: React.FC<DetailLocationSectionsProps> = React.memo(
  ({
    activeState,
    draft,
    imobilTitle,
    blocTitle,
    imprejurimiTitle,
    transportTitle,
    editingSection,
    savingSection,
    cityProfile,
    cardShellClass,
    cardHeaderClass,
    iconBoxClass,
    onStartEdit,
    onCancelEdit,
    onSaveSection,
    setField,
  }) => {
    const isEditingBloc = editingSection === "bloc";
    const isEditingImprejurimi = editingSection === "imprejurimi";
    const isEditingTransport = editingSection === "transport";

    const renderImprejurimiField = (
      label: string,
      fieldKey:
        | "imprejurimiEducatie"
        | "imprejurimiComert"
        | "imprejurimiBenzinarii"
        | "imprejurimiSanatate"
        | "imprejurimiRelaxare"
        | "imprejurimiDivertisment"
        | "imprejurimiObiective",
      profileKey: keyof NonNullable<CityGeoProfile>["imprejurimi"]
    ) =>
      isEditingImprejurimi ? (
        <TagMultiSelect
          label={label}
          options={cityProfile?.imprejurimi[profileKey] || []}
          selected={splitCsvValues(draft[fieldKey])}
          onChange={(next) => setField(fieldKey, next.join(", "))}
          placeholder={
            cityProfile ? `Caută ${label.toLowerCase()}...` : "Selectează orașul mai întâi"
          }
          disabled={savingSection === "imprejurimi" || !cityProfile}
          allowCustom
        />
      ) : (
        <InlineDetailField label={label} isEditing={false} value={activeState[fieldKey] || "-"} />
      );

    return (
      <>
        <section id="sec-bloc" className={cardShellClass}>
          <div className={cardHeaderClass}>
            <div className="flex items-center gap-3 min-w-0">
              <div className={iconBoxClass}>
                <Building2 size={15} />
              </div>
              <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                {blocTitle}
              </h2>
            </div>
            <SectionActionButtons
              isEditing={isEditingBloc}
              isSaving={savingSection === "bloc"}
              onStartEdit={() => onStartEdit("bloc")}
              onCancel={onCancelEdit}
              onSave={() => onSaveSection("bloc")}
            />
          </div>
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InlineDetailField
                label="Lift"
                isEditing={isEditingBloc}
                value={activeState.lift || "-"}
                editValue={draft.lift}
                options={LIFT_OPTIONS}
                emptyOptionLabel="Selectează..."
                onChange={(v) => setField("lift", v)}
              />
              <InlineDetailField
                label="Rampe persoane dizabilități"
                isEditing={isEditingBloc}
                value={activeState.rampeDizabilitati || "-"}
                editValue={draft.rampeDizabilitati}
                options={RAMPE_DIZABILITATI_OPTIONS}
                emptyOptionLabel="Selectează..."
                onChange={(v) => setField("rampeDizabilitati", v)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InlineDetailField
                label="Acces"
                type="text"
                isEditing={isEditingBloc}
                value={activeState.blocAcces || "-"}
                editValue={draft.blocAcces}
                placeholder="ex. Tag magnetic, interfon"
                onChange={(v) => setField("blocAcces", v)}
              />
              {isEditingBloc ? (
                <TagMultiSelect
                  label="Spații"
                  options={BLOC_SPATII_OPTIONS}
                  selected={draft.blocSpatiiList}
                  onChange={(next) => setField("blocSpatiiList", next)}
                  placeholder="Caută spații..."
                  disabled={savingSection === "bloc"}
                  allowCustom
                />
              ) : (
                <ReadOnlyTagsField label="Spații" items={activeState.blocSpatiiList} />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {isEditingBloc ? (
                <TagMultiSelect
                  label="Dotări"
                  options={BLOC_DOTARI_OPTIONS}
                  selected={draft.blocDotariList}
                  onChange={(next) => setField("blocDotariList", next)}
                  placeholder="Caută dotări..."
                  disabled={savingSection === "bloc"}
                  allowCustom
                />
              ) : (
                <ReadOnlyTagsField label="Dotări" items={activeState.blocDotariList} />
              )}

              {isEditingBloc ? (
                <TagMultiSelect
                  label="Servicii"
                  options={BLOC_SERVICII_OPTIONS}
                  selected={draft.blocServiciiList}
                  onChange={(next) => setField("blocServiciiList", next)}
                  placeholder="Caută servicii..."
                  disabled={savingSection === "bloc"}
                  allowCustom
                />
              ) : (
                <ReadOnlyTagsField label="Servicii" items={activeState.blocServiciiList} />
              )}
            </div>
          </div>
        </section>

        <section id="sec-imprejurimi" className={cardShellClass}>
          <div className={cardHeaderClass}>
            <div className="flex items-center gap-3 min-w-0">
              <div className={iconBoxClass}>
                <Compass size={15} />
              </div>
              <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                {imprejurimiTitle}
              </h2>
            </div>
            <SectionActionButtons
              isEditing={isEditingImprejurimi}
              isSaving={savingSection === "imprejurimi"}
              onStartEdit={() => onStartEdit("imprejurimi")}
              onCancel={onCancelEdit}
              onSave={() => onSaveSection("imprejurimi")}
            />
          </div>
          <div className="p-5 space-y-4">
            {isEditingImprejurimi && !cityProfile && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[13px] sm:text-xs text-amber-800">
                <MapPin size={14} className="shrink-0 text-amber-600" />
                <span>
                  Selectează mai întâi <strong>Orașul</strong> în {imobilTitle} pentru a încărca
                  datele specifice orașului.
                </span>
              </div>
            )}
            {cityProfile && (
              <div className="flex items-center gap-1.5 text-[13px] sm:text-[11px] text-gray-500">
                <MapPin size={12} className="text-brand-gold shrink-0" />
                <span>
                  Date specifice pentru{" "}
                  <strong className="text-brand-navy">{cityProfile.city}</strong>
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {renderImprejurimiField("Educație", "imprejurimiEducatie", "educatie")}
              {renderImprejurimiField("Comerț", "imprejurimiComert", "comert")}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {renderImprejurimiField("Benzinării", "imprejurimiBenzinarii", "benzinarii")}
              {renderImprejurimiField("Sănătate", "imprejurimiSanatate", "sanatate")}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {renderImprejurimiField("Relaxare", "imprejurimiRelaxare", "relaxare")}
              {renderImprejurimiField("Divertisment", "imprejurimiDivertisment", "divertisment")}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {renderImprejurimiField("Obiective", "imprejurimiObiective", "obiective")}
            </div>
          </div>
        </section>

        <DetailTransportSection
          activeState={activeState}
          draft={draft}
          imobilTitle={imobilTitle}
          transportTitle={transportTitle}
          isEditing={isEditingTransport}
          isSaving={savingSection === "transport"}
          cityProfile={cityProfile}
          cardShellClass={cardShellClass}
          cardHeaderClass={cardHeaderClass}
          iconBoxClass={iconBoxClass}
          onStartEdit={onStartEdit}
          onCancelEdit={onCancelEdit}
          onSaveSection={onSaveSection}
          setField={setField}
        />
      </>
    );
  }
);
DetailLocationSections.displayName = "DetailLocationSections";
