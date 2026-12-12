import { Router, Request, Response } from "express";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { requireRole } from "../middleware/mw_authorization";
import {
  TenantResolutionService,
  resolveEffectiveRootDomain,
} from "../../src/core/tenancy/svc_tenant-resolution";
import {
  TenantMembershipService,
  normalizeMemberProfileFields,
  normalizeOptionalIsoDate,
} from "../../src/core/tenancy/svc_tenant-membership";
import { logger } from "../../src/core/logger/logger";
import {
  ADMIN_OPS_ROLES,
  FULL_ADMIN_ROLES,
  canManageAgencyMembersRole,
  normalizeUserRole,
} from "../../src/core/tenancy/svc_rbac";
import { CrmTenantStoreService } from "../../src/core/crm/svc_crm-tenant-store";
import { createSuccessResponse, createErrorResponse } from "../../src/core/api/api_response";
import {
  inviteTenantMemberValidator,
  updateMembershipProfileValidator,
  updateMembershipRoleValidator,
  updateMembershipStatusValidator,
} from "../../src/core/tenancy/sch_tenant-membership";
import { AppError } from "../../src/core/errors/app_error";
import { requireAnyModule, requireQuota } from "../middleware/mw_entitlement";
import { QuotaService } from "../../src/core/subscription/svc_quota";
import { BillingManager } from "../../src/core/subscription/svc_billing-manager";
import { PlanService } from "../../src/core/subscription/svc_plan";
import { ModuleCatalogService } from "../../src/core/subscription/svc_module";
import { SubscriptionRepository } from "../../src/core/subscription/repo_subscription";
import {
  CORE_FREE_MODULES,
  PRIMARY_SELLABLE_MODULE_IDS,
  isValidModuleId,
} from "../../src/core/subscription/cfg_modules";
import type { BillingInterval, ModuleId } from "../../src/core/subscription/typ_subscription";
import { DEFAULT_VAT_RATE } from "../../src/core/subscription/typ_subscription";
import {
  SubscriptionLifecycleService,
  computePerSeatBillingBreakdown,
} from "../../src/core/subscription/svc_subscription-lifecycle";
import { DomainVerificationService } from "../../src/core/tenancy/svc_domain-verification";
import { tenantBillingDocsRouter } from "./rtr_tenant-billing-docs";

export const tenantRouter = Router();
tenantRouter.use("/", tenantBillingDocsRouter);

/**
 * Public endpoint to resolve public tenant branding for the requesting domain.
 * Does not expose private keys or sensitive tenant information.
 */
tenantRouter.get("/resolve", async (req: Request, res: Response) => {
  try {
    const rawHost =
      (req.headers["x-forwarded-host"] as string) ||
      (req.headers.host as string) ||
      req.hostname ||
      "";

    const devOverride =
      (req.headers["x-tenant-override"] as string) ||
      (req.query.simulate_tenant as string) ||
      null;

    const platformRootDomain = resolveEffectiveRootDomain(rawHost);
    const isProd = process.env.NODE_ENV === "production";

    let resolved;
    try {
      resolved = TenantResolutionService.resolveDomain(rawHost, devOverride, isProd);
    } catch (err) {
      if (err instanceof AppError && err.code === "TENANT_NOT_FOUND") {
        await TenantResolutionService.hydrateFromFirestore();
        resolved = TenantResolutionService.resolveDomain(rawHost, devOverride, isProd);
      } else {
        throw err;
      }
    }

    if (resolved.type === "agency_crm" && resolved.tenantId) {
      const tenant =
        (await TenantResolutionService.hydrateSingleTenantFromFirestore(resolved.tenantId)) ||
        TenantResolutionService.getTenantById(resolved.tenantId);
      if (tenant) {
        await QuotaService.hydrateTenantStateAsync(tenant.id);
        const { modules: effectiveModules } = QuotaService.getEffectiveQuotas(tenant.id);
        res.json(
          createSuccessResponse({
            tenantId: tenant.id,
            subdomain: tenant.subdomain,
            customDomain: tenant.customDomain,
            name: tenant.name,
            status: tenant.status,
            branding: tenant.branding,
            enabledModules: effectiveModules,
            effectiveModules,
            platformRootDomain,
          })
        );
        return;
      }
    }

    res.json(createSuccessResponse({ ...resolved, platformRootDomain }));
  } catch (error) {
    if (error instanceof AppError) {
      res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
      return;
    }
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Eroare la rezolvarea domeniului agenției."));
  }
});

