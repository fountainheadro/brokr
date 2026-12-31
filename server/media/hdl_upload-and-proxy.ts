import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { NextFunction, Request, Response } from "express";
import { validateSafeExternalUrl } from "../security/sec_url-validator";
import { detectImageMagicBytes } from "../security/sec_image-validator";
import {
  cleanImageWatermarks,
  execConvert,
  fetchAndCleanExternalImage,
  isAggressiveWatermarkSource,
} from "../workers/svc_image-worker";
import {
  createThumbnail,
  parseThumbnailWidth,
  shouldServeWebp,
} from "../utils/img_thumbnail";
import { MediaPipelineService } from "./svc_media-pipeline";
import {
  parseCompactGradeParam,
  serializeCompactGradeParam,
} from "./svc_real-estate-enhancer";
import { invalidateEntityPublicShareCaches } from "../cache/svc_share-cache-invalidator";
import { QuotaService } from "../../src/core/subscription/svc_quota";
import {
  getCleanImageValidationError,
  normalizeCleanImageUrl,
} from "./utl_image-url";

/**
 * Middleware serving optional `?w=` resized thumbnails for legacy local `/uploads/*` files
 * with strict path traversal confinement and `X-Content-Type-Options: nosniff`.
 */
export function createUploadsThumbnailMiddleware(uploadsDir: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    const targetWidth = parseThumbnailWidth(req.query.w);
    if (targetWidth && req.method === "GET") {
      try {
        const relPath = decodeURIComponent(req.path || "").replace(/^\/+/, "");
        const resolved = path.resolve(uploadsDir, relPath);
        if (
          resolved.startsWith(uploadsDir + path.sep) &&
          fs.existsSync(resolved) &&
          fs.statSync(resolved).isFile()
        ) {
          const rawBuf = fs.readFileSync(resolved);
          const magic = detectImageMagicBytes(rawBuf);
          if (magic?.mime?.startsWith("image/") && !magic.mime.includes("svg")) {
            const preferWebp = shouldServeWebp(req.headers.accept, req.query.format);
            const thumb = await createThumbnail({
              buffer: rawBuf,
              mimeType: magic.mime,
              targetWidth,
              preferWebp,
              cacheKey: `upload::${relPath}`,
            });
            res.setHeader("Content-Type", thumb.mimeType);
            res.setHeader("Vary", "Accept");
            res.setHeader("Cache-Control", "public, max-age=86400");
            return res.send(thumb.data);
          }
        }
      } catch {
        // Fall back to static handler
      }
    }
    next();
  };
}

/**
 * POST /api/upload-photo
 * Validates tenant boundary, image magic bytes, runs non-AI watermark cleanup,
 * enforces 1600px max dimension & WebP variants inside tenant-isolated storage.
 */
export async function handleUploadPhoto(req: Request, res: Response) {
  let consumedStorageMb = 0;
  const verifiedTenantId = req.tenantContext!.tenantId;
  try {
    const { dataUrl, base64, propertyId, fileName } = req.body;
    const raw = dataUrl || base64;
    if (!raw || typeof raw !== "string") {
      return res.status(400).json({ error: "Missing image data" });
    }

    // Never trust arbitrary client-supplied tenantId; reject any cross-tenant mismatch immediately
    const requestedTenantId =
      typeof req.body?.tenantId === "string" ? req.body.tenantId.trim() : "";
    if (requestedTenantId && requestedTenantId !== verifiedTenantId) {
      return res
        .status(403)
        .json({ error: "Acces interzis: nu puteți încărca imagini pentru altă agenție." });
    }

    let base64Data = raw.trim();
    const matches = base64Data.match(/^data:[^;,]+(?:;[^,]*)?;base64,([\s\S]+)$/i);
    if (matches) {
      base64Data = matches[1].replace(/\s+/g, "");
    }

    const buffer = Buffer.from(base64Data, "base64");
    if (buffer.length === 0 || buffer.length > 15 * 1024 * 1024) {
      return res.status(400).json({ error: "Invalid image size (max 15MB)" });
    }

    const detected = detectImageMagicBytes(buffer);
    if (!detected) {
      return res.status(400).json({ error: "Unsupported or invalid image binary format" });
    }

    // Clean watermark using detailed non-AI inpainting if present
    let finalBuffer: Buffer = buffer;
    try {
      finalBuffer = await cleanImageWatermarks(buffer, detected.mime, "upload", {
        tenantId: verifiedTenantId,
      });
    } catch (inpaintErr) {
      console.warn("[Server] Inpainting on uploaded photo skipped or error:", inpaintErr);
    }

    const finalDetected = detectImageMagicBytes(finalBuffer) || detected;
    const safeName =
      typeof fileName === "string" && fileName.trim()
        ? fileName.trim()
        : `prop_${Date.now()}_${crypto.randomUUID().slice(0, 12)}.${finalDetected.ext}`;
    const entityId =
      typeof propertyId === "string" && propertyId.trim()
        ? propertyId.trim()
        : "unassigned";

    const requiredMb = Math.max(1, Math.ceil(finalBuffer.length / (1024 * 1024)));
    QuotaService.consumeQuota(verifiedTenantId, "storage_mb", requiredMb);
    consumedStorageMb = requiredMb;

    const stored = await MediaPipelineService.storePropertyPhotoWithVariants({
      tenantId: verifiedTenantId,
      propertyId: entityId,
      buffer: finalBuffer,
      mimeType: finalDetected.mime,
      ext: finalDetected.ext,
      originalFileName: safeName,
      uploadedByUserId: req.authUser?.uid || req.tenantContext?.userId || "authenticated_user",
    });

    if (entityId !== "unassigned") {
      invalidateEntityPublicShareCaches([entityId], verifiedTenantId);
    }

    return res.json({
      success: true,
      url: stored.url,
      thumbUrl: stored.thumbUrl,
      fullUrl: stored.fullUrl,
      storageKey: stored.metadata.objectKey,
      backend: stored.metadata.backend,
      variants: stored.variants,
      cacheControl: stored.cacheControl,
    });
  } catch (err: any) {
    if (consumedStorageMb > 0) {
      QuotaService.releaseQuota(verifiedTenantId, "storage_mb", consumedStorageMb);
    }
    console.error("[Server] /api/upload-photo error:", err);
    const status = err?.statusCode || 500;
    return res.status(status).json({ error: err.message || "Failed to upload photo" });
  }
}

