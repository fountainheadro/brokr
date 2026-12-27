import React from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Cpu,
  User as UserIcon,
  XCircle,
} from "lucide-react";
import { VirtualizedTbody } from "../../../components/VirtualizedList";
import {
  type AiAgencyBreakdownRow,
  type AiFeatureTabId,
  type AiUsageEventRecord,
} from "../../../core/telemetry/typ_ai-usage-events";

export function formatUsd(amount: number): string {
  const safe = Number.isFinite(amount) && amount > 0 ? amount : 0;
  if (safe === 0) return "$0.00";
  if (safe < 0.01) return `$${safe.toFixed(4)}`;
  if (safe < 1) return `$${safe.toFixed(4)}`;
  return `$${safe.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })}`;
}

export function formatTokenCount(tokens: number): string {
  const safe = Number.isFinite(tokens) && tokens > 0 ? Math.floor(tokens) : 0;
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(2)}M`;
  if (safe >= 10_000) return `${(safe / 1_000).toFixed(1)}k`;
  return safe.toLocaleString("ro-RO");
}

export function formatDateTimeRo(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ro-RO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatDurationMs(ms?: number): string | null {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return null;
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

interface AgencyBreakdownProps {
  rows: AiAgencyBreakdownRow[];
  selectedTenantId: string;
  onSelectTenant: (tenantId: string) => void;
  isLoading: boolean;
}

export const OrgPlatformAiAgencyBreakdown: React.FC<AgencyBreakdownProps> = ({
  rows,
  selectedTenantId,
  onSelectTenant,
  isLoading,
}) => {
  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
      <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Building2 size={14} className="text-brand-gold" />
          <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
            Consum per Agenție ({rows.length})
          </h3>
        </div>
        <span className="text-[13px] sm:text-[11px] text-gray-500">
          Click pe o agenție pentru a filtra jurnalul de jos
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px] sm:text-xs">
          <thead className="bg-gray-50/80 border-b border-gray-200 text-gray-500 font-semibold text-[13px] sm:text-[11px]">
            <tr>
              <th className="py-2.5 px-4 font-semibold">Agenție</th>
              <th className="py-2.5 px-4 text-right font-semibold">Solicitări</th>
              <th className="py-2.5 px-4 text-right font-semibold">Agenți unici</th>
              <th className="py-2.5 px-4 text-right font-semibold">Tokeni (In / Out)</th>
              <th className="py-2.5 px-4 font-semibold">Model principal</th>
              <th className="py-2.5 px-4 text-right font-semibold">Cost (USD)</th>
              <th className="py-2.5 px-4 text-right font-semibold">Ultima utilizare</th>
            </tr>
          </thead>
          {isLoading ? (
            <tbody className="divide-y divide-gray-100 text-gray-500">
              <tr>
                <td colSpan={7} className="py-6 text-center text-gray-400">
                  Se încarcă sumarul pe agenții...
                </td>
              </tr>
            </tbody>
          ) : rows.length === 0 ? (
            <tbody className="divide-y divide-gray-100 text-gray-500">
              <tr>
                <td colSpan={7} className="py-6 text-center text-gray-400">
                  Nu există consum AI înregistrat pentru filtrele selectate.
                </td>
              </tr>
            </tbody>
          ) : (
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {rows.map((row) => {
                const isSelected = selectedTenantId === row.tenantId;
                return (
                  <tr
                    key={row.tenantId}
                    onClick={() =>
                      onSelectTenant(isSelected ? "all" : row.tenantId)
                    }
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-amber-50/60 hover:bg-amber-50"
                        : "hover:bg-gray-50/70"
                    }`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-brand-navy flex items-center gap-2">
                        <span>{row.agencyName}</span>
                        {isSelected && (
                          <span className="text-[12px] sm:text-[10px] font-medium px-1.5 py-0.5 rounded bg-brand-navy text-white">
                            Filtrat
                          </span>
                        )}
                      </div>
                      <div className="text-[12px] sm:text-[10px] font-mono text-gray-400">
                        {row.tenantId}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-brand-navy">
                      {row.requestsCount.toLocaleString("ro-RO")}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-gray-600">
                      {row.uniqueAgentsCount}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      <div className="font-medium text-brand-navy">
                        {formatTokenCount(row.totalTokens)}
                      </div>
                      <div className="text-[12px] sm:text-[10px] text-gray-400">
                        {formatTokenCount(row.promptTokens)} in /{" "}
                        {formatTokenCount(row.outputTokens)} out
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[13px] sm:text-[11px] text-gray-600">
                      {row.topModel}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {formatUsd(row.costUsd)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-[13px] sm:text-[11px] text-gray-500 font-mono tabular-nums whitespace-nowrap">
                      {formatDateTimeRo(row.lastUsedAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          )}
        </table>
      </div>
    </div>
  );
};

interface EventsLedgerProps {
  events: AiUsageEventRecord[];
  totalMatchingEvents: number;
  activeFeature: AiFeatureTabId;
  isLoading: boolean;
}

