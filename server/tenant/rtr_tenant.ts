import crypto from "crypto";
import { Router, Request, Response } from "express";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { requireRole } from "../middleware/mw_authorization";
import { CloudStorageService } from "../../src/core/storage/svc_cloud-storage";
import { detectImageMagicBytes } from "../security/sec_image-validator";
import {
  TenantResolutionService,
  getPlatformRootDomain,
  isSharedPlatformHost,
  resolveEffectiveRootDomain,
} from "../../src/core/tenancy/svc_tenant-resolution";
import {
  TenantMembershipService,
  normalizeMemberProfileFields,
  normalizeOptionalIsoDate,
  sanitizeContractRefs,
  sanitizeSafeMemberUrl,
} from "../../src/core/tenancy/svc_tenant-membership";
import { logger } from "../../src/core/logger/logger";
import {
  ADMIN_OPS_ROLES,
  ALL_USER_ROLES,
  FULL_ADMIN_ROLES,
  canManageAgencyMembersRole,
  canModifyTargetMember,
  normalizeUserRole,
} from "../../src/core/tenancy/svc_rbac";
import type {
  AgencyModuleConfig,
  AgencyModuleConfigsMap,
  ModuleEntityStatusLimits,
  UserRole,
} from "../../src/core/tenancy/typ_tenant-context";
import { CrmTenantStoreService } from "../../src/core/crm/svc_crm-tenant-store";
import { normalizeStaffCode } from "../../src/utils/entityIdFormat";
import { createSuccessResponse, createErrorResponse } from "../../src/core/api/api_response";
import {
  inviteTenantMemberValidator,
  updateMembershipProfileValidator,
  updateMembershipRoleValidator,
  updateMembershipStatusValidator,
} from "../../src/core/tenancy/sch_tenant-membership";
import { AppError } from "../../src/core/errors/app_error";
import { requireAnyModule, requireQuota } from "../middleware/mw_entitlement";
import { QuotaService } from "../../src/core/subscription/svc_quota";
import { BillingManager } from "../../src/core/subscription/svc_billing-manager";
import { PlanService } from "../../src/core/subscription/svc_plan";
import { ModuleCatalogService } from "../../src/core/subscription/svc_module";
import { SubscriptionRepository } from "../../src/core/subscription/repo_subscription";
import {
  CORE_FREE_MODULES,
  PRIMARY_SELLABLE_MODULE_IDS,
  applyAgencyModuleVisibility,
  isValidModuleId,
} from "../../src/core/subscription/cfg_modules";
import type { BillingInterval, ModuleId } from "../../src/core/subscription/typ_subscription";
import { DEFAULT_VAT_RATE } from "../../src/core/subscription/typ_subscription";
import {
  SubscriptionLifecycleService,
  computePerSeatBillingBreakdown,
} from "../../src/core/subscription/svc_subscription-lifecycle";
import { DomainVerificationService } from "../../src/core/tenancy/svc_domain-verification";
import { tenantBillingDocsRouter } from "./rtr_tenant-billing-docs";
import { tenantReportsRouter } from "./rtr_tenant-reports";
import { tenantSocialMediaRouter } from "./rtr_tenant-social-media";

export const tenantRouter = Router();
tenantRouter.use("/", tenantBillingDocsRouter);
tenantRouter.use("/", tenantReportsRouter);
tenantRouter.use("/", tenantSocialMediaRouter);

/**
 * Public endpoint to resolve public tenant branding for the requesting domain.
 * Does not expose private keys or sensitive tenant information.
 */
tenantRouter.get("/resolve", async (req: Request, res: Response) => {
  try {
    const rawHost =
      (req.headers["x-forwarded-host"] as string) ||
      (req.headers.host as string) ||
      req.hostname ||
      "";

    const devOverride =
      (req.headers["x-tenant-override"] as string) ||
      (req.query.simulate_tenant as string) ||
      null;

    const requestedWorkspaceSubdomain =
      typeof req.query.subdomain === "string" && req.query.subdomain.trim()
        ? req.query.subdomain.trim().toLowerCase()
        : typeof req.headers["x-tenant-subdomain"] === "string" &&
            req.headers["x-tenant-subdomain"].trim()
          ? req.headers["x-tenant-subdomain"].trim().toLowerCase()
          : null;

    const platformRootDomain = resolveEffectiveRootDomain(rawHost);
    const isProd = process.env.NODE_ENV === "production";

    // Explicit `/a/:subdomain` workspace resolution on shared platform/hosting origins
    if (requestedWorkspaceSubdomain && isSharedPlatformHost(rawHost)) {
      const { tenant } =
        await TenantResolutionService.findTenantBySubdomainAsync(requestedWorkspaceSubdomain);
      if (!tenant) {
        res.status(404).json(
          createErrorResponse(
            "TENANT_NOT_FOUND",
            `Subdomeniul „${requestedWorkspaceSubdomain}” nu este asociat niciunei agenții active.`
          )
        );
        return;
      }
      await QuotaService.hydrateTenantStateAsync(tenant.id);
      const { modules: subscriptionModules } = QuotaService.getEffectiveQuotas(tenant.id);
      const agencyDisabledModules = Array.isArray(tenant.agencyDisabledModules)
        ? tenant.agencyDisabledModules.filter((m): m is ModuleId => isValidModuleId(m))
        : [];
      const effectiveModules = applyAgencyModuleVisibility(
        subscriptionModules,
        agencyDisabledModules
      );
      res.json(
        createSuccessResponse({
          tenantId: tenant.id,
          subdomain: tenant.subdomain,
          customDomain: tenant.customDomain,
          name: tenant.name,
          status: tenant.status,
          branding: tenant.branding,
          enabledModules: effectiveModules,
          effectiveModules,
          subscriptionModules,
          agencyDisabledModules,
          platformRootDomain,
        })
      );
      return;
    }

    let resolved;
    try {
      resolved = TenantResolutionService.resolveDomain(rawHost, devOverride, isProd);
    } catch (err) {
      if (err instanceof AppError && err.code === "TENANT_NOT_FOUND") {
        // Cold-start O(1) lookup via `/tenant_subdomains/{slug}` for real `<slug>.highline.ro` hosts
        const normalizedHost = TenantResolutionService.normalizeHost(rawHost);
        const rootDomain = getPlatformRootDomain();
        if (rootDomain && normalizedHost.endsWith(`.${rootDomain}`)) {
          const slug = normalizedHost.slice(0, -(rootDomain.length + 1));
          const { tenant: matchedTenant } =
            await TenantResolutionService.findTenantBySubdomainAsync(slug);
          if (matchedTenant) {
            await QuotaService.hydrateTenantStateAsync(matchedTenant.id);
            const { modules: subscriptionModules } = QuotaService.getEffectiveQuotas(matchedTenant.id);
            const agencyDisabledModules = Array.isArray(matchedTenant.agencyDisabledModules)
              ? matchedTenant.agencyDisabledModules.filter((m): m is ModuleId => isValidModuleId(m))
              : [];
            const effectiveModules = applyAgencyModuleVisibility(
              subscriptionModules,
              agencyDisabledModules
            );
            res.json(
              createSuccessResponse({
                tenantId: matchedTenant.id,
                subdomain: matchedTenant.subdomain,
                customDomain: matchedTenant.customDomain,
                name: matchedTenant.name,
                status: matchedTenant.status,
                branding: matchedTenant.branding,
                enabledModules: effectiveModules,
                effectiveModules,
                subscriptionModules,
                agencyDisabledModules,
                platformRootDomain,
              })
            );
            return;
          }
        }
        await TenantResolutionService.hydrateFromFirestore();
        resolved = TenantResolutionService.resolveDomain(rawHost, devOverride, isProd);
      } else {
        throw err;
      }
    }

    if (resolved.type === "agency_crm" && resolved.tenantId) {
      const tenant =
        (await TenantResolutionService.hydrateSingleTenantFromFirestore(resolved.tenantId)) ||
        TenantResolutionService.getTenantById(resolved.tenantId);
      if (tenant) {
        await QuotaService.hydrateTenantStateAsync(tenant.id);
        const { modules: subscriptionModules } = QuotaService.getEffectiveQuotas(tenant.id);
        const agencyDisabledModules = Array.isArray(tenant.agencyDisabledModules)
          ? tenant.agencyDisabledModules.filter((m): m is ModuleId => isValidModuleId(m))
          : [];
        const effectiveModules = applyAgencyModuleVisibility(
          subscriptionModules,
          agencyDisabledModules
        );
        res.json(
          createSuccessResponse({
            tenantId: tenant.id,
            subdomain: tenant.subdomain,
            customDomain: tenant.customDomain,
            name: tenant.name,
            status: tenant.status,
            branding: tenant.branding,
            enabledModules: effectiveModules,
            effectiveModules,
            subscriptionModules,
            agencyDisabledModules,
            platformRootDomain,
          })
        );
        return;
      }
    }

    res.json(createSuccessResponse({ ...resolved, platformRootDomain }));
  } catch (error) {
    if (error instanceof AppError) {
      res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
      return;
    }
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", "Eroare la rezolvarea domeniului agenției."));
  }
});

