import React from "react";

export interface AtmStatusRadioProps {
  /** Visible status label displayed next to the radio circle */
  label: string;
  /** Whether this status option is currently selected */
  checked: boolean;
  /** Handler invoked when the user selects this status option */
  onSelect: () => void;
  /** Optional native tooltip text */
  title?: string;
}

/**
 * Flat 12x12 circular radio atom used for single-select status selectors
 * inside page submenu bars (Lead, Cerere, and Property details), matching
 * the section jump-nav indicator styling (`AtmJumpNavItem`).
 */
export const AtmStatusRadio: React.FC<AtmStatusRadioProps> = React.memo(
  ({ label, checked, onSelect, title }) => (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className="group h-[32px] max-h-[32px] sm:h-auto sm:max-h-none inline-flex items-center gap-2 bg-transparent border-0 p-0 whitespace-nowrap cursor-pointer shrink-0 focus:outline-none"
      title={title}
    >
      <span
        aria-hidden="true"
        className={`w-4 h-4 sm:w-3 sm:h-3 rounded-full border-2 shrink-0 transition-colors ${
          checked
            ? "bg-brand-navy border-brand-navy"
            : "bg-transparent border-gray-300 group-hover:border-brand-navy/60"
        }`}
      />
      <span
        className={`text-[13px] sm:text-xs leading-tight transition-colors font-sans ${
          checked
            ? "text-brand-navy font-semibold"
            : "text-gray-600 font-medium group-hover:text-brand-navy"
        }`}
      >
        {label}
      </span>
    </button>
  )
);

AtmStatusRadio.displayName = "AtmStatusRadio";
