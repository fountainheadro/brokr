import React from "react";
import { RotateCcw, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";

export interface DeadLetterEventRow {
  id: string;
  eventType: string;
  tenantId: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  lastErrorKind: string | null;
  replayCount: number;
  lastReplayedBy: string | null;
  lastReplayedAt: string | null;
  updatedAt: string;
}

export interface WorkerJobRunRow {
  id: string;
  jobName: string;
  tenantId?: string | null;
  triggeredBy: string;
  status: string;
  startedAt: string;
  completedAt?: string | null;
  durationMs?: number | null;
  processedCount?: number;
  errorCount?: number;
  errorMessage?: string | null;
}

export interface WorkloadPoolSnapshotRow {
  pool: "scrape" | "media" | "ai" | "pdf";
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

export interface OrgWorkerHealthMatrixProps {
  outboxStats: Record<string, number>;
  activeLeasesCount: number;
  deadLetterEvents: DeadLetterEventRow[];
  recentRuns: WorkerJobRunRow[];
  workloadPools?: WorkloadPoolSnapshotRow[];
  provenanceLabel: string;
  replayingEventId: string | null;
  replayNotice: { type: "success" | "error"; message: string } | null;
  onReplayDeadLetter: (eventId: string) => void;
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return "—";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Date(ts).toLocaleString("ro-RO", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const OrgWorkerHealthMatrix: React.FC<OrgWorkerHealthMatrixProps> = ({
  outboxStats,
  activeLeasesCount,
  deadLetterEvents,
  recentRuns,
  workloadPools = [],
  provenanceLabel,
  replayingEventId,
  replayNotice,
  onReplayDeadLetter,
}) => {
  const pending = outboxStats.pending || 0;
  const retryable = outboxStats.retryable || 0;
  const processing = outboxStats.processing || 0;
  const completed = outboxStats.completed || 0;
  const deadLetter = outboxStats.dead_letter || 0;

  return (
    <section className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs">
      <div className="px-5 py-3.5 bg-gray-50/70 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy">
            Sănătate Workeri & Coadă Outbox
          </h3>
          <p className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
            Execuții programate, lease-uri active și reluare auditată a job-urilor eșuate (Dead-Letter Queue).
          </p>
        </div>
        <span className="text-[13px] sm:text-[11px] text-gray-400">{provenanceLabel}</span>
      </div>

      {/* Flat hairline summary strip */}
      <div className="grid grid-cols-2 sm:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-gray-200 border-b border-gray-200 bg-gray-50/40">
        <div className="px-4 py-3">
          <div className="text-[13px] sm:text-[11px] text-gray-500 font-medium">Pending</div>
          <div className="text-[16px] sm:text-base font-semibold tabular-nums text-brand-navy mt-0.5">{pending}</div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[13px] sm:text-[11px] text-gray-500 font-medium">Retryable</div>
          <div className={`text-[16px] sm:text-base font-semibold tabular-nums mt-0.5 ${retryable > 0 ? "text-amber-700" : "text-brand-navy"}`}>
            {retryable}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[13px] sm:text-[11px] text-gray-500 font-medium">Processing</div>
          <div className="text-[16px] sm:text-base font-semibold tabular-nums text-brand-navy mt-0.5">{processing}</div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[13px] sm:text-[11px] text-gray-500 font-medium">Completed</div>
          <div className="text-[16px] sm:text-base font-semibold tabular-nums text-emerald-700 mt-0.5">{completed}</div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[13px] sm:text-[11px] text-gray-500 font-medium">Dead-Letter</div>
          <div className={`text-[16px] sm:text-base font-semibold tabular-nums mt-0.5 ${deadLetter > 0 ? "text-rose-700" : "text-gray-700"}`}>
            {deadLetter}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[13px] sm:text-[11px] text-gray-500 font-medium">Lease-uri active</div>
          <div className="text-[16px] sm:text-base font-semibold tabular-nums text-brand-navy mt-0.5">{activeLeasesCount}</div>
        </div>
      </div>

      {/* Isolated Per-Agency Heavy Workload Pools (Scrape · Media · AI · PDF) */}
      {workloadPools.length > 0 && (
        <div className="border-b border-gray-200">
          <div className="px-5 py-2.5 bg-gray-50/60 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
            <span className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
              Pool-uri Workeri Izolate per Agenție (Scrape · Media · AI · PDF)
            </span>
            <span className="text-[13px] sm:text-[11px] text-gray-500">
              Fair-share round-robin per tenant + circuit breaker izolat
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-gray-200 bg-white">
            {workloadPools.map((p) => {
              const totalErr = p.failed + p.timedOut;
              return (
                <div key={p.pool} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] sm:text-xs font-semibold text-brand-navy truncate" title={p.label}>
                      {p.label}
                    </span>
                    {p.openCircuitsCount > 0 ? (
                      <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded border text-[12px] sm:text-[10px] font-semibold bg-rose-50 text-rose-700 border-rose-200">
                        {p.openCircuitsCount} izolat{p.openCircuitsCount === 1 ? "ă" : "e"}
                      </span>
                    ) : (
                      <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded border text-[12px] sm:text-[10px] font-medium bg-emerald-50 text-emerald-700 border-emerald-200">
                        Activ
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <div className="text-[16px] sm:text-base font-semibold tabular-nums text-brand-navy">
                      {p.active}
                      <span className="text-[13px] sm:text-xs font-normal text-gray-400"> / {p.maxGlobal}</span>
                    </div>
                    <div className="text-[13px] sm:text-[11px] tabular-nums text-gray-500">
                      Coadă:{" "}
                      <span className={p.queued > 0 ? "text-amber-700 font-semibold" : "text-gray-700"}>
                        {p.queued}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[13px] sm:text-[11px] tabular-nums text-gray-500">
                    <span>OK: {p.completed}</span>
                    <span className={totalErr > 0 ? "text-rose-700 font-medium" : ""}>
                      Err/TO: {totalErr}
                    </span>
                    <span>p95: {p.p95DurationMs > 0 ? `${p.p95DurationMs}ms` : "—"}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {replayNotice && (
        <div
          className={`px-5 py-2.5 border-b text-[13px] sm:text-xs flex items-center gap-2 ${
            replayNotice.type === "success"
              ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
              : "bg-rose-50/70 border-rose-200 text-rose-900"
          }`}
        >
          {replayNotice.type === "success" ? (
            <CheckCircle2 size={14} className="shrink-0 text-emerald-700" />
          ) : (
            <AlertTriangle size={14} className="shrink-0 text-rose-700" />
          )}
          <span>{replayNotice.message}</span>
        </div>
      )}

      {/* Dead-Letter Queue Section */}
      <div className="border-b border-gray-200">
        <div className="px-5 py-2.5 bg-gray-50/60 border-b border-gray-100 flex items-center justify-between">
          <span className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
            Dead-Letter Queue (Job-uri Eșuate)
          </span>
          <span className="text-[13px] sm:text-[11px] tabular-nums text-gray-500">
            {deadLetterEvents.length} înregistrări
          </span>
        </div>

        {deadLetterEvents.length === 0 ? (
          <div className="px-5 py-6 text-[13px] sm:text-xs text-gray-500">
            Nu există job-uri blocate în Dead-Letter Queue.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full table-auto text-left text-[13px] sm:text-xs border-collapse">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] text-gray-500 font-semibold">
                  <th className="py-3 px-4">Eveniment / ID</th>
                  <th className="py-3 px-4 whitespace-nowrap w-[1%]">Agenție</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap w-[1%]">Încercări</th>
                  <th className="py-3 px-4">Ultima eroare</th>
                  <th className="py-3 px-4 whitespace-nowrap w-[1%]">Actualizat</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap w-[1%]">Acțiune</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {deadLetterEvents.map((evt) => {
                  const isReplaying = replayingEventId === evt.id;
                  return (
                    <tr key={evt.id} className="hover:bg-gray-50/70 transition-colors group">
                      <td className="py-3 px-4">
                        <div className="max-w-[220px]">
                          <div className="font-medium text-brand-navy truncate" title={evt.eventType}>{evt.eventType}</div>
                          <div className="text-[13px] sm:text-[11px] text-gray-400 truncate" title={evt.id}>{evt.id}</div>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                        <span className="table-id-badge">{evt.tenantId}</span>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-gray-700 whitespace-nowrap w-[1%]">
                        {evt.attempts}/{evt.maxAttempts}
                      </td>
                      <td className="py-3 px-4">
                        <div className="max-w-[260px]">
                          <div className={evt.lastErrorKind ? "text-rose-700 truncate" : "text-rose-700 table-cell-clamp"} title={evt.lastError || ""}>
                            {evt.lastError || "Eroare necunoscută"}
                          </div>
                          {evt.lastErrorKind && (
                            <div className="text-[12px] sm:text-[10px] text-gray-400 truncate">
                              {evt.lastErrorKind}
                              {evt.replayCount > 0 ? ` · reluat ${evt.replayCount}×` : ""}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 tabular-nums text-[13px] sm:text-[11px] text-gray-500 whitespace-nowrap w-[1%]">
                        {formatShortTime(evt.updatedAt)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] table-cell-actions">
                        <button
                          type="button"
                          disabled={isReplaying}
                          onClick={() => onReplayDeadLetter(evt.id)}
                          className="h-[40px] sm:h-7 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-white text-gray-700 hover:text-brand-navy hover:bg-gray-50 text-[13px] sm:text-[11px] font-medium disabled:opacity-50 cursor-pointer transition-colors"
                        >
                          {isReplaying ? (
                            <Loader2 size={12} className="animate-spin text-brand-gold" />
                          ) : (
                            <RotateCcw size={12} className="text-brand-gold" />
                          )}
                          <span>Reîncearcă</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Worker Runs */}
      <div>
        <div className="px-5 py-2.5 bg-gray-50/60 border-b border-gray-100 flex items-center justify-between">
          <span className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
            Ultimele Execuții Workeri
          </span>
          <span className="text-[13px] sm:text-[11px] tabular-nums text-gray-500">
            {recentRuns.length} rulări recente
          </span>
        </div>

        {recentRuns.length === 0 ? (
          <div className="px-5 py-6 text-[13px] sm:text-xs text-gray-500">
            Nu au fost înregistrate rulări de worker în această sesiune.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full table-auto text-left text-[13px] sm:text-xs border-collapse">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] text-gray-500 font-semibold">
                  <th className="py-3 px-4">Job</th>
                  <th className="py-3 px-4 whitespace-nowrap w-[1%]">Trigger</th>
                  <th className="py-3 px-4 whitespace-nowrap w-[1%]">Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap w-[1%]">Procesate</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap w-[1%]">Durată</th>
                  <th className="py-3 px-4 whitespace-nowrap w-[1%]">Pornit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {recentRuns.slice(0, 12).map((run) => (
                  <tr key={run.id} className="hover:bg-gray-50/70 transition-colors group">
                    <td className="py-2.5 px-4 font-medium text-brand-navy">
                      <div className="table-cell-clamp max-w-[240px]" title={run.jobName}>
                        {run.jobName}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-[13px] sm:text-[11px] text-gray-600 whitespace-nowrap w-[1%]">{run.triggeredBy}</td>
                    <td className="py-2.5 px-4 text-[13px] sm:text-[11px] whitespace-nowrap w-[1%]">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded border text-[13px] sm:text-[11px] ${
                          run.status === "completed"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : run.status === "failed"
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : "bg-amber-50 text-amber-700 border-amber-200"
                        }`}
                      >
                        {run.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-gray-700 whitespace-nowrap w-[1%]">
                      {run.processedCount ?? 0}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-gray-600 whitespace-nowrap w-[1%]">
                      {run.durationMs !== null && run.durationMs !== undefined ? `${run.durationMs} ms` : "—"}
                    </td>
                    <td className="py-2.5 px-4 tabular-nums text-[13px] sm:text-[11px] text-gray-500 whitespace-nowrap w-[1%]">
                      {formatShortTime(run.startedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
