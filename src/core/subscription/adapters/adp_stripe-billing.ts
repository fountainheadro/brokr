import crypto from "crypto";
import axios from "axios";
import {
  BillingProviderAdapter,
  CheckoutSessionParams,
  CheckoutSessionResult,
  CustomerPortalParams,
  CustomerPortalResult,
  WebhookEventPayload,
} from "../typ_billing";

const STRIPE_API_BASE = "https://api.stripe.com/v1";
const STRIPE_TIMEOUT_MS = 15_000;

export class StripeBillingProvider implements BillingProviderAdapter {
  public readonly providerName = "stripe" as const;

  private apiKey: string | null = null;
  private webhookSecret: string | null = null;

  constructor(apiKey?: string, webhookSecret?: string) {
    this.apiKey =
      apiKey || (typeof process !== "undefined" ? process.env.STRIPE_SECRET_KEY || null : null);
    this.webhookSecret =
      webhookSecret ||
      (typeof process !== "undefined" ? process.env.STRIPE_WEBHOOK_SECRET || null : null);
  }

  public isConfigured(): boolean {
    return !!this.apiKey;
  }

  private getAuthHeaders(): Record<string, string> {
    if (!this.apiKey) {
      throw new Error("Stripe Billing nu este configurat (STRIPE_SECRET_KEY lipsește).");
    }
    return {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    };
  }

  private extractStripeError(err: any, fallbackMessage: string): string {
    const stripeMsg = err?.response?.data?.error?.message;
    if (typeof stripeMsg === "string" && stripeMsg.trim()) {
      return `Stripe: ${stripeMsg.trim()}`;
    }
    return err?.message || fallbackMessage;
  }

  private async ensureStripeCustomerId(
    existingCustomerId: string | null | undefined,
    email: string,
    tenantId: string,
    agencyName?: string
  ): Promise<string | null> {
    if (existingCustomerId && existingCustomerId.startsWith("cus_") && !existingCustomerId.startsWith("cus_mock_")) {
      return existingCustomerId;
    }

    try {
      const form = new URLSearchParams();
      form.append("email", email);
      if (agencyName) {
        form.append("name", agencyName);
      }
      form.append("metadata[tenantId]", tenantId);

      const response = await axios.post(`${STRIPE_API_BASE}/customers`, form.toString(), {
        headers: this.getAuthHeaders(),
        timeout: STRIPE_TIMEOUT_MS,
      });

      return typeof response.data?.id === "string" ? response.data.id : null;
    } catch {
      return null;
    }
  }

