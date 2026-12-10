import { Router, Request, Response } from "express";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { requireRole } from "../middleware/mw_authorization";
import { FULL_ADMIN_ROLES } from "../../src/core/tenancy/svc_rbac";
import { TenantResolutionService } from "../../src/core/tenancy/svc_tenant-resolution";
import { InvoiceRepository } from "../../src/core/subscription/repo_invoice";
import { InvoiceService } from "../../src/core/subscription/svc_invoice";
import { generateInvoicePdfBuffer } from "../../src/core/subscription/svc_invoice-pdf";
import { PlatformAuditLogRepository } from "../../src/core/platform/repo_platform-audit-log";
import { createSuccessResponse, createErrorResponse } from "../../src/core/api/api_response";
import { AppError } from "../../src/core/errors/app_error";

export const tenantBillingDocsRouter = Router();

/**
 * Protected: Returns the authenticated agency's Romanian fiscal billing profile.
 */
tenantBillingDocsRouter.get(
  "/billing-profile",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const tenant =
        (await TenantResolutionService.hydrateSingleTenantFromFirestore(tenantId)) ||
        TenantResolutionService.getTenantById(tenantId);

      const profile = tenant?.billingProfile || {
        companyName: tenant?.name || req.tenantContext!.tenantName || "",
        cui: "",
        regCom: "",
        address: "",
        city: "",
        county: "",
        country: "România",
        bankName: "",
        iban: "",
        vatPayer: true,
        billingEmail: tenant?.branding?.contactEmail || req.tenantContext!.userEmail || "",
      };

      res.json(createSuccessResponse(profile));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la încărcarea datelor de facturare."));
    }
  }
);

/**
 * Protected: Updates the authenticated agency's Romanian fiscal billing profile.
 * Strictly scoped to req.tenantContext.tenantId (Administrator only).
 */
tenantBillingDocsRouter.put(
  "/billing-profile",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const tenant =
        (await TenantResolutionService.hydrateSingleTenantFromFirestore(tenantContext.tenantId)) ||
        TenantResolutionService.getTenantById(tenantContext.tenantId);

      if (!tenant) {
        res.status(404).json(createErrorResponse("NOT_FOUND", "Agenția nu a fost găsită."));
        return;
      }

      const sanitized = InvoiceService.sanitizeBillingProfile(
        req.body,
        tenant.name,
        tenant.branding?.contactEmail || tenantContext.userEmail
      );

      const updatedTenant = {
        ...tenant,
        billingProfile: sanitized,
        updatedAt: new Date().toISOString(),
      };

      try {
        await TenantResolutionService.saveTenantAsync(updatedTenant, updatedTenant.customDomain);
      } catch {
        TenantResolutionService.registerTenant(updatedTenant, updatedTenant.customDomain);
      }

      await PlatformAuditLogRepository.record({
        action: "agency_billing_profile_updated",
        actorUserId: tenantContext.userId,
        actorEmail: tenantContext.userEmail,
        targetType: "agency",
        targetId: tenantContext.tenantId,
        targetName: tenant.name,
        tenantId: tenantContext.tenantId,
        details: {
          companyName: sanitized.companyName,
          cui: sanitized.cui,
          vatPayer: sanitized.vatPayer,
        },
        result: "success",
      }).catch(() => {});

      res.json(createSuccessResponse(sanitized));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la salvarea datelor de facturare."));
    }
  }
);

/**
 * Protected: Lists fiscal invoices & proformas belonging strictly to the authenticated agency.
 */
tenantBillingDocsRouter.get(
  "/invoices",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const invoices = await InvoiceRepository.listByTenantIdAsync(tenantId, 50);
      res.json(createSuccessResponse(invoices));
    } catch (err: any) {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la încărcarea facturilor."));
    }
  }
);

/**
 * Protected: Streams an A4 Romanian PDF invoice/proforma strictly verifying tenant ownership.
 */
tenantBillingDocsRouter.get(
  "/invoices/:invoiceId/pdf",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const invoiceId = String(req.params.invoiceId || "").trim();
      const invoice = await InvoiceRepository.findByIdAsync(invoiceId);

      // Strict tenant isolation: never disclose existence of another agency's invoice
      if (!invoice || invoice.tenantId !== tenantId) {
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
  }
);