/**
 * Protected: Returns the verified TenantContext of the authenticated user along with
 * the freshly Cloud Firestore-hydrated TenantRecord (name, branding, status).
 */
tenantRouter.get("/me", requireTenantContext, async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const tenantId = req.tenantContext!.tenantId;
  await QuotaService.hydrateTenantStateAsync(tenantId);
  const { modules: subscriptionModules } = QuotaService.getEffectiveQuotas(tenantId);
  const baseTenant = req.resolvedTenant || TenantResolutionService.getTenantById(tenantId) || null;
  const agencyDisabledModules = Array.isArray(baseTenant?.agencyDisabledModules)
    ? baseTenant.agencyDisabledModules.filter((m): m is ModuleId => isValidModuleId(m))
    : [];
  const effectiveModules = applyAgencyModuleVisibility(
    subscriptionModules,
    agencyDisabledModules
  );
  const tenant = baseTenant
    ? { ...baseTenant, enabledModules: effectiveModules, agencyDisabledModules }
    : null;
  const membership = req.membership ? normalizeMemberProfileFields(req.membership) : null;
  let subscriptionSummary: {
    status: string;
    planDisplayName: string;
    seatCount: number;
    isTrial: boolean;
    isInGracePeriod: boolean;
    daysRemainingInTrial?: number;
    daysRemainingInGrace?: number;
    currentPeriodEnd: string;
  } | null = null;
  try {
    const ent = QuotaService.getTenantEntitlements(tenantId);
    subscriptionSummary = {
      status: ent.subscriptionStatus,
      planDisplayName: ent.planDisplayName,
      seatCount: ent.seatCount,
      isTrial: ent.isTrial,
      isInGracePeriod: ent.isInGracePeriod,
      daysRemainingInTrial: ent.daysRemainingInTrial,
      daysRemainingInGrace: ent.daysRemainingInGrace,
      currentPeriodEnd: ent.currentPeriodEnd,
    };
  } catch {
    subscriptionSummary = null;
  }
  res.json(
    createSuccessResponse({
      ...req.tenantContext!,
      effectiveModules,
      subscriptionModules,
      agencyDisabledModules,
      tenant,
      membership,
      subscriptionSummary,
    })
  );
});

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_BRAND_LOGO_BYTES = 10 * 1024 * 1024; // 10 MB raw upload limit

function validateBrandLogoUrl(raw: unknown, tenantId: string, label: string): string | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return "";
  if (typeof raw !== "string") {
    throw new AppError({
      message: `URL-ul pentru ${label} este invalid.`,
      code: "VALIDATION_ERROR",
      statusCode: 400,
    });
  }
  const candidate = raw.trim();
  if (!candidate) return "";
  if (candidate.length > 500 || candidate.includes("..") || candidate.includes("\0") || candidate.includes("\\")) {
    throw new AppError({
      message: `URL-ul pentru ${label} este invalid.`,
      code: "VALIDATION_ERROR",
      statusCode: 400,
    });
  }

  const safeTenant = CloudStorageService.sanitizePathSegment(tenantId, "tenantId");
  const allowedLocalPrefixes = [
    `/api/storage/media/tenants/${safeTenant}/general/branding/`,
    `/api/storage/media/${safeTenant}/general/branding/`,
  ];
  const isOwnTenantBrandingMedia = allowedLocalPrefixes.some((prefix) => candidate.startsWith(prefix));
  const isHttpUrl = /^https?:\/\//i.test(candidate);

  if (!isOwnTenantBrandingMedia && !isHttpUrl) {
    throw new AppError({
      message: `URL-ul pentru ${label} trebuie să fie o imagine încărcată a agenției sau un link http(s).`,
      code: "VALIDATION_ERROR",
      statusCode: 400,
    });
  }
  return candidate;
}

/**
 * Protected: Uploads an agency brand logo (`primary` or `watermark`), strictly preserving
 * PNG/WebP 8-bit alpha & semi-transparency (never flattening to JPEG), and persists the URL.
 */
tenantRouter.post(
  "/branding/logo",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const ctx = req.tenantContext!;
      const tenantId = ctx.tenantId;
      const body = req.body || {};

      const logoType = body.logoType === "watermark" ? "watermark" : body.logoType === "primary" ? "primary" : null;
      if (!logoType) {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", 'Tip de logo invalid (permise: "primary" sau "watermark").'));
        return;
      }

      const raw = body.dataUrl || body.base64;
      if (!raw || typeof raw !== "string") {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Lipsește fișierul imagine pentru logo."));
        return;
      }

      let base64Data = raw.trim();
      const dataUrlMatch = base64Data.match(/^data:([A-Za-z0-9.+\/-]+);base64,(.+)$/);
      if (dataUrlMatch) {
        base64Data = dataUrlMatch[2];
      }

      const rawBuffer = Buffer.from(base64Data, "base64");
      if (rawBuffer.length === 0 || rawBuffer.length > MAX_BRAND_LOGO_BYTES) {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Dimensiunea imaginii trebuie să fie între 1 byte și 10 MB."));
        return;
      }

      const detected = detectImageMagicBytes(rawBuffer);
      if (!detected) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Format imagine nesuportat. Încărcați un fișier PNG, WebP, JPG sau GIF valid."
            )
          );
        return;
      }

      let outBuffer: Buffer = rawBuffer;
      let outMime = detected.mime;
      let outExt = detected.ext;
      let width: number | undefined;
      let height: number | undefined;
      let hasAlpha = detected.mime === "image/png" || detected.mime === "image/webp" || detected.mime === "image/gif";

      try {
        const sharpMod = await import("sharp");
        const sharpFn = sharpMod.default;
        const meta = await sharpFn(rawBuffer).metadata();
        width = meta.width;
        height = meta.height;
        hasAlpha = Boolean(meta.hasAlpha);

        const maxDim = 1200;
        const needsResize =
          (typeof meta.width === "number" && meta.width > maxDim) ||
          (typeof meta.height === "number" && meta.height > maxDim);

        if (detected.mime === "image/png" || detected.mime === "image/gif") {
          // Always preserve full 8-bit alpha & semi-transparency — NEVER flatten or convert to JPEG
          const pipeline = sharpFn(rawBuffer);
          if (needsResize) {
            pipeline.resize({ width: maxDim, height: maxDim, fit: "inside", withoutEnlargement: true });
          }
          outBuffer = await pipeline.png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
          outMime = "image/png";
          outExt = "png";
        } else if (detected.mime === "image/webp") {
          // Preserve WebP with full lossless alpha channel
          const pipeline = sharpFn(rawBuffer);
          if (needsResize) {
            pipeline.resize({ width: maxDim, height: maxDim, fit: "inside", withoutEnlargement: true });
          }
          outBuffer = await pipeline.webp({ quality: 92, alphaQuality: 100 }).toBuffer();
          outMime = "image/webp";
          outExt = "webp";
        } else {
          const pipeline = sharpFn(rawBuffer);
          if (needsResize) {
            pipeline.resize({ width: maxDim, height: maxDim, fit: "inside", withoutEnlargement: true });
          }
          outBuffer = await pipeline.jpeg({ quality: 90, mozjpeg: true }).toBuffer();
          outMime = "image/jpeg";
          outExt = "jpg";
        }

        const outMeta = await sharpFn(outBuffer).metadata();
        width = outMeta.width ?? width;
        height = outMeta.height ?? height;
        hasAlpha = Boolean(outMeta.hasAlpha ?? hasAlpha);
      } catch (procErr) {
        logger.warn("Optimizarea sharp pentru logo a eșuat; se salvează fișierul original intact", {
          module: "tenant-branding",
          tenantId,
          reason: procErr instanceof Error ? procErr.message : String(procErr),
        });
      }

      const contentHash = crypto.createHash("sha256").update(outBuffer).digest("hex").slice(0, 16);
      const fileName = `logo_${logoType}_${contentHash}.${outExt}`;

      const storedMeta = await CloudStorageService.uploadObject({
        tenantId,
        entityType: "general",
        entityId: "branding",
        fileName,
        buffer: outBuffer,
        declaredMimeType: outMime,
        visibility: "public_listing",
        uploadedByUserId: ctx.userId,
        isImageOnly: true,
      });

      const publicUrl = storedMeta.publicUrl || `/api/storage/media/${storedMeta.objectKey}`;
      const updatedTenant = await TenantResolutionService.updateTenantSettingsAsync(tenantId, {
        branding:
          logoType === "primary"
            ? { logoUrl: publicUrl }
            : { watermarkLogoUrl: publicUrl },
      });

      res.status(201).json(
        createSuccessResponse({
          logoType,
          url: publicUrl,
          mimeType: outMime,
          width: width ?? null,
          height: height ?? null,
          hasAlpha,
          sizeBytes: outBuffer.length,
          tenant: updatedTenant,
        })
      );
    } catch (error: any) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(
          createErrorResponse(
            "INTERNAL_ERROR",
            error?.message || "Eroare la încărcarea logo-ului agenției."
          )
        );
    }
  }
);

