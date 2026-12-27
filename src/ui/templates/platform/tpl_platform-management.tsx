import React from "react";
import { OrgNavigationSidebar, NavGroup } from "../../organisms/common/org_navigation-sidebar";
import { OrgTopBar } from "../../organisms/common/org_top-bar";

export interface TplPlatformManagementProps {
  navGroups: NavGroup[];
  title: string;
  subtitle?: string;
  toolbarSlot?: React.ReactNode;
  contentSlot: React.ReactNode;
  userMenu?: React.ReactNode;
  className?: string;
}

export const TplPlatformManagement: React.FC<TplPlatformManagementProps> = ({
  navGroups,
  title,
  subtitle,
  toolbarSlot,
  contentSlot,
  userMenu,
  className = "",
}) => {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = React.useState(() => {
    try {
      return localStorage.getItem("brokr_platform_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });

  const handleToggleCollapse = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("brokr_platform_sidebar_collapsed", String(next));
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };

  return (
    <div className={`w-screen h-screen flex bg-gray-50 overflow-hidden font-sans ${className}`}>
      <OrgNavigationSidebar
        agencyName="brokr."
        groups={navGroups}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleCollapse}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <OrgTopBar title={title} userMenu={userMenu} />

        <main className="flex-1 overflow-y-auto p-6 space-y-5 custom-scrollbar bg-gray-50">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-title text-[16px] sm:text-[15px] font-semibold text-brand-navy tracking-tight">
                {title}
              </h2>
              {subtitle && <p className="text-[12px] sm:text-xs text-gray-500 mt-0.5">{subtitle}</p>}
            </div>
            {toolbarSlot && <div className="flex items-center gap-3">{toolbarSlot}</div>}
          </div>

          <div>{contentSlot}</div>
        </main>
      </div>
    </div>
  );
};
