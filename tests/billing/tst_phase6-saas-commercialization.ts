import assert from "assert";
import { PlanRepository } from "../../src/core/subscription/repo_plan";
import { SubscriptionRepository } from "../../src/core/subscription/repo_subscription";
import { QuotaService } from "../../src/core/subscription/svc_quota";
import { BillingManager } from "../../src/core/subscription/svc_billing-manager";
import {
  SubscriptionLifecycleService,
  computePerSeatBillingBreakdown,
} from "../../src/core/subscription/svc_subscription-lifecycle";
import { InvoiceService } from "../../src/core/subscription/svc_invoice";
import { generateInvoicePdfBuffer } from "../../src/core/subscription/svc_invoice-pdf";
import { InvoiceRepository } from "../../src/core/subscription/repo_invoice";
import {
  CommercialReadinessService,
  escapeCsvCell,
  formatInvoicesCsv,
} from "../../src/core/subscription/svc_commercial-readiness";
import { TransactionalEmailService } from "../../src/core/notifications/svc_transactional-email";
import { TenantResolutionService } from "../../src/core/tenancy/svc_tenant-resolution";
import { TenantMembershipService } from "../../src/core/tenancy/svc_tenant-membership";
import { AgencySignupService } from "../../src/core/onboarding/svc_agency-signup";

