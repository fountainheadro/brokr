import { spawn } from "child_process";
import { loadSharp } from "../utils/utl_lazy-native";
import {
  DEFAULT_MAX_EXTERNAL_BYTES,
  safeFetchExternal,
  validateSafeExternalUrl,
} from "../security/sec_url-validator";
import { detectImageMagicBytes } from "../security/sec_image-validator";
import { detectLogoBoxes, inpaintLogoBox } from "../security/sec_logo-inpainter";
import {
  enhanceRealEstatePhoto,
  serializeCompactGradeParam,
  type PhotoGradeRecipe,
} from "../media/svc_real-estate-enhancer";
import { clearThumbnailCacheByPrefix } from "../utils/img_thumbnail";
import { HeavyWorkloadOrchestrator } from "./svc_heavy-workload-orchestrator";

export const MAX_IMAGE_DIMENSION_PX = 1600;

export interface CleanedImageCacheEntry {
  mimeType: string;
  data: Buffer;
  inpaintedBoxes?: number;
}

/**
 * Ensures no stored or proxied property photo exceeds `maxPx` (1600px) on its longest edge
 * while preserving aspect ratio and never upscaling smaller images.
 */
export async function enforceMaxImageDimension(
  buffer: Buffer,
  mimeType: string,
  maxPx = MAX_IMAGE_DIMENSION_PX
): Promise<{ buffer: Buffer; mimeType: string }> {
  if (!mimeType.startsWith("image/") || mimeType.includes("svg") || mimeType.includes("gif")) {
    return { buffer, mimeType };
  }
  try {
    const sharp = await loadSharp();
    const meta = await sharp(buffer, { failOn: "none" }).metadata();
    const width = meta.width || 0;
    const height = meta.height || 0;
    if (width <= maxPx && height <= maxPx) {
      return { buffer, mimeType };
    }
    const pipeline = sharp(buffer, { failOn: "none" })
      .rotate()
      .resize({
        width: maxPx,
        height: maxPx,
        fit: "inside",
        withoutEnlargement: true,
      });

    if (mimeType === "image/png" || meta.format === "png") {
      const out = await pipeline.png({ compressionLevel: 8 }).toBuffer();
      return { buffer: out, mimeType: "image/png" };
    }
    if (mimeType === "image/webp" || meta.format === "webp") {
      const out = await pipeline.webp({ quality: 85 }).toBuffer();
      return { buffer: out, mimeType: "image/webp" };
    }
    const out = await pipeline.jpeg({ quality: 86, mozjpeg: true }).toBuffer();
    return { buffer: out, mimeType: "image/jpeg" };
  } catch {
    return { buffer, mimeType };
  }
}

let _lazyJimpPromise: Promise<any> | null = null;
async function getJimpFallback(): Promise<any> {
  if (!_lazyJimpPromise) {
    _lazyJimpPromise = Promise.all([
      import("jimp"),
      import("@jimp/core"),
      import("@jimp/wasm-webp"),
    ]).then(([jimpMod, coreMod, webpMod]) =>
      coreMod.createJimp({
        formats: [...jimpMod.defaultFormats, webpMod.default],
        plugins: jimpMod.defaultPlugins,
      })
    );
  }
  return _lazyJimpPromise;
}

const imageCleanCache = new Map<string, CleanedImageCacheEntry>();
const pendingImageCleans = new Map<string, Promise<CleanedImageCacheEntry | null>>();

export function isAggressiveWatermarkSource(urlStr: string): boolean {
  const lower = String(urlStr || "").toLowerCase();
  return (
    lower.includes("storia.ro") ||
    lower.includes("olxcdn.com") ||
    lower.includes("akamaized.net") ||
    lower.includes("roamcdn.net") ||
    lower.includes("imobiliare.ro") ||
    lower.includes("publi24") ||
    lower.includes("pstatic") ||
    lower.includes("pcdnh")
  );
}

export function getImageCacheKey(
  cleanUrl: string,
  aggressive: boolean,
  enhance = false,
  gradeParam = ""
): string {
  return `${cleanUrl}${aggressive ? "::aggressive" : ""}${enhance ? "::enhance" : ""}${gradeParam ? `::g=${gradeParam}` : ""}`;
}

