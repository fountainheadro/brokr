import { PersistentStoreService } from "../database/svc_persistent-store";
import { DailyQuotaTracker } from "../../../server/monitoring/svc_daily-quota-tracker";
import { TelemetryCollectorService } from "./svc_telemetry-collector";
import { AiUsageEventRepository } from "./repo_ai-usage-events";
import {
  roundUsd,
  type PlatformAiAgencyQuotaAlert,
  type PlatformAiBudgetConfig,
  type PlatformAiHealthSnapshot,
} from "./typ_ai-usage-events";

const COL_PLATFORM_SETTINGS = "platform_settings";
const AI_BUDGET_DOC_ID = "plt_ai_budget_config";

export const DEFAULT_AI_STUDIO_BILLING_URL = "https://aistudio.google.com/billing";
export const DEFAULT_AI_STUDIO_SPEND_URL = "https://aistudio.google.com/spend";
export const DEFAULT_AI_STUDIO_USAGE_URL = "https://aistudio.google.com/usage";
export const DEFAULT_CLOUD_BILLING_URL = "https://console.cloud.google.com/billing";
export const DEFAULT_CLOUD_QUOTAS_URL =
  "https://console.cloud.google.com/apis/api/generativelanguage.googleapis.com/quotas";

const DEFAULT_AI_BUDGET_CONFIG: PlatformAiBudgetConfig = {
  id: AI_BUDGET_DOC_ID,
  monthlyBudgetUsd: 10,
  dailyTokenLimit: 1_000_000,
  dailyRequestLimit: 1_500,
  warningThresholdPct: 75,
  criticalThresholdPct: 90,
  billingPortalUrl: "",
  autoRecommendBatchOn429: true,
  updatedAt: "2026-01-01T00:00:00.000Z",
  updatedBy: "system",
};

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeHttpsBillingUrl(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return "";
    return parsed.toString().slice(0, 400);
  } catch {
    return "";
  }
}

function normalizeBudgetConfig(raw?: Partial<PlatformAiBudgetConfig> | null): PlatformAiBudgetConfig {
  const warningPct = Math.round(
    clampNumber(raw?.warningThresholdPct, 10, 95, DEFAULT_AI_BUDGET_CONFIG.warningThresholdPct)
  );
  const criticalPct = Math.round(
    clampNumber(
      raw?.criticalThresholdPct,
      Math.min(99, warningPct + 5),
      99,
      Math.max(warningPct + 10, DEFAULT_AI_BUDGET_CONFIG.criticalThresholdPct)
    )
  );
  return {
    id: AI_BUDGET_DOC_ID,
    monthlyBudgetUsd: roundUsd(
      clampNumber(raw?.monthlyBudgetUsd, 1, 100_000, DEFAULT_AI_BUDGET_CONFIG.monthlyBudgetUsd),
      2
    ),
    dailyTokenLimit: Math.round(
      clampNumber(raw?.dailyTokenLimit, 10_000, 1_000_000_000, DEFAULT_AI_BUDGET_CONFIG.dailyTokenLimit)
    ),
    dailyRequestLimit: Math.round(
      clampNumber(raw?.dailyRequestLimit, 10, 1_000_000, DEFAULT_AI_BUDGET_CONFIG.dailyRequestLimit)
    ),
    warningThresholdPct: warningPct,
    criticalThresholdPct: criticalPct,
    billingPortalUrl: sanitizeHttpsBillingUrl(raw?.billingPortalUrl),
    autoRecommendBatchOn429:
      typeof raw?.autoRecommendBatchOn429 === "boolean"
        ? raw.autoRecommendBatchOn429
        : DEFAULT_AI_BUDGET_CONFIG.autoRecommendBatchOn429,
    updatedAt: typeof raw?.updatedAt === "string" ? raw.updatedAt : DEFAULT_AI_BUDGET_CONFIG.updatedAt,
    updatedBy: typeof raw?.updatedBy === "string" ? raw.updatedBy : DEFAULT_AI_BUDGET_CONFIG.updatedBy,
  };
}

export class PlatformAiBudgetService {
  public static getConfig(): PlatformAiBudgetConfig {
    const cached = PersistentStoreService.get<PlatformAiBudgetConfig>(
      COL_PLATFORM_SETTINGS,
      AI_BUDGET_DOC_ID
    );
    return normalizeBudgetConfig(cached);
  }

