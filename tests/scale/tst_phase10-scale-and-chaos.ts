/**
 * Phase 10 — Scale Validation, Chaos Engineering & Stage B/C Trigger Verification Suite
 *
 * Verifies:
 *   1. Stage A Pilot Baseline: all 8 Stage B/C upgrade gates evaluate to DEFER with unit economics within budget.
 *   2. Trigger Accuracy: crossing objective Section 4 thresholds flips exact gates to GO (Scrape, AI/Media, Redis, CDN, Search, Multi-Region, BigQuery).
 *   3. Chaos Drill 1 (Redis Outage — Cache): Fail-open singleflight coalesces 10 concurrent stampede callers into 1 origin fetch and trips circuit breaker cleanly.
 *   4. Chaos Drill 2 (Redis Outage — Rate Limiter): Middleware falls back to conservative local cap and enforces HTTP 429 even while Redis throws on every call.
 *   5. Chaos Drill 3 (Redis + Firestore Outage — Auth/Revocation): Fails over to live Firestore when Redis dies, rejects revoked token versions, and returns HTTP 503 (never silently allowing) when live Firestore also fails.
 *   6. Chaos Drill 4 (Multi-Agency Concurrency + Fenced Lease Safety): 10 concurrent agencies stay strictly isolated and stale worker fencing tokens are rejected.
 *   7. Stage B/C Opt-In Terraform, k6, Multi-Tab Spec & Report Guardrails: all Stage B/C flags strictly default to false.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import express from "express";

import {
  DEFAULT_PILOT_METRICS,
  evaluateStageEvolutionGates,
} from "../../src/core/scale/svc_stage-evolution-gates";
import {
  FailClosedAuthVersionVerifier,
  FailOpenSingleflightCache,
  FailSafeDistributedRateLimitStore,
  type MinimalRedisClient,
} from "../../src/core/scale/svc_redis-resilience";
import { createRateLimiter } from "../../server/middleware/mw_rate-limiter";
import { FirestoreLeaseService } from "../../src/core/jobs/svc_firestore-lease";
import { AppError } from "../../src/core/errors/app_error";

let passed = 0;

async function runTest(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`✅ [PASS] ${name}`);
}

function createBrokenRedisClient(): MinimalRedisClient {
  const err = () => Promise.reject(new Error("ECONNREFUSED redis:6379"));
  return {
    get: err,
    set: err,
    del: err,
    incrWithExpiry: err,
  };
}

async function main() {
  console.log("================================================================");
  console.log("🚀 BROKR PHASE 10 — SCALE VALIDATION, CHAOS & STAGE B/C SUITE");
  console.log("================================================================");

  // 1. Stage A Pilot Baseline stays strictly DEFER with zero premature spend
  await runTest("1. Pilot metrics keep all 8 Stage B/C gates at DEFER within Stage A unit-economics budget", () => {
    const report = evaluateStageEvolutionGates(DEFAULT_PILOT_METRICS);
    assert.equal(report.goCount, 0, "Zero Stage B/C gates should fire under 2-agency pilot load");
    assert.equal(report.deferCount, 8, "All 8 Stage B/C gates should evaluate to DEFER");
    assert.equal(report.unitEconomics.recommendedInfrastructureStage, "stage_a");
    assert.equal(report.unitEconomics.withinStageABudget, true);
    assert.ok(report.unitEconomics.costPerAgencyUsd <= 35);
    assert.ok(report.baselineComparison.metrics.length >= 5);
  });

  // 2. Objective Section 4 triggers flip the exact target gates to GO
  await runTest("2. Crossing objective Section 4 thresholds flips the exact Stage B/C gates to GO", () => {
    const stageBReport = evaluateStageEvolutionGates({
      activeAgencies: 12,
      sustainedCloudRunInstances: 4,
      coreApiP95Ms: 180,
      coreApiP95DuringScrapeMs: 420, // 2.33x degradation -> Scrape Worker GO
      oomRestartsPerWeek: 2,
      scrapesPerDay: 140,
      imageTransformsPerDay: 2400,
      asyncAiJobsPerDay: 1200,
      queueWaitP95Seconds: 45, // -> AI & Media Workers GO
      monthlyFirestoreMetadataReadUsd: 55, // >= 3 replicas + > $40 -> Redis Basic GO
      publicMediaEgressGibPerMonth: 260, // > 200 GiB/mo -> Cloud CDN GO
      monthlyCloudSpendUsd: 310, // > $250/mo -> BigQuery Billing Export GO
    });

    const byId = new Map(stageBReport.gates.map((g) => [g.id, g]));
    assert.equal(byId.get("dedicated_scrape_worker")?.decision, "GO");
    assert.equal(byId.get("dedicated_ai_media_workers")?.decision, "GO");
    assert.equal(byId.get("memorystore_redis_basic")?.decision, "GO");
    assert.equal(byId.get("cloud_cdn_https_lb")?.decision, "GO");
    assert.equal(byId.get("advanced_monitoring_bigquery")?.decision, "GO");
    assert.equal(byId.get("dedicated_search_engine")?.decision, "DEFER");
    assert.equal(byId.get("multi_region_deployment")?.decision, "DEFER");
    assert.equal(stageBReport.unitEconomics.recommendedInfrastructureStage, "stage_b");

    // Stage C triggers
    const stageCReport = evaluateStageEvolutionGates({
      activeAgencies: 25,
      maxAgencyActiveRecords: 6200,
      nonEuAgenciesWithHighRtt: 2,
      hasEnterpriseHaSla: true,
    });
    const byIdC = new Map(stageCReport.gates.map((g) => [g.id, g]));
    assert.equal(byIdC.get("memorystore_redis_ha")?.decision, "GO");
    assert.equal(byIdC.get("dedicated_search_engine")?.decision, "GO");
    assert.equal(byIdC.get("multi_region_deployment")?.decision, "GO");
    assert.equal(stageCReport.unitEconomics.recommendedInfrastructureStage, "stage_c");
  });

  // 3. Chaos Drill 1: Redis outage -> fail-open cache with singleflight coalescing
  await runTest("3. Chaos Drill (Cache): Redis outage trips circuit breaker & singleflight coalesces 10 concurrent misses into 1 origin fetch", async () => {
    const cache = new FailOpenSingleflightCache(createBrokenRedisClient(), {
      failureThreshold: 2,
      resetTimeoutMs: 60_000,
    });

    let originCalls = 0;
    const loader = async () => {
      originCalls += 1;
      await new Promise((r) => setTimeout(r, 25));
      return { leadsCount: 42, tenantId: "ten_chaos_a" };
    };

    const results = await Promise.all(
      Array.from({ length: 10 }, () => cache.getOrLoad("summary:ten_chaos_a", 30, loader))
    );

    assert.equal(originCalls, 1, "Singleflight must collapse 10 concurrent misses into exactly 1 origin load");
    assert.equal(results.every((r) => r.value.leadsCount === 42), true);
    assert.equal(cache.breaker.getState(), "OPEN", "Circuit breaker must open after Redis failures");

    // Subsequent call must hit bounded local fallback with 0 extra origin calls
    const cachedRes = await cache.getOrLoad("summary:ten_chaos_a", 30, loader);
    assert.equal(cachedRes.source, "local");
    assert.equal(originCalls, 1);
  });

  // 4. Chaos Drill 2: Redis outage -> fail-safe local conservative rate-limit cap
  await runTest("4. Chaos Drill (Rate Limiter): Redis outage falls back to conservative local cap and enforces HTTP 429", async () => {
    const store = new FailSafeDistributedRateLimitStore(createBrokenRedisClient(), 0.5, {
      failureThreshold: 1,
    });

    const app = express();
    app.set("trust proxy", 1);
    app.get(
      "/chaos-limited",
      createRateLimiter({
        name: "chaos_api",
        windowMs: 60_000,
        maxRequests: 6, // 50% conservative local fallback cap = 3 requests
        distributedStore: store,
      }),
      (_req, res) => {
        res.json({ ok: true });
      }
    );

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as any).port;

    try {
      const statuses: number[] = [];
      let seenBackend = "";
      for (let i = 0; i < 5; i++) {
        const res = await fetch(`http://127.0.0.1:${port}/chaos-limited`);
        statuses.push(res.status);
        seenBackend = res.headers.get("x-ratelimit-backend") || seenBackend;
      }

      assert.deepEqual(statuses, [200, 200, 200, 429, 429]);
      assert.equal(seenBackend, "local_fallback");
      assert.equal(store.breaker.getState(), "OPEN");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  // 5. Chaos Drill 3: Redis + Firestore outage -> fail-closed auth & revocation
  await runTest("5. Chaos Drill (Auth/Revocation): Redis outage fails over to live Firestore, enforces revocation, and returns 503 if Firestore also fails", async () => {
    let firestoreHealthy = true;
    let currentMinUserVersion = 2;

    const verifier = new FailClosedAuthVersionVerifier(
      createBrokenRedisClient(),
      async () => {
        if (!firestoreHealthy) {
          throw new Error("Firestore unavailable");
        }
        return {
          minUserVersion: currentMinUserVersion,
          minTenantVersion: 1,
          memberStatus: "active",
          tenantStatus: "active",
        };
      },
      { failureThreshold: 1 }
    );

    // Valid token succeeds via live Firestore even while Redis is completely down
    const ok = await verifier.verifyAccess({
      tenantId: "ten_a",
      uid: "usr_1",
      tokenUserVersion: 2,
      tokenTenantVersion: 1,
    });
    assert.equal(ok.permitted, true);
    assert.equal(ok.source, "live_firestore");

    // Revoked user token (uVer < minUserVersion) is immediately rejected
    const revoked = await verifier.verifyAccess({
      tenantId: "ten_a",
      uid: "usr_1",
      tokenUserVersion: 1,
      tokenTenantVersion: 1,
    });
    assert.equal(revoked.permitted, false);
    assert.equal(revoked.reason, "USER_TOKEN_REVOKED");

    // Dual outage (Redis down + Firestore down) MUST fail closed with HTTP 503
    firestoreHealthy = false;
    await assert.rejects(
      () =>
        verifier.verifyAccess({
          tenantId: "ten_a",
          uid: "usr_1",
          tokenUserVersion: 2,
          tokenTenantVersion: 1,
        }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 503 &&
        err.code === "AUTH_BACKEND_UNAVAILABLE"
    );
  });

  // 6. Chaos Drill 4: Multi-agency concurrency & fenced lease safety (single lock owner)
  await runTest("6. Chaos Drill (Locks): 10 concurrent worker contenders yield exactly 1 winner and stale fencing token is rejected", async () => {
    const lockKey = `phase10_chaos_lock_${Date.now()}`;
    const attempts = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        FirestoreLeaseService.acquireLease({
          lockKey,
          ownerId: `worker_replica_${idx}`,
          ttlMs: 30_000,
        })
      )
    );

    const winners = attempts.filter((a) => a.acquired);
    assert.equal(winners.length, 1, "Exactly 1 contender must acquire the fenced Firestore lease");
    const winner = winners[0];
    assert.ok(winner.lease && winner.lease.fencingToken >= 1);

    // Stale fencing token from a zombie worker must be rejected with HTTP 409 StaleFencingTokenError
    await assert.rejects(
      () =>
        FirestoreLeaseService.assertValidFencingToken({
          lockKey,
          ownerId: winner.lease!.ownerId,
          fencingToken: winner.lease!.fencingToken - 1,
        }),
      (err: unknown) => err instanceof AppError && err.statusCode === 409
    );

    const released = await FirestoreLeaseService.releaseLease({
      lockKey,
      ownerId: winner.lease.ownerId,
      fencingToken: winner.lease.fencingToken,
    });
    assert.equal(released, true);
  });

  // 7. Stage B/C Terraform opt-in guardrails + Load/E2E/Report deliverables
  await runTest("7. Stage B/C Terraform module, k6 load script, multi-tab E2E spec, .env.example & report exist with all opt-in flags defaulting false", () => {
    const root = process.cwd();
    const stageBVars = fs.readFileSync(
      path.join(root, "infra", "terraform", "stage-b-optional", "variables.tf"),
      "utf8"
    );
    const stageBMain = fs.readFileSync(
      path.join(root, "infra", "terraform", "stage-b-optional", "main.tf"),
      "utf8"
    );
    const rootVars = fs.readFileSync(path.join(root, "infra", "terraform", "variables.tf"), "utf8");
    const k6Script = fs.readFileSync(path.join(root, "tests", "load", "k6_api-and-concurrency.js"), "utf8");
    const multiTabSpec = fs.readFileSync(path.join(root, "tests", "e2e", "pw_multi-tab-scale.spec.ts"), "utf8");
    const envExample = fs.readFileSync(path.join(root, ".env.example"), "utf8");
    const reportMd = fs.readFileSync(
      path.join(root, "docs", "architecture", "doc_phase10-scale-validation-report.md"),
      "utf8"
    );

    for (const flag of [
      "enable_redis",
      "enable_cdn",
      "enable_scrape_worker",
      "enable_ai_worker",
      "enable_media_worker",
      "enable_bigquery_billing_export",
    ]) {
      assert.match(
        stageBVars,
        new RegExp(`variable "${flag}"[\\s\\S]*?default\\s*=\\s*false`),
        `Stage B module flag ${flag} MUST default to false`
      );
      assert.match(
        rootVars,
        new RegExp(`variable "${flag}"[\\s\\S]*?default\\s*=\\s*false`),
        `Root Terraform flag ${flag} MUST default to false`
      );
    }

    assert.match(stageBMain, /google_redis_instance/);
    assert.match(stageBMain, /google_compute_backend_bucket/);
    assert.match(stageBMain, /INGRESS_TRAFFIC_INTERNAL_ONLY/);
    assert.match(k6Script, /p\(95\)<400/);
    assert.match(multiTabSpec, /runMultiTabScaleSpec/);
    assert.match(envExample, /STAGE_B_CANARY_PERCENT=0/);
    assert.match(reportMd, /Phase 0/);
    assert.match(reportMd, /Go\/No-Go/);
  });

  console.log("================================================================");
  console.log(`🎉 PHASE 10 SCALE & CHAOS SUMMARY: ${passed} passed, 0 failed`);
  console.log("================================================================");
}

main().catch((err) => {
  console.error("❌ Phase 10 test suite failed:", err);
  process.exit(1);
});
