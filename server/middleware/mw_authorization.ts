import { Request, Response, NextFunction } from "express";
import { UserRole } from "../../src/core/tenancy/typ_tenant-context";
import { normalizeUserRole } from "../../src/core/tenancy/svc_rbac";
import { ForbiddenError } from "../../src/core/errors/app_error";
import { createErrorResponse } from "../../src/core/api/api_response";

/**
 * Basic role-based access control middleware:
 * Enforces that the verified user holds one of the specified agency roles.
 */
export function requireRole(allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.tenantContext) {
      const err = new ForbiddenError("Contextul agenției lipsește.");
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }

    if (req.tenantContext.tenantStatus === "suspended" || req.tenantContext.tenantStatus === "cancelled") {
      const err = new ForbiddenError("Contul agenției este suspendat sau anulat.");
      res.status(err.statusCode).json(createErrorResponse("TENANT_SUSPENDED", err.message));
      return;
    }

    if (req.tenantContext.membershipStatus !== "active") {
      const err = new ForbiddenError("Accesul utilizatorului în această agenție nu este activ.");
      res.status(err.statusCode).json(createErrorResponse("MEMBERSHIP_INACTIVE", err.message));
      return;
    }

    const effectiveRole = normalizeUserRole(req.tenantContext.role);
    if (!allowedRoles.includes(effectiveRole)) {
      const err = new ForbiddenError(
        `Rolul dumneavoastră (${effectiveRole}) nu are permisiunea necesară pentru această operațiune.`
      );
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }

    next();
  };
}
