import React from "react";
import { ChevronDown, LayoutGrid, Table2 } from "lucide-react";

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
  const heightClass = size === "md" ? "h-8 bg-white" : "h-7 bg-gray-50";

  return (
    <div className={`relative shrink-0 ${className}`}>
      {value === "table" ? (
        <Table2
          size={12}
          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none"
        />
      ) : (
        <LayoutGrid
          size={12}
          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none"
        />
      )}
      <select
        aria-label="Tip vizualizare"
        title="Tip vizualizare"
        value={value}
        onChange={(e) => onChange(e.target.value as ListViewMode)}
        className={`${heightClass} border border-gray-200 rounded-md pl-7 pr-6 text-xs font-normal text-gray-700 appearance-none focus:outline-none focus:bg-white focus:border-gray-400 transition-colors cursor-pointer`}
      >
        <option value="cards">Carduri</option>
        <option value="table">Tabel</option>
      </select>
      <ChevronDown
        size={12}
        className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
      />
    </div>
  );
};
