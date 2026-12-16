import crypto from "crypto";
import { validateSafeExternalUrl } from "../security/sec_url-validator";
import { detectImageMagicBytes } from "../security/sec_image-validator";
import {
  fetchAndCleanExternalImage,
  isAggressiveWatermarkSource,
} from "../workers/svc_image-worker";
import { MediaPipelineService } from "./svc_media-pipeline";
import {
  getCleanImageValidationError,
  normalizeCleanImageUrl,
} from "./utl_image-url";
import { logger } from "../../src/core/logger/logger";

export interface MirrorExternalImagesOptions {
  urls: string[];
  tenantId: string;
  propertyId?: string;
  sourceUrl?: string;
  uploadedByUserId?: string;
  maxImages?: number;
  concurrency?: number;
  timeoutMs?: number;
  totalBudgetMs?: number;
}

export interface MirrorExternalImagesResult {
  images: string[];
  urlMap: Record<string, string>;
  reverseExternalUrlMap: Record<string, string>;
  mirroredCount: number;
  reusedStorageCount: number;
  fallbackCount: number;
}

function sanitizeEntityId(raw: string | undefined, fallbackSeed: string): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 80);
  if (cleaned) return cleaned;
  const hash12 = crypto
    .createHash("sha256")
    .update(fallbackSeed || "crawl")
    .digest("hex")
    .slice(0, 12);
  return `crawl_${hash12}`;
}

function isAlreadyStorageMediaUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (
    trimmed.startsWith("/api/storage/media/") ||
    trimmed.startsWith("/api/storage/public-shares/")
  ) {
    return true;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return (
        parsed.pathname.startsWith("/api/storage/media/") ||
        parsed.pathname.startsWith("/api/storage/public-shares/")
      );
    } catch {
      return false;
    }
  }
  return false;
}

function unwrapExternalHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/api/proxy-image") || trimmed.includes("/api/proxy-image?")) {
    try {
      const parsed = new URL(trimmed, "http://localhost");
      const inner = parsed.searchParams.get("url");
      if (inner) return normalizeCleanImageUrl(inner);
    } catch {
      return null;
    }
  }
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("//")
  ) {
    return normalizeCleanImageUrl(trimmed);
  }
  return null;
}

