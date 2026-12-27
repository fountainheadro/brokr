import React from "react";
import { LayoutGrid, Table2 } from "lucide-react";

export type ListViewMode = "cards" | "table";

export interface AtmViewModeSelectProps {
  value: ListViewMode;
  onChange: (mode: ListViewMode) => void;
  size?: "sm" | "md";
  className?: string;
}

export const AtmViewModeSelect: React.FC<AtmViewModeSelectProps> = ({
  value,
  onChange,
  size = "sm",
  className = "",
}) => {
  const isTable = value === "table";
  const nextMode: ListViewMode = isTable ? "cards" : "table";
  const sizeClass = size === "md" ? "w-[44px] sm:w-8 h-[44px] sm:h-8 bg-white" : "w-[40px] sm:w-7 h-[40px] sm:h-7 bg-gray-50";
  const tooltip = isTable
    ? "Vizualizare Tabel — comută la Carduri"
    : "Vizualizare Carduri — comută la Tabel";

  return (
    <button
      type="button"
      onClick={() => onChange(nextMode)}
      aria-label={tooltip}
      title={tooltip}
      className={`${sizeClass} inline-flex items-center justify-center rounded-md border border-gray-200 text-gray-600 hover:text-brand-navy hover:bg-gray-100 focus:outline-none focus:border-gray-400 transition-colors cursor-pointer shrink-0 ${className}`}
    >
      {isTable ? <Table2 size={14} /> : <LayoutGrid size={14} />}
    </button>
  );
};
