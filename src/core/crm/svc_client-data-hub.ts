import {
  collection,
  documentId,
  getCountFromServer,
  getDocs,
  limit as firestoreLimit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  where,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { auth, db, firestoreCacheMode, type FirestoreCacheMode } from "../../lib/firebase";
import { getApiAuthHeaders } from "../../lib/apiAuth";
import { normalizeCrmDocument } from "./svc_crm-normalizer";
import { clearAllRecentSearches } from "../../utils/recentSearchUtils";
import { recordClientFirestoreOps } from "../../utils/clientQuotaTelemetry";
import {
  extractQuerySearchTokens,
  isSlimSummaryReadsEnabled,
  LEAD_SUMMARY_COLLECTION,
  matchesLeadSearchQuery,
  projectLeadToSummary,
  SHARED_LEADS_SUMMARY_COLLECTION,
  summaryToLeadRecord,
  type LeadSummaryEntityKind,
} from "./svc_lead-projection";
import {
  aggregateWorkspaceDetailedCounts,
  buildWorkspaceCountsRawSnapshot,
  type WorkspaceCountsRawSnapshot,
} from "./svc_workspace-counts";

export interface DataHubContext {
  tenantId: string | null;
  uid: string | null;
  isPreviewMode: boolean;
}

export interface DataHubSlicePageMeta {
  tailCursor: unknown | null;
  hasMore: boolean;
  fromCache: boolean;
  isSlimProjection: boolean;
}

export type LeadSectionTransactionType = "Închiriere" | "Vânzare";

export interface WorkspaceSectionCountsSnapshot {
  inchirieriLeads: number;
  inchirieriCereri: number;
  inchirieriProprietati: number;
  vanzariLeads: number;
  vanzariCereri: number;
  vanzariProprietati: number;
  contacts: number;
}

export interface WorkspaceDetailedCountsSnapshot extends WorkspaceSectionCountsSnapshot {
  contractTemplates: number;
  generatedContracts: number;
  propertyStages: {
    Inchiriere: Record<string, number>;
    Vanzare: Record<string, number>;
  };
  cerereStatuses: {
    Inchiriere: Record<string, number>;
    Vanzare: Record<string, number>;
  };
  leadStatuses: {
    Inchiriere: Record<string, number>;
    Vanzare: Record<string, number>;
  };
  contactTabs: {
    Toate: number;
    Locatori: number;
    Vanzatori: number;
    Cumparatori: number;
    Chiriasi: number;
  };
  generatedContractTabs: {
    Toate: number;
    Draft: number;
    Trimis: number;
    "Parțial semnat": number;
    Semnat: number;
  };
  distributedMarketCount: number;
  distributedMarketKeys: string[];
}

export interface DataHubQueryOptions<T = Record<string, any>> {
  propertyId?: string;
  onlyMine?: boolean;
  entityKind?: LeadSummaryEntityKind;
  transactionType?: LeadSectionTransactionType;
  excludeDeleted?: boolean;
  limit?: number;
  transform?: (items: T[]) => T[];
  onPageMeta?: (meta: DataHubSlicePageMeta) => void;
}

export interface DataHubPageOptions {
  pageSize?: number;
  cursor?: unknown;
  propertyId?: string;
  onlyMine?: boolean;
  entityKind?: LeadSummaryEntityKind;
  transactionType?: LeadSectionTransactionType;
  excludeDeleted?: boolean;
  orderByField?: string;
  orderDirection?: "asc" | "desc";
}

export interface DataHubPageResult<T = Record<string, any>> {
  items: T[];
  nextCursor: unknown | null;
  hasMore: boolean;
  fromCache: boolean;
}

export interface DataHubSyncSnapshot {
  isOnline: boolean;
  isSyncing: boolean;
  fromCache: boolean;
  cacheMode: FirestoreCacheMode;
  activeSlices: number;
  totalSubscribers: number;
  deduplicatedSubscribers: number;
  detailCacheSize: number;
  contextEpoch: number;
  lastSyncedAt: number | null;
  lastError: string | null;
}

export interface DataHubSliceDiagnostic {
  key: string;
  scope: "tenant" | "platform";
  collectionName: string;
  refCount: number;
  itemCount: number;
  source: "firestore" | "api" | "pending";
  fromCache: boolean;
  hasError: boolean;
  lastUpdatedAt: number | null;
}

export interface DataHubDiagnostics extends DataHubSyncSnapshot {
  enabled: boolean;
  slimSummaryReadsEnabled: boolean;
  context: DataHubContext;
  slices: DataHubSliceDiagnostic[];
}

export interface DataHubTransport {
  subscribeCollection: <T>(
    params: {
      scope: "tenant" | "platform";
      tenantId: string | null;
      uid: string | null;
      isPreviewMode: boolean;
      collectionName: string;
      propertyId?: string;
      onlyMine?: boolean;
      entityKind?: LeadSummaryEntityKind;
      transactionType?: LeadSectionTransactionType;
      excludeDeleted?: boolean;
      limit: number;
    },
    handlers: {
      onData: (
        items: T[],
        meta: {
          fromCache: boolean;
          source: "firestore" | "api";
          tailCursor?: unknown | null;
          hasMore?: boolean;
          usedCanonicalFallback?: boolean;
        }
      ) => void;
      onError: (err: Error) => void;
    }
  ) => () => void;
  fetchPage: <T>(params: {
    scope: "tenant" | "platform";
    tenantId: string | null;
    uid: string | null;
    isPreviewMode: boolean;
    collectionName: string;
    pageSize: number;
    cursor?: unknown;
    propertyId?: string;
    onlyMine?: boolean;
    entityKind?: LeadSummaryEntityKind;
    transactionType?: LeadSectionTransactionType;
    excludeDeleted?: boolean;
    orderByField?: string;
    orderDirection?: "asc" | "desc";
  }) => Promise<DataHubPageResult<T>>;
}

interface SubscriberEntry<T = any> {
  id: number;
  callback: (items: T[]) => void;
  transform?: (items: T[]) => T[];
  onPageMeta?: (meta: DataHubSlicePageMeta) => void;
}

interface ActiveSlice<T = any> {
  key: string;
  scope: "tenant" | "platform";
  collectionName: string;
  propertyId?: string;
  onlyMine?: boolean;
  entityKind?: LeadSummaryEntityKind;
  transactionType?: LeadSectionTransactionType;
  excludeDeleted?: boolean;
  limit: number;
  epoch: number;
  subscribers: Map<number, SubscriberEntry<T>>;
  items: T[];
  hasInitialData: boolean;
  fromCache: boolean;
  source: "firestore" | "api" | "pending";
  lastUpdatedAt: number | null;
  lastError: string | null;
  tailCursor: unknown | null;
  hasMore: boolean;
  isSlimProjection: boolean;
  unsubscribeTransport: (() => void) | null;
  teardownTimer: ReturnType<typeof setTimeout> | null;
}

interface DetailCacheEntry {
  value: unknown;
  cachedAt: number;
  epoch: number;
  collectionName: string;
}

export interface ClientDataHubOptions {
  maxDetailCacheEntries?: number;
  teardownGraceMs?: number;
  cacheMode?: FirestoreCacheMode;
  apiListFallback?: <T>(
    collectionName: string,
    opts?: {
      propertyId?: string;
      onlyMine?: boolean;
      entityKind?: LeadSummaryEntityKind;
      transactionType?: LeadSectionTransactionType;
      excludeDeleted?: boolean;
      limit?: number;
    }
  ) => Promise<T[]>;
  hydrateRecord?: <T extends Record<string, any>>(record: T) => T;
}

const DEFAULT_MAX_DETAIL_CACHE = 50;
const DEFAULT_TEARDOWN_GRACE_MS = 2500;
const DEFAULT_LIMIT = 1000;
const MAX_LIMIT = 2000;
const ZERO_INDEX_SECTION_SCAN_LIMIT = 500;
const emptyLegacyPersonalTenants = new Set<string>();
const unavailableSummaryCollections = new Set<string>();
const unavailableSectionOrderIndexTenants = new Set<string>();
const unavailableUpdatedAtOrderCollections = new Set<string>();
const triggeredAutoBackfillTenants = new Set<string>();

const UPDATED_AT_PAGINATED_COLLECTIONS = new Set<string>([
  LEAD_SUMMARY_COLLECTION,
  "generated_contracts",
  "contract_templates",
  "contacts",
]);

interface SummarySyncOutcome {
  ok: boolean;
  written: number;
  orphansRemoved: number;
  totalCanonical: number;
}

function triggerBestEffortSummaryBackfill(
  tenantId: string
): Promise<SummarySyncOutcome | null> {
  if (!tenantId || triggeredAutoBackfillTenants.has(tenantId)) {
    return Promise.resolve(null);
  }
  if (typeof fetch !== "function" || !auth?.currentUser) {
    return Promise.resolve(null);
  }
  triggeredAutoBackfillTenants.add(tenantId);
  return auth.currentUser
    .getIdToken()
    .then((token) =>
      fetch("/api/crm/sync-lead-summaries", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      })
    )
    .then(async (res) => {
      if (!res.ok) {
        return { ok: false, written: 0, orphansRemoved: 0, totalCanonical: 0 };
      }
      const payload = await res.json().catch(() => null);
      const data = payload?.data || payload || {};
      return {
        ok: true,
        written: Number(data.written) || 0,
        orphansRemoved: Number(data.orphansRemoved) || 0,
        totalCanonical: Number(data.totalCanonical) || 0,
      };
    })
    .catch(() => ({ ok: false, written: 0, orphansRemoved: 0, totalCanonical: 0 }));
}

export function isClientDataHubEnabled(): boolean {
  try {
    const viteFlag = (import.meta as any)?.env?.VITE_USE_CLIENT_DATA_HUB;
    if (viteFlag !== undefined) {
      return String(viteFlag).toLowerCase() !== "false";
    }
  } catch {
    // ignore outside Vite
  }
  if (typeof process !== "undefined" && process.env?.VITE_USE_CLIENT_DATA_HUB !== undefined) {
    return String(process.env.VITE_USE_CLIENT_DATA_HUB).toLowerCase() !== "false";
  }
  return true;
}

function defaultSortItems<T extends Record<string, any>>(items: T[], collectionName: string): T[] {
  return [...items].sort((a, b) => {
    if (collectionName === "activities" || collectionName === "viewings") {
      return String(a.date || "").localeCompare(String(b.date || ""));
    }
    const getMs = (v: any) => {
      if (!v) return 0;
      if (typeof v.toMillis === "function") return v.toMillis();
      if (typeof v === "number") return v;
      const parsed = Date.parse(String(v));
      return Number.isNaN(parsed) ? 0 : parsed;
    };
    const diff = getMs(b.updatedAt || b.createdAt) - getMs(a.updatedAt || a.createdAt);
    if (diff !== 0) return diff;
    return String(b.id || "").localeCompare(String(a.id || ""));
  });
}

export function buildCanonicalQueryHash(params: {
  propertyId?: string;
  onlyMine?: boolean;
  entityKind?: LeadSummaryEntityKind;
  transactionType?: LeadSectionTransactionType;
  excludeDeleted?: boolean;
  limit: number;
}): string {
  const prop = params.propertyId ? encodeURIComponent(params.propertyId) : "";
  const mine = params.onlyMine ? "1" : "0";
  const kind = params.entityKind || "";
  const tx = params.transactionType ? encodeURIComponent(params.transactionType) : "";
  const del = params.excludeDeleted ? "1" : "0";
  const sectionPart = kind || tx || del === "1" ? `|kind=${kind}|tx=${tx}|del=${del}` : "";
  return `lim=${params.limit}|mine=${mine}|prop=${prop}${sectionPart}`;
}

