import {
  BillingProviderAdapter,
  CheckoutSessionParams,
  CheckoutSessionResult,
  CustomerPortalParams,
  CustomerPortalResult,
  WebhookProcessResult,
} from "./typ_billing";
import { BillingInterval, DEFAULT_VAT_RATE, ModuleId, SubscriptionStatus } from "./typ_subscription";
import { MockBillingProvider } from "./adapters/adp_mock-billing";
import { StripeBillingProvider } from "./adapters/adp_stripe-billing";
import { SubscriptionService } from "./svc_subscription";
import { SubscriptionRepository } from "./repo_subscription";
import { PlanRepository } from "./repo_plan";
import { ModuleCatalogService } from "./svc_module";
import { CORE_FREE_MODULES, isValidModuleId, normalizeEffectiveModules } from "./cfg_modules";
import { computePerSeatBillingBreakdown } from "./svc_subscription-lifecycle";
import { InvoiceService } from "./svc_invoice";
import { TransactionalEmailService } from "../notifications/svc_transactional-email";
import { TenantResolutionService } from "../tenancy/svc_tenant-resolution";
import { PlatformAuditLogRepository } from "../platform/repo_platform-audit-log";
import { BillingEventsRepository, BillingEventLog } from "./repo_billing-events";
import { logger } from "../logger/logger";

export type { BillingEventLog };

function parseModuleList(raw: unknown): ModuleId[] {
  if (Array.isArray(raw)) {
    return Array.from(new Set(raw.filter((m): m is ModuleId => isValidModuleId(m))));
  }
  if (typeof raw === "string" && raw.trim()) {
    return Array.from(
      new Set(
        raw
          .split(",")
          .map((s) => s.trim())
          .filter((m): m is ModuleId => isValidModuleId(m))
      )
    );
  }
  return [];
}

function mapStripeSubscriptionStatus(stripeStatus: unknown): SubscriptionStatus | null {
  switch (String(stripeStatus || "").toLowerCase()) {
    case "active":
      return "active";
    case "trialing":
      return "trialing";
    case "past_due":
    case "unpaid":
    case "incomplete":
      return "past_due";
    case "canceled":
    case "cancelled":
    case "incomplete_expired":
      return "cancelled";
    case "paused":
      return "suspended";
    default:
      return null;
  }
}

export class BillingManager {
  private static mockProvider = new MockBillingProvider();
  private static stripeProvider = new StripeBillingProvider();

  public static getActiveProvider(): BillingProviderAdapter {
    if (this.stripeProvider.isConfigured()) {
      return this.stripeProvider;
    }
    return this.mockProvider;
  }

  public static getProviderStatus(): {
    activeProvider: "mock" | "stripe" | "netopia";
    stripeConfigured: boolean;
    isDevelopmentMode: boolean;
  } {
    return {
      activeProvider: this.getActiveProvider().providerName,
      stripeConfigured: this.stripeProvider.isConfigured(),
      isDevelopmentMode: !this.stripeProvider.isConfigured(),
    };
  }

  public static async createCheckoutSession(params: CheckoutSessionParams): Promise<CheckoutSessionResult> {
    const provider = this.getActiveProvider();
    return provider.createCheckoutSession(params);
  }

  public static async createCustomerPortalSession(params: CustomerPortalParams): Promise<CustomerPortalResult> {
    const provider = this.getActiveProvider();
    return provider.createCustomerPortalSession(params);
  }

  public static async syncSubscriptionCancelAtPeriodEnd(
    providerSubscriptionId: string | null | undefined,
    cancelAtPeriodEnd: boolean
  ): Promise<{ syncedWithStripe: boolean; stripeSubscriptionId?: string }> {
    return this.stripeProvider.updateSubscriptionCancelAtPeriodEnd(
      providerSubscriptionId,
      cancelAtPeriodEnd
    );
  }

  public static async testStripeConnection() {
    return this.stripeProvider.testConnection();
  }

  public static getEventLogs(): BillingEventLog[] {
    return BillingEventsRepository.getLogs();
  }

