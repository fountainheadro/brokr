import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, BarChart3, Loader2, RefreshCw, UserCheck, Users } from "lucide-react";
import type { AdminTeamMember } from "../../../core/agency/svc_admin-workspace-team";
import {
  EMPTY_AGENT_REPORT_DATE_FILTER,
  fetchAdminAgentReports,
  formatDateFilterLabel,
  type AgentReportDateFilter,
  type AgentReportRow,
  type AgentReportTransactionTab,
} from "../../../core/agency/svc_admin-workspace-reports";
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
import { OrgAdministrativAgentReportDetail } from "./org_admin-workspace-agent-report-detail";

type AgentReportSortKey =
  | "id"
  | "name"
  | "leads"
  | "convLeads"
  | "cereri"
  | "convCereri"
  | "proprietati"
  | "convProprietati";

export interface OrgAdministrativAgentReportsProps {
  tenantId?: string;
  onSelectMember: (member: AdminTeamMember) => void;
}

const TRANSACTION_TABS: SubmenuTabItem<AgentReportTransactionTab>[] = [
  { id: "Inchiriere", label: "Închirieri" },
  { id: "Vanzare", label: "Vânzări" },
];

function getRowAgentKey(row: AgentReportRow): string {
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

function renderConvertedCell(converted: number, nonConverted: number): React.ReactNode {
  const total = converted + nonConverted;
  const pct = total > 0 ? Math.round((converted / total) * 100) : 0;
  return (
    <span
      className="inline-flex items-baseline justify-end gap-1"
      title={
        total > 0
          ? `${converted} convertite din ${total} (${pct}%)`
          : "0 convertite"
      }
    >
      <span
        className={
          converted > 0 ? "font-semibold text-emerald-700" : "font-medium text-brand-navy"
        }
      >
        {converted}
      </span>
      {converted > 0 && (
        <span className="text-[12px] sm:text-[10px] font-normal text-gray-400">({pct}%)</span>
      )}
    </span>
  );
}

export const OrgAdministrativAgentReports: React.FC<OrgAdministrativAgentReportsProps> = React.memo(
  ({ tenantId, onSelectMember }) => {
    const scrollContainerRef = useRef<HTMLDivElement>(null);

    const [activeTransaction, setActiveTransaction] =
      useState<AgentReportTransactionTab>("Inchiriere");
    const [dateFilter, setDateFilter] = useState<AgentReportDateFilter>(
      EMPTY_AGENT_REPORT_DATE_FILTER
    );
    const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);

    const [rows, setRows] = useState<AgentReportRow[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [reloadTick, setReloadTick] = useState(0);

    const [selectedReportAgentKey, setSelectedReportAgentKey] = useState<string | null>(null);

    const [searchQuery, setSearchQuery] = useState("");
    const [sortState, setSortState] = useState<TableSortState<AgentReportSortKey> | null>(null);

    useEffect(() => {
      if (!tenantId) return;
      const controller = new AbortController();
      let active = true;

      setIsLoading(true);
      setLoadError(null);

      void (async () => {
        try {
          const payload = await fetchAdminAgentReports({
            tenantId,
            dateFrom: dateFilter.dateFrom,
            dateTo: dateFilter.dateTo,
            signal: controller.signal,
          });
          if (!active) return;
          setRows(payload.rows);
        } catch (err: any) {
          if (!active || err?.name === "AbortError") return;
          setLoadError(err?.message || "Eroare la încărcarea raportului pentru agenți.");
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

    const handleSort = useCallback((key: AgentReportSortKey) => {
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
      setSelectedReportAgentKey(null);
    }, []);

    const selectedReportRow = useMemo(() => {
      if (!selectedReportAgentKey) return null;
      return rows.find((r) => getRowAgentKey(r) === selectedReportAgentKey) || null;
    }, [rows, selectedReportAgentKey]);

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
          case "leads":
            return compareTableValues(countsA.leads, countsB.leads, sortState.direction);
          case "convLeads":
            return compareTableValues(countsA.convLeads, countsB.convLeads, sortState.direction);
          case "cereri":
            return compareTableValues(countsA.cereri, countsB.cereri, sortState.direction);
          case "convCereri":
            return compareTableValues(countsA.convCereri, countsB.convCereri, sortState.direction);
          case "proprietati":
            return compareTableValues(
              countsA.proprietati,
              countsB.proprietati,
              sortState.direction
            );
          case "convProprietati":
            return compareTableValues(
              countsA.convProprietati,
              countsB.convProprietati,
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
          <OrgAdministrativAgentReportDetail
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
        {/* Top bar identical to Administrativ > Echipă > Agenți */}
        <div className="bg-white border-b border-gray-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="font-title text-[17px] sm:text-[15px] font-semibold text-brand-navy truncate">
              Agenți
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

        {/* Submenu bar matching Contacte / Cereri (Închirieri / Vânzări tabs + Active Filter Tags + Filter Button) */}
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

        {/* Main table container identical to OrgAdministrativTeamTable */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar"
        >
          {isLoading ? (
            <div className="bg-white rounded-xl border border-gray-200 py-16 flex flex-col items-center justify-center gap-2.5 text-gray-500">
              <Loader2 size={20} className="animate-spin text-brand-gold" />
              <p className="text-[13px] sm:text-xs">Se calculează raportul pentru agenți...</p>
            </div>
          ) : loadError ? (
            <div className="bg-white rounded-xl border border-rose-200 p-8 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center">
                <AlertCircle size={18} />
              </div>
              <div className="space-y-1">
                <p className="text-[14px] sm:text-sm font-semibold text-gray-900">
                  Nu s-a putut încărca raportul agenților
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
                <Users size={20} />
              </div>
              <p className="text-[14px] sm:text-sm font-semibold text-brand-navy">
                {searchQuery.trim()
                  ? "Niciun agent nu corespunde căutării"
                  : "Nu există agenți înregistrați"}
              </p>
              <p className="text-[13px] sm:text-xs text-gray-500 max-w-sm">
                {searchQuery.trim()
                  ? "Încearcă un alt termen de căutare după ID sau nume."
                  : "Agenții adăugați în secțiunea Echipă vor apărea automat în acest tabel de rapoarte."}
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
                      label="Lead-uri"
                      sortKey="leads"
                      activeSort={sortState}
                      onSort={handleSort}
                      align="right"
                      compact
                    />
                    <AtmSortableTh
                      label="Conv. Lead-uri"
                      sortKey="convLeads"
                      activeSort={sortState}
                      onSort={handleSort}
                      align="right"
                      compact
                    />
                    <AtmSortableTh
                      label="Cereri"
                      sortKey="cereri"
                      activeSort={sortState}
                      onSort={handleSort}
                      align="right"
                      compact
                    />
                    <AtmSortableTh
                      label="Conv. Cereri"
                      sortKey="convCereri"
                      activeSort={sortState}
                      onSort={handleSort}
                      align="right"
                      compact
                    />
                    <AtmSortableTh
                      label="Proprietăți"
                      sortKey="proprietati"
                      activeSort={sortState}
                      onSort={handleSort}
                      align="right"
                      compact
                    />
                    <AtmSortableTh
                      label="Conv. Proprietăți"
                      sortKey="convProprietati"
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
                  colSpan={10}
                  scrollContainerRef={scrollContainerRef}
                  estimateRowHeight={56}
                  getItemKey={(entry, idx) =>
                    entry.member.id || entry.member.email || `agent-report-${idx}`
                  }
                  className="divide-y divide-gray-100"
                  renderRow={(row, _idx, rowRef) => {
                    const { member, displayId, counts } = row;
                    const rowKey = getRowAgentKey(row);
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
                        onClick={() => setSelectedReportAgentKey(rowKey)}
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

                        {/* 4. Lead-uri (orice status în afară de Convertit) */}
                        <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] tabular-nums font-medium text-brand-navy">
                          {txCounts.leads}
                        </td>

                        {/* 5. Conv. Lead-uri (status Convertit) */}
                        <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] tabular-nums">
                          {renderConvertedCell(txCounts.convLeads, txCounts.leads)}
                        </td>

                        {/* 6. Cereri (orice status în afară de Convertit) */}
                        <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] tabular-nums font-medium text-brand-navy">
                          {txCounts.cereri}
                        </td>

                        {/* 7. Conv. Cereri (status Convertit) */}
                        <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] tabular-nums">
                          {renderConvertedCell(txCounts.convCereri, txCounts.cereri)}
                        </td>

                        {/* 8. Proprietăți (orice status în afară de Convertite) */}
                        <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] tabular-nums font-medium text-brand-navy">
                          {txCounts.proprietati}
                        </td>

                        {/* 9. Conv. Proprietăți (status Convertite) */}
                        <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] tabular-nums">
                          {renderConvertedCell(txCounts.convProprietati, txCounts.proprietati)}
                        </td>

                        {/* 10. Acțiuni */}
                        <td
                          className="py-3 px-4 text-right whitespace-nowrap w-[1%] table-cell-actions"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setSelectedReportAgentKey(rowKey)}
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
  }
);

OrgAdministrativAgentReports.displayName = "OrgAdministrativAgentReports";