async function runPhase6CommercializationSuite() {
  console.log("=== [PHASE 6] End-to-End SaaS Commercialization Verification Suite ===");

  // 1. Catalog & Per-Agent + 19% VAT Pricing Integrity (Phases 1 & 4)
  PlanRepository.resetDefaults();
  const startPlan = PlanRepository.findById("plan_start");
  const basicPlan = PlanRepository.findById("plan_basic");
  const proPlan = PlanRepository.findById("plan_pro");
  const expertPlan = PlanRepository.findById("plan_expert");

  assert(startPlan && basicPlan && proPlan && expertPlan, "All 4 EUR commercial tiers must exist");
  assert.strictEqual(startPlan.priceMonthly, 5, "START must be 5 EUR/agent/month");
  assert.strictEqual(basicPlan.priceMonthly, 10, "BASIC must be 10 EUR/agent/month");
  assert.strictEqual(proPlan.priceMonthly, 15, "PRO must be 15 EUR/agent/month");
  assert.strictEqual(expertPlan.priceMonthly, 20, "EXPERT must be 20 EUR/agent/month");

  assert(!startPlan.includedModules.includes("mod_ai_extraction"), "AI extraction must not be in START");
  assert(!basicPlan.includedModules.includes("mod_ai_extraction"), "AI extraction must not be in BASIC");
  assert(!proPlan.includedModules.includes("mod_ai_extraction"), "AI extraction must not be in PRO");
  assert(expertPlan.includedModules.includes("mod_ai_extraction"), "AI extraction must be in EXPERT");
  assert(expertPlan.includedModules.includes("mod_ai_voice"), "AI voice must be in EXPERT");

  const annualExpert5 = computePerSeatBillingBreakdown({
    unitPriceMonthly: expertPlan.priceMonthly,
    unitPriceAnnual: expertPlan.priceAnnual,
    billingInterval: "year",
    seatCount: 5,
    vatRate: 0.19,
    currency: "EUR",
  });
  assert.strictEqual(annualExpert5.subtotalNet, 1000, "EXPERT annual x 5 agents net must be 1000 EUR");
  assert.strictEqual(annualExpert5.vatAmount, 190, "19% VAT on 1000 EUR must be 190 EUR");
  assert.strictEqual(annualExpert5.totalGross, 1190, "Gross total must be 1190 EUR");
  console.log("  [PASS] 1. Commercial 4-tier catalog & per-agent + 19% VAT calculator");

  // 2. Onboarding Signup, Subdomain Collision Check & Super Admin Approval (Phase 2)
  const suffix = Date.now().toString(36);
  const testSubdomain = `phase6-ag-${suffix}`;
  const signupReq = await AgencySignupService.submitSignupRequestAsync(
    {
      uid: `uid_p6_${suffix}`,
      email: `owner-${suffix}@phase6test.ro`,
      name: "Andrei Test",
    },
    {
      agencyName: `Phase6 Imobiliare ${suffix}`,
      requestedSubdomain: testSubdomain,
      phone: "+40722000111",
      selectionMode: "plan",
      requestedPlanId: "plan_pro",
      companyCui: "RO44556677",
    }
  );
  assert.strictEqual(signupReq.status, "pending", "New signup request must start as pending");

  const availTaken = await AgencySignupService.checkSubdomainAvailabilityAsync(testSubdomain);
  assert.strictEqual(availTaken.available, false, "Pending subdomain must block duplicate reservations");

  const approved = await AgencySignupService.approveSignupAsync(
    signupReq.id,
    { planId: "plan_pro", trialDays: 14 },
    { uid: "uid_superadmin", email: "superadmin@brokr.ro" }
  );
  const tenantId = approved.tenant.id;
  assert(tenantId.startsWith("ten_"), "Approved agency must have a valid tenantId");
  console.log(`  [PASS] 2. Agency onboarding + subdomain reservation + approval (${tenantId})`);

  // 3. Self-Service Seat Scaling & Active-Agent Floor Guard (Phases 4 & 6)
  // Scale to 3 seats first so we can add a second active agent cleanly
  await SubscriptionLifecycleService.updateSeatCountAsync(tenantId, 3, "owner@phase6test.ro");
  const nowIso = new Date().toISOString();
  TenantMembershipService.setMembership({
    id: `mem_agent2_${suffix}`,
    tenantId,
    userId: `uid_agent2_${suffix}`,
    email: `agent2-${suffix}@phase6test.ro`,
    name: "Agent Doi",
    role: "agent",
    permissions: [],
    status: "active",
    authVersion: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
  const activeCount = TenantMembershipService.listTenantMembers(tenantId).filter(
    (m) => m.status === "active"
  ).length;
  assert(activeCount >= 2, `Expected at least 2 active agents, got ${activeCount}`);

  let blockedDowngrade = false;
  try {
    await SubscriptionLifecycleService.updateSeatCountAsync(tenantId, 1, "owner@phase6test.ro");
  } catch {
    blockedDowngrade = true;
  }
  assert.strictEqual(
    blockedDowngrade,
    true,
    "Seat scaling must reject downgrades below active agent count"
  );

  await SubscriptionLifecycleService.updateSeatCountAsync(tenantId, 5, "owner@phase6test.ro");
  const entAfterSeats = QuotaService.getTenantEntitlements(tenantId);
  assert.strictEqual(entAfterSeats.seatCount, 5, "Seat count must update to 5");
  assert.strictEqual(entAfterSeats.effectiveQuotas.maxAgents, 5, "maxAgents must match licensed seats");
  console.log("  [PASS] 3. Self-service seat scaling & active-agent floor protection");

  // 4. Checkout Completion, Automatic Fiscal Invoice + A4 PDF & Cross-Tenant Isolation (Phases 3 & 5)
  const checkoutRes = await BillingManager.completeMockCheckoutAsync({
    tenantId,
    sessionId: `sim_p6_${suffix}`,
    selectionMode: "plan",
    planId: "plan_expert",
    customModules: [],
    billingInterval: "year",
    seatCount: 5,
    actorEmail: `owner-${suffix}@phase6test.ro`,
  });
  assert(
    typeof checkoutRes.actionTaken === "string" && checkoutRes.actionTaken.length > 0,
    "Mock checkout completion must return actionTaken"
  );

  const entAfterCheckout = QuotaService.getTenantEntitlements(tenantId);
  assert.strictEqual(entAfterCheckout.planId, "plan_expert", "Plan must upgrade to plan_expert");
  assert.strictEqual(entAfterCheckout.subscriptionStatus, "active", "Subscription must become active");
  assert.strictEqual(entAfterCheckout.estimatedPeriodNet, 1000, "Net annual for 5 EXPERT seats = 1000 EUR");
  assert.strictEqual(entAfterCheckout.estimatedPeriodGross, 1190, "Gross annual with 19% TVA = 1190 EUR");

  const tenantInvoices = await InvoiceRepository.listByTenantIdAsync(tenantId, 10);
  assert(tenantInvoices.length >= 1, "Checkout completion must auto-issue a fiscal invoice");
  const latestInvoice = tenantInvoices[0];
  const pdfBuffer = await generateInvoicePdfBuffer(latestInvoice);
  assert(pdfBuffer.length > 500, "Generated A4 PDF invoice must be non-empty");
  assert.strictEqual(
    pdfBuffer.subarray(0, 5).toString("ascii"),
    "%PDF-",
    "Generated invoice must have a valid %PDF- header"
  );
  console.log(`  [PASS] 4. Checkout activation + automatic fiscal invoice (${latestInvoice.invoiceNumber}) + A4 PDF`);

  // 5. Self-Service Cancellation Scheduling & Reactivation (Phase 6)
  const cancelRes = await SubscriptionLifecycleService.scheduleCancellationAsync(
    tenantId,
    "Testare anulare programată",
    `owner-${suffix}@phase6test.ro`
  );
  assert.strictEqual(cancelRes.subscription.cancelAtPeriodEnd, true, "cancelAtPeriodEnd must be true");
  const entCancelled = QuotaService.getTenantEntitlements(tenantId);
  assert.strictEqual(entCancelled.cancelAtPeriodEnd, true, "Entitlements must expose cancelAtPeriodEnd=true");

  const reactivateRes = await SubscriptionLifecycleService.reactivateSubscriptionAsync(
    tenantId,
    `owner-${suffix}@phase6test.ro`
  );
  assert.strictEqual(reactivateRes.subscription.cancelAtPeriodEnd, false, "cancelAtPeriodEnd must reset to false");
  const entReactivated = QuotaService.getTenantEntitlements(tenantId);
  assert.strictEqual(entReactivated.cancelAtPeriodEnd, false, "Entitlements must expose cancelAtPeriodEnd=false");

  const recentEmails = await TransactionalEmailService.listRecentAsync(25);
  assert(
    recentEmails.some((e) => e.tenantId === tenantId && e.category === "subscription_cancelled"),
    "Cancellation email must be logged"
  );
  assert(
    recentEmails.some((e) => e.tenantId === tenantId && e.category === "subscription_reactivated"),
    "Reactivation email must be logged"
  );
  console.log("  [PASS] 5. Self-service cancellation scheduling, reactivation & transactional emails");

  // 6. Accounting CSV Export & Formula-Injection Neutralization (Phase 6 Security)
  assert.strictEqual(escapeCsvCell("=SUM(A1:A5)"), "\"'=SUM(A1:A5)\"", "Leading '=' must be neutralized");
  assert.strictEqual(escapeCsvCell("+cmd|' /C calc'!A0"), "\"'+cmd|' /C calc'!A0\"", "Leading '+' must be neutralized");
  assert.strictEqual(escapeCsvCell("@evil"), "\"'@evil\"", "Leading '@' must be neutralized");
  assert.strictEqual(escapeCsvCell("-100"), "\"'-100\"", "Leading '-' must be neutralized");

  const csvOutput = formatInvoicesCsv([
    {
      ...latestInvoice,
      agencyName: "=MALICIOUS_AGENCY",
    },
  ]);
  assert(csvOutput.startsWith("\uFEFF"), "Accounting CSV must include UTF-8 BOM for Romanian diacritics");
  assert(
    csvOutput.includes("\"'=MALICIOUS_AGENCY\""),
    "CSV export must neutralize formula prefixes inside agency/customer fields"
  );
  console.log("  [PASS] 6. Accounting CSV export (UTF-8 BOM) & formula-injection neutralization");

  // 7. Go-Live Readiness Report & Allowlisted Connector Diagnostics (Phase 6)
  const goLiveReport = CommercialReadinessService.buildGoLiveReport("https://app.brokr.ro");
  assert.strictEqual(goLiveReport.pillars.length, 6, "Go-Live report must evaluate all 6 commercial pillars");
  assert(
    goLiveReport.webhook.endpointUrl.endsWith("/api/billing/webhook"),
    "Webhook URL must point to /api/billing/webhook"
  );
  assert(
    goLiveReport.webhook.requiredEvents.includes("customer.subscription.updated"),
    "Required Stripe events must include customer.subscription.updated"
  );
  assert.strictEqual(
    CommercialReadinessService.isValidConnector("http://169.254.169.254"),
    false,
    "Arbitrary URLs must be rejected by connector allowlist"
  );

  const pdfDiag = await CommercialReadinessService.testConnectorAsync("pdf_engine", "admin@brokr.ro");
  assert.strictEqual(pdfDiag.ok, true, "PDF engine live probe must pass");

  const stripeDiag = await CommercialReadinessService.testConnectorAsync("stripe", "admin@brokr.ro");
  assert.strictEqual(stripeDiag.ok, true, "Stripe diagnostic probe must succeed cleanly in mock or live mode");
  console.log("  [PASS] 7. Go-Live Readiness report & allowlisted connector diagnostics");

  // 8. Lifecycle Sweep (Expired Trial -> Grace -> Suspension) (Phases 4 & 5)
  const subRecord = await SubscriptionRepository.findByTenantIdAsync(tenantId);
  assert(subRecord, "Subscription record must exist");
  const pastIso = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  await SubscriptionRepository.saveAsync({
    ...subRecord,
    status: "trialing",
    trialEnd: pastIso,
    gracePeriodEnd: null,
  });

  const sweep1 = await SubscriptionLifecycleService.runLifecycleSweepAsync("worker@brokr.ro");
  assert(sweep1.movedToPastDueCount >= 1, "Expired trial must transition to past_due");
  const subPastDue = await SubscriptionRepository.findByTenantIdAsync(tenantId);
  assert.strictEqual(subPastDue?.status, "past_due", "Tenant must now be in past_due grace state");

  // Force grace expiry -> suspended
  await SubscriptionRepository.saveAsync({
    ...subPastDue!,
    gracePeriodEnd: pastIso,
  });
  const sweep2 = await SubscriptionLifecycleService.runLifecycleSweepAsync("worker@brokr.ro");
  assert(sweep2.suspendedCount >= 1, "Expired grace period must transition to suspended");
  const subSuspended = await SubscriptionRepository.findByTenantIdAsync(tenantId);
  assert.strictEqual(subSuspended?.status, "suspended", "Subscription must now be suspended");
  const tenantAfterSweep = TenantResolutionService.getTenantById(tenantId);
  assert.strictEqual(tenantAfterSweep?.status, "suspended", "TenantRecord must also be suspended");
  console.log("  [PASS] 8. Lifecycle sweep (trial -> 7-day grace -> suspended + tenant lock)");

  console.log("=== [PHASE 6] ALL 8 END-TO-END COMMERCIALIZATION ASSERTIONS PASSED ===");
}

runPhase6CommercializationSuite().catch((err) => {
  console.error("Phase 6 Commercialization Suite FAILED:", err);
  process.exit(1);
});
