import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { CrmTenantStoreService } from "../../crm/svc_crm-tenant-store";
import { logger } from "../../logger/logger";
import { CloudStorageService } from "../../storage/svc_cloud-storage";
import { detectImageMagicBytes } from "../../../../server/security/sec_image-validator";
import { safeAxiosGet } from "../../../../server/security/sec_url-validator";
import { createThumbnail } from "../../../../server/utils/img_thumbnail";
import {
  buildImobiliareCustomReference,
  IMOBILIARE_LIMITS,
  mapCanonicalToImobiliarePayload,
  mapImobiliareRemoteErrorsToIssues,
  normImobiliareKey,
  resolveImobiliareCategoryApi,
  validateForImobiliare,
  type ImobiliareCategoriesDictionary,
  type ImobiliareDataPropertySchema,
} from "../mappers/map_imobiliare-taxonomy";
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
  type PortalValidationIssue,
  type PortalValidationResult,
} from "../typ_portal-provider";

const ALLOWED_IMOBILIARE_HOSTS = new Set([
  "www.imobiliare.ro",
  "imobiliare.ro",
  "imo-prop-staging-web.ringier.tech",
]);

const DEFAULT_IMOBILIARE_PROD_ORIGIN = "https://www.imobiliare.ro";
const DEFAULT_IMOBILIARE_STAGING_ORIGIN = "https://imo-prop-staging-web.ringier.tech";

const NOMENCLATURE_CACHE_TTL_MS = 30 * 60 * 1000;
const AGENT_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_IMAGE_DOWNLOAD_BYTES = 10 * 1024 * 1024; // 10 MB per photo

interface CachedImobiliareToken {
  accessToken: string;
  refreshToken?: string;
  expiresAtMs: number;
  fingerprint: string;
}

interface ImobiliareLocationNode {
  id: number;
  title: string;
  titles?: Record<string, string>;
  custom_display?: string;
  slug?: string;
  depth?: number;
  parent_id?: number | null;
  parent?: { id?: number | string } | null;
  children?: unknown;
  descendants?: unknown;
  locations?: unknown;
  sublocations?: unknown;
  items?: unknown;
}

interface ImobiliareAgentNode {
  id: number;
  email?: string;
  contact_email?: string;
  name?: string;
  list_on_portal?: boolean;
}

interface CacheEntry<T> {
  value: T;
  fetchedAtMs: number;
}

export interface ImobiliareProviderOptions {
  baseOriginOverrideForTests?: string;
  requestTimeoutMs?: number;
  rateLimitMaxPerMin?: number;
}

/**
 * Validates that outbound Imobiliare.ro API URLs strictly use HTTPS and belong
 * to official allowlisted Imobiliare.ro hosts (preventing SSRF).
 * Loopback `127.0.0.1`/`localhost` is permitted ONLY when `NODE_ENV === "test"`.
 */
export function assertSafeImobiliareBaseUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || "").trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new PortalProviderError({
      message: "URL invalid pentru API-ul Imobiliare.ro.",
      statusCode: 500,
      code: "IMOBILIARE_INVALID_ENDPOINT",
      retryable: false,
    });
  }

  if (parsed.username || parsed.password) {
    throw new PortalProviderError({
      message: "URL invalid pentru Imobiliare.ro (credențiale în URL nepermise).",
      statusCode: 400,
      code: "IMOBILIARE_UNTRUSTED_ENDPOINT",
      retryable: false,
    });
  }

  const host = parsed.hostname.toLowerCase();
  const isTestLoopback =
    process.env.NODE_ENV === "test" &&
    (host === "127.0.0.1" || host === "localhost") &&
    (parsed.protocol === "http:" || parsed.protocol === "https:");

  if (isTestLoopback) {
    return trimmed;
  }

  if (parsed.protocol !== "https:" || !ALLOWED_IMOBILIARE_HOSTS.has(host)) {
    throw new PortalProviderError({
      message: "Endpoint neautorizat: doar gazdele oficiale HTTPS Imobiliare.ro sunt permise.",
      statusCode: 400,
      code: "IMOBILIARE_UNTRUSTED_ENDPOINT",
      retryable: false,
    });
  }

  return trimmed;
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const seconds = Number(headerVal);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 300_000);
  }
  const dateMs = Date.parse(headerVal);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, Math.min(dateMs - Date.now(), 300_000));
  }
  return null;
}

function unwrapImobiliareImageUrl(rawUrl: string): string {
  let url = String(rawUrl || "").trim().replace(/&amp;/gi, "&");
  if (!url) return "";
  for (let depth = 0; depth < 3; depth++) {
    if (url.startsWith("/api/proxy-image") || url.includes("/api/proxy-image?")) {
      try {
        const parsed = new URL(url, "https://placeholder.local");
        const inner = parsed.searchParams.get("url");
        if (inner && inner.trim()) {
          url = inner.trim().replace(/&amp;/gi, "&");
          continue;
        }
      } catch {
        break;
      }
    }
    break;
  }
  if (url.startsWith("//")) url = `https:${url}`;
  return url;
}

function extractStorageObjectKey(url: string): string | null {
  let pathname = url;
  if (/^https?:\/\//i.test(pathname)) {
    try {
      pathname = new URL(pathname).pathname;
    } catch {
      return null;
    }
  }
  pathname = pathname.split("?")[0].split("#")[0];
  if (!pathname.startsWith("/api/storage/media/")) return null;
  const suffix = pathname.replace(/^\/api\/storage\/media\//, "");
  const parts = suffix
    .split("/")
    .filter(Boolean)
    .map((seg) => {
      try {
        return decodeURIComponent(seg);
      } catch {
        return seg;
      }
    });
  if (parts.length === 5 && parts[0] === "tenants" && parts[2] === "properties") {
    return parts.join("/");
  }
  if (parts.length === 4 && parts[1] === "properties") {
    return `tenants/${parts.join("/")}`;
  }
  return null;
}

function extractLocalUploadFilename(url: string): string | null {
  let pathname = url;
  if (/^https?:\/\//i.test(pathname)) {
    try {
      pathname = new URL(pathname).pathname;
    } catch {
      return null;
    }
  }
  pathname = pathname.split("?")[0].split("#")[0];
  if (!pathname.startsWith("/uploads/")) return null;
  const base = path.basename(pathname);
  if (!base || base === "." || base === ".." || base.includes("/") || base.includes("\\")) {
    return null;
  }
  return base;
}

function normalizeImobiliarePublicUrl(pathOrUrl: unknown, origin: string): string | null {
  const raw = String(pathOrUrl || "").trim();
  if (!raw) return null;
  try {
    if (/^https?:\/\//i.test(raw)) {
      const u = new URL(raw);
      return u.protocol === "https:" ? u.toString() : null;
    }
    const cleanPath = raw.startsWith("/") ? raw : `/${raw}`;
    const base = origin.startsWith("https://") ? origin : DEFAULT_IMOBILIARE_PROD_ORIGIN;
    return `${base.replace(/\/+$/, "")}${cleanPath}`;
  } catch {
    return null;
  }
}

function decodeBasicHtmlEntities(raw: string): string {
  if (!raw || !raw.includes("&")) return raw;
  return raw
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
    });
}

function coerceLocationNode(raw: unknown): ImobiliareLocationNode | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, any>;
  const id = Number(obj.id);
  if (!Number.isFinite(id) || id <= 0) return null;

  const hasLocationIdentity =
    typeof obj.title === "string" ||
    typeof obj.custom_display === "string" ||
    typeof obj.slug === "string" ||
    obj.depth !== undefined ||
    obj.level !== undefined ||
    (obj.titles && typeof obj.titles === "object");
  if (!hasLocationIdentity) return null;

  const depthRaw = obj.depth ?? obj.level;
  const depthNum = depthRaw !== undefined && depthRaw !== null && depthRaw !== "" ? Number(depthRaw) : undefined;
  const parentIdRaw = obj.parent_id ?? obj.parent?.id;
  const parentIdNum =
    parentIdRaw !== undefined && parentIdRaw !== null && parentIdRaw !== ""
      ? Number(parentIdRaw)
      : null;

  return {
    id: Math.round(id),
    title: typeof obj.title === "string" ? obj.title : "",
    titles:
      obj.titles && typeof obj.titles === "object" && !Array.isArray(obj.titles)
        ? (obj.titles as Record<string, string>)
        : undefined,
    custom_display: typeof obj.custom_display === "string" ? obj.custom_display : undefined,
    slug: typeof obj.slug === "string" ? obj.slug : undefined,
    depth: Number.isFinite(depthNum) ? Math.round(depthNum!) : undefined,
    parent_id: Number.isFinite(parentIdNum) ? Math.round(parentIdNum!) : null,
    children: obj.children,
    descendants: obj.descendants,
    locations: obj.locations,
    sublocations: obj.sublocations,
    items: obj.items,
  };
}

