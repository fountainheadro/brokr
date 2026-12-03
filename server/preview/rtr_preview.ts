import { Router, Request, Response } from "express";
import { mwAuthentication } from "../middleware/mw_authentication";
import { mwPlatformAuthorization } from "../middleware/mw_platform-authorization";
import { PreviewSessionService } from "../../src/core/tenancy/svc_preview-session";
import {
  TenantResolutionService,
  resolveEffectiveRootDomain,
} from "../../src/core/tenancy/svc_tenant-resolution";
import { TenantMembershipService } from "../../src/core/tenancy/svc_tenant-membership";
import { QuotaService } from "../../src/core/subscription/svc_quota";
import { createSuccessResponse, createErrorResponse } from "../../src/core/api/api_response";
import { UserRole } from "../../src/core/tenancy/typ_tenant-context";
import { normalizeUserRole } from "../../src/core/tenancy/svc_rbac";
import { AppError } from "../../src/core/errors/app_error";

export const previewRouter = Router();

// All preview management endpoints strictly require authenticated Platform Super Admin
previewRouter.use(mwAuthentication, mwPlatformAuthorization);

/**
 * GET /api/platform/preview/targets
 * Returns all agencies available for preview along with quick access metadata.
 */
previewRouter.get("/targets", async (_req: Request, res: Response) => {
  try {
    await TenantResolutionService.hydrateFromFirestore();
    const agencies = TenantResolutionService.getAllTenants();
    const enriched = await Promise.all(
      agencies.map(async (a) => {
        const members = await TenantMembershipService.listTenantMembersAsync(a.id);
        let planDisplayName = "Enterprise";
        try {
          const ent = QuotaService.getTenantEntitlements(a.id);
          planDisplayName = ent.planDisplayName;
        } catch {}

        return {
          id: a.id,
          name: a.name,
          subdomain: a.subdomain,
          status: a.status,
          planId: a.planId,
          planDisplayName,
          membersCount: members.length,
          enabledModulesCount: a.enabledModules?.length || 0,
          branding: a.branding,
        };
      })
    );

    res.json(createSuccessResponse(enriched));
  } catch (err: any) {
    res.status(500).json(createErrorResponse("INTERNAL_ERROR", err?.message || String(err)));
  }
});

/**
 * POST /api/platform/preview/start
 * Starts a server-validated preview session persisted in Cloud Firestore.
 */
previewRouter.post("/start", async (req: Request, res: Response) => {
  try {
    const { tenantId, simulatedRole = "administrator" } = req.body;

    if (!tenantId) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "ID-ul agenției este obligatoriu."));
      return;
    }

    await TenantResolutionService.hydrateFromFirestore();
    await TenantResolutionService.ensureTenantExistsInFirestore(tenantId);

    const superAdminUser = req.authUser!;
    const session = await PreviewSessionService.startSessionAsync({
      tenantId,
      superAdminUid: superAdminUser.uid,
      superAdminEmail: superAdminUser.email,
      simulatedRole: normalizeUserRole(simulatedRole) as UserRole,
      environment: process.env.NODE_ENV === "production" ? "production" : "development",
    });

    const rawHost =
      (req.headers["x-forwarded-host"] as string) ||
      (req.headers.host as string) ||
      req.hostname ||
      "";

    res.json(
      createSuccessResponse({
        token: session.token,
        tenantId: session.tenantId,
        tenantName: session.tenantName,
        subdomain: session.subdomain,
        simulatedRole: session.simulatedRole,
        effectivePermissions: session.effectivePermissions,
        effectiveModules: session.effectiveModules,
        expiresAt: session.expiresAt,
        platformRootDomain: resolveEffectiveRootDomain(rawHost),
      })
    );
  } catch (err: any) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }
    res.status(500).json(createErrorResponse("INTERNAL_ERROR", err?.message || String(err)));
  }
});

/**
 * POST /api/platform/preview/switch-role
 * Switches the simulated role (e.g. Administrator <-> Agent) permanently in Firestore.
 */
previewRouter.post("/switch-role", async (req: Request, res: Response) => {
  try {
    const { previewToken, newRole } = req.body;
    const effectiveToken = previewToken || (req.headers["x-preview-token"] as string);

    if (!effectiveToken || !newRole) {
      res
        .status(400)
        .json(createErrorResponse("VALIDATION_ERROR", "Tokenul de testare și noul rol sunt obligatorii."));
      return;
    }

    const existing = await PreviewSessionService.getSessionAsync(effectiveToken);
    if (!existing) {
      res.status(401).json(createErrorResponse("UNAUTHORIZED", "Sesiunea de testare este invalidă sau a expirat."));
      return;
    }

    if (existing.superAdminUid !== req.authUser!.uid) {
      res.status(403).json(createErrorResponse("FORBIDDEN", "Nu puteți modifica sesiunea de testare a altui administrator."));
      return;
    }

    const session = await PreviewSessionService.switchRoleAsync(
      effectiveToken,
      normalizeUserRole(newRole) as UserRole
    );

    res.json(
      createSuccessResponse({
        token: session.token,
        tenantId: session.tenantId,
        tenantName: session.tenantName,
        simulatedRole: session.simulatedRole,
        effectivePermissions: session.effectivePermissions,
        effectiveModules: session.effectiveModules,
        expiresAt: session.expiresAt,
      })
    );
  } catch (err: any) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }
    res.status(500).json(createErrorResponse("INTERNAL_ERROR", err?.message || String(err)));
  }
});

/**
 * GET /api/platform/preview/status
 * Validates whether a given preview session is currently active for the authenticated Super Admin.
 */
previewRouter.get("/status", async (req: Request, res: Response) => {
  const token = (req.headers["x-preview-token"] as string) || null;

  if (!token) {
    res.json(createSuccessResponse({ isActive: false }));
    return;
  }

  const session = await PreviewSessionService.getSessionAsync(token);
  if (!session || session.superAdminUid !== req.authUser!.uid) {
    res.json(createSuccessResponse({ isActive: false }));
    return;
  }

  const rawHost =
    (req.headers["x-forwarded-host"] as string) ||
    (req.headers.host as string) ||
    req.hostname ||
    "";

  res.json(
    createSuccessResponse({
      isActive: true,
      platformRootDomain: resolveEffectiveRootDomain(rawHost),
      session: {
        token: session.token,
        tenantId: session.tenantId,
        tenantName: session.tenantName,
        subdomain: session.subdomain,
        simulatedRole: session.simulatedRole,
        superAdminEmail: session.superAdminEmail,
        effectivePermissions: session.effectivePermissions,
        effectiveModules: session.effectiveModules,
        expiresAt: session.expiresAt,
      },
    })
  );
});

/**
 * POST /api/platform/preview/exit
 * Terminates and deletes the preview session owned by the authenticated Super Admin.
 */
previewRouter.post("/exit", async (req: Request, res: Response) => {
  const { previewToken } = req.body;
  const token = previewToken || (req.headers["x-preview-token"] as string);

  if (token) {
    const existing = await PreviewSessionService.getSessionAsync(token);
    if (existing && existing.superAdminUid !== req.authUser!.uid) {
      res.status(403).json(createErrorResponse("FORBIDDEN", "Nu puteți închide sesiunea de testare a altui administrator."));
      return;
    }
    await PreviewSessionService.destroySessionAsync(token);
  }

  res.json(createSuccessResponse({ exited: true }));
});
