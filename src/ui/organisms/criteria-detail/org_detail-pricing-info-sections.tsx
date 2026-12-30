import React from "react";
import { Banknote, FileText } from "lucide-react";
import {
  MODALITATE_ACHIZITIE_OPTIONS,
  TVA_OPTIONS,
  type PropertyCriteriaFormState,
} from "../../../core/crm/cfg_property-criteria";
import type { CriteriaSectionKey } from "../../../utils/criteriaValueParsers";
import { SectionActionButtons } from "../../molecules/common/mol_detail-section-controls";
import { InlineDetailField } from "../../../components/InlineDetailField";
import { CHIRIAS_DORIT_DURATA_OPTIONS } from "../../../components/DomainExtraSections";
import { AutoResizeTextarea } from "../../../components/AutoResizeTextarea";
import type { PortalFieldIssuesMap } from "../../../core/portals/cfg_portal-field-targets";
import {
  formatAvailabilityDisplayDate,
  getTodayLocalIsoDate,
  parseAvailabilityIsoDate,
} from "../../../utils/availabilityDateUtils";

export interface DetailPretConditiiSectionProps {
  activeState: PropertyCriteriaFormState;
  draft: PropertyCriteriaFormState;
  isEditing: boolean;
  isSaving: boolean;
  isInchirieri: boolean;
  isOwnerVariant: boolean;
  isLeadOrCerere?: boolean;
  hideComision?: boolean;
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
}