/**
 * Protected: Persists agency general settings & brand identity permanently in Cloud Firestore
 * (`/tenants/{tenantId}`). Restricted strictly to Administrator.
 */
tenantRouter.put(
  "/settings",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const body = req.body || {};

      const rawName = typeof body.name === "string" ? body.name.trim() : undefined;
      if (rawName !== undefined && (!rawName || rawName.length > 120)) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Numele agenției este obligatoriu (maxim 120 caractere)."
            )
          );
        return;
      }

      const rawBranding = body.branding && typeof body.branding === "object" ? body.branding : {};
      const contactEmail =
        typeof rawBranding.contactEmail === "string" ? rawBranding.contactEmail.trim() : undefined;
      if (contactEmail && (contactEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))) {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Adresa de email de contact este invalidă."));
        return;
      }

      const contactPhone =
        typeof rawBranding.contactPhone === "string" ? rawBranding.contactPhone.trim().slice(0, 40) : undefined;

      const primaryColor =
        typeof rawBranding.primaryColor === "string" ? rawBranding.primaryColor.trim() : undefined;
      if (primaryColor && !HEX_COLOR_RE.test(primaryColor)) {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Culoarea primară trebuie să fie în format hex (#RRGGBB)."));
        return;
      }

      const accentColor =
        typeof rawBranding.accentColor === "string" ? rawBranding.accentColor.trim() : undefined;
      if (accentColor && !HEX_COLOR_RE.test(accentColor)) {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Culoarea de accent trebuie să fie în format hex (#RRGGBB)."));
        return;
      }

      const logoUrl = validateBrandLogoUrl(rawBranding.logoUrl, tenantId, "logo-ul primar");
      const watermarkLogoUrl = validateBrandLogoUrl(
        rawBranding.watermarkLogoUrl,
        tenantId,
        "logo-ul watermark"
      );

      const updated = await TenantResolutionService.updateTenantSettingsAsync(tenantId, {
        ...(rawName !== undefined ? { name: rawName } : {}),
        branding: {
          ...(rawName !== undefined ? { agencyName: rawName } : {}),
          ...(contactEmail !== undefined ? { contactEmail } : {}),
          ...(contactPhone !== undefined ? { contactPhone } : {}),
          ...(primaryColor !== undefined ? { primaryColor } : {}),
          ...(accentColor !== undefined ? { accentColor } : {}),
          ...(logoUrl !== undefined ? { logoUrl } : {}),
          ...(watermarkLogoUrl !== undefined ? { watermarkLogoUrl } : {}),
        },
      });

      res.json(createSuccessResponse(updated));
    } catch (error: any) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(
          createErrorResponse(
            "INTERNAL_ERROR",
            error?.message || "Eroare la salvarea setărilor agenției în baza de date."
          )
        );
    }
  }
);

/**
 * Protected: Toggles agency-level Operational visibility for modules enabled in the agency's
 * subscription. Persisted permanently in Firestore `/tenants/{tenantId}.agencyDisabledModules`.
 * Strictly restricted to Agency Administrators; cannot activate modules disabled by Super Admin.
 */
tenantRouter.put(
  "/modules/visibility",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const body = req.body || {};

      const [, hydratedTenant] = await Promise.all([
        QuotaService.hydrateTenantStateAsync(tenantId),
        TenantResolutionService.hydrateSingleTenantFromFirestore(tenantId, 0).catch(() => null),
      ]);
      const { modules: subscriptionModules } = QuotaService.getEffectiveQuotas(tenantId);
      const currentTenant =
        hydratedTenant ||
        req.resolvedTenant ||
        TenantResolutionService.getTenantById(tenantId);

      const currentDisabled = new Set<ModuleId>(
        Array.isArray(currentTenant?.agencyDisabledModules)
          ? currentTenant.agencyDisabledModules.filter((m): m is ModuleId => isValidModuleId(m))
          : []
      );

      if (typeof body.moduleId === "string" && typeof body.enabled === "boolean") {
        const modId = body.moduleId.trim();
        if (!isValidModuleId(modId) || !PRIMARY_SELLABLE_MODULE_IDS.includes(modId)) {
          res
            .status(400)
            .json(createErrorResponse("VALIDATION_ERROR", "Modulul specificat nu este valid."));
          return;
        }
        if (!subscriptionModules.includes(modId)) {
          res
            .status(403)
            .json(
              createErrorResponse(
                "FORBIDDEN",
                "Acest modul nu este activat în abonamentul sau configurarea platformei pentru agenția dumneavoastră."
              )
            );
          return;
        }
        if (body.enabled) {
          currentDisabled.delete(modId);
        } else {
          currentDisabled.add(modId);
        }
      } else if (Array.isArray(body.agencyDisabledModules)) {
        const nextSet = new Set<ModuleId>();
        for (const raw of body.agencyDisabledModules) {
          if (typeof raw === "string" && isValidModuleId(raw) && PRIMARY_SELLABLE_MODULE_IDS.includes(raw)) {
            nextSet.add(raw);
          }
        }
        currentDisabled.clear();
        nextSet.forEach((m) => currentDisabled.add(m));
      } else {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Specificați { moduleId, enabled } sau { agencyDisabledModules }."
            )
          );
        return;
      }

      const nextDisabledArray = Array.from(currentDisabled);
      await TenantResolutionService.updateTenantSettingsAsync(tenantId, {
        agencyDisabledModules: nextDisabledArray,
      });

      const effectiveModules = applyAgencyModuleVisibility(subscriptionModules, nextDisabledArray);

      res.json(
        createSuccessResponse({
          subscriptionModules,
          agencyDisabledModules: nextDisabledArray,
          effectiveModules,
        })
      );
    } catch (error: any) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(
          createErrorResponse(
            "INTERNAL_ERROR",
            error?.message || "Eroare la actualizarea vizibilității modulelor agenției."
          )
        );
    }
  }
);