  /**
   * Synchronizes TenantRecord's cached planId, status, and enabledModules after any billing mutation.
   * Silently tolerates non-PlatformAdmin Firestore 403s in dev simulation while keeping local cache fresh.
   */
  private static async syncTenantAfterSubscriptionChange(
    tenantId: string,
    options: {
      planId?: string;
      status?: "active" | "trial" | "suspended" | "cancelled";
      enabledModules?: ModuleId[];
    }
  ): Promise<void> {
    const tenant = TenantResolutionService.getTenantById(tenantId);
    if (!tenant) return;

    const updated = {
      ...tenant,
      ...(options.planId ? { planId: options.planId } : {}),
      ...(options.status ? { status: options.status } : {}),
      ...(options.enabledModules ? { enabledModules: options.enabledModules } : {}),
      updatedAt: new Date().toISOString(),
    };

    try {
      await TenantResolutionService.saveTenantAsync(updated, updated.customDomain);
    } catch {
      TenantResolutionService.registerTenant(updated, updated.customDomain);
    }
  }

  private static async saveSubscriptionWithOptionalDevFallback(
    sub: Parameters<typeof SubscriptionRepository.saveAsync>[0],
    allowDevFallback: boolean
  ) {
    try {
      return await SubscriptionRepository.saveAsync(sub);
    } catch (err) {
      if (allowDevFallback) {
        return SubscriptionRepository.save(sub);
      }
      throw err;
    }
  }