/**
 * Protected: Returns the verified TenantContext of the authenticated user along with
 * the freshly Cloud Firestore-hydrated TenantRecord (name, branding, status).
 */
tenantRouter.get("/me", requireTenantContext, async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const tenantId = req.tenantContext!.tenantId;
  await QuotaService.hydrateTenantStateAsync(tenantId);
  const { modules: effectiveModules } = QuotaService.getEffectiveQuotas(tenantId);
  const baseTenant = req.resolvedTenant || TenantResolutionService.getTenantById(tenantId) || null;
  const tenant = baseTenant ? { ...baseTenant, enabledModules: effectiveModules } : null;
  const membership = req.membership ? normalizeMemberProfileFields(req.membership) : null;
  let subscriptionSummary: {
    status: string;
    planDisplayName: string;
    seatCount: number;
    isTrial: boolean;
    isInGracePeriod: boolean;
    daysRemainingInTrial?: number;
    daysRemainingInGrace?: number;
    currentPeriodEnd: string;
  } | null = null;
  try {
    const ent = QuotaService.getTenantEntitlements(tenantId);
    subscriptionSummary = {
      status: ent.subscriptionStatus,
      planDisplayName: ent.planDisplayName,
      seatCount: ent.seatCount,
      isTrial: ent.isTrial,
      isInGracePeriod: ent.isInGracePeriod,
      daysRemainingInTrial: ent.daysRemainingInTrial,
      daysRemainingInGrace: ent.daysRemainingInGrace,
      currentPeriodEnd: ent.currentPeriodEnd,
    };
  } catch {
    subscriptionSummary = null;
  }
  res.json(
    createSuccessResponse({
      ...req.tenantContext!,
      effectiveModules,
      tenant,
      membership,
      subscriptionSummary,
    })
  );
});

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Protected: Persists agency general settings & brand identity permanently in Cloud Firestore
 * (`/tenants/{tenantId}`). Restricted strictly to Administrator.
 */
tenantRouter.put(
  "/settings",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const body = req.body || {};

      const rawName = typeof body.name === "string" ? body.name.trim() : "";
      if (!rawName || rawName.length > 120) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Numele agenției este obligatoriu (maxim 120 caractere)."
            )
          );
        return;
      }

      const rawBranding = body.branding && typeof body.branding === "object" ? body.branding : {};
      const contactEmail =
        typeof rawBranding.contactEmail === "string" ? rawBranding.contactEmail.trim() : undefined;
      if (contactEmail && (contactEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))) {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Adresa de email de contact este invalidă."));
        return;
      }

      const contactPhone =
        typeof rawBranding.contactPhone === "string" ? rawBranding.contactPhone.trim().slice(0, 40) : undefined;

      const primaryColor =
        typeof rawBranding.primaryColor === "string" ? rawBranding.primaryColor.trim() : undefined;
      if (primaryColor && !HEX_COLOR_RE.test(primaryColor)) {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Culoarea primară trebuie să fie în format hex (#RRGGBB)."));
        return;
      }

      const accentColor =
        typeof rawBranding.accentColor === "string" ? rawBranding.accentColor.trim() : undefined;
      if (accentColor && !HEX_COLOR_RE.test(accentColor)) {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Culoarea de accent trebuie să fie în format hex (#RRGGBB)."));
        return;
      }

      let logoUrl: string | undefined = undefined;
      if (typeof rawBranding.logoUrl === "string" && rawBranding.logoUrl.trim()) {
        const candidate = rawBranding.logoUrl.trim();
        if (!/^https?:\/\//i.test(candidate) || candidate.length > 500) {
          res
            .status(400)
            .json(createErrorResponse("VALIDATION_ERROR", "URL-ul logo-ului trebuie să înceapă cu http:// sau https://."));
          return;
        }
        logoUrl = candidate;
      }

      const updated = await TenantResolutionService.updateTenantSettingsAsync(tenantId, {
        name: rawName,
        branding: {
          agencyName: rawName,
          ...(contactEmail !== undefined ? { contactEmail } : {}),
          ...(contactPhone !== undefined ? { contactPhone } : {}),
          ...(primaryColor !== undefined ? { primaryColor } : {}),
          ...(accentColor !== undefined ? { accentColor } : {}),
          ...(logoUrl !== undefined ? { logoUrl } : {}),
        },
      });

      res.json(createSuccessResponse(updated));
    } catch (error: any) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(
          createErrorResponse(
            "INTERNAL_ERROR",
            error?.message || "Eroare la salvarea setărilor agenției în baza de date."
          )
        );
    }
  }
);

