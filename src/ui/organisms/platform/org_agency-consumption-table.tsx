import React, { useMemo, useState } from "react";
import { Search, ArrowUpDown, RotateCcw, Loader2 } from "lucide-react";

export interface AgencyConsumptionRow {
  tenantId: string;
  agencyName: string;
  subdomain: string;
  status: string;
  activeAgents: number;
  activeUsers24h: number;
  apiRequests: number;
  api4xx: number;
  api5xx: number;
  p95LatencyMs: number;
  aiRequests: number;
  aiPromptTokens: number;
  aiOutputTokens: number;
  aiTokensUsed: number;
  aiTokenLimit: number;
  estimatedAiCostEur: number;
  topModel: string;
  storageMb: number;
  storageFilesCount: number;
  outboxPendingOrRetryable: number;
  outboxDeadLetter: number;
  portalEnabledProviders: string[];
  portalPublished: number;
  portalErrors: number;
  workload?: {
    activeTotal: number;
    queuedTotal: number;
    maxConcurrentJobs: number;
    maxConcurrentScrapes: number;
    jobTimeoutSec: number;
    scrapeJobs: number;
    monthlyScrapes: number;
    imageJobs: number;
    monthlyImageJobs: number;
    pdfJobs: number;
    monthlyPdfJobs: number;
    openCircuits: string[];
    p95DurationMs: number;
    failedTotal: number;
    timedOutTotal: number;
  };
  provenance: string;
  provenanceLabel: string;
}

type SortKey =
  | "agencyName"
  | "apiRequests"
  | "p95LatencyMs"
  | "aiTokensUsed"
  | "estimatedAiCostEur"
  | "storageMb"
  | "outboxDeadLetter"
  | "portalPublished";

export interface OrgAgencyConsumptionTableProps {
  agencies: AgencyConsumptionRow[];
  provenanceLabel: string;
  onResetAgencyCircuit?: (tenantId: string) => void;
  resettingTenantId?: string | null;
}

