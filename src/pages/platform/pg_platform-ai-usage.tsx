import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Building2,
  Cpu,
  CreditCard,
  DollarSign,
  ExternalLink,
  FileText,
  Gauge,
  Image as ImageIcon,
  Layers,
  PhoneCall,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Wand2,
  Zap,
} from "lucide-react";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { MolPageSubmenuBar } from "../../ui/molecules/common/mol_page-submenu-bar";
import {
  MolSubmenuTabs,
  type SubmenuTabItem,
} from "../../ui/molecules/common/mol_submenu-tabs";
import {
  OrgPlatformAiAgencyBreakdown,
  OrgPlatformAiEventsLedger,
  formatTokenCount,
  formatUsd,
} from "../../ui/organisms/platform/org_platform-ai-usage-tables";
import { OrgPlatformAiErrorLogs } from "../../ui/organisms/platform/org_platform-ai-error-logs";
import { OrgPlatformAiHealthPanel } from "../../ui/organisms/platform/org_platform-ai-health-panel";
import { useAuth } from "../../core/auth/ctx_auth";
import {
  AI_FEATURE_CATALOG,
  AI_FEATURE_MAP,
  isValidAiFeatureId,
  type AiFeatureId,
  type AiFeatureTabId,
  type AiPlatformUsageResponse,
  type PlatformAiHealthSnapshot,
} from "../../core/telemetry/typ_ai-usage-events";

const FEATURE_TAB_ICONS: Record<AiFeatureId, React.ReactNode> = {
  cover_photo_ai: <Sparkles size={13} />,
  cover_photo_batch: <Layers size={13} />,
  photo_set_enhance: <ImageIcon size={13} />,
  extract_property_full: <Wand2 size={13} />,
  extract_property_basic: <Zap size={13} />,
  generate_property_text: <FileText size={13} />,
  ai_voice_call: <PhoneCall size={13} />,
};

type TimeframeOption = "all" | "1" | "7" | "30";

function parseInitialTab(raw: string | null): AiFeatureTabId {
  if (!raw) return "all";
  if (raw === "all" || raw === "monitor" || raw === "errors" || isValidAiFeatureId(raw)) {
    return raw;
  }
  return "all";
}