export function evictImageCachesForUrl(cleanUrl: string): void {
  const prefix = `${cleanUrl}::`;
  imageCleanCache.delete(cleanUrl);
  for (const key of Array.from(imageCleanCache.keys())) {
    if (key.startsWith(prefix)) imageCleanCache.delete(key);
  }
  pendingImageCleans.delete(cleanUrl);
  for (const key of Array.from(pendingImageCleans.keys())) {
    if (key.startsWith(prefix)) pendingImageCleans.delete(key);
  }
  clearThumbnailCacheByPrefix(`proxy::${cleanUrl}`);
}

export function getCachedCleanedImage(cacheKey: string): CleanedImageCacheEntry | undefined {
  return imageCleanCache.get(cacheKey);
}

export function addToImageCache(cacheKey: string, entry: CleanedImageCacheEntry) {
  if (imageCleanCache.size > 600) {
    const keys = Array.from(imageCleanCache.keys());
    for (let idx = 0; idx < 120; idx++) {
      imageCleanCache.delete(keys[idx]);
    }
  }
  imageCleanCache.set(cacheKey, entry);
}

export async function execConvert(args: string[], inputBuffer: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const proc = spawn("convert", args, { stdio: ["pipe", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let totalBytes = 0;
    const maxOutBytes = 30 * 1024 * 1024;
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        proc.kill("SIGKILL");
      } catch {}
      reject(new Error("ImageMagick convert timeout"));
    }, 15000);

    proc.stdout.on("data", (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > maxOutBytes) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          proc.kill("SIGKILL");
        } catch {}
        reject(new Error("ImageMagick output exceeded limit"));
        return;
      }
      chunks.push(chunk);
    });
    proc.stderr.on("data", (chunk: Buffer) => errChunks.push(chunk));
    proc.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    proc.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0 && chunks.length > 0) {
        resolve(Buffer.concat(chunks));
      } else {
        reject(
          new Error(
            `convert exited with code ${code}: ${Buffer.concat(errChunks).toString("utf8").slice(0, 200)}`
          )
        );
      }
    });
    proc.stdin.on("error", () => {});
    proc.stdin.end(inputBuffer);
  });
}