export function resolveEffectiveReadCollection(
  scope: "tenant" | "platform",
  collectionName: string
): { targetCollection: string; isSlimProjection: boolean } {
  if (isSlimSummaryReadsEnabled()) {
    if (scope === "tenant" && collectionName === "leads") {
      return { targetCollection: LEAD_SUMMARY_COLLECTION, isSlimProjection: true };
    }
    if (scope === "platform" && collectionName === "platform_shared_leads") {
      return { targetCollection: SHARED_LEADS_SUMMARY_COLLECTION, isSlimProjection: true };
    }
  }
  return { targetCollection: collectionName, isSlimProjection: false };
}

export function buildCanonicalSliceKey(
  ctx: DataHubContext,
  scope: "tenant" | "platform",
  collectionName: string,
  params: {
    propertyId?: string;
    onlyMine?: boolean;
    entityKind?: LeadSummaryEntityKind;
    transactionType?: LeadSectionTransactionType;
    excludeDeleted?: boolean;
    limit: number;
  }
): string {
  const scopePrefix = scope === "platform" ? "platform:global" : `tenant:${ctx.tenantId || "none"}`;
  const uidPart = ctx.uid || "anon";
  const modePart = ctx.isPreviewMode ? "preview" : "live";
  const { targetCollection } = resolveEffectiveReadCollection(scope, collectionName);
  const queryHash = buildCanonicalQueryHash(params);
  return `${scopePrefix}::uid:${uidPart}::${modePart}::${targetCollection}::${queryHash}`;
}

export class ClientDataHub {
  private context: DataHubContext = {
    tenantId: null,
    uid: null,
    isPreviewMode: false,
  };
  private contextEpoch = 0;
  private nextSubscriberId = 1;
  private slices = new Map<string, ActiveSlice>();
  private detailCache = new Map<string, DetailCacheEntry>();
  private searchCache = new Map<string, { items: any[]; cachedAt: number; epoch: number }>();
  private inFlightSearches = new Map<string, Promise<any[]>>();
  private sectionCountsCache: {
    key: string;
    epoch: number;
    cachedAt: number;
    counts: WorkspaceSectionCountsSnapshot;
  } | null = null;
  private inFlightSectionCounts: Promise<WorkspaceSectionCountsSnapshot | null> | null = null;
  private detailedCountsCache = new Map<
    string,
    { epoch: number; cachedAt: number; counts: WorkspaceDetailedCountsSnapshot }
  >();
  private inFlightDetailedCounts = new Map<
    string,
    Promise<WorkspaceDetailedCountsSnapshot | null>
  >();
  private rawCountsSnapshotCache: {
    key: string;
    epoch: number;
    cachedAt: number;
    snapshot: WorkspaceCountsRawSnapshot;
  } | null = null;
  private inFlightRawCountsSnapshot: Promise<WorkspaceCountsRawSnapshot | null> | null = null;
  private countsInvalidationListeners = new Set<() => void>();
  private syncListeners = new Set<(snapshot: DataHubSyncSnapshot) => void>();
  private isOnline = typeof navigator !== "undefined" ? navigator.onLine !== false : true;
  private lastSyncedAt: number | null = null;
  private lastError: string | null = null;
  private readonly maxDetailCacheEntries: number;
  private readonly teardownGraceMs: number;
  private readonly cacheMode: FirestoreCacheMode;
  private transport: DataHubTransport;
  private apiListFallback?: ClientDataHubOptions["apiListFallback"];
  private hydrateRecord?: ClientDataHubOptions["hydrateRecord"];

  constructor(transport?: DataHubTransport, options?: ClientDataHubOptions) {
    this.maxDetailCacheEntries = options?.maxDetailCacheEntries ?? DEFAULT_MAX_DETAIL_CACHE;
    this.teardownGraceMs = options?.teardownGraceMs ?? DEFAULT_TEARDOWN_GRACE_MS;
    this.cacheMode = options?.cacheMode ?? firestoreCacheMode;
    this.apiListFallback = options?.apiListFallback;
    this.hydrateRecord = options?.hydrateRecord;
    this.transport = transport ?? this.createDefaultFirestoreTransport();

    if (typeof window !== "undefined") {
      window.addEventListener("online", this.handleNetworkOnline);
      window.addEventListener("offline", this.handleNetworkOffline);
    }
  }

  public configureRuntimeHelpers(helpers: {
    apiListFallback?: ClientDataHubOptions["apiListFallback"];
    hydrateRecord?: ClientDataHubOptions["hydrateRecord"];
  }): void {
    if (helpers.apiListFallback) this.apiListFallback = helpers.apiListFallback;
    if (helpers.hydrateRecord) this.hydrateRecord = helpers.hydrateRecord;
  }

  private handleNetworkOnline = (): void => {
    this.isOnline = true;
    this.lastError = null;
    this.emitSyncState();
  };

  private handleNetworkOffline = (): void => {
    this.isOnline = false;
    this.emitSyncState();
  };

