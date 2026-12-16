import { createHash } from "node:crypto";
import { logger } from "../../logger/logger";
import {
  mapCanonicalToRomimoPayload,
  normKey,
  ROMIMO_LIMITS,
  stripDiacritics,
  validateForRomimoPubli24,
  type RomimoLocationResolved,
} from "../mappers/map_romimo-publi24-taxonomy";
import { PortalMediaResolverService } from "../svc_portal-media-resolver";
import {
  PortalProviderError,
  type CanonicalPropertySpecs,
  type ExternalPortalProvider,
  type PortalCredentialsPayload,
  type PortalOperationContext,
  type PortalProviderCapabilities,
  type PortalPublicationStatus,
  type PortalPublishResult,
  type PortalStatusResult,
  type PortalValidationResult,
} from "../typ_portal-provider";

const ALLOWED_ROMIMO_HOSTS = new Set(["services.romimo.ro"]);
const DEFAULT_ROMIMO_BASE_URL = "https://services.romimo.ro";
const API_VERSION_HEADER = "2";
const TOKEN_TTL_MS = 23 * 60 * 60 * 1000; // Refresh slightly before 24h JWT expiry
const RESOURCE_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

interface CachedJwtToken {
  token: string;
  expiresAtMs: number;
  fingerprint: string;
}

interface CachedResourceList {
  items: string[];
  expiresAtMs: number;
}

export function assertSafeRomimoBaseUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || "").trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new PortalProviderError({
      message: "URL endpoint invalid pentru Romimo / Publi24.",
      statusCode: 500,
      code: "ROMIMO_INVALID_ENDPOINT",
      retryable: false,
    });
  }

  if (parsed.username || parsed.password) {
    throw new PortalProviderError({
      message: "Endpoint neautorizat pentru Romimo / Publi24.",
      statusCode: 400,
      code: "ROMIMO_UNTRUSTED_ENDPOINT",
      retryable: false,
    });
  }

  const host = parsed.hostname.toLowerCase();
  const isTestLoopback =
    process.env.NODE_ENV === "test" &&
    (host === "127.0.0.1" || host === "localhost") &&
    (parsed.protocol === "http:" || parsed.protocol === "https:");

  if (isTestLoopback) return trimmed;

  if (parsed.protocol !== "https:" || !ALLOWED_ROMIMO_HOSTS.has(host)) {
    throw new PortalProviderError({
      message: "Doar gazda oficială HTTPS services.romimo.ro este permisă.",
      statusCode: 400,
      code: "ROMIMO_UNTRUSTED_ENDPOINT",
      retryable: false,
    });
  }

  return trimmed;
}

function extractErrorMessage(body: unknown, fallback: string): string {
  if (!body) return fallback;
  if (typeof body === "string") {
    const trimmed = body.trim();
    if (!trimmed) return fallback;
    if (/^<(?:!doctype|html|head|body)\b/i.test(trimmed) || /<html[\s>]/i.test(trimmed)) {
      return fallback;
    }
    return trimmed.slice(0, 400);
  }
  if (typeof body === "object") {
    const obj = body as Record<string, unknown>;
    const detail = String(obj.detail || obj.title || obj.message || obj.error || "").trim();
    if (detail) return detail.slice(0, 400);
    if (obj.errors && typeof obj.errors === "object") {
      const flat = Object.entries(obj.errors as Record<string, unknown>)
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
        .join("; ");
      if (flat) return flat.slice(0, 400);
    }
  }
  return fallback;
}

function extractBucharestSectorQuery(canonical: CanonicalPropertySpecs): string | null {
  const candidates = [
    canonical.geo.sector,
    canonical.geo.city,
    canonical.geo.zone,
  ];
  for (const raw of candidates) {
    const m = normKey(raw || "").match(/\bsector(?:ul)?\s*([1-6])\b/);
    if (m) return `sector ${m[1]}`;
  }
  return null;
}

function findBestNomenclatureMatch(candidates: string[], query: string): string | null {
  const target = normKey(query);
  if (!target || candidates.length === 0) return null;

  // 1. Exact diacritic-insensitive match
  for (const c of candidates) {
    if (normKey(c) === target) return c;
  }
  // 2. Starts-with or contains match
  for (const c of candidates) {
    const nc = normKey(c);
    if (nc.includes(target) || target.includes(nc)) return c;
  }
  return null;
}

