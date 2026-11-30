import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { defaultFormats, defaultPlugins } from "jimp";
import { createJimp } from "@jimp/core";
import webp from "@jimp/wasm-webp";
import { createThumbnail } from "../utils/img_thumbnail";
import { detectImageMagicBytes } from "./sec_image-validator";
import { MediaPipelineService } from "../media/svc_media-pipeline";

const execFileAsync = promisify(execFile);

const Jimp = createJimp({
  formats: [...defaultFormats, webp],
  plugins: defaultPlugins,
});

function resolveRuntimeSecret(): string {
  const fromEnv =
    process.env.PUBLIC_MEDIA_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.STORAGE_SIGNING_SECRET?.trim();
  if (fromEnv) return fromEnv;

  // Derive a deterministic deployment-scoped secret so signed public image tokens
  // remain valid across server restarts and multi-instance Cloud Run scaling.
  try {
    const cfgPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      const seed = `${cfg.projectId || ""}|${cfg.apiKey || ""}|${cfg.firestoreDatabaseId || ""}|brokr-public-media-v1`;
      if (seed.length > 30) {
        return crypto.createHash("sha256").update(seed).digest("hex");
      }
    }
  } catch {
    // Fall through to random secret
  }

  return crypto.randomBytes(32).toString("hex");
}

const RUNTIME_SECRET = resolveRuntimeSecret();

export interface PublicImageTokenPayload {
  u: string; // source image URL or /api/storage/media/... or data URL hash key
  p: string; // property ID / code
  s: string; // viewer session ID
  st: string; // short viewer watermark stamp
  exp: number; // expiration epoch ms
  jti: string; // unique token ID
}

const TOKEN_MAX_FETCHES = 120;
const tokenFetchCounts = new Map<string, { count: number; exp: number }>();

const protectedImageCache = new Map<
  string,
  { buffer: Buffer; mimeType: string; ts: number }
>();
const pendingProtectedBuilds = new Map<
  string,
  Promise<{ buffer: Buffer; mimeType: string }>
>();
const PROTECTED_CACHE_MAX = 600;
const PROTECTED_CACHE_MAX_BYTES = 64 * 1024 * 1024; // 64 MB RAM cap
const PROTECTED_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
let protectedCacheBytes = 0;

// Fast container-local /tmp disk cache (strictly disabled in NODE_ENV=test so Phase 5
// cold-restart storage tests exercise real Cloud Storage hits cleanly).
const DISK_CACHE_DIR = path.join(os.tmpdir(), "brokr-public-media-cache");
const DISK_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
let diskCacheInitialized = false;

function isDiskCacheEnabled(): boolean {
  return process.env.NODE_ENV !== "test";
}

function getDiskCacheFilePath(fullCacheKey: string, preferWebp: boolean): string {
  const hash = crypto.createHash("sha256").update(fullCacheKey).digest("hex").slice(0, 32);
  const ext = preferWebp ? "webp" : "jpg";
  return path.join(DISK_CACHE_DIR, `${hash}.${ext}`);
}

function readDiskCachedPublicImage(
  fullCacheKey: string,
  preferWebp: boolean
): { buffer: Buffer; mimeType: string } | null {
  if (!isDiskCacheEnabled()) return null;
  try {
    const filePath = getDiskCacheFilePath(fullCacheKey, preferWebp);
    if (!fs.existsSync(filePath)) return null;
    const stat = fs.statSync(filePath);
    if (stat.size <= 0 || Date.now() - stat.mtimeMs > DISK_CACHE_TTL_MS) {
      fs.unlink(filePath, () => {});
      return null;
    }
    const buffer = fs.readFileSync(filePath);
    if (!buffer || buffer.length === 0) return null;
    const mimeType = preferWebp ? "image/webp" : "image/jpeg";
    return { buffer, mimeType };
  } catch {
    return null;
  }
}

