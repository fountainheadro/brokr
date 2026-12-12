import { Router, Request, Response } from "express";
import { BillingManager } from "../../src/core/subscription/svc_billing-manager";
import { InvoiceRepository } from "../../src/core/subscription/repo_invoice";
import { InvoiceService } from "../../src/core/subscription/svc_invoice";
import { generateInvoicePdfBuffer } from "../../src/core/subscription/svc_invoice-pdf";
import { SubscriptionLifecycleService, computePerSeatBillingBreakdown } from "../../src/core/subscription/svc_subscription-lifecycle";
import { PlanRepository } from "../../src/core/subscription/repo_plan";
import { SubscriptionRepository } from "../../src/core/subscription/repo_subscription";
import { TenantResolutionService } from "../../src/core/tenancy/svc_tenant-resolution";
import { TransactionalEmailService } from "../../src/core/notifications/svc_transactional-email";
import { BillingInterval, DEFAULT_VAT_RATE } from "../../src/core/subscription/typ_subscription";
import { InvoiceStatus, InvoiceType } from "../../src/core/subscription/typ_invoice";
import {
  CommercialReadinessService,
  formatInvoicesCsv,
} from "../../src/core/subscription/svc_commercial-readiness";
import { createSuccessResponse, createErrorResponse } from "../../src/core/api/api_response";
import { AppError } from "../../src/core/errors/app_error";

export const platformBillingRouter = Router();

/**
 * GET /api/platform/billing/status
 * Unified Super Admin billing overview: payment/invoicing/email provider readiness,
 * live MRR/ARR revenue metrics, lifecycle sweep status, and recent webhook logs.
 */
platformBillingRouter.get("/billing/status", async (_req: Request, res: Response) => {
  try {
    const providerStatus = BillingManager.getProviderStatus();
    const invoiceProviderStatus = InvoiceService.getProviderStatus();
    const emailProviderStatus = TransactionalEmailService.getProviderStatus();
    const revenueMetrics = await InvoiceService.computePlatformRevenueMetricsAsync();
    const lastLifecycleSweep = SubscriptionLifecycleService.getLastSweepStatus();
    const eventLogs = BillingManager.getEventLogs();

    res.json(
      createSuccessResponse({
        providerStatus,
        invoiceProviderStatus,
        emailProviderStatus,
        revenueMetrics,
        lastLifecycleSweep,
        eventLogs,
      })
    );
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la încărcarea statusului de facturare."));
  }
});

/**
 * GET /api/platform/billing/emails
 * Lists recent transactional emails dispatched across onboarding, billing, and lifecycle automation.
 */
platformBillingRouter.get("/billing/emails", async (req: Request, res: Response) => {
  try {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
    const emails = await TransactionalEmailService.listRecentAsync(limit);
    res.json(createSuccessResponse(emails));
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la încărcarea jurnalului de email-uri."));
  }
});

/**
 * GET /api/platform/billing/go-live-readiness
 * Comprehensive Phase 6 Go-Live commercial launch readiness report (never exposes secret values).
 */
platformBillingRouter.get("/billing/go-live-readiness", async (req: Request, res: Response) => {
  try {
    const rawHost =
      (req.headers["x-forwarded-host"] as string) ||
      (req.headers.host as string) ||
      req.hostname ||
      "localhost:3000";
    const proto = (req.headers["x-forwarded-proto"] as string) || req.protocol || "https";
    const origin = `${proto}://${rawHost}`;
    const report = CommercialReadinessService.buildGoLiveReport(origin);
    res.json(createSuccessResponse(report));
  } catch (err: any) {
    res
      .status(500)
      .json(
        createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la generarea raportului Go-Live.")
      );
  }
});

/**
 * POST /api/platform/billing/test-connector
 * Runs a safe, strictly allowlisted diagnostic test against Stripe, SmartBill, Resend, PDF Engine, or DNS.
 */
platformBillingRouter.post("/billing/test-connector", async (req: Request, res: Response) => {
  try {
    const connector = req.body?.connector;
    if (!CommercialReadinessService.isValidConnector(connector)) {
      res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Conector invalid. Valori permise: stripe, smartbill, resend, pdf_engine, dns."
          )
        );
      return;
    }

    const result = await CommercialReadinessService.testConnectorAsync(
      connector,
      req.authUser?.email || "platform_admin"
    );
    res.json(createSuccessResponse(result));
  } catch (err: any) {
    res
      .status(500)
      .json(
        createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la testarea conectorului comercial.")
      );
  }
});

/**
 * GET /api/platform/invoices/export.csv
 * Exports agency invoices as UTF-8 BOM CSV sanitized against spreadsheet formula injection for accounting.
 */
platformBillingRouter.get("/invoices/export.csv", async (req: Request, res: Response) => {
  try {
    const limit = Math.min(500, Math.max(1, Number(req.query.limit || 500)));
    const tenantFilter = typeof req.query.tenantId === "string" ? req.query.tenantId.trim() : "";
    const statusFilter = typeof req.query.status === "string" ? req.query.status.trim() : "";

    let items = await InvoiceRepository.listAllAsync(limit);
    if (tenantFilter) {
      items = items.filter((inv) => inv.tenantId === tenantFilter);
    }
    if (statusFilter && statusFilter !== "all") {
      items = items.filter((inv) => inv.status === statusFilter);
    }

    const csv = formatInvoicesCsv(items);
    const today = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="Facturi_Brokr_${today}.csv"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(csv);
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la exportul CSV al facturilor."));
  }
});