const VALID_USER_ROLE_SET = new Set<string>(ALL_USER_ROLES);
const FORBIDDEN_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const SAFE_LIMIT_KEY_REGEX = /^[a-zA-Z0-9_ \-\u00C0-\u024F]{1,64}$/;

function isSafeConfigKey(key: string): boolean {
  return Boolean(key) && !FORBIDDEN_OBJECT_KEYS.has(key) && SAFE_LIMIT_KEY_REGEX.test(key);
}

function sanitizeStatusLimitsRecord(raw: unknown): Record<string, number | null> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 32)) {
    const cleanKey = String(k || "").trim().slice(0, 64);
    if (!isSafeConfigKey(cleanKey)) continue;
    if (v === null || v === "" || v === undefined) {
      out[cleanKey] = null;
      continue;
    }
    const parsed = Number(v);
    if (Number.isFinite(parsed) && parsed >= 0) {
      out[cleanKey] = Math.min(999999, Math.floor(parsed));
    }
  }
  return out;
}

/**
 * Protected: Persists per-module agency configuration (allowed staff roles and module-specific
 * numeric limits) in Firestore `/tenants/{tenantId}.agencyModuleConfigs`.
 */
tenantRouter.put(
  "/modules/config",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const body = req.body || {};

      const modId = typeof body.moduleId === "string" ? body.moduleId.trim() : "";
      if (!isValidModuleId(modId) || !PRIMARY_SELLABLE_MODULE_IDS.includes(modId)) {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Modulul specificat nu este valid."));
        return;
      }

      const [, hydratedTenant] = await Promise.all([
        QuotaService.hydrateTenantStateAsync(tenantId),
        TenantResolutionService.hydrateSingleTenantFromFirestore(tenantId, 0).catch(() => null),
      ]);
      const { modules: subscriptionModules } = QuotaService.getEffectiveQuotas(tenantId);
      if (!subscriptionModules.includes(modId)) {
        res
          .status(403)
          .json(
            createErrorResponse(
              "FORBIDDEN",
              "Acest modul nu este activat în abonamentul sau configurarea platformei pentru agenția dumneavoastră."
            )
          );
        return;
      }

      const currentTenant =
        hydratedTenant ||
        req.resolvedTenant ||
        TenantResolutionService.getTenantById(tenantId);

      const existingMap: AgencyModuleConfigsMap =
        currentTenant?.agencyModuleConfigs && typeof currentTenant.agencyModuleConfigs === "object"
          ? { ...currentTenant.agencyModuleConfigs }
          : {};
      const existingEntry: AgencyModuleConfig = existingMap[modId] ? { ...existingMap[modId] } : {};

      if (Array.isArray(body.allowedRoles)) {
        const sanitizedRoles: UserRole[] = Array.from(
          new Set<UserRole>(
            (body.allowedRoles as unknown[])
              .map((r: unknown) => String(r || "").trim())
              .filter((r: string): r is UserRole => VALID_USER_ROLE_SET.has(r))
          )
        );
        existingEntry.allowedRoles = sanitizedRoles;
      }

      if (body.limits && typeof body.limits === "object" && !Array.isArray(body.limits)) {
        const nextLimits: ModuleEntityStatusLimits = {
          ...(existingEntry.limits || {}),
        };
        const rawLimits = body.limits as Record<string, unknown>;
        const entries = Object.entries(rawLimits).slice(0, 12);
        for (const [rawSectionKey, rawSectionVal] of entries) {
          const cleanSectionKey = String(rawSectionKey || "").trim().slice(0, 48);
          if (!isSafeConfigKey(cleanSectionKey)) continue;
          const sanitizedSection = sanitizeStatusLimitsRecord(rawSectionVal);
          if (sanitizedSection !== undefined) {
            nextLimits[cleanSectionKey] = sanitizedSection;
          }
        }
        existingEntry.limits = nextLimits;
      }

      const nextConfigs: AgencyModuleConfigsMap = {
        ...existingMap,
        [modId]: existingEntry,
      };

      await TenantResolutionService.updateTenantSettingsAsync(tenantId, {
        agencyModuleConfigs: nextConfigs,
      });

      res.json(
        createSuccessResponse({
          agencyModuleConfigs: nextConfigs,
          moduleConfig: existingEntry,
        })
      );
    } catch (error: any) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(
          createErrorResponse(
            "INTERNAL_ERROR",
            error?.message || "Eroare la salvarea configurării modulului."
          )
        );
    }
  }
);

async function buildStaffLookupByTenantAsync(
  tenantId: string
): Promise<Map<string, Record<string, any>>> {
  const lookup = new Map<string, Record<string, any>>();
  try {
    const staffRows = await CrmTenantStoreService.list(tenantId, "staff");
    for (const row of staffRows) {
      if (!row || typeof row !== "object") continue;
      const uid = String((row as any).userId || "").trim();
      const email = String((row as any).email || "").toLowerCase().trim();
      if (uid) lookup.set(`uid:${uid}`, row as Record<string, any>);
      if (email) lookup.set(`email:${email}`, row as Record<string, any>);
    }
  } catch {
    // Non-fatal enrichment
  }
  return lookup;
}

function formatTenantMemberPayload(
  m: any,
  staffLookup?: Map<string, Record<string, any>>
) {
  const uidKey = m?.userId ? `uid:${String(m.userId).trim()}` : "";
  const emailKey = m?.email ? `email:${String(m.email).toLowerCase().trim()}` : "";
  const linkedStaff =
    (uidKey ? staffLookup?.get(uidKey) : undefined) ||
    (emailKey ? staffLookup?.get(emailKey) : undefined);

  const staffId =
    normalizeStaffCode(m?.staffId) ||
    normalizeStaffCode(linkedStaff?.staffId) ||
    normalizeStaffCode(linkedStaff?.personalId) ||
    "";

  return {
    id: m.id,
    userId: m.userId,
    staffId,
    name: m.name,
    firstName: m.firstName || "",
    lastName: m.lastName || "",
    phone: m.phone || "",
    photoURL: sanitizeSafeMemberUrl(m.photoURL || linkedStaff?.photoURL || ""),
    email: m.email,
    role: m.role,
    status: m.status,
    startDate: m.startDate || linkedStaff?.startDate || "",
    endDate: m.endDate || linkedStaff?.endDate || "",
    contractType: String(m.contractType ?? linkedStaff?.contractType ?? "").trim(),
    contractFileUrl: sanitizeSafeMemberUrl(m.contractFileUrl ?? linkedStaff?.contractFileUrl ?? ""),
    contractFileKey: String(m.contractFileKey ?? linkedStaff?.contractFileKey ?? "").trim(),
    contractFileName: String(m.contractFileName ?? linkedStaff?.contractFileName ?? "").trim(),
    contractIds: sanitizeContractRefs(
      Array.isArray(m.contractIds) && m.contractIds.length > 0
        ? m.contractIds
        : linkedStaff?.contractIds
    ),
    commissionType: String(m.commissionType ?? linkedStaff?.commissionType ?? "").trim(),
    commissionValue: String(m.commissionValue ?? linkedStaff?.commissionValue ?? "").trim(),
    commissionNotes: String(m.commissionNotes ?? linkedStaff?.commissionNotes ?? "").trim(),
    isPendingInvite: Boolean(m.isPendingInvite),
    invitedByEmail: m.invitedByEmail,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
  };
}

/**
 * Protected: Lists members of the authenticated user's agency directly from Firestore.
 * - Default: returns active members (used by CRM agent pickers).
 * - `?includeAll=true` (Administrator / Manager / Back Office): returns all bound members AND pending invitations.
 */