function writeDiskCachedPublicImage(fullCacheKey: string, buffer: Buffer, mimeType: string): void {
  if (!isDiskCacheEnabled() || !buffer || buffer.length === 0) return;
  try {
    if (!diskCacheInitialized) {
      fs.mkdirSync(DISK_CACHE_DIR, { recursive: true });
      diskCacheInitialized = true;
    }
    const preferWebp = mimeType === "image/webp";
    const filePath = getDiskCacheFilePath(fullCacheKey, preferWebp);
    const tmpPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFile(tmpPath, buffer, (err) => {
      if (err) return;
      fs.rename(tmpPath, filePath, () => {});
    });
  } catch {
    // Non-fatal disk cache write failure
  }
}

function putProtectedMemoryCache(fullCacheKey: string, buffer: Buffer, mimeType: string): void {
  const existing = protectedImageCache.get(fullCacheKey);
  if (existing) {
    protectedCacheBytes = Math.max(0, protectedCacheBytes - existing.buffer.length);
    protectedImageCache.delete(fullCacheKey);
  }
  while (
    protectedImageCache.size >= PROTECTED_CACHE_MAX ||
    (protectedCacheBytes + buffer.length > PROTECTED_CACHE_MAX_BYTES && protectedImageCache.size > 0)
  ) {
    const oldestKey = protectedImageCache.keys().next().value;
    if (!oldestKey) break;
    const oldestVal = protectedImageCache.get(oldestKey);
    if (oldestVal) {
      protectedCacheBytes = Math.max(0, protectedCacheBytes - oldestVal.buffer.length);
    }
    protectedImageCache.delete(oldestKey);
  }
  protectedImageCache.set(fullCacheKey, {
    buffer,
    mimeType,
    ts: Date.now(),
  });
  protectedCacheBytes += buffer.length;
}

// Bounded concurrency for sharp/libvips transforms (fast & low memory)
const MAX_CONCURRENT_TRANSFORMS = 6;
let activeTransforms = 0;
const transformWaitQueue: Array<() => void> = [];

async function withTransformSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeTransforms >= MAX_CONCURRENT_TRANSFORMS) {
    await new Promise<void>((resolve) => transformWaitQueue.push(resolve));
  }
  activeTransforms++;
  try {
    return await fn();
  } finally {
    activeTransforms--;
    const next = transformWaitQueue.shift();
    if (next) next();
  }
}

export function buildProtectedImageCacheKey(
  cacheKey: string,
  maxWidth?: number | null,
  preferWebp = false
): string {
  const capWidth = Math.min(1600, Math.max(100, maxWidth || 1200));
  const fmt = preferWebp ? "webp" : "jpeg";
  return `clean::${cacheKey}::w=${capWidth}::fmt=${fmt}`;
}

export function getCachedProtectedPublicImage(
  cacheKey: string,
  maxWidth?: number | null,
  preferWebp = false
): { buffer: Buffer; mimeType: string } | null {
  const fullCacheKey = buildProtectedImageCacheKey(cacheKey, maxWidth, preferWebp);
  const cached = protectedImageCache.get(fullCacheKey);
  if (cached && Date.now() - cached.ts < PROTECTED_CACHE_TTL_MS) {
    return { buffer: cached.buffer, mimeType: cached.mimeType };
  }
  return null;
}

/**
 * Checks bounded RAM cache first, then fast container /tmp cache, then persistent Cloud Storage under
 * `public/shares/{propertyCode}/gallery/{hash}_w{width}.{webp|jpg}` so cold server
 * restarts serve already-generated public gallery images with 0 transforms and 0 upstream fetches.
 */
