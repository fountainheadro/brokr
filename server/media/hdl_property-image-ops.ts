import fs from "fs";
import path from "path";
import type { Request, Response } from "express";
import {
  DEFAULT_MAX_EXTERNAL_BYTES,
  validateSafeExternalUrl,
} from "../security/sec_url-validator";
import { detectImageMagicBytes } from "../security/sec_image-validator";
import {
  addToImageCache,
  cleanImageWatermarksDetailed,
  evictImageCachesForUrl,
  fetchAndCleanExternalImage,
  getImageCacheKey,
  isAggressiveWatermarkSource,
} from "../workers/svc_image-worker";
import { clearThumbnailCacheByPrefix } from "../utils/img_thumbnail";
import { MediaPipelineService } from "./svc_media-pipeline";
import {
  analyzePropertyPhotoSetWithGemini,
  applyPhotoGradeRecipe,
  GeminiPhotoEnhanceError,
  parseCompactGradeParam,
  serializeCompactGradeParam,
  type PhotoGradeRecipe,
} from "./svc_real-estate-enhancer";
import { invalidateEntityPublicShareCaches } from "../cache/svc_share-cache-invalidator";
import { CloudStorageService } from "../../src/core/storage/svc_cloud-storage";
import { logger } from "../../src/core/logger/logger";
import {
  getCleanImageValidationError,
  normalizeCleanImageUrl,
} from "./utl_image-url";

/**
 * POST /api/properties/regenerate-images
 * Regenerates property photos with aggressive watermark detection + inpainting and fresh cache-busted URLs.
 */
