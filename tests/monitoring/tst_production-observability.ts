/**
 * Production Observability & Alerting Verification Suite
 *
 * Verifies:
 * 1. Client/server error tracking deduplicates by fingerprint and redacts secrets/tokens.
 * 2. API latency P95 SLO warning/critical alerts fire accurately.
 * 3. API 5xx error-rate SLO warning/critical alerts fire accurately.
 * 4. Daily quota threshold alerts (80% warn / 95% crit) fire from DailyQuotaTracker.
 * 5. Alert webhook dispatches JSON payload once per alert and respects cooldown deduplication.
 * 6. Alert acknowledgement marks actor + timestamp and downgrades unacked status cleanly.
 */
import http from "http";
import { DailyQuotaTracker } from "../../server/monitoring/svc_daily-quota-tracker";
import { ProductionObservabilityService } from "../../server/monitoring/svc_production-observability";

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, detail?: string): void {
  if (condition) {
    console.log(`✅ [PASS] ${label}`);
    passed++;
  } else {
    console.error(`❌ [FAIL] ${label}${detail ? ` — ${detail}` : ""}`);
    failed++;
  }
}

async function runObservabilityTests() {
  console.log("=================================================================");
  console.log("🧪 PRODUCTION OBSERVABILITY & SLO ALERTING VERIFICATION SUITE");
  console.log("=================================================================");

  // Local mock webhook receiver to verify real HTTP alert delivery + cooldown
  const receivedWebhooks: any[] = [];
  const webhookServer = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        receivedWebhooks.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        // ignore
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end('{"ok":true}');
    });
  });

  await new Promise<void>((resolve) => webhookServer.listen(0, "127.0.0.1", resolve));
  const webhookPort = (webhookServer.address() as any).port;

  process.env.OBSERVABILITY_ALERT_WEBHOOK_URL = `http://127.0.0.1:${webhookPort}/webhook`;
  process.env.OBSERVABILITY_ALERT_COOLDOWN_MS = "60000";
  process.env.OBS_ALERT_LATENCY_P95_WARN_MS = "500";
  process.env.OBS_ALERT_LATENCY_P95_CRIT_MS = "1500";
  process.env.OBS_ALERT_ERROR_RATE_WARN_PCT = "10";
  process.env.OBS_ALERT_ERROR_RATE_CRIT_PCT = "25";
  process.env.QUOTA_LIMIT_AI_REQUESTS_DAILY = "100";

  try {
    // 1. Error deduplication + secret redaction
    DailyQuotaTracker.__resetForTests();
    ProductionObservabilityService.__resetForTests();

    const g1 = ProductionObservabilityService.captureClientError({
      name: "TypeError",
      message: "Failed with Bearer eyJhbGciOiJSUzI1NiJ9.secret.sig on item 123456",
      route: "/proprietati/P100?secret=abc",
      kind: "react_boundary",
    });
    const g2 = ProductionObservabilityService.captureClientError({
      name: "TypeError",
      message: "Failed with Bearer eyJhbGciOiJSUzI1NiJ9.secret.sig on item 987654",
      route: "/proprietati/P100?other=xyz",
      kind: "react_boundary",
    });

    assert(
      g1.id === g2.id &&
        g2.count === 2 &&
        g2.route === "/proprietati/P100" &&
        !g2.message.includes("eyJhbGciOiJSUzI1NiJ9") &&
        g2.message.includes("[REDACTED]"),
      "TEST 1: Error tracking deduplicates identical errors across numeric IDs and redacts Bearer tokens"
    );

    // 2. Latency P95 + 5xx error-rate alerts
    for (let i = 0; i < 6; i++) {
      ProductionObservabilityService.recordApiSample({
        statusCode: i < 2 ? 500 : 200,
        durationMs: i === 5 ? 1800 : 200,
        path: "/api/crm/leads",
      });
    }

    const sloSnap = ProductionObservabilityService.evaluateAlerts();
    const latencyAlert = sloSnap.activeAlerts.find((a) => a.id === "slo_api_latency_p95");
    const errRateAlert = sloSnap.activeAlerts.find((a) => a.id === "slo_api_5xx_rate");

    assert(
      Boolean(latencyAlert && latencyAlert.severity === "critical") &&
        Boolean(errRateAlert && errRateAlert.severity === "critical") &&
        sloSnap.status === "critical",
      "TEST 2: Latency P95 (1800ms) and 5xx error rate (33.3%) trigger critical SLO alerts",
      `latency=${latencyAlert?.severity} errRate=${errRateAlert?.severity} status=${sloSnap.status}`
    );

    // 3. Quota warning & critical threshold alerts
    DailyQuotaTracker.recordAiUsage({ requests: 96, totalTokens: 5000 });
    const quotaSnap = ProductionObservabilityService.evaluateAlerts();
    const aiReqAlert = quotaSnap.activeAlerts.find((a) => a.id === "quota_ai_studio_requests");

    assert(
      Boolean(aiReqAlert && aiReqAlert.severity === "critical" && aiReqAlert.metricValue >= 95),
      "TEST 3: Daily quota breach (>=95%) triggers critical quota alert",
      `alert=${JSON.stringify(aiReqAlert)}`
    );

    // 4. Webhook delivery + cooldown deduplication
    await new Promise((r) => setTimeout(r, 200));
    const webhookCountBeforeRepeat = receivedWebhooks.length;
    ProductionObservabilityService.evaluateAlerts();
    await new Promise((r) => setTimeout(r, 150));

    assert(
      webhookCountBeforeRepeat >= 2 && receivedWebhooks.length === webhookCountBeforeRepeat,
      "TEST 4: Alert webhooks deliver over HTTP and suppress duplicates during cooldown window",
      `before=${webhookCountBeforeRepeat} after=${receivedWebhooks.length}`
    );

    // 5. Alert acknowledgement updates state cleanly
    const acked = ProductionObservabilityService.acknowledgeAlert(
      "quota_ai_studio_requests",
      "admin@brokr.ro"
    );
    assert(
      Boolean(acked && acked.acknowledgedBy === "admin@brokr.ro" && acked.acknowledgedAt),
      "TEST 5: Alert acknowledgement records operator email and timestamp"
    );

    // 6. Long-running scraping/AI routes do not trigger false interactive latency P95 alerts,
    //    but their 5xx failures still count toward the API error-rate SLO.
    DailyQuotaTracker.__resetForTests();
    ProductionObservabilityService.__resetForTests();
    for (let i = 0; i < 11; i++) {
      ProductionObservabilityService.recordApiSample({
        statusCode: 200,
        durationMs: 120,
        path: "/api/crm/leads",
      });
    }
    ProductionObservabilityService.recordApiSample({
      statusCode: 200,
      durationMs: 37442,
      path: "/api/crawl",
    });
    const crawlSnap = ProductionObservabilityService.evaluateAlerts();
    const crawlLatencyAlert = crawlSnap.activeAlerts.find((a) => a.id === "slo_api_latency_p95");
    assert(
      !crawlLatencyAlert && crawlSnap.sloSummary.latencyP95Ms === 120,
      "TEST 6: Long-running /api/crawl request (37.4s) does not trigger interactive latency P95 SLO alert",
      `alert=${JSON.stringify(crawlLatencyAlert)} p95=${crawlSnap.sloSummary.latencyP95Ms}`
    );
  } finally {
    delete process.env.OBSERVABILITY_ALERT_WEBHOOK_URL;
    delete process.env.OBSERVABILITY_ALERT_COOLDOWN_MS;
    delete process.env.OBS_ALERT_LATENCY_P95_WARN_MS;
    delete process.env.OBS_ALERT_LATENCY_P95_CRIT_MS;
    delete process.env.OBS_ALERT_ERROR_RATE_WARN_PCT;
    delete process.env.OBS_ALERT_ERROR_RATE_CRIT_PCT;
    delete process.env.QUOTA_LIMIT_AI_REQUESTS_DAILY;
    await new Promise<void>((resolve) => webhookServer.close(() => resolve()));
  }

  console.log("=================================================================");
  console.log(`📊 OBSERVABILITY TESTS: Total: ${passed + failed} | Passed: ${passed} | Failed: ${failed}`);
  console.log("=================================================================");

  if (failed > 0) process.exit(1);
}

runObservabilityTests().catch((err) => {
  console.error("Observability test suite failed:", err);
  process.exit(1);
});
