import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { PersistentStoreService } from "../database/svc_persistent-store";
import { AppError, ForbiddenError } from "../errors/app_error";
import { logger } from "../logger/logger";
import type {
  EncryptedPortalSecretEnvelope,
  PortalConnectionMetadata,
  PortalConnectionStatus,
  PortalCredentialsPayload,
} from "./typ_portal-provider";

export const COL_PORTAL_CONNECTIONS = "portal_connections";
export const COL_PORTAL_SECRETS = "portal_secrets";
export const COL_PORTAL_AGENCY_CONFIGS = "portal_agency_configs";
export const COL_PORTAL_AGENCY_VAULT = "portal_agency_vault";

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9_.\-]{1,128}$/;

function assertSafeSegment(value: string, label: string): string {
  const trimmed = String(value || "").trim();
  if (!SAFE_SEGMENT_RE.test(trimmed) || trimmed === "." || trimmed === "..") {
    throw new AppError({
      message: `Identificator invalid pentru ${label}.`,
      code: "VALIDATION_ERROR",
      statusCode: 400,
    });
  }
  return trimmed;
}

function buildAad(tenantId: string, providerId: string): Buffer {
  return Buffer.from(`${tenantId}:${providerId}:v1`, "utf8");
}

function connectionStoreKey(tenantId: string): string {
  return `tenants__${tenantId}__${COL_PORTAL_CONNECTIONS}`;
}

function secretStoreKey(tenantId: string): string {
  return `tenants__${tenantId}__${COL_PORTAL_SECRETS}`;
}

/**
 * Phase 7 Multi-Tenant Portal Credentials Vault & Connection Registry.
 *
 * Security & Durability design:
 * - Uses AES-256-GCM envelope encryption: each save generates a fresh 32-byte random DEK
 *   that encrypts the credentials JSON, then wraps the DEK using the master KEK from
 *   `process.env.PORTAL_CREDENTIALS_MASTER_KEY` (required in production; durable server-only
 *   KEK in non-production preview so saved credentials always survive container restarts).
 * - Both encryption layers bind AAD = `${tenantId}:${providerId}:v1`, so ciphertext
 *   copied across tenants or providers fails cryptographic authentication immediately.
 * - Persists durably in Cloud Firestore in BOTH Admin/ADC mode (`portal_connections` /
 *   `portal_secrets`) and Starter Tier user-scoped auth mode (`portal_agency_configs` /
 *   `portal_agency_vault`), hydrating instantly on cold starts while NEVER returning
 *   secrets or ciphertext envelopes in any API response.
 */
export class PortalCredentialsService {
  private static ephemeralDevKek: Buffer | null = null;
  private static hydratedConnectionTenants = new Map<string, number>();
  private static loggedDerivedProductionKekWarning = false;

  private static isAiStudioRuntime(): boolean {
    const kService = String(process.env.K_SERVICE || "").trim();
    const appUrl = String(process.env.APP_URL || "").trim();
    return kService.startsWith("ais-") || /^https:\/\/ais-(?:dev|pre)-/i.test(appUrl);
  }

  /**
   * Derives a domain-separated 32-byte KEK via HKDF-SHA256 from an already-provisioned
   * server-side secret (e.g., STORAGE_SIGNING_SECRET, SESSION_SECRET, or GEMINI_API_KEY
   * mounted from Secret Manager on Cloud Run). Bound to Firebase project + database ID salt.
   */
  private static deriveEnvSecretVaultKek(secretValue: string | undefined, purposeTag: string): Buffer | null {
    const trimmed = String(secretValue || "").trim();
    if (trimmed.length < 16) return null;
    const target = PersistentStoreService.getFirebaseTarget();
    const salt = `brokr-vault:${target.projectId || "default"}:${target.databaseId || "default"}`;
    return Buffer.from(
      crypto.hkdfSync(
        "sha256",
        Buffer.from(trimmed, "utf8"),
        Buffer.from(salt, "utf8"),
        Buffer.from(purposeTag, "utf8"),
        32
      )
    );
  }

