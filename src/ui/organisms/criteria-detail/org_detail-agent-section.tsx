import React from "react";
import { UserCheck } from "lucide-react";
import type { StaffMember } from "../../../services/staffService";
import type { PropertyCriteriaFormState } from "../../../core/crm/cfg_property-criteria";
import type { CriteriaSectionKey } from "../../../utils/criteriaValueParsers";
import { SectionActionButtons } from "../../molecules/common/mol_detail-section-controls";
import { StaffSingleSelectPicker } from "../../../components/EntityTagPickers";
import type { ResolvedLeadAgentInfo } from "./org_detail-people-sections";
import {
  useEntityNavigation,
  isMeaningfulPersonLabel,
} from "../../../core/crm/ctx_entity-navigation";

const renderAgentInfoRow = (label: string, content: React.ReactNode) => (
  <div className="min-w-0">
    <div className="text-[13px] sm:text-[12px] leading-4 font-semibold text-brand-navy mb-1 select-none">
      {label}
    </div>
    <div className="text-[13px] sm:text-[12px] leading-5 text-gray-800 font-normal break-words">{content}</div>
  </div>
);

export interface DetailAgentSectionProps {
  draft: PropertyCriteriaFormState;
  staffMembers: StaffMember[];
  agentTitle: string;
  isEditing: boolean;
  isSaving: boolean;
  resolvedLeadAgent: ResolvedLeadAgentInfo;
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
  onAgentClick?: (agent: StaffMember) => void;
}

export const DetailAgentSection: React.FC<DetailAgentSectionProps> = React.memo(
  ({
    draft,
    staffMembers,
    agentTitle,
    isEditing,
    isSaving,
    resolvedLeadAgent,
    cardShellClass,
    cardHeaderClass,
    iconBoxClass,
    labelStyle,
    pickerContainerStyle,
    onStartEdit,
    onCancelEdit,
    onSaveSection,
    setField,
    onAgentClick,
  }) => {
    const entityNav = useEntityNavigation();
    const canClickAgent = Boolean(
      (resolvedLeadAgent.member && onAgentClick) ||
        (entityNav.isAvailable &&
          (resolvedLeadAgent.idCode || isMeaningfulPersonLabel(resolvedLeadAgent.fullName)))
    );

    const handleOpenAgent = () => {
      if (resolvedLeadAgent.member && onAgentClick) {
        onAgentClick(resolvedLeadAgent.member);
        return;
      }
      if (!entityNav.isAvailable) return;
      entityNav.openStaff({
        member: resolvedLeadAgent.member,
        id: draft.selectedAgent?.id,
        code: resolvedLeadAgent.idCode || draft.selectedAgent?.code,
        name: resolvedLeadAgent.fullName || draft.selectedAgent?.name,
        phone: resolvedLeadAgent.phone,
        email: resolvedLeadAgent.email,
      });
    };

    return (
      <section id="sec-agent" className={`${cardShellClass} h-full flex flex-col`}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <UserCheck size={15} />
            </div>
            <h2 className="font-title text-[13px] sm:text-[12px] font-semibold text-brand-navy truncate">
              {agentTitle}
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditing}
            isSaving={isSaving}
            onStartEdit={() => onStartEdit("agent")}
            onCancel={onCancelEdit}
            onSave={() => onSaveSection("agent")}
          />
        </div>
        <div className="p-5 flex-1 space-y-4">
          {isEditing && (
            <StaffSingleSelectPicker
              label="Selectează agent *"
              staffMembers={staffMembers}
              value={draft.selectedAgent}
              onChange={(next) => setField("selectedAgent", next)}
              disabled={isSaving}
              labelClassName={labelStyle}
              containerClassName={pickerContainerStyle}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
            {renderAgentInfoRow(
              "ID",
              resolvedLeadAgent.idCode ? (
                canClickAgent ? (
                  <button
                    type="button"
                    onClick={handleOpenAgent}
                    className="table-id-badge-interactive"
                  >
                    <UserCheck size={11} className="text-gray-400 shrink-0" />
                    <span>{resolvedLeadAgent.idCode.replace(/^#+/, "")}</span>
                  </button>
                ) : (
                  <span className="table-id-badge">
                    <UserCheck size={11} className="text-gray-400 shrink-0" />
                    <span>{resolvedLeadAgent.idCode.replace(/^#+/, "")}</span>
                  </span>
                )
              ) : (
                <span className="text-gray-400">-</span>
              )
            )}
            {renderAgentInfoRow(
              "Nume și prenume",
              resolvedLeadAgent.fullName ? (
                canClickAgent ? (
                  <button
                    type="button"
                    onClick={handleOpenAgent}
                    className="text-left text-gray-800 hover:text-brand-navy hover:underline font-medium cursor-pointer"
                  >
                    {resolvedLeadAgent.fullName}
                  </button>
                ) : (
                  <span className="font-medium text-gray-800">{resolvedLeadAgent.fullName}</span>
                )
              ) : (
                <span className="text-gray-400">-</span>
              )
            )}
          {renderAgentInfoRow(
            "Telefon",
            resolvedLeadAgent.phone ? (
              <a
                href={`tel:${resolvedLeadAgent.phone.replace(/\s+/g, "")}`}
                className="text-brand-navy hover:underline tabular-nums"
              >
                {resolvedLeadAgent.phone}
              </a>
            ) : (
              <span className="text-gray-400">-</span>
            )
          )}
          {renderAgentInfoRow(
            "Email",
            resolvedLeadAgent.email ? (
              <a
                href={`mailto:${resolvedLeadAgent.email}`}
                className="text-brand-navy hover:underline break-all"
              >
                {resolvedLeadAgent.email}
              </a>
            ) : (
              <span className="text-gray-400">-</span>
            )
          )}
          {renderAgentInfoRow(
            "Rol",
            resolvedLeadAgent.role ? (
              <span>{resolvedLeadAgent.role}</span>
            ) : (
              <span className="text-gray-400">-</span>
            )
          )}
          </div>
        </div>
      </section>
    );
  }
);
DetailAgentSection.displayName = "DetailAgentSection";
