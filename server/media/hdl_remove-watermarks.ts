import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { Request, Response } from "express";
import {
  DEFAULT_MAX_EXTERNAL_BYTES,
  validateSafeExternalUrl,
} from "../security/sec_url-validator";
import { detectImageMagicBytes } from "../security/sec_image-validator";
import {
  cleanImageWatermarksDetailed,
  fetchAndCleanExternalImage,
} from "../workers/svc_image-worker";
import { MediaPipelineService } from "./svc_media-pipeline";
import { invalidateEntityPublicShareCaches } from "../cache/svc_share-cache-invalidator";
import { CloudStorageService } from "../../src/core/storage/svc_cloud-storage";
import { QuotaService } from "../../src/core/subscription/svc_quota";
import {
  getCleanImageValidationError,
  normalizeCleanImageUrl,
} from "./utl_image-url";

const MAX_BATCH_IMAGES = 60;
const BATCH_CONCURRENCY = 3;

interface LoadedGalleryPhoto {
  buffer: Buffer;
  mimeType: string;
  isAlreadyInTenantStorage: boolean;
  targetEntityId: string;
}

function sanitizePropertyId(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) return "unassigned";
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
  return cleaned || "unassigned";
}

function extractStorageMediaPath(inputUrl: string): string | null {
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
    } catch {
      return null;
    }
  }
  return null;
}

function unwrapExternalUrl(inputUrl: string): string | null {
  const trimmed = inputUrl.trim();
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
    const normalized = normalizeCleanImageUrl(trimmed);
    try {
      const parsedAbs = new URL(normalized);
      if (
        parsedAbs.pathname.startsWith("/api/storage/media/") ||
        parsedAbs.pathname.startsWith("/uploads/")
      ) {
        return null;
      }
    } catch {
      return null;
    }
    return normalized;
  }
  return null;
}

/**
 * Loads a gallery image securely within the verified tenant boundary:
 * - Enforces tenant ownership on `/api/storage/media/...`
 * - Enforces strict `path.resolve` confinement on `/uploads/...`
 * - Enforces magic-byte validation & rejects SVG on inline data URLs
 * - Enforces SSRF validation on external URLs
 */