  private createDefaultFirestoreTransport(): DataHubTransport {
    const isQuotaExhaustedError = (err: any): boolean => {
      const code = String(err?.code || "").toLowerCase();
      const msg = String(err?.message || "").toLowerCase();
      return (
        err?.status === 429 ||
        err?.statusCode === 429 ||
        code.includes("resource-exhausted") ||
        msg.includes("quota") ||
        msg.includes("429")
      );
    };

    const isMissingIndexError = (err: any): boolean => {
      const code = String(err?.code || "").toLowerCase();
      const msg = String(err?.message || "").toLowerCase();
      return (
        code.includes("failed-precondition") ||
        msg.includes("requires an index") ||
        msg.includes("composite index")
      );
    };

    interface SectionOffsetCursor {
      __brokrSectionOffset: number;
    }

    const isSectionOffsetCursor = (cursor: unknown): cursor is SectionOffsetCursor =>
      Boolean(
        cursor &&
          typeof cursor === "object" &&
          typeof (cursor as any).__brokrSectionOffset === "number" &&
          Number.isFinite((cursor as any).__brokrSectionOffset)
      );

    return {
      subscribeCollection: <T,>(
        params: {
          scope: "tenant" | "platform";
          tenantId: string | null;
          uid: string | null;
          isPreviewMode: boolean;
          collectionName: string;
          propertyId?: string;
          onlyMine?: boolean;
          entityKind?: LeadSummaryEntityKind;
          transactionType?: LeadSectionTransactionType;
          excludeDeleted?: boolean;
          limit: number;
        },
        handlers: {
          onData: (
            items: T[],
            meta: {
              fromCache: boolean;
              source: "firestore" | "api";
              tailCursor?: unknown | null;
              hasMore?: boolean;
              usedCanonicalFallback?: boolean;
            }
          ) => void;
          onError: (err: Error) => void;
        }
      ) => {
        let active = true;
        let unsubSnapshot: (() => void) | null = null;
        let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
        let visibilityHandler: (() => void) | null = null;
        let tenantWaitTimer: ReturnType<typeof setTimeout> | null = null;
        let inFlight = false;
        let usingLiveSnapshot = false;
        let fallbackStep = 0;
        let lastFallbackPullAt = 0;
        const FALLBACK_DELAYS_MS = [30_000, 60_000, 120_000, 180_000];
        const QUOTA_BACKOFF_MS = 300_000;

        const hydrate = (rec: any) => (this.hydrateRecord ? this.hydrateRecord(rec) : rec);

        const stopFallback = () => {
          if (fallbackTimer) {
            clearTimeout(fallbackTimer);
            fallbackTimer = null;
          }
          if (visibilityHandler && typeof document !== "undefined") {
            document.removeEventListener("visibilitychange", visibilityHandler);
            visibilityHandler = null;
          }
          fallbackStep = 0;
        };

        const clearWait = () => {
          if (tenantWaitTimer) {
            clearTimeout(tenantWaitTimer);
            tenantWaitTimer = null;
          }
        };

        const detachSnapshot = () => {
          const fn = unsubSnapshot;
          unsubSnapshot = null;
          usingLiveSnapshot = false;
          if (fn) {
            try {
              fn();
            } catch {
              // ignore cleanup errors
            }
          }
        };

        const pullViaApi = async (overrideCollection?: string): Promise<"ok" | "quota" | "error"> => {
          if (!active || inFlight || !params.uid || !this.apiListFallback) return "ok";
          if (params.scope === "platform") return "ok";
          const apiCollection = overrideCollection || params.collectionName;
          const trackPaginationWindow =
            UPDATED_AT_PAGINATED_COLLECTIONS.has(apiCollection) || apiCollection === "leads";
          inFlight = true;
          lastFallbackPullAt = Date.now();
          try {
            const items = await this.apiListFallback<T>(apiCollection, {
              propertyId: params.propertyId,
              onlyMine: params.onlyMine,
              entityKind: params.entityKind,
              transactionType: params.transactionType,
              excludeDeleted: params.excludeDeleted,
              limit: trackPaginationWindow ? params.limit + 1 : params.limit,
            });
            if (!active) return "ok";
            if (
              apiCollection === LEAD_SUMMARY_COLLECTION &&
              !overrideCollection &&
              params.tenantId
            ) {
              void triggerBestEffortSummaryBackfill(params.tenantId).then((syncResult) => {
                if (
                  active &&
                  syncResult?.ok &&
                  (syncResult.written > 0 || syncResult.orphansRemoved > 0)
                ) {
                  void pullViaApi(LEAD_SUMMARY_COLLECTION);
                }
              });
            }
            const hasSectionFilter = Boolean(
              params.entityKind || params.transactionType || params.excludeDeleted
            );
            if (
              apiCollection === LEAD_SUMMARY_COLLECTION &&
              items.length === 0 &&
              !overrideCollection &&
              !hasSectionFilter
            ) {
              inFlight = false;
              return pullViaApi("leads");
            }
            const hasMore = trackPaginationWindow && items.length > params.limit;
            const pageItems = hasMore ? items.slice(0, params.limit) : items;
            const adapted =
              apiCollection === LEAD_SUMMARY_COLLECTION
                ? (pageItems.map((item: any) => summaryToLeadRecord(item)) as unknown as T[])
                : pageItems;
            handlers.onData(adapted, {
              fromCache: false,
              source: "api",
              hasMore,
              tailCursor: hasMore ? params.limit : null,
              usedCanonicalFallback:
                params.collectionName === LEAD_SUMMARY_COLLECTION &&
                apiCollection !== LEAD_SUMMARY_COLLECTION,
            });
            return "ok";
          } catch (err: any) {
            if (!active) return "error";
            if (isQuotaExhaustedError(err)) {
              handlers.onError(err instanceof Error ? err : new Error(String(err || "Quota exceeded")));
              return "quota";
            }
            if (apiCollection === LEAD_SUMMARY_COLLECTION) {
              // Safe fallback to canonical leads API if leads_summary is unavailable
              inFlight = false;
              return pullViaApi("leads");
            }
            handlers.onError(err instanceof Error ? err : new Error(String(err || "Sync API error")));
            return "error";
          } finally {
            inFlight = false;
          }
        };

        const scheduleNextFallbackTick = (overrideDelayMs?: number) => {
          if (!active || usingLiveSnapshot || params.scope === "platform") return;
          if (fallbackTimer) {
            clearTimeout(fallbackTimer);
            fallbackTimer = null;
          }
          const delayMs =
            overrideDelayMs ??
            FALLBACK_DELAYS_MS[Math.min(fallbackStep, FALLBACK_DELAYS_MS.length - 1)];
          fallbackTimer = setTimeout(async () => {
            fallbackTimer = null;
            if (!active || usingLiveSnapshot) return;
            // Skip polling completely while browser tab is hidden (0 wasted reads)
            if (typeof document !== "undefined" && document.hidden) {
              scheduleNextFallbackTick(FALLBACK_DELAYS_MS[FALLBACK_DELAYS_MS.length - 1]);
              return;
            }
            const outcome = await pullViaApi();
            if (outcome === "quota") {
              fallbackStep = FALLBACK_DELAYS_MS.length - 1;
              scheduleNextFallbackTick(QUOTA_BACKOFF_MS);
            } else {
              fallbackStep = Math.min(fallbackStep + 1, FALLBACK_DELAYS_MS.length - 1);
              scheduleNextFallbackTick();
            }
          }, delayMs);
        };

        const startFallbackPolling = () => {
          if (fallbackTimer || !active || params.scope === "platform") return;
          if (!visibilityHandler && typeof document !== "undefined") {
            visibilityHandler = () => {
              if (!active || usingLiveSnapshot || document.hidden) return;
              // Single immediate catch-up sync when returning to tab after >= 60s
              if (Date.now() - lastFallbackPullAt >= 60_000) {
                fallbackStep = 0;
                void pullViaApi().then((outcome) => {
                  scheduleNextFallbackTick(outcome === "quota" ? QUOTA_BACKOFF_MS : undefined);
                });
              }
            };
            document.addEventListener("visibilitychange", visibilityHandler);
          }
          scheduleNextFallbackTick();
        };

        if (!params.uid) {
          return () => {
            active = false;
          };
        }

        if (params.scope === "platform") {
          const summaryMemoKey = `platform::${params.collectionName}`;
          const isSlimShared =
            params.collectionName === SHARED_LEADS_SUMMARY_COLLECTION &&
            !unavailableSummaryCollections.has(summaryMemoKey);
          const initialPlatformCol =
            params.collectionName === SHARED_LEADS_SUMMARY_COLLECTION && !isSlimShared
              ? "platform_shared_leads"
              : params.collectionName;
          const attachPlatformListener = (targetCol: string, allowCanonicalFallback: boolean) => {
            try {
              let emptySummaryProbed = false;
              const q = query(
                collection(db, targetCol),
                orderBy("createdAt", "desc"),
                orderBy(documentId(), "desc"),
                firestoreLimit(params.limit + 1)
              );
              usingLiveSnapshot = true;
              unsubSnapshot = onSnapshot(
                q,
                (snapshot) => {
                  if (!active) return;
                  if (!snapshot.metadata?.fromCache) {
                    const billed =
                      typeof snapshot.docChanges === "function"
                        ? Math.max(1, snapshot.docChanges().length)
                        : Math.max(1, snapshot.size);
                    recordClientFirestoreOps({ reads: billed });
                  }
                  if (
                    targetCol === SHARED_LEADS_SUMMARY_COLLECTION &&
                    allowCanonicalFallback &&
                    !snapshot.metadata?.fromCache &&
                    snapshot.empty &&
                    !emptySummaryProbed
                  ) {
                    emptySummaryProbed = true;
                    void getDocs(
                      query(collection(db, "platform_shared_leads"), firestoreLimit(1))
                    )
                      .then((probeSnap) => {
                        if (!active) return;
                        if (!probeSnap.metadata?.fromCache) {
                          recordClientFirestoreOps({ reads: 1 });
                        }
                        if (!probeSnap.empty) {
                          unavailableSummaryCollections.add(summaryMemoKey);
                          detachSnapshot();
                          attachPlatformListener("platform_shared_leads", false);
                        }
                      })
                      .catch(() => {});
                  }
                  const hasMore = snapshot.docs.length > params.limit;
                  const pageDocs = hasMore ? snapshot.docs.slice(0, params.limit) : snapshot.docs;
                  const tailCursor =
                    hasMore && pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;
                  const items = pageDocs.map((d) => {
                    const raw = d.data() as Record<string, any>;
                    const base = {
                      ...raw,
                      id: d.id,
                      isSharedLead: true,
                      status: raw.status || "Noi",
                    };
                    return hydrate(
                      targetCol === SHARED_LEADS_SUMMARY_COLLECTION
                        ? summaryToLeadRecord(base as any)
                        : base
                    ) as T;
                  });
                  handlers.onData(items, {
                    fromCache: Boolean(snapshot.metadata?.fromCache),
                    source: "firestore",
                    tailCursor,
                    hasMore,
                    usedCanonicalFallback:
                      params.collectionName === SHARED_LEADS_SUMMARY_COLLECTION &&
                      targetCol !== SHARED_LEADS_SUMMARY_COLLECTION,
                  });
                },
                (err) => {
                  if (!active) return;
                  // Firestore already terminated this rejected listener; do not synchronously re-enter unsub()
                  unsubSnapshot = null;
                  usingLiveSnapshot = false;
                  if (allowCanonicalFallback && !isQuotaExhaustedError(err)) {
                    unavailableSummaryCollections.add(summaryMemoKey);
                    console.warn(
                      `[ClientDataHub] Falling back from ${targetCol} to platform_shared_leads:`,
                      (err as any)?.code || err?.message
                    );
                    setTimeout(() => {
                      if (active) attachPlatformListener("platform_shared_leads", false);
                    }, 0);
                    return;
                  }
                  handlers.onError(err instanceof Error ? err : new Error(String(err)));
                }
              );
            } catch (err: any) {
              if (allowCanonicalFallback && !isQuotaExhaustedError(err)) {
                unavailableSummaryCollections.add(summaryMemoKey);
                attachPlatformListener("platform_shared_leads", false);
                return;
              }
              handlers.onError(err instanceof Error ? err : new Error(String(err)));
            }
          };

          attachPlatformListener(initialPlatformCol, isSlimShared);

          return () => {
            active = false;
            detachSnapshot();
          };
        }

        const canUseDirectSnapshot = Boolean(params.tenantId) && !params.isPreviewMode;
        const tenantSummaryMemoKey = `${params.tenantId || "none"}::${params.collectionName}`;
        const isSlimTenantLeads =
          params.collectionName === LEAD_SUMMARY_COLLECTION &&
          !unavailableSummaryCollections.has(tenantSummaryMemoKey);
        const initialTenantCol =
          params.collectionName === LEAD_SUMMARY_COLLECTION && !isSlimTenantLeads
            ? "leads"
            : params.collectionName;

        if (canUseDirectSnapshot && params.tenantId) {
          const attachTenantListener = (
            targetCol: string,
            allowCanonicalFallback: boolean,
            allowSectionOrderBy = !unavailableSectionOrderIndexTenants.has(params.tenantId!),
            allowUpdatedAtOrderBy = !unavailableUpdatedAtOrderCollections.has(
              `${params.tenantId!}::${targetCol}`
            )
          ) => {
            const hasSectionFilter =
              targetCol === LEAD_SUMMARY_COLLECTION &&
              Boolean(params.entityKind || params.transactionType || params.excludeDeleted);
            const useZeroIndexSectionMode = hasSectionFilter && !allowSectionOrderBy;
            const isUpdatedAtPaginated = UPDATED_AT_PAGINATED_COLLECTIONS.has(targetCol);
            try {
              let emptySummaryProbed = false;
              const colRef = collection(db, "tenants", params.tenantId!, targetCol);
              const constraints: QueryConstraint[] = [];
              if (params.propertyId) {
                constraints.push(where("propertyId", "==", params.propertyId));
              } else if (targetCol === "notifications" && params.onlyMine) {
                constraints.push(where("userId", "==", params.uid));
              } else if (hasSectionFilter) {
                if (params.entityKind) {
                  constraints.push(where("entityKind", "==", params.entityKind));
                }
                if (params.transactionType) {
                  constraints.push(where("transactionType", "==", params.transactionType));
                }
                if (params.excludeDeleted) {
                  constraints.push(where("deletedAt", "==", null));
                }
              }
              const supportsDeterministicOrder =
                isUpdatedAtPaginated &&
                !params.propertyId &&
                !useZeroIndexSectionMode &&
                allowUpdatedAtOrderBy;
              if (supportsDeterministicOrder) {
                constraints.push(orderBy("updatedAt", "desc"));
                constraints.push(orderBy(documentId(), "desc"));
              } else if ((targetCol === "leads" || isUpdatedAtPaginated) && !params.propertyId) {
                constraints.push(orderBy(documentId(), "desc"));
              }
              const trackPaginationWindow = isUpdatedAtPaginated || targetCol === "leads";
              const effectiveQueryLimit = useZeroIndexSectionMode
                ? Math.max(params.limit + 1, ZERO_INDEX_SECTION_SCAN_LIMIT)
                : trackPaginationWindow
                  ? params.limit + 1
                  : params.limit;
              constraints.push(firestoreLimit(effectiveQueryLimit));

              const q = query(colRef, ...constraints);
              usingLiveSnapshot = true;
              stopFallback();

              // For canonical "staff", perform a single best-effort client-side read of legacy
              // "personal" records so historical entries merge seamlessly without server REST calls.
              let legacyPersonalDocs: Array<Record<string, any>> = [];
              let latestPrimaryDocs: Array<Record<string, any>> = [];
              let hasPrimarySnapshot = false;
              let lastFromCache = false;
              let latestTailCursor: unknown | null = null;
              let latestHasMore = false;

              const emitMerged = () => {
                if (!active || !hasPrimarySnapshot) return;
                const combined = [...latestPrimaryDocs];
                if (targetCol === "staff" && legacyPersonalDocs.length > 0) {
                  const seenIds = new Set(combined.map((d) => d.id));
                  for (const legacyDoc of legacyPersonalDocs) {
                    if (!seenIds.has(legacyDoc.id)) {
                      combined.push(legacyDoc);
                    }
                  }
                }
                const normalized = combined.map((raw) => {
                  if (targetCol === LEAD_SUMMARY_COLLECTION) {
                    return hydrate(summaryToLeadRecord(raw as any)) as T;
                  }
                  const norm =
                    targetCol === "users" ? raw : normalizeCrmDocument(raw, targetCol);
                  return hydrate(norm) as T;
                });
                const sorted =
                  targetCol === "users"
                    ? (normalized as unknown as T[])
                    : (defaultSortItems(normalized as any[], targetCol) as unknown as T[]);
                handlers.onData(sorted, {
                  fromCache: lastFromCache,
                  source: "firestore",
                  tailCursor: latestTailCursor,
                  hasMore: latestHasMore,
                  usedCanonicalFallback:
                    params.collectionName === LEAD_SUMMARY_COLLECTION &&
                    targetCol !== LEAD_SUMMARY_COLLECTION,
                });
              };

              if (targetCol === "staff" && !emptyLegacyPersonalTenants.has(params.tenantId!)) {
                const legacyRef = collection(db, "tenants", params.tenantId!, "personal");
                void getDocs(query(legacyRef, firestoreLimit(Math.min(500, params.limit))))
                  .then((legacySnap) => {
                    if (!active) return;
                    if (!legacySnap.metadata?.fromCache) {
                      recordClientFirestoreOps({ reads: Math.max(1, legacySnap.size) });
                    }
                    if (legacySnap.empty) {
                      emptyLegacyPersonalTenants.add(params.tenantId!);
                      return;
                    }
                    legacyPersonalDocs = legacySnap.docs.map((docSnap) => ({
                      id: docSnap.id,
                      ...docSnap.data(),
                    }));
                    emitMerged();
                  })
                  .catch(() => {
                    // Memoize restricted/absent legacy "personal" collection for this session
                    emptyLegacyPersonalTenants.add(params.tenantId!);
                  });
              }

              unsubSnapshot = onSnapshot(
                q,
                (snapshot) => {
                  if (!active) return;
                  if (!snapshot.metadata?.fromCache) {
                    const billed =
                      typeof snapshot.docChanges === "function"
                        ? Math.max(1, snapshot.docChanges().length)
                        : Math.max(1, snapshot.size);
                    recordClientFirestoreOps({ reads: billed });
                  }
                  if (
                    targetCol === LEAD_SUMMARY_COLLECTION &&
                    allowCanonicalFallback &&
                    !snapshot.metadata?.fromCache &&
                    !emptySummaryProbed
                  ) {
                    emptySummaryProbed = true;
                    // Run one-time-per-session idempotent parity sync even when leads_summary
                    // is partially populated (not only when completely empty), so historical
                    // and previously unsynced leads/cereri/properties appear live via onSnapshot.
                    const syncPromise = triggerBestEffortSummaryBackfill(params.tenantId!);
                    void syncPromise.then((syncResult) => {
                      if (
                        active &&
                        syncResult?.ok &&
                        (syncResult.written > 0 || syncResult.orphansRemoved > 0)
                      ) {
                        this.emitCountsInvalidated();
                      }
                    });
                    if (snapshot.empty) {
                      void syncPromise.then(async (syncResult) => {
                        if (!active) return;
                        // If sync populated summaries, live onSnapshot will receive them immediately.
                        if (syncResult?.ok && syncResult.written > 0) {
                          return;
                        }
                        // For section-scoped queries, an empty section is completely normal when
                        // leads_summary already has documents in other sections. Verify whether
                        // leads_summary is globally empty before falling back to canonical leads.
                        if (hasSectionFilter) {
                          try {
                            const anySummarySnap = await getDocs(
                              query(
                                collection(db, "tenants", params.tenantId!, LEAD_SUMMARY_COLLECTION),
                                firestoreLimit(1)
                              )
                            );
                            if (!active) return;
                            if (!anySummarySnap.metadata?.fromCache) {
                              recordClientFirestoreOps({ reads: 1 });
                            }
                            if (!anySummarySnap.empty) {
                              return;
                            }
                          } catch {
                            return;
                          }
                        }
                        // Only fall back to canonical leads if summary sync could not populate them
                        // and canonical leads actually exist.
                        void getDocs(
                          query(
                            collection(db, "tenants", params.tenantId!, "leads"),
                            firestoreLimit(1)
                          )
                        )
                          .then((probeSnap) => {
                            if (!active) return;
                            if (!probeSnap.metadata?.fromCache) {
                              recordClientFirestoreOps({ reads: 1 });
                            }
                            if (!probeSnap.empty) {
                              unavailableSummaryCollections.add(tenantSummaryMemoKey);
                              detachSnapshot();
                              attachTenantListener("leads", false);
                            }
                          })
                          .catch(() => {});
                      });
                    }
                  }
                  if (useZeroIndexSectionMode) {
                    const allRawDocs = snapshot.docs.map((docSnap) => ({
                      id: docSnap.id,
                      ...docSnap.data(),
                    }));
                    const sortedRawDocs = defaultSortItems(allRawDocs, targetCol);
                    const hasMore = sortedRawDocs.length > params.limit;
                    latestHasMore = hasMore;
                    latestTailCursor = hasMore ? { __brokrSectionOffset: params.limit } : null;
                    latestPrimaryDocs = hasMore
                      ? sortedRawDocs.slice(0, params.limit)
                      : sortedRawDocs;
                  } else {
                    const hasMore =
                      trackPaginationWindow && snapshot.docs.length > params.limit;
                    const pageDocs = hasMore
                      ? snapshot.docs.slice(0, params.limit)
                      : snapshot.docs;
                    latestHasMore = hasMore;
                    latestTailCursor =
                      hasMore && pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;
                    latestPrimaryDocs = pageDocs.map((docSnap) => ({
                      id: docSnap.id,
                      ...docSnap.data(),
                    }));
                  }
                  hasPrimarySnapshot = true;
                  lastFromCache = Boolean(snapshot.metadata?.fromCache);
                  emitMerged();
                },
                (err) => {
                  if (!active) return;
                  // Firestore already terminated this rejected listener; do not synchronously re-enter unsub()
                  unsubSnapshot = null;
                  usingLiveSnapshot = false;
                  if (isQuotaExhaustedError(err)) {
                    handlers.onError(err instanceof Error ? err : new Error(String(err)));
                    return;
                  }
                  if (hasSectionFilter && allowSectionOrderBy && isMissingIndexError(err)) {
                    unavailableSectionOrderIndexTenants.add(params.tenantId!);
                    console.warn(
                      `[ClientDataHub] Composite index unavailable for section-filtered ${targetCol}; switching to live equality-only Firestore listener:`,
                      (err as any)?.code || err?.message
                    );
                    setTimeout(() => {
                      if (active) attachTenantListener(targetCol, allowCanonicalFallback, false, allowUpdatedAtOrderBy);
                    }, 0);
                    return;
                  }
                  if (!hasSectionFilter && isUpdatedAtPaginated && allowUpdatedAtOrderBy && isMissingIndexError(err)) {
                    unavailableUpdatedAtOrderCollections.add(`${params.tenantId!}::${targetCol}`);
                    setTimeout(() => {
                      if (active) attachTenantListener(targetCol, allowCanonicalFallback, allowSectionOrderBy, false);
                    }, 0);
                    return;
                  }
                  if (hasSectionFilter) {
                    console.warn(
                      `[ClientDataHub] Section-filtered snapshot fell back to API sync for ${targetCol}:`,
                      (err as any)?.code || err?.message
                    );
                    void pullViaApi(targetCol);
                    startFallbackPolling();
                    return;
                  }
                  if (allowCanonicalFallback) {
                    unavailableSummaryCollections.add(tenantSummaryMemoKey);
                    console.warn(
                      `[ClientDataHub] Falling back from ${targetCol} to canonical leads:`,
                      (err as any)?.code || err?.message
                    );
                    setTimeout(() => {
                      if (active) attachTenantListener("leads", false);
                    }, 0);
                    return;
                  }
                  console.warn(
                    `[ClientDataHub] Falling back to API sync for ${targetCol}:`,
                    (err as any)?.code || err?.message
                  );
                  void pullViaApi(targetCol);
                  startFallbackPolling();
                }
              );
            } catch (err) {
              if (isQuotaExhaustedError(err)) {
                handlers.onError(err instanceof Error ? err : new Error(String(err)));
                return;
              }
              if (hasSectionFilter && allowSectionOrderBy && isMissingIndexError(err)) {
                unavailableSectionOrderIndexTenants.add(params.tenantId!);
                detachSnapshot();
                attachTenantListener(targetCol, allowCanonicalFallback, false, allowUpdatedAtOrderBy);
                return;
              }
              if (!hasSectionFilter && isUpdatedAtPaginated && allowUpdatedAtOrderBy && isMissingIndexError(err)) {
                unavailableUpdatedAtOrderCollections.add(`${params.tenantId!}::${targetCol}`);
                detachSnapshot();
                attachTenantListener(targetCol, allowCanonicalFallback, allowSectionOrderBy, false);
                return;
              }
              if (allowCanonicalFallback && !(params.entityKind || params.transactionType || params.excludeDeleted)) {
                unavailableSummaryCollections.add(tenantSummaryMemoKey);
                detachSnapshot();
                attachTenantListener("leads", false);
                return;
              }
              detachSnapshot();
              void pullViaApi(targetCol);
              startFallbackPolling();
            }
          };

          attachTenantListener(initialTenantCol, isSlimTenantLeads);
        } else if (!params.tenantId && !params.isPreviewMode) {
          // Wait briefly for TenantProvider to finish resolving tenantId before hitting API
          tenantWaitTimer = setTimeout(() => {
            tenantWaitTimer = null;
            if (!active || usingLiveSnapshot) return;
            void pullViaApi();
            startFallbackPolling();
          }, 1500);
        } else {
          void pullViaApi();
          startFallbackPolling();
        }

        return () => {
          active = false;
          clearWait();
          detachSnapshot();
          stopFallback();
        };
      },

      fetchPage: async <T,>(params: {
        scope: "tenant" | "platform";
        tenantId: string | null;
        uid: string | null;
        isPreviewMode: boolean;
        collectionName: string;
        pageSize: number;
        cursor?: unknown;
        propertyId?: string;
        onlyMine?: boolean;
        entityKind?: LeadSummaryEntityKind;
        transactionType?: LeadSectionTransactionType;
        excludeDeleted?: boolean;
        orderByField?: string;
        orderDirection?: "asc" | "desc";
      }): Promise<DataHubPageResult<T>> => {
        const hydrate = (rec: any) => (this.hydrateRecord ? this.hydrateRecord(rec) : rec);
        const safePageSize = Math.min(200, Math.max(1, params.pageSize));

        if (!params.uid) {
          return { items: [], nextCursor: null, hasMore: false, fromCache: false };
        }

        const hasSectionFilter = Boolean(
          params.entityKind || params.transactionType || params.excludeDeleted
        );
        const isNumericApiCursor = typeof params.cursor === "number";

        const canUseDirectFirestore =
          !isNumericApiCursor &&
          (params.scope === "platform" ||
            (Boolean(params.tenantId) && !params.isPreviewMode && params.collectionName !== "staff"));

        const fetchViaApiFallback = async (): Promise<DataHubPageResult<T>> => {
          if (!this.apiListFallback) {
            return { items: [], nextCursor: null, hasMore: false, fromCache: false };
          }
          const offset = typeof params.cursor === "number" && params.cursor >= 0 ? params.cursor : 0;
          let targetApiCol = params.collectionName;
          let all: T[] = [];
          try {
            all = await this.apiListFallback<T>(targetApiCol, {
              propertyId: params.propertyId,
              onlyMine: params.onlyMine,
              entityKind: params.entityKind,
              transactionType: params.transactionType,
              excludeDeleted: params.excludeDeleted,
              limit: offset + safePageSize + 1,
            });
            if (targetApiCol === LEAD_SUMMARY_COLLECTION && all.length === 0 && !hasSectionFilter) {
              targetApiCol = "leads";
              all = await this.apiListFallback<T>("leads", {
                propertyId: params.propertyId,
                onlyMine: params.onlyMine,
                entityKind: params.entityKind,
                transactionType: params.transactionType,
                excludeDeleted: params.excludeDeleted,
                limit: offset + safePageSize + 1,
              });
            }
          } catch {
            if (targetApiCol === LEAD_SUMMARY_COLLECTION) {
              targetApiCol = "leads";
              all = await this.apiListFallback<T>("leads", {
                propertyId: params.propertyId,
                onlyMine: params.onlyMine,
                entityKind: params.entityKind,
                transactionType: params.transactionType,
                excludeDeleted: params.excludeDeleted,
                limit: offset + safePageSize + 1,
              });
            }
          }
          const sliced = all.slice(offset, offset + safePageSize);
          const adapted =
            targetApiCol === LEAD_SUMMARY_COLLECTION
              ? (sliced.map((item: any) => summaryToLeadRecord(item)) as unknown as T[])
              : sliced;
          const hasMore = all.length > offset + safePageSize;
          return {
            items: adapted,
            nextCursor: hasMore ? offset + safePageSize : null,
            hasMore,
            fromCache: false,
          };
        };

        if (canUseDirectFirestore) {
          const executeDirectPage = async (
            targetCol: string,
            useOrderByField: boolean
          ): Promise<DataHubPageResult<T>> => {
            const colRef =
              params.scope === "platform"
                ? collection(db, targetCol)
                : collection(db, "tenants", params.tenantId!, targetCol);

            const dir = params.orderDirection || "desc";
            const constraints: QueryConstraint[] = [];
            const hasEqualityWhere = Boolean(
              params.propertyId || (targetCol === "notifications" && params.onlyMine)
            );
            if (params.propertyId) {
              constraints.push(where("propertyId", "==", params.propertyId));
            } else if (targetCol === "notifications" && params.onlyMine) {
              constraints.push(where("userId", "==", params.uid));
            } else if (targetCol === LEAD_SUMMARY_COLLECTION && hasSectionFilter) {
              if (params.entityKind) {
                constraints.push(where("entityKind", "==", params.entityKind));
              }
              if (params.transactionType) {
                constraints.push(where("transactionType", "==", params.transactionType));
              }
              if (params.excludeDeleted) {
                constraints.push(where("deletedAt", "==", null));
              }
            }
            // Firestore Enterprise deterministic pagination: always include documentId() tie-breaker
            if (useOrderByField && params.orderByField && !hasEqualityWhere) {
              constraints.push(orderBy(params.orderByField, dir));
              constraints.push(orderBy(documentId(), dir));
            } else if (!hasEqualityWhere) {
              constraints.push(orderBy(documentId(), dir));
            }
            if (params.cursor) {
              constraints.push(startAfter(params.cursor as QueryDocumentSnapshot<DocumentData>));
            }
            constraints.push(firestoreLimit(safePageSize + 1));

            const snap = await getDocs(query(colRef, ...constraints));
            if (!snap.metadata?.fromCache) {
              recordClientFirestoreOps({ reads: Math.max(1, snap.size) });
            }
            const hasMore = snap.docs.length > safePageSize;
            const pageDocs = hasMore ? snap.docs.slice(0, safePageSize) : snap.docs;
            const items = pageDocs.map((docSnap) => {
              const raw = { id: docSnap.id, ...docSnap.data() };
              if (
                targetCol === LEAD_SUMMARY_COLLECTION ||
                targetCol === SHARED_LEADS_SUMMARY_COLLECTION
              ) {
                const base =
                  params.scope === "platform"
                    ? { ...raw, isSharedLead: true, status: (raw as any).status || "Noi" }
                    : raw;
                return hydrate(summaryToLeadRecord(base as any)) as T;
              }
              const norm =
                params.scope === "platform"
                  ? { ...raw, isSharedLead: true, status: (raw as any).status || "Noi" }
                  : normalizeCrmDocument(raw, targetCol);
              return hydrate(norm) as T;
            });
            const nextCursor =
              hasMore && pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;
            return {
              items,
              nextCursor,
              hasMore,
              fromCache: Boolean(snap.metadata?.fromCache),
            };
          };

          const executeZeroIndexSectionPage = async (
            targetCol: string
          ): Promise<DataHubPageResult<T>> => {
            const colRef = collection(db, "tenants", params.tenantId!, targetCol);
            const constraints: QueryConstraint[] = [];
            if (params.entityKind) {
              constraints.push(where("entityKind", "==", params.entityKind));
            }
            if (params.transactionType) {
              constraints.push(where("transactionType", "==", params.transactionType));
            }
            if (params.excludeDeleted) {
              constraints.push(where("deletedAt", "==", null));
            }
            const offset = isSectionOffsetCursor(params.cursor)
              ? Math.max(0, Math.floor(params.cursor.__brokrSectionOffset))
              : 0;
            constraints.push(
              firestoreLimit(Math.max(offset + safePageSize + 1, ZERO_INDEX_SECTION_SCAN_LIMIT))
            );

            const snap = await getDocs(query(colRef, ...constraints));
            if (!snap.metadata?.fromCache) {
              recordClientFirestoreOps({ reads: Math.max(1, snap.size) });
            }
            const allRaw = snap.docs.map((docSnap) => ({
              id: docSnap.id,
              ...docSnap.data(),
            }));
            const sortedRaw = defaultSortItems(allRaw, targetCol);
            const pageRaw = sortedRaw.slice(offset, offset + safePageSize);
            const hasMore = sortedRaw.length > offset + safePageSize;
            const items = pageRaw.map((raw) => {
              if (targetCol === LEAD_SUMMARY_COLLECTION) {
                return hydrate(summaryToLeadRecord(raw as any)) as T;
              }
              return hydrate(normalizeCrmDocument(raw, targetCol)) as T;
            });
            return {
              items,
              nextCursor: hasMore ? { __brokrSectionOffset: offset + safePageSize } : null,
              hasMore,
              fromCache: Boolean(snap.metadata?.fromCache),
            };
          };

          const memoKey =
            params.scope === "platform"
              ? `platform::${params.collectionName}`
              : `${params.tenantId || "none"}::${params.collectionName}`;
          const isSummaryTarget =
            params.collectionName === LEAD_SUMMARY_COLLECTION ||
            params.collectionName === SHARED_LEADS_SUMMARY_COLLECTION;
          const canonicalCol =
            params.collectionName === SHARED_LEADS_SUMMARY_COLLECTION
              ? "platform_shared_leads"
              : "leads";
          const effectiveCol =
            isSummaryTarget && unavailableSummaryCollections.has(memoKey)
              ? canonicalCol
              : params.collectionName;

          const shouldUseZeroIndexSectionPage =
            effectiveCol === LEAD_SUMMARY_COLLECTION &&
            hasSectionFilter &&
            Boolean(params.tenantId) &&
            (isSectionOffsetCursor(params.cursor) ||
              unavailableSectionOrderIndexTenants.has(params.tenantId!));

          try {
            if (shouldUseZeroIndexSectionPage) {
              return await executeZeroIndexSectionPage(effectiveCol);
            }
            const useOrderBy =
              effectiveCol !== "leads" &&
              Boolean(params.orderByField) &&
              !unavailableUpdatedAtOrderCollections.has(
                `${params.tenantId || "none"}::${effectiveCol}`
              );
            const result = await executeDirectPage(effectiveCol, useOrderBy);
            if (
              effectiveCol === LEAD_SUMMARY_COLLECTION &&
              !params.cursor &&
              !result.fromCache &&
              result.items.length === 0 &&
              !hasSectionFilter
            ) {
              const probe = await getDocs(
                query(collection(db, "tenants", params.tenantId!, "leads"), firestoreLimit(1))
              );
              if (!probe.metadata?.fromCache) {
                recordClientFirestoreOps({ reads: 1 });
              }
              if (!probe.empty) {
                unavailableSummaryCollections.add(memoKey);
                triggerBestEffortSummaryBackfill(params.tenantId!);
                return await executeDirectPage("leads", false);
              }
            }
            return result;
          } catch (err) {
            if (
              !isQuotaExhaustedError(err) &&
              effectiveCol === LEAD_SUMMARY_COLLECTION &&
              hasSectionFilter &&
              Boolean(params.tenantId) &&
              isMissingIndexError(err)
            ) {
              unavailableSectionOrderIndexTenants.add(params.tenantId!);
              return await executeZeroIndexSectionPage(effectiveCol);
            }
            if (!isQuotaExhaustedError(err) && hasSectionFilter && this.apiListFallback) {
              return await fetchViaApiFallback();
            }
            if (!isQuotaExhaustedError(err) && isSummaryTarget && effectiveCol !== canonicalCol) {
              unavailableSummaryCollections.add(memoKey);
              return await executeDirectPage(canonicalCol, false);
            }
            if (!isQuotaExhaustedError(err) && params.orderByField && !params.cursor) {
              // Retry once without custom field orderBy if a composite index is missing
              return await executeDirectPage(effectiveCol, false);
            }
            throw err;
          }
        }

        return await fetchViaApiFallback();
      },
    };
  }

