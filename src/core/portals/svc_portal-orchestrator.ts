import { PersistentStoreService } from "../database/svc_persistent-store";
import { CrmTenantStoreService } from "../crm/svc_crm-tenant-store";
import { AppError, NotFoundError } from "../errors/app_error";
import {
  PermanentJobError,
  RetryableJobError,
  TransactionalOutboxService,
  type OutboxEvent,
} from "../jobs/svc_transactional-outbox";
import { logger } from "../logger/logger";
import { MockPortalProvider } from "./adapters/adp_mock-portal";
import {
  resolveTenantAgentContact,
  RomimoPubli24PortalProvider,
} from "./adapters/adp_romimo-publi24-portal";
import { ImobiliarePortalProvider } from "./adapters/adp_imobiliare-portal";
import { StoriaPortalProvider } from "./adapters/adp_storia-portal";
import { resolveRomimoContact } from "./mappers/map_romimo-publi24-taxonomy";
import { normalizeLeadToCanonicalSpecs } from "./svc_canonical-normalizer";
import { PortalCredentialsService } from "./svc_portal-credentials";
import {
  PortalProviderError,
  type CanonicalPropertySpecs,
  type ExternalPortalProvider,
  type PortalProviderDescriptor,
  type PortalPublicationRecord,
  type PortalPublicationStatus,
  type PortalValidationResult,
} from "./typ_portal-provider";

export const COL_PORTAL_PUBLICATIONS = "portal_publications";
export const COL_PORTAL_AGENCY_PUBLICATIONS = "portal_agency_publications";
export const DOC_PORTAL_INTEGRATIONS_SETTING = "portal_integrations";

export interface TenantPortalIntegrationSettings {
  id: string;
  tenantId: string;
  enabledProviders: string[];
  updatedBy?: string | null;
  updatedAt: string;
}

const SAFE_ID_RE = /^[a-zA-Z0-9_.\-]{1,128}$/;

function assertSafeId(value: string, label: string): string {
  const trimmed = String(value || "").trim();
  if (!SAFE_ID_RE.test(trimmed) || trimmed === "." || trimmed === "..") {
    throw new AppError({
      message: `Identificator invalid pentru ${label}.`,
      code: "VALIDATION_ERROR",
      statusCode: 400,
    });
  }
  return trimmed;
}

function publicationStoreKey(tenantId: string): string {
  return `tenants__${tenantId}__${COL_PORTAL_PUBLICATIONS}`;
}

function tenantSettingsStoreKey(tenantId: string): string {
  return `tenants__${tenantId}__settings`;
}

export function buildPublicationDocId(propertyId: string, providerId: string): string {
  const safeProp = assertSafeId(propertyId, "propertyId");
  const safeProv = assertSafeId(providerId, "providerId");
  return `${safeProp}_${safeProv}`;
}

/**
 * Phase 7 Provider-Independent Portal Publishing Orchestrator.
 *
 * Responsibilities:
 * - Maintains registered `ExternalPortalProvider` adapters (MockPortalProvider in Phase 7;
 *   live adapters such as Storia.ro / Imobiliare.ro plug in cleanly in Phase 8+).
 * - Pre-flight validates canonical properties against each provider without ever blocking
 *   internal BROKR CRM saves.
 * - Persists per-portal lifecycle state durably in Cloud Firestore (both Admin/ADC and
 *   Starter Tier user-scoped auth modes) and enqueues idempotent outbox jobs.
 */
export class PortalPublishingOrchestrator {
  private static providers = new Map<string, ExternalPortalProvider>();
  private static defaultMockProvider = new MockPortalProvider();
  private static defaultRomimoPubli24Provider = new RomimoPubli24PortalProvider();
  private static defaultStoriaProvider = new StoriaPortalProvider();
  private static defaultImobiliareProvider = new ImobiliarePortalProvider();
  private static outboxHandlersRegistered = false;
  private static hydratedPublicationTenants = new Map<string, number>();

  private static writeLocalCache<T>(collectionKey: string, docId: string, value: T): void {
    if (process.env.NODE_ENV === "test") {
      PersistentStoreService.set(collectionKey, docId, value);
    } else {
      PersistentStoreService.setCacheOnly(collectionKey, docId, value);
    }
  }

  private static ensureDefaultProviders(): void {
    if (!this.providers.has(this.defaultMockProvider.providerId)) {
      this.providers.set(this.defaultMockProvider.providerId, this.defaultMockProvider);
    }
    if (!this.providers.has(this.defaultRomimoPubli24Provider.providerId)) {
      this.providers.set(
        this.defaultRomimoPubli24Provider.providerId,
        this.defaultRomimoPubli24Provider
      );
    }
    if (!this.providers.has(this.defaultStoriaProvider.providerId)) {
      this.providers.set(this.defaultStoriaProvider.providerId, this.defaultStoriaProvider);
    }
    if (!this.providers.has(this.defaultImobiliareProvider.providerId)) {
      this.providers.set(
        this.defaultImobiliareProvider.providerId,
        this.defaultImobiliareProvider
      );
    }
  }

  public static getMockProviderForTests(): MockPortalProvider {
    this.ensureDefaultProviders();
    return this.defaultMockProvider;
  }

  public static getRomimoPubli24ProviderForTests(): RomimoPubli24PortalProvider {
    this.ensureDefaultProviders();
    return this.defaultRomimoPubli24Provider;
  }

  public static getStoriaProviderForTests(): StoriaPortalProvider {
    this.ensureDefaultProviders();
    return this.defaultStoriaProvider;
  }

  public static getImobiliareProviderForTests(): ImobiliarePortalProvider {
    this.ensureDefaultProviders();
    return this.defaultImobiliareProvider;
  }

