import { Router, Request, Response } from "express";
import crypto from "crypto";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { CloudStorageService } from "../../src/core/storage/svc_cloud-storage";
import { StorageMetadataRepository } from "../../src/core/storage/repo_storage-metadata";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import {
  createThumbnail,
  parseThumbnailWidth,
  shouldServeWebp,
} from "../utils/img_thumbnail";
import {
  CACHE_CONTROL_PRIVATE,
  CACHE_CONTROL_PUBLIC_IMMUTABLE,
  MediaPipelineService,
} from "../media/svc_media-pipeline";
import { invalidateEntityPublicShareCaches } from "../cache/svc_share-cache-invalidator";
import { DailyQuotaTracker } from "../monitoring/svc_daily-quota-tracker";

export const storageRouter = Router();

/**
 * GET /api/storage/media/:tenantId/:entityType/:entityId/:fileName
 * Serves strictly PUBLIC property listing images across instances.
 * Private documents under /documents or visibility !== "public_listing" are ALWAYS rejected (403).
 *
 * Also supports `.jpg` / `.jpeg` extension aliases for stored `.webp` / `.png` property images
 * and `?format=jpeg` transcoding so external real-estate portals (Publi24, Romimo, Storia, etc.)
 * always receive standard `image/jpeg` payloads with explicit `Content-Length`.
 */
storageRouter.get(
  [
    "/media/tenants/:tenantId/:entityType/:entityId/:fileName",
    "/media/:tenantId/:entityType/:entityId/:fileName",
  ],
  async (req: Request, res: Response) => {
    try {
      const { tenantId, entityType, entityId, fileName } = req.params;
      const isPropertyMedia = entityType === "properties";
      const isPublicBrandingMedia = entityType === "general" && entityId === "branding";
      if (!isPropertyMedia && !isPublicBrandingMedia) {
        res
          .status(403)
          .json(
            createErrorResponse(
              "FORBIDDEN",
              "Doar imaginile publice ale proprietăților și logo-urile de brand pot fi accesate prin această rută."
            )
          );
        return;
      }

      let resolvedObjectKey = CloudStorageService.buildTenantObjectKey({
        tenantId,
        entityType: isPublicBrandingMedia ? "general" : "properties",
        entityId,
        fileName,
      });

      let forceJpegAlias = false;
      let downloaded: Awaited<ReturnType<typeof CloudStorageService.downloadObject>>;
      try {
        downloaded = await CloudStorageService.downloadObject({
          objectKey: resolvedObjectKey,
          allowPublicListing: true,
        });
      } catch (primaryErr: any) {
        if (
          isPropertyMedia &&
          (primaryErr?.statusCode === 404 || primaryErr?.code === "NOT_FOUND") &&
          /\.(?:jpe?g)$/i.test(fileName)
        ) {
          const baseName = fileName.replace(/\.(?:jpe?g)$/i, "");
          let fallbackFound: Awaited<ReturnType<typeof CloudStorageService.downloadObject>> | null = null;
          for (const altExt of [".webp", ".png", ".jpeg", ".jpg"]) {
            const altFileName = `${baseName}${altExt}`;
            if (altFileName.toLowerCase() === fileName.toLowerCase()) continue;
            const altKey = CloudStorageService.buildTenantObjectKey({
              tenantId,
              entityType: "properties",
              entityId,
              fileName: altFileName,
            });
            try {
              fallbackFound = await CloudStorageService.downloadObject({
                objectKey: altKey,
                allowPublicListing: true,
              });
              resolvedObjectKey = altKey;
              forceJpegAlias = true;
              break;
            } catch {
              // Try next extension
            }
          }
          if (!fallbackFound) throw primaryErr;
          downloaded = fallbackFound;
        } else {
          throw primaryErr;
        }
      }

      const { buffer, metadata } = downloaded;
      const requestedFmt = String(req.query.format || "").toLowerCase();
      const forceJpeg =
        !isPublicBrandingMedia && (forceJpegAlias || requestedFmt === "jpeg" || requestedFmt === "jpg");
      const targetWidth = isPublicBrandingMedia ? null : parseThumbnailWidth(req.query.w);
      const isRasterImage = metadata.mimeType.startsWith("image/") && !metadata.mimeType.includes("svg");

      if (targetWidth && isRasterImage) {
        const preferWebp = forceJpeg ? false : shouldServeWebp(req.headers.accept, req.query.format);
        const variant = await MediaPipelineService.getOrCreatePropertyVariant({
          objectKey: resolvedObjectKey,
          metadata,
          originalBuffer: buffer,
          targetWidth,
          preferWebp,
        });
        res.setHeader("Content-Type", variant.mimeType);
        res.setHeader("Content-Length", String(variant.buffer.length));
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Vary", "Accept");
        res.setHeader("Cache-Control", variant.cacheControl);
        res.setHeader("X-Media-Variant-Cache", variant.fromStorage ? "HIT" : "MISS");
        DailyQuotaTracker.recordMediaEgress(variant.buffer.length);
        res.send(variant.buffer);
        return;
      }

      if (forceJpeg && isRasterImage && metadata.mimeType !== "image/jpeg") {
        const transcoded = await createThumbnail({
          buffer,
          mimeType: metadata.mimeType,
          targetWidth: 1600,
          forceJpeg: true,
          quality: 88,
          cacheKey: `${resolvedObjectKey}::portal_full_jpg`,
        });
        const isImmutableOriginal = CloudStorageService.isContentHashedFileName(metadata.fileName);
        res.setHeader("Content-Type", transcoded.mimeType);
        res.setHeader("Content-Length", String(transcoded.data.length));
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader(
          "Cache-Control",
          isImmutableOriginal ? CACHE_CONTROL_PUBLIC_IMMUTABLE : "public, max-age=86400"
        );
        DailyQuotaTracker.recordMediaEgress(transcoded.data.length);
        res.send(transcoded.data);
        return;
      }

      const isImmutableOriginal = CloudStorageService.isContentHashedFileName(metadata.fileName);
      res.setHeader("Content-Type", metadata.mimeType);
      res.setHeader("Content-Length", String(buffer.length));
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader(
        "Cache-Control",
        isImmutableOriginal ? CACHE_CONTROL_PUBLIC_IMMUTABLE : "public, max-age=86400"
      );
      DailyQuotaTracker.recordMediaEgress(buffer.length);
      res.send(buffer);
    } catch (err: any) {
      const status = err?.statusCode || 404;
      res
        .status(status)
        .json(createErrorResponse(err?.code || "NOT_FOUND", err?.message || "Fișier negăsit."));
    }
  }
);