  public static async getConfigAsync(): Promise<PlatformAiBudgetConfig> {
    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remote = await PersistentStoreService.remoteGet<PlatformAiBudgetConfig>(
          COL_PLATFORM_SETTINGS,
          AI_BUDGET_DOC_ID
        );
        if (remote) {
          const normalized = normalizeBudgetConfig(remote);
          PersistentStoreService.setCacheOnly(COL_PLATFORM_SETTINGS, AI_BUDGET_DOC_ID, normalized);
          return normalized;
        }
      } catch {
        // Fallback to cache/defaults
      }
    }
    return this.getConfig();
  }

  public static async updateConfigAsync(
    updates: Partial<Omit<PlatformAiBudgetConfig, "id" | "updatedAt" | "updatedBy">>,
    actorUserId: string
  ): Promise<PlatformAiBudgetConfig> {
    const current = await this.getConfigAsync();
    const merged = normalizeBudgetConfig({
      ...current,
      ...updates,
      updatedAt: new Date().toISOString(),
      updatedBy: actorUserId || "super_admin",
    });
    await PersistentStoreService.setAsync(COL_PLATFORM_SETTINGS, AI_BUDGET_DOC_ID, merged);
    return merged;
  }

  /**
   * Computes real-time CRM-level AI health, remaining tokens/requests/monthly USD budget,
   * live 429/error alerts, and per-agency quota saturation watchlist.
   */
  public static async buildHealthSnapshot(): Promise<PlatformAiHealthSnapshot> {
    const now = new Date();
    const nowMs = now.getTime();
    const config = await this.getConfigAsync();
    const dailyQuota = DailyQuotaTracker.getSnapshot();
    const events = await AiUsageEventRepository.listRawEvents(500);

    const tokenRes = dailyQuota.resources.find((r) => r.id === "ai_studio_tokens");
    const reqRes = dailyQuota.resources.find((r) => r.id === "ai_studio_requests");

    // Reconcile daily tokens/requests against persisted today's events too (in case server restarted)
    const startOfTodayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const startOfMonthUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    const cutoff15mMs = nowMs - 15 * 60 * 1000;
    const cutoff24hMs = nowMs - 24 * 60 * 60 * 1000;

    let eventsTodayTokens = 0;
    let eventsTodayRequests = 0;
    let todayUsd = 0;
    let spentMonthlyUsd = 0;
    let rateLimitedLast15m = 0;
    let rateLimitedLast24h = 0;
    let otherErrorsLast24h = 0;
    let creditsDepletedLast24h = 0;
    let lastError: PlatformAiHealthSnapshot["errors"]["lastError"] = null;

    for (const ev of events) {
      const ts = Date.parse(ev.createdAt || "");
      if (!Number.isFinite(ts)) continue;

      if (ts >= startOfMonthUtcMs) {
        spentMonthlyUsd += ev.costUsd || 0;
      }
      if (ts >= startOfTodayUtcMs) {
        eventsTodayTokens += ev.totalTokens || 0;
        eventsTodayRequests += 1;
        todayUsd += ev.costUsd || 0;
      }
      if (ev.status !== "success") {
        const isDepleted =
          ev.errorCode === "GEMINI_CREDITS_DEPLETED" ||
          ev.httpStatus === 402 ||
          (ev.errorMessage || "").toLowerCase().includes("prepayment credits") ||
          (ev.errorMessage || "").toLowerCase().includes("creditele preplătite");
        if (!lastError) {
          lastError = {
            id: ev.id,
            createdAt: ev.createdAt,
            status: ev.status,
            errorCode:
              ev.errorCode || (ev.status === "rate_limited" ? "GEMINI_QUOTA_EXCEEDED" : "AI_ERROR"),
            errorMessage:
              ev.errorMessage ||
              (ev.status === "rate_limited"
                ? "Limita de solicitări Gemini a fost atinsă temporar. Reîncercați peste câteva momente."
                : "Eroare la apelul Gemini API"),
            agencyName: ev.agencyName,
            tenantId: ev.tenantId,
            agentName: ev.agentName,
            agentEmail: ev.agentEmail,
            featureLabel: ev.featureLabel,
            model: ev.model,
          };
        }
        if (ts >= cutoff24hMs) {
          if (isDepleted) creditsDepletedLast24h += 1;
          if (ev.status === "rate_limited") {
            rateLimitedLast24h += 1;
            if (ts >= cutoff15mMs) rateLimitedLast15m += 1;
          } else {
            otherErrorsLast24h += 1;
          }
        }
      }
    }

    const dailyTokensUsed = Math.max(Math.round(tokenRes?.used || 0), eventsTodayTokens);
    const dailyTokensLimit = config.dailyTokenLimit;
    const dailyTokensRemaining = Math.max(0, dailyTokensLimit - dailyTokensUsed);
    const dailyTokensPct = Math.min(100, Math.round((dailyTokensUsed / Math.max(1, dailyTokensLimit)) * 1000) / 10);

    const dailyRequestsUsed = Math.max(Math.round(reqRes?.used || 0), eventsTodayRequests);
    const dailyRequestsLimit = config.dailyRequestLimit;
    const dailyRequestsRemaining = Math.max(0, dailyRequestsLimit - dailyRequestsUsed);
    const dailyRequestsPct = Math.min(
      100,
      Math.round((dailyRequestsUsed / Math.max(1, dailyRequestsLimit)) * 1000) / 10
    );

    const spentMonthlyRounded = roundUsd(spentMonthlyUsd, 4);
    const remainingMonthlyUsd = roundUsd(Math.max(0, config.monthlyBudgetUsd - spentMonthlyRounded), 4);
    const monthlyBudgetPct = Math.min(
      100,
      Math.round((spentMonthlyRounded / Math.max(0.01, config.monthlyBudgetUsd)) * 1000) / 10
    );

    const dayOfMonth = Math.max(1, now.getUTCDate());
    const avgDailyUsd = Math.max(todayUsd, spentMonthlyRounded / dayOfMonth);
    const estimatedDaysLeft =
      avgDailyUsd > 0.0001 ? Math.max(0, Math.floor(remainingMonthlyUsd / avgDailyUsd)) : null;

    // Inspect per-agency monthly quota saturation so Super Admin can prevent agencies getting blocked
    const agencyQuotaAlerts: PlatformAiAgencyQuotaAlert[] = [];
    try {
      const agencyUsage = TelemetryCollectorService.getRealAgencyAiUsage();
      for (const ag of agencyUsage) {
        if (!ag.tokenLimit || ag.tokenLimit <= 0) continue;
        const pct = Math.round((ag.tokensUsed / ag.tokenLimit) * 1000) / 10;
        if (pct >= config.warningThresholdPct) {
          agencyQuotaAlerts.push({
            tenantId: ag.tenantId,
            agencyName: ag.agencyName,
            tokensUsed: ag.tokensUsed,
            tokenLimit: ag.tokenLimit,
            percentUsed: Math.min(100, pct),
            requestCount: ag.requestCount,
            status: pct >= config.criticalThresholdPct ? "critical" : "warning",
          });
        }
      }
      agencyQuotaAlerts.sort((a, b) => b.percentUsed - a.percentUsed);
    } catch {
      // Non-fatal
    }

    const apiKeyConfigured = Boolean((process.env.GEMINI_API_KEY || "").trim());
    const reasons: string[] = [];
    let status: "healthy" | "warning" | "critical" = "healthy";

    const elevate = (
      current: "healthy" | "warning" | "critical",
      next: "warning" | "critical"
    ): "healthy" | "warning" | "critical" => {
      if (next === "critical" || current === "healthy") {
        return next;
      }
      return current;
    };

    if (!apiKeyConfigured) {
      status = elevate(status, "critical");
      reasons.push("Cheia API Gemini nu este configurată pe server.");
    }
    if (creditsDepletedLast24h > 0) {
      status = elevate(status, "critical");
      reasons.push(
        "Creditele preplătite Google AI Studio sunt epuizate (HTTP 402) — alimentați soldul în Google AI Studio Billing pentru a debloca imediat agențiile."
      );
    }
    if (rateLimitedLast15m > 0) {
      status = elevate(status, "critical");
      reasons.push(
        `${rateLimitedLast15m} solicitări blocate cu limită Gemini (429) în ultimele 15 minute — agențiile pot fi afectate acum.`
      );
    } else if (rateLimitedLast24h > 0) {
      status = elevate(status, "warning");
      reasons.push(
        `${rateLimitedLast24h} limite temporare Gemini (429) înregistrate în ultimele 24 ore.`
      );
    }
    if (monthlyBudgetPct >= config.criticalThresholdPct) {
      status = elevate(status, "critical");
      reasons.push(
        `Bugetul lunar AI CRM a ajuns la ${monthlyBudgetPct}% (${spentMonthlyRounded.toFixed(2)} / ${config.monthlyBudgetUsd.toFixed(2)} USD).`
      );
    } else if (monthlyBudgetPct >= config.warningThresholdPct) {
      status = elevate(status, "warning");
      reasons.push(
        `Bugetul lunar AI CRM a depășit pragul de atenționare (${monthlyBudgetPct}% consumat).`
      );
    }
    if (dailyTokensPct >= config.criticalThresholdPct) {
      status = elevate(status, "critical");
      reasons.push(
        `Cota zilnică de tokeni CRM este aproape epuizată (${dailyTokensPct}% consumat azi).`
      );
    } else if (dailyTokensPct >= config.warningThresholdPct) {
      status = elevate(status, "warning");
      reasons.push(`Consum zilnic ridicat de tokeni AI (${dailyTokensPct}% din limita setată).`);
    }
    if (dailyRequestsPct >= config.criticalThresholdPct) {
      status = elevate(status, "critical");
      reasons.push(
        `Cota zilnică de solicitări Gemini a ajuns la ${dailyRequestsPct}% (${dailyRequestsUsed}/${dailyRequestsLimit}).`
      );
    }
    if (agencyQuotaAlerts.some((a) => a.status === "critical")) {
      status = elevate(status, "warning");
      const count = agencyQuotaAlerts.filter((a) => a.status === "critical").length;
      reasons.push(
        `${count} ${count === 1 ? "agenție se apropie" : "agenții se apropie"} de limita lunară de tokeni din plan.`
      );
    }

    const headline =
      status === "critical"
        ? "Acțiune necesară: limită AI activă sau buget aproape epuizat"
        : status === "warning"
          ? "Atenție: consum AI ridicat sau limite 429 recente"
          : "Serviciile AI CRM funcționează normal";

    return {
      status,
      headline,
      reasons,
      checkedAtIso: now.toISOString(),
      apiKeyConfigured,
      resetAtIso: dailyQuota.resetAtIso,
      dateKeyPt: dailyQuota.dateKeyPt,
      dailyTokens: {
        used: dailyTokensUsed,
        limit: dailyTokensLimit,
        remaining: dailyTokensRemaining,
        percentUsed: dailyTokensPct,
      },
      dailyRequests: {
        used: dailyRequestsUsed,
        limit: dailyRequestsLimit,
        remaining: dailyRequestsRemaining,
        percentUsed: dailyRequestsPct,
      },
      monthlyBudgetUsd: {
        spentUsd: spentMonthlyRounded,
        limitUsd: config.monthlyBudgetUsd,
        remainingUsd: remainingMonthlyUsd,
        percentUsed: monthlyBudgetPct,
        todayUsd: roundUsd(todayUsd, 4),
        estimatedDaysLeft,
      },
      errors: {
        rateLimitedLast15m,
        rateLimitedLast24h,
        otherErrorsLast24h,
        totalErrorsLast24h: rateLimitedLast24h + otherErrorsLast24h,
        lastError,
      },
      agencyQuotaAlerts,
      budgetConfig: config,
      paymentLinks: {
        aiStudioBillingUrl: DEFAULT_AI_STUDIO_BILLING_URL,
        aiStudioSpendUrl: DEFAULT_AI_STUDIO_SPEND_URL,
        aiStudioUsageUrl: DEFAULT_AI_STUDIO_USAGE_URL,
        cloudBillingUrl: DEFAULT_CLOUD_BILLING_URL,
        cloudQuotasUrl: DEFAULT_CLOUD_QUOTAS_URL,
        customBillingUrl: config.billingPortalUrl || null,
      },
    };
  }
}
