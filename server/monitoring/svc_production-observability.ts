import crypto from "crypto";
import axios from "axios";
import { logger, redactSensitiveData } from "../../src/core/logger/logger";
import { DailyQuotaTracker, type DailyQuotaResource } from "./svc_daily-quota-tracker";

export type AlertSeverity = "warning" | "critical";
export type AlertCategory = "latency" | "error_rate" | "quota" | "client_errors";

export interface TrackedErrorGroup {
  id: string;
  fingerprint: string;
  source: "client" | "server";
  name: string;
  message: string;
  route: string;
  component?: string;
  stackPreview?: string;
  severity: AlertSeverity;
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
  affectedTenants: string[];
  sampleRelease?: string;
}

export interface ActiveObservabilityAlert {
  id: string;
  category: AlertCategory;
  severity: AlertSeverity;
  title: string;
  message: string;
  metricValue: number;
  thresholdValue: number;
  unit: string;
  triggeredAt: string;
  lastEvaluatedAt: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
}

export interface ClientErrorInput {
  name?: string;
  message: string;
  stack?: string;
  route?: string;
  component?: string;
  release?: string;
  tenantId?: string | null;
  kind?: "error" | "unhandledrejection" | "react_boundary";
}

export interface ObservabilityAlertsSnapshot {
  evaluatedAt: string;
  status: "healthy" | "degraded" | "critical";
  activeAlerts: ActiveObservabilityAlert[];
  recentErrorGroups: TrackedErrorGroup[];
  sloSummary: {
    windowMinutes: number;
    apiRequestsInWindow: number;
    api5xxInWindow: number;
    apiErrorRatePct: number;
    latencyP95Ms: number;
    clientErrorsInWindow: number;
    thresholds: {
      latencyP95WarnMs: number;
      latencyP95CritMs: number;
      errorRateWarnPct: number;
      errorRateCritPct: number;
      quotaWarnPct: number;
      quotaCritPct: number;
      clientErrorsWarnCount: number;
      clientErrorsCritCount: number;
    };
  };
  webhookConfigured: boolean;
}

interface RollingApiSample {
  ts: number;
  statusCode: number;
  durationMs: number;
  longRunning: boolean;
}

const LONG_RUNNING_API_PREFIXES = [
  "/api/crawl",
  "/api/parse-listing-html",
  "/api/extract-data",
  "/api/extract-basic",
  "/api/generate-ai-text",
  "/api/tenant/ai",
  "/api/ai-call",
  "/api/upload-photo",
  "/api/storage",
  "/api/proxy-image",
  "/api/public-image",
  "/api/portals/properties/",
  "/api/portals/connections/",
  "/api/maps/geocode",
  "/api/maps/reverse-geocode",
  "/api/contracts/sync-statuses",
  "/api/public/contracts/sign/",
  "/api/platform/migration",
  "/api/workers",
  "/api/internal/workers",
  "/internal/workers",
  "/api/crm/admin/",
  "/api/crm/sync-lead-summaries",
  "/api/crm/public-cache/prewarm",
  "/api/notifications/sync-viewings",
  "/api/notifications/broadcast/",
];

/**
 * Identifies intentionally long-running external I/O, web scraping, AI inference,
 * media transfer, portal sync, and batch admin endpoints that should not pollute
 * the fast interactive CRUD API latency P95 SLO.
 */
export function isLongRunningApiRoute(rawPath?: string): boolean {
  if (!rawPath) return false;
  const normalized = sanitizeRoutePath(rawPath).toLowerCase();
  return LONG_RUNNING_API_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

const MAX_ERROR_GROUPS = 100;
const MAX_ROLLING_SAMPLES = 1500;
const ROLLING_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const DEFAULT_ALERT_COOLDOWN_MS = 15 * 60 * 1000;

function parsePositiveNumber(envName: string, fallback: number): number {
  const raw = process.env[envName];
  if (!raw) return fallback;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

function clampText(raw: unknown, maxLen: number, fallback = ""): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = String(redactSensitiveData(raw) || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function sanitizeRoutePath(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (!trimmed) return "/";
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      return new URL(trimmed).pathname.slice(0, 160) || "/";
    }
  } catch {
    // Keep relative path
  }
  return trimmed.split("?")[0].split("#")[0].slice(0, 160) || "/";
}

function sanitizeStackPreview(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  const redacted = String(redactSensitiveData(raw) || "");
  const lines = redacted
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 6);
  if (lines.length === 0) return undefined;
  return lines.join("\n").slice(0, 700);
}