  /**
   * Applies a completed checkout (either predefined plan OR exact modular custom bundle)
   * and updates Stripe/provider identifiers + tenant module cache.
   */
  private static async applyCheckoutCompletionAsync(params: {
    tenantId: string;
    selectionMode: "plan" | "custom";
    planId: string;
    customModules: ModuleId[];
    billingInterval: BillingInterval;
    seatCount?: number;
    provider: "mock" | "stripe" | "netopia";
    providerCustomerId?: string | null;
    providerSubscriptionId?: string | null;
    actorEmail: string;
    allowDevFallback?: boolean;
  }): Promise<{ actionTaken: string; effectiveModules: ModuleId[] }> {
    const {
      tenantId,
      selectionMode,
      planId,
      customModules,
      billingInterval,
      seatCount,
      provider,
      providerCustomerId,
      providerSubscriptionId,
      actorEmail,
      allowDevFallback = false,
    } = params;

    const now = new Date();
    const periodEnd = new Date(now);
    if (billingInterval === "year") {
      periodEnd.setFullYear(periodEnd.getFullYear() + 1);
    } else {
      periodEnd.setMonth(periodEnd.getMonth() + 1);
    }

    const parsedSeatCount =
      typeof seatCount === "number" && Number.isFinite(seatCount) && seatCount >= 1
        ? Math.min(500, Math.round(seatCount))
        : undefined;

    if (selectionMode === "custom" && customModules.length > 0) {
      let existing = await SubscriptionRepository.findByTenantIdAsync(tenantId);
      if (!existing) {
        const basePlan =
          PlanRepository.findById(planId) ||
          PlanRepository.findById("plan_starter") ||
          PlanRepository.list("active")[0];
        existing = await this.saveSubscriptionWithOptionalDevFallback(
          {
            id: `sub_${tenantId}`,
            tenantId,
            planId: basePlan?.id || "plan_starter",
            status: "active",
            billingInterval,
            currentPeriodStart: now.toISOString(),
            currentPeriodEnd: periodEnd.toISOString(),
            trialEnd: null,
            cancelAtPeriodEnd: false,
            cancelledAt: null,
            suspendedAt: null,
            suspendedReason: null,
            gracePeriodEnd: null,
            activeAddons: [],
            provider,
            providerCustomerId: providerCustomerId || `cus_${provider}_${tenantId}`,
            providerSubscriptionId: providerSubscriptionId || `sub_${provider}_${Date.now()}`,
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
          },
          allowDevFallback
        );
      }

      const normalizedCustom = normalizeEffectiveModules(customModules, { exactOverride: true });

      const resolvedSeatCount = parsedSeatCount ?? existing.seatCount ?? 1;

      const updatedSub = await this.saveSubscriptionWithOptionalDevFallback(
        {
          ...existing,
          status: "active",
          billingInterval,
          seatCount: resolvedSeatCount,
          currentPeriodStart: now.toISOString(),
          currentPeriodEnd: periodEnd.toISOString(),
          trialEnd: null,
          cancelAtPeriodEnd: false,
          cancelledAt: null,
          suspendedAt: null,
          suspendedReason: null,
          gracePeriodEnd: null,
          moduleOverrideMode: "exact",
          customModules: normalizedCustom,
          disabledModules: [],
          provider,
          providerCustomerId: providerCustomerId || existing.providerCustomerId || `cus_${provider}_${tenantId}`,
          providerSubscriptionId:
            providerSubscriptionId || existing.providerSubscriptionId || `sub_${provider}_${Date.now()}`,
        },
        allowDevFallback
      );

      await this.syncTenantAfterSubscriptionChange(tenantId, {
        planId: updatedSub.planId,
        status: "active",
        enabledModules: normalizedCustom,
      });

      await PlatformAuditLogRepository.record({
        action: "agency_custom_modules_updated",
        actorId: actorEmail,
        actorEmail,
        targetType: "agency",
        targetId: tenantId,
        tenantId,
        details: {
          source: `checkout_${provider}`,
          billingInterval,
          seatCount: resolvedSeatCount,
          moduleOverrideMode: "exact",
          customModules: normalizedCustom,
        },
      });

      const paidCustomModules = normalizedCustom.filter((m) => !CORE_FREE_MODULES.includes(m));
      const unitMonthlySum = paidCustomModules.reduce((acc, modId) => {
        const def = ModuleCatalogService.getModuleById(modId);
        return acc + Number(def?.addonPriceMonthly || 0);
      }, 0);
      const customBreakdown = computePerSeatBillingBreakdown({
        unitPriceMonthly: unitMonthlySum,
        billingInterval,
        seatCount: resolvedSeatCount,
        vatRate: DEFAULT_VAT_RATE,
        currency: "EUR",
      });

      if (customBreakdown.subtotalNet > 0) {
        await InvoiceService.issueInvoiceAsync({
          tenantId,
          type: "fiscal",
          status: "paid",
          billingInterval,
          seatCount: resolvedSeatCount,
          planId: updatedSub.planId,
          planDisplayName: `Pachet Modular Custom (${paidCustomModules.length} module)`,
          currency: "EUR",
          subtotalNet: customBreakdown.subtotalNet,
          vatRate: customBreakdown.vatRate,
          periodStart: updatedSub.currentPeriodStart,
          periodEnd: updatedSub.currentPeriodEnd,
          actorEmail,
          notes: `Plată procesată prin ${provider.toUpperCase()}.`,
        }).catch(() => {});
      }

      return {
        actionTaken: `Pachet modular personalizat activat (${normalizedCustom.length} module, ${resolvedSeatCount} ${resolvedSeatCount === 1 ? "agent" : "agenți"}, facturare ${billingInterval === "year" ? "anuală" : "lunară"}).`,
        effectiveModules: normalizedCustom,
      };
    }

    // Predefined plan checkout
    const plan = PlanRepository.findById(planId);
    const existing = await SubscriptionRepository.findByTenantIdAsync(tenantId);
    const resolvedSeatCount = parsedSeatCount ?? existing?.seatCount ?? 1;
    let saved;
    try {
      saved = await SubscriptionService.changePlanAsync(
        tenantId,
        plan?.id || planId,
        billingInterval,
        actorEmail,
        resolvedSeatCount
      );
    } catch (err) {
      if (!allowDevFallback || !plan) throw err;
      saved = SubscriptionRepository.save({
        id: existing?.id || `sub_${tenantId}`,
        tenantId,
        planId: plan.id,
        status: "active",
        billingInterval,
        seatCount: resolvedSeatCount,
        currentPeriodStart: now.toISOString(),
        currentPeriodEnd: periodEnd.toISOString(),
        trialEnd: null,
        cancelAtPeriodEnd: false,
        cancelledAt: null,
        suspendedAt: null,
        suspendedReason: null,
        gracePeriodEnd: null,
        activeAddons: existing?.activeAddons || [],
        moduleOverrideMode: "additive",
        customModules: [],
        disabledModules: [],
        provider,
        providerCustomerId: providerCustomerId || existing?.providerCustomerId || `cus_${provider}_${tenantId}`,
        providerSubscriptionId:
          providerSubscriptionId || existing?.providerSubscriptionId || `sub_${provider}_${Date.now()}`,
        createdAt: existing?.createdAt || now.toISOString(),
        updatedAt: now.toISOString(),
      });
    }

    const syncedSub = await this.saveSubscriptionWithOptionalDevFallback(
      {
        ...saved,
        seatCount: resolvedSeatCount,
        provider,
        providerCustomerId: providerCustomerId || saved.providerCustomerId,
        providerSubscriptionId: providerSubscriptionId || saved.providerSubscriptionId,
      },
      allowDevFallback
    );

    const effectiveModules = normalizeEffectiveModules(plan?.includedModules || []);
    await this.syncTenantAfterSubscriptionChange(tenantId, {
      planId: syncedSub.planId,
      status: "active",
      enabledModules: effectiveModules,
    });

    if (plan) {
      const planBreakdown = computePerSeatBillingBreakdown({
        unitPriceMonthly: plan.priceMonthly,
        unitPriceAnnual: plan.priceAnnual,
        billingInterval,
        seatCount: resolvedSeatCount,
        vatRate: plan.vatRate ?? DEFAULT_VAT_RATE,
        currency: plan.currency,
      });
      if (planBreakdown.subtotalNet > 0) {
        await InvoiceService.issueInvoiceAsync({
          tenantId,
          type: "fiscal",
          status: "paid",
          billingInterval,
          seatCount: resolvedSeatCount,
          planId: plan.id,
          planDisplayName: `Abonament ${plan.displayName}`,
          currency: plan.currency,
          subtotalNet: planBreakdown.subtotalNet,
          vatRate: planBreakdown.vatRate,
          periodStart: syncedSub.currentPeriodStart,
          periodEnd: syncedSub.currentPeriodEnd,
          actorEmail,
          notes: `Plată procesată prin ${provider.toUpperCase()}.`,
        }).catch(() => {});
      }
    }

    return {
      actionTaken: `Abonament ${plan?.displayName || planId} activat pentru ${resolvedSeatCount} ${resolvedSeatCount === 1 ? "agent" : "agenți"} (${billingInterval === "year" ? "anual" : "lunar"}).`,
      effectiveModules,
    };
  }

