import { Router, type Request, type Response } from "express";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import { AppError } from "../../src/core/errors/app_error";
import { PortalCredentialsService } from "../../src/core/portals/svc_portal-credentials";
import { PortalPublishingOrchestrator } from "../../src/core/portals/svc_portal-orchestrator";
import { PlatformPortalAvailabilityService } from "../../src/core/portals/svc_platform-portals";
import { TransactionalOutboxService } from "../../src/core/jobs/svc_transactional-outbox";
import { logger } from "../../src/core/logger/logger";
import { getPortalCatalogEntry } from "../../src/core/portals/cfg_portal-catalog";
import type {
  PortalConnectionMetadata,
  PortalCredentialsPayload,
} from "../../src/core/portals/typ_portal-provider";

const PORTAL_ADMIN_ROLES = new Set(["administrator", "agency_owner", "agency_admin", "platform_admin"]);
const SECRET_CREDENTIAL_KEYS = new Set([
  "apiKey",
  "clientSecret",
  "password",
  "secret",
  "token",
  "accessToken",
  "refreshToken",
]);

function getProviderSecretSchema(providerId: string): {
  requiredSecretKeys: string[];
  allSecretKeys: string[];
} {
  const entry = getPortalCatalogEntry(providerId);
  if (!entry) {
    return { requiredSecretKeys: [], allSecretKeys: Array.from(SECRET_CREDENTIAL_KEYS) };
  }
  const allSecretKeys = entry.credentialFields.filter((f) => f.secret).map((f) => f.key);
  const requiredSecretKeys = entry.credentialFields
    .filter((f) => f.secret && f.required)
    .map((f) => f.key);
  return { requiredSecretKeys, allSecretKeys };
}

function buildNonSecretSettings(params: {
  existingSettings?: Record<string, string | number | boolean>;
  explicitSettings?: Record<string, string | number | boolean>;
  credentials?: PortalCredentialsPayload;
}): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {
    ...(params.existingSettings || {}),
    ...(params.explicitSettings || {}),
  };
  if (params.credentials) {
    // Recompute __has_<secretKey> flags strictly from the actual merged credentials
    for (const secretKey of SECRET_CREDENTIAL_KEYS) {
      if (`__has_${secretKey}` in out) {
        out[`__has_${secretKey}`] = false;
      }
    }
    for (const [key, val] of Object.entries(params.credentials)) {
      if (val === undefined) continue;
      if (SECRET_CREDENTIAL_KEYS.has(key)) {
        out[`__has_${key}`] = Boolean(String(val).trim());
      } else if (
        typeof val === "string" ||
        typeof val === "number" ||
        typeof val === "boolean"
      ) {
        out[key] = val;
      }
    }
  }
  return out;
}

function isPortalAdmin(req: Request): boolean {
  const role = String(req.tenantContext?.role || "").toLowerCase();
  return PORTAL_ADMIN_ROLES.has(role);
}

function resolveRequestPublicBaseUrl(req: Request): string {
  const configured = String(
    process.env.PUBLIC_MEDIA_BASE_URL ||
      process.env.PLATFORM_PUBLIC_URL ||
      process.env.PUBLIC_APP_URL ||
      ""
  )
    .trim()
    .replace(/\/+$/, "");
  if (configured) return configured;

  const forwardedProto = req.headers["x-forwarded-proto"];
  const proto =
    typeof forwardedProto === "string"
      ? forwardedProto.split(",")[0].trim()
      : req.secure
        ? "https"
        : req.protocol || "https";
  const rawHost = req.headers["x-forwarded-host"] || req.get("host") || "";
  const cleanHost = (Array.isArray(rawHost) ? rawHost[0] : rawHost).trim();
  if (!cleanHost) return "";
  const isLocal = cleanHost.includes("localhost") || cleanHost.includes("127.0.0.1");
  return `${isLocal ? proto : "https"}://${cleanHost}`;
}

