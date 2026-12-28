import React from "react";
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
}

/**
 * Scrollable horizontal strip of `AtmSubmenuTab` atoms used in CRM page submenu bars.
 */
export function MolSubmenuTabs<T extends string = string>({
  tabs,
  activeId,
  onSelect,
  weight = "semibold",
  size = "default",
  className = "flex items-center gap-2 flex-1 min-w-0 overflow-x-auto no-scrollbar",
}: MolSubmenuTabsProps<T>) {
  return (
    <div className={className}>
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
  );
}