function extractLocationEntries(raw: unknown): unknown[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== "object") return [];

  const obj = raw as Record<string, any>;
  // Single location node (potentially with nested children/descendants)
  if (coerceLocationNode(obj)) {
    return [obj];
  }
  if (obj.data !== undefined) return extractLocationEntries(obj.data);
  if (obj.locations !== undefined) return extractLocationEntries(obj.locations);
  if (obj.children !== undefined) return extractLocationEntries(obj.children);
  if (obj.descendants !== undefined) return extractLocationEntries(obj.descendants);
  if (obj.sublocations !== undefined) return extractLocationEntries(obj.sublocations);
  if (obj.items !== undefined) return extractLocationEntries(obj.items);

  // PHP/Laravel associative arrays serialized as JSON objects: { "8608": { id: 8608, ... }, ... }
  const values = Object.values(obj);
  if (values.some((v) => coerceLocationNode(v) !== null)) {
    return values;
  }
  return [];
}

function flattenLocationTree(raw: unknown): ImobiliareLocationNode[] {
  const flat: ImobiliareLocationNode[] = [];
  const seen = new Set<number>();

  const walk = (container: unknown, parentDepth?: number) => {
    const entries = extractLocationEntries(container);
    for (const entry of entries) {
      const node = coerceLocationNode(entry);
      if (!node) continue;
      if (node.depth === undefined && typeof parentDepth === "number") {
        node.depth = parentDepth + 1;
      }
      if (!seen.has(node.id)) {
        seen.add(node.id);
        flat.push(node);
      }
      const nextParentDepth = node.depth;
      const rawObj = entry as Record<string, unknown>;
      if (node.children !== undefined) walk(node.children, nextParentDepth);
      if (node.descendants !== undefined) walk(node.descendants, nextParentDepth);
      if (node.locations !== undefined) walk(node.locations, nextParentDepth);
      if (node.sublocations !== undefined) walk(node.sublocations, nextParentDepth);
      if (node.items !== undefined) walk(node.items, nextParentDepth);
      if (rawObj.sub_locations !== undefined) walk(rawObj.sub_locations, nextParentDepth);
      if (rawObj.children_recursive !== undefined) walk(rawObj.children_recursive, nextParentDepth);
    }
  };

  walk(raw);
  return flat;
}