function handlePortalRouteError(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
    return;
  }
  const msg = err instanceof Error ? err.message : fallbackMessage;
  res.status(500).json(createErrorResponse("INTERNAL_ERROR", msg));
}

function sanitizeCredentialsInput(raw: unknown): PortalCredentialsPayload | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: PortalCredentialsPayload = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 20);
  for (const [k, v] of entries) {
    if (!/^[a-zA-Z0-9_.\-]{1,64}$/.test(k)) continue;
    if (typeof v === "string") {
      const trimmed = v.trim();
      if (trimmed.length > 0) {
        out[k] = trimmed.slice(0, 2048);
      } else if (!SECRET_CREDENTIAL_KEYS.has(k)) {
        // Allow admins to explicitly clear optional non-secret fields (e.g. defaultContactName)
        out[k] = "";
      }
    } else if (typeof v === "number" && Number.isFinite(v)) {
      out[k] = v;
    } else if (typeof v === "boolean") {
      out[k] = v;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizePortalOptionsInput(raw: unknown): Record<string, string | number | boolean> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 20)) {
    if (!/^[a-zA-Z0-9_.\-]{1,64}$/.test(k)) continue;
    if (typeof v === "boolean") out[k] = v;
    else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "string") out[k] = v.slice(0, 256);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

async function drainOutboxIfLive(eventId?: string): Promise<{
  eventError?: string | null;
  threwMessage?: string | null;
}> {
  if (process.env.NODE_ENV === "test") return {};
  try {
    if (!PortalPublishingOrchestrator.areOutboxHandlersRegistered()) {
      PortalPublishingOrchestrator.registerOutboxHandlers();
    }
    if (eventId) {
      const processed = await TransactionalOutboxService.processEventById(eventId);
      return { eventError: processed?.lastError || null };
    }
    await TransactionalOutboxService.processDueEvents({ limit: 3, maxPerTenant: 3 });
    return {};
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err || "Eroare executare coadă publicare");
    logger.warn("drainOutboxIfLive encountered an unexpected error", {
      module: "portals-router",
      eventId: eventId || "batch",
      reason: msg,
    });
    return { threwMessage: msg };
  }
}

/**
 * Phase 7 External Property Portal Publishing API Router (`/api/portals`).
 *
 * Security boundaries:
 * - Every route requires verified Firebase Auth + active tenant membership (`requireTenantContext`).
 * - Managing agency portal connections/credentials is strictly restricted to Agency Owner / Admin.
 * - Encrypted credentials live exclusively in backend-only `/tenants/{tid}/portal_secrets` and
 *   are NEVER returned in any API response.
 * - Cross-tenant isolation is strictly enforced via `req.tenantContext.tenantId`.
 */
export const portalsRouter = Router();
portalsRouter.use(...requireTenantContext);

