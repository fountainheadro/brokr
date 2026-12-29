import { Router, Request, Response, NextFunction } from "express";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { checkTenantModuleAccessAsync, requireModule } from "../middleware/mw_entitlement";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import { PersistentStoreService } from "../../src/core/database/svc_persistent-store";
import { AppError } from "../../src/core/errors/app_error";
import { hasModuleAccess } from "../../src/core/subscription/cfg_modules";
import { isValidMatchingScope } from "../../src/core/matching/cfg_matching-catalog";
import { MatchingConfigRepository } from "../../src/core/matching/repo_matching-config";
import { isValidMatchingWorkflowStatus } from "../../src/core/matching/repo_matching-decisions";
import { MatchingWorkspaceService } from "../../src/core/matching/svc_matching-workspace";
import { computeMatchingItemActivityMs } from "../../src/core/matching/svc_matching-extractor";
import type { MatchingNewMatchMeta, MatchingScope } from "../../src/core/matching/typ_matching";

export const matchingRouter = Router();

const SAFE_DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_DECISION_NOTE_LENGTH = 500;

matchingRouter.use(requireTenantContext, requireModule("mod_matching"));

const requireRentVertical = requireModule("mod_rentals");
const requireSaleVertical = requireModule("mod_sales");

function resolveScope(req: Request, res: Response): MatchingScope | null {
  const rawScope = String(req.params.scope || "").trim().toLowerCase();
  if (!isValidMatchingScope(rawScope)) {
    res
      .status(400)
      .json(
        createErrorResponse(
          "VALIDATION_ERROR",
          `Scope-ul "${rawScope}" este invalid. Folosește "rent" sau "sale".`
        )
      );
    return null;
  }
  return rawScope;
}

/**
 * Enforces vertical subscription isolation matching the CRM UI:
 * - Matching > Închirieri (`scope = "rent"`) requires `mod_matching` + `mod_rentals`.
 * - Matching > Vânzări (`scope = "sale"`) requires `mod_matching` + `mod_sales`.
 */
function requireMatchingScopeVertical(req: Request, res: Response, next: NextFunction): void {
  const scope = resolveScope(req, res);
  if (!scope) return;
  if (scope === "rent") {
    requireRentVertical(req, res, next);
    return;
  }
  requireSaleVertical(req, res, next);
}

function handleRouteError(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json(createErrorResponse(err.code, err.message, err.details));
    return;
  }
  console.error("[matchingRouter] Unexpected error:", err);
  res.status(500).json(createErrorResponse("INTERNAL_ERROR", fallbackMessage));
}

/**
 * GET /api/tenant/matching/config/:scope
 * Read-only endpoint returning the active platform Matching configuration & catalog
 * for either "rent" (Închirieri) or "sale" (Vânzări).
 */
matchingRouter.get(
  "/config/:scope",
  requireMatchingScopeVertical,
  async (req: Request, res: Response) => {
    const scope = resolveScope(req, res);
    if (!scope) return;

    try {
      const bundle = await MatchingConfigRepository.getBundleAsync(scope);
      res.json(createSuccessResponse(bundle));
    } catch (err: unknown) {
      handleRouteError(res, err, "Eroare la încărcarea configurației de Matching.");
    }
  }
);

/**
 * GET /api/tenant/matching/counts
 * Returns eligible Matching item counts per enabled vertical ("rent" / "sale")
 * for main navigation badges, respecting tenant subscription modules.
 */
matchingRouter.get("/counts", async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const accessCheck = await checkTenantModuleAccessAsync(tenantId, "mod_matching", "all");
    const canRent = hasModuleAccess(accessCheck.effectiveModules, "mod_rentals");
    const canSale = hasModuleAccess(accessCheck.effectiveModules, "mod_sales");

    let clientFallbackRequired = false;
    const handleCountsScopeError = (err: unknown) => {
      if (
        PersistentStoreService.isUsingUserScopedToken() &&
        err instanceof AppError &&
        err.statusCode === 403
      ) {
        clientFallbackRequired = true;
      }
      return { count: 0, newKeys: [] as string[], newMatches: [] as MatchingNewMatchMeta[] };
    };

    const summarizeScopePayload = (
      payload: Awaited<ReturnType<typeof MatchingWorkspaceService.getWorkspacePayloadAsync>>
    ) => {
      const newMatches: MatchingNewMatchMeta[] = payload.matches
        .filter((m) => m.workflowStatus === "Noi")
        .map((m) => ({
          matchKey: m.matchKey,
          activityAtMs: computeMatchingItemActivityMs(m),
        }));
      return {
        count: payload.matches.length,
        newKeys: newMatches.map((m) => m.matchKey),
        newMatches,
      };
    };

    const [rentSummary, saleSummary] = await Promise.all([
      canRent
        ? MatchingWorkspaceService.getWorkspacePayloadAsync(tenantId, "rent")
            .then(summarizeScopePayload)
            .catch(handleCountsScopeError)
        : Promise.resolve({
            count: 0,
            newKeys: [] as string[],
            newMatches: [] as MatchingNewMatchMeta[],
          }),
      canSale
        ? MatchingWorkspaceService.getWorkspacePayloadAsync(tenantId, "sale")
            .then(summarizeScopePayload)
            .catch(handleCountsScopeError)
        : Promise.resolve({
            count: 0,
            newKeys: [] as string[],
            newMatches: [] as MatchingNewMatchMeta[],
          }),
    ]);

    res.json(
      createSuccessResponse({
        rent: rentSummary.count,
        sale: saleSummary.count,
        total: rentSummary.count + saleSummary.count,
        rentNewMatchKeys: rentSummary.newKeys,
        saleNewMatchKeys: saleSummary.newKeys,
        rentNewMatches: rentSummary.newMatches,
        saleNewMatches: saleSummary.newMatches,
        ...(clientFallbackRequired
          ? {
              clientFallbackRequired: true,
              allowedScopes: { rent: canRent, sale: canSale },
            }
          : {}),
      })
    );
  } catch (err: unknown) {
    handleRouteError(res, err, "Eroare la calculul numărului de potriviri Matching.");
  }
});

