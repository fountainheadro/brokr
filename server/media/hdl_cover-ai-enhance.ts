import fs from "fs";
import path from "path";
import type { Request, Response } from "express";
import {
  DEFAULT_MAX_EXTERNAL_BYTES,
  validateSafeExternalUrl,
} from "../security/sec_url-validator";
import { detectImageMagicBytes } from "../security/sec_image-validator";
import { fetchAndCleanExternalImage } from "../workers/svc_image-worker";
import { MediaPipelineService } from "./svc_media-pipeline";
import { invalidateEntityPublicShareCaches } from "../cache/svc_share-cache-invalidator";
import { CloudStorageService } from "../../src/core/storage/svc_cloud-storage";
import { logger } from "../../src/core/logger/logger";
import {
  getCleanImageValidationError,
  normalizeCleanImageUrl,
} from "./utl_image-url";
import {
  enhanceCoverPhotoWithGemini,
  GeminiCoverEnhanceError,
  getStoredCoverBatchJob,
  pollCoverBatchJobWithGemini,
  submitCoverBatchJobWithGemini,
  upsertStoredCoverBatchJob,
} from "./svc_gemini-cover-enhancer";
import { AutomationConfigRepository } from "../../src/core/automation/repo_automation-config";
import { buildDynamicPhotoEnhancementPrompt } from "../../src/core/automation/typ_photo-automation";
import { resolveAiActorFromRequest } from "../../src/core/telemetry/typ_ai-usage-events";

interface LoadedCoverSource {
  buffer: Buffer;
  mimeType: string;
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
 * Loads a single cover image securely for the authenticated tenant.
 * Enforces tenant ownership on storage paths, strict path confinement on /uploads,
 * magic-byte validation on inline data URLs, and SSRF validation on external URLs.
 */
async function loadCoverImageForTenant(params: {
  coverImageUrl: string;
  uploadsDir: string;
  verifiedTenantId: string;
  propertyId: string;
}): Promise<LoadedCoverSource> {
  const { coverImageUrl, uploadsDir, verifiedTenantId, propertyId } = params;
  const trimmed = coverImageUrl.trim();

  // 1. Inline data:image/... URL
  if (trimmed.startsWith("data:image/")) {
    const match = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/);
    if (!match || match[1].toLowerCase().includes("svg")) {
      throw new GeminiCoverEnhanceError("Formatul fotografiei de copertă nu este suportat.", 400, "INVALID_IMAGE_FORMAT");
    }
    const rawBuf = Buffer.from(match[2], "base64");
    const magic =
      rawBuf.length > 0 && rawBuf.length <= DEFAULT_MAX_EXTERNAL_BYTES
        ? detectImageMagicBytes(rawBuf)
        : null;
    if (!magic || magic.mime.includes("svg")) {
      throw new GeminiCoverEnhanceError("Conținutul imaginii de copertă este invalid.", 400, "INVALID_IMAGE_BYTES");
    }
    return { buffer: rawBuf, mimeType: magic.mime, targetEntityId: propertyId };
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
      throw new GeminiCoverEnhanceError(
        "Acces neautorizat la fotografia de copertă din stocare.",
        403,
        "FORBIDDEN_STORAGE_PATH"
      );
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
      throw new GeminiCoverEnhanceError("Fotografia de copertă din stocare este invalidă.", 400, "INVALID_STORAGE_IMAGE");
    }

