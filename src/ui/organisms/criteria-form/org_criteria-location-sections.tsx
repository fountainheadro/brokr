import React from "react";
import { MapPin } from "lucide-react";
import type { CityGeoProfile } from "../../../data/geoRegions";
import {
  LIFT_OPTIONS,
  RAMPE_DIZABILITATI_OPTIONS,
  BLOC_SPATII_OPTIONS,
  BLOC_DOTARI_OPTIONS,
  BLOC_SERVICII_OPTIONS,
  getBuildingTypeFormLabels,
  type PropertyCriteriaFormState,
} from "../../../core/crm/cfg_property-criteria";
import { AccordionSection } from "../../molecules/common/mol_criteria-form-controls";
import { TagMultiSelect } from "../../../components/TagMultiSelect";

const FORM_FIELD_LABEL_CLASS =
  "block text-[12px] sm:text-[11px] leading-4 font-semibold text-gray-700 mb-1 select-none";

const splitCsvValues = (raw: string): string[] =>
  String(raw || "")
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

export interface CriteriaLocationSectionsProps {
  state: PropertyCriteriaFormState;
  disabled: boolean;
  isPropertyMode: boolean;
  propertyAccordionTitle: string;
  cityProfile: CityGeoProfile | null;
  inputClass: string;
  selectClass: string;
  isSectionOpen: (key: string) => boolean;
  toggleSection: (key: string) => void;
  setField: <K extends keyof PropertyCriteriaFormState>(
    key: K,
    value: PropertyCriteriaFormState[K]
  ) => void;
  onBlocListChange: (
    listKey: "blocSpatiiList" | "blocDotariList" | "blocServiciiList",
    strKey: "blocSpatii" | "blocDotari" | "blocServicii",
    next: string[]
  ) => void;
}