/**
 * Protected: Lists members of the authenticated user's agency directly from Firestore.
 * - Default: returns active members (used by CRM agent pickers).
 * - `?includeAll=true` (Administrator / Manager / Back Office): returns all bound members AND pending invitations.
 */
tenantRouter.get("/members", requireTenantContext, async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    const tenantId = req.tenantContext!.tenantId;
    const includeAll =
      String(req.query.includeAll || "").toLowerCase() === "true" &&
      canManageAgencyMembersRole(req.membership?.role || req.tenantContext?.role);

    if (includeAll) {
      const allEntries = await TenantMembershipService.listTenantMembersWithInvitesAsync(tenantId);
      const formatted = allEntries.map((m) => ({
        id: m.id,
        userId: m.userId,
        name: m.name,
        firstName: m.firstName || "",
        lastName: m.lastName || "",
        phone: m.phone || "",
        email: m.email,
        role: m.role,
        status: m.status,
        startDate: m.startDate || "",
        endDate: m.endDate || "",
        isPendingInvite: Boolean(m.isPendingInvite),
        invitedByEmail: m.invitedByEmail,
        createdAt: m.createdAt,
        updatedAt: m.updatedAt,
      }));
      res.json(createSuccessResponse(formatted));
      return;
    }

    const members = (await TenantMembershipService.listTenantMembersAsync(tenantId))
      .filter((m) => m.status === "active")
      .map((m) => ({
        id: m.id,
        userId: m.userId,
        name: m.name,
        firstName: m.firstName || "",
        lastName: m.lastName || "",
        phone: m.phone || "",
        email: m.email,
        role: m.role,
        status: m.status,
        startDate: m.startDate || "",
        endDate: m.endDate || "",
      }));
    res.json(createSuccessResponse(members));
  } catch (err: any) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }
    const status = typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || "Eroare la citirea echipei agenției."));
  }
});

/**
 * Protected: Persists a new member invitation directly into Cloud Firestore (`/tenants/{tenantId}/invites/{email}`).
 * Restricted to Administrator, Manager, or Back Office.
 */
tenantRouter.post(
  "/members/invite",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  requireQuota("agents", 1),
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const actor = req.membership!;
      const email = String(req.body?.email || "").trim().toLowerCase();
      const firstName = String(req.body?.firstName || "").trim();
      const lastName = String(req.body?.lastName || "").trim();
      const combinedName = [firstName, lastName].filter(Boolean).join(" ");
      const name =
        combinedName ||
        String(req.body?.name || "").trim() ||
        (email.includes("@") ? email.split("@")[0] : "");
      const phone = String(req.body?.phone || "").trim();
      const startDate = normalizeOptionalIsoDate(req.body?.startDate);
      const endDate = normalizeOptionalIsoDate(req.body?.endDate);
      const role = normalizeUserRole(req.body?.role || "agent");

      const validator = inviteTenantMemberValidator();
      const validation = validator.validate({
        email,
        name,
        firstName,
        lastName,
        phone,
        startDate,
        endDate,
        role: role as any,
      });
      if (!validation.isValid) {
        const firstValidationError = Object.values(validation.errors)[0];
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              firstValidationError || "Date de invitație invalide.",
              validation.errors
            )
          );
        return;
      }

      const invited = await TenantMembershipService.inviteMemberAsync(actor, {
        email,
        name,
        firstName,
        lastName,
        phone,
        startDate,
        endDate,
        role: role as any,
      });

      res.status(201).json(
        createSuccessResponse({
          id: invited.id,
          userId: invited.userId,
          name: invited.name,
          firstName: invited.firstName || "",
          lastName: invited.lastName || "",
          phone: invited.phone || "",
          email: invited.email,
          role: invited.role,
          status: invited.status,
          startDate: invited.startDate || "",
          endDate: invited.endDate || "",
          isPendingInvite: Boolean(invited.isPendingInvite),
          invitedByEmail: invited.invitedByEmail,
          createdAt: invited.createdAt,
          updatedAt: invited.updatedAt,
        })
      );
    } catch (error: any) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", error?.message || "Eroare la salvarea invitației în baza de date."));
    }
  }
);

/**
 * Protected: Fetches a single member's complete profile for the Agency Admin edit page.
 */