export const PgPlatformAiUsage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<AiFeatureTabId>(() =>
    parseInitialTab(searchParams.get("tab"))
  );
  const [selectedTenantId, setSelectedTenantId] = useState<string>("all");
  const [timeframe, setTimeframe] = useState<TimeframeOption>("all");
  const [searchInput, setSearchInput] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");

  const [data, setData] = useState<AiPlatformUsageResponse | null>(null);
  const [health, setHealth] = useState<PlatformAiHealthSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isHealthLoading, setIsHealthLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const paramTab = parseInitialTab(searchParams.get("tab"));
    if (paramTab !== activeTab && searchParams.get("tab")) {
      setActiveTab(paramTab);
    }
  }, [searchParams, activeTab]);

  const handleSelectTab = useCallback(
    (nextTab: AiFeatureTabId) => {
      setActiveTab(nextTab);
      const nextParams = new URLSearchParams(searchParams);
      if (nextTab === "all") {
        nextParams.delete("tab");
      } else {
        nextParams.set("tab", nextTab);
      }
      setSearchParams(nextParams, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchAiHealth = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setIsHealthLoading(true);
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/platform/ai/health", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json().catch(() => null);
        if (res.ok && json?.success) {
          setHealth(json.data as PlatformAiHealthSnapshot);
        }
      } catch {
        // Non-fatal background refresh
      } finally {
        if (!silent) setIsHealthLoading(false);
      }
    },
    [user]
  );

  const fetchAiUsage = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!user) return;
      if (mode === "refresh") {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);

      try {
        const token = await user.getIdToken();
        const params = new URLSearchParams();
        params.set("feature", activeTab);
        if (selectedTenantId && selectedTenantId !== "all") {
          params.set("tenantId", selectedTenantId);
        }
        if (timeframe !== "all") {
          params.set("days", timeframe);
        }
        if (debouncedSearch) {
          params.set("search", debouncedSearch);
        }
        params.set("limit", "250");

        const res = await fetch(`/api/platform/ai/events?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          throw new Error(
            json?.error || "Nu s-au putut încărca datele de consum AI."
          );
        }
        setData(json.data as AiPlatformUsageResponse);
      } catch (err: any) {
        setErrorMessage(
          err?.message || "Eroare la încărcarea datelor de consum AI."
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [user, activeTab, selectedTenantId, timeframe, debouncedSearch]
  );

  useEffect(() => {
    fetchAiUsage("initial");
  }, [fetchAiUsage]);

  // Real-time health polling (every 15s while Super Admin is on the AI section)
  useEffect(() => {
    if (!user) return;
    fetchAiHealth(false);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchAiHealth(true);
      }
    }, 15_000);
    return () => window.clearInterval(intervalId);
  }, [user, fetchAiHealth]);

  const handleSaveBudget = useCallback(
    async (payload: {
      monthlyBudgetUsd: number;
      dailyTokenLimit: number;
      dailyRequestLimit: number;
      warningThresholdPct: number;
      criticalThresholdPct: number;
      billingPortalUrl: string;
      autoRecommendBatchOn429: boolean;
    }) => {
      if (!user) throw new Error("Sesiune neautentificată.");
      const token = await user.getIdToken();
      const res = await fetch("/api/platform/ai/budget", {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(
          json?.error?.message ||
            (typeof json?.error === "string" ? json.error : null) ||
            "Nu s-au putut salva pragurile AI."
        );
      }
      setHealth(json.data as PlatformAiHealthSnapshot);
    },
    [user]
  );

  const handleRefreshAll = useCallback(() => {
    fetchAiUsage("refresh");
    fetchAiHealth(true);
  }, [fetchAiUsage, fetchAiHealth]);

  const featureCountMap = useMemo(() => {
    const map = new Map<AiFeatureId, number>();
    if (data?.features) {
      for (const f of data.features) {
        map.set(f.featureId, f.requestsCount);
      }
    }
    return map;
  }, [data]);

  const totalAllFeaturesRequests = useMemo(() => {
    if (!data?.features) return undefined;
    return data.features.reduce((sum, f) => sum + f.requestsCount, 0);
  }, [data]);

  const submenuTabs = useMemo<SubmenuTabItem<AiFeatureTabId>[]>(() => {
    const allTab: SubmenuTabItem<AiFeatureTabId> = {
      id: "all",
      label: "Toate",
      icon: <Cpu size={13} />,
      count: totalAllFeaturesRequests,
    };

    const monitorTab: SubmenuTabItem<AiFeatureTabId> = {
      id: "monitor",
      label: "Monitorizare & Plăți",
      icon: <Gauge size={13} />,
      hasIndicator: Boolean(health && health.status !== "healthy"),
    };

    const errorsTab: SubmenuTabItem<AiFeatureTabId> = {
      id: "errors",
      label: "Jurnal Erori",
      icon: <AlertTriangle size={13} />,
      count: data?.totalErrorsCount,
      hasIndicator: Boolean(health && health.errors.rateLimitedLast15m > 0),
    };

    const featureTabs: SubmenuTabItem<AiFeatureTabId>[] =
      AI_FEATURE_CATALOG.map((feature) => ({
        id: feature.id,
        label: feature.shortLabel,
        icon: FEATURE_TAB_ICONS[feature.id],
        count: featureCountMap.get(feature.id),
      }));

    return [allTab, monitorTab, errorsTab, ...featureTabs];
  }, [featureCountMap, totalAllFeaturesRequests, data?.totalErrorsCount, health]);

  const activeFeatureDef =
    activeTab !== "all" && activeTab !== "monitor" && activeTab !== "errors"
      ? AI_FEATURE_MAP[activeTab]
      : null;

  const totals = data?.totals ?? {
    requestsCount: 0,
    successCount: 0,
    rateLimitedCount: 0,
    errorCount: 0,
    promptTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    costUsd: 0,
    uniqueAgenciesCount: 0,
    uniqueAgentsCount: 0,
  };

  const subHeaderNode = (
    <MolPageSubmenuBar
      surface="white"
      leftSlot={
        <MolSubmenuTabs<AiFeatureTabId>
          tabs={submenuTabs}
          activeId={activeTab}
          onSelect={handleSelectTab}
          className="flex items-center gap-2 shrink-0 overflow-x-auto no-scrollbar max-w-full"
        />
      }
    />
  );

  return (
    <CmpPlatformLayout title="AI" subHeader={subHeaderNode}>
      <div className="space-y-4">
        {/* Compact Real-Time CRM Token Pool & Alert Strip (visible on non-monitor tabs) */}
        {activeTab !== "monitor" && health && (
          <div
            className={`border rounded-xl px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-3 text-[13px] sm:text-xs ${
              health.status === "critical"
                ? "bg-red-50/90 border-red-200 text-red-900"
                : health.status === "warning"
                  ? "bg-amber-50/90 border-amber-200 text-amber-950"
                  : "bg-white border-gray-200 text-brand-navy"
            }`}
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Activity
                  size={13}
                  className={
                    health.status === "critical"
                      ? "text-red-600"
                      : health.status === "warning"
                        ? "text-amber-600"
                        : "text-emerald-600"
                  }
                />
                Tokeni rămași azi:{" "}
                <span className="font-mono tabular-nums">
                  {formatTokenCount(health.dailyTokens.remaining)} /{" "}
                  {formatTokenCount(health.dailyTokens.limit)}
                </span>
              </span>

              <span className="text-gray-400 hidden sm:inline">|</span>

              <span className="font-mono tabular-nums">
                Buget lunar rămas:{" "}
                <strong className="text-emerald-700">
                  {formatUsd(health.monthlyBudgetUsd.remainingUsd)}
                </strong>{" "}
                / {formatUsd(health.monthlyBudgetUsd.limitUsd)}
              </span>

              {health.errors.totalErrorsLast24h > 0 && (
                <>
                  <span className="text-gray-400 hidden sm:inline">|</span>
                  <button
                    type="button"
                    onClick={() => handleSelectTab("errors")}
                    className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:underline cursor-pointer"
                  >
                    <AlertTriangle size={12} />
                    {health.errors.rateLimitedLast24h} limite 429 (24h)
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSelectTab("monitor")}
                className="h-[40px] sm:h-7 px-2.5 rounded-md bg-white/90 hover:bg-white border border-gray-300 text-brand-navy text-[13px] sm:text-[11px] font-semibold cursor-pointer transition-colors"
              >
                Monitorizare & Praguri
              </button>
              <a
                href={
                  health.paymentLinks.aiStudioBillingUrl ||
                  health.paymentLinks.aiStudioSpendUrl
                }
                target="_blank"
                rel="noopener noreferrer"
                className="h-[40px] sm:h-7 px-2.5 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
              >
                <CreditCard size={11} className="text-brand-gold" />
                Plăți Gemini
                <ExternalLink size={10} />
              </a>
            </div>
          </div>
        )}

        {/* TAB: MONITORIZARE & PLĂȚI (Real-time CRM Token Pool, Payments, Preventive Thresholds) */}
        {activeTab === "monitor" ? (
          <OrgPlatformAiHealthPanel
            health={health}
            isLoading={isHealthLoading}
            isRefreshing={isRefreshing}
            onRefresh={handleRefreshAll}
            onSaveBudget={handleSaveBudget}
            onJumpToErrors={() => handleSelectTab("errors")}
          />
        ) : (
          <>
            {/* Active Sub-Section Context & Privacy Banner */}
            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-navy/5 border border-brand-navy/10 text-brand-navy flex items-center justify-center shrink-0 mt-0.5">
                  {activeTab === "errors" ? (
                    <AlertTriangle size={15} className="text-amber-600" />
                  ) : activeFeatureDef ? (
                    FEATURE_TAB_ICONS[activeFeatureDef.id]
                  ) : (
                    <Cpu size={15} />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-title text-[16px] sm:text-[14px] font-semibold text-brand-navy">
                      {activeTab === "errors"
                        ? "Jurnal Erori AI (Agenție › Agent)"
                        : activeFeatureDef
                          ? activeFeatureDef.label
                          : "Toate Funcționalitățile AI"}
                    </h2>
                    {activeFeatureDef && (
                      <span className="font-mono text-[13px] sm:text-[11px] px-2 py-0.5 rounded bg-gray-100 text-gray-600">
                        {activeFeatureDef.defaultModel}
                      </span>
                    )}
                    {activeFeatureDef?.isBatchDiscount && (
                      <span className="text-[12px] sm:text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Tarif Batch -50%
                      </span>
                    )}
                  </div>
                  <p className="text-[13px] sm:text-xs text-gray-600 mt-0.5 leading-relaxed">
                    {activeTab === "errors"
                      ? "Toate erorile AI și limitele temporare Gemini (429) înregistrate în aplicație, organizate pe Agenție › Agent cu mesajul exact și ora incidentului."
                      : activeFeatureDef
                        ? activeFeatureDef.description
                        : "Monitorizare unificată pe fiecare funcționalitate AI din aplicație: agenție, agent, dată/oră, volum tokeni (input/output) și cost calculat în USD."}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-[13px] sm:text-[11px] text-gray-500 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 shrink-0">
                <ShieldCheck size={14} className="text-emerald-600 shrink-0" />
                <span>
                  Doar metadate (agenție, agent, tokeni, USD, cod eroare) · fără prompturi sau date private
                </span>
              </div>
            </div>

            {/* Filter Bar (shared for All, Errors, and Feature Tabs) */}
            <div className="bg-white border border-gray-200 rounded-xl p-3 shadow-xs flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px]">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Caută agenție, agent, email, model, mesaj eroare sau ID proprietate..."
                  className="w-full h-[48px] sm:h-9 pl-8 pr-3 text-[13px] sm:text-xs border border-gray-200 rounded-lg bg-gray-50/60 focus:bg-white focus:outline-none focus:border-brand-navy transition-colors"
                />
              </div>

              <select
                value={selectedTenantId}
                onChange={(e) => setSelectedTenantId(e.target.value)}
                aria-label="Filtrează după agenție"
                className="h-[48px] sm:h-9 px-3 text-[13px] sm:text-xs border border-gray-200 rounded-lg bg-white text-brand-navy focus:outline-none focus:border-brand-navy"
              >
                <option value="all">Toate agențiile</option>
                {(data?.agenciesFilterOptions || []).map((ag) => (
                  <option key={ag.tenantId} value={ag.tenantId}>
                    {ag.agencyName}
                  </option>
                ))}
              </select>

              <select
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value as TimeframeOption)}
                aria-label="Filtrează după perioadă"
                className="h-[48px] sm:h-9 px-3 text-[13px] sm:text-xs border border-gray-200 rounded-lg bg-white text-brand-navy focus:outline-none focus:border-brand-navy"
              >
                <option value="all">Tot istoricul</option>
                <option value="1">Ultimele 24 ore</option>
                <option value="7">Ultimele 7 zile</option>
                <option value="30">Ultimele 30 zile</option>
              </select>

              {(selectedTenantId !== "all" ||
                timeframe !== "all" ||
                searchInput.trim() !== "") && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTenantId("all");
                    setTimeframe("all");
                    setSearchInput("");
                  }}
                  className="h-[48px] sm:h-9 px-3 text-[13px] sm:text-xs font-medium text-gray-600 hover:text-brand-navy border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors cursor-pointer"
                >
                  Resetează filtre
                </button>
              )}

              <button
                type="button"
                onClick={handleRefreshAll}
                disabled={isRefreshing || isLoading}
                className="h-[48px] sm:h-9 px-3 text-[13px] sm:text-xs font-medium text-brand-navy bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded-lg inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  size={13}
                  className={isRefreshing ? "animate-spin" : ""}
                />
                Actualizează
              </button>
            </div>

            {errorMessage && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-[13px] sm:text-xs flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* TAB: JURNAL ERORI (Grouped by Agency > Agent) */}
            {activeTab === "errors" ? (
              <OrgPlatformAiErrorLogs
                groups={data?.errorGroupsByAgency || []}
                totalErrorsCount={data?.totalErrorsCount || 0}
                isLoading={isLoading}
                onJumpToMonitor={() => handleSelectTab("monitor")}
              />
            ) : (
              <>
                {/* KPI Cards for All / Individual Feature Tabs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Cost USD */}
                  <div className="bg-white border border-gray-200 hover:border-brand-gold/50 hover:shadow-md rounded-xl overflow-hidden shadow-xs flex flex-col transition-all">
                    <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
                      <span className="font-title text-[14px] sm:text-[12px] font-medium text-brand-navy">
                        Cost Total (USD)
                      </span>
                      <DollarSign size={14} className="text-emerald-600" />
                    </div>
                    <div className="p-4 flex-1">
                      <p className="text-[25px] sm:text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
                        {formatUsd(totals.costUsd)}
                      </p>
                    </div>
                    <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-500">
                      Tarife Gemini API · Batch -50% inclus
                    </div>
                  </div>

                  {/* Tokens */}
                  <div className="bg-white border border-gray-200 hover:border-brand-gold/50 hover:shadow-md rounded-xl overflow-hidden shadow-xs flex flex-col transition-all">
                    <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
                      <span className="font-title text-[14px] sm:text-[12px] font-medium text-brand-navy">
                        Tokeni Consumați
                      </span>
                      <Cpu size={14} className="text-brand-gold" />
                    </div>
                    <div className="p-4 flex-1">
                      <p className="text-[25px] sm:text-2xl font-semibold text-brand-navy font-mono tabular-nums">
                        {formatTokenCount(totals.totalTokens)}
                      </p>
                    </div>
                    <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-500 font-mono tabular-nums">
                      {formatTokenCount(totals.promptTokens)} in ·{" "}
                      {formatTokenCount(totals.outputTokens)} out
                    </div>
                  </div>

                  {/* Requests & 429 status */}
                  <div className="bg-white border border-gray-200 hover:border-brand-gold/50 hover:shadow-md rounded-xl overflow-hidden shadow-xs flex flex-col transition-all">
                    <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
                      <span className="font-title text-[14px] sm:text-[12px] font-medium text-brand-navy">
                        Solicitări AI
                      </span>
                      {totals.rateLimitedCount > 0 ? (
                        <AlertTriangle size={14} className="text-amber-600" />
                      ) : (
                        <Zap size={14} className="text-brand-navy" />
                      )}
                    </div>
                    <div className="p-4 flex-1">
                      <p className="text-[25px] sm:text-2xl font-semibold text-brand-navy font-mono tabular-nums">
                        {totals.requestsCount.toLocaleString("ro-RO")}
                      </p>
                    </div>
                    <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-500 flex items-center gap-2 font-mono tabular-nums">
                      <span className="text-emerald-700">{totals.successCount} OK</span>
                      {totals.rateLimitedCount > 0 && (
                        <button
                          type="button"
                          onClick={() => handleSelectTab("errors")}
                          className="text-amber-700 font-medium hover:underline cursor-pointer"
                        >
                          · {totals.rateLimitedCount} limite 429
                        </button>
                      )}
                      {totals.errorCount > 0 && (
                        <button
                          type="button"
                          onClick={() => handleSelectTab("errors")}
                          className="text-red-600 hover:underline cursor-pointer"
                        >
                          · {totals.errorCount} erori
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Agencies & Agents */}
                  <div className="bg-white border border-gray-200 hover:border-brand-gold/50 hover:shadow-md rounded-xl overflow-hidden shadow-xs flex flex-col transition-all">
                    <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
                      <span className="font-title text-[14px] sm:text-[12px] font-medium text-brand-navy">
                        Agenții & Agenți Activi
                      </span>
                      <Building2 size={14} className="text-brand-gold" />
                    </div>
                    <div className="p-4 flex-1">
                      <p className="text-[25px] sm:text-2xl font-semibold text-brand-navy font-mono tabular-nums">
                        {totals.uniqueAgenciesCount}{" "}
                        <span className="text-[14px] sm:text-sm font-normal text-gray-400">
                          / {totals.uniqueAgentsCount} agenți
                        </span>
                      </p>
                    </div>
                    <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-500">
                      Agenții și utilizatori unici în selecție
                    </div>
                  </div>
                </div>

                {/* Per-Agency Breakdown */}
                <OrgPlatformAiAgencyBreakdown
                  rows={data?.agencyBreakdown || []}
                  selectedTenantId={selectedTenantId}
                  onSelectTenant={setSelectedTenantId}
                  isLoading={isLoading}
                />

                {/* Detailed Chronological Events Ledger */}
                <OrgPlatformAiEventsLedger
                  events={data?.events || []}
                  totalMatchingEvents={data?.totalMatchingEvents || 0}
                  activeFeature={activeTab}
                  isLoading={isLoading}
                />
              </>
            )}
          </>
        )}
      </div>
    </CmpPlatformLayout>
  );
};
