import React from "react";
import { ChevronLeft } from "lucide-react";

export interface AtmBackIconButtonProps {
  /** Click handler returning the user to the parent list or view */
  onClick: () => void;
  /** Accessible tooltip and aria-label describing the back destination */
  title?: string;
  /** Optional additional utility classes */
  className?: string;
}

/**
 * Full-height 42x42 square back button atom with right divider border.
 * Composed into `MolDetailHeaderBar` across CRM detail views.
 */
export const AtmBackIconButton: React.FC<AtmBackIconButtonProps> = React.memo(
  ({ onClick, title = "Înapoi la listă", className = "" }) => (
    <button
      type="button"
      onClick={onClick}
      className={`h-full w-[63px] sm:w-[55px] md:w-auto md:aspect-square flex items-center justify-center border-r border-gray-200 bg-white hover:bg-gray-50 text-gray-500 hover:text-brand-navy transition-colors shrink-0 cursor-pointer select-none group ${className}`.trim()}
      title={title}
      aria-label={title}
    >
      <ChevronLeft
        size={18}
        className="text-gray-500 group-hover:text-gray-900 transition-colors"
      />
    </button>
  )
);

AtmBackIconButton.displayName = "AtmBackIconButton";