tenantRouter.get(
  "/members/:memberId",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const tenantId = req.tenantContext!.tenantId;
      const member = await TenantMembershipService.getMemberByIdentifierAsync(
        tenantId,
        req.params.memberId
      );
      if (!member) {
        res.status(404).json(createErrorResponse("NOT_FOUND", "Membrul solicitat nu a fost găsit în agenție."));
        return;
      }
      res.json(
        createSuccessResponse({
          id: member.id,
          userId: member.userId,
          name: member.name,
          firstName: member.firstName || "",
          lastName: member.lastName || "",
          phone: member.phone || "",
          email: member.email,
          role: member.role,
          status: member.status,
          startDate: member.startDate || "",
          endDate: member.endDate || "",
          isPendingInvite: Boolean(member.isPendingInvite),
          invitedByEmail: member.invitedByEmail,
          createdAt: member.createdAt,
          updatedAt: member.updatedAt,
        })
      );
    } catch (error: any) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", error?.message || "Eroare la încărcarea membrului."));
    }
  }
);

/**
 * Protected: Updates a member's full profile (firstName, lastName, phone, email, role,
 * status, startDate, endDate), automatically suspends past endDate, and syncs Personal/staff.
 */
tenantRouter.put(
  "/members/:memberId",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const actor = req.membership!;
      const payload = {
        firstName: String(req.body?.firstName || "").trim(),
        lastName: String(req.body?.lastName || "").trim(),
        email: String(req.body?.email || "").trim().toLowerCase(),
        phone: String(req.body?.phone || "").trim(),
        role: normalizeUserRole(req.body?.role || "agent"),
        status: req.body?.status ? (String(req.body.status).trim() as any) : undefined,
        startDate: normalizeOptionalIsoDate(req.body?.startDate),
        endDate: normalizeOptionalIsoDate(req.body?.endDate),
      };

      const validator = updateMembershipProfileValidator();
      const validation = validator.validate(payload);
      if (!validation.isValid) {
        const firstValidationError = Object.values(validation.errors)[0];
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              firstValidationError || "Date de profil invalide.",
              validation.errors
            )
          );
        return;
      }

      const updated = await TenantMembershipService.updateMemberProfileAsync(
        actor,
        req.params.memberId,
        payload
      );

      res.json(
        createSuccessResponse({
          id: updated.id,
          userId: updated.userId,
          name: updated.name,
          firstName: updated.firstName || "",
          lastName: updated.lastName || "",
          phone: updated.phone || "",
          email: updated.email,
          role: updated.role,
          status: updated.status,
          startDate: updated.startDate || "",
          endDate: updated.endDate || "",
          isPendingInvite: Boolean(updated.isPendingInvite),
          invitedByEmail: updated.invitedByEmail,
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
        })
      );
    } catch (error: any) {
      logger.warn("PUT /api/tenant/members/:memberId failed", {
        module: "tenant-router",
        action: "update_member_profile",
        tenantId: req.tenantContext?.tenantId,
        actorUserId: req.membership?.userId,
        targetMemberId: req.params.memberId,
        statusCode: error instanceof AppError ? error.statusCode : 500,
        code: error instanceof AppError ? error.code : "INTERNAL_ERROR",
        reason: error?.message || String(error),
      });
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", error?.message || "Eroare la actualizarea membrului."));
    }
  }
);

/**
 * Protected: Cancels/deletes a pending invitation from Cloud Firestore.
 */
tenantRouter.delete(
  "/members/invites/:email",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    try {
      const actor = req.membership!;
      const email = req.params.email;
      await TenantMembershipService.revokeInviteAsync(actor, email);
      res.json(createSuccessResponse({ deleted: true, email: decodeURIComponent(email).toLowerCase() }));
    } catch (error: any) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", error?.message || "Eroare la anularea invitației."));
    }
  }
);

/**
 * Protected: Lists leads strictly scoped to the authenticated tenant directly from Firestore.
 */
tenantRouter.get(
  "/leads",
  requireTenantContext,
  requireAnyModule(["mod_rentals", "mod_sales", "mod_leads"]),
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const items = await CrmTenantStoreService.list(tenantId, "leads");
      res.json(createSuccessResponse(items, { total: items.length, tenantId }));
    } catch (err: any) {
      const status = typeof err?.statusCode === "number" ? err.statusCode : 500;
      res
        .status(status)
        .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || String(err)));
    }
  }
);

/**
 * Protected: Creates a lead strictly bound to the authenticated tenant in Cloud Firestore.
 */
