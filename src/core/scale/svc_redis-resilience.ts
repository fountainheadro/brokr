/**
 * Phase 10 — Stage B Redis & Resilience Adapter Layer.
 *
 * Enforces explicit per-capability failure semantics required by the Phase 10
 * chaos engineering contract:
 *  1. Cache reads: FAIL-OPEN with singleflight request coalescing (prevents cache stampede
 *     when Redis is absent, restarting, or tripped by the circuit breaker).
 *  2. Rate limiting: FAIL-SAFE fallback to conservative local sliding-window cap
 *     (an outage NEVER disables rate limiting).
 *  3. Auth / revocation version lookup: FAIL-CLOSED — falls back directly to authoritative
 *     live Firestore verification, and throws ServiceUnavailableError (HTTP 503) if live
 *     Firestore is also unreachable (NEVER silently permitting access).
 *  4. Locks / idempotency: Single authoritative owner — Firestore transactional leases
 *     with monotonic fencing tokens remain authoritative (zero dual-lock split-brain).
 */

import { AppError } from "../errors/app_error";

export interface MinimalRedisClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
  incrWithExpiry(key: string, windowMs: number): Promise<{ count: number; resetEpochMs: number }>;
}

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  resetTimeoutMs?: number;
}

export class ResilienceCircuitBreaker {
  private failures = 0;
  private openedAt: number | null = null;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 3;
    this.resetTimeoutMs = options.resetTimeoutMs ?? 15_000;
  }

  public isOpen(now = Date.now()): boolean {
    if (this.openedAt === null) return false;
    if (now - this.openedAt >= this.resetTimeoutMs) {
      // Half-open probe permitted
      return false;
    }
    return true;
  }

  public recordSuccess(): void {
    this.failures = 0;
    this.openedAt = null;
  }

  public recordFailure(now = Date.now()): void {
    this.failures += 1;
    if (this.failures >= this.failureThreshold) {
      this.openedAt = now;
    }
  }

  public getState(now = Date.now()): "CLOSED" | "OPEN" | "HALF_OPEN" {
    if (this.openedAt === null) return "CLOSED";
    if (now - this.openedAt >= this.resetTimeoutMs) return "HALF_OPEN";
    return "OPEN";
  }

  public reset(): void {
    this.failures = 0;
    this.openedAt = null;
  }
}

/**
 * Capability 1: Fail-Open Singleflight Cache.
 * Deduplicates concurrent cache misses per key so a Redis outage or cold cache
 * never causes a thundering herd against Firestore.
 */
export class FailOpenSingleflightCache {
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly localFallback = new Map<string, { value: unknown; expiresAt: number }>();
  private readonly maxLocalEntries: number;
  public readonly breaker: ResilienceCircuitBreaker;

  constructor(
    private readonly redis: MinimalRedisClient | null = null,
    options: CircuitBreakerOptions & { maxLocalEntries?: number } = {}
  ) {
    this.breaker = new ResilienceCircuitBreaker(options);
    this.maxLocalEntries = options.maxLocalEntries ?? 500;
  }

  public async getOrLoad<T>(
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>
  ): Promise<{ value: T; source: "redis" | "local" | "origin" }> {
    const now = Date.now();

    // 1. Try distributed Redis when configured and circuit is not OPEN
    if (this.redis && !this.breaker.isOpen(now)) {
      try {
        const raw = await this.redis.get(key);
        this.breaker.recordSuccess();
        if (raw !== null) {
          return { value: JSON.parse(raw) as T, source: "redis" };
        }
      } catch {
        this.breaker.recordFailure(now);
      }
    }

    // 2. Try bounded local fallback cache
    const localHit = this.localFallback.get(key);
    if (localHit && localHit.expiresAt > now) {
      return { value: localHit.value as T, source: "local" };
    }

    // 3. Singleflight deduplication across concurrent misses
    const existing = this.inflight.get(key);
    if (existing) {
      const value = (await existing) as T;
      return { value, source: "origin" };
    }

    const loadPromise = (async () => {
      const fresh = await loader();
      this.setLocal(key, fresh, ttlSeconds);

      if (this.redis && !this.breaker.isOpen(Date.now())) {
        try {
          await this.redis.set(key, JSON.stringify(fresh), ttlSeconds);
          this.breaker.recordSuccess();
        } catch {
          this.breaker.recordFailure(Date.now());
        }
      }
      return fresh;
    })();

    this.inflight.set(key, loadPromise);
    try {
      const value = await loadPromise;
      return { value, source: "origin" };
    } finally {
      this.inflight.delete(key);
    }
  }

  private setLocal(key: string, value: unknown, ttlSeconds: number): void {
    if (this.localFallback.size >= this.maxLocalEntries) {
      const oldestKey = this.localFallback.keys().next().value;
      if (oldestKey !== undefined) this.localFallback.delete(oldestKey);
    }
    this.localFallback.set(key, {
      value,
      expiresAt: Date.now() + Math.max(1, ttlSeconds) * 1000,
    });
  }

  public clear(): void {
    this.localFallback.clear();
    this.inflight.clear();
    this.breaker.reset();
  }
}

export interface DistributedRateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  resetEpochSec: number;
  backend: "redis" | "local_fallback";
}

