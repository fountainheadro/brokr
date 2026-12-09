import React from "react";
import { UserCheck, Briefcase, FileCheck2 } from "lucide-react";
import type { Lead } from "../../../services/leadsService";
import type { PropertyCriteriaFormState } from "../../../core/crm/cfg_property-criteria";
import type { CriteriaSectionKey } from "../../../utils/criteriaValueParsers";
import { SectionActionButtons } from "../../molecules/common/mol_detail-section-controls";
import {
  CHIRIAS_CLIENT_FUMATORI_OPTIONS,
  IntermediereDetailFields,
  ChiriasDoritDetailFields,
  CumparatorDoritDetailFields,
  SituatieActeDetailFields,
} from "../../../components/DomainExtraSections";
import { DetailInteresatDeSection } from "./org_detail-interesat-de-section";

export interface DetailDomainExtraSectionsProps {
  activeState: PropertyCriteriaFormState;
  draft: PropertyCriteriaFormState;
  properties: Lead[];
  editingSection: CriteriaSectionKey | null;
  savingSection: CriteriaSectionKey | null;
  isOwnerVariant: boolean;
  isLeadOrCerere: boolean;
  isVanzari: boolean;
  isInchirieri: boolean;
  cardShellClass: string;
  cardHeaderClass: string;
  iconBoxClass: string;
  labelStyle: string;
  pickerContainerStyle: string;
  onStartEdit: (section: CriteriaSectionKey) => void;
  onCancelEdit: () => void;
  onSaveSection: (section: CriteriaSectionKey) => void;
  setField: <K extends keyof PropertyCriteriaFormState>(
    key: K,
    value: PropertyCriteriaFormState[K]
  ) => void;
  onSelectProperty?: (property: Lead) => void;
}

