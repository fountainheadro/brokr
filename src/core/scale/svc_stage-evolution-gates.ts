/**
 * Phase 10 — Stage B/C Objective Upgrade Trigger Engine & Unit-Economics Evaluator.
 *
 * Evaluates measured operational telemetry against the objective thresholds defined
 * in the BROKR Scalability Roadmap (Section 4), producing auditable GO / MONITOR / DEFER
 * decisions so Stage B/C infrastructure (Redis, CDN, separate Cloud Run workers,
 * Dedicated Search, Multi-Region) is never provisioned prematurely.
 */

export type UpgradeStage = "stage_a" | "stage_b" | "stage_c";
export type GateDecision = "DEFER" | "MONITOR" | "GO";

export interface MeasuredScaleMetrics {
  /** Number of active agencies currently live */
  activeAgencies: number;
  /** Sustained concurrent Cloud Run instances observed over peak window */
  sustainedCloudRunInstances: number;
  /** Core API HTTP p95 latency in milliseconds */
  coreApiP95Ms: number;
  /** Core API HTTP p95 latency during active scraping bursts in milliseconds */
  coreApiP95DuringScrapeMs: number;
  /** Container OOM restarts recorded in the past 7 days */
  oomRestartsPerWeek: number;
  /** Daily Puppeteer scraping volume across all agencies */
  scrapesPerDay: number;
  /** Daily image transforms executed (WebP/OG/thumbnails) */
  imageTransformsPerDay: number;
  /** Daily async AI jobs processed */
  asyncAiJobsPerDay: number;
  /** Max observed Cloud Tasks queue wait latency in seconds */
  queueWaitP95Seconds: number;
  /** Measured monthly Firestore metadata/membership read spend (USD) */
  monthlyFirestoreMetadataReadUsd: number;
  /** Documented multi-instance rate-limit drift or abuse incidents */
  multiInstanceRateLimitIncidents: number;
  /** Monthly public share & gallery egress in GiB */
  publicMediaEgressGibPerMonth: number;
  /** Monthly public share & OpenGraph views */
  publicShareViewsPerMonth: number;
  /** Largest single agency active records count (leads + properties) */
  maxAgencyActiveRecords: number;
  /** Client search p95 latency in milliseconds */
  clientSearchP95Ms: number;
  /** Active agencies located outside Europe with RTT > 300ms */
  nonEuAgenciesWithHighRtt: number;
  /** Measured total monthly GCP cloud infrastructure spend (USD) */
  monthlyCloudSpendUsd: number;
  /** Whether a commercial >= 99.9% HA SLA contract is active */
  hasEnterpriseHaSla: boolean;
}

export interface UpgradeGateEvaluation {
  id:
    | "dedicated_scrape_worker"
    | "dedicated_ai_media_workers"
    | "memorystore_redis_basic"
    | "memorystore_redis_ha"
    | "cloud_cdn_https_lb"
    | "dedicated_search_engine"
    | "multi_region_deployment"
    | "advanced_monitoring_bigquery";
  component: string;
  targetStage: UpgradeStage;
  decision: GateDecision;
  terraformFlag: string | null;
  estimatedAddedMonthlyCostUsd: string;
  firedTriggers: string[];
  watchingSignals: string[];
  rationale: string;
}

export interface Phase0BaselineComparison {
  baselineCapturedAt: string;
  metrics: Array<{
    metric: string;
    phase0Baseline: string;
    postStageATargetOrMeasured: string;
    improvementSummary: string;
  }>;
}

export interface UnitEconomicsSummary {
  activeAgencies: number;
  monthlyCloudSpendUsd: number;
  costPerAgencyUsd: number;
  stageABudgetCeilingPerAgencyUsd: number;
  withinStageABudget: boolean;
  recommendedInfrastructureStage: UpgradeStage;
}

export interface ScaleReadinessReport {
  evaluatedAt: string;
  metrics: MeasuredScaleMetrics;
  gates: UpgradeGateEvaluation[];
  goCount: number;
  monitorCount: number;
  deferCount: number;
  unitEconomics: UnitEconomicsSummary;
  baselineComparison: Phase0BaselineComparison;
}

/**
 * Default measured Stage A pilot metrics representing 1–2 healthy pilot agencies
 * (all Stage B/C gates evaluate to DEFER with zero premature spend).
 */