  public static registerProvider(provider: ExternalPortalProvider): void {
    this.ensureDefaultProviders();
    this.providers.set(provider.providerId, provider);
  }

  public static unregisterProvider(providerId: string): void {
    if (
      providerId === this.defaultMockProvider.providerId ||
      providerId === this.defaultRomimoPubli24Provider.providerId ||
      providerId === this.defaultStoriaProvider.providerId ||
      providerId === this.defaultImobiliareProvider.providerId
    ) {
      return;
    }
    this.providers.delete(providerId);
  }

  public static getProvider(providerId: string): ExternalPortalProvider {
    this.ensureDefaultProviders();
    const safeProv = assertSafeId(providerId, "providerId");
    const provider = this.providers.get(safeProv);
    if (!provider) {
      throw new NotFoundError("Provider portal extern", safeProv);
    }
    return provider;
  }

  public static listProviders(): PortalProviderDescriptor[] {
    this.ensureDefaultProviders();
    return Array.from(this.providers.values()).map((p) => ({
      providerId: p.providerId,
      displayName: p.displayName,
      integrationMode: p.integrationMode,
      description: p.description,
      capabilities: p.capabilities,
    }));
  }

  /**
   * Phase 8 Per-Agency Provider Feature Flag (`portalIntegrations.enabledProviders`).
   * Live providers (such as `storia_ro`) default to OFF per agency until explicitly enabled
   * for a pilot agency, allowing instant per-agency rollback without touching live listings.
   */
  public static async getTenantPortalSettings(
    tenantId: string
  ): Promise<TenantPortalIntegrationSettings> {
    const safeTenant = assertSafeId(tenantId, "tenantId");
    const local = PersistentStoreService.get<TenantPortalIntegrationSettings>(
      tenantSettingsStoreKey(safeTenant),
      DOC_PORTAL_INTEGRATIONS_SETTING
    );
    if (local && Array.isArray(local.enabledProviders)) {
      return local;
    }

    if (this.shouldSyncRemoteFirestore()) {
      const remote = await PersistentStoreService.remoteGetAtPath<TenantPortalIntegrationSettings>(
        `tenants/${safeTenant}/settings/${DOC_PORTAL_INTEGRATIONS_SETTING}`,
        { silentOnStatuses: [403, 404] }
      ).catch(() => null);
      if (remote && Array.isArray(remote.enabledProviders)) {
        this.writeLocalCache(
          tenantSettingsStoreKey(safeTenant),
          DOC_PORTAL_INTEGRATIONS_SETTING,
          remote
        );
        return remote;
      }
    }

    return {
      id: DOC_PORTAL_INTEGRATIONS_SETTING,
      tenantId: safeTenant,
      enabledProviders: [this.defaultMockProvider.providerId],
      updatedBy: null,
      updatedAt: new Date(0).toISOString(),
    };
  }

  public static async updateTenantPortalSettings(params: {
    tenantId: string;
    enabledProviders: string[];
    updatedBy?: string | null;
  }): Promise<TenantPortalIntegrationSettings> {
    this.ensureDefaultProviders();
    const safeTenant = assertSafeId(params.tenantId, "tenantId");
    const uniqueValid = Array.from(
      new Set(
        (params.enabledProviders || [])
          .map((id) => String(id || "").trim())
          .filter((id) => this.providers.has(id))
      )
    );

    const record: TenantPortalIntegrationSettings = {
      id: DOC_PORTAL_INTEGRATIONS_SETTING,
      tenantId: safeTenant,
      enabledProviders: uniqueValid,
      updatedBy: params.updatedBy || null,
      updatedAt: new Date().toISOString(),
    };

    if (this.shouldSyncRemoteFirestore()) {
      await PersistentStoreService.remoteSetAtPath(
        `tenants/${safeTenant}/settings/${DOC_PORTAL_INTEGRATIONS_SETTING}`,
        record
      );
    }
    this.writeLocalCache(
      tenantSettingsStoreKey(safeTenant),
      DOC_PORTAL_INTEGRATIONS_SETTING,
      record
    );
    return record;
  }

  public static async isProviderEnabledForTenant(
    tenantId: string,
    providerId: string
  ): Promise<boolean> {
    this.ensureDefaultProviders();
    const safeProv = assertSafeId(providerId, "providerId");
    const settings = await this.getTenantPortalSettings(tenantId);
    return settings.enabledProviders.includes(safeProv);
  }

  private static shouldSyncRemoteFirestore(): boolean {
    return (
      process.env.NODE_ENV !== "test" &&
      PersistentStoreService.isRemoteFirestoreConfigured()
    );
  }

  private static getRemotePublicationCollection(): string {
    return PersistentStoreService.isUsingUserScopedToken()
      ? COL_PORTAL_AGENCY_PUBLICATIONS
      : COL_PORTAL_PUBLICATIONS;
  }

  private static resolveRemotePublicationPath(tenantId: string, pubId: string): string {
    return `tenants/${tenantId}/${this.getRemotePublicationCollection()}/${pubId}`;
  }

  private static async savePublication(record: PortalPublicationRecord): Promise<PortalPublicationRecord> {
    if (this.shouldSyncRemoteFirestore()) {
      await PersistentStoreService.remoteSetAtPath(
        this.resolveRemotePublicationPath(record.tenantId, record.id),
        record
      );
    }
    this.writeLocalCache(publicationStoreKey(record.tenantId), record.id, record);
    return record;
  }

