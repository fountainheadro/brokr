import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FlaskConical,
  Loader2,
  RefreshCw,
  Rocket,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useAuth } from "../../../core/auth/ctx_auth";
import type {
  CommercialGoLiveReport,
  ConnectorDiagnosticResult,
  DiagnosticConnectorId,
} from "../../../core/subscription/svc_commercial-readiness";

const CONNECTOR_LABELS: Record<DiagnosticConnectorId, string> = {
  stripe: "Stripe API",
  smartbill: "SmartBill Cloud",
  resend: "Resend Email",
  pdf_engine: "Generator PDF A4",
  dns: "DNS Domeniu",
};

export const OrgPlatformGoLiveReadiness: React.FC = React.memo(() => {
  const { user } = useAuth();
  const [report, setReport] = useState<CommercialGoLiveReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const [testingId, setTestingId] = useState<DiagnosticConnectorId | null>(null);
  const [testResults, setTestResults] = useState<
    Partial<Record<DiagnosticConnectorId, ConnectorDiagnosticResult>>
  >({});

  const loadReport = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const token = await user?.getIdToken();
      const res = await fetch("/api/platform/billing/go-live-readiness", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Nu s-a putut încărca raportul Go-Live.");
      }
      setReport(json.data);
    } catch (err: any) {
      setError(err?.message || "Eroare de conexiune.");
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleTestConnector = async (connector: DiagnosticConnectorId) => {
    setTestingId(connector);
    setError(null);
    try {
      const token = await user?.getIdToken();
      const res = await fetch("/api/platform/billing/test-connector", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ connector }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Testarea conectorului a eșuat.");
      }
      setTestResults((prev) => ({ ...prev, [connector]: json.data }));
    } catch (err: any) {
      setError(err?.message || "Eroare la testarea conectorului.");
    } finally {
      setTestingId(null);
    }
  };

  const handleCopyWebhook = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2200);
    } catch {
      // Ignore clipboard failures in restricted iframes
    }
  };

  if (isLoading) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-[13px] sm:text-xs text-gray-400">
        Se evaluează starea integrărilor comerciale pentru lansarea în producție...
      </div>
    );
  }

  if (!report) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-[13px] sm:text-xs text-rose-700">
        {error || "Raportul Go-Live nu este disponibil."}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-[13px] sm:text-xs rounded-xl">
          {error}
        </div>
      )}

      {/* Top Go-Live Score Banner */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-navy text-brand-gold flex items-center justify-center shrink-0">
            <Rocket size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy">
                Pregătire Lansare Comercială (Go-Live)
              </h3>
              <span
                className={`px-2 py-0.5 rounded text-[12px] sm:text-[10px] font-semibold border ${
                  report.summary.productionReadyAll
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : report.summary.actionRequiredCount > 0
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                }`}
              >
                {report.summary.productionReadyAll
                  ? "100% Pregătit Producție Live"
                  : report.summary.actionRequiredCount > 0
                    ? `${report.summary.actionRequiredCount} Configurări Incomplete`
                    : `Operațional Mock/Dev • ${report.summary.productionReadyCount}/${report.summary.totalPillars} Live`}
              </span>
            </div>
            <p className="text-[13px] sm:text-xs text-gray-500 mt-1">
              Verificați și testați conectorii externi (Stripe, SmartBill, Resend, PDF A4, DNS) înainte de a activa încasările live pentru agenții.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right tabular-nums">
            <div className="text-[18px] sm:text-lg font-semibold text-brand-navy">
              {report.summary.readinessScorePct}%
            </div>
            <div className="text-[12px] sm:text-[10px] text-gray-400 uppercase tracking-wide">
              Scor Live Producție
            </div>
          </div>
          <button
            type="button"
            onClick={loadReport}
            className="h-[44px] sm:h-8 px-3 bg-white hover:bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-medium text-gray-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={13} className="text-brand-gold" />
            <span>Reevaluează</span>
          </button>
        </div>
      </div>

      {/* 6 Launch Readiness Pillars with Live Connector Test Buttons */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {report.pillars.map((pillar) => {
          const diag = pillar.connectorId ? testResults[pillar.connectorId] : undefined;
          const isTesting = Boolean(pillar.connectorId && testingId === pillar.connectorId);

          return (
            <div
              key={pillar.id}
              className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                    {pillar.title}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[12px] sm:text-[10px] font-semibold border shrink-0 ${
                      pillar.status === "production_ready"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : pillar.status === "action_required"
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                    }`}
                  >
                    {pillar.modeLabel}
                  </span>
                </div>
                <p className="text-[13px] sm:text-[11px] text-gray-600 mt-1.5 leading-relaxed">
                  {pillar.summary}
                </p>
                {pillar.actionHint && (
                  <p className="text-[13px] sm:text-[11px] text-[#8A6736] mt-1.5 leading-relaxed">
                    {pillar.actionHint}
                  </p>
                )}
              </div>

              {diag && (
                <div
                  className={`p-2.5 rounded-lg border text-[13px] sm:text-[11px] flex items-start gap-2 ${
                    diag.ok
                      ? "bg-emerald-50/70 border-emerald-200 text-emerald-800"
                      : "bg-rose-50 border-rose-200 text-rose-800"
                  }`}
                >
                  {diag.ok ? (
                    <CheckCircle2 size={13} className="text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle size={13} className="text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold">
                      {diag.ok ? "Verificat cu succes" : "Verificare eșuată"} ({diag.latencyMs} ms)
                    </div>
                    <div className="text-[12px] sm:text-[10px] mt-0.5">{diag.message}</div>
                  </div>
                </div>
              )}

              {pillar.connectorId && (
                <div className="flex justify-end pt-2 border-t border-gray-100">
                  <button
                    type="button"
                    disabled={isTesting}
                    onClick={() => handleTestConnector(pillar.connectorId!)}
                    className="h-[40px] sm:h-7 px-2.5 bg-white hover:bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-[11px] font-semibold text-brand-navy inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isTesting ? (
                      <Loader2 size={12} className="animate-spin text-brand-gold" />
                    ) : (
                      <FlaskConical size={12} className="text-brand-gold" />
                    )}
                    <span>Testează {CONNECTOR_LABELS[pillar.connectorId]}</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Stripe Webhook Setup & Environment Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Webhook Endpoint & Events */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy inline-flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-brand-gold" />
              <span>Configurare Webhook Stripe & Scheduler</span>
            </h4>
            <span
              className={`px-2 py-0.5 rounded text-[12px] sm:text-[10px] font-medium border ${
                report.webhook.signingSecretConfigured
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-gray-100 text-gray-600 border-gray-200"
              }`}
            >
              {report.webhook.signingSecretConfigured
                ? "Semnătură HMAC activă"
                : "Secret nesetat"}
            </span>
          </div>

          <div>
            <div className="text-[13px] sm:text-[11px] font-medium text-gray-500 mb-1">
              URL Webhook (Stripe Dashboard → Developers → Webhooks)
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded text-[13px] sm:text-[11px] text-brand-navy truncate">
                {report.webhook.endpointUrl}
              </code>
              <button
                type="button"
                onClick={() => handleCopyWebhook(report.webhook.endpointUrl)}
                className="h-[40px] sm:h-7 px-2.5 bg-white hover:bg-gray-50 border border-gray-200 rounded text-[13px] sm:text-[11px] font-medium text-gray-700 inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                {copiedWebhook ? (
                  <ClipboardCheck size={12} className="text-emerald-600" />
                ) : (
                  <Copy size={12} className="text-brand-gold" />
                )}
                <span>{copiedWebhook ? "Copiat" : "Copiază"}</span>
              </button>
            </div>
          </div>

          <div>
            <div className="text-[13px] sm:text-[11px] font-medium text-gray-500 mb-1.5">
              Evenimente obligatorii Stripe
            </div>
            <div className="flex flex-wrap gap-1.5">
              {report.webhook.requiredEvents.map((evt) => (
                <code
                  key={evt}
                  className="px-2 py-0.5 rounded bg-gray-100 border border-gray-200 text-[12px] sm:text-[10px] text-brand-navy"
                >
                  {evt}
                </code>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-500">
            <span className="font-semibold text-brand-navy">Cloud Scheduler zilnic:</span>{" "}
            <code className="text-[12px] sm:text-[10px] bg-gray-100 px-1.5 py-0.5 rounded">
              POST {report.lifecycleScheduler.endpointPath}
            </code>{" "}
            cu antetul <code className="text-[12px] sm:text-[10px] bg-gray-100 px-1 py-0.5 rounded">x-internal-worker-secret</code>.
          </div>
        </div>

        {/* Environment Variables Readiness Matrix */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
            <h4 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
              Matrice Variabile Mediu (fără expunere secrete)
            </h4>
            <span className="text-[12px] sm:text-[10px] text-gray-500 tabular-nums">
              {report.envStatus.filter((v) => v.configured).length}/{report.envStatus.length} setate
            </span>
          </div>
          <div className="divide-y divide-gray-100 max-h-64 overflow-y-auto">
            {report.envStatus.map((envVar) => (
              <div
                key={envVar.name}
                className="px-4 py-2 flex items-center justify-between gap-3 text-[13px] sm:text-xs"
              >
                <div className="min-w-0">
                  <code className="text-[13px] sm:text-[11px] font-semibold text-brand-navy">{envVar.name}</code>
                  <div className="text-[12px] sm:text-[10px] text-gray-500 truncate">{envVar.description}</div>
                </div>
                {envVar.configured ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[12px] sm:text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                    <CheckCircle2 size={10} />
                    <span>Configurat</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[12px] sm:text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                    <AlertTriangle size={10} />
                    <span>{envVar.requiredForLive ? "Necesar Live" : "Opțional"}</span>
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});

OrgPlatformGoLiveReadiness.displayName = "OrgPlatformGoLiveReadiness";