/**
 * GET /api/storage/public-shares/:shareCode/:fileName
 * GET /api/storage/public-shares/:shareCode/gallery/:fileName
 * Serves strictly immutable persisted public-share assets (OG thumbnails & public gallery variants)
 * stored under `public/shares/...` with 1-year immutable Cache-Control.
 */
storageRouter.get(
  [
    "/public-shares/:shareCode/:fileName",
    "/public-shares/:shareCode/gallery/:fileName",
  ],
  async (req: Request, res: Response) => {
    try {
      const { shareCode, fileName } = req.params;
      const isGallery = req.path.includes("/gallery/");
      const rawKey = isGallery
        ? `public/shares/${shareCode}/gallery/${fileName}`
        : `public/shares/${shareCode}/${fileName}`;
      const safeKey = CloudStorageService.validateRawObjectKey(rawKey);
      const found = await CloudStorageService.getRawObject(safeKey);
      if (!found) {
        res
          .status(404)
          .json(createErrorResponse("NOT_FOUND", "Resursă media publică negăsită."));
        return;
      }

      res.setHeader("Content-Type", found.mimeType);
      res.setHeader("Content-Length", String(found.buffer.length));
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cache-Control", CACHE_CONTROL_PUBLIC_IMMUTABLE);
      DailyQuotaTracker.recordMediaEgress(found.buffer.length);
      res.send(found.buffer);
    } catch (err: any) {
      const status = err?.statusCode || 400;
      res
        .status(status)
        .json(createErrorResponse(err?.code || "VALIDATION_ERROR", err?.message || "Cerere invalidă."));
    }
  }
);

/**
 * GET /api/storage/signed
 * Serves files via expiring HMAC-SHA256 signed download token bound strictly to (tenantId, objectKey).
 */
storageRouter.get("/signed", async (req: Request, res: Response) => {
  try {
    const objectKey = String(req.query.key || "");
    const tenantId = String(req.query.tenantId || "");
    const exp = Number(req.query.exp || "0");
    const signature = String(req.query.sig || "");

    CloudStorageService.verifySignedDownloadParams({
      objectKey,
      tenantId,
      exp,
      signature,
    });

    const { buffer, metadata } = await CloudStorageService.downloadObject({
      objectKey,
      tenantId,
    });

    res.setHeader("Content-Type", metadata.mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Cache-Control",
      metadata.visibility === "private" ? CACHE_CONTROL_PRIVATE : "public, max-age=3600"
    );
    DailyQuotaTracker.recordMediaEgress(buffer.length);
    res.send(buffer);
  } catch (err: any) {
    const status = err?.statusCode || 403;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "FORBIDDEN", err?.message || "Acces interzis."));
  }
});

