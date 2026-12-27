import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, BarChart3, Headphones, Loader2, RefreshCw, UserCheck } from "lucide-react";
import type { AdminTeamMember } from "../../../core/agency/svc_admin-workspace-team";
import {
  EMPTY_AGENT_REPORT_DATE_FILTER,
  formatDateFilterLabel,
  type AgentReportDateFilter,
  type AgentReportTransactionTab,
} from "../../../core/agency/svc_admin-workspace-reports";
import {
  fetchAdminCallCenterReports,
  type CallCenterReportRow,
} from "../../../core/agency/svc_admin-workspace-call-center-reports";
import {
  AtmSortableTh,
  compareTableValues,
  toggleTableSort,
  type TableSortState,
} from "../../atoms/common/atm_sortable-th";
import { AtmInlineSearchInput } from "../../atoms/common/atm_inline-search-input";
import { MolPageSubmenuBar } from "../../molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs, type SubmenuTabItem } from "../../molecules/common/mol_submenu-tabs";
import { MolFilterTriggerButton } from "../../molecules/common/mol_filter-trigger-button";
import { ActiveFilterTagsBar, type BaseFilterTag } from "../../../components/ActiveFilterTagsBar";
import { VirtualizedTbody } from "../../../components/VirtualizedList";
import { OrgAdministrativAgentReportFilterDrawer } from "./org_admin-workspace-agent-report-filter-drawer";
import { OrgAdministrativCallCenterReportDetail } from "./org_admin-workspace-call-center-report-detail";

type CallCenterSortKey =
  | "id"
  | "name"
  | "solicitari"
  | "leads"
  | "distributedLeads"
  | "convertedSolicitari";

export interface OrgAdministrativCallCenterReportsProps {
  tenantId?: string;
  onSelectMember: (member: AdminTeamMember) => void;
}

const TRANSACTION_TABS: SubmenuTabItem<AgentReportTransactionTab>[] = [
  { id: "Inchiriere", label: "Închirieri" },
  { id: "Vanzare", label: "Vânzări" },
];

function getRowOperatorKey(row: CallCenterReportRow): string {
  return row.member.userId || row.member.id || row.member.email || row.displayId;
}

function getMemberInitials(member: AdminTeamMember): string {
  const first = member.firstName?.trim() || "";
  const last = member.lastName?.trim() || "";
  if (first && last) return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
  const clean = (member.name || member.email || "?").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function renderRatioCell(count: number, total: number, label: string): React.ReactNode {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <span
      className="inline-flex items-baseline justify-end gap-1"
      title={total > 0 ? `${count} ${label} din ${total} (${pct}%)` : `0 ${label}`}
    >
      <span
        className={
          count > 0 ? "font-semibold text-emerald-700" : "font-medium text-brand-navy"
        }
      >
        {count}
      </span>
      {count > 0 && (
        <span className="text-[12px] sm:text-[10px] font-normal text-gray-400">({pct}%)</span>
      )}
    </span>
  );
}

/**
 * Call Center reports overview table (`Administrativ -> Rapoarte -> Call Center`)
 * and operator report detail container, reusing the exact visual pattern of
 * `OrgAdministrativAgentReports`.
 */