tenantRouter.get("/members", requireTenantContext, async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    const tenantId = req.tenantContext!.tenantId;
    const includeAll =
      String(req.query.includeAll || "").toLowerCase() === "true" &&
      canManageAgencyMembersRole(req.membership?.role || req.tenantContext?.role);

    if (includeAll) {
      const [allEntries, staffLookup] = await Promise.all([
        TenantMembershipService.listTenantMembersWithInvitesAsync(tenantId),
        buildStaffLookupByTenantAsync(tenantId),
      ]);
      const formatted = allEntries.map((m) => formatTenantMemberPayload(m, staffLookup));
      res.json(createSuccessResponse(formatted));
      return;
    }

    const [activeRaw, staffLookup] = await Promise.all([
      TenantMembershipService.listTenantMembersAsync(tenantId),
      buildStaffLookupByTenantAsync(tenantId),
    ]);
    const members = activeRaw
      .filter((m) => m.status === "active")
      .map((m) => formatTenantMemberPayload(m, staffLookup));
    res.json(createSuccessResponse(members));
  } catch (err: any) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }
    const status = typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || "Eroare la citirea echipei agenției."));
  }
});

/**
 * Protected: Persists a new member invitation directly into Cloud Firestore (`/tenants/{tenantId}/invites/{email}`).
 * Restricted to Administrator, Manager, or Back Office.
 */
tenantRouter.post(
  "/members/invite",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  requireQuota("agents", 1),
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const actor = req.membership!;
      const email = String(req.body?.email || "").trim().toLowerCase();
      const firstName = String(req.body?.firstName || "").trim();
      const lastName = String(req.body?.lastName || "").trim();
      const combinedName = [firstName, lastName].filter(Boolean).join(" ");
      const name =
        combinedName ||
        String(req.body?.name || "").trim() ||
        (email.includes("@") ? email.split("@")[0] : "");
      const phone = String(req.body?.phone || "").trim();
      const startDate = normalizeOptionalIsoDate(req.body?.startDate);
      const endDate = normalizeOptionalIsoDate(req.body?.endDate);
      const role = normalizeUserRole(req.body?.role || "agent");

      const validator = inviteTenantMemberValidator();
      const validation = validator.validate({
        email,
        name,
        firstName,
        lastName,
        phone,
        startDate,
        endDate,
        role: role as any,
      });
      if (!validation.isValid) {
        const firstValidationError = Object.values(validation.errors)[0];
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              firstValidationError || "Date de invitație invalide.",
              validation.errors
            )
          );
        return;
      }

      const invited = await TenantMembershipService.inviteMemberAsync(actor, {
        email,
        name,
        firstName,
        lastName,
        phone,
        startDate,
        endDate,
        role: role as any,
      });

      res.status(201).json(
        createSuccessResponse({
          id: invited.id,
          userId: invited.userId,
          name: invited.name,
          firstName: invited.firstName || "",
          lastName: invited.lastName || "",
          phone: invited.phone || "",
          email: invited.email,
          role: invited.role,
          status: invited.status,
          startDate: invited.startDate || "",
          endDate: invited.endDate || "",
          isPendingInvite: Boolean(invited.isPendingInvite),
          invitedByEmail: invited.invitedByEmail,
          createdAt: invited.createdAt,
          updatedAt: invited.updatedAt,
        })
      );
    } catch (error: any) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", error?.message || "Eroare la salvarea invitației în baza de date."));
    }
  }
);

/**
 * Protected: Fetches a single member's complete profile for the Agency Admin edit/detail page.
 */
tenantRouter.get(
  "/members/:memberId",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const tenantId = req.tenantContext!.tenantId;
      const [member, staffLookup] = await Promise.all([
        TenantMembershipService.getMemberByIdentifierAsync(tenantId, req.params.memberId),
        buildStaffLookupByTenantAsync(tenantId),
      ]);
      if (!member) {
        res.status(404).json(createErrorResponse("NOT_FOUND", "Membrul solicitat nu a fost găsit în agenție."));
        return;
      }
      res.json(createSuccessResponse(formatTenantMemberPayload(member, staffLookup)));
    } catch (error: any) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", error?.message || "Eroare la încărcarea membrului."));
    }
  }
);

/**
 * Protected: Uploads and optimizes a member avatar image within the authenticated tenant.
 */
tenantRouter.post(
  "/members/:memberId/photo",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const ctx = req.tenantContext!;
      const actor = req.membership!;
      const tenantId = ctx.tenantId;
      const target = await TenantMembershipService.getMemberByIdentifierAsync(
        tenantId,
        req.params.memberId
      );
      if (!target) {
        res.status(404).json(createErrorResponse("NOT_FOUND", "Membrul solicitat nu a fost găsit."));
        return;
      }

      const actorEmail = (actor.email || "").toLowerCase().trim();
      const targetEmail = (target.email || "").toLowerCase().trim();
      const isSelf =
        target.userId === actor.userId || (Boolean(actorEmail) && targetEmail === actorEmail);
      if (!isSelf && !canModifyTargetMember(actor.role, target.role, false)) {
        res
          .status(403)
          .json(createErrorResponse("FORBIDDEN", "Doar un Administrator poate modifica fotografia unui Administrator."));
        return;
      }

      const raw = req.body?.dataUrl || req.body?.base64;
      if (!raw || typeof raw !== "string") {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Lipsește fișierul imagine pentru fotografie."));
        return;
      }

      let base64Data = raw.trim();
      const dataUrlMatch = base64Data.match(/^data:([A-Za-z0-9.+\/-]+);base64,(.+)$/);
      if (dataUrlMatch) {
        base64Data = dataUrlMatch[2];
      }

      const rawBuffer = Buffer.from(base64Data, "base64");
      if (rawBuffer.length === 0 || rawBuffer.length > 8 * 1024 * 1024) {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Dimensiunea fotografiei trebuie să fie maxim 8 MB."));
        return;
      }

      const detected = detectImageMagicBytes(rawBuffer);
      if (!detected) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Format imagine nesuportat. Încărcați un fișier PNG, WebP, JPG sau GIF valid."
            )
          );
        return;
      }

      let outBuffer: Buffer = rawBuffer;
      let outMime = detected.mime;
      let outExt = detected.ext;
      try {
        const sharpMod = await import("sharp");
        const sharpFn = sharpMod.default;
        outBuffer = await sharpFn(rawBuffer)
          .rotate()
          .resize({ width: 400, height: 400, fit: "cover", position: "attention" })
          .webp({ quality: 88 })
          .toBuffer();
        outMime = "image/webp";
        outExt = "webp";
      } catch {
        // Keep validated original buffer if sharp fails
      }

      const contentHash = crypto.createHash("sha256").update(outBuffer).digest("hex").slice(0, 16);
      const fileName = `member_avatar_${contentHash}.${outExt}`;

      const storedMeta = await CloudStorageService.uploadObject({
        tenantId,
        entityType: "general",
        entityId: "branding",
        fileName,
        buffer: outBuffer,
        declaredMimeType: outMime,
        visibility: "public_listing",
        uploadedByUserId: ctx.userId,
        isImageOnly: true,
      });

      const publicUrl = storedMeta.publicUrl || `/api/storage/media/${storedMeta.objectKey}`;
      res.status(201).json(createSuccessResponse({ url: publicUrl }));
    } catch (error: any) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", error?.message || "Eroare la încărcarea fotografiei."));
    }
  }
);

/**
 * Protected: Updates a member's full profile (firstName, lastName, phone, email, photoURL, role,
 * status, startDate, endDate, contract, commission), automatically suspends past endDate, and syncs staff.
 */
