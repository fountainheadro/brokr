import { TenantError } from "../errors/app_error";
import { ResolvedTenantDomain, TenantRecord, DEFAULT_DEV_TENANT } from "./typ_tenant-context";
export { DEFAULT_DEV_TENANT };
import { envConfig } from "../env/env_config";
import { PersistentStoreService } from "../database/svc_persistent-store";
import { GcpAuthService } from "../gcp/svc_gcp-auth";
import { PlatformAdminService } from "../platform/svc_platform-admin";
import { normalizeAndValidateSubdomain } from "../onboarding/typ_agency-signup";

export interface TenantSubdomainClaim {
  id: string;
  subdomain: string;
  tenantId: string;
  agencyName: string;
  status: TenantRecord["status"];
  primaryColor?: string;
  accentColor?: string;
  logoUrl?: string;
  updatedAt: string;
}

const COL_TENANT_SUBDOMAINS = "tenant_subdomains";
const SUBDOMAIN_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;

/**
 * Returns true when the incoming hostname is a shared platform or hosting origin
 * (e.g. app.highline.ro, highline.ro, *.web.app, *.run.app, localhost) where path-based
 * workspace routing (`/a/:subdomain`) is supported without requiring wildcard TLS DNS.
 */
export function isSharedPlatformHost(rawHost?: string | null): boolean {
  const host = TenantResolutionService.normalizeHost(rawHost || "");
  if (!host) return true;
  if (isEphemeralOrLocalHost(host)) return true;
  const rootDomain = getPlatformRootDomain();
  if (rootDomain) {
    if (
      host === rootDomain ||
      host === `www.${rootDomain}` ||
      host === `app.${rootDomain}`
    ) {
      return true;
    }
  }
  return false;
}

let runtimePlatformRootDomain: string | null | undefined = undefined;
let runtimeAdminSubdomain: string | null = null;

export function setPlatformRootDomain(domain: string | null): void {
  runtimePlatformRootDomain = domain;
}

export function setPlatformAdminSubdomain(subdomain: string): void {
  runtimeAdminSubdomain = subdomain;
}

export const DEFAULT_PLATFORM_ROOT_DOMAIN = "highline.ro";

const MULTI_PART_PUBLIC_SUFFIXES = new Set([
  "co.uk",
  "org.uk",
  "ac.uk",
  "gov.uk",
  "com.ro",
  "org.ro",
  "tm.ro",
  "nt.ro",
  "nom.ro",
  "info.ro",
  "rec.ro",
  "arts.ro",
  "firm.ro",
  "store.ro",
  "www.ro",
  "com.au",
  "net.au",
  "org.au",
  "co.nz",
  "co.za",
  "com.br",
  "com.mx",
  "co.jp",
  "co.kr",
  "co.in",
  "com.tr",
  "com.ua",
  "com.pl",
  "co.il",
]);

function isEphemeralOrLocalHost(host: string): boolean {
  if (!host) return true;
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".run.app") ||
    host.endsWith(".web.app") ||
    host.endsWith(".firebaseapp.com") ||
    host.endsWith(".vercel.app") ||
    host.endsWith(".netlify.app")
  ) {
    return true;
  }
  // IPv4 or IPv6 literal
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
    return true;
  }
  return false;
}

/**
 * Automatically extracts the registrable root (apex) domain from any real hostname.
 * Examples:
 * - "app.highline.ro" -> "highline.ro"
 * - "zenith.highline.ro" -> "highline.ro"
 * - "www.highline.ro" -> "highline.ro"
 * - "highline.ro" -> "highline.ro"
 * - "localhost:3000" / "*.run.app" -> null
 */
export function extractRootDomainFromHost(rawHost?: string | null): string | null {
  if (!rawHost) return null;
  const host = String(rawHost)
    .trim()
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .split(":")[0]
    .replace(/\.$/, "")
    .toLowerCase();

  if (!host || isEphemeralOrLocalHost(host)) return null;

  const parts = host.split(".").filter(Boolean);
  if (parts.length < 2) return null;
  if (parts.length === 2) return host;

  const lastTwo = parts.slice(-2).join(".");
  if (MULTI_PART_PUBLIC_SUFFIXES.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join(".");
  }
  return lastTwo;
}

export function getPlatformRootDomain(): string | null {
  if (runtimePlatformRootDomain !== undefined) return runtimePlatformRootDomain;
  const configured =
    envConfig.platformRootDomain?.trim() ||
    (typeof process !== "undefined" ? process.env?.PLATFORM_ROOT_DOMAIN?.trim() : undefined);
  return configured || DEFAULT_PLATFORM_ROOT_DOMAIN;
}

/**
 * Resolves the effective CRM main (root) domain for link generation & routing.
 * Prefers explicit platform configuration, then automatically detects the apex domain
 * from the active request host (ignoring third-party agency custom domains and dev hosts),
 * falling back to DEFAULT_PLATFORM_ROOT_DOMAIN ("highline.ro").
 */