  public getContext(): DataHubContext {
    return { ...this.context };
  }

  public setAuthUser(uid: string | null): void {
    const prevUid = this.context.uid;
    if (prevUid === uid) return;

    // If switching accounts or signing out, purge all in-memory + recent-search caches immediately
    if (prevUid !== null && prevUid !== uid) {
      clearAllRecentSearches();
    }

    this.setContext({
      tenantId: uid ? this.context.tenantId : null,
      uid,
      isPreviewMode: uid ? this.context.isPreviewMode : false,
    });
  }

  public setContext(next: Partial<DataHubContext>): void {
    const resolved: DataHubContext = {
      tenantId: next.tenantId !== undefined ? next.tenantId : this.context.tenantId,
      uid: next.uid !== undefined ? next.uid : this.context.uid,
      isPreviewMode: next.isPreviewMode !== undefined ? next.isPreviewMode : this.context.isPreviewMode,
    };

    const changed =
      resolved.tenantId !== this.context.tenantId ||
      resolved.uid !== this.context.uid ||
      resolved.isPreviewMode !== this.context.isPreviewMode;

    if (!changed) return;

    const tenantSwitched =
      this.context.tenantId !== null &&
      resolved.tenantId !== null &&
      this.context.tenantId !== resolved.tenantId;

    if (tenantSwitched || resolved.uid === null) {
      clearAllRecentSearches();
    }

    this.context = resolved;
    this.contextEpoch += 1;
    this.lastError = null;
    this.detailCache.clear();
    this.searchCache.clear();
    this.inFlightSearches.clear();
    this.sectionCountsCache = null;
    this.inFlightSectionCounts = null;
    this.detailedCountsCache.clear();
    this.inFlightDetailedCounts.clear();
    this.rawCountsSnapshotCache = null;
    this.inFlightRawCountsSnapshot = null;

    // Re-key and re-attach any currently mounted subscribers under the new context epoch
    const existingSlices = Array.from(this.slices.values());
    this.slices.clear();

    for (const oldSlice of existingSlices) {
      this.teardownSliceTransport(oldSlice);
      if (oldSlice.subscribers.size === 0) continue;

      // Clear stale data immediately when switching users or tenants
      if (!resolved.uid || tenantSwitched) {
        for (const sub of oldSlice.subscribers.values()) {
          try {
            sub.callback([]);
          } catch {
            // ignore consumer callback errors during context reset
          }
        }
      }

      const newKey = buildCanonicalSliceKey(this.context, oldSlice.scope, oldSlice.collectionName, {
        propertyId: oldSlice.propertyId,
        onlyMine: oldSlice.onlyMine,
        entityKind: oldSlice.entityKind,
        transactionType: oldSlice.transactionType,
        excludeDeleted: oldSlice.excludeDeleted,
        limit: oldSlice.limit,
      });

      let targetSlice = this.slices.get(newKey);
      if (!targetSlice) {
        targetSlice = {
          key: newKey,
          scope: oldSlice.scope,
          collectionName: oldSlice.collectionName,
          propertyId: oldSlice.propertyId,
          onlyMine: oldSlice.onlyMine,
          entityKind: oldSlice.entityKind,
          transactionType: oldSlice.transactionType,
          excludeDeleted: oldSlice.excludeDeleted,
          limit: oldSlice.limit,
          epoch: this.contextEpoch,
          subscribers: new Map(),
          items: [],
          hasInitialData: false,
          fromCache: false,
          source: "pending",
          lastUpdatedAt: null,
          lastError: null,
          tailCursor: null,
          hasMore: false,
          isSlimProjection: resolveEffectiveReadCollection(
            oldSlice.scope,
            oldSlice.collectionName
          ).isSlimProjection,
          unsubscribeTransport: null,
          teardownTimer: null,
        };
        this.slices.set(newKey, targetSlice);
      }

      for (const [subId, entry] of oldSlice.subscribers.entries()) {
        targetSlice.subscribers.set(subId, entry);
      }
    }

    if (this.context.uid) {
      for (const slice of this.slices.values()) {
        this.attachSliceTransport(slice);
      }
    }

    if (this.context.uid && this.context.tenantId) {
      this.emitCountsInvalidated();
    }

    this.emitSyncState();
  }

