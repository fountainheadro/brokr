import React, { useState } from "react";
import { ChevronDown, PanelLeftClose } from "lucide-react";
import { VersionFooterBadge } from "../../../components/VersionFooterBadge";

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
  headerRightSlot?: React.ReactNode;
  footerContent?: React.ReactNode;
  className?: string;
}

/**
 * Unified left navigation sidebar matching the exact look, feel, geometry, and
 * interaction grammar of the main CRM Sidebar (`w-[230px]` / `w-12`, `h-12` header,
 * full-bleed rows with `border-l-4 border-l-brand-gold` active accent, and bottom version bar).
 */
export const OrgNavigationSidebar: React.FC<OrgNavigationSidebarProps> = ({
  agencyName = "brokr.",
  agencyLogo,
  groups,
  isCollapsed: controlledCollapsed,
  onToggleCollapse: controlledToggle,
  onBrandClick,
  headerRightSlot,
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

  const isDefaultBrokr =
    !agencyName ||
    agencyName.toLowerCase().includes("brokr") ||
    agencyName.toLowerCase().includes("ourcrm");

  return (
    <aside
      className={`shrink-0 h-full bg-white border-r border-gray-200 flex flex-col select-none transition-[width] duration-200 ease-in-out relative z-30 ${
        isCollapsed ? "w-12 min-w-12 overflow-x-hidden" : "w-[230px]"
      } ${className}`}
    >
      {/* Top Header Box (Matches main CRM Sidebar & Top Header: exact h-14) */}
      <div
        className={`h-[64px] sm:h-14 shrink-0 border-b border-gray-200 bg-white flex items-center ${
          isCollapsed ? "justify-center px-0" : "justify-between gap-1 px-2.5"
        }`}
      >
        {!isCollapsed ? (
          <>
            <div
              onClick={onBrandClick}
              className={`h-full flex items-center gap-2 min-w-0 select-none ${
                onBrandClick ? "cursor-pointer" : ""
              }`}
              title={agencyName}
            >
              {agencyLogo ? (
                <img
                  src={agencyLogo}
                  alt={agencyName}
                  className="w-6 h-6 object-contain rounded shrink-0 block"
                  referrerPolicy="no-referrer"
                />
              ) : null}
              {isDefaultBrokr ? (
                <span className="font-title text-[22px] sm:text-[18px] font-extrabold tracking-tight text-brand-navy leading-none inline-flex items-baseline">
                  brokr<span className="text-brand-gold">.</span>
                </span>
              ) : (
                <span className="font-title text-[16px] sm:text-[14px] font-extrabold tracking-tight text-brand-navy leading-none truncate">
                  {agencyName}
                  <span className="text-brand-gold">.</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {headerRightSlot}
              <button
                type="button"
                onClick={handleToggleCollapse}
                className="w-[40px] sm:w-7 h-[40px] sm:h-7 flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer focus:outline-none shrink-0"
                title="Restrânge meniul"
                aria-label="Restrânge meniul"
              >
                <PanelLeftClose size={16} className="shrink-0 block" />
              </button>
            </div>
          </>
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <button
              type="button"
              onClick={handleToggleCollapse}
              className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-md flex items-center justify-center bg-white hover:bg-gray-100 transition-all cursor-pointer focus:outline-none"
              title={`Extinde meniul (${agencyName})`}
              aria-label="Extinde meniul"
            >
              <span className="font-title text-[24px] sm:text-[20px] font-extrabold tracking-tight text-brand-navy leading-none inline-flex items-baseline">
                b<span className="text-brand-gold">.</span>
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Navigation Groups */}
      <div
        className={`flex-1 overflow-y-auto p-0 divide-y divide-gray-100 font-sans ${
          isCollapsed ? "no-scrollbar" : "custom-scrollbar"
        }`}
      >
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
                    className="w-full h-[48px] sm:h-9 px-5 bg-gray-50/70 hover:bg-gray-100/70 flex items-center justify-between gap-2 transition-colors cursor-pointer select-none focus:outline-none"
                    aria-expanded={!isGroupCollapsed}
                  >
                    <span className="font-title text-[12px] sm:text-[10px] font-semibold uppercase tracking-wider text-gray-500 truncate">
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
                        className={`w-full h-[56px] sm:h-12 pl-5 pr-4 rounded-none flex items-center justify-between gap-2 transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                          item.active
                            ? "bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-brand-gold"
                            : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent font-medium"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`shrink-0 ${
                              item.active ? "text-brand-gold" : "text-gray-500"
                            }`}
                          >
                            {item.icon}
                          </span>
                          <span className="text-[15px] sm:text-[13px] font-sans truncate">{item.label}</span>
                        </div>

                        {item.badge !== undefined && (
                          <span
                            className={`text-[13px] sm:text-[11px] font-sans tabular-nums px-2 py-0.5 rounded font-normal shrink-0 ${
                              item.active
                                ? "bg-white border border-gray-200 text-brand-navy"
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
          /* Collapsed View: exact square icon buttons matching Sidebar.tsx */
          <div className="flex flex-col w-full font-sans">
            {groups.flatMap((group) =>
              group.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className={`w-full h-[56px] sm:h-12 border-b border-gray-100 pr-[4px] flex items-center justify-center transition-colors cursor-pointer select-none focus:outline-none ${
                    item.active
                      ? "bg-gray-100 text-brand-navy border-l-4 border-l-brand-gold"
                      : "text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                  }`}
                  title={item.badge !== undefined ? `${item.label} (${item.badge})` : item.label}
                >
                  <span className={item.active ? "text-brand-gold" : undefined}>{item.icon}</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Bottom Footer: Automated Version & Update Info matching Sidebar.tsx */}
      <div
        className={`shrink-0 border-t border-gray-200 bg-gray-50/80 select-none ${
          footerContent ? "" : "h-[56px] sm:h-12"
        }`}
      >
        {footerContent ? (
          <div className="p-2">{footerContent}</div>
        ) : (
          <VersionFooterBadge isCollapsed={isCollapsed} />
        )}
      </div>
    </aside>
  );
};
