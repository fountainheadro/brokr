import React from "react";
import { CalendarDays, Columns3, Rows4 } from "lucide-react";

export type CalendarToggleViewMode = "day" | "week" | "month";

export interface AtmCalendarViewModeSelectProps {
  value: CalendarToggleViewMode;
  onChange: (mode: CalendarToggleViewMode) => void;
  size?: "sm" | "md";
  className?: string;
}

const NEXT_MODE_MAP: Record<CalendarToggleViewMode, CalendarToggleViewMode> = {
  day: "week",
  week: "month",
  month: "day",
};

const TOOLTIP_MAP: Record<CalendarToggleViewMode, string> = {
  day: "Vizualizare Zi — comută la Săptămână",
  week: "Vizualizare Săptămână — comută la Lună",
  month: "Vizualizare Lună — comută la Zi",
};

export const AtmCalendarViewModeSelect: React.FC<AtmCalendarViewModeSelectProps> = ({
  value,
  onChange,
  size = "sm",
  className = "",
}) => {
  const nextMode = NEXT_MODE_MAP[value] || "month";
  const tooltip = TOOLTIP_MAP[value] || TOOLTIP_MAP.month;
  const sizeClass = size === "md" ? "w-[44px] sm:w-8 h-[44px] sm:h-8 bg-white" : "w-[40px] sm:w-7 h-[40px] sm:h-7 bg-gray-50";

  return (
    <button
      type="button"
      onClick={() => onChange(nextMode)}
      aria-label={tooltip}
      title={tooltip}
      className={`${sizeClass} inline-flex items-center justify-center rounded-md border border-gray-200 text-gray-600 hover:text-brand-navy hover:bg-gray-100 focus:outline-none focus:border-gray-400 transition-colors cursor-pointer shrink-0 ${className}`}
    >
      {value === "day" ? (
        <Rows4 size={14} />
      ) : value === "week" ? (
        <Columns3 size={14} />
      ) : (
        <CalendarDays size={14} />
      )}
    </button>
  );
};
