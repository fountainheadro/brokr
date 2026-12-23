import React from "react";
import { OrgNavigationSidebar, NavGroup } from "../../organisms/common/org_navigation-sidebar";
import { OrgTopBar } from "../../organisms/common/org_top-bar";
import { MolWorkspaceAreaSwitcher } from "../../molecules/common/mol_workspace-area-switcher";

export interface TplPlatformDashboardProps {
  navGroups: NavGroup[];
  headerTitle?: string;
  subHeader?: React.ReactNode;
  metricsSlot?: React.ReactNode;
  contentSlot: React.ReactNode;
  userMenu?: React.ReactNode;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  onBrandClick?: () => void;
  className?: string;
}

export const TplPlatformDashboard: React.FC<TplPlatformDashboardProps> = ({
  navGroups,
  headerTitle = "Platform Super Admin",
  subHeader,
  metricsSlot,
  contentSlot,
  userMenu,
  searchValue,
  onSearchChange,
  onBrandClick,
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
      {/* Sidebar */}
      <OrgNavigationSidebar
        agencyName="brokr."
        groups={navGroups}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleCollapse}
        onBrandClick={onBrandClick}
        headerRightSlot={<MolWorkspaceAreaSwitcher currentArea="sistem" />}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <OrgTopBar
          title={headerTitle}
          searchValue={searchValue}
          onSearchChange={onSearchChange}
          userMenu={userMenu}
        />
        {subHeader}

        <main className="flex-1 overflow-y-auto p-6 space-y-5 custom-scrollbar bg-gray-50">
          {metricsSlot && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {metricsSlot}
            </div>
          )}

          <div>{contentSlot}</div>
        </main>
      </div>
    </div>
  );
};