export const DEFAULT_PILOT_METRICS: MeasuredScaleMetrics = {
  activeAgencies: 2,
  sustainedCloudRunInstances: 1,
  coreApiP95Ms: 145,
  coreApiP95DuringScrapeMs: 210,
  oomRestartsPerWeek: 0,
  scrapesPerDay: 24,
  imageTransformsPerDay: 85,
  asyncAiJobsPerDay: 40,
  queueWaitP95Seconds: 3,
  monthlyFirestoreMetadataReadUsd: 2.5,
  multiInstanceRateLimitIncidents: 0,
  publicMediaEgressGibPerMonth: 12,
  publicShareViewsPerMonth: 1800,
  maxAgencyActiveRecords: 320,
  clientSearchP95Ms: 28,
  nonEuAgenciesWithHighRtt: 0,
  monthlyCloudSpendUsd: 18,
  hasEnterpriseHaSla: false,
};

export const PHASE0_BASELINE_COMPARISON: Phase0BaselineComparison = {
  baselineCapturedAt: "Phase 0 Baseline (doc_phase0-baseline-report.md)",
  metrics: [
    {
      metric: "Firestore Listeners per Browser Tab",
      phase0Baseline: "11–12 overlapping listeners / tab",
      postStageATargetOrMeasured: "1 shared ref-counted listener per active slice + IndexedDB cache",
      improvementSummary: "~75%–90% fewer redundant snapshot subscriptions per tab",
    },
    {
      metric: "List View Document Payload (50 leads)",
      phase0Baseline: "~750 KB – 2.5 MB (15–50 KB full doc × 50)",
      postStageATargetOrMeasured: "≤ 100 KB (~1.6–2.0 KB LeadSummary × 50)",
      improvementSummary: "90%–95% payload reduction & 2×–4× lower Firestore Enterprise RU",
    },
    {
      metric: "Firestore Rules Lookups per Request",
      phase0Baseline: "3 lookups (exists + get tenant + get user)",
      postStageATargetOrMeasured: "2 lookups (redundant exists() removed) + optional custom claims fast-path",
      improvementSummary: "33% immediate rules read reduction with fail-closed revocation",
    },
    {
      metric: "Media Storage & OG/Thumbnail Transforms",
      phase0Baseline: "Ephemeral ./public/uploads + RAM Maps (re-transformed on restart)",
      postStageATargetOrMeasured: "Persistent GCS content-hashed originals + w=400/w=1200 WebP + OG JPEG",
      improvementSummary: "0 local disk writes & 0 repeated Jimp transforms across cold restarts",
    },
    {
      metric: "Scheduled Automation & Notifications",
      phase0Baseline: "Browser setInterval + uncoordinated server RAM interval",
      postStageATargetOrMeasured: "Cloud Scheduler (3 free jobs) + OIDC workers + fenced Firestore leases + Outbox",
      improvementSummary: "Zero duplicate push/import runs across multi-instance Cloud Run",
    },
    {
      metric: "Stage A Monthly Fixed Infra Overhead",
      phase0Baseline: "Premature Redis/CDN/multi-service draft: ~$110+/mo fixed",
      postStageATargetOrMeasured: "Single Cloud Run (min=0) + GCS + Free Scheduler/Tasks: ~$12–$40/mo total",
      improvementSummary: "Saves ~$75–$100/mo during 1–2 agency pilot until real triggers fire",
    },
  ],
};

function evaluateDecision(fired: string[], watching: string[]): GateDecision {
  if (fired.length > 0) return "GO";
  if (watching.length > 0) return "MONITOR";
  return "DEFER";
}

/**
 * Evaluates all Stage B & Stage C infrastructure upgrade gates strictly from
 * measured operational metrics.
 */