  public purgeAllCaches(): void {
    this.contextEpoch += 1;
    this.detailCache.clear();
    this.searchCache.clear();
    this.inFlightSearches.clear();
    this.sectionCountsCache = null;
    this.inFlightSectionCounts = null;
    this.detailedCountsCache.clear();
    this.inFlightDetailedCounts.clear();
    this.rawCountsSnapshotCache = null;
    this.inFlightRawCountsSnapshot = null;
    this.lastError = null;
    clearAllRecentSearches();

    for (const slice of this.slices.values()) {
      this.teardownSliceTransport(slice);
      slice.items = [];
      slice.hasInitialData = false;
      for (const sub of slice.subscribers.values()) {
        try {
          sub.callback([]);
        } catch {
          // ignore
        }
      }
    }
    this.slices.clear();
    this.context = {
      tenantId: null,
      uid: null,
      isPreviewMode: false,
    };
    this.emitSyncState();
  }

  public subscribeCollection<T = Record<string, any>>(
    collectionName: string,
    callback: (items: T[]) => void,
    options?: DataHubQueryOptions<T>,
    scope: "tenant" | "platform" = "tenant"
  ): () => void {
    // Sync current Firebase auth UID lazily if auth initialized before setAuthUser ran
    if (!this.context.uid && auth?.currentUser?.uid) {
      this.context = { ...this.context, uid: auth.currentUser.uid };
    }

    const normalizedLimit = Math.min(MAX_LIMIT, Math.max(1, options?.limit ?? DEFAULT_LIMIT));
    const sliceKey = buildCanonicalSliceKey(this.context, scope, collectionName, {
      propertyId: options?.propertyId,
      onlyMine: options?.onlyMine,
      entityKind: options?.entityKind,
      transactionType: options?.transactionType,
      excludeDeleted: options?.excludeDeleted,
      limit: normalizedLimit,
    });

    let slice = this.slices.get(sliceKey);
    if (!slice) {
      slice = {
        key: sliceKey,
        scope,
        collectionName,
        propertyId: options?.propertyId,
        onlyMine: options?.onlyMine,
        entityKind: options?.entityKind,
        transactionType: options?.transactionType,
        excludeDeleted: options?.excludeDeleted,
        limit: normalizedLimit,
        epoch: this.contextEpoch,
        subscribers: new Map(),
        items: [],
        hasInitialData: false,
        fromCache: false,
        source: "pending",
        lastUpdatedAt: null,
        lastError: null,
        tailCursor: null,
        hasMore: false,
        isSlimProjection: resolveEffectiveReadCollection(scope, collectionName).isSlimProjection,
        unsubscribeTransport: null,
        teardownTimer: null,
      };
      this.slices.set(sliceKey, slice);
    } else if (slice.teardownTimer) {
      clearTimeout(slice.teardownTimer);
      slice.teardownTimer = null;
    }

    const subId = this.nextSubscriberId++;
    const subEntry: SubscriberEntry<T> = {
      id: subId,
      callback,
      transform: options?.transform,
      onPageMeta: options?.onPageMeta,
    };
    slice.subscribers.set(subId, subEntry);

    // Warm delivery from shared slice cache immediately (0 extra Firestore reads)
    if (slice.hasInitialData) {
      this.deliverToSubscriber(subEntry, slice.items, {
        tailCursor: slice.tailCursor,
        hasMore: slice.hasMore,
        fromCache: slice.fromCache,
        isSlimProjection: slice.isSlimProjection,
      });
    }

    if (!slice.unsubscribeTransport && this.context.uid) {
      this.attachSliceTransport(slice);
    }

    this.emitSyncState();

    return () => {
      // Subscriber may have been moved to a new key during a context switch
      for (const activeSlice of this.slices.values()) {
        if (activeSlice.subscribers.delete(subId)) {
          if (activeSlice.subscribers.size === 0) {
            this.scheduleSliceTeardown(activeSlice);
          }
          break;
        }
      }
      this.emitSyncState();
    };
  }

