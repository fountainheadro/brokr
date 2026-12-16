import crypto from "crypto";
import fs from "fs";
import path from "path";
import axios from "axios";
import { CloudStorageService } from "../storage/svc_cloud-storage";
import { PersistentStoreService } from "../database/svc_persistent-store";
import { logger } from "../logger/logger";
import { createThumbnail } from "../../../server/utils/img_thumbnail";
import { detectImageMagicBytes } from "../../../server/security/sec_image-validator";
import {
  normalizeStorageMediaUrlForPortal,
  unwrapPortalImageUrl,
  type RomimoPictureDto,
} from "./mappers/map_romimo-publi24-taxonomy";
import type { CanonicalPropertySpecs } from "./typ_portal-provider";

export type PortalMediaHostKind =
  | "external"
  | "public_app_origin"
  | "firebase_storage"
  | "external_fallback";

export interface ResolvePortalPicturesInput {
  tenantId: string;
  propertyId: string;
  canonical: CanonicalPropertySpecs;
  rawProperty?: Record<string, any>;
  publicBaseUrl?: string;
  maxImages?: number;
}

export interface ResolvePortalPicturesResult {
  pictures: RomimoPictureDto[];
  totalCandidates: number;
  skippedUnreachableCount: number;
  hostedVia: PortalMediaHostKind[];
  warningMessage?: string;
}

interface OriginProbeCacheEntry {
  reachable: boolean;
  checkedAtMs: number;
}

const ORIGIN_PROBE_TTL_MS = 5 * 60 * 1000;
const FIREBASE_UPLOAD_BLOCK_TTL_MS = 2 * 60 * 1000;
const FIREBASE_UPLOAD_TIMEOUT_MS = 6_000;
const RESOLVE_MEDIA_TOTAL_BUDGET_MS = 18_000;
const MAX_PUBLIC_URL_CACHE = 1000;

/**
 * Provider-independent public media resolver for external real-estate portals
 * (Publi24.ro, Romimo.ro, Storia.ro, Imobiliare.ro, OLX.ro, etc.).
 *
 * Guarantees that every image URL sent to an external portal's server-side downloader:
 * 1. Unwraps `/api/proxy-image?url=...` wrappers to direct public URLs.
 * 2. Never emits auth-gated dev preview URLs (`ais-dev-*`, `localhost`, `127.0.0.1`)
 *    that return `302 -> /__cookie_check.html` to external crawlers.
 * 3. Delivers standard JPEG (`.jpg` / `image/jpeg`) URLs via:
 *    - Public app origin `/api/storage/media/.../prop_xxx.jpg` (when origin is publicly reachable)
 *    - Firebase Storage (`firebasestorage.googleapis.com/v0/b/{bucket}/o/...jpg?alt=media&token=...`)
 *      with automatic `.webp -> .jpg` transcoding when running behind an auth-gated dev origin
 *    - Preserved original external URLs from crawl metadata as a graceful fallback
 */
export class PortalMediaResolverService {
  private static originProbeCache = new Map<string, OriginProbeCacheEntry>();
  private static firebasePublicUrlCache = new Map<string, string>();
  private static firebaseAdcBlockedUntilMs = 0;
  private static firebaseUploadBlockedUntilMs = 0;
  private static firebaseStorageBaseOverrideForTests: string | null = null;

  public static setTestFirebaseStorageBaseForTests(url: string | null): void {
    this.firebaseStorageBaseOverrideForTests = url;
  }

  public static clearCachesForTests(): void {
    this.originProbeCache.clear();
    this.firebasePublicUrlCache.clear();
    this.firebaseAdcBlockedUntilMs = 0;
    this.firebaseUploadBlockedUntilMs = 0;
  }