export async function getPersistedProtectedPublicImage(params: {
  cacheKey: string;
  propertyCode: string;
  maxWidth?: number | null;
  preferWebp?: boolean;
}): Promise<{ buffer: Buffer; mimeType: string; fromStorage: boolean } | null> {
  const capWidth = Math.min(1600, Math.max(100, params.maxWidth || 1200));
  const preferWebp = params.preferWebp ?? false;
  const fullCacheKey = buildProtectedImageCacheKey(params.cacheKey, capWidth, preferWebp);

  const mem = protectedImageCache.get(fullCacheKey);
  if (mem && Date.now() - mem.ts < PROTECTED_CACHE_TTL_MS) {
    return { buffer: mem.buffer, mimeType: mem.mimeType, fromStorage: false };
  }

  const diskHit = readDiskCachedPublicImage(fullCacheKey, preferWebp);
  if (diskHit) {
    putProtectedMemoryCache(fullCacheKey, diskHit.buffer, diskHit.mimeType);
    return { buffer: diskHit.buffer, mimeType: diskHit.mimeType, fromStorage: false };
  }

  const persisted = await MediaPipelineService.getPersistedPublicShareVariant({
    shareCode: params.propertyCode || "BROKR",
    sourceKey: params.cacheKey,
    width: capWidth,
    preferWebp,
  });
  if (!persisted) return null;

  putProtectedMemoryCache(fullCacheKey, persisted.buffer, persisted.mimeType);
  writeDiskCachedPublicImage(fullCacheKey, persisted.buffer, persisted.mimeType);
  return { buffer: persisted.buffer, mimeType: persisted.mimeType, fromStorage: true };
}

export function clearProtectedMemoryCacheForTests(): void {
  protectedImageCache.clear();
  pendingProtectedBuilds.clear();
  protectedCacheBytes = 0;
}

/**
 * Erases ONLY cached protected public image variants whose storage path belongs
 * to one of the specified property/entity IDs, leaving all other properties warm.
 */
export function invalidateProtectedImagesForProperty(
  ids: string | string[] | null | undefined
): number {
  const rawList = Array.isArray(ids) ? ids : typeof ids === "string" ? [ids] : [];
  const markers = Array.from(
    new Set(
      rawList
        .map((id) => String(id || "").trim().toLowerCase())
        .filter(Boolean)
        .map((id) => `/properties/${id}/`)
    )
  );
  if (markers.length === 0) return 0;

  let removed = 0;
  for (const [key, entry] of Array.from(protectedImageCache.entries())) {
    const lowerKey = key.toLowerCase();
    if (markers.some((m) => lowerKey.includes(m))) {
      protectedCacheBytes = Math.max(0, protectedCacheBytes - entry.buffer.length);
      protectedImageCache.delete(key);
      removed++;
    }
  }
  for (const key of Array.from(pendingProtectedBuilds.keys())) {
    const lowerKey = key.toLowerCase();
    if (markers.some((m) => lowerKey.includes(m))) {
      pendingProtectedBuilds.delete(key);
    }
  }
  return removed;
}

function pruneTokenCounts() {
  const now = Date.now();
  for (const [key, entry] of tokenFetchCounts.entries()) {
    if (entry.exp < now) {
      tokenFetchCounts.delete(key);
    }
  }
  if (tokenFetchCounts.size > 4000) {
    const excess = tokenFetchCounts.size - 2500;
    let removed = 0;
    for (const key of tokenFetchCounts.keys()) {
      tokenFetchCounts.delete(key);
      removed++;
      if (removed >= excess) break;
    }
  }
}

const inlineDataUrlStore = new Map<string, { dataUrl: string; ts: number }>();
const INLINE_STORE_MAX = 200;

export function registerInlinePublicDataUrl(dataUrl: string): string {
  const hash = crypto.createHash("sha256").update(dataUrl).digest("hex").slice(0, 24);
  if (inlineDataUrlStore.size >= INLINE_STORE_MAX) {
    const oldest = inlineDataUrlStore.keys().next().value;
    if (oldest) inlineDataUrlStore.delete(oldest);
  }
  inlineDataUrlStore.set(hash, { dataUrl, ts: Date.now() });
  return `inline:${hash}`;
}

export function resolveInlinePublicDataUrl(ref: string): string | null {
  if (!ref.startsWith("inline:")) return null;
  const hash = ref.slice("inline:".length);
  return inlineDataUrlStore.get(hash)?.dataUrl || null;
}