  public subscribePlatformSharedLeads<T = Record<string, any>>(
    callback: (items: T[]) => void,
    options?: Omit<DataHubQueryOptions<T>, "propertyId" | "onlyMine">
  ): () => void {
    return this.subscribeCollection<T>("platform_shared_leads", callback, options, "platform");
  }

  public notifyMutation(
    collectionName: string,
    docId?: string,
    options?: {
      updatedDoc?: Record<string, any> | null;
      deleted?: boolean;
      extraIds?: Array<string | undefined | null>;
    }
  ): void {
    const idCandidates = Array.from(
      new Set(
        [docId, ...(options?.extraIds || [])]
          .map((v) => String(v || "").trim())
          .filter(Boolean)
      )
    );

    if (idCandidates.length > 0) {
      let cacheRemoved = false;
      for (const candidate of idCandidates) {
        if (this.detailCache.delete(this.buildDetailKey(collectionName, candidate))) {
          cacheRemoved = true;
        }
      }
      // Also erase any alias-keyed detailCache entry in the same collection that points to this exact entity
      const candidateSet = new Set(idCandidates);
      for (const [key, entry] of this.detailCache.entries()) {
        if (entry.collectionName !== collectionName) continue;
        const val = entry.value as Record<string, any> | null | undefined;
        if (
          val &&
          typeof val === "object" &&
          (candidateSet.has(String(val.id || "").trim()) ||
            candidateSet.has(String(val.propertyId || "").trim()) ||
            candidateSet.has(String(val.sourcePropertyId || "").trim()) ||
            candidateSet.has(String(val.contactId || "").trim()) ||
            candidateSet.has(String(val.staffId || "").trim()) ||
            candidateSet.has(String(val.personalId || "").trim()) ||
            candidateSet.has(String(val.activityId || "").trim()) ||
            candidateSet.has(String(val.documentId || "").trim()))
        ) {
          this.detailCache.delete(key);
          cacheRemoved = true;
        }
      }
      if (cacheRemoved) {
        this.emitSyncState();
      }
    } else {
      this.invalidateCollection(collectionName);
    }

    const { targetCollection } = resolveEffectiveReadCollection("tenant", collectionName);
    if (
      collectionName === "leads" ||
      collectionName === LEAD_SUMMARY_COLLECTION ||
      targetCollection === LEAD_SUMMARY_COLLECTION ||
      collectionName === "contacts" ||
      collectionName === "generated_contracts" ||
      collectionName === "contract_templates"
    ) {
      if (
        collectionName !== "contacts" &&
        collectionName !== "generated_contracts" &&
        collectionName !== "contract_templates"
      ) {
        this.searchCache.clear();
      }
      this.sectionCountsCache = null;
      this.detailedCountsCache.clear();
      this.rawCountsSnapshotCache = null;
      this.emitCountsInvalidated();
    }
    const candidateSet = new Set(idCandidates);

    for (const slice of this.slices.values()) {
      const matchesCollection =
        slice.collectionName === collectionName || slice.collectionName === targetCollection;
      if (!matchesCollection || slice.subscribers.size === 0) continue;

      if (options?.deleted && candidateSet.size > 0 && slice.hasInitialData) {
        const nextItems = slice.items.filter((item: any) => {
          const itemId = String(item?.id || "").trim();
          const itemPropId = String(item?.propertyId || "").trim();
          return !candidateSet.has(itemId) && (!itemPropId || !candidateSet.has(itemPropId));
        });
        if (nextItems.length !== slice.items.length) {
          slice.items = nextItems;
          slice.lastUpdatedAt = Date.now();
          for (const sub of slice.subscribers.values()) {
            this.deliverToSubscriber(sub, slice.items);
          }
        }
      } else if (options?.updatedDoc && slice.hasInitialData) {
        const updated = options.updatedDoc;
        const updatedId = String(updated.id || docId || "").trim();
        const matchesPropertyFilter =
          !slice.propertyId ||
          String(updated.propertyId || "").trim() === slice.propertyId;

        let matchesSectionFilter = true;
        if (slice.entityKind || slice.transactionType || slice.excludeDeleted) {
          const projected = projectLeadToSummary(updated, {
            tenantId: this.context.tenantId || undefined,
          });
          if (slice.entityKind && projected.entityKind !== slice.entityKind) {
            matchesSectionFilter = false;
          }
          if (slice.transactionType && projected.transactionType !== slice.transactionType) {
            matchesSectionFilter = false;
          }
          if (slice.excludeDeleted && (projected.status === "Sterse" || Boolean(projected.deletedAt))) {
            matchesSectionFilter = false;
          }
        }

        if (updatedId && matchesPropertyFilter && matchesSectionFilter) {
          let replaced = false;
          const nextItems = slice.items.map((item: any) => {
            const itemId = String(item?.id || "").trim();
            if (itemId === updatedId || candidateSet.has(itemId)) {
              replaced = true;
              return { ...item, ...updated };
            }
            return item;
          });
          if (!replaced) {
            nextItems.unshift(updated);
          }
          slice.items = defaultSortItems(nextItems as any[], slice.collectionName);
          slice.lastUpdatedAt = Date.now();
          for (const sub of slice.subscribers.values()) {
            this.deliverToSubscriber(sub, slice.items);
          }
        } else if (updatedId && (!matchesPropertyFilter || !matchesSectionFilter)) {
          const nextItems = slice.items.filter((item: any) => {
            const itemId = String(item?.id || "").trim();
            return itemId !== updatedId && !candidateSet.has(itemId);
          });
          if (nextItems.length !== slice.items.length) {
            slice.items = nextItems;
            slice.lastUpdatedAt = Date.now();
            for (const sub of slice.subscribers.values()) {
              this.deliverToSubscriber(sub, slice.items);
            }
          }
        }
      }

      // Re-pull any API-backed slices for this collection (Firestore onSnapshot updates automatically)
      if (slice.source === "api") {
        this.teardownSliceTransport(slice);
        this.attachSliceTransport(slice);
      }
    }
  }

  public async getDocumentById<T = Record<string, any>>(
    collectionName: string,
    id: string,
    fetcher: () => Promise<T | null>
  ): Promise<T | null> {
    if (!id) return null;
    const epochAtStart = this.contextEpoch;
    const cacheKey = this.buildDetailKey(collectionName, id);

    const cached = this.detailCache.get(cacheKey);
    if (cached && cached.epoch === epochAtStart) {
      // Promote LRU entry to most-recently-used position
      this.detailCache.delete(cacheKey);
      this.detailCache.set(cacheKey, cached);
      return cached.value as T;
    }

    const result = await fetcher();
    // Epoch fencing: discard stale async responses if context changed while in-flight
    if (this.contextEpoch !== epochAtStart) {
      return null;
    }

    if (result !== null && result !== undefined) {
      this.setDetailCache(cacheKey, {
        value: result,
        cachedAt: Date.now(),
        epoch: epochAtStart,
        collectionName,
      });
    }
    return result;
  }

  public invalidateDocument(collectionName: string, id: string): void {
    const cacheKey = this.buildDetailKey(collectionName, id);
    if (this.detailCache.delete(cacheKey)) {
      this.emitSyncState();
    }
  }

  public invalidateCollection(collectionName: string): void {
    let removed = false;
    for (const [key, entry] of this.detailCache.entries()) {
      if (entry.collectionName === collectionName) {
        this.detailCache.delete(key);
        removed = true;
      }
    }
    if (removed) {
      this.emitSyncState();
    }
  }