export const DetailDomainExtraSections: React.FC<DetailDomainExtraSectionsProps> = React.memo(
  ({
    activeState,
    draft,
    properties,
    editingSection,
    savingSection,
    isOwnerVariant,
    isLeadOrCerere,
    isVanzari,
    isInchirieri,
    cardShellClass,
    cardHeaderClass,
    iconBoxClass,
    labelStyle,
    pickerContainerStyle,
    onStartEdit,
    onCancelEdit,
    onSaveSection,
    setField,
    onSelectProperty,
  }) => {
    const isEditingIntermediere = editingSection === "intermediere";
    const isEditingSituatieActe = editingSection === "situatieActe";
    const isEditingChiriasDorit = editingSection === "chiriasDorit";
    const isEditingCumparatorDorit = editingSection === "cumparatorDorit";
    const isEditingInteresati = editingSection === "interesati";

    const cumparatorDoritSection = (
      <section
        id="sec-cumparator-dorit"
        className={`${cardShellClass} ${isLeadOrCerere ? "h-full flex flex-col" : ""}`}
      >
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <UserCheck size={15} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-[#051D35] truncate">
              Profil cumpărător
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditingCumparatorDorit}
            isSaving={savingSection === "cumparatorDorit"}
            onStartEdit={() => onStartEdit("cumparatorDorit")}
            onCancel={onCancelEdit}
            onSave={() => onSaveSection("cumparatorDorit")}
          />
        </div>
        <div className="p-5 flex-1">
          <CumparatorDoritDetailFields
            values={activeState}
            draft={draft}
            isEditing={isEditingCumparatorDorit}
            disabled={savingSection === "cumparatorDorit"}
            onChange={(key, value) =>
              setField(key, value as PropertyCriteriaFormState[typeof key])
            }
          />
        </div>
      </section>
    );

    const chiriasDoritSection = (
      <section
        id="sec-chirias-dorit"
        className={`${cardShellClass} ${isLeadOrCerere ? "h-full flex flex-col" : ""}`}
      >
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <UserCheck size={15} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-[#051D35] truncate">
              Profil chiriaș
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditingChiriasDorit}
            isSaving={savingSection === "chiriasDorit"}
            onStartEdit={() => onStartEdit("chiriasDorit")}
            onCancel={onCancelEdit}
            onSave={() => onSaveSection("chiriasDorit")}
          />
        </div>
        <div className="p-5 flex-1">
          <ChiriasDoritDetailFields
            values={activeState}
            draft={draft}
            isEditing={isEditingChiriasDorit}
            disabled={savingSection === "chiriasDorit"}
            variant="owner"
            profilLabel={isLeadOrCerere ? "Categorie" : "Categorii dorite"}
            hideCategoriiEvitat={isLeadOrCerere}
            fumatoriOptionsOverride={isLeadOrCerere ? CHIRIAS_CLIENT_FUMATORI_OPTIONS : undefined}
            onChange={(key, value) =>
              setField(key, value as PropertyCriteriaFormState[typeof key])
            }
          />
        </div>
      </section>
    );

    return (
      <>
        {isVanzari && isLeadOrCerere && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
            {cumparatorDoritSection}
            <DetailInteresatDeSection
              activeItems={activeState.interesatDeProperties}
              draftItems={draft.interesatDeProperties}
              properties={properties}
              transactionType="Vânzare"
              isEditing={isEditingInteresati}
              isSaving={savingSection === "interesati"}
              cardShellClass={cardShellClass}
              cardHeaderClass={cardHeaderClass}
              iconBoxClass={iconBoxClass}
              labelStyle={labelStyle}
              pickerContainerStyle={pickerContainerStyle}
              onStartEdit={onStartEdit}
              onCancelEdit={onCancelEdit}
              onSaveSection={onSaveSection}
              setField={setField}
              onSelectProperty={onSelectProperty}
            />
          </div>
        )}

        {isVanzari && (
          <section id="sec-intermediere" className={cardShellClass}>
            <div className={cardHeaderClass}>
              <div className="flex items-center gap-3 min-w-0">
                <div className={iconBoxClass}>
                  <Briefcase size={15} />
                </div>
                <h2 className="font-title text-[12px] font-semibold text-[#051D35] truncate">
                  Intermediere
                </h2>
              </div>
              <SectionActionButtons
                isEditing={isEditingIntermediere}
                isSaving={savingSection === "intermediere"}
                onStartEdit={() => onStartEdit("intermediere")}
                onCancel={onCancelEdit}
                onSave={() => onSaveSection("intermediere")}
              />
            </div>
            <div className="p-5">
              <IntermediereDetailFields
                values={activeState}
                draft={draft}
                isEditing={isEditingIntermediere}
                disabled={savingSection === "intermediere"}
                onChange={(key, value) => setField(key, value)}
              />
            </div>
          </section>
        )}

        {isVanzari && isOwnerVariant && (
          <section id="sec-situatie-acte" className={cardShellClass}>
            <div className={cardHeaderClass}>
              <div className="flex items-center gap-3 min-w-0">
                <div className={iconBoxClass}>
                  <FileCheck2 size={15} />
                </div>
                <h2 className="font-title text-[12px] font-semibold text-[#051D35] truncate">
                  Situație acte
                </h2>
              </div>
              <SectionActionButtons
                isEditing={isEditingSituatieActe}
                isSaving={savingSection === "situatieActe"}
                onStartEdit={() => onStartEdit("situatieActe")}
                onCancel={onCancelEdit}
                onSave={() => onSaveSection("situatieActe")}
              />
            </div>
            <div className="p-5">
              <SituatieActeDetailFields
                values={activeState}
                draft={draft}
                isEditing={isEditingSituatieActe}
                disabled={savingSection === "situatieActe"}
                onChange={(key, value) => setField(key, value)}
              />
            </div>
          </section>
        )}

        {isInchirieri &&
          (isLeadOrCerere ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
              {chiriasDoritSection}
              <DetailInteresatDeSection
                activeItems={activeState.interesatDeProperties}
                draftItems={draft.interesatDeProperties}
                properties={properties}
                transactionType="Închiriere"
                isEditing={isEditingInteresati}
                isSaving={savingSection === "interesati"}
                cardShellClass={cardShellClass}
                cardHeaderClass={cardHeaderClass}
                iconBoxClass={iconBoxClass}
                labelStyle={labelStyle}
                pickerContainerStyle={pickerContainerStyle}
                onStartEdit={onStartEdit}
                onCancelEdit={onCancelEdit}
                onSaveSection={onSaveSection}
                setField={setField}
                onSelectProperty={onSelectProperty}
              />
            </div>
          ) : (
            chiriasDoritSection
          ))}

        {isVanzari && !isLeadOrCerere && isOwnerVariant && cumparatorDoritSection}
      </>
    );
  }
);
DetailDomainExtraSections.displayName = "DetailDomainExtraSections";