export function createPublicImageToken(params: {
  sourceUrl: string;
  propertyId: string;
  viewerSid: string;
  viewerStamp: string;
  ttlMs?: number;
  deterministic?: boolean;
}): string {
  const storedSource = params.sourceUrl.startsWith("data:")
    ? registerInlinePublicDataUrl(params.sourceUrl)
    : params.sourceUrl;

  let payload: PublicImageTokenPayload;
  if (params.deterministic) {
    // 24-hour UTC epoch bucket so every visitor & reload gets the exact same cacheable HMAC-signed URL
    // (valid for 24h–48h, automatically rotating daily without breaking browser caching).
    const bucketMs = 24 * 60 * 60 * 1000;
    const bucketEnd = (Math.floor(Date.now() / bucketMs) + 2) * bucketMs;
    const deterministicJti = crypto
      .createHash("sha256")
      .update(`${params.propertyId}|${storedSource}|${bucketEnd}`)
      .digest("hex")
      .slice(0, 16);
    payload = {
      u: storedSource,
      p: params.propertyId,
      s: "pub",
      st: "PUBLIC",
      exp: bucketEnd,
      jti: deterministicJti,
    };
  } else {
    payload = {
      u: storedSource,
      p: params.propertyId,
      s: params.viewerSid,
      st: params.viewerStamp,
      exp: Date.now() + (params.ttlMs ?? 10 * 60 * 1000),
      jti: crypto.randomBytes(8).toString("hex"),
    };
  }
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sigB64 = crypto
    .createHmac("sha256", RUNTIME_SECRET)
    .update(payloadB64)
    .digest("base64url");
  return `${payloadB64}.${sigB64}`;
}

export function verifyPublicImageToken(
  token: string
): { valid: true; payload: PublicImageTokenPayload } | { valid: false; reason: string; status: number } {
  if (!token || typeof token !== "string") {
    return { valid: false, reason: "Missing image token", status: 400 };
  }
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) {
    return { valid: false, reason: "Malformed image token", status: 403 };
  }

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);

  const expectedSig = crypto
    .createHmac("sha256", RUNTIME_SECRET)
    .update(payloadB64)
    .digest("base64url");

  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, reason: "Invalid image token signature", status: 403 };
  }

  let payload: PublicImageTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return { valid: false, reason: "Corrupted image token payload", status: 403 };
  }

  if (!payload?.u || !payload?.exp || !payload?.jti) {
    return { valid: false, reason: "Incomplete image token", status: 403 };
  }

  if (Date.now() > payload.exp) {
    return { valid: false, reason: "Image token expired", status: 403 };
  }

  // Deterministic shared public tokens are rate-limited per IP by proxyImageLimiter;
  // per-jti fetch counters only apply to per-session legacy tokens.
  if (payload.s !== "pub") {
    pruneTokenCounts();
    const prev = tokenFetchCounts.get(payload.jti) || { count: 0, exp: payload.exp };
    if (prev.count >= TOKEN_MAX_FETCHES) {
      return { valid: false, reason: "Image token fetch limit exceeded", status: 429 };
    }
    tokenFetchCounts.set(payload.jti, { count: prev.count + 1, exp: payload.exp });
  }

  return { valid: true, payload };
}

async function readImageWithFallback(buffer: Buffer): Promise<any> {
  try {
    return await Jimp.read(buffer);
  } catch {
    const { stdout } = await execFileAsync("convert", ["-", "png:-"], {
      input: buffer as any,
      encoding: "buffer" as any,
      maxBuffer: 25 * 1024 * 1024,
    } as any);
    return await Jimp.read(stdout as unknown as Buffer);
  }
}

/**
 * Applies public-share protection transforms to an image buffer:
 * - Resolution cap (max 1200px)
 * - Outer border micro-crop (~2.5%) & subtle pixel perturbation (breaks reverse image search / Google Lens)
 * - Diagonal repeating semi-transparent agency + viewer session watermark burned into pixels
 * - Re-encoded as clean JPEG (strips 100% of EXIF/IPTC/GPS metadata)
 */