export const OrgPlatformAiEventsLedger: React.FC<EventsLedgerProps> = ({
  events,
  totalMatchingEvents,
  activeFeature,
  isLoading,
}) => {
  const showFeatureColumn = activeFeature === "all";
  const colSpan = showFeatureColumn ? 8 : 7;

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
      <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock size={14} className="text-brand-gold" />
          <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
            Jurnal Detaliat Utilizare AI
          </h3>
        </div>
        <span className="text-[13px] sm:text-[11px] text-gray-500 font-mono tabular-nums">
          Afișate {events.length.toLocaleString("ro-RO")} din{" "}
          {totalMatchingEvents.toLocaleString("ro-RO")} evenimente
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px] sm:text-xs">
          <thead className="bg-gray-50/80 border-b border-gray-200 text-gray-500 font-semibold text-[13px] sm:text-[11px]">
            <tr>
              <th className="py-2.5 px-4 font-semibold">Când</th>
              <th className="py-2.5 px-4 font-semibold">Agenție</th>
              <th className="py-2.5 px-4 font-semibold">Agent</th>
              {showFeatureColumn && (
                <th className="py-2.5 px-4 font-semibold">Funcționalitate</th>
              )}
              <th className="py-2.5 px-4 font-semibold">Model / Mod</th>
              <th className="py-2.5 px-4 text-right font-semibold">Tokeni</th>
              <th className="py-2.5 px-4 text-right font-semibold">Cost (USD)</th>
              <th className="py-2.5 px-4 text-right font-semibold">Status</th>
            </tr>
          </thead>

          {isLoading ? (
            <tbody className="divide-y divide-gray-100 text-gray-500">
              <tr>
                <td colSpan={colSpan} className="py-10 text-center text-gray-400">
                  Se încarcă istoricul apelurilor AI...
                </td>
              </tr>
            </tbody>
          ) : events.length === 0 ? (
            <tbody className="divide-y divide-gray-100 text-gray-500">
              <tr>
                <td colSpan={colSpan} className="py-10 text-center text-gray-400">
                  Niciun apel AI înregistrat în această secțiune pentru filtrele curente.
                </td>
              </tr>
            </tbody>
          ) : (
            <VirtualizedTbody
              items={events}
              colSpan={colSpan}
              estimateRowHeight={56}
              getItemKey={(ev) => ev.id}
              className="divide-y divide-gray-100 text-gray-700 font-normal"
              renderRow={(ev, _idx, rowRef) => {
                const durationLabel = formatDurationMs(ev.durationMs);
                return (
                  <tr
                    ref={rowRef}
                    className="hover:bg-gray-50/70 transition-colors"
                  >
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="font-mono text-[13px] sm:text-[11px] text-brand-navy tabular-nums">
                        {formatDateTimeRo(ev.createdAt)}
                      </div>
                      {durationLabel && (
                        <div className="text-[12px] sm:text-[10px] font-mono text-gray-400">
                          {durationLabel}
                          {ev.propertyId ? ` · #${ev.propertyId}` : ""}
                        </div>
                      )}
                      {!durationLabel && ev.propertyId && (
                        <div className="text-[12px] sm:text-[10px] font-mono text-gray-400">
                          #{ev.propertyId}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-brand-navy leading-snug">
                        {ev.agencyName}
                      </div>
                      <div className="text-[12px] sm:text-[10px] font-mono text-gray-400">
                        {ev.tenantId}
                      </div>
                    </td>

                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-1.5 text-brand-navy font-medium">
                        <UserIcon size={12} className="text-gray-400 shrink-0" />
                        <span className="truncate max-w-[180px]">
                          {ev.agentName || "Agent"}
                        </span>
                      </div>
                      {ev.agentEmail && (
                        <div className="text-[12px] sm:text-[10px] text-gray-400 truncate max-w-[200px]">
                          {ev.agentEmail}
                        </div>
                      )}
                    </td>

                    {showFeatureColumn && (
                      <td className="py-2.5 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-brand-navy font-medium text-[13px] sm:text-[11px] whitespace-nowrap">
                          {ev.featureLabel}
                        </span>
                      </td>
                    )}

                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-1.5 font-mono text-[13px] sm:text-[11px] text-gray-700">
                        <Cpu size={11} className="text-gray-400 shrink-0" />
                        <span className="truncate max-w-[190px]">{ev.model}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        {ev.isBatch ? (
                          <span className="text-[12px] sm:text-[10px] font-medium px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Batch -50%
                          </span>
                        ) : (
                          <span className="text-[12px] sm:text-[10px] text-gray-400">
                            Realtime
                          </span>
                        )}
                        {!ev.usedExactMetadata && ev.status === "success" && (
                          <span className="text-[12px] sm:text-[10px] text-gray-400">
                            · est.
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-brand-navy">
                        {formatTokenCount(ev.totalTokens)}
                      </div>
                      <div className="text-[12px] sm:text-[10px] text-gray-400">
                        {formatTokenCount(ev.promptTokens)} in /{" "}
                        {formatTokenCount(ev.outputTokens)} out
                      </div>
                    </td>

                    <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          ev.costUsd > 0 ? "text-emerald-700" : "text-gray-400"
                        }`}
                      >
                        {formatUsd(ev.costUsd)}
                      </span>
                    </td>

                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="flex flex-col items-end gap-0.5">
                        {ev.status === "success" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[12px] sm:text-[10px] font-medium">
                            <CheckCircle2 size={11} />
                            OK
                          </span>
                        ) : ev.status === "rate_limited" ? (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[12px] sm:text-[10px] font-medium"
                            title={
                              ev.errorMessage ||
                              "Limita de solicitări Gemini a fost atinsă temporar."
                            }
                          >
                            <AlertTriangle size={11} />
                            Limită 429
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 text-[12px] sm:text-[10px] font-medium"
                            title={ev.errorMessage || ev.errorCode || "Eroare API"}
                          >
                            <XCircle size={11} />
                            Eroare
                          </span>
                        )}
                        {ev.status !== "success" && ev.errorMessage && (
                          <span
                            className="text-[12px] sm:text-[10px] text-gray-500 max-w-[220px] truncate"
                            title={ev.errorMessage}
                          >
                            {ev.errorMessage}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              }}
            />
          )}
        </table>
      </div>
    </div>
  );
};