    return {
      buffer,
      mimeType: magic.mime || metadata.mimeType,
      targetEntityId: pathEntityId || propertyId,
    };
  }

  // 3. Local uploaded file under /uploads/<file> (strict path confinement)
  const uploadsMatch = trimmed.match(/^\/uploads\/([^?#]+)/);
  if (uploadsMatch) {
    const relName = decodeURIComponent(uploadsMatch[1]);
    const resolved = path.resolve(uploadsDir, relName);
    if (
      !resolved.startsWith(uploadsDir + path.sep) ||
      !fs.existsSync(resolved) ||
      !fs.statSync(resolved).isFile()
    ) {
      throw new GeminiCoverEnhanceError("Fotografia locală de copertă nu a fost găsită.", 404, "LOCAL_COVER_NOT_FOUND");
    }
    const fileBuf = fs.readFileSync(resolved);
    const magic =
      fileBuf.length > 0 && fileBuf.length <= DEFAULT_MAX_EXTERNAL_BYTES
        ? detectImageMagicBytes(fileBuf)
        : null;
    if (!magic || magic.mime.includes("svg")) {
      throw new GeminiCoverEnhanceError("Fișierul local de copertă nu este o imagine validă.", 400, "INVALID_LOCAL_IMAGE");
    }
    return { buffer: fileBuf, mimeType: magic.mime, targetEntityId: propertyId };
  }

  // 4. External URL (direct or wrapped in /api/proxy-image?url=...)
  const externalUrl = unwrapExternalUrl(trimmed);
  if (externalUrl) {
    try {
      await validateSafeExternalUrl(externalUrl);
    } catch {
      throw new GeminiCoverEnhanceError(
        "URL-ul fotografiei de copertă nu este permis de politica de securitate.",
        400,
        "UNSAFE_EXTERNAL_URL"
      );
    }
    const blockedReason = getCleanImageValidationError(externalUrl);
    if (blockedReason) {
      throw new GeminiCoverEnhanceError(
        "URL-ul fotografiei de copertă nu este valid pentru procesare.",
        400,
        "INVALID_EXTERNAL_URL"
      );
    }

    const cleanedEntry = await fetchAndCleanExternalImage(externalUrl, {
      skipClean: true,
      aggressive: false,
      enhance: false,
      maxAttempts: 3,
      timeoutMs: 12000,
      tenantId: verifiedTenantId,
    });
    const magic = detectImageMagicBytes(cleanedEntry.data);
    if (!magic || magic.mime.includes("svg")) {
      throw new GeminiCoverEnhanceError("Imaginea descărcată nu este un format valid.", 400, "INVALID_DOWNLOADED_IMAGE");
    }
    return {
      buffer: cleanedEntry.data,
      mimeType: magic.mime || cleanedEntry.mimeType,
      targetEntityId: propertyId,
    };
  }

  throw new GeminiCoverEnhanceError(
    "URL-ul fotografiei de copertă nu a putut fi recunoscut.",
    400,
    "UNSUPPORTED_COVER_URL"
  );
}

async function persistEnhancedCoverBuffer(params: {
  buffer: Buffer;
  mimeType: string;
  tenantId: string;
  propertyId: string;
  userId: string;
  tag: string;
}): Promise<string> {
  const finalMagic = detectImageMagicBytes(params.buffer);
  const finalMime = finalMagic?.mime || params.mimeType || "image/jpeg";
  const finalExt = finalMagic?.ext || "jpg";
  const versionStamp = Date.now();

  try {
    const stored = await MediaPipelineService.storePropertyPhotoWithVariants({
      tenantId: params.tenantId,
      propertyId: params.propertyId,
      buffer: params.buffer,
      mimeType: finalMime,
      ext: finalExt,
      originalFileName: `prop_cover_ai_${params.tag}_${params.propertyId}_${versionStamp}.${finalExt}`,
      uploadedByUserId: params.userId,
    });
    return stored.url;
  } catch (err: any) {
    logger.warn(`[CoverAI] Cloud storage fallback to data URL: ${err?.message || err}`, {
      module: "media",
    });
    return `data:${finalMime};base64,${params.buffer.toString("base64")}`;
  }
}

function sendCoverEnhanceError(res: Response, err: any, fallbackMessage: string) {
  if (err instanceof GeminiCoverEnhanceError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
      },
    });
  }
  logger.error(`[CoverAI] Unexpected error: ${err?.message || err}`, { module: "media" });
  return res.status(500).json({
    success: false,
    error: {
      code: "COVER_AI_ENHANCE_FAILED",
      message: fallbackMessage,
    },
  });
}

/**
 * POST /api/properties/enhance-cover-ai
 * Enhances ONLY the property cover photo in real time via Gemini (1024px longest side).
 */