tenantRouter.post(
  "/leads",
  requireTenantContext,
  requireAnyModule(["mod_rentals", "mod_sales", "mod_leads"]),
  requireQuota("leads", 1),
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const userId = req.tenantContext!.userId;
      const { id, title, price, zone, status, url } = req.body;

      const created = await CrmTenantStoreService.create(
        tenantId,
        "leads",
        {
          ...(id ? { id } : {}),
          title: title || "Proprietate nouă",
          price: price || "Nespecificat",
          zone: zone || "Zonă centrală",
          status: status || "Lead-uri",
          url: url || "",
        },
        userId
      );

      // Increment quota usage durably in Cloud Firestore
      await QuotaService.consumeQuotaAsync(tenantId, "leads", 1);

      res.status(201).json(createSuccessResponse(created, { tenantId }));
    } catch (err: any) {
      res.status(500).json(createErrorResponse("INTERNAL_ERROR", err?.message || String(err)));
    }
  }
);

/**
 * Protected: Retrieves a single lead directly from Cloud Firestore.
 */
tenantRouter.get(
  "/leads/:id",
  requireTenantContext,
  requireAnyModule(["mod_rentals", "mod_sales", "mod_leads"]),
  async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const lead = await CrmTenantStoreService.getById(tenantId, "leads", req.params.id);
    if (!lead) {
      res.status(404).json(createErrorResponse("NOT_FOUND", "Lead-ul solicitat nu a fost găsit în agenție."));
      return;
    }
    res.json(createSuccessResponse(lead, { tenantId }));
  } catch (err: any) {
    res.status(500).json(createErrorResponse("INTERNAL_ERROR", err?.message || String(err)));
  }
});

/**
 * Protected: Updates role of a tenant member permanently in Firestore.
 */
tenantRouter.post(
  "/members/:userId/role",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const actor = req.membership!;
      const targetUserId = req.params.userId;
      const { newRole } = req.body;

      const validator = updateMembershipRoleValidator();
      const validation = validator.validate({ targetUserId, newRole });
      if (!validation.isValid) {
        res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Date invalide", validation.errors));
        return;
      }

      const updated = await TenantMembershipService.updateMemberRoleAsync(
        actor,
        targetUserId,
        newRole
      );
      res.json(createSuccessResponse(updated));
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res.status(500).json(createErrorResponse("INTERNAL_ERROR", "Eroare la actualizarea rolului."));
    }
  }
);

/**
 * Protected: Updates status of a tenant member permanently in Firestore.
 */
tenantRouter.post(
  "/members/:userId/status",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const actor = req.membership!;
      const targetUserId = req.params.userId;
      const { newStatus } = req.body;

      const validator = updateMembershipStatusValidator();
      const validation = validator.validate({ targetUserId, newStatus });
      if (!validation.isValid) {
        res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Date invalide", validation.errors));
        return;
      }

      const updated = await TenantMembershipService.updateMemberStatusAsync(
        actor,
        targetUserId,
        newStatus
      );
      res.json(createSuccessResponse(updated));
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res.status(500).json(createErrorResponse("INTERNAL_ERROR", "Eroare la actualizarea statusului."));
    }
  }
);

/**
 * Protected: Retrieves the subscription and entitlement details strictly for the authenticated agency.
 * Cross-tenant access is architecturally impossible because tenantId is sourced from verified TenantContext.
 */
tenantRouter.get("/subscription", requireTenantContext, async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    await QuotaService.hydrateTenantStateAsync(tenantId);
    const entitlements = QuotaService.getTenantEntitlements(tenantId);
    res.json(createSuccessResponse(entitlements));
  } catch (err: any) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }
    res.status(500).json(createErrorResponse("INTERNAL_ERROR", "Eroare la obținerea abonamentului agenției."));
  }
});

/**
 * Protected: Returns active subscription plans, sellable modules catalog, and billing provider status
 * for the Agency Admin self-service modular subscription configurator.
 */
tenantRouter.get("/subscription/catalog", requireTenantContext, async (_req: Request, res: Response) => {
  try {
    const plans = PlanService.listPlans("active");
    const primarySet = new Set<string>(PRIMARY_SELLABLE_MODULE_IDS);
    const modules = ModuleCatalogService.getAllModules()
      .filter((m) => m.isActive && primarySet.has(m.id))
      .sort((a, b) => a.displayOrder - b.displayOrder);
    const providerStatus = BillingManager.getProviderStatus();

    res.json(
      createSuccessResponse({
        plans,
        modules,
        providerStatus,
      })
    );
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la încărcarea catalogului de abonamente."));
  }
});

