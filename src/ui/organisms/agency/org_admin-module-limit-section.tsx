import React from "react";
import {
  BookOpen,
  Building2,
  CalendarDays,
  ClipboardList,
  FileSignature,
  FileText,
  Globe,
  Inbox,
  MessageSquare,
  Share2,
  Sparkles,
  Target,
  Users,
} from "lucide-react";
import { SectionActionButtons } from "../../molecules/common/mol_detail-section-controls";
import { InlineDetailField } from "../../../components/InlineDetailField";
import type {
  ModuleLimitSectionDef,
  ModuleLimitSectionIconKey,
} from "./cfg_admin-modules-meta";

const CARD_SHELL_CLASS =
  "bg-white rounded-xl border border-gray-200 shadow-2xs font-sans scroll-mt-[104px]";
const CARD_HEADER_CLASS =
  "px-5 py-3.5 bg-gray-50/80 border-b border-gray-200 rounded-t-xl flex items-center justify-between gap-2 select-none";
const ICON_BOX_CLASS =
  "w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center shrink-0";

function renderLimitSectionIcon(iconKey: ModuleLimitSectionIconKey): React.ReactNode {
  switch (iconKey) {
    case "leads":
      return <Inbox size={15} />;
    case "cereri":
      return <ClipboardList size={15} />;
    case "proprietati":
      return <Building2 size={15} />;
    case "contacts":
      return <Users size={15} />;
    case "templates":
      return <FileText size={15} />;
    case "documents":
      return <FileSignature size={15} />;
    case "calendar":
      return <CalendarDays size={15} />;
    case "academy":
      return <BookOpen size={15} />;
    case "share":
      return <Share2 size={15} />;
    case "chat":
      return <MessageSquare size={15} />;
    case "matching":
      return <Target size={15} />;
    case "website":
      return <Globe size={15} />;
    case "ai":
    default:
      return <Sparkles size={15} />;
  }
}

export interface OrgAdminModuleLimitSectionProps {
  section: ModuleLimitSectionDef;
  isEditing: boolean;
  isSaving: boolean;
  savedMap?: Record<string, number | null>;
  draftMap: Record<string, string>;
  onStartEdit: (sectionKey: string) => void;
  onCancel: () => void;
  onSave: (sectionKey: string) => void;
  onChangeField: (sectionKey: string, fieldId: string, digitsOnly: string) => void;
}

/**
 * Memoized full-width limit configuration card rendered for each module-specific section
 * inside Administrativ > Configurare > Module details.
 */
export const OrgAdminModuleLimitSection: React.FC<OrgAdminModuleLimitSectionProps> = React.memo(
  ({
    section,
    isEditing,
    isSaving,
    savedMap,
    draftMap,
    onStartEdit,
    onCancel,
    onSave,
    onChangeField,
  }) => {
    return (
      <section id={section.domId} className={CARD_SHELL_CLASS}>
        <div className={CARD_HEADER_CLASS}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={ICON_BOX_CLASS}>{renderLimitSectionIcon(section.iconKey)}</div>
            <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
              {section.title}
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditing}
            isSaving={isSaving}
            onStartEdit={() => onStartEdit(section.key)}
            onCancel={onCancel}
            onSave={() => onSave(section.key)}
          />
        </div>

        <div className="p-5 space-y-4">
          <p className="text-[13px] sm:text-[11px] text-gray-500">{section.description}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {section.fields.map((field) => {
              const savedNum = savedMap?.[field.id];
              const displayVal =
                typeof savedNum === "number" && Number.isFinite(savedNum)
                  ? String(savedNum)
                  : "Nelimitat";
              return (
                <InlineDetailField
                  key={field.id}
                  label={field.label}
                  type="text"
                  isEditing={isEditing}
                  value={displayVal}
                  valueClassName={
                    typeof savedNum === "number"
                      ? "text-gray-900 font-medium tabular-nums"
                      : "text-gray-400 font-normal"
                  }
                  editValue={draftMap[field.id] ?? ""}
                  placeholder="Nelimitat"
                  onChange={(v) => {
                    const digitsOnly = v.replace(/[^\d]/g, "").slice(0, 6);
                    onChangeField(section.key, field.id, digitsOnly);
                  }}
                />
              );
            })}
          </div>
        </div>
      </section>
    );
  }
);

OrgAdminModuleLimitSection.displayName = "OrgAdminModuleLimitSection";
