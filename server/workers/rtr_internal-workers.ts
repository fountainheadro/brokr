import { Router } from "express";
import { requireWorkerOidc } from "../middleware/mw_worker-oidc";
import { mwAuthentication } from "../middleware/mw_authentication";
import { mwPlatformAuthorization } from "../middleware/mw_platform-authorization";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { FirestoreLeaseService } from "../../src/core/jobs/svc_firestore-lease";
import {
  TransactionalOutboxService,
  type OutboxEventStatus,
} from "../../src/core/jobs/svc_transactional-outbox";
import { ScrapeWorkerService } from "../scraping/svc_scrape-worker";
import {
  ALL_WORKLOAD_POOLS,
  HeavyWorkloadOrchestrator,
  type WorkloadPool,
} from "./svc_heavy-workload-orchestrator";
import { runViewingRemindersTick } from "../background-notifications";
import { createSuccessResponse, createErrorResponse } from "../../src/core/api/api_response";
import { AppError } from "../../src/core/errors/app_error";
import { isFullAgencyAdminRole } from "../../src/core/tenancy/svc_rbac";
import { SubscriptionLifecycleService } from "../../src/core/subscription/svc_subscription-lifecycle";

/**
 * Internal worker endpoints invoked exclusively by Google Cloud Scheduler and Cloud Tasks.
 * Every route requires a cryptographically verified RS256 Google OIDC token matching
 * WORKER_OIDC_AUDIENCE and WORKER_OIDC_ALLOWED_EMAILS (fails closed with HTTP 403).
 */
export const internalWorkersRouter = Router();
internalWorkersRouter.use(requireWorkerOidc());

internalWorkersRouter.post("/viewing-reminders", async (req, res) => {
  const triggeredBy = req.workerIdentity?.email || "cloud_scheduler";
  const run = await TransactionalOutboxService.recordJobRunStart({
    jobName: "viewing_reminders",
    tenantId: "platform",
    triggeredBy,
  });

  try {
    const result = await runViewingRemindersTick({
      ownerId: `oidc:${triggeredBy}:${run.id}`,
    });
    await TransactionalOutboxService.recordJobRunFinish(run, {
      status: result.executed ? "completed" : "skipped_lease",
      summary: {
        fencingToken: result.fencingToken ?? null,
        evaluatedViewings: result.evaluatedViewings,
        dispatchedCount: result.dispatchedCount,
        deduplicatedCount: result.deduplicatedCount,
        skippedReason: result.skippedReason || null,
      },
    });
    res.json(createSuccessResponse({ runId: run.id, ...result }));
  } catch (err: any) {
    await TransactionalOutboxService.recordJobRunFinish(run, {
      status: "failed",
      errorMessage: err?.message || "Viewing reminders worker failed",
    });
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare worker notificări."));
  }
});

internalWorkersRouter.post("/outbox-dispatch", async (req, res) => {
  const triggeredBy = req.workerIdentity?.email || "cloud_tasks";
  const limit = Number(req.body?.limit || 25);
  const maxPerTenant = Number(req.body?.maxPerTenant || 2);

  const run = await TransactionalOutboxService.recordJobRunStart({
    jobName: "outbox_dispatch",
    tenantId: "platform",
    triggeredBy,
  });

  try {
    const leaseOutcome = await FirestoreLeaseService.withLease(
      {
        lockKey: "worker:outbox-dispatch",
        ownerId: `oidc:${triggeredBy}:${run.id}`,
        ttlMs: 55_000,
      },
      async (lease) => {
        const stats = await TransactionalOutboxService.processDueEvents({
          limit,
          maxPerTenant,
        });
        return { fencingToken: lease.fencingToken, ...stats };
      }
    );

    if (!leaseOutcome.executed) {
      await TransactionalOutboxService.recordJobRunFinish(run, {
        status: "skipped_lease",
        summary: { reason: leaseOutcome.reason },
      });
      res.json(
        createSuccessResponse({
          runId: run.id,
          executed: false,
          skippedReason: leaseOutcome.reason,
        })
      );
      return;
    }

    await TransactionalOutboxService.recordJobRunFinish(run, {
      status: "completed",
      summary: leaseOutcome.result,
    });
    res.json(
      createSuccessResponse({
        runId: run.id,
        executed: true,
        ...leaseOutcome.result,
      })
    );
  } catch (err: any) {
    await TransactionalOutboxService.recordJobRunFinish(run, {
      status: "failed",
      errorMessage: err?.message || "Outbox dispatch failed",
    });
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare worker outbox."));
  }
});