  /**
   * On-demand, bounded, indexed search across `/tenants/{tenantId}/leads_summary`.
   * - Never attaches a live listener; executes a one-time `getDocs` capped at `limit` (default 20).
   * - Uses Firestore's built-in single-field indexes (`searchTokens` array-contains + optional
   *   `propertyId` / `ownerPhone` range prefix) so zero composite indexes are required.
   * - Deduplicates concurrent callers (e.g. Header dropdown + Home grid) and caches results for 30s.
   */
  public async searchTenantLeads<T = Record<string, any>>(
    rawQuery: string,
    options?: {
      limit?: number;
      apiSearchFallback?: (queryText: string, limit: number) => Promise<T[]>;
    }
  ): Promise<T[]> {
    const trimmed = String(rawQuery || "").trim();
    if (trimmed.length < 2 || !this.context.uid) {
      return [];
    }

    const parsed = extractQuerySearchTokens(trimmed);
    if (!parsed.normalizedQuery) {
      return [];
    }

    const safeLimit = Math.min(40, Math.max(1, options?.limit ?? 20));
    const epochAtStart = this.contextEpoch;
    const tenantId = this.context.tenantId;
    const modePart = this.context.isPreviewMode ? "preview" : "live";
    const cacheKey = `${tenantId || "none"}::${modePart}::${parsed.normalizedQuery}::${safeLimit}`;

    // 1. Return warm 30s cache hit (0 Firestore reads)
    const SEARCH_CACHE_TTL_MS = 30_000;
    const cached = this.searchCache.get(cacheKey);
    if (cached && cached.epoch === epochAtStart && Date.now() - cached.cachedAt < SEARCH_CACHE_TTL_MS) {
      return cached.items as T[];
    }

    // 2. Coalesce simultaneous calls from Header + Home for the exact same query
    const existingInFlight = this.inFlightSearches.get(cacheKey);
    if (existingInFlight) {
      return existingInFlight as Promise<T[]>;
    }

    const hydrate = (rec: any) => (this.hydrateRecord ? this.hydrateRecord(rec) : rec);

    const runSearch = async (): Promise<T[]> => {
      const canUseDirectFirestore =
        Boolean(tenantId) &&
        !this.context.isPreviewMode &&
        !unavailableSummaryCollections.has(`${tenantId}::${LEAD_SUMMARY_COLLECTION}`);

      if (canUseDirectFirestore && tenantId) {
        try {
          const summaryColRef = collection(db, "tenants", tenantId, LEAD_SUMMARY_COLLECTION);
          const queriesToRun: Array<ReturnType<typeof query>> = [];

          if (parsed.bestToken) {
            queriesToRun.push(
              query(
                summaryColRef,
                where("searchTokens", "array-contains", parsed.bestToken),
                firestoreLimit(safeLimit)
              )
            );
          }

          if (parsed.idPrefix) {
            queriesToRun.push(
              query(
                summaryColRef,
                where("propertyId", ">=", parsed.idPrefix),
                where("propertyId", "<=", `${parsed.idPrefix}\uf8ff`),
                firestoreLimit(Math.min(10, safeLimit))
              )
            );
          }

          if (parsed.phoneDigits) {
            queriesToRun.push(
              query(
                summaryColRef,
                where("ownerPhone", ">=", parsed.phoneDigits),
                where("ownerPhone", "<=", `${parsed.phoneDigits}\uf8ff`),
                firestoreLimit(Math.min(10, safeLimit))
              )
            );
          }

          if (queriesToRun.length > 0) {
            const settled = await Promise.allSettled(queriesToRun.map((q) => getDocs(q)));
            const byId = new Map<string, any>();
            let totalReads = 0;

            for (const outcome of settled) {
              if (outcome.status !== "fulfilled") continue;
              const snap = outcome.value;
              if (!snap.metadata?.fromCache) {
                totalReads += Math.max(1, snap.size);
              }
              for (const docSnap of snap.docs) {
                if (byId.has(docSnap.id)) continue;
                const raw = { id: docSnap.id, ...(docSnap.data() as Record<string, any>) };
                const adapted = hydrate(summaryToLeadRecord(raw as any));
                byId.set(docSnap.id, adapted);
              }
            }

            if (totalReads > 0) {
              recordClientFirestoreOps({ reads: totalReads });
            }

            const matched = Array.from(byId.values())
              .filter((rec) => matchesLeadSearchQuery(rec, trimmed))
              .slice(0, safeLimit) as T[];

            if (matched.length > 0 || !options?.apiSearchFallback) {
              return matched;
            }
          }
        } catch (err) {
          console.warn("[ClientDataHub] Direct indexed lead search failed, trying fallback:", err);
        }
      }

      if (options?.apiSearchFallback) {
        try {
          const fallbackItems = await options.apiSearchFallback(trimmed, safeLimit);
          return fallbackItems
            .filter((rec) => matchesLeadSearchQuery(rec as any, trimmed))
            .slice(0, safeLimit);
        } catch (err) {
          console.warn("[ClientDataHub] API lead search fallback failed:", err);
        }
      }

      return [];
    };

    const promise = runSearch()
      .then((items) => {
        if (this.contextEpoch === epochAtStart) {
          if (this.searchCache.size >= 40) {
            const oldestKey = this.searchCache.keys().next().value;
            if (oldestKey !== undefined) this.searchCache.delete(oldestKey);
          }
          this.searchCache.set(cacheKey, {
            items,
            cachedAt: Date.now(),
            epoch: epochAtStart,
          });
        }
        return items;
      })
      .finally(() => {
        this.inFlightSearches.delete(cacheKey);
      });

    this.inFlightSearches.set(cacheKey, promise);
    return promise;
  }

  public subscribeCountsInvalidation(listener: () => void): () => void {
    this.countsInvalidationListeners.add(listener);
    return () => {
      this.countsInvalidationListeners.delete(listener);
    };
  }

  private emitCountsInvalidated(): void {
    for (const listener of this.countsInvalidationListeners) {
      try {
        listener();
      } catch {
        // ignore listener errors
      }
    }
  }

  /**
   * Lightweight server-side count aggregation (`getCountFromServer`) for the 6 CRM sections
   * plus Contacts so Sidebar and page header totals remain accurate while each section only
   * downloads its bounded 9-item page.
   */
  public async fetchWorkspaceSectionCounts(options?: {
    force?: boolean;
    tenantId?: string | null;
  }): Promise<WorkspaceSectionCountsSnapshot | null> {
    if (!this.context.uid && auth?.currentUser?.uid) {
      this.context = { ...this.context, uid: auth.currentUser.uid };
    }
    const tenantId = options?.tenantId || this.context.tenantId;
    if (!this.context.uid || !tenantId || this.context.isPreviewMode) {
      return null;
    }

    const epochAtStart = this.contextEpoch;
    const cacheKey = `${tenantId}:${epochAtStart}`;
    const COUNTS_CACHE_TTL_MS = 30_000;

    if (
      !options?.force &&
      this.sectionCountsCache &&
      this.sectionCountsCache.key === cacheKey &&
      Date.now() - this.sectionCountsCache.cachedAt < COUNTS_CACHE_TTL_MS
    ) {
      return this.sectionCountsCache.counts;
    }

    if (this.inFlightSectionCounts) {
      return this.inFlightSectionCounts;
    }

    const run = async (): Promise<WorkspaceSectionCountsSnapshot | null> => {
      try {
        const summaryRef = collection(db, "tenants", tenantId, LEAD_SUMMARY_COLLECTION);
        const contactsRef = collection(db, "tenants", tenantId, "contacts");

        const [
          inchirieriLeadsSnap,
          inchirieriCereriSnap,
          inchirieriProprietatiSnap,
          vanzariLeadsSnap,
          vanzariCereriSnap,
          vanzariProprietatiSnap,
          contactsSnap,
        ] = await Promise.all([
          getCountFromServer(
            query(
              summaryRef,
              where("entityKind", "==", "lead"),
              where("transactionType", "==", "Închiriere"),
              where("deletedAt", "==", null)
            )
          ),
          getCountFromServer(
            query(
              summaryRef,
              where("entityKind", "==", "cerere"),
              where("transactionType", "==", "Închiriere"),
              where("deletedAt", "==", null)
            )
          ),
          getCountFromServer(
            query(
              summaryRef,
              where("entityKind", "==", "property"),
              where("transactionType", "==", "Închiriere"),
              where("deletedAt", "==", null)
            )
          ),
          getCountFromServer(
            query(
              summaryRef,
              where("entityKind", "==", "lead"),
              where("transactionType", "==", "Vânzare"),
              where("deletedAt", "==", null)
            )
          ),
          getCountFromServer(
            query(
              summaryRef,
              where("entityKind", "==", "cerere"),
              where("transactionType", "==", "Vânzare"),
              where("deletedAt", "==", null)
            )
          ),
          getCountFromServer(
            query(
              summaryRef,
              where("entityKind", "==", "property"),
              where("transactionType", "==", "Vânzare"),
              where("deletedAt", "==", null)
            )
          ),
          getCountFromServer(query(contactsRef)),
        ]);

        recordClientFirestoreOps({ reads: 7 });

        if (this.contextEpoch !== epochAtStart) {
          return null;
        }

        const counts: WorkspaceSectionCountsSnapshot = {
          inchirieriLeads: inchirieriLeadsSnap.data().count,
          inchirieriCereri: inchirieriCereriSnap.data().count,
          inchirieriProprietati: inchirieriProprietatiSnap.data().count,
          vanzariLeads: vanzariLeadsSnap.data().count,
          vanzariCereri: vanzariCereriSnap.data().count,
          vanzariProprietati: vanzariProprietatiSnap.data().count,
          contacts: contactsSnap.data().count,
        };

        this.sectionCountsCache = {
          key: cacheKey,
          epoch: epochAtStart,
          cachedAt: Date.now(),
          counts,
        };

        return counts;
      } catch (err) {
        console.warn("[ClientDataHub] Section count aggregation skipped:", (err as any)?.code || err);
        return null;
      } finally {
        this.inFlightSectionCounts = null;
      }
    };

    this.inFlightSectionCounts = run();
    return this.inFlightSectionCounts;
  }

  private async loadDirectWorkspaceCountsSnapshot(
    tenantId: string,
    epochAtStart: number,
    force: boolean
  ): Promise<WorkspaceCountsRawSnapshot | null> {
    const rawCacheKey = `${tenantId}:${epochAtStart}`;
    const RAW_SNAPSHOT_TTL_MS = 60_000;

    if (
      !force &&
      this.rawCountsSnapshotCache &&
      this.rawCountsSnapshotCache.key === rawCacheKey &&
      Date.now() - this.rawCountsSnapshotCache.cachedAt < RAW_SNAPSHOT_TTL_MS
    ) {
      return this.rawCountsSnapshotCache.snapshot;
    }

    if (this.inFlightRawCountsSnapshot && !force) {
      return this.inFlightRawCountsSnapshot;
    }

    const run = async (): Promise<WorkspaceCountsRawSnapshot | null> => {
      try {
        const readDocs = async (colName: string, maxDocs: number): Promise<Record<string, any>[]> => {
          const snap = await getDocs(
            query(collection(db, "tenants", tenantId, colName), firestoreLimit(maxDocs))
          );
          if (!snap.metadata?.fromCache) {
            recordClientFirestoreOps({ reads: Math.max(1, snap.size) });
          }
          return snap.docs.map((d) => ({
            ...(d.data() as Record<string, any>),
            id: d.id,
          }));
        };

        // Primary leads_summary read MUST succeed (never swallowed into fake zeros);
        // secondary collections degrade gracefully if unavailable.
        const [summariesRaw, contactsRaw, generatedContractsRaw, templatesRaw] = await Promise.all([
          readDocs(LEAD_SUMMARY_COLLECTION, 1500),
          readDocs("contacts", 1500).catch(() => []),
          readDocs("generated_contracts", 1000).catch(() => []),
          readDocs("contract_templates", 500).catch(() => []),
        ]);

        if (this.contextEpoch !== epochAtStart) {
          return null;
        }

        let leadsSource = summariesRaw;
        if (leadsSource.length === 0) {
          const canonicalLeads = await readDocs("leads", 500);
          if (this.contextEpoch !== epochAtStart) {
            return null;
          }
          if (canonicalLeads.length > 0) {
            leadsSource = canonicalLeads;
          }
        }

        const snapshot = buildWorkspaceCountsRawSnapshot({
          leads: leadsSource,
          contacts: contactsRaw,
          generatedContracts: generatedContractsRaw,
          contractTemplates: templatesRaw,
        });

        this.rawCountsSnapshotCache = {
          key: rawCacheKey,
          epoch: epochAtStart,
          cachedAt: Date.now(),
          snapshot,
        };

        return snapshot;
      } catch (err) {
        console.warn("[ClientDataHub] Direct Firestore detailed counts read failed:", err);
        return null;
      } finally {
        if (this.inFlightRawCountsSnapshot === pending) {
          this.inFlightRawCountsSnapshot = null;
        }
      }
    };

    const pending = run();
    this.inFlightRawCountsSnapshot = pending;
    return pending;
  }

