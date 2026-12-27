import React from "react";
import { Inbox } from "lucide-react";
import { AtmButton } from "../../atoms/common/atm_button";

export interface MolEmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  actions?: React.ReactNode;
  /** Compact padding for embedded sections or tables (defaults to false) */
  compact?: boolean;
  className?: string;
}

/**
 * Unified CRM empty state molecule matching the clean Matching workspace style:
 * crisp white square icon badge with gold (#BE9662) glyph, navy (#051D35) 14px title,
 * and muted 12px explanatory copy centered on the page canvas.
 */
export const MolEmptyState: React.FC<MolEmptyStateProps> = React.memo(
  ({
    icon,
    title,
    description,
    actionLabel,
    onAction,
    actions,
    compact = false,
    className = "",
  }) => {
    return (
      <div
        className={`flex flex-col items-center justify-center text-center font-sans ${
          compact ? "px-6 py-8" : "px-6 py-10"
        } ${className}`}
      >
        <div className="max-w-sm w-full text-center flex flex-col items-center gap-2.5">
          <div className="w-11 h-11 rounded-lg bg-white border border-gray-200 flex items-center justify-center text-brand-gold shadow-xs">
            {icon ?? <Inbox size={20} />}
          </div>
          <h2 className="text-[15px] sm:text-[14px] font-semibold text-brand-navy">{title}</h2>
          {description && (
            <p className="text-[13px] sm:text-[12px] text-gray-500 leading-relaxed">{description}</p>
          )}
          {(actions || (actionLabel && onAction)) && (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              {actions}
              {actionLabel && onAction && (
                <AtmButton variant="primary" size="md" onClick={onAction}>
                  {actionLabel}
                </AtmButton>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
);

MolEmptyState.displayName = "MolEmptyState";
