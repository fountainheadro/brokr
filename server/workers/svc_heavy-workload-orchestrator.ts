import { AsyncLocalStorage } from "node:async_hooks";
import { AppError, QuotaExceededError } from "../../src/core/errors/app_error";
import { logger } from "../../src/core/logger/logger";
import { QuotaService } from "../../src/core/subscription/svc_quota";
import type {
  QuotaResourceType,
  ResolvedWorkloadLimits,
} from "../../src/core/subscription/typ_subscription";

export type WorkloadPool = "scrape" | "media" | "ai" | "pdf";

export const ALL_WORKLOAD_POOLS: readonly WorkloadPool[] = [
  "scrape",
  "media",
  "ai",
  "pdf",
] as const;

export const WORKLOAD_POOL_LABELS: Record<WorkloadPool, string> = {
  scrape: "Scraping & Puppeteer",
  media: "Procesare Imagini (Sharp/Jimp)",
  ai: "Extracție & Text AI (Gemini)",
  pdf: "Generare PDF & DOCX",
};

export interface WorkloadPoolSnapshot {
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

export interface TenantPoolBreakdown {
  active: number;
  queued: number;
  completed: number;
  failed: number;
  timedOut: number;
  rejected: number;
  circuitOpen: boolean;
  circuitRetryAfterSec: number;
}

export interface TenantWorkloadSnapshot {
  tenantId: string;
  limits: ResolvedWorkloadLimits;
  activeTotal: number;
  queuedTotal: number;
  completedTotal: number;
  failedTotal: number;
  timedOutTotal: number;
  rejectedTotal: number;
  p95DurationMs: number;
  openCircuits: WorkloadPool[];
  byPool: Record<WorkloadPool, TenantPoolBreakdown>;
}

export interface WorkloadFailureEntry {
  id: string;
  pool: WorkloadPool;
  tenantId: string;
  operation: string;
  reason: string;
  kind: "error" | "timeout" | "circuit_open" | "queue_timeout" | "quota_exceeded";
  durationMs: number;
  occurredAt: string;
}

export interface RunIsolatedJobParams {
  pool: WorkloadPool;
  tenantId?: string | null;
  operation: string;
  /** Override timeout in ms; defaults to tenant plan's jobTimeoutSec * 1000 */
  timeoutMs?: number;
  /** Max time waiting in fair-share queue before returning 429/503 */
  queueTimeoutMs?: number;
  /** Whether to check & consume monthly pool quota (scrape_jobs / image_jobs / pdf_jobs). Defaults to true for non-platform tenants. */
  meterQuota?: boolean;
  /** Override per-tenant concurrency cap for this pool (used by unit tests / ScrapeWorkerService) */
  maxTenantPoolOverride?: number;
}

interface QueuedWaiter {
  tenantId: string;
  pool: WorkloadPool;
  operation: string;
  enqueuedAt: number;
  maxTenantPoolOverride?: number;
  resolve: () => void;
  reject: (err: Error) => void;
  timeoutHandle?: NodeJS.Timeout;
}

interface CircuitState {
  consecutiveFailures: number;
  lastFailureAt: number;
  openUntil: number;
}

interface PoolRuntimeState {
  activeGlobal: number;
  peakGlobal: number;
  activeByTenant: Map<string, number>;
  waitQueuesByTenant: Map<string, QueuedWaiter[]>;
  roundRobinOrder: string[];
  completed: number;
  failed: number;
  timedOut: number;
  rejected: number;
  durationsMs: number[];
}

interface TenantRuntimeMetrics {
  completedByPool: Record<WorkloadPool, number>;
  failedByPool: Record<WorkloadPool, number>;
  timedOutByPool: Record<WorkloadPool, number>;
  rejectedByPool: Record<WorkloadPool, number>;
  durationsMs: number[];
}

const MAX_LATENCY_SAMPLES = 200;
const MAX_FAILURE_LOG = 60;
const DEFAULT_CIRCUIT_THRESHOLD = 5;
const DEFAULT_CIRCUIT_WINDOW_MS = 120_000;
const DEFAULT_CIRCUIT_COOLDOWN_MS = 60_000;

function parseClampedEnvInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function computeP95(samples: number[]): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return Math.round(sorted[idx]);
}