  /**
   * Safe dev/preview simulated checkout completion.
   * Strictly disabled when live Stripe is configured OR in production without explicit opt-in.
   */
  public static async completeMockCheckoutAsync(params: {
    tenantId: string;
    sessionId: string;
    selectionMode: "plan" | "custom";
    planId: string;
    customModules: ModuleId[];
    billingInterval: BillingInterval;
    seatCount?: number;
    actorEmail: string;
  }): Promise<{ actionTaken: string; effectiveModules: ModuleId[] }> {
    if (this.stripeProvider.isConfigured()) {
      throw new Error(
        "Finalizarea simulată este dezactivată când Stripe live este configurat. Confirmarea se face automat prin webhook Stripe."
      );
    }
    if (
      process.env.NODE_ENV === "production" &&
      process.env.ALLOW_MOCK_BILLING_IN_PRODUCTION !== "true"
    ) {
      throw new Error("Finalizarea simulată a checkout-ului este dezactivată în producție.");
    }

    return this.applyCheckoutCompletionAsync({
      tenantId: params.tenantId,
      selectionMode: params.selectionMode,
      planId: params.planId,
      customModules: params.customModules,
      billingInterval: params.billingInterval,
      seatCount: params.seatCount,
      provider: "mock",
      providerCustomerId: `cus_mock_${params.tenantId}`,
      providerSubscriptionId: `sub_mock_${params.sessionId}`,
      actorEmail: params.actorEmail,
      allowDevFallback: true,
    });
  }