export function resolveEffectiveRootDomain(rawHost?: string | null): string {
  if (runtimePlatformRootDomain && runtimePlatformRootDomain.trim()) {
    return runtimePlatformRootDomain.trim().toLowerCase();
  }

  const envExplicit =
    typeof process !== "undefined" ? process.env?.PLATFORM_ROOT_DOMAIN?.trim().toLowerCase() : "";

  const normalizedHost = rawHost ? TenantResolutionService.normalizeHost(rawHost) : "";
  if (normalizedHost && !isEphemeralOrLocalHost(normalizedHost)) {
    const customTenantId = CUSTOM_DOMAINS.get(normalizedHost);
    const extracted = extractRootDomainFromHost(normalizedHost);
    // If host is a third-party agency custom domain (not matching envExplicit/default), keep platform root domain
    if (customTenantId && extracted) {
      const baseline = envExplicit || DEFAULT_PLATFORM_ROOT_DOMAIN;
      if (extracted === baseline) {
        return extracted;
      }
      if (!envExplicit) {
        return baseline;
      }
    } else if (extracted) {
      return envExplicit && extracted !== envExplicit ? envExplicit : extracted;
    }
  }

  return envExplicit || getPlatformRootDomain() || DEFAULT_PLATFORM_ROOT_DOMAIN;
}

export function getPlatformAdminSubdomain(): string {
  if (runtimeAdminSubdomain) return runtimeAdminSubdomain;
  return (
    envConfig.platformAdminSubdomain ||
    (typeof process !== "undefined" ? process.env?.PLATFORM_ADMIN_SUBDOMAIN : undefined) ||
    "admin"
  );
}

const KNOWN_TENANTS = new Map<string, TenantRecord>([
  [DEFAULT_DEV_TENANT.id, DEFAULT_DEV_TENANT],
  [
    "ten_agency_a",
    {
      id: "ten_agency_a",
      subdomain: "agency-a",
      name: "Agency Alpha",
      status: "active",
      planId: "plan_professional",
      branding: { agencyName: "Agency Alpha", primaryColor: "#1e3a8a", accentColor: "#3b82f6" },
      enabledModules: ["mod_leads", "mod_properties"],
      createdAt: "2026-02-01T00:00:00.000Z",
      updatedAt: "2026-02-01T00:00:00.000Z",
    },
  ],
  [
    "ten_agency_b",
    {
      id: "ten_agency_b",
      subdomain: "agency-b",
      name: "Agency Beta",
      status: "active",
      planId: "plan_starter",
      branding: { agencyName: "Agency Beta", primaryColor: "#065f46", accentColor: "#10b981" },
      enabledModules: ["mod_leads"],
      createdAt: "2026-02-01T00:00:00.000Z",
      updatedAt: "2026-02-01T00:00:00.000Z",
    },
  ],
  [
    "ten_suspended_agency",
    {
      id: "ten_suspended_agency",
      subdomain: "suspended-agency",
      name: "Suspended Agency SRL",
      status: "suspended",
      planId: "plan_starter",
      branding: { agencyName: "Suspended Agency", primaryColor: "#4b5563" },
      enabledModules: [],
      createdAt: "2026-01-15T00:00:00.000Z",
      updatedAt: "2026-03-01T00:00:00.000Z",
    },
  ],
  [
    "ten_agency_zenith",
    {
      id: "ten_agency_zenith",
      subdomain: "zenith",
      name: "Zenith Luxury Estates",
      status: "active",
      planId: "plan_scale",
      branding: { agencyName: "Zenith Luxury Estates", primaryColor: "#7c2d12", accentColor: "#f59e0b" },
      enabledModules: ["mod_leads", "mod_requests", "mod_properties", "mod_matching", "mod_ai_extraction", "mod_documents"],
      createdAt: "2026-02-10T00:00:00.000Z",
      updatedAt: "2026-02-10T00:00:00.000Z",
    },
  ],
  [
    "ten_agency_nordic",
    {
      id: "ten_agency_nordic",
      subdomain: "nordic",
      name: "Nordic Real Estate Hub",
      status: "trial",
      planId: "plan_professional",
      branding: { agencyName: "Nordic Real Estate", primaryColor: "#0f766e", accentColor: "#14b8a6" },
      enabledModules: ["mod_leads", "mod_properties", "mod_calendar"],
      createdAt: "2026-02-18T00:00:00.000Z",
      updatedAt: "2026-02-18T00:00:00.000Z",
    },
  ],
]);

const CUSTOM_DOMAINS = new Map<string, string>([
  ["app.highline.ro", DEFAULT_DEV_TENANT.id],
  ["crm.brokr.ro", DEFAULT_DEV_TENANT.id],
  ["brokr-42038.web.app", DEFAULT_DEV_TENANT.id],
  ["brokr-42038.firebaseapp.com", DEFAULT_DEV_TENANT.id],
  ["crm.agency-alpha.ro", "ten_agency_a"],
  ["crm.agency-beta.ro", "ten_agency_b"],
  ["crm.suspended-agency.ro", "ten_suspended_agency"],
  ["crm.zenith-estates.ro", "ten_agency_zenith"],
  ["crm.nordic-hub.ro", "ten_agency_nordic"],
]);

export class TenantResolutionService {
  public static normalizeHost(host: string): string {
    if (!host) return "";
    return host.split(":")[0].replace(/\.$/, "").trim().toLowerCase();
  }

