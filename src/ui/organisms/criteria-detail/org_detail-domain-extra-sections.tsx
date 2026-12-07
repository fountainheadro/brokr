import React from "react";
import { UserCheck, Briefcase, FileCheck2 } from "lucide-react";
import type { PropertyCriteriaFormState } from "../../../core/crm/cfg_property-criteria";
import type { CriteriaSectionKey } from "../../../utils/criteriaValueParsers";
import { SectionActionButtons } from "../../molecules/common/mol_detail-section-controls";
import {
  IntermediereDetailFields,
  ChiriasDoritDetailFields,
  CumparatorDoritDetailFields,
  SituatieActeDetailFields,
} from "../../../components/DomainExtraSections";

export interface DetailDomainExtraSectionsProps {
  activeState: PropertyCriteriaFormState;
  draft: PropertyCriteriaFormState;
  editingSection: CriteriaSectionKey | null;
  savingSection: CriteriaSectionKey | null;
  isOwnerVariant: boolean;
  isVanzari: boolean;
  isInchirieri: boolean;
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

export const DetailDomainExtraSections: React.FC<DetailDomainExtraSectionsProps> = React.memo(
  ({
    activeState,
    draft,
    editingSection,
    savingSection,
    isOwnerVariant,
    isVanzari,
    isInchirieri,
    cardShellClass,
    cardHeaderClass,
    iconBoxClass,
    onStartEdit,
    onCancelEdit,
    onSaveSection,
    setField,
  }) => {
    const isEditingIntermediere = editingSection === "intermediere";
    const isEditingSituatieActe = editingSection === "situatieActe";
    const isEditingChiriasDorit = editingSection === "chiriasDorit";
    const isEditingCumparatorDorit = editingSection === "cumparatorDorit";

    return (
      <>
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

        {isInchirieri && (
          <section id="sec-chirias-dorit" className={cardShellClass}>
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
            <div className="p-5">
              <ChiriasDoritDetailFields
                values={activeState}
                draft={draft}
                isEditing={isEditingChiriasDorit}
                disabled={savingSection === "chiriasDorit"}
                variant={isOwnerVariant ? "owner" : "client"}
                onChange={(key, value) =>
                  setField(key, value as PropertyCriteriaFormState[typeof key])
                }
              />
            </div>
          </section>
        )}

        {isVanzari && isOwnerVariant && (
          <section id="sec-cumparator-dorit" className={cardShellClass}>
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
            <div className="p-5">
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
        )}
      </>
    );
  }
);
DetailDomainExtraSections.displayName = "DetailDomainExtraSections";