function createEmptyPoolState(): PoolRuntimeState {
  return {
    activeGlobal: 0,
    peakGlobal: 0,
    activeByTenant: new Map(),
    waitQueuesByTenant: new Map(),
    roundRobinOrder: [],
    completed: 0,
    failed: 0,
    timedOut: 0,
    rejected: 0,
    durationsMs: [],
  };
}

function createEmptyTenantMetrics(): TenantRuntimeMetrics {
  return {
    completedByPool: { scrape: 0, media: 0, ai: 0, pdf: 0 },
    failedByPool: { scrape: 0, media: 0, ai: 0, pdf: 0 },
    timedOutByPool: { scrape: 0, media: 0, ai: 0, pdf: 0 },
    rejectedByPool: { scrape: 0, media: 0, ai: 0, pdf: 0 },
    durationsMs: [],
  };
}

function quotaResourceForPool(pool: WorkloadPool): QuotaResourceType | null {
  switch (pool) {
    case "scrape":
      return "scrape_jobs";
    case "media":
      return "image_jobs";
    case "pdf":
      return "pdf_jobs";
    case "ai":
      return null; // AI routes already enforce ai_requests + ai_tokens via requireQuota & reserveAiQuota
  }
}

/**
 * Multi-Pool, Per-Agency Isolated Heavy Workload Orchestrator.
 *
 * Prevents noisy-neighbor cascading failures across real-estate agencies by enforcing:
 * 1. Separate worker pools (`scrape`, `media`, `ai`, `pdf`) so RAM-heavy Puppeteer/Sharp
 *    spikes never starve fast PDF or Gemini tasks.
 * 2. Strict per-agency concurrency caps driven dynamically by each agency's subscription plan
 *    (`maxConcurrentJobs`, `maxConcurrentScrapes`).
 * 3. Fair-share round-robin scheduling across `tenantId` queues so one agency's 200-job burst
 *    never blocks another agency's single job.
 * 4. Per-agency, per-pool circuit breakers (5 consecutive runtime failures -> 60s isolation for
 *    ONLY that agency on that pool).
 * 5. Hard per-job timeouts driven by subscription plan (`jobTimeoutSec`).
 * 6. Monthly heavy-job quota metering (`scrape_jobs`, `image_jobs`, `pdf_jobs`) and live telemetry.
 */
export class HeavyWorkloadOrchestrator {
  private static pools: Record<WorkloadPool, PoolRuntimeState> = {
    scrape: createEmptyPoolState(),
    media: createEmptyPoolState(),
    ai: createEmptyPoolState(),
    pdf: createEmptyPoolState(),
  };

  private static tenantMetrics = new Map<string, TenantRuntimeMetrics>();
  private static circuits = new Map<string, CircuitState>();
  private static recentFailures: WorkloadFailureEntry[] = [];
  private static activeSlotContext = new AsyncLocalStorage<Set<string>>();

  private static globalLimitOverrides: Partial<Record<WorkloadPool, number>> = {};
  private static circuitConfigOverrides: {
    threshold?: number;
    cooldownMs?: number;
    windowMs?: number;
  } = {};

  public static getPoolMaxGlobal(pool: WorkloadPool): number {
    const override = this.globalLimitOverrides[pool];
    if (override !== undefined) return override;
    switch (pool) {
      case "scrape":
        return parseClampedEnvInt(
          process.env.WORKER_POOL_SCRAPE_MAX ?? process.env.SCRAPE_MAX_CONCURRENT_BROWSERS,
          3,
          1,
          12
        );
      case "media":
        return parseClampedEnvInt(process.env.WORKER_POOL_MEDIA_MAX, 4, 1, 16);
      case "ai":
        return parseClampedEnvInt(process.env.WORKER_POOL_AI_MAX, 8, 1, 24);
      case "pdf":
        return parseClampedEnvInt(process.env.WORKER_POOL_PDF_MAX, 4, 1, 16);
    }
  }

  public static setPoolGlobalLimitForTests(
    pool: WorkloadPool,
    maxGlobal: number | undefined
  ): void {
    if (maxGlobal === undefined) {
      delete this.globalLimitOverrides[pool];
    } else {
      this.globalLimitOverrides[pool] = Math.max(1, Math.round(maxGlobal));
    }
  }

  public static setCircuitConfigForTests(cfg: {
    threshold?: number;
    cooldownMs?: number;
    windowMs?: number;
  }): void {
    this.circuitConfigOverrides = { ...cfg };
  }