/**
 * Protected: Initiates a checkout session for upgrading or customizing the agency subscription.
 * Supports BOTH predefined plans (`selectionMode: "plan"`) AND bespoke modular combinations (`selectionMode: "custom"`).
 * Pricing is strictly computed server-side (never trusted from the client).
 * Restricted strictly to Administrator.
 */
tenantRouter.post(
  "/subscription/checkout",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const rawMode = req.body?.selectionMode === "custom" ? "custom" : "plan";
      const billingInterval: BillingInterval = req.body?.billingInterval === "year" ? "year" : "month";
      const existingSub = await SubscriptionRepository.findByTenantIdAsync(tenantContext.tenantId);
      const liveUsage = QuotaService.getUsage(tenantContext.tenantId);
      const minRequiredSeats = Math.max(1, liveUsage.agents);

      const requestedSeatsRaw =
        req.body?.seatCount !== undefined
          ? Math.round(Number(req.body.seatCount))
          : Math.max(minRequiredSeats, Number(existingSub?.seatCount || minRequiredSeats));

      if (!Number.isFinite(requestedSeatsRaw) || requestedSeatsRaw < 1 || requestedSeatsRaw > 500) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Numărul de locuri (agenți) trebuie să fie un număr întreg între 1 și 500."
            )
          );
        return;
      }

      if (requestedSeatsRaw < minRequiredSeats) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              `Aveți ${liveUsage.agents} agenți activi. Selectați cel puțin ${minRequiredSeats} locuri sau suspendați mai întâi conturile inactive.`
            )
          );
        return;
      }

      const seatCount = requestedSeatsRaw;
      const appOrigin = `${req.protocol}://${req.get("host") || "localhost:3000"}`;
      const successUrl = `${appOrigin}/agency/admin/subscription?session=success`;
      const cancelUrl = `${appOrigin}/agency/admin/subscription?session=cancelled`;

      if (rawMode === "custom") {
        const rawModules: unknown[] = Array.isArray(req.body?.customModules) ? req.body.customModules : [];
        const primarySet = new Set<string>(PRIMARY_SELLABLE_MODULE_IDS);
        const validRequested = Array.from(
          new Set(
            rawModules.filter(
              (m): m is ModuleId => isValidModuleId(m) && primarySet.has(m)
            )
          )
        );

        const paidModules = validRequested.filter((id) => !CORE_FREE_MODULES.includes(id));
        if (paidModules.length === 0) {
          res
            .status(400)
            .json(
              createErrorResponse(
                "VALIDATION_ERROR",
                "Selectați cel puțin un modul plătit pentru pachetul personalizat."
              )
            );
          return;
        }

        const multiplier = billingInterval === "year" ? 10 : 1; // 2 luni gratuite la facturare anuală
        const lineItems: Array<{ name: string; description?: string; unitAmount: number; quantity: number }> = [];
        let unitMonthlySum = 0;

        for (const modId of paidModules) {
          const def = ModuleCatalogService.getModuleById(modId);
          if (!def || !def.isActive) {
            res
              .status(400)
              .json(createErrorResponse("VALIDATION_ERROR", `Modulul "${modId}" nu este disponibil.`));
            return;
          }
          const monthlyPrice = Number(def.addonPriceMonthly || 0);
          const intervalUnitPrice = Math.round(monthlyPrice * multiplier * 100) / 100;
          if (intervalUnitPrice > 0) {
            lineItems.push({
              name: `${def.name} (per agent)`,
              description: def.description,
              unitAmount: intervalUnitPrice,
              quantity: seatCount,
            });
            unitMonthlySum += monthlyPrice;
          }
        }

        const breakdown = computePerSeatBillingBreakdown({
          unitPriceMonthly: unitMonthlySum,
          billingInterval,
          seatCount,
          vatRate: DEFAULT_VAT_RATE,
          currency: "EUR",
        });

        const effectiveSelectedModules: ModuleId[] = Array.from(
          new Set<ModuleId>([...CORE_FREE_MODULES, ...paidModules])
        );

        const checkout = await BillingManager.createCheckoutSession({
          tenantId: tenantContext.tenantId,
          agencyName: tenantContext.tenantName,
          customerEmail: tenantContext.userEmail,
          planId: existingSub?.planId || "plan_start",
          planDisplayName: `Pachet Modular Custom (${paidModules.length} module × ${seatCount} ${seatCount === 1 ? "agent" : "agenți"})`,
          selectionMode: "custom",
          customModules: effectiveSelectedModules,
          seatCount,
          vatRate: breakdown.vatRate,
          vatAmount: breakdown.vatAmount,
          lineItems,
          providerCustomerId: existingSub?.providerCustomerId || null,
          amount: breakdown.subtotalNet,
          currency: "EUR",
          billingInterval,
          successUrl,
          cancelUrl,
        });

        res.json(createSuccessResponse({ ...checkout, billingBreakdown: breakdown }));
        return;
      }

      // Predefined per-agent tier checkout (START / BASIC / PRO / EXPERT)
      const planId = String(req.body?.planId || "").trim();
      if (!planId) {
        res.status(400).json(createErrorResponse("VALIDATION_ERROR", "ID-ul planului este obligatoriu."));
        return;
      }

      const plan = PlanService.getPlanById(planId);
      if (plan.status !== "active") {
        res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Planul selectat nu mai este activ."));
        return;
      }

      const breakdown = computePerSeatBillingBreakdown({
        unitPriceMonthly: plan.priceMonthly,
        unitPriceAnnual: plan.priceAnnual,
        billingInterval,
        seatCount,
        vatRate: plan.vatRate ?? DEFAULT_VAT_RATE,
        currency: plan.currency,
      });

      const checkout = await BillingManager.createCheckoutSession({
        tenantId: tenantContext.tenantId,
        agencyName: tenantContext.tenantName,
        customerEmail: tenantContext.userEmail,
        planId: plan.id,
        planDisplayName: `Abonament ${plan.displayName} (${seatCount} ${seatCount === 1 ? "agent" : "agenți"})`,
        selectionMode: "plan",
        seatCount,
        vatRate: breakdown.vatRate,
        vatAmount: breakdown.vatAmount,
        providerCustomerId: existingSub?.providerCustomerId || null,
        lineItems: [
          {
            name: `Pachet ${plan.displayName} — licență per agent`,
            description: plan.description,
            unitAmount: breakdown.unitPriceForInterval,
            quantity: seatCount,
          },
        ],
        amount: breakdown.subtotalNet,
        currency: plan.currency,
        billingInterval,
        successUrl,
        cancelUrl,
      });

      res.json(createSuccessResponse({ ...checkout, billingBreakdown: breakdown }));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la inițierea sesiunii de plată."));
    }
  }
);

