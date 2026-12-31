import React, { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../auth/ctx_auth";
import { TenantRecord, TenantMembershipRecord, TenantContext, UserRole, DEFAULT_DEV_TENANT } from "./typ_tenant-context";
import { DEFAULT_PLATFORM_ROOT_DOMAIN, extractRootDomainFromHost } from "./svc_tenant-resolution";
import { setShareDomainContext } from "../../utils/shareUtils";
import {
  setActiveCrmTenantContext,
  emitCrmCollectionUpdated,
} from "../crm/svc_crm-client";
import { clientDataHub } from "../crm/svc_client-data-hub";
import { isMemberEndDateExpired, splitMemberFullName } from "../../utils/userProfileSync";
import { normalizeUserRole } from "./svc_rbac";
import type { ModuleId } from "../subscription/typ_subscription";
import {
  normalizeEffectiveModules,
  applyAgencyModuleVisibility,
  hasModuleAccess,
  isValidModuleId,
} from "../subscription/cfg_modules";
import {
  DEFAULT_BRAND_PRIMARY,
  DEFAULT_BRAND_ACCENT,
  applyAgencyBrandTheme,
  hydrateCachedAgencyBrandTheme,
} from "./svc_brand-theme";
import {
  extractWorkspaceSubdomainFromLocation,
  getActiveWorkspaceSubdomain,
  installWorkspaceSubdomainFetchInterceptor,
  setActiveWorkspaceSubdomain,
} from "./svc_workspace-subdomain";

export interface ActivePreviewInfo {
  token: string;
  tenantId: string;
  tenantName: string;
  subdomain: string;
  simulatedRole: UserRole;
  effectivePermissions: string[];
  effectiveModules: string[];
  superAdminEmail: string;
  expiresAt: string;
}

export interface TenantSubscriptionSummary {
  status: string;
  planDisplayName: string;
  seatCount: number;
  isTrial: boolean;
  isInGracePeriod: boolean;
  daysRemainingInTrial?: number;
  daysRemainingInGrace?: number;
  currentPeriodEnd: string;
}

export interface TenantContextState {
  tenant: TenantRecord | null;
  membership: TenantMembershipRecord | null;
  tenantContext: TenantContext | null;
  subscriptionSummary: TenantSubscriptionSummary | null;
  isLoading: boolean;
  isAccessDenied: boolean;
  accessDeniedReason: string | null;
  isPlatformAdminHost: boolean;
  platformRootDomain: string;
  previewSession: ActivePreviewInfo | null;
  effectiveModules: ModuleId[];
  subscriptionModules: ModuleId[];
  agencyDisabledModules: ModuleId[];
  hasModule: (moduleId: ModuleId) => boolean;
  refreshTenant: (options?: { silent?: boolean }) => Promise<void>;
  startPreview: (tenantId: string, simulatedRole?: UserRole) => Promise<ActivePreviewInfo>;
  switchSimulatedRole: (newRole: UserRole) => Promise<void>;
  exitPreview: () => Promise<void>;
}

const TenantReactContext = createContext<TenantContextState | undefined>(undefined);

export function TenantProvider({ children }: { children: React.ReactNode }) {
  const { user, isLoading: isAuthLoading } = useAuth();
  const [tenant, setTenant] = useState<TenantRecord | null>(null);
  const [membership, setMembership] = useState<TenantMembershipRecord | null>(null);
  const [tenantContext, setTenantContext] = useState<TenantContext | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isAccessDenied, setIsAccessDenied] = useState<boolean>(false);
  const [accessDeniedReason, setAccessDeniedReason] = useState<string | null>(null);
  const [isPlatformAdminHost, setIsPlatformAdminHost] = useState<boolean>(() =>
    typeof window !== "undefined" && window.location.hostname.toLowerCase().startsWith("admin.")
  );
  const [platformRootDomain, setPlatformRootDomain] = useState<string>(() => {
    if (typeof window !== "undefined" && window.location?.hostname) {
      return extractRootDomainFromHost(window.location.hostname) || DEFAULT_PLATFORM_ROOT_DOMAIN;
    }
    return DEFAULT_PLATFORM_ROOT_DOMAIN;
  });
  const [previewSession, setPreviewSession] = useState<ActivePreviewInfo | null>(null);
  const [resolvedModules, setResolvedModules] = useState<ModuleId[] | null>(null);
  const [resolvedSubscriptionModules, setResolvedSubscriptionModules] = useState<ModuleId[] | null>(null);
  const [resolvedAgencyDisabledModules, setResolvedAgencyDisabledModules] = useState<ModuleId[]>([]);
  const [subscriptionSummary, setSubscriptionSummary] = useState<TenantSubscriptionSummary | null>(null);
  const latestProfileUpdatedMsRef = useRef<number>(0);

  const resolveTenant = useCallback(async (options?: { silent?: boolean }) => {
    installWorkspaceSubdomainFetchInterceptor();
    if (!options?.silent) {
      setIsLoading(true);
    }
    setIsAccessDenied(false);
    setAccessDeniedReason(null);

    const urlWorkspaceSubdomain = extractWorkspaceSubdomainFromLocation();
    if (urlWorkspaceSubdomain) {
      setActiveWorkspaceSubdomain(urlWorkspaceSubdomain);
    }
    const activeWorkspaceSubdomain = urlWorkspaceSubdomain || getActiveWorkspaceSubdomain();

    const storedPreviewToken = localStorage.getItem("brokr_preview_token");

    if (storedPreviewToken && user) {
      try {
        const authToken = await user.getIdToken();
        const previewStatusRes = await fetch("/api/platform/preview/status", {
          headers: {
            Authorization: `Bearer ${authToken}`,
            "x-preview-token": storedPreviewToken,
          },
        });

        if (previewStatusRes.ok) {
          const previewJson = await previewStatusRes.json();
          if (previewJson.success && previewJson.data?.isActive && previewJson.data.session) {
            const s = previewJson.data.session;
            const normalizedSimRole = normalizeUserRole(s.simulatedRole, "administrator");
            const previewInfo: ActivePreviewInfo = {
              token: s.token,
              tenantId: s.tenantId,
              tenantName: s.tenantName,
              subdomain: s.subdomain,
              simulatedRole: normalizedSimRole,
              effectivePermissions: s.effectivePermissions || ["*"],
              effectiveModules: s.effectiveModules || [],
              superAdminEmail: s.superAdminEmail,
              expiresAt: s.expiresAt,
            };

            setPreviewSession(previewInfo);
            if (typeof previewJson.data?.platformRootDomain === "string" && previewJson.data.platformRootDomain.trim()) {
              setPlatformRootDomain(previewJson.data.platformRootDomain.trim().toLowerCase());
            }

            const normalizedPreviewModules = normalizeEffectiveModules(s.effectiveModules, {
              exactOverride: true,
            });
            setResolvedSubscriptionModules(normalizedPreviewModules);
            setResolvedAgencyDisabledModules([]);
            setResolvedModules(normalizedPreviewModules);

            const simTenant: TenantRecord = {
              id: s.tenantId,
              subdomain: s.subdomain,
              name: s.tenantName,
              status: "active",
              planId: "plan_enterprise",
              branding: {
                agencyName: s.tenantName,
                logoUrl: s.branding?.logoUrl || undefined,
                watermarkLogoUrl: s.branding?.watermarkLogoUrl || undefined,
                primaryColor: s.branding?.primaryColor || DEFAULT_BRAND_PRIMARY,
                accentColor: s.branding?.accentColor || DEFAULT_BRAND_ACCENT,
                contactEmail: s.branding?.contactEmail || `contact@${s.subdomain}.ro`,
                contactPhone: s.branding?.contactPhone || undefined,
              },
              enabledModules: normalizedPreviewModules,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            setTenant(simTenant);

            setTenantContext((prev) => ({
              tenantId: s.tenantId,
              tenantStatus: "active",
              tenantName: s.tenantName,
              tenantDomain: s.subdomain,
              userId: user?.uid || "usr_superadmin_sim",
              userEmail: prev?.userEmail || user?.email || s.superAdminEmail || "superadmin@ourcrm.com",
              userName: prev?.userName,
              userFirstName: prev?.userFirstName,
              userLastName: prev?.userLastName,
              userPhone: prev?.userPhone,
              userStartDate: prev?.userStartDate,
              userEndDate: prev?.userEndDate,
              membershipId: `prev_mem_${s.tenantId}`,
              membershipStatus: "active",
              role: normalizedSimRole,
              permissions: s.effectivePermissions || ["*"],
            }));
            setIsLoading(false);
            return;
          }
        }
      } catch (err) {
        console.warn("[TenantProvider] Error restoring preview session:", err);
      }

      localStorage.removeItem("brokr_preview_token");
      setPreviewSession(null);
    }

    try {
      const resolveUrl = activeWorkspaceSubdomain
        ? `/api/tenant/resolve?subdomain=${encodeURIComponent(activeWorkspaceSubdomain)}`
        : "/api/tenant/resolve";
      let res = await fetch(resolveUrl, { cache: "no-store" });
      if (res.status === 404 && activeWorkspaceSubdomain && !urlWorkspaceSubdomain) {
        // Stale sessionStorage slug from a previous session — clear and resolve default origin
        setActiveWorkspaceSubdomain(null);
        res = await fetch("/api/tenant/resolve", { cache: "no-store" });
      }
      if (!res.ok) {
        if (res.status === 404) {
          const errJson = await res.json().catch(() => ({}));
          setTenant(null);
          setTenantContext(null);
          setIsAccessDenied(true);
          setAccessDeniedReason(
            errJson?.error?.message || "Domeniul accesat nu este asociat unei agenții valide."
          );
          setIsLoading(false);
          return;
        }
      }

      const json = await res.json();
      let resolvedPlatformAdmin = false;
      if (json.success && json.data) {
        const resolvedData = json.data;
        if (typeof resolvedData.platformRootDomain === "string" && resolvedData.platformRootDomain.trim()) {
          setPlatformRootDomain(resolvedData.platformRootDomain.trim().toLowerCase());
        }
        if (resolvedData.type === "platform_admin") {
          resolvedPlatformAdmin = true;
          setIsPlatformAdminHost(true);
          setTenant(null);
          setTenantContext(null);
          setResolvedModules(null);
          setResolvedSubscriptionModules(null);
          setResolvedAgencyDisabledModules([]);
        } else if (resolvedData.tenantId) {
          setIsPlatformAdminHost(false);
          const resolvedSubMods = normalizeEffectiveModules(
            resolvedData.subscriptionModules ||
              resolvedData.effectiveModules ||
              resolvedData.enabledModules ||
              DEFAULT_DEV_TENANT.enabledModules,
            { exactOverride: true }
          );
          const resolvedDisabled: ModuleId[] = Array.isArray(resolvedData.agencyDisabledModules)
            ? resolvedData.agencyDisabledModules.filter((m: unknown): m is ModuleId =>
                isValidModuleId(m)
              )
            : [];
          const resolvedMods = applyAgencyModuleVisibility(resolvedSubMods, resolvedDisabled);
          setResolvedSubscriptionModules(resolvedSubMods);
          setResolvedAgencyDisabledModules(resolvedDisabled);
          setResolvedModules(resolvedMods);
          const loadedTenant: TenantRecord = {
            id: resolvedData.tenantId,
            subdomain: resolvedData.subdomain || "default",
            name: resolvedData.name || "Agenție Imobiliară",
            status: resolvedData.status || "active",
            planId: "plan_enterprise",
            branding: resolvedData.branding || DEFAULT_DEV_TENANT.branding,
            enabledModules: resolvedMods,
            agencyDisabledModules: resolvedDisabled,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          setTenant(loadedTenant);

          if (loadedTenant.status === "suspended") {
            setIsAccessDenied(true);
            setAccessDeniedReason("Contul acestei agenții este suspendat. Vă rugăm să contactați administratorul.");
            setIsLoading(false);
            return;
          }
        } else {
          setIsPlatformAdminHost(false);
          setTenant(DEFAULT_DEV_TENANT);
          const devMods = normalizeEffectiveModules(DEFAULT_DEV_TENANT.enabledModules, {
            exactOverride: true,
          });
          setResolvedSubscriptionModules(devMods);
          setResolvedAgencyDisabledModules([]);
          setResolvedModules(devMods);
        }
      } else {
        setIsPlatformAdminHost(false);
        setTenant(DEFAULT_DEV_TENANT);
        const devMods = normalizeEffectiveModules(DEFAULT_DEV_TENANT.enabledModules, {
          exactOverride: true,
        });
        setResolvedSubscriptionModules(devMods);
        setResolvedAgencyDisabledModules([]);
        setResolvedModules(devMods);
      }

      if (user && !resolvedPlatformAdmin) {
        try {
          const token = await user.getIdToken();
          const meHeaders: Record<string, string> = {
            Authorization: `Bearer ${token}`,
          };
          const currentSlug = urlWorkspaceSubdomain || getActiveWorkspaceSubdomain();
          if (currentSlug) {
            meHeaders["X-Tenant-Subdomain"] = currentSlug;
          }
          const meRes = await fetch("/api/tenant/me", {
            headers: meHeaders,
            cache: "no-store",
          });

          if (!meRes.ok) {
            const errData = await meRes.json().catch(() => ({}));
            if (meRes.status === 403 || meRes.status === 401) {
              setIsAccessDenied(true);
              setAccessDeniedReason(
                errData?.error?.message || "Nu aveți permisiunea de a accesa această agenție."
              );
            }
          } else {
            const meJson = await meRes.json();
            if (meJson.success && meJson.data) {
              const {
                tenant: hydratedTenant,
                membership: hydratedMembership,
                effectiveModules: meEffectiveModules,
                subscriptionModules: meSubscriptionModules,
                agencyDisabledModules: meAgencyDisabledModules,
                subscriptionSummary: meSubscriptionSummary,
                ...verifiedContext
              } = meJson.data;
              if (meSubscriptionSummary && typeof meSubscriptionSummary === "object") {
                setSubscriptionSummary(meSubscriptionSummary as TenantSubscriptionSummary);
              }
              const normalizedRole = normalizeUserRole(verifiedContext.role);
              const incomingMem =
                hydratedMembership && typeof hydratedMembership === "object"
                  ? ({
                      ...(hydratedMembership as TenantMembershipRecord),
                      role: normalizeUserRole((hydratedMembership as TenantMembershipRecord).role, normalizedRole),
                    } as TenantMembershipRecord)
                  : null;
              const incomingUpdatedMs = incomingMem?.updatedAt ? Date.parse(incomingMem.updatedAt) : 0;
              const isStaleProfile =
                latestProfileUpdatedMsRef.current > 0 &&
                (!Number.isFinite(incomingUpdatedMs) || incomingUpdatedMs < latestProfileUpdatedMsRef.current);

              if (!isStaleProfile && Number.isFinite(incomingUpdatedMs) && incomingUpdatedMs > 0) {
                latestProfileUpdatedMsRef.current = incomingUpdatedMs;
              }

              setTenantContext((prev) => {
                if (isStaleProfile && prev && prev.tenantId === verifiedContext.tenantId && prev.userId === verifiedContext.userId) {
                  return {
                    ...verifiedContext,
                    role: normalizedRole,
                    userName: prev.userName || verifiedContext.userName,
                    userFirstName: prev.userFirstName ?? verifiedContext.userFirstName,
                    userLastName: prev.userLastName ?? verifiedContext.userLastName,
                    userPhone: prev.userPhone ?? verifiedContext.userPhone,
                    userEmail: prev.userEmail || verifiedContext.userEmail,
                    userStartDate: prev.userStartDate ?? verifiedContext.userStartDate,
                    userEndDate: prev.userEndDate ?? verifiedContext.userEndDate,
                  };
                }
                return {
                  ...verifiedContext,
                  role: normalizedRole,
                };
              });
              setMembership((prev) => {
                if (isStaleProfile && prev && prev.tenantId === verifiedContext.tenantId && prev.userId === verifiedContext.userId) {
                  return prev;
                }
                return incomingMem;
              });
              const liveSubSource = Array.isArray(meSubscriptionModules)
                ? meSubscriptionModules
                : Array.isArray(meEffectiveModules)
                  ? meEffectiveModules
                  : Array.isArray(hydratedTenant?.enabledModules)
                    ? hydratedTenant.enabledModules
                    : null;
              const liveSubModules = liveSubSource
                ? normalizeEffectiveModules(liveSubSource, { exactOverride: true })
                : null;
              const liveDisabledModules: ModuleId[] = Array.isArray(meAgencyDisabledModules)
                ? meAgencyDisabledModules.filter((m: unknown): m is ModuleId => isValidModuleId(m))
                : Array.isArray(hydratedTenant?.agencyDisabledModules)
                  ? hydratedTenant.agencyDisabledModules.filter((m: unknown): m is ModuleId =>
                      isValidModuleId(m)
                    )
                  : [];
              const liveModules = liveSubModules
                ? applyAgencyModuleVisibility(liveSubModules, liveDisabledModules)
                : null;
              if (liveSubModules) {
                setResolvedSubscriptionModules(liveSubModules);
              }
              setResolvedAgencyDisabledModules(liveDisabledModules);
              if (liveModules) {
                setResolvedModules(liveModules);
              }
              if (hydratedTenant && typeof hydratedTenant === "object" && hydratedTenant.id) {
                setTenant(
                  liveModules
                    ? {
                        ...hydratedTenant,
                        enabledModules: liveModules,
                        agencyDisabledModules: liveDisabledModules,
                      }
                    : hydratedTenant
                );
              }
            }
          }
        } catch (authErr) {
          console.warn("[TenantProvider] Error verifying membership with backend:", authErr);
        }
      }
    } catch (e: any) {
      console.warn("[TenantProvider] Tenant resolution fallback to default:", e);
      setTenant(DEFAULT_DEV_TENANT);
    } finally {
      setIsLoading(false);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("brokr:tenant-changed"));
      }
    }
  }, [user]);

  const startPreview = useCallback(
    async (tenantId: string, simulatedRole: UserRole = "administrator"): Promise<ActivePreviewInfo> => {
      const normalizedTargetRole = normalizeUserRole(simulatedRole, "administrator");
      let authToken = "";
      if (user) {
        authToken = await user.getIdToken();
      }

      const res = await fetch("/api/platform/preview/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ tenantId, simulatedRole: normalizedTargetRole }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error?.message || "Nu s-a putut porni sesiunea de testare a agenției.");
      }

      const json = await res.json();
      const s = json.data;
      localStorage.setItem("brokr_preview_token", s.token);

      const previewInfo: ActivePreviewInfo = {
        token: s.token,
        tenantId: s.tenantId,
        tenantName: s.tenantName,
        subdomain: s.subdomain,
        simulatedRole: normalizeUserRole(s.simulatedRole, normalizedTargetRole),
        effectivePermissions: s.effectivePermissions,
        effectiveModules: s.effectiveModules,
        superAdminEmail: user?.email || "superadmin@ourcrm.com",
        expiresAt: s.expiresAt,
      };

      setPreviewSession(previewInfo);
      if (typeof s?.platformRootDomain === "string" && s.platformRootDomain.trim()) {
        setPlatformRootDomain(s.platformRootDomain.trim().toLowerCase());
      }
      await resolveTenant();
      return previewInfo;
    },
    [user, resolveTenant]
  );

  const switchSimulatedRole = useCallback(
    async (newRole: UserRole) => {
      const storedToken = localStorage.getItem("brokr_preview_token");
      if (!storedToken) return;
      const normalizedNewRole = normalizeUserRole(newRole, "administrator");

      const authToken = user ? await user.getIdToken() : "";
      const res = await fetch("/api/platform/preview/switch-role", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ previewToken: storedToken, newRole: normalizedNewRole }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error?.message || "Eroare la schimbarea rolului simulat.");
      }

      const json = await res.json();
      const s = json.data;
      const effectiveRole = normalizeUserRole(s.simulatedRole, normalizedNewRole);

      if (previewSession) {
        const nextPreviewMods = normalizeEffectiveModules(s.effectiveModules, { exactOverride: true });
        setResolvedModules(nextPreviewMods);
        setPreviewSession({
          ...previewSession,
          simulatedRole: effectiveRole,
          effectivePermissions: s.effectivePermissions,
          effectiveModules: nextPreviewMods,
        });
      }

      if (tenantContext) {
        setTenantContext({
          ...tenantContext,
          role: effectiveRole,
          permissions: s.effectivePermissions,
        });
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("brokr:tenant-changed"));
      }
    },
    [previewSession, tenantContext, user]
  );

  const exitPreview = useCallback(async () => {
    const storedToken = localStorage.getItem("brokr_preview_token");
    if (storedToken) {
      try {
        const authToken = user ? await user.getIdToken() : "";
        await fetch("/api/platform/preview/exit", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ previewToken: storedToken }),
        });
      } catch (err) {
        console.warn("[TenantProvider] Error calling preview exit:", err);
      }
      localStorage.removeItem("brokr_preview_token");
    }

    setPreviewSession(null);
    await resolveTenant();
  }, [user, resolveTenant]);

  useEffect(() => {
    if (!isAuthLoading) {
      resolveTenant();
    }
  }, [isAuthLoading, resolveTenant]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleSubscriptionUpdated = () => {
      void resolveTenant({ silent: true });
    };
    window.addEventListener("brokr:subscription-updated", handleSubscriptionUpdated);
    return () => {
      window.removeEventListener("brokr:subscription-updated", handleSubscriptionUpdated);
    };
  }, [resolveTenant]);

  useEffect(() => {
    setShareDomainContext({
      rootDomain: platformRootDomain,
      agencySubdomain: previewSession?.subdomain || tenant?.subdomain || null,
      customDomain: previewSession ? null : (tenant?.customDomain || null),
      isPreviewMode: Boolean(previewSession),
    });
  }, [platformRootDomain, tenant?.subdomain, tenant?.customDomain, previewSession]);

  useEffect(() => {
    setActiveCrmTenantContext(
      tenantContext?.tenantId || null,
      Boolean(previewSession)
    );
  }, [tenantContext?.tenantId, previewSession, user?.uid]);

  // Re-sync tenant/user profile immediately when an Agency Admin edits any team member
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleMemberUpdated = (event: Event) => {
      clientDataHub.invalidateCollection("users");
      clientDataHub.invalidateCollection("staff");
      clientDataHub.invalidateCollection("personal");
      emitCrmCollectionUpdated("users");
      emitCrmCollectionUpdated("staff");
      emitCrmCollectionUpdated("personal");

      const detail = (event as CustomEvent<Partial<TenantMembershipRecord> | undefined>)?.detail;
      if (detail && typeof detail === "object") {
        const authUid = user?.uid || "";
        const authEmail = (user?.email || "").trim().toLowerCase();
        const detailEmail = String(detail.email || "").trim().toLowerCase();
        const isCurrentUserUpdate =
          (Boolean(authUid) && (detail.userId === authUid || detail.id === authUid)) ||
          (Boolean(authEmail) && Boolean(detailEmail) && detailEmail === authEmail);

        if (isCurrentUserUpdate) {
          const split = splitMemberFullName(detail.name || "");
          const nextFirst = (detail.firstName ?? split.firstName ?? "").trim();
          const nextLast =
            detail.firstName !== undefined || detail.lastName !== undefined
              ? (detail.lastName ?? "").trim()
              : split.lastName;
          const nextFullName =
            [nextFirst, nextLast].filter(Boolean).join(" ") ||
            (detail.name || "").trim() ||
            (detail.email || "").trim();
          const nextPhone = String(detail.phone ?? "").trim();
          const nextEmail = String(detail.email || "").trim();
          const nextStartDate = String(detail.startDate ?? "").trim();
          const nextEndDate = String(detail.endDate ?? "").trim();

          const nextUpdatedAt = detail.updatedAt || new Date().toISOString();
          const parsedUpdatedMs = Date.parse(nextUpdatedAt);
          if (Number.isFinite(parsedUpdatedMs) && parsedUpdatedMs > latestProfileUpdatedMsRef.current) {
            latestProfileUpdatedMsRef.current = parsedUpdatedMs;
          }

          setMembership((prev) => {
            if (!prev) {
              if (!tenantContext?.tenantId) return prev;
              const nextRole = detail.role
                ? normalizeUserRole(detail.role, tenantContext.role)
                : tenantContext.role;
              return {
                id: detail.id || authUid || tenantContext.userId,
                tenantId: tenantContext.tenantId,
                userId: detail.userId || authUid || tenantContext.userId,
                email: nextEmail || tenantContext.userEmail || authEmail,
                name: nextFullName,
                firstName: nextFirst,
                lastName: nextLast,
                phone: nextPhone,
                startDate: nextStartDate,
                endDate: nextEndDate,
                role: nextRole,
                status: (detail.status as TenantMembershipRecord["status"]) || "active",
                permissions: tenantContext.permissions || [],
                authVersion: tenantContext.userAuthVersion ?? 1,
                createdAt: detail.createdAt || nextUpdatedAt,
                updatedAt: nextUpdatedAt,
              };
            }
            const nextRole = detail.role ? normalizeUserRole(detail.role, prev.role) : prev.role;
            return {
              ...prev,
              email: nextEmail || prev.email,
              name: nextFullName || prev.name,
              firstName: nextFirst,
              lastName: nextLast,
              phone: nextPhone,
              startDate: nextStartDate,
              endDate: nextEndDate,
              role: nextRole,
              status: (detail.status as TenantMembershipRecord["status"]) || prev.status,
              updatedAt: nextUpdatedAt,
            };
          });

          setTenantContext((prev) => {
            if (!prev) return prev;
            const nextRole = detail.role ? normalizeUserRole(detail.role, prev.role) : prev.role;
            return {
              ...prev,
              role: nextRole,
              userName: nextFullName || prev.userName,
              userFirstName: nextFirst,
              userLastName: nextLast,
              userPhone: nextPhone,
              userEmail: nextEmail || prev.userEmail,
              userStartDate: nextStartDate,
              userEndDate: nextEndDate,
            };
          });
        }
      }

      void resolveTenant({ silent: true });
    };
    window.addEventListener("brokr:member-updated", handleMemberUpdated);
    return () => {
      window.removeEventListener("brokr:member-updated", handleMemberUpdated);
    };
  }, [resolveTenant, user?.uid, user?.email, tenantContext?.tenantId, tenantContext?.userId, tenantContext?.userEmail, tenantContext?.role, tenantContext?.permissions, tenantContext?.userAuthVersion]);

  // Lightweight live listener on the authenticated user's single membership doc
  // (/tenants/{tid}/users/{uid}) to propagate profile updates, revocations, suspensions, or authVersion bumps immediately.
  const lastObservedAuthVersionRef = useRef<number | null>(null);
  useEffect(() => {
    const activeTenantId = tenantContext?.tenantId;
    if (!user?.uid || !activeTenantId || previewSession || isPlatformAdminHost) {
      lastObservedAuthVersionRef.current = null;
      return;
    }

    lastObservedAuthVersionRef.current = tenantContext?.userAuthVersion ?? 1;
    const memberDocRef = doc(db, "tenants", activeTenantId, "users", user.uid);
    let unsub: (() => void) | null = null;
    unsub = onSnapshot(
      memberDocRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Partial<TenantMembershipRecord>;
        const nextStatus = data.status;
        const expiredByEndDate = isMemberEndDateExpired(data.endDate);
        if (nextStatus === "suspended" || nextStatus === "revoked" || expiredByEndDate) {
          clientDataHub.purgeAllCaches();
          setMembership(null);
          setTenantContext(null);
          setIsAccessDenied(true);
          setAccessDeniedReason(
            nextStatus === "revoked"
              ? "Accesul dumneavoastră în această agenție a fost revocat."
              : expiredByEndDate
                ? "Contul dumneavoastră a fost suspendat automat deoarece data de încetare a colaborării a expirat."
                : "Contul dumneavoastră de utilizator în această agenție a fost suspendat."
          );
          return;
        }

        // Immediately propagate profile changes (name, firstName, lastName, phone, email, dates) into UI state
        const split = splitMemberFullName(data.name || "");
        const nextFirst = (data.firstName ?? split.firstName ?? "").trim();
        const nextLast =
          data.firstName !== undefined || data.lastName !== undefined
            ? (data.lastName ?? "").trim()
            : split.lastName;
        const nextFullName =
          [nextFirst, nextLast].filter(Boolean).join(" ") ||
          (data.name || "").trim() ||
          (data.email || "").trim();
        const nextPhone = String(data.phone || "").trim();
        const nextEmail = String(data.email || "").trim();
        const nextStartDate = String(data.startDate || "").trim();
        const nextEndDate = String(data.endDate || "").trim();

        const normalizedDocRole = data.role
          ? normalizeUserRole(data.role, tenantContext.role)
          : tenantContext.role;

        const snapUpdatedMs = data.updatedAt ? Date.parse(String(data.updatedAt)) : 0;
        if (Number.isFinite(snapUpdatedMs) && snapUpdatedMs > latestProfileUpdatedMsRef.current) {
          latestProfileUpdatedMsRef.current = snapUpdatedMs;
        }

        setMembership((prev) => ({
          id: data.id || prev?.id || user.uid,
          tenantId: activeTenantId,
          userId: data.userId || prev?.userId || user.uid,
          email: nextEmail || prev?.email || user.email || "",
          name: nextFullName || prev?.name || "",
          firstName: nextFirst,
          lastName: nextLast,
          phone: nextPhone,
          startDate: nextStartDate,
          endDate: nextEndDate,
          role: normalizedDocRole,
          status: (data.status as TenantMembershipRecord["status"]) || prev?.status || "active",
          permissions: Array.isArray(data.permissions)
            ? data.permissions
            : prev?.permissions || tenantContext.permissions,
          authVersion: typeof data.authVersion === "number" ? data.authVersion : prev?.authVersion ?? 1,
          createdAt: data.createdAt || prev?.createdAt || new Date().toISOString(),
          updatedAt: data.updatedAt || new Date().toISOString(),
        }));

        setTenantContext((prev) => {
          if (!prev) return prev;
          const changed =
            prev.userName !== nextFullName ||
            prev.userFirstName !== nextFirst ||
            prev.userLastName !== nextLast ||
            prev.userPhone !== nextPhone ||
            prev.userEmail !== (nextEmail || prev.userEmail) ||
            prev.userStartDate !== nextStartDate ||
            prev.userEndDate !== nextEndDate ||
            prev.role !== normalizedDocRole;
          if (!changed) return prev;
          return {
            ...prev,
            role: normalizedDocRole,
            userName: nextFullName || prev.userName,
            userFirstName: nextFirst,
            userLastName: nextLast,
            userPhone: nextPhone,
            userEmail: nextEmail || prev.userEmail,
            userStartDate: nextStartDate,
            userEndDate: nextEndDate,
          };
        });

        const nextAuthVersion = typeof data.authVersion === "number" ? data.authVersion : 1;
        const roleChanged = Boolean(data.role && tenantContext?.role && normalizedDocRole !== tenantContext.role);
        if (
          (lastObservedAuthVersionRef.current !== null && nextAuthVersion > lastObservedAuthVersionRef.current) ||
          roleChanged
        ) {
          lastObservedAuthVersionRef.current = nextAuthVersion;
          void user
            .getIdToken(true)
            .catch(() => {})
            .finally(() => {
              void resolveTenant();
            });
        }
      },
      () => {
        // Firestore already terminated this rejected listener; prevent double-unlisten on unmount
        unsub = null;
      }
    );

    return () => {
      const fn = unsub;
      unsub = null;
      if (fn) {
        try {
          fn();
        } catch {
          // ignore cleanup errors
        }
      }
    };
  }, [user, tenantContext?.tenantId, tenantContext?.role, tenantContext?.userAuthVersion, previewSession, isPlatformAdminHost, resolveTenant]);

  // Live single-document listener on `/tenants/{tenantId}` so agency-level module toggles
  // (`agencyDisabledModules`) propagate immediately in Operational for all users of the agency.
  useEffect(() => {
    const activeTenantId = tenantContext?.tenantId;
    if (!user?.uid || !activeTenantId || previewSession || isPlatformAdminHost) {
      return;
    }

    const tenantDocRef = doc(db, "tenants", activeTenantId);
    let unsub: (() => void) | null = null;
    unsub = onSnapshot(
      tenantDocRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Partial<TenantRecord>;
        const nextDisabled: ModuleId[] | null = Array.isArray(data.agencyDisabledModules)
          ? data.agencyDisabledModules.filter((m): m is ModuleId => isValidModuleId(m))
          : null;
        if (nextDisabled !== null) {
          setResolvedAgencyDisabledModules((prev) => {
            if (
              prev.length === nextDisabled.length &&
              prev.every((id, idx) => id === nextDisabled[idx])
            ) {
              return prev;
            }
            return nextDisabled;
          });
        }
        const nextModuleConfigs =
          data.agencyModuleConfigs && typeof data.agencyModuleConfigs === "object"
            ? data.agencyModuleConfigs
            : undefined;
        if (nextDisabled !== null || nextModuleConfigs !== undefined) {
          setTenant((prev) =>
            prev
              ? {
                  ...prev,
                  ...(nextDisabled !== null ? { agencyDisabledModules: nextDisabled } : {}),
                  ...(nextModuleConfigs !== undefined
                    ? { agencyModuleConfigs: nextModuleConfigs }
                    : {}),
                }
              : prev
          );
        }
      },
      () => {
        unsub = null;
      }
    );

    return () => {
      const fn = unsub;
      unsub = null;
      if (fn) {
        try {
          fn();
        } catch {
          // ignore cleanup errors
        }
      }
    };
  }, [user?.uid, tenantContext?.tenantId, previewSession, isPlatformAdminHost]);

  const subscriptionModules = useMemo<ModuleId[]>(() => {
    if (resolvedSubscriptionModules) return resolvedSubscriptionModules;
    if (previewSession?.effectiveModules) {
      return normalizeEffectiveModules(previewSession.effectiveModules, { exactOverride: true });
    }
    if (resolvedModules) return resolvedModules;
    if (tenant?.enabledModules) {
      return normalizeEffectiveModules(tenant.enabledModules, { exactOverride: true });
    }
    return normalizeEffectiveModules(DEFAULT_DEV_TENANT.enabledModules, { exactOverride: true });
  }, [resolvedSubscriptionModules, previewSession?.effectiveModules, resolvedModules, tenant?.enabledModules]);

  const agencyDisabledModules = useMemo<ModuleId[]>(() => {
    return resolvedAgencyDisabledModules;
  }, [resolvedAgencyDisabledModules]);

  const effectiveModules = useMemo<ModuleId[]>(() => {
    return applyAgencyModuleVisibility(subscriptionModules, agencyDisabledModules);
  }, [subscriptionModules, agencyDisabledModules]);

  const hasModule = useCallback(
    (moduleId: ModuleId): boolean => {
      if (agencyDisabledModules.includes(moduleId)) {
        return false;
      }
      const source =
        resolvedSubscriptionModules !== null || resolvedModules !== null
          ? effectiveModules
          : previewSession?.effectiveModules ?? tenant?.enabledModules ?? null;
      return hasModuleAccess(source, moduleId, agencyDisabledModules);
    },
    [
      agencyDisabledModules,
      resolvedSubscriptionModules,
      resolvedModules,
      effectiveModules,
      previewSession?.effectiveModules,
      tenant?.enabledModules,
    ]
  );

  useEffect(() => {
    hydrateCachedAgencyBrandTheme();
  }, []);

  useEffect(() => {
    if (isPlatformAdminHost) {
      applyAgencyBrandTheme(DEFAULT_BRAND_PRIMARY, DEFAULT_BRAND_ACCENT, {
        persistCache: false,
      });
      return;
    }
    if (!tenant) return;
    applyAgencyBrandTheme(
      tenant.branding?.primaryColor || DEFAULT_BRAND_PRIMARY,
      tenant.branding?.accentColor || DEFAULT_BRAND_ACCENT
    );
  }, [
    isPlatformAdminHost,
    tenant?.id,
    tenant?.branding?.primaryColor,
    tenant?.branding?.accentColor,
  ]);

  const value = useMemo<TenantContextState>(
    () => ({
      tenant,
      membership,
      tenantContext,
      subscriptionSummary,
      isLoading: isLoading || isAuthLoading,
      isAccessDenied,
      accessDeniedReason,
      isPlatformAdminHost,
      platformRootDomain,
      previewSession,
      effectiveModules,
      subscriptionModules,
      agencyDisabledModules,
      hasModule,
      refreshTenant: resolveTenant,
      startPreview,
      switchSimulatedRole,
      exitPreview,
    }),
    [
      tenant,
      membership,
      tenantContext,
      subscriptionSummary,
      isLoading,
      isAuthLoading,
      isAccessDenied,
      accessDeniedReason,
      isPlatformAdminHost,
      platformRootDomain,
      previewSession,
      effectiveModules,
      subscriptionModules,
      agencyDisabledModules,
      hasModule,
      resolveTenant,
      startPreview,
      switchSimulatedRole,
      exitPreview,
    ]
  );

  return <TenantReactContext.Provider value={value}>{children}</TenantReactContext.Provider>;
}