internalWorkersRouter.post("/platform-auto-crawl", async (req, res) => {
  try {
    const triggeredBy = req.workerIdentity?.email || "cloud_scheduler";
    const result = await ScrapeWorkerService.executePlatformAutoCrawlJob({
      triggeredBy,
      force: Boolean(req.body?.force),
    });
    res.json(createSuccessResponse(result));
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare worker auto-crawl."));
  }
});

internalWorkersRouter.post("/agency-market-auto-import", async (req, res) => {
  try {
    const triggeredBy = req.workerIdentity?.email || "cloud_scheduler";
    const tenantId =
      typeof req.body?.tenantId === "string" && req.body.tenantId.trim()
        ? req.body.tenantId.trim()
        : undefined;
    const result = await ScrapeWorkerService.executeAgencyMarketAutoImportJob({
      tenantId,
      triggeredBy,
      force: Boolean(req.body?.force),
    });
    res.json(createSuccessResponse(result));
  } catch (err: any) {
    res
      .status(500)
      .json(
        createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare worker auto-import agenție.")
      );
  }
});

/**
 * Dedicated OIDC-protected subscription lifecycle worker (trial warnings, past_due grace, suspension).
 */
internalWorkersRouter.post("/subscription-lifecycle", async (req, res) => {
  const triggeredBy = req.workerIdentity?.email || "cloud_scheduler";
  const run = await TransactionalOutboxService.recordJobRunStart({
    jobName: "subscription_lifecycle_sweep",
    tenantId: "platform",
    triggeredBy,
  });

  try {
    const leaseOutcome = await FirestoreLeaseService.withLease(
      {
        lockKey: "worker:subscription-lifecycle",
        ownerId: `oidc:${triggeredBy}:${run.id}`,
        ttlMs: 120_000,
      },
      async (lease) => {
        const sweep = await SubscriptionLifecycleService.runLifecycleSweepAsync(triggeredBy);
        return { fencingToken: lease.fencingToken, ...sweep };
      }
    );

    if (!leaseOutcome.executed) {
      await TransactionalOutboxService.recordJobRunFinish(run, {
        status: "skipped_lease",
        summary: { reason: leaseOutcome.reason },
      });
      res.json(createSuccessResponse({ runId: run.id, executed: false, skippedReason: leaseOutcome.reason }));
      return;
    }

    await TransactionalOutboxService.recordJobRunFinish(run, {
      status: "completed",
      summary: {
        evaluatedCount: leaseOutcome.result.evaluatedCount,
        trialWarningsSentCount: leaseOutcome.result.trialWarningsSentCount,
        movedToPastDueCount: leaseOutcome.result.movedToPastDueCount,
        suspendedCount: leaseOutcome.result.suspendedCount,
      },
    });

    res.json(createSuccessResponse({ runId: run.id, executed: true, ...leaseOutcome.result }));
  } catch (err: any) {
    await TransactionalOutboxService.recordJobRunFinish(run, {
      status: "failed",
      errorMessage: err?.message || "Subscription lifecycle worker failed",
    });
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare worker ciclu de viață abonamente."));
  }
});

/**
 * Unified Stage A automation dispatcher called by a single Cloud Scheduler job so total
 * Cloud Scheduler jobs stay strictly within GCP's 3 free jobs/month limit ($0/mo).
 */
internalWorkersRouter.post("/automation-dispatch", async (req, res) => {
  const triggeredBy = req.workerIdentity?.email || "cloud_scheduler";
  try {
    const outboxLease = await FirestoreLeaseService.withLease(
      {
        lockKey: "worker:outbox-dispatch",
        ownerId: `oidc:${triggeredBy}:dispatch`,
        ttlMs: 55_000,
      },
      async () => TransactionalOutboxService.processDueEvents({ limit: 25, maxPerTenant: 2 })
    );

    const lifecycleLease = await FirestoreLeaseService.withLease(
      {
        lockKey: "worker:subscription-lifecycle",
        ownerId: `oidc:${triggeredBy}:dispatch`,
        ttlMs: 120_000,
      },
      async () => SubscriptionLifecycleService.runLifecycleSweepAsync(triggeredBy)
    );

    const crawl = await ScrapeWorkerService.executePlatformAutoCrawlJob({
      triggeredBy,
      force: Boolean(req.body?.forceCrawl),
    });

    const agencyImport = await ScrapeWorkerService.executeAgencyMarketAutoImportJob({
      triggeredBy,
      force: Boolean(req.body?.forceAgencyImport),
    });

    res.json(
      createSuccessResponse({
        outbox: outboxLease.executed
          ? { executed: true, ...outboxLease.result }
          : { executed: false, skippedReason: outboxLease.reason },
        subscriptionLifecycle: lifecycleLease.executed
          ? { executed: true, ...lifecycleLease.result }
          : { executed: false, skippedReason: lifecycleLease.reason },
        platformAutoCrawl: crawl,
        agencyMarketAutoImport: agencyImport,
      })
    );
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare automation-dispatch."));
  }
});