/**
 * Protected (Dev/Mock Mode Only): Completes a simulated checkout redirect so Agency Admins can test
 * predefined per-agent tiers and modular custom bundles end-to-end when STRIPE_SECRET_KEY is not configured.
 */
tenantRouter.post(
  "/subscription/checkout/complete",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const sessionId = String(req.body?.sessionId || `sim_${Date.now()}`).trim();
      const selectionMode: "plan" | "custom" = req.body?.selectionMode === "custom" ? "custom" : "plan";
      const planId = String(req.body?.planId || "plan_pro").trim();
      const billingInterval: BillingInterval = req.body?.billingInterval === "year" ? "year" : "month";
      const rawSeatCount = req.body?.seatCount !== undefined ? Number(req.body.seatCount) : undefined;
      const seatCount =
        typeof rawSeatCount === "number" && Number.isFinite(rawSeatCount) && rawSeatCount >= 1
          ? Math.min(500, Math.round(rawSeatCount))
          : undefined;
      const rawModules: unknown[] = Array.isArray(req.body?.customModules) ? req.body.customModules : [];
      const customModules = Array.from(
        new Set(rawModules.filter((m): m is ModuleId => isValidModuleId(m)))
      );

      const result = await BillingManager.completeMockCheckoutAsync({
        tenantId: tenantContext.tenantId,
        sessionId,
        selectionMode,
        planId,
        customModules,
        billingInterval,
        seatCount,
        actorEmail: tenantContext.userEmail,
      });

      const entitlements = QuotaService.getTenantEntitlements(tenantContext.tenantId);
      res.json(
        createSuccessResponse({
          actionTaken: result.actionTaken,
          entitlements,
        })
      );
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(400)
        .json(createErrorResponse("VALIDATION_ERROR", err?.message || "Eroare la finalizarea simulată a abonamentului."));
    }
  }
);

/**
 * Protected: Generates a customer billing portal link.
 */
