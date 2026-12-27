import React from "react";

export interface AtmJumpNavItemProps {
  /** Section heading label */
  label: string;
  /** Inline completion metadata displayed right after the title (e.g., "(100%)") */
  sublabel?: string;
  /** Whether this section is currently in view */
  active: boolean;
  /** Whether to draw the 1px vertical connector line down to the next item's dot */
  showConnector?: boolean;
  /** Click handler to smooth-scroll to the target section */
  onClick: () => void;
}

/**
 * Single vertical jump-link navigation item atom with a 7x7 active fill indicator dot,
 * optional 1px vertical connector line uniting consecutive dots, primary section title,
 * and inline completion percentage on the same row.
 */
export const AtmJumpNavItem: React.FC<AtmJumpNavItemProps> = React.memo(
  ({ label, sublabel, active, showConnector = false, onClick }) => (
    <button
      type="button"
      onClick={onClick}
      className={`group relative flex items-start gap-3 text-left w-full bg-transparent cursor-pointer focus:outline-none ${
        showConnector ? "pb-3" : ""
      }`}
    >
      {showConnector && (
        <span
          aria-hidden="true"
          className="absolute left-[3px] top-[11px] -bottom-[4px] border-l border-solid border-gray-300 pointer-events-none"
        />
      )}
      <span
        aria-hidden="true"
        className={`relative z-[1] mt-[4px] w-[7px] h-[7px] rounded-full border-2 shrink-0 transition-colors ${
          active
            ? "bg-brand-navy border-brand-navy"
            : "bg-transparent border-gray-300 group-hover:border-brand-navy/60"
        }`}
      />
      <span
        className={`min-w-0 text-[13px] sm:text-xs leading-tight transition-colors font-sans ${
          active
            ? "text-brand-navy font-semibold"
            : "text-gray-600 font-medium group-hover:text-brand-navy"
        }`}
      >
        {label}
        {sublabel ? (
          <span
            className={`tabular-nums transition-colors ${
              active
                ? "text-brand-navy font-medium"
                : "text-gray-400 font-normal group-hover:text-gray-500"
            }`}
          >
            {" "}
            {sublabel}
          </span>
        ) : null}
      </span>
    </button>
  )
);

AtmJumpNavItem.displayName = "AtmJumpNavItem";