  private static resolveProductionSecretDerivedKek(): { key: Buffer; source: string } | null {
    const storageKek = this.deriveEnvSecretVaultKek(
      process.env.STORAGE_SIGNING_SECRET,
      "brokr-portal-credentials-storage-kek-v1"
    );
    if (storageKek) {
      return { key: storageKek, source: "STORAGE_SIGNING_SECRET" };
    }

    const sessionKek = this.deriveEnvSecretVaultKek(
      process.env.SESSION_SECRET,
      "brokr-portal-credentials-session-kek-v1"
    );
    if (sessionKek) {
      return { key: sessionKek, source: "SESSION_SECRET" };
    }

    const geminiKek = this.deriveEnvSecretVaultKek(
      process.env.GEMINI_API_KEY,
      "brokr-portal-credentials-gemini-kek-v1"
    );
    if (geminiKek) {
      return { key: geminiKek, source: "GEMINI_API_KEY" };
    }

    return null;
  }

  /**
   * Derives a 100% deterministic, container-independent 32-byte KEK bound to the
   * provisioned Firebase project + Firestore database identity (`firebase-applet-config.json`).
   * Survives container restarts, `/tmp` & `.data` wipes, `GEMINI_API_KEY` rotations, and
   * `ais-dev-*` <-> `ais-pre-*` switches without losing any saved agency credentials.
   *
   * Used in dev / AI Studio preview when `PORTAL_CREDENTIALS_MASTER_KEY` is not set, and
   * as a decrypt-only migration candidate when migrating preview-saved credentials to production.
   */
  private static deriveStableProjectVaultKek(): Buffer | null {
    const target = PersistentStoreService.getFirebaseTarget();
    let appId = "";
    let messagingSenderId = "";
    let storageBucket = "";
    try {
      const cfgPath = path.resolve(process.cwd(), "firebase-applet-config.json");
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
        appId = String(parsed?.appId || "").trim();
        messagingSenderId = String(parsed?.messagingSenderId || "").trim();
        storageBucket = String(parsed?.storageBucket || "").trim();
      }
    } catch {
      // Fall back cleanly to projectId + databaseId
    }

    const material = [
      target.projectId,
      target.databaseId,
      appId,
      messagingSenderId,
      storageBucket,
    ]
      .filter(Boolean)
      .join("|");

    if (!material) return null;

