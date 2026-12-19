import React from "react";

export interface AtmPortalToggleProps {
  checked: boolean;
  disabled?: boolean;
  loading?: boolean;
  onChange: (nextChecked: boolean) => void;
  ariaLabel: string;
  title?: string;
}

export const AtmPortalToggle: React.FC<AtmPortalToggleProps> = React.memo(
  ({ checked, disabled = false, loading = false, onChange, ariaLabel, title }) => {
    const isBlocked = disabled || loading;

    return (
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        title={title}
        disabled={isBlocked}
        onClick={() => {
          if (!isBlocked) onChange(!checked);
        }}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-brand-navy/20 ${
          checked
            ? "border-brand-navy bg-brand-navy"
            : "border-gray-300 bg-gray-200"
        } ${isBlocked ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
            checked ? "translate-x-5" : "translate-x-1"
          }`}
        />
      </button>
    );
  }
);

AtmPortalToggle.displayName = "AtmPortalToggle";