  public async createCheckoutSession(params: CheckoutSessionParams): Promise<CheckoutSessionResult> {
    if (!this.isConfigured()) {
      throw new Error(
        "Stripe Billing nu este configurat (STRIPE_SECRET_KEY lipsește). Vă rugăm să utilizați adaptorul mock sau să configurați cheia Stripe."
      );
    }

    const currency = params.currency.toLowerCase();
    const interval = params.billingInterval === "year" ? "year" : "month";
    const selectionMode = params.selectionMode === "custom" ? "custom" : "plan";
    const seatCount = Math.max(1, Math.min(500, Math.round(Number(params.seatCount || 1))));
    const customModulesCsv = Array.isArray(params.customModules)
      ? params.customModules.join(",")
      : "";

    const form = new URLSearchParams();
    form.append("mode", "subscription");
    form.append("success_url", params.successUrl);
    form.append("cancel_url", params.cancelUrl);
    form.append("client_reference_id", params.tenantId);
    form.append("allow_promotion_codes", "true");
    form.append("tax_id_collection[enabled]", "true");

    if (
      params.providerCustomerId &&
      params.providerCustomerId.startsWith("cus_") &&
      !params.providerCustomerId.startsWith("cus_mock_")
    ) {
      form.append("customer", params.providerCustomerId);
    } else if (params.customerEmail) {
      form.append("customer_email", params.customerEmail);
    }

    const items =
      Array.isArray(params.lineItems) && params.lineItems.length > 0
        ? params.lineItems.filter((item) => item.unitAmount > 0)
        : [
            {
              name: params.planDisplayName,
              description: `Abonament ${params.agencyName} (${interval === "year" ? "anual" : "lunar"}, per agent)`,
              unitAmount: params.amount,
              quantity: seatCount,
            },
          ];

    if (items.length === 0) {
      throw new Error("Nu există linii tarifabile valide pentru inițierea sesiunii Stripe Checkout.");
    }

    const checkoutItems = [...items];
    if (typeof params.vatAmount === "number" && params.vatAmount > 0) {
      const vatPct = Math.round((params.vatRate ?? 0.19) * 100);
      checkoutItems.push({
        name: `TVA (${vatPct}%)`,
        description: `Taxă pe valoarea adăugată (${vatPct}%) pentru ${seatCount} ${seatCount === 1 ? "agent" : "agenți"}`,
        unitAmount: params.vatAmount,
        quantity: 1,
      });
    }

    checkoutItems.forEach((item, index) => {
      const unitAmountMinor = Math.max(50, Math.round(item.unitAmount * 100));
      form.append(`line_items[${index}][quantity]`, String(item.quantity || 1));
      form.append(`line_items[${index}][price_data][currency]`, currency);
      form.append(`line_items[${index}][price_data][unit_amount]`, String(unitAmountMinor));
      form.append(`line_items[${index}][price_data][recurring][interval]`, interval);
      form.append(`line_items[${index}][price_data][product_data][name]`, item.name.slice(0, 120));
      if (item.description) {
        form.append(
          `line_items[${index}][price_data][product_data][description]`,
          item.description.slice(0, 250)
        );
      }
    });

    const sessionMetadata: Record<string, string> = {
      tenantId: params.tenantId,
      agencyName: params.agencyName.slice(0, 100),
      selectionMode,
      planId: params.planId,
      billingInterval: interval,
      seatCount: String(seatCount),
      ...(customModulesCsv ? { customModules: customModulesCsv } : {}),
      ...(params.metadata || {}),
    };

    for (const [key, value] of Object.entries(sessionMetadata)) {
      form.append(`metadata[${key}]`, String(value));
      form.append(`subscription_data[metadata][${key}]`, String(value));
    }

    try {
      const response = await axios.post(`${STRIPE_API_BASE}/checkout/sessions`, form.toString(), {
        headers: this.getAuthHeaders(),
        timeout: STRIPE_TIMEOUT_MS,
      });

      const session = response.data;
      if (!session?.id || !session?.url) {
        throw new Error("Stripe nu a returnat un URL de checkout valid.");
      }

      return {
        sessionId: session.id,
        checkoutUrl: session.url,
        provider: "stripe",
        expiresAt: session.expires_at
          ? new Date(session.expires_at * 1000).toISOString()
          : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      };
    } catch (err: any) {
      throw new Error(this.extractStripeError(err, "Eroare la crearea sesiunii Stripe Checkout."));
    }
  }

  public async createCustomerPortalSession(
    params: CustomerPortalParams
  ): Promise<CustomerPortalResult> {
    if (!this.isConfigured()) {
      throw new Error("Stripe Billing nu este configurat.");
    }

    const customerId = await this.ensureStripeCustomerId(
      params.providerCustomerId,
      params.customerEmail,
      params.tenantId
    );
    if (!customerId) {
      throw new Error(
        "Nu există încă un profil de client Stripe activ pentru această agenție. Finalizați mai întâi un checkout."
      );
    }

    const form = new URLSearchParams();
    form.append("customer", customerId);
    form.append("return_url", params.returnUrl);

    try {
      const response = await axios.post(
        `${STRIPE_API_BASE}/billing_portal/sessions`,
        form.toString(),
        {
          headers: this.getAuthHeaders(),
          timeout: STRIPE_TIMEOUT_MS,
        }
      );

      if (!response.data?.url) {
        throw new Error("Stripe nu a returnat un URL de portal valid.");
      }

      return {
        portalUrl: response.data.url,
      };
    } catch (err: any) {
      throw new Error(
        this.extractStripeError(err, "Eroare la deschiderea portalului Stripe Customer Portal.")
      );
    }
  }