/**
 * POST /api/storage/sync-public-media
 * Tenant-authenticated endpoint ensuring any referenced `/api/storage/media/...` property photos
 * stored on local disk are replicated into shared Cloud Firestore `public_property_media` so
 * external share links on other domains/instances load them immediately.
 */
storageRouter.post(
  "/sync-public-media",
  ...requireTenantContext,
  async (req: Request, res: Response) => {
    try {
      const ctx = req.tenantContext!;
      const rawUrls = Array.isArray(req.body?.urls) ? req.body.urls : [];
      const urls = rawUrls
        .filter((u: unknown): u is string => typeof u === "string" && u.trim().length > 0)
        .slice(0, 60);

      let syncedCount = 0;
      const touchedEntityIds = new Set<string>();
      for (const rawUrl of urls) {
        let pathname = rawUrl.trim();
        if (/^https?:\/\//i.test(pathname)) {
          try {
            pathname = new URL(pathname).pathname;
          } catch {
            continue;
          }
        }
        if (!pathname.startsWith("/api/storage/media/")) continue;

        const rawSuffix = pathname
          .replace(/^\/api\/storage\/media\//, "")
          .split("?")[0]
          .split("#")[0];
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
        const objectKey =
          decodedParts[0] === "tenants"
            ? decodedParts.join("/")
            : decodedParts.length === 4 && decodedParts[1] === "properties"
              ? `tenants/${decodedParts.join("/")}`
              : decodedParts.join("/");

        if (!objectKey.startsWith(`tenants/${ctx.tenantId}/properties/`)) {
          continue;
        }
        const keySegments = objectKey.split("/");
        if (keySegments[3]) {
          touchedEntityIds.add(keySegments[3]);
        }
        try {
          const ok = await CloudStorageService.syncLocalPublicPropertyObjectToFirestore({
            tenantId: ctx.tenantId,
            objectKey,
          });
          if (ok) syncedCount++;
        } catch {
          // Best-effort per object
        }
      }

      if (touchedEntityIds.size > 0) {
        invalidateEntityPublicShareCaches(Array.from(touchedEntityIds), ctx.tenantId);
      }

      res.json(createSuccessResponse({ syncedCount, checkedCount: urls.length }));
    } catch (err: any) {
      const status = err?.statusCode || 500;
      res
        .status(status)
        .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || "Eroare internă."));
    }
  }
);

/**
 * POST /api/storage/documents/upload
 * Tenant-authenticated private document upload.
 * Derives tenantId STRICTLY from server-verified req.tenantContext.tenantId.
 * Rejects any attempt by the client to specify a different tenantId (403).
 */
storageRouter.post(
  "/documents/upload",
  ...requireTenantContext,
  async (req: Request, res: Response) => {
    try {
      const ctx = req.tenantContext!;
      const requestedTenantId =
        typeof req.body?.tenantId === "string" ? req.body.tenantId.trim() : "";

      if (requestedTenantId && requestedTenantId !== ctx.tenantId) {
        res
          .status(403)
          .json(
            createErrorResponse(
              "FORBIDDEN",
              "Nu puteți încărca documente în spațiul altei agenții."
            )
          );
        return;
      }

      const raw = req.body?.dataUrl || req.body?.base64;
      const fileName = String(req.body?.fileName || `doc_${Date.now()}.pdf`);
      const documentId = String(
        req.body?.documentId || req.body?.entityId || `doc_${crypto.randomUUID().slice(0, 8)}`
      );
      const declaredMimeType =
        typeof req.body?.mimeType === "string" ? req.body.mimeType : undefined;

      if (!raw || typeof raw !== "string") {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Lipsește conținutul fișierului."));
        return;
      }

      let base64Data = raw;
      const matches = raw.match(/^data:([^;]+);base64,(.+)$/);
      if (matches) {
        base64Data = matches[2];
      }

      const buffer = Buffer.from(base64Data, "base64");
      const meta = await CloudStorageService.uploadObject({
        tenantId: ctx.tenantId,
        entityType: "documents",
        entityId: documentId,
        fileName,
        buffer,
        declaredMimeType: declaredMimeType || (matches ? matches[1] : undefined),
        visibility: "private",
        uploadedByUserId: ctx.userId,
        isImageOnly: false,
      });

      const signed = CloudStorageService.generateSignedDownloadUrl({
        tenantId: ctx.tenantId,
        objectKey: meta.objectKey,
        ttlSeconds: 300,
      });

      res.status(201).json(
        createSuccessResponse({
          metadata: meta,
          downloadUrl: `/api/storage/documents/download?key=${encodeURIComponent(meta.objectKey)}`,
          signedUrl: signed.url,
          expiresAt: signed.expiresAt,
        })
      );
    } catch (err: any) {
      const status = err?.statusCode || 400;
      res
        .status(status)
        .json(createErrorResponse(err?.code || "VALIDATION_ERROR", err?.message || "Upload eșuat."));
    }
  }
);

