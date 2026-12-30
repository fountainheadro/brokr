import React, { useId } from "react";
import { ChevronDown } from "lucide-react";
import { AtmSubmenuTab } from "../../atoms/common/atm_submenu-tab";

export interface SubmenuTabItem<T extends string = string> {
  /** Stable identifier for the tab */
  id: T;
  /** User-facing tab label */
  label: string;
  /** Optional leading icon */
  icon?: React.ReactNode;
  /** Optional item count badge */
  count?: number;
  /** Optional pulsing new-activity dot */
  hasIndicator?: boolean;
}

export interface MolSubmenuTabsProps<T extends string = string> {
  /** Ordered list of submenu tabs */
  tabs: ReadonlyArray<SubmenuTabItem<T>>;
  /** Currently active tab id */
  activeId: T;
  /** Callback fired when a tab is clicked */
  onSelect: (id: T) => void;
  /** Typography weight preset passed to child tab atoms */
  weight?: "semibold" | "medium";
  /** Height preset passed to child tab atoms */
  size?: "default" | "detail";
  /** Optional wrapper classes */
  className?: string;
  /** When true, renders a native dropdown selector on mobile (< sm) instead of horizontal tabs */
  mobileDropdown?: boolean;
  /** Accessible label for the mobile dropdown */
  mobileAriaLabel?: string;
  /** Optional single-word explanatory label displayed immediately before the mobile dropdown */
  mobileLabel?: string;
}

function toDesktopHiddenFlexClass(className: string): string {
  if (/(?:^|\s)flex(?:\s|$)/.test(className)) {
    return className.replace(/(^|\s)flex(?=\s|$)/, "$1hidden sm:flex");
  }
  return `hidden sm:flex ${className}`;
}

/**
 * Scrollable horizontal strip of `AtmSubmenuTab` atoms used in CRM page submenu bars.
 * Supports switching to a compact dropdown selector on mobile viewports (`< sm`).
 */
export function MolSubmenuTabs<T extends string = string>({
  tabs,
  activeId,
  onSelect,
  weight = "semibold",
  size = "default",
  className = "flex items-center gap-2 flex-1 min-w-0 overflow-x-auto no-scrollbar",
  mobileDropdown = false,
  mobileAriaLabel = "Filtrează după status",
  mobileLabel,
}: MolSubmenuTabsProps<T>) {
  const selectId = useId();
  const activeTab = tabs.find((tab) => tab.id === activeId);
  const desktopClassName = mobileDropdown ? toDesktopHiddenFlexClass(className) : className;

  const mobileSelectBox = (
    <div
      className={
        mobileLabel
          ? "relative flex-1 min-w-0 h-full"
          : "relative w-full min-w-0 max-w-[260px] h-[32px] sm:hidden"
      }
    >
      <select
        id={mobileLabel ? selectId : undefined}
        aria-label={mobileAriaLabel}
        value={activeId}
        onChange={(e) => onSelect(e.target.value as T)}
        className={`w-full h-full pl-2.5 ${
          activeTab?.hasIndicator ? "pr-11" : "pr-8"
        } rounded-md border border-gray-200 bg-white text-[13px] ${
          weight === "semibold" ? "font-semibold" : "font-medium"
        } text-brand-navy appearance-none cursor-pointer focus:outline-none focus:border-brand-gold truncate shadow-2xs`}
      >
        {tabs.map((tab) => (
          <option key={tab.id} value={tab.id}>
            {typeof tab.count === "number" ? `${tab.label} (${tab.count})` : tab.label}
          </option>
        ))}
      </select>
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-gray-500">
        {activeTab?.hasIndicator && (
          <span className="w-2 h-2 rounded-full bg-brand-gold animate-pulse" />
        )}
        <ChevronDown size={14} />
      </span>
    </div>
  );

  return (
    <>
      {mobileDropdown &&
        (mobileLabel ? (
          <div className="flex items-center gap-2 flex-1 min-w-0 max-w-[340px] h-[32px] sm:hidden">
            <label
              htmlFor={selectId}
              className="text-[13px] font-medium text-gray-500 whitespace-nowrap shrink-0 select-none"
            >
              {mobileLabel}
            </label>
            {mobileSelectBox}
          </div>
        ) : (
          mobileSelectBox
        ))}

      <div className={desktopClassName}>
        {tabs.map((tab) => (
          <AtmSubmenuTab
            key={tab.id}
            label={tab.label}
            icon={tab.icon}
            active={activeId === tab.id}
            count={tab.count}
            hasIndicator={tab.hasIndicator}
            weight={weight}
            size={size}
            onClick={() => onSelect(tab.id)}
          />
        ))}
      </div>
    </>
  );
}