  public static resetForTests(): void {
    for (const pool of ALL_WORKLOAD_POOLS) {
      const state = this.pools[pool];
      for (const list of state.waitQueuesByTenant.values()) {
        for (const waiter of list) {
          if (waiter.timeoutHandle) clearTimeout(waiter.timeoutHandle);
        }
      }
      this.pools[pool] = createEmptyPoolState();
    }
    this.tenantMetrics.clear();
    this.circuits.clear();
    this.recentFailures = [];
    this.globalLimitOverrides = {};
    this.circuitConfigOverrides = {};
  }

  private static normalizeTenantId(raw?: string | null): string {
    const trimmed = String(raw || "").trim();
    return trimmed || "platform";
  }

  private static circuitKey(pool: WorkloadPool, tenantId: string): string {
    return `${pool}::${tenantId}`;
  }

  private static getOrCreateTenantMetrics(tenantId: string): TenantRuntimeMetrics {
    let m = this.tenantMetrics.get(tenantId);
    if (!m) {
      m = createEmptyTenantMetrics();
      this.tenantMetrics.set(tenantId, m);
    }
    return m;
  }

  private static recordDuration(pool: WorkloadPool, tenantId: string, durationMs: number): void {
    const safeMs = Math.max(0, Math.round(durationMs));
    const poolState = this.pools[pool];
    poolState.durationsMs.push(safeMs);
    if (poolState.durationsMs.length > MAX_LATENCY_SAMPLES) {
      poolState.durationsMs.shift();
    }

    const tm = this.getOrCreateTenantMetrics(tenantId);
    tm.durationsMs.push(safeMs);
    if (tm.durationsMs.length > MAX_LATENCY_SAMPLES) {
      tm.durationsMs.shift();
    }
  }

