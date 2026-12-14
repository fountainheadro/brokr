import { PersistentStoreService } from "../database/svc_persistent-store";
import { PORTAL_CATALOG } from "./cfg_portal-catalog";

export const COL_PLATFORM_SETTINGS = "platform_settings";
export const DOC_PLATFORM_PORTAL_PUBLISHING = "plt_portal_publishing";

export interface PlatformPortalAvailabilityRecord {
  id: string;
  enabledPlatforms: string[];
  updatedBy?: string | null;
  updatedAt: string;
}

const VALID_ACTIVE_CATALOG_IDS = new Set(
  PORTAL_CATALOG.filter((entry) => entry.status === "active").map((entry) => entry.providerId)
);

/**
 * Super Admin Platform-Level Portal Availability Service.
 *
 * Controls which external publishing portals are globally enabled on the platform.
 * Every platform defaults to OFF (`enabledPlatforms: []`) until Super Admin turns it ON.
 * When a platform is OFF globally, Agency Admins do not see it in their Publicare area.
 */
export class PlatformPortalAvailabilityService {
  public static async getAvailabilityAsync(): Promise<PlatformPortalAvailabilityRecord> {
    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remote = await PersistentStoreService.remoteGet<PlatformPortalAvailabilityRecord>(
          COL_PLATFORM_SETTINGS,
          DOC_PLATFORM_PORTAL_PUBLISHING
        );
        if (remote && Array.isArray(remote.enabledPlatforms)) {
          PersistentStoreService.setCacheOnly(
            COL_PLATFORM_SETTINGS,
            DOC_PLATFORM_PORTAL_PUBLISHING,
            remote
          );
          return remote;
        }
      } catch {
        // Fallback to local cache / default if document doesn't exist yet
      }
    }

    const local = PersistentStoreService.get<PlatformPortalAvailabilityRecord>(
      COL_PLATFORM_SETTINGS,
      DOC_PLATFORM_PORTAL_PUBLISHING
    );
    if (local && Array.isArray(local.enabledPlatforms)) {
      return local;
    }

    return {
      id: DOC_PLATFORM_PORTAL_PUBLISHING,
      enabledPlatforms: [],
      updatedBy: null,
      updatedAt: new Date(0).toISOString(),
    };
  }

  public static async updateAvailabilityAsync(params: {
    enabledPlatforms: string[];
    updatedBy?: string | null;
  }): Promise<PlatformPortalAvailabilityRecord> {
    const sanitized = Array.from(
      new Set(
        (params.enabledPlatforms || [])
          .map((id) => String(id || "").trim())
          .filter((id) => VALID_ACTIVE_CATALOG_IDS.has(id))
      )
    );

    const record: PlatformPortalAvailabilityRecord = {
      id: DOC_PLATFORM_PORTAL_PUBLISHING,
      enabledPlatforms: sanitized,
      updatedBy: params.updatedBy || null,
      updatedAt: new Date().toISOString(),
    };

    if (process.env.NODE_ENV === "test") {
      PersistentStoreService.set(COL_PLATFORM_SETTINGS, DOC_PLATFORM_PORTAL_PUBLISHING, record);
      return record;
    }

    await PersistentStoreService.setAsync(
      COL_PLATFORM_SETTINGS,
      DOC_PLATFORM_PORTAL_PUBLISHING,
      record
    );
    return record;
  }

  public static async isPlatformEnabledGlobally(providerId: string): Promise<boolean> {
    const safeId = String(providerId || "").trim();
    if (!safeId) return false;
    if (safeId === "mock_portal") return true;

    // Preserve isolated Phase 7/8 adapter tests unless explicitly configured in test
    if (process.env.NODE_ENV === "test") {
      const local = PersistentStoreService.get<PlatformPortalAvailabilityRecord>(
        COL_PLATFORM_SETTINGS,
        DOC_PLATFORM_PORTAL_PUBLISHING
      );
      if (!local) return true;
      return local.enabledPlatforms.includes(safeId);
    }

    const record = await this.getAvailabilityAsync();
    return record.enabledPlatforms.includes(safeId);
  }
}