  /**
   * Processes incoming webhook events atomically and idempotently across instances and restarts.
   */
  public static async processWebhook(
    rawBody: string | Buffer | any,
    signature: string,
    providerName?: "mock" | "stripe"
  ): Promise<WebhookProcessResult> {
    const provider = providerName === "stripe" ? this.stripeProvider : this.getActiveProvider();

    if (
      process.env.NODE_ENV === "production" &&
      provider.providerName === "mock" &&
      process.env.ALLOW_MOCK_BILLING_IN_PRODUCTION !== "true"
    ) {
      logger.recordMetric("billing_webhook_failure");
      throw new Error("Procesarea webhook-urilor mock este dezactivată în producție.");
    }

    // 1. Signature validation
    const isValidSignature = provider.verifyWebhookSignature(rawBody, signature);
    if (!isValidSignature && provider.providerName !== "mock") {
      logger.recordMetric("billing_webhook_failure");
      throw new Error("Semnătura webhook-ului este invalidă.");
    }

    // 2. Parse event payload
    const event = provider.parseWebhookEvent(rawBody);
    if (!event?.id || !event?.type) {
      logger.recordMetric("billing_webhook_failure");
      throw new Error("Payload-ul webhook-ului nu conține un ID sau tip de eveniment valid.");
    }

    const tenantId =
      event.data?.tenantId ||
      event.data?.metadata?.tenantId ||
      event.data?.client_reference_id ||
      event.data?.tenant_id ||
      event.data?.metadata?.tenant_id ||
      event.data?.subscription_details?.metadata?.tenantId;
    const eventTs = event.createdAt ? new Date(event.createdAt).getTime() : Date.now();
    const safeEventTs = Number.isNaN(eventTs) ? Date.now() : eventTs;

    // 3. Atomic Idempotency Lock: only ONE concurrent or post-restart caller acquires this event ID
    const acquired = await BillingEventsRepository.tryAcquireEvent(event.id, {
      provider: event.provider,
      eventType: event.type,
      tenantId,
      eventTs: safeEventTs,
    });

    if (!acquired) {
      BillingEventsRepository.appendLog({
        id: event.id,
        provider: event.provider,
        eventType: event.type,
        tenantId,
        status: "duplicate",
        receivedAt: new Date().toISOString(),
      });

      return {
        handled: true,
        duplicate: true,
        eventId: event.id,
        eventType: event.type,
        tenantId,
        actionTaken: "Eveniment ignorat (deja procesat anterior).",
      };
    }

    // 4. Persistent Out-of-Order Ordering Check per tenant
    if (tenantId) {
      const subscriptionId =
        event.data?.subscriptionId || event.data?.subscription_id || event.data?.subscription || null;
      const ordering = await BillingEventsRepository.checkAndAdvanceTenantOrdering(
        tenantId,
        event.id,
        safeEventTs,
        subscriptionId
      );

      if (ordering.isStale) {
        const staleMsg =
          "Eveniment mai vechi decât ultima stare procesată (ignorat pentru protecție out-of-order).";
        BillingEventsRepository.markEventOutcome(event.id, "ignored", { reason: staleMsg });
        BillingEventsRepository.appendLog({
          id: event.id,
          provider: event.provider,
          eventType: event.type,
          tenantId,
          status: "ignored",
          details: { actionTaken: staleMsg },
          receivedAt: new Date().toISOString(),
        });

        return {
          handled: true,
          duplicate: false,
          eventId: event.id,
          eventType: event.type,
          tenantId,
          actionTaken: staleMsg,
        };
      }
    }

    let actionTaken = "Eveniment recepționat și înregistrat.";

    try {
      switch (event.type) {
        case "checkout.session.completed": {
          const selectionModeRaw =
            event.data?.selectionMode ||
            event.data?.metadata?.selectionMode ||
            event.data?.selection_mode ||
            event.data?.metadata?.selection_mode;
          const selectionMode: "plan" | "custom" =
            selectionModeRaw === "custom" ? "custom" : "plan";

          const planId =
            event.data?.planId ||
            event.data?.metadata?.planId ||
            event.data?.plan_id ||
            event.data?.metadata?.plan_id ||
            "plan_professional";

          const intervalRaw =
            event.data?.billingInterval ||
            event.data?.metadata?.billingInterval ||
            event.data?.billing_interval ||
            event.data?.metadata?.billing_interval ||
            "month";
          const billingInterval: BillingInterval = intervalRaw === "year" ? "year" : "month";

          const customModules = parseModuleList(
            event.data?.customModules ||
              event.data?.metadata?.customModules ||
              event.data?.custom_modules ||
              event.data?.metadata?.custom_modules
          );

          const rawSeatCount =
            event.data?.seatCount ||
            event.data?.metadata?.seatCount ||
            event.data?.seat_count ||
            event.data?.metadata?.seat_count;
          const seatCount = rawSeatCount ? Number(rawSeatCount) : undefined;

          const providerCustomerId =
            typeof event.data?.customer === "string"
              ? event.data.customer
              : event.data?.customer?.id || null;
          const providerSubscriptionId =
            typeof event.data?.subscription === "string"
              ? event.data.subscription
              : event.data?.subscription?.id || null;

          if (tenantId) {
            const applied = await this.applyCheckoutCompletionAsync({
              tenantId,
              selectionMode,
              planId,
              customModules,
              billingInterval,
              seatCount,
              provider: event.provider,
              providerCustomerId,
              providerSubscriptionId,
              actorEmail: `webhook_${event.provider}`,
            });
            actionTaken = applied.actionTaken;
          }
          break;
        }

        case "customer.subscription.updated": {
          if (tenantId) {
            const existing = await SubscriptionRepository.findByTenantIdAsync(tenantId);
            const mappedStatus = mapStripeSubscriptionStatus(event.data?.status);
            if (existing) {
              const currentPeriodEnd =
                typeof event.data?.current_period_end === "number"
                  ? new Date(event.data.current_period_end * 1000).toISOString()
                  : existing.currentPeriodEnd;
              const updatedSub = await SubscriptionRepository.saveAsync({
                ...existing,
                status: mappedStatus || existing.status,
                cancelAtPeriodEnd:
                  typeof event.data?.cancel_at_period_end === "boolean"
                    ? event.data.cancel_at_period_end
                    : existing.cancelAtPeriodEnd,
                currentPeriodEnd,
                provider: event.provider,
                providerSubscriptionId:
                  typeof event.data?.id === "string"
                    ? event.data.id
                    : existing.providerSubscriptionId,
                providerCustomerId:
                  typeof event.data?.customer === "string"
                    ? event.data.customer
                    : existing.providerCustomerId,
              });
              if (mappedStatus === "active" || mappedStatus === "suspended" || mappedStatus === "cancelled") {
                await this.syncTenantAfterSubscriptionChange(tenantId, {
                  status: mappedStatus,
                });
              }
              actionTaken = `Abonament sincronizat din portalul de facturare (stare: ${updatedSub.status}).`;
            }
          }
          break;
        }

        case "invoice.payment_succeeded": {
          if (tenantId) {
            await SubscriptionService.updateStatusAsync(
              tenantId,
              "active",
              "Plată recurentă confirmată.",
              `webhook_${event.provider}`
            );
            await this.syncTenantAfterSubscriptionChange(tenantId, { status: "active" });

            const existingSub = await SubscriptionRepository.findByTenantIdAsync(tenantId);
            const plan = existingSub ? PlanRepository.findById(existingSub.planId) : null;
            const seats = Math.max(1, Number(existingSub?.seatCount || 1));
            const interval: BillingInterval = existingSub?.billingInterval === "year" ? "year" : "month";
            if (plan) {
              const breakdown = computePerSeatBillingBreakdown({
                unitPriceMonthly: plan.priceMonthly,
                unitPriceAnnual: plan.priceAnnual,
                billingInterval: interval,
                seatCount: seats,
                vatRate: plan.vatRate ?? DEFAULT_VAT_RATE,
                currency: plan.currency,
              });
              if (breakdown.subtotalNet > 0) {
                await InvoiceService.issueInvoiceAsync({
                  tenantId,
                  type: "fiscal",
                  status: "paid",
                  billingInterval: interval,
                  seatCount: seats,
                  planId: plan.id,
                  planDisplayName: `Reînnoire Abonament ${plan.displayName}`,
                  currency: plan.currency,
                  subtotalNet: breakdown.subtotalNet,
                  vatRate: breakdown.vatRate,
                  periodStart: existingSub?.currentPeriodStart,
                  periodEnd: existingSub?.currentPeriodEnd,
                  actorEmail: `webhook_${event.provider}`,
                  notes: `Reînnoire recurentă confirmată prin ${event.provider.toUpperCase()}.`,
                }).catch(() => {});
              }
            }
            actionTaken = "Plată confirmată, abonament menținut activ și factură emisă.";
          }
          break;
        }

        case "invoice.payment_failed": {
          if (tenantId) {
            await SubscriptionService.updateStatusAsync(
              tenantId,
              "past_due",
              "Plata recurentă a eșuat. S-a inițiat perioada de grație de 7 zile.",
              `webhook_${event.provider}`
            );
            const tenant = TenantResolutionService.getTenantById(tenantId);
            const recipientEmail =
              tenant?.billingProfile?.billingEmail || tenant?.branding?.contactEmail || "";
            if (recipientEmail) {
              await TransactionalEmailService.sendAsync({
                tenantId,
                category: "payment_failed",
                to: recipientEmail,
                subject: `Plată eșuată — Perioadă de grație 7 zile (${tenant?.name || tenantId})`,
                headline: "Plata abonamentului nu a putut fi procesată",
                bodyLines: [
                  `Plata recurentă pentru agenția „${tenant?.name || tenantId}” a eșuat.`,
                  `Am activat o perioadă de grație de 7 zile în care echipa poate lucra fără întreruperi.`,
                  `Actualizați metoda de plată din Administrare Agenție -> Abonament pentru a evita suspendarea automată.`,
                ],
                metadata: { provider: event.provider, eventId: event.id },
              }).catch(() => {});
            }
            actionTaken = "Plată eșuată, stare trecută în past_due cu perioadă de grație.";
          }
          break;
        }

        case "customer.subscription.deleted": {
          if (tenantId) {
            await SubscriptionService.updateStatusAsync(
              tenantId,
              "cancelled",
              "Abonamentul a fost anulat la furnizorul de plăți.",
              `webhook_${event.provider}`
            );
            await this.syncTenantAfterSubscriptionChange(tenantId, { status: "cancelled" });
            actionTaken = "Abonament anulat conform solicitării furnizorului.";
          }
          break;
        }

        default:
          actionTaken = `Eveniment netratat specific (${event.type}).`;
          break;
      }

      BillingEventsRepository.markEventOutcome(event.id, "processed", { actionTaken });
      BillingEventsRepository.appendLog({
        id: event.id,
        provider: event.provider,
        eventType: event.type,
        tenantId,
        status: "processed",
        details: { actionTaken },
        receivedAt: new Date().toISOString(),
      });

      await PlatformAuditLogRepository.record({
        action: "billing_webhook_processed",
        actorId: `webhook_${event.provider}`,
        actorEmail: `webhook@${event.provider}.com`,
        targetType: "agency",
        targetId: tenantId || "unknown",
        tenantId,
        details: { eventId: event.id, eventType: event.type, actionTaken },
      });

      return {
        handled: true,
        duplicate: false,
        eventId: event.id,
        eventType: event.type,
        tenantId,
        actionTaken,
      };
    } catch (err: any) {
      logger.recordMetric("billing_webhook_failure");
      BillingEventsRepository.markEventOutcome(event.id, "failed", {
        error: err?.message || String(err),
      });
      BillingEventsRepository.appendLog({
        id: event.id,
        provider: event.provider,
        eventType: event.type,
        tenantId,
        status: "failed",
        details: { error: err?.message || String(err) },
        receivedAt: new Date().toISOString(),
      });

      return {
        handled: false,
        duplicate: false,
        eventId: event.id,
        eventType: event.type,
        tenantId,
        error: err?.message || String(err),
      };
    }
  }

  public static resetDefaults(): void {
    BillingEventsRepository.resetAll();
  }
}
