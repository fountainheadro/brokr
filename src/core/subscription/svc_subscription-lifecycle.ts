import {
  BillingInterval,
  CurrencyCode,
  DEFAULT_VAT_RATE,
  SubscriptionStatus,
} from "./typ_subscription";
import { SubscriptionRepository } from "./repo_subscription";
import { SubscriptionService } from "./svc_subscription";
import { QuotaService } from "./svc_quota";
import { TenantResolutionService } from "../tenancy/svc_tenant-resolution";
import { PlatformAuditLogRepository } from "../platform/repo_platform-audit-log";
import { TransactionalEmailService } from "../notifications/svc_transactional-email";
import { NotFoundError, ValidationError } from "../errors/app_error";

export interface PerSeatBillingBreakdown {
  seatCount: number;
  billingInterval: BillingInterval;
  currency: CurrencyCode;
  unitPriceMonthly: number;
  unitPriceAnnual: number;
  unitPriceAnnualMonthlyEquivalent: number;
  unitPriceForInterval: number;
  subtotalNet: number;
  vatRate: number;
  vatAmount: number;
  totalGross: number;
}

export interface LifecycleTransitionRecord {
  tenantId: string;
  subscriptionId: string;
  previousStatus: SubscriptionStatus;
  newStatus: SubscriptionStatus;
  reason: string;
}

export interface LifecycleSweepResult {
  evaluatedCount: number;
  trialWarningsSentCount: number;
  movedToPastDueCount: number;
  suspendedCount: number;
  transitions: LifecycleTransitionRecord[];
  executedAt: string;
}

