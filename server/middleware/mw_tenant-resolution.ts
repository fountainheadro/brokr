import { Request, Response, NextFunction } from "express";
import {
  TenantResolutionService,
  getPlatformRootDomain,
  isSharedPlatformHost,
} from "../../src/core/tenancy/svc_tenant-resolution";
import { ResolvedTenantDomain, TenantRecord } from "../../src/core/tenancy/typ_tenant-context";
import { createErrorResponse } from "../../src/core/api/api_response";
import { AppError } from "../../src/core/errors/app_error";

declare global {
  namespace Express {
    interface Request {
      resolvedDomain?: ResolvedTenantDomain;
      resolvedTenant?: TenantRecord;
    }
  }
}

const VALID_SUBDOMAIN_HEADER_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;

/**
 * Tenant resolution middleware:
 * Determines the tenant based on the request hostname and server-side domain mapping.
 * On shared platform hosts (`app.highline.ro`, `highline.ro`, `*.web.app`, `*.run.app`, `localhost`),
 * also supports verified workspace slug routing via `x-tenant-subdomain` (still strictly enforced
 * by `mwTenantMembership` so users can ONLY access agencies where they hold active membership).
 */
export async function mwTenantResolution(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawHost =
      (req.headers["x-forwarded-host"] as string) ||
      (req.headers.host as string) ||
      req.hostname ||
      "";

    // In dev / preview environments, support header-based or query-based simulation override
    const devOverride =
      (req.headers["x-tenant-override"] as string) ||
      (req.query.simulate_tenant as string) ||
      null;

    // On shared platform/hosting origins (without wildcard DNS), support explicit workspace slug header
    const rawSubdomainHeader =
      typeof req.headers["x-tenant-subdomain"] === "string"
        ? req.headers["x-tenant-subdomain"].trim().toLowerCase()
        : "";
    if (
      rawSubdomainHeader &&
      VALID_SUBDOMAIN_HEADER_REGEX.test(rawSubdomainHeader) &&
      isSharedPlatformHost(rawHost)
    ) {
      const { tenant } = await TenantResolutionService.findTenantBySubdomainAsync(rawSubdomainHeader);
      if (!tenant) {
        res
          .status(404)
          .json(
            createErrorResponse(
              "TENANT_NOT_FOUND",
              `Subdomeniul „${rawSubdomainHeader}” nu este asociat niciunei agenții active.`
            )
          );
        return;
      }
      req.resolvedDomain = {
        type: "agency_crm",
        tenantId: tenant.id,
        subdomain: tenant.subdomain,
        isCustomDomain: false,
      };
      req.resolvedTenant = tenant;
      next();
      return;
    }

    const isProd = process.env.NODE_ENV === "production";
    let resolved: ResolvedTenantDomain;
    try {
      resolved = TenantResolutionService.resolveDomain(rawHost, devOverride, isProd);
    } catch (err) {
      if (err instanceof AppError && err.code === "TENANT_NOT_FOUND") {
        // Cold-start recovery: O(1) lookup in `/tenant_subdomains/{slug}` for wildcard subdomain hosts
        const normalizedHost = TenantResolutionService.normalizeHost(rawHost);
        const rootDomain = getPlatformRootDomain();
        if (rootDomain && normalizedHost.endsWith(`.${rootDomain}`)) {
          const slug = normalizedHost.slice(0, -(rootDomain.length + 1));
          const { tenant: matchedTenant } =
            await TenantResolutionService.findTenantBySubdomainAsync(slug);
          if (matchedTenant) {
            req.resolvedDomain = {
              type: "agency_crm",
              tenantId: matchedTenant.id,
              subdomain: matchedTenant.subdomain,
              isCustomDomain: false,
            };
            req.resolvedTenant = matchedTenant;
            next();
            return;
          }
        }
        // Fallback: hydrate tenants list from Firestore (if privileged) and retry domain lookup
        await TenantResolutionService.hydrateFromFirestore();
        resolved = TenantResolutionService.resolveDomain(rawHost, devOverride, isProd);
      } else {
        throw err;
      }
    }

    req.resolvedDomain = resolved;

    if (resolved.type === "agency_crm") {
      if (!resolved.tenantId) {
        res
          .status(404)
          .json(createErrorResponse("TENANT_NOT_FOUND", `Nu a fost găsită o agenție pentru domeniul "${rawHost}".`));
        return;
      }

      const tenant =
        (await TenantResolutionService.hydrateSingleTenantFromFirestore(resolved.tenantId)) ||
        TenantResolutionService.getTenantById(resolved.tenantId);

      if (!tenant) {
        res
          .status(404)
          .json(createErrorResponse("TENANT_NOT_FOUND", `Agenția "${resolved.tenantId}" nu a fost găsită.`));
        return;
      }

      req.resolvedTenant = tenant;
    }

    next();
  } catch (error) {
    if (error instanceof AppError) {
      res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
      return;
    }
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Eroare la rezolvarea domeniului agenției."));
  }
}