function normalizeLocationLabel(raw: string): string {
  return normImobiliareKey(decodeBasicHtmlEntities(raw))
    .replace(/\bsectorul\s*([1-6])\b/g, "sector $1")
    .replace(/^(municipiul|orasul|oras|judetul|judet|cartierul|cartier|zona)\s+/g, "")
    .replace(/\s+(county|judet|judetul)$/g, "")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractCleanZoneCandidates(
  zoneRaw: string,
  cityName: string,
  countyName: string,
  sectorName: string
): string[] {
  const rawTrimmed = String(zoneRaw || "").trim();
  if (!rawTrimmed) return [];

  const normCity = normalizeLocationLabel(cityName);
  const normCounty = normalizeLocationLabel(countyName);
  const normSector = normalizeLocationLabel(sectorName);

  const rawParts = rawTrimmed
    .split(/[,/|;–—]|(?:\s+-\s+)/)
    .map((p) => p.trim())
    .filter(Boolean);

  const candidates: string[] = [];
  const seen = new Set<string>();
  const addCandidate = (val: string) => {
    const cleaned = val
      .replace(/\b(?:sector(?:ul)?\s*[1-6]|s\s*[1-6])\b/gi, "")
      .replace(/^(?:zona|cartier(?:ul)?|metrou)\s+/i, "")
      .replace(/^[\s,\-–—]+|[\s,\-–—]+$/g, "")
      .trim();
    const norm = normalizeLocationLabel(cleaned);
    if (!norm || norm.length < 2) return;
    if (norm === normCity || norm === normCounty || norm === normSector) return;
    if (/^sector\s*[1-6]$/.test(norm)) return;
    if (!seen.has(norm)) {
      seen.add(norm);
      candidates.push(cleaned);
    }
  };

  for (const part of rawParts) {
    addCandidate(part);
  }
  addCandidate(rawTrimmed);
  return candidates;
}

function pickBestLocationMatch(
  candidates: ImobiliareLocationNode[],
  targetRaw: string
): ImobiliareLocationNode | null {
  const target = normalizeLocationLabel(targetRaw);
  if (!target || target.length < 2 || candidates.length === 0) return null;

  const escapedTarget = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const wholeWordRe = new RegExp(`(?:^|\\s)${escapedTarget}(?:\\s|$)`);

  const scoreNode = (node: ImobiliareLocationNode): number => {
    const titleTranslations = node.titles ? Object.values(node.titles) : [];
    const slugTail = node.slug ? node.slug.split("-").slice(-2).join(" ") : "";
    const names = [node.title, node.custom_display, ...titleTranslations, node.slug, slugTail]
      .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      .map((s) => normalizeLocationLabel(s))
      .filter((s) => s.length >= 2);

    let best = 0;
    for (const n of names) {
      if (n === target) return 100;
      if (wholeWordRe.test(n)) best = Math.max(best, 88);
      else if (n.startsWith(target) || target.startsWith(n)) best = Math.max(best, 78);
      else if (n.includes(target) || target.includes(n)) best = Math.max(best, 60);
    }
    return best;
  };

  let bestNode: ImobiliareLocationNode | null = null;
  let bestScore = 0;
  for (const cand of candidates) {
    const sc = scoreNode(cand);
    if (sc > bestScore) {
      bestScore = sc;
      bestNode = cand;
    }
  }
  return bestScore >= 60 ? bestNode : null;
}

function normalizeRemoteListingStatus(stateRaw: unknown, promoStatusRaw?: unknown): PortalPublicationStatus {
  const promo = String(promoStatusRaw || "").trim().toLowerCase();
  if (promo === "online") return "published";
  if (promo === "draft") return "paused";

  const state = String(stateRaw || "").trim().toLowerCase();
  if (state === "online" || state === "active" || state === "published" || state === "live") {
    return "published";
  }
  if (state === "draft" || state === "paused" || state === "inactive" || state === "offline") {
    return "paused";
  }
  if (state === "deleted" || state === "archived" || state === "withdrawn" || state === "removed") {
    return "withdrawn";
  }
  if (state === "rejected" || state === "blocked") {
    return "rejected";
  }
  if (state === "pending" || state === "moderation") {
    return "pending";
  }
  return "published";
}

/**
 * Modular External Portal Adapter: **Imobiliare.ro Publishing API v3**.
 *
 * Strictly decoupled from Publi24/Romimo, Storia.ro, and OLX integrations:
 * - Authenticates via `POST /api/v1/auth/oauth/token` (username + password) with
 *   per-tenant cached Bearer tokens and automatic refresh-token / re-auth retry on 401.
 * - Resolves live taxonomy (`/api/v3/categories/listings`, `/api/v3/data-properties`),
 *   depth-3 locations (`/api/v3/locations` + `/api/v3/locations/{id}`), and agency
 *   agents (`/api/v3/agents` + `/api/v3/agents/filters`) with TTL caching.
 * - Creates/updates listings (`POST /api/v3/listings`, `PUT /api/v3/listings/{custom_reference}`),
 *   uploads ordered binary photos (`POST /api/v3/listings/{custom_reference}/medias`),
 *   toggles online/draft visibility (`POST /api/v3/listings/{custom_reference}/promotions`),
 *   and removes listings (`DELETE /api/v3/listings/{custom_reference}`).
 */
export class ImobiliarePortalProvider implements ExternalPortalProvider {
  public readonly providerId = "imobiliare_ro";
  public readonly displayName = "Imobiliare.ro";
  public readonly integrationMode = "api" as const;
  public readonly description =
    "Integrare oficială Imobiliare.ro Publishing API v3 (autentificare OAuth2, publicare directă, galerie media, pauză draft și retragere).";

  public readonly capabilities: PortalProviderCapabilities = {
    supportsInstantPublish: true,
    supportsUpdate: true,
    supportsPause: true,
    supportsWithdraw: true,
    supportsStatusSync: true,
    supportsMediaOrdering: true,
    requiresCredentials: true,
  };

  private tokenCache = new Map<string, CachedImobiliareToken>();
  private rateWindowByTenant = new Map<string, number[]>();
  private categoriesCache = new Map<string, CacheEntry<ImobiliareCategoriesDictionary>>();
  private dataPropsCache = new Map<string, CacheEntry<Record<string, any>>>();
  private topLocationsCache = new Map<string, CacheEntry<ImobiliareLocationNode[]>>();
  private locationDetailCache = new Map<string, CacheEntry<ImobiliareLocationNode[]>>();
  private agentsCache = new Map<string, CacheEntry<ImobiliareAgentNode[]>>();
  private testBaseOrigin: string | null;
  private timeoutMs: number;
  private rateLimitMaxPerMin: number;

  constructor(options?: ImobiliareProviderOptions) {
    this.testBaseOrigin = options?.baseOriginOverrideForTests || null;
    const envTimeout = Number(process.env.IMOBILIARE_REQUEST_TIMEOUT_MS || "20000");
    this.timeoutMs =
      options?.requestTimeoutMs ?? (Number.isFinite(envTimeout) && envTimeout >= 1000 ? envTimeout : 20000);
    const envRate = Number(process.env.IMOBILIARE_RATE_LIMIT_MAX_PER_MIN || "45");
    this.rateLimitMaxPerMin =
      options?.rateLimitMaxPerMin ?? (Number.isFinite(envRate) && envRate >= 1 ? envRate : 45);
  }

  public setTestBaseOriginForTests(origin: string | null): void {
    if (process.env.NODE_ENV !== "test") return;
    this.testBaseOrigin = origin;
    this.clearRuntimeCachesForTests();
  }

  public clearRuntimeCachesForTests(): void {
    this.tokenCache.clear();
    this.rateWindowByTenant.clear();
    this.categoriesCache.clear();
    this.dataPropsCache.clear();
    this.topLocationsCache.clear();
    this.locationDetailCache.clear();
    this.agentsCache.clear();
  }

  private resolveOrigin(credentials: PortalCredentialsPayload): string {
    if (process.env.NODE_ENV === "test" && this.testBaseOrigin) {
      return assertSafeImobiliareBaseUrl(this.testBaseOrigin);
    }
    const envOverride = String(process.env.IMOBILIARE_API_BASE_URL || "").trim();
    if (envOverride) {
      return assertSafeImobiliareBaseUrl(envOverride);
    }
    const envChoice = String(credentials?.environment || "production").trim().toLowerCase();
    const origin =
      envChoice === "staging" ? DEFAULT_IMOBILIARE_STAGING_ORIGIN : DEFAULT_IMOBILIARE_PROD_ORIGIN;
    return assertSafeImobiliareBaseUrl(origin);
  }

  private resolveUsername(credentials: PortalCredentialsPayload): string {
    return String(credentials?.username || credentials?.accountEmail || "").trim();
  }

  private resolvePassword(credentials: PortalCredentialsPayload): string {
    return String(credentials?.password || "").trim();
  }

  private buildCredentialFingerprint(credentials: PortalCredentialsPayload): string {
    return createHash("sha256")
      .update(
        JSON.stringify([
          this.resolveUsername(credentials),
          this.resolvePassword(credentials),
          String(credentials?.environment || "production"),
        ])
      )
      .digest("hex");
  }

  private enforceTenantRateLimit(tenantId: string): void {
    const now = Date.now();
    const cutoff = now - 60_000;
    const recent = (this.rateWindowByTenant.get(tenantId) || []).filter((ts) => ts > cutoff);
    if (recent.length >= this.rateLimitMaxPerMin) {
      this.rateWindowByTenant.set(tenantId, recent);
      throw new PortalProviderError({
        message: "Limita locală de apeluri către Imobiliare.ro a fost atinsă temporar; se reîncearcă automat.",
        statusCode: 429,
        code: "IMOBILIARE_LOCAL_RATE_LIMITED",
        retryable: true,
      });
    }
    recent.push(now);
    this.rateWindowByTenant.set(tenantId, recent);
  }

  private async requestOAuthToken(params: {
    origin: string;
    payload: Record<string, string>;
  }): Promise<{ accessToken: string; refreshToken?: string; expiresInSec: number }> {
    const tokenUrl = `${params.origin}/api/v1/auth/oauth/token`;

    const postToken = async (
      mode: "json" | "form"
    ): Promise<{ res: globalThis.Response; parsed: Record<string, any> }> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const isJson = mode === "json";
        const body = isJson
          ? JSON.stringify(params.payload)
          : new URLSearchParams(params.payload).toString();
        const res = await fetch(tokenUrl, {
          method: "POST",
          headers: {
            "Content-Type": isJson
              ? "application/json"
              : "application/x-www-form-urlencoded",
            Accept: "application/json",
            "User-Agent": "BROKR-CRM-PortalSync/1.0",
          },
          body,
          signal: controller.signal,
        });
        const parsed = (await res.json().catch(() => ({}))) as Record<string, any>;
        return { res, parsed };
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      // Official Imobiliare.ro API v3 token endpoint expects JSON `{ username, password }`;
      // fall back to `application/x-www-form-urlencoded` if a server rejects JSON (400/415/422).
      let { res, parsed } = await postToken("json");
      if (!res.ok && (res.status === 400 || res.status === 415 || res.status === 422)) {
        const retry = await postToken("form");
        if (retry.res.ok || retry.res.status !== 415) {
          res = retry.res;
          parsed = retry.parsed;
        }
      }

      if (!res.ok) {
        const isAuth = res.status === 400 || res.status === 401 || res.status === 403;
        const remoteDesc = String(parsed?.error_description || parsed?.message || "").trim();
        throw new PortalProviderError({
          message: isAuth
            ? `Autentificarea Imobiliare.ro a eșuat. Verificați username-ul (cod cont API) și parola API.${
                remoteDesc ? ` (${remoteDesc.slice(0, 160)})` : ""
              }`
            : `Serviciul de autentificare Imobiliare.ro este temporar indisponibil (HTTP ${res.status}).`,
          statusCode: isAuth ? 401 : res.status,
          code: isAuth ? "IMOBILIARE_OAUTH_INVALID" : "IMOBILIARE_OAUTH_UNAVAILABLE",
          retryable: !isAuth && (res.status === 429 || res.status >= 500),
          isAuthError: isAuth,
        });
      }

      const accessToken = String(parsed?.access_token || "").trim();
      const refreshToken = String(parsed?.refresh_token || "").trim() || undefined;
      const expiresInSec = Number(parsed?.expires_in || 3600);
      if (!accessToken) {
        throw new PortalProviderError({
          message: "Imobiliare.ro nu a returnat un access_token valid.",
          statusCode: 502,
          code: "IMOBILIARE_OAUTH_EMPTY_TOKEN",
          retryable: true,
        });
      }

      return { accessToken, refreshToken, expiresInSec };
    } catch (err) {
      if (err instanceof PortalProviderError) throw err;
      throw new PortalProviderError({
        message: "Timeout sau eroare de rețea la autentificarea cu Imobiliare.ro.",
        statusCode: 503,
        code: "IMOBILIARE_OAUTH_NETWORK_ERROR",
        retryable: true,
      });
    }
  }

  private async resolveBearerToken(
    tenantId: string,
    credentials: PortalCredentialsPayload,
    forceRefresh = false
  ): Promise<string> {
    const username = this.resolveUsername(credentials);
    const password = this.resolvePassword(credentials);
    if (!username || !password) {
      throw new PortalProviderError({
        message: "Lipsesc username-ul (cod cont API) sau parola API pentru Imobiliare.ro.",
        statusCode: 401,
        code: "IMOBILIARE_MISSING_CREDENTIALS",
        retryable: false,
        isAuthError: true,
      });
    }

    const origin = this.resolveOrigin(credentials);
    const cacheKey = `${tenantId}:imobiliare_ro`;
    const fp = this.buildCredentialFingerprint(credentials);
    const cached = this.tokenCache.get(cacheKey);

    if (!forceRefresh && cached && cached.fingerprint === fp && cached.expiresAtMs > Date.now() + 60_000) {
      return cached.accessToken;
    }

    // Attempt refresh_token grant first if we have a prior refresh_token for the same credentials
    if (cached && cached.fingerprint === fp && cached.refreshToken) {
      try {
        const refreshed = await this.requestOAuthToken({
          origin,
          payload: {
            grant_type: "refresh_token",
            refresh_token: cached.refreshToken,
          },
        });
        this.tokenCache.set(cacheKey, {
          accessToken: refreshed.accessToken,
          refreshToken: refreshed.refreshToken || cached.refreshToken,
          expiresAtMs: Date.now() + Math.max(120, refreshed.expiresInSec) * 1000,
          fingerprint: fp,
        });
        return refreshed.accessToken;
      } catch {
        // Fall through to full username/password token exchange
      }
    }

    const issued = await this.requestOAuthToken({
      origin,
      payload: {
        username,
        password,
      },
    });
    this.tokenCache.set(cacheKey, {
      accessToken: issued.accessToken,
      refreshToken: issued.refreshToken,
      expiresAtMs: Date.now() + Math.max(120, issued.expiresInSec) * 1000,
      fingerprint: fp,
    });
    return issued.accessToken;
  }

  private async requestApi<T = Record<string, any>>(params: {
    tenantId: string;
    credentials: PortalCredentialsPayload;
    method: "GET" | "POST" | "PUT" | "DELETE";
    path: string;
    jsonBody?: unknown;
    formData?: FormData;
    allowNotFound?: boolean;
  }): Promise<{ status: number; data: T | null }> {
    const origin = this.resolveOrigin(params.credentials);
    const cleanPath = params.path.startsWith("/") ? params.path : `/${params.path}`;
    const targetUrl = `${origin}/api/v3${cleanPath}`;

    const executeAttempt = async (forceRefreshToken: boolean): Promise<{ status: number; data: T | null }> => {
      this.enforceTenantRateLimit(params.tenantId);
      const token = await this.resolveBearerToken(params.tenantId, params.credentials, forceRefreshToken);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const headers: Record<string, string> = {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "User-Agent": "BROKR-CRM-PortalSync/1.0",
        };
        let body: BodyInit | undefined;
        if (params.formData) {
          body = params.formData;
        } else if (params.jsonBody !== undefined) {
          headers["Content-Type"] = "application/json";
          body = JSON.stringify(params.jsonBody);
        }

        const res = await fetch(targetUrl, {
          method: params.method,
          headers,
          body,
          signal: controller.signal,
        });

        const rawText = res.status === 204 ? "" : await res.text();
        let parsed: any = null;
        if (rawText) {
          try {
            parsed = JSON.parse(rawText);
          } catch {
            parsed = { message: rawText.slice(0, 300) };
          }
        }

        if (res.status === 404 && params.allowNotFound) {
          return { status: 404, data: null };
        }

        if (res.status === 401 && !forceRefreshToken) {
          return executeAttempt(true);
        }

        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            this.tokenCache.delete(`${params.tenantId}:imobiliare_ro`);
            throw new PortalProviderError({
              message:
                "Sesiunea API Imobiliare.ro a expirat sau credențialele nu au permisiuni suficiente (401/403). Verificați datele contului în Administrare.",
              statusCode: res.status,
              code: "IMOBILIARE_AUTH_FAILED",
              retryable: false,
              isAuthError: true,
            });
          }

          if (res.status === 429) {
            const retryAfterMs = parseRetryAfterMs(res.headers.get("retry-after"));
            throw new PortalProviderError({
              message: `Imobiliare.ro a limitat temporar cererile (429)${
                retryAfterMs ? ` — reîncercare după ${Math.ceil(retryAfterMs / 1000)}s` : ""
              }.`,
              statusCode: 429,
              code: "IMOBILIARE_RATE_LIMITED",
              retryable: true,
            });
          }

          if (res.status === 400 || res.status === 422) {
            const issues = mapImobiliareRemoteErrorsToIssues(parsed);
            const firstMsg =
              issues[0]?.message ||
              String(parsed?.message || "Imobiliare.ro a respins datele anunțului (400/422).");
            throw new PortalProviderError({
              message: firstMsg,
              statusCode: res.status,
              code: "IMOBILIARE_REMOTE_VALIDATION_FAILED",
              retryable: false,
              validationIssues: issues,
            });
          }

          if (res.status >= 500) {
            throw new PortalProviderError({
              message: `Imobiliare.ro Publishing API este temporar indisponibil (HTTP ${res.status}).`,
              statusCode: res.status,
              code: "IMOBILIARE_UPSTREAM_5XX",
              retryable: true,
            });
          }

          throw new PortalProviderError({
            message: String(parsed?.message || `Eroare Imobiliare.ro API (HTTP ${res.status}).`),
            statusCode: res.status,
            code: "IMOBILIARE_HTTP_ERROR",
            retryable: false,
          });
        }

        return { status: res.status, data: parsed as T };
      } catch (err) {
        if (err instanceof PortalProviderError) throw err;
        logger.warn("Imobiliare.ro Publishing API network/timeout failure", {
          module: "imobiliare-portal-adapter",
          tenantId: params.tenantId,
          method: params.method,
          path: cleanPath,
        });
        throw new PortalProviderError({
          message: "Timeout sau eroare de rețea la comunicarea cu Imobiliare.ro API v3.",
          statusCode: 503,
          code: "IMOBILIARE_NETWORK_TIMEOUT",
          retryable: true,
        });
      } finally {
        clearTimeout(timer);
      }
    };

    return executeAttempt(false);
  }

  private async fetchCategoriesCatalog(
    tenantId: string,
    credentials: PortalCredentialsPayload
  ): Promise<ImobiliareCategoriesDictionary | null> {
    const origin = this.resolveOrigin(credentials);
    const cached = this.categoriesCache.get(origin);
    if (cached && Date.now() - cached.fetchedAtMs < NOMENCLATURE_CACHE_TTL_MS) {
      return cached.value;
    }
    try {
      const res = await this.requestApi<ImobiliareCategoriesDictionary>({
        tenantId,
        credentials,
        method: "GET",
        path: "/categories/listings",
      });
      if (res.data && typeof res.data === "object") {
        this.categoriesCache.set(origin, { value: res.data, fetchedAtMs: Date.now() });
        return res.data;
      }
    } catch {
      // Non-fatal: deterministic OpenAPI fallback IDs remain available
    }
    return null;
  }

  private async fetchAllowedDataProperties(
    tenantId: string,
    credentials: PortalCredentialsPayload,
    offerType: "sell" | "rent",
    categoryId?: number
  ): Promise<Record<string, ImobiliareDataPropertySchema> | null> {
    if (!categoryId) return null;
    const origin = this.resolveOrigin(credentials);
    let tree: Record<string, any> | null = null;
    const cached = this.dataPropsCache.get(origin);
    if (cached && Date.now() - cached.fetchedAtMs < NOMENCLATURE_CACHE_TTL_MS) {
      tree = cached.value;
    } else {
      try {
        const res = await this.requestApi<Record<string, any>>({
          tenantId,
          credentials,
          method: "GET",
          path: "/data-properties",
        });
        if (res.data && typeof res.data === "object") {
          tree = res.data;
          this.dataPropsCache.set(origin, { value: res.data, fetchedAtMs: Date.now() });
        }
      } catch {
        return null;
      }
    }

    const offerBucket = tree?.data?.[offerType] || tree?.[offerType];
    const catBucket = offerBucket?.[String(categoryId)];
    if (!catBucket || typeof catBucket !== "object") return null;

    const flattened: Record<string, ImobiliareDataPropertySchema> = {};
    const collect = (node: unknown) => {
      if (!node || typeof node !== "object") return;
      const obj = node as Record<string, any>;
      if (typeof obj.key === "string" && obj.key.trim()) {
        const normalizedOptions = Array.isArray(obj.options)
          ? obj.options
              .map((opt: unknown) =>
                opt && typeof opt === "object"
                  ? String((opt as Record<string, unknown>).value ?? (opt as Record<string, unknown>).id ?? "").trim()
                  : String(opt ?? "").trim()
              )
              .filter(Boolean)
          : undefined;
        flattened[obj.key] = {
          key: obj.key,
          options: normalizedOptions && normalizedOptions.length > 0 ? normalizedOptions : undefined,
          type:
            typeof obj.return_type === "string"
              ? obj.return_type
              : typeof obj.type === "string"
                ? obj.type
                : undefined,
        };
        return;
      }
      for (const child of Object.values(obj)) {
        collect(child);
      }
    };
    collect(catBucket);
    return Object.keys(flattened).length > 0 ? flattened : null;
  }

  private async fetchTopLocations(
    tenantId: string,
    credentials: PortalCredentialsPayload
  ): Promise<ImobiliareLocationNode[]> {
    const origin = this.resolveOrigin(credentials);
    const cached = this.topLocationsCache.get(origin);
    if (cached && Date.now() - cached.fetchedAtMs < NOMENCLATURE_CACHE_TTL_MS) {
      return cached.value;
    }
    const res = await this.requestApi<unknown>({
      tenantId,
      credentials,
      method: "GET",
      path: "/locations",
    });
    const list = flattenLocationTree(res.data);
    this.topLocationsCache.set(origin, { value: list, fetchedAtMs: Date.now() });
    return list;
  }

  private async fetchLocationDescendants(
    tenantId: string,
    credentials: PortalCredentialsPayload,
    locationId: number
  ): Promise<ImobiliareLocationNode[]> {
    const origin = this.resolveOrigin(credentials);
    const cacheKey = `${origin}:${locationId}`;
    const cached = this.locationDetailCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAtMs < NOMENCLATURE_CACHE_TTL_MS) {
      return cached.value;
    }
    const res = await this.requestApi<unknown>({
      tenantId,
      credentials,
      method: "GET",
      path: `/locations/${locationId}?fields=id,title,depth,parent_id,slug,children`,
      allowNotFound: true,
    });
    const list = flattenLocationTree(res.data);
    this.locationDetailCache.set(cacheKey, { value: list, fetchedAtMs: Date.now() });
    return list;
  }

  /**
   * Resolves BROKR county / city / sector / pure zone into a valid Imobiliare.ro API v3 depth=3 `location_id`.
   *
   * Imobiliare.ro hierarchy notes:
   * - Bucharest: depth=1 is `Bucuresti` (id 8608), depth=2 are `Sector 1..6`, depth=3 are neighborhoods (e.g. `Titan`).
   * - Other counties: depth=1 is county (e.g. `Ilfov County`, `Cluj`), depth=2 is city/town, depth=3 is zone/neighborhood.
   * - Zone matching ALWAYS strips city/county/sector prefixes so pure zone names (e.g. `Titan`) are matched cleanly.
   */
  private async resolveLocationId(
    tenantId: string,
    credentials: PortalCredentialsPayload,
    canonical: CanonicalPropertySpecs,
    rawProperty?: Record<string, any>
  ): Promise<number> {
    const extLocId = Number(rawProperty?.portalExtensions?.imobiliare_ro?.locationId);
    if (Number.isFinite(extLocId) && extLocId > 0) {
      return Math.round(extLocId);
    }

    const topNodes = await this.fetchTopLocations(tenantId, credentials);
    if (topNodes.length === 0) {
      throw new PortalProviderError({
        message: "Lista de locații Imobiliare.ro nu a putut fi încărcată.",
        statusCode: 502,
        code: "IMOBILIARE_LOCATIONS_UNAVAILABLE",
        retryable: true,
      });
    }

    const countyName = canonical.geo.county || canonical.geo.city || "";
    const cityName = canonical.geo.city || canonical.geo.county || "";
    const rawZone = canonical.geo.zone || "";
    let sectorName = canonical.geo.sector || "";
    if (!sectorName) {
      const sectorMatch = `${rawZone} ${cityName}`.match(/\bsector(?:ul)?\s*([1-6])\b/i);
      if (sectorMatch) {
        sectorName = `Sector ${sectorMatch[1]}`;
      }
    }

    // Extract pure zone names (never combining "București, Titan" into one lookup token)
    const zoneCandidates = extractCleanZoneCandidates(rawZone, cityName, countyName, sectorName);

    const allTopDepth3 = topNodes.filter((n) => n.depth === 3);
    const depth1Nodes = topNodes.filter((n) => n.depth === 1 || n.depth === undefined);

    const matchedCounty =
      (sectorName ? pickBestLocationMatch(depth1Nodes, "Bucuresti") : null) ||
      pickBestLocationMatch(depth1Nodes, countyName) ||
      pickBestLocationMatch(depth1Nodes, cityName);

    let searchPool: ImobiliareLocationNode[] = [];
    if (matchedCounty) {
      const descendants = await this.fetchLocationDescendants(tenantId, credentials, matchedCounty.id);
      searchPool = descendants.length > 0 ? descendants : topNodes;
    } else {
      searchPool = topNodes;
    }

    const depth2Pool = searchPool.filter((n) => n.depth === 2);
    let depth3Pool = searchPool.filter((n) => n.depth === 3);

    // Match depth=2: try Sector first (for Bucharest: Sector 1..6), then cityName, then clean zone candidates
    let matchedDepth2: ImobiliareLocationNode | null =
      (sectorName ? pickBestLocationMatch(depth2Pool, sectorName) : null) ||
      (cityName ? pickBestLocationMatch(depth2Pool, cityName) : null);
    if (!matchedDepth2) {
      for (const zc of zoneCandidates) {
        matchedDepth2 = pickBestLocationMatch(depth2Pool, zc);
        if (matchedDepth2) break;
      }
    }

    if (matchedDepth2) {
      const cityChildrenInPool = depth3Pool.filter((n) => n.parent_id === matchedDepth2!.id);
      if (cityChildrenInPool.length > 0) {
        depth3Pool = cityChildrenInPool;
      } else {
        const cityDescendants = await this.fetchLocationDescendants(
          tenantId,
          credentials,
          matchedDepth2.id
        );
        const fetchedDepth3 = cityDescendants.filter((n) => n.depth === 3);
        if (fetchedDepth3.length > 0) {
          depth3Pool = fetchedDepth3;
        }
      }
    }

    const findZoneInPool = (pool: ImobiliareLocationNode[]): ImobiliareLocationNode | null => {
      for (const zc of zoneCandidates) {
        const hit = pickBestLocationMatch(pool, zc);
        if (hit) return hit;
      }
      return null;
    };

    // 1. Search strictly by pure zone name inside the current depth=3 pool
    let matchedZone = findZoneInPool(depth3Pool);

    // 2. Bucharest (and other compact counties with <= 12 depth=2 parents such as Sector 1..6):
    // When sector was omitted (e.g. city="București", zone="Titan") or zone lives in a sibling sector,
    // fetch descendants for all depth=2 nodes in this county (cached 30 min) and search pure zone across all of them.
    if (!matchedZone && zoneCandidates.length > 0 && depth2Pool.length > 0 && depth2Pool.length <= 12) {
      const siblingNodes = depth2Pool.filter((n) => n.id !== matchedDepth2?.id);
      if (siblingNodes.length > 0) {
        const siblingDescLists = await Promise.all(
          siblingNodes.map((n) => this.fetchLocationDescendants(tenantId, credentials, n.id))
        );
        const combinedDepth3Map = new Map<number, ImobiliareLocationNode>();
        for (const node of depth3Pool) {
          combinedDepth3Map.set(node.id, node);
        }
        for (const list of siblingDescLists) {
          for (const node of list) {
            if (node.depth === 3) {
              combinedDepth3Map.set(node.id, node);
            }
          }
        }
        const combinedDepth3 = Array.from(combinedDepth3Map.values());
        matchedZone = findZoneInPool(combinedDepth3);
        if (!matchedZone && depth3Pool.length === 0 && combinedDepth3.length > 0) {
          depth3Pool = combinedDepth3;
        }
      }
    }

    if (!matchedZone && depth3Pool.length === 0 && allTopDepth3.length > 0) {
      depth3Pool = allTopDepth3;
      matchedZone = findZoneInPool(depth3Pool);
    }

    // 3. Secondary fallbacks when no exact pure-zone match exists (e.g., smaller towns where depth=3 mirrors city)
    if (!matchedZone) {
      matchedZone =
        (cityName ? pickBestLocationMatch(depth3Pool, cityName) : null) ||
        (sectorName ? pickBestLocationMatch(depth3Pool, sectorName) : null) ||
        (matchedDepth2 && depth3Pool.length > 0 ? depth3Pool[0] : null);
    }

    if (matchedZone?.id) {
      return matchedZone.id;
    }

    logger.warn("Imobiliare.ro depth=3 location resolution failed", {
      module: "imobiliare-portal-adapter",
      tenantId,
      countyName,
      cityName,
      sectorName,
      zoneCandidates,
      topCount: topNodes.length,
      matchedCountyId: matchedCounty?.id ?? null,
      matchedDepth2Id: matchedDepth2?.id ?? null,
      depth2Count: depth2Pool.length,
      depth3Count: depth3Pool.length,
    });

    const displayParts = [
      countyName ? `Județ: ${countyName}` : "",
      cityName && cityName !== countyName ? `Oraș: ${cityName}` : "",
      sectorName ? `Sector: ${sectorName}` : "",
      zoneCandidates[0] ? `Zonă: ${zoneCandidates[0]}` : "",
    ].filter(Boolean);
    const displayLabel = displayParts.join(" · ") || cityName || countyName || "nespecificată";

    throw new PortalProviderError({
      message: `Nu s-a putut găsi un location_id (depth 3) valid pe Imobiliare.ro pentru (${displayLabel}). Verificați județul, orașul, sectorul și zona proprietății.`,
      statusCode: 422,
      code: "IMOBILIARE_LOCATION_NOT_FOUND",
      retryable: false,
      validationIssues: [
        {
          field: "city",
          code: "LOCATION_NOT_FOUND",
          message: `Locația (${displayLabel}) nu a fost găsită în nomenclatorul Imobiliare.ro.`,
          severity: "error",
        },
      ],
    });
  }

  private async fetchAgencyAgents(
    tenantId: string,
    credentials: PortalCredentialsPayload
  ): Promise<ImobiliareAgentNode[]> {
    const cacheKey = `${tenantId}:${this.resolveOrigin(credentials)}`;
    const cached = this.agentsCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAtMs < AGENT_CACHE_TTL_MS) {
      return cached.value;
    }
    const res = await this.requestApi<any>({
      tenantId,
      credentials,
      method: "GET",
      path: "/agents",
    });
    const list: ImobiliareAgentNode[] = Array.isArray(res.data)
      ? res.data
      : Array.isArray(res.data?.data)
        ? res.data.data
        : [];
    const normalized = list.filter((a) => a && typeof a.id === "number" && a.id > 0);
    this.agentsCache.set(cacheKey, { value: normalized, fetchedAtMs: Date.now() });
    return normalized;
  }

  private async resolveAgentIds(
    tenantId: string,
    credentials: PortalCredentialsPayload,
    rawProperty?: Record<string, any>,
    canonical?: CanonicalPropertySpecs
  ): Promise<number[]> {
    const explicitId = Number(
      rawProperty?.portalExtensions?.imobiliare_ro?.agentId || credentials?.defaultAgentId
    );
    if (Number.isFinite(explicitId) && explicitId > 0) {
      return [Math.round(explicitId)];
    }

    const criterii = rawProperty?.criteriiFormular || {};
    const selectedAgent = criterii?.selectedAgent || {};

    // Resolve full CRM agent profile (property fields + tenant "personal" directory fallback)
    let resolvedEmail =
      [
        selectedAgent?.email,
        criterii?.agentEmail,
        rawProperty?.agentEmail,
        rawProperty?.assignedAgentEmail,
        rawProperty?.contactEmail,
      ]
        .map((e) => String(e || "").trim().toLowerCase())
        .find((e) => e.includes("@")) || "";
    let resolvedName = String(
      selectedAgent?.name ||
        criterii?.agentName ||
        rawProperty?.agentName ||
        rawProperty?.assignedAgentName ||
        (typeof rawProperty?.agent === "string" ? rawProperty.agent : "") ||
        rawProperty?.contactName ||
        ""
    ).trim();
    let resolvedPhone = String(
      selectedAgent?.phone ||
        criterii?.agentPhone ||
        rawProperty?.agentPhone ||
        rawProperty?.assignedAgentPhone ||
        rawProperty?.contactPhone ||
        ""
    ).trim();

    if (!resolvedEmail || resolvedName.length < 2 || resolvedPhone.replace(/\D+/g, "").length < 6) {
      try {
        const staffList = await CrmTenantStoreService.list(tenantId, "personal");
        const idCandidates = new Set(
          [
            criterii?.agentId,
            criterii?.agentUid,
            selectedAgent?.id,
            rawProperty?.agentId,
            rawProperty?.agentUid,
          ]
            .map((v) => String(v || "").trim())
            .filter(Boolean)
        );
        const codeCandidates = new Set(
          [criterii?.agentCode, selectedAgent?.code, rawProperty?.agentCode]
            .map((v) => normImobiliareKey(String(v || "")))
            .filter(Boolean)
        );
        const nameCandidates = new Set(
          [resolvedName]
            .map((v) => normImobiliareKey(v))
            .filter(Boolean)
        );

        const matchedStaff =
          staffList.find((m) => {
            const id = String(m?.id || "").trim();
            const uid = String(m?.uid || "").trim();
            const code = normImobiliareKey(String(m?.code || m?.agentCode || ""));
            const email = String(m?.email || "").trim().toLowerCase();
            const fullName = normImobiliareKey(
              String(m?.name || `${m?.firstName || ""} ${m?.lastName || ""}`)
            );
            if (id && idCandidates.has(id)) return true;
            if (uid && idCandidates.has(uid)) return true;
            if (code && codeCandidates.has(code)) return true;
            if (email && resolvedEmail && email === resolvedEmail) return true;
            if (fullName && nameCandidates.has(fullName)) return true;
            return false;
          }) ||
          staffList.find((m) => {
            const email = String(m?.email || "").trim();
            const name = String(m?.name || `${m?.firstName || ""} ${m?.lastName || ""}`).trim();
            const phone = String(m?.phone || m?.telefon || m?.mobile || "").trim();
            return (
              email.includes("@") &&
              name.length >= 2 &&
              phone.replace(/\D+/g, "").length >= 6
            );
          });

        if (matchedStaff) {
          if (!resolvedEmail) {
            const e = String(matchedStaff.email || "").trim().toLowerCase();
            if (e.includes("@")) resolvedEmail = e;
          }
          if (resolvedName.length < 2) {
            resolvedName = String(
              matchedStaff.name || `${matchedStaff.firstName || ""} ${matchedStaff.lastName || ""}`
            ).trim();
          }
          if (resolvedPhone.replace(/\D+/g, "").length < 6) {
            resolvedPhone = String(
              matchedStaff.phone || matchedStaff.telefon || matchedStaff.mobile || ""
            ).trim();
          }
        }
      } catch {
        // Non-fatal: proceed with property-level agent data
      }
    }

    const desiredEmails = [
      resolvedEmail,
      this.resolveUsername(credentials),
    ]
      .map((e) => String(e || "").trim().toLowerCase())
      .filter((e) => e.includes("@"));

    // Check cached/live agency agents list first
    const agents = await this.fetchAgencyAgents(tenantId, credentials);
    for (const email of desiredEmails) {
      const found = agents.find(
        (a) =>
          String(a.email || "").trim().toLowerCase() === email ||
          String(a.contact_email || "").trim().toLowerCase() === email
      );
      if (found) return [found.id];
    }

    // Try exact email lookup via POST /api/v3/agents/filters for the assigned agent
    if (desiredEmails[0]) {
      try {
        const filtered = await this.requestApi<ImobiliareAgentNode>({
          tenantId,
          credentials,
          method: "POST",
          path: "/agents/filters",
          jsonBody: { email: desiredEmails[0] },
          allowNotFound: true,
        });
        if (filtered.data && typeof filtered.data.id === "number" && filtered.data.id > 0) {
          return [filtered.data.id];
        }
      } catch {
        // Non-fatal fallback to auto-provisioning / agency agent list
      }
    }

    // Auto-provision the CRM agent into Imobiliare.ro via POST /api/v3/agents when missing
    // (critical after ImoPro live API activation wipes pre-existing agents).
    const agentEmail = desiredEmails[0] || "";
    const agentName = resolvedName.slice(0, 150);
    const agentPhone = resolvedPhone;

    if (agentEmail && agentName.length >= 2 && agentPhone.replace(/\D+/g, "").length >= 6) {
      try {
        const created = await this.requestApi<ImobiliareAgentNode>({
          tenantId,
          credentials,
          method: "POST",
          path: "/agents",
          jsonBody: {
            email: agentEmail,
            name: agentName,
            phones: [{ type: "phone_number", value: agentPhone }],
            contact_email: agentEmail,
            list_on_portal: true,
          },
        });
        if (created.data && typeof created.data.id === "number" && created.data.id > 0) {
          const cacheKey = `${tenantId}:${this.resolveOrigin(credentials)}`;
          const nextList = [
            ...agents.filter((a) => a.id !== created.data!.id),
            created.data,
          ];
          this.agentsCache.set(cacheKey, { value: nextList, fetchedAtMs: Date.now() });
          return [created.data.id];
        }
      } catch (createErr) {
        logger.warn("Auto-provisioning agent in Imobiliare.ro failed; falling back to existing agents", {
          module: "imobiliare-portal-adapter",
          tenantId,
          agentEmail,
          reason: createErr instanceof Error ? createErr.message : String(createErr),
        });
      }
    }

    const preferredListed = agents.find((a) => a.list_on_portal !== false) || agents[0];
    if (preferredListed?.id) {
      return [preferredListed.id];
    }

    throw new PortalProviderError({
      message:
        "Nu există niciun agent în contul Imobiliare.ro al agenției, iar proprietatea nu are un agent asignat cu nume, email și telefon pentru crearea automată. Asignați un agent complet în CRM sau completați «ID Agent implicit» în Administrativ → Configurare → Publicare.",
      statusCode: 422,
      code: "IMOBILIARE_AGENT_REQUIRED",
      retryable: false,
      validationIssues: [
        {
          field: "contactPhone",
          code: "AGENT_REQUIRED",
          message:
            "Asignați un agent cu nume, email și telefon valid pentru sincronizarea automată în Imobiliare.ro.",
          severity: "error",
        },
      ],
    });
  }

  private async loadImageBufferSafely(
    rawUrl: string
  ): Promise<{ buffer: Buffer; mimeType: string; filename: string } | null> {
    const unwrapped = unwrapImobiliareImageUrl(rawUrl);
    if (!unwrapped || unwrapped.startsWith("data:") || unwrapped.startsWith("blob:")) {
      return null;
    }

    let rawBuffer: Buffer | null = null;
    let rawMime = "image/jpeg";
    let cacheId = unwrapped;

    // 1. BROKR Cloud Storage media
    const storageKey = extractStorageObjectKey(unwrapped);
    if (storageKey) {
      const tryDownload = async (key: string) => {
        try {
          return await CloudStorageService.downloadObject({
            objectKey: key,
            allowPublicListing: true,
          });
        } catch {
          return null;
        }
      };
      let downloaded = await tryDownload(storageKey);
      if (!downloaded && /\.(?:jpe?g)$/i.test(storageKey)) {
        const base = storageKey.replace(/\.(?:jpe?g)$/i, "");
        for (const ext of [".webp", ".png", ".jpeg", ".jpg"]) {
          downloaded = await tryDownload(`${base}${ext}`);
          if (downloaded) break;
        }
      }
      if (downloaded && downloaded.buffer.length > 0) {
        rawBuffer = downloaded.buffer;
        rawMime = downloaded.metadata.mimeType || "image/jpeg";
        cacheId = storageKey;
      }
    }

    // 2. Local /uploads/ file
    if (!rawBuffer) {
      const uploadName = extractLocalUploadFilename(unwrapped);
      if (uploadName) {
        const uploadsDir = path.resolve(process.cwd(), "uploads");
        const fullPath = path.resolve(uploadsDir, uploadName);
        if (fullPath.startsWith(uploadsDir + path.sep) && fs.existsSync(fullPath)) {
          rawBuffer = fs.readFileSync(fullPath);
          cacheId = `uploads/${uploadName}`;
        }
      }
    }

    // 3. External HTTP/HTTPS URL (SSRF-protected via safeAxiosGet; test loopback allowed only in NODE_ENV=test)
    if (!rawBuffer && /^https?:\/\//i.test(unwrapped)) {
      try {
        const parsed = new URL(unwrapped);
        const isTestLoopback =
          process.env.NODE_ENV === "test" &&
          (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost");

        if (isTestLoopback) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 5000);
          try {
            const res = await fetch(unwrapped, { signal: controller.signal });
            if (res.ok) {
              const arr = await res.arrayBuffer();
              if (arr.byteLength > 0 && arr.byteLength <= MAX_IMAGE_DOWNLOAD_BYTES) {
                rawBuffer = Buffer.from(arr);
              }
            }
          } finally {
            clearTimeout(timer);
          }
        } else {
          const axRes = await safeAxiosGet<ArrayBuffer>(unwrapped, {
            responseType: "arraybuffer",
            timeout: 8000,
            maxContentLength: MAX_IMAGE_DOWNLOAD_BYTES,
            headers: {
              Accept: "image/jpeg,image/png,image/webp,image/*;q=0.8",
              "User-Agent": "BROKR-CRM-PortalSync/1.0",
            },
          });
          if (axRes.status >= 200 && axRes.status < 300 && axRes.data) {
            rawBuffer = Buffer.from(axRes.data);
          }
        }
      } catch {
        return null;
      }
    }

    if (!rawBuffer || rawBuffer.length === 0 || rawBuffer.length > MAX_IMAGE_DOWNLOAD_BYTES) {
      return null;
    }

    const magic = detectImageMagicBytes(rawBuffer);
    if (!magic || magic.mime.includes("svg")) {
      return null;
    }
    rawMime = magic.mime;

    // Transcode WebP or oversized images to crisp standard JPEG for Imobiliare.ro compatibility
    let finalBuffer = rawBuffer;
    let finalMime = rawMime;
    let ext = "jpg";
    if (finalMime === "image/png" && finalBuffer.length <= 2_500_000) {
      ext = "png";
    } else if (finalMime !== "image/jpeg" || finalBuffer.length > 2_500_000) {
      try {
        const transcoded = await createThumbnail({
          buffer: rawBuffer,
          mimeType: rawMime,
          targetWidth: 1600,
          forceJpeg: true,
          quality: 86,
          cacheKey: `imobiliare_jpeg::${cacheId}`,
        });
        finalBuffer = transcoded.data;
        finalMime = "image/jpeg";
        ext = "jpg";
      } catch {
        if (finalMime !== "image/jpeg" && finalMime !== "image/png") {
          return null;
        }
      }
    }

    return {
      buffer: finalBuffer,
      mimeType: finalMime,
      filename: `photo.${ext}`,
    };
  }

  private async uploadListingMedias(params: {
    tenantId: string;
    credentials: PortalCredentialsPayload;
    customReference: string;
    canonical: CanonicalPropertySpecs;
  }): Promise<{ uploadedCount: number; warning?: PortalValidationIssue }> {
    const ordered = [...params.canonical.orderedMedia]
      .sort((a, b) => {
        if (a.isCover !== b.isCover) return a.isCover ? -1 : 1;
        return a.sortOrder - b.sortOrder;
      })
      .slice(0, IMOBILIARE_LIMITS.MAX_IMAGES);

    if (ordered.length === 0) {
      return { uploadedCount: 0 };
    }

    const loaded: Array<{ buffer: Buffer; mimeType: string; filename: string }> = [];
    for (let i = 0; i < ordered.length; i++) {
      const item = await this.loadImageBufferSafely(ordered[i].url);
      if (item) {
        const ext = item.mimeType === "image/png" ? "png" : "jpg";
        loaded.push({
          ...item,
          filename: `photo_${String(loaded.length + 1).padStart(2, "0")}.${ext}`,
        });
      }
    }

    if (loaded.length === 0) {
      return {
        uploadedCount: 0,
        warning: {
          field: "pictures",
          code: "IMOBILIARE_NO_UPLOADABLE_IMAGES",
          message:
            "Anunțul a fost sincronizat pe Imobiliare.ro, dar fotografiile nu au putut fi descărcate pentru încărcare multipart.",
          severity: "warning",
        },
      };
    }

    const formData = new FormData();
    for (const img of loaded) {
      const bytes = new Uint8Array(img.buffer);
      const blob = new Blob([bytes], { type: img.mimeType });
      formData.append("images[]", blob, img.filename);
    }

    await this.requestApi<unknown>({
      tenantId: params.tenantId,
      credentials: params.credentials,
      method: "POST",
      path: `/listings/${encodeURIComponent(params.customReference)}/medias`,
      formData,
    });

    const skipped = ordered.length - loaded.length;
    return {
      uploadedCount: loaded.length,
      ...(skipped > 0
        ? {
            warning: {
              field: "pictures",
              code: "IMOBILIARE_PARTIAL_IMAGES",
              message: `${skipped} din ${ordered.length} fotografii nu au putut fi procesate și au fost omise la încărcarea pe Imobiliare.ro.`,
              severity: "warning",
            },
          }
        : {}),
    };
  }

  private async setListingOnlineStatus(params: {
    tenantId: string;
    credentials: PortalCredentialsPayload;
    customReference: string;
    status: "online" | "draft";
  }): Promise<void> {
    await this.requestApi<Record<string, any>>({
      tenantId: params.tenantId,
      credentials: params.credentials,
      method: "POST",
      path: `/listings/${encodeURIComponent(params.customReference)}/promotions`,
      jsonBody: { status: params.status },
    });
  }

  public validate(
    canonical: CanonicalPropertySpecs,
    rawProperty?: Record<string, any>
  ): PortalValidationResult {
    return validateForImobiliare(canonical, rawProperty);
  }

  public mapPayload(
    canonical: CanonicalPropertySpecs,
    rawProperty?: Record<string, any>
  ): Record<string, unknown> {
    return mapCanonicalToImobiliarePayload({
      canonical,
      rawProperty,
      options: {
        locationId: 0,
        agentIds: [],
      },
    }) as unknown as Record<string, unknown>;
  }

  public async testCredentials(
    credentials: PortalCredentialsPayload
  ): Promise<{ ok: boolean; accountLabel?: string; message?: string }> {
    try {
      const agents = await this.fetchAgencyAgents("credential_test", credentials);
      const username = this.resolveUsername(credentials);
      const envChoice = String(credentials?.environment || "production").trim().toLowerCase();
      return {
        ok: true,
        accountLabel: username || "Cont Imobiliare.ro",
        message: `Conexiune Imobiliare.ro API v3 (${
          envChoice === "staging" ? "Staging" : "Producție"
        }) verificată cu succes (${agents.length} ${agents.length === 1 ? "agent detectat" : "agenți detectați"}).`,
      };
    } catch (err) {
      const msg =
        err instanceof PortalProviderError
          ? err.message
          : "Testarea conexiunii cu Imobiliare.ro a eșuat.";
      return { ok: false, message: msg };
    }
  }

  private resolvePublishAsDraftOption(rawProperty?: Record<string, any>): boolean {
    const ext = rawProperty?.portalExtensions?.imobiliare_ro as Record<string, unknown> | undefined;
    return ext?.publishAsDraft === true || ext?.publishAsDraft === "true";
  }

  public async publish(ctx: PortalOperationContext): Promise<PortalPublishResult> {
    const validation = this.validate(ctx.canonical, ctx.rawProperty);
    if (!validation.valid) {
      const firstErr = validation.issues.find((i) => i.severity === "error");
      throw new PortalProviderError({
        message: firstErr?.message || "Proprietatea nu îndeplinește cerințele minime Imobiliare.ro.",
        statusCode: 422,
        code: "IMOBILIARE_PREFLIGHT_INVALID",
        retryable: false,
        validationIssues: validation.issues,
      });
    }

    const customReference =
      String(ctx.existingPublication?.providerMeta?.customReference || "").trim() ||
      String(ctx.existingPublication?.externalListingId || "").trim() ||
      buildImobiliareCustomReference(ctx.propertyId, ctx.rawProperty);

    const [categoriesCatalog, locationId, agentIds] = await Promise.all([
      this.fetchCategoriesCatalog(ctx.tenantId, ctx.credentials),
      this.resolveLocationId(ctx.tenantId, ctx.credentials, ctx.canonical, ctx.rawProperty),
      this.resolveAgentIds(ctx.tenantId, ctx.credentials, ctx.rawProperty, ctx.canonical),
    ]);

    const resolvedCat = resolveImobiliareCategoryApi(ctx.canonical, ctx.rawProperty, categoriesCatalog);
    const allowedDataProperties = await this.fetchAllowedDataProperties(
      ctx.tenantId,
      ctx.credentials,
      resolvedCat.offerType,
      resolvedCat.categoryId
    );

    const payload = mapCanonicalToImobiliarePayload({
      canonical: ctx.canonical,
      rawProperty: ctx.rawProperty,
      options: {
        customReference,
        locationId,
        agentIds,
        categoriesCatalog,
        allowedDataProperties,
      },
    });

    // Idempotent duplicate check before POST /listings
    const existingRemote = await this.requestApi<Record<string, any>>({
      tenantId: ctx.tenantId,
      credentials: ctx.credentials,
      method: "GET",
      path: `/listings/${encodeURIComponent(customReference)}`,
      allowNotFound: true,
    });

    let listingData: Record<string, any> | null;
    if (existingRemote.status === 200 && existingRemote.data) {
      const updated = await this.requestApi<Record<string, any>>({
        tenantId: ctx.tenantId,
        credentials: ctx.credentials,
        method: "PUT",
        path: `/listings/${encodeURIComponent(customReference)}`,
        jsonBody: payload,
      });
      listingData = updated.data || existingRemote.data;
    } else {
      const created = await this.requestApi<Record<string, any>>({
        tenantId: ctx.tenantId,
        credentials: ctx.credentials,
        method: "POST",
        path: "/listings",
        jsonBody: payload,
      });
      listingData = created.data || {};
    }

    const warnings: PortalValidationIssue[] = validation.issues.filter((i) => i.severity === "warning");

    // Upload ordered binary photos
    let uploadedImagesCount = 0;
    try {
      const mediaOutcome = await this.uploadListingMedias({
        tenantId: ctx.tenantId,
        credentials: ctx.credentials,
        customReference,
        canonical: ctx.canonical,
      });
      uploadedImagesCount = mediaOutcome.uploadedCount;
      if (mediaOutcome.warning) warnings.push(mediaOutcome.warning);
    } catch (mediaErr) {
      warnings.push({
        field: "pictures",
        code: "IMOBILIARE_MEDIA_UPLOAD_WARNING",
        message:
          mediaErr instanceof PortalProviderError
            ? `Anunțul a fost salvat, dar încărcarea fotografiilor a întâmpinat o eroare: ${mediaErr.message}`
            : "Anunțul a fost salvat pe Imobiliare.ro, dar încărcarea fotografiilor a eșuat temporar.",
        severity: "warning",
      });
    }

    const publishAsDraft = this.resolvePublishAsDraftOption(ctx.rawProperty);
    const targetPromoStatus: "online" | "draft" = publishAsDraft ? "draft" : "online";
    await this.setListingOnlineStatus({
      tenantId: ctx.tenantId,
      credentials: ctx.credentials,
      customReference,
      status: targetPromoStatus,
    });

    const origin = this.resolveOrigin(ctx.credentials);
    const externalUrl = normalizeImobiliarePublicUrl(listingData?.path, origin);

    return {
      externalListingId: customReference,
      externalUrl,
      status: publishAsDraft ? "paused" : "published",
      warnings,
      providerMeta: {
        customReference,
        imobiliareId: listingData?.id ?? null,
        imobiliareUuid: listingData?.uuid ?? null,
        categoryApi: payload.category_api,
        locationId,
        agentIds,
        uploadedImagesCount,
        publishAsDraft,
      },
    };
  }

  public async update(ctx: PortalOperationContext): Promise<PortalPublishResult> {
    const customReference =
      String(ctx.existingPublication?.providerMeta?.customReference || "").trim() ||
      String(ctx.existingPublication?.externalListingId || "").trim();

    if (!customReference) {
      return this.publish(ctx);
    }

    const validation = this.validate(ctx.canonical, ctx.rawProperty);
    if (!validation.valid) {
      const firstErr = validation.issues.find((i) => i.severity === "error");
      throw new PortalProviderError({
        message: firstErr?.message || "Proprietatea nu îndeplinește cerințele Imobiliare.ro pentru actualizare.",
        statusCode: 422,
        code: "IMOBILIARE_PREFLIGHT_INVALID",
        retryable: false,
        validationIssues: validation.issues,
      });
    }

    const [categoriesCatalog, locationId, agentIds] = await Promise.all([
      this.fetchCategoriesCatalog(ctx.tenantId, ctx.credentials),
      this.resolveLocationId(ctx.tenantId, ctx.credentials, ctx.canonical, ctx.rawProperty),
      this.resolveAgentIds(ctx.tenantId, ctx.credentials, ctx.rawProperty, ctx.canonical),
    ]);

    const resolvedCat = resolveImobiliareCategoryApi(ctx.canonical, ctx.rawProperty, categoriesCatalog);
    const allowedDataProperties = await this.fetchAllowedDataProperties(
      ctx.tenantId,
      ctx.credentials,
      resolvedCat.offerType,
      resolvedCat.categoryId
    );

    const payload = mapCanonicalToImobiliarePayload({
      canonical: ctx.canonical,
      rawProperty: ctx.rawProperty,
      options: {
        customReference,
        locationId,
        agentIds,
        categoriesCatalog,
        allowedDataProperties,
      },
    });

    const updatedRes = await this.requestApi<Record<string, any>>({
      tenantId: ctx.tenantId,
      credentials: ctx.credentials,
      method: "PUT",
      path: `/listings/${encodeURIComponent(customReference)}`,
      jsonBody: payload,
      allowNotFound: true,
    });

    if (updatedRes.status === 404) {
      return this.publish(ctx);
    }

    const warnings: PortalValidationIssue[] = validation.issues.filter((i) => i.severity === "warning");

    let uploadedImagesCount = 0;
    try {
      const mediaOutcome = await this.uploadListingMedias({
        tenantId: ctx.tenantId,
        credentials: ctx.credentials,
        customReference,
        canonical: ctx.canonical,
      });
      uploadedImagesCount = mediaOutcome.uploadedCount;
      if (mediaOutcome.warning) warnings.push(mediaOutcome.warning);
    } catch (mediaErr) {
      warnings.push({
        field: "pictures",
        code: "IMOBILIARE_MEDIA_UPLOAD_WARNING",
        message:
          mediaErr instanceof PortalProviderError
            ? `Datele anunțului au fost actualizate, dar sincronizarea pozelor a eșuat: ${mediaErr.message}`
            : "Datele anunțului au fost actualizate pe Imobiliare.ro, dar încărcarea pozelor a eșuat temporar.",
        severity: "warning",
      });
    }

    const publishAsDraft = this.resolvePublishAsDraftOption(ctx.rawProperty);
    await this.setListingOnlineStatus({
      tenantId: ctx.tenantId,
      credentials: ctx.credentials,
      customReference,
      status: publishAsDraft ? "draft" : "online",
    });

    const origin = this.resolveOrigin(ctx.credentials);
    const externalUrl =
      normalizeImobiliarePublicUrl(updatedRes.data?.path, origin) ||
      ctx.existingPublication?.externalUrl ||
      null;

    return {
      externalListingId: customReference,
      externalUrl,
      status: publishAsDraft ? "paused" : "published",
      warnings,
      providerMeta: {
        ...(ctx.existingPublication?.providerMeta || {}),
        customReference,
        imobiliareId: updatedRes.data?.id ?? ctx.existingPublication?.providerMeta?.imobiliareId ?? null,
        imobiliareUuid:
          updatedRes.data?.uuid ?? ctx.existingPublication?.providerMeta?.imobiliareUuid ?? null,
        categoryApi: payload.category_api,
        locationId,
        agentIds,
        uploadedImagesCount,
        publishAsDraft,
      },
    };
  }

  public async pause(ctx: PortalOperationContext): Promise<PortalPublishResult> {
    const customReference =
      String(ctx.existingPublication?.providerMeta?.customReference || "").trim() ||
      String(ctx.existingPublication?.externalListingId || "").trim() ||
      buildImobiliareCustomReference(ctx.propertyId, ctx.rawProperty);

    await this.setListingOnlineStatus({
      tenantId: ctx.tenantId,
      credentials: ctx.credentials,
      customReference,
      status: "draft",
    });

    return {
      externalListingId: customReference,
      externalUrl: ctx.existingPublication?.externalUrl ?? null,
      status: "paused",
      providerMeta: {
        ...(ctx.existingPublication?.providerMeta || {}),
        customReference,
        publishAsDraft: true,
      },
    };
  }

  public async withdraw(ctx: PortalOperationContext): Promise<PortalPublishResult> {
    const customReference =
      String(ctx.existingPublication?.providerMeta?.customReference || "").trim() ||
      String(ctx.existingPublication?.externalListingId || "").trim() ||
      buildImobiliareCustomReference(ctx.propertyId, ctx.rawProperty);

    await this.requestApi<unknown>({
      tenantId: ctx.tenantId,
      credentials: ctx.credentials,
      method: "DELETE",
      path: `/listings/${encodeURIComponent(customReference)}`,
      allowNotFound: true,
    });

    return {
      externalListingId: customReference,
      externalUrl: null,
      status: "withdrawn",
      providerMeta: {
        ...(ctx.existingPublication?.providerMeta || {}),
        customReference,
        withdrawnAt: new Date().toISOString(),
      },
    };
  }

  public async getStatus(ctx: PortalOperationContext): Promise<PortalStatusResult> {
    const customReference =
      String(ctx.existingPublication?.providerMeta?.customReference || "").trim() ||
      String(ctx.existingPublication?.externalListingId || "").trim();

    if (!customReference) {
      return {
        externalListingId: "",
        externalUrl: null,
        status: "not_published",
      };
    }

    const res = await this.requestApi<Record<string, any>>({
      tenantId: ctx.tenantId,
      credentials: ctx.credentials,
      method: "GET",
      path: `/listings/${encodeURIComponent(customReference)}`,
      allowNotFound: true,
    });

    if (res.status === 404 || !res.data) {
      return {
        externalListingId: customReference,
        externalUrl: null,
        status: "withdrawn",
      };
    }

    let promoStatus: string | undefined;
    try {
      const promoRes = await this.requestApi<Record<string, any>>({
        tenantId: ctx.tenantId,
        credentials: ctx.credentials,
        method: "GET",
        path: `/listings/${encodeURIComponent(customReference)}/promotions`,
        allowNotFound: true,
      });
      if (promoRes.data && typeof promoRes.data.status === "string") {
        promoStatus = promoRes.data.status;
      }
    } catch {
      // Non-fatal: derive status from listing.state
    }

    const origin = this.resolveOrigin(ctx.credentials);
    const externalUrl =
      normalizeImobiliarePublicUrl(res.data?.path, origin) ||
      ctx.existingPublication?.externalUrl ||
      null;

    return {
      externalListingId: customReference,
      externalUrl,
      status: normalizeRemoteListingStatus(res.data?.state, promoStatus),
      providerMeta: {
        ...(ctx.existingPublication?.providerMeta || {}),
        customReference,
        imobiliareId: res.data?.id ?? null,
        imobiliareUuid: res.data?.uuid ?? null,
        remoteState: res.data?.state ?? null,
        promoStatus: promoStatus ?? null,
      },
    };
  }
}