function toSafeProxyFallback(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith("http") && !trimmed.includes("/api/proxy-image")) {
    return `/api/proxy-image?url=${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

/**
 * Mirrors external scraped property photos into tenant-isolated Cloud Storage
 * with pre-generated 640px max-side card thumbnails and 1600px max-side full
 * WebP variants. Falls back gracefully to `/api/proxy-image` per-photo if an
 * upstream image fails transiently so crawling never aborts.
 */
export async function mirrorExternalImagesToStorage(
  options: MirrorExternalImagesOptions
): Promise<MirrorExternalImagesResult> {
  const maxImages = Math.max(1, Math.min(options.maxImages ?? 40, 100));
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 4, 6));
  const timeoutMs = Math.max(2000, Math.min(options.timeoutMs ?? 8000, 15000));
  const totalBudgetMs = Math.max(3000, Math.min(options.totalBudgetMs ?? 25_000, 60_000));
  const deadlineMs = Date.now() + totalBudgetMs;
  const uniqueUrls = Array.from(
    new Set(
      (options.urls || [])
        .filter((u): u is string => typeof u === "string" && u.trim().length > 0)
        .map((u) => u.trim())
    )
  ).slice(0, maxImages);

  const entityId = sanitizeEntityId(
    options.propertyId,
    options.sourceUrl || uniqueUrls[0] || "crawl"
  );
  const uploadedByUserId = options.uploadedByUserId || "system:media-mirror";

  const results = new Array<string>(uniqueUrls.length);
  const urlMap: Record<string, string> = {};
  const reverseExternalUrlMap: Record<string, string> = {};
  let mirroredCount = 0;
  let reusedStorageCount = 0;
  let fallbackCount = 0;

  if (uniqueUrls.length === 0) {
    return {
      images: [],
      urlMap,
      reverseExternalUrlMap,
      mirroredCount,
      reusedStorageCount,
      fallbackCount,
    };
  }

  let cursor = 0;
  const worker = async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= uniqueUrls.length) break;
      const origUrl = uniqueUrls[idx];

      if (isAlreadyStorageMediaUrl(origUrl)) {
        results[idx] = origUrl;
        urlMap[origUrl] = origUrl;
        reusedStorageCount++;
        continue;
      }

      const externalUrl = unwrapExternalHttpUrl(origUrl);
      if (!externalUrl) {
        const fallback = toSafeProxyFallback(origUrl);
        results[idx] = fallback;
        urlMap[origUrl] = fallback;
        fallbackCount++;
        continue;
      }

      const remainingBudgetMs = deadlineMs - Date.now();
      if (remainingBudgetMs <= 1200) {
        const fallback = toSafeProxyFallback(origUrl);
        results[idx] = fallback;
        urlMap[origUrl] = fallback;
        urlMap[externalUrl] = fallback;
        reverseExternalUrlMap[fallback] = externalUrl;
        fallbackCount++;
        continue;
      }

      try {
        await validateSafeExternalUrl(externalUrl);
        const validationErr = getCleanImageValidationError(externalUrl);
        if (validationErr) {
          throw new Error(validationErr);
        }

        const perPhotoTimeoutMs = Math.max(1500, Math.min(timeoutMs, remainingBudgetMs - 500));
        const fetched = await fetchAndCleanExternalImage(externalUrl, {
          skipClean: false,
          aggressive: isAggressiveWatermarkSource(externalUrl),
          enhance: false,
          maxAttempts: perPhotoTimeoutMs >= 4500 ? 2 : 1,
          timeoutMs: perPhotoTimeoutMs,
          tenantId: options.tenantId,
        });

        const detected = detectImageMagicBytes(fetched.data);
        if (!detected || detected.mime.includes("svg")) {
          throw new Error("Unsupported or non-image payload");
        }

        const stored = await MediaPipelineService.storePropertyPhotoWithVariants({
          tenantId: options.tenantId,
          propertyId: entityId,
          buffer: fetched.data,
          mimeType: detected.mime,
          ext: detected.ext,
          originalFileName: `scraped_${idx + 1}.${detected.ext}`,
          uploadedByUserId,
        });

        results[idx] = stored.url;
        urlMap[origUrl] = stored.url;
        urlMap[externalUrl] = stored.url;
        urlMap[toSafeProxyFallback(externalUrl)] = stored.url;
        reverseExternalUrlMap[stored.url] = externalUrl;
        mirroredCount++;
      } catch (err: any) {
        logger.warn(`Media mirror fallback for scraped photo #${idx + 1}: ${err?.message || err}`, {
          module: "media",
        });
        const fallback = toSafeProxyFallback(origUrl);
        results[idx] = fallback;
        urlMap[origUrl] = fallback;
        urlMap[externalUrl] = fallback;
        fallbackCount++;
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, uniqueUrls.length) }, () => worker())
  );

  return {
    images: results,
    urlMap,
    reverseExternalUrlMap,
    mirroredCount,
    reusedStorageCount,
    fallbackCount,
  };
}

/**
 * Remaps categorized `crmData.imagini` entries (`living`, `camera`, `bucatarie`,
 * `baie`, `alteSpatii`) using a `urlMap` produced by `mirrorExternalImagesToStorage`.
 */
export function remapCrmDataImages(
  crmData: Record<string, any> | null | undefined,
  urlMap: Record<string, string>
): void {
  if (!crmData || !crmData.imagini || typeof crmData.imagini !== "object") return;
  const categories = ["living", "camera", "bucatarie", "baie", "alteSpatii"] as const;
  for (const cat of categories) {
    const items = crmData.imagini[cat];
    if (!Array.isArray(items)) continue;
    crmData.imagini[cat] = items.map((item: any) => {
      if (typeof item === "string") {
        return urlMap[item] || toSafeProxyFallback(item);
      }
      if (item && typeof item === "object" && typeof item.original === "string") {
        const mapped = urlMap[item.original] || toSafeProxyFallback(item.original);
        return { ...item, original: mapped };
      }
      return item;
    });
  }
}