tenantRouter.put(
  "/members/:memberId",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const actor = req.membership!;
      const body = req.body || {};
      const payload = {
        firstName: String(body.firstName || "").trim(),
        lastName: String(body.lastName || "").trim(),
        email: String(body.email || "").trim().toLowerCase(),
        phone: String(body.phone || "").trim(),
        ...(body.photoURL !== undefined ? { photoURL: sanitizeSafeMemberUrl(body.photoURL) } : {}),
        role: normalizeUserRole(body.role || "agent"),
        status: body.status ? (String(body.status).trim() as any) : undefined,
        startDate: normalizeOptionalIsoDate(body.startDate),
        endDate: normalizeOptionalIsoDate(body.endDate),
        ...(body.contractType !== undefined ? { contractType: String(body.contractType || "").trim().slice(0, 80) } : {}),
        ...(body.contractFileUrl !== undefined ? { contractFileUrl: sanitizeSafeMemberUrl(body.contractFileUrl) } : {}),
        ...(body.contractFileKey !== undefined ? { contractFileKey: String(body.contractFileKey || "").trim().slice(0, 500) } : {}),
        ...(body.contractFileName !== undefined ? { contractFileName: String(body.contractFileName || "").trim().slice(0, 240) } : {}),
        ...(body.contractIds !== undefined ? { contractIds: sanitizeContractRefs(body.contractIds) } : {}),
        ...(body.commissionType !== undefined ? { commissionType: String(body.commissionType || "").trim().slice(0, 80) } : {}),
        ...(body.commissionValue !== undefined ? { commissionValue: String(body.commissionValue || "").trim().slice(0, 120) } : {}),
        ...(body.commissionNotes !== undefined ? { commissionNotes: String(body.commissionNotes || "").trim().slice(0, 2000) } : {}),
      };

      const validator = updateMembershipProfileValidator();
      const validation = validator.validate(payload);
      if (!validation.isValid) {
        const firstValidationError = Object.values(validation.errors)[0];
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              firstValidationError || "Date de profil invalide.",
              validation.errors
            )
          );
        return;
      }

      const updated = await TenantMembershipService.updateMemberProfileAsync(
        actor,
        req.params.memberId,
        payload
      );
      const staffLookup = await buildStaffLookupByTenantAsync(req.tenantContext!.tenantId);

      res.json(createSuccessResponse(formatTenantMemberPayload(updated, staffLookup)));
    } catch (error: any) {
      logger.warn("PUT /api/tenant/members/:memberId failed", {
        module: "tenant-router",
        action: "update_member_profile",
        tenantId: req.tenantContext?.tenantId,
        actorUserId: req.membership?.userId,
        targetMemberId: req.params.memberId,
        statusCode: error instanceof AppError ? error.statusCode : 500,
        code: error instanceof AppError ? error.code : "INTERNAL_ERROR",
        reason: error?.message || String(error),
      });
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", error?.message || "Eroare la actualizarea membrului."));
    }
  }
);

/**
 * Protected: Cancels/deletes a pending invitation from Cloud Firestore.
 */
tenantRouter.delete(
  "/members/invites/:email",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    try {
      const actor = req.membership!;
      const email = req.params.email;
      await TenantMembershipService.revokeInviteAsync(actor, email);
      res.json(createSuccessResponse({ deleted: true, email: decodeURIComponent(email).toLowerCase() }));
    } catch (error: any) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", error?.message || "Eroare la anularea invitației."));
    }
  }
);

/**
 * Protected: Permanently deletes a tenant member (and any linked invite/staff records).
 */
tenantRouter.delete(
  "/members/:memberId",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    try {
      const actor = req.membership!;
      const result = await TenantMembershipService.deleteMemberAsync(actor, req.params.memberId);
      res.json(createSuccessResponse(result));
    } catch (error: any) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", error?.message || "Eroare la ștergerea membrului."));
    }
  }
);

/**
 * Protected: Lists leads strictly scoped to the authenticated tenant directly from Firestore.
 */
tenantRouter.get(
  "/leads",
  requireTenantContext,
  requireAnyModule(["mod_rentals", "mod_sales", "mod_leads"]),
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const items = await CrmTenantStoreService.list(tenantId, "leads");
      res.json(createSuccessResponse(items, { total: items.length, tenantId }));
    } catch (err: any) {
      const status = typeof err?.statusCode === "number" ? err.statusCode : 500;
      res
        .status(status)
        .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || String(err)));
    }
  }
);

/**
 * Protected: Creates a lead strictly bound to the authenticated tenant in Cloud Firestore.
 */
tenantRouter.post(
  "/leads",
  requireTenantContext,
  requireAnyModule(["mod_rentals", "mod_sales", "mod_leads"]),
  requireQuota("leads", 1),
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const userId = req.tenantContext!.userId;
      const { id, title, price, zone, status, url } = req.body;

      const created = await CrmTenantStoreService.create(
        tenantId,
        "leads",
        {
          ...(id ? { id } : {}),
          title: title || "Proprietate nouă",
          price: price || "Nespecificat",
          zone: zone || "Zonă centrală",
          status: status || "Lead-uri",
          url: url || "",
        },
        userId
      );

      // Increment quota usage durably in Cloud Firestore
      await QuotaService.consumeQuotaAsync(tenantId, "leads", 1);

      res.status(201).json(createSuccessResponse(created, { tenantId }));
    } catch (err: any) {
      res.status(500).json(createErrorResponse("INTERNAL_ERROR", err?.message || String(err)));
    }
  }
);

/**
 * Protected: Retrieves a single lead directly from Cloud Firestore.
 */
tenantRouter.get(
  "/leads/:id",
  requireTenantContext,
  requireAnyModule(["mod_rentals", "mod_sales", "mod_leads"]),
  async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const lead = await CrmTenantStoreService.getById(tenantId, "leads", req.params.id);
    if (!lead) {
      res.status(404).json(createErrorResponse("NOT_FOUND", "Lead-ul solicitat nu a fost găsit în agenție."));
      return;
    }
    res.json(createSuccessResponse(lead, { tenantId }));
  } catch (err: any) {
    res.status(500).json(createErrorResponse("INTERNAL_ERROR", err?.message || String(err)));
  }
});

/**
 * Protected: Updates role of a tenant member permanently in Firestore.
 */
tenantRouter.post(
  "/members/:userId/role",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const actor = req.membership!;
      const targetUserId = req.params.userId;
      const { newRole } = req.body;

      const validator = updateMembershipRoleValidator();
      const validation = validator.validate({ targetUserId, newRole });
      if (!validation.isValid) {
        res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Date invalide", validation.errors));
        return;
      }

      const updated = await TenantMembershipService.updateMemberRoleAsync(
        actor,
        targetUserId,
        newRole
      );
      res.json(createSuccessResponse(updated));
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res.status(500).json(createErrorResponse("INTERNAL_ERROR", "Eroare la actualizarea rolului."));
    }
  }
);

/**
 * Protected: Updates status of a tenant member permanently in Firestore.
 */
tenantRouter.post(
  "/members/:userId/status",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const actor = req.membership!;
      const targetUserId = req.params.userId;
      const { newStatus } = req.body;

      const validator = updateMembershipStatusValidator();
      const validation = validator.validate({ targetUserId, newStatus });
      if (!validation.isValid) {
        res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Date invalide", validation.errors));
        return;
      }

      const updated = await TenantMembershipService.updateMemberStatusAsync(
        actor,
        targetUserId,
        newStatus
      );
      res.json(createSuccessResponse(updated));
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json(createErrorResponse(error.code, error.message));
        return;
      }
      res.status(500).json(createErrorResponse("INTERNAL_ERROR", "Eroare la actualizarea statusului."));
    }
  }
);

/**
 * Protected: Retrieves the subscription and entitlement details strictly for the authenticated agency.
 * Cross-tenant access is architecturally impossible because tenantId is sourced from verified TenantContext.
 */
