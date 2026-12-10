import { Request, Response, NextFunction } from "express";
import { ModuleId, QuotaResourceType } from "../../src/core/subscription/typ_subscription";
import { QuotaService } from "../../src/core/subscription/svc_quota";
import { ModuleCatalogService } from "../../src/core/subscription/svc_module";
import { CORE_FREE_MODULES } from "../../src/core/subscription/cfg_modules";
import { createErrorResponse } from "../../src/core/api/api_response";

export interface TenantModuleAccessCheck {
  allowed: boolean;
  effectiveModules: ModuleId[];
  missingModuleId?: ModuleId;
  missingModuleName?: string;
}

/**
 * Helper for dynamic server-side module checks (e.g. collection or vertical gating inside routers).
 */
export async function checkTenantModuleAccessAsync(
  tenantId: string,
  requiredModules: ModuleId | ModuleId[],
  mode: "all" | "any" = "all"
): Promise<TenantModuleAccessCheck> {
  const requiredList = Array.isArray(requiredModules) ? requiredModules : [requiredModules];

  await QuotaService.hydrateTenantStateAsync(tenantId);
  const { modules } = QuotaService.getEffectiveQuotas(tenantId);

  const hasMod = (modId: ModuleId) =>
    CORE_FREE_MODULES.includes(modId) || modules.includes(modId);

  const allowed =
    mode === "any"
      ? requiredList.some(hasMod)
      : requiredList.every(hasMod);

  if (allowed) {
    return { allowed: true, effectiveModules: modules };
  }

  const missingModuleId = requiredList.find((m) => !hasMod(m)) || requiredList[0];
  const moduleDef = ModuleCatalogService.getModuleById(missingModuleId);
  return {
    allowed: false,
    effectiveModules: modules,
    missingModuleId,
    missingModuleName: moduleDef?.name || missingModuleId,
  };
}

/**
 * Sends a standardized 403 MODULE_DISABLED response.
 */
export function sendModuleDisabledResponse(
  res: Response,
  moduleId: ModuleId,
  moduleName?: string
): void {
  const resolvedName =
    moduleName || ModuleCatalogService.getModuleById(moduleId)?.name || moduleId;
  res.status(403).json(
    createErrorResponse(
      "MODULE_DISABLED",
      `Modulul '${resolvedName}' nu este inclus în abonamentul activ al agenției dumneavoastră.`,
      {
        moduleId,
        moduleName: resolvedName,
        upgradeUrl: "/agency/admin/subscription",
      }
    )
  );
}

/**
 * Middleware enforcing that the active tenant subscription includes the requested module.
 */
export function requireModule(moduleId: ModuleId) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const tenantContext = req.tenantContext;
    if (!tenantContext || !tenantContext.tenantId) {
      res.status(401).json(createErrorResponse("UNAUTHORIZED", "Context de agenție indisponibil pentru verificare modul."));
      return;
    }

    if (tenantContext.tenantStatus === "suspended" || tenantContext.tenantStatus === "cancelled") {
      res.status(403).json(createErrorResponse("TENANT_SUSPENDED", "Contul agenției este suspendat sau anulat."));
      return;
    }

    if (tenantContext.membershipStatus !== "active") {
      res.status(403).json(createErrorResponse("MEMBERSHIP_INACTIVE", "Accesul utilizatorului în această agenție nu este activ."));
      return;
    }

    if (CORE_FREE_MODULES.includes(moduleId)) {
      next();
      return;
    }

    const check = await checkTenantModuleAccessAsync(tenantContext.tenantId, moduleId, "all");
    if (!check.allowed) {
      sendModuleDisabledResponse(res, check.missingModuleId || moduleId, check.missingModuleName);
      return;
    }

    next();
  };
}

/**
 * Middleware enforcing that the active tenant subscription includes AT LEAST ONE of the requested modules.
 */
export function requireAnyModule(moduleIds: ModuleId[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const tenantContext = req.tenantContext;
    if (!tenantContext || !tenantContext.tenantId) {
      res.status(401).json(createErrorResponse("UNAUTHORIZED", "Context de agenție indisponibil pentru verificare modul."));
      return;
    }

    if (tenantContext.tenantStatus === "suspended" || tenantContext.tenantStatus === "cancelled") {
      res.status(403).json(createErrorResponse("TENANT_SUSPENDED", "Contul agenției este suspendat sau anulat."));
      return;
    }

    if (tenantContext.membershipStatus !== "active") {
      res.status(403).json(createErrorResponse("MEMBERSHIP_INACTIVE", "Accesul utilizatorului în această agenție nu este activ."));
      return;
    }

    const check = await checkTenantModuleAccessAsync(tenantContext.tenantId, moduleIds, "any");
    if (!check.allowed) {
      sendModuleDisabledResponse(
        res,
        check.missingModuleId || moduleIds[0],
        check.missingModuleName
      );
      return;
    }

    next();
  };
}

/**
 * Middleware enforcing that the tenant has not exceeded their quota for a resource.
 */
export function requireQuota(resource: QuotaResourceType, requestedAmount = 1) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const tenantContext = req.tenantContext;
    if (!tenantContext || !tenantContext.tenantId) {
      res.status(401).json(createErrorResponse("UNAUTHORIZED", "Context de agenție indisponibil pentru verificare cote."));
      return;
    }

    if (tenantContext.tenantStatus === "suspended" || tenantContext.tenantStatus === "cancelled") {
      res.status(403).json(createErrorResponse("TENANT_SUSPENDED", "Contul agenției este suspendat sau anulat."));
      return;
    }

    if (tenantContext.membershipStatus !== "active") {
      res.status(403).json(createErrorResponse("MEMBERSHIP_INACTIVE", "Accesul utilizatorului în această agenție nu este activ."));
      return;
    }

    await QuotaService.hydrateTenantStateAsync(tenantContext.tenantId);

    const check = QuotaService.checkQuota(tenantContext.tenantId, resource, requestedAmount);
    if (!check.allowed) {
      res.status(429).json(
        createErrorResponse(
          "QUOTA_EXCEEDED",
          check.reason || `Limita alocată pentru resursa '${resource}' a fost depășită.`,
          {
            resource,
            current: check.current,
            limit: check.limit,
            requested: requestedAmount,
            upgradeUrl: "/agency/admin/subscription",
          }
        )
      );
      return;
    }

    next();
  };
}