  public static async getPublication(
    tenantId: string,
    propertyId: string,
    providerId: string
  ): Promise<PortalPublicationRecord | null> {
    const safeTenant = assertSafeId(tenantId, "tenantId");
    const pubId = buildPublicationDocId(propertyId, providerId);

    const local = PersistentStoreService.get<PortalPublicationRecord>(
      publicationStoreKey(safeTenant),
      pubId
    );
    if (local) return local;

    if (this.shouldSyncRemoteFirestore()) {
      let remote = await PersistentStoreService.remoteGetAtPath<PortalPublicationRecord>(
        this.resolveRemotePublicationPath(safeTenant, pubId),
        { silentOnStatuses: [403, 404] }
      ).catch(() => null);
      if (!remote) {
        const fallbackCol = PersistentStoreService.isUsingUserScopedToken()
          ? COL_PORTAL_PUBLICATIONS
          : COL_PORTAL_AGENCY_PUBLICATIONS;
        remote = await PersistentStoreService.remoteGetAtPath<PortalPublicationRecord>(
          `tenants/${safeTenant}/${fallbackCol}/${pubId}`,
          { silentOnStatuses: [403, 404] }
        ).catch(() => null);
      }
      if (remote) {
        this.writeLocalCache(publicationStoreKey(safeTenant), pubId, remote);
        return remote;
      }
    }
    return null;
  }

  public static async listPropertyPublications(
    tenantId: string,
    propertyId: string
  ): Promise<PortalPublicationRecord[]> {
    this.ensureDefaultProviders();
    const safeTenant = assertSafeId(tenantId, "tenantId");
    const safeProp = assertSafeId(propertyId, "propertyId");
    if (this.shouldSyncRemoteFirestore()) {
      await Promise.all(
        Array.from(this.providers.keys()).map((provId) =>
          this.getPublication(safeTenant, safeProp, provId).catch(() => null)
        )
      );
    }
    const all = Object.values(
      PersistentStoreService.getAll<PortalPublicationRecord>(publicationStoreKey(safeTenant))
    );
    return all
      .filter((p) => p.propertyId === safeProp)
      .sort((a, b) => a.providerId.localeCompare(b.providerId));
  }

  public static async listTenantPublications(
    tenantId: string,
    filter?: { providerId?: string; status?: PortalPublicationStatus; limit?: number }
  ): Promise<PortalPublicationRecord[]> {
    const safeTenant = assertSafeId(tenantId, "tenantId");
    if (this.shouldSyncRemoteFirestore()) {
      const lastHydrated = this.hydratedPublicationTenants.get(safeTenant) || 0;
      if (Date.now() - lastHydrated > 30_000) {
        const primaryCol = this.getRemotePublicationCollection();
        const entries = await PersistentStoreService.remoteListEntriesAtPath<PortalPublicationRecord>(
          `tenants/${safeTenant}/${primaryCol}`,
          200,
          3,
          { silentOnStatuses: [403, 404] }
        ).catch(() => []);
        for (const { docId, data } of entries) {
          if (docId && data) {
            this.writeLocalCache(publicationStoreKey(safeTenant), docId, data);
          }
        }
        this.hydratedPublicationTenants.set(safeTenant, Date.now());
      }
    }
    let items = Object.values(
      PersistentStoreService.getAll<PortalPublicationRecord>(publicationStoreKey(safeTenant))
    );
    if (filter?.providerId) {
      items = items.filter((p) => p.providerId === filter.providerId);
    }
    if (filter?.status) {
      items = items.filter((p) => p.status === filter.status);
    }
    items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return items.slice(0, filter?.limit ?? 200);
  }

  private static async loadTenantProperty(
    tenantId: string,
    propertyId: string
  ): Promise<Record<string, any>> {
    const safeTenant = assertSafeId(tenantId, "tenantId");
    const safeProp = assertSafeId(propertyId, "propertyId");
    const doc = await CrmTenantStoreService.getById(safeTenant, "leads", safeProp);
    if (!doc) {
      throw new NotFoundError("Proprietate", safeProp);
    }
    return doc;
  }

  private static async enrichProviderValidation(params: {
    tenantId: string;
    providerId: string;
    rawProperty: Record<string, any>;
    baseValidation: PortalValidationResult;
  }): Promise<PortalValidationResult> {
    if (params.providerId !== "publi24_romimo") {
      return params.baseValidation;
    }

    const conn = await PortalCredentialsService.getConnection(
      params.tenantId,
      params.providerId
    ).catch(() => null);
    const settingsAsCreds: Record<string, string | undefined> = {
      accountEmail:
        typeof conn?.settings?.accountEmail === "string"
          ? conn.settings.accountEmail
          : undefined,
      defaultContactName:
        typeof conn?.settings?.defaultContactName === "string"
          ? conn.settings.defaultContactName
          : undefined,
      defaultContactPhone:
        typeof conn?.settings?.defaultContactPhone === "string"
          ? conn.settings.defaultContactPhone
          : undefined,
    };

    let contact = resolveRomimoContact(params.rawProperty, settingsAsCreds);
    if (!contact.contactPhone) {
      const staffContact = await resolveTenantAgentContact(
        params.tenantId,
        params.rawProperty,
        settingsAsCreds
      );
      contact = resolveRomimoContact(params.rawProperty, settingsAsCreds, staffContact);
    }

    // Fallback check against encrypted credentials if defaultContactPhone was stored only in secret envelope
    if (!contact.contactPhone && conn?.hasCredentials) {
      const decrypted = await PortalCredentialsService.loadDecryptedCredentials(
        params.tenantId,
        params.providerId
      ).catch(() => null);
      if (decrypted) {
        contact = resolveRomimoContact(params.rawProperty, decrypted);
      }
    }

    if (contact.contactPhone) {
      return params.baseValidation;
    }

    const issues = [
      ...params.baseValidation.issues,
      {
        field: "contactPhone",
        code: "CONTACT_PHONE_REQUIRED",
        message:
          "Lipsește numărul de telefon de contact pentru Publi24 / Romimo. Adăugați telefonul agentului asociat sau configurați «Telefon contact implicit» în Administrare → Publicare → Publi24.",
        severity: "error" as const,
      },
    ];
    return {
      valid: !issues.some((i) => i.severity === "error"),
      issues,
    };
  }