export function createEnhanceCoverAiHandler(uploadsDir: string) {
  return async (req: Request, res: Response) => {
    try {
      const verifiedTenantId = req.tenantContext!.tenantId;
      const userId = req.authUser?.uid || req.tenantContext?.userId || "authenticated_user";
      const propertyId = sanitizePropertyId(req.body?.propertyId);
      const coverImage =
        typeof req.body?.coverImage === "string" ? req.body.coverImage.trim() : "";

      if (!coverImage) {
        return res.status(400).json({
          success: false,
          error: {
            code: "MISSING_COVER_IMAGE",
            message: "Fotografia de copertă lipsește.",
          },
        });
      }

      const loaded = await loadCoverImageForTenant({
        coverImageUrl: coverImage,
        uploadsDir,
        verifiedTenantId,
        propertyId,
      });

      const agencyPhotoRecord =
        await AutomationConfigRepository.getPhotoConfigByTenantIdAsync(verifiedTenantId);
      const assembled = buildDynamicPhotoEnhancementPrompt(agencyPhotoRecord.photoConfig);

      const actor = resolveAiActorFromRequest(req);
      const enhanced = await enhanceCoverPhotoWithGemini({
        inputBuffer: loaded.buffer,
        tenantId: verifiedTenantId,
        actor,
        propertyId: loaded.targetEntityId,
        prompt: assembled.prompt,
      });

      const enhancedUrl = await persistEnhancedCoverBuffer({
        buffer: enhanced.buffer,
        mimeType: enhanced.mimeType,
        tenantId: verifiedTenantId,
        propertyId: loaded.targetEntityId,
        userId,
        tag: "rt",
      });

      if (propertyId !== "unassigned") {
        invalidateEntityPublicShareCaches([propertyId], verifiedTenantId);
      }

      return res.json({
        success: true,
        data: {
          mode: "realtime",
          originalCoverUrl: coverImage,
          enhancedCoverUrl: enhancedUrl,
          width: enhanced.width,
          height: enhanced.height,
          aspectRatio: enhanced.aspectRatio,
          model: enhanced.model,
          durationMs: enhanced.durationMs,
          appliedRuleCount: assembled.enabledCount,
        },
      });
    } catch (err: any) {
      return sendCoverEnhanceError(
        res,
        err,
        "A apărut o eroare la îmbunătățirea AI a pozei de copertă."
      );
    }
  };
}

/**
 * POST /api/properties/enhance-cover-ai/batch
 * Submits ONLY the property cover photo to Gemini Batch API (-50% discount).
 */
export function createSubmitCoverBatchAiHandler(uploadsDir: string) {
  return async (req: Request, res: Response) => {
    try {
      const verifiedTenantId = req.tenantContext!.tenantId;
      const userId = req.authUser?.uid || req.tenantContext?.userId || "authenticated_user";
      const propertyId = sanitizePropertyId(req.body?.propertyId);
      const coverImage =
        typeof req.body?.coverImage === "string" ? req.body.coverImage.trim() : "";

      if (!coverImage) {
        return res.status(400).json({
          success: false,
          error: {
            code: "MISSING_COVER_IMAGE",
            message: "Fotografia de copertă lipsește.",
          },
        });
      }

      const loaded = await loadCoverImageForTenant({
        coverImageUrl: coverImage,
        uploadsDir,
        verifiedTenantId,
        propertyId,
      });

      const agencyPhotoRecord =
        await AutomationConfigRepository.getPhotoConfigByTenantIdAsync(verifiedTenantId);
      const assembled = buildDynamicPhotoEnhancementPrompt(agencyPhotoRecord.photoConfig);

      const actor = resolveAiActorFromRequest(req);
      const record = await submitCoverBatchJobWithGemini({
        uploadsDir,
        inputBuffer: loaded.buffer,
        tenantId: verifiedTenantId,
        propertyId: loaded.targetEntityId,
        userId,
        actor,
        originalCoverUrl: coverImage,
        prompt: assembled.prompt,
      });

      return res.status(202).json({
        success: true,
        data: {
          jobId: record.jobId,
          status: record.status,
          rawState: record.rawState,
          model: record.model,
          aspectRatio: record.aspectRatio,
          originalCoverUrl: record.originalCoverUrl,
          createdAt: record.createdAt,
          appliedRuleCount: assembled.enabledCount,
        },
      });
    } catch (err: any) {
      return sendCoverEnhanceError(
        res,
        err,
        "A apărut o eroare la trimiterea pozei de copertă în coada Batch."
      );
    }
  };
}

