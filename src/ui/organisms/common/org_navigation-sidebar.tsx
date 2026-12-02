import React, { useState } from "react";
import { ChevronDown, PanelLeftClose } from "lucide-react";
import { getCurrentVersion } from "../../../utils/versionService";

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: number | string;
  badgeVariant?: "brand" | "accent" | "warning";
  active?: boolean;
  onClick: () => void;
}

export interface NavGroup {
  id: string;
  title?: string;
  items: NavItem[];
}

export interface OrgNavigationSidebarProps {
  agencyName?: string;
  agencyLogo?: string | null;
  groups: NavGroup[];
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  onBrandClick?: () => void;
  footerContent?: React.ReactNode;
  className?: string;
}

/**
 * Unified left navigation sidebar matching the exact look, feel, geometry, and
 * interaction grammar of the main CRM Sidebar (`w-[230px]` / `w-[56px]`, `h-12` header,
 * full-bleed rows with `border-l-4 border-l-[#BE9662]` active accent, and bottom version bar).
 */
export const OrgNavigationSidebar: React.FC<OrgNavigationSidebarProps> = ({
  agencyName = "brokr.",
  agencyLogo,
  groups,
  isCollapsed: controlledCollapsed,
  onToggleCollapse: controlledToggle,
  onBrandClick,
  footerContent,
  className = "",
}) => {
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const isCollapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;

  const handleToggleCollapse = () => {
    if (controlledToggle) {
      controlledToggle();
    } else {
      setInternalCollapsed((prev) => !prev);
    }
  };

  const versionInfo = getCurrentVersion();
  const isDefaultBrokr =
    !agencyName ||
    agencyName.toLowerCase().includes("brokr") ||
    agencyName.toLowerCase().includes("ourcrm");

  return (
    <aside
      className={`shrink-0 h-full bg-white border-r border-gray-200 flex flex-col select-none transition-[width] duration-200 ease-in-out relative z-30 ${
        isCollapsed ? "w-[56px]" : "w-[230px]"
      } ${className}`}
    >
      {/* Top Header Box (Matches main CRM Sidebar & Top Header: exact h-12) */}
      <div className="h-12 shrink-0 border-b border-gray-200 bg-white flex items-center justify-between px-4">
        {!isCollapsed ? (
          <>
            <div
              onClick={onBrandClick}
              className={`flex items-center gap-2 min-w-0 select-none ${
                onBrandClick ? "cursor-pointer" : ""
              }`}
              title={agencyName}
            >
              {agencyLogo ? (
                <img
                  src={agencyLogo}
                  alt={agencyName}
                  className="w-6 h-6 object-contain rounded shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : null}
              {isDefaultBrokr ? (
                <span className="font-title text-[22px] font-semibold tracking-tight text-[#051D35] leading-none flex items-center">
                  brokr<span className="text-[#BE9662]">.</span>
                </span>
              ) : (
                <span className="font-title text-[16px] font-semibold tracking-tight text-[#051D35] leading-none truncate">
                  {agencyName}
                  <span className="text-[#BE9662]">.</span>
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleToggleCollapse}
              className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer focus:outline-none shrink-0"
              title="Restrânge meniul"
              aria-label="Restrânge meniul"
            >
              <PanelLeftClose size={15} />
            </button>
          </>
        ) : (
          <div className="w-full flex items-center justify-center">
            <button
              type="button"
              onClick={handleToggleCollapse}
              className="w-9 h-9 rounded-md flex items-center justify-center bg-white hover:bg-gray-100 transition-all cursor-pointer focus:outline-none"
              title={`Extinde meniul (${agencyName})`}
              aria-label="Extinde meniul"
            >
              <span className="font-title text-[20px] font-semibold tracking-tight text-[#051D35] leading-none">
                b<span className="text-[#BE9662]">.</span>
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Navigation Groups */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-0 divide-y divide-gray-100 font-sans">
        {!isCollapsed ? (
          groups.map((group) => {
            const isGroupCollapsed = Boolean(collapsedGroups[group.id]);
            const showGroupHeader = Boolean(group.title) && groups.length > 1;
            return (
              <div key={group.id}>
                {showGroupHeader && (
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedGroups((prev) => ({
                        ...prev,
                        [group.id]: !prev[group.id],
                      }))
                    }
                    className="w-full h-9 px-5 bg-gray-50/70 hover:bg-gray-100/70 flex items-center justify-between gap-2 transition-colors cursor-pointer select-none focus:outline-none"
                    aria-expanded={!isGroupCollapsed}
                  >
                    <span className="font-title text-[10px] font-semibold uppercase tracking-wider text-gray-500 truncate">
                      {group.title}
                    </span>
                    <ChevronDown
                      size={13}
                      className={`text-gray-400 transition-transform duration-150 shrink-0 ${
                        isGroupCollapsed ? "-rotate-90" : ""
                      }`}
                    />
                  </button>
                )}

                {!isGroupCollapsed && (
                  <div className="divide-y divide-gray-100/80">
                    {group.items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={item.onClick}
                        className={`w-full h-11 pl-5 pr-4 rounded-none flex items-center justify-between gap-2 transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                          item.active
                            ? "bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-[#BE9662]"
                            : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent font-medium"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`shrink-0 ${
                              item.active ? "text-[#BE9662]" : "text-gray-500"
                            }`}
                          >
                            {item.icon}
                          </span>
                          <span className="text-[13px] font-sans truncate">{item.label}</span>
                        </div>

                        {item.badge !== undefined && (
                          <span
                            className={`text-[11px] font-sans tabular-nums px-2 py-0.5 rounded font-normal shrink-0 ${
                              item.active
                                ? "bg-white border border-gray-200 text-[#051D35]"
                                : "bg-gray-100 text-gray-600"
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          /* Collapsed View: centered icon buttons matching Sidebar.tsx */
          <div className="flex flex-col w-full divide-y divide-gray-100 font-sans">
            {groups.flatMap((group) =>
              group.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className={`w-full h-12 flex items-center justify-center transition-colors cursor-pointer select-none focus:outline-none ${
                    item.active
                      ? "bg-gray-100 text-[#051D35] border-l-4 border-l-[#BE9662]"
                      : "text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                  }`}
                  title={item.badge !== undefined ? `${item.label} (${item.badge})` : item.label}
                >
                  <span className={item.active ? "text-[#BE9662]" : undefined}>{item.icon}</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Bottom Footer: Automated Version & Update Info matching Sidebar.tsx */}
      <div className="shrink-0 border-t border-gray-200 bg-gray-50/80 select-none">
        {footerContent ? (
          <div className="p-2">{footerContent}</div>
        ) : !isCollapsed ? (
          <div className="h-[48px] px-5 flex items-center justify-between gap-2 font-sans">
            <span className="text-[12px] font-sans font-semibold text-gray-800 tracking-tight shrink-0 tabular-nums">
              {versionInfo.versionCode} / {versionInfo.aiInputsCount}
            </span>
            <span className="text-[11px] text-gray-500 font-sans truncate">
              {versionInfo.dateFormatted}
            </span>
          </div>
        ) : (
          <div
            className="h-[48px] px-1 flex flex-col items-center justify-center cursor-default font-sans text-center"
            title={`${versionInfo.versionCode} / ${versionInfo.aiInputsCount} ${versionInfo.dateFormatted}`}
          >
            <span className="text-[10px] font-sans font-semibold text-gray-700 leading-tight tabular-nums">
              v{versionInfo.major}.{versionInfo.minor}
            </span>
            <span className="text-[9px] font-sans text-gray-400 leading-tight mt-1 tabular-nums">
              /{versionInfo.aiInputsCount}
            </span>
          </div>
        )}
      </div>
    </aside>
  );
};
