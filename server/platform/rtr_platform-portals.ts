import { Router, type Request, type Response } from "express";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import { PORTAL_CATALOG } from "../../src/core/portals/cfg_portal-catalog";
import { PlatformPortalAvailabilityService } from "../../src/core/portals/svc_platform-portals";
import { PlatformAuditLogRepository } from "../../src/core/platform/repo_platform-audit-log";

/**
 * Super Admin Platform Portal Availability Router (`/api/platform/portals`).
 * Mounted behind `mwAuthentication` + `mwPlatformAuthorization` in `rtr_platform.ts`.
 */
export const platformPortalsRouter = Router();

platformPortalsRouter.get("/", async (_req: Request, res: Response) => {
  try {
    const availability = await PlatformPortalAvailabilityService.getAvailabilityAsync();
    const enabledSet = new Set(availability.enabledPlatforms);
    const platforms = PORTAL_CATALOG.map((entry) => ({
      providerId: entry.providerId,
      displayName: entry.displayName,
      shortCode: entry.shortCode,
      tagline: entry.tagline,
      description: entry.description,
      partnerNetworkNote: entry.partnerNetworkNote || null,
      status: entry.status,
      enabledByPlatform: entry.status === "active" && enabledSet.has(entry.providerId),
    }));

    res.setHeader("Cache-Control", "no-store");
    res.json(
      createSuccessResponse({
        enabledPlatforms: availability.enabledPlatforms,
        updatedAt: availability.updatedAt,
        updatedBy: availability.updatedBy || null,
        platforms,
      })
    );
  } catch (err: any) {
    res
      .status(500)
      .json(
        createErrorResponse(
          "INTERNAL_ERROR",
          err?.message || "Eroare la încărcarea platformelor de publicare."
        )
      );
  }
});

platformPortalsRouter.put("/", async (req: Request, res: Response) => {
  try {
    const rawList = req.body?.enabledPlatforms;
    if (!Array.isArray(rawList)) {
      res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Câmpul enabledPlatforms trebuie să fie o listă validă."
          )
        );
      return;
    }

    const actor = req.platformAdmin?.email || req.authUser?.email || "platform_admin";
    const updated = await PlatformPortalAvailabilityService.updateAvailabilityAsync({
      enabledPlatforms: rawList.slice(0, 50).map((item) => String(item || "").trim()),
      updatedBy: actor,
    });

    try {
      PlatformAuditLogRepository.record({
        actorUserId: req.authUser?.uid || "platform_admin",
        actorEmail: actor,
        action: "platform_settings_updated",
        targetType: "settings",
        targetId: updated.id,
        details: { enabledPlatforms: updated.enabledPlatforms },
      });
    } catch {
      // Non-fatal audit logging
    }

    res.setHeader("Cache-Control", "no-store");
    res.json(createSuccessResponse({ availability: updated }));
  } catch (err: any) {
    res
      .status(500)
      .json(
        createErrorResponse(
          "INTERNAL_ERROR",
          err?.message || "Eroare la actualizarea platformelor de publicare."
        )
      );
  }
});