  public static resolveDomain(
    rawHost: string,
    devSimulationOverride?: string | null,
    isProductionEnv = process.env.NODE_ENV === "production"
  ): ResolvedTenantDomain {
    const host = this.normalizeHost(rawHost);

    const isDevHost =
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.endsWith(".run.app") ||
      host.endsWith(".web.app") ||
      host.endsWith(".firebaseapp.com") ||
      host.endsWith(".local");

    if (isDevHost && !isProductionEnv) {
      if (devSimulationOverride) {
        const simHost = this.normalizeHost(devSimulationOverride);
        return {
          ...this.resolveProductionDomain(simHost),
          isDevSimulation: true,
        };
      }

      return {
        type: "agency_crm",
        tenantId: DEFAULT_DEV_TENANT.id,
        subdomain: DEFAULT_DEV_TENANT.subdomain,
        isCustomDomain: false,
        isDevSimulation: true,
      };
    }

    return this.resolveProductionDomain(host);
  }

  private static resolveProductionDomain(host: string): ResolvedTenantDomain {
    const rootDomain = getPlatformRootDomain();
    const adminSubdomain = getPlatformAdminSubdomain();

    if (rootDomain && (host === rootDomain || host === `www.${rootDomain}`)) {
      return {
        type: "public",
        subdomain: null,
        isCustomDomain: false,
      };
    }

    if (rootDomain && host === `${adminSubdomain}.${rootDomain}`) {
      return {
        type: "platform_admin",
        subdomain: adminSubdomain,
        isCustomDomain: false,
      };
    }

    if (rootDomain && host.endsWith(`.${rootDomain}`)) {
      const subdomain = host.replace(`.${rootDomain}`, "");
      const tenant = this.findTenantBySubdomain(subdomain);
      if (tenant) {
        return {
          type: "agency_crm",
          tenantId: tenant.id,
          subdomain,
          isCustomDomain: false,
        };
      }

      const customUnderRootTenantId = CUSTOM_DOMAINS.get(host);
      if (customUnderRootTenantId) {
        const customTenant = KNOWN_TENANTS.get(customUnderRootTenantId);
        if (customTenant) {
          return {
            type: "agency_crm",
            tenantId: customTenant.id,
            subdomain: customTenant.subdomain,
            customDomain: host,
            isCustomDomain: true,
          };
        }
      }

      throw new TenantError(`Domeniul de agenție "${host}" nu a fost găsit.`, "TENANT_NOT_FOUND");
    }

    const customTenantId = CUSTOM_DOMAINS.get(host);
    if (customTenantId) {
      const tenant = KNOWN_TENANTS.get(customTenantId);
      if (!tenant) {
        throw new TenantError(`Domeniul personalizat "${host}" nu este asociat unei agenții active.`, "TENANT_NOT_FOUND");
      }
      return {
        type: "agency_crm",
        tenantId: tenant.id,
        subdomain: tenant.subdomain,
        customDomain: host,
        isCustomDomain: true,
      };
    }

    const directTenant = this.findTenantBySubdomain(host);
    if (directTenant) {
      return {
        type: "agency_crm",
        tenantId: directTenant.id,
        subdomain: directTenant.subdomain,
        isCustomDomain: false,
      };
    }

    throw new TenantError(
      `Domeniul "${host}" nu este recunoscut sau configurat în platformă.`,
      "TENANT_NOT_FOUND"
    );
  }

  public static getTenantById(tenantId: string): TenantRecord | null {
    return KNOWN_TENANTS.get(tenantId) || null;
  }

  public static findTenantBySubdomain(subdomain: string): TenantRecord | null {
    const clean = subdomain.trim().toLowerCase();
    for (const tenant of KNOWN_TENANTS.values()) {
      if (tenant.subdomain.toLowerCase() === clean) {
        return tenant;
      }
    }
    if (clean === "brokr" || clean === "app") {
      return KNOWN_TENANTS.get(DEFAULT_DEV_TENANT.id) || null;
    }
    return null;
  }

  public static findTenantByCustomDomain(customDomain: string): TenantRecord | null {
    const clean = this.normalizeHost(customDomain);
    if (!clean) return null;
    for (const tenant of KNOWN_TENANTS.values()) {
      if (tenant.customDomain && this.normalizeHost(tenant.customDomain) === clean) {
        return tenant;
      }
    }
    const mappedId = CUSTOM_DOMAINS.get(clean);
    if (mappedId) {
      return KNOWN_TENANTS.get(mappedId) || null;
    }
    return null;
  }

  private static syncCustomDomainMapping(tenant: TenantRecord, previousCustomDomain?: string): void {
    const prevHost = previousCustomDomain ? this.normalizeHost(previousCustomDomain) : "";
    const nextHost = tenant.customDomain ? this.normalizeHost(tenant.customDomain) : "";
    const isRoutable =
      Boolean(nextHost) &&
      (!tenant.customDomainStatus || tenant.customDomainStatus === "verified");

    if (prevHost && (prevHost !== nextHost || !isRoutable)) {
      if (CUSTOM_DOMAINS.get(prevHost) === tenant.id) {
        CUSTOM_DOMAINS.delete(prevHost);
      }
    }

    if (nextHost && isRoutable) {
      CUSTOM_DOMAINS.set(nextHost, tenant.id);
    } else if (nextHost && CUSTOM_DOMAINS.get(nextHost) === tenant.id) {
      CUSTOM_DOMAINS.delete(nextHost);
    }
  }

