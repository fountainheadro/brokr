import React from "react";
import { AtmBackIconButton } from "../../atoms/common/atm_back-icon-button";
import { AtmEntityIdBadge } from "../../atoms/common/atm_entity-id-badge";

export interface MolDetailHeaderBarProps {
  /** Callback invoked when clicking the leading 42x42 back button */
  onBack: () => void;
  /** Accessible title for the leading back button */
  backTitle?: string;
  /** Optional title rendered with the standard detail heading when `centerSlot` is omitted */
  title?: React.ReactNode;
  /** Optional custom center slot (for headers with leading icon or status badges) */
  centerSlot?: React.ReactNode;
  /** Optional actions rendered immediately before the entity ID badge */
  rightSlot?: React.ReactNode;
  /** Optional actions rendered after the entity ID badge (e.g., Edit Mode Cancel/Save bar) */
  trailingSlot?: React.ReactNode;
  /** Permanent sequential entity identifier displayed in the bordered ID cell */
  entityId?: string | null;
  /** Whether the bar sticks to the top of its scroll container */
  sticky?: boolean;
  /** Stacking z-index utility class */
  zClass?: string;
  /** Optional extra utility classes */
  className?: string;
}

/**
 * Standardized 42px CRM detail header bar molecule composing `AtmBackIconButton`,
 * center title/metadata slot, optional action slots, and `AtmEntityIdBadge`.
 */
export const MolDetailHeaderBar: React.FC<MolDetailHeaderBarProps> = ({
  onBack,
  backTitle = "Înapoi la listă",
  title,
  centerSlot,
  rightSlot,
  trailingSlot,
  entityId,
  sticky = true,
  zClass = "z-10",
  className = "",
}) => {
  const hasRightGroup = Boolean(rightSlot || entityId || trailingSlot);

  return (
    <div
      className={`${sticky ? "sticky top-0 " : ""}bg-white border-b border-gray-200 h-[64px] min-h-[64px] max-h-[64px] sm:h-[42px] sm:min-h-[42px] sm:max-h-[42px] box-border flex items-center justify-between p-0 ${zClass} shrink-0 select-none ${className}`.trim()}
    >
      <AtmBackIconButton onClick={onBack} title={backTitle} />

      {centerSlot ?? (
        <div className="flex-1 min-w-0 px-4 flex items-center">
          <h2 className="font-title text-[16px] sm:text-[14px] font-semibold text-brand-navy truncate tracking-tight leading-tight">
            {title}
          </h2>
        </div>
      )}

      {hasRightGroup &&
        (rightSlot || trailingSlot ? (
          <div className="flex items-center h-full shrink-0">
            {rightSlot}
            {entityId && <AtmEntityIdBadge id={entityId} />}
            {trailingSlot}
          </div>
        ) : (
          entityId && <AtmEntityIdBadge id={entityId} />
        ))}
    </div>
  );
};

MolDetailHeaderBar.displayName = "MolDetailHeaderBar";