async function runWatermarkRemovalPipeline(
  buffer: Buffer,
  mimeType: string,
  imageUrl: string,
  options: { aggressive?: boolean } = {}
): Promise<{ buffer: Buffer; mimeType: string; inpaintedBoxes: number }> {
  if (!mimeType.startsWith("image/") || mimeType.includes("svg")) {
    return { buffer, mimeType, inpaintedBoxes: 0 };
  }

  const aggressive = Boolean(options.aggressive);
  const inpaintPad = aggressive ? 5 : 3;

  try {
    const isWebP =
      mimeType.includes("webp") ||
      (buffer.length > 12 &&
        buffer[0] === 0x52 &&
        buffer[1] === 0x49 &&
        buffer[2] === 0x46 &&
        buffer[3] === 0x46 &&
        buffer.toString("ascii", 8, 12) === "WEBP");
    const isAvif = mimeType.includes("avif");

    try {
      const sharp = await loadSharp();
      const { data: rawRgba, info } = await sharp(buffer, {
        failOn: "none",
        limitInputPixels: 40_000_000,
      })
        .rotate()
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const width = info.width;
      const height = info.height;
      if (width < 200 || height < 200) {
        return { buffer, mimeType, inpaintedBoxes: 0 };
      }

      const sharpImage = {
        width,
        height,
        bitmap: {
          width,
          height,
          data: rawRgba,
        },
      };

      const logoBoxes = detectLogoBoxes(sharpImage, { aggressive });
      if (logoBoxes.length === 0) {
        return { buffer, mimeType, inpaintedBoxes: 0 };
      }

      let totalInpainted = 0;
      for (const box of logoBoxes) {
        console.log(
          `[Logo Inpainter] Inpainting detected logo area (${imageUrl}${aggressive ? ", aggressive" : ""}): x=${box.startX}, y=${box.startY}, w=${box.w}, h=${box.h}`
        );
        inpaintLogoBox(sharpImage, box, { pad: inpaintPad });
        totalInpainted++;
      }

      const residualBoxes = detectLogoBoxes(sharpImage, { aggressive });
      if (residualBoxes.length > 0) {
        for (const box of residualBoxes) {
          console.log(
            `[Logo Inpainter] Second-pass inpainting residual area (${imageUrl}): x=${box.startX}, y=${box.startY}, w=${box.w}, h=${box.h}`
          );
          inpaintLogoBox(sharpImage, box, { pad: inpaintPad });
          totalInpainted++;
        }
      }

      const reencode = sharp(sharpImage.bitmap.data, {
        raw: { width, height, channels: 4 },
      });
      if (isWebP) {
        const cleanedWebp = await reencode.webp({ quality: 90, effort: 3 }).toBuffer();
        return { buffer: cleanedWebp, mimeType: "image/webp", inpaintedBoxes: totalInpainted };
      }
      if (mimeType.includes("jpeg") || mimeType.includes("jpg")) {
        const cleanedJpeg = await reencode
          .flatten({ background: { r: 255, g: 255, b: 255 } })
          .jpeg({ quality: 90, mozjpeg: true })
          .toBuffer();
        return { buffer: cleanedJpeg, mimeType: "image/jpeg", inpaintedBoxes: totalInpainted };
      }
      const cleanedPng = await reencode.png({ compressionLevel: 6 }).toBuffer();
      return { buffer: cleanedPng, mimeType: "image/png", inpaintedBoxes: totalInpainted };
    } catch (sharpErr: any) {
      console.warn("[Watermark Remover] sharp decode failed, falling back to Jimp:", sharpErr?.message);
    }

    let workBuffer = buffer;
    if (isWebP || isAvif) {
      try {
        workBuffer = await execConvert(["-", "png:-"], buffer);
      } catch (convErr: any) {
        console.warn("[Watermark Remover] convert image->png error:", convErr?.message);
      }
    }

    let image: any;
    const jimp = await getJimpFallback();
    try {
      image = await jimp.read(workBuffer);
    } catch {
      try {
        const fallbackPng = await execConvert(["-", "png:-"], buffer);
        image = await jimp.read(fallbackPng);
      } catch (imErr: any) {
        console.warn("[Watermark Remover] Fallback conversion failed:", imErr?.message);
        return { buffer, mimeType, inpaintedBoxes: 0 };
      }
    }

    const { width, height } = image;
    if (width < 200 || height < 200) {
      return { buffer, mimeType, inpaintedBoxes: 0 };
    }

    const logoBoxes = detectLogoBoxes(image, { aggressive });
    if (logoBoxes.length === 0) {
      return { buffer, mimeType, inpaintedBoxes: 0 };
    }

    let totalInpainted = 0;
    for (const box of logoBoxes) {
      console.log(
        `[Logo Inpainter] Inpainting detected logo area (${imageUrl}${aggressive ? ", aggressive" : ""}): x=${box.startX}, y=${box.startY}, w=${box.w}, h=${box.h}`
      );
      inpaintLogoBox(image, box, { pad: inpaintPad });
      totalInpainted++;
    }

    const residualBoxes = detectLogoBoxes(image, { aggressive });
    if (residualBoxes.length > 0) {
      for (const box of residualBoxes) {
        console.log(
          `[Logo Inpainter] Second-pass inpainting residual area (${imageUrl}): x=${box.startX}, y=${box.startY}, w=${box.w}, h=${box.h}`
        );
        inpaintLogoBox(image, box, { pad: inpaintPad });
        totalInpainted++;
      }
    }

    const cleanedPngBuffer = await image.getBuffer("image/png" as any);
    if (isWebP) {
      try {
        const cleanedWebp = await execConvert(
          ["png:-", "-quality", "92", "webp:-"],
          cleanedPngBuffer
        );
        return { buffer: cleanedWebp, mimeType: "image/webp", inpaintedBoxes: totalInpainted };
      } catch {
        return { buffer: cleanedPngBuffer, mimeType: "image/png", inpaintedBoxes: totalInpainted };
      }
    }

    if (mimeType.includes("jpeg") || mimeType.includes("jpg")) {
      const cleanedJpeg = await image.getBuffer("image/jpeg" as any);
      return { buffer: cleanedJpeg, mimeType: "image/jpeg", inpaintedBoxes: totalInpainted };
    }
    return { buffer: cleanedPngBuffer, mimeType: "image/png", inpaintedBoxes: totalInpainted };
  } catch (err: any) {
    console.warn(`[Watermark Remover] Fallback serving original:`, err?.message);
    return { buffer, mimeType, inpaintedBoxes: 0 };
  }
}