  public static registerTenant(tenant: TenantRecord, customDomain?: string): void {
    const prev = KNOWN_TENANTS.get(tenant.id);
    const statusChangedToRestricted =
      prev &&
      prev.status !== tenant.status &&
      (tenant.status === "suspended" || tenant.status === "cancelled" || prev.status === "suspended" || prev.status === "cancelled");
    const nextAuthVersion =
      typeof tenant.authVersion === "number" && (!prev || tenant.authVersion > (prev.authVersion ?? 1))
        ? tenant.authVersion
        : statusChangedToRestricted
          ? (prev.authVersion ?? 1) + 1
          : (tenant.authVersion ?? prev?.authVersion ?? 1);

    const resolvedCustomDomain =
      customDomain !== undefined
        ? customDomain
          ? this.normalizeHost(customDomain)
          : undefined
        : tenant.customDomain
          ? this.normalizeHost(tenant.customDomain)
          : undefined;

    const record: TenantRecord = {
      ...tenant,
      authVersion: nextAuthVersion,
      customDomain: resolvedCustomDomain,
    };
    if (!record.customDomain) {
      delete record.customDomain;
    }
    KNOWN_TENANTS.set(record.id, record);
    this.syncCustomDomainMapping(record, prev?.customDomain);
  }

  public static async bumpTenantAuthVersion(tenantId: string): Promise<number> {
    const existing = KNOWN_TENANTS.get(tenantId);
    if (!existing) return 1;
    const nextVersion = (existing.authVersion ?? 1) + 1;
    const updated: TenantRecord = {
      ...existing,
      authVersion: nextVersion,
      updatedAt: new Date().toISOString(),
    };
    await this.saveTenantAsync(updated, updated.customDomain);
    return nextVersion;
  }

  private static lastHydratedAt = 0;
  private static lastHydrateFailureAt = 0;
  private static singleTenantHydratedAt = new Map<string, number>();
  private static ensuredTenants = new Set<string>();
  private static ensuredTenantsAttemptedAt = new Map<string, number>();

  private static canListAllTenantsInCurrentContext(): boolean {
    if (GcpAuthService.isAnyServerAuthConfigured()) {
      return true;
    }
    const reqAuth = PersistentStoreService.getRequestAuth();
    if (!reqAuth || reqAuth.emailVerified === false) {
      return false;
    }
    return PlatformAdminService.isPlatformAdmin(reqAuth.uid, reqAuth.email);
  }

  public static resetHydrationCache(): void {
    this.lastHydratedAt = 0;
    this.lastHydrateFailureAt = 0;
    this.singleTenantHydratedAt.clear();
    this.ensuredTenants.clear();
    this.ensuredTenantsAttemptedAt.clear();
  }

  /**
   * O(1) single-tenant hydration (`/tenants/{tenantId}`) for agency-scoped requests.
   * Avoids scanning the global `/tenants` collection (which requires Platform Admin privileges).
   */
  public static async hydrateSingleTenantFromFirestore(
    tenantId: string,
    ttlMs = 300_000
  ): Promise<TenantRecord | null> {
    if (!tenantId) return null;
    if (!PersistentStoreService.isRemoteFirestoreConfigured()) {
      return this.getTenantById(tenantId);
    }

    const lastAt = this.singleTenantHydratedAt.get(tenantId) || 0;
    if (Date.now() - lastAt < ttlMs) {
      return this.getTenantById(tenantId);
    }

    return PersistentStoreService.withKeyMutex(`hydrate::tenant::${tenantId}`, async () => {
      const refreshedAt = this.singleTenantHydratedAt.get(tenantId) || 0;
      if (Date.now() - refreshedAt < ttlMs) {
        return this.getTenantById(tenantId);
      }
      try {
        const remoteTenant = await PersistentStoreService.remoteGetAtPath<TenantRecord>(
          `tenants/${tenantId}`,
          { silentOnStatuses: [403, 429] }
        );
        if (remoteTenant && remoteTenant.id) {
          const prev = KNOWN_TENANTS.get(remoteTenant.id);
          const merged: TenantRecord = {
            ...remoteTenant,
            authVersion: remoteTenant.authVersion ?? 1,
          };
          KNOWN_TENANTS.set(remoteTenant.id, merged);
          this.syncCustomDomainMapping(merged, prev?.customDomain);
          this.ensuredTenants.add(remoteTenant.id);
        }
      } catch {
        // Non-member or unbootstrapped tenant; fall back to known tenant map with cooldown
      } finally {
        this.singleTenantHydratedAt.set(tenantId, Date.now());
      }
      return this.getTenantById(tenantId);
    });
  }