tenantRouter.get("/subscription", requireTenantContext, async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    await QuotaService.hydrateTenantStateAsync(tenantId);
    const entitlements = QuotaService.getTenantEntitlements(tenantId);
    res.json(createSuccessResponse(entitlements));
  } catch (err: any) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }
    res.status(500).json(createErrorResponse("INTERNAL_ERROR", "Eroare la obținerea abonamentului agenției."));
  }
});

/**
 * Protected: Returns active subscription plans, sellable modules catalog, and billing provider status
 * for the Agency Admin self-service modular subscription configurator.
 */
tenantRouter.get("/subscription/catalog", requireTenantContext, async (_req: Request, res: Response) => {
  try {
    const plans = PlanService.listPlans("active");
    const primarySet = new Set<string>(PRIMARY_SELLABLE_MODULE_IDS);
    const modules = ModuleCatalogService.getAllModules()
      .filter((m) => m.isActive && primarySet.has(m.id))
      .sort((a, b) => a.displayOrder - b.displayOrder);
    const providerStatus = BillingManager.getProviderStatus();

    res.json(
      createSuccessResponse({
        plans,
        modules,
        providerStatus,
      })
    );
  } catch (err: any) {
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la încărcarea catalogului de abonamente."));
  }
});

/**
 * Protected: Initiates a checkout session for upgrading or customizing the agency subscription.
 * Supports BOTH predefined plans (`selectionMode: "plan"`) AND bespoke modular combinations (`selectionMode: "custom"`).
 * Pricing is strictly computed server-side (never trusted from the client).
 * Restricted strictly to Administrator.
 */
tenantRouter.post(
  "/subscription/checkout",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const rawMode = req.body?.selectionMode === "custom" ? "custom" : "plan";
      const billingInterval: BillingInterval = req.body?.billingInterval === "year" ? "year" : "month";
      const existingSub = await SubscriptionRepository.findByTenantIdAsync(tenantContext.tenantId);
      const liveUsage = QuotaService.getUsage(tenantContext.tenantId);
      const minRequiredSeats = Math.max(1, liveUsage.agents);

      const requestedSeatsRaw =
        req.body?.seatCount !== undefined
          ? Math.round(Number(req.body.seatCount))
          : Math.max(minRequiredSeats, Number(existingSub?.seatCount || minRequiredSeats));

      if (!Number.isFinite(requestedSeatsRaw) || requestedSeatsRaw < 1 || requestedSeatsRaw > 500) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Numărul de locuri (agenți) trebuie să fie un număr întreg între 1 și 500."
            )
          );
        return;
      }

      if (requestedSeatsRaw < minRequiredSeats) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              `Aveți ${liveUsage.agents} agenți activi. Selectați cel puțin ${minRequiredSeats} locuri sau suspendați mai întâi conturile inactive.`
            )
          );
        return;
      }

      const seatCount = requestedSeatsRaw;
      const appOrigin = `${req.protocol}://${req.get("host") || "localhost:3000"}`;
      const successUrl = `${appOrigin}/agency/admin/subscription?session=success`;
      const cancelUrl = `${appOrigin}/agency/admin/subscription?session=cancelled`;

      if (rawMode === "custom") {
        const rawModules: unknown[] = Array.isArray(req.body?.customModules) ? req.body.customModules : [];
        const primarySet = new Set<string>(PRIMARY_SELLABLE_MODULE_IDS);
        const validRequested = Array.from(
          new Set(
            rawModules.filter(
              (m): m is ModuleId => isValidModuleId(m) && primarySet.has(m)
            )
          )
        );

        const paidModules = validRequested.filter((id) => !CORE_FREE_MODULES.includes(id));
        if (paidModules.length === 0) {
          res
            .status(400)
            .json(
              createErrorResponse(
                "VALIDATION_ERROR",
                "Selectați cel puțin un modul plătit pentru pachetul personalizat."
              )
            );
          return;
        }

        const multiplier = billingInterval === "year" ? 10 : 1; // 2 luni gratuite la facturare anuală
        const lineItems: Array<{ name: string; description?: string; unitAmount: number; quantity: number }> = [];
        let unitMonthlySum = 0;

        for (const modId of paidModules) {
          const def = ModuleCatalogService.getModuleById(modId);
          if (!def || !def.isActive) {
            res
              .status(400)
              .json(createErrorResponse("VALIDATION_ERROR", `Modulul "${modId}" nu este disponibil.`));
            return;
          }
          const monthlyPrice = Number(def.addonPriceMonthly || 0);
          const intervalUnitPrice = Math.round(monthlyPrice * multiplier * 100) / 100;
          if (intervalUnitPrice > 0) {
            lineItems.push({
              name: `${def.name} (per agent)`,
              description: def.description,
              unitAmount: intervalUnitPrice,
              quantity: seatCount,
            });
            unitMonthlySum += monthlyPrice;
          }
        }

        const breakdown = computePerSeatBillingBreakdown({
          unitPriceMonthly: unitMonthlySum,
          billingInterval,
          seatCount,
          vatRate: DEFAULT_VAT_RATE,
          currency: "EUR",
        });

        const effectiveSelectedModules: ModuleId[] = Array.from(
          new Set<ModuleId>([...CORE_FREE_MODULES, ...paidModules])
        );

        const checkout = await BillingManager.createCheckoutSession({
          tenantId: tenantContext.tenantId,
          agencyName: tenantContext.tenantName,
          customerEmail: tenantContext.userEmail,
          planId: existingSub?.planId || "plan_start",
          planDisplayName: `Pachet Modular Custom (${paidModules.length} module × ${seatCount} ${seatCount === 1 ? "agent" : "agenți"})`,
          selectionMode: "custom",
          customModules: effectiveSelectedModules,
          seatCount,
          vatRate: breakdown.vatRate,
          vatAmount: breakdown.vatAmount,
          lineItems,
          providerCustomerId: existingSub?.providerCustomerId || null,
          amount: breakdown.subtotalNet,
          currency: "EUR",
          billingInterval,
          successUrl,
          cancelUrl,
        });

        res.json(createSuccessResponse({ ...checkout, billingBreakdown: breakdown }));
        return;
      }

      // Predefined per-agent tier checkout (START / BASIC / PRO / EXPERT)
      const planId = String(req.body?.planId || "").trim();
      if (!planId) {
        res.status(400).json(createErrorResponse("VALIDATION_ERROR", "ID-ul planului este obligatoriu."));
        return;
      }

      const plan = PlanService.getPlanById(planId);
      if (plan.status !== "active") {
        res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Planul selectat nu mai este activ."));
        return;
      }

      const breakdown = computePerSeatBillingBreakdown({
        unitPriceMonthly: plan.priceMonthly,
        unitPriceAnnual: plan.priceAnnual,
        billingInterval,
        seatCount,
        vatRate: plan.vatRate ?? DEFAULT_VAT_RATE,
        currency: plan.currency,
      });

      const checkout = await BillingManager.createCheckoutSession({
        tenantId: tenantContext.tenantId,
        agencyName: tenantContext.tenantName,
        customerEmail: tenantContext.userEmail,
        planId: plan.id,
        planDisplayName: `Abonament ${plan.displayName} (${seatCount} ${seatCount === 1 ? "agent" : "agenți"})`,
        selectionMode: "plan",
        seatCount,
        vatRate: breakdown.vatRate,
        vatAmount: breakdown.vatAmount,
        providerCustomerId: existingSub?.providerCustomerId || null,
        lineItems: [
          {
            name: `Pachet ${plan.displayName} — licență per agent`,
            description: plan.description,
            unitAmount: breakdown.unitPriceForInterval,
            quantity: seatCount,
          },
        ],
        amount: breakdown.subtotalNet,
        currency: plan.currency,
        billingInterval,
        successUrl,
        cancelUrl,
      });

      res.json(createSuccessResponse({ ...checkout, billingBreakdown: breakdown }));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la inițierea sesiunii de plată."));
    }
  }
);