async function loadGalleryPhotoForTenant(params: {
  imageUrl: string;
  uploadsDir: string;
  verifiedTenantId: string;
  propertyId: string;
}): Promise<LoadedGalleryPhoto> {
  const { imageUrl, uploadsDir, verifiedTenantId, propertyId } = params;
  const trimmed = imageUrl.trim();

  // 1. Inline data URL
  if (trimmed.startsWith("data:")) {
    const match = trimmed.match(/^data:[^;,]+(?:;[^,]*)?;base64,([\s\S]+)$/i);
    if (!match) {
      throw new Error("Format imagine inline invalid.");
    }
    const rawBuf = Buffer.from(match[1].replace(/\s+/g, ""), "base64");
    const magic =
      rawBuf.length > 0 && rawBuf.length <= DEFAULT_MAX_EXTERNAL_BYTES
        ? detectImageMagicBytes(rawBuf)
        : null;
    if (!magic || magic.mime.includes("svg")) {
      throw new Error("Conținutul imaginii inline nu este valid.");
    }
    return {
      buffer: rawBuf,
      mimeType: magic.mime,
      isAlreadyInTenantStorage: false,
      targetEntityId: propertyId,
    };
  }

  // 2. Tenant Cloud Storage media URL (/api/storage/media/...)
  const storageMediaPath = extractStorageMediaPath(trimmed);
  if (storageMediaPath) {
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
      throw new Error("Acces neautorizat la imaginea din stocare.");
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
      throw new Error("Imagine invalidă în stocare.");
    }

    return {
      buffer,
      mimeType: magic.mime || metadata.mimeType,
      isAlreadyInTenantStorage: true,
      targetEntityId: pathEntityId || propertyId,
    };
  }

  // 3. Local legacy uploaded file under /uploads/<file> (strict path confinement)
  const uploadsMatch = trimmed.match(/^\/uploads\/([^?#]+)/);
  if (uploadsMatch) {
    const relName = decodeURIComponent(uploadsMatch[1]);
    const resolved = path.resolve(uploadsDir, relName);
    if (
      !resolved.startsWith(uploadsDir + path.sep) ||
      !fs.existsSync(resolved) ||
      !fs.statSync(resolved).isFile()
    ) {
      throw new Error("Fotografia locală nu a fost găsită.");
    }
    const fileBuf = fs.readFileSync(resolved);
    const magic =
      fileBuf.length > 0 && fileBuf.length <= DEFAULT_MAX_EXTERNAL_BYTES
        ? detectImageMagicBytes(fileBuf)
        : null;
    if (!magic || magic.mime.includes("svg")) {
      throw new Error("Fișierul local nu este o imagine validă.");
    }
    return {
      buffer: fileBuf,
      mimeType: magic.mime,
      isAlreadyInTenantStorage: true,
      targetEntityId: propertyId,
    };
  }

  // 4. External URL (direct or wrapped in /api/proxy-image?url=...)
  const externalUrl = unwrapExternalUrl(trimmed);
  if (externalUrl) {
    await validateSafeExternalUrl(externalUrl);
    const blockedReason = getCleanImageValidationError(externalUrl);
    if (blockedReason) {
      throw new Error(blockedReason);
    }

    const fetched = await fetchAndCleanExternalImage(externalUrl, {
      skipClean: true,
      aggressive: false,
      enhance: false,
      maxAttempts: 2,
      timeoutMs: 10000,
      tenantId: verifiedTenantId,
      meterQuota: false,
    });
    const magic = detectImageMagicBytes(fetched.data);
    if (!magic || magic.mime.includes("svg")) {
      throw new Error("Imaginea externă descărcată nu este validă.");
    }
    return {
      buffer: fetched.data,
      mimeType: magic.mime,
      isAlreadyInTenantStorage: false,
      targetEntityId: propertyId,
    };
  }

  throw new Error("Sursa imaginii nu este suportată.");
}

/**
 * POST /api/properties/remove-watermarks
 * Runs the same deterministic watermark detection & 2-pass inpainting pipeline used
 * during automatic property import across all provided gallery photos, persisting
 * cleaned images into tenant-isolated Cloud Storage.
 */
export function createRemoveGalleryWatermarksHandler(uploadsDir: string) {
  return async function handleRemoveGalleryWatermarks(req: Request, res: Response) {
    const verifiedTenantId = req.tenantContext!.tenantId;
    let consumedStorageMb = 0;

    try {
      const requestedTenantId =
        typeof req.body?.tenantId === "string" ? req.body.tenantId.trim() : "";
      if (requestedTenantId && requestedTenantId !== verifiedTenantId) {
        return res
          .status(403)
          .json({ error: "Acces interzis: nu puteți procesa imagini pentru altă agenție." });
      }

      const rawImages = req.body?.images;
      if (!Array.isArray(rawImages) || rawImages.length === 0) {
        return res.status(400).json({ error: "Lista de fotografii este goală." });
      }
      if (rawImages.length > MAX_BATCH_IMAGES) {
        return res.status(400).json({
          error: `Se pot procesa maxim ${MAX_BATCH_IMAGES} fotografii simultan.`,
        });
      }

      const safePropertyId = sanitizePropertyId(req.body?.propertyId);
      const uploadedByUserId =
        req.authUser?.uid || req.tenantContext?.userId || "authenticated_user";

      const resultUrls = new Array<string>(rawImages.length);
      let processedCount = 0;
      let cleanedCount = 0;
      let storedCount = 0;
      let totalRegionsRemoved = 0;
      let failedCount = 0;

      let cursor = 0;
      const worker = async () => {
        while (true) {
          const index = cursor++;
          if (index >= rawImages.length) break;

          const originalEntry = rawImages[index];
          if (typeof originalEntry !== "string" || !originalEntry.trim()) {
            resultUrls[index] = "";
            failedCount++;
            continue;
          }

          const originalUrl = originalEntry.trim();
          try {
            const loaded = await loadGalleryPhotoForTenant({
              imageUrl: originalUrl,
              uploadsDir,
              verifiedTenantId,
              propertyId: safePropertyId,
            });

            const cleaned = await cleanImageWatermarksDetailed(
              loaded.buffer,
              loaded.mimeType,
              `manual_wm_${safePropertyId}_${index}`,
              {
                aggressive: true,
                tenantId: verifiedTenantId,
                meterQuota: false,
              }
            );

            processedCount++;
            const boxesRemoved = cleaned.inpaintedBoxes || 0;
            if (boxesRemoved > 0) {
              cleanedCount++;
              totalRegionsRemoved += boxesRemoved;
            }

            // Re-store when watermarks were removed OR when converting an external/inline photo to clean tenant storage
            if (boxesRemoved > 0 || !loaded.isAlreadyInTenantStorage) {
              const finalMagic = detectImageMagicBytes(cleaned.buffer);
              const finalMime = finalMagic?.mime || cleaned.mimeType || loaded.mimeType;
              const finalExt = finalMagic?.ext || (finalMime.includes("webp") ? "webp" : finalMime.includes("png") ? "png" : "jpg");
              const requiredMb = Math.max(1, Math.ceil(cleaned.buffer.length / (1024 * 1024)));
              QuotaService.consumeQuota(verifiedTenantId, "storage_mb", requiredMb);
              consumedStorageMb += requiredMb;

              try {
                const stored = await MediaPipelineService.storePropertyPhotoWithVariants({
                  tenantId: verifiedTenantId,
                  propertyId: loaded.targetEntityId || safePropertyId,
                  buffer: cleaned.buffer,
                  mimeType: finalMime,
                  ext: finalExt,
                  originalFileName: `wm_clean_${Date.now()}_${index}_${crypto.randomUUID().slice(0, 8)}.${finalExt}`,
                  uploadedByUserId,
                });

                storedCount++;
                resultUrls[index] = stored.url;
              } catch (storeErr) {
                QuotaService.releaseQuota(verifiedTenantId, "storage_mb", requiredMb);
                consumedStorageMb = Math.max(0, consumedStorageMb - requiredMb);
                throw storeErr;
              }
            } else {
              resultUrls[index] = originalUrl;
            }
          } catch (itemErr: any) {
            console.warn(
              `[RemoveWatermarks] Failed photo #${index + 1} (${safePropertyId}):`,
              itemErr?.message || itemErr
            );
            failedCount++;
            resultUrls[index] = originalUrl;
          }
        }
      };

      const workerCount = Math.min(BATCH_CONCURRENCY, rawImages.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      if (safePropertyId !== "unassigned" && storedCount > 0) {
        invalidateEntityPublicShareCaches([safePropertyId], verifiedTenantId);
      }

      const finalImages = resultUrls.filter(Boolean);
      return res.json({
        success: true,
        images: finalImages,
        processedCount,
        cleanedCount,
        storedCount,
        totalRegionsRemoved,
        failedCount,
      });
    } catch (err: any) {
      if (consumedStorageMb > 0) {
        QuotaService.releaseQuota(verifiedTenantId, "storage_mb", consumedStorageMb);
      }
      console.error("[Server] /api/properties/remove-watermarks error:", err);
      const status = err?.statusCode || 500;
      return res
        .status(status)
        .json({ error: err?.message || "Eroare la eliminarea watermark-urilor." });
    }
  };
}
