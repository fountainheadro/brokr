import {
  BillingProviderAdapter,
  CheckoutSessionParams,
  CheckoutSessionResult,
  CustomerPortalParams,
  CustomerPortalResult,
  WebhookEventPayload,
} from "../typ_billing";

/**
 * Mock Billing Provider Adapter:
 * Used for development, testing, and simulation environments without charging real payment cards.
 * Clearly labeled as development simulator.
 */
export class MockBillingProvider implements BillingProviderAdapter {
  public readonly providerName = "mock" as const;

  public async createCheckoutSession(params: CheckoutSessionParams): Promise<CheckoutSessionResult> {
    const sessionId = `cs_mock_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    let checkoutUrl = params.successUrl;

    const seatCount = Math.max(1, Math.min(500, Math.round(Number(params.seatCount || 1))));

    try {
      const url = new URL(params.successUrl);
      url.searchParams.set("session_id", sessionId);
      url.searchParams.set("provider", "mock");
      url.searchParams.set("selection_mode", params.selectionMode === "custom" ? "custom" : "plan");
      url.searchParams.set("plan_id", params.planId);
      url.searchParams.set("billing_interval", params.billingInterval);
      url.searchParams.set("seat_count", String(seatCount));
      if (Array.isArray(params.customModules) && params.customModules.length > 0) {
        url.searchParams.set("modules", params.customModules.join(","));
      }
      url.searchParams.set("simulated", "true");
      checkoutUrl = url.toString();
    } catch {
      const sep = params.successUrl.includes("?") ? "&" : "?";
      const modQuery =
        Array.isArray(params.customModules) && params.customModules.length > 0
          ? `&modules=${encodeURIComponent(params.customModules.join(","))}`
          : "";
      checkoutUrl = `${params.successUrl}${sep}session_id=${sessionId}&provider=mock&selection_mode=${params.selectionMode || "plan"}&plan_id=${encodeURIComponent(params.planId)}&billing_interval=${params.billingInterval}&seat_count=${seatCount}${modQuery}&simulated=true`;
    }

    return {
      sessionId,
      checkoutUrl,
      provider: "mock",
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    };
  }

  public async createCustomerPortalSession(params: CustomerPortalParams): Promise<CustomerPortalResult> {
    try {
      const url = new URL(params.returnUrl);
      url.searchParams.set("portal_simulated", "true");
      url.searchParams.set("tenant", params.tenantId);
      return { portalUrl: url.toString() };
    } catch {
      const sep = params.returnUrl.includes("?") ? "&" : "?";
      return {
        portalUrl: `${params.returnUrl}${sep}portal_simulated=true&tenant=${encodeURIComponent(params.tenantId)}`,
      };
    }
  }

  public verifyWebhookSignature(_payload: string | Buffer, signature: string): boolean {
    // In mock mode, accepts any signature matching "mock_sig_*" or non-empty in test
    return !!signature && signature.length > 5;
  }

  public parseWebhookEvent(payload: any): WebhookEventPayload {
    const body = typeof payload === "string" ? JSON.parse(payload) : payload;
    return {
      id: body.id || `evt_mock_${Date.now()}`,
      type: body.type || "checkout.session.completed",
      provider: "mock",
      createdAt: body.createdAt || body.created_at || new Date().toISOString(),
      data: body.data || body,
    };
  }
}
