import { Router, Request, Response } from "express";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import { AppError } from "../../src/core/errors/app_error";
import { PlatformAuditLogRepository } from "../../src/core/platform/repo_platform-audit-log";
import { isValidMatchingScope } from "../../src/core/matching/cfg_matching-catalog";
import { MatchingConfigRepository } from "../../src/core/matching/repo_matching-config";
import type { MatchingScope } from "../../src/core/matching/typ_matching";

export const platformMatchingRouter = Router();

function resolveScopeParam(req: Request, res: Response): MatchingScope | null {
  const rawScope = String(req.params.scope || "").trim().toLowerCase();
  if (!isValidMatchingScope(rawScope)) {
    res
      .status(400)
      .json(
        createErrorResponse(
          "VALIDATION_ERROR",
          `Scope-ul "${rawScope}" este invalid. Folosește "rent" (Închirieri) sau "sale" (Vânzări).`
        )
      );
    return null;
  }
  return rawScope;
}

function sendRouteError(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json(createErrorResponse(err.code, err.message, err.details));
    return;
  }
  console.error("[platformMatchingRouter] Unexpected error:", err);
  res.status(500).json(createErrorResponse("INTERNAL_ERROR", fallbackMessage));
}

/**
 * GET /api/platform/matching/configs
 * Returns both independent Matching configurations & catalogs ("rent" and "sale").
 */
platformMatchingRouter.get("/configs", async (_req: Request, res: Response) => {
  try {
    const bundles = await MatchingConfigRepository.getAllBundlesAsync();
    res.json(createSuccessResponse(bundles));
  } catch (err) {
    sendRouteError(res, err, "Eroare la încărcarea configurațiilor de Matching.");
  }
});

/**
 * GET /api/platform/matching/configs/:scope
 * Returns the Matching catalog and persisted configuration for a single scope ("rent" | "sale").
 */
platformMatchingRouter.get("/configs/:scope", async (req: Request, res: Response) => {
  const scope = resolveScopeParam(req, res);
  if (!scope) return;

  try {
    const bundle = await MatchingConfigRepository.getBundleAsync(scope);
    res.json(createSuccessResponse(bundle));
  } catch (err) {
    sendRouteError(res, err, `Eroare la încărcarea configurației de Matching (${scope}).`);
  }
});

/**
 * PUT /api/platform/matching/configs/:scope
 * Validates and persists the Matching configuration for a single scope ("rent" | "sale") in Firestore.
 * Modifying one scope never modifies the other.
 */
platformMatchingRouter.put("/configs/:scope", async (req: Request, res: Response) => {
  const scope = resolveScopeParam(req, res);
  if (!scope) return;

  try {
    const payload = req.body?.config && typeof req.body.config === "object" ? req.body.config : req.body;
    const updated = await MatchingConfigRepository.saveConfigAsync(
      scope,
      payload,
      req.authUser!.email || req.authUser!.uid
    );

    const eliminatoryCount = updated.attributes.filter((a) => a.isEliminatory).length;
    await PlatformAuditLogRepository.record({
      actorUserId: req.authUser!.uid,
      actorEmail: req.authUser!.email,
      actorRole: req.platformAdmin?.role || "super_admin",
      action: "platform_matching_config_updated",
      targetType: "settings",
      targetId: updated.id,
      targetName: scope === "rent" ? "Matching Config (Închirieri)" : "Matching Config (Vânzări)",
      details: {
        scope,
        version: updated.version,
        attributesCount: updated.attributes.length,
        eliminatoryCount,
        isDefault: updated.isDefault,
      },
      result: "success",
    });

    const bundle = await MatchingConfigRepository.getBundleAsync(scope);
    res.json(createSuccessResponse(bundle));
  } catch (err) {
    sendRouteError(res, err, `Eroare la salvarea configurației de Matching (${scope}).`);
  }
});

/**
 * POST /api/platform/matching/configs/:scope/reset
 * Resets ONLY the requested scope ("rent" or "sale") back to built-in system defaults in Firestore.
 */
platformMatchingRouter.post("/configs/:scope/reset", async (req: Request, res: Response) => {
  const scope = resolveScopeParam(req, res);
  if (!scope) return;

  try {
    const reset = await MatchingConfigRepository.resetConfigAsync(
      scope,
      req.authUser!.email || req.authUser!.uid
    );

    await PlatformAuditLogRepository.record({
      actorUserId: req.authUser!.uid,
      actorEmail: req.authUser!.email,
      actorRole: req.platformAdmin?.role || "super_admin",
      action: "platform_matching_config_reset",
      targetType: "settings",
      targetId: reset.id,
      targetName: scope === "rent" ? "Matching Config (Închirieri)" : "Matching Config (Vânzări)",
      details: {
        scope,
        version: reset.version,
      },
      result: "success",
    });

    const bundle = await MatchingConfigRepository.getBundleAsync(scope);
    res.json(createSuccessResponse(bundle));
  } catch (err) {
    sendRouteError(res, err, `Eroare la resetarea configurației de Matching (${scope}).`);
  }
});