  public verifyWebhookSignature(payload: string | Buffer, signature: string): boolean {
    if (!this.webhookSecret) {
      return false;
    }

    try {
      // Signature header format: t=timestamp,v1=signature
      const parts = signature.split(",");
      const timestampPart = parts.find((p) => p.startsWith("t="));
      const sigParts = parts.filter((p) => p.startsWith("v1="));

      if (!timestampPart || sigParts.length === 0) return false;

      const timestampStr = timestampPart.slice(2);
      const timestampSec = parseInt(timestampStr, 10);

      if (!timestampStr || Number.isNaN(timestampSec)) return false;
      const nowSec = Math.floor(Date.now() / 1000);
      if (Math.abs(nowSec - timestampSec) > 300) {
        return false;
      }

      const payloadString = typeof payload === "string" ? payload : payload.toString("utf8");
      const signedPayload = `${timestampStr}.${payloadString}`;

      const computedSig = crypto
        .createHmac("sha256", this.webhookSecret)
        .update(signedPayload, "utf8")
        .digest("hex");

      const computedBuf = Buffer.from(computedSig, "utf8");
      return sigParts.some((part) => {
        const expectedBuf = Buffer.from(part.slice(3), "utf8");
        if (computedBuf.length !== expectedBuf.length) return false;
        return crypto.timingSafeEqual(computedBuf, expectedBuf);
      });
    } catch {
      return false;
    }
  }

  public parseWebhookEvent(payload: any): WebhookEventPayload {
    const event = typeof payload === "string" ? JSON.parse(payload) : payload;
    return {
      id: event.id,
      type: event.type,
      provider: "stripe",
      createdAt: event.created ? new Date(event.created * 1000).toISOString() : new Date().toISOString(),
      data: event.data?.object || event.data || {},
    };
  }

  /**
   * Updates Stripe subscription `cancel_at_period_end` flag when a real Stripe subscription exists.
   * Mock or non-Stripe subscription IDs are safely skipped so dev/mock environments remain seamless.
   */
  public async updateSubscriptionCancelAtPeriodEnd(
    providerSubscriptionId: string | null | undefined,
    cancelAtPeriodEnd: boolean
  ): Promise<{ syncedWithStripe: boolean; stripeSubscriptionId?: string }> {
    const key = this.apiKey || (typeof process !== "undefined" ? process.env.STRIPE_SECRET_KEY || null : null);
    if (!key) {
      return { syncedWithStripe: false };
    }
    if (
      !providerSubscriptionId ||
      !providerSubscriptionId.startsWith("sub_") ||
      providerSubscriptionId.startsWith("sub_mock_")
    ) {
      return { syncedWithStripe: false };
    }

    const form = new URLSearchParams();
    form.append("cancel_at_period_end", cancelAtPeriodEnd ? "true" : "false");

    try {
      await axios.post(
        `${STRIPE_API_BASE}/subscriptions/${encodeURIComponent(providerSubscriptionId)}`,
        form.toString(),
        {
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          timeout: STRIPE_TIMEOUT_MS,
        }
      );
      return { syncedWithStripe: true, stripeSubscriptionId: providerSubscriptionId };
    } catch (err: any) {
      throw new Error(
        this.extractStripeError(
          err,
          "Eroare la sincronizarea stării de anulare/reactivare în Stripe."
        )
      );
    }
  }

  /**
   * Performs a read-only Stripe API connectivity check (GET /v1/balance) without exposing credentials.
   */
  public async testConnection(): Promise<{
    ok: boolean;
    mode: "live" | "test" | "mock";
    latencyMs: number;
    message: string;
  }> {
    const started = Date.now();
    const key = this.apiKey || (typeof process !== "undefined" ? process.env.STRIPE_SECRET_KEY || null : null);
    if (!key) {
      return {
        ok: true,
        mode: "mock",
        latencyMs: Date.now() - started,
        message: "STRIPE_SECRET_KEY nu este setat — platforma rulează sigur în modul Mock Checkout.",
      };
    }

    const detectedMode: "live" | "test" = key.startsWith("sk_live_") ? "live" : "test";
    try {
      const response = await axios.get(`${STRIPE_API_BASE}/balance`, {
        headers: { Authorization: `Bearer ${key}` },
        timeout: STRIPE_TIMEOUT_MS,
      });
      const livemode = Boolean(response.data?.livemode);
      return {
        ok: true,
        mode: livemode ? "live" : detectedMode,
        latencyMs: Date.now() - started,
        message: `Conexiune Stripe confirmată (${livemode ? "LIVE" : "TEST"}).`,
      };
    } catch (err: any) {
      return {
        ok: false,
        mode: detectedMode,
        latencyMs: Date.now() - started,
        message: this.extractStripeError(err, "Conexiunea cu API-ul Stripe a eșuat."),
      };
    }
  }
}
