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
  ({ label, onClick, icon, weight = "semibold", title }) => (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`h-8 px-3 flex items-center gap-2 text-xs ${
        weight === "semibold" ? "font-semibold" : "font-medium"
      } bg-[#051D35] hover:bg-[#0a2b4a] text-white rounded-md transition-colors cursor-pointer shrink-0 shadow-xs`}
    >
      {icon ?? <Plus size={14} className="text-[#BE9662]" />}
      <span>{label}</span>
    </button>
  )
);

AtmPrimaryActionButton.displayName = "AtmPrimaryActionButton";