  public static isAuthGatedOrLocalOrigin(rawOrigin: string): boolean {
    const trimmed = String(rawOrigin || "").trim();
    if (!trimmed) return true;
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      if (
        host === "localhost" ||
        host === "127.0.0.1" ||
        host === "0.0.0.0" ||
        host === "::1" ||
        host.endsWith(".local") ||
        host.startsWith("ais-dev-")
      ) {
        return true;
      }
      return false;
    } catch {
      return true;
    }
  }

  private static selectCandidateOrigins(preferred?: string): string[] {
    const rawCandidates = [
      process.env.PUBLIC_MEDIA_BASE_URL,
      process.env.PLATFORM_PUBLIC_URL,
      process.env.PUBLIC_APP_URL,
      process.env.SHARED_APP_URL,
      preferred,
      process.env.APP_URL,
    ];
    const clean = rawCandidates
      .map((c) => String(c || "").trim().replace(/\/+$/, ""))
      .filter((c) => /^https?:\/\//i.test(c));

    const expanded: string[] = [];
    const seen = new Set<string>();
    const pushUnique = (origin: string) => {
      if (!origin || seen.has(origin)) return;
      seen.add(origin);
      expanded.push(origin);
    };

    // Prefer non-auth-gated origins first
    for (const origin of clean) {
      if (!this.isAuthGatedOrLocalOrigin(origin)) {
        pushUnique(origin);
      }
    }

    // In live AI Studio dev preview (ais-dev-*), also check sibling shared URL (ais-pre-*)
    // so once the app is shared/published, external portals automatically receive public JPEG URLs.
    if (process.env.NODE_ENV !== "test") {
      for (const origin of clean) {
        try {
          const parsed = new URL(origin);
          if (parsed.hostname.toLowerCase().startsWith("ais-dev-")) {
            const siblingHost = parsed.hostname.replace(/^ais-dev-/i, "ais-pre-");
            pushUnique(`${parsed.protocol}//${siblingHost}${parsed.port ? `:${parsed.port}` : ""}`);
          }
        } catch {
          // Ignore invalid candidate
        }
      }
    }

    for (const origin of clean) {
      pushUnique(origin);
    }

    return expanded;
  }

  private static async resolveReachableOrigin(preferred?: string): Promise<string | null> {
    const candidates = this.selectCandidateOrigins(preferred);
    for (const origin of candidates) {
      if (await this.isOriginPubliclyReachable(origin)) {
        return origin;
      }
    }
    return null;
  }

  public static async isOriginPubliclyReachable(origin: string): Promise<boolean> {
    if (!origin) return false;
    if (this.isAuthGatedOrLocalOrigin(origin)) {
      return false;
    }
    if (process.env.NODE_ENV === "test") {
      return true;
    }

    const cached = this.originProbeCache.get(origin);
    if (cached && Date.now() - cached.checkedAtMs < ORIGIN_PROBE_TTL_MS) {
      return cached.reachable;
    }

    let reachable = false;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(`${origin}/api/health`, {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
        });
        reachable = res.status >= 200 && res.status < 300;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      reachable = false;
    }

    this.originProbeCache.set(origin, { reachable, checkedAtMs: Date.now() });
    return reachable;
  }

  private static extractStorageObjectKeyFromUrl(url: string): string | null {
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

  private static extractLocalUploadFileName(url: string): string | null {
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

  private static isLocalOrStorageUrl(url: string): boolean {
    if (url.startsWith("/")) return true;
    try {
      const parsed = new URL(url);
      if (
        parsed.pathname.startsWith("/api/storage/media/") ||
        parsed.pathname.startsWith("/uploads/")
      ) {
        return true;
      }
      return this.isAuthGatedOrLocalOrigin(parsed.origin);
    } catch {
      return false;
    }
  }

  private static async loadLocalOrStorageImageBytes(
    url: string
  ): Promise<{ buffer: Buffer; mimeType: string; cacheId: string } | null> {
    const objectKey = this.extractStorageObjectKeyFromUrl(url);
    if (objectKey) {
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

      let downloaded = await tryDownload(objectKey);
      if (!downloaded && /\.(?:jpe?g)$/i.test(objectKey)) {
        const base = objectKey.replace(/\.(?:jpe?g)$/i, "");
        for (const ext of [".webp", ".png", ".jpeg", ".jpg"]) {
          const alt = `${base}${ext}`;
          if (alt === objectKey) continue;
          downloaded = await tryDownload(alt);
          if (downloaded) break;
        }
      }

      if (downloaded && downloaded.buffer.length > 0) {
        return {
          buffer: downloaded.buffer,
          mimeType: downloaded.metadata.mimeType || "image/webp",
          cacheId: objectKey,
        };
      }
      return null;
    }

    const uploadName = this.extractLocalUploadFileName(url);
    if (uploadName) {
      const uploadsDir = path.resolve(process.cwd(), "uploads");
      const fullPath = path.resolve(uploadsDir, uploadName);
      if (fullPath.startsWith(uploadsDir + path.sep) && fs.existsSync(fullPath)) {
        const buffer = fs.readFileSync(fullPath);
        const magic = detectImageMagicBytes(buffer);
        if (magic && !magic.mime.includes("svg")) {
          return {
            buffer,
            mimeType: magic.mime,
            cacheId: `uploads/${uploadName}`,
          };
        }
      }
    }

    return null;
  }

  private static async ensureJpegBuffer(
    buffer: Buffer,
    mimeType: string,
    cacheKey: string
  ): Promise<Buffer> {
    const magic = detectImageMagicBytes(buffer);
    const effectiveMime = magic?.mime || mimeType;
    if (effectiveMime === "image/jpeg" && buffer.length <= 2_500_000) {
      return buffer;
    }
    const transcoded = await createThumbnail({
      buffer,
      mimeType: effectiveMime,
      targetWidth: 1600,
      forceJpeg: true,
      quality: 86,
      cacheKey: `portal_jpeg::${cacheKey}`,
    });
    return transcoded.data;
  }

  private static rememberPublicUrl(cacheKey: string, publicUrl: string): void {
    if (this.firebasePublicUrlCache.size >= MAX_PUBLIC_URL_CACHE) {
      const oldest = this.firebasePublicUrlCache.keys().next().value;
      if (oldest) this.firebasePublicUrlCache.delete(oldest);
    }
    this.firebasePublicUrlCache.set(cacheKey, publicUrl);
  }

  private static async uploadJpegToFirebaseStorage(params: {
    tenantId: string;
    propertyId: string;
    cacheKey: string;
    jpegBuffer: Buffer;
  }): Promise<string | null> {
    const cached = this.firebasePublicUrlCache.get(params.cacheKey);
    if (cached) return cached;

    if (Date.now() < this.firebaseUploadBlockedUntilMs) {
      return null;
    }

    const bucket = CloudStorageService.getBucketName();
    if (!bucket) return null;

    const safeTenant = params.tenantId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "tenant";
    const safeProp = params.propertyId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "prop";
    const hash16 = crypto.createHash("sha256").update(params.jpegBuffer).digest("hex").slice(0, 16);
    const remotePath = `portal-public/${safeTenant}/${safeProp}/${hash16}.jpg`;
    const downloadToken = crypto.randomUUID();

    const firebaseBase = (
      this.firebaseStorageBaseOverrideForTests || "https://firebasestorage.googleapis.com/v0"
    ).replace(/\/+$/, "");

    // 1. Prefer GCS / ADC access token when available (Cloud Run / Production SA)
    if (Date.now() >= this.firebaseAdcBlockedUntilMs) {
      const gcsToken = await CloudStorageService.getStorageAccessToken().catch(() => null);
      if (gcsToken && gcsToken !== "emulator-token") {
        try {
          const uploadUrl = `${firebaseBase}/b/${encodeURIComponent(
            bucket
          )}/o?uploadType=media&name=${encodeURIComponent(remotePath)}`;
          const res = await axios.post(uploadUrl, params.jpegBuffer, {
            headers: {
              Authorization: `Bearer ${gcsToken}`,
              "Content-Type": "image/jpeg",
              "Content-Length": String(params.jpegBuffer.length),
              "x-goog-meta-firebaseStorageDownloadTokens": downloadToken,
            },
            maxBodyLength: Infinity,
            timeout: FIREBASE_UPLOAD_TIMEOUT_MS,
          });
          const returnedTokens = String(res.data?.downloadTokens || "").trim();
          const effectiveToken = returnedTokens ? returnedTokens.split(",")[0].trim() : downloadToken;
          const publicUrl = `${firebaseBase}/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(
            remotePath
          )}?alt=media&token=${encodeURIComponent(effectiveToken)}`;
          this.rememberPublicUrl(params.cacheKey, publicUrl);
          return publicUrl;
        } catch (err: any) {
          const status = err?.response?.status;
          if (!status || status === 401 || status === 403 || status === 404) {
            this.firebaseAdcBlockedUntilMs = Date.now() + FIREBASE_UPLOAD_BLOCK_TTL_MS;
          }
          logger.warn("Portal media GCS/Firebase Storage upload via ADC failed", {
            module: "portal-media-resolver",
            tenantId: params.tenantId,
            statusCode: status,
          });
        }
      } else {
        this.firebaseAdcBlockedUntilMs = Date.now() + FIREBASE_UPLOAD_BLOCK_TTL_MS;
      }
    }

    // 2. Try request-scoped Firebase Auth user token (AI Studio Preview / Starter Tier)
    const userBearer = PersistentStoreService.getRequestAuth()?.bearerToken;
    if (userBearer) {
      try {
        const uploadUrl = `${firebaseBase}/b/${encodeURIComponent(
          bucket
        )}/o?uploadType=media&name=${encodeURIComponent(remotePath)}`;
        const res = await axios.post(uploadUrl, params.jpegBuffer, {
          headers: {
            Authorization: `Firebase ${userBearer}`,
            "Content-Type": "image/jpeg",
            "Content-Length": String(params.jpegBuffer.length),
          },
          maxBodyLength: Infinity,
          timeout: FIREBASE_UPLOAD_TIMEOUT_MS,
        });
        const returnedTokens = String(res.data?.downloadTokens || "").trim();
        if (returnedTokens) {
          const effectiveToken = returnedTokens.split(",")[0].trim();
          const publicUrl = `${firebaseBase}/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(
            remotePath
          )}?alt=media&token=${encodeURIComponent(effectiveToken)}`;
          this.rememberPublicUrl(params.cacheKey, publicUrl);
          return publicUrl;
        }
      } catch (err: any) {
        const status = err?.response?.status;
        if (!status || status === 401 || status === 403 || status === 404) {
          this.firebaseUploadBlockedUntilMs = Date.now() + FIREBASE_UPLOAD_BLOCK_TTL_MS;
        }
        logger.warn("Portal media Firebase Storage upload via user token rejected", {
          module: "portal-media-resolver",
          tenantId: params.tenantId,
          statusCode: status,
        });
      }
    } else if (Date.now() < this.firebaseAdcBlockedUntilMs) {
      this.firebaseUploadBlockedUntilMs = Date.now() + FIREBASE_UPLOAD_BLOCK_TTL_MS;
    }

    return null;
  }

  private static lookupFallbackExternalUrl(
    rawUrl: string,
    rawProperty?: Record<string, any>
  ): string | null {
    const sources: Array<Record<string, unknown>> = [];
    if (rawProperty?.extractedData?.originalImageSources && typeof rawProperty.extractedData.originalImageSources === "object") {
      sources.push(rawProperty.extractedData.originalImageSources as Record<string, unknown>);
    }
    if (rawProperty?.originalImageSources && typeof rawProperty.originalImageSources === "object") {
      sources.push(rawProperty.originalImageSources as Record<string, unknown>);
    }
    if (sources.length === 0) return null;

    const candidates = new Set<string>([rawUrl]);
    if (/^https?:\/\//i.test(rawUrl)) {
      try {
        candidates.add(new URL(rawUrl).pathname);
      } catch {}
    }
    const cleanNoQuery = rawUrl.split("?")[0];
    candidates.add(cleanNoQuery);
    if (/\.jpg$/i.test(cleanNoQuery)) {
      candidates.add(cleanNoQuery.replace(/\.jpg$/i, ".webp"));
    }

    for (const map of sources) {
      for (const key of candidates) {
        const val = map[key];
        if (typeof val === "string" && /^https?:\/\//i.test(val.trim())) {
          const clean = unwrapPortalImageUrl(val);
          if (clean && !this.isLocalOrStorageUrl(clean)) {
            return clean;
          }
        }
      }
    }
    return null;
  }

  /**
   * Resolves up to `maxImages` (default 20) ordered, publicly downloadable JPEG/HTTPS
   * image URLs for external portal publication.
   */
  public static async resolvePublicPictures(
    input: ResolvePortalPicturesInput
  ): Promise<ResolvePortalPicturesResult> {
    const maxImages = Math.max(1, Math.min(input.maxImages ?? 20, 60));
    const ordered = [...input.canonical.orderedMedia]
      .sort((a, b) => {
        if (a.isCover !== b.isCover) return a.isCover ? -1 : 1;
        return a.sortOrder - b.sortOrder;
      })
      .slice(0, maxImages);

    if (ordered.length === 0) {
      return {
        pictures: [],
        totalCandidates: 0,
        skippedUnreachableCount: 0,
        hostedVia: [],
      };
    }

    const selectedOrigin = await this.resolveReachableOrigin(input.publicBaseUrl);
    const originReachable = Boolean(selectedOrigin);

    const resolvedSlots = new Array<{ url: string; hostKind: PortalMediaHostKind } | null>(
      ordered.length
    ).fill(null);

    let skippedUnreachableCount = 0;
    const deadlineMs = Date.now() + RESOLVE_MEDIA_TOTAL_BUDGET_MS;

    const resolveSingleSlot = async (idx: number): Promise<void> => {
      const item = ordered[idx];
      const unwrapped = unwrapPortalImageUrl(item.url);
      if (!unwrapped || unwrapped.startsWith("data:") || unwrapped.startsWith("blob:")) {
        return;
      }

      // Case 1: Already a public external HTTPS/HTTP image URL
      if (/^https?:\/\//i.test(unwrapped) && !this.isLocalOrStorageUrl(unwrapped)) {
        resolvedSlots[idx] = { url: unwrapped, hostKind: "external" };
        return;
      }

      // Case 2: BROKR storage or local upload image
      const normalizedPath = normalizeStorageMediaUrlForPortal(unwrapped);

      // Path A: Publicly reachable BROKR app origin -> serve directly via .jpg alias route
      if (originReachable && selectedOrigin) {
        let finalUrl = normalizedPath;
        if (finalUrl.startsWith("/")) {
          finalUrl = `${selectedOrigin}${finalUrl}`;
        } else {
          try {
            const parsed = new URL(finalUrl);
            finalUrl = `${selectedOrigin}${parsed.pathname}${parsed.search}`;
          } catch {
            finalUrl = "";
          }
        }
        if (/^https?:\/\//i.test(finalUrl)) {
          resolvedSlots[idx] = { url: finalUrl, hostKind: "public_app_origin" };
          return;
        }
      }

      // Path B: Auth-gated origin (e.g. AI Studio ais-dev-* preview) -> upload JPEG to Firebase Storage
      // Skip expensive download+transcode if Firebase Storage uploads are already known-blocked or budget expired.
      if (Date.now() < this.firebaseUploadBlockedUntilMs || Date.now() >= deadlineMs) {
        const fallbackExt = this.lookupFallbackExternalUrl(unwrapped, input.rawProperty);
        if (fallbackExt) {
          resolvedSlots[idx] = { url: fallbackExt, hostKind: "external_fallback" };
          return;
        }
        skippedUnreachableCount++;
        return;
      }

      const loaded = await this.loadLocalOrStorageImageBytes(unwrapped);
      if (loaded && Date.now() < deadlineMs) {
        try {
          const jpegBuffer = await this.ensureJpegBuffer(
            loaded.buffer,
            loaded.mimeType,
            loaded.cacheId
          );
          const firebaseUrl = await this.uploadJpegToFirebaseStorage({
            tenantId: input.tenantId,
            propertyId: input.propertyId,
            cacheKey: loaded.cacheId,
            jpegBuffer,
          });
          if (firebaseUrl) {
            resolvedSlots[idx] = { url: firebaseUrl, hostKind: "firebase_storage" };
            return;
          }
        } catch (err: any) {
          logger.warn("Portal media JPEG transcode/upload failed", {
            module: "portal-media-resolver",
            tenantId: input.tenantId,
            reason: err?.message || String(err),
          });
        }
      }

      // Path C: Fallback to preserved original external image URL (for crawled properties)
      const fallbackExt = this.lookupFallbackExternalUrl(unwrapped, input.rawProperty);
      if (fallbackExt) {
        resolvedSlots[idx] = { url: fallbackExt, hostKind: "external_fallback" };
        return;
      }

      skippedUnreachableCount++;
    };

    // When origin is auth-gated, probe the first local image synchronously so a blocked Firebase Storage
    // bucket short-circuits immediately instead of launching 4 redundant slow uploads in parallel.
    const processedIndices = new Set<number>();
    if (!originReachable && Date.now() >= this.firebaseUploadBlockedUntilMs) {
      const firstLocalIdx = ordered.findIndex((item) => {
        const u = unwrapPortalImageUrl(item.url);
        return Boolean(u && !u.startsWith("data:") && !u.startsWith("blob:") && this.isLocalOrStorageUrl(u));
      });
      if (firstLocalIdx >= 0) {
        processedIndices.add(firstLocalIdx);
        await resolveSingleSlot(firstLocalIdx);
      }
    }

    const remainingIndices = ordered
      .map((_, idx) => idx)
      .filter((idx) => !processedIndices.has(idx));

    let cursor = 0;
    const concurrency = Math.min(4, Math.max(1, remainingIndices.length));

    const worker = async () => {
      while (true) {
        const pos = cursor++;
        if (pos >= remainingIndices.length) break;
        await resolveSingleSlot(remainingIndices[pos]);
      }
    };

    if (remainingIndices.length > 0) {
      await Promise.all(Array.from({ length: concurrency }, () => worker()));
    }

    const seen = new Set<string>();
    const pictures: RomimoPictureDto[] = [];
    const hostedViaSet = new Set<PortalMediaHostKind>();

    for (const slot of resolvedSlots) {
      if (!slot || !slot.url || seen.has(slot.url)) continue;
      seen.add(slot.url);
      hostedViaSet.add(slot.hostKind);
      pictures.push({
        url: slot.url,
        rank: pictures.length + 1,
      });
    }

    let warningMessage: string | undefined;
    if (skippedUnreachableCount > 0) {
      if (pictures.length === 0) {
        warningMessage =
          "Fotografiile proprietății nu au putut fi transmise către Publi24 / Romimo deoarece aplicația rulează pe un URL privat de preview (ais-dev) inaccesibil din exterior, iar încărcarea în Firebase Storage nu a fost permisă. Publicați aplicația pe un domeniu public sau configurați PUBLIC_MEDIA_BASE_URL / Firebase Storage.";
      } else {
        warningMessage = `${skippedUnreachableCount} din ${ordered.length} fotografii locale nu au putut fi găzduite public și au fost omise la trimiterea către portal.`;
      }
    }

    return {
      pictures,
      totalCandidates: ordered.length,
      skippedUnreachableCount,
      hostedVia: Array.from(hostedViaSet),
      ...(warningMessage ? { warningMessage } : {}),
    };
  }
}