  private static recordFailure(entry: Omit<WorkloadFailureEntry, "id" | "occurredAt">): void {
    this.recentFailures.unshift({
      ...entry,
      id: `wf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      occurredAt: new Date().toISOString(),
    });
    if (this.recentFailures.length > MAX_FAILURE_LOG) {
      this.recentFailures.length = MAX_FAILURE_LOG;
    }
  }

  private static resolveTenantLimits(tenantId: string): ResolvedWorkloadLimits {
    if (tenantId === "platform") {
      return {
        maxConcurrentJobs: 12,
        maxConcurrentScrapes: 4,
        monthlyScrapes: -1,
        monthlyImageJobs: -1,
        monthlyPdfJobs: -1,
        jobTimeoutSec: 120,
      };
    }
    try {
      return QuotaService.getEffectiveWorkloadLimits(tenantId);
    } catch {
      return {
        maxConcurrentJobs: 2,
        maxConcurrentScrapes: 1,
        monthlyScrapes: 200,
        monthlyImageJobs: 600,
        monthlyPdfJobs: 150,
        jobTimeoutSec: 45,
      };
    }
  }

  private static getTenantActiveTotal(tenantId: string): number {
    let total = 0;
    for (const pool of ALL_WORKLOAD_POOLS) {
      total += this.pools[pool].activeByTenant.get(tenantId) || 0;
    }
    return total;
  }

  private static getTenantPoolCap(
    pool: WorkloadPool,
    tenantId: string,
    override?: number
  ): number {
    if (override !== undefined && override >= 1) return override;
    const limits = this.resolveTenantLimits(tenantId);
    if (pool === "scrape") {
      return Math.max(1, Math.min(limits.maxConcurrentScrapes, limits.maxConcurrentJobs));
    }
    return Math.max(1, limits.maxConcurrentJobs);
  }

  private static canAcquire(
    pool: WorkloadPool,
    tenantId: string,
    maxTenantPoolOverride?: number
  ): boolean {
    const state = this.pools[pool];
    const maxGlobal = this.getPoolMaxGlobal(pool);
    if (state.activeGlobal >= maxGlobal) return false;

    const tenantPoolActive = state.activeByTenant.get(tenantId) || 0;
    const tenantPoolCap = this.getTenantPoolCap(pool, tenantId, maxTenantPoolOverride);
    if (tenantPoolActive >= tenantPoolCap) return false;

    if (tenantId !== "platform" && maxTenantPoolOverride === undefined) {
      const limits = this.resolveTenantLimits(tenantId);
      const totalActive = this.getTenantActiveTotal(tenantId);
      if (totalActive >= limits.maxConcurrentJobs) return false;
    }

    return true;
  }

  private static claimSlot(pool: WorkloadPool, tenantId: string): void {
    const state = this.pools[pool];
    state.activeGlobal += 1;
    if (state.activeGlobal > state.peakGlobal) {
      state.peakGlobal = state.activeGlobal;
    }
    state.activeByTenant.set(tenantId, (state.activeByTenant.get(tenantId) || 0) + 1);
  }

  private static releaseSlot(pool: WorkloadPool, tenantId: string): void {
    const state = this.pools[pool];
    state.activeGlobal = Math.max(0, state.activeGlobal - 1);
    const nextCount = Math.max(0, (state.activeByTenant.get(tenantId) || 1) - 1);
    if (nextCount === 0) {
      state.activeByTenant.delete(tenantId);
    } else {
      state.activeByTenant.set(tenantId, nextCount);
    }

    // First wake up fair-share waiter in this pool
    this.dispatchNextFairWaiter(pool);

    // Also wake any waiter in other pools that was blocked solely on this tenant's cross-pool maxConcurrentJobs cap
    for (const otherPool of ALL_WORKLOAD_POOLS) {
      if (otherPool !== pool) {
        this.dispatchNextFairWaiter(otherPool);
      }
    }
  }

  private static enqueueWaiter(waiter: QueuedWaiter): void {
    const state = this.pools[waiter.pool];
    let queue = state.waitQueuesByTenant.get(waiter.tenantId);
    if (!queue) {
      queue = [];
      state.waitQueuesByTenant.set(waiter.tenantId, queue);
      state.roundRobinOrder.push(waiter.tenantId);
    }
    queue.push(waiter);
  }

  private static removeWaiter(waiter: QueuedWaiter): void {
    const state = this.pools[waiter.pool];
    const queue = state.waitQueuesByTenant.get(waiter.tenantId);
    if (!queue) return;
    const idx = queue.indexOf(waiter);
    if (idx >= 0) queue.splice(idx, 1);
    if (queue.length === 0) {
      state.waitQueuesByTenant.delete(waiter.tenantId);
      const rrIdx = state.roundRobinOrder.indexOf(waiter.tenantId);
      if (rrIdx >= 0) state.roundRobinOrder.splice(rrIdx, 1);
    }
  }

  /**
   * Fair-share round-robin dispatcher:
   * Rotates `roundRobinOrder` so after serving tenant X, tenant X moves to the back of the
   * ring and waiting agencies Y, Z are served next — eliminating noisy-neighbor queue starvation.
   */
  private static dispatchNextFairWaiter(pool: WorkloadPool): void {
    const state = this.pools[pool];
    const maxAttempts = state.roundRobinOrder.length;
    for (let checked = 0; checked < maxAttempts; checked++) {
      const candidateTenant = state.roundRobinOrder[0];
      if (!candidateTenant) break;

      const queue = state.waitQueuesByTenant.get(candidateTenant);
      if (!queue || queue.length === 0) {
        state.roundRobinOrder.shift();
        state.waitQueuesByTenant.delete(candidateTenant);
        continue;
      }

      const nextWaiter = queue[0];
      if (this.canAcquire(pool, candidateTenant, nextWaiter.maxTenantPoolOverride)) {
        queue.shift();
        // Rotate served tenant to the tail so other agencies get the next slot
        state.roundRobinOrder.shift();
        if (queue.length === 0) {
          state.waitQueuesByTenant.delete(candidateTenant);
        } else {
          state.roundRobinOrder.push(candidateTenant);
        }
        if (nextWaiter.timeoutHandle) clearTimeout(nextWaiter.timeoutHandle);
        this.claimSlot(pool, candidateTenant);
        nextWaiter.resolve();
        return;
      }

      // Tenant is at its own concurrency cap -> rotate to back and inspect the next agency
      state.roundRobinOrder.shift();
      state.roundRobinOrder.push(candidateTenant);
    }
  }

  private static getCircuitRetryAfterSec(pool: WorkloadPool, tenantId: string): number {
    const entry = this.circuits.get(this.circuitKey(pool, tenantId));
    if (!entry || entry.openUntil <= Date.now()) return 0;
    return Math.max(1, Math.ceil((entry.openUntil - Date.now()) / 1000));
  }

  private static noteJobSuccess(pool: WorkloadPool, tenantId: string): void {
    const key = this.circuitKey(pool, tenantId);
    const existing = this.circuits.get(key);
    if (existing) {
      existing.consecutiveFailures = 0;
      existing.openUntil = 0;
    }
  }

  private static noteJobRuntimeFailure(pool: WorkloadPool, tenantId: string): void {
    if (tenantId === "platform") return;
    const threshold = this.circuitConfigOverrides.threshold ?? DEFAULT_CIRCUIT_THRESHOLD;
    const windowMs = this.circuitConfigOverrides.windowMs ?? DEFAULT_CIRCUIT_WINDOW_MS;
    const cooldownMs = this.circuitConfigOverrides.cooldownMs ?? DEFAULT_CIRCUIT_COOLDOWN_MS;
    const now = Date.now();
    const key = this.circuitKey(pool, tenantId);
    const existing = this.circuits.get(key);

    if (!existing || now - existing.lastFailureAt > windowMs) {
      this.circuits.set(key, {
        consecutiveFailures: 1,
        lastFailureAt: now,
        openUntil: threshold <= 1 ? now + cooldownMs : 0,
      });
      return;
    }

    existing.consecutiveFailures += 1;
    existing.lastFailureAt = now;
    if (existing.consecutiveFailures >= threshold) {
      existing.openUntil = now + cooldownMs;
      logger.warn("Per-agency worker circuit breaker opened", {
        module: "heavy-workload-orchestrator",
        tenantId,
        meta: { pool, consecutiveFailures: existing.consecutiveFailures, cooldownMs },
      });
    }
  }

  public static resetCircuit(tenantId: string, pool?: WorkloadPool): { resetPools: WorkloadPool[] } {
    const safeTenant = this.normalizeTenantId(tenantId);
    const targetPools = pool ? [pool] : [...ALL_WORKLOAD_POOLS];
    const resetPools: WorkloadPool[] = [];
    for (const p of targetPools) {
      const key = this.circuitKey(p, safeTenant);
      if (this.circuits.has(key)) {
        this.circuits.delete(key);
        resetPools.push(p);
      }
    }
    return { resetPools };
  }

  /**
   * Executes a heavy workload (`scrape`, `media`, `ai`, `pdf`) inside an isolated,
   * fair-scheduled, timeout-bounded, circuit-protected worker pool scoped to `tenantId`.
   */
  public static async runJob<T>(
    params: RunIsolatedJobParams,
    fn: () => Promise<T>
  ): Promise<T> {
    const tenantId = this.normalizeTenantId(params.tenantId);
    const pool = params.pool;
    const slotKey = `${pool}::${tenantId}`;
    const heldSlots = this.activeSlotContext.getStore();
    if (heldSlots?.has(slotKey)) {
      // Re-entrant call inside an already acquired slot for the same (pool, tenantId)
      // (e.g., /api/crawl invoking revealOlxPhoneByClick -> ScrapeWorkerService.withScrapeSlot).
      // Execute directly within the outer slot to avoid deadlocking when cap === 1 and avoid double quota metering.
      return fn();
    }

    const poolState = this.pools[pool];
    const tm = this.getOrCreateTenantMetrics(tenantId);
    const limits = this.resolveTenantLimits(tenantId);
    const shouldMeterQuota =
      params.meterQuota !== false && tenantId !== "platform" && quotaResourceForPool(pool) !== null;

    // 1. Per-agency circuit breaker isolation check (fails fast without affecting other agencies)
    const retryAfterSec = this.getCircuitRetryAfterSec(pool, tenantId);
    if (retryAfterSec > 0) {
      poolState.rejected += 1;
      tm.rejectedByPool[pool] += 1;
      this.recordFailure({
        pool,
        tenantId,
        operation: params.operation,
        reason: `Circuit breaker activ pentru pool-ul ${pool} (${retryAfterSec}s).`,
        kind: "circuit_open",
        durationMs: 0,
      });
      throw new AppError({
        message: `Procesarea (${WORKLOAD_POOL_LABELS[pool]}) este temporar izolată pentru această agenție din cauza erorilor repetate. Reîncercați în ${retryAfterSec}s.`,
        code: "AGENCY_CIRCUIT_OPEN",
        statusCode: 503,
        tenantId,
        details: { pool, retryAfterSec },
      });
    }

    // 2. Monthly subscription quota check BEFORE occupying a worker slot
    const quotaResource = quotaResourceForPool(pool);
    if (shouldMeterQuota && quotaResource) {
      const check = QuotaService.checkQuota(tenantId, quotaResource, 1);
      if (!check.allowed) {
        poolState.rejected += 1;
        tm.rejectedByPool[pool] += 1;
        this.recordFailure({
          pool,
          tenantId,
          operation: params.operation,
          reason: check.reason || `Cotă lunară depășită pentru ${quotaResource}`,
          kind: "quota_exceeded",
          durationMs: 0,
        });
        throw new QuotaExceededError(
          check.reason || `Limita lunară pentru ${WORKLOAD_POOL_LABELS[pool]} a fost atinsă.`,
          { current: check.current, max: check.limit, metric: quotaResource },
          tenantId
        );
      }
    }

    // 3. Acquire slot via fair-share round-robin scheduler
    const queueTimeoutMs = Math.max(250, params.queueTimeoutMs ?? 45_000);
    if (this.canAcquire(pool, tenantId, params.maxTenantPoolOverride)) {
      this.claimSlot(pool, tenantId);
    } else {
      await new Promise<void>((resolve, reject) => {
        const waiter: QueuedWaiter = {
          tenantId,
          pool,
          operation: params.operation,
          enqueuedAt: Date.now(),
          maxTenantPoolOverride: params.maxTenantPoolOverride,
          resolve,
          reject,
        };
        waiter.timeoutHandle = setTimeout(() => {
          this.removeWaiter(waiter);
          poolState.rejected += 1;
          tm.rejectedByPool[pool] += 1;
          this.recordFailure({
            pool,
            tenantId,
            operation: params.operation,
            reason: `Timeout în coada de așteptare (${queueTimeoutMs}ms)`,
            kind: "queue_timeout",
            durationMs: Date.now() - waiter.enqueuedAt,
          });
          reject(
            new AppError({
              message: `Coada pentru ${WORKLOAD_POOL_LABELS[pool]} este momentan ocupată pentru agenția curentă. Reîncercați în câteva secunde.`,
              code: "WORKLOAD_QUEUE_TIMEOUT",
              statusCode: 429,
              tenantId,
              details: { pool, queueTimeoutMs },
            })
          );
        }, queueTimeoutMs);
        this.enqueueWaiter(waiter);
      });
    }

    // 4. Execute job inside hard timeout guard
    const startedAt = Date.now();
    const timeoutMs = Math.max(
      100,
      params.timeoutMs ?? limits.jobTimeoutSec * 1000
    );

    let timeoutHandle: NodeJS.Timeout | null = null;
    try {
      const result = await new Promise<T>((resolve, reject) => {
        let settled = false;
        timeoutHandle = setTimeout(() => {
          if (settled) return;
          settled = true;
          const elapsed = Date.now() - startedAt;
          poolState.timedOut += 1;
          tm.timedOutByPool[pool] += 1;
          this.noteJobRuntimeFailure(pool, tenantId);
          this.recordFailure({
            pool,
            tenantId,
            operation: params.operation,
            reason: `Timeout execuție depășit (${Math.round(timeoutMs / 1000)}s)`,
            kind: "timeout",
            durationMs: elapsed,
          });
          reject(
            new AppError({
              message: `Operațiunea (${WORKLOAD_POOL_LABELS[pool]}) a depășit limita de timp alocată planului (${Math.round(timeoutMs / 1000)}s).`,
              code: "WORKLOAD_JOB_TIMEOUT",
              statusCode: 504,
              tenantId,
              details: { pool, timeoutMs },
            })
          );
        }, timeoutMs);

        const nextHeldSlots = new Set(heldSlots ? Array.from(heldSlots) : []);
        nextHeldSlots.add(slotKey);

        this.activeSlotContext.run(nextHeldSlots, () => {
          Promise.resolve()
            .then(fn)
            .then((val) => {
              if (settled) return;
              settled = true;
              resolve(val);
            })
            .catch((err) => {
              if (settled) return;
              settled = true;
              reject(err);
            });
        });
      });

      const elapsed = Date.now() - startedAt;
      poolState.completed += 1;
      tm.completedByPool[pool] += 1;
      this.recordDuration(pool, tenantId, elapsed);
      this.noteJobSuccess(pool, tenantId);

      // Meter monthly quota usage after successful execution
      if (shouldMeterQuota && quotaResource) {
        try {
          QuotaService.consumeQuota(tenantId, quotaResource, 1);
        } catch {
          // Do not fail an already completed workload on quota persistence races
        }
      }

      return result;
    } catch (err: any) {
      const elapsed = Date.now() - startedAt;
      if (err?.code !== "WORKLOAD_JOB_TIMEOUT") {
        poolState.failed += 1;
        tm.failedByPool[pool] += 1;
        this.recordDuration(pool, tenantId, elapsed);
        // Only trip circuit breaker on runtime/5xx failures, not 4xx client input errors
        const statusCode = Number(err?.statusCode || 500);
        if (statusCode >= 500 || !Number.isFinite(statusCode)) {
          this.noteJobRuntimeFailure(pool, tenantId);
        }
        this.recordFailure({
          pool,
          tenantId,
          operation: params.operation,
          reason: err?.message || String(err),
          kind: "error",
          durationMs: elapsed,
        });
      }
      throw err;
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      this.releaseSlot(pool, tenantId);
    }
  }

  public static getPoolSnapshots(): WorkloadPoolSnapshot[] {
    return ALL_WORKLOAD_POOLS.map((pool) => {
      const state = this.pools[pool];
      let queued = 0;
      for (const q of state.waitQueuesByTenant.values()) {
        queued += q.length;
      }
      let openCircuitsCount = 0;
      const now = Date.now();
      for (const [key, circuit] of this.circuits.entries()) {
        if (key.startsWith(`${pool}::`) && circuit.openUntil > now) {
          openCircuitsCount += 1;
        }
      }
      return {
        pool,
        label: WORKLOAD_POOL_LABELS[pool],
        maxGlobal: this.getPoolMaxGlobal(pool),
        active: state.activeGlobal,
        peakActive: state.peakGlobal,
        queued,
        completed: state.completed,
        failed: state.failed,
        timedOut: state.timedOut,
        rejected: state.rejected,
        p95DurationMs: computeP95(state.durationsMs),
        openCircuitsCount,
      };
    });
  }

  public static getTenantWorkloadSnapshot(tenantId: string): TenantWorkloadSnapshot {
    const safeTenant = this.normalizeTenantId(tenantId);
    const limits = this.resolveTenantLimits(safeTenant);
    const tm = this.tenantMetrics.get(safeTenant) || createEmptyTenantMetrics();

    const byPool = {} as Record<WorkloadPool, TenantPoolBreakdown>;
    let activeTotal = 0;
    let queuedTotal = 0;
    let completedTotal = 0;
    let failedTotal = 0;
    let timedOutTotal = 0;
    let rejectedTotal = 0;
    const openCircuits: WorkloadPool[] = [];

    for (const pool of ALL_WORKLOAD_POOLS) {
      const state = this.pools[pool];
      const active = state.activeByTenant.get(safeTenant) || 0;
      const queued = state.waitQueuesByTenant.get(safeTenant)?.length || 0;
      const completed = tm.completedByPool[pool] || 0;
      const failed = tm.failedByPool[pool] || 0;
      const timedOut = tm.timedOutByPool[pool] || 0;
      const rejected = tm.rejectedByPool[pool] || 0;
      const retryAfterSec = this.getCircuitRetryAfterSec(pool, safeTenant);
      const circuitOpen = retryAfterSec > 0;
      if (circuitOpen) openCircuits.push(pool);

      byPool[pool] = {
        active,
        queued,
        completed,
        failed,
        timedOut,
        rejected,
        circuitOpen,
        circuitRetryAfterSec: retryAfterSec,
      };

      activeTotal += active;
      queuedTotal += queued;
      completedTotal += completed;
      failedTotal += failed;
      timedOutTotal += timedOut;
      rejectedTotal += rejected;
    }

    return {
      tenantId: safeTenant,
      limits,
      activeTotal,
      queuedTotal,
      completedTotal,
      failedTotal,
      timedOutTotal,
      rejectedTotal,
      p95DurationMs: computeP95(tm.durationsMs),
      openCircuits,
      byPool,
    };
  }

  public static getRecentFailures(limit = 25): WorkloadFailureEntry[] {
    return this.recentFailures.slice(0, Math.max(1, limit));
  }

  public static getPoolActiveByTenant(pool: WorkloadPool): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [tenantId, count] of this.pools[pool].activeByTenant.entries()) {
      if (count > 0) out[tenantId] = count;
    }
    return out;
  }
}
