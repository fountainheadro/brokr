import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Store,
  Clock,
  Play,
  RotateCcw,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Info,
  Sparkles,
} from "lucide-react";
import toast from "react-hot-toast";
import { CmpAgencyAdminLayout } from "../../ui/agency/cmp_agency-admin-layout";
import { MolPageHeaderBar } from "../../ui/molecules/common/mol_page-header-bar";
import { MolPageSubmenuBar } from "../../ui/molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs } from "../../ui/molecules/common/mol_submenu-tabs";
import { MolFilterTriggerButton } from "../../ui/molecules/common/mol_filter-trigger-button";
import { AccordionSection } from "../../ui/molecules/common/mol_criteria-form-controls";
import { AtmViewModeSelect, type ListViewMode } from "../../ui/atoms/common/atm_view-mode-select";
import { AtmLoadMoreButton } from "../../ui/atoms/common/atm_load-more-button";
import { ActiveFilterTagsBar } from "../../components/ActiveFilterTagsBar";
import { LeadList } from "../../components/LeadList";
import { OlxLeadFilterForm } from "../../components/OlxLeadFilterPanel";
import {
  OlxLeadDrawer,
  OLX_SCAN_INTERVAL_OPTIONS,
  OLX_SCAN_COUNT_OPTIONS,
  OLX_MAX_AGE_STEPS,
  DEFAULT_OLX_MIN_AD_AGE_HOURS,
  DEFAULT_OLX_MAX_AD_AGE_HOURS,
} from "../../components/OlxLeadDrawer";
import { useAuth } from "../../core/auth/ctx_auth";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import {
  DEFAULT_OLX_LEAD_FILTERS,
  countActiveOlxFilters,
  getActiveFilterTags,
  hasActiveOlxFilters,
  matchesOlxLeadFilter,
  type LeadListSortOption,
  type OlxLeadFilters,
} from "../../utils/olxFilterUtils";
import {
  formatDateGroup,
  getPriceRange,
  getTimestampMs,
  parsePrice,
} from "../../utils/homeWorkspaceUtils";
import { platformAutoCrawlService } from "../../services/platformAutoCrawlService";
import { clientDataHub } from "../../core/crm/svc_client-data-hub";
import { leadsService, type Lead } from "../../services/leadsService";
import type { Contact } from "../../services/contactsService";
import {
  agencyMarketService,
  DEFAULT_AGENCY_MARKET_CONFIG,
  findAgencyCopyForSharedLead,
  getSharedLeadMarketKey,
  matchSharedLeadsForAgency,
  type AgencyMarketAutoImportConfig,
  type AgencyMarketReviewDecision,
} from "../../services/agencyMarketService";
import { formatEmailToDisplayName } from "../../utils/leadAgentFilterUtils";
import { lazyWithRetry } from "../../utils/lazyWithRetry";

const PropertyQuickViewModal = lazyWithRetry(() =>
  import("../../components/PropertyQuickViewModal").then((m) => ({
    default: m.PropertyQuickViewModal,
  }))
);

const MARKET_PAGE_SIZE = 9;
const EMPTY_CONTACTS: Contact[] = [];

type MarketTabId = "Disponibile" | "Aprobate" | "Distribuite" | "Refuzate";
type DrawerAccordionKey = "programare" | "matching" | null;