export function evaluateStageEvolutionGates(
  input: Partial<MeasuredScaleMetrics> = {}
): ScaleReadinessReport {
  const m: MeasuredScaleMetrics = { ...DEFAULT_PILOT_METRICS, ...input };
  const gates: UpgradeGateEvaluation[] = [];

  // 1. Dedicated Scrape Worker (Cloud Run)
  {
    const fired: string[] = [];
    const watching: string[] = [];
    const latencyRatio = m.coreApiP95Ms > 0 ? m.coreApiP95DuringScrapeMs / m.coreApiP95Ms : 1;
    if (latencyRatio >= 2) {
      fired.push(`Core API p95 degrades ${latencyRatio.toFixed(1)}x during scraping (>= 2.0x)`);
    } else if (latencyRatio >= 1.5) {
      watching.push(`Core API p95 scrape ratio is ${latencyRatio.toFixed(1)}x (watch >= 1.5x)`);
    }
    if (m.oomRestartsPerWeek > 1) {
      fired.push(`${m.oomRestartsPerWeek} OOM restarts/week (> 1/week)`);
    } else if (m.oomRestartsPerWeek === 1) {
      watching.push("1 OOM restart/week recorded");
    }
    if (m.scrapesPerDay >= 100) {
      fired.push(`${m.scrapesPerDay} scrapes/day (>= 100/day)`);
    } else if (m.scrapesPerDay >= 70) {
      watching.push(`${m.scrapesPerDay} scrapes/day approaching 100/day`);
    }

    gates.push({
      id: "dedicated_scrape_worker",
      component: "Dedicated Scrape Worker (Cloud Run)",
      targetStage: "stage_b",
      decision: evaluateDecision(fired, watching),
      terraformFlag: "enable_scrape_worker",
      estimatedAddedMonthlyCostUsd: "$5–$25/mo (scale-to-zero)",
      firedTriggers: fired,
      watchingSignals: watching,
      rationale:
        fired.length > 0
          ? "Isolate Puppeteer Chromium RAM spikes from interactive CRM API traffic."
          : "In-process concurrency-capped Puppeteer (max 2 browsers) remains sufficient.",
    });
  }

  // 2. Dedicated AI & Media Workers (Cloud Run)
  {
    const fired: string[] = [];
    const watching: string[] = [];
    if (m.imageTransformsPerDay > 2000 && m.queueWaitP95Seconds > 30) {
      fired.push(`${m.imageTransformsPerDay} image transforms/day with ${m.queueWaitP95Seconds}s queue wait`);
    } else if (m.imageTransformsPerDay >= 1400) {
      watching.push(`${m.imageTransformsPerDay} image transforms/day approaching 2,000/day`);
    }
    if (m.asyncAiJobsPerDay > 1000 && m.queueWaitP95Seconds > 30) {
      fired.push(`${m.asyncAiJobsPerDay} async AI jobs/day with ${m.queueWaitP95Seconds}s queue wait`);
    } else if (m.asyncAiJobsPerDay >= 700) {
      watching.push(`${m.asyncAiJobsPerDay} async AI jobs/day approaching 1,000/day`);
    }

    gates.push({
      id: "dedicated_ai_media_workers",
      component: "Dedicated AI & Media Workers (Separate Cloud Run Services)",
      targetStage: "stage_b",
      decision: evaluateDecision(fired, watching),
      terraformFlag: "enable_ai_worker / enable_media_worker",
      estimatedAddedMonthlyCostUsd: "$5–$20/mo each (scale-to-zero)",
      firedTriggers: fired,
      watchingSignals: watching,
      rationale:
        fired.length > 0
          ? "Split I/O-bound Gemini jobs and CPU/RAM-bound image transforms onto separate worker services."
          : "Isolated internal worker routes + Cloud Tasks queue handle current volume cleanly.",
    });
  }

  // 3. Memorystore Redis (Basic 1 GB)
  {
    const fired: string[] = [];
    const watching: string[] = [];
    if (m.sustainedCloudRunInstances >= 3 && m.monthlyFirestoreMetadataReadUsd > 40) {
      fired.push(
        `${m.sustainedCloudRunInstances} sustained replicas + $${m.monthlyFirestoreMetadataReadUsd}/mo metadata read spend (> $40/mo)`
      );
    } else if (m.sustainedCloudRunInstances >= 2 && m.monthlyFirestoreMetadataReadUsd >= 25) {
      watching.push(
        `${m.sustainedCloudRunInstances} replicas & $${m.monthlyFirestoreMetadataReadUsd}/mo metadata reads`
      );
    }
    if (m.sustainedCloudRunInstances >= 3 && m.multiInstanceRateLimitIncidents > 0) {
      fired.push(
        `${m.multiInstanceRateLimitIncidents} documented multi-instance rate-limit drift incidents across ${m.sustainedCloudRunInstances} replicas`
      );
    }

    gates.push({
      id: "memorystore_redis_basic",
      component: "Memorystore Redis (Basic 1 GB + Direct VPC Egress)",
      targetStage: "stage_b",
      decision: evaluateDecision(fired, watching),
      terraformFlag: "enable_redis",
      estimatedAddedMonthlyCostUsd: "~$36–$40/mo (+ $0 Direct VPC Egress)",
      firedTriggers: fired,
      watchingSignals: watching,
      rationale:
        fired.length > 0
          ? "Deploy Basic Redis with fail-open cache, fail-safe rate-limit fallback, and fail-closed live Firestore auth."
          : "Per-instance bounded caches, local sliding-window rate limits, and Firestore leases keep fixed cost at $0.",
    });
  }

  // 4. Memorystore Redis HA (Standard 1 GB+)
  {
    const fired: string[] = [];
    const watching: string[] = [];
    if (m.hasEnterpriseHaSla || m.activeAgencies >= 20) {
      fired.push(
        m.hasEnterpriseHaSla
          ? "Active commercial >= 99.9% HA SLA requires automatic Redis primary failover"
          : `${m.activeAgencies} active agencies (>= 20 agency HA threshold)`
      );
    } else if (m.activeAgencies >= 12) {
      watching.push(`${m.activeAgencies} active agencies approaching 20-agency HA threshold`);
    }

    gates.push({
      id: "memorystore_redis_ha",
      component: "Memorystore Redis HA (Standard Tier Multi-Zone)",
      targetStage: "stage_c",
      decision: evaluateDecision(fired, watching),
      terraformFlag: "redis_tier = \"STANDARD_HA\"",
      estimatedAddedMonthlyCostUsd: "~$72–$80/mo",
      firedTriggers: fired,
      watchingSignals: watching,
      rationale:
        fired.length > 0
          ? "Upgrade Redis to STANDARD_HA to eliminate maintenance failover latency spikes."
          : "Deferred until Stage C (>= 20 agencies or contracted >= 99.9% SLA).",
    });
  }

  // 5. Cloud CDN + Global External HTTPS Load Balancer
  {
    const fired: string[] = [];
    const watching: string[] = [];
    if (m.publicMediaEgressGibPerMonth > 200) {
      fired.push(`${m.publicMediaEgressGibPerMonth} GiB/mo public egress (> 200 GiB/mo)`);
    } else if (m.publicMediaEgressGibPerMonth >= 150) {
      watching.push(`${m.publicMediaEgressGibPerMonth} GiB/mo public egress approaching 200 GiB/mo`);
    }
    if (m.publicShareViewsPerMonth > 50000) {
      fired.push(`${m.publicShareViewsPerMonth} public share/OG views/mo (> 50,000/mo)`);
    } else if (m.publicShareViewsPerMonth >= 35000) {
      watching.push(`${m.publicShareViewsPerMonth} public share views/mo approaching 50,000/mo`);
    }

    gates.push({
      id: "cloud_cdn_https_lb",
      component: "Cloud CDN + Global External HTTPS Load Balancer",
      targetStage: "stage_b",
      decision: evaluateDecision(fired, watching),
      terraformFlag: "enable_cdn",
      estimatedAddedMonthlyCostUsd: "~$18.25/mo fixed + $0.08/GiB egress",
      firedTriggers: fired,
      watchingSignals: watching,
      rationale:
        fired.length > 0
          ? "Enable Cloud CDN backend bucket + set MEDIA_CDN_BASE_URL to offload public media egress."
          : "Direct GCS immutable Cache-Control URLs avoid the $18.25/mo fixed Load Balancer fee.",
    });
  }

  // 6. Dedicated Search Engine (Typesense / Meilisearch)
  {
    const fired: string[] = [];
    const watching: string[] = [];
    if (m.maxAgencyActiveRecords >= 5000) {
      fired.push(`Largest agency has ${m.maxAgencyActiveRecords} active records (>= 5,000)`);
    } else if (m.maxAgencyActiveRecords >= 3500) {
      watching.push(`Largest agency has ${m.maxAgencyActiveRecords} active records approaching 5,000`);
    }
    if (m.clientSearchP95Ms > 300) {
      fired.push(`Client search p95 latency ${m.clientSearchP95Ms}ms (> 300ms)`);
    } else if (m.clientSearchP95Ms >= 200) {
      watching.push(`Client search p95 latency ${m.clientSearchP95Ms}ms approaching 300ms`);
    }

    gates.push({
      id: "dedicated_search_engine",
      component: "Dedicated Search Engine (Typesense / Meilisearch)",
      targetStage: "stage_c",
      decision: evaluateDecision(fired, watching),
      terraformFlag: "enable_dedicated_search",
      estimatedAddedMonthlyCostUsd: "$30–$100/mo",
      firedTriggers: fired,
      watchingSignals: watching,
      rationale:
        fired.length > 0
          ? "Stream Phase 6 outbox events into tenant-scoped search index for typo-tolerant faceted queries."
          : "Client Data Hub slim summary cache + Firestore indexed queries keep search latency well under 300ms.",
    });
  }

  // 7. Multi-Region Deployment
  {
    const fired: string[] = [];
    const watching: string[] = [];
    if (m.nonEuAgenciesWithHighRtt > 0) {
      fired.push(`${m.nonEuAgenciesWithHighRtt} active non-EU agencies experiencing RTT > 300ms`);
    }

    gates.push({
      id: "multi_region_deployment",
      component: "Multi-Region Active Deployment",
      targetStage: "stage_c",
      decision: evaluateDecision(fired, watching),
      terraformFlag: null,
      estimatedAddedMonthlyCostUsd: "~2x compute + cross-region replication",
      firedTriggers: fired,
      watchingSignals: watching,
      rationale:
        fired.length > 0
          ? "Expand beyond single European region for active international customers."
          : "Single EU region + EU multi-regional GCS backups + PITR cover Romania/EU traffic optimally.",
    });
  }

  // 8. Advanced Monitoring (BigQuery Billing Export + SLO Burn Alerts)
  {
    const fired: string[] = [];
    const watching: string[] = [];
    if (m.monthlyCloudSpendUsd > 250) {
      fired.push(`Monthly cloud spend $${m.monthlyCloudSpendUsd} (> $250/mo)`);
    } else if (m.monthlyCloudSpendUsd >= 175) {
      watching.push(`Monthly cloud spend $${m.monthlyCloudSpendUsd} approaching $250/mo`);
    }
    if (m.activeAgencies > 10) {
      fired.push(`${m.activeAgencies} active agencies (> 10 agencies unit-economics threshold)`);
    }

    gates.push({
      id: "advanced_monitoring_bigquery",
      component: "Advanced Monitoring (BigQuery Billing Export & SLO Burn-Rate)",
      targetStage: "stage_b",
      decision: evaluateDecision(fired, watching),
      terraformFlag: "enable_bigquery_billing_export",
      estimatedAddedMonthlyCostUsd: "$5–$30/mo",
      firedTriggers: fired,
      watchingSignals: watching,
      rationale:
        fired.length > 0
          ? "Enable BigQuery Billing Export for exact per-agency cloud unit-economics attribution."
          : "Phase 9 5-minute Firestore rollups + Cloud Monitoring free tier + $25/$50/$100 budget alerts are sufficient.",
    });
  }

  const goCount = gates.filter((g) => g.decision === "GO").length;
  const monitorCount = gates.filter((g) => g.decision === "MONITOR").length;
  const deferCount = gates.filter((g) => g.decision === "DEFER").length;

  const hasStageCGo = gates.some((g) => g.targetStage === "stage_c" && g.decision === "GO");
  const hasStageBGo = gates.some((g) => g.targetStage === "stage_b" && g.decision === "GO");
  const recommendedInfrastructureStage: UpgradeStage = hasStageCGo
    ? "stage_c"
    : hasStageBGo
      ? "stage_b"
      : "stage_a";

  const agenciesDivisor = Math.max(1, m.activeAgencies);
  const costPerAgencyUsd = Number((m.monthlyCloudSpendUsd / agenciesDivisor).toFixed(2));
  const stageABudgetCeilingPerAgencyUsd = 35;

  return {
    evaluatedAt: new Date().toISOString(),
    metrics: m,
    gates,
    goCount,
    monitorCount,
    deferCount,
    unitEconomics: {
      activeAgencies: m.activeAgencies,
      monthlyCloudSpendUsd: m.monthlyCloudSpendUsd,
      costPerAgencyUsd,
      stageABudgetCeilingPerAgencyUsd,
      withinStageABudget: costPerAgencyUsd <= stageABudgetCeilingPerAgencyUsd,
      recommendedInfrastructureStage,
    },
    baselineComparison: PHASE0_BASELINE_COMPARISON,
  };
}