  /**
   * Pure pre-flight validation against a target provider returning Romanian field-level issues
   * without blocking BROKR CRM saves.
   */
  public static async validateProperty(params: {
    tenantId: string;
    propertyId: string;
    providerId: string;
  }): Promise<{
    canonical: CanonicalPropertySpecs;
    validation: PortalValidationResult;
    publication: PortalPublicationRecord | null;
  }> {
    const safeTenant = assertSafeId(params.tenantId, "tenantId");
    const safeProp = assertSafeId(params.propertyId, "propertyId");
    const provider = this.getProvider(params.providerId);
    const rawProperty = await this.loadTenantProperty(safeTenant, safeProp);
    const canonical = normalizeLeadToCanonicalSpecs(rawProperty);
    const baseValidation = provider.validate(canonical, rawProperty);
    const validation = await this.enrichProviderValidation({
      tenantId: safeTenant,
      providerId: provider.providerId,
      rawProperty,
      baseValidation,
    });
    const publication = await this.getPublication(safeTenant, safeProp, provider.providerId);
    return { canonical, validation, publication };
  }

  /**
   * Returns the authoritative current `docVersion` and `updatedAt` of a tenant property
   * so the UI can determine whether edits occurred since a portal's last sync.
   */
  public static async getPropertyVersionMeta(
    tenantId: string,
    propertyId: string
  ): Promise<{ docVersion: number; updatedAt: string | null }> {
    const safeTenant = assertSafeId(tenantId, "tenantId");
    const safeProp = assertSafeId(propertyId, "propertyId");
    const rawProperty = await this.loadTenantProperty(safeTenant, safeProp);
    const canonical = normalizeLeadToCanonicalSpecs(rawProperty);
    const updatedAt =
      typeof rawProperty?.updatedAt === "string" && rawProperty.updatedAt.trim()
        ? rawProperty.updatedAt.trim()
        : null;
    return {
      docVersion: canonical.docVersion,
      updatedAt,
    };
  }

  /**
   * Updates or clears the published ad `externalUrl` stored on an existing tenant publication.
   */
  public static async updatePublicationExternalUrl(params: {
    tenantId: string;
    propertyId: string;
    providerId: string;
    externalUrl: string | null;
  }): Promise<PortalPublicationRecord> {
    const safeTenant = assertSafeId(params.tenantId, "tenantId");
    const safeProp = assertSafeId(params.propertyId, "propertyId");
    const provider = this.getProvider(params.providerId);
    const existing = await this.getPublication(safeTenant, safeProp, provider.providerId);
    if (!existing) {
      throw new AppError({
        message: "Nu există o publicare activă pentru această proprietate pe platforma selectată.",
        code: "NOT_FOUND",
        statusCode: 404,
      });
    }

    let cleanedUrl: string | null = null;
    if (params.externalUrl && params.externalUrl.trim()) {
      const candidate = params.externalUrl.trim();
      let parsed: URL;
      try {
        parsed = new URL(candidate);
      } catch {
        throw new AppError({
          message: "URL-ul introdus nu este valid. Folosiți un link complet (https://...).",
          code: "VALIDATION_ERROR",
          statusCode: 400,
        });
      }
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new AppError({
          message: "Doar linkurile HTTP sau HTTPS sunt permise.",
          code: "VALIDATION_ERROR",
          statusCode: 400,
        });
      }
      cleanedUrl = parsed.toString().slice(0, 1000);
    }