portalsRouter.get("/providers", async (req, res) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const settings = await PortalPublishingOrchestrator.getTenantPortalSettings(tenantId);
    const enabledSet = new Set(settings.enabledProviders);
    const platformAvailability =
      process.env.NODE_ENV !== "test"
        ? await PlatformPortalAvailabilityService.getAvailabilityAsync()
        : null;
    const platformEnabledSet = platformAvailability
      ? new Set(platformAvailability.enabledPlatforms)
      : null;

    const descriptors = PortalPublishingOrchestrator.listProviders().filter((p) => {
      if (p.integrationMode === "mock") return true;
      if (!platformEnabledSet) return true;
      return platformEnabledSet.has(p.providerId);
    });
    const hydratedConnections = await PortalCredentialsService.listConnections(tenantId).catch(
      () => [] as PortalConnectionMetadata[]
    );
    const connByProviderId = new Map<string, PortalConnectionMetadata>(
      hydratedConnections.map((c) => [c.providerId, c])
    );
    const connections = await Promise.all(
      descriptors.map(
        (p) =>
          connByProviderId.get(p.providerId) ||
          PortalCredentialsService.getConnection(tenantId, p.providerId).catch(() => null)
      )
    );
    const providers = await Promise.all(
      descriptors.map(async (p, idx) => {
        const conn = connections[idx];
        let hasCredentials = Boolean(conn?.hasCredentials);
        let connectionStatus = conn?.status || "disconnected";
        let lastError = conn?.lastError || null;
        const settings: Record<string, string | number | boolean> = { ...(conn?.settings || {}) };

        if (hasCredentials && p.capabilities.requiresCredentials && process.env.NODE_ENV !== "test") {
          const { requiredSecretKeys, allSecretKeys } = getProviderSecretSchema(p.providerId);
          const check = await PortalCredentialsService.verifyStoredCredentials({
            tenantId,
            providerId: p.providerId,
            requiredSecretKeys,
            secretKeys: allSecretKeys,
          });
          for (const key of allSecretKeys) {
            settings[`__has_${key}`] = check.presentSecretKeys.includes(key);
          }
          if (!check.usable) {
            hasCredentials = false;
            connectionStatus = "error";
            lastError =
              check.errorReason ||
              "Cheia API nu este disponibilă în seiful criptat. Reintroduceți și salvați datele contului.";
          }
        }

        return {
          ...p,
          enabledByPlatform:
            p.integrationMode === "mock" || !platformEnabledSet
              ? true
              : platformEnabledSet.has(p.providerId),
          enabledForTenant: enabledSet.has(p.providerId),
          hasCredentials,
          connectionStatus,
          accountLabel: conn?.accountLabel || null,
          lastTestedAt: conn?.lastTestedAt || null,
          lastSyncedAt: conn?.lastSyncedAt || null,
          lastError,
          settings,
        };
      })
    );
    res.setHeader("Cache-Control", "no-store");
    res.json(
      createSuccessResponse({
        uiEnabled: process.env.ENABLE_PORTAL_PUBLISHING_UI !== "false",
        enabledProviders: settings.enabledProviders,
        platformEnabledProviders: platformAvailability?.enabledPlatforms ?? null,
        providers,
      })
    );
  } catch (err) {
    handlePortalRouteError(res, err, "Eroare la listarea providerilor de portal.");
  }
});

portalsRouter.get("/settings", async (req, res) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const settings = await PortalPublishingOrchestrator.getTenantPortalSettings(tenantId);
    res.setHeader("Cache-Control", "no-store");
    res.json(createSuccessResponse({ settings }));
  } catch (err) {
    handlePortalRouteError(res, err, "Eroare la citirea setărilor de integrare portal.");
  }
});

portalsRouter.put("/settings", async (req, res) => {
  if (!isPortalAdmin(req)) {
    res
      .status(403)
      .json(
        createErrorResponse(
          "FORBIDDEN",
          "Doar proprietarul sau administratorul agenției poate activa sau dezactiva portaluri externe."
        )
      );
    return;
  }

  try {
    const tenantId = req.tenantContext!.tenantId;
    const rawProviders = req.body?.enabledProviders;
    if (!Array.isArray(rawProviders)) {
      res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Câmpul enabledProviders trebuie să fie o listă validă de identificatori."
          )
        );
      return;
    }

    const enabledProviders = rawProviders
      .slice(0, 20)
      .map((item) => String(item || "").trim())
      .filter(Boolean);

    if (process.env.NODE_ENV !== "test") {
      const currentSettings = await PortalPublishingOrchestrator.getTenantPortalSettings(tenantId);
      const currentEnabledSet = new Set(currentSettings.enabledProviders);
      for (const providerId of enabledProviders) {
        if (currentEnabledSet.has(providerId)) continue;
        const provider = PortalPublishingOrchestrator.listProviders().find(
          (p) => p.providerId === providerId
        );
        if (!provider || provider.integrationMode === "mock") continue;

        const globallyEnabled =
          await PlatformPortalAvailabilityService.isPlatformEnabledGlobally(provider.providerId);
        if (!globallyEnabled) {
          res
            .status(403)
            .json(
              createErrorResponse(
                "MODULE_DISABLED",
                `Platforma ${provider.displayName} nu este activată de administratorul platformei.`
              )
            );
          return;
        }

        if (provider.capabilities.requiresCredentials) {
          const conn = await PortalCredentialsService.getConnection(tenantId, provider.providerId);
          if (!conn?.hasCredentials) {
            res
              .status(400)
              .json(
                createErrorResponse(
                  "CONFIGURATION_ERROR",
                  `Introduceți și salvați mai întâi datele de conectare pentru ${provider.displayName} înainte de a activa platforma.`
                )
              );
            return;
          }
        }
      }
    }

    const settings = await PortalPublishingOrchestrator.updateTenantPortalSettings({
      tenantId,
      enabledProviders,
      updatedBy: req.authUser?.email || req.authUser?.uid || "agency_admin",
    });

    res.setHeader("Cache-Control", "no-store");
    res.json(createSuccessResponse({ settings }));
  } catch (err) {
    handlePortalRouteError(res, err, "Eroare la salvarea setărilor de integrare portal.");
  }
});

