import assert from "node:assert/strict";
import { HeavyWorkloadOrchestrator } from "../../server/workers/svc_heavy-workload-orchestrator";
import { SubscriptionRepository } from "../../src/core/subscription/repo_subscription";
import { PlanRepository } from "../../src/core/subscription/repo_plan";
import { PlanService } from "../../src/core/subscription/svc_plan";
import { QuotaService } from "../../src/core/subscription/svc_quota";
import { QuotaExceededError } from "../../src/core/errors/app_error";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runTests() {
  console.log("=== Running Isolated Per-Agency Workload Pool Tests ===");

  // Reset state before starting
  HeavyWorkloadOrchestrator.resetForTests();

  // --------------------------------------------------------------------------
  // 1. Fair-share round-robin scheduling (Noisy Neighbor Protection)
  // --------------------------------------------------------------------------
  {
    HeavyWorkloadOrchestrator.resetForTests();
    HeavyWorkloadOrchestrator.setPoolGlobalLimitForTests("media", 2);

    const completionOrder: string[] = [];

    // Agency A queues 4 slow media jobs (capped at 1 per tenant via override)
    const aJobs = [1, 2, 3, 4].map((idx) =>
      HeavyWorkloadOrchestrator.runJob(
        {
          pool: "media",
          tenantId: "ten_iso_a",
          operation: `agency-a-job-${idx}`,
          meterQuota: false,
          maxTenantPoolOverride: 1,
          timeoutMs: 3000,
        },
        async () => {
          await delay(40);
          completionOrder.push(`A${idx}`);
          return `A${idx}`;
        }
      )
    );

    // Give Agency A a head start to saturate its cap, then Agency B arrives
    await delay(10);
    const bJob = HeavyWorkloadOrchestrator.runJob(
      {
        pool: "media",
        tenantId: "ten_iso_b",
        operation: "agency-b-fast-job",
        meterQuota: false,
        maxTenantPoolOverride: 1,
        timeoutMs: 3000,
      },
      async () => {
        await delay(15);
        completionOrder.push("B1");
        return "B1";
      }
    );

    const [bRes, ...aRes] = await Promise.all([bJob, ...aJobs]);
    assert.equal(bRes, "B1");
    assert.deepEqual(aRes, ["A1", "A2", "A3", "A4"]);

    const bIdx = completionOrder.indexOf("B1");
    const a4Idx = completionOrder.indexOf("A4");
    assert.ok(
      bIdx >= 0 && bIdx < a4Idx,
      `Agency B must NOT wait behind Agency A's entire burst (order: ${completionOrder.join(",")})`
    );
    console.log("  [PASS] 1. Fair-share scheduling prevents noisy-neighbor starvation");
  }

  // --------------------------------------------------------------------------
  // 2. Cross-pool blast-radius isolation (scrape saturation != pdf blocking)
  // --------------------------------------------------------------------------
  {
    HeavyWorkloadOrchestrator.resetForTests();
    HeavyWorkloadOrchestrator.setPoolGlobalLimitForTests("scrape", 1);
    HeavyWorkloadOrchestrator.setPoolGlobalLimitForTests("pdf", 2);

    let releaseScrape!: () => void;
    const scrapeBlocker = new Promise<void>((resolve) => {
      releaseScrape = resolve;
    });

    const slowScrape = HeavyWorkloadOrchestrator.runJob(
      {
        pool: "scrape",
        tenantId: "ten_iso_scrape_heavy",
        operation: "slow-puppeteer-crawl",
        meterQuota: false,
        timeoutMs: 3000,
      },
      async () => {
        await scrapeBlocker;
        return "scrape-done";
      }
    );

    await delay(15);

    // While scrape pool is 100% saturated, another agency's PDF generation completes immediately
    const pdfStart = Date.now();
    const pdfRes = await HeavyWorkloadOrchestrator.runJob(
      {
        pool: "pdf",
        tenantId: "ten_iso_pdf_clean",
        operation: "contract-pdf-gen",
        meterQuota: false,
        timeoutMs: 3000,
      },
      async () => {
        await delay(10);
        return "pdf-ok";
      }
    );
    const pdfElapsed = Date.now() - pdfStart;
    assert.equal(pdfRes, "pdf-ok");
    assert.ok(pdfElapsed < 500, `PDF job should not be blocked by scrape saturation (${pdfElapsed}ms)`);

    releaseScrape();
    assert.equal(await slowScrape, "scrape-done");
    console.log("  [PASS] 2. Cross-pool isolation keeps PDF responsive during scrape saturation");
  }

  // --------------------------------------------------------------------------
  // 3. Per-agency circuit breaker isolation + Super Admin reset
  // --------------------------------------------------------------------------
  {
    HeavyWorkloadOrchestrator.resetForTests();
    HeavyWorkloadOrchestrator.setCircuitConfigForTests({
      threshold: 3,
      cooldownMs: 10_000,
      windowMs: 60_000,
    });

    // Trigger 3 consecutive 5xx/runtime errors for Agency A on scrape pool
    for (let i = 0; i < 3; i++) {
      await assert.rejects(
        () =>
          HeavyWorkloadOrchestrator.runJob(
            {
              pool: "scrape",
              tenantId: "ten_iso_broken",
              operation: "broken-target-crawl",
              meterQuota: false,
            },
            async () => {
              throw new Error("Simulated Chromium crash");
            }
          ),
        /Simulated Chromium crash/
      );
    }

    // 4th call for Agency A is immediately fast-failed by its isolated circuit breaker (503)
    await assert.rejects(
      () =>
        HeavyWorkloadOrchestrator.runJob(
          {
            pool: "scrape",
            tenantId: "ten_iso_broken",
            operation: "blocked-by-circuit",
            meterQuota: false,
          },
          async () => "should-not-run"
        ),
      (err: any) => err?.code === "AGENCY_CIRCUIT_OPEN" && err?.statusCode === 503
    );

    // Agency B on the exact same pool is COMPLETELY unaffected
    const healthyRes = await HeavyWorkloadOrchestrator.runJob(
      {
        pool: "scrape",
        tenantId: "ten_iso_healthy",
        operation: "healthy-agency-crawl",
        meterQuota: false,
      },
      async () => "healthy-ok"
    );
    assert.equal(healthyRes, "healthy-ok");

    // Agency A on a DIFFERENT pool (pdf) is ALSO unaffected
    const otherPoolRes = await HeavyWorkloadOrchestrator.runJob(
      {
        pool: "pdf",
        tenantId: "ten_iso_broken",
        operation: "pdf-still-works",
        meterQuota: false,
      },
      async () => "pdf-still-ok"
    );
    assert.equal(otherPoolRes, "pdf-still-ok");

    // Telemetry snapshot reflects open circuit for ten_iso_broken only
    const brokenSnap = HeavyWorkloadOrchestrator.getTenantWorkloadSnapshot("ten_iso_broken");
    assert.deepEqual(brokenSnap.openCircuits, ["scrape"]);

    // Super Admin 1-click reset restores Agency A immediately
    const resetResult = HeavyWorkloadOrchestrator.resetCircuit("ten_iso_broken");
    assert.deepEqual(resetResult.resetPools, ["scrape"]);

    const restoredRes = await HeavyWorkloadOrchestrator.runJob(
      {
        pool: "scrape",
        tenantId: "ten_iso_broken",
        operation: "restored-after-reset",
        meterQuota: false,
      },
      async () => "restored-ok"
    );
    assert.equal(restoredRes, "restored-ok");
    console.log("  [PASS] 3. Per-agency circuit breaker isolates failures and supports Super Admin reset");
  }

  // --------------------------------------------------------------------------
  // 4. Hard per-job timeout enforcement + immediate slot release
  // --------------------------------------------------------------------------
  {
    HeavyWorkloadOrchestrator.resetForTests();
    HeavyWorkloadOrchestrator.setPoolGlobalLimitForTests("ai", 1);

    await assert.rejects(
      () =>
        HeavyWorkloadOrchestrator.runJob(
          {
            pool: "ai",
            tenantId: "ten_iso_timeout",
            operation: "hung-ai-request",
            meterQuota: false,
            timeoutMs: 120,
          },
          async () => {
            await delay(1000);
            return "too-late";
          }
        ),
      (err: any) => err?.code === "WORKLOAD_JOB_TIMEOUT" && err?.statusCode === 504
    );

    // Slot must be released immediately so next job runs cleanly
    const afterTimeout = await HeavyWorkloadOrchestrator.runJob(
      {
        pool: "ai",
        tenantId: "ten_iso_timeout",
        operation: "next-ai-request",
        meterQuota: false,
        timeoutMs: 1000,
      },
      async () => "recovered-slot"
    );
    assert.equal(afterTimeout, "recovered-slot");

    const aiPoolSnap = HeavyWorkloadOrchestrator.getPoolSnapshots().find((p) => p.pool === "ai");
    assert.equal(aiPoolSnap?.active, 0);
    assert.equal(aiPoolSnap?.timedOut, 1);
    console.log("  [PASS] 4. Hard per-job timeout returns 504 and frees slot immediately");
  }

  // --------------------------------------------------------------------------
  // 5. Re-entrant same-pool/same-tenant safety (no deadlock on cap=1)
  // --------------------------------------------------------------------------
  {
    HeavyWorkloadOrchestrator.resetForTests();
    HeavyWorkloadOrchestrator.setPoolGlobalLimitForTests("scrape", 1);

    const nestedResult = await HeavyWorkloadOrchestrator.runJob(
      {
        pool: "scrape",
        tenantId: "ten_iso_reentrant",
        operation: "outer-crawl",
        meterQuota: false,
        maxTenantPoolOverride: 1,
        timeoutMs: 2000,
      },
      async () => {
        const inner = await HeavyWorkloadOrchestrator.runJob(
          {
            pool: "scrape",
            tenantId: "ten_iso_reentrant",
            operation: "inner-olx-phone-reveal",
            meterQuota: false,
            maxTenantPoolOverride: 1,
            timeoutMs: 2000,
          },
          async () => "0722111222"
        );
        return `crawled:${inner}`;
      }
    );

    assert.equal(nestedResult, "crawled:0722111222");
    console.log("  [PASS] 5. Re-entrant same-pool/same-tenant call completes without deadlock");
  }

  // --------------------------------------------------------------------------
  // 6. Subscription plan workload limits + monthly quota enforcement
  // --------------------------------------------------------------------------
  {
    HeavyWorkloadOrchestrator.resetForTests();

    const planId = `plan_test_iso_${Date.now()}`;
    const customPlan = PlanService.createPlan({
      id: planId,
      name: "Test Isolation Plan",
      displayName: "Test Isolation Plan",
      priceMonthly: 19,
      priceAnnual: 190,
      quotas: {
        maxAgents: 2,
        maxProperties: 50,
        maxLeads: 100,
        storageMb: 256,
        monthlyAiTokens: 50_000,
        monthlyAiRequests: 100,
        maxConcurrentJobs: 3,
        maxConcurrentScrapes: 1,
        monthlyScrapes: 2,
        monthlyImageJobs: 5,
        monthlyPdfJobs: 3,
        jobTimeoutSec: 30,
      },
      features: ["Workeri izolați per agenție"],
      status: "active",
    });

    const tenantId = `ten_iso_quota_${Date.now()}`;
    const nowIso = new Date().toISOString();
    SubscriptionRepository.save({
      id: `sub_${tenantId}`,
      tenantId,
      planId: customPlan.id,
      status: "active",
      billingInterval: "month",
      currentPeriodStart: nowIso,
      currentPeriodEnd: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
      trialEnd: null,
      cancelAtPeriodEnd: false,
      cancelledAt: null,
      suspendedAt: null,
      suspendedReason: null,
      gracePeriodEnd: null,
      activeAddons: [],
      provider: "mock",
      providerSubscriptionId: null,
      providerCustomerId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    const effective = QuotaService.getEffectiveWorkloadLimits(tenantId);
    assert.equal(effective.maxConcurrentJobs, 3);
    assert.equal(effective.maxConcurrentScrapes, 1);
    assert.equal(effective.monthlyScrapes, 2);
    assert.equal(effective.monthlyImageJobs, 5);
    assert.equal(effective.monthlyPdfJobs, 3);
    assert.equal(effective.jobTimeoutSec, 30);

    // Run 2 scrapes -> both succeed and meter quota
    for (let i = 1; i <= 2; i++) {
      const r = await HeavyWorkloadOrchestrator.runJob(
        {
          pool: "scrape",
          tenantId,
          operation: `metered-scrape-${i}`,
          meterQuota: true,
        },
        async () => `ok-${i}`
      );
      assert.equal(r, `ok-${i}`);
    }

    // 3rd scrape must fail with QuotaExceededError (429) because monthlyScrapes = 2
    await assert.rejects(
      () =>
        HeavyWorkloadOrchestrator.runJob(
          {
            pool: "scrape",
            tenantId,
            operation: "over-quota-scrape",
            meterQuota: true,
          },
          async () => "should-not-execute"
        ),
      (err: any) => err instanceof QuotaExceededError || err?.statusCode === 429
    );

    // Verify usage & entitlements surface the metered scrape count accurately
    const entitlements = QuotaService.getTenantEntitlements(tenantId);
    assert.equal(entitlements.currentUsage.scrapeJobs, 2);
    assert.equal(entitlements.effectiveQuotas.monthlyScrapes, 2);
    assert.equal(entitlements.remainingQuotas.scrapeJobs, 0);

    // Clean up test plan/subscription state in test store
    PlanRepository.resetDefaults();
    SubscriptionRepository.resetDefaults();
    console.log("  [PASS] 6. Subscription plan workload limits and monthly quota caps enforced");
  }

  HeavyWorkloadOrchestrator.resetForTests();
  console.log("=== ALL ISOLATED WORKLOAD TESTS PASSED ===");
}

runTests().catch((err) => {
  console.error("Workload isolation tests failed:", err);
  process.exit(1);
});