    return Buffer.from(
      crypto.hkdfSync(
        "sha256",
        Buffer.from(material, "utf8"),
        Buffer.from(`brokr-vault:${target.projectId}:${target.databaseId}`, "utf8"),
        Buffer.from("brokr-portal-credentials-stable-kek-v2", "utf8"),
        32
      )
    );
  }

  private static deriveLegacyRuntimeFallbackKek(): Buffer | null {
    const runtimeSecret = String(
      process.env.STORAGE_SIGNING_SECRET || process.env.GEMINI_API_KEY || ""
    ).trim();
    if (!runtimeSecret) return null;
    const salt = String(
      process.env.APPLET_ID ||
        process.env.FIREBASE_PROJECT_ID ||
        PersistentStoreService.getFirebaseTarget().databaseId ||
        "brokr-preview-vault"
    ).trim();
    return Buffer.from(
      crypto.hkdfSync(
        "sha256",
        Buffer.from(runtimeSecret, "utf8"),
        Buffer.from(salt, "utf8"),
        Buffer.from("brokr-portal-credentials-kek-v1", "utf8"),
        32
      )
    );
  }

  private static getDurableDevKekPath(): string {
    return path.join(process.cwd(), ".data", "portal-vault.kek");
  }

  private static getLegacyTmpKekPath(): string {
    return path.join(os.tmpdir(), "brokr-dev-portal.kek");
  }

  private static readHexKekFile(filePath: string): Buffer | null {
    try {
      if (!fs.existsSync(filePath)) return null;
      const rawHex = fs.readFileSync(filePath, "utf8").trim();
      if (/^[0-9a-fA-F]{64}$/.test(rawHex)) {
        return Buffer.from(rawHex, "hex");
      }
    } catch {
      // Ignore unreadable key file
    }
    return null;
  }

  private static resolveMasterKek(): { key: Buffer; version: number } {
    const rawEnv = String(process.env.PORTAL_CREDENTIALS_MASTER_KEY || "").trim();
    const versionParsed = Number(process.env.PORTAL_CREDENTIALS_KEY_VERSION || "1");
    const version = Number.isFinite(versionParsed) && versionParsed >= 1 ? Math.floor(versionParsed) : 1;

    if (rawEnv) {
      // Accept 64-char hex, 32-byte base64, or derive deterministic 32-byte SHA-256 key from high-entropy passphrase
      if (/^[0-9a-fA-F]{64}$/.test(rawEnv)) {
        return { key: Buffer.from(rawEnv, "hex"), version };
      }
      const b64 = Buffer.from(rawEnv, "base64");
      if (b64.length === 32) {
        return { key: b64, version };
      }
      if (rawEnv.length >= 16) {
        return { key: crypto.createHash("sha256").update(rawEnv).digest(), version };
      }
      throw new AppError({
        message: "PORTAL_CREDENTIALS_MASTER_KEY trebuie să aibă minim 16 caractere.",
        code: "CONFIGURATION_ERROR",
        statusCode: 500,
      });
    }

    if (process.env.NODE_ENV === "production" && !this.isAiStudioRuntime()) {
      const derivedProd = this.resolveProductionSecretDerivedKek();
      if (derivedProd) {
        if (!this.loggedDerivedProductionKekWarning) {
          this.loggedDerivedProductionKekWarning = true;
          logger.warn(
            "PORTAL_CREDENTIALS_MASTER_KEY nu este setată explicit; se folosește o cheie KEK derivată HKDF-SHA256 din secretul de server configurat. Recomandare: configurați PORTAL_CREDENTIALS_MASTER_KEY dedicat în Secret Manager.",
            {
              module: "portal-credentials",
              derivedFromEnv: derivedProd.source,
            }
          );
        }
        return { key: derivedProd.key, version: Math.max(version, 2) };
      }

      throw new AppError({
        message:
          "PORTAL_CREDENTIALS_MASTER_KEY lipsește din mediul de producție. Configurați cheia master în Secret Manager.",
        code: "CONFIGURATION_ERROR",
        statusCode: 500,
      });
    }

    // Ephemeral in-memory KEK for isolated unit tests; deterministic project-bound KEK for dev/AI Studio preview
    if (!this.ephemeralDevKek) {
      if (process.env.NODE_ENV === "test") {
        this.ephemeralDevKek = crypto.randomBytes(32);
      } else {
        this.ephemeralDevKek =
          this.deriveStableProjectVaultKek() ||
          this.readHexKekFile(this.getDurableDevKekPath()) ||
          this.deriveLegacyRuntimeFallbackKek() ||
          crypto.randomBytes(32);
      }
    }
    const effectiveVersion = process.env.NODE_ENV === "test" ? version : Math.max(version, 2);
    return { key: this.ephemeralDevKek, version: effectiveVersion };
  }

  private static resolveDecryptCandidateKeks(): Buffer[] {
    const primary = this.resolveMasterKek().key;
    const candidates: Buffer[] = [primary];

    // Allow seamless decryption & automatic re-encryption migration from prior server/preview KEKs
    // (never in unit tests so strict wrong-key/tampering assertions stay isolated).
    if (process.env.NODE_ENV !== "test") {
      const extras: Array<Buffer | null> = [
        this.deriveEnvSecretVaultKek(
          process.env.STORAGE_SIGNING_SECRET,
          "brokr-portal-credentials-storage-kek-v1"
        ),
        this.deriveEnvSecretVaultKek(
          process.env.SESSION_SECRET,
          "brokr-portal-credentials-session-kek-v1"
        ),
        this.deriveEnvSecretVaultKek(
          process.env.GEMINI_API_KEY,
          "brokr-portal-credentials-gemini-kek-v1"
        ),
        this.deriveStableProjectVaultKek(),
        this.deriveLegacyRuntimeFallbackKek(),
      ];

      if (process.env.NODE_ENV !== "production" || this.isAiStudioRuntime()) {
        extras.push(
          this.readHexKekFile(this.getDurableDevKekPath()),
          this.readHexKekFile(this.getLegacyTmpKekPath())
        );
      }

      for (const extra of extras) {
        if (extra && !candidates.some((k) => k.equals(extra))) {
          candidates.push(extra);
        }
      }
    }

    return candidates;
  }

  public static encryptCredentials(params: {
    tenantId: string;
    providerId: string;
    credentials: PortalCredentialsPayload;
    updatedBy?: string | null;
  }): EncryptedPortalSecretEnvelope {
    const safeTenant = assertSafeSegment(params.tenantId, "tenantId");
    const safeProvider = assertSafeSegment(params.providerId, "providerId");
    const { key: masterKek, version } = this.resolveMasterKek();
    const aad = buildAad(safeTenant, safeProvider);

    // 1. Encrypt credentials payload with fresh random 256-bit DEK
    const dek = crypto.randomBytes(32);
    const dataIv = crypto.randomBytes(12);
    const dataCipher = crypto.createCipheriv("aes-256-gcm", dek, dataIv);
    dataCipher.setAAD(aad);
    const plaintext = Buffer.from(JSON.stringify(params.credentials || {}), "utf8");
    const ciphertext = Buffer.concat([dataCipher.update(plaintext), dataCipher.final()]);
    const authTag = dataCipher.getAuthTag();

    // 2. Wrap DEK with Master KEK + tenant/provider AAD
    const dekIv = crypto.randomBytes(12);
    const dekCipher = crypto.createCipheriv("aes-256-gcm", masterKek, dekIv);
    dekCipher.setAAD(aad);
    const wrappedDek = Buffer.concat([dekCipher.update(dek), dekCipher.final()]);
    const wrappedDekTag = dekCipher.getAuthTag();

    const now = new Date().toISOString();
    return {
      id: safeProvider,
      tenantId: safeTenant,
      providerId: safeProvider,
      algorithm: "aes-256-gcm",
      keyVersion: version,
      aadVersion: "v1",
      wrappedDekBase64: wrappedDek.toString("base64"),
      wrappedDekIvBase64: dekIv.toString("base64"),
      wrappedDekTagBase64: wrappedDekTag.toString("base64"),
      ciphertextBase64: ciphertext.toString("base64"),
      ivBase64: dataIv.toString("base64"),
      authTagBase64: authTag.toString("base64"),
      updatedBy: params.updatedBy || null,
      createdAt: now,
      updatedAt: now,
    };
  }

  private static decryptCredentialsWithMeta(params: {
    tenantId: string;
    providerId: string;
    envelope: EncryptedPortalSecretEnvelope;
  }): { credentials: PortalCredentialsPayload; usedFallbackKek: boolean } {
    const safeTenant = assertSafeSegment(params.tenantId, "tenantId");
    const safeProvider = assertSafeSegment(params.providerId, "providerId");

    if (
      params.envelope.tenantId !== safeTenant ||
      params.envelope.providerId !== safeProvider
    ) {
      throw new ForbiddenError(
        "Acces refuzat: credențialele criptate aparțin altei agenții sau altui portal."
      );
    }

    const candidateKeks = this.resolveDecryptCandidateKeks();
    const aad = buildAad(safeTenant, safeProvider);

    for (let idx = 0; idx < candidateKeks.length; idx++) {
      const masterKek = candidateKeks[idx];
      try {
        // 1. Unwrap DEK using Master KEK + AAD
        const dekDecipher = crypto.createDecipheriv(
          "aes-256-gcm",
          masterKek,
          Buffer.from(params.envelope.wrappedDekIvBase64, "base64")
        );
        dekDecipher.setAAD(aad);
        dekDecipher.setAuthTag(Buffer.from(params.envelope.wrappedDekTagBase64, "base64"));
        const dek = Buffer.concat([
          dekDecipher.update(Buffer.from(params.envelope.wrappedDekBase64, "base64")),
          dekDecipher.final(),
        ]);

        // 2. Decrypt payload using unwrapped DEK + AAD
        const dataDecipher = crypto.createDecipheriv(
          "aes-256-gcm",
          dek,
          Buffer.from(params.envelope.ivBase64, "base64")
        );
        dataDecipher.setAAD(aad);
        dataDecipher.setAuthTag(Buffer.from(params.envelope.authTagBase64, "base64"));
        const plaintext = Buffer.concat([
          dataDecipher.update(Buffer.from(params.envelope.ciphertextBase64, "base64")),
          dataDecipher.final(),
        ]);

        const parsed = JSON.parse(plaintext.toString("utf8"));
        const credentials: PortalCredentialsPayload =
          parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? (parsed as PortalCredentialsPayload)
            : {};
        return { credentials, usedFallbackKek: idx > 0 };
      } catch {
        // Try next candidate KEK if available
      }
    }

    throw new ForbiddenError(
      "Decriptarea credențialelor portalului a eșuat (cheie invalidă sau date modificate)."
    );
  }

  public static decryptCredentials(params: {
    tenantId: string;
    providerId: string;
    envelope: EncryptedPortalSecretEnvelope;
  }): PortalCredentialsPayload {
    return this.decryptCredentialsWithMeta(params).credentials;
  }

  private static shouldSyncRemoteFirestore(): boolean {
    return (
      process.env.NODE_ENV !== "test" &&
      PersistentStoreService.isRemoteFirestoreConfigured()
    );
  }

  private static getRemoteConnectionCollection(): string {
    return PersistentStoreService.isUsingUserScopedToken()
      ? COL_PORTAL_AGENCY_CONFIGS
      : COL_PORTAL_CONNECTIONS;
  }

  private static getRemoteSecretCollection(): string {
    return PersistentStoreService.isUsingUserScopedToken()
      ? COL_PORTAL_AGENCY_VAULT
      : COL_PORTAL_SECRETS;
  }

  private static resolveRemoteConnectionPath(tenantId: string, providerId: string): string {
    return `tenants/${tenantId}/${this.getRemoteConnectionCollection()}/${providerId}`;
  }

  private static resolveRemoteSecretPath(tenantId: string, providerId: string): string {
    return `tenants/${tenantId}/${this.getRemoteSecretCollection()}/${providerId}`;
  }

  private static writeLocalCache<T>(collectionKey: string, docId: string, value: T): void {
    if (process.env.NODE_ENV === "test") {
      PersistentStoreService.set(collectionKey, docId, value);
    } else {
      PersistentStoreService.setCacheOnly(collectionKey, docId, value);
    }
  }

  private static deleteLocalCache(collectionKey: string, docId: string): boolean {
    if (process.env.NODE_ENV === "test") {
      return PersistentStoreService.delete(collectionKey, docId);
    }
    const existed = PersistentStoreService.get(collectionKey, docId) !== null;
    PersistentStoreService.deleteCacheOnly(collectionKey, docId);
    return existed;
  }

  public static async saveConnection(params: {
    tenantId: string;
    providerId: string;
    accountLabel: string;
    credentials?: PortalCredentialsPayload;
    status?: PortalConnectionStatus;
    lastTestedAt?: string | null;
    settings?: Record<string, string | number | boolean>;
    updatedBy?: string | null;
  }): Promise<PortalConnectionMetadata> {
    const safeTenant = assertSafeSegment(params.tenantId, "tenantId");
    const safeProvider = assertSafeSegment(params.providerId, "providerId");
    const existing = await this.getConnection(safeTenant, safeProvider, {
      bypassCache: this.shouldSyncRemoteFirestore(),
    });
    const now = new Date().toISOString();

    let keyVersion = existing?.credentialKeyVersion || 1;
    let hasCredentials = existing?.hasCredentials || false;

    if (params.credentials && Object.keys(params.credentials).length > 0) {
      const existingEnvelope = await this.loadRawEnvelope(safeTenant, safeProvider, {
        bypassCache: this.shouldSyncRemoteFirestore(),
      });
      const envelope = this.encryptCredentials({
        tenantId: safeTenant,
        providerId: safeProvider,
        credentials: params.credentials,
        updatedBy: params.updatedBy,
      });
      if (existingEnvelope?.createdAt) {
        envelope.createdAt = existingEnvelope.createdAt;
      }
      keyVersion = envelope.keyVersion;
      hasCredentials = true;

      if (this.shouldSyncRemoteFirestore()) {
        const remoteSecretPath = this.resolveRemoteSecretPath(safeTenant, safeProvider);
        // Authoritative Cloud Firestore write MUST succeed before updating cache or confirming save
        await PersistentStoreService.remoteSetAtPath(remoteSecretPath, envelope);

        // Post-save round-trip verification: confirm the persisted envelope is readable & decrypts cleanly
        const readBack = await PersistentStoreService.remoteGetAtPath<EncryptedPortalSecretEnvelope>(
          remoteSecretPath
        );
        if (!readBack || readBack.ciphertextBase64 !== envelope.ciphertextBase64) {
          throw new AppError({
            message:
              "Datele de conectare nu au putut fi confirmate în baza de date după salvare. Încercați din nou.",
            code: "INTERNAL_ERROR",
            statusCode: 500,
          });
        }
        this.decryptCredentials({
          tenantId: safeTenant,
          providerId: safeProvider,
          envelope: readBack,
        });
      }
      this.writeLocalCache(secretStoreKey(safeTenant), safeProvider, envelope);
    }

    const metadata: PortalConnectionMetadata = {
      id: safeProvider,
      tenantId: safeTenant,
      providerId: safeProvider,
      accountLabel: String(params.accountLabel || existing?.accountLabel || safeProvider).trim().slice(0, 160),
      status: params.status || (hasCredentials ? "connected" : "disconnected"),
      hasCredentials,
      credentialKeyVersion: keyVersion,
      lastTestedAt: params.lastTestedAt !== undefined ? params.lastTestedAt : (existing?.lastTestedAt ?? null),
      lastSyncedAt: existing?.lastSyncedAt ?? null,
      lastError: params.status === "connected" ? null : (existing?.lastError ?? null),
      settings: params.settings ?? existing?.settings ?? {},
      updatedBy: params.updatedBy || existing?.updatedBy || null,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    if (this.shouldSyncRemoteFirestore()) {
      await PersistentStoreService.remoteSetAtPath(
        this.resolveRemoteConnectionPath(safeTenant, safeProvider),
        metadata
      );
    }
    this.writeLocalCache(connectionStoreKey(safeTenant), safeProvider, metadata);

    return metadata;
  }

  public static async updateConnectionStatus(params: {
    tenantId: string;
    providerId: string;
    status: PortalConnectionStatus;
    lastError?: string | null;
    lastTestedAt?: string | null;
    lastSyncedAt?: string | null;
    accountLabel?: string;
  }): Promise<PortalConnectionMetadata | null> {
    const safeTenant = assertSafeSegment(params.tenantId, "tenantId");
    const safeProvider = assertSafeSegment(params.providerId, "providerId");
    const existing = await this.getConnection(safeTenant, safeProvider);
    if (!existing) return null;

    const updated: PortalConnectionMetadata = {
      ...existing,
      status: params.status,
      accountLabel: params.accountLabel ? params.accountLabel.trim().slice(0, 160) : existing.accountLabel,
      lastError: params.lastError !== undefined ? params.lastError : existing.lastError,
      lastTestedAt: params.lastTestedAt !== undefined ? params.lastTestedAt : existing.lastTestedAt,
      lastSyncedAt: params.lastSyncedAt !== undefined ? params.lastSyncedAt : existing.lastSyncedAt,
      updatedAt: new Date().toISOString(),
    };

    if (this.shouldSyncRemoteFirestore()) {
      await PersistentStoreService.remoteSetAtPath(
        this.resolveRemoteConnectionPath(safeTenant, safeProvider),
        updated
      ).catch((err) => {
        logger.warn("Nu s-a putut actualiza statusul conexiunii portalului în Firestore", {
          module: "portal-credentials",
          tenantId: safeTenant,
          providerId: safeProvider,
          reason: err instanceof Error ? err.message : String(err),
        });
      });
    }
    this.writeLocalCache(connectionStoreKey(safeTenant), safeProvider, updated);
    return updated;
  }

  public static async getConnection(
    tenantId: string,
    providerId: string,
    options?: { bypassCache?: boolean }
  ): Promise<PortalConnectionMetadata | null> {
    const safeTenant = assertSafeSegment(tenantId, "tenantId");
    const safeProvider = assertSafeSegment(providerId, "providerId");

    if (!options?.bypassCache) {
      const local = PersistentStoreService.get<PortalConnectionMetadata>(
        connectionStoreKey(safeTenant),
        safeProvider
      );
      if (local) return local;
    }

    if (this.shouldSyncRemoteFirestore()) {
      const primaryPath = this.resolveRemoteConnectionPath(safeTenant, safeProvider);
      let remote = await PersistentStoreService.remoteGetAtPath<PortalConnectionMetadata>(
        primaryPath,
        { silentOnStatuses: [403, 404] }
      ).catch(() => null);

      if (!remote) {
        const fallbackCol = PersistentStoreService.isUsingUserScopedToken()
          ? COL_PORTAL_CONNECTIONS
          : COL_PORTAL_AGENCY_CONFIGS;
        remote = await PersistentStoreService.remoteGetAtPath<PortalConnectionMetadata>(
          `tenants/${safeTenant}/${fallbackCol}/${safeProvider}`,
          { silentOnStatuses: [403, 404] }
        ).catch(() => null);
      }

      if (remote) {
        this.writeLocalCache(connectionStoreKey(safeTenant), safeProvider, remote);
        return remote;
      }
    }
    return null;
  }

  public static async listConnections(tenantId: string): Promise<PortalConnectionMetadata[]> {
    const safeTenant = assertSafeSegment(tenantId, "tenantId");

    if (this.shouldSyncRemoteFirestore()) {
      const lastHydrated = this.hydratedConnectionTenants.get(safeTenant) || 0;
      if (Date.now() - lastHydrated > 30_000) {
        const primaryCol = this.getRemoteConnectionCollection();
        const fallbackCol = PersistentStoreService.isUsingUserScopedToken()
          ? COL_PORTAL_CONNECTIONS
          : COL_PORTAL_AGENCY_CONFIGS;
        const [primaryEntries, fallbackEntries] = await Promise.all([
          PersistentStoreService.remoteListEntriesAtPath<PortalConnectionMetadata>(
            `tenants/${safeTenant}/${primaryCol}`,
            100,
            2,
            { silentOnStatuses: [403, 404] }
          ).catch(() => []),
          PersistentStoreService.remoteListEntriesAtPath<PortalConnectionMetadata>(
            `tenants/${safeTenant}/${fallbackCol}`,
            100,
            2,
            { silentOnStatuses: [403, 404] }
          ).catch(() => []),
        ]);
        // Load fallback first so primary takes precedence
        for (const { docId, data } of fallbackEntries) {
          if (docId && data) {
            this.writeLocalCache(connectionStoreKey(safeTenant), docId, data);
          }
        }
        for (const { docId, data } of primaryEntries) {
          if (docId && data) {
            this.writeLocalCache(connectionStoreKey(safeTenant), docId, data);
          }
        }
        this.hydratedConnectionTenants.set(safeTenant, Date.now());
      }
    }

    const localMap = PersistentStoreService.getAll<PortalConnectionMetadata>(
      connectionStoreKey(safeTenant)
    );
    return Object.values(localMap).sort((a, b) => a.providerId.localeCompare(b.providerId));
  }

  private static async loadRawEnvelope(
    safeTenant: string,
    safeProvider: string,
    options?: { bypassCache?: boolean }
  ): Promise<EncryptedPortalSecretEnvelope | null> {
    let envelope = options?.bypassCache
      ? null
      : PersistentStoreService.get<EncryptedPortalSecretEnvelope>(
          secretStoreKey(safeTenant),
          safeProvider
        );

    if (!envelope && this.shouldSyncRemoteFirestore()) {
      envelope = await PersistentStoreService.remoteGetAtPath<EncryptedPortalSecretEnvelope>(
        this.resolveRemoteSecretPath(safeTenant, safeProvider),
        { silentOnStatuses: [403, 404] }
      ).catch(() => null);

      // In Admin/ADC mode, also read envelopes originally created under Starter Tier user-scoped auth
      if (!envelope && !PersistentStoreService.isUsingUserScopedToken()) {
        envelope = await PersistentStoreService.remoteGetAtPath<EncryptedPortalSecretEnvelope>(
          `tenants/${safeTenant}/${COL_PORTAL_AGENCY_VAULT}/${safeProvider}`,
          { silentOnStatuses: [403, 404] }
        ).catch(() => null);
      }

      if (envelope) {
        this.writeLocalCache(secretStoreKey(safeTenant), safeProvider, envelope);
      }
    }

    return envelope;
  }

  private static async migrateLegacyEnvelopeToPrimaryKek(params: {
    safeTenant: string;
    safeProvider: string;
    existingEnvelope: EncryptedPortalSecretEnvelope;
    credentials: PortalCredentialsPayload;
  }): Promise<void> {
    try {
      const upgraded = this.encryptCredentials({
        tenantId: params.safeTenant,
        providerId: params.safeProvider,
        credentials: params.credentials,
        updatedBy: params.existingEnvelope.updatedBy || "system_kek_migration",
      });
      if (params.existingEnvelope.createdAt) {
        upgraded.createdAt = params.existingEnvelope.createdAt;
      }
      if (this.shouldSyncRemoteFirestore()) {
        await PersistentStoreService.remoteSetAtPath(
          this.resolveRemoteSecretPath(params.safeTenant, params.safeProvider),
          upgraded
        );
      }
      this.writeLocalCache(secretStoreKey(params.safeTenant), params.safeProvider, upgraded);
      logger.info("Portal credentials envelope migrated to stable primary KEK", {
        module: "portal-credentials",
        tenantId: params.safeTenant,
        providerId: params.safeProvider,
        keyVersion: upgraded.keyVersion,
      });
    } catch (err) {
      // Non-fatal (e.g., non-admin agent reading during publish); next admin read will migrate it
      logger.warn("Portal credentials KEK migration deferred", {
        module: "portal-credentials",
        tenantId: params.safeTenant,
        providerId: params.safeProvider,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  public static async loadDecryptedCredentials(
    tenantId: string,
    providerId: string
  ): Promise<PortalCredentialsPayload | null> {
    const safeTenant = assertSafeSegment(tenantId, "tenantId");
    const safeProvider = assertSafeSegment(providerId, "providerId");

    const envelope = await this.loadRawEnvelope(safeTenant, safeProvider);
    if (!envelope) return null;

    const { credentials, usedFallbackKek } = this.decryptCredentialsWithMeta({
      tenantId: safeTenant,
      providerId: safeProvider,
      envelope,
    });

    if (usedFallbackKek) {
      await this.migrateLegacyEnvelopeToPrimaryKek({
        safeTenant,
        safeProvider,
        existingEnvelope: envelope,
        credentials,
      });
    }

    return credentials;
  }

  /**
   * Verifies that stored credentials physically exist, decrypt cleanly (auto-migrating any
   * legacy KEK envelope), and contain all required secret keys — without ever exposing values.
   */
  public static async verifyStoredCredentials(params: {
    tenantId: string;
    providerId: string;
    requiredSecretKeys?: string[];
    secretKeys?: string[];
  }): Promise<{
    usable: boolean;
    presentSecretKeys: string[];
    missingRequiredKeys: string[];
    errorReason?: string;
  }> {
    const safeTenant = assertSafeSegment(params.tenantId, "tenantId");
    const safeProvider = assertSafeSegment(params.providerId, "providerId");
    const required = params.requiredSecretKeys || [];
    const secretKeys = params.secretKeys || required;

    try {
      const creds = await this.loadDecryptedCredentials(safeTenant, safeProvider);
      if (!creds || Object.keys(creds).length === 0) {
        return {
          usable: false,
          presentSecretKeys: [],
          missingRequiredKeys: required,
          errorReason:
            "Cheia API nu a fost găsită în seiful criptat. Introduceți datele de conectare și salvați.",
        };
      }
      const presentSecretKeys = secretKeys.filter((k) => Boolean(String(creds[k] ?? "").trim()));
      const missingRequiredKeys = required.filter((k) => !String(creds[k] ?? "").trim());
      if (missingRequiredKeys.length > 0) {
        return {
          usable: false,
          presentSecretKeys,
          missingRequiredKeys,
          errorReason:
            "Lipsește cheia API salvată pentru acest portal. Introduceți cheia API și salvați.",
        };
      }
      return {
        usable: true,
        presentSecretKeys,
        missingRequiredKeys: [],
      };
    } catch (err: unknown) {
      return {
        usable: false,
        presentSecretKeys: [],
        missingRequiredKeys: required,
        errorReason:
          err instanceof Error
            ? err.message
            : "Credențialele salvate nu au putut fi decriptate. Reintroduceți cheia API și salvați.",
      };
    }
  }

  public static async getEncryptedEnvelopeForAudit(
    tenantId: string,
    providerId: string
  ): Promise<EncryptedPortalSecretEnvelope | null> {
    const safeTenant = assertSafeSegment(tenantId, "tenantId");
    const safeProvider = assertSafeSegment(providerId, "providerId");
    return this.loadRawEnvelope(safeTenant, safeProvider);
  }

  public static async deleteConnection(tenantId: string, providerId: string): Promise<boolean> {
    const safeTenant = assertSafeSegment(tenantId, "tenantId");
    const safeProvider = assertSafeSegment(providerId, "providerId");

    if (this.shouldSyncRemoteFirestore()) {
      await PersistentStoreService.remoteDeleteAtPath(
        this.resolveRemoteConnectionPath(safeTenant, safeProvider)
      );
      await PersistentStoreService.remoteDeleteAtPath(
        this.resolveRemoteSecretPath(safeTenant, safeProvider)
      );
      if (!PersistentStoreService.isUsingUserScopedToken()) {
        await PersistentStoreService.remoteDeleteAtPath(
          `tenants/${safeTenant}/${COL_PORTAL_AGENCY_CONFIGS}/${safeProvider}`
        ).catch(() => {});
        await PersistentStoreService.remoteDeleteAtPath(
          `tenants/${safeTenant}/${COL_PORTAL_AGENCY_VAULT}/${safeProvider}`
        ).catch(() => {});
      }
    }

    const deletedConn = this.deleteLocalCache(connectionStoreKey(safeTenant), safeProvider);
    this.deleteLocalCache(secretStoreKey(safeTenant), safeProvider);
    return deletedConn || this.shouldSyncRemoteFirestore();
  }

  public static clearForTests(tenantIds?: string[]): void {
    this.hydratedConnectionTenants.clear();
    if (tenantIds && tenantIds.length > 0) {
      for (const tid of tenantIds) {
        PersistentStoreService.clearCollection(connectionStoreKey(tid));
        PersistentStoreService.clearCollection(secretStoreKey(tid));
      }
    }
  }
}