export async function cleanImageWatermarksDetailed(
  buffer: Buffer,
  mimeType: string,
  imageUrl: string,
  options: { aggressive?: boolean; tenantId?: string; meterQuota?: boolean } = {}
): Promise<{ buffer: Buffer; mimeType: string; inpaintedBoxes: number }> {
  return HeavyWorkloadOrchestrator.runJob(
    {
      pool: "media",
      tenantId: options.tenantId || "platform",
      operation: "image_watermark_clean",
      meterQuota: options.meterQuota ?? Boolean(options.tenantId && options.tenantId !== "platform"),
    },
    async () => {
      const cleaned = await runWatermarkRemovalPipeline(buffer, mimeType, imageUrl, options);
      const resized = await enforceMaxImageDimension(
        cleaned.buffer,
        cleaned.mimeType,
        MAX_IMAGE_DIMENSION_PX
      );
      return {
        buffer: resized.buffer,
        mimeType: resized.mimeType,
        inpaintedBoxes: cleaned.inpaintedBoxes,
      };
    }
  );
}

export async function cleanImageWatermarks(
  buffer: Buffer,
  mimeType: string,
  imageUrl: string,
  options: { aggressive?: boolean; tenantId?: string; meterQuota?: boolean } = {}
): Promise<Buffer> {
  const result = await cleanImageWatermarksDetailed(buffer, mimeType, imageUrl, options);
  return result.buffer;
}

function normalizeCleanImageUrl(rawUrl: string): string {
  let cleanUrl = rawUrl.trim();
  if (cleanUrl.startsWith("//")) {
    cleanUrl = "https:" + cleanUrl;
  }
  if (cleanUrl.startsWith("https://") && cleanUrl.includes(":443/")) {
    cleanUrl = cleanUrl.replace(":443/", "/");
  }
  return cleanUrl;
}

const IMAGE_PROXY_SOCIAL_BLOCKED = [
  "facebook.com",
  "linkedin.com",
  "twitter.com",
  "instagram.com",
  "youtube.com",
];
const IMAGE_PROXY_ASSET_BLOCKLIST = [
  "splash",
  "manifest",
  "android-icon",
  "apple-icon",
  "apple-touch-icon",
  "favicon",
  "site-logo",
  "loading",
  "loader",
  "default-image",
  "placeholder",
];

function getCleanImageValidationError(cleanUrl: string): string | null {
  const lowerUrl = cleanUrl.toLowerCase();
  if (IMAGE_PROXY_SOCIAL_BLOCKED.some((s) => lowerUrl.includes(s))) {
    return "Social media links are not images";
  }
  if (IMAGE_PROXY_ASSET_BLOCKLIST.some((b) => lowerUrl.includes(b))) {
    return "Skipped application assets / placeholders";
  }
  return null;
}

