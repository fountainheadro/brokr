import React, { useState } from "react";
import { OrgTopBar } from "../../organisms/common/org_top-bar";
import { OrgPlatformSidebar } from "../../organisms/platform/org_platform-sidebar";
import type { ResolvedPlatformRoute } from "../../../core/platform/cfg_platform-nav";

export interface TplPlatformDashboardProps {
  activeRoute: ResolvedPlatformRoute;
  headerTitle?: string;
  breadcrumbs?: React.ReactNode;
  sectionTabsBar?: React.ReactNode;
  subHeader?: React.ReactNode;
  metricsSlot?: React.ReactNode;
  contentSlot: React.ReactNode;
  userMenu?: React.ReactNode;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  pendingApprovalsCount?: number;
  aiAlertBadge?: string;
  className?: string;
}

export const TplPlatformDashboard: React.FC<TplPlatformDashboardProps> = ({
  activeRoute,
  headerTitle = "Sistem",
  breadcrumbs,
  sectionTabsBar,
  subHeader,
  metricsSlot,
  contentSlot,
  userMenu,
  searchValue,
  onSearchChange,
  pendingApprovalsCount = 0,
  aiAlertBadge,
  className = "",
}) => {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("brokr_platform_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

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
      {/* Dedicated Collapsible Sistem Sidebar */}
      <OrgPlatformSidebar
        activeRoute={activeRoute}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleCollapse}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        pendingApprovalsCount={pendingApprovalsCount}
        aiAlertBadge={aiAlertBadge}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <OrgTopBar
          title={headerTitle}
          breadcrumbs={breadcrumbs}
          onMobileMenuToggle={() => setIsMobileMenuOpen(true)}
          searchValue={searchValue}
          onSearchChange={onSearchChange}
          userMenu={userMenu}
        />
        {sectionTabsBar}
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
