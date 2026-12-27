import React, { useState } from "react";
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronRight,
  Cpu,
  User as UserIcon,
  XCircle,
} from "lucide-react";
import {
  type AiErrorAgencyGroup,
} from "../../../core/telemetry/typ_ai-usage-events";
import { formatDateTimeRo } from "./org_platform-ai-usage-tables";

interface OrgPlatformAiErrorLogsProps {
  groups: AiErrorAgencyGroup[];
  totalErrorsCount: number;
  isLoading: boolean;
  onJumpToMonitor?: () => void;
}

export const OrgPlatformAiErrorLogs: React.FC<OrgPlatformAiErrorLogsProps> = ({
  groups,
  totalErrorsCount,
  isLoading,
  onJumpToMonitor,
}) => {
  const [collapsedTenants, setCollapsedTenants] = useState<Record<string, boolean>>({});

  const toggleTenant = (tenantId: string) => {
    setCollapsedTenants((prev) => ({ ...prev, [tenantId]: !prev[tenantId] }));
  };

  const totalRateLimited = groups.reduce((acc, g) => acc + g.rateLimitedCount, 0);
  const totalOtherErrors = groups.reduce((acc, g) => acc + g.otherErrorsCount, 0);
  const totalAffectedAgents = groups.reduce((acc, g) => acc + g.affectedAgentsCount, 0);

  return (
    <div className="space-y-4">
      {/* Error Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[12px] sm:text-[11px] font-medium text-gray-500">Total Erori AI</div>
          <div className="mt-1 text-[23px] sm:text-2xl font-semibold font-mono tabular-nums text-brand-navy">
            {totalErrorsCount.toLocaleString("ro-RO")}
          </div>
          <div className="text-[12px] sm:text-[11px] text-gray-400 mt-0.5">În intervalul și filtrele curente</div>
        </div>

        <div className="bg-white border border-amber-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[12px] sm:text-[11px] font-medium text-amber-800 flex items-center gap-1.5">
            <AlertTriangle size={12} />
            Limite Gemini (429 / Cotă)
          </div>
          <div className="mt-1 text-[23px] sm:text-2xl font-semibold font-mono tabular-nums text-amber-700">
            {totalRateLimited.toLocaleString("ro-RO")}
          </div>
          <div className="text-[12px] sm:text-[11px] text-amber-700/80 mt-0.5">
            Solicitări blocate temporar pe limită
          </div>
        </div>

        <div className="bg-white border border-red-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[12px] sm:text-[11px] font-medium text-red-700 flex items-center gap-1.5">
            <XCircle size={12} />
            Alte Erori API
          </div>
          <div className="mt-1 text-[23px] sm:text-2xl font-semibold font-mono tabular-nums text-red-700">
            {totalOtherErrors.toLocaleString("ro-RO")}
          </div>
          <div className="text-[12px] sm:text-[11px] text-red-600/80 mt-0.5">
            Timeout, cheie invalidă sau eroare upstream
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="text-[12px] sm:text-[11px] font-medium text-gray-500">Agenții & Agenți Afectați</div>
            <div className="mt-1 text-[23px] sm:text-2xl font-semibold font-mono tabular-nums text-brand-navy">
              {groups.length}{" "}
              <span className="text-[13px] sm:text-sm font-normal text-gray-400">
                / {totalAffectedAgents} agenți
              </span>
            </div>
          </div>
          {onJumpToMonitor && totalRateLimited > 0 && (
            <button
              type="button"
              onClick={onJumpToMonitor}
              className="mt-2 text-[12px] sm:text-[11px] font-semibold text-brand-navy hover:text-brand-gold text-left cursor-pointer transition-colors"
            >
              Verifică tokeni & plăți Gemini →
            </button>
          )}
        </div>
      </div>

      {/* Hierarchical Agency > Agent Error Logs */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle size={14} className="text-amber-600" />
            <h3 className="font-title text-[13px] sm:text-[12px] font-semibold text-brand-navy">
              Jurnal Erori AI — Grupat pe Agenție › Agent
            </h3>
          </div>
          <span className="text-[12px] sm:text-[11px] text-gray-500">
            Include limitele Gemini (429) și erorile de generare imagini / text
          </span>
        </div>

        {isLoading ? (
          <div className="py-10 text-center text-[12px] sm:text-xs text-gray-400">
            Se încarcă jurnalul de erori AI...
          </div>
        ) : groups.length === 0 ? (
          <div className="py-10 text-center text-[12px] sm:text-xs text-gray-500">
            Nu există erori AI înregistrate pentru filtrele curente. Toate apelurile recente au reușit.
          </div>
        ) : (
          <div className="divide-y divide-gray-200">
            {groups.map((agency) => {
              const isCollapsed = Boolean(collapsedTenants[agency.tenantId]);
              return (
                <div key={agency.tenantId} className="bg-white">
                  {/* Agency Header Row */}
                  <button
                    type="button"
                    onClick={() => toggleTenant(agency.tenantId)}
                    className="w-full px-4 py-3 bg-gray-50/50 hover:bg-gray-100/70 transition-colors flex flex-wrap items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isCollapsed ? (
                        <ChevronRight size={15} className="text-gray-400 shrink-0" />
                      ) : (
                        <ChevronDown size={15} className="text-gray-500 shrink-0" />
                      )}
                      <Building2 size={15} className="text-brand-gold shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[12px] sm:text-xs font-semibold text-brand-navy truncate">
                          {agency.agencyName}
                        </div>
                        <div className="text-[11px] sm:text-[10px] font-mono text-gray-400">
                          {agency.tenantId} · {agency.affectedAgentsCount}{" "}
                          {agency.affectedAgentsCount === 1 ? "agent afectat" : "agenți afectați"}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-[12px] sm:text-[11px] shrink-0">
                      {agency.rateLimitedCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-medium font-mono tabular-nums">
                          <AlertTriangle size={11} />
                          {agency.rateLimitedCount} × Limită 429
                        </span>
                      )}
                      {agency.otherErrorsCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 font-medium font-mono tabular-nums">
                          <XCircle size={11} />
                          {agency.otherErrorsCount} × Eroare
                        </span>
                      )}
                      <span className="text-[11px] sm:text-[10px] font-mono text-gray-400 tabular-nums">
                        Ultima: {formatDateTimeRo(agency.lastErrorAt)}
                      </span>
                    </div>
                  </button>

                  {/* Nested Agents inside Agency */}
                  {!isCollapsed && (
                    <div className="divide-y divide-gray-100 border-t border-gray-100 pl-6 pr-4 py-2 bg-white space-y-2">
                      {agency.agents.map((agent) => (
                        <div
                          key={agent.agentKey}
                          className="border border-gray-200 rounded-lg overflow-hidden"
                        >
                          {/* Agent Sub-header */}
                          <div className="px-3.5 py-2.5 bg-slate-50/70 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-6 h-6 rounded-md bg-brand-navy/10 text-brand-navy flex items-center justify-center shrink-0">
                                <UserIcon size={12} />
                              </div>
                              <div className="min-w-0">
                                <div className="text-[12px] sm:text-xs font-semibold text-brand-navy truncate">
                                  {agent.agentName}
                                </div>
                                {agent.agentEmail && (
                                  <div className="text-[11px] sm:text-[10px] text-gray-500 truncate">
                                    {agent.agentEmail}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 text-[12px] sm:text-[11px]">
                              <span className="font-mono tabular-nums text-gray-600">
                                {agent.errorCount}{" "}
                                {agent.errorCount === 1 ? "incident" : "incidente"}
                              </span>
                              {agent.rateLimitedCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100/80 text-amber-900 font-mono text-[11px] sm:text-[10px] font-medium">
                                  {agent.rateLimitedCount} limită 429
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Individual Error Entries under this Agent */}
                          <div className="divide-y divide-gray-100">
                            {agent.events.map((ev) => {
                              const isRateLimit = ev.status === "rate_limited";
                              const displayMsg =
                                ev.errorMessage ||
                                (isRateLimit
                                  ? "Limita de solicitări Gemini a fost atinsă temporar. Reîncercați peste câteva momente."
                                  : ev.errorCode || "Eroare la apelul AI");
                              return (
                                <div
                                  key={ev.id}
                                  className="px-3.5 py-2.5 flex flex-col md:flex-row md:items-start md:justify-between gap-2 text-[12px] sm:text-xs hover:bg-gray-50/50 transition-colors"
                                >
                                  <div className="space-y-1 min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] sm:text-[10px] font-semibold border ${
                                          isRateLimit
                                            ? "bg-amber-50 text-amber-800 border-amber-200"
                                            : "bg-red-50 text-red-700 border-red-200"
                                        }`}
                                      >
                                        {isRateLimit ? (
                                          <AlertTriangle size={10} />
                                        ) : (
                                          <XCircle size={10} />
                                        )}
                                        {isRateLimit ? "Limită 429" : "Eroare"}
                                        {ev.httpStatus ? ` (${ev.httpStatus})` : ""}
                                      </span>
                                      <span className="px-2 py-0.5 rounded bg-slate-100 text-brand-navy font-medium text-[11px] sm:text-[10px]">
                                        {ev.featureLabel}
                                      </span>
                                      <span className="inline-flex items-center gap-1 font-mono text-[11px] sm:text-[10px] text-gray-500">
                                        <Cpu size={10} />
                                        {ev.model}
                                      </span>
                                      {ev.propertyId && (
                                        <span className="font-mono text-[11px] sm:text-[10px] text-gray-500">
                                          Proprietate #{ev.propertyId}
                                        </span>
                                      )}
                                      {ev.errorCode && (
                                        <span className="font-mono text-[11px] sm:text-[10px] text-gray-400">
                                          [{ev.errorCode}]
                                        </span>
                                      )}
                                    </div>
                                    <p
                                      className={`text-[12px] sm:text-xs leading-snug ${
                                        isRateLimit
                                          ? "text-amber-950 font-medium"
                                          : "text-red-800 font-medium"
                                      }`}
                                    >
                                      {displayMsg}
                                    </p>
                                  </div>

                                  <div className="text-[12px] sm:text-[11px] font-mono tabular-nums text-gray-500 whitespace-nowrap shrink-0">
                                    {formatDateTimeRo(ev.createdAt)}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