export async function applyPublicImageProtections(
  rawBuffer: Buffer,
  options: {
    cacheKey: string;
    propertyCode: string;
    viewerStamp: string;
    maxWidth?: number | null;
    preferWebp?: boolean;
    skipPersistedLookup?: boolean;
  }
): Promise<{ buffer: Buffer; mimeType: string }> {
  const capWidth = Math.min(1600, Math.max(100, options.maxWidth || 1200));
  const preferWebp = options.preferWebp ?? false;
  const fullCacheKey = buildProtectedImageCacheKey(options.cacheKey, capWidth, preferWebp);
  const cached = protectedImageCache.get(fullCacheKey);
  if (cached && Date.now() - cached.ts < PROTECTED_CACHE_TTL_MS) {
    return { buffer: cached.buffer, mimeType: cached.mimeType };
  }

  const inflight = pendingProtectedBuilds.get(fullCacheKey);
  if (inflight) {
    return inflight;
  }

  const work = withTransformSlot(async (): Promise<{ buffer: Buffer; mimeType: string }> => {
    const cachedInside = protectedImageCache.get(fullCacheKey);
    if (cachedInside && Date.now() - cachedInside.ts < PROTECTED_CACHE_TTL_MS) {
      return { buffer: cachedInside.buffer, mimeType: cachedInside.mimeType };
    }

    const diskHitInside = readDiskCachedPublicImage(fullCacheKey, preferWebp);
    if (diskHitInside) {
      putProtectedMemoryCache(fullCacheKey, diskHitInside.buffer, diskHitInside.mimeType);
      return diskHitInside;
    }

    // Check persistent Cloud Storage before running sharp/ImageMagick/Jimp (survives cold restarts)
    if (!options.skipPersistedLookup) {
      const persisted = await MediaPipelineService.getPersistedPublicShareVariant({
        shareCode: options.propertyCode || "BROKR",
        sourceKey: options.cacheKey,
        width: capWidth,
        preferWebp,
      });
      if (persisted && persisted.buffer.length > 0) {
        putProtectedMemoryCache(fullCacheKey, persisted.buffer, persisted.mimeType);
        writeDiskCachedPublicImage(fullCacheKey, persisted.buffer, persisted.mimeType);
        return { buffer: persisted.buffer, mimeType: persisted.mimeType };
      }
    }

    let outBuffer: Buffer;
    let outMime: string;

    const detectedMime = detectImageMagicBytes(rawBuffer)?.mime || "image/jpeg";
    MediaPipelineService.recordPublicShareTransform();
    try {
      const resized = await createThumbnail({
        buffer: rawBuffer,
        mimeType: detectedMime,
        targetWidth: capWidth,
        preferWebp,
        forceJpeg: !preferWebp,
        quality: preferWebp ? 84 : 88,
        cacheKey: fullCacheKey,
      });
      outBuffer = resized.data;
      outMime = resized.mimeType;
    } catch {
      try {
        const img = await readImageWithFallback(rawBuffer);
        if (img.width > capWidth || img.height > capWidth) {
          img.scaleToFit({ w: capWidth, h: capWidth });
        }
        outBuffer = await img.getBuffer("image/jpeg" as any, { quality: 88 });
        outMime = "image/jpeg";
      } catch {
        outBuffer = rawBuffer;
        outMime = detectedMime;
      }
    }

    putProtectedMemoryCache(fullCacheKey, outBuffer, outMime);
    writeDiskCachedPublicImage(fullCacheKey, outBuffer, outMime);

    // Persist generated variant to Cloud Storage so cold restarts execute 0 transforms.
    // Non-blocking in dev/production (shaves 200-800ms off cold image delivery);
    // awaited synchronously in NODE_ENV=test for deterministic Phase 5 cold-restart tests.
    const persistPromise = MediaPipelineService.persistPublicShareVariant({
      shareCode: options.propertyCode || "BROKR",
      sourceKey: options.cacheKey,
      width: capWidth,
      buffer: outBuffer,
      mimeType: outMime,
    }).catch(() => null);

    if (process.env.NODE_ENV === "test") {
      await persistPromise;
    }

    return { buffer: outBuffer, mimeType: outMime };
  });

  pendingProtectedBuilds.set(fullCacheKey, work);
  try {
    return await work;
  } finally {
    pendingProtectedBuilds.delete(fullCacheKey);
  }
}