    const updated: PortalPublicationRecord = {
      ...existing,
      externalUrl: cleanedUrl,
      updatedAt: new Date().toISOString(),
    };
    return this.savePublication(updated);
  }

  /**
   * Pre-flight validates and enqueues a `portal_publish` or `portal_update` outbox job.
   * If validation fails, records `rejected` + `validationErrors[]` on that portal only
   * (without invalidating the property in BROKR or other portals).
   */
  public static async requestPublishOrUpdate(params: {
    tenantId: string;
    propertyId: string;
    providerId: string;
    requestedBy?: string;
    portalOptions?: Record<string, unknown>;
    publicBaseUrl?: string;
    manualTrigger?: boolean;
  }): Promise<{
    accepted: boolean;
    publication: PortalPublicationRecord;
    validation: PortalValidationResult;
    outboxEventId?: string;
  }> {
    const safeTenant = assertSafeId(params.tenantId, "tenantId");
    const safeProp = assertSafeId(params.propertyId, "propertyId");
    const provider = this.getProvider(params.providerId);

    const enabled = await this.isProviderEnabledForTenant(safeTenant, provider.providerId);
    if (!enabled) {
      throw new AppError({
        message: `Integrarea cu portalul ${provider.displayName} nu este activată pentru această agenție.`,
        code: "MODULE_DISABLED",
        statusCode: 403,
      });
    }

    const loadedProperty = await this.loadTenantProperty(safeTenant, safeProp);
    const mergedPortalExtensions = params.portalOptions
      ? {
          ...(loadedProperty.portalExtensions || {}),
          [provider.providerId]: {
            ...((loadedProperty.portalExtensions?.[provider.providerId] as Record<string, unknown>) || {}),
            ...params.portalOptions,
          },
        }
      : loadedProperty.portalExtensions;
    const rawProperty = params.portalOptions
      ? { ...loadedProperty, portalExtensions: mergedPortalExtensions }
      : loadedProperty;
    const canonical = normalizeLeadToCanonicalSpecs(rawProperty);
    const baseValidation = provider.validate(canonical, rawProperty);
    const validation = await this.enrichProviderValidation({
      tenantId: safeTenant,
      providerId: provider.providerId,
      rawProperty,
      baseValidation,
    });
    const existing = await this.getPublication(safeTenant, safeProp, provider.providerId);
    const now = new Date().toISOString();
    const pubId = buildPublicationDocId(safeProp, provider.providerId);

    if (!validation.valid) {
      const rejectedRecord: PortalPublicationRecord = {
        id: pubId,
        tenantId: safeTenant,
        propertyId: safeProp,
        providerId: provider.providerId,
        externalListingId: existing?.externalListingId ?? null,
        externalUrl: existing?.externalUrl ?? null,
        status: "rejected",
        submittedVersion: canonical.docVersion,
        syncedVersion: existing?.syncedVersion ?? 0,
        validationErrors: validation.issues,
        lastSyncedAt: existing?.lastSyncedAt ?? null,
        lastAttemptAt: now,
        lastError: validation.issues.find((i) => i.severity === "error")?.message || "Validare eșuată.",
        lastErrorCode: "PREFLIGHT_VALIDATION_FAILED",
        retryCount: existing?.retryCount ?? 0,
        providerMeta: existing?.providerMeta ?? {},
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await this.savePublication(rejectedRecord);
      return { accepted: false, publication: rejectedRecord, validation };
    }

    // Ensure portal connection exists if provider requires credentials
    if (provider.capabilities.requiresCredentials) {
      const conn = await PortalCredentialsService.getConnection(safeTenant, provider.providerId);
      if (!conn || !conn.hasCredentials) {
        throw new AppError({
          message: `Portalul ${provider.displayName} nu este conectat pentru această agenție. Configurați credențialele în Administrare.`,
          code: "CONFIGURATION_ERROR",
          statusCode: 400,
        });
      }
    }

    const isUpdate = Boolean(
      existing?.externalListingId &&
        existing.status !== "withdrawn" &&
        existing.status !== "not_published"
    );
    const nextStatus: PortalPublicationStatus = isUpdate ? "update_pending" : "pending";
    const eventType = isUpdate ? "portal_update" : "portal_publish";

    const pendingRecord: PortalPublicationRecord = {
      id: pubId,
      tenantId: safeTenant,
      propertyId: safeProp,
      providerId: provider.providerId,
      externalListingId: existing?.externalListingId ?? null,
      externalUrl: existing?.externalUrl ?? null,
      status: nextStatus,
      submittedVersion: canonical.docVersion,
      syncedVersion: existing?.syncedVersion ?? 0,
      validationErrors: validation.issues.filter((i) => i.severity === "warning"),
      lastSyncedAt: existing?.lastSyncedAt ?? null,
      lastAttemptAt: now,
      lastError: null,
      lastErrorCode: null,
      retryCount: 0,
      providerMeta: existing?.providerMeta ?? {},
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await this.savePublication(pendingRecord);

    const optionsSig =
      params.portalOptions && Object.keys(params.portalOptions).length > 0
        ? `:opt_${JSON.stringify(params.portalOptions).slice(0, 80)}`
        : "";
    const isRetryAfterFailure =
      existing?.status === "sync_error" ||
      existing?.status === "rejected" ||
      existing?.status === "withdrawn";
    const isStalePendingOrPublishing =
      (existing?.status === "pending" ||
        existing?.status === "update_pending" ||
        existing?.status === "publishing") &&
      Date.now() - (Date.parse(String(existing?.updatedAt || 0)) || 0) > 15_000;
    const retrySig = params.manualTrigger
      ? `:manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
      : isRetryAfterFailure || isStalePendingOrPublishing
        ? `:retry_${existing?.retryCount || 0}_${Date.now()}`
        : "";
    const idempotencyKey = `${eventType}:${safeTenant}:${safeProp}:${provider.providerId}:v${canonical.docVersion}:${existing?.status || "new"}${optionsSig}${retrySig}`;
    const { event } = await TransactionalOutboxService.enqueue({
      eventType,
      tenantId: safeTenant,
      idempotencyKey,
      payload: {
        action: isUpdate ? "update" : "publish",
        tenantId: safeTenant,
        propertyId: safeProp,
        providerId: provider.providerId,
        submittedVersion: canonical.docVersion,
        requestedBy: params.requestedBy || "agent",
        ...(params.publicBaseUrl ? { publicBaseUrl: params.publicBaseUrl } : {}),
        ...(params.portalOptions ? { portalOptions: params.portalOptions } : {}),
      },
    });

    return {
      accepted: true,
      publication: pendingRecord,
      validation,
      outboxEventId: event.id,
    };
  }

  public static async requestPause(params: {
    tenantId: string;
    propertyId: string;
    providerId: string;
    requestedBy?: string;
    publicBaseUrl?: string;
  }): Promise<{ publication: PortalPublicationRecord; outboxEventId: string }> {
    const safeTenant = assertSafeId(params.tenantId, "tenantId");
    const safeProp = assertSafeId(params.propertyId, "propertyId");
    const provider = this.getProvider(params.providerId);
    const existing = await this.getPublication(safeTenant, safeProp, provider.providerId);

    if (!existing || !existing.externalListingId) {
      throw new AppError({
        message: "Proprietatea nu este publicată activ pe acest portal.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      });
    }

    const now = new Date().toISOString();
    const updated: PortalPublicationRecord = {
      ...existing,
      status: "update_pending",
      lastAttemptAt: now,
      lastError: null,
      lastErrorCode: null,
      updatedAt: now,
    };
    await this.savePublication(updated);

    const idempotencyKey = `portal_pause:${safeTenant}:${safeProp}:${provider.providerId}:${existing.externalListingId}:${Date.now()}`;
    const { event } = await TransactionalOutboxService.enqueue({
      eventType: "portal_update",
      tenantId: safeTenant,
      idempotencyKey,
      payload: {
        action: "pause",
        tenantId: safeTenant,
        propertyId: safeProp,
        providerId: provider.providerId,
        requestedBy: params.requestedBy || "agent",
        ...(params.publicBaseUrl ? { publicBaseUrl: params.publicBaseUrl } : {}),
      },
    });

    return { publication: updated, outboxEventId: event.id };
  }

  public static async requestWithdraw(params: {
    tenantId: string;
    propertyId: string;
    providerId: string;
    requestedBy?: string;
  }): Promise<{ publication: PortalPublicationRecord; outboxEventId: string }> {
    const safeTenant = assertSafeId(params.tenantId, "tenantId");
    const safeProp = assertSafeId(params.propertyId, "propertyId");
    const provider = this.getProvider(params.providerId);
    const existing = await this.getPublication(safeTenant, safeProp, provider.providerId);

    if (!existing || !existing.externalListingId) {
      throw new AppError({
        message: "Proprietatea nu are o publicare externă activă de retras.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      });
    }

    const now = new Date().toISOString();
    const updated: PortalPublicationRecord = {
      ...existing,
      status: "withdrawal_pending",
      lastAttemptAt: now,
      lastError: null,
      lastErrorCode: null,
      updatedAt: now,
    };
    await this.savePublication(updated);

    const idempotencyKey = `portal_withdraw:${safeTenant}:${safeProp}:${provider.providerId}:${existing.externalListingId}`;
    const { event } = await TransactionalOutboxService.enqueue({
      eventType: "portal_withdraw",
      tenantId: safeTenant,
      idempotencyKey,
      payload: {
        action: "withdraw",
        tenantId: safeTenant,
        propertyId: safeProp,
        providerId: provider.providerId,
        requestedBy: params.requestedBy || "agent",
      },
    });

    return { publication: updated, outboxEventId: event.id };
  }

  public static async syncStatus(params: {
    tenantId: string;
    propertyId: string;
    providerId: string;
  }): Promise<PortalPublicationRecord> {
    const safeTenant = assertSafeId(params.tenantId, "tenantId");
    const safeProp = assertSafeId(params.propertyId, "propertyId");
    const provider = this.getProvider(params.providerId);
    const rawProperty = await this.loadTenantProperty(safeTenant, safeProp);
    const canonical = normalizeLeadToCanonicalSpecs(rawProperty);
    const existing = await this.getPublication(safeTenant, safeProp, provider.providerId);
    const credentials =
      (await PortalCredentialsService.loadDecryptedCredentials(safeTenant, provider.providerId)) || {};

    const remoteStatus = await provider.getStatus({
      tenantId: safeTenant,
      propertyId: safeProp,
      canonical,
      rawProperty,
      credentials,
      existingPublication: existing,
      idempotencyKey: `sync:${safeTenant}:${safeProp}:${provider.providerId}`,
    });

    const now = new Date().toISOString();
    const pubId = buildPublicationDocId(safeProp, provider.providerId);
    const nextRecord: PortalPublicationRecord = {
      id: pubId,
      tenantId: safeTenant,
      propertyId: safeProp,
      providerId: provider.providerId,
      externalListingId: remoteStatus.externalListingId || existing?.externalListingId || null,
      externalUrl: remoteStatus.externalUrl ?? existing?.externalUrl ?? null,
      status: remoteStatus.status,
      submittedVersion: existing?.submittedVersion ?? canonical.docVersion,
      syncedVersion: existing?.syncedVersion ?? 0,
      validationErrors: existing?.validationErrors ?? [],
      lastSyncedAt: now,
      lastAttemptAt: now,
      lastError: null,
      lastErrorCode: null,
      retryCount: existing?.retryCount ?? 0,
      providerMeta: { ...(existing?.providerMeta || {}), ...(remoteStatus.providerMeta || {}) },
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    return this.savePublication(nextRecord);
  }

  public static async markPublicationSyncError(params: {
    tenantId: string;
    propertyId: string;
    providerId: string;
    message: string;
    errorCode?: string;
  }): Promise<PortalPublicationRecord> {
    const safeTenant = assertSafeId(params.tenantId, "tenantId");
    const safeProp = assertSafeId(params.propertyId, "propertyId");
    const safeProv = assertSafeId(params.providerId, "providerId");
    const existing = await this.getPublication(safeTenant, safeProp, safeProv);
    const now = new Date().toISOString();
    const pubId = buildPublicationDocId(safeProp, safeProv);
    return this.savePublication({
      id: pubId,
      tenantId: safeTenant,
      propertyId: safeProp,
      providerId: safeProv,
      externalListingId: existing?.externalListingId ?? null,
      externalUrl: existing?.externalUrl ?? null,
      status: "sync_error",
      submittedVersion: existing?.submittedVersion ?? 1,
      syncedVersion: existing?.syncedVersion ?? 0,
      validationErrors: existing?.validationErrors ?? [],
      lastSyncedAt: existing?.lastSyncedAt ?? null,
      lastAttemptAt: now,
      lastError: String(params.message || "Eroare la sincronizarea cu portalul.").slice(0, 500),
      lastErrorCode: params.errorCode || "OUTBOX_EXECUTION_FAILED",
      retryCount: (existing?.retryCount || 0) + 1,
      providerMeta: existing?.providerMeta ?? {},
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    });
  }

  /**
   * Executes a queued portal outbox event (`portal_publish`, `portal_update`, `portal_withdraw`).
   * Maps transient provider failures (429/503/timeout) to `RetryableJobError` and permanent
   * validation/auth failures (400/401/403/422) to `PermanentJobError` without blind retries.
   */
  public static async handleOutboxEvent(event: OutboxEvent): Promise<Record<string, unknown>> {
    const tenantId = assertSafeId(String(event.payload?.tenantId || event.tenantId), "tenantId");
    const propertyId = assertSafeId(String(event.payload?.propertyId || ""), "propertyId");
    const providerId = assertSafeId(String(event.payload?.providerId || ""), "providerId");
    const action = String(event.payload?.action || event.eventType);

    const provider = this.getProvider(providerId);
    const pubId = buildPublicationDocId(propertyId, provider.providerId);
    const now = new Date().toISOString();

    let loadedProperty: Record<string, any>;
    let existing: PortalPublicationRecord | null = null;
    let credentials: Record<string, any> = {};
    try {
      loadedProperty = await this.loadTenantProperty(tenantId, propertyId);
      existing = await this.getPublication(tenantId, propertyId, provider.providerId);
      credentials =
        (await PortalCredentialsService.loadDecryptedCredentials(tenantId, provider.providerId)) || {};
    } catch (prepErr: unknown) {
      const msg =
        prepErr instanceof Error
          ? prepErr.message
          : "Nu s-au putut încărca datele proprietății sau credențialele portalului.";
      await this.markPublicationSyncError({
        tenantId,
        propertyId,
        providerId: provider.providerId,
        message: msg,
        errorCode: "PRE_PUBLISH_LOAD_ERROR",
      }).catch(() => {});
      throw new PermanentJobError(msg, {
        expectedRejection: true,
        code: "PRE_PUBLISH_LOAD_ERROR",
      });
    }

    const eventPortalOptions =
      event.payload?.portalOptions &&
      typeof event.payload.portalOptions === "object" &&
      !Array.isArray(event.payload.portalOptions)
        ? (event.payload.portalOptions as Record<string, unknown>)
        : null;
    const rawProperty = eventPortalOptions
      ? {
          ...loadedProperty,
          portalExtensions: {
            ...(loadedProperty.portalExtensions || {}),
            [provider.providerId]: {
              ...((loadedProperty.portalExtensions?.[provider.providerId] as Record<string, unknown>) || {}),
              ...eventPortalOptions,
            },
          },
        }
      : loadedProperty;
    const canonical = normalizeLeadToCanonicalSpecs(rawProperty);

    if (provider.capabilities.requiresCredentials && Object.keys(credentials).length === 0) {
      await this.savePublication({
        id: pubId,
        tenantId,
        propertyId,
        providerId: provider.providerId,
        externalListingId: existing?.externalListingId ?? null,
        externalUrl: existing?.externalUrl ?? null,
        status: "sync_error",
        submittedVersion: existing?.submittedVersion ?? canonical.docVersion,
        syncedVersion: existing?.syncedVersion ?? 0,
        validationErrors: existing?.validationErrors ?? [],
        lastSyncedAt: existing?.lastSyncedAt ?? null,
        lastAttemptAt: now,
        lastError: "Lipsesc credențialele criptate ale portalului.",
        lastErrorCode: "MISSING_CREDENTIALS",
        retryCount: (existing?.retryCount || 0) + 1,
        providerMeta: existing?.providerMeta ?? {},
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      });
      throw new PermanentJobError("Lipsesc credențialele criptate ale portalului.", {
        expectedRejection: true,
        code: "MISSING_CREDENTIALS",
      });
    }

    // Transition to `publishing` before outbound provider invocation
    if (action === "publish" || action === "update") {
      await this.savePublication({
        id: pubId,
        tenantId,
        propertyId,
        providerId: provider.providerId,
        externalListingId: existing?.externalListingId ?? null,
        externalUrl: existing?.externalUrl ?? null,
        status: "publishing",
        submittedVersion: existing?.submittedVersion ?? canonical.docVersion,
        syncedVersion: existing?.syncedVersion ?? 0,
        validationErrors: existing?.validationErrors ?? [],
        lastSyncedAt: existing?.lastSyncedAt ?? null,
        lastAttemptAt: now,
        lastError: null,
        lastErrorCode: null,
        retryCount: existing?.retryCount ?? 0,
        providerMeta: existing?.providerMeta ?? {},
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      });
    }

    const opCtx = {
      tenantId,
      propertyId,
      canonical,
      rawProperty,
      credentials,
      existingPublication: existing,
      idempotencyKey: event.idempotencyKey,
      ...(typeof event.payload?.publicBaseUrl === "string" && event.payload.publicBaseUrl.trim()
        ? { publicBaseUrl: event.payload.publicBaseUrl.trim() }
        : {}),
    };

    try {
      let result;
      if (event.eventType === "portal_withdraw" || action === "withdraw") {
        result = await provider.withdraw(opCtx);
      } else if (action === "pause") {
        result = await provider.pause(opCtx);
      } else if (event.eventType === "portal_update" || action === "update") {
        result = await provider.update(opCtx);
      } else {
        result = await provider.publish(opCtx);
      }

      const doneAt = new Date().toISOString();
      const nextStatus: PortalPublicationStatus = result.status;
      const syncedVersion =
        nextStatus === "published" ? canonical.docVersion : (existing?.syncedVersion ?? 0);

      const saved = await this.savePublication({
        id: pubId,
        tenantId,
        propertyId,
        providerId: provider.providerId,
        externalListingId: result.externalListingId || existing?.externalListingId || null,
        externalUrl:
          result.externalUrl ??
          (nextStatus === "withdrawn" ? null : existing?.externalUrl ?? null),
        status: nextStatus,
        submittedVersion: canonical.docVersion,
        syncedVersion,
        validationErrors: result.warnings && result.warnings.length > 0 ? result.warnings : [],
        lastSyncedAt: doneAt,
        lastAttemptAt: doneAt,
        lastError: null,
        lastErrorCode: null,
        retryCount: 0,
        providerMeta: result.providerMeta ?? {},
        createdAt: existing?.createdAt || doneAt,
        updatedAt: doneAt,
      });

      await PortalCredentialsService.updateConnectionStatus({
        tenantId,
        providerId: provider.providerId,
        status: "connected",
        lastSyncedAt: doneAt,
        lastError: null,
      });

      return {
        publicationId: saved.id,
        status: saved.status,
        externalListingId: saved.externalListingId,
        syncedVersion: saved.syncedVersion,
      };
    } catch (err: unknown) {
      const failAt = new Date().toISOString();
      if (err instanceof PortalProviderError) {
        const nextRetryCount = (existing?.retryCount || 0) + 1;
        if (err.isAuthError) {
          await PortalCredentialsService.updateConnectionStatus({
            tenantId,
            providerId: provider.providerId,
            status: "expired",
            lastError: err.message,
          });
        }

        const isValidationReject = !err.retryable && !err.isAuthError && (err.statusCode === 400 || err.statusCode === 422);
        const failureStatus: PortalPublicationStatus = isValidationReject ? "rejected" : "sync_error";

        await this.savePublication({
          id: pubId,
          tenantId,
          propertyId,
          providerId: provider.providerId,
          externalListingId: existing?.externalListingId ?? null,
          externalUrl: existing?.externalUrl ?? null,
          status: failureStatus,
          submittedVersion: existing?.submittedVersion ?? canonical.docVersion,
          syncedVersion: existing?.syncedVersion ?? 0,
          validationErrors: err.validationIssues.length > 0 ? err.validationIssues : (existing?.validationErrors ?? []),
          lastSyncedAt: existing?.lastSyncedAt ?? null,
          lastAttemptAt: failAt,
          lastError: err.message.slice(0, 500),
          lastErrorCode: err.code,
          retryCount: nextRetryCount,
          providerMeta: existing?.providerMeta ?? {},
          createdAt: existing?.createdAt || failAt,
          updatedAt: failAt,
        });

        if (err.retryable) {
          throw new RetryableJobError(err.message);
        }
        throw new PermanentJobError(err.message, {
          expectedRejection: true,
          code: err.code,
        });
      }

      const msg = err instanceof Error ? err.message : String(err || "Eroare sincronizare portal");
      logger.error("Unexpected portal provider failure", err instanceof Error ? err : undefined, {
        module: "portal-orchestrator",
        tenantId,
        action: event.eventType,
        providerId,
        propertyId,
      });

      await this.savePublication({
        id: pubId,
        tenantId,
        propertyId,
        providerId: provider.providerId,
        externalListingId: existing?.externalListingId ?? null,
        externalUrl: existing?.externalUrl ?? null,
        status: "sync_error",
        submittedVersion: existing?.submittedVersion ?? canonical.docVersion,
        syncedVersion: existing?.syncedVersion ?? 0,
        validationErrors: existing?.validationErrors ?? [],
        lastSyncedAt: existing?.lastSyncedAt ?? null,
        lastAttemptAt: failAt,
        lastError: msg.slice(0, 500),
        lastErrorCode: "UNEXPECTED_ERROR",
        retryCount: (existing?.retryCount || 0) + 1,
        providerMeta: existing?.providerMeta ?? {},
        createdAt: existing?.createdAt || failAt,
        updatedAt: failAt,
      });

      throw new RetryableJobError(msg);
    }
  }

  public static registerOutboxHandlers(): void {
    this.ensureDefaultProviders();
    TransactionalOutboxService.registerHandler("portal_publish", (evt) =>
      this.handleOutboxEvent(evt)
    );
    TransactionalOutboxService.registerHandler("portal_update", (evt) =>
      this.handleOutboxEvent(evt)
    );
    TransactionalOutboxService.registerHandler("portal_withdraw", (evt) =>
      this.handleOutboxEvent(evt)
    );
    this.outboxHandlersRegistered = true;
  }

  public static areOutboxHandlersRegistered(): boolean {
    return this.outboxHandlersRegistered;
  }

  public static clearForTests(tenantIds?: string[]): void {
    this.hydratedPublicationTenants.clear();
    this.defaultMockProvider.resetForTests();
    this.defaultRomimoPubli24Provider.setTestBaseUrlForTests(null);
    this.defaultRomimoPubli24Provider.clearRuntimeCachesForTests();
    this.defaultStoriaProvider.setTestEndpointsForTests(null);
    this.defaultStoriaProvider.clearRuntimeCachesForTests();
    this.defaultImobiliareProvider.setTestBaseOriginForTests(null);
    this.defaultImobiliareProvider.clearRuntimeCachesForTests();
    if (tenantIds && tenantIds.length > 0) {
      for (const tid of tenantIds) {
        PersistentStoreService.clearCollection(publicationStoreKey(tid));
        PersistentStoreService.delete(tenantSettingsStoreKey(tid), DOC_PORTAL_INTEGRATIONS_SETTING);
      }
      PortalCredentialsService.clearForTests(tenantIds);
    }
  }
}
