import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Gauge,
  RefreshCw,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { AtmProgressBar } from "../../atoms/common/atm_progress-bar";
import { type PlatformAiHealthSnapshot } from "../../../core/telemetry/typ_ai-usage-events";
import {
  formatDateTimeRo,
  formatTokenCount,
  formatUsd,
} from "./org_platform-ai-usage-tables";

interface OrgPlatformAiHealthPanelProps {
  health: PlatformAiHealthSnapshot | null;
  isLoading: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  onSaveBudget: (payload: {
    monthlyBudgetUsd: number;
    dailyTokenLimit: number;
    dailyRequestLimit: number;
    warningThresholdPct: number;
    criticalThresholdPct: number;
    billingPortalUrl: string;
    autoRecommendBatchOn429: boolean;
  }) => Promise<void>;
  onJumpToErrors: () => void;
}

function formatResetCountdown(resetAtIso?: string): string {
  if (!resetAtIso) return "—";
  const diffMs = Date.parse(resetAtIso) - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return "Se resetează curând";
  const totalMinutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours}h ${mins}m`;
}

export const OrgPlatformAiHealthPanel: React.FC<OrgPlatformAiHealthPanelProps> = ({
  health,
  isLoading,
  isRefreshing,
  onRefresh,
  onSaveBudget,
  onJumpToErrors,
}) => {
  const navigate = useNavigate();

  const [monthlyBudgetUsd, setMonthlyBudgetUsd] = useState<string>("10");
  const [dailyTokenLimit, setDailyTokenLimit] = useState<string>("1000000");
  const [dailyRequestLimit, setDailyRequestLimit] = useState<string>("1500");
  const [warningThresholdPct, setWarningThresholdPct] = useState<string>("75");
  const [criticalThresholdPct, setCriticalThresholdPct] = useState<string>("90");
  const [billingPortalUrl, setBillingPortalUrl] = useState<string>("");
  const [autoRecommendBatchOn429, setAutoRecommendBatchOn429] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (!health?.budgetConfig) return;
    const c = health.budgetConfig;
    setMonthlyBudgetUsd(String(c.monthlyBudgetUsd));
    setDailyTokenLimit(String(c.dailyTokenLimit));
    setDailyRequestLimit(String(c.dailyRequestLimit));
    setWarningThresholdPct(String(c.warningThresholdPct));
    setCriticalThresholdPct(String(c.criticalThresholdPct));
    setBillingPortalUrl(c.billingPortalUrl || "");
    setAutoRecommendBatchOn429(Boolean(c.autoRecommendBatchOn429));
  }, [health?.budgetConfig]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);
    setIsSaving(true);
    try {
      await onSaveBudget({
        monthlyBudgetUsd: Number(monthlyBudgetUsd),
        dailyTokenLimit: Number(dailyTokenLimit),
        dailyRequestLimit: Number(dailyRequestLimit),
        warningThresholdPct: Number(warningThresholdPct),
        criticalThresholdPct: Number(criticalThresholdPct),
        billingPortalUrl: billingPortalUrl.trim(),
        autoRecommendBatchOn429,
      });
      setSaveMessage({
        type: "ok",
        text: "Bugetul și pragurile de alertă AI au fost salvate în baza de date.",
      });
    } catch (err: any) {
      setSaveMessage({
        type: "err",
        text: err?.message || "Nu s-au putut salva setările de buget AI.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading && !health) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-[13px] sm:text-xs text-gray-400">
        Se încarcă monitorizarea live a tokenilor și bugetului AI...
      </div>
    );
  }

  if (!health) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-[13px] sm:text-xs text-gray-500">
        Datele de monitorizare nu sunt disponibile momentan.
      </div>
    );
  }

  const statusTone =
    health.status === "critical"
      ? {
          wrap: "bg-red-50/90 border-red-200",
          iconBg: "bg-red-100 text-red-700 border-red-200",
          title: "text-red-900",
          text: "text-red-800",
          badge: "bg-red-600 text-white",
          label: "CRITIC",
        }
      : health.status === "warning"
        ? {
            wrap: "bg-amber-50/90 border-amber-200",
            iconBg: "bg-amber-100 text-amber-800 border-amber-200",
            title: "text-amber-950",
            text: "text-amber-900",
            badge: "bg-amber-500 text-white",
            label: "ATENȚIE",
          }
        : {
            wrap: "bg-emerald-50/80 border-emerald-200",
            iconBg: "bg-emerald-100 text-emerald-700 border-emerald-200",
            title: "text-emerald-950",
            text: "text-emerald-800",
            badge: "bg-emerald-600 text-white",
            label: "OPERAȚIONAL",
          };

  const progressVariantFor = (pct: number): "brand" | "warning" | "danger" => {
    if (pct >= health.budgetConfig.criticalThresholdPct) return "danger";
    if (pct >= health.budgetConfig.warningThresholdPct) return "warning";
    return "brand";
  };

  return (
    <div className="space-y-4">
      {/* Live CRM AI Health Banner */}
      <div className={`border rounded-xl p-4 shadow-xs ${statusTone.wrap}`}>
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${statusTone.iconBg}`}
            >
              {health.status === "healthy" ? (
                <CheckCircle2 size={18} />
              ) : health.status === "warning" ? (
                <AlertTriangle size={18} />
              ) : (
                <ShieldAlert size={18} />
              )}
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-[12px] sm:text-[10px] font-bold tracking-wide px-2 py-0.5 rounded ${statusTone.badge}`}
                >
                  {statusTone.label}
                </span>
                <h2 className={`font-title text-[14px] sm:text-sm font-semibold ${statusTone.title}`}>
                  {health.headline}
                </h2>
                <span className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-mono text-gray-600 bg-white/80 border border-gray-200 px-2 py-0.5 rounded">
                  <Activity size={11} className="text-emerald-600" />
                  Live · {formatDateTimeRo(health.checkedAtIso)}
                </span>
              </div>

              {health.reasons.length > 0 ? (
                <ul className={`text-[13px] sm:text-xs space-y-0.5 list-disc pl-4 ${statusTone.text}`}>
                  {health.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              ) : (
                <p className={`text-[13px] sm:text-xs ${statusTone.text}`}>
                  Cota zilnică și bugetul lunar sunt în parametri normali. Resetare cotă zilnică Gemini
                  în {formatResetCountdown(health.resetAtIso)}.
                </p>
              )}

              {health.errors.lastError && (
                <div className="mt-2 bg-white/85 border border-gray-200 rounded-lg px-3 py-2 text-[13px] sm:text-[11px] text-gray-700 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-brand-navy">Ultima eroare AI:</span>{" "}
                    <span className="font-medium text-amber-900">
                      {health.errors.lastError.errorMessage}
                    </span>{" "}
                    <span className="text-gray-500">
                      ({health.errors.lastError.agencyName} › {health.errors.lastError.agentName} ·{" "}
                      {health.errors.lastError.featureLabel} ·{" "}
                      {formatDateTimeRo(health.errors.lastError.createdAt)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onJumpToErrors}
                    className="text-[13px] sm:text-[11px] font-semibold text-brand-navy hover:text-brand-gold underline cursor-pointer shrink-0"
                  >
                    Vezi Jurnal Erori →
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={health.paymentLinks.aiStudioBillingUrl || "https://aistudio.google.com/billing"}
              target="_blank"
              rel="noopener noreferrer"
              className="h-[48px] sm:h-9 px-3.5 rounded-lg bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <CreditCard size={13} className="text-brand-gold" />
              Alimentează Credite Gemini
              <ExternalLink size={11} />
            </a>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="h-[48px] sm:h-9 px-3 rounded-lg bg-white hover:bg-gray-50 text-brand-navy border border-gray-200 text-[13px] sm:text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={13} className={isRefreshing ? "animate-spin" : ""} />
              Reîmprospătează
            </button>
          </div>
        </div>
      </div>

      {/* Real-Time Remaining Gauges */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Remaining Daily Tokens */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs flex flex-col">
          <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
            <span className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
              Tokeni Rămași din Plafonul CRM Azi
            </span>
            <Gauge size={14} className="text-brand-gold" />
          </div>
          <div className="p-4 flex-1 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[25px] sm:text-2xl font-semibold font-mono tabular-nums text-brand-navy">
                {formatTokenCount(health.dailyTokens.remaining)}
              </span>
              <span className="text-[13px] sm:text-[11px] font-mono text-gray-500">
                din {formatTokenCount(health.dailyTokens.limit)} (plafon CRM)
              </span>
            </div>
            <AtmProgressBar
              value={health.dailyTokens.used}
              max={health.dailyTokens.limit}
              size="md"
              variant={progressVariantFor(health.dailyTokens.percentUsed)}
            />
            <div className="flex items-center justify-between text-[13px] sm:text-[11px] text-gray-500 font-mono tabular-nums">
              <span>Consumați real azi: {formatTokenCount(health.dailyTokens.used)}</span>
              <span>{health.dailyTokens.percentUsed.toFixed(1)}%</span>
            </div>
          </div>
          <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-500">
            Plafon configurat intern · Cotele reale Google pe model: în AI Studio Usage
          </div>
        </div>

        {/* Remaining Daily Requests */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs flex flex-col">
          <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
            <span className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
              Solicitări Rămase Azi (CRM)
            </span>
            <Activity size={14} className="text-brand-gold" />
          </div>
          <div className="p-4 flex-1 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[25px] sm:text-2xl font-semibold font-mono tabular-nums text-brand-navy">
                {health.dailyRequests.remaining.toLocaleString("ro-RO")}
              </span>
              <span className="text-[13px] sm:text-[11px] font-mono text-gray-500">
                din {health.dailyRequests.limit.toLocaleString("ro-RO")}
              </span>
            </div>
            <AtmProgressBar
              value={health.dailyRequests.used}
              max={health.dailyRequests.limit}
              size="md"
              variant={progressVariantFor(health.dailyRequests.percentUsed)}
            />
            <div className="flex items-center justify-between text-[13px] sm:text-[11px] text-gray-500 font-mono tabular-nums">
              <span>Trimise azi: {health.dailyRequests.used.toLocaleString("ro-RO")}</span>
              <span>{health.dailyRequests.percentUsed.toFixed(1)}%</span>
            </div>
          </div>
          <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-500 flex items-center justify-between">
            <span>Limite 429 (15 min / 24h):</span>
            <span
              className={`font-mono font-semibold ${
                health.errors.rateLimitedLast15m > 0
                  ? "text-red-600"
                  : health.errors.rateLimitedLast24h > 0
                    ? "text-amber-700"
                    : "text-emerald-700"
              }`}
            >
              {health.errors.rateLimitedLast15m} / {health.errors.rateLimitedLast24h}
            </span>
          </div>
        </div>

        {/* Remaining Monthly USD Budget */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs flex flex-col">
          <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
            <span className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
              Buget Lunar AI Rămas (USD)
            </span>
            <Wallet size={14} className="text-emerald-600" />
          </div>
          <div className="p-4 flex-1 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[25px] sm:text-2xl font-semibold font-mono tabular-nums text-emerald-700">
                {formatUsd(health.monthlyBudgetUsd.remainingUsd)}
              </span>
              <span className="text-[13px] sm:text-[11px] font-mono text-gray-500">
                din {formatUsd(health.monthlyBudgetUsd.limitUsd)}
              </span>
            </div>
            <AtmProgressBar
              value={health.monthlyBudgetUsd.spentUsd}
              max={health.monthlyBudgetUsd.limitUsd}
              size="md"
              variant={progressVariantFor(health.monthlyBudgetUsd.percentUsed)}
            />
            <div className="flex items-center justify-between text-[13px] sm:text-[11px] text-gray-500 font-mono tabular-nums">
              <span>Cheltuit luna asta: {formatUsd(health.monthlyBudgetUsd.spentUsd)}</span>
              <span>Azi: {formatUsd(health.monthlyBudgetUsd.todayUsd)}</span>
            </div>
          </div>
          <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-500 flex items-center justify-between">
            <span>Autonomie estimată:</span>
            <span className="font-mono font-semibold text-brand-navy">
              {health.monthlyBudgetUsd.estimatedDaysLeft === null
                ? "Suficient"
                : `${health.monthlyBudgetUsd.estimatedDaysLeft} zile`}
            </span>
          </div>
        </div>
      </div>

      {/* Payments & Top-up Actions + Agency Quota Watchlist */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Direct Payments & Quota Increase Panel */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs flex flex-col">
          <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center gap-2">
            <CreditCard size={14} className="text-brand-gold" />
            <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
              Plăți, Adăugare Tokeni & Creștere Limite Gemini
            </h3>
          </div>
          <div className="p-4 space-y-3 flex-1">
            <p className="text-[13px] sm:text-xs text-gray-600 leading-relaxed">
              Dacă agențiile primesc eroarea{" "}
              <span className="font-medium text-amber-900">
                „Limita de solicitări Gemini a fost atinsă temporar”
              </span>
              , verifică imediat planul de facturare Google AI / cotele RPM-TPM sau redirecționează
              procesarea pozelor către modul <strong>Batch (-50%)</strong>.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href={health.paymentLinks.aiStudioUsageUrl || "https://aistudio.google.com/usage"}
                target="_blank"
                rel="noopener noreferrer"
                className="p-3 rounded-lg border border-gray-200 hover:border-brand-gold hover:bg-amber-50/30 transition-all flex items-start justify-between gap-2"
              >
                <div>
                  <div className="text-[13px] sm:text-xs font-semibold text-brand-navy">
                    Google AI Studio · Usage & Rate Limits
                  </div>
                  <div className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
                    Verifică cotele reale RPM/TPM/RPD pe fiecare model Gemini
                  </div>
                </div>
                <ExternalLink size={13} className="text-brand-gold shrink-0 mt-0.5" />
              </a>

              <a
                href={health.paymentLinks.aiStudioSpendUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-3 rounded-lg border border-gray-200 hover:border-brand-gold hover:bg-amber-50/30 transition-all flex items-start justify-between gap-2"
              >
                <div>
                  <div className="text-[13px] sm:text-xs font-semibold text-brand-navy">
                    Google AI Studio · Spend & Billing
                  </div>
                  <div className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
                    Vezi cheltuielile reale în USD și tier-ul de facturare
                  </div>
                </div>
                <ExternalLink size={13} className="text-brand-gold shrink-0 mt-0.5" />
              </a>

              <a
                href={health.paymentLinks.cloudBillingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-3 rounded-lg border border-gray-200 hover:border-brand-gold hover:bg-amber-50/30 transition-all flex items-start justify-between gap-2"
              >
                <div>
                  <div className="text-[13px] sm:text-xs font-semibold text-brand-navy">
                    Google Cloud · Plăți & Card
                  </div>
                  <div className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
                    Adaugă metodă de plată, credite sau mărește bugetul
                  </div>
                </div>
                <ExternalLink size={13} className="text-brand-gold shrink-0 mt-0.5" />
              </a>

              <a
                href={health.paymentLinks.cloudQuotasUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-3 rounded-lg border border-gray-200 hover:border-brand-gold hover:bg-amber-50/30 transition-all flex items-start justify-between gap-2"
              >
                <div>
                  <div className="text-[13px] sm:text-xs font-semibold text-brand-navy">
                    Google Cloud · Cote Gemini API
                  </div>
                  <div className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
                    Crește limitele RPM / TPM pentru a elimina erorile 429
                  </div>
                </div>
                <ExternalLink size={13} className="text-brand-gold shrink-0 mt-0.5" />
              </a>

              <button
                type="button"
                onClick={() => navigate("/platform/billing")}
                className="sm:col-span-2 p-3 rounded-lg border border-gray-200 hover:border-brand-navy hover:bg-gray-50 transition-all flex items-start justify-between gap-2 text-left cursor-pointer"
              >
                <div>
                  <div className="text-[13px] sm:text-xs font-semibold text-brand-navy">
                    Facturare & Planuri CRM
                  </div>
                  <div className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
                    Ajustează limitele AI pe planurile agențiilor din platformă
                  </div>
                </div>
                <Wallet size={13} className="text-brand-navy shrink-0 mt-0.5" />
              </button>
            </div>

            {health.paymentLinks.customBillingUrl && (
              <a
                href={health.paymentLinks.customBillingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full px-3 py-2 rounded-lg bg-brand-navy/5 hover:bg-brand-navy/10 text-brand-navy text-[13px] sm:text-xs font-semibold inline-flex items-center justify-between transition-colors"
              >
                <span>Deschide portalul personalizat de plăți configurat</span>
                <ExternalLink size={12} />
              </a>
            )}
          </div>
        </div>

        {/* Agency Quota Watchlist (Proactive Prevention) */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs flex flex-col">
          <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 size={14} className="text-brand-gold" />
              <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                Agenții Aproape de Limita Lunară ({health.agencyQuotaAlerts.length})
              </h3>
            </div>
            <span className="text-[13px] sm:text-[11px] text-gray-500">
              Prag ≥ {health.budgetConfig.warningThresholdPct}%
            </span>
          </div>

          <div className="p-4 flex-1">
            {health.agencyQuotaAlerts.length === 0 ? (
              <div className="h-full min-h-[140px] flex flex-col items-center justify-center text-center gap-1.5 text-[13px] sm:text-xs text-gray-500">
                <CheckCircle2 size={20} className="text-emerald-600" />
                <div className="font-medium text-brand-navy">
                  Nicio agenție nu este aproape de blocare
                </div>
                <div className="text-[13px] sm:text-[11px] text-gray-400 max-w-xs">
                  Toate agențiile sunt sub pragul de atenționare ({health.budgetConfig.warningThresholdPct}%)
                  pentru cota lor lunară de tokeni AI.
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {health.agencyQuotaAlerts.map((ag) => (
                  <div
                    key={ag.tenantId}
                    className="p-3 rounded-lg border border-gray-200 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] sm:text-xs font-semibold text-brand-navy truncate">
                          {ag.agencyName}
                        </div>
                        <div className="text-[12px] sm:text-[10px] font-mono text-gray-400">
                          {formatTokenCount(ag.tokensUsed)} / {formatTokenCount(ag.tokenLimit)} tokeni
                          ({ag.percentUsed.toFixed(1)}%)
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(`/platform/agencies/${ag.tenantId}`)}
                        className="px-2.5 py-1 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-medium cursor-pointer shrink-0"
                      >
                        Mărește cota
                      </button>
                    </div>
                    <AtmProgressBar
                      value={ag.tokensUsed}
                      max={ag.tokenLimit}
                      size="sm"
                      variant={ag.status === "critical" ? "danger" : "warning"}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* CRM Budget & Alert Thresholds Configuration */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs"
      >
        <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal size={14} className="text-brand-gold" />
            <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
              Configurează Bugetul AI & Pragurile de Prevenție (CRM)
            </h3>
          </div>
          <span className="text-[13px] sm:text-[11px] text-gray-500">
            Alarmele apar automat în Super Admin înainte ca agențiile să rămână fără tokeni
          </span>
        </div>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="space-y-1 text-[13px] sm:text-xs">
            <span className="font-medium text-brand-navy">Buget Lunar AI (USD)</span>
            <input
              type="number"
              min={1}
              max={100000}
              step="0.5"
              value={monthlyBudgetUsd}
              onChange={(e) => setMonthlyBudgetUsd(e.target.value)}
              className="w-full h-[48px] sm:h-9 px-3 rounded-lg border border-gray-200 font-mono text-[13px] sm:text-xs focus:outline-none focus:border-brand-navy"
            />
          </label>

          <label className="space-y-1 text-[13px] sm:text-xs">
            <span className="font-medium text-brand-navy">Limită Zilnică Tokeni CRM</span>
            <input
              type="number"
              min={10000}
              max={1000000000}
              step={10000}
              value={dailyTokenLimit}
              onChange={(e) => setDailyTokenLimit(e.target.value)}
              className="w-full h-[48px] sm:h-9 px-3 rounded-lg border border-gray-200 font-mono text-[13px] sm:text-xs focus:outline-none focus:border-brand-navy"
            />
          </label>

          <label className="space-y-1 text-[13px] sm:text-xs">
            <span className="font-medium text-brand-navy">Limită Zilnică Solicitări</span>
            <input
              type="number"
              min={10}
              max={1000000}
              step={50}
              value={dailyRequestLimit}
              onChange={(e) => setDailyRequestLimit(e.target.value)}
              className="w-full h-[48px] sm:h-9 px-3 rounded-lg border border-gray-200 font-mono text-[13px] sm:text-xs focus:outline-none focus:border-brand-navy"
            />
          </label>

          <label className="space-y-1 text-[13px] sm:text-xs">
            <span className="font-medium text-brand-navy">Prag Atenționare (%)</span>
            <input
              type="number"
              min={10}
              max={95}
              value={warningThresholdPct}
              onChange={(e) => setWarningThresholdPct(e.target.value)}
              className="w-full h-[48px] sm:h-9 px-3 rounded-lg border border-gray-200 font-mono text-[13px] sm:text-xs focus:outline-none focus:border-brand-navy"
            />
          </label>

          <label className="space-y-1 text-[13px] sm:text-xs">
            <span className="font-medium text-brand-navy">Prag Critic (%)</span>
            <input
              type="number"
              min={15}
              max={99}
              value={criticalThresholdPct}
              onChange={(e) => setCriticalThresholdPct(e.target.value)}
              className="w-full h-[48px] sm:h-9 px-3 rounded-lg border border-gray-200 font-mono text-[13px] sm:text-xs focus:outline-none focus:border-brand-navy"
            />
          </label>

          <label className="space-y-1 text-[13px] sm:text-xs">
            <span className="font-medium text-brand-navy">
              Link Personalizat Plăți (opțional, https://)
            </span>
            <input
              type="url"
              placeholder="https://console.cloud.google.com/billing/..."
              value={billingPortalUrl}
              onChange={(e) => setBillingPortalUrl(e.target.value)}
              className="w-full h-[48px] sm:h-9 px-3 rounded-lg border border-gray-200 text-[13px] sm:text-xs focus:outline-none focus:border-brand-navy"
            />
          </label>
        </div>

        <div className="px-4 py-3 bg-gray-50/70 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-[13px] sm:text-xs text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRecommendBatchOn429}
              onChange={(e) => setAutoRecommendBatchOn429(e.target.checked)}
              className="rounded border-gray-300 text-brand-navy focus:ring-brand-navy"
            />
            <span>Recomandă automat modul Batch (-50%) când apar limite temporare 429</span>
          </label>

          <div className="flex items-center gap-3">
            {saveMessage && (
              <span
                className={`text-[13px] sm:text-xs font-medium ${
                  saveMessage.type === "ok" ? "text-emerald-700" : "text-red-600"
                }`}
              >
                {saveMessage.text}
              </span>
            )}
            <button
              type="submit"
              disabled={isSaving}
              className="h-[48px] sm:h-9 px-4 rounded-lg bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 text-white text-[13px] sm:text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Save size={13} className="text-brand-gold" />
              {isSaving ? "Se salvează..." : "Salvează Pragurile"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
