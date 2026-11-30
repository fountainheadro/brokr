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
 * Flat 16x16 circular radio atom used for single-select status selectors
 * inside page submenu bars (Lead details and Property details).
 */
export const AtmStatusRadio: React.FC<AtmStatusRadioProps> = React.memo(
  ({ label, checked, onSelect, title }) => (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className="group inline-flex items-center gap-2 bg-transparent border-0 p-0 whitespace-nowrap cursor-pointer shrink-0 focus:outline-none"
      title={title}
    >
      <span
        aria-hidden="true"
        className="w-4 h-4 rounded-full border border-gray-200 bg-transparent flex items-center justify-center shrink-0"
      >
        {checked && <span className="w-2 h-2 rounded-full bg-[#BE9662]" />}
      </span>
      <span
        className={`text-xs transition-colors ${
          checked
            ? "text-[#051D35] font-semibold"
            : "text-gray-600 group-hover:text-[#051D35] font-normal"
        }`}
      >
        {label}
      </span>
    </button>
  )
);

AtmStatusRadio.displayName = "AtmStatusRadio";
