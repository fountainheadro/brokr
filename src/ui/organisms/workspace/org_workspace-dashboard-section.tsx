import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, AlertCircle } from "lucide-react";
import type { AgencyNewsItem, AgentDashboardPayload } from "../../../core/news/typ_news";
import { dashboardService } from "../../../services/dashboardService";
import { isAbortError } from "../../../lib/apiAuth";
import type { CrmEntityNavItem } from "../../../components/Sidebar";
import type { TransactionSection } from "../../../services/leadsService";
import { OrgDashboardPlatformNewsRow } from "../dashboard/org_dashboard-platform-news-row";
import { OrgDashboardChartsRow } from "../dashboard/org_dashboard-charts-row";
import { OrgDashboardActivityRow } from "../dashboard/org_dashboard-activity-row";
import { OrgDashboardRecentRow } from "../dashboard/org_dashboard-recent-row";
import { OrgDashboardAgencyNewsRow } from "../dashboard/org_dashboard-agency-news-row";
import {
  useEntityNavigation,
  isMeaningfulPersonLabel,
} from "../../../core/crm/ctx_entity-navigation";

export interface OrgWorkspaceDashboardSectionProps {
  tenantId?: string;
  canManageAgencyNews: boolean;
  onOpenRecordById: (recordId: string) => void;
  onViewAllEntity: (entity: CrmEntityNavItem) => void;
  onOpenCalendar: () => void;
  onOpenMatching: (tx: TransactionSection) => void;
}