  /**
   * Hydrates persisted agency tenant records from Firestore `/tenants` into the in-memory
   * lookup maps so Super Admin agency creations/updates survive restarts permanently.
   * Strictly gated to Platform Admin or Server ADC contexts to prevent 403 log storms.
   */
  public static async hydrateFromFirestore(ttlMs = 300_000): Promise<TenantRecord[]> {
    if (!PersistentStoreService.isRemoteFirestoreConfigured()) {
      return this.getAllTenants();
    }
    if (!this.canListAllTenantsInCurrentContext()) {
      return this.getAllTenants();
    }
    const now = Date.now();
    if (now - this.lastHydratedAt < ttlMs || now - this.lastHydrateFailureAt < ttlMs) {
      return this.getAllTenants();
    }

    return PersistentStoreService.withKeyMutex("hydrate::tenants", async () => {
      const checkNow = Date.now();
      if (checkNow - this.lastHydratedAt < ttlMs || checkNow - this.lastHydrateFailureAt < ttlMs) {
        return this.getAllTenants();
      }
      try {
        const remoteTenants = await PersistentStoreService.remoteListAtPath<TenantRecord>(
          "tenants",
          300,
          20,
          { silentOnStatuses: [403, 429] }
        );
        for (const t of remoteTenants) {
          if (t && t.id) {
            const prev = KNOWN_TENANTS.get(t.id);
            const merged: TenantRecord = {
              ...t,
              authVersion: t.authVersion ?? 1,
            };
            KNOWN_TENANTS.set(t.id, merged);
            this.syncCustomDomainMapping(merged, prev?.customDomain);
            this.ensuredTenants.add(t.id);
            this.singleTenantHydratedAt.set(t.id, Date.now());
          }
        }
        this.lastHydratedAt = Date.now();
      } catch {
        // Apply cooldown so transient 403/network issues do not trigger repeated request storms
        this.lastHydrateFailureAt = Date.now();
      }
      return this.getAllTenants();
    });
  }

  /**
   * Persists a tenant record permanently in Firestore `/tenants/{tenant.id}` and updates caches.
   */
  public static async saveTenantAsync(
    tenant: TenantRecord,
    customDomain?: string
  ): Promise<TenantRecord> {
    const prev = KNOWN_TENANTS.get(tenant.id);
    const statusChangedToRestricted =
      prev &&
      prev.status !== tenant.status &&
      (tenant.status === "suspended" || tenant.status === "cancelled" || prev.status === "suspended" || prev.status === "cancelled");
    const nextAuthVersion =
      typeof tenant.authVersion === "number" && (!prev || tenant.authVersion > (prev.authVersion ?? 1))
        ? tenant.authVersion
        : statusChangedToRestricted
          ? (prev.authVersion ?? 1) + 1
          : (tenant.authVersion ?? prev?.authVersion ?? 1);

    const resolvedCustomDomain =
      customDomain !== undefined
        ? customDomain
          ? this.normalizeHost(customDomain)
          : undefined
        : tenant.customDomain
          ? this.normalizeHost(tenant.customDomain)
          : undefined;

    const normalized: TenantRecord = {
      ...tenant,
      authVersion: nextAuthVersion,
      updatedAt: tenant.updatedAt || new Date().toISOString(),
    };
    if (resolvedCustomDomain) {
      normalized.customDomain = resolvedCustomDomain;
    } else {
      delete normalized.customDomain;
    }
    this.registerTenant(normalized, resolvedCustomDomain ?? "");
    if (process.env.NODE_ENV !== "test" || PersistentStoreService.isRemoteFirestoreConfigured()) {
      await PersistentStoreService.remoteSetAtPath(`tenants/${normalized.id}`, normalized);
      this.ensuredTenants.add(normalized.id);
      this.singleTenantHydratedAt.set(normalized.id, Date.now());
      await this.syncSubdomainClaimAsync(normalized, prev?.subdomain).catch(() => {});
    }
    return normalized;
  }

  /**
   * Persists agency branding & general settings (`name`, `branding`) to `/tenants/{tenantId}`
   * while strictly preserving immutable/privileged fields (`id`, `status`, `planId`, `authVersion`)
   * so `firestore.rules` `isTenantAdmin(tenantId)` allows agency owners/admins to save safely.
   */
  public static async updateTenantSettingsAsync(
    tenantId: string,
    updates: {
      name?: string;
      branding?: Partial<TenantRecord["branding"]>;
      agencyDisabledModules?: string[];
      agencyModuleConfigs?: TenantRecord["agencyModuleConfigs"];
    }
  ): Promise<TenantRecord> {
    let base: TenantRecord | null = null;
    if (PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        base = await PersistentStoreService.remoteGetAtPath<TenantRecord>(`tenants/${tenantId}`, {
          silentOnStatuses: [403, 429],
        });
      } catch {
        base = null;
      }
    }
    if (!base) {
      base = KNOWN_TENANTS.get(tenantId) || null;
    }
    if (!base) {
      throw new TenantError(`Agenția "${tenantId}" nu a fost găsită.`, "TENANT_NOT_FOUND");
    }

    const nextName =
      typeof updates.name === "string" && updates.name.trim()
        ? updates.name.trim().slice(0, 120)
        : base.name;

    const nextBranding: TenantRecord["branding"] = {
      ...base.branding,
      ...(updates.branding || {}),
      agencyName:
        typeof updates.branding?.agencyName === "string" && updates.branding.agencyName.trim()
          ? updates.branding.agencyName.trim().slice(0, 120)
          : nextName,
    };
    if (updates.branding && "logoUrl" in updates.branding && !updates.branding.logoUrl) {
      delete nextBranding.logoUrl;
    }
    if (
      updates.branding &&
      "watermarkLogoUrl" in updates.branding &&
      !updates.branding.watermarkLogoUrl
    ) {
      delete nextBranding.watermarkLogoUrl;
    }