export const PgAgencyAdminPropertyMarket: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { tenant, tenantContext } = useTenantContext();
  const tenantId = tenant?.id;

  const [config, setConfig] = useState<AgencyMarketAutoImportConfig>(() =>
    agencyMarketService.getCachedConfig(tenantId)
  );
  const [sharedLeads, setSharedLeads] = useState<Lead[]>([]);
  const [sharedCursor, setSharedCursor] = useState<unknown | null>(null);
  const [hasMoreShared, setHasMoreShared] = useState<boolean>(false);
  const [totalSharedLeadsCount, setTotalSharedLeadsCount] = useState<number | null>(null);
  const [distributedMarketMeta, setDistributedMarketMeta] = useState<{
    count: number;
    keys: string[];
  } | null>(null);
  const [isLoadingShared, setIsLoadingShared] = useState<boolean>(false);
  const [isLoadingMoreShared, setIsLoadingMoreShared] = useState<boolean>(false);
  const [agencyLeads, setAgencyLeads] = useState<Lead[]>([]);
  const [isLoadingConfig, setIsLoadingConfig] = useState<boolean>(true);
  const [isSavingConfig, setIsSavingConfig] = useState<boolean>(false);
  const [isRunningAutoMatch, setIsRunningAutoMatch] = useState<boolean>(false);

  // Proprietăți page layout UI state
  const [activeTab, setActiveTab] = useState<MarketTabId>("Disponibile");
  const [viewMode, setViewMode] = useState<ListViewMode>("cards");
  const [isFilterOpen, setIsFilterOpen] = useState<boolean>(false);
  const [listFilters, setListFilters] = useState<OlxLeadFilters>(() => ({
    ...DEFAULT_OLX_LEAD_FILTERS,
  }));
  const [sortOption, setSortOption] = useState<LeadListSortOption>("newest");
  const [openDrawerAccordion, setOpenDrawerAccordion] = useState<DrawerAccordionKey>(null);
  const [quickViewLead, setQuickViewLead] = useState<Lead | null>(null);

  const configRef = useRef<AgencyMarketAutoImportConfig>(config);
  const sharedLeadsRef = useRef<Lead[]>(sharedLeads);
  const agencyLeadsRef = useRef<Lead[]>(agencyLeads);
  const isRunningRef = useRef<boolean>(false);
  const hasUnsavedConfigRef = useRef<boolean>(false);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    sharedLeadsRef.current = sharedLeads;
  }, [sharedLeads]);

  useEffect(() => {
    agencyLeadsRef.current = agencyLeads;
  }, [agencyLeads]);

  const actor = useMemo(() => {
    const email = (tenantContext?.userEmail || user?.email || "").trim().toLowerCase();
    const uid = (user?.uid || tenantContext?.userId || "").trim();
    const name =
      tenantContext?.userName?.trim() ||
      user?.displayName?.trim() ||
      formatEmailToDisplayName(email) ||
      "Administrator Agenție";
    return { name, email, uid };
  }, [
    tenantContext?.userName,
    tenantContext?.userEmail,
    tenantContext?.userId,
    user?.displayName,
    user?.email,
    user?.uid,
  ]);

  // Load persisted per-agency auto-match & review configuration
  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!user) return;
      setIsLoadingConfig(true);
      try {
        const loaded = await agencyMarketService.loadConfig(tenantId);
        if (active) {
          setConfig(loaded);
          configRef.current = loaded;
          hasUnsavedConfigRef.current = false;
        }
      } finally {
        if (active) setIsLoadingConfig(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [tenantId, user?.uid]);

  const loadInitialSharedLeads = useCallback(async () => {
    if (!user) return;
    setIsLoadingShared(true);
    try {
      const [page, totalCount, detailed] = await Promise.all([
        platformAutoCrawlService.fetchSharedLeadsPage({
          pageSize: MARKET_PAGE_SIZE,
        }),
        platformAutoCrawlService.fetchSharedLeadsTotalCount(),
        clientDataHub.fetchWorkspaceDetailedCounts().catch(() => null),
      ]);
      setSharedLeads(page.items);
      sharedLeadsRef.current = page.items;
      setSharedCursor(page.nextCursor);
      setHasMoreShared(page.hasMore);
      if (totalCount !== null) setTotalSharedLeadsCount(totalCount);
      if (detailed) {
        setDistributedMarketMeta({
          count: detailed.distributedMarketCount ?? 0,
          keys: detailed.distributedMarketKeys ?? [],
        });
      }
    } catch (err) {
      console.warn("[PgAgencyAdminPiataImobiliara] Failed loading shared leads page:", err);
    } finally {
      setIsLoadingShared(false);
    }
  }, [user]);

  const handleLoadMoreSharedLeads = useCallback(async () => {
    if (!hasMoreShared || !sharedCursor || isLoadingMoreShared) return;
    setIsLoadingMoreShared(true);
    try {
      const page = await platformAutoCrawlService.fetchSharedLeadsPage({
        pageSize: MARKET_PAGE_SIZE,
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
      console.warn("[PgAgencyAdminPiataImobiliara] Failed loading more shared leads:", err);
      toast.error("Nu s-au putut încărca următoarele anunțuri.");
    } finally {
      setIsLoadingMoreShared(false);
    }
  }, [hasMoreShared, sharedCursor, isLoadingMoreShared]);

  // Load initial shared leads from Super Admin pool + bounded agency leads subscription
  useEffect(() => {
    if (!user) return;
    void loadInitialSharedLeads();
    const unsubAgency = leadsService.subscribeToLeads(
      (items) => {
        setAgencyLeads(items);
      },
      { limit: 50 }
    );
    const unsubCounts = clientDataHub.subscribeCountsInvalidation(() => {
      void clientDataHub
        .fetchWorkspaceDetailedCounts({ force: true })
        .then((detailed) => {
          if (detailed) {
            setDistributedMarketMeta({
              count: detailed.distributedMarketCount ?? 0,
              keys: detailed.distributedMarketKeys ?? [],
            });
          }
        })
        .catch(() => {});
    });
    return () => {
      unsubAgency();
      unsubCounts();
    };
  }, [user?.uid, tenantId, loadInitialSharedLeads]);

  const persistConfig = useCallback(
    async (next: AgencyMarketAutoImportConfig, showToast = false) => {
      setConfig(next);
      configRef.current = next;
      hasUnsavedConfigRef.current = false;
      setIsSavingConfig(true);
      try {
        await agencyMarketService.saveConfig(tenantId, next);
        if (showToast) {
          toast.success("Regulile de potrivire pentru Piața Imobiliară au fost salvate.");
        }
      } catch (err: any) {
        console.warn("[PgAgencyAdminPiataImobiliara] Failed saving config:", err);
        if (showToast) {
          toast.error(err?.message || "Nu s-au putut salva filtrele.");
        }
      } finally {
        setIsSavingConfig(false);
      }
    },
    [tenantId]
  );

  const runAutoMatch = useCallback(
    async (isManual = false) => {
      if (isRunningRef.current || !user) return;
      isRunningRef.current = true;
      setIsRunningAutoMatch(true);
      try {
        const currentCfg = configRef.current;
        const result = await agencyMarketService.runAutoMatchImport({
          sharedLeads: sharedLeadsRef.current,
          agencyLeads: agencyLeadsRef.current,
          config: currentCfg,
          actor,
          tenantId,
        });

        const nextConfig: AgencyMarketAutoImportConfig = {
          ...currentCfg,
          lastRunAt: Date.now(),
          lastNotice: result.notice,
        };
        await persistConfig(nextConfig, false);

        if (result.copiedCount > 0) {
          toast.success(
            `${result.copiedCount} ${
              result.copiedCount === 1
                ? "proprietate a fost procesată și adăugată"
                : "proprietăți au fost procesate și adăugate"
            } în Proprietăți → Disponibile.`
          );
        } else if (isManual && result.notice) {
          if (result.notice.type === "error") {
            toast.error(result.notice.message);
          } else {
            toast(result.notice.message);
          }
        }
      } catch (err: any) {
        const errMsg = err?.message || "Eroare la importul automat din Piața Imobiliară.";
        await persistConfig(
          {
            ...configRef.current,
            lastRunAt: Date.now(),
            lastNotice: {
              type: "error",
              title: "Eroare la importul automat",
              message: errMsg,
              timestamp: Date.now(),
            },
          },
          false
        );
        if (isManual) toast.error(errMsg);
      } finally {
        isRunningRef.current = false;
        setIsRunningAutoMatch(false);
      }
    },
    [actor, persistConfig, tenantId, user]
  );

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
      hasUnsavedConfigRef.current = true;
      setConfig((prev) => ({ ...prev, minAdAgeHours: step.hours }));
    }
  };

  const handleMaxIdxChange = (nextIdx: number) => {
    const clamped = Math.min(lastIdx, Math.max(minStepIndex + 1, nextIdx));
    const step = OLX_MAX_AGE_STEPS[clamped];
    if (step) {
      hasUnsavedConfigRef.current = true;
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
    const next: AgencyMarketAutoImportConfig = {
      ...configRef.current,
      matchIntervalMinutes: minutes,
    };
    void persistConfig(next, false);
    if (minutes > 0) {
      void runAutoMatch(true);
    }
  };

  const handleMatchingFiltersChange = (nextFilters: OlxLeadFilters) => {
    hasUnsavedConfigRef.current = true;
    setConfig((prev) => ({ ...prev, filters: nextFilters }));
  };

  const handleResetMatchingConfig = () => {
    const resetCfg: AgencyMarketAutoImportConfig = {
      ...DEFAULT_AGENCY_MARKET_CONFIG,
      filters: { ...DEFAULT_OLX_LEAD_FILTERS, zones: [] },
      minAdAgeHours: DEFAULT_OLX_MIN_AD_AGE_HOURS,
      maxAdAgeHours: DEFAULT_OLX_MAX_AD_AGE_HOURS,
      lastRunAt: configRef.current.lastRunAt,
      lastNotice: null,
      reviewDecisions: configRef.current.reviewDecisions || {},
    };
    void persistConfig(resetCfg, true);
  };

  // Precompute agency copy map & auto-match candidates
  const copyBySharedKey = useMemo(() => {
    const map = new Map<string, Lead>();
    for (const shared of sharedLeads) {
      const key = getSharedLeadMarketKey(shared);
      if (!key) continue;
      const copy = findAgencyCopyForSharedLead(shared, agencyLeads);
      if (copy) {
        map.set(key, copy);
      }
    }
    return map;
  }, [sharedLeads, agencyLeads]);

  const matchedUncopiedLeads = useMemo(
    () => matchSharedLeadsForAgency(sharedLeads, agencyLeads, config),
    [sharedLeads, agencyLeads, config]
  );

  const reviewDecisions = config.reviewDecisions || {};

  const getMarketReviewStatus = useCallback(
    (lead: Lead): AgencyMarketReviewDecision | null => {
      const key = getSharedLeadMarketKey(lead);
      if (!key) return null;
      return reviewDecisions[key] ?? null;
    },
    [reviewDecisions]
  );

  const handleToggleMarketDecision = useCallback(
    (lead: Lead, decision: AgencyMarketReviewDecision) => {
      const key = getSharedLeadMarketKey(lead);
      if (!key) return;
      const currentDecisions = { ...(configRef.current.reviewDecisions || {}) };
      const existing = currentDecisions[key];
      if (existing === decision) {
        delete currentDecisions[key];
      } else {
        currentDecisions[key] = decision;
      }
      const nextConfig: AgencyMarketAutoImportConfig = {
        ...configRef.current,
        reviewDecisions: currentDecisions,
      };
      void persistConfig(nextConfig, false);
      if (existing === decision) {
        toast("Proprietatea a fost mutată înapoi în Disponibile.");
      } else if (decision === "approved") {
        toast.success("Proprietatea a fost marcată ca Aprobată.");
      } else {
        toast("Proprietatea a fost marcată ca Refuzată.");
      }
    },
    [persistConfig]
  );

  const handleApproveLead = useCallback(
    (lead: Lead) => handleToggleMarketDecision(lead, "approved"),
    [handleToggleMarketDecision]
  );

  const handleRejectLead = useCallback(
    (lead: Lead) => handleToggleMarketDecision(lead, "rejected"),
    [handleToggleMarketDecision]
  );

  // Classify global pool properties into the 4 tabs:
  // Disponibile | Aprobate | Distribuite | Refuzate
  const tabBuckets = useMemo(() => {
    const disponibile: Lead[] = [];
    const aprobate: Lead[] = [];
    const distribuite: Lead[] = [];
    const refuzate: Lead[] = [];

    for (const lead of sharedLeads) {
      const key = getSharedLeadMarketKey(lead);
      const agencyCopy = key ? copyBySharedKey.get(key) : undefined;
      const isDistributed = Boolean(agencyCopy && agencyCopy.status !== "Sterse");
      if (isDistributed) {
        distribuite.push(lead);
        continue;
      }

      const decision = key ? reviewDecisions[key] : undefined;
      if (decision === "approved") {
        aprobate.push(lead);
      } else if (decision === "rejected") {
        refuzate.push(lead);
      } else {
        disponibile.push(lead);
      }
    }

    return {
      Disponibile: disponibile,
      Aprobate: aprobate,
      Distribuite: distribuite,
      Refuzate: refuzate,
    };
  }, [sharedLeads, copyBySharedKey, reviewDecisions]);

  const tabItems = useMemo(() => {
    if (!hasMoreShared || totalSharedLeadsCount === null) {
      return [
        { id: "Disponibile" as const, label: "Disponibile", count: tabBuckets.Disponibile.length },
        { id: "Aprobate" as const, label: "Aprobate", count: tabBuckets.Aprobate.length },
        { id: "Distribuite" as const, label: "Distribuite", count: tabBuckets.Distribuite.length },
        { id: "Refuzate" as const, label: "Refuzate", count: tabBuckets.Refuzate.length },
      ];
    }

    const totalPool = Math.max(totalSharedLeadsCount, sharedLeads.length);
    const distributedKeysSet = new Set<string>(distributedMarketMeta?.keys || []);
    for (const lead of tabBuckets.Distribuite) {
      const k = getSharedLeadMarketKey(lead);
      if (k) distributedKeysSet.add(k);
    }

    const distribuiteCount = Math.max(
      tabBuckets.Distribuite.length,
      distributedMarketMeta?.count ?? 0
    );

    let approvedDecisions = 0;
    let rejectedDecisions = 0;
    for (const [key, decision] of Object.entries(reviewDecisions)) {
      if (distributedKeysSet.has(key)) continue;
      if (decision === "approved") approvedDecisions++;
      else if (decision === "rejected") rejectedDecisions++;
    }

    const aprobateCount = Math.max(tabBuckets.Aprobate.length, approvedDecisions);
    const refuzateCount = Math.max(tabBuckets.Refuzate.length, rejectedDecisions);
    const disponibileCount = Math.max(
      tabBuckets.Disponibile.length,
      totalPool - distribuiteCount - aprobateCount - refuzateCount
    );

    return [
      { id: "Disponibile" as const, label: "Disponibile", count: disponibileCount },
      { id: "Aprobate" as const, label: "Aprobate", count: aprobateCount },
      { id: "Distribuite" as const, label: "Distribuite", count: distribuiteCount },
      { id: "Refuzate" as const, label: "Refuzate", count: refuzateCount },
    ];
  }, [
    hasMoreShared,
    totalSharedLeadsCount,
    sharedLeads.length,
    tabBuckets,
    distributedMarketMeta,
    reviewDecisions,
  ]);

  const activeFilterTags = useMemo(() => getActiveFilterTags(listFilters), [listFilters]);
  const activeFilterCount = useMemo(() => countActiveOlxFilters(listFilters), [listFilters]);

  const groupedLeads = useMemo(() => {
    const sourceItems = tabBuckets[activeTab] || [];
    const filtered = hasActiveOlxFilters(listFilters)
      ? sourceItems.filter((lead) => matchesOlxLeadFilter(lead, listFilters))
      : sourceItems;

    const sorted = [...filtered].sort((a, b) => {
      if (sortOption === "newest") {
        const timeA = getTimestampMs(a.updatedAt) || getTimestampMs(a.createdAt);
        const timeB = getTimestampMs(b.updatedAt) || getTimestampMs(b.createdAt);
        return timeB - timeA;
      }
      if (sortOption === "oldest") {
        const timeA = getTimestampMs(a.updatedAt) || getTimestampMs(a.createdAt);
        const timeB = getTimestampMs(b.updatedAt) || getTimestampMs(b.createdAt);
        return timeA - timeB;
      }
      if (sortOption === "expensive") {
        return parsePrice(b.price) - parsePrice(a.price);
      }
      if (sortOption === "cheap") {
        return parsePrice(a.price) - parsePrice(b.price);
      }
      return 0;
    });

    const groups: Record<string, Lead[]> = {};
    for (const lead of sorted) {
      const groupKey =
        sortOption === "newest" || sortOption === "oldest"
          ? formatDateGroup(lead.updatedAt || lead.createdAt)
          : getPriceRange(parsePrice(lead.price));
      if (!groups[groupKey]) {
        groups[groupKey] = [];
      }
      groups[groupKey].push(lead);
    }

    return groups;
  }, [tabBuckets, activeTab, listFilters, sortOption]);

  const handleLeadClick = useCallback(
    (lead: Lead) => {
      const key = getSharedLeadMarketKey(lead);
      const agencyCopy = key ? copyBySharedKey.get(key) : undefined;
      if (agencyCopy?.id && agencyCopy.status !== "Sterse") {
        navigate(`/leads/${agencyCopy.id}`);
        return;
      }
      setQuickViewLead(lead);
    },
    [copyBySharedKey, navigate]
  );

  const handleQuickViewClick = useCallback((lead: Lead) => {
    setQuickViewLead(lead);
  }, []);

  const handleNoopContactClick = useCallback((_contact: Contact) => {
    // Shared global pool items do not link to private agency contacts before import
  }, []);

  const handleResetListFilters = useCallback(() => {
    setListFilters({ ...DEFAULT_OLX_LEAD_FILTERS });
    setSortOption("newest");
  }, []);

  const handleApplyDrawerExtra = useCallback(() => {
    if (hasUnsavedConfigRef.current) {
      void persistConfig(configRef.current, true);
    }
  }, [persistConfig]);

  const toggleDrawerAccordion = (key: Exclude<DrawerAccordionKey, null>) => {
    setOpenDrawerAccordion((prev) => (prev === key ? null : key));
  };

  // Top drawer accordion: Programare (moved from Programare & Limită, without Vechime)
  const programareAccordion = (
    <AccordionSection
      title="Programare"
      isOpen={openDrawerAccordion === "programare"}
      onToggle={() => toggleDrawerAccordion("programare")}
    >
      <div className="space-y-3">
        <div className="space-y-1.5">
          <label className="block text-[13px] sm:text-[11px] font-semibold text-brand-navy">
            Interval copiere automată
          </label>
          <select
            value={config.matchIntervalMinutes}
            onChange={(e) => handleIntervalChange(Number(e.target.value))}
            className="w-full h-[44px] sm:h-8 px-2.5 text-[13px] sm:text-xs bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors cursor-pointer"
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
            value={config.matchLimit}
            onChange={(e) => {
              hasUnsavedConfigRef.current = true;
              setConfig((prev) => ({ ...prev, matchLimit: Number(e.target.value) }));
            }}
            className="w-full h-[44px] sm:h-8 px-2.5 text-[13px] sm:text-xs bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors cursor-pointer tabular-nums"
          >
            {OLX_SCAN_COUNT_OPTIONS.map((count) => (
              <option key={count} value={count}>
                {count} anunțuri
              </option>
            ))}
          </select>
        </div>

        {/* Live Match Summary */}
        <div className="pt-2.5 border-t border-gray-100 flex items-center justify-between gap-2 text-[13px] sm:text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-gray-600">
            <Sparkles size={12} className="text-brand-gold shrink-0" />
            <span>Potriviri disponibile acum:</span>
          </span>
          <span className="font-semibold text-brand-navy bg-brand-gold/15 border border-brand-gold/30 px-2 py-0.5 rounded tabular-nums shrink-0">
            {matchedUncopiedLeads.length} anunțuri
          </span>
        </div>

        {config.lastRunAt && (
          <div className="pt-2 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-500 flex items-center justify-between gap-2">
            <span>Ultima rulare executată:</span>
            <span className="font-medium text-gray-700 tabular-nums">
              {new Date(config.lastRunAt).toLocaleString("ro-RO")}
            </span>
          </div>
        )}

        <div className="pt-2 border-t border-gray-100 flex items-center justify-end">
          <button
            type="button"
            onClick={handleResetMatchingConfig}
            className="h-[40px] sm:h-7 px-2.5 inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-medium text-gray-600 hover:text-brand-navy bg-white hover:bg-gray-50 border border-gray-200 rounded-md transition-colors cursor-pointer"
          >
            <RotateCcw size={12} />
            <span>Resetează</span>
          </button>
        </div>
      </div>
    </AccordionSection>
  );

  // Bottom drawer accordion: Filtre de potrivire (including Vechime moved from Programare & Limită)
  const matchingFiltersAccordion = (
    <AccordionSection
      title="Filtre de potrivire"
      isOpen={openDrawerAccordion === "matching"}
      onToggle={() => toggleDrawerAccordion("matching")}
    >
      <div className="space-y-4">
        {/* Dual-Knob Ad Age Range Slider (Vechime) */}
        <div className="space-y-2 pb-3 border-b border-gray-100">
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
              id="agency-market-ad-age-min-slider"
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
              id="agency-market-ad-age-max-slider"
              type="range"
              aria-label="Vechime maximă anunț"
              min={0}
              max={lastIdx}
              step={1}
              value={maxStepIndex}
              onChange={(e) => handleMaxIdxChange(Number(e.target.value))}
              className="absolute inset-0 w-full h-6 appearance-none bg-transparent pointer-events-none z-20 [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-brand-navy [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-brand-gold [&::-webkit-slider-thumb]:shadow-sm [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:hover:scale-110 [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-brand-navy [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-brand-gold [&::-moz-range-thumb]:shadow-sm [&::-moz-range-thumb]:cursor-grab"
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

        {/* Existing Matching Filters Form */}
        <OlxLeadFilterForm
          filters={config.filters}
          onChange={handleMatchingFiltersChange}
          pageContext="autoScan"
          singleColumn
        />
      </div>
    </AccordionSection>
  );

  const noticeBanner = config.lastNotice ? (
    <div
      role={config.lastNotice.type === "error" ? "alert" : "status"}
      className={`flex items-start justify-between gap-3 px-4 py-2.5 rounded-lg border text-[13px] sm:text-xs ${
        config.lastNotice.type === "error"
          ? "bg-red-50 border-red-200 text-red-900"
          : config.lastNotice.type === "success"
            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
            : "bg-amber-50/80 border-amber-200/90 text-brand-navy"
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {config.lastNotice.type === "error" ? (
          <AlertCircle size={15} className="text-red-600 shrink-0 mt-0.5" />
        ) : config.lastNotice.type === "success" ? (
          <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
        ) : (
          <Info size={15} className="text-brand-gold shrink-0 mt-0.5" />
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold">{config.lastNotice.title}</span>
            <span className="text-[12px] sm:text-[10px] opacity-70 tabular-nums">
              {new Date(config.lastNotice.timestamp).toLocaleString("ro-RO")}
            </span>
          </div>
          <p className="text-[13px] sm:text-[11px] mt-0.5 opacity-90">{config.lastNotice.message}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => void persistConfig({ ...config, lastNotice: null }, false)}
        className="text-[13px] sm:text-[11px] font-medium underline opacity-75 hover:opacity-100 cursor-pointer shrink-0"
      >
        Ascunde
      </button>
    </div>
  ) : undefined;

  return (
    <CmpAgencyAdminLayout title="Piața Imobiliară" fullBleed>
      <MolPageHeaderBar
        icon={
          <span className="flex items-center justify-center shrink-0">
            <Store size={16} className="text-brand-gold" />
          </span>
        }
        title="Piața Imobiliară"
        totalCount={
          totalSharedLeadsCount !== null
            ? Math.max(totalSharedLeadsCount, sharedLeads.length)
            : sharedLeads.length
        }
        rightSlot={
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void persistConfig(config, true)}
              disabled={isSavingConfig || isLoadingConfig}
              className="h-[40px] sm:h-8 px-3 inline-flex items-center gap-1.5 text-[13px] sm:text-xs font-medium text-gray-700 hover:text-brand-navy bg-white border border-gray-200 hover:bg-gray-50 rounded-md transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSavingConfig ? (
                <Loader2 size={13} className="animate-spin text-brand-gold" />
              ) : (
                <Save size={13} className="text-brand-gold" />
              )}
              <span className="hidden sm:inline">Salvează filtrele</span>
            </button>
            <button
              type="button"
              onClick={() => void runAutoMatch(true)}
              disabled={isRunningAutoMatch || isLoadingConfig}
              className="h-[40px] sm:h-8 px-3 inline-flex items-center gap-1.5 text-[13px] sm:text-xs font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-md transition-colors cursor-pointer shadow-xs disabled:opacity-60"
            >
              {isRunningAutoMatch ? (
                <Loader2 size={13} className="animate-spin text-brand-gold" />
              ) : (
                <Play size={13} className="text-brand-gold" />
              )}
              <span className="hidden sm:inline">
                {isRunningAutoMatch
                  ? "Se copiază potrivirile..."
                  : `Importă potrivirile acum (${matchedUncopiedLeads.length})`}
              </span>
            </button>
          </div>
        }
      />

      <MolPageSubmenuBar surface="transparent">
        <MolSubmenuTabs<MarketTabId>
          activeId={activeTab}
          onSelect={setActiveTab}
          tabs={tabItems}
        />

        <div className="flex items-center justify-end gap-2 flex-1 min-w-0">
          <ActiveFilterTagsBar
            tags={activeFilterTags}
            onRemoveTag={(tag) => setListFilters((prev) => tag.remove(prev))}
            onOpenDrawer={() => setIsFilterOpen(true)}
          />

          <MolFilterTriggerButton
            isOpen={isFilterOpen}
            activeCount={activeFilterCount}
            title="Filtrare proprietăți"
            onClick={() => setIsFilterOpen((prev) => !prev)}
          />

          <AtmViewModeSelect value={viewMode} onChange={setViewMode} />
        </div>
      </MolPageSubmenuBar>

      <OlxLeadDrawer
        isOpen={isFilterOpen}
        mode="filter"
        pageContext="Proprietati"
        onClose={() => setIsFilterOpen(false)}
        filters={listFilters}
        onChange={setListFilters}
        onReset={handleResetListFilters}
        searchableItems={sharedLeads}
        onSelectSearchItem={(item) => {
          setIsFilterOpen(false);
          handleLeadClick(item);
        }}
        sortOption={sortOption}
        onSortChange={setSortOption}
        topContent={programareAccordion}
        bottomContent={matchingFiltersAccordion}
        onApplyExtra={handleApplyDrawerExtra}
      />

      <div className="flex-1 overflow-hidden relative">
        <LeadList
          groupedLeads={groupedLeads}
          contacts={EMPTY_CONTACTS}
          cardContext="property"
          onLeadClick={handleLeadClick}
          onContactClick={handleNoopContactClick}
          onQuickViewClick={handleQuickViewClick}
          quickViewLabel="Detalii"
          viewMode={viewMode}
          emptyTitle={
            activeFilterCount > 0
              ? "Nicio proprietate găsită"
              : "Nicio proprietate în piață momentan"
          }
          emptyDescription={
            activeFilterCount > 0
              ? "Nu există nicio proprietate care să corespundă filtrelor active."
              : "Proprietățile preluate din piața imobiliară vor apărea în această secțiune."
          }
          getMarketReviewStatus={getMarketReviewStatus}
          onApproveMarketLead={handleApproveLead}
          onRejectMarketLead={handleRejectLead}
          header={noticeBanner}
          footer={
            sharedLeads.length > 0 || hasMoreShared ? (
              <AtmLoadMoreButton
                hasMore={hasMoreShared}
                isLoading={isLoadingMoreShared || isLoadingShared}
                disabled={!sharedCursor}
                showWhenDisabled
                inline
                onLoadMore={() => void handleLoadMoreSharedLeads()}
              />
            ) : undefined
          }
        />
      </div>

      {quickViewLead && (
        <Suspense fallback={null}>
          <PropertyQuickViewModal
            isOpen={Boolean(quickViewLead)}
            onClose={() => setQuickViewLead(null)}
            lead={quickViewLead}
            contacts={EMPTY_CONTACTS}
            onContactClick={handleNoopContactClick}
            onAddContactClick={() => setQuickViewLead(null)}
          />
        </Suspense>
      )}
    </CmpAgencyAdminLayout>
  );
};