export const OrgWorkspaceDashboardSection: React.FC<OrgWorkspaceDashboardSectionProps> =
  React.memo(
    ({
      tenantId,
      canManageAgencyNews,
      onOpenRecordById,
      onViewAllEntity,
      onOpenCalendar,
      onOpenMatching,
    }) => {
      const entityNav = useEntityNavigation();
      const [payload, setPayload] = useState<AgentDashboardPayload | null>(null);
      const [isLoading, setIsLoading] = useState<boolean>(true);
      const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
      const [error, setError] = useState<string | null>(null);

      const loadDashboard = useCallback(
        async (isManualRefresh = false, signal?: AbortSignal) => {
          if (isManualRefresh) {
            setIsRefreshing(true);
          } else {
            setIsLoading(true);
          }
          setError(null);

          try {
            const data = await dashboardService.fetchAgentDashboard({ tenantId, signal });
            if (signal?.aborted) return;
            setPayload(data);
          } catch (err: any) {
            if (isAbortError(err) || signal?.aborted) return;
            setError(err?.message || "Nu s-au putut încărca datele pentru Dashboard.");
          } finally {
            if (!signal?.aborted) {
              setIsLoading(false);
              setIsRefreshing(false);
            }
          }
        },
        [tenantId]
      );

      useEffect(() => {
        const controller = new AbortController();
        void loadDashboard(false, controller.signal);
        return () => controller.abort();
      }, [loadDashboard]);

      useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | null = null;
        const handleCollectionUpdated = (event: Event) => {
          const col = (event as CustomEvent<{ collectionName?: string }>).detail?.collectionName;
          if (!col || ["leads", "activities", "viewings", "staff", "personal"].includes(col)) {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
              void loadDashboard(true);
            }, 400);
          }
        };
        window.addEventListener("brokr:crm-collection-updated", handleCollectionUpdated);
        return () => {
          if (timer) clearTimeout(timer);
          window.removeEventListener("brokr:crm-collection-updated", handleCollectionUpdated);
        };
      }, [loadDashboard]);

      const handleAgencyNewsChange = useCallback(
        (updater: (prev: AgencyNewsItem[]) => AgencyNewsItem[]) => {
          setPayload((prev) =>
            prev ? { ...prev, agencyNews: updater(prev.agencyNews) } : prev
          );
        },
        []
      );

      return (
        <div className="flex-1 h-full overflow-y-auto bg-gray-50 font-sans">
          <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-5 space-y-5">
            {/* Compact Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-title text-[24px] sm:text-[20px] font-bold text-brand-navy leading-tight">
                  Dashboard
                  {payload?.agentName ? (
                    <>
                      {" • "}
                      {entityNav.isAvailable && isMeaningfulPersonLabel(payload.agentName) ? (
                        <button
                          type="button"
                          onClick={() =>
                            entityNav.openStaff({
                              userId: payload.agentUid,
                              name: payload.agentName,
                            })
                          }
                          className="hover:text-brand-gold hover:underline cursor-pointer"
                          title={`Deschide detalii profil personal: ${payload.agentName}`}
                        >
                          {payload.agentName}
                        </button>
                      ) : (
                        payload.agentName
                      )}
                    </>
                  ) : (
                    ""
                  )}
                </h1>
                <p className="text-[14px] sm:text-[12px] text-gray-500 mt-0.5">
                  Situația portofoliului, priorităților și activităților tale curente
                </p>
              </div>

              <button
                type="button"
                disabled={isLoading || isRefreshing}
                onClick={() => void loadDashboard(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-gray-200 hover:border-gray-300 text-[14px] sm:text-[12px] font-medium text-brand-navy shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  size={13}
                  className={isRefreshing ? "animate-spin text-brand-gold" : "text-gray-500"}
                />
                <span>Actualizează</span>
              </button>
            </div>

            {/* Loading State */}
            {isLoading && !payload && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="h-[228px] bg-white border border-gray-200 rounded-lg animate-pulse p-4"
                    >
                      <div className="h-4 w-28 bg-gray-200 rounded mb-4" />
                      <div className="flex items-center gap-4 pt-3">
                        <div className="w-[128px] h-[128px] rounded-full border-[14px] border-gray-100 shrink-0" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3 bg-gray-100 rounded w-3/4" />
                          <div className="h-3 bg-gray-100 rounded w-2/3" />
                          <div className="h-3 bg-gray-100 rounded w-1/2" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="h-[340px] bg-white border border-gray-200 rounded-lg animate-pulse p-4"
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Error State */}
            {error && !payload && (
              <div className="bg-white border border-red-200 rounded-lg p-6 text-center max-w-md mx-auto my-10">
                <AlertCircle size={28} className="text-red-500 mx-auto mb-2" />
                <h2 className="font-title text-[17px] sm:text-[15px] font-bold text-brand-navy">
                  Nu s-au putut încărca datele
                </h2>
                <p className="text-[14px] sm:text-[12px] text-gray-600 mt-1 mb-4">{error}</p>
                <button
                  type="button"
                  onClick={() => void loadDashboard(false)}
                  className="px-4 py-2 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[14px] sm:text-[12px] font-semibold cursor-pointer"
                >
                  Reîncearcă
                </button>
              </div>
            )}

            {/* Exact Required 5-Row Dashboard Order (Rows 0 -> 4) */}
            {payload && (
              <>
                {error && (
                  <div className="bg-amber-50 border border-amber-200 rounded-md px-3.5 py-2 text-[14px] sm:text-[12px] text-amber-800 flex items-center justify-between gap-2">
                    <span>{error}</span>
                    <button
                      type="button"
                      onClick={() => void loadDashboard(true)}
                      className="font-semibold underline cursor-pointer"
                    >
                      Reîncearcă
                    </button>
                  </div>
                )}

                {/* Row 0: Știri platformă (latest 3, dismissible per session) */}
                <OrgDashboardPlatformNewsRow articles={payload.platformNews} />

                {/* Row 1: Lead-uri | Cereri | Proprietăți (Donut charts, independent filters) */}
                <OrgDashboardChartsRow
                  charts={payload.charts}
                  enabledVerticals={payload.enabledVerticals}
                />

                {/* Row 2: Atenție necesară | Ultimele Matching | Următoarele activități */}
                <OrgDashboardActivityRow
                  attentionItems={payload.attentionItems}
                  matching={payload.matching}
                  upcomingActivities={payload.upcomingActivities}
                  enabledVerticals={payload.enabledVerticals}
                  onOpenRecordById={onOpenRecordById}
                  onOpenCalendar={onOpenCalendar}
                  onOpenMatching={onOpenMatching}
                />

                {/* Row 3: Ultimele Lead-uri | Ultimele Cereri | Ultimele Proprietăți (latest 5 each) */}
                <OrgDashboardRecentRow
                  recentLeads={payload.recentLeads}
                  recentCereri={payload.recentCereri}
                  recentProperties={payload.recentProperties}
                  onOpenRecordById={onOpenRecordById}
                  onViewAllEntity={onViewAllEntity}
                />

                {/* Row 4: Știri agenție */}
                <OrgDashboardAgencyNewsRow
                  items={payload.agencyNews}
                  canManage={canManageAgencyNews}
                  tenantId={tenantId}
                  onItemsChange={handleAgencyNewsChange}
                />
              </>
            )}
          </div>
        </div>
      );
    }
  );

OrgWorkspaceDashboardSection.displayName = "OrgWorkspaceDashboardSection";
