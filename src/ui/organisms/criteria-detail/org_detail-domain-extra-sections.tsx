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
import { ProfilLocatorDetailFields } from "../../molecules/common/mol_profil-locator-fields";
import type { SelectedGeneratedContractItem } from "../../molecules/common/mol_generated-contracts-picker";

export interface DetailDomainExtraSectionsProps {
  agentSection: React.ReactNode;
  persoanaSection: React.ReactNode;
  activeState: PropertyCriteriaFormState;
  draft: PropertyCriteriaFormState;
  properties: Lead[];
  editingSection: CriteriaSectionKey | null;
  savingSection: CriteriaSectionKey | null;
  isOwnerVariant: boolean;
  isLeadOrCerere: boolean;
  isInchirieriLeadLayout?: boolean;
  isInchirieriCerereLayout?: boolean;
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
  onContractClick?: (item: SelectedGeneratedContractItem) => void;
}

export const DetailDomainExtraSections: React.FC<DetailDomainExtraSectionsProps> = React.memo(
  ({
    agentSection,
    persoanaSection,
    activeState,
    draft,
    properties,
    editingSection,
    savingSection,
    isOwnerVariant,
    isLeadOrCerere,
    isInchirieriLeadLayout = false,
    isInchirieriCerereLayout = false,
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
    onContractClick,
  }) => {
    const isEditingIntermediere = editingSection === "intermediere";
    const isEditingProfilLocator = editingSection === "profilLocator";
    const isEditingSituatieActe = editingSection === "situatieActe";
    const isEditingChiriasDorit = editingSection === "chiriasDorit";
    const isEditingCumparatorDorit = editingSection === "cumparatorDorit";
    const isEditingInteresati = editingSection === "interesati";

    const cumparatorDoritSection = (
      <section id="sec-cumparator-dorit" className={`${cardShellClass} h-full flex flex-col`}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <UserCheck size={15} />
            </div>
            <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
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

    const isInchirieriLocatorLead = isInchirieriLeadLayout && isInchirieri && isOwnerVariant;
    const isInchirieriLocatorCerere = isInchirieriCerereLayout && isInchirieri && isOwnerVariant;
    const isInternalProperty = !isLeadOrCerere && isOwnerVariant;
    const useProfilLocatorInRow2 =
      isInchirieriLocatorLead || isInchirieriLocatorCerere || isInternalProperty;
    const useClientChiriasProfile = isLeadOrCerere && !isInchirieriLocatorLead;
    const ownerProfileTitle = isVanzari ? "Profil proprietar" : "Profil locator";
    const ownerProfileNotesLabel = isVanzari
      ? "Observații profil proprietar"
      : "Observații profil locator";
    const ownerProfileNotesPlaceholder = isVanzari
      ? "Observații privind profilul proprietarului..."
      : "Observații privind profilul locatorului...";

    const chiriasDoritSection = (
      <section
        id="sec-chirias-dorit"
        className={isInchirieriLocatorLead ? cardShellClass : `${cardShellClass} h-full flex flex-col`}
      >
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <UserCheck size={15} />
            </div>
            <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
              {isInchirieriLocatorLead ? "Interesat de (profil chiriaș)" : "Profil chiriaș"}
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
            profilLabel={useClientChiriasProfile ? "Categorie" : "Categorii dorite"}
            hideCategoriiEvitat={useClientChiriasProfile}
            fumatoriOptionsOverride={
              useClientChiriasProfile ? CHIRIAS_CLIENT_FUMATORI_OPTIONS : undefined
            }
            onChange={(key, value) =>
              setField(key, value as PropertyCriteriaFormState[typeof key])
            }
          />
        </div>
      </section>
    );

    const profilLocatorSection = (
      <section id="sec-profil-locator" className={`${cardShellClass} h-full flex flex-col`}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <UserCheck size={15} />
            </div>
            <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
              {ownerProfileTitle}
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditingProfilLocator}
            isSaving={savingSection === "profilLocator"}
            onStartEdit={() => onStartEdit("profilLocator")}
            onCancel={onCancelEdit}
            onSave={() => onSaveSection("profilLocator")}
          />
        </div>
        <div className="p-5 flex-1">
          <ProfilLocatorDetailFields
            values={activeState}
            draft={draft}
            isEditing={isEditingProfilLocator}
            disabled={savingSection === "profilLocator"}
            notesLabel={ownerProfileNotesLabel}
            notesPlaceholder={ownerProfileNotesPlaceholder}
            onChange={(key, value) =>
              setField(key, value as PropertyCriteriaFormState[typeof key])
            }
          />
        </div>
      </section>
    );

    const intermediereSection = (
      <section id="sec-intermediere" className={`${cardShellClass} h-full flex flex-col`}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <Briefcase size={15} />
            </div>
            <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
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
        <div className="p-5 flex-1">
          <IntermediereDetailFields
            values={activeState}
            draft={draft}
            isEditing={isEditingIntermediere}
            disabled={savingSection === "intermediere"}
            onChange={(key, value) =>
              setField(key, value as PropertyCriteriaFormState[typeof key])
            }
            onContractClick={onContractClick}
          />
        </div>
      </section>
    );

    return (
      <>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
          {agentSection}
          {intermediereSection}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
          {persoanaSection}
          {useProfilLocatorInRow2
            ? profilLocatorSection
            : isInchirieri
              ? chiriasDoritSection
              : cumparatorDoritSection}
        </div>

        {isInchirieriLocatorLead && chiriasDoritSection}

        {!isOwnerVariant && isLeadOrCerere && !isInchirieriCerereLayout && (
          <DetailInteresatDeSection
            activeItems={activeState.interesatDeProperties}
            draftItems={draft.interesatDeProperties}
            properties={properties}
            transactionType={isInchirieri ? "Închiriere" : "Vânzare"}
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
        )}

        {isVanzari && isOwnerVariant && isLeadOrCerere && (
          <section id="sec-situatie-acte" className={cardShellClass}>
            <div className={cardHeaderClass}>
              <div className="flex items-center gap-3 min-w-0">
                <div className={iconBoxClass}>
                  <FileCheck2 size={15} />
                </div>
                <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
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
      </>
    );
  }
);
DetailDomainExtraSections.displayName = "DetailDomainExtraSections";