function roundMoney(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/**
 * Authoritative server/client calculator for per-agent recurring pricing + 19% VAT (TVA).
 */
export function computePerSeatBillingBreakdown(params: {
  unitPriceMonthly: number;
  unitPriceAnnual?: number;
  billingInterval: BillingInterval;
  seatCount: number;
  vatRate?: number;
  currency?: CurrencyCode;
}): PerSeatBillingBreakdown {
  const seatCount = Math.max(1, Math.min(500, Math.round(Number(params.seatCount) || 1)));
  const unitPriceMonthly = Math.max(0, Number(params.unitPriceMonthly) || 0);
  const unitPriceAnnual =
    typeof params.unitPriceAnnual === "number" && params.unitPriceAnnual >= 0
      ? params.unitPriceAnnual
      : roundMoney(unitPriceMonthly * 10);
  const unitPriceAnnualMonthlyEquivalent = roundMoney(unitPriceAnnual / 12);
  const unitPriceForInterval =
    params.billingInterval === "year" ? unitPriceAnnual : unitPriceMonthly;
  const vatRate =
    typeof params.vatRate === "number" && params.vatRate >= 0 && params.vatRate <= 0.5
      ? params.vatRate
      : DEFAULT_VAT_RATE;

  const subtotalNet = roundMoney(unitPriceForInterval * seatCount);
  const vatAmount = roundMoney(subtotalNet * vatRate);
  const totalGross = roundMoney(subtotalNet + vatAmount);

  return {
    seatCount,
    billingInterval: params.billingInterval,
    currency: params.currency || "EUR",
    unitPriceMonthly,
    unitPriceAnnual,
    unitPriceAnnualMonthlyEquivalent,
    unitPriceForInterval,
    subtotalNet,
    vatRate,
    vatAmount,
    totalGross,
  };
}

export class SubscriptionLifecycleService {
  private static lastSweepResult: LifecycleSweepResult | null = null;

  public static getLastSweepStatus(): LifecycleSweepResult | null {
    return this.lastSweepResult;
  }

  /**
   * Updates an agency's licensed agent seat count while preventing downgrades below currently active agents.
   */
  public static async updateSeatCountAsync(
    tenantId: string,
    requestedSeatCount: number,
    actorEmail: string
  ) {
    const parsedSeats = Math.round(Number(requestedSeatCount));
    if (!Number.isFinite(parsedSeats) || parsedSeats < 1 || parsedSeats > 500) {
      throw new ValidationError("Numărul de locuri (agenți) trebuie să fie un întreg între 1 și 500.");
    }

    const existing = await SubscriptionRepository.findByTenantIdAsync(tenantId);
    if (!existing) {
      throw new NotFoundError("Abonamentul agenției", tenantId);
    }

    const usage = QuotaService.getUsage(tenantId);
    if (parsedSeats < usage.agents) {
      throw new ValidationError(
        `Nu puteți reduce abonamentul la ${parsedSeats} locuri deoarece aveți ${usage.agents} agenți activi. Suspendați sau dezactivați mai întâi conturile excedentare.`
      );
    }

    const previousSeatCount = existing.seatCount ?? Math.max(1, usage.agents);
    const saved = await SubscriptionRepository.saveAsync({
      ...existing,
      seatCount: parsedSeats,
    });

    await PlatformAuditLogRepository.record({
      action: "agency_seats_updated",
      actorId: actorEmail,
      actorEmail,
      targetType: "agency",
      targetId: tenantId,
      tenantId,
      details: {
        previousSeatCount,
        newSeatCount: parsedSeats,
      },
    });

    return saved;
  }

  /**
   * Schedules an agency subscription to cancel at the end of the current billing period.
   * Synchronizes with Stripe when a real Stripe subscription is linked and emails confirmation.
   */
  public static async scheduleCancellationAsync(
    tenantId: string,
    reason: string | undefined,
    actorEmail: string
  ) {
    const existing = await SubscriptionRepository.findByTenantIdAsync(tenantId);
    if (!existing) {
      throw new NotFoundError("Abonamentul agenției", tenantId);
    }
    if (existing.status === "cancelled" || existing.status === "expired") {
      throw new ValidationError("Abonamentul este deja anulat sau expirat.");
    }

    const sanitizedReason = String(reason || "")
      .trim()
      .slice(0, 300);

    const { StripeBillingProvider } = await import("./adapters/adp_stripe-billing");
    const stripe = new StripeBillingProvider();
    const stripeSync = await stripe.updateSubscriptionCancelAtPeriodEnd(
      existing.providerSubscriptionId,
      true
    );

    const nowIso = new Date().toISOString();
    const saved = await SubscriptionRepository.saveAsync({
      ...existing,
      cancelAtPeriodEnd: true,
      cancelledAt: nowIso,
      updatedAt: nowIso,
    });

    const tenant = TenantResolutionService.getTenantById(tenantId);
    const recipientEmail =
      tenant?.billingProfile?.billingEmail || tenant?.branding?.contactEmail || actorEmail;
    if (recipientEmail) {
      await TransactionalEmailService.sendAsync({
        tenantId,
        category: "subscription_cancelled",
        to: recipientEmail,
        subject: `Confirmare programare anulare abonament — ${tenant?.name || tenantId}`,
        headline: "Anularea reînnoirii automate a fost programată",
        bodyLines: [
          `Abonamentul agenției „${tenant?.name || tenantId}” va rămâne activ până la finalul perioadei curente (${new Date(saved.currentPeriodEnd).toLocaleDateString("ro-RO")}).`,
          sanitizedReason ? `Motiv înregistrat: ${sanitizedReason}` : "Nu se vor mai efectua încasări automate la următoarea scadență.",
          "Puteți reactiva reînnoirea automată oricând înainte de data expirării, direct din Administrare Agenție -> Abonament.",
        ],
        metadata: {
          cancelAtPeriodEnd: true,
          currentPeriodEnd: saved.currentPeriodEnd,
          syncedWithStripe: stripeSync.syncedWithStripe,
        },
      }).catch(() => {});
    }

    await PlatformAuditLogRepository.record({
      action: "subscription_cancellation_scheduled",
      actorId: actorEmail,
      actorEmail,
      targetType: "agency",
      targetId: tenantId,
      tenantId,
      details: {
        reason: sanitizedReason || null,
        currentPeriodEnd: saved.currentPeriodEnd,
        syncedWithStripe: stripeSync.syncedWithStripe,
      },
    }).catch(() => {});

    return {
      subscription: saved,
      syncedWithStripe: stripeSync.syncedWithStripe,
    };
  }

  /**
   * Cancels a scheduled end-of-period cancellation and resumes automatic renewal.
   */
  public static async reactivateSubscriptionAsync(tenantId: string, actorEmail: string) {
    const existing = await SubscriptionRepository.findByTenantIdAsync(tenantId);
    if (!existing) {
      throw new NotFoundError("Abonamentul agenției", tenantId);
    }
    if (existing.status === "cancelled" || existing.status === "expired") {
      throw new ValidationError(
        "Abonamentul este deja închis definitiv. Alegeți un plan din configurator pentru reactivare."
      );
    }

    const { StripeBillingProvider } = await import("./adapters/adp_stripe-billing");
    const stripe = new StripeBillingProvider();
    const stripeSync = await stripe.updateSubscriptionCancelAtPeriodEnd(
      existing.providerSubscriptionId,
      false
    );

    const nowIso = new Date().toISOString();
    const saved = await SubscriptionRepository.saveAsync({
      ...existing,
      cancelAtPeriodEnd: false,
      cancelledAt: null,
      updatedAt: nowIso,
    });

    const tenant = TenantResolutionService.getTenantById(tenantId);
    const recipientEmail =
      tenant?.billingProfile?.billingEmail || tenant?.branding?.contactEmail || actorEmail;
    if (recipientEmail) {
      await TransactionalEmailService.sendAsync({
        tenantId,
        category: "subscription_reactivated",
        to: recipientEmail,
        subject: `Reînnoire automată reactivată — ${tenant?.name || tenantId}`,
        headline: "Reînnoirea automată a abonamentului a fost reactivată",
        bodyLines: [
          `Abonamentul agenției „${tenant?.name || tenantId}” continuă fără întreruperi și se va reînnoi automat după ${new Date(saved.currentPeriodEnd).toLocaleDateString("ro-RO")}.`,
        ],
        metadata: {
          cancelAtPeriodEnd: false,
          syncedWithStripe: stripeSync.syncedWithStripe,
        },
      }).catch(() => {});
    }

    await PlatformAuditLogRepository.record({
      action: "subscription_reactivated",
      actorId: actorEmail,
      actorEmail,
      targetType: "agency",
      targetId: tenantId,
      tenantId,
      details: {
        syncedWithStripe: stripeSync.syncedWithStripe,
      },
    }).catch(() => {});

    return {
      subscription: saved,
      syncedWithStripe: stripeSync.syncedWithStripe,
    };
  }

  /**
   * Evaluates all agency subscriptions for:
   * 1. Expiring trials within 3 days (sends deduplicated warning email once per trial window)
   * 2. Expired trials (trialing -> past_due with 7-day grace + email notification)
   * 3. Expired grace periods (past_due -> suspended + TenantRecord suspension + email notification)
   */
  public static async runLifecycleSweepAsync(actorEmail: string): Promise<LifecycleSweepResult> {
    const allSubs = SubscriptionRepository.list();
    const nowMs = Date.now();
    const threeDaysMs = 3 * 24 * 60 * 60 * 1000;
    const transitions: LifecycleTransitionRecord[] = [];
    let trialWarningsSentCount = 0;
    let movedToPastDueCount = 0;
    let suspendedCount = 0;

    for (const sub of allSubs) {
      const tenant = TenantResolutionService.getTenantById(sub.tenantId);
      const agencyName = tenant?.name || sub.tenantId;
      const recipientEmail =
        tenant?.billingProfile?.billingEmail || tenant?.branding?.contactEmail || "";

      // 1. Trial ending within 3 days -> deduplicated proactive warning email
      if (sub.status === "trialing" && sub.trialEnd) {
        const trialEndMs = new Date(sub.trialEnd).getTime();
        if (!Number.isNaN(trialEndMs) && trialEndMs >= nowMs && trialEndMs - nowMs <= threeDaysMs) {
          const alreadyWarnedRecently =
            sub.lastTrialWarningSentAt &&
            nowMs - new Date(sub.lastTrialWarningSentAt).getTime() < 5 * 24 * 60 * 60 * 1000;

          if (!alreadyWarnedRecently && recipientEmail) {
            const daysLeft = Math.max(1, Math.ceil((trialEndMs - nowMs) / (24 * 60 * 60 * 1000)));
            await TransactionalEmailService.sendAsync({
              tenantId: sub.tenantId,
              category: "trial_expiring_soon",
              to: recipientEmail,
              subject: `Perioada de probă expiră în ${daysLeft} ${daysLeft === 1 ? "zi" : "zile"} — ${agencyName}`,
              headline: `Mai aveți ${daysLeft} ${daysLeft === 1 ? "zi" : "zile"} din perioada de probă brokr.`,
              bodyLines: [
                `Perioada gratuită de testare pentru agenția „${agencyName}” se încheie pe ${new Date(sub.trialEnd).toLocaleDateString("ro-RO")}.`,
                `Selectați pachetul potrivit (START, BASIC, PRO sau EXPERT) din Administrare Agenție -> Abonament pentru continuitate fără întreruperi.`,
              ],
              metadata: { daysLeft, trialEnd: sub.trialEnd },
            }).catch(() => {});

            try {
              await SubscriptionRepository.saveAsync({
                ...sub,
                lastTrialWarningSentAt: new Date(nowMs).toISOString(),
              });
            } catch {
              SubscriptionRepository.save({
                ...sub,
                lastTrialWarningSentAt: new Date(nowMs).toISOString(),
              });
            }
            trialWarningsSentCount++;
          }
          continue;
        }

        // 2. Expired trial -> past_due (with 7-day grace period)
        if (!Number.isNaN(trialEndMs) && trialEndMs < nowMs) {
          const reason = "Perioada de probă a expirat. A fost activată perioada de grație de 7 zile.";
          await SubscriptionService.updateStatusAsync(sub.tenantId, "past_due", reason, actorEmail);

          if (recipientEmail) {
            await TransactionalEmailService.sendAsync({
              tenantId: sub.tenantId,
              category: "trial_expired_grace_started",
              to: recipientEmail,
              subject: `Perioada de probă a expirat — 7 zile de grație (${agencyName})`,
              headline: "A început perioada de grație de 7 zile",
              bodyLines: [
                `Perioada de probă pentru agenția „${agencyName}” s-a încheiat.`,
                `Aveți la dispoziție 7 zile calendaristice pentru a activa un abonament plătit din Administrare Agenție -> Abonament.`,
              ],
              metadata: { reason },
            }).catch(() => {});
          }

          transitions.push({
            tenantId: sub.tenantId,
            subscriptionId: sub.id,
            previousStatus: "trialing",
            newStatus: "past_due",
            reason,
          });
          movedToPastDueCount++;
          continue;
        }
      }

      // 3. Expired grace period -> suspended (also suspends TenantRecord)
      if (sub.status === "past_due" && sub.gracePeriodEnd) {
        const graceEndMs = new Date(sub.gracePeriodEnd).getTime();
        if (!Number.isNaN(graceEndMs) && graceEndMs < nowMs) {
          const reason = "Perioada de grație a expirat fără confirmarea plății. Acces suspendat automat.";
          await SubscriptionService.updateStatusAsync(sub.tenantId, "suspended", reason, actorEmail);

          if (tenant && tenant.status !== "suspended") {
            try {
              await TenantResolutionService.saveTenantAsync(
                { ...tenant, status: "suspended", updatedAt: new Date().toISOString() },
                tenant.customDomain
              );
            } catch {
              TenantResolutionService.registerTenant(
                { ...tenant, status: "suspended", updatedAt: new Date().toISOString() },
                tenant.customDomain
              );
            }
          }

          if (recipientEmail) {
            await TransactionalEmailService.sendAsync({
              tenantId: sub.tenantId,
              category: "account_suspended",
              to: recipientEmail,
              subject: `Acces suspendat — Abonament neachitat (${agencyName})`,
              headline: `Contul agenției „${agencyName}” a fost suspendat temporar`,
              bodyLines: [
                `Perioada de grație de 7 zile a expirat fără confirmarea plății.`,
                `Datele agenției dumneavoastră sunt păstrate în siguranță. Pentru reactivare instantanee, accesați secțiunea Abonament sau contactați suportul brokr.`,
              ],
              metadata: { reason },
            }).catch(() => {});
          }

          transitions.push({
            tenantId: sub.tenantId,
            subscriptionId: sub.id,
            previousStatus: "past_due",
            newStatus: "suspended",
            reason,
          });
          suspendedCount++;
        }
      }
    }

    const executedAt = new Date().toISOString();
    await PlatformAuditLogRepository.record({
      action: "subscription_lifecycle_sweep",
      actorId: actorEmail,
      actorEmail,
      targetType: "billing",
      targetId: "subscriptions",
      details: {
        evaluatedCount: allSubs.length,
        trialWarningsSentCount,
        movedToPastDueCount,
        suspendedCount,
      },
    }).catch(() => {});

    const result: LifecycleSweepResult = {
      evaluatedCount: allSubs.length,
      trialWarningsSentCount,
      movedToPastDueCount,
      suspendedCount,
      transitions,
      executedAt,
    };
    this.lastSweepResult = result;
    return result;
  }
}
