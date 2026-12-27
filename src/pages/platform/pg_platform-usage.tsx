import React, { useCallback, useEffect, useState } from "react";
import {
  Search,
  AlertTriangle,
  Users,
  Home,
  FileText,
  Cpu,
  HardDrive,
  Shield,
  RefreshCw,
  RotateCcw,
  Layers,
} from "lucide-react";
import toast from "react-hot-toast";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { useAuth } from "../../core/auth/ctx_auth";
import { VirtualizedTbody } from "../../components/VirtualizedList";

type WorkloadPool = "scrape" | "media" | "ai" | "pdf";

interface WorkloadPoolSnapshot {
  pool: WorkloadPool;
  label: string;
  maxGlobal: number;
  active: number;
  peakActive: number;
  queued: number;
  completed: number;
  failed: number;
  timedOut: number;
  rejected: number;
  p95DurationMs: number;
  openCircuitsCount: number;
}

interface TenantWorkloadSnapshot {
  tenantId: string;
  limits: {
    maxConcurrentJobs: number;
    maxConcurrentScrapes: number;
    monthlyScrapes: number;
    monthlyImageJobs: number;
    monthlyPdfJobs: number;
    jobTimeoutSec: number;
  };
  activeTotal: number;
  queuedTotal: number;
  completedTotal: number;
  failedTotal: number;
  timedOutTotal: number;
  rejectedTotal: number;
  p95DurationMs: number;
  openCircuits: WorkloadPool[];
}

interface AgencyUsageRow {
  tenantId: string;
  agencyName: string;
  subdomain: string;
  planDisplayName: string;
  status: string;
  usage: {
    agents: number;
    properties: number;
    leads: number;
    aiTokens: number;
    aiRequests: number;
    storageMb: number;
    scrapeJobs?: number;
    imageJobs?: number;
    pdfJobs?: number;
  };
  quotas: {
    maxAgents: number;
    maxProperties: number;
    maxLeads: number;
    monthlyAiTokens: number;
    monthlyAiRequests: number;
    storageMb: number;
    maxConcurrentJobs?: number;
    maxConcurrentScrapes?: number;
    monthlyScrapes?: number;
    monthlyImageJobs?: number;
    monthlyPdfJobs?: number;
    jobTimeoutSec?: number;
  };
  warnings: string[];
  workload?: TenantWorkloadSnapshot;
}