/**
 * Lightweight, zero-network TenantContext provider strictly for external public share routes
 * (`/share/:id` and `/p/:id`). Avoids mounting Firebase Auth, `/api/tenant/resolve`, or
 * Firestore membership listeners so SSR-hydrated properties and prefetched images paint immediately.
 */
export function PublicShareTenantProvider({ children }: { children: React.ReactNode }) {
  const value = useMemo<TenantContextState>(() => {
    const detectedRoot =
      typeof window !== "undefined" && window.location?.hostname
        ? extractRootDomainFromHost(window.location.hostname) || DEFAULT_PLATFORM_ROOT_DOMAIN
        : DEFAULT_PLATFORM_ROOT_DOMAIN;

    const publicModules: ModuleId[] = ["mod_contacts", "mod_public_share"];

    return {
      tenant: null,
      membership: null,
      tenantContext: null,
      subscriptionSummary: null,
      isLoading: false,
      isAccessDenied: false,
      accessDeniedReason: null,
      isPlatformAdminHost: false,
      platformRootDomain: detectedRoot,
      previewSession: null,
      effectiveModules: publicModules,
      subscriptionModules: publicModules,
      agencyDisabledModules: [],
      hasModule: (moduleId: ModuleId) => hasModuleAccess(publicModules, moduleId),
      refreshTenant: async () => {},
      startPreview: async () => {
        throw new Error("Preview unavailable on public share pages.");
      },
      switchSimulatedRole: async () => {},
      exitPreview: async () => {},
    };
  }, []);

  return <TenantReactContext.Provider value={value}>{children}</TenantReactContext.Provider>;
}

export function useTenantContext(): TenantContextState {
  const ctx = useContext(TenantReactContext);
  if (!ctx) {
    throw new Error("useTenantContext trebuie utilizat în interiorul unui TenantProvider.");
  }
  return ctx;
}