export async function fetchAndCleanExternalImage(
  rawUrl: string,
  options: {
    skipClean?: boolean;
    aggressive?: boolean;
    enhance?: boolean;
    gradeRecipe?: PhotoGradeRecipe | null;
    gradeParam?: string;
    forceRefresh?: boolean;
    maxAttempts?: number;
    timeoutMs?: number;
    tenantId?: string;
    meterQuota?: boolean;
  } = {}
): Promise<CleanedImageCacheEntry> {
  const cleanUrl = normalizeCleanImageUrl(rawUrl);
  const skipClean = Boolean(options.skipClean);
  const effectiveAggressive = Boolean(options.aggressive || isAggressiveWatermarkSource(cleanUrl));
  const gradeRecipe = options.gradeRecipe || null;
  const enhance = Boolean(options.enhance || gradeRecipe);
  const gradeParam =
    options.gradeParam || (gradeRecipe ? serializeCompactGradeParam(gradeRecipe) : "");
  const forceRefresh = Boolean(options.forceRefresh);
  const cacheKey = getImageCacheKey(cleanUrl, effectiveAggressive, enhance, gradeParam);

  if (forceRefresh) {
    evictImageCachesForUrl(cleanUrl);
  }

  if (!skipClean && !forceRefresh && imageCleanCache.has(cacheKey)) {
    return imageCleanCache.get(cacheKey)!;
  }

  if (!skipClean && !forceRefresh && pendingImageCleans.has(cacheKey)) {
    const shared = await pendingImageCleans.get(cacheKey)!;
    if (shared) return shared;
  }

  const runWork = async (): Promise<CleanedImageCacheEntry> => {
    await validateSafeExternalUrl(cleanUrl);
    const blockedReason = getCleanImageValidationError(cleanUrl);
    if (blockedReason) {
      const err: any = new Error(blockedReason);
      err.isPermanentClientError = true;
      throw err;
    }

    const userAgents = [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
    ];
    let referer = "https://www.google.com/";
    try {
      const urlObj = new URL(cleanUrl);
      referer = `${urlObj.protocol}//${urlObj.hostname}/`;
    } catch {}

    const maxAttempts = options.maxAttempts ?? 3;
    const timeoutMs = options.timeoutMs ?? 8000;
    let lastError: any = null;

    for (let i = 0; i < maxAttempts; i++) {
      try {
        const response = await safeFetchExternal(cleanUrl, {
          responseType: "arraybuffer",
          maxContentLength: DEFAULT_MAX_EXTERNAL_BYTES,
          headers: {
            "User-Agent": userAgents[i % userAgents.length],
            Accept: "image/webp,image/apng,image/jpeg,image/png,image/*,*/*;q=0.8",
            Referer: referer,
            "Accept-Language": "ro-RO,ro;q=0.9,en-US;q=0.8,en;q=0.7",
            "Cache-Control": "no-cache",
            Pragma: "no-cache",
            "Sec-Ch-Ua": '"Chromium";v="134", "Not:A-Brand";v="24", "Google Chrome";v="134"',
            "Sec-Ch-Ua-Mobile": "?0",
            "Sec-Ch-Ua-Platform": '"Windows"',
            "Sec-Fetch-Dest": "image",
            "Sec-Fetch-Mode": "no-cors",
            "Sec-Fetch-Site": "cross-site",
          },
          timeout: timeoutMs,
        });

        if (
          response.status === 403 ||
          response.status === 429 ||
          response.status === 502 ||
          response.status === 503 ||
          response.status === 504
        ) {
          lastError = new Error(`Site returned ${response.status}`);
          if (i < maxAttempts - 1) {
            await new Promise((r) => setTimeout(r, 500));
            continue;
          }
          break;
        }

        if (response.status >= 400) {
          const err: any = new Error(`Upstream HTTP Error ${response.status}`);
          err.isPermanentClientError = true;
          throw err;
        }

        const rawContentType = response.headers["content-type"];
        const contentType = Array.isArray(rawContentType)
          ? rawContentType[0]
          : typeof rawContentType === "string"
            ? rawContentType
            : "image/jpeg";

        if (!contentType.startsWith("image/") && !contentType.includes("octet-stream")) {
          const err: any = new Error(`URL returned ${contentType}, which is not an image type.`);
          err.isPermanentClientError = true;
          throw err;
        }
        if (contentType.includes("svg")) {
          const err: any = new Error("SVG images are not supported");
          err.isPermanentClientError = true;
          throw err;
        }

        const rawBuffer = Buffer.isBuffer(response.data)
          ? response.data
          : Buffer.from(response.data);
        if (rawBuffer.length === 0 || rawBuffer.length > DEFAULT_MAX_EXTERNAL_BYTES) {
          const err: any = new Error("Invalid or oversized image payload (max 15MB)");
          err.isPermanentClientError = true;
          throw err;
        }

        const magic = detectImageMagicBytes(rawBuffer);
        if (!magic) {
          const err: any = new Error("Invalid image binary signature (magic bytes check failed)");
          err.isPermanentClientError = true;
          throw err;
        }

        let finalData = rawBuffer;
        let finalContentType = magic.mime;
        let inpaintedBoxes = 0;

        if (!skipClean || enhance) {
          const processed = await HeavyWorkloadOrchestrator.runJob(
            {
              pool: "media",
              tenantId: options.tenantId || "platform",
              operation: enhance ? "image_clean_and_enhance" : "image_clean_external",
              meterQuota:
                options.meterQuota ?? Boolean(options.tenantId && options.tenantId !== "platform"),
            },
            async () => {
              let data = rawBuffer;
              let mime = magic.mime;
              let boxes = 0;
              if (!skipClean) {
                const cleaned = await runWatermarkRemovalPipeline(data, mime, cleanUrl, {
                  aggressive: effectiveAggressive,
                });
                data = cleaned.buffer;
                mime = detectImageMagicBytes(data)?.mime || cleaned.mimeType || mime;
                boxes = cleaned.inpaintedBoxes;
              }
              if (enhance) {
                const enhanced = await enhanceRealEstatePhoto(data, mime, gradeRecipe);
                data = enhanced.buffer;
                mime = detectImageMagicBytes(data)?.mime || enhanced.mimeType || mime;
              }
              const capped = await enforceMaxImageDimension(data, mime, MAX_IMAGE_DIMENSION_PX);
              return { data: capped.buffer, mime: capped.mimeType, boxes };
            }
          );
          finalData = processed.data;
          finalContentType = processed.mime;
          inpaintedBoxes = processed.boxes;
        } else {
          const capped = await enforceMaxImageDimension(
            finalData,
            finalContentType,
            MAX_IMAGE_DIMENSION_PX
          );
          finalData = capped.buffer;
          finalContentType = capped.mimeType;
        }

        if (!skipClean || enhance) {
          const entry: CleanedImageCacheEntry = {
            mimeType: finalContentType,
            data: finalData,
            inpaintedBoxes,
          };
          addToImageCache(cacheKey, entry);
          if (effectiveAggressive && !enhance) {
            addToImageCache(cleanUrl, entry);
          }
        }

        return { mimeType: finalContentType, data: finalData, inpaintedBoxes };
      } catch (error: any) {
        if (error?.isPermanentClientError) throw error;
        if (
          error?.code === "AGENCY_CIRCUIT_OPEN" ||
          error?.code === "QUOTA_EXCEEDED" ||
          error?.code === "WORKLOAD_QUEUE_TIMEOUT"
        ) {
          throw error;
        }
        const msg = String(error?.message || "");
        if (msg.includes("blocat") || msg.includes("SSRF") || msg.includes("maxContentLength")) {
          error.isPermanentClientError = true;
          throw error;
        }
        lastError = error;
      }
    }

    throw lastError || new Error("Failed to fetch image after retries");
  };

  if (skipClean || forceRefresh) {
    return runWork();
  }

  const sharedPromise = runWork()
    .catch((err) => {
      pendingImageCleans.delete(cacheKey);
      throw err;
    })
    .then((entry) => {
      pendingImageCleans.delete(cacheKey);
      return entry;
    });
  pendingImageCleans.set(cacheKey, sharedPromise);
  return sharedPromise;
}

