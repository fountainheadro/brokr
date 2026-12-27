import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Timer,
  Clock,
  Play,
  RotateCcw,
  Save,
  Trash2,
  ExternalLink,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Info,
  Radar,
  Globe,
  MapPin,
  Phone,
  User,
  Link2,
  Plus,
  Building2,
  Code2,
  ChevronDown,
} from "lucide-react";
import toast from "react-hot-toast";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { sanitizeExternalHttpUrl } from "../../utils/urlUtils";
import { useAuth } from "../../core/auth/ctx_auth";
import { OlxLeadFilterForm } from "../../components/OlxLeadFilterPanel";
import {
  OLX_SCAN_INTERVAL_OPTIONS,
  OLX_SCAN_COUNT_OPTIONS,
  OLX_MAX_AGE_STEPS,
  DEFAULT_OLX_MIN_AD_AGE_HOURS,
  DEFAULT_OLX_MAX_AD_AGE_HOURS,
} from "../../components/OlxLeadDrawer";
import {
  countActiveOlxFilters,
  type OlxLeadFilters,
} from "../../utils/olxFilterUtils";
import { resolveLeadDisplayArea } from "../../utils/zoneResolutionUtils";
import {
  platformAutoCrawlService,
  DEFAULT_PLATFORM_AUTO_CRAWL_CONFIG,
  CRAWL_PORTAL_ORDER,
  CRAWL_PORTAL_META,
  createEmptyPortalFilters,
  detectLeadPortalFromUrl,
  type CrawlPortalId,
  type PlatformAutoCrawlConfig,
} from "../../services/platformAutoCrawlService";
import { CrawlBlockedError } from "../../utils/importPropertyFromCrawl";
import type { Lead } from "../../services/leadsService";
import { AtmLoadMoreButton } from "../../ui/atoms/common/atm_load-more-button";

const PLATFORM_CRAWL_PAGE_SIZE = 9;

