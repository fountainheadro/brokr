import { Router, Request, Response } from "express";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { requireRole } from "../middleware/mw_authorization";
import { AutomationConfigRepository } from "../../src/core/automation/repo_automation-config";
import { createSuccessResponse, createErrorResponse } from "../../src/core/api/api_response";
import { AppError } from "../../src/core/errors/app_error";
import { ADMIN_OPS_ROLES } from "../../src/core/tenancy/svc_rbac";

export const automationRouter = Router();

automationRouter.use(requireTenantContext);

/**
 * GET /api/tenant/automation/title-rule
 * Retrieves the agency's configured external ad title extraction & formatting rule directly from Firestore.
 */
automationRouter.get("/title-rule", async (req: Request, res: Response) => {
  try {
    const tenantContext = req.tenantContext!;
    const record = await AutomationConfigRepository.getByTenantIdAsync(tenantContext.tenantId);
    res.json(createSuccessResponse(record));
  } catch (err: any) {
    const status =
      err instanceof AppError
        ? err.statusCode
        : typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
        ? err.statusCode
        : 500;
    const code = err instanceof AppError ? err.code : err?.code || "INTERNAL_ERROR";
    res
      .status(status)
      .json(createErrorResponse(code, err?.message || "Eroare la încărcarea regulii de automatizare."));
  }
});

/**
 * PUT /api/tenant/automation/title-rule
 * Updates the agency's external ad title rule permanently in Firestore (Administrator, Manager, or Back Office).
 */
automationRouter.put(
  "/title-rule",
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const payload = req.body?.titleRule || req.body;
      const updated = await AutomationConfigRepository.saveTitleRuleAsync(
        tenantContext.tenantId,
        payload,
        tenantContext.userEmail
      );
      res.json(createSuccessResponse(updated));
    } catch (err: any) {
      const status =
        err instanceof AppError
          ? err.statusCode
          : typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
      const code = err instanceof AppError ? err.code : err?.code || "INTERNAL_ERROR";
      res
        .status(status)
        .json(createErrorResponse(code, err?.message || "Eroare la salvarea regulii de automatizare."));
    }
  }
);

/**
 * POST /api/tenant/automation/title-rule/reset
 * Resets the title rule to platform defaults permanently in Firestore.
 */
automationRouter.post(
  "/title-rule/reset",
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const reset = await AutomationConfigRepository.resetTitleRuleAsync(
        tenantContext.tenantId,
        tenantContext.userEmail
      );
      res.json(createSuccessResponse(reset));
    } catch (err: any) {
      const status =
        err instanceof AppError
          ? err.statusCode
          : typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
      const code = err instanceof AppError ? err.code : err?.code || "INTERNAL_ERROR";
      res
        .status(status)
        .json(createErrorResponse(code, err?.message || "Eroare la resetarea regulii."));
    }
  }
);

/**
 * GET /api/tenant/automation/photo-config
 * Retrieves the agency's configured AI photo enhancement toggles from Firestore.
 */
automationRouter.get("/photo-config", async (req: Request, res: Response) => {
  try {
    const tenantContext = req.tenantContext!;
    const record = await AutomationConfigRepository.getPhotoConfigByTenantIdAsync(
      tenantContext.tenantId
    );
    res.json(createSuccessResponse(record));
  } catch (err: any) {
    const status =
      err instanceof AppError
        ? err.statusCode
        : typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
        ? err.statusCode
        : 500;
    const code = err instanceof AppError ? err.code : err?.code || "INTERNAL_ERROR";
    res
      .status(status)
      .json(
        createErrorResponse(
          code,
          err?.message || "Eroare la încărcarea setărilor AI pentru fotografii."
        )
      );
  }
});

/**
 * PUT /api/tenant/automation/photo-config
 * Updates the agency's AI photo enhancement toggles permanently in Firestore (Admin Ops roles).
 */
automationRouter.put(
  "/photo-config",
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const payload = req.body?.photoConfig || req.body;
      const updated = await AutomationConfigRepository.savePhotoConfigAsync(
        tenantContext.tenantId,
        payload,
        tenantContext.userEmail
      );
      res.json(createSuccessResponse(updated));
    } catch (err: any) {
      const status =
        err instanceof AppError
          ? err.statusCode
          : typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
      const code = err instanceof AppError ? err.code : err?.code || "INTERNAL_ERROR";
      res
        .status(status)
        .json(
          createErrorResponse(
            code,
            err?.message || "Eroare la salvarea setărilor AI pentru fotografii."
          )
        );
    }
  }
);

/**
 * POST /api/tenant/automation/photo-config/reset
 * Resets the agency's AI photo enhancement toggles to platform defaults.
 */
automationRouter.post(
  "/photo-config/reset",
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const reset = await AutomationConfigRepository.resetPhotoConfigAsync(
        tenantContext.tenantId,
        tenantContext.userEmail
      );
      res.json(createSuccessResponse(reset));
    } catch (err: any) {
      const status =
        err instanceof AppError
          ? err.statusCode
          : typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
      const code = err instanceof AppError ? err.code : err?.code || "INTERNAL_ERROR";
      res
        .status(status)
        .json(
          createErrorResponse(
            code,
            err?.message || "Eroare la resetarea setărilor AI pentru fotografii."
          )
        );
    }
  }
);

/**
 * GET /api/tenant/automation/ai-assist-config
 * Retrieves the agency's AI assistance toggles (titlu, descriere, caracteristici, fotografii).
 */
automationRouter.get("/ai-assist-config", async (req: Request, res: Response) => {
  try {
    const tenantContext = req.tenantContext!;
    const record = await AutomationConfigRepository.getAiAssistConfigByTenantIdAsync(
      tenantContext.tenantId
    );
    res.json(createSuccessResponse(record));
  } catch (err: any) {
    const status =
      err instanceof AppError
        ? err.statusCode
        : typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
        ? err.statusCode
        : 500;
    const code = err instanceof AppError ? err.code : err?.code || "INTERNAL_ERROR";
    res
      .status(status)
      .json(
        createErrorResponse(
          code,
          err?.message || "Eroare la încărcarea setărilor de asistență AI."
        )
      );
  }
});

/**
 * PUT /api/tenant/automation/ai-assist-config
 * Updates the agency's AI assistance toggles permanently in Firestore (Admin Ops roles).
 */
automationRouter.put(
  "/ai-assist-config",
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const payload = req.body?.aiAssistConfig || req.body;
      const updated = await AutomationConfigRepository.saveAiAssistConfigAsync(
        tenantContext.tenantId,
        payload,
        tenantContext.userEmail
      );
      res.json(createSuccessResponse(updated));
    } catch (err: any) {
      const status =
        err instanceof AppError
          ? err.statusCode
          : typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
      const code = err instanceof AppError ? err.code : err?.code || "INTERNAL_ERROR";
      res
        .status(status)
        .json(
          createErrorResponse(
            code,
            err?.message || "Eroare la salvarea setărilor de asistență AI."
          )
        );
    }
  }
);