/**
 * Live External Portal Adapter: **Publi24.ro & Romimo.ro (Import API V2)**.
 *
 * Publishing through Romimo Import API V2 automatically synchronizes ads across
 * both Publi24.ro and Romimo.ro under the agency's active Romimo/Publi24 account.
 *
 * Security & Resilience Guarantees:
 * - Strictly allowlists `https://services.romimo.ro` (SSRF-safe).
 * - Sends `x-api-version: 2` on every request; caches 24h JWT bearer tokens per
 *   tenant credential fingerprint and auto-refreshes + retries once on HTTP 402/401.
 * - Never logs raw API keys or bearer tokens.
 * - Dynamically caches `/api/Resources/County`, `/City`, and `/Area` nomenclatures
 *   so Romanian location strings resolve accurately without extra boilerplate.
 */
export class RomimoPubli24PortalProvider implements ExternalPortalProvider {
  public readonly providerId = "publi24_romimo";
  public readonly displayName = "Publi24.ro & Romimo.ro";
  public readonly integrationMode = "api" as const;
  public readonly description =
    "Integrare oficială Romimo / Publi24 Import API V2 (publicare simultană pe Publi24.ro și Romimo.ro, actualizare, pauză, repostare și retragere).";

  public readonly capabilities: PortalProviderCapabilities = {
    supportsInstantPublish: true,
    supportsUpdate: true,
    supportsPause: true,
    supportsWithdraw: true,
    supportsStatusSync: true,
    supportsMediaOrdering: true,
    requiresCredentials: true,
  };

  private readonly requestTimeoutMs: number;
  private baseUrlOverrideForTests: string | null = null;
  private tokenCache = new Map<string, CachedJwtToken>();
  private resourceCache = new Map<string, CachedResourceList>();

  constructor(options?: { requestTimeoutMs?: number; baseUrlOverrideForTests?: string }) {
    this.requestTimeoutMs = options?.requestTimeoutMs ?? 20_000;
    this.baseUrlOverrideForTests = options?.baseUrlOverrideForTests ?? null;
  }

  public setTestBaseUrlForTests(url: string | null): void {
    this.baseUrlOverrideForTests = url;
  }

  public clearRuntimeCachesForTests(): void {
    this.tokenCache.clear();
    this.resourceCache.clear();
  }

  private getBaseUrl(): string {
    return assertSafeRomimoBaseUrl(this.baseUrlOverrideForTests || DEFAULT_ROMIMO_BASE_URL);
  }

  private credentialFingerprint(apiKey: string, email: string): string {
    return createHash("sha256").update(`${apiKey}:${email}`).digest("hex").slice(0, 24);
  }

  private extractCredentials(credentials: PortalCredentialsPayload): {
    apiKey: string;
    accountEmail: string;
  } {
    const apiKey = String(credentials.apiKey || "").trim();
    const accountEmail = String(credentials.accountEmail || "").trim();
    if (!apiKey) {
      throw new PortalProviderError({
        message: "Lipsește cheia API (apiKey) pentru Publi24 / Romimo.",
        statusCode: 400,
        code: "ROMIMO_MISSING_API_KEY",
        retryable: false,
        isAuthError: true,
      });
    }
    if (!accountEmail) {
      throw new PortalProviderError({
        message: "Lipsește adresa de email a contului Publi24 / Romimo.",
        statusCode: 400,
        code: "ROMIMO_MISSING_EMAIL",
        retryable: false,
      });
    }
    return { apiKey, accountEmail };
  }