    const nextAgencyDisabledModules =
      updates.agencyDisabledModules !== undefined
        ? Array.from(
            new Set(
              updates.agencyDisabledModules
                .map((m) => String(m || "").trim())
                .filter(Boolean)
            )
          )
        : base.agencyDisabledModules;

    const nextAgencyModuleConfigs =
      updates.agencyModuleConfigs !== undefined
        ? updates.agencyModuleConfigs
        : base.agencyModuleConfigs;

    const updated: TenantRecord = {
      ...base,
      name: nextName,
      branding: nextBranding,
      ...(nextAgencyDisabledModules !== undefined
        ? { agencyDisabledModules: nextAgencyDisabledModules }
        : {}),
      ...(nextAgencyModuleConfigs !== undefined
        ? { agencyModuleConfigs: nextAgencyModuleConfigs }
        : {}),
      updatedAt: new Date().toISOString(),
    };

    if (process.env.NODE_ENV !== "test" || PersistentStoreService.isRemoteFirestoreConfigured()) {
      await PersistentStoreService.remoteSetAtPath(`tenants/${tenantId}`, updated);
      this.ensuredTenants.add(tenantId);
      this.singleTenantHydratedAt.set(tenantId, Date.now());
      await this.syncSubdomainClaimAsync(updated, base.subdomain).catch(() => {});
    }