portalsRouter.get("/connections", async (req, res) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    if (process.env.NODE_ENV !== "test") {
      await Promise.all(
        PortalPublishingOrchestrator.listProviders().map((p) =>
          PortalCredentialsService.getConnection(tenantId, p.providerId).catch(() => null)
        )
      );
    }
    const connections = await PortalCredentialsService.listConnections(tenantId);
    res.setHeader("Cache-Control", "no-store");
    res.json(createSuccessResponse({ connections }));
  } catch (err) {
    handlePortalRouteError(res, err, "Eroare la listarea conexiunilor de portal.");
  }
});

portalsRouter.put("/connections/:providerId", async (req, res) => {
  if (!isPortalAdmin(req)) {
    res
      .status(403)
      .json(
        createErrorResponse(
          "FORBIDDEN",
          "Doar proprietarul sau administratorul agenției poate configura conexiunile la portaluri."
        )
      );
    return;
  }

  try {
    const tenantId = req.tenantContext!.tenantId;
    const providerId = String(req.params.providerId || "").trim();
    const provider = PortalPublishingOrchestrator.getProvider(providerId);
    const existingConnection = await PortalCredentialsService.getConnection(
      tenantId,
      provider.providerId
    ).catch(() => null);
    const incomingCredentials = sanitizeCredentialsInput(req.body?.credentials);
    let existingDecryptFailed = false;
    const existingCredentials = await PortalCredentialsService.loadDecryptedCredentials(
      tenantId,
      provider.providerId
    ).catch((err) => {
      existingDecryptFailed = true;
      logger.warn("Eroare la citirea credențialelor existente la actualizarea conexiunii portalului", {
        module: "portals-router",
        tenantId,
        providerId: provider.providerId,
        reason: err instanceof Error ? err.message : String(err),
      });
      return null;
    });

    const { requiredSecretKeys } = getProviderSecretSchema(provider.providerId);
    const hasIncomingRequiredSecrets =
      requiredSecretKeys.length === 0 ||
      requiredSecretKeys.every((k) => Boolean(String(incomingCredentials?.[k] ?? "").trim()));

    if (existingConnection?.hasCredentials && existingDecryptFailed && !hasIncomingRequiredSecrets) {
      res
        .status(409)
        .json(
          createErrorResponse(
            "CONFIGURATION_ERROR",
            "Cheia API salvată anterior nu a putut fi citită din seif. Introduceți cheia API din nou și apăsați Salvează pentru a o securiza permanent."
          )
        );
      return;
    }

    const credentials =
      incomingCredentials || existingCredentials
        ? { ...(existingCredentials || {}), ...(incomingCredentials || {}) }
        : undefined;

    if (
      process.env.NODE_ENV !== "test" &&
      provider.capabilities.requiresCredentials &&
      requiredSecretKeys.length > 0 &&
      !requiredSecretKeys.every((k) => Boolean(String(credentials?.[k] ?? "").trim()))
    ) {
      res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Credențialele secrete obligatorii (cheie API / parolă) lipsesc. Completați-le înainte de a salva conexiunea."
          )
        );
      return;
    }

    const explicitSettings = sanitizePortalOptionsInput(req.body?.settings) || {};
    const nonSecretSettings = buildNonSecretSettings({
      existingSettings: existingConnection?.settings,
      explicitSettings,
      credentials,
    });
    const derivedLabel =
      typeof credentials?.username === "string" && credentials.username.trim()
        ? credentials.username.trim()
        : typeof credentials?.accountEmail === "string" && credentials.accountEmail.trim()
          ? credentials.accountEmail.trim()
          : existingConnection?.accountLabel || provider.displayName;
    const accountLabel =
      typeof req.body?.accountLabel === "string" && req.body.accountLabel.trim()
        ? req.body.accountLabel.trim()
        : derivedLabel;

    const connection = await PortalCredentialsService.saveConnection({
      tenantId,
      providerId: provider.providerId,
      accountLabel,
      credentials,
      settings: nonSecretSettings,
      updatedBy: req.authUser?.email || req.authUser?.uid || "agency_admin",
    });

    res.setHeader("Cache-Control", "no-store");
    res.json(createSuccessResponse({ connection }));
  } catch (err) {
    handlePortalRouteError(res, err, "Eroare la salvarea conexiunii portalului.");
  }
});