/**
 * GET /api/proxy-image
 * SSRF-validated external image proxy with magic-byte checks, watermark cleanup,
 * optional Gemini grade recipe rendering, and responsive WebP/JPEG thumbnails.
 */
export async function handleProxyImage(req: Request, res: Response) {
  const { url } = req.query;
  if (!url || typeof url !== "string") {
    return res.status(400).json({ error: "Missing URL parameter" });
  }

  const cleanUrl = normalizeCleanImageUrl(url);

  try {
    await validateSafeExternalUrl(cleanUrl);
  } catch (ssrfErr: any) {
    return res
      .status(400)
      .json({ error: ssrfErr?.message || "URL invalid sau blocat de politica SSRF." });
  }

  const validationError = getCleanImageValidationError(cleanUrl);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const userAgent = req.headers["user-agent"] || "";
  const isSocialCrawler =
    /WhatsApp|facebookexternalhit|Facebot|Twitterbot|TelegramBot|LinkedInBot|Applebot/i.test(
      userAgent
    );
  const wantsJpeg = isSocialCrawler || req.query.format === "jpeg";
  const skipClean = req.query.noclean === "true";
  const aggressive =
    req.query.aggressive === "1" ||
    req.query.aggressive === "true" ||
    isAggressiveWatermarkSource(cleanUrl);
  const gradeRecipe = parseCompactGradeParam(req.query.grade);
  const gradeParam = gradeRecipe ? serializeCompactGradeParam(gradeRecipe) : "";
  const enhance =
    Boolean(gradeRecipe) || req.query.enhance === "1" || req.query.enhance === "true";
  const regenToken =
    typeof req.query.regen === "string"
      ? req.query.regen.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24)
      : "";
  const enhToken =
    typeof req.query.enh === "string"
      ? req.query.enh.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24)
      : "";

  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");

  const targetWidth = parseThumbnailWidth(req.query.w);
  const preferWebp = shouldServeWebp(req.headers.accept, req.query.format);

  try {
    const entry = await fetchAndCleanExternalImage(cleanUrl, {
      skipClean,
      aggressive,
      enhance,
      gradeRecipe,
      gradeParam,
      maxAttempts: 3,
      timeoutMs: 8000,
    });
    let sendData = entry.data;
    let sendMime = entry.mimeType;

    if (targetWidth) {
      const thumb = await createThumbnail({
        buffer: sendData,
        mimeType: sendMime,
        targetWidth,
        preferWebp: !wantsJpeg && preferWebp,
        forceJpeg: wantsJpeg,
        cacheKey: `proxy::${cleanUrl}::clean=${!skipClean}::agg=${aggressive ? 1 : 0}::enh=${enhance ? 1 : 0}${gradeParam ? `::g=${gradeParam}` : ""}${regenToken ? `::r=${regenToken}` : ""}${enhToken ? `::e=${enhToken}` : ""}`,
      });
      sendData = thumb.data;
      sendMime = thumb.mimeType;
    } else if (wantsJpeg && sendMime !== "image/jpeg") {
      try {
        sendData = await execConvert(["-", "-quality", "90", "jpg:-"], sendData);
        sendMime = "image/jpeg";
      } catch {
        // Keep original format on convert fallback failure
      }
    }

    if (req.query.json === "true") {
      const base64 = sendData.toString("base64");
      return res.json({ base64, contentType: sendMime });
    }
    res.setHeader("Content-Type", sendMime);
    res.setHeader("Vary", "Accept");
    res.setHeader(
      "Cache-Control",
      targetWidth ? "public, max-age=86400" : "public, max-age=3600"
    );
    return res.send(sendData);
  } catch (error: any) {
    if (error?.isPermanentClientError) {
      return res.status(400).json({ error: error.message });
    }
    return res
      .status(502)
      .json({ error: `Failed to fetch image after retries: ${error?.message}` });
  }
}