export function createRegenerateImagesHandler(uploadsDir: string) {
  return async (req: Request, res: Response) => {
    try {
      const rawImages = Array.isArray(req.body?.images) ? req.body.images : [];
      const rawCover = typeof req.body?.coverImage === "string" ? req.body.coverImage.trim() : "";

      const sanitizedInput = rawImages
        .filter((u: unknown): u is string => typeof u === "string" && u.trim().length > 0)
        .map((u: string) => u.trim())
        .slice(0, 100);

      if (sanitizedInput.length === 0) {
        return res.status(400).json({
          success: false,
          error: "Este necesară cel puțin o imagine pentru regenerare.",
        });
      }

      const regenVersion = String(Date.now());
      const urlMap: Record<string, string> = {};
      const results = new Array<string>(sanitizedInput.length);
      let processedCount = 0;
      let inpaintedCount = 0;
      let failedCount = 0;
      let ssrfBlockedCount = 0;

      const verifiedTenantId = req.tenantContext!.tenantId;
      const propertyId =
        typeof req.body?.propertyId === "string" && req.body.propertyId.trim()
          ? req.body.propertyId.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80)
          : "unassigned";
      const uploadedByUserId =
        req.authUser?.uid || req.tenantContext?.userId || "authenticated_user";

      const persistRegeneratedBuffer = async (
        buf: Buffer,
        mime: string,
        fallbackExt: string,
        nameTag: string
      ): Promise<string | null> => {
        try {
          const finalMagic = detectImageMagicBytes(buf);
          const finalMime = finalMagic?.mime || mime;
          const finalExt = finalMagic?.ext || fallbackExt || "jpg";
          const stored = await MediaPipelineService.storePropertyPhotoWithVariants({
            tenantId: verifiedTenantId,
            propertyId,
            buffer: buf,
            mimeType: finalMime,
            ext: finalExt,
            originalFileName: `prop_regen_${propertyId}_${regenVersion}_${nameTag}.${finalExt}`,
            uploadedByUserId,
          });
          return stored.url;
        } catch {
          return null;
        }
      };

      const unwrapExternalUrl = (inputUrl: string): string | null => {
        const trimmed = inputUrl.trim();
        if (trimmed.startsWith("/api/proxy-image") || trimmed.includes("/api/proxy-image?")) {
          try {
            const parsed = new URL(trimmed, "http://localhost");
            const inner = parsed.searchParams.get("url");
            if (inner) return normalizeCleanImageUrl(inner);
          } catch {}
        }
        if (
          trimmed.startsWith("http://") ||
          trimmed.startsWith("https://") ||
          trimmed.startsWith("//")
        ) {
          return normalizeCleanImageUrl(trimmed);
        }
        return null;
      };

      const processSingleImage = async (origUrl: string, idx: number): Promise<string> => {
        // 1. Inline base64 data:image/... URLs -> persist cleaned photo into Cloud Storage
        if (origUrl.startsWith("data:image/")) {
          const match = origUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/);
          if (!match) {
            failedCount++;
            return origUrl;
          }
          const declaredMime = match[1].toLowerCase();
          if (declaredMime.includes("svg")) {
            failedCount++;
            return origUrl;
          }
          const rawBuf = Buffer.from(match[2], "base64");
          if (rawBuf.length === 0 || rawBuf.length > DEFAULT_MAX_EXTERNAL_BYTES) {
            failedCount++;
            return origUrl;
          }
          const magic = detectImageMagicBytes(rawBuf);
          if (!magic) {
            failedCount++;
            return origUrl;
          }
          const cleaned = await cleanImageWatermarksDetailed(
            rawBuf,
            magic.mime,
            "inline-data-url",
            {
              aggressive: true,
              tenantId: verifiedTenantId,
            }
          );
          processedCount++;
          if (cleaned.inpaintedBoxes > 0) {
            inpaintedCount++;
          }
          const storedUrl = await persistRegeneratedBuffer(
            cleaned.buffer,
            cleaned.mimeType || magic.mime,
            magic.ext,
            `data_${idx}`
          );
          if (storedUrl) return storedUrl;
          if (cleaned.inpaintedBoxes > 0) {
            const outMime =
              detectImageMagicBytes(cleaned.buffer)?.mime || cleaned.mimeType || magic.mime;
            return `data:${outMime};base64,${cleaned.buffer.toString("base64")}`;
          }
          return origUrl;
        }

        // 2. Local uploaded files under /uploads/<file> (strict path confinement)
        const uploadsMatch = origUrl.match(/^\/uploads\/([^?#]+)/);
        if (uploadsMatch) {
          try {
            const relName = decodeURIComponent(uploadsMatch[1]);
            const resolved = path.resolve(uploadsDir, relName);
            if (
              !resolved.startsWith(uploadsDir + path.sep) ||
              !fs.existsSync(resolved) ||
              !fs.statSync(resolved).isFile()
            ) {
              failedCount++;
              return origUrl;
            }
            const fileBuf = fs.readFileSync(resolved);
            if (fileBuf.length === 0 || fileBuf.length > DEFAULT_MAX_EXTERNAL_BYTES) {
              failedCount++;
              return origUrl;
            }
            const magic = detectImageMagicBytes(fileBuf);
            if (!magic) {
              failedCount++;
              return origUrl;
            }
            const cleaned = await cleanImageWatermarksDetailed(
              fileBuf,
              magic.mime,
              `/uploads/${relName}`,
              {
                aggressive: true,
                tenantId: req.tenantContext!.tenantId,
              }
            );
            processedCount++;
            if (cleaned.inpaintedBoxes > 0) {
              inpaintedCount++;
            }
            const storedUrl = await persistRegeneratedBuffer(
              cleaned.buffer,
              cleaned.mimeType || magic.mime,
              magic.ext,
              `upload_${idx}`
            );
            if (storedUrl) return storedUrl;
            if (cleaned.inpaintedBoxes > 0) {
              fs.writeFileSync(resolved, cleaned.buffer);
            }
            clearThumbnailCacheByPrefix(`upload::${resolved}`);
            return `/uploads/${encodeURIComponent(relName)}?regen=${regenVersion}`;
          } catch {
            failedCount++;
            return origUrl;
          }
        }

        // 3. External URLs (direct or wrapped in /api/proxy-image?url=...)
        const externalUrl = unwrapExternalUrl(origUrl);
        if (externalUrl) {
          try {
            await validateSafeExternalUrl(externalUrl);
          } catch {
            ssrfBlockedCount++;
            failedCount++;
            return origUrl;
          }
          const blockedReason = getCleanImageValidationError(externalUrl);
          if (blockedReason) {
            failedCount++;
            return origUrl;
          }

          try {
            let preserveEnhance = false;
            let preserveGradeRecipe: PhotoGradeRecipe | null = null;
            let preserveGradeParam = "";
            try {
              const parsedOrig = new URL(origUrl, "http://localhost");
              preserveEnhance =
                parsedOrig.searchParams.get("enhance") === "1" ||
                parsedOrig.searchParams.get("enhance") === "true";
              const parsedGrade = parseCompactGradeParam(parsedOrig.searchParams.get("grade"));
              if (parsedGrade) {
                preserveGradeRecipe = parsedGrade;
                preserveGradeParam = serializeCompactGradeParam(parsedGrade);
                preserveEnhance = true;
              }
            } catch {}

            evictImageCachesForUrl(externalUrl);
            const cleanedEntry = await fetchAndCleanExternalImage(externalUrl, {
              skipClean: false,
              aggressive: true,
              enhance: preserveEnhance,
              gradeRecipe: preserveGradeRecipe,
              gradeParam: preserveGradeParam,
              forceRefresh: true,
              maxAttempts: 3,
              timeoutMs: 12000,
              tenantId: verifiedTenantId,
            });
            processedCount++;
            if ((cleanedEntry.inpaintedBoxes || 0) > 0) {
              inpaintedCount++;
            }
            const storedUrl = await persistRegeneratedBuffer(
              cleanedEntry.data,
              cleanedEntry.mimeType,
              "jpg",
              `ext_${idx}`
            );
            if (storedUrl) return storedUrl;
            return `/api/proxy-image?url=${encodeURIComponent(externalUrl)}&aggressive=1${preserveEnhance ? "&enhance=1" : ""}${preserveGradeParam ? `&grade=${encodeURIComponent(preserveGradeParam)}` : ""}&regen=${regenVersion}`;
          } catch {
            failedCount++;
            return origUrl;
          }
        }

        // Preserve any other internal storage URLs safely
        processedCount++;
        return origUrl;
      };

      const concurrency = 6;
      let cursor = 0;
      const worker = async () => {
        while (true) {
          const idx = cursor++;
          if (idx >= sanitizedInput.length) break;
          const orig = sanitizedInput[idx];
          const next = await processSingleImage(orig, idx);
          results[idx] = next;
          urlMap[orig] = next;
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(concurrency, sanitizedInput.length) }, () => worker())
      );

      if (ssrfBlockedCount === sanitizedInput.length) {
        return res.status(400).json({
          success: false,
          error: "URL-urile imaginilor au fost blocate de politica de securitate SSRF.",
        });
      }

      let regeneratedCover = results[0] || "";
      if (rawCover) {
        if (urlMap[rawCover]) {
          regeneratedCover = urlMap[rawCover];
        } else {
          regeneratedCover = await processSingleImage(rawCover, sanitizedInput.length);
          urlMap[rawCover] = regeneratedCover;
        }
      }

      if (propertyId !== "unassigned") {
        invalidateEntityPublicShareCaches([propertyId], verifiedTenantId);
      }

      return res.json({
        success: true,
        data: {
          regenVersion,
          totalCount: sanitizedInput.length,
          processedCount,
          inpaintedCount,
          failedCount,
          images: results,
          coverImage: regeneratedCover,
          urlMap,
        },
      });
    } catch (err: any) {
      logger.error(`Image regeneration error: ${err?.message || err}`, { module: "media" });
      return res.status(500).json({
        success: false,
        error: "A apărut o eroare la regenerarea imaginilor.",
      });
    }
  };
}