  /**
   * Fetches true aggregated total counts per section and per status/category tab across ALL pages.
   * Uses the Cloud Firestore Web SDK directly for authenticated members (with 60s RAM snapshot cache
   * so agent filter changes compute in <1ms with 0 extra reads) and falls back to `GET /api/crm/counts`
   * for Super Admin Preview Mode or when direct client reads are unavailable.
   */
  public async fetchWorkspaceDetailedCounts(options?: {
    force?: boolean;
    agentTokens?: string[];
    tenantId?: string | null;
  }): Promise<WorkspaceDetailedCountsSnapshot | null> {
    if (!this.context.uid && auth?.currentUser?.uid) {
      this.context = { ...this.context, uid: auth.currentUser.uid };
    }
    const tenantId = options?.tenantId || this.context.tenantId;
    if (!this.context.uid || !tenantId) {
      return null;
    }

    const epochAtStart = this.contextEpoch;
    const normalizedAgents = Array.from(
      new Set((options?.agentTokens || []).map((t) => String(t || "").trim()).filter(Boolean))
    ).sort();
    const cacheKey = `${tenantId}:${epochAtStart}:${normalizedAgents.join("|")}`;
    const COUNTS_CACHE_TTL_MS = 30_000;

    if (!options?.force) {
      const cached = this.detailedCountsCache.get(cacheKey);
      if (cached && Date.now() - cached.cachedAt < COUNTS_CACHE_TTL_MS) {
        return cached.counts;
      }
    }

    const existingInFlight = this.inFlightDetailedCounts.get(cacheKey);
    if (existingInFlight && !options?.force) {
      return existingInFlight;
    }

    const fetchViaApi = async (): Promise<WorkspaceDetailedCountsSnapshot | null> => {
      const headers = await getApiAuthHeaders();
      const params = new URLSearchParams();
      if (options?.force) params.set("force", "1");
      if (normalizedAgents.length > 0) params.set("agents", normalizedAgents.join(","));
      const qs = params.toString();
      const res = await fetch(`/api/crm/counts${qs ? `?${qs}` : ""}`, { headers });
      if (!res.ok) return null;
      const json = await res.json();
      const data = (json?.data ?? json) as WorkspaceDetailedCountsSnapshot | null;
      if (!data || typeof data !== "object" || this.contextEpoch !== epochAtStart) {
        return null;
      }
      return data;
    };

    const run = async (): Promise<WorkspaceDetailedCountsSnapshot | null> => {
      try {
        let data: WorkspaceDetailedCountsSnapshot | null = null;

        if (!this.context.isPreviewMode) {
          const rawSnapshot = await this.loadDirectWorkspaceCountsSnapshot(
            tenantId,
            epochAtStart,
            Boolean(options?.force)
          );
          if (rawSnapshot && this.contextEpoch === epochAtStart) {
            data = aggregateWorkspaceDetailedCounts(rawSnapshot, {
              agentTokens: normalizedAgents,
            });
          }
        }

        if (!data && this.contextEpoch === epochAtStart) {
          data = await fetchViaApi();
        }

        if (!data || this.contextEpoch !== epochAtStart) {
          return null;
        }

        this.detailedCountsCache.set(cacheKey, {
          epoch: epochAtStart,
          cachedAt: Date.now(),
          counts: data,
        });
        return data;
      } catch (err) {
        console.warn("[ClientDataHub] Detailed counts fetch skipped:", err);
        return null;
      } finally {
        if (this.inFlightDetailedCounts.get(cacheKey) === pendingPromise) {
          this.inFlightDetailedCounts.delete(cacheKey);
        }
      }
    };

    const pendingPromise = run();
    this.inFlightDetailedCounts.set(cacheKey, pendingPromise);
    return pendingPromise;
  }

  public async fetchCollectionPage<T = Record<string, any>>(
    collectionName: string,
    options?: DataHubPageOptions,
    scope: "tenant" | "platform" = "tenant"
  ): Promise<DataHubPageResult<T>> {
    if (!this.context.uid && auth?.currentUser?.uid) {
      this.context = { ...this.context, uid: auth.currentUser.uid };
    }
    const epochAtStart = this.contextEpoch;
    const { targetCollection } = resolveEffectiveReadCollection(scope, collectionName);
    const page = await this.transport.fetchPage<T>({
      scope,
      tenantId: this.context.tenantId,
      uid: this.context.uid,
      isPreviewMode: this.context.isPreviewMode,
      collectionName: targetCollection,
      pageSize: options?.pageSize ?? 50,
      cursor: options?.cursor,
      propertyId: options?.propertyId,
      onlyMine: options?.onlyMine,
      entityKind: options?.entityKind,
      transactionType: options?.transactionType,
      excludeDeleted: options?.excludeDeleted,
      orderByField: options?.orderByField,
      orderDirection: options?.orderDirection,
    });
    if (this.contextEpoch !== epochAtStart) {
      return { items: [], nextCursor: null, hasMore: false, fromCache: false };
    }
    return page;
  }

  public retryFailedSlices(): void {
    this.lastError = null;
    for (const slice of this.slices.values()) {
      if (slice.lastError && slice.subscribers.size > 0 && this.context.uid) {
        slice.lastError = null;
        this.teardownSliceTransport(slice);
        this.attachSliceTransport(slice);
      }
    }
    this.emitSyncState();
  }

  public subscribeSyncState(listener: (snapshot: DataHubSyncSnapshot) => void): () => void {
    this.syncListeners.add(listener);
    listener(this.getSyncSnapshot());
    return () => {
      this.syncListeners.delete(listener);
    };
  }

  public getSyncSnapshot(): DataHubSyncSnapshot {
    let totalSubscribers = 0;
    let activeSlices = 0;
    let anyFromCache = false;
    let anySyncing = false;
    let firstError: string | null = this.lastError;

    for (const slice of this.slices.values()) {
      if (slice.subscribers.size > 0) {
        activeSlices += 1;
        totalSubscribers += slice.subscribers.size;
        if (slice.fromCache) anyFromCache = true;
        if (!slice.hasInitialData && !slice.lastError && this.context.uid) anySyncing = true;
        if (!firstError && slice.lastError) firstError = slice.lastError;
      }
    }

    return {
      isOnline: this.isOnline,
      isSyncing: anySyncing,
      fromCache: anyFromCache,
      cacheMode: this.cacheMode,
      activeSlices,
      totalSubscribers,
      deduplicatedSubscribers: Math.max(0, totalSubscribers - activeSlices),
      detailCacheSize: this.detailCache.size,
      contextEpoch: this.contextEpoch,
      lastSyncedAt: this.lastSyncedAt,
      lastError: firstError,
    };
  }

  public getDiagnostics(): DataHubDiagnostics {
    const sync = this.getSyncSnapshot();
    const slices: DataHubSliceDiagnostic[] = [];
    for (const slice of this.slices.values()) {
      slices.push({
        key: slice.key,
        scope: slice.scope,
        collectionName: slice.collectionName,
        refCount: slice.subscribers.size,
        itemCount: slice.items.length,
        source: slice.source,
        fromCache: slice.fromCache,
        hasError: Boolean(slice.lastError),
        lastUpdatedAt: slice.lastUpdatedAt,
      });
    }
    return {
      ...sync,
      enabled: isClientDataHubEnabled(),
      slimSummaryReadsEnabled: isSlimSummaryReadsEnabled(),
      context: this.getContext(),
      slices,
    };
  }

  private buildDetailKey(collectionName: string, id: string): string {
    const modePart = this.context.isPreviewMode ? "preview" : "live";
    return `${this.context.tenantId || "none"}::${this.context.uid || "anon"}::${modePart}::${collectionName}::${id}`;
  }

  private setDetailCache(key: string, entry: DetailCacheEntry): void {
    if (this.detailCache.has(key)) {
      this.detailCache.delete(key);
    }
    this.detailCache.set(key, entry);
    while (this.detailCache.size > this.maxDetailCacheEntries) {
      const oldestKey = this.detailCache.keys().next().value;
      if (oldestKey === undefined) break;
      this.detailCache.delete(oldestKey);
    }
    this.emitSyncState();
  }

  private attachSliceTransport(slice: ActiveSlice, forceCanonicalFallback = false): void {
    if (slice.unsubscribeTransport || !this.context.uid) return;
    const attachedEpoch = this.contextEpoch;
    slice.epoch = attachedEpoch;

    const resolved = forceCanonicalFallback
      ? { targetCollection: slice.collectionName, isSlimProjection: false }
      : resolveEffectiveReadCollection(slice.scope, slice.collectionName);

    slice.unsubscribeTransport = this.transport.subscribeCollection(
      {
        scope: slice.scope,
        tenantId: this.context.tenantId,
        uid: this.context.uid,
        isPreviewMode: this.context.isPreviewMode,
        collectionName: resolved.targetCollection,
        propertyId: slice.propertyId,
        onlyMine: slice.onlyMine,
        entityKind: slice.entityKind,
        transactionType: slice.transactionType,
        excludeDeleted: slice.excludeDeleted,
        limit: slice.limit,
      },
      {
        onData: (items, meta) => {
          // Fence against stale callbacks from a prior tenant/user epoch
          if (this.contextEpoch !== attachedEpoch) return;
          if (this.slices.get(slice.key) !== slice) return;

          const isActuallySlim = resolved.isSlimProjection && !meta.usedCanonicalFallback;
          const adaptedItems = isActuallySlim
            ? items.map((item) => summaryToLeadRecord(item as any))
            : items;

          slice.items = adaptedItems;
          slice.hasInitialData = true;
          slice.fromCache = meta.fromCache;
          slice.source = meta.source;
          slice.tailCursor = meta.tailCursor ?? null;
          slice.hasMore = Boolean(meta.hasMore);
          slice.isSlimProjection = isActuallySlim;
          slice.lastError = null;
          slice.lastUpdatedAt = Date.now();
          this.lastSyncedAt = slice.lastUpdatedAt;

          const pageMeta: DataHubSlicePageMeta = {
            tailCursor: slice.tailCursor,
            hasMore: slice.hasMore,
            fromCache: slice.fromCache,
            isSlimProjection: slice.isSlimProjection,
          };
          for (const sub of slice.subscribers.values()) {
            this.deliverToSubscriber(sub, adaptedItems, pageMeta);
          }
          this.emitSyncState();
        },
        onError: (err) => {
          if (this.contextEpoch !== attachedEpoch) return;
          if (this.slices.get(slice.key) !== slice) return;

          // Safe Phase 2 fallback: if slim summary stream fails (e.g. missing index/rules),
          // transparently detach and re-attach to the canonical collection once.
          if (resolved.isSlimProjection && !forceCanonicalFallback) {
            this.teardownSliceTransport(slice);
            this.attachSliceTransport(slice, true);
            return;
          }

          slice.lastError = err.message || "Eroare de sincronizare date.";
          this.emitSyncState();
        },
      }
    );
  }

  private scheduleSliceTeardown(slice: ActiveSlice): void {
    if (slice.teardownTimer) {
      clearTimeout(slice.teardownTimer);
      slice.teardownTimer = null;
    }

    const finalize = () => {
      slice.teardownTimer = null;
      if (slice.subscribers.size === 0) {
        this.teardownSliceTransport(slice);
        if (this.slices.get(slice.key) === slice) {
          this.slices.delete(slice.key);
        }
        this.emitSyncState();
      }
    };

    if (this.teardownGraceMs <= 0) {
      finalize();
    } else {
      slice.teardownTimer = setTimeout(finalize, this.teardownGraceMs);
    }
  }

  private teardownSliceTransport(slice: ActiveSlice): void {
    if (slice.teardownTimer) {
      clearTimeout(slice.teardownTimer);
      slice.teardownTimer = null;
    }
    if (slice.unsubscribeTransport) {
      try {
        slice.unsubscribeTransport();
      } catch {
        // ignore unsubscribe errors
      }
      slice.unsubscribeTransport = null;
    }
  }

  private deliverToSubscriber<T>(
    sub: SubscriberEntry<T>,
    items: T[],
    pageMeta?: DataHubSlicePageMeta
  ): void {
    try {
      const payload = sub.transform ? sub.transform(items) : items;
      sub.callback(payload);
      if (sub.onPageMeta && pageMeta) {
        sub.onPageMeta(pageMeta);
      }
    } catch (err) {
      console.warn("[ClientDataHub] Subscriber callback error:", err);
    }
  }

  private emitSyncState(): void {
    const snap = this.getSyncSnapshot();
    for (const listener of this.syncListeners) {
      try {
        listener(snap);
      } catch {
        // ignore listener errors
      }
    }
  }
}

export const clientDataHub = new ClientDataHub();

// Expose read-only diagnostics handle on window in browser for verification & monitoring
if (typeof window !== "undefined") {
  (window as any).__BROKR_DATA_HUB__ = {
    getDiagnostics: () => clientDataHub.getDiagnostics(),
    getSyncSnapshot: () => clientDataHub.getSyncSnapshot(),
  };
}
