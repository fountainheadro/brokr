import { Request, Response, NextFunction } from "express";
import { logger } from "../../src/core/logger/logger";

import type { FailSafeDistributedRateLimitStore } from "../../src/core/scale/svc_redis-resilience";

export interface RateLimiterOptions {
  name: string;
  windowMs: number;
  maxRequests: number;
  keyGenerator?: (req: Request) => string;
  message?: string;
  /** Optional Phase 10 distributed store (Redis + fail-safe local fallback) */
  distributedStore?: FailSafeDistributedRateLimitStore;
}

interface BucketEntry {
  timestamps: number[];
  lastSeen: number;
}

const ALL_LIMITERS = new Set<Map<string, BucketEntry>>();

export function resetAllRateLimiters(): void {
  for (const store of ALL_LIMITERS) {
    store.clear();
  }
}

/**
 * Resolves the canonical client IP strictly from Express's `trust proxy`-validated `req.ip`
 * (matching Cloud Run's single Google Frontend hop via `app.set('trust proxy', 1)`),
 * never blindly trusting client-spoofable leftmost `x-forwarded-for` values.
 */
export function extractClientIp(req: Request): string {
  const resolved = (req.ip || req.socket?.remoteAddress || "unknown").trim();
  // Normalize IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 -> 127.0.0.1)
  return resolved.startsWith("::ffff:") ? resolved.slice(7) : resolved;
}

/**
 * Sliding-window per-key rate limiter middleware.
 * Returns HTTP 429 with Retry-After and X-RateLimit-* headers when exceeded.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, BucketEntry>();
  ALL_LIMITERS.add(buckets);

  const MAX_BUCKETS = 5000;

  return function mwRateLimiter(req: Request, res: Response, next: NextFunction): void {
    const key = options.keyGenerator ? options.keyGenerator(req) : extractClientIp(req);

    // Optional Stage B distributed store path (Redis with fail-safe local cap)
    if (options.distributedStore) {
      options.distributedStore
        .consume(`${options.name}:${key}`, options.maxRequests, options.windowMs)
        .then((decision) => {
          res.setHeader("X-RateLimit-Limit", String(options.maxRequests));
          res.setHeader("X-RateLimit-Reset", String(decision.resetEpochSec));
          res.setHeader("X-RateLimit-Backend", decision.backend);

          if (!decision.allowed) {
            res.setHeader("X-RateLimit-Remaining", "0");
            res.setHeader("Retry-After", String(decision.retryAfterSeconds));
            logger.recordMetric("rate_limit");
            res.status(429).json({
              success: false,
              error: {
                code: "RATE_LIMIT_EXCEEDED",
                message:
                  options.message ||
                  "Prea multe cereri într-un interval scurt. Vă rugăm să reîncercați în câteva secunde.",
              },
              retryAfterSeconds: decision.retryAfterSeconds,
            });
            return;
          }

          res.setHeader("X-RateLimit-Remaining", String(decision.remaining));
          next();
        })
        .catch(() => {
          // Unexpected promise error — fail safely with 429 rather than opening rate limiter
          res.status(429).json({
            success: false,
            error: {
              code: "RATE_LIMIT_EXCEEDED",
              message:
                options.message ||
                "Prea multe cereri într-un interval scurt. Vă rugăm să reîncercați în câteva secunde.",
            },
            retryAfterSeconds: 5,
          });
        });
      return;
    }

    const now = Date.now();
    const windowStart = now - options.windowMs;

    // Bounded cleanup to avoid unbounded memory growth
    if (buckets.size > MAX_BUCKETS) {
      for (const [k, entry] of buckets.entries()) {
        if (entry.lastSeen < windowStart) {
          buckets.delete(k);
        }
      }
      if (buckets.size > MAX_BUCKETS) {
        const firstKey = buckets.keys().next().value;
        if (firstKey !== undefined) buckets.delete(firstKey);
      }
    }

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [], lastSeen: now };
    }

    bucket.timestamps = bucket.timestamps.filter((ts) => ts > windowStart);
    bucket.lastSeen = now;

    const resetEpochSec = Math.ceil((now + options.windowMs) / 1000);
    res.setHeader("X-RateLimit-Limit", String(options.maxRequests));
    res.setHeader("X-RateLimit-Reset", String(resetEpochSec));

    if (bucket.timestamps.length >= options.maxRequests) {
      const oldestInWindow = bucket.timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldestInWindow + options.windowMs - now) / 1000));
      buckets.set(key, bucket);

      res.setHeader("X-RateLimit-Remaining", "0");
      res.setHeader("Retry-After", String(retryAfterSec));

      logger.recordMetric("rate_limit");
      logger.warn(`Rate limit exceeded on [${options.name}]`, {
        module: "rate-limiter",
        action: options.name,
        tenantId: req.tenantContext?.tenantId,
        userId: req.authUser?.uid,
        meta: { key, limit: options.maxRequests, windowMs: options.windowMs },
      });

      res.status(429).json({
        success: false,
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message:
            options.message ||
            "Prea multe cereri într-un interval scurt. Vă rugăm să reîncercați în câteva secunde.",
        },
        retryAfterSeconds: retryAfterSec,
      });
      return;
    }

    bucket.timestamps.push(now);
    buckets.set(key, bucket);
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, options.maxRequests - bucket.timestamps.length)));
    next();
  };
}