export const OrgAdministrativCallCenterReports: React.FC<OrgAdministrativCallCenterReportsProps> =
  React.memo(({ tenantId, onSelectMember }) => {
    const scrollContainerRef = useRef<HTMLDivElement>(null);

    const [activeTransaction, setActiveTransaction] =
      useState<AgentReportTransactionTab>("Inchiriere");
    const [dateFilter, setDateFilter] = useState<AgentReportDateFilter>(
      EMPTY_AGENT_REPORT_DATE_FILTER
    );
    const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);

    const [rows, setRows] = useState<CallCenterReportRow[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [reloadTick, setReloadTick] = useState(0);

    const [selectedOperatorKey, setSelectedOperatorKey] = useState<string | null>(null);

    const [searchQuery, setSearchQuery] = useState("");
    const [sortState, setSortState] = useState<TableSortState<CallCenterSortKey> | null>(null);

    useEffect(() => {
      const handleSourcesChanged = () => setReloadTick((prev) => prev + 1);
      window.addEventListener("brokr:social-media-updated", handleSourcesChanged);
      return () => {
        window.removeEventListener("brokr:social-media-updated", handleSourcesChanged);
      };
    }, []);

    useEffect(() => {
      if (!tenantId) return;
      const controller = new AbortController();
      let active = true;

      setIsLoading(true);
      setLoadError(null);

      void (async () => {
        try {
          const payload = await fetchAdminCallCenterReports({
            tenantId,
            dateFrom: dateFilter.dateFrom,
            dateTo: dateFilter.dateTo,
            signal: controller.signal,
          });
          if (!active) return;
          setRows(payload.rows);
        } catch (err: any) {
          if (!active || err?.name === "AbortError") return;
          setLoadError(err?.message || "Eroare la încărcarea raportului Call Center.");
        } finally {
          if (active) setIsLoading(false);
        }
      })();

      return () => {
        active = false;
        controller.abort();
      };
    }, [tenantId, dateFilter.dateFrom, dateFilter.dateTo, reloadTick]);

    const handleRetry = useCallback(() => {
      setReloadTick((prev) => prev + 1);
    }, []);

    const handleSort = useCallback((key: CallCenterSortKey) => {
      setSortState((prev) => toggleTableSort(prev, key));
    }, []);

    const activeDateLabel = useMemo(() => formatDateFilterLabel(dateFilter), [dateFilter]);
    const activeFilterCount = activeDateLabel ? 1 : 0;

    const activeFilterTags = useMemo<BaseFilterTag[]>(() => {
      if (!activeDateLabel) return [];
      return [{ id: "date-range", label: activeDateLabel }];
    }, [activeDateLabel]);

    const handleRemoveFilterTag = useCallback(() => {
      setDateFilter({ ...EMPTY_AGENT_REPORT_DATE_FILTER });
    }, []);

    const handleToggleFilterDrawer = useCallback(() => {
      setIsFilterDrawerOpen((prev) => !prev);
    }, []);

    const handleCloseFilterDrawer = useCallback(() => {
      setIsFilterDrawerOpen(false);
    }, []);

    const handleApplyDateFilter = useCallback((next: AgentReportDateFilter) => {
      setDateFilter(next);
    }, []);

    const handleCloseReportDetail = useCallback(() => {
      setSelectedOperatorKey(null);
    }, []);

    const selectedReportRow = useMemo(() => {
      if (!selectedOperatorKey) return null;
      return rows.find((r) => getRowOperatorKey(r) === selectedOperatorKey) || null;
    }, [rows, selectedOperatorKey]);

    const filteredAndSorted = useMemo(() => {
      const q = searchQuery.trim().toLowerCase();
      const filtered = q
        ? rows.filter(({ member, displayId }) => {
            const haystack = [displayId, member.name, member.email, member.phone]
              .join(" ")
              .toLowerCase();
            return haystack.includes(q);
          })
        : rows;

      if (!sortState) return filtered;

      return [...filtered].sort((a, b) => {
        const countsA = a.counts[activeTransaction];
        const countsB = b.counts[activeTransaction];
        switch (sortState.key) {
          case "id":
            return compareTableValues(a.displayId, b.displayId, sortState.direction);
          case "name":
            return compareTableValues(a.member.name, b.member.name, sortState.direction);
          case "solicitari":
            return compareTableValues(countsA.solicitari, countsB.solicitari, sortState.direction);
          case "leads":
            return compareTableValues(countsA.leads, countsB.leads, sortState.direction);
          case "distributedLeads":
            return compareTableValues(
              countsA.distributedLeads,
              countsB.distributedLeads,
              sortState.direction
            );
          case "convertedSolicitari":
            return compareTableValues(
              countsA.convertedSolicitari,
              countsB.convertedSolicitari,
              sortState.direction
            );
          default:
            return 0;
        }
      });
    }, [rows, searchQuery, sortState, activeTransaction]);

    if (selectedReportRow) {
      return (
        <>
          <OrgAdministrativCallCenterReportDetail
            row={selectedReportRow}
            isLoading={isLoading}
            activeFilterTags={activeFilterTags}
            activeFilterCount={activeFilterCount}
            isFilterDrawerOpen={isFilterDrawerOpen}
            onRemoveFilterTag={handleRemoveFilterTag}
            onOpenFilterDrawer={handleToggleFilterDrawer}
            onBack={handleCloseReportDetail}
          />
          <OrgAdministrativAgentReportFilterDrawer
            isOpen={isFilterDrawerOpen}
            filter={dateFilter}
            onClose={handleCloseFilterDrawer}
            onApply={handleApplyDateFilter}
          />
        </>
      );
    }

    return (
      <div className="flex flex-col h-full bg-gray-50 overflow-hidden">
        {/* Top bar identical to Administrativ > Rapoarte > Agenți */}
        <div className="bg-white border-b border-gray-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="font-title text-[17px] sm:text-[15px] font-semibold text-brand-navy truncate">
              Call Center
            </h1>
            <span className="text-[14px] sm:text-[12px] text-gray-500 font-normal tabular-nums shrink-0">
              ({filteredAndSorted.length})
            </span>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto sm:min-w-[260px]">
            <AtmInlineSearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Caută după ID sau nume..."
              className="w-full"
            />
          </div>
        </div>

        {/* Submenu bar matching Agenți Reports */}
        <MolPageSubmenuBar surface="transparent">
          <MolSubmenuTabs<AgentReportTransactionTab>
            activeId={activeTransaction}
            onSelect={setActiveTransaction}
            tabs={TRANSACTION_TABS}
            weight="medium"
            className="flex items-center gap-2"
          />

          <div className="flex items-center justify-end gap-2 flex-1 min-w-0">
            <ActiveFilterTagsBar
              tags={activeFilterTags}
              onRemoveTag={handleRemoveFilterTag}
              onOpenDrawer={() => setIsFilterDrawerOpen(true)}
            />

            <MolFilterTriggerButton
              isOpen={isFilterDrawerOpen}
              activeCount={activeFilterCount}
              title="Filtrare perioadă"
              onClick={handleToggleFilterDrawer}
            />
          </div>
        </MolPageSubmenuBar>

        {/* Main table container identical to OrgAdministrativAgentReports */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar"
        >
          {isLoading ? (
            <div className="bg-white rounded-xl border border-gray-200 py-16 flex flex-col items-center justify-center gap-2.5 text-gray-500">
              <Loader2 size={20} className="animate-spin text-brand-gold" />
              <p className="text-[13px] sm:text-xs">Se calculează raportul Call Center...</p>
            </div>
          ) : loadError ? (
            <div className="bg-white rounded-xl border border-rose-200 p-8 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center">
                <AlertCircle size={18} />
              </div>
              <div className="space-y-1">
                <p className="text-[14px] sm:text-sm font-semibold text-gray-900">
                  Nu s-a putut încărca raportul Call Center
                </p>
                <p className="text-[13px] sm:text-xs text-gray-500 max-w-md">{loadError}</p>
              </div>
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-brand-navy text-white text-[13px] sm:text-xs font-medium hover:bg-brand-navy/90 transition-colors cursor-pointer"
              >
                <RefreshCw size={12} />
                <span>Reîncearcă</span>
              </button>
            </div>
          ) : filteredAndSorted.length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-200 py-16 px-6 flex flex-col items-center justify-center text-center gap-2">
              <div className="w-11 h-11 rounded-full bg-gray-100 text-gray-400 flex items-center justify-center mb-1">
                <Headphones size={20} />
              </div>
              <p className="text-[14px] sm:text-sm font-semibold text-brand-navy">
                {searchQuery.trim()
                  ? "Niciun operator nu corespunde căutării"
                  : "Nu există operatori Call Center înregistrați"}
              </p>
              <p className="text-[13px] sm:text-xs text-gray-500 max-w-sm">
                {searchQuery.trim()
                  ? "Încearcă un alt termen de căutare după ID sau nume."
                  : "Operatorii adăugați în secțiunea Echipă → Call Center vor apărea automat în acest tabel de rapoarte."}
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto shadow-xs">
              <table className="w-full table-auto text-left border-collapse text-[13px] sm:text-xs">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                    <AtmSortableTh
                      label="ID"
                      sortKey="id"
                      activeSort={sortState}
                      onSort={handleSort}
                      compact
                    />
                    <th className="py-3 px-4 whitespace-nowrap w-[1%] select-none">Poză</th>
                    <AtmSortableTh
                      label="Nume și Prenume"
                      sortKey="name"
                      activeSort={sortState}
                      onSort={handleSort}
                    />
                    <AtmSortableTh
                      label="Solicitări"
                      sortKey="solicitari"
                      activeSort={sortState}
                      onSort={handleSort}
                      align="right"
                      compact
                    />
                    <AtmSortableTh
                      label="Lead-uri"
                      sortKey="leads"
                      activeSort={sortState}
                      onSort={handleSort}
                      align="right"
                      compact
                    />
                    <AtmSortableTh
                      label="Distribuite"
                      sortKey="distributedLeads"
                      activeSort={sortState}
                      onSort={handleSort}
                      align="right"
                      compact
                    />
                    <AtmSortableTh
                      label="Conv. Lead-uri"
                      sortKey="convertedSolicitari"
                      activeSort={sortState}
                      onSort={handleSort}
                      align="right"
                      compact
                    />
                    <th className="py-3 px-4 text-right whitespace-nowrap w-[1%] select-none">
                      Acțiuni
                    </th>
                  </tr>
                </thead>

                <VirtualizedTbody
                  items={filteredAndSorted}
                  colSpan={8}
                  scrollContainerRef={scrollContainerRef}
                  estimateRowHeight={56}
                  getItemKey={(entry, idx) =>
                    entry.member.id || entry.member.email || `cc-report-${idx}`
                  }
                  className="divide-y divide-gray-100"
                  renderRow={(row, _idx, rowRef) => {
                    const { member, displayId, counts } = row;
                    const rowKey = getRowOperatorKey(row);
                    const isSuspended =
                      member.status === "suspended" || member.status === "revoked";
                    const txCounts = counts[activeTransaction];
                    const openMemberProfile = (e: React.MouseEvent) => {
                      e.stopPropagation();
                      onSelectMember({ ...member, staffId: member.staffId || displayId });
                    };

                    return (
                      <tr
                        ref={rowRef}
                        onClick={() => setSelectedOperatorKey(rowKey)}
                        className={`hover:bg-gray-50/70 transition-colors group cursor-pointer ${
                          isSuspended ? "opacity-75" : ""
                        }`}
                      >
                        {/* 1. ID */}
                        <td className="py-3 px-4 font-normal text-gray-900 tabular-nums whitespace-nowrap w-[1%]">
                          <button
                            type="button"
                            onClick={openMemberProfile}
                            title={`Vezi profilul lui ${member.name}`}
                            className="table-id-badge hover:bg-gray-200/80 hover:border-gray-300 hover:text-brand-navy transition-colors cursor-pointer"
                          >
                            <UserCheck size={11} className="text-gray-400 shrink-0" />
                            <span>{displayId.replace(/^#+/, "")}</span>
                          </button>
                        </td>

                        {/* 2. Poză */}
                        <td className="py-2.5 px-4 whitespace-nowrap w-[1%]">
                          <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-full overflow-hidden border border-gray-200 bg-brand-navy/5 flex items-center justify-center shrink-0">
                            {member.photoURL ? (
                              <img
                                src={member.photoURL}
                                alt={member.name}
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <span className="text-[13px] sm:text-[11px] font-semibold text-brand-navy uppercase select-none">
                                {getMemberInitials(member)}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* 3. Nume și Prenume */}
                        <td className="py-3 px-4 font-normal text-gray-900">
                          <div
                            className="flex items-center gap-2 min-w-0 max-w-[260px]"
                            title={member.name}
                          >
                            <button
                              type="button"
                              onClick={openMemberProfile}
                              className="table-cell-clamp font-medium text-brand-navy hover:text-brand-gold hover:underline text-left cursor-pointer"
                            >
                              {member.name}
                            </button>
                            {isSuspended && (
                              <span className="shrink-0 text-[12px] sm:text-[10px] font-medium px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                                Suspendat
                              </span>
                            )}
                            {member.isPendingInvite && !isSuspended && (
                              <span className="shrink-0 text-[12px] sm:text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                                Invitat
                              </span>
                            )}
                          </div>
                        </td>

                        {/* 4. Solicitări */}
                        <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] tabular-nums font-medium text-brand-navy">
                          {txCounts.solicitari}
                        </td>

                        {/* 5. Lead-uri */}
                        <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] tabular-nums font-medium text-brand-navy">
                          {txCounts.leads}
                        </td>

                        {/* 6. Distribuite */}
                        <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] tabular-nums">
                          {renderRatioCell(txCounts.distributedLeads, txCounts.leads, "distribuite")}
                        </td>

                        {/* 7. Conv. Lead-uri (Solicitări cu Lead creat) */}
                        <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] tabular-nums">
                          {renderRatioCell(
                            txCounts.convertedSolicitari,
                            txCounts.solicitari,
                            "convertite în Lead"
                          )}
                        </td>

                        {/* 8. Acțiuni */}
                        <td
                          className="py-3 px-4 text-right whitespace-nowrap w-[1%] table-cell-actions"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setSelectedOperatorKey(rowKey)}
                              title="Detalii"
                              aria-label={`Detalii raport ${member.name}`}
                              className="p-1.5 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                            >
                              <BarChart3 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }}
                />
              </table>
            </div>
          )}
        </div>

        <OrgAdministrativAgentReportFilterDrawer
          isOpen={isFilterDrawerOpen}
          filter={dateFilter}
          onClose={handleCloseFilterDrawer}
          onApply={handleApplyDateFilter}
        />
      </div>
    );
  });

OrgAdministrativCallCenterReports.displayName = "OrgAdministrativCallCenterReports";