portalsRouter.post("/connections/:providerId/test", async (req, res) => {
  if (!isPortalAdmin(req)) {
    res
      .status(403)
      .json(
        createErrorResponse(
          "FORBIDDEN",
          "Doar administratorul agenției poate testa conexiunile la portaluri."
        )
      );
    return;
  }

  try {
    const tenantId = req.tenantContext!.tenantId;
    const providerId = String(req.params.providerId || "").trim();
    const provider = PortalPublishingOrchestrator.getProvider(providerId);
    const existingConnection = await PortalCredentialsService.getConnection(
      tenantId,
      provider.providerId
    ).catch(() => null);
    const overrideCredentials = sanitizeCredentialsInput(req.body?.credentials);
    const savedCredentials = await PortalCredentialsService.loadDecryptedCredentials(
      tenantId,
      provider.providerId
    ).catch((err) => {
      logger.warn("Eroare la decriptarea credențialelor salvate în timpul testării conexiunii", {
        module: "portals-router",
        tenantId,
        providerId: provider.providerId,
        reason: err instanceof Error ? err.message : String(err),
      });
      return null;
    });
    const credentials =
      savedCredentials || overrideCredentials
        ? { ...(savedCredentials || {}), ...(overrideCredentials || {}) }
        : null;

    if (!credentials || Object.keys(credentials).length === 0) {
      res
        .status(400)
        .json(
          createErrorResponse(
            "CONFIGURATION_ERROR",
            "Nu există credențiale salvate pentru acest portal."
          )
        );
      return;
    }

    const testResult = await provider.testCredentials(credentials);
    const testedAt = new Date().toISOString();
    let autoSaved = false;

    // If the admin pasted new credentials and the test succeeded, persist them immediately so a
    // verified API key is never lost if they leave the page without clicking "Salvează" again.
    if (testResult.ok && overrideCredentials && Object.keys(overrideCredentials).length > 0) {
      const nonSecretSettings = buildNonSecretSettings({
        existingSettings: existingConnection?.settings,
        credentials,
      });
      const accountLabel =
        testResult.accountLabel ||
        (typeof credentials.username === "string" && credentials.username.trim()) ||
        (typeof credentials.accountEmail === "string" && credentials.accountEmail.trim()) ||
        existingConnection?.accountLabel ||
        provider.displayName;
      await PortalCredentialsService.saveConnection({
        tenantId,
        providerId: provider.providerId,
        accountLabel,
        credentials,
        status: "connected",
        lastTestedAt: testedAt,
        settings: nonSecretSettings,
        updatedBy: req.authUser?.email || req.authUser?.uid || "agency_admin",
      });
      autoSaved = true;
    } else {
      await PortalCredentialsService.updateConnectionStatus({
        tenantId,
        providerId: provider.providerId,
        status: testResult.ok ? "connected" : "error",
        lastTestedAt: testedAt,
        lastError: testResult.ok ? null : testResult.message || "Test conexiune eșuat.",
        ...(testResult.accountLabel ? { accountLabel: testResult.accountLabel } : {}),
      });
    }

    const finalMessage =
      autoSaved && testResult.message
        ? `${testResult.message} Datele de conectare au fost salvate automat.`
        : testResult.message;

    res.setHeader("Cache-Control", "no-store");
    res.json(
      createSuccessResponse({
        ...testResult,
        ...(finalMessage ? { message: finalMessage } : {}),
        saved: autoSaved,
        testedAt,
      })
    );
  } catch (err) {
    handlePortalRouteError(res, err, "Eroare la testarea conexiunii portalului.");
  }
});