export const PgPlatformAutoCrawl: React.FC = () => {
  const { user } = useAuth();
  const [config, setConfig] = useState<PlatformAutoCrawlConfig>(() =>
    platformAutoCrawlService.getCachedConfig()
  );
  const [sharedLeads, setSharedLeads] = useState<Lead[]>([]);
  const [sharedCursor, setSharedCursor] = useState<unknown | null>(null);
  const [hasMoreShared, setHasMoreShared] = useState<boolean>(false);
  const [totalSharedLeadsCount, setTotalSharedLeadsCount] = useState<number | null>(null);
  const [isLoadingShared, setIsLoadingShared] = useState<boolean>(false);
  const [isLoadingMoreShared, setIsLoadingMoreShared] = useState<boolean>(false);
  const [isLoadingConfig, setIsLoadingConfig] = useState<boolean>(true);
  const [isSavingConfig, setIsSavingConfig] = useState<boolean>(false);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanningPortal, setScanningPortal] = useState<CrawlPortalId | "all" | null>(null);
  const [openPortalAccordion, setOpenPortalAccordion] = useState<CrawlPortalId | null>("olx");
  const [isClearingAll, setIsClearingAll] = useState<boolean>(false);
  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false);
  const [manualUrl, setManualUrl] = useState<string>("");
  const [manualHtml, setManualHtml] = useState<string>("");
  const [showManualHtmlFallback, setShowManualHtmlFallback] = useState<boolean>(false);
  const [isImportingUrl, setIsImportingUrl] = useState<boolean>(false);
  const [manualUrlError, setManualUrlError] = useState<string | null>(null);

  const configRef = useRef<PlatformAutoCrawlConfig>(config);
  const sharedLeadsRef = useRef<Lead[]>(sharedLeads);
  const isScanningRef = useRef<boolean>(false);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    sharedLeadsRef.current = sharedLeads;
  }, [sharedLeads]);

  // Load persisted global auto-crawl configuration
  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!user) return;
      setIsLoadingConfig(true);
      try {
        const loaded = await platformAutoCrawlService.loadConfig();
        if (active) setConfig(loaded);
      } finally {
        if (active) setIsLoadingConfig(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [user?.uid]);

  const loadInitialSharedLeads = useCallback(async () => {
    if (!user) return;
    setIsLoadingShared(true);
    try {
      const [page, totalCount] = await Promise.all([
        platformAutoCrawlService.fetchSharedLeadsPage({
          pageSize: PLATFORM_CRAWL_PAGE_SIZE,
        }),
        platformAutoCrawlService.fetchSharedLeadsTotalCount(),
      ]);
      setSharedLeads(page.items);
      sharedLeadsRef.current = page.items;
      setSharedCursor(page.nextCursor);
      setHasMoreShared(page.hasMore);
      if (totalCount !== null) setTotalSharedLeadsCount(totalCount);
    } catch (err) {
      console.warn("[PgPlatformAutoCrawl] Failed loading shared leads page:", err);
    } finally {
      setIsLoadingShared(false);
    }
  }, [user]);

  const handleLoadMoreSharedLeads = useCallback(async () => {
    if (!hasMoreShared || !sharedCursor || isLoadingMoreShared) return;
    setIsLoadingMoreShared(true);
    try {
      const page = await platformAutoCrawlService.fetchSharedLeadsPage({
        pageSize: PLATFORM_CRAWL_PAGE_SIZE,
        cursor: sharedCursor,
      });
      setSharedLeads((prev) => {
        const seen = new Set(prev.map((item) => item.id).filter(Boolean));
        const next = [...prev];
        for (const item of page.items) {
          if (item.id && seen.has(item.id)) continue;
          if (item.id) seen.add(item.id);
          next.push(item);
        }
        sharedLeadsRef.current = next;
        return next;
      });
      setSharedCursor(page.nextCursor);
      setHasMoreShared(page.hasMore);
    } catch (err) {
      console.warn("[PgPlatformAutoCrawl] Failed loading more shared leads:", err);
      toast.error("Nu s-au putut încărca următoarele lead-uri globale.");
    } finally {
      setIsLoadingMoreShared(false);
    }
  }, [hasMoreShared, sharedCursor, isLoadingMoreShared]);

  // Load initial 9 shared leads & repair any legacy non-sequential IDs in bounded batches
  useEffect(() => {
    if (!user) return;
    void platformAutoCrawlService.normalizeLegacySharedLeadIds().catch(() => {});
    void loadInitialSharedLeads();
  }, [user?.uid, loadInitialSharedLeads]);

  const persistConfig = useCallback(async (next: PlatformAutoCrawlConfig, showToast = false) => {
    setConfig(next);
    configRef.current = next;
    setIsSavingConfig(true);
    try {
      await platformAutoCrawlService.saveConfig(next);
      if (showToast) {
        toast.success("Configurarea Auto Crawl a fost salvată.");
      }
    } catch (err: any) {
      console.warn("[PgPlatformAutoCrawl] Failed saving config:", err);
      if (showToast) {
        toast.error(err?.message || "Nu s-a putut salva configurarea Auto Crawl.");
      }
    } finally {
      setIsSavingConfig(false);
    }
  }, []);

  const runScan = useCallback(
    async (isManual = false, targetPortal?: CrawlPortalId) => {
      if (isScanningRef.current || !user) return;
      isScanningRef.current = true;
      setIsScanning(true);
      setScanningPortal(targetPortal ?? "all");
      try {
        const currentCfg = configRef.current;
        const result = await platformAutoCrawlService.runAutoCrawlScan(
          currentCfg,
          sharedLeadsRef.current,
          targetPortal
        );

        const nextInterval =
          !targetPortal &&
          result.addedCount === 0 &&
          (result.warning || result.saveErrors.length > 0 || result.notice?.type === "info")
            ? 0
            : currentCfg.scanIntervalMinutes;

        const nextConfig: PlatformAutoCrawlConfig = {
          ...currentCfg,
          scanIntervalMinutes: nextInterval,
          lastScanAt: Date.now(),
          lastScanNotice: result.notice,
        };
        await persistConfig(nextConfig, false);

        if (result.addedCount > 0) {
          await loadInitialSharedLeads();
          toast.success(
            `${result.addedCount} ${result.addedCount === 1 ? "anunț nou importat" : "anunțuri noi importate"} și distribuite către toate agențiile.`
          );
        } else if (isManual && result.notice) {
          if (result.notice.type === "error") {
            toast.error(result.notice.message);
          } else {
            toast(result.notice.message);
          }
        }
      } catch (err: any) {
        const portalName = targetPortal ? CRAWL_PORTAL_META[targetPortal].label : "portale";
        const errMsg = err?.message || `Eroare necunoscută la scanarea anunțurilor (${portalName})`;
        const nextConfig: PlatformAutoCrawlConfig = {
          ...configRef.current,
          scanIntervalMinutes: targetPortal ? configRef.current.scanIntervalMinutes : 0,
          lastScanNotice: {
            type: "error",
            title: `Eroare autocrawler ${portalName}`,
            message: errMsg,
            timestamp: Date.now(),
          },
        };
        await persistConfig(nextConfig, false);
        if (isManual) toast.error(errMsg);
      } finally {
        isScanningRef.current = false;
        setIsScanning(false);
        setScanningPortal(null);
      }
    },
    [loadInitialSharedLeads, persistConfig, user]
  );

  // Phase 6: Scheduled periodic scanning is owned exclusively by the backend Cloud Scheduler
  // worker (/internal/workers/platform-auto-crawl) using a fenced Firestore lease so scans run
  // reliably even when all browser tabs are closed. Manual "Scanează acum" invokes runScan(true).

  // Dual-knob Ad Age slider math (strict invariant: 0 <= minStepIndex < maxStepIndex <= lastIdx)
  const lastIdx = OLX_MAX_AGE_STEPS.length - 1;
  const rawMinIdx = OLX_MAX_AGE_STEPS.findIndex((s) => s.hours === config.minAdAgeHours);
  const rawMaxIdx = OLX_MAX_AGE_STEPS.findIndex((s) => s.hours === config.maxAdAgeHours);
  let maxStepIndex = rawMaxIdx >= 1 ? rawMaxIdx : lastIdx;
  let minStepIndex = rawMinIdx >= 0 ? rawMinIdx : 0;
  if (minStepIndex >= maxStepIndex) {
    minStepIndex = Math.max(0, maxStepIndex - 1);
    if (maxStepIndex <= minStepIndex) {
      maxStepIndex = Math.min(lastIdx, minStepIndex + 1);
    }
  }
  const minAgeStep = OLX_MAX_AGE_STEPS[minStepIndex];
  const maxAgeStep = OLX_MAX_AGE_STEPS[maxStepIndex];
  const minPct = (minStepIndex / lastIdx) * 100;
  const maxPct = (maxStepIndex / lastIdx) * 100;

  const handleMinIdxChange = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(maxStepIndex - 1, nextIdx));
    const step = OLX_MAX_AGE_STEPS[clamped];
    if (step) {
      setConfig((prev) => ({ ...prev, minAdAgeHours: step.hours }));
    }
  };

  const handleMaxIdxChange = (nextIdx: number) => {
    const clamped = Math.min(lastIdx, Math.max(minStepIndex + 1, nextIdx));
    const step = OLX_MAX_AGE_STEPS[clamped];
    if (step) {
      setConfig((prev) => ({ ...prev, maxAdAgeHours: step.hours }));
    }
  };

  const handleStepLabelClick = (idx: number) => {
    if (idx <= minStepIndex) {
      handleMinIdxChange(idx);
    } else if (idx >= maxStepIndex) {
      handleMaxIdxChange(idx);
    } else {
      const distToMin = idx - minStepIndex;
      const distToMax = maxStepIndex - idx;
      if (distToMin <= distToMax && idx <= maxStepIndex - 1) {
        handleMinIdxChange(idx);
      } else if (idx >= minStepIndex + 1) {
        handleMaxIdxChange(idx);
      }
    }
  };

  const handleIntervalChange = (minutes: number) => {
    const next: PlatformAutoCrawlConfig = {
      ...config,
      scanIntervalMinutes: minutes,
    };
    void persistConfig(next, false);
    if (minutes > 0) {
      void runScan(true);
    }
  };

  const handlePortalFiltersChange = (portalId: CrawlPortalId, nextFilters: OlxLeadFilters) => {
    setConfig((prev) => ({
      ...prev,
      ...(portalId === "olx" ? { filters: nextFilters } : {}),
      portals: {
        ...prev.portals,
        [portalId]: {
          ...prev.portals[portalId],
          filters: nextFilters,
        },
      },
    }));
  };

  const handleTogglePortalEnabled = (portalId: CrawlPortalId) => {
    const nextEnabled = !config.portals[portalId].enabled;
    const nextConfig: PlatformAutoCrawlConfig = {
      ...config,
      portals: {
        ...config.portals,
        [portalId]: {
          ...config.portals[portalId],
          enabled: nextEnabled,
        },
      },
    };
    void persistConfig(nextConfig, false);
  };

  const handleResetPortalFilters = (portalId: CrawlPortalId) => {
    const empty = createEmptyPortalFilters();
    const nextConfig: PlatformAutoCrawlConfig = {
      ...config,
      ...(portalId === "olx" ? { filters: empty } : {}),
      portals: {
        ...config.portals,
        [portalId]: {
          ...config.portals[portalId],
          filters: empty,
        },
      },
    };
    void persistConfig(nextConfig, true);
  };

  const handleReset = () => {
    const resetCfg: PlatformAutoCrawlConfig = {
      ...DEFAULT_PLATFORM_AUTO_CRAWL_CONFIG,
      filters: createEmptyPortalFilters(),
      portals: {
        olx: { enabled: true, filters: createEmptyPortalFilters() },
        storia: { enabled: true, filters: createEmptyPortalFilters() },
        publi24: { enabled: true, filters: createEmptyPortalFilters() },
      },
      minAdAgeHours: DEFAULT_OLX_MIN_AD_AGE_HOURS,
      maxAdAgeHours: DEFAULT_OLX_MAX_AD_AGE_HOURS,
      lastScanAt: config.lastScanAt,
      lastScanNotice: null,
    };
    void persistConfig(resetCfg, true);
  };

  const handleDeleteLead = async (leadId: string) => {
    try {
      await platformAutoCrawlService.deleteSharedLead(leadId);
      setSharedLeads((prev) => {
        const next = prev.filter((item) => item.id !== leadId);
        sharedLeadsRef.current = next;
        return next;
      });
      setTotalSharedLeadsCount((prev) => (prev !== null ? Math.max(0, prev - 1) : prev));
      toast.success("Lead-ul a fost șters din fluxul global.");
    } catch (err: any) {
      toast.error(err?.message || "Eroare la ștergerea lead-ului.");
    }
  };

  const handleClearAllShared = async () => {
    setIsClearingAll(true);
    try {
      const removed = await platformAutoCrawlService.clearAllSharedLeads();
      setConfirmClearAll(false);
      setSharedLeads([]);
      sharedLeadsRef.current = [];
      setSharedCursor(null);
      setHasMoreShared(false);
      setTotalSharedLeadsCount(0);
      toast.success(`${removed} lead-uri globale au fost eliminate.`);
    } catch (err: any) {
      toast.error(err?.message || "Nu s-au putut șterge lead-urile globale.");
    } finally {
      setIsClearingAll(false);
    }
  };

  const handleManualUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isImportingUrl || !user) return;
    const trimmed = manualUrl.trim();
    if (!trimmed) {
      setManualUrlError("Introdu un URL valid al anunțului.");
      return;
    }

    setIsImportingUrl(true);
    setManualUrlError(null);
    try {
      const result = await platformAutoCrawlService.importSingleUrlAsSharedLead({
        url: trimmed,
        html: manualHtml.trim() || undefined,
        existingLeads: sharedLeadsRef.current,
      });

      setManualUrl("");
      setManualHtml("");
      setShowManualHtmlFallback(false);
      setManualUrlError(null);

      await persistConfig(
        {
          ...configRef.current,
          lastScanNotice: result.notice,
        },
        false
      );

      await loadInitialSharedLeads();
      toast.success(`Anunțul #${result.propertyId} a fost importat și distribuit către toate agențiile.`);
    } catch (err: any) {
      if (err instanceof CrawlBlockedError) {
        setShowManualHtmlFallback(true);
        const blockedMsg =
          err.message ||
          "Site-ul extern a blocat accesul automat (403 / anti-bot). Deschide pagina în browser, copiază sursa HTML și lipește-o mai jos.";
        setManualUrlError(blockedMsg);
        toast.error("Site-ul a blocat accesul direct. Poți lipi sursa HTML mai jos.");
      } else {
        const msg = err?.message || "Nu s-a putut importa URL-ul introdus.";
        setManualUrlError(msg);
        toast.error(msg);
      }
    } finally {
      setIsImportingUrl(false);
    }
  };

  const enabledPortalCount = CRAWL_PORTAL_ORDER.filter(
    (pid) => config.portals?.[pid]?.enabled !== false
  ).length;

  return (
    <CmpPlatformLayout title="Auto Crawl Portale (Global)">
      <div className="space-y-5 pb-8">
        {/* Top Summary Banner */}
        <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden hover:border-brand-gold/50 transition-all">
          <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/10 flex items-center justify-center shrink-0">
                <Radar size={15} className={config.scanIntervalMinutes > 0 ? "text-brand-gold" : "text-brand-navy"} />
              </div>
              <h2 className="text-[13px] sm:text-xs font-semibold text-brand-navy">
                Auto Crawl Global — OLX.ro, Storia.ro & Publi24.ro
              </h2>
              {config.scanIntervalMinutes > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-[13px] sm:text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Activ (la {config.scanIntervalMinutes} min)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-medium text-gray-600 bg-gray-100 border border-gray-200 px-2 py-0.5 rounded">
                  Manual / Oprit
                </span>
              )}
              <span className="text-[13px] sm:text-[11px] font-medium text-brand-navy bg-brand-gold/15 border border-brand-gold/30 px-2 py-0.5 rounded tabular-nums">
                {enabledPortalCount}/3 portale active
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => void persistConfig(config, true)}
                disabled={isSavingConfig || isLoadingConfig}
                className="h-[44px] sm:h-8 px-3 inline-flex items-center gap-1.5 text-[13px] sm:text-xs font-medium text-gray-700 hover:text-brand-navy bg-white border border-gray-200 hover:bg-gray-50 rounded-md transition-colors cursor-pointer disabled:opacity-60"
              >
                {isSavingConfig ? <Loader2 size={13} className="animate-spin text-brand-gold" /> : <Save size={13} className="text-brand-gold" />}
                <span>Salvează filtrele</span>
              </button>
              <button
                type="button"
                onClick={() => void runScan(true)}
                disabled={isScanning || isLoadingConfig || enabledPortalCount === 0}
                className="h-[44px] sm:h-8 px-3.5 inline-flex items-center gap-2 text-[13px] sm:text-xs font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-md transition-colors cursor-pointer shadow-xs disabled:opacity-60"
              >
                {isScanning ? <Loader2 size={13} className="animate-spin text-brand-gold" /> : <Play size={13} className="text-brand-gold" />}
                <span>
                  {isScanning
                    ? scanningPortal && scanningPortal !== "all"
                      ? `Se scanează ${CRAWL_PORTAL_META[scanningPortal].label}...`
                      : "Se scanează portalele..."
                    : "Scanează acum"}
                </span>
              </button>
            </div>
          </div>
          <div className="p-4 bg-white">
            <p className="text-[13px] sm:text-xs text-gray-500 max-w-3xl leading-relaxed">
              Toate anunțurile preluate de pe OLX.ro, Storia.ro și Publi24.ro sunt salvate o singură dată la nivel de platformă și apar automat, complet și identic în secțiunea <strong className="text-brand-navy">Administrare Agenție → Piața Imobiliară</strong> pentru fiecare agenție.
            </p>
          </div>
        </div>

        {/* Last Scan Notice */}
        {config.lastScanNotice && (
          <div
            role={config.lastScanNotice.type === "error" ? "alert" : "status"}
            className={`flex items-start justify-between gap-3 px-4 py-3 rounded-xl border text-[13px] sm:text-xs ${
              config.lastScanNotice.type === "error"
                ? "bg-red-50 border-red-200 text-red-900"
                : config.lastScanNotice.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-amber-50/80 border-amber-200/90 text-brand-navy"
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {config.lastScanNotice.type === "error" ? (
                <AlertCircle size={16} className="text-red-600 shrink-0 mt-0.5" />
              ) : config.lastScanNotice.type === "success" ? (
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <Info size={16} className="text-brand-gold shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold">{config.lastScanNotice.title}</span>
                  <span className="text-[12px] sm:text-[10px] opacity-70 tabular-nums">
                    {new Date(config.lastScanNotice.timestamp).toLocaleString("ro-RO")}
                  </span>
                </div>
                <p className="text-[13px] sm:text-[11px] mt-0.5 opacity-90">{config.lastScanNotice.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void persistConfig({ ...config, lastScanNotice: null }, false)}
              className="text-[13px] sm:text-[11px] font-medium underline opacity-75 hover:opacity-100 cursor-pointer shrink-0"
            >
              Ascunde
            </button>
          </div>
        )}

        {/* Two-column layout: Manual URL + Schedule & Filters (left) + Imported Global Leads Feed (right) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left column: Manual Single URL + Schedule + OLX Filters */}
          <div className="xl:col-span-5 space-y-4">
            {/* Manual Single URL Import Card */}
            <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden hover:border-brand-gold/50 transition-all">
              <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Link2 size={14} className="text-brand-gold" />
                  <h3 className="text-[13px] sm:text-xs font-semibold text-brand-navy">
                    Import Manual URL (Un singur anunț)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowManualHtmlFallback((prev) => !prev)}
                  className={`h-[40px] sm:h-7 px-2.5 inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                    showManualHtmlFallback
                      ? "text-brand-navy bg-brand-gold/15 border-brand-gold/30"
                      : "text-gray-600 hover:text-brand-navy bg-white hover:bg-gray-50 border-gray-200"
                  }`}
                >
                  <Code2 size={12} className="text-brand-gold" />
                  <span>{showManualHtmlFallback ? "Ascunde HTML" : "Sursă HTML"}</span>
                </button>
              </div>

              <div className="p-4 bg-white space-y-3">
                <p className="text-[13px] sm:text-[11px] text-gray-500 leading-relaxed">
                  Lipește link-ul direct al unui anunț (OLX.ro, Storia.ro, Publi24.ro etc.) pentru a-l extrage cu titlul și descrierea originală și a-l distribui imediat către toate agențiile.
                </p>

                <form onSubmit={(e) => void handleManualUrlImport(e)} className="space-y-3">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={manualUrl}
                      onChange={(e) => {
                        setManualUrl(e.target.value);
                        if (manualUrlError) setManualUrlError(null);
                      }}
                      placeholder="https://www.olx.ro/... / storia.ro/... / publi24.ro/..."
                      disabled={isImportingUrl}
                      aria-label="URL anunț de importat manual"
                      className="flex-1 h-[44px] sm:h-8 px-3 text-[13px] sm:text-xs bg-gray-50 border border-gray-200 rounded-md text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-gold transition-colors disabled:opacity-60"
                    />
                    <button
                      type="submit"
                      disabled={isImportingUrl || !manualUrl.trim()}
                      className="h-[44px] sm:h-8 px-3.5 inline-flex items-center justify-center gap-1.5 text-[13px] sm:text-xs font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-md transition-colors cursor-pointer shadow-xs disabled:opacity-50 shrink-0"
                    >
                      {isImportingUrl ? (
                        <>
                          <Loader2 size={13} className="animate-spin text-brand-gold" />
                          <span>Se importă...</span>
                        </>
                      ) : (
                        <>
                          <Plus size={13} className="text-brand-gold" />
                          <span>Importă URL</span>
                        </>
                      )}
                    </button>
                  </div>

                  {showManualHtmlFallback && (
                    <div className="space-y-1.5 pt-1">
                      <label
                        htmlFor="platform-manual-html-input"
                        className="block text-[13px] sm:text-[11px] font-medium text-brand-navy"
                      >
                        Cod sursă HTML (opțional — util dacă site-ul blochează accesul direct)
                      </label>
                      <textarea
                        id="platform-manual-html-input"
                        rows={4}
                        value={manualHtml}
                        onChange={(e) => setManualHtml(e.target.value)}
                        disabled={isImportingUrl}
                        placeholder="Deschide anunțul în browser, apasă Ctrl+U (sau Inspect → Copy outerHTML) și lipește aici conținutul HTML..."
                        className="w-full p-2.5 text-[13px] sm:text-[11px] font-mono bg-gray-50 border border-gray-200 rounded-md text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-gold transition-colors resize-y disabled:opacity-60"
                      />
                    </div>
                  )}

                  {manualUrlError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 px-3 py-2 rounded-md bg-red-50 border border-red-200 text-[13px] sm:text-[11px] text-red-800"
                    >
                      <AlertCircle size={14} className="text-red-600 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{manualUrlError}</span>
                    </div>
                  )}
                </form>
              </div>
            </div>

            {/* Schedule & Age Card */}
            <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden hover:border-brand-gold/50 transition-all">
              <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Timer size={14} className="text-brand-gold" />
                  <h3 className="text-[13px] sm:text-xs font-semibold text-brand-navy">
                    Programare & Limită Scanare
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleReset}
                  className="h-[40px] sm:h-7 px-2.5 inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-medium text-gray-600 hover:text-brand-navy bg-white hover:bg-gray-50 border border-gray-200 rounded-md transition-colors cursor-pointer"
                >
                  <RotateCcw size={12} className="text-brand-gold" />
                  <span>Resetează</span>
                </button>
              </div>

              <div className="p-4 bg-white space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="block text-[13px] sm:text-[11px] font-semibold text-brand-navy">
                      Interval scanare automată
                    </label>
                    <select
                      value={config.scanIntervalMinutes}
                      onChange={(e) => handleIntervalChange(Number(e.target.value))}
                      className="w-full h-[48px] sm:h-9 px-2.5 text-[13px] sm:text-xs bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-gold transition-colors cursor-pointer"
                    >
                      {OLX_SCAN_INTERVAL_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[13px] sm:text-[11px] font-semibold text-brand-navy">
                      Anunțuri / rulare
                    </label>
                    <select
                      value={config.scanLimit}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, scanLimit: Number(e.target.value) }))
                      }
                      className="w-full h-[48px] sm:h-9 px-2.5 text-[13px] sm:text-xs bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-gold transition-colors cursor-pointer tabular-nums"
                    >
                      {OLX_SCAN_COUNT_OPTIONS.map((count) => (
                        <option key={count} value={count}>
                          {count} anunțuri
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Dual-Knob Ad Age Range Slider */}
                <div className="pt-3 border-t border-gray-100 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[13px] sm:text-[11px] font-semibold text-brand-navy">
                      <Clock size={12} className="text-brand-gold" />
                      <span>Vechime anunț (de la publicare)</span>
                    </span>
                    <span className="text-[13px] sm:text-[11px] font-semibold text-brand-navy bg-gray-50 border border-gray-200 px-2 py-0.5 rounded tabular-nums shrink-0">
                      {minAgeStep.label} – {maxAgeStep.label}
                    </span>
                  </div>

                  <div className="relative h-6 flex items-center select-none">
                    <div className="w-full h-1.5 bg-gray-200 rounded-full relative overflow-hidden">
                      <div
                        className="absolute inset-y-0 bg-brand-navy rounded-full transition-all duration-75"
                        style={{
                          left: `${minPct}%`,
                          width: `${Math.max(0, maxPct - minPct)}%`,
                        }}
                      />
                    </div>
                    <input
                      id="platform-olx-ad-age-min-slider"
                      type="range"
                      aria-label="Vechime minimă anunț"
                      min={0}
                      max={lastIdx}
                      step={1}
                      value={minStepIndex}
                      onChange={(e) => handleMinIdxChange(Number(e.target.value))}
                      className="absolute inset-0 w-full h-6 appearance-none bg-transparent pointer-events-none z-20 [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-brand-navy [&::-webkit-slider-thumb]:shadow-sm [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:hover:border-brand-gold [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-brand-navy [&::-moz-range-thumb]:shadow-sm [&::-moz-range-thumb]:cursor-grab"
                    />
                    <input
                      id="platform-olx-ad-age-max-slider"
                      type="range"
                      aria-label="Vechime maximă anunț"
                      min={0}
                      max={lastIdx}
                      step={1}
                      value={maxStepIndex}
                      onChange={(e) => handleMaxIdxChange(Number(e.target.value))}
                      className="absolute inset-0 w-full h-6 appearance-none bg-transparent pointer-events-none z-20 [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-brand-navy [&::-webkit-slider-thumb]:shadow-sm [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:hover:scale-110 [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-brand-navy [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-brand-gold [&::-moz-range-thumb]:shadow-sm [&::-moz-range-thumb]:cursor-grab"
                    />
                  </div>

                  <div className="grid grid-cols-14 gap-0 items-center">
                    {OLX_MAX_AGE_STEPS.map((step, idx) => {
                      const isEndpoint = idx === minStepIndex || idx === maxStepIndex;
                      const isInRange = idx > minStepIndex && idx < maxStepIndex;
                      return (
                        <button
                          key={step.hours}
                          type="button"
                          onClick={() => handleStepLabelClick(idx)}
                          title={step.label}
                          className={`text-[11px] sm:text-[9px] text-center py-0.5 rounded transition-colors cursor-pointer tabular-nums ${
                            isEndpoint
                              ? "font-bold text-brand-navy bg-brand-gold/25"
                              : isInRange
                                ? "font-medium text-brand-navy/75"
                                : "font-normal text-gray-400 hover:text-brand-navy"
                          }`}
                        >
                          {step.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {config.lastScanAt && (
                <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-500 flex items-center justify-between">
                  <span>Ultima scanare executată:</span>
                  <span className="font-medium text-brand-navy tabular-nums">
                    {new Date(config.lastScanAt).toLocaleString("ro-RO")}
                  </span>
                </div>
              )}
            </div>

            {/* Portal Filter Accordions — Strictly One Open At A Time (OLX.ro, Storia.ro, Publi24.ro) */}
            <div className="space-y-3">
              {CRAWL_PORTAL_ORDER.map((portalId) => {
                const meta = CRAWL_PORTAL_META[portalId];
                const portalSettings = config.portals?.[portalId] || {
                  enabled: true,
                  filters: createEmptyPortalFilters(),
                };
                const portalFilterCount = countActiveOlxFilters(portalSettings.filters);
                const isOpen = openPortalAccordion === portalId;
                const isScanningThisPortal = isScanning && scanningPortal === portalId;

                return (
                  <div
                    key={portalId}
                    className={`bg-white border rounded-xl shadow-xs overflow-hidden transition-all ${
                      isOpen
                        ? "border-brand-gold/60"
                        : "border-gray-200 hover:border-brand-gold/50"
                    }`}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={isOpen}
                      aria-controls={`portal-filters-panel-${portalId}`}
                      onClick={() =>
                        setOpenPortalAccordion((prev) => (prev === portalId ? null : portalId))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setOpenPortalAccordion((prev) => (prev === portalId ? null : portalId));
                        }
                      }}
                      className="w-full px-4 py-2.5 bg-gray-50/70 hover:bg-gray-50 flex items-center justify-between gap-2 cursor-pointer select-none transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Globe
                          size={14}
                          className={
                            portalSettings.enabled ? "text-brand-gold shrink-0" : "text-gray-400 shrink-0"
                          }
                        />
                        <h3 className="text-[13px] sm:text-xs font-semibold text-brand-navy truncate">
                          Filtre de Extragere {meta.label}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {portalFilterCount > 0 && (
                          <span className="text-[12px] sm:text-[10px] font-semibold px-2 py-0.5 rounded bg-brand-gold/15 text-brand-navy border border-brand-gold/30 tabular-nums">
                            {portalFilterCount} active
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTogglePortalEnabled(portalId);
                          }}
                          title={
                            portalSettings.enabled
                              ? `Dezactivează scanarea automată pentru ${meta.label}`
                              : `Activează scanarea automată pentru ${meta.label}`
                          }
                          className={`text-[12px] sm:text-[10px] font-semibold px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                            portalSettings.enabled
                              ? "text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100"
                              : "text-gray-500 bg-gray-100 border-gray-200 hover:bg-gray-200"
                          }`}
                        >
                          {portalSettings.enabled ? "Activ" : "Oprit"}
                        </button>
                        <ChevronDown
                          size={15}
                          className={`text-gray-500 transition-transform duration-200 ${
                            isOpen ? "rotate-180 text-brand-navy" : ""
                          }`}
                        />
                      </div>
                    </div>

                    {isOpen && (
                      <div
                        id={`portal-filters-panel-${portalId}`}
                        className="border-t border-gray-100 bg-white"
                      >
                        <div className="px-4 py-2 bg-gray-50/40 border-b border-gray-100 flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[13px] sm:text-[11px] text-gray-500">
                            Filtre dedicate exclusiv pentru <strong className="text-brand-navy">{meta.label}</strong>
                          </span>
                          <div className="flex items-center gap-1.5">
                            {portalFilterCount > 0 && (
                              <button
                                type="button"
                                onClick={() => handleResetPortalFilters(portalId)}
                                className="h-[40px] sm:h-7 px-2.5 inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-medium text-gray-600 hover:text-brand-navy bg-white hover:bg-gray-50 border border-gray-200 rounded-md transition-colors cursor-pointer"
                              >
                                <RotateCcw size={11} className="text-brand-gold" />
                                <span>Resetează</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void runScan(true, portalId)}
                              disabled={isScanning || isLoadingConfig}
                              className="h-[40px] sm:h-7 px-2.5 inline-flex items-center gap-1.5 text-[13px] sm:text-[11px] font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-md transition-colors cursor-pointer disabled:opacity-60"
                            >
                              {isScanningThisPortal ? (
                                <Loader2 size={11} className="animate-spin text-brand-gold" />
                              ) : (
                                <Play size={11} className="text-brand-gold" />
                              )}
                              <span>
                                {isScanningThisPortal ? "Se scanează..." : `Scanează ${meta.label}`}
                              </span>
                            </button>
                          </div>
                        </div>

                        <div className="p-4 bg-white">
                          <OlxLeadFilterForm
                            filters={portalSettings.filters}
                            onChange={(next) => handlePortalFiltersChange(portalId, next)}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right column: Shared Leads Feed visible to all agencies */}
          <div className="xl:col-span-7 bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
            <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-[13px] sm:text-xs font-semibold text-brand-navy flex items-center gap-2">
                  <span>Lead-uri Globale Importate</span>
                  <span className="text-[12px] sm:text-[10px] font-semibold px-2 py-0.5 rounded bg-brand-navy text-white tabular-nums">
                    {totalSharedLeadsCount !== null
                      ? Math.max(totalSharedLeadsCount, sharedLeads.length)
                      : sharedLeads.length}
                  </span>
                </h3>
                <p className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
                  Toate agențiile primesc automat exact aceste înregistrări în secțiunea Lead-uri.
                </p>
              </div>

              {sharedLeads.length > 0 && (
                <div className="flex items-center gap-2">
                  {confirmClearAll ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(false)}
                        disabled={isClearingAll}
                        className="h-[44px] sm:h-8 px-3 text-[13px] sm:text-xs font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 rounded-md cursor-pointer"
                      >
                        Anulează
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleClearAllShared()}
                        disabled={isClearingAll}
                        className="h-[44px] sm:h-8 px-3 inline-flex items-center gap-1.5 text-[13px] sm:text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer disabled:opacity-60"
                      >
                        {isClearingAll ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                        <span>Confirmă ștergerea tuturor</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(true)}
                      className="h-[44px] sm:h-8 px-3 inline-flex items-center gap-1.5 text-[13px] sm:text-xs font-medium text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md transition-colors cursor-pointer"
                    >
                      <Trash2 size={12} />
                      <span>Golește lista</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {sharedLeads.length === 0 ? (
              <div className="p-10 text-center flex flex-col items-center justify-center">
                <div className="w-12 h-12 rounded-full bg-gray-50 border border-gray-200 flex items-center justify-center text-gray-400 mb-3">
                  <Radar size={22} />
                </div>
                <p className="text-[13px] sm:text-xs font-semibold text-gray-700">
                  Nu există încă lead-uri importate prin Auto Crawl
                </p>
                <p className="text-[13px] sm:text-[11px] text-gray-500 mt-1 max-w-sm">
                  Configurează filtrele din stânga și apasă <strong>Scanează acum</strong> sau activează un interval automat. Anunțurile vor apărea imediat în secțiunea Lead-uri a fiecărei agenții.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-gray-100 max-h-[820px] overflow-y-auto">
                {sharedLeads.map((lead) => {
                  const thumb = lead.coverImage || (Array.isArray(lead.images) ? lead.images[0] : undefined);
                  const portalId = detectLeadPortalFromUrl(lead.url);
                  const portalLabel = portalId ? CRAWL_PORTAL_META[portalId].label : null;
                  const createdDate =
                    lead.createdAt && typeof lead.createdAt?.toDate === "function"
                      ? lead.createdAt.toDate()
                      : lead.createdAt
                        ? new Date(lead.createdAt)
                        : null;

                  return (
                    <div
                      key={lead.id}
                      className="p-4 hover:bg-gray-50/70 transition-colors flex items-start gap-3.5 group"
                    >
                      <div className="w-20 h-16 rounded-md bg-gray-100 border border-gray-200 overflow-hidden shrink-0 flex items-center justify-center">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={lead.title}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <Globe size={18} className="text-gray-300" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              {lead.propertyId && (
                                <span className="table-id-badge">
                                  <Building2 size={11} className="text-gray-400 shrink-0" />
                                  <span>{lead.propertyId.replace(/^#+/, "")}</span>
                                </span>
                              )}
                              {portalLabel && (
                                <span className="text-[12px] sm:text-[10px] font-semibold px-1.5 py-0.5 rounded bg-brand-navy/5 text-brand-navy border border-brand-navy/15">
                                  {portalLabel}
                                </span>
                              )}
                              {lead.source === "platform_manual_crawl" && (
                                <span className="text-[12px] sm:text-[10px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 border border-gray-200">
                                  Manual
                                </span>
                              )}
                              <span className="text-[12px] sm:text-[10px] font-medium px-1.5 py-0.5 rounded bg-brand-gold/15 text-brand-navy border border-brand-gold/30">
                                {lead.transactionType}
                              </span>
                              {lead.categoria && (
                                <span className="text-[12px] sm:text-[10px] font-medium text-gray-500">
                                  {lead.categoria}
                                </span>
                              )}
                            </div>
                            <h4 className="text-[13px] sm:text-xs font-semibold text-brand-navy mt-1 line-clamp-1">
                              {lead.title}
                            </h4>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="text-[13px] sm:text-xs font-bold text-brand-navy tabular-nums">
                              {lead.price}
                            </div>
                            {createdDate && !Number.isNaN(createdDate.getTime()) && (
                              <div className="text-[12px] sm:text-[10px] text-gray-400 tabular-nums mt-0.5">
                                {createdDate.toLocaleString("ro-RO", {
                                  day: "2-digit",
                                  month: "2-digit",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-3 flex-wrap mt-2 text-[13px] sm:text-[11px] text-gray-500">
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={11} className="text-brand-gold" />
                            <span className="truncate max-w-[160px]">{resolveLeadDisplayArea(lead)}</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <User size={11} className="text-brand-gold" />
                            <span className="truncate max-w-[140px]">{lead.ownerName || "Proprietar"}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Phone size={11} className="text-brand-gold" />
                            <span>{lead.ownerPhone || "Nespecificat"}</span>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {sanitizeExternalHttpUrl(lead.url) && (
                          <a
                            href={sanitizeExternalHttpUrl(lead.url)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={portalLabel ? `Deschide anunțul original ${portalLabel}` : "Deschide anunțul original"}
                            className="p-2 text-gray-400 hover:text-brand-gold hover:bg-gray-100 rounded-md transition-colors"
                          >
                            <ExternalLink size={14} />
                          </a>
                        )}
                        {lead.id && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteLead(lead.id!)}
                            title="Șterge din lista globală"
                            className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                <AtmLoadMoreButton
                  hasMore={hasMoreShared}
                  isLoading={isLoadingMoreShared || isLoadingShared}
                  onLoadMore={() => void handleLoadMoreSharedLeads()}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </CmpPlatformLayout>
  );
};