/**
 * GET /api/storage/documents/list
 * Lists stored objects strictly owned by the authenticated tenant.
 */
storageRouter.get(
  "/documents/list",
  ...requireTenantContext,
  (req: Request, res: Response) => {
    const ctx = req.tenantContext!;
    const items = StorageMetadataRepository.listByTenant(ctx.tenantId);
    res.json(createSuccessResponse(items));
  }
);

/**
 * GET /api/storage/documents/download?key=...
 * Downloads a tenant-owned file strictly within verified TenantContext.
 */
storageRouter.get(
  "/documents/download",
  ...requireTenantContext,
  async (req: Request, res: Response) => {
    try {
      const ctx = req.tenantContext!;
      const objectKey = String(req.query.key || "");
      const { buffer, metadata } = await CloudStorageService.downloadObject({
        objectKey,
        tenantId: ctx.tenantId,
      });

      res.setHeader("Content-Type", metadata.mimeType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, no-store");
      res.send(buffer);
    } catch (err: any) {
      const status = err?.statusCode || 404;
      res
        .status(status)
        .json(createErrorResponse(err?.code || "FORBIDDEN", err?.message || "Acces interzis."));
    }
  }
);

/**
 * POST /api/storage/documents/signed-url
 * Generates an expiring signed URL strictly for objects belonging to req.tenantContext.tenantId.
 */
storageRouter.post(
  "/documents/signed-url",
  ...requireTenantContext,
  (req: Request, res: Response) => {
    try {
      const ctx = req.tenantContext!;
      const objectKey = String(req.body?.objectKey || "");
      const ttlSeconds =
        typeof req.body?.ttlSeconds === "number" ? req.body.ttlSeconds : 300;
      const signed = CloudStorageService.generateSignedDownloadUrl({
        tenantId: ctx.tenantId,
        objectKey,
        ttlSeconds,
      });
      res.json(createSuccessResponse(signed));
    } catch (err: any) {
      const status = err?.statusCode || 403;
      res
        .status(status)
        .json(createErrorResponse(err?.code || "FORBIDDEN", err?.message || "Acces interzis."));
    }
  }
);

/**
 * DELETE /api/storage/documents?key=...
 * Deletes an object strictly owned by req.tenantContext.tenantId.
 */
storageRouter.delete(
  "/documents",
  ...requireTenantContext,
  async (req: Request, res: Response) => {
    try {
      const ctx = req.tenantContext!;
      const objectKey = String(req.query.key || req.body?.objectKey || "");
      await CloudStorageService.deleteObject({
        tenantId: ctx.tenantId,
        objectKey,
      });
      res.json(createSuccessResponse({ deleted: true, objectKey }));
    } catch (err: any) {
      const status = err?.statusCode || 403;
      res
        .status(status)
        .json(createErrorResponse(err?.code || "FORBIDDEN", err?.message || "Ștergere interzisă."));
    }
  }
);

/**
 * POST /api/storage/orphans/report
 * Non-destructive dry-run orphan media sweep report for the authenticated tenant.
 */
storageRouter.post(
  "/orphans/report",
  ...requireTenantContext,
  (req: Request, res: Response) => {
    const ctx = req.tenantContext!;
    const rawRefs = Array.isArray(req.body?.referencedUrls) ? req.body.referencedUrls : [];
    const referencedUrls = rawRefs.filter((u: unknown): u is string => typeof u === "string");
    const report = MediaPipelineService.buildOrphanMediaSweepReport({
      tenantId: ctx.tenantId,
      referencedUrls,
    });
    res.json(createSuccessResponse(report));
  }
);