portalsRouter.delete("/connections/:providerId", async (req, res) => {
  if (!isPortalAdmin(req)) {
    res
      .status(403)
      .json(
        createErrorResponse(
          "FORBIDDEN",
          "Doar administratorul agenției poate deconecta portaluri."
        )
      );
    return;
  }

  try {
    const tenantId = req.tenantContext!.tenantId;
    const providerId = String(req.params.providerId || "").trim();
    const deleted = await PortalCredentialsService.deleteConnection(tenantId, providerId);
    const currentSettings = await PortalPublishingOrchestrator.getTenantPortalSettings(tenantId);
    if (currentSettings.enabledProviders.includes(providerId)) {
      await PortalPublishingOrchestrator.updateTenantPortalSettings({
        tenantId,
        enabledProviders: currentSettings.enabledProviders.filter((id) => id !== providerId),
        updatedBy: req.authUser?.email || req.authUser?.uid || "agency_admin",
      });
    }
    res.setHeader("Cache-Control", "no-store");
    res.json(createSuccessResponse({ deleted }));
  } catch (err) {
    handlePortalRouteError(res, err, "Eroare la ștergerea conexiunii portalului.");
  }
});

portalsRouter.get("/properties/:propertyId/publications", async (req, res) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const propertyId = String(req.params.propertyId || "").trim();
    const settings = await PortalPublishingOrchestrator.getTenantPortalSettings(tenantId);
    const enabledSet = new Set(settings.enabledProviders);
    const publications = await PortalPublishingOrchestrator.listPropertyPublications(
      tenantId,
      propertyId
    );
    const existingProviderIds = new Set(publications.map((pub) => pub.providerId));
    const platformAvailability =
      process.env.NODE_ENV !== "test"
        ? await PlatformPortalAvailabilityService.getAvailabilityAsync()
        : null;
    const platformEnabledSet = platformAvailability
      ? new Set(platformAvailability.enabledPlatforms)
      : null;

    const allRegistered = PortalPublishingOrchestrator.listProviders().filter((p) => {
      if (p.integrationMode === "mock") return true;
      if (!platformEnabledSet) return true;
      return platformEnabledSet.has(p.providerId);
    });
    const connections = await Promise.all(
      allRegistered.map((p) =>
        PortalCredentialsService.getConnection(tenantId, p.providerId).catch(() => null)
      )
    );
    const allProviders = allRegistered.map((p, idx) => {
      const conn = connections[idx];
      return {
        ...p,
        enabledByPlatform:
          p.integrationMode === "mock" || !platformEnabledSet
            ? true
            : platformEnabledSet.has(p.providerId),
        enabledForTenant: enabledSet.has(p.providerId),
        hasCredentials: Boolean(conn?.hasCredentials),
        connectionStatus: conn?.status || "disconnected",
        accountLabel: conn?.accountLabel || null,
      };
    });
    const providers = allProviders.filter(
      (p) => enabledSet.has(p.providerId) || existingProviderIds.has(p.providerId)
    );
    const validations: Record<string, unknown> = {};
    let propertyDocVersion: number | null = null;
    let propertyUpdatedAt: string | null = null;
    for (const p of providers) {
      const check = await PortalPublishingOrchestrator.validateProperty({
        tenantId,
        propertyId,
        providerId: p.providerId,
      });
      validations[p.providerId] = check.validation;
      if (propertyDocVersion === null) {
        propertyDocVersion = check.canonical.docVersion;
      }
    }
    const versionMeta = await PortalPublishingOrchestrator.getPropertyVersionMeta(
      tenantId,
      propertyId
    ).catch(() => null);
    if (versionMeta) {
      propertyDocVersion = versionMeta.docVersion;
      propertyUpdatedAt = versionMeta.updatedAt;
    }

    res.setHeader("Cache-Control", "no-store");
    res.json(
      createSuccessResponse({
        publications,
        validations,
        providers,
        allProviders,
        enabledProviders: settings.enabledProviders,
        propertyDocVersion,
        propertyUpdatedAt,
      })
    );
  } catch (err) {
    handlePortalRouteError(res, err, "Eroare la încărcarea statusurilor de publicare.");
  }
});