    const prev = KNOWN_TENANTS.get(tenantId);
    KNOWN_TENANTS.set(tenantId, updated);
    this.syncCustomDomainMapping(updated, prev?.customDomain);
    return updated;
  }

  /**
   * Builds a strictly non-PII public claim document for `/tenant_subdomains/{subdomain}`.
   */
  private static buildSubdomainClaim(tenant: TenantRecord): TenantSubdomainClaim | null {
    const slug = String(tenant.subdomain || "").trim().toLowerCase();
    if (!SUBDOMAIN_SLUG_REGEX.test(slug)) return null;
    const claim: TenantSubdomainClaim = {
      id: slug,
      subdomain: slug,
      tenantId: tenant.id,
      agencyName: String(tenant.branding?.agencyName || tenant.name || "Agenție Imobiliară")
        .trim()
        .slice(0, 160),
      status: tenant.status || "active",
      updatedAt: tenant.updatedAt || new Date().toISOString(),
    };
    if (typeof tenant.branding?.primaryColor === "string" && tenant.branding.primaryColor.trim()) {
      claim.primaryColor = tenant.branding.primaryColor.trim().slice(0, 32);
    }
    if (typeof tenant.branding?.accentColor === "string" && tenant.branding.accentColor.trim()) {
      claim.accentColor = tenant.branding.accentColor.trim().slice(0, 32);
    }
    if (typeof tenant.branding?.logoUrl === "string" && tenant.branding.logoUrl.trim()) {
      claim.logoUrl = tenant.branding.logoUrl.trim().slice(0, 2048);
    }
    return claim;
  }

  /**
   * O(1) Firestore lookup of a subdomain claim in `/tenant_subdomains/{subdomain}`.
   * Works even unauthenticated (public non-PII routing document) for cold-start resolution.
   */
  public static async getSubdomainClaimAsync(subdomain: string): Promise<TenantSubdomainClaim | null> {
    const clean = String(subdomain || "").trim().toLowerCase();
    if (!SUBDOMAIN_SLUG_REGEX.test(clean)) return null;
    if (!PersistentStoreService.isRemoteFirestoreConfigured()) {
      return null;
    }
    try {
      const claim = await PersistentStoreService.remoteGetAtPath<TenantSubdomainClaim>(
        `${COL_TENANT_SUBDOMAINS}/${clean}`,
        { silentOnStatuses: [403, 404, 429], allowUnauthenticated: true }
      );
      if (claim && claim.tenantId && claim.subdomain) {
        return claim;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Synchronizes the unique `/tenant_subdomains/{subdomain}` index document for a tenant
   * and releases the previous subdomain claim if it belonged to this tenant.
   */
  public static async syncSubdomainClaimAsync(
    tenant: TenantRecord,
    previousSubdomain?: string
  ): Promise<void> {
    if (!PersistentStoreService.isRemoteFirestoreConfigured()) return;
    const claim = this.buildSubdomainClaim(tenant);
    if (!claim) return;

    await PersistentStoreService.remoteSetAtPath(`${COL_TENANT_SUBDOMAINS}/${claim.subdomain}`, claim);

    const prevClean = String(previousSubdomain || "").trim().toLowerCase();
    if (prevClean && prevClean !== claim.subdomain && SUBDOMAIN_SLUG_REGEX.test(prevClean)) {
      try {
        const prevClaim = await PersistentStoreService.remoteGetAtPath<TenantSubdomainClaim>(
          `${COL_TENANT_SUBDOMAINS}/${prevClean}`,
          { silentOnStatuses: [403, 404, 429] }
        );
        if (prevClaim && prevClaim.tenantId === tenant.id) {
          await PersistentStoreService.remoteDeleteAtPath(`${COL_TENANT_SUBDOMAINS}/${prevClean}`);
        }
      } catch {
        // Non-fatal cleanup error; new claim is already authoritative
      }
    }
  }

  /**
   * Resolves a tenant by subdomain using O(1) Firestore `/tenant_subdomains/{subdomain}`
   * first (surviving cold restarts & agency edits), then falling back to `KNOWN_TENANTS`
   * and (if privileged) full `/tenants` hydration.
   */
  public static async findTenantBySubdomainAsync(
    rawSubdomain: string
  ): Promise<{ tenant: TenantRecord | null; claim: TenantSubdomainClaim | null }> {
    const clean = String(rawSubdomain || "").trim().toLowerCase();
    if (!clean) return { tenant: null, claim: null };

    // 1. Authoritative O(1) Firestore claim lookup (works even unauthenticated on cold starts)
    const claim = await this.getSubdomainClaimAsync(clean);
    if (claim && claim.tenantId) {
      let tenant =
        (await this.hydrateSingleTenantFromFirestore(claim.tenantId).catch(() => null)) ||
        KNOWN_TENANTS.get(claim.tenantId) ||
        null;

      if (tenant) {
        if (tenant.subdomain.toLowerCase() !== claim.subdomain.toLowerCase()) {
          tenant = { ...tenant, subdomain: claim.subdomain };
          KNOWN_TENANTS.set(tenant.id, tenant);
        }
        return { tenant, claim };
      }

      // Cold-start public visitor for an agency created outside default seeds
      const synthesized: TenantRecord = {
        id: claim.tenantId,
        subdomain: claim.subdomain,
        name: claim.agencyName,
        status: claim.status,
        planId: "plan_professional",
        branding: {
          agencyName: claim.agencyName,
          primaryColor: claim.primaryColor,
          accentColor: claim.accentColor,
          logoUrl: claim.logoUrl,
        },
        enabledModules: DEFAULT_DEV_TENANT.enabledModules,
        createdAt: claim.updatedAt,
        updatedAt: claim.updatedAt,
      };
      return { tenant: synthesized, claim };
    }

    // 2. Check in-memory KNOWN_TENANTS (verifying the tenant has not moved to a different subdomain in Firestore)
    const localMatch = this.findTenantBySubdomain(clean);
    if (localMatch) {
      const refreshed =
        (await this.hydrateSingleTenantFromFirestore(localMatch.id).catch(() => null)) || localMatch;
      if (
        refreshed.subdomain.toLowerCase() === clean ||
        (refreshed.id === DEFAULT_DEV_TENANT.id && (clean === "brokr" || clean === "app"))
      ) {
        return { tenant: refreshed, claim: null };
      }
      // The tenant moved away from `clean` in Firestore — do not return stale local match
      return { tenant: null, claim: null };
    }

    // 3. Privileged full-list hydration fallback (for legacy tenants not yet in /tenant_subdomains)
    if (this.canListAllTenantsInCurrentContext()) {
      await this.hydrateFromFirestore().catch(() => {});
      const afterHydrate = this.findTenantBySubdomain(clean);
      if (afterHydrate) {
        return { tenant: afterHydrate, claim: null };
      }
    }

    return { tenant: null, claim: null };
  }

  /**
   * Checks format, reserved words, and cross-agency uniqueness for a candidate subdomain.
   * Checks `/tenant_subdomains/{slug}` (O(1) across all agencies), `KNOWN_TENANTS`,
   * `/tenants` (when privileged), and active `agency_signups`.
   */
  public static async checkSubdomainAvailabilityAsync(
    rawSubdomain: string,
    excludeTenantId?: string
  ): Promise<{
    available: boolean;
    normalized: string;
    reason?: string;
    conflictType?: "invalid" | "reserved" | "taken";
    ownerTenantId?: string;
  }> {
    const currentTenant = excludeTenantId
      ? (await this.hydrateSingleTenantFromFirestore(excludeTenantId).catch(() => null)) ||
        KNOWN_TENANTS.get(excludeTenantId) ||
        null
      : null;

    const rawTrimmed = String(rawSubdomain || "").trim().toLowerCase();
    // Allow keeping the agency's exact existing subdomain even if it is in the legacy reserved list (e.g. "agency")
    if (
      currentTenant &&
      rawTrimmed &&
      rawTrimmed === currentTenant.subdomain.trim().toLowerCase() &&
      SUBDOMAIN_SLUG_REGEX.test(rawTrimmed)
    ) {
      return {
        available: true,
        normalized: rawTrimmed,
      };
    }

    const validation = normalizeAndValidateSubdomain(rawSubdomain);
    if (!validation.valid) {
      const isReserved = Boolean(validation.reason && validation.reason.toLowerCase().includes("rezervat"));
      return {
        available: false,
        normalized: validation.normalized,
        reason: validation.reason,
        conflictType: isReserved ? "reserved" : "invalid",
      };
    }

    const slug = validation.normalized;

    // 1. Hydrate all tenants if privileged (Server ADC / Platform Admin)
    if (this.canListAllTenantsInCurrentContext()) {
      await this.hydrateFromFirestore().catch(() => {});
    }

    // 2. Check O(1) Firestore unique claim registry across ALL agencies
    const existingClaim = await this.getSubdomainClaimAsync(slug);
    if (existingClaim && existingClaim.tenantId !== excludeTenantId) {
      return {
        available: false,
        normalized: slug,
        reason: `Subdomeniul „${slug}” este deja folosit de o altă agenție.`,
        conflictType: "taken",
        ownerTenantId: existingClaim.tenantId,
      };
    }

    // 3. Check in-memory KNOWN_TENANTS (covering default/seeded and hydrated agencies)
    for (const t of KNOWN_TENANTS.values()) {
      if (t.id !== excludeTenantId && t.subdomain.trim().toLowerCase() === slug) {
        return {
          available: false,
          normalized: slug,
          reason: `Subdomeniul „${slug}” este deja folosit de o altă agenție.`,
          conflictType: "taken",
          ownerTenantId: t.id,
        };
      }
    }

    // 4. Check cached pending/approved agency signups
    const cachedSignups = Object.values(
      PersistentStoreService.getAll<{
        status?: string;
        requestedSubdomain?: string;
        provisionedSubdomain?: string;
        provisionedTenantId?: string;
      }>("agency_signups")
    );
    const conflictSignup = cachedSignups.find(
      (s) =>
        (s.status === "pending" || s.status === "approved") &&
        s.provisionedTenantId !== excludeTenantId &&
        (s.requestedSubdomain?.toLowerCase() === slug ||
          s.provisionedSubdomain?.toLowerCase() === slug)
    );
    if (conflictSignup) {
      return {
        available: false,
        normalized: slug,
        reason: `Subdomeniul „${slug}” este deja rezervat de o altă agenție.`,
        conflictType: "taken",
      };
    }

    return {
      available: true,
      normalized: slug,
    };
  }

  /**
   * Persists an agency's updated platform subdomain to `/tenant_subdomains/{newSubdomain}`
   * and `/tenants/{tenantId}`, releasing the old claim and strictly preserving immutable fields
   * so `firestore.rules` `isTenantAdmin(tenantId)` allows agency admins to save safely.
   */
  public static async updateTenantSubdomainAsync(
    tenantId: string,
    newSubdomain: string
  ): Promise<{ tenant: TenantRecord; previousSubdomain: string }> {
    let base: TenantRecord | null = null;
    if (PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        base = await PersistentStoreService.remoteGetAtPath<TenantRecord>(`tenants/${tenantId}`, {
          silentOnStatuses: [403, 429],
        });
      } catch {
        base = null;
      }
    }
    if (!base) {
      base = KNOWN_TENANTS.get(tenantId) || null;
    }
    if (!base) {
      throw new TenantError(`Agenția "${tenantId}" nu a fost găsită.`, "TENANT_NOT_FOUND");
    }

    const previousSubdomain = base.subdomain;
    const cleanNext = newSubdomain.trim().toLowerCase();
    const updated: TenantRecord = {
      ...base,
      subdomain: cleanNext,
      updatedAt: new Date().toISOString(),
    };

    if (process.env.NODE_ENV !== "test" || PersistentStoreService.isRemoteFirestoreConfigured()) {
      // Claim the new subdomain FIRST so Firestore rules enforce uniqueness before updating `/tenants/{tenantId}`
      await this.syncSubdomainClaimAsync(updated, previousSubdomain);
      await PersistentStoreService.remoteSetAtPath(`tenants/${tenantId}`, updated);
      this.ensuredTenants.add(tenantId);
      this.singleTenantHydratedAt.set(tenantId, Date.now());
    }

    const prev = KNOWN_TENANTS.get(tenantId);
    KNOWN_TENANTS.set(tenantId, updated);
    this.syncCustomDomainMapping(updated, prev?.customDomain);
    return { tenant: updated, previousSubdomain };
  }

  /**
   * Ensures `/tenants/{tenantId}` exists in Firestore so `isTenantActive(tenantId)` in
   * `firestore.rules` always evaluates cleanly for agency members and agents.
   */
  public static async ensureTenantExistsInFirestore(tenantId: string): Promise<void> {
    if (process.env.NODE_ENV === "test") return;
    if (!tenantId || this.ensuredTenants.has(tenantId)) return;
    if (!PersistentStoreService.isRemoteFirestoreConfigured()) return;

    const lastAttemptAt = this.ensuredTenantsAttemptedAt.get(tenantId) || 0;
    if (Date.now() - lastAttemptAt < 300_000) return;

    const localTenant = KNOWN_TENANTS.get(tenantId);
    if (!localTenant) return;

    this.ensuredTenantsAttemptedAt.set(tenantId, Date.now());
    try {
      const existing = await PersistentStoreService.remoteGetAtPath<TenantRecord>(
        `tenants/${tenantId}`,
        { silentOnStatuses: [403, 429] }
      );
      if (existing) {
        const prev = KNOWN_TENANTS.get(tenantId);
        KNOWN_TENANTS.set(tenantId, existing);
        this.syncCustomDomainMapping(existing, prev?.customDomain);
        this.ensuredTenants.add(tenantId);
        this.singleTenantHydratedAt.set(tenantId, Date.now());
        return;
      }
      if (!this.canListAllTenantsInCurrentContext()) {
        return;
      }
      await PersistentStoreService.remoteSetAtPath(`tenants/${tenantId}`, localTenant);
      this.ensuredTenants.add(tenantId);
      this.singleTenantHydratedAt.set(tenantId, Date.now());
    } catch {
      // Non-admin users or temporary quota cooldown; local KNOWN_TENANTS cache remains authoritative
    }
  }

  public static getAllTenants(): TenantRecord[] {
    return Array.from(KNOWN_TENANTS.values());
  }
}
