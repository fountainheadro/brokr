import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "../../lib/firebase";
import { getApiAuthHeaders } from "../../lib/apiAuth";
import { getActiveCrmTenantId } from "../crm/svc_crm-client";
import {
  OTHER_SOURCE_OPTIONS,
  SOCIAL_MEDIA_PLATFORMS,
  resolveEnabledPortalSourceOptions,
  sanitizeEnabledSocialMediaIds,
  type ActivePortalSourceOption,
  type SocialMediaPlatformDefinition,
  type SocialMediaPlatformId,
} from "./cfg_social-media-platforms";

export const SOCIAL_MEDIA_SETTINGS_DOC_ID = "social_media_sources";
export const PORTAL_SETTINGS_DOC_ID = "portal_integrations";

export interface TenantSocialMediaConfigState {
  enabledPlatforms: SocialMediaPlatformId[];
  updatedBy?: string | null;
  updatedAt?: string;
}

export interface CallCenterAvailableSources {
  portals: ActivePortalSourceOption[];
  socialMedia: SocialMediaPlatformDefinition[];
  otherSources: typeof OTHER_SOURCE_OPTIONS;
}

async function readClientTenantSettingDoc(
  tenantId: string,
  settingDocId: string
): Promise<Record<string, any> | null> {
  try {
    const snap = await getDoc(doc(db, "tenants", tenantId, "settings", settingDocId));
    return snap.exists() ? (snap.data() as Record<string, any>) : null;
  } catch {
    return null;
  }
}

export async function fetchTenantSocialMediaSettings(
  tenantId?: string
): Promise<TenantSocialMediaConfigState> {
  const resolvedTenantId = (tenantId || getActiveCrmTenantId() || "").trim();
  const headers = await getApiAuthHeaders(
    resolvedTenantId ? { "x-tenant-id": resolvedTenantId } : {}
  );

  try {
    const res = await fetch("/api/tenant/settings/social-media", {
      method: "GET",
      headers,
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json?.data) {
      const data = json.data;
      if (!data.settingsUnavailable) {
        return {
          enabledPlatforms: sanitizeEnabledSocialMediaIds(data.enabledPlatforms),
          updatedBy: data.updatedBy || null,
          updatedAt: data.updatedAt || undefined,
        };
      }
    }
  } catch {
    // Fall back to direct client Firestore read below
  }

  if (resolvedTenantId) {
    const remoteDoc = await readClientTenantSettingDoc(
      resolvedTenantId,
      SOCIAL_MEDIA_SETTINGS_DOC_ID
    );
    if (remoteDoc) {
      return {
        enabledPlatforms: sanitizeEnabledSocialMediaIds(remoteDoc.enabledPlatforms),
        updatedBy: remoteDoc.updatedBy || null,
        updatedAt: remoteDoc.updatedAt || undefined,
      };
    }
  }

  return { enabledPlatforms: [] };
}

export async function saveTenantSocialMediaSettings(
  enabledPlatforms: SocialMediaPlatformId[],
  tenantId?: string
): Promise<TenantSocialMediaConfigState> {
  const resolvedTenantId = (tenantId || getActiveCrmTenantId() || "").trim();
  const cleanIds = sanitizeEnabledSocialMediaIds(enabledPlatforms);
  const headers = await getApiAuthHeaders({
    "Content-Type": "application/json",
    ...(resolvedTenantId ? { "x-tenant-id": resolvedTenantId } : {}),
  });

  let savedState: TenantSocialMediaConfigState | null = null;
  let serverErrorMessage = "";

  try {
    const res = await fetch("/api/tenant/settings/social-media", {
      method: "PUT",
      headers,
      body: JSON.stringify({ enabledPlatforms: cleanIds }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json?.data) {
      savedState = {
        enabledPlatforms: sanitizeEnabledSocialMediaIds(json.data.enabledPlatforms),
        updatedBy: json.data.updatedBy || null,
        updatedAt: json.data.updatedAt || new Date().toISOString(),
      };
    } else {
      serverErrorMessage = json?.error?.message || `HTTP ${res.status}`;
    }
  } catch (err: any) {
    serverErrorMessage = err?.message || "Eroare de rețea";
  }

  // Fallback to direct authenticated Firestore write when backend operates under user-scoped Starter Tier token
  if (!savedState && resolvedTenantId) {
    const payload = {
      id: SOCIAL_MEDIA_SETTINGS_DOC_ID,
      tenantId: resolvedTenantId,
      enabledPlatforms: cleanIds,
      updatedBy: auth.currentUser?.email || auth.currentUser?.uid || null,
      updatedAt: new Date().toISOString(),
    };
    await setDoc(
      doc(db, "tenants", resolvedTenantId, "settings", SOCIAL_MEDIA_SETTINGS_DOC_ID),
      payload,
      { merge: true }
    );
    savedState = {
      enabledPlatforms: cleanIds,
      updatedBy: payload.updatedBy,
      updatedAt: payload.updatedAt,
    };
  }

  if (!savedState) {
    throw new Error(serverErrorMessage || "Nu s-au putut salva setările Social media.");
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("brokr:social-media-updated", {
        detail: { enabledPlatforms: savedState.enabledPlatforms },
      })
    );
  }

  return savedState;
}

export async function fetchEnabledPublishingPortalIds(tenantId?: string): Promise<string[]> {
  const resolvedTenantId = (tenantId || getActiveCrmTenantId() || "").trim();
  const headers = await getApiAuthHeaders(
    resolvedTenantId ? { "x-tenant-id": resolvedTenantId } : {}
  );

  try {
    const res = await fetch("/api/portals/providers", {
      method: "GET",
      headers,
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json?.data) {
      const enabledProviders = Array.isArray(json.data.enabledProviders)
        ? (json.data.enabledProviders as string[])
        : [];
      const nonMock = enabledProviders.filter((id) => id && id !== "mock_portal");
      if (nonMock.length > 0) return nonMock;
    }
  } catch {
    // Fallback below
  }

  if (resolvedTenantId) {
    const remoteDoc = await readClientTenantSettingDoc(resolvedTenantId, PORTAL_SETTINGS_DOC_ID);
    if (remoteDoc && Array.isArray(remoteDoc.enabledProviders)) {
      return remoteDoc.enabledProviders
        .map((id: unknown) => String(id || "").trim())
        .filter((id: string) => Boolean(id) && id !== "mock_portal");
    }
  }

  return [];
}

export async function fetchCallCenterAvailableSources(
  tenantId?: string
): Promise<CallCenterAvailableSources> {
  const [enabledPortalIds, socialConfig] = await Promise.all([
    fetchEnabledPublishingPortalIds(tenantId),
    fetchTenantSocialMediaSettings(tenantId),
  ]);

  const enabledSocialSet = new Set(socialConfig.enabledPlatforms);
  return {
    portals: resolveEnabledPortalSourceOptions(enabledPortalIds),
    socialMedia: SOCIAL_MEDIA_PLATFORMS.filter((p) => enabledSocialSet.has(p.id)),
    otherSources: OTHER_SOURCE_OPTIONS,
  };
}