portalsRouter.patch("/properties/:propertyId/publications/:providerId/url", async (req, res) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const propertyId = String(req.params.propertyId || "").trim();
    const providerId = String(req.params.providerId || "").trim();
    const externalUrl =
      req.body?.externalUrl === null || req.body?.externalUrl === undefined
        ? null
        : String(req.body.externalUrl).trim();

    const publication = await PortalPublishingOrchestrator.updatePublicationExternalUrl({
      tenantId,
      propertyId,
      providerId,
      externalUrl,
    });
    res.setHeader("Cache-Control", "no-store");
    res.json(createSuccessResponse({ publication }));
  } catch (err) {
    handlePortalRouteError(res, err, "Eroare la salvarea linkului anunțului publicat.");
  }
});

portalsRouter.post("/properties/:propertyId/validate", async (req, res) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const propertyId = String(req.params.propertyId || "").trim();
    const providerId = String(req.body?.providerId || "mock_portal").trim();

    const result = await PortalPublishingOrchestrator.validateProperty({
      tenantId,
      propertyId,
      providerId,
    });
    res.setHeader("Cache-Control", "no-store");
    res.json(createSuccessResponse(result));
  } catch (err) {
    handlePortalRouteError(res, err, "Eroare la validarea proprietății pentru portal.");
  }
});