export async function preCleanCrawlImages(
  urls: string[],
  options: { aggressive?: boolean; syncBudgetMs?: number; tenantId?: string } = {}
): Promise<string[]> {
  if (!urls || urls.length === 0) return [];
  const concurrency = 4;
  const syncBudgetMs = options.syncBudgetMs ?? 35000;
  const deadline = Date.now() + syncBudgetMs;
  const keepFlags = new Array<boolean>(urls.length).fill(true);
  const processedFlags = new Array<boolean>(urls.length).fill(false);
  let cursor = 0;

  const worker = async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= urls.length) break;
      if (Date.now() > deadline) break;

      const u = urls[idx];
      if (!u || !u.startsWith("http")) {
        processedFlags[idx] = true;
        continue;
      }
      processedFlags[idx] = true;
      try {
        await fetchAndCleanExternalImage(u, {
          skipClean: false,
          aggressive: options.aggressive,
          maxAttempts: 2,
          timeoutMs: 9000,
          tenantId: options.tenantId,
          meterQuota: false, // Counted at crawl level rather than per individual gallery image
        });
      } catch (err: any) {
        if (err?.isPermanentClientError) {
          keepFlags[idx] = false;
          console.warn(`[Crawl PreClean] Dropped invalid image ${u}: ${err?.message}`);
        } else {
          console.warn(`[Crawl PreClean] Transient check failure for ${u}: ${err?.message}`);
        }
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, () => worker()));

  const remainingUrls = urls.filter(
    (u, idx) => !processedFlags[idx] && keepFlags[idx] && u && u.startsWith("http")
  );
  if (remainingUrls.length > 0) {
    console.log(
      `[Crawl PreClean] Scheduling background watermark processing for ${remainingUrls.length} remaining image(s).`
    );
    void (async () => {
      let bgCursor = 0;
      const bgWorker = async () => {
        while (true) {
          const i = bgCursor++;
          if (i >= remainingUrls.length) break;
          const u = remainingUrls[i];
          try {
            await fetchAndCleanExternalImage(u, {
              skipClean: false,
              aggressive: options.aggressive,
              maxAttempts: 2,
              timeoutMs: 10000,
              tenantId: options.tenantId,
              meterQuota: false,
            });
          } catch {}
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(3, remainingUrls.length) }, () => bgWorker())
      );
    })();
  }

  return urls.filter((_, idx) => keepFlags[idx]);
}
