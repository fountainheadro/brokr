import React from "react";
import { SlidersHorizontal } from "lucide-react";

export interface MolFilterTriggerButtonProps {
  isOpen: boolean;
  activeCount: number;
  title: string;
  onClick: () => void;
  size?: "sm" | "md";
}

export const MolFilterTriggerButton: React.FC<MolFilterTriggerButtonProps> = React.memo(
  ({ isOpen, activeCount, title, onClick, size = "sm" }) => {
    const isHighlighted = isOpen || activeCount > 0;
    const sizeClass = size === "md" ? "w-[44px] sm:w-8 h-[44px] sm:h-8" : "w-[40px] sm:w-7 h-[40px] sm:h-7";
    const inactiveSurface = size === "md" ? "bg-white" : "bg-gray-50";
    const tooltip = activeCount > 0 ? `${title} (${activeCount} active)` : title;

    return (
      <button
        type="button"
        onClick={onClick}
        title={tooltip}
        aria-label={tooltip}
        className={`relative ${sizeClass} inline-flex items-center justify-center rounded-md border transition-colors cursor-pointer shrink-0 ${
          isHighlighted
            ? "bg-brand-navy text-white border-brand-navy"
            : `${inactiveSurface} text-gray-600 border-gray-200 hover:text-brand-navy hover:bg-gray-100`
        }`}
      >
        <SlidersHorizontal size={14} />
        {activeCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[15px] h-[15px] px-1 inline-flex items-center justify-center rounded-full bg-brand-gold text-white text-[11px] sm:text-[9px] font-bold leading-none tabular-nums shadow-xs pointer-events-none">
            {activeCount}
          </span>
        )}
      </button>
    );
  }
);

MolFilterTriggerButton.displayName = "MolFilterTriggerButton";