export const CriteriaLocationSections: React.FC<CriteriaLocationSectionsProps> = React.memo(
  ({
    state,
    disabled,
    isPropertyMode,
    propertyAccordionTitle,
    cityProfile,
    inputClass,
    selectClass,
    isSectionOpen,
    toggleSection,
    setField,
    onBlocListChange,
  }) => {
    const buildingLabels = getBuildingTypeFormLabels(state.buildingType);

    return (
    <>
      <AccordionSection
        title={buildingLabels.structureSectionTitle}
        isOpen={isSectionOpen("bloc")}
        onToggle={() => toggleSection("bloc")}
      >
        {!isPropertyMode && (
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                Anul construcției minim
              </label>
              <input
                type="number"
                min={1900}
                max={2035}
                value={state.anConstructieMin}
                onChange={(e) => setField("anConstructieMin", e.target.value)}
                placeholder="ex. 2005"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                Anul construcției maxim
              </label>
              <input
                type="number"
                min={1900}
                max={2035}
                value={state.anConstructieMax}
                onChange={(e) => setField("anConstructieMax", e.target.value)}
                placeholder="ex. 2025"
                className={inputClass}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">Lift</label>
            <select
              value={state.lift}
              onChange={(e) => setField("lift", e.target.value)}
              className={selectClass}
            >
              <option value="">Selectează...</option>
              {LIFT_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Rampe persoane dizabilități
            </label>
            <select
              value={state.rampeDizabilitati}
              onChange={(e) => setField("rampeDizabilitati", e.target.value)}
              className={selectClass}
            >
              <option value="">Selectează...</option>
              {RAMPE_DIZABILITATI_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[12px] sm:text-[11px] font-semibold text-gray-700 mb-1">Acces</label>
            <input
              type="text"
              value={state.blocAcces}
              onChange={(e) => setField("blocAcces", e.target.value)}
              placeholder={buildingLabels.accessPlaceholder}
              className={inputClass}
            />
          </div>

          <TagMultiSelect
            label="Spații"
            options={BLOC_SPATII_OPTIONS}
            selected={state.blocSpatiiList}
            onChange={(next) => onBlocListChange("blocSpatiiList", "blocSpatii", next)}
            placeholder="Caută spații..."
            allowCustom
            disabled={disabled}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>

        <div className="grid grid-cols-1 gap-3">
          <TagMultiSelect
            label="Dotări"
            options={BLOC_DOTARI_OPTIONS}
            selected={state.blocDotariList}
            onChange={(next) => onBlocListChange("blocDotariList", "blocDotari", next)}
            placeholder="Caută dotări..."
            allowCustom
            disabled={disabled}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <TagMultiSelect
            label="Servicii"
            options={BLOC_SERVICII_OPTIONS}
            selected={state.blocServiciiList}
            onChange={(next) => onBlocListChange("blocServiciiList", "blocServicii", next)}
            placeholder="Caută servicii..."
            allowCustom
            disabled={disabled}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>
      </AccordionSection>

      <AccordionSection
        title="Cartier"
        isOpen={isSectionOpen("imprejurimi")}
        onToggle={() => toggleSection("imprejurimi")}
      >
        {!cityProfile ? (
          <div className="flex items-center gap-2 px-2.5 py-2 rounded-md bg-amber-50 border border-amber-200 text-[12px] sm:text-[11px] text-amber-800">
            <MapPin size={13} className="shrink-0 text-amber-600" />
            <span>
              Selectează mai întâi <strong>Orașul</strong> în {propertyAccordionTitle} pentru a
              încărca datele specifice orașului.
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-[12px] sm:text-[11px] text-gray-500">
            <MapPin size={12} className="text-brand-gold shrink-0" />
            <span>
              Date încărcate pentru <strong className="text-brand-navy">{cityProfile.city}</strong>
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3">
          <TagMultiSelect
            label="Educație"
            options={cityProfile?.imprejurimi.educatie || []}
            selected={splitCsvValues(state.imprejurimiEducatie)}
            onChange={(next) => setField("imprejurimiEducatie", next.join(", "))}
            placeholder={
              cityProfile ? "Caută educație..." : "Selectează orașul mai întâi"
            }
            allowCustom
            disabled={disabled || !cityProfile}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <TagMultiSelect
            label="Comerț"
            options={cityProfile?.imprejurimi.comert || []}
            selected={splitCsvValues(state.imprejurimiComert)}
            onChange={(next) => setField("imprejurimiComert", next.join(", "))}
            placeholder={
              cityProfile ? "Caută comerț..." : "Selectează orașul mai întâi"
            }
            allowCustom
            disabled={disabled || !cityProfile}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>

        <div className="grid grid-cols-1 gap-3">
          <TagMultiSelect
            label="Benzinării"
            options={cityProfile?.imprejurimi.benzinarii || []}
            selected={splitCsvValues(state.imprejurimiBenzinarii)}
            onChange={(next) => setField("imprejurimiBenzinarii", next.join(", "))}
            placeholder={
              cityProfile ? "Caută benzinării..." : "Selectează orașul mai întâi"
            }
            allowCustom
            disabled={disabled || !cityProfile}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <TagMultiSelect
            label="Sănătate"
            options={cityProfile?.imprejurimi.sanatate || []}
            selected={splitCsvValues(state.imprejurimiSanatate)}
            onChange={(next) => setField("imprejurimiSanatate", next.join(", "))}
            placeholder={
              cityProfile ? "Caută sănătate..." : "Selectează orașul mai întâi"
            }
            allowCustom
            disabled={disabled || !cityProfile}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>

        <div className="grid grid-cols-1 gap-3">
          <TagMultiSelect
            label="Relaxare"
            options={cityProfile?.imprejurimi.relaxare || []}
            selected={splitCsvValues(state.imprejurimiRelaxare)}
            onChange={(next) => setField("imprejurimiRelaxare", next.join(", "))}
            placeholder={
              cityProfile ? "Caută relaxare..." : "Selectează orașul mai întâi"
            }
            allowCustom
            disabled={disabled || !cityProfile}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <TagMultiSelect
            label="Divertisment"
            options={cityProfile?.imprejurimi.divertisment || []}
            selected={splitCsvValues(state.imprejurimiDivertisment)}
            onChange={(next) => setField("imprejurimiDivertisment", next.join(", "))}
            placeholder={
              cityProfile ? "Caută divertisment..." : "Selectează orașul mai întâi"
            }
            allowCustom
            disabled={disabled || !cityProfile}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>

        <TagMultiSelect
          label="Obiective"
          options={cityProfile?.imprejurimi.obiective || []}
          selected={splitCsvValues(state.imprejurimiObiective)}
          onChange={(next) => setField("imprejurimiObiective", next.join(", "))}
          placeholder={
            cityProfile ? "Caută obiective..." : "Selectează orașul mai întâi"
          }
          allowCustom
          disabled={disabled || !cityProfile}
          size="sm"
          labelClassName={FORM_FIELD_LABEL_CLASS}
        />
      </AccordionSection>

      <AccordionSection
        title="Transport"
        isOpen={isSectionOpen("transport")}
        onToggle={() => toggleSection("transport")}
      >
        {!cityProfile ? (
          <div className="flex items-center gap-2 px-2.5 py-2 rounded-md bg-amber-50 border border-amber-200 text-[12px] sm:text-[11px] text-amber-800">
            <MapPin size={13} className="shrink-0 text-amber-600" />
            <span>
              Selectează mai întâi <strong>Orașul</strong> în {propertyAccordionTitle} pentru a
              încărca liniile de transport specifice.
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-[12px] sm:text-[11px] text-gray-500">
            <MapPin size={12} className="text-brand-gold shrink-0" />
            <span>
              Transport public încărcat pentru{" "}
              <strong className="text-brand-navy">{cityProfile.city}</strong>
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3">
          <TagMultiSelect
            label="Tramvaie"
            options={cityProfile?.transport.tramvaie || []}
            selected={state.transportTramvaie}
            onChange={(next) => setField("transportTramvaie", next)}
            placeholder={
              !cityProfile
                ? "Selectează orașul mai întâi"
                : cityProfile.transport.tramvaie.length === 0
                  ? `Indisponibil în ${cityProfile.city}`
                  : "Caută tramvaie..."
            }
            allowCustom={Boolean(cityProfile && cityProfile.transport.tramvaie.length > 0)}
            disabled={disabled || !cityProfile || cityProfile.transport.tramvaie.length === 0}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <TagMultiSelect
            label="Autobuze"
            options={cityProfile?.transport.autobuze || []}
            selected={state.transportAutobuze}
            onChange={(next) => setField("transportAutobuze", next)}
            placeholder={
              !cityProfile ? "Selectează orașul mai întâi" : "Caută autobuze..."
            }
            allowCustom={Boolean(cityProfile)}
            disabled={disabled || !cityProfile}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>

        <div className="grid grid-cols-1 gap-3">
          <TagMultiSelect
            label="Troleibuze"
            options={cityProfile?.transport.troleibuze || []}
            selected={state.transportTroleibuze}
            onChange={(next) => setField("transportTroleibuze", next)}
            placeholder={
              !cityProfile
                ? "Selectează orașul mai întâi"
                : cityProfile.transport.troleibuze.length === 0
                  ? `Indisponibil în ${cityProfile.city}`
                  : "Caută troleibuze..."
            }
            allowCustom={Boolean(cityProfile && cityProfile.transport.troleibuze.length > 0)}
            disabled={disabled || !cityProfile || cityProfile.transport.troleibuze.length === 0}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <TagMultiSelect
            label="Metrou"
            options={cityProfile?.transport.metrou || []}
            selected={state.transportMetrou}
            onChange={(next) => setField("transportMetrou", next)}
            placeholder={
              !cityProfile
                ? "Selectează orașul mai întâi"
                : cityProfile.transport.metrou.length === 0
                  ? `Indisponibil în ${cityProfile.city}`
                  : "Caută metrou..."
            }
            allowCustom={Boolean(cityProfile && cityProfile.transport.metrou.length > 0)}
            disabled={disabled || !cityProfile || cityProfile.transport.metrou.length === 0}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>
      </AccordionSection>
    </>
    );
  }
);