tenantRouter.post(
  "/subscription/portal",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const existingSub = await SubscriptionRepository.findByTenantIdAsync(tenantContext.tenantId);
      const appOrigin = `${req.protocol}://${req.get("host") || "localhost:3000"}`;

      const portal = await BillingManager.createCustomerPortalSession({
        tenantId: tenantContext.tenantId,
        customerEmail: tenantContext.userEmail,
        providerCustomerId: existingSub?.providerCustomerId || undefined,
        returnUrl: `${appOrigin}/agency/admin/subscription`,
      });

      res.json(createSuccessResponse(portal));
    } catch (err: any) {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la deschiderea portalului de facturare."));
    }
  }
);

/**
 * Protected: Self-service seat scaling for Agency Admins (1..500, cannot drop below active agent count).
 */
tenantRouter.patch(
  "/subscription/seats",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const requestedSeatCount = Number(req.body?.seatCount);
      await SubscriptionLifecycleService.updateSeatCountAsync(
        tenantContext.tenantId,
        requestedSeatCount,
        tenantContext.userEmail
      );
      const entitlements = QuotaService.getTenantEntitlements(tenantContext.tenantId);
      res.json(createSuccessResponse({ entitlements }));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la actualizarea locurilor de agenți."));
    }
  }
);

/**
 * Protected: Schedules subscription cancellation at the end of the current billing period.
 */
tenantRouter.post(
  "/subscription/cancel",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const reason = typeof req.body?.reason === "string" ? req.body.reason : undefined;
      const result = await SubscriptionLifecycleService.scheduleCancellationAsync(
        tenantContext.tenantId,
        reason,
        tenantContext.userEmail
      );
      const entitlements = QuotaService.getTenantEntitlements(tenantContext.tenantId);
      res.json(
        createSuccessResponse({
          syncedWithStripe: result.syncedWithStripe,
          entitlements,
        })
      );
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la programarea anulării abonamentului."));
    }
  }
);

/**
 * Protected: Reactivates automatic renewal for a subscription scheduled to cancel at period end.
 */
tenantRouter.post(
  "/subscription/reactivate",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const result = await SubscriptionLifecycleService.reactivateSubscriptionAsync(
        tenantContext.tenantId,
        tenantContext.userEmail
      );
      const entitlements = QuotaService.getTenantEntitlements(tenantContext.tenantId);
      res.json(
        createSuccessResponse({
          syncedWithStripe: result.syncedWithStripe,
          entitlements,
        })
      );
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la reactivarea reînnoirii automate."));
    }
  }
);

/**
 * Protected: Returns subdomain, custom domain, and live DNS verification instructions for the agency.
 */
tenantRouter.get(
  "/domain",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      await TenantResolutionService.hydrateSingleTenantFromFirestore(tenantId, 0);
      const rawHost =
        (req.headers["x-forwarded-host"] as string) ||
        (req.headers.host as string) ||
        req.hostname ||
        "";
      const summary = DomainVerificationService.getAgencyDomainSummary(tenantId, rawHost);
      res.json(createSuccessResponse(summary));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res.status(500).json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la încărcarea setărilor de domeniu."));
    }
  }
);

/**
 * Protected: Configures or removes the agency's custom domain (always starts unverified until DNS check passes).
 */
tenantRouter.put(
  "/domain/custom",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const rawHost =
        (req.headers["x-forwarded-host"] as string) ||
        (req.headers.host as string) ||
        req.hostname ||
        "";
      const customDomain = typeof req.body?.customDomain === "string" ? req.body.customDomain : null;

      const summary = await DomainVerificationService.setAgencyCustomDomainAsync(
        tenantContext.tenantId,
        customDomain,
        tenantContext.userEmail,
        rawHost
      );
      res.json(createSuccessResponse(summary));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res.status(500).json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la salvarea domeniului personalizat."));
    }
  }
);

/**
 * Protected: Runs real-time DNS CNAME/TXT verification for the agency's configured custom domain.
 */
tenantRouter.post(
  "/domain/verify",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const rawHost =
        (req.headers["x-forwarded-host"] as string) ||
        (req.headers.host as string) ||
        req.hostname ||
        "";

      const result = await DomainVerificationService.verifyAgencyCustomDomainAsync(
        tenantContext.tenantId,
        {
          forceVerify: false,
          actorEmail: tenantContext.userEmail,
          requestHost: rawHost,
        }
      );
      res.json(createSuccessResponse(result));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res.status(500).json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la verificarea DNS a domeniului."));
    }
  }
);