function formatCompactNumber(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}k`;
  return String(val);
}

export const OrgAgencyConsumptionTable: React.FC<OrgAgencyConsumptionTableProps> = ({
  agencies,
  provenanceLabel,
  onResetAgencyCircuit,
  resettingTenantId = null,
}) => {
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("aiTokensUsed");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "agencyName" ? "asc" : "desc");
    }
  };

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? agencies.filter(
          (a) =>
            a.agencyName.toLowerCase().includes(q) ||
            a.tenantId.toLowerCase().includes(q) ||
            a.subdomain.toLowerCase().includes(q)
        )
      : agencies;

    return [...filtered].sort((a, b) => {
      const mul = sortDir === "asc" ? 1 : -1;
      if (sortKey === "agencyName") {
        return a.agencyName.localeCompare(b.agencyName) * mul;
      }
      return ((a[sortKey] as number) - (b[sortKey] as number)) * mul;
    });
  }, [agencies, search, sortKey, sortDir]);

  return (
    <section className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs">
      <div className="px-5 py-3.5 bg-gray-50/70 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy">
            Atribuire Consum per Agenție
          </h3>
          <p className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
            Trafic API, latență p95, consum Gemini măsurat din usageMetadata, stocare și sincronizare portaluri ·{" "}
            <span className="text-gray-400">{provenanceLabel}</span>
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Caută agenție sau tenant ID..."
            className="w-full h-[44px] sm:h-8 pl-9 pr-3 bg-white border border-gray-200 rounded-md text-[13px] sm:text-xs text-gray-800 placeholder:text-gray-400 focus:outline-none focus:border-brand-gold"
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="px-5 py-10 text-center text-[13px] sm:text-xs text-gray-500">
          Nu există agenții care să corespundă criteriului de căutare.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full table-auto text-left text-[13px] sm:text-xs border-collapse">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                <th className="py-3 px-4 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort("agencyName")}
                    className="inline-flex items-center gap-1 hover:text-brand-navy cursor-pointer"
                  >
                    <span>Agenție</span>
                    <ArrowUpDown size={11} />
                  </button>
                </th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Brokeri / 24h</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort("apiRequests")}
                    className="inline-flex items-center gap-1 hover:text-brand-navy cursor-pointer"
                  >
                    <span>Cereri API</span>
                    <ArrowUpDown size={11} />
                  </button>
                </th>
                <th className="py-3 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort("p95LatencyMs")}
                    className="inline-flex items-center gap-1 hover:text-brand-navy cursor-pointer"
                  >
                    <span>p95 ms</span>
                    <ArrowUpDown size={11} />
                  </button>
                </th>
                <th className="py-3 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort("aiTokensUsed")}
                    className="inline-flex items-center gap-1 hover:text-brand-navy cursor-pointer"
                  >
                    <span>Tokeni AI</span>
                    <ArrowUpDown size={11} />
                  </button>
                </th>
                <th className="py-3 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort("estimatedAiCostEur")}
                    className="inline-flex items-center gap-1 hover:text-brand-navy cursor-pointer"
                  >
                    <span>Cost AI</span>
                    <ArrowUpDown size={11} />
                  </button>
                </th>
                <th className="py-3 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort("storageMb")}
                    className="inline-flex items-center gap-1 hover:text-brand-navy cursor-pointer"
                  >
                    <span>Stocare MB</span>
                    <ArrowUpDown size={11} />
                  </button>
                </th>
                <th className="py-3 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort("outboxDeadLetter")}
                    className="inline-flex items-center gap-1 hover:text-brand-navy cursor-pointer"
                  >
                    <span>Outbox DLQ</span>
                    <ArrowUpDown size={11} />
                  </button>
                </th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Workeri / Izolare</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort("portalPublished")}
                    className="inline-flex items-center gap-1 hover:text-brand-navy cursor-pointer"
                  >
                    <span>Portaluri</span>
                    <ArrowUpDown size={11} />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((a) => {
                const tokenPct =
                  a.aiTokenLimit > 0 ? Math.min(100, Math.round((a.aiTokensUsed / a.aiTokenLimit) * 100)) : 0;
                return (
                  <tr key={a.tenantId} className="hover:bg-gray-50/70 transition-colors group">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-brand-navy">{a.agencyName}</div>
                      <div className="text-[13px] sm:text-[11px] text-gray-400">
                        {a.tenantId} · {a.status}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-gray-700">
                      {a.activeAgents}
                      <span className="text-gray-400"> / {a.activeUsers24h}</span>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-gray-800">
                      <div>{a.apiRequests.toLocaleString("ro-RO")}</div>
                      {(a.api4xx > 0 || a.api5xx > 0) && (
                        <div className="text-[12px] sm:text-[10px] text-gray-400">
                          4xx:{a.api4xx} · <span className={a.api5xx > 0 ? "text-rose-700" : ""}>5xx:{a.api5xx}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-gray-700">
                      {a.p95LatencyMs > 0 ? `${a.p95LatencyMs} ms` : "—"}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-gray-800">
                      <div>
                        {formatCompactNumber(a.aiTokensUsed)}
                        <span className="text-gray-400"> / {formatCompactNumber(a.aiTokenLimit)}</span>
                      </div>
                      <div className="text-[12px] sm:text-[10px] text-gray-400">
                        {a.aiRequests} req · {tokenPct}%
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-medium text-emerald-700">
                      {a.estimatedAiCostEur.toFixed(2)} €
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-gray-700">
                      <div>{a.storageMb.toFixed(2)} MB</div>
                      <div className="text-[12px] sm:text-[10px] text-gray-400">{a.storageFilesCount} fișiere</div>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      <span className={a.outboxDeadLetter > 0 ? "text-rose-700 font-semibold" : "text-gray-600"}>
                        {a.outboxDeadLetter}
                      </span>
                      {a.outboxPendingOrRetryable > 0 && (
                        <span className="text-[12px] sm:text-[10px] text-gray-400"> (+{a.outboxPendingOrRetryable})</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-gray-700 whitespace-nowrap">
                      {a.workload ? (
                        <div className="flex flex-col items-end gap-0.5">
                          <div className="text-[13px] sm:text-xs text-brand-navy font-medium">
                            {a.workload.activeTotal}/{a.workload.maxConcurrentJobs} activ
                            {a.workload.queuedTotal > 0 ? (
                              <span className="text-amber-700"> · +{a.workload.queuedTotal} q</span>
                            ) : null}
                          </div>
                          <div className="text-[12px] sm:text-[10px] text-gray-400">
                            S:{a.workload.scrapeJobs}/{a.workload.monthlyScrapes} · I:{a.workload.imageJobs}/{a.workload.monthlyImageJobs} · P:{a.workload.pdfJobs}/{a.workload.monthlyPdfJobs}
                          </div>
                          {a.workload.openCircuits.length > 0 && (
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded border text-[12px] sm:text-[10px] font-semibold bg-rose-50 text-rose-700 border-rose-200">
                                Izolat: {a.workload.openCircuits.join(", ")}
                              </span>
                              {onResetAgencyCircuit && (
                                <button
                                  type="button"
                                  disabled={resettingTenantId === a.tenantId}
                                  onClick={() => onResetAgencyCircuit(a.tenantId)}
                                  className="h-5 px-1.5 inline-flex items-center gap-1 rounded border border-gray-200 bg-white text-[12px] sm:text-[10px] font-medium text-gray-700 hover:text-brand-navy hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
                                  title="Resetează circuit breaker-ul acestei agenții"
                                >
                                  {resettingTenantId === a.tenantId ? (
                                    <Loader2 size={10} className="animate-spin text-brand-gold" />
                                  ) : (
                                    <RotateCcw size={10} className="text-brand-gold" />
                                  )}
                                  <span>Reset</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-gray-700">
                      <div>
                        {a.portalPublished} pub
                        {a.portalErrors > 0 ? (
                          <span className="text-rose-700"> · {a.portalErrors} err</span>
                        ) : null}
                      </div>
                      <div className="text-[12px] sm:text-[10px] text-gray-400">
                        {a.portalEnabledProviders.length > 0 ? a.portalEnabledProviders.join(", ") : "inactiv"}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