/**
 * GET /api/platform/invoices
 * Lists all agency fiscal invoices & proformas across the platform (bounded).
 */
platformBillingRouter.get("/invoices", async (req: Request, res: Response) => {
  try {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 100)));
    const tenantFilter = typeof req.query.tenantId === "string" ? req.query.tenantId.trim() : "";
    const statusFilter = typeof req.query.status === "string" ? req.query.status.trim() : "";

    let items = await InvoiceRepository.listAllAsync(limit);
    if (tenantFilter) {
      items = items.filter((inv) => inv.tenantId === tenantFilter);
    }
    if (statusFilter && statusFilter !== "all") {
      items = items.filter((inv) => inv.status === statusFilter);
    }

    res.json(createSuccessResponse(items));
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la listarea facturilor."));
  }
});

/**
 * POST /api/platform/invoices
 * Super Admin issues a manual fiscal invoice or proforma for a selected agency.
 */
platformBillingRouter.post("/invoices", async (req: Request, res: Response) => {
  try {
    const tenantId = String(req.body?.tenantId || "").trim();
    if (!tenantId) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Selectați o agenție."));
      return;
    }

    const tenant = TenantResolutionService.getTenantById(tenantId);
    if (!tenant) {
      res.status(404).json(createErrorResponse("NOT_FOUND", "Agenția selectată nu există."));
      return;
    }

    const sub = await SubscriptionRepository.findByTenantIdAsync(tenantId);
    const planId = String(req.body?.planId || sub?.planId || tenant.planId || "plan_start").trim();
    const plan = PlanRepository.findById(planId);
    const billingInterval: BillingInterval =
      req.body?.billingInterval === "year" || sub?.billingInterval === "year" ? "year" : "month";
    const seatCount = Math.max(
      1,
      Math.min(500, Math.round(Number(req.body?.seatCount ?? sub?.seatCount ?? 1) || 1))
    );
    const type: InvoiceType = req.body?.type === "proforma" ? "proforma" : "fiscal";
    const requestedStatus: InvoiceStatus =
      req.body?.status === "paid" ? "paid" : req.body?.status === "issued" ? "issued" : type === "proforma" ? "issued" : "issued";

    let subtotalNet = Number(req.body?.subtotalNet);
    if (!Number.isFinite(subtotalNet) || subtotalNet <= 0) {
      const breakdown = computePerSeatBillingBreakdown({
        unitPriceMonthly: plan?.priceMonthly ?? 5,
        unitPriceAnnual: plan?.priceAnnual,
        billingInterval,
        seatCount,
        vatRate: plan?.vatRate ?? DEFAULT_VAT_RATE,
        currency: plan?.currency || "EUR",
      });
      subtotalNet = breakdown.subtotalNet;
    }

    const invoice = await InvoiceService.issueInvoiceAsync({
      tenantId,
      type,
      status: requestedStatus,
      billingInterval,
      seatCount,
      planId: plan?.id || planId,
      planDisplayName: plan ? `Abonament ${plan.displayName}` : `Abonament ${planId}`,
      currency: plan?.currency || "EUR",
      subtotalNet,
      vatRate: plan?.vatRate ?? DEFAULT_VAT_RATE,
      dueDays: Number(req.body?.dueDays ?? 14),
      notes: typeof req.body?.notes === "string" ? req.body.notes : undefined,
      actorEmail: req.authUser?.email || "platform_admin",
      sendEmail: req.body?.sendEmail !== false,
    });

    res.status(201).json(createSuccessResponse(invoice));
  } catch (err: any) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la emiterea facturii."));
  }
});

/**
 * PATCH /api/platform/invoices/:invoiceId/status
 * Super Admin updates invoice status (paid / issued / overdue / void).
 */
platformBillingRouter.patch("/invoices/:invoiceId/status", async (req: Request, res: Response) => {
  try {
    const invoiceId = String(req.params.invoiceId || "").trim();
    const status = String(req.body?.status || "").trim() as InvoiceStatus;
    const updated = await InvoiceService.updateInvoiceStatusAsync(
      invoiceId,
      status,
      req.authUser?.email || "platform_admin"
    );
    res.json(createSuccessResponse(updated));
  } catch (err: any) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la actualizarea statusului facturii."));
  }
});

/**
 * GET /api/platform/invoices/:invoiceId/pdf
 * Super Admin streams any agency's A4 Romanian PDF invoice/proforma.
 */
platformBillingRouter.get("/invoices/:invoiceId/pdf", async (req: Request, res: Response) => {
  try {
    const invoiceId = String(req.params.invoiceId || "").trim();
    const invoice = await InvoiceRepository.findByIdAsync(invoiceId);
    if (!invoice) {
      res.status(404).json(createErrorResponse("NOT_FOUND", "Factura nu a fost găsită."));
      return;
    }

    const pdfBuffer = await generateInvoicePdfBuffer(invoice);
    const safeFileName = `Factura_${invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`;

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${safeFileName}"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(pdfBuffer);
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la generarea PDF-ului facturii."));
  }
});