/**
 * POST /api/properties/enhance-images
 * Enhances & harmonizes a property photo set via Gemini Flash-Lite Vision + deterministic Sharp DSP.
 */
export function createEnhanceImagesHandler(uploadsDir: string) {
  return async (req: Request, res: Response) => {
    try {
      const verifiedTenantId = req.tenantContext!.tenantId;
      const propertyId =
        typeof req.body?.propertyId === "string" && req.body.propertyId.trim()
          ? req.body.propertyId.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80)
          : "unassigned";
      const rawImages = Array.isArray(req.body?.images) ? req.body.images : [];
      const rawCover = typeof req.body?.coverImage === "string" ? req.body.coverImage.trim() : "";

      const sanitizedInput = rawImages
        .filter((u: unknown): u is string => typeof u === "string" && u.trim().length > 0)
        .map((u: string) => u.trim())
        .slice(0, 100);

      if (sanitizedInput.length === 0) {
        return res.status(400).json({
          success: false,
          error: "Este necesară cel puțin o imagine pentru îmbunătățire.",
        });
      }

      const allUrlsToProcess = [...sanitizedInput];
      const coverNeedsSeparateSlot = Boolean(rawCover && !sanitizedInput.includes(rawCover));
      if (coverNeedsSeparateSlot) {
        allUrlsToProcess.push(rawCover);
      }

      const enhanceVersion = String(Date.now());
      const urlMap: Record<string, string> = {};
      const results = new Array<string>(allUrlsToProcess.length);
      let processedCount = 0;
      let enhancedCount = 0;
      let failedCount = 0;
      let ssrfBlockedCount = 0;
      let totalApplyDurationMs = 0;

      type LoadedImageRecord =
        | { kind: "data"; index: number; origUrl: string; buffer: Buffer; mimeType: string }
        | {
            kind: "storage";
            index: number;
            origUrl: string;
            buffer: Buffer;
            mimeType: string;
            pathEntityId: string;
          }
        | {
            kind: "upload";
            index: number;
            origUrl: string;
            buffer: Buffer;
            mimeType: string;
            resolvedPath: string;
            relName: string;
          }
        | {
            kind: "external";
            index: number;
            origUrl: string;
            buffer: Buffer;
            mimeType: string;
            externalUrl: string;
            preserveAggressive: boolean;
            inpaintedBoxes: number;
          };

      const unwrapExternalUrl = (
        inputUrl: string
      ): { externalUrl: string; preserveAggressive: boolean } | null => {
        const trimmed = inputUrl.trim();
        if (trimmed.startsWith("/api/proxy-image") || trimmed.includes("/api/proxy-image?")) {
          try {
            const parsed = new URL(trimmed, "http://localhost");
            const inner = parsed.searchParams.get("url");
            const preserveAggressive =
              parsed.searchParams.get("aggressive") === "1" ||
              parsed.searchParams.get("aggressive") === "true";
            if (inner) {
              return { externalUrl: normalizeCleanImageUrl(inner), preserveAggressive };
            }
          } catch {}
        }
        if (
          trimmed.startsWith("http://") ||
          trimmed.startsWith("https://") ||
          trimmed.startsWith("//")
        ) {
          const normalized = normalizeCleanImageUrl(trimmed);
          try {
            const parsedAbs = new URL(normalized);
            if (
              parsedAbs.pathname.startsWith("/api/storage/media/") ||
              parsedAbs.pathname.startsWith("/uploads/")
            ) {
              return null;
            }
          } catch {}
          return { externalUrl: normalized, preserveAggressive: false };
        }
        return null;
      };

      const extractStorageMediaPath = (inputUrl: string): string | null => {
        const trimmed = inputUrl.trim();
        if (trimmed.startsWith("/api/storage/media/")) {
          return trimmed.split("?")[0].split("#")[0];
        }
        if (/^https?:\/\//i.test(trimmed)) {
          try {
            const parsed = new URL(trimmed);
            if (parsed.pathname.startsWith("/api/storage/media/")) {
              return parsed.pathname;
            }
          } catch {}
        }
        return null;
      };

      const loadedRecords = new Array<LoadedImageRecord | null>(allUrlsToProcess.length).fill(null);

      const loadSingleImage = async (
        origUrl: string,
        index: number
      ): Promise<LoadedImageRecord | null> => {
        if (origUrl.startsWith("data:image/")) {
          const match = origUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/);
          if (!match || match[1].toLowerCase().includes("svg")) {
            failedCount++;
            results[index] = origUrl;
            urlMap[origUrl] = origUrl;
            return null;
          }
          const rawBuf = Buffer.from(match[2], "base64");
          const magic =
            rawBuf.length > 0 && rawBuf.length <= DEFAULT_MAX_EXTERNAL_BYTES
              ? detectImageMagicBytes(rawBuf)
              : null;
          if (!magic) {
            failedCount++;
            results[index] = origUrl;
            urlMap[origUrl] = origUrl;
            return null;
          }
          return { kind: "data", index, origUrl, buffer: rawBuf, mimeType: magic.mime };
        }

        const storageMediaPath = extractStorageMediaPath(origUrl);
        if (storageMediaPath) {
          try {
            const rawSuffix = storageMediaPath.replace(/^\/api\/storage\/media\//, "");
            const decodedParts = rawSuffix
              .split("/")
              .filter(Boolean)
              .map((seg) => {
                try {
                  return decodeURIComponent(seg);
                } catch {
                  return seg;
                }
              });

            const offset = decodedParts[0] === "tenants" ? 1 : 0;
            const pathTenantId = decodedParts[offset];
            const entityType = decodedParts[offset + 1];
            const pathEntityId = decodedParts[offset + 2];
            const pathFileName = decodedParts[offset + 3];

            if (
              !pathTenantId ||
              pathTenantId !== verifiedTenantId ||
              entityType !== "properties" ||
              !pathEntityId ||
              !pathFileName
            ) {
              failedCount++;
              results[index] = origUrl;
              urlMap[origUrl] = origUrl;
              return null;
            }

            const objectKey = CloudStorageService.buildTenantObjectKey({
              tenantId: verifiedTenantId,
              entityType: "properties",
              entityId: pathEntityId,
              fileName: pathFileName,
            });

            const { buffer, metadata } = await CloudStorageService.downloadObject({
              objectKey,
              allowPublicListing: true,
            });
            const magic =
              buffer && buffer.length > 0 && buffer.length <= DEFAULT_MAX_EXTERNAL_BYTES
                ? detectImageMagicBytes(buffer)
                : null;
            if (!magic || magic.mime.includes("svg")) {
              failedCount++;
              results[index] = origUrl;
              urlMap[origUrl] = origUrl;
              return null;
            }

            return {
              kind: "storage",
              index,
              origUrl,
              buffer,
              mimeType: magic.mime || metadata.mimeType,
              pathEntityId,
            };
          } catch {
            failedCount++;
            results[index] = origUrl;
            urlMap[origUrl] = origUrl;
            return null;
          }
        }

        const uploadsMatch = origUrl.match(/^\/uploads\/([^?#]+)/);
        if (uploadsMatch) {
          try {
            const relName = decodeURIComponent(uploadsMatch[1]);
            const resolved = path.resolve(uploadsDir, relName);
            if (
              !resolved.startsWith(uploadsDir + path.sep) ||
              !fs.existsSync(resolved) ||
              !fs.statSync(resolved).isFile()
            ) {
              failedCount++;
              results[index] = origUrl;
              urlMap[origUrl] = origUrl;
              return null;
            }
            const fileBuf = fs.readFileSync(resolved);
            const magic =
              fileBuf.length > 0 && fileBuf.length <= DEFAULT_MAX_EXTERNAL_BYTES
                ? detectImageMagicBytes(fileBuf)
                : null;
            if (!magic) {
              failedCount++;
              results[index] = origUrl;
              urlMap[origUrl] = origUrl;
              return null;
            }
            return {
              kind: "upload",
              index,
              origUrl,
              buffer: fileBuf,
              mimeType: magic.mime,
              resolvedPath: resolved,
              relName,
            };
          } catch {
            failedCount++;
            results[index] = origUrl;
            urlMap[origUrl] = origUrl;
            return null;
          }
        }

        const unwrapped = unwrapExternalUrl(origUrl);
        if (unwrapped) {
          const { externalUrl, preserveAggressive } = unwrapped;
          try {
            await validateSafeExternalUrl(externalUrl);
          } catch {
            ssrfBlockedCount++;
            failedCount++;
            results[index] = origUrl;
            urlMap[origUrl] = origUrl;
            return null;
          }
          const blockedReason = getCleanImageValidationError(externalUrl);
          if (blockedReason) {
            failedCount++;
            results[index] = origUrl;
            urlMap[origUrl] = origUrl;
            return null;
          }

          try {
            const cleanedEntry = await fetchAndCleanExternalImage(externalUrl, {
              skipClean: false,
              aggressive: preserveAggressive,
              enhance: false,
              maxAttempts: 3,
              timeoutMs: 12000,
              tenantId: req.tenantContext!.tenantId,
            });
            return {
              kind: "external",
              index,
              origUrl,
              buffer: cleanedEntry.data,
              mimeType: cleanedEntry.mimeType,
              externalUrl,
              preserveAggressive,
              inpaintedBoxes: cleanedEntry.inpaintedBoxes || 0,
            };
          } catch {
            failedCount++;
            results[index] = origUrl;
            urlMap[origUrl] = origUrl;
            return null;
          }
        }

        processedCount++;
        results[index] = origUrl;
        urlMap[origUrl] = origUrl;
        return null;
      };

      const concurrency = 6;
      let loadCursor = 0;
      const loadWorker = async () => {
        while (true) {
          const idx = loadCursor++;
          if (idx >= allUrlsToProcess.length) break;
          loadedRecords[idx] = await loadSingleImage(allUrlsToProcess[idx], idx);
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(concurrency, allUrlsToProcess.length) }, () => loadWorker())
      );

      if (ssrfBlockedCount === allUrlsToProcess.length) {
        return res.status(400).json({
          success: false,
          error: "URL-urile imaginilor au fost blocate de politica de securitate SSRF.",
        });
      }

      const validLoaded = loadedRecords.filter((rec): rec is LoadedImageRecord => rec !== null);
      if (validLoaded.length === 0) {
        return res.status(400).json({
          success: false,
          error: "Nu s-a putut încărca nicio fotografie validă pentru analiza Gemini Flash-Lite.",
        });
      }

      const setAnalysis = await analyzePropertyPhotoSetWithGemini(
        validLoaded.map((rec) => ({
          index: rec.index,
          buffer: rec.buffer,
          mimeType: rec.mimeType,
        })),
        { tenantId: verifiedTenantId }
      );

      let applyCursor = 0;
      const applyWorker = async () => {
        while (true) {
          const pos = applyCursor++;
          if (pos >= validLoaded.length) break;
          const rec = validLoaded[pos];
          const recipe = setAnalysis.grades.get(rec.index);

          try {
            const enhanced = await applyPhotoGradeRecipe(rec.buffer, rec.mimeType, recipe);
            const finalMagic = detectImageMagicBytes(enhanced.buffer);
            const finalMime = finalMagic?.mime || enhanced.mimeType || rec.mimeType;
            const finalExt = finalMagic?.ext || "jpg";
            totalApplyDurationMs += enhanced.durationMs;

            let nextUrl = rec.origUrl;
            const targetEntityId =
              rec.kind === "storage" ? rec.pathEntityId || propertyId : propertyId;

            try {
              const stored = await MediaPipelineService.storePropertyPhotoWithVariants({
                tenantId: verifiedTenantId,
                propertyId: targetEntityId,
                buffer: enhanced.buffer,
                mimeType: finalMime,
                ext: finalExt,
                originalFileName: `prop_enh_${targetEntityId}_${enhanceVersion}_${rec.index}.${finalExt}`,
                uploadedByUserId:
                  req.authUser?.uid || req.tenantContext?.userId || "authenticated_user",
              });
              nextUrl = stored.url;
            } catch {
              // Graceful per-image fallback only if Cloud Storage write fails
              if (rec.kind === "data") {
                nextUrl = `data:${finalMime};base64,${enhanced.buffer.toString("base64")}`;
              } else if (rec.kind === "upload") {
                fs.writeFileSync(rec.resolvedPath, enhanced.buffer);
                clearThumbnailCacheByPrefix(`upload::${rec.resolvedPath}`);
                nextUrl = `/uploads/${encodeURIComponent(rec.relName)}?enh=${enhanceVersion}`;
              } else if (rec.kind === "external") {
                const effectiveAggressive = Boolean(
                  rec.preserveAggressive || isAggressiveWatermarkSource(rec.externalUrl)
                );
                const compactGrade = enhanced.compactGrade;
                const cacheKey = getImageCacheKey(
                  rec.externalUrl,
                  effectiveAggressive,
                  true,
                  compactGrade
                );
                addToImageCache(cacheKey, {
                  mimeType: finalMime,
                  data: enhanced.buffer,
                  inpaintedBoxes: rec.inpaintedBoxes,
                });
                clearThumbnailCacheByPrefix(`proxy::${rec.externalUrl}`);
                nextUrl = `/api/proxy-image?url=${encodeURIComponent(rec.externalUrl)}${rec.preserveAggressive ? "&aggressive=1" : ""}&enhance=1&grade=${encodeURIComponent(compactGrade)}&enh=${enhanceVersion}`;
              }
            }

            results[rec.index] = nextUrl;
            urlMap[rec.origUrl] = nextUrl;
            processedCount++;
            enhancedCount++;
          } catch {
            failedCount++;
            results[rec.index] = rec.origUrl;
            urlMap[rec.origUrl] = rec.origUrl;
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(concurrency, validLoaded.length) }, () => applyWorker())
      );

      const finalImages = results.slice(0, sanitizedInput.length);
      const enhancedCover = rawCover
        ? urlMap[rawCover] || finalImages[0] || ""
        : finalImages[0] || "";

      if (propertyId !== "unassigned") {
        invalidateEntityPublicShareCaches([propertyId], verifiedTenantId);
      }

      return res.json({
        success: true,
        data: {
          enhanceVersion,
          model: setAnalysis.model,
          setTargetMood: setAnalysis.setTargetMood,
          referenceCount: setAnalysis.referencePhotoIndices.length,
          analysisDurationMs: setAnalysis.analysisDurationMs,
          totalCount: sanitizedInput.length,
          processedCount,
          enhancedCount,
          failedCount,
          avgDurationMs:
            enhancedCount > 0 ? Math.round(totalApplyDurationMs / enhancedCount) : 0,
          images: finalImages,
          coverImage: enhancedCover,
          urlMap,
        },
      });
    } catch (err: any) {
      if (err instanceof GeminiPhotoEnhanceError) {
        logger.warn(`Gemini photo enhancement error (${err.code}): ${err.message}`, {
          module: "media",
        });
        return res.status(err.statusCode).json({
          success: false,
          error: {
            code: err.code,
            message: err.message,
          },
        });
      }
      logger.error(`Image enhancement error: ${err?.message || err}`, { module: "media" });
      return res.status(500).json({
        success: false,
        error: "A apărut o eroare la îmbunătățirea fotografiilor.",
      });
    }
  };
}