export const DetailPretConditiiSection: React.FC<DetailPretConditiiSectionProps> = React.memo(
  ({
    activeState,
    draft,
    isEditing,
    isSaving,
    isInchirieri,
    isOwnerVariant,
    isLeadOrCerere = false,
    hideComision = false,
    cardShellClass,
    cardHeaderClass,
    iconBoxClass,
    fieldIssues,
    onStartEdit,
    onCancelEdit,
    onSaveSection,
    setField,
  }) => (
    <section id="sec-pret-conditii" className={cardShellClass}>
      <div className={cardHeaderClass}>
        <div className="flex items-center gap-3 min-w-0">
          <div className={iconBoxClass}>
            <Banknote size={15} />
          </div>
          <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
            Preț și condiții
          </h2>
        </div>
        <SectionActionButtons
          isEditing={isEditing}
          isSaving={isSaving}
          onStartEdit={() => onStartEdit("pretConditii")}
          onCancel={onCancelEdit}
          onSave={() => onSaveSection("pretConditii")}
        />
      </div>
      <div className="p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InlineDetailField
            label={isLeadOrCerere ? "Preț maxim" : "Preț"}
            fieldId="prop-field-price"
            validationIssues={fieldIssues?.price}
            type="text"
            isEditing={isEditing}
            value={activeState.pret || "-"}
            editValue={draft.pret}
            placeholder={isInchirieri ? "ex. 600 € / lună" : "ex. 120.000 €"}
            onChange={(v) => setField("pret", v)}
          />
          <InlineDetailField
            label="Disponibilitate"
            type="date"
            min={getTodayLocalIsoDate()}
            isEditing={isEditing}
            value={formatAvailabilityDisplayDate(activeState.disponibilitate) || "-"}
            editValue={parseAvailabilityIsoDate(draft.disponibilitate)}
            onChange={(v) => setField("disponibilitate", v)}
          />
        </div>

        {isInchirieri ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InlineDetailField
                label="Avans"
                type="text"
                isEditing={isEditing}
                value={activeState.avans || "-"}
                editValue={draft.avans}
                placeholder="ex. 1 lună"
                onChange={(v) => setField("avans", v)}
              />
              <InlineDetailField
                label="Garanție"
                type="text"
                isEditing={isEditing}
                value={activeState.garantie || "-"}
                editValue={draft.garantie}
                placeholder="ex. 1 lună"
                onChange={(v) => setField("garantie", v)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InlineDetailField
                label="Durată minimă contract"
                options={[...CHIRIAS_DORIT_DURATA_OPTIONS]}
                emptyOptionLabel="Selectează..."
                isEditing={isEditing}
                value={activeState.chiriasDoritDurataMinima || "-"}
                editValue={draft.chiriasDoritDurataMinima}
                onChange={(v) => setField("chiriasDoritDurataMinima", v)}
              />
              {!hideComision && (
                <InlineDetailField
                  label="Comision"
                  type="text"
                  isEditing={isEditing}
                  value={activeState.comision || "-"}
                  editValue={draft.comision}
                  placeholder="ex. 50% + TVA"
                  onChange={(v) => setField("comision", v)}
                />
              )}
            </div>
          </>
        ) : isOwnerVariant ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="TVA"
              options={[...TVA_OPTIONS]}
              emptyOptionLabel="Selectează..."
              isEditing={isEditing}
              value={activeState.tva || "-"}
              editValue={draft.tva}
              onChange={(v) => setField("tva", v)}
            />
            {!hideComision && (
              <InlineDetailField
                label="Comision"
                type="text"
                isEditing={isEditing}
                value={activeState.comision || "-"}
                editValue={draft.comision}
                placeholder="ex. 2% + TVA"
                onChange={(v) => setField("comision", v)}
              />
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InlineDetailField
                label="TVA"
                options={[...TVA_OPTIONS]}
                emptyOptionLabel="Selectează..."
                isEditing={isEditing}
                value={activeState.tva || "-"}
                editValue={draft.tva}
                onChange={(v) => setField("tva", v)}
              />
              <InlineDetailField
                label="Modalitate achiziție"
                isEditing={isEditing}
                value={activeState.modalitateAchizitie || "-"}
                editValue={draft.modalitateAchizitie}
                options={MODALITATE_ACHIZITIE_OPTIONS}
                emptyOptionLabel="Selectează..."
                onChange={(v) => setField("modalitateAchizitie", v)}
              />
            </div>
            {!hideComision && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <InlineDetailField
                  label="Comision"
                  type="text"
                  isEditing={isEditing}
                  value={activeState.comision || "-"}
                  editValue={draft.comision}
                  placeholder="ex. 2% + TVA"
                  onChange={(v) => setField("comision", v)}
                />
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
);

export interface DetailAlteInformatiiSectionProps {
  title?: string;
  activeNotes: string;
  draftNotes: string;
  isEditing: boolean;
  isSaving: boolean;
  cardShellClass: string;
  cardHeaderClass: string;
  iconBoxClass: string;
  labelStyle: string;
  onStartEdit: (section: CriteriaSectionKey) => void;
  onCancelEdit: () => void;
  onSaveSection: (section: CriteriaSectionKey) => void;
  onChangeNotes: (next: string) => void;
}

export const DetailAlteInformatiiSection: React.FC<DetailAlteInformatiiSectionProps> = React.memo(
  ({
    title = "Alte informații",
    activeNotes,
    draftNotes,
    isEditing,
    isSaving,
    cardShellClass,
    cardHeaderClass,
    iconBoxClass,
    labelStyle,
    onStartEdit,
    onCancelEdit,
    onSaveSection,
    onChangeNotes,
  }) => (
    <section id="sec-alte-informatii" className={cardShellClass}>
      <div className={cardHeaderClass}>
        <div className="flex items-center gap-3 min-w-0">
          <div className={iconBoxClass}>
            <FileText size={15} />
          </div>
          <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
            {title}
          </h2>
        </div>
        <SectionActionButtons
          isEditing={isEditing}
          isSaving={isSaving}
          onStartEdit={() => onStartEdit("alteInformatii")}
          onCancel={onCancelEdit}
          onSave={() => onSaveSection("alteInformatii")}
        />
      </div>
      <div className="p-5 flex-1">
        <label className={labelStyle}>Note și observații</label>
        {isEditing ? (
          <AutoResizeTextarea
            sizeVariant="md"
            value={draftNotes}
            onChange={(e) => onChangeNotes(e.target.value)}
            disabled={isSaving}
            placeholder="Note și observații suplimentare..."
          />
        ) : (
          <div className="min-h-[48px] sm:min-h-9 py-[7px] border border-transparent text-[14px] sm:text-[12px] leading-[20px] font-normal text-gray-900 whitespace-pre-wrap break-words">
            {activeNotes.trim() ? activeNotes : <span className="text-gray-400">-</span>}
          </div>
        )}
      </div>
    </section>
  )
);