/**
 * GET /api/tenant/matching/workspace/:scope
 * Evaluates all active Cereri against all active Proprietăți strictly inside the
 * requested scope ("rent" or "sale") and returns eligible matches + pipeline counts.
 */
matchingRouter.get(
  "/workspace/:scope",
  requireMatchingScopeVertical,
  async (req: Request, res: Response) => {
    const scope = resolveScope(req, res);
    if (!scope) return;

    try {
      const tenantId = req.tenantContext!.tenantId;
      const payload = await MatchingWorkspaceService.getWorkspacePayloadAsync(tenantId, scope);
      res.json(createSuccessResponse(payload));
    } catch (err: unknown) {
      handleRouteError(res, err, "Eroare la calculul rezultatelor de Matching.");
    }
  }
);

/**
 * GET /api/tenant/matching/diagnostics/:scope/:cerereId
 * Returns full eligible + eliminated audit diagnostics for a single Cerere in `scope`.
 */
matchingRouter.get(
  "/diagnostics/:scope/:cerereId",
  requireMatchingScopeVertical,
  async (req: Request, res: Response) => {
    const scope = resolveScope(req, res);
    if (!scope) return;

    const cerereId = String(req.params.cerereId || "").trim();
    if (!SAFE_DOC_ID_REGEX.test(cerereId)) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "ID cerere invalid."));
      return;
    }

    try {
      const tenantId = req.tenantContext!.tenantId;
      const payload = await MatchingWorkspaceService.getDiagnosticsPayloadAsync(
        tenantId,
        scope,
        cerereId
      );
      res.json(createSuccessResponse(payload));
    } catch (err: unknown) {
      handleRouteError(res, err, "Eroare la încărcarea diagnosticului de Matching.");
    }
  }
);

/**
 * PUT /api/tenant/matching/decisions/:scope
 * Persists a workflow status transition (Noi / Propuse / Vizionare / Respinse) for a
 * (cerereId, propertyId) match pair strictly within the current tenant and scope.
 */
matchingRouter.put(
  "/decisions/:scope",
  requireMatchingScopeVertical,
  async (req: Request, res: Response) => {
    const scope = resolveScope(req, res);
    if (!scope) return;

    const cerereId = typeof req.body?.cerereId === "string" ? req.body.cerereId.trim() : "";
    const propertyId = typeof req.body?.propertyId === "string" ? req.body.propertyId.trim() : "";
    const status = req.body?.status;
    const rawNote = req.body?.note;

    if (!SAFE_DOC_ID_REGEX.test(cerereId) || !SAFE_DOC_ID_REGEX.test(propertyId)) {
      res
        .status(400)
        .json(
          createErrorResponse("VALIDATION_ERROR", "cerereId și propertyId trebuie să fie valide.")
        );
      return;
    }

    if (!isValidMatchingWorkflowStatus(status)) {
      res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Status invalid. Valori permise: Noi, Propuse, Vizionare, Respinse."
          )
        );
      return;
    }

    let note: string | undefined;
    if (rawNote !== undefined && rawNote !== null) {
      if (typeof rawNote !== "string") {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Câmpul 'note' trebuie să fie text."));
        return;
      }
      const trimmedNote = rawNote.trim();
      if (trimmedNote.length > MAX_DECISION_NOTE_LENGTH) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              `Nota nu poate depăși ${MAX_DECISION_NOTE_LENGTH} de caractere.`
            )
          );
        return;
      }
      note = trimmedNote;
    }

    try {
      const tenantId = req.tenantContext!.tenantId;
      const decision = await MatchingWorkspaceService.updateMatchDecisionAsync({
        tenantId,
        scope,
        cerereId,
        propertyId,
        status,
        note,
        actorUid: req.authUser!.uid,
        actorEmail: req.authUser!.email,
      });
      res.json(createSuccessResponse(decision));
    } catch (err: unknown) {
      handleRouteError(res, err, "Eroare la salvarea statusului de Matching.");
    }
  }
);
