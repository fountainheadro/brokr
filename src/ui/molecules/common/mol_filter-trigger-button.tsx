import React from "react";
import { SlidersHorizontal } from "lucide-react";

export interface MolFilterTriggerButtonProps {
  isOpen: boolean;
  activeCount: number;
  title: string;
  onClick: () => void;
}

export const MolFilterTriggerButton: React.FC<MolFilterTriggerButtonProps> = React.memo(
  ({ isOpen, activeCount, title, onClick }) => {
    const isHighlighted = isOpen || activeCount > 0;
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        className={`h-7 px-2.5 flex items-center justify-center gap-1.5 rounded-md border text-xs transition-colors cursor-pointer shrink-0 ${
          isHighlighted
            ? "bg-[#051D35] text-white border-[#051D35]"
            : "bg-gray-50 text-gray-600 border-gray-200 hover:text-[#051D35] hover:bg-gray-100"
        }`}
      >
        <SlidersHorizontal size={13} />
        <span>Filtre</span>
        {activeCount > 0 && (
          <span className="text-[10px] font-semibold px-1 rounded bg-[#BE9662] text-white tabular-nums">
            {activeCount}
          </span>
        )}
      </button>
    );
  }
);

MolFilterTriggerButton.displayName = "MolFilterTriggerButton";
