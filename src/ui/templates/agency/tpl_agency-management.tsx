import React from "react";
import { TplAgencyDashboard, TplAgencyDashboardProps } from "./tpl_agency-dashboard";

export interface TplAgencyManagementProps extends Omit<TplAgencyDashboardProps, "children"> {
  pageTitle: string;
  pageSubtitle?: string;
  toolbarActions?: React.ReactNode;
  filterSlot?: React.ReactNode;
  content: React.ReactNode;
}

export const TplAgencyManagement: React.FC<TplAgencyManagementProps> = ({
  pageTitle,
  pageSubtitle,
  toolbarActions,
  filterSlot,
  content,
  ...dashboardProps
}) => {
  return (
    <TplAgencyDashboard {...dashboardProps} headerTitle={pageTitle}>
      <div className="p-6 space-y-5 flex-1 flex flex-col">
        {/* Title & Toolbar Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-title text-[15px] sm:text-base font-semibold text-brand-navy tracking-tight">{pageTitle}</h2>
            {pageSubtitle && <p className="text-[12px] sm:text-xs text-gray-500 mt-0.5">{pageSubtitle}</p>}
          </div>

          {toolbarActions && (
            <div className="flex items-center gap-2.5 flex-wrap">{toolbarActions}</div>
          )}
        </div>

        {/* Filters Row */}
        {filterSlot && (
          <div className="p-3 bg-white border border-gray-200 rounded-xl shadow-xs flex items-center gap-3 flex-wrap">
            {filterSlot}
          </div>
        )}

        {/* Main Content (Table / Kanban / Grid) */}
        <div className="flex-1 min-h-0">{content}</div>
      </div>
    </TplAgencyDashboard>
  );
};
