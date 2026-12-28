import React from "react";

export interface AtmSubmenuTabProps {
  /** Tab label text */
  label: string;
  /** Whether this tab is currently active */
  active: boolean;
  /** Optional leading icon (e.g., calendar view mode icons) */
  icon?: React.ReactNode;
  /** Optional numeric badge count displayed inside the tab */
  count?: number;
  /** Optional pulsing accent dot indicating newly updated items */
  hasIndicator?: boolean;
  /** Typography weight preset matching host view ("semibold" | "medium") */
  weight?: "semibold" | "medium";
  /** Height preset: "detail" caps mobile height at 32px inside 48px detail submenu bars */
  size?: "default" | "detail";
  /** Click handler invoked when the tab is selected */
  onClick: () => void;
}

/**
 * Compact pill-style submenu tab atom with optional icon, count badge, and live activity dot.
 * Composed into `MolSubmenuTabs` across CRM list and calendar views.
 */
export const AtmSubmenuTab: React.FC<AtmSubmenuTabProps> = React.memo(
  ({
    label,
    active,
    icon,
    count,
    hasIndicator = false,
    weight = "semibold",
    onClick,
  }) => (
    <button
      type="button"
      onClick={onClick}
      className={`h-[32px] sm:h-7 px-3 flex items-center gap-2 text-[13px] sm:text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
        active
          ? `bg-brand-navy text-white ${weight === "semibold" ? "font-semibold" : "font-medium"} shadow-xs`
          : `text-gray-600 hover:text-brand-navy hover:bg-gray-100 ${weight === "semibold" ? "font-semibold" : ""}`
      }`}
    >
      {icon}
      <span>{label}</span>
      {typeof count === "number" && (
        <span
          className={`text-[12px] sm:text-[10px] ${weight === "semibold" ? "font-normal" : ""} px-1.5 py-0.5 rounded tabular-nums ${
            active ? "bg-white/20 text-brand-gold" : "bg-gray-200/80 text-gray-600"
          }`}
        >
          {count}
        </span>
      )}
      {hasIndicator && (
        <span className="w-2 h-2 rounded-full bg-brand-gold animate-pulse ml-1" />
      )}
    </button>
  )
);

AtmSubmenuTab.displayName = "AtmSubmenuTab";
