import React from "react";
import { Plus } from "lucide-react";

export interface AtmPrimaryActionButtonProps {
  /** Visible button label (e.g., "Adaugă Lead", "Adaugă Contact") */
  label: string;
  /** Click handler */
  onClick: () => void;
  /** Optional custom icon (defaults to gold 14px Plus icon) */
  icon?: React.ReactNode;
  /** Font weight matching the host view ("semibold" | "medium") */
  weight?: "semibold" | "medium";
  /** Optional native tooltip */
  title?: string;
}

/**
 * Standardized 32px primary CTA button atom (`#051D35` surface with `#BE9662` accent icon)
 * shared across CRM page header bars (`Home`, `ContactsView`, `StaffView`, `CalendarView`).
 */
export const AtmPrimaryActionButton: React.FC<AtmPrimaryActionButtonProps> = React.memo(
  ({ label, onClick, icon, weight = "semibold", title }) => {
    const tooltip = title ?? label;
    return (
      <button
        type="button"
        onClick={onClick}
        title={tooltip}
        aria-label={tooltip}
        className={`h-[40px] sm:h-8 w-[40px] sm:w-auto px-0 sm:px-3 inline-flex items-center justify-center sm:gap-2 text-[13px] sm:text-xs ${
          weight === "semibold" ? "font-semibold" : "font-medium"
        } bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md transition-colors cursor-pointer shrink-0 shadow-xs`}
      >
        {icon ?? <Plus size={14} className="text-brand-gold" />}
        <span className="hidden sm:inline">{label}</span>
      </button>
    );
  }
);

AtmPrimaryActionButton.displayName = "AtmPrimaryActionButton";
