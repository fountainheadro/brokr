import { Router, Request, Response } from "express";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { requireRole } from "../middleware/mw_authorization";
import { ADMIN_OPS_ROLES } from "../../src/core/tenancy/svc_rbac";
import { PersistentStoreService } from "../../src/core/database/svc_persistent-store";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import {
  sanitizeEnabledSocialMediaIds,
  type SocialMediaPlatformId,
} from "../../src/core/agency/cfg_social-media-platforms";

export const DOC_SOCIAL_MEDIA_SOURCES_SETTING = "social_media_sources";

export interface TenantSocialMediaSettings {
  id: string;
  tenantId: string;
  enabledPlatforms: SocialMediaPlatformId[];
  updatedBy?: string | null;
  updatedAt: string;
  settingsUnavailable?: boolean;
}

const SAFE_TENANT_RE = /^[a-zA-Z0-9_.\-]{1,128}$/;

function tenantSettingsStoreKey(tenantId: string): string {
  return `tenants__${tenantId}__settings`;
}

function isExpectedUserScoped403(err: any): boolean {
  const statusCode = Number(err?.statusCode || err?.response?.status || 0);
  return statusCode === 403 && PersistentStoreService.isUsingUserScopedToken();
}

export async function getTenantSocialMediaSettingsAsync(
  tenantId: string
): Promise<TenantSocialMediaSettings> {
  const safeTenant = String(tenantId || "").trim();
  if (!SAFE_TENANT_RE.test(safeTenant)) {
    return {
      id: DOC_SOCIAL_MEDIA_SOURCES_SETTING,
      tenantId: safeTenant,
      enabledPlatforms: [],
      updatedBy: null,
      updatedAt: new Date(0).toISOString(),
    };
  }

  const local = PersistentStoreService.get<TenantSocialMediaSettings>(
    tenantSettingsStoreKey(safeTenant),
    DOC_SOCIAL_MEDIA_SOURCES_SETTING
  );
  if (local && Array.isArray(local.enabledPlatforms)) {
    return {
      ...local,
      enabledPlatforms: sanitizeEnabledSocialMediaIds(local.enabledPlatforms),
    };
  }

  if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
    try {
      const remote = await PersistentStoreService.remoteGetAtPath<TenantSocialMediaSettings>(
        `tenants/${safeTenant}/settings/${DOC_SOCIAL_MEDIA_SOURCES_SETTING}`,
        { silentOnStatuses: [404] }
      );
      if (remote && Array.isArray(remote.enabledPlatforms)) {
        const normalized: TenantSocialMediaSettings = {
          id: DOC_SOCIAL_MEDIA_SOURCES_SETTING,
          tenantId: safeTenant,
          enabledPlatforms: sanitizeEnabledSocialMediaIds(remote.enabledPlatforms),
          updatedBy: remote.updatedBy || null,
          updatedAt: String(remote.updatedAt || new Date().toISOString()),
        };
        PersistentStoreService.setCacheOnly(
          tenantSettingsStoreKey(safeTenant),
          DOC_SOCIAL_MEDIA_SOURCES_SETTING,
          normalized
        );
        return normalized;
      }
    } catch (err: any) {
      if (isExpectedUserScoped403(err)) {
        return {
          id: DOC_SOCIAL_MEDIA_SOURCES_SETTING,
          tenantId: safeTenant,
          enabledPlatforms: [],
          updatedBy: null,
          updatedAt: new Date(0).toISOString(),
          settingsUnavailable: true,
        };
      }
    }
  }

  return {
    id: DOC_SOCIAL_MEDIA_SOURCES_SETTING,
    tenantId: safeTenant,
    enabledPlatforms: [],
    updatedBy: null,
    updatedAt: new Date(0).toISOString(),
  };
}

export async function saveTenantSocialMediaSettingsAsync(params: {
  tenantId: string;
  enabledPlatforms: unknown;
  updatedBy?: string | null;
}): Promise<TenantSocialMediaSettings> {
  const safeTenant = String(params.tenantId || "").trim();
  const normalizedIds = sanitizeEnabledSocialMediaIds(params.enabledPlatforms);
  const record: TenantSocialMediaSettings = {
    id: DOC_SOCIAL_MEDIA_SOURCES_SETTING,
    tenantId: safeTenant,
    enabledPlatforms: normalizedIds,
    updatedBy: params.updatedBy || null,
    updatedAt: new Date().toISOString(),
  };

  if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
    await PersistentStoreService.remoteSetAtPath(
      `tenants/${safeTenant}/settings/${DOC_SOCIAL_MEDIA_SOURCES_SETTING}`,
      record
    );
  }
  if (process.env.NODE_ENV === "test") {
    PersistentStoreService.set(
      tenantSettingsStoreKey(safeTenant),
      DOC_SOCIAL_MEDIA_SOURCES_SETTING,
      record
    );
  } else {
    PersistentStoreService.setCacheOnly(
      tenantSettingsStoreKey(safeTenant),
      DOC_SOCIAL_MEDIA_SOURCES_SETTING,
      record
    );
  }
  return record;
}

export const tenantSocialMediaRouter = Router();

/**
 * GET /api/tenant/settings/social-media
 * Protected: Any active tenant member can read active social media sources for Call Center & reports.
 */
tenantSocialMediaRouter.get(
  "/settings/social-media",
  requireTenantContext,
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const tenantId = req.tenantContext!.tenantId;
      const settings = await getTenantSocialMediaSettingsAsync(tenantId);
      res.json(createSuccessResponse(settings));
    } catch (err: any) {
      res
        .status(500)
        .json(
          createErrorResponse(
            "INTERNAL_ERROR",
            err?.message || "Eroare la încărcarea setărilor Social media."
          )
        );
    }
  }
);

/**
 * PUT /api/tenant/settings/social-media
 * Protected: Agency admins/ops update enabled social media platforms (`tenants/{tenantId}/settings/social_media_sources`).
 */
tenantSocialMediaRouter.put(
  "/settings/social-media",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const actor = req.tenantContext?.userEmail || req.tenantContext?.userId || null;
      const enabledPlatforms = req.body?.enabledPlatforms;
      if (!Array.isArray(enabledPlatforms)) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Câmpul enabledPlatforms trebuie să fie o listă de identificatori."
            )
          );
        return;
      }

      const saved = await saveTenantSocialMediaSettingsAsync({
        tenantId,
        enabledPlatforms,
        updatedBy: actor,
      });
      res.json(createSuccessResponse(saved));
    } catch (err: any) {
      const status =
        typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
      res
        .status(status)
        .json(
          createErrorResponse(
            err?.code || "INTERNAL_ERROR",
            err?.message || "Eroare la salvarea setărilor Social media."
          )
        );
    }
  }
);