export const PgPlatformUsage: React.FC = () => {
  const { user } = useAuth();
  const [rows, setRows] = useState<AgencyUsageRow[]>([]);
  const [pools, setPools] = useState<WorkloadPoolSnapshot[]>([]);
  const [search, setSearch] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [resettingTenantId, setResettingTenantId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchUsage = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      setError(null);
      try {
        const token = await user.getIdToken();
        const headers = { Authorization: `Bearer ${token}` };
        const [usageRes, poolsRes] = await Promise.all([
          fetch("/api/platform/usage", { headers }),
          fetch("/api/platform/usage/pools", { headers }),
        ]);
        const usageJson = await usageRes.json();
        const poolsJson = await poolsRes.json();
        if (usageJson.success) {
          setRows(usageJson.data);
        } else {
          setError(usageJson.error?.message || "Eroare la încărcarea consumului de resurse.");
        }
        if (poolsJson.success && Array.isArray(poolsJson.data?.pools)) {
          setPools(poolsJson.data.pools);
        }
      } catch (err: any) {
        setError(err?.message || "Eroare de conexiune.");
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [user]
  );

  useEffect(() => {
    void fetchUsage(false);
  }, [fetchUsage]);

  const handleResetCircuit = async (tenantId: string) => {
    if (!user || resettingTenantId) return;
    setResettingTenantId(tenantId);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/platform/usage/${encodeURIComponent(tenantId)}/reset-circuit`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Nu s-a putut reseta circuit breaker-ul.");
      }
      toast.success(`Circuitul de izolare pentru ${tenantId} a fost resetat.`);
      await fetchUsage(true);
    } catch (err: any) {
      toast.error(err?.message || "Eroare la resetarea circuitului.");
    } finally {
      setResettingTenantId(null);
    }
  };

  const filtered = rows.filter(
    (r) =>
      r.agencyName.toLowerCase().includes(search.toLowerCase()) ||
      r.tenantId.toLowerCase().includes(search.toLowerCase()) ||
      r.subdomain.toLowerCase().includes(search.toLowerCase())
  );

  function renderProgressBar(current: number, max: number, compact = false) {
    if (max === -1) {
      return (
        <div className="text-[13px] sm:text-[11px] text-gray-500 font-mono tabular-nums">
          <span className="font-normal text-gray-900">{current.toLocaleString()}</span> (nelimitat)
        </div>
      );
    }
    const percent = max > 0 ? Math.min(100, Math.round((current / max) * 100)) : 0;
    const isHigh = percent >= 85;
    return (
      <div className={`space-y-1 w-full ${compact ? "max-w-[140px]" : "max-w-[130px]"}`}>
        <div className="flex justify-between text-[12px] sm:text-[10px] font-mono tabular-nums">
          <span className="font-normal text-gray-800">
            {current.toLocaleString()} / {max.toLocaleString()}
          </span>
          <span className={isHigh ? "text-amber-600 font-normal" : "text-gray-400 font-normal"}>{percent}%</span>
        </div>
        <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              percent >= 100 ? "bg-rose-500" : isHigh ? "bg-amber-500" : "bg-brand-navy"
            }`}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <CmpPlatformLayout title="Monitorizare Cote & Resurse">
      <div className="space-y-4">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 border border-gray-200 rounded-xl shadow-xs">
          <div>
            <h2 className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy">
              Consum Resurse, Cote & Izolare Workeri per Agenție
            </h2>
            <p className="text-[13px] sm:text-xs text-gray-500 mt-0.5">
              Monitorizare reală a cotelor lunare (brokeri, proprietăți, AI, scraping, imagini, PDF) și a pool-urilor izolate ·{" "}
              <span className="text-gray-400">Core API · Measured</span>
            </p>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <div className="flex-1 sm:w-64 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
              <input
                type="text"
                placeholder="Filtrează după nume sau tenant ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-[44px] sm:h-8 pl-8 pr-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
              />
            </div>
            <button
              type="button"
              disabled={isRefreshing}
              onClick={() => void fetchUsage(true)}
              className="h-[44px] sm:h-8 px-3 inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-white text-[13px] sm:text-xs font-medium text-gray-700 hover:text-brand-navy hover:bg-gray-50 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
            >
              <RefreshCw size={13} className={`text-brand-gold ${isRefreshing ? "animate-spin" : ""}`} />
              <span>Reîncarcă</span>
            </button>
          </div>
        </div>

        {/* Live 4-Pool Worker Isolation Health Strip */}
        {pools.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {pools.map((p) => {
              const hasIssues = p.openCircuitsCount > 0 || p.timedOut > 0;
              return (
                <div
                  key={p.pool}
                  className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden hover:border-brand-gold/50 transition-all"
                >
                  <div className="px-3.5 py-2 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
                    <span className="font-title text-[13px] sm:text-[11px] font-semibold text-brand-navy truncate">
                      {p.label}
                    </span>
                    <span
                      className={`text-[12px] sm:text-[10px] font-medium px-1.5 py-0.5 rounded border tabular-nums ${
                        hasIssues
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200"
                      }`}
                    >
                      {p.openCircuitsCount > 0 ? `${p.openCircuitsCount} izolate` : "Izolat OK"}
                    </span>
                  </div>
                  <div className="p-3.5 space-y-2 text-[13px] sm:text-[11px]">
                    <div className="flex items-baseline justify-between">
                      <span className="text-gray-500">Activ / Capacitate</span>
                      <span className="font-mono font-semibold tabular-nums text-[14px] sm:text-sm text-brand-navy">
                        {p.active} / {p.maxGlobal}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-gray-100 text-[12px] sm:text-[10px] tabular-nums">
                      <div>
                        <div className="text-gray-400">Coadă</div>
                        <div className={`font-semibold ${p.queued > 0 ? "text-amber-700" : "text-gray-700"}`}>
                          {p.queued}
                        </div>
                      </div>
                      <div>
                        <div className="text-gray-400">OK / Err</div>
                        <div className="font-semibold text-gray-700">
                          {p.completed} / <span className={p.failed + p.timedOut > 0 ? "text-rose-700" : ""}>{p.failed + p.timedOut}</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-gray-400">p95</div>
                        <div className="font-semibold text-gray-700">
                          {p.p95DurationMs > 0 ? `${p.p95DurationMs}ms` : "—"}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Usage Table */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
          {isLoading ? (
            <div className="p-12 text-center text-[13px] sm:text-xs text-gray-400">Se încarcă datele de consum...</div>
          ) : error ? (
            <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 text-[13px] sm:text-xs">{error}</div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-[13px] sm:text-xs text-gray-500">Nu au fost găsite agenții.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px] sm:text-xs">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                    <th className="py-3 px-4 font-semibold">Agenție / Plan</th>
                    <th className="py-3 px-3 font-semibold">
                      <span className="flex items-center gap-1.5">
                        <Users size={12} className="text-brand-gold" /> Brokeri
                      </span>
                    </th>
                    <th className="py-3 px-3 font-semibold">
                      <span className="flex items-center gap-1.5">
                        <Home size={12} className="text-brand-gold" /> Proprietăți
                      </span>
                    </th>
                    <th className="py-3 px-3 font-semibold">
                      <span className="flex items-center gap-1.5">
                        <FileText size={12} className="text-brand-gold" /> Lead-uri
                      </span>
                    </th>
                    <th className="py-3 px-3 font-semibold">
                      <span className="flex items-center gap-1.5">
                        <Cpu size={12} className="text-brand-gold" /> AI & Stocare
                      </span>
                    </th>
                    <th className="py-3 px-3 font-semibold">
                      <span className="flex items-center gap-1.5">
                        <Layers size={12} className="text-brand-gold" /> Scraping / Img / PDF
                      </span>
                    </th>
                    <th className="py-3 px-3 font-semibold">
                      <span className="flex items-center gap-1.5">
                        <Shield size={12} className="text-brand-gold" /> Workeri & Izolare
                      </span>
                    </th>
                    <th className="py-3 px-4 font-semibold">Alerte</th>
                  </tr>
                </thead>
                <VirtualizedTbody
                  items={filtered}
                  colSpan={8}
                  estimateRowHeight={88}
                  getItemKey={(row) => row.tenantId}
                  className="divide-y divide-gray-100"
                  renderRow={(row, _idx, rowRef) => {
                    const wl = row.workload;
                    const maxScrapes = row.quotas.monthlyScrapes ?? wl?.limits.monthlyScrapes ?? 200;
                    const maxImages = row.quotas.monthlyImageJobs ?? wl?.limits.monthlyImageJobs ?? 600;
                    const maxPdfs = row.quotas.monthlyPdfJobs ?? wl?.limits.monthlyPdfJobs ?? 150;
                    const openCircuits = wl?.openCircuits || [];

                    return (
                      <tr ref={rowRef} className="hover:bg-gray-50/70 transition-colors group">
                        <td className="py-3 px-4 align-top">
                          <div className="font-semibold text-brand-navy">{row.agencyName}</div>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span className="table-id-badge">{row.tenantId}</span>
                            <span className="text-[13px] sm:text-[11px] font-medium text-[#8A6736]">{row.planDisplayName}</span>
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top">
                          {renderProgressBar(row.usage.agents, row.quotas.maxAgents)}
                        </td>

                        <td className="py-3 px-3 align-top">
                          {renderProgressBar(row.usage.properties, row.quotas.maxProperties)}
                        </td>

                        <td className="py-3 px-3 align-top">
                          {renderProgressBar(row.usage.leads, row.quotas.maxLeads)}
                        </td>

                        <td className="py-3 px-3 align-top space-y-2">
                          <div>
                            <div className="text-[12px] sm:text-[10px] text-gray-400 mb-0.5">Tokeni AI</div>
                            {renderProgressBar(row.usage.aiTokens, row.quotas.monthlyAiTokens, true)}
                          </div>
                          <div>
                            <div className="text-[12px] sm:text-[10px] text-gray-400 mb-0.5 flex items-center gap-1">
                              <HardDrive size={10} /> Stocare MB
                            </div>
                            {renderProgressBar(row.usage.storageMb, row.quotas.storageMb, true)}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top space-y-1.5">
                          <div>
                            <div className="text-[12px] sm:text-[10px] text-gray-400">Scraping</div>
                            {renderProgressBar(row.usage.scrapeJobs ?? 0, maxScrapes, true)}
                          </div>
                          <div>
                            <div className="text-[12px] sm:text-[10px] text-gray-400">Imagini</div>
                            {renderProgressBar(row.usage.imageJobs ?? 0, maxImages, true)}
                          </div>
                          <div>
                            <div className="text-[12px] sm:text-[10px] text-gray-400">PDF</div>
                            {renderProgressBar(row.usage.pdfJobs ?? 0, maxPdfs, true)}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top">
                          <div className="space-y-1 text-[13px] sm:text-[11px] tabular-nums">
                            <div className="font-mono text-brand-navy">
                              Activ: <strong>{wl?.activeTotal ?? 0}</strong> / {wl?.limits.maxConcurrentJobs ?? row.quotas.maxConcurrentJobs ?? 2}
                              {(wl?.queuedTotal ?? 0) > 0 && (
                                <span className="ml-1 text-amber-700 font-semibold">(+{wl!.queuedTotal} coadă)</span>
                              )}
                            </div>
                            <div className="text-[12px] sm:text-[10px] text-gray-500">
                              Scrape cap: {wl?.limits.maxConcurrentScrapes ?? row.quotas.maxConcurrentScrapes ?? 1} · Timeout: {wl?.limits.jobTimeoutSec ?? row.quotas.jobTimeoutSec ?? 45}s
                            </div>
                            {openCircuits.length > 0 ? (
                              <div className="space-y-1 pt-0.5">
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[12px] sm:text-[10px] font-semibold">
                                  Circuit deschis: {openCircuits.join(", ")}
                                </span>
                                <div>
                                  <button
                                    type="button"
                                    disabled={resettingTenantId === row.tenantId}
                                    onClick={() => void handleResetCircuit(row.tenantId)}
                                    className="inline-flex items-center gap-1 text-[12px] sm:text-[10px] font-semibold text-brand-navy hover:text-brand-gold disabled:opacity-50 cursor-pointer"
                                  >
                                    <RotateCcw size={10} />
                                    <span>
                                      {resettingTenantId === row.tenantId ? "Se resetează..." : "Resetează circuit"}
                                    </span>
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <span className="inline-flex items-center text-[12px] sm:text-[10px] text-emerald-700 font-medium">
                                Izolare activă · OK
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4 align-top">
                          {row.warnings && row.warnings.length > 0 ? (
                            <div
                              className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 font-medium"
                              title={row.warnings.join("\n")}
                            >
                              <AlertTriangle size={12} className="shrink-0" />
                              <span>{row.warnings.length} avertismente</span>
                            </div>
                          ) : (
                            <span className="text-[13px] sm:text-[11px] text-emerald-700 font-medium">În limite</span>
                          )}
                        </td>
                      </tr>
                    );
                  }}
                />
              </table>
            </div>
          )}
        </div>
      </div>
    </CmpPlatformLayout>
  );
};