/**
 * Capability 2: Fail-Safe Rate Limiter Store.
 * Uses Redis when healthy; if Redis errors or the circuit trips, immediately falls back
 * to a conservative local sliding-window cap (default 50% of cluster limit, min 1) so
 * abuse is still blocked with HTTP 429 during an outage.
 */
export class FailSafeDistributedRateLimitStore {
  private readonly localBuckets = new Map<string, number[]>();
  public readonly breaker: ResilienceCircuitBreaker;

  constructor(
    private readonly redis: MinimalRedisClient | null = null,
    private readonly fallbackCapFactor = 0.5,
    breakerOptions: CircuitBreakerOptions = {}
  ) {
    this.breaker = new ResilienceCircuitBreaker(breakerOptions);
  }

  public async consume(
    key: string,
    maxRequests: number,
    windowMs: number
  ): Promise<DistributedRateLimitDecision> {
    const now = Date.now();

    if (this.redis && !this.breaker.isOpen(now)) {
      try {
        const res = await this.redis.incrWithExpiry(`rl:${key}`, windowMs);
        this.breaker.recordSuccess();
        const allowed = res.count <= maxRequests;
        return {
          allowed,
          remaining: Math.max(0, maxRequests - res.count),
          retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((res.resetEpochMs - now) / 1000)),
          resetEpochSec: Math.ceil(res.resetEpochMs / 1000),
          backend: "redis",
        };
      } catch {
        this.breaker.recordFailure(now);
      }
    }

    // Fail-safe local conservative sliding window
    const localMax = Math.max(1, Math.floor(maxRequests * this.fallbackCapFactor));
    const windowStart = now - windowMs;
    const prev = (this.localBuckets.get(key) || []).filter((ts) => ts > windowStart);

    if (prev.length >= localMax) {
      const oldest = prev[0] || now;
      this.localBuckets.set(key, prev);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
        resetEpochSec: Math.ceil((now + windowMs) / 1000),
        backend: "local_fallback",
      };
    }

    prev.push(now);
    this.localBuckets.set(key, prev);
    return {
      allowed: true,
      remaining: Math.max(0, localMax - prev.length),
      retryAfterSeconds: 0,
      resetEpochSec: Math.ceil((now + windowMs) / 1000),
      backend: "local_fallback",
    };
  }

  public clear(): void {
    this.localBuckets.clear();
    this.breaker.reset();
  }
}

export interface AuthVersionSnapshot {
  minUserVersion: number;
  minTenantVersion: number;
  memberStatus: "active" | "suspended" | "revoked";
  tenantStatus: "active" | "suspended";
}

/**
 * Capability 3: Fail-Closed Auth / Revocation Verifier.
 * Reads cached auth versions from Redis when healthy, ALWAYS fails over to live
 * Firestore when Redis errors, and throws HTTP 503 if live Firestore is unreachable
 * — never silently permitting access when authorization state cannot be verified.
 */
export class FailClosedAuthVersionVerifier {
  public readonly breaker: ResilienceCircuitBreaker;

  constructor(
    private readonly redis: MinimalRedisClient | null,
    private readonly liveFirestoreLoader: (
      tenantId: string,
      uid: string
    ) => Promise<AuthVersionSnapshot>,
    breakerOptions: CircuitBreakerOptions = {}
  ) {
    this.breaker = new ResilienceCircuitBreaker(breakerOptions);
  }

  public async verifyAccess(params: {
    tenantId: string;
    uid: string;
    tokenUserVersion: number;
    tokenTenantVersion: number;
  }): Promise<{
    permitted: boolean;
    reason?: string;
    source: "redis" | "live_firestore";
  }> {
    const cacheKey = `authver:${params.tenantId}:${params.uid}`;
    let snapshot: AuthVersionSnapshot | null = null;
    let source: "redis" | "live_firestore" = "live_firestore";

    if (this.redis && !this.breaker.isOpen()) {
      try {
        const cached = await this.redis.get(cacheKey);
        this.breaker.recordSuccess();
        if (cached) {
          snapshot = JSON.parse(cached) as AuthVersionSnapshot;
          source = "redis";
        }
      } catch {
        this.breaker.recordFailure();
        snapshot = null;
      }
    }

    if (!snapshot) {
      try {
        snapshot = await this.liveFirestoreLoader(params.tenantId, params.uid);
        source = "live_firestore";
        if (this.redis && !this.breaker.isOpen()) {
          try {
            await this.redis.set(cacheKey, JSON.stringify(snapshot), 15);
            this.breaker.recordSuccess();
          } catch {
            this.breaker.recordFailure();
          }
        }
      } catch {
        throw new AppError({
          message: "Serviciul de autorizare nu poate verifica starea contului în acest moment.",
          code: "AUTH_BACKEND_UNAVAILABLE",
          statusCode: 503,
        });
      }
    }

    if (snapshot.tenantStatus !== "active") {
      return { permitted: false, reason: "TENANT_SUSPENDED", source };
    }
    if (snapshot.memberStatus !== "active") {
      return { permitted: false, reason: "MEMBERSHIP_INACTIVE", source };
    }
    if (params.tokenTenantVersion < snapshot.minTenantVersion) {
      return { permitted: false, reason: "TENANT_TOKEN_REVOKED", source };
    }
    if (params.tokenUserVersion < snapshot.minUserVersion) {
      return { permitted: false, reason: "USER_TOKEN_REVOKED", source };
    }

    return { permitted: true, source };
  }
}