/**
 * GET /api/properties/enhance-cover-ai/batch/:jobId
 * Verifies tenant ownership, polls Gemini Batch API, and stores the 1024px result once ready.
 */
export function createPollCoverBatchAiHandler(uploadsDir: string) {
  return async (req: Request, res: Response) => {
    try {
      const verifiedTenantId = req.tenantContext!.tenantId;
      const jobId = typeof req.params?.jobId === "string" ? req.params.jobId.trim() : "";

      if (!jobId || !/^[a-zA-Z0-9-]{8,80}$/.test(jobId)) {
        return res.status(400).json({
          success: false,
          error: {
            code: "INVALID_BATCH_JOB_ID",
            message: "Identificatorul job-ului Batch este invalid.",
          },
        });
      }

      const record = getStoredCoverBatchJob(uploadsDir, jobId, verifiedTenantId);
      if (!record) {
        return res.status(404).json({
          success: false,
          error: {
            code: "BATCH_JOB_NOT_FOUND",
            message: "Job-ul Batch nu a fost găsit sau aparține altei agenții.",
          },
        });
      }

      // Already finalized earlier — return cached result idempotently
      if (record.status === "succeeded" && record.enhancedUrl) {
        return res.json({
          success: true,
          data: {
            jobId: record.jobId,
            status: "succeeded",
            rawState: record.rawState,
            model: record.model,
            originalCoverUrl: record.originalCoverUrl,
            enhancedCoverUrl: record.enhancedUrl,
            width: record.width,
            height: record.height,
            createdAt: record.createdAt,
            updatedAt: record.updatedAt,
          },
        });
      }

      if (record.status === "failed") {
        return res.json({
          success: true,
          data: {
            jobId: record.jobId,
            status: "failed",
            rawState: record.rawState,
            errorMessage: record.errorMessage || "Job-ul Batch a eșuat.",
            originalCoverUrl: record.originalCoverUrl,
            createdAt: record.createdAt,
            updatedAt: record.updatedAt,
          },
        });
      }

      const polled = await pollCoverBatchJobWithGemini({
        batchName: record.batchName,
        tenantId: verifiedTenantId,
        actor: {
          tenantId: record.tenantId,
          agencyName: record.agencyName,
          agentUserId: record.userId,
          agentName: record.agentName,
          agentEmail: record.agentEmail,
        },
        propertyId: record.propertyId,
        promptChars: record.promptChars,
      });

      const nowIso = new Date().toISOString();

      if (polled.status === "succeeded" && polled.imageBuffer) {
        const enhancedUrl = await persistEnhancedCoverBuffer({
          buffer: polled.imageBuffer,
          mimeType: polled.mimeType || "image/jpeg",
          tenantId: verifiedTenantId,
          propertyId: record.propertyId,
          userId: record.userId,
          tag: "batch",
        });

        const updated = upsertStoredCoverBatchJob(uploadsDir, {
          ...record,
          status: "succeeded",
          rawState: polled.rawState,
          enhancedUrl,
          width: polled.width,
          height: polled.height,
          updatedAt: nowIso,
        });

        if (record.propertyId !== "unassigned") {
          invalidateEntityPublicShareCaches([record.propertyId], verifiedTenantId);
        }

        return res.json({
          success: true,
          data: {
            jobId: updated.jobId,
            status: "succeeded",
            rawState: updated.rawState,
            model: updated.model,
            originalCoverUrl: updated.originalCoverUrl,
            enhancedCoverUrl: updated.enhancedUrl,
            width: updated.width,
            height: updated.height,
            createdAt: updated.createdAt,
            updatedAt: updated.updatedAt,
          },
        });
      }

      const updated = upsertStoredCoverBatchJob(uploadsDir, {
        ...record,
        status: polled.status,
        rawState: polled.rawState,
        errorMessage: polled.errorMessage,
        updatedAt: nowIso,
      });

      return res.json({
        success: true,
        data: {
          jobId: updated.jobId,
          status: updated.status,
          rawState: updated.rawState,
          model: updated.model,
          originalCoverUrl: updated.originalCoverUrl,
          errorMessage: updated.errorMessage,
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
        },
      });
    } catch (err: any) {
      return sendCoverEnhanceError(
        res,
        err,
        "A apărut o eroare la verificarea statusului Batch pentru poza de copertă."
      );
    }
  };
}