/**
 * Protected (Dev/Mock Mode Only): Completes a simulated checkout redirect so Agency Admins can test
 * predefined per-agent tiers and modular custom bundles end-to-end when STRIPE_SECRET_KEY is not configured.
 */
tenantRouter.post(
  "/subscription/checkout/complete",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const sessionId = String(req.body?.sessionId || `sim_${Date.now()}`).trim();
      const selectionMode: "plan" | "custom" = req.body?.selectionMode === "custom" ? "custom" : "plan";
      const planId = String(req.body?.planId || "plan_pro").trim();
      const billingInterval: BillingInterval = req.body?.billingInterval === "year" ? "year" : "month";
      const rawSeatCount = req.body?.seatCount !== undefined ? Number(req.body.seatCount) : undefined;
      const seatCount =
        typeof rawSeatCount === "number" && Number.isFinite(rawSeatCount) && rawSeatCount >= 1
          ? Math.min(500, Math.round(rawSeatCount))
          : undefined;
      const rawModules: unknown[] = Array.isArray(req.body?.customModules) ? req.body.customModules : [];
      const customModules = Array.from(
        new Set(rawModules.filter((m): m is ModuleId => isValidModuleId(m)))
      );

      const result = await BillingManager.completeMockCheckoutAsync({
        tenantId: tenantContext.tenantId,
        sessionId,
        selectionMode,
        planId,
        customModules,
        billingInterval,
        seatCount,
        actorEmail: tenantContext.userEmail,
      });

      const entitlements = QuotaService.getTenantEntitlements(tenantContext.tenantId);
      res.json(
        createSuccessResponse({
          actionTaken: result.actionTaken,
          entitlements,
        })
      );
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(400)
        .json(createErrorResponse("VALIDATION_ERROR", err?.message || "Eroare la finalizarea simulată a abonamentului."));
    }
  }
);

/**
 * Protected: Generates a customer billing portal link.
 */
tenantRouter.post(
  "/subscription/portal",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const existingSub = await SubscriptionRepository.findByTenantIdAsync(tenantContext.tenantId);
      const appOrigin = `${req.protocol}://${req.get("host") || "localhost:3000"}`;

      const portal = await BillingManager.createCustomerPortalSession({
        tenantId: tenantContext.tenantId,
        customerEmail: tenantContext.userEmail,
        providerCustomerId: existingSub?.providerCustomerId || undefined,
        returnUrl: `${appOrigin}/agency/admin/subscription`,
      });

      res.json(createSuccessResponse(portal));
    } catch (err: any) {
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la deschiderea portalului de facturare."));
    }
  }
);

/**
 * Protected: Self-service seat scaling for Agency Admins (1..500, cannot drop below active agent count).
 */
tenantRouter.patch(
  "/subscription/seats",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const requestedSeatCount = Number(req.body?.seatCount);
      await SubscriptionLifecycleService.updateSeatCountAsync(
        tenantContext.tenantId,
        requestedSeatCount,
        tenantContext.userEmail
      );
      const entitlements = QuotaService.getTenantEntitlements(tenantContext.tenantId);
      res.json(createSuccessResponse({ entitlements }));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la actualizarea locurilor de agenți."));
    }
  }
);

/**
 * Protected: Schedules subscription cancellation at the end of the current billing period.
 */
tenantRouter.post(
  "/subscription/cancel",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const reason = typeof req.body?.reason === "string" ? req.body.reason : undefined;
      const result = await SubscriptionLifecycleService.scheduleCancellationAsync(
        tenantContext.tenantId,
        reason,
        tenantContext.userEmail
      );
      const entitlements = QuotaService.getTenantEntitlements(tenantContext.tenantId);
      res.json(
        createSuccessResponse({
          syncedWithStripe: result.syncedWithStripe,
          entitlements,
        })
      );
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la programarea anulării abonamentului."));
    }
  }
);

/**
 * Protected: Reactivates automatic renewal for a subscription scheduled to cancel at period end.
 */
tenantRouter.post(
  "/subscription/reactivate",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const result = await SubscriptionLifecycleService.reactivateSubscriptionAsync(
        tenantContext.tenantId,
        tenantContext.userEmail
      );
      const entitlements = QuotaService.getTenantEntitlements(tenantContext.tenantId);
      res.json(
        createSuccessResponse({
          syncedWithStripe: result.syncedWithStripe,
          entitlements,
        })
      );
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la reactivarea reînnoirii automate."));
    }
  }
);

/**
 * Protected: Returns subdomain, custom domain, and live DNS verification instructions for the agency.
 */
tenantRouter.get(
  "/domain",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      await TenantResolutionService.hydrateSingleTenantFromFirestore(tenantId, 0);
      const rawHost =
        (req.headers["x-forwarded-host"] as string) ||
        (req.headers.host as string) ||
        req.hostname ||
        "";
      const summary = DomainVerificationService.getAgencyDomainSummary(tenantId, rawHost);
      res.json(createSuccessResponse(summary));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res.status(500).json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la încărcarea setărilor de domeniu."));
    }
  }
);

/**
 * Protected: Live cross-agency uniqueness check for a candidate platform subdomain.
 */
tenantRouter.get(
  "/domain/subdomain/check",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const rawSubdomain = typeof req.query.subdomain === "string" ? req.query.subdomain : "";
      const rawHost =
        (req.headers["x-forwarded-host"] as string) ||
        (req.headers.host as string) ||
        req.hostname ||
        "";

      const result = await DomainVerificationService.checkAgencySubdomainAvailabilityAsync(
        tenantContext.tenantId,
        rawSubdomain,
        rawHost
      );
      res.json(createSuccessResponse(result));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la verificarea disponibilității subdomeniului."));
    }
  }
);

/**
 * Protected: Updates the agency's platform subdomain with strict uniqueness enforcement across all agencies.
 */
tenantRouter.put(
  "/domain/subdomain",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const rawSubdomain = typeof req.body?.subdomain === "string" ? req.body.subdomain : "";
      const rawHost =
        (req.headers["x-forwarded-host"] as string) ||
        (req.headers.host as string) ||
        req.hostname ||
        "";

      const summary = await DomainVerificationService.updateAgencySubdomainAsync(
        tenantContext.tenantId,
        rawSubdomain,
        tenantContext.userEmail,
        rawHost
      );
      res.json(createSuccessResponse(summary));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res
        .status(500)
        .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la actualizarea subdomeniului platformei."));
    }
  }
);

/**
 * Protected: Configures or removes the agency's custom domain (always starts unverified until DNS check passes).
 */
tenantRouter.put(
  "/domain/custom",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const rawHost =
        (req.headers["x-forwarded-host"] as string) ||
        (req.headers.host as string) ||
        req.hostname ||
        "";
      const customDomain = typeof req.body?.customDomain === "string" ? req.body.customDomain : null;

      const summary = await DomainVerificationService.setAgencyCustomDomainAsync(
        tenantContext.tenantId,
        customDomain,
        tenantContext.userEmail,
        rawHost
      );
      res.json(createSuccessResponse(summary));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res.status(500).json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la salvarea domeniului personalizat."));
    }
  }
);

/**
 * Protected: Runs real-time DNS CNAME/TXT verification for the agency's configured custom domain.
 */
tenantRouter.post(
  "/domain/verify",
  requireTenantContext,
  requireRole(FULL_ADMIN_ROLES),
  async (req: Request, res: Response) => {
    try {
      const tenantContext = req.tenantContext!;
      const rawHost =
        (req.headers["x-forwarded-host"] as string) ||
        (req.headers.host as string) ||
        req.hostname ||
        "";

      const result = await DomainVerificationService.verifyAgencyCustomDomainAsync(
        tenantContext.tenantId,
        {
          forceVerify: false,
          actorEmail: tenantContext.userEmail,
          requestHost: rawHost,
        }
      );
      res.json(createSuccessResponse(result));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      res.status(500).json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la verificarea DNS a domeniului."));
    }
  }
);


