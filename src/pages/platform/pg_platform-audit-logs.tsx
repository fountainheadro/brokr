import React, { useEffect, useState } from "react";
import { CheckCircle2, AlertCircle } from "lucide-react";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { MolPageSubmenuBar } from "../../ui/molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs } from "../../ui/molecules/common/mol_submenu-tabs";
import { PlatformAuditLogEntry } from "../../core/platform/typ_platform-admin";
import { useAuth } from "../../core/auth/ctx_auth";
import { VirtualizedTbody } from "../../components/VirtualizedList";

const AUDIT_ACTION_TABS = [
  { id: "all", label: "Toate Acțiunile" },
  { id: "agency_suspended", label: "Suspendări" },
  { id: "agency_reactivated", label: "Reactivări" },
  { id: "agency_note_added", label: "Note Agenție" },
  { id: "platform_settings_updated", label: "Setări Platformă" },
] as const;

export const PgPlatformAuditLogs: React.FC = () => {
  const { user } = useAuth();
  const [logs, setLogs] = useState<PlatformAuditLogEntry[]>([]);
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    async function loadAuditLogs() {
      if (!user) return;
      try {
        const token = await user.getIdToken();
        let url = "/api/platform/audit-logs?limit=50";
        if (actionFilter !== "all") url += `&action=${encodeURIComponent(actionFilter)}`;

        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success) setLogs(json.data);
        }
      } catch (err) {
        console.error("Failed to load audit logs:", err);
      } finally {
        setIsLoading(false);
      }
    }

    loadAuditLogs();
  }, [user, actionFilter]);

  return (
    <CmpPlatformLayout
      title="Jurnal de Audit Platformă"
      subHeader={
        <MolPageSubmenuBar>
          <MolSubmenuTabs
            tabs={AUDIT_ACTION_TABS}
            activeId={actionFilter}
            onSelect={setActionFilter}
            className="flex items-center gap-2 shrink-0 overflow-x-auto no-scrollbar"
          />
          <span className="text-[13px] sm:text-[11px] font-medium text-gray-500 tabular-nums shrink-0">
            {logs.length} înregistrări
          </span>
        </MolPageSubmenuBar>
      }
    >
      <div className="space-y-4">
        {/* Audit Log Table */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-x-auto shadow-xs">
          <table className="w-full table-auto text-left text-[13px] sm:text-xs border-collapse">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                <th className="py-3 px-4 whitespace-nowrap w-[1%]">Dată & Oră</th>
                <th className="py-3 px-4">Utilizator Actor</th>
                <th className="py-3 px-4 whitespace-nowrap w-[1%]">Acțiune Executată</th>
                <th className="py-3 px-4">Țintă</th>
                <th className="py-3 px-4">Detalii</th>
                <th className="py-3 px-4 whitespace-nowrap w-[1%]">Rezultat</th>
              </tr>
            </thead>
            {isLoading ? (
              <tbody className="divide-y divide-gray-100 text-gray-700 font-normal">
                <tr>
                  <td colSpan={6} className="py-10 text-center text-gray-400">
                    Se încarcă jurnalul de audit...
                  </td>
                </tr>
              </tbody>
            ) : logs.length === 0 ? (
              <tbody className="divide-y divide-gray-100 text-gray-700 font-normal">
                <tr>
                  <td colSpan={6} className="py-10 text-center text-gray-400">
                    Nicio înregistrare de audit găsită.
                  </td>
                </tr>
              </tbody>
            ) : (
              <VirtualizedTbody
                items={logs}
                colSpan={6}
                estimateRowHeight={52}
                getItemKey={(log) => log.id}
                className="divide-y divide-gray-100 text-gray-700 font-normal"
                renderRow={(log, _idx, rowRef) => (
                  <tr ref={rowRef} className="hover:bg-gray-50/70 transition-colors group">
                    <td className="py-3 px-4 font-sans tabular-nums font-normal text-[13px] sm:text-[11px] text-gray-500 whitespace-nowrap w-[1%]">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <div className="max-w-[220px]">
                        <span className="font-semibold text-brand-navy block truncate" title={log.actorEmail}>{log.actorEmail}</span>
                        <span className="text-[12px] sm:text-[10px] text-gray-400 uppercase font-sans font-normal block truncate">{log.actorRole}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                      <span className="px-2 py-0.5 leading-none rounded text-[12px] sm:text-[10px] font-medium bg-brand-gold/15 border border-brand-gold/30 text-brand-navy font-sans">
                        {log.action.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-normal text-gray-800">
                      <div className="table-cell-clamp max-w-[220px]" title={log.targetName || log.targetId}>
                        {log.targetName || log.targetId}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-gray-600 font-normal">
                      <div
                        className="table-cell-clamp max-w-[260px]"
                        title={log.details ? JSON.stringify(log.details) : undefined}
                      >
                        {log.details ? JSON.stringify(log.details) : "—"}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 leading-none rounded text-[12px] sm:text-[10px] font-medium ${
                          log.result === "success"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-red-50 text-red-700 border border-red-200"
                        }`}
                      >
                        {log.result === "success" ? <CheckCircle2 size={11} /> : <AlertCircle size={11} />}
                        <span>{log.result}</span>
                      </span>
                    </td>
                  </tr>
                )}
              />
            )}
          </table>
        </div>
      </div>
    </CmpPlatformLayout>
  );
};