function normalizeMessageForFingerprint(message: string): string {
  return message
    .toLowerCase()
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "<uuid>")
    .replace(/\b\d{4,}\b/g, "<num>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

function computeP95(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return sorted[idx];
}

function roundTwo(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Real-time production error tracking, latency/error-rate/quota SLO evaluator,
 * and cooldown-protected webhook alert dispatcher.
 *
 * Designed for zero-bloat RAM footprint (bounded ring buffers) and zero Firestore
 * polling cost. Safe for single- and multi-instance Cloud Run deployments.
 */
export class ProductionObservabilityService {
  private static errorGroups = new Map<string, TrackedErrorGroup>();
  private static apiSamples: RollingApiSample[] = [];
  private static clientErrorTimestamps: number[] = [];
  private static activeAlerts = new Map<string, ActiveObservabilityAlert>();
  private static lastWebhookSentAt = new Map<string, number>();
  private static lastEvalTs = 0;

  private static pruneRollingWindows(now: number): void {
    const cutoff = now - ROLLING_WINDOW_MS;
    if (this.apiSamples.length > 0 && this.apiSamples[0].ts < cutoff) {
      let firstValid = 0;
      while (firstValid < this.apiSamples.length && this.apiSamples[firstValid].ts < cutoff) {
        firstValid++;
      }
      if (firstValid > 0) this.apiSamples.splice(0, firstValid);
    }
    if (this.clientErrorTimestamps.length > 0 && this.clientErrorTimestamps[0] < cutoff) {
      let firstValid = 0;
      while (
        firstValid < this.clientErrorTimestamps.length &&
        this.clientErrorTimestamps[firstValid] < cutoff
      ) {
        firstValid++;
      }
      if (firstValid > 0) this.clientErrorTimestamps.splice(0, firstValid);
    }
  }

  private static upsertErrorGroup(params: {
    source: "client" | "server";
    name: string;
    message: string;
    route: string;
    component?: string;
    stackPreview?: string;
    severity: AlertSeverity;
    tenantId?: string | null;
    release?: string;
  }): TrackedErrorGroup {
    const normalizedMsg = normalizeMessageForFingerprint(params.message);
    const fingerprintRaw = `${params.source}|${params.name}|${params.route}|${normalizedMsg}`;
    const fingerprint = crypto
      .createHash("sha256")
      .update(fingerprintRaw)
      .digest("hex")
      .slice(0, 16);
    const nowIso = new Date().toISOString();

    const existing = this.errorGroups.get(fingerprint);
    if (existing) {
      existing.count += 1;
      existing.lastSeenAt = nowIso;
      if (params.severity === "critical") {
        existing.severity = "critical";
      }
      if (params.stackPreview && !existing.stackPreview) {
        existing.stackPreview = params.stackPreview;
      }
      if (
        params.tenantId &&
        !existing.affectedTenants.includes(params.tenantId) &&
        existing.affectedTenants.length < 25
      ) {
        existing.affectedTenants.push(params.tenantId);
      }
      // Refresh LRU insertion order
      this.errorGroups.delete(fingerprint);
      this.errorGroups.set(fingerprint, existing);
      return existing;
    }

    if (this.errorGroups.size >= MAX_ERROR_GROUPS) {
      const oldestKey = this.errorGroups.keys().next().value;
      if (oldestKey) this.errorGroups.delete(oldestKey);
    }

    const group: TrackedErrorGroup = {
      id: `err_${fingerprint}`,
      fingerprint,
      source: params.source,
      name: params.name,
      message: params.message,
      route: params.route,
      component: params.component,
      stackPreview: params.stackPreview,
      severity: params.severity,
      count: 1,
      firstSeenAt: nowIso,
      lastSeenAt: nowIso,
      affectedTenants: params.tenantId ? [params.tenantId] : [],
      sampleRelease: params.release,
    };
    this.errorGroups.set(fingerprint, group);
    return group;
  }

  public static captureClientError(input: ClientErrorInput): TrackedErrorGroup {
    const now = Date.now();
    this.pruneRollingWindows(now);
    this.clientErrorTimestamps.push(now);
    if (this.clientErrorTimestamps.length > MAX_ROLLING_SAMPLES) {
      this.clientErrorTimestamps.shift();
    }

    const name = clampText(input.name, 80, input.kind === "unhandledrejection" ? "UnhandledRejection" : "ClientError");
    const message = clampText(input.message, 320, "Unknown client runtime error");
    const route = sanitizeRoutePath(input.route);
    const component = input.component ? clampText(input.component, 80) : undefined;
    const stackPreview = sanitizeStackPreview(input.stack);
    const release = input.release ? clampText(input.release, 40) : undefined;
    const severity: AlertSeverity = input.kind === "react_boundary" ? "critical" : "warning";

    const group = this.upsertErrorGroup({
      source: "client",
      name,
      message,
      route,
      component,
      stackPreview,
      severity,
      tenantId: input.tenantId || null,
      release,
    });

    logger.error(`Client runtime error captured (${name}): ${message}`, undefined, {
      module: "client-observability",
      tenantId: input.tenantId || undefined,
      meta: {
        errorId: group.id,
        route,
        component,
        count: group.count,
        kind: input.kind || "error",
      },
    });

    this.evaluateAlertsIfDue(true);
    return group;
  }

  public static captureServerError(
    err: unknown,
    context?: { method?: string; path?: string; statusCode?: number; tenantId?: string | null }
  ): TrackedErrorGroup {
    const rawErr = err instanceof Error ? err : new Error(String(err || "Server error"));
    const name = clampText(rawErr.name, 80, "ServerError");
    const message = clampText(rawErr.message, 320, "Unhandled server error");
    const route = sanitizeRoutePath(context?.path || "/api");
    const stackPreview = sanitizeStackPreview(rawErr.stack);

    const group = this.upsertErrorGroup({
      source: "server",
      name,
      message,
      route,
      stackPreview,
      severity: "critical",
      tenantId: context?.tenantId || null,
    });

    this.evaluateAlertsIfDue(true);
    return group;
  }

  public static recordApiSample(params: {
    statusCode: number;
    durationMs: number;
    path?: string;
    tenantId?: string | null;
  }): void {
    const now = Date.now();
    this.pruneRollingWindows(now);
    if (this.apiSamples.length >= MAX_ROLLING_SAMPLES) {
      this.apiSamples.shift();
    }
    const longRunning = isLongRunningApiRoute(params.path);
    this.apiSamples.push({
      ts: now,
      statusCode: params.statusCode,
      durationMs: Math.max(0, Math.round(params.durationMs)),
      longRunning,
    });

    if (params.statusCode >= 500) {
      this.upsertErrorGroup({
        source: "server",
        name: `HTTP_${params.statusCode}`,
        message: `API responded with status ${params.statusCode}`,
        route: sanitizeRoutePath(params.path || "/api"),
        severity: "critical",
        tenantId: params.tenantId || null,
      });
    }

    this.evaluateAlertsIfDue(params.statusCode >= 500 || (!longRunning && params.durationMs >= 2000));
  }

  private static getThresholds() {
    return {
      latencyP95WarnMs: parsePositiveNumber("OBS_ALERT_LATENCY_P95_WARN_MS", 1200),
      latencyP95CritMs: parsePositiveNumber("OBS_ALERT_LATENCY_P95_CRIT_MS", 2500),
      errorRateWarnPct: parsePositiveNumber("OBS_ALERT_ERROR_RATE_WARN_PCT", 2),
      errorRateCritPct: parsePositiveNumber("OBS_ALERT_ERROR_RATE_CRIT_PCT", 5),
      quotaWarnPct: parsePositiveNumber("OBS_ALERT_QUOTA_WARN_PCT", 80),
      quotaCritPct: parsePositiveNumber("OBS_ALERT_QUOTA_CRIT_PCT", 95),
      clientErrorsWarnCount: parsePositiveNumber("OBS_ALERT_CLIENT_ERRORS_WARN_COUNT", 5),
      clientErrorsCritCount: parsePositiveNumber("OBS_ALERT_CLIENT_ERRORS_CRIT_COUNT", 20),
    };
  }

  private static getWebhookUrl(): string {
    const raw = (process.env.OBSERVABILITY_ALERT_WEBHOOK_URL || "").trim();
    if (!raw) return "";
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === "https:") return raw;
      if (
        parsed.protocol === "http:" &&
        process.env.NODE_ENV === "test" &&
        (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")
      ) {
        return raw;
      }
    } catch {
      return "";
    }
    return "";
  }

  private static dispatchAlertWebhook(alert: ActiveObservabilityAlert): void {
    const webhookUrl = this.getWebhookUrl();
    if (!webhookUrl) return;

    const cooldownMs = parsePositiveNumber(
      "OBSERVABILITY_ALERT_COOLDOWN_MS",
      DEFAULT_ALERT_COOLDOWN_MS
    );
    const now = Date.now();
    const lastSent = this.lastWebhookSentAt.get(alert.id) || 0;
    if (now - lastSent < cooldownMs) return;
    this.lastWebhookSentAt.set(alert.id, now);

    const payload = {
      text: `[${alert.severity.toUpperCase()}] ${alert.title}: ${alert.message}`,
      alert,
      environment: process.env.NODE_ENV || "development",
      timestamp: new Date(now).toISOString(),
    };

    axios
      .post(webhookUrl, payload, {
        timeout: 4000,
        headers: { "Content-Type": "application/json" },
      })
      .catch((err: any) => {
        logger.warn(`Observability alert webhook delivery failed: ${err?.message || err}`, {
          module: "observability-alerts",
        });
      });
  }

  private static evaluateAlertsIfDue(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastEvalTs < 15_000) return;
    this.lastEvalTs = now;
    this.evaluateAlerts();
  }

  public static evaluateAlerts(): ObservabilityAlertsSnapshot {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    this.pruneRollingWindows(now);

    const thresholds = this.getThresholds();
    const totalReq = this.apiSamples.length;
    const total5xx = this.apiSamples.filter((s) => s.statusCode >= 500).length;
    const errorRatePct = totalReq > 0 ? roundTwo((total5xx / totalReq) * 100) : 0;
    const interactiveSamples = this.apiSamples.filter((s) => !s.longRunning);
    const latencyP95Ms = computeP95(interactiveSamples.map((s) => s.durationMs));
    const clientErrorsCount = this.clientErrorTimestamps.length;

    const nextActiveIds = new Set<string>();

    const upsertAlert = (params: {
      id: string;
      category: AlertCategory;
      severity: AlertSeverity;
      title: string;
      message: string;
      metricValue: number;
      thresholdValue: number;
      unit: string;
    }) => {
      nextActiveIds.add(params.id);
      const existing = this.activeAlerts.get(params.id);
      const severityEscalated =
        existing && existing.severity === "warning" && params.severity === "critical";

      const alert: ActiveObservabilityAlert = {
        ...params,
        triggeredAt: existing?.triggeredAt || nowIso,
        lastEvaluatedAt: nowIso,
        acknowledgedAt: severityEscalated ? undefined : existing?.acknowledgedAt,
        acknowledgedBy: severityEscalated ? undefined : existing?.acknowledgedBy,
      };
      this.activeAlerts.set(params.id, alert);

      if (!existing || severityEscalated) {
        const logFn = params.severity === "critical" ? logger.error.bind(logger) : logger.warn.bind(logger);
        logFn(`SLO alert triggered [${params.id}]: ${params.message}`, undefined, {
          module: "observability-alerts",
          meta: {
            category: params.category,
            severity: params.severity,
            metricValue: params.metricValue,
            thresholdValue: params.thresholdValue,
            unit: params.unit,
          },
        });
        this.dispatchAlertWebhook(alert);
      }
    };

    // 1. Latency P95 SLO check (interactive API routes only; require >= 5 samples to avoid single cold-start jitter)
    if (interactiveSamples.length >= 5 && latencyP95Ms >= thresholds.latencyP95WarnMs) {
      const isCrit = latencyP95Ms >= thresholds.latencyP95CritMs;
      upsertAlert({
        id: "slo_api_latency_p95",
        category: "latency",
        severity: isCrit ? "critical" : "warning",
        title: "API P95 Latency High",
        message: `API p95 latency reached ${latencyP95Ms}ms over ${interactiveSamples.length} interactive requests in the last 15m.`,
        metricValue: latencyP95Ms,
        thresholdValue: isCrit ? thresholds.latencyP95CritMs : thresholds.latencyP95WarnMs,
        unit: "ms",
      });
    }

    // 2. API 5xx error-rate SLO check (require >= 5 samples)
    if (totalReq >= 5 && errorRatePct >= thresholds.errorRateWarnPct) {
      const isCrit = errorRatePct >= thresholds.errorRateCritPct;
      upsertAlert({
        id: "slo_api_5xx_rate",
        category: "error_rate",
        severity: isCrit ? "critical" : "warning",
        title: "Elevated API 5xx Error Rate",
        message: `${total5xx}/${totalReq} API requests (${errorRatePct}%) returned 5xx in the last 15m.`,
        metricValue: errorRatePct,
        thresholdValue: isCrit ? thresholds.errorRateCritPct : thresholds.errorRateWarnPct,
        unit: "%",
      });
    }

    // 3. Frontend runtime crash spike check
    if (clientErrorsCount >= thresholds.clientErrorsWarnCount) {
      const isCrit = clientErrorsCount >= thresholds.clientErrorsCritCount;
      upsertAlert({
        id: "slo_client_error_spike",
        category: "client_errors",
        severity: isCrit ? "critical" : "warning",
        title: "Frontend Runtime Error Spike",
        message: `${clientErrorsCount} client-side runtime errors reported in the last 15m.`,
        metricValue: clientErrorsCount,
        thresholdValue: isCrit ? thresholds.clientErrorsCritCount : thresholds.clientErrorsWarnCount,
        unit: "errors",
      });
    }

    // 4. Daily quota utilization alerts across AI, Firestore, storage, egress, RAM
    const quotaSnapshot = DailyQuotaTracker.getSnapshot();
    const checkQuotaResource = (resource: DailyQuotaResource) => {
      if (resource.percent < thresholds.quotaWarnPct) return;
      const isCrit = resource.percent >= thresholds.quotaCritPct;
      upsertAlert({
        id: `quota_${resource.id}`,
        category: "quota",
        severity: isCrit ? "critical" : "warning",
        title: `${resource.label} Quota ${isCrit ? "Critical" : "Warning"}`,
        message: `${resource.label} reached ${resource.percent}% (${resource.used}/${resource.limit} ${resource.unit}).`,
        metricValue: resource.percent,
        thresholdValue: isCrit ? thresholds.quotaCritPct : thresholds.quotaWarnPct,
        unit: "%",
      });
    };
    for (const resource of quotaSnapshot.resources) {
      checkQuotaResource(resource);
    }

    // Clear resolved alerts automatically
    for (const id of Array.from(this.activeAlerts.keys())) {
      if (!nextActiveIds.has(id)) {
        this.activeAlerts.delete(id);
      }
    }

    const activeList = Array.from(this.activeAlerts.values()).sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === "critical" ? -1 : 1;
      return b.triggeredAt.localeCompare(a.triggeredAt);
    });

    const hasCritical = activeList.some((a) => a.severity === "critical" && !a.acknowledgedAt);
    const hasWarning = activeList.some((a) => a.severity === "warning" && !a.acknowledgedAt);

    return {
      evaluatedAt: nowIso,
      status: hasCritical ? "critical" : hasWarning ? "degraded" : "healthy",
      activeAlerts: activeList,
      recentErrorGroups: Array.from(this.errorGroups.values())
        .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
        .slice(0, 50),
      sloSummary: {
        windowMinutes: 15,
        apiRequestsInWindow: totalReq,
        api5xxInWindow: total5xx,
        apiErrorRatePct: errorRatePct,
        latencyP95Ms,
        clientErrorsInWindow: clientErrorsCount,
        thresholds,
      },
      webhookConfigured: Boolean(this.getWebhookUrl()),
    };
  }

  public static acknowledgeAlert(
    alertId: string,
    actorEmail: string
  ): ActiveObservabilityAlert | null {
    const existing = this.activeAlerts.get(alertId);
    if (!existing) return null;
    existing.acknowledgedAt = new Date().toISOString();
    existing.acknowledgedBy = actorEmail;
    return { ...existing };
  }

  public static __resetForTests(): void {
    this.errorGroups.clear();
    this.apiSamples = [];
    this.clientErrorTimestamps = [];
    this.activeAlerts.clear();
    this.lastWebhookSentAt.clear();
    this.lastEvalTs = 0;
  }
}