  private async fetchJsonOrText(
    url: string,
    init: RequestInit,
    timeoutOverrideMs?: number
  ): Promise<{ status: number; ok: boolean; body: unknown }> {
    const controller = new AbortController();
    const effectiveTimeout = timeoutOverrideMs ?? this.requestTimeoutMs;
    const timer = setTimeout(() => controller.abort(), effectiveTimeout);
    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });
      const text = await response.text();
      let body: unknown = text;
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          body = text;
        }
      }
      return { status: response.status, ok: response.ok, body };
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === "AbortError";
      throw new PortalProviderError({
        message: isAbort
          ? "Conexiunea cu Publi24 / Romimo a expirat (timeout)."
          : "Eroare de rețea la comunicarea cu serverul Publi24 / Romimo.",
        statusCode: 503,
        code: isAbort ? "ROMIMO_TIMEOUT" : "ROMIMO_NETWORK_ERROR",
        retryable: true,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Acquires or returns a cached 24h JWT bearer token via `POST /api/Token?ApiKey=...`.
   */
  private async getBearerToken(
    apiKey: string,
    accountEmail: string,
    forceRefresh = false
  ): Promise<string> {
    const fp = this.credentialFingerprint(apiKey, accountEmail);
    const cached = this.tokenCache.get(fp);
    if (!forceRefresh && cached && cached.expiresAtMs > Date.now()) {
      return cached.token;
    }

    const url = `${this.getBaseUrl()}/api/Token?ApiKey=${encodeURIComponent(apiKey)}`;
    const res = await this.fetchJsonOrText(url, {
      method: "POST",
      headers: {
        "x-api-version": API_VERSION_HEADER,
        Accept: "application/json, text/plain",
      },
    });

    if (!res.ok) {
      throw new PortalProviderError({
        message: extractErrorMessage(
          res.body,
          "Autentificarea pe Publi24 / Romimo a eșuat. Verificați API Key-ul."
        ),
        statusCode: res.status,
        code: "ROMIMO_AUTH_FAILED",
        retryable: res.status >= 500 || res.status === 429,
        isAuthError: res.status === 401 || res.status === 402 || res.status === 403,
      });
    }

    const rawToken =
      typeof res.body === "string"
        ? res.body.replace(/^"|"$/g, "").trim()
        : typeof res.body === "object" && res.body !== null
          ? String((res.body as Record<string, unknown>).token || (res.body as Record<string, unknown>).access_token || "").trim()
          : "";

    if (!rawToken) {
      throw new PortalProviderError({
        message: "Serverul Publi24 / Romimo nu a returnat un token de autorizare valid.",
        statusCode: 502,
        code: "ROMIMO_EMPTY_TOKEN",
        retryable: true,
      });
    }

    this.tokenCache.set(fp, {
      token: rawToken,
      expiresAtMs: Date.now() + TOKEN_TTL_MS,
      fingerprint: fp,
    });
    return rawToken;
  }

  /**
   * Executes an authenticated Romimo API V2 request with automatic single
   * token refresh & retry on HTTP 402 (Expired token) or 401 (Invalid token).
   */
  private async requestAuthenticated(params: {
    apiKey: string;
    accountEmail: string;
    method: "GET" | "POST" | "PUT" | "DELETE";
    pathAndQuery: string;
    jsonBody?: unknown;
  }): Promise<{ status: number; ok: boolean; body: unknown }> {
    const attempt = async (forceRefresh: boolean) => {
      const token = await this.getBearerToken(params.apiKey, params.accountEmail, forceRefresh);
      const headers: Record<string, string> = {
        "x-api-version": API_VERSION_HEADER,
        Authorization: `Bearer ${token}`,
        Accept: "application/json, text/plain",
      };
      const init: RequestInit = { method: params.method, headers };
      if (params.jsonBody !== undefined) {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(params.jsonBody);
      }
      return this.fetchJsonOrText(`${this.getBaseUrl()}${params.pathAndQuery}`, init);
    };

    let res = await attempt(false);
    if (res.status === 402 || res.status === 401) {
      res = await attempt(true);
    }
    return res;
  }

  private async fetchCachedResourceStrings(cacheKey: string, pathAndQuery: string): Promise<string[]> {
    const hit = this.resourceCache.get(cacheKey);
    if (hit && hit.expiresAtMs > Date.now()) {
      return hit.items;
    }
    try {
      const res = await this.fetchJsonOrText(
        `${this.getBaseUrl()}${pathAndQuery}`,
        {
          method: "GET",
          headers: {
            "x-api-version": API_VERSION_HEADER,
            Accept: "application/json",
          },
        },
        Math.min(this.requestTimeoutMs, 4_000)
      );
      if (!res.ok || !Array.isArray(res.body)) return [];
      const items = res.body
        .map((entry) => {
          if (typeof entry === "string") return entry.trim();
          if (entry && typeof entry === "object") {
            const obj = entry as Record<string, unknown>;
            return String(obj.name || obj.countyName || obj.cityName || obj.areaName || "").trim();
          }
          return "";
        })
        .filter(Boolean);
      this.resourceCache.set(cacheKey, { items, expiresAtMs: Date.now() + RESOURCE_CACHE_TTL_MS });
      return items;
    } catch {
      return [];
    }
  }

  private async resolveLocationAgainstNomenclature(
    canonical: CanonicalPropertySpecs
  ): Promise<RomimoLocationResolved> {
    const rawCounty = stripDiacritics(canonical.geo.county || canonical.geo.city || "Bucuresti");
    const rawCity = stripDiacritics(canonical.geo.city || canonical.geo.county || "Bucuresti");
    const rawArea = stripDiacritics(canonical.geo.zone || canonical.geo.sector || "");

    const counties = await this.fetchCachedResourceStrings("counties", "/api/Resources/County");
    const matchedCounty = findBestNomenclatureMatch(counties, rawCounty) || rawCounty;
    const isBucharest = normKey(matchedCounty).includes("bucuresti");

    const cities = await this.fetchCachedResourceStrings(
      `cities:${normKey(matchedCounty)}`,
      `/api/Resources/City?County=${encodeURIComponent(matchedCounty)}`
    );
    const sectorQuery = isBucharest ? extractBucharestSectorQuery(canonical) : null;
    const matchedCity =
      (sectorQuery ? findBestNomenclatureMatch(cities, sectorQuery) : null) ||
      findBestNomenclatureMatch(cities, rawCity) ||
      (isBucharest && cities.length > 0 ? cities[0] : null) ||
      rawCity;

    let matchedArea: string | undefined;
    if (rawArea) {
      const areas = await this.fetchCachedResourceStrings(
        `areas:${normKey(matchedCounty)}:${normKey(matchedCity)}`,
        `/api/Resources/Area?County=${encodeURIComponent(matchedCounty)}&City=${encodeURIComponent(matchedCity)}`
      );
      matchedArea = findBestNomenclatureMatch(areas, rawArea) || undefined;
    }

    return {
      countyName: matchedCounty,
      cityName: matchedCity,
      ...(matchedArea ? { areaName: matchedArea } : {}),
    };
  }

  public validate(
    canonical: CanonicalPropertySpecs,
    rawProperty?: Record<string, any>
  ): PortalValidationResult {
    return validateForRomimoPubli24(canonical, rawProperty);
  }

  public mapPayload(
    canonical: CanonicalPropertySpecs,
    rawProperty?: Record<string, any>
  ): Record<string, unknown> {
    return mapCanonicalToRomimoPayload({
      canonical,
      rawProperty,
      credentials: {},
    }) as unknown as Record<string, unknown>;
  }

  public async testCredentials(
    credentials: PortalCredentialsPayload
  ): Promise<{ ok: boolean; accountLabel?: string; message?: string; packageInfo?: unknown }> {
    try {
      const { apiKey, accountEmail } = this.extractCredentials(credentials);
      // 1. Validate API key by requesting a fresh JWT
      await this.getBearerToken(apiKey, accountEmail, true);

      // 2. Verify account email & package status via GET /api/User/Package
      const pkgRes = await this.requestAuthenticated({
        apiKey,
        accountEmail,
        method: "GET",
        pathAndQuery: `/api/User/Package?Email=${encodeURIComponent(accountEmail)}`,
      });

      if (!pkgRes.ok) {
        const msg = extractErrorMessage(
          pkgRes.body,
          "Token valid, dar adresa de email nu are un pachet activ pe Romimo / Publi24."
        );
        return { ok: false, message: msg };
      }

      const pkg = (pkgRes.body && typeof pkgRes.body === "object"
        ? (pkgRes.body as Record<string, any>)
        : null) as Record<string, any> | null;
      const availAds = pkg?.ads?.available;
      const availPromo = pkg?.promotions?.available;
      const quotaSummary =
        typeof availAds === "number"
          ? ` (${availAds} anunțuri disponibile${typeof availPromo === "number" ? `, ${availPromo} promovări` : ""})`
          : "";

      return {
        ok: true,
        accountLabel: accountEmail,
        message: `Conexiune validată cu succes pe Publi24.ro & Romimo.ro${quotaSummary}.`,
        packageInfo: pkg || undefined,
      };
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Testarea conexiunii Publi24 / Romimo a eșuat.";
      return { ok: false, message: msg };
    }
  }

  private async upsertArticle(
    ctx: PortalOperationContext,
    active: boolean
  ): Promise<PortalPublishResult> {
    const { apiKey, accountEmail } = this.extractCredentials(ctx.credentials);
    const [resolvedLocation, , mediaResult] = await Promise.all([
      this.resolveLocationAgainstNomenclature(ctx.canonical),
      this.getBearerToken(apiKey, accountEmail),
      PortalMediaResolverService.resolvePublicPictures({
        tenantId: ctx.tenantId,
        propertyId: ctx.propertyId,
        canonical: ctx.canonical,
        rawProperty: ctx.rawProperty,
        publicBaseUrl: ctx.publicBaseUrl,
        maxImages: ROMIMO_LIMITS.MAX_PICTURES,
      }),
    ]);

    if (active && mediaResult.totalCandidates > 0 && mediaResult.pictures.length === 0) {
      const msg =
        mediaResult.warningMessage ||
        "Fotografiile proprietății nu pot fi descărcate public de Publi24 / Romimo.";
      logger.warn("Romimo/Publi24 publish blocked: 0 publicly reachable pictures", {
        module: "romimo-publi24-portal",
        tenantId: ctx.tenantId,
        propertyId: ctx.propertyId,
        totalCandidates: mediaResult.totalCandidates,
        skippedUnreachableCount: mediaResult.skippedUnreachableCount,
      });
      throw new PortalProviderError({
        message: msg,
        statusCode: 422,
        code: "ROMIMO_IMAGES_UNREACHABLE",
        retryable: false,
        validationIssues: [
          {
            field: "pictures",
            code: "PICTURES_UNREACHABLE",
            message: msg,
            severity: "error",
          },
        ],
      });
    }

    const dto = mapCanonicalToRomimoPayload({
      canonical: ctx.canonical,
      rawProperty: ctx.rawProperty,
      credentials: ctx.credentials,
      options: {
        active,
        resolvedLocation,
        resolvedPictures: mediaResult.pictures,
        publicBaseUrl: ctx.publicBaseUrl,
      },
    });

    const firstPicHost = (() => {
      try {
        return dto.pictures[0]?.url ? new URL(dto.pictures[0].url).host : null;
      } catch {
        return null;
      }
    })();

    logger.info("Sending article to Romimo / Publi24 API V2", {
      module: "romimo-publi24-portal",
      tenantId: ctx.tenantId,
      propertyId: ctx.propertyId,
      active,
      picturesSentCount: dto.pictures.length,
      picturesSkippedCount: mediaResult.skippedUnreachableCount,
      hostedVia: mediaResult.hostedVia.join(",") || "none",
      firstPictureHost: firstPicHost,
    });

    const res = await this.requestAuthenticated({
      apiKey,
      accountEmail,
      method: "POST",
      pathAndQuery: "/api/Article",
      jsonBody: dto,
    });

    if (!res.ok) {
      const msg = extractErrorMessage(
        res.body,
        `Publicarea pe Publi24 / Romimo a eșuat (HTTP ${res.status}).`
      );
      logger.warn("Romimo/Publi24 POST /api/Article failed", {
        module: "romimo-publi24-portal",
        tenantId: ctx.tenantId,
        propertyId: ctx.propertyId,
        status: res.status,
      });
      throw new PortalProviderError({
        message: msg,
        statusCode: res.status,
        code: `ROMIMO_HTTP_${res.status}`,
        retryable: res.status === 429 || res.status >= 500,
        isAuthError: res.status === 401 || res.status === 402 || res.status === 403,
      });
    }

    const bodyObj =
      res.body && typeof res.body === "object" ? (res.body as Record<string, any>) : {};
    const externalUrl =
      typeof bodyObj.url === "string" && /^https?:\/\//i.test(bodyObj.url)
        ? bodyObj.url
        : typeof bodyObj.articleUrl === "string" && /^https?:\/\//i.test(bodyObj.articleUrl)
          ? bodyObj.articleUrl
          : null;

    const warnings =
      mediaResult.warningMessage && mediaResult.skippedUnreachableCount > 0
        ? [
            {
              field: "pictures",
              code: "PICTURES_PARTIALLY_SKIPPED",
              message: mediaResult.warningMessage,
              severity: "warning" as const,
            },
          ]
        : undefined;

    return {
      externalListingId: dto.ad.externalid,
      externalUrl,
      status: active ? "published" : "paused",
      providerMeta: {
        category: dto.ad.category,
        promoted: dto.ad.promoted,
        allowWhatsApp: dto.contact.allowWhatsApp,
        countyName: dto.location.countyName,
        cityName: dto.location.cityName,
        ...(dto.location.areaName ? { areaName: dto.location.areaName } : {}),
        picturesSentCount: dto.pictures.length,
        picturesSkippedCount: mediaResult.skippedUnreachableCount,
        picturesHostedVia: mediaResult.hostedVia,
        syncedPlatforms: ["publi24.ro", "romimo.ro"],
      },
      ...(warnings ? { warnings } : {}),
    };
  }

  public async publish(ctx: PortalOperationContext): Promise<PortalPublishResult> {
    return this.upsertArticle(ctx, true);
  }

  public async update(ctx: PortalOperationContext): Promise<PortalPublishResult> {
    return this.upsertArticle(ctx, true);
  }

  public async pause(ctx: PortalOperationContext): Promise<PortalPublishResult> {
    return this.upsertArticle(ctx, false);
  }

  public async withdraw(ctx: PortalOperationContext): Promise<PortalPublishResult> {
    const { apiKey, accountEmail } = this.extractCredentials(ctx.credentials);
    const externalId = String(
      ctx.existingPublication?.externalListingId || ctx.canonical.propertyId || ctx.propertyId
    )
      .trim()
      .slice(0, 30);

    const res = await this.requestAuthenticated({
      apiKey,
      accountEmail,
      method: "DELETE",
      pathAndQuery: `/api/Article?Email=${encodeURIComponent(accountEmail)}&ExternalId=${encodeURIComponent(externalId)}`,
    });

    if (!res.ok && res.status !== 404) {
      throw new PortalProviderError({
        message: extractErrorMessage(
          res.body,
          `Retragerea anunțului de pe Publi24 / Romimo a eșuat (HTTP ${res.status}).`
        ),
        statusCode: res.status,
        code: `ROMIMO_DELETE_${res.status}`,
        retryable: res.status === 429 || res.status >= 500,
        isAuthError: res.status === 401 || res.status === 402 || res.status === 403,
      });
    }

    return {
      externalListingId: externalId,
      externalUrl: null,
      status: "withdrawn",
    };
  }

  public async getStatus(ctx: PortalOperationContext): Promise<PortalStatusResult> {
    const { apiKey, accountEmail } = this.extractCredentials(ctx.credentials);
    const externalId = String(
      ctx.existingPublication?.externalListingId || ctx.canonical.propertyId || ctx.propertyId
    )
      .trim()
      .slice(0, 30);

    const res = await this.requestAuthenticated({
      apiKey,
      accountEmail,
      method: "GET",
      pathAndQuery: `/api/Article?Email=${encodeURIComponent(accountEmail)}&ExternalId=${encodeURIComponent(externalId)}`,
    });

    if (res.status === 404) {
      return {
        externalListingId: externalId,
        externalUrl: null,
        status: "withdrawn",
      };
    }

    if (!res.ok) {
      throw new PortalProviderError({
        message: extractErrorMessage(
          res.body,
          `Verificarea statusului pe Publi24 / Romimo a eșuat (HTTP ${res.status}).`
        ),
        statusCode: res.status,
        code: `ROMIMO_STATUS_${res.status}`,
        retryable: res.status === 429 || res.status >= 500,
        isAuthError: res.status === 401 || res.status === 402 || res.status === 403,
      });
    }

    const bodyObj =
      res.body && typeof res.body === "object" ? (res.body as Record<string, any>) : {};
    const isActive = bodyObj?.ad?.active ?? bodyObj?.active;
    const status: PortalPublicationStatus =
      isActive === false ? "paused" : isActive === true ? "published" : "published";
    const externalUrl =
      typeof bodyObj.url === "string" && /^https?:\/\//i.test(bodyObj.url)
        ? bodyObj.url
        : ctx.existingPublication?.externalUrl || null;

    return {
      externalListingId: externalId,
      externalUrl,
      status,
      providerMeta: {
        syncedPlatforms: ["publi24.ro", "romimo.ro"],
      },
    };
  }
}