/**
 * Operational inspection & manual DLQ replay routes for Super Admin and Agency Admins.
 */
export const workerAdminRouter = Router();

workerAdminRouter.get("/status", mwAuthentication, mwPlatformAuthorization, (_req, res) => {
  res.json(
    createSuccessResponse({
      outboxStats: TransactionalOutboxService.getOutboxStats(),
      scrapeConcurrency: ScrapeWorkerService.getConcurrencyStats(),
      workloadPools: HeavyWorkloadOrchestrator.getPoolSnapshots(),
      recentWorkloadFailures: HeavyWorkloadOrchestrator.getRecentFailures(25),
      activeLeases: FirestoreLeaseService.listLeases().slice(0, 25),
      recentRuns: TransactionalOutboxService.listJobRuns({ limit: 25 }),
    })
  );
});

workerAdminRouter.post(
  "/circuit/:tenantId/reset",
  mwAuthentication,
  mwPlatformAuthorization,
  (req, res) => {
    const tenantId = String(req.params.tenantId || "").trim();
    if (!tenantId) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "tenantId lipsește."));
      return;
    }
    const rawPool = typeof req.body?.pool === "string" ? req.body.pool.trim() : "";
    const pool = ALL_WORKLOAD_POOLS.includes(rawPool as WorkloadPool)
      ? (rawPool as WorkloadPool)
      : undefined;
    const result = HeavyWorkloadOrchestrator.resetCircuit(tenantId, pool);
    res.json(
      createSuccessResponse({
        tenantId,
        resetPools: result.resetPools,
        workload: HeavyWorkloadOrchestrator.getTenantWorkloadSnapshot(tenantId),
      })
    );
  }
);

workerAdminRouter.get("/outbox", mwAuthentication, mwPlatformAuthorization, (req, res) => {
  const rawStatus = typeof req.query.status === "string" ? req.query.status : undefined;
  const allowedStatuses: OutboxEventStatus[] = [
    "pending",
    "processing",
    "completed",
    "retryable",
    "dead_letter",
  ];
  const status =
    rawStatus && allowedStatuses.includes(rawStatus as OutboxEventStatus)
      ? (rawStatus as OutboxEventStatus)
      : undefined;
  const tenantId = typeof req.query.tenantId === "string" ? req.query.tenantId : undefined;
  const limit = Number(req.query.limit || 50);

  res.json(
    createSuccessResponse({
      events: TransactionalOutboxService.listEvents({
        status,
        tenantId,
        limit: Number.isFinite(limit) ? Math.min(200, Math.max(1, limit)) : 50,
      }),
      stats: TransactionalOutboxService.getOutboxStats(),
    })
  );
});

workerAdminRouter.post(
  "/outbox/:eventId/replay",
  mwAuthentication,
  mwPlatformAuthorization,
  async (req, res) => {
    try {
      const eventId = String(req.params.eventId || "").trim();
      const replayedBy = req.authUser?.email || req.authUser?.uid || "super_admin";
      const event = await TransactionalOutboxService.replayDeadLetterEvent({
        eventId,
        replayedBy,
      });
      res.json(createSuccessResponse({ event }));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la reluare outbox."));
    }
  }
);

workerAdminRouter.get("/runs", mwAuthentication, mwPlatformAuthorization, (req, res) => {
  const jobName = typeof req.query.jobName === "string" ? req.query.jobName : undefined;
  const tenantId = typeof req.query.tenantId === "string" ? req.query.tenantId : undefined;
  const limit = Number(req.query.limit || 50);

  res.json(
    createSuccessResponse({
      runs: TransactionalOutboxService.listJobRuns({
        jobName,
        tenantId,
        limit: Number.isFinite(limit) ? Math.min(200, Math.max(1, limit)) : 50,
      }),
    })
  );
});

workerAdminRouter.post(
  "/agency/market-auto-import/run",
  ...requireTenantContext,
  async (req, res) => {
    const ctx = req.tenantContext!;
    if (!isFullAgencyAdminRole(ctx.role)) {
      res
        .status(403)
        .json(
          createErrorResponse(
            "FORBIDDEN",
            "Doar Administratorul agenției poate declanșa manual auto-importul din Piața Imobiliară."
          )
        );
      return;
    }

    try {
      const result = await ScrapeWorkerService.executeAgencyMarketAutoImportJob({
        tenantId: ctx.tenantId,
        triggeredBy: req.authUser?.email || req.authUser?.uid || "administrator",
        force: true,
      });
      res.json(createSuccessResponse(result));
    } catch (err: any) {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la rulare manuală."));
    }
  }
);