portalsRouter.post("/properties/:propertyId/publish", async (req, res) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const propertyId = String(req.params.propertyId || "").trim();
    const providerId = String(req.body?.providerId || "mock_portal").trim();
    const portalOptions = sanitizePortalOptionsInput(req.body?.options);

    const globallyEnabled =
      await PlatformPortalAvailabilityService.isPlatformEnabledGlobally(providerId);
    if (!globallyEnabled) {
      res
        .status(403)
        .json(
          createErrorResponse(
            "MODULE_DISABLED",
            "Această platformă de publicare nu este activată global la nivel de platformă."
          )
        );
      return;
    }

    const result = await PortalPublishingOrchestrator.requestPublishOrUpdate({
      tenantId,
      propertyId,
      providerId,
      requestedBy: req.authUser?.email || req.authUser?.uid || "agent",
      publicBaseUrl: resolveRequestPublicBaseUrl(req),
      manualTrigger: true,
      ...(portalOptions ? { portalOptions } : {}),
    });

    let finalPublication = result.publication;
    if (result.accepted) {
      const drainOutcome = await drainOutboxIfLive(result.outboxEventId);
      const refreshed = await PortalPublishingOrchestrator.getPublication(
        tenantId,
        propertyId,
        providerId
      );
      if (refreshed) finalPublication = refreshed;

      if (
        process.env.NODE_ENV !== "test" &&
        (finalPublication.status === "pending" ||
          finalPublication.status === "update_pending" ||
          finalPublication.status === "publishing")
      ) {
        const fallbackErr =
          drainOutcome.threwMessage ||
          drainOutcome.eventError ||
          "Sincronizarea către portal nu a putut fi finalizată imediat. Vă rugăm să reîncercați.";
        finalPublication = await PortalPublishingOrchestrator.markPublicationSyncError({
          tenantId,
          propertyId,
          providerId,
          message: fallbackErr,
          errorCode: "OUTBOX_NOT_COMPLETED",
        }).catch(() => finalPublication);
      }
    }

    const httpStatus = !result.accepted || finalPublication.status === "rejected" ? 422 : 202;
    res.setHeader("Cache-Control", "no-store");
    res.status(httpStatus).json(
      createSuccessResponse({
        ...result,
        publication: finalPublication,
      })
    );
  } catch (err) {
    handlePortalRouteError(res, err, "Eroare la inițierea publicării pe portal.");
  }
});

portalsRouter.post("/properties/:propertyId/pause", async (req, res) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const propertyId = String(req.params.propertyId || "").trim();
    const providerId = String(req.body?.providerId || "mock_portal").trim();

    const result = await PortalPublishingOrchestrator.requestPause({
      tenantId,
      propertyId,
      providerId,
      requestedBy: req.authUser?.email || req.authUser?.uid || "agent",
      publicBaseUrl: resolveRequestPublicBaseUrl(req),
    });

    await drainOutboxIfLive(result.outboxEventId);
    const refreshed = await PortalPublishingOrchestrator.getPublication(
      tenantId,
      propertyId,
      providerId
    );

    res.setHeader("Cache-Control", "no-store");
    res.status(202).json(
      createSuccessResponse({
        ...result,
        publication: refreshed || result.publication,
      })
    );
  } catch (err) {
    handlePortalRouteError(res, err, "Eroare la punerea pe pauză a anunțului.");
  }
});

portalsRouter.post("/properties/:propertyId/withdraw", async (req, res) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const propertyId = String(req.params.propertyId || "").trim();
    const providerId = String(req.body?.providerId || "mock_portal").trim();

    const result = await PortalPublishingOrchestrator.requestWithdraw({
      tenantId,
      propertyId,
      providerId,
      requestedBy: req.authUser?.email || req.authUser?.uid || "agent",
    });

    await drainOutboxIfLive(result.outboxEventId);
    const refreshed = await PortalPublishingOrchestrator.getPublication(
      tenantId,
      propertyId,
      providerId
    );

    res.setHeader("Cache-Control", "no-store");
    res.status(202).json(
      createSuccessResponse({
        ...result,
        publication: refreshed || result.publication,
      })
    );
  } catch (err) {
    handlePortalRouteError(res, err, "Eroare la retragerea anunțului de pe portal.");
  }
});

portalsRouter.post("/properties/:propertyId/sync-status", async (req, res) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const propertyId = String(req.params.propertyId || "").trim();
    const providerId = String(req.body?.providerId || "mock_portal").trim();

    const publication = await PortalPublishingOrchestrator.syncStatus({
      tenantId,
      propertyId,
      providerId,
    });

    res.setHeader("Cache-Control", "no-store");
    res.json(createSuccessResponse({ publication }));
  } catch (err) {
    handlePortalRouteError(res, err, "Eroare la sincronizarea statusului portalului.");
  }
});
