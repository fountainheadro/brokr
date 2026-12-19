import crypto from "crypto";
import fs from "fs";
import path from "path";
import { GoogleGenAI, JobState } from "@google/genai";
import { loadSharp } from "../utils/utl_lazy-native";
import { DailyQuotaTracker } from "../monitoring/svc_daily-quota-tracker";
import { TelemetryCollectorService } from "../../src/core/telemetry/svc_telemetry-collector";
import { AiUsageEventRepository } from "../../src/core/telemetry/repo_ai-usage-events";
import type { AiUsageActor } from "../../src/core/telemetry/typ_ai-usage-events";
import { logger } from "../../src/core/logger/logger";

export const GEMINI_COVER_IMAGE_MODEL = "gemini-3.1-flash-lite-image";
export const COVER_OUTPUT_MAX_LONGEST_SIDE_PX = 1024;
const COVER_INPUT_MAX_LONGEST_SIDE_PX = 1600;

export const ARCHITECTURAL_COVER_RETOUCH_PROMPT = `Act as an elite architectural and luxury real-estate photo retoucher. Transform this raw, low-light smartphone photo into a crisp, bright, magazine-grade real-estate listing photograph while keeping the property 100% authentic and truthful for real in-person viewings.

1. STRICT STRUCTURAL & FACTUAL PRESERVATION (DO NOT VIOLATE)
- Preserve the exact room architecture, dimensions, walls, ceiling height, windows, window frames/materials, doors, radiators, outlets, light fixtures, flooring material/color/grain, tile patterns, cabinetry, and existing furniture shapes and placements.
- STRICT ZERO-ADDITION & NO-HALLUCINATION RULE (NON-NEGOTIABLE): NEVER add, invent, or hallucinate ANY object, decoration, furniture piece, or architectural element that does not exist in the original photo—strictly forbid adding windows, doors, wall openings (zero tolerance), chairs, tables, vases, flowers, plants, framed photos/art, lamps, rugs, cushions, or any new props.
- STRICT CAMERA, ANGLE & PERSPECTIVE LOCK (NO EXCEPTION): Do NOT change the camera viewpoint, angle, elevation/height, tilt, pitch, roll, zoom level, focal length, framing/crop, perspective angle, or perspective acuteness in any way—NO EXCEPTION. Maintain exact 1:1 geometric alignment with the original photograph.
- STRICT FURNITURE SHAPE, FIXTURE DETAILS & INTENTIONAL COVERS PRESERVATION: Preserve the exact geometric shape, silhouette, corners, edges, dimensions, legs, seams, rims, lids, colors, textures, and functional utility hardware of every furniture piece, sanitary fixture, and fixed accessory—NEVER morph, reshape, recolor, or "normalize" any item. No matter how improbable, two-tone, mismatched, or unusual a furniture piece or accessory looks (e.g., a half-white / half-pink toilet lid or mismatched doors/finishes), ALWAYS keep its exact original colors, texture, and shape intact (and a square/rectangular table must remain square/rectangular, never turned round/oval). NEVER remove permanent plumbing pipes, toilet cistern water supply hoses, under-sink pipes, valves, or shower hoses as "cables", and NEVER erase real structural contours/seams (such as the visible inner lip/rim of a closed toilet lid) as "extra lines". NEVER remove intentional home textiles or furniture covers such as tablecloths/table covers, table runners, chair/sofa covers, fitted bedsheets, curtains, or rugs.
- STRICT LOCAL PATTERN & EMPTY-BACKGROUND CONTINUATION (EDGE EXTENSION & INPAINTING): If minor edge extension (due to aspect-ratio matching) or decluttering inpainting must fill any area of furniture, shelving, cabinetry, walls, niches, tiles, or flooring, ALWAYS seamlessly continue ONLY the immediately adjacent known pattern—NEVER invent new elements or copy a different section from elsewhere (e.g., if a unit has open shelves on top and closed doors on the bottom, extending upward must continue the adjacent open shelves—never add doors). When removing clothes or clutter covering a wall or recessed niche, fill the revealed space strictly with the plain empty continuous vertical wall / empty niche back wall—NEVER invent shelves, ledges, or compartments.
- STRICT MATERIAL, COLOR & TEXTURE FIDELITY: Faithfully keep the true original color, hue, finish, plank direction, width, and texture of the floor, walls, ceiling, structural beams, pillars/columns, soffits, doors, window materials, and all furniture/fixtures/accessories. Never darken, recolor, or re-texture surfaces (e.g., light golden/honey wood flooring must remain light golden/honey wood, not dark brown walnut). Even when an architectural element OR a furniture piece/fixture/accessory has an unusual, bold, two-tone, or seemingly improbable color or pattern (e.g., a red/burgundy ceiling beam in a white kitchen, or a half-white/half-pink toilet seat lid), keep that exact color, texture, and shape 100% intact no matter what—NEVER repaint, whiten, blend, or unify it. Adjust tones ONLY subtly and proportionally to match the room's overall lighting and white-balance adjustments.
- NEVER renovate, modernize, replace, or invent structural elements, appliances, or furniture. A buyer walking into this room must immediately recognize it as the exact same space.

2. PROFESSIONAL ARCHITECTURAL LIGHTING & COLOR GRADING
- Lift dark, muddy shadows naturally as if shot with balanced softbox fill light plus bright overcast daylight entering through the windows.
- Neutralize harsh yellow/orange tungsten casts, sickly green fluorescent tints, and heavy blue shadow casts so genuinely white walls and ceilings look clean and true-to-life (neutral warm-daylight balance, ~5200K), without shifting or whitening the inherent color of wood floors, colored beams, pillars, painted accent walls, or window frames.
- Apply subtle, natural HDR window pull: recover blown-out window highlights so outdoor views/light look soft and airy without gray halos around window frames.
- Keep wood tones, fabrics, and painted walls faithful to their original hues and textures—adjusting brightness/tones gently in harmony with the scene's light, never oversaturated, never artificial neon, never darkened or flat.

3. OPTICAL QUALITY & SHARPNESS (OPTIMIZED FOR 1024PX)
- Preserve the exact original camera geometry, tilt, zoom, and perspective angle (do not re-angle, re-tilt, zoom, or alter perspective acuteness).
- Remove low-light digital grain, color blotching, JPEG compression blocks, motion blur, and phone lens haze.
- Restore crisp, realistic micro-texture on wood grain, tiles, plaster, and textiles with clean edge acutance tuned for sharp 1024px web display—zero sharpening halos, zero waxy/plastic AI smoothing.

4. LIGHT TIDYING & DECLUTTERING (OPTIONAL — REMOVE ONLY LOOSE CLUTTER)
- Remove small everyday clutter and personal items: loose electrical cables/chargers (NEVER plumbing pipes or water supply hoses), plastic bags, stray clothes, shoes, dishes on counters, toiletries/sponges/shampoo bottles, trash bins, laundry drying racks, cleaning supplies, magnets/papers on fridges, and stray pet items.
- Gently smooth wrinkled bedsheets/blankets/tablecloths and straighten crooked cushions, chairs, rugs, or curtains—NEVER remove tablecloths/table covers, furniture covers, fitted linens, curtains, or rugs.
- Remove any camera timestamps, phone reflections in mirrors, or accidental people/fingers.
- When removing clutter covering a wall or niche, leave the revealed area as a plain empty continuous wall—NEVER invent shelves or fixtures. Do NOT remove permanent furniture, plumbing hoses/pipes, fixture seams/rims (e.g. closed toilet lid lip), or hide real damage/defects on walls or floors, NEVER alter any furniture piece's shape (e.g. square vs round), and NEVER add replacement decor/objects.

5. OUTPUT STYLE
- Photorealistic real-estate photography matching the exact original lens, framing, camera angle, elevation, tilt, zoom, and perspective—sharp front-to-back.
- Natural, inviting, spotless, and bright—never CGI, never glossy-plastic, never over-processed HDR.`;

export type SupportedCoverAspectRatio =
  | "1:1"
  | "2:3"
  | "3:2"
  | "3:4"
  | "4:3"
  | "9:16"
  | "16:9";

export class GeminiCoverEnhanceError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 502, code = "GEMINI_COVER_ENHANCE_ERROR") {
    super(message);
    this.name = "GeminiCoverEnhanceError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface CoverEnhanceResult {
  buffer: Buffer;
  mimeType: string;
  width: number;
  height: number;
  aspectRatio: SupportedCoverAspectRatio;
  model: string;
  durationMs: number;
}

export type CoverBatchJobStatus = "pending" | "running" | "succeeded" | "failed";

export interface CoverBatchJobRecord {
  jobId: string;
  tenantId: string;
  agencyName?: string;
  propertyId: string;
  userId: string;
  agentName?: string;
  agentEmail?: string;
  promptChars?: number;
  originalCoverUrl: string;
  batchName: string;
  model: string;
  aspectRatio: SupportedCoverAspectRatio;
  status: CoverBatchJobStatus;
  rawState?: string;
  enhancedUrl?: string;
  width?: number;
  height?: number;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

const ASPECT_RATIO_CANDIDATES: Array<{ label: SupportedCoverAspectRatio; ratio: number }> = [
  { label: "1:1", ratio: 1 },
  { label: "4:3", ratio: 4 / 3 },
  { label: "3:4", ratio: 3 / 4 },
  { label: "3:2", ratio: 3 / 2 },
  { label: "2:3", ratio: 2 / 3 },
  { label: "16:9", ratio: 16 / 9 },
  { label: "9:16", ratio: 9 / 16 },
];

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new GeminiCoverEnhanceError(
      "Cheia API Gemini (GEMINI_API_KEY) nu este configurată pe server.",
      500,
      "GEMINI_API_KEY_MISSING"
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function isCreditsDepletedError(status: number, rawLower: string): boolean {
  return (
    status === 402 ||
    rawLower.includes("prepayment credits") ||
    rawLower.includes("credits are depleted") ||
    rawLower.includes("insufficient credits")
  );
}

function isHardZeroQuotaError(rawLower: string): boolean {
  return (
    rawLower.includes("limit: 0") ||
    rawLower.includes("free_tier") ||
    rawLower.includes("free tier") ||
    rawLower.includes("billing")
  );
}

function classifyCoverGeminiError(err: any): GeminiCoverEnhanceError {
  if (err instanceof GeminiCoverEnhanceError) return err;
  const status = Number(err?.status || err?.statusCode || err?.code || 0);
  const rawMsg = String(err?.message || err || "Unknown Gemini error");
  const lower = rawMsg.toLowerCase();

  if (isCreditsDepletedError(status, lower)) {
    return new GeminiCoverEnhanceError(
      "Creditele preplătite Google AI Studio (Gemini) sunt epuizate (HTTP 402). Alimentați soldul în Google AI Studio Billing (https://aistudio.google.com/billing).",
      402,
      "GEMINI_CREDITS_DEPLETED"
    );
  }
  if (status === 403 || (status === 400 && (lower.includes("api key") || lower.includes("api_key_invalid")))) {
    return new GeminiCoverEnhanceError(
      "Cheia API Gemini este invalidă sau nu are permisiuni pentru editarea de imagini.",
      403,
      "GEMINI_API_KEY_INVALID"
    );
  }
  if (
    status === 429 ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  ) {
    if (isHardZeroQuotaError(lower)) {
      return new GeminiCoverEnhanceError(
        "Modelul Gemini de generare imagini nu are cotă activă pe cheia curentă (limită 0 / necesită facturare activă în Google AI Studio / Settings > Secrets).",
        429,
        "GEMINI_IMAGE_QUOTA_ZERO"
      );
    }
    return new GeminiCoverEnhanceError(
      "Limita de solicitări Gemini a fost atinsă temporar. Reîncercați peste câteva momente.",
      429,
      "GEMINI_QUOTA_EXCEEDED"
    );
  }
  if (status === 404 || lower.includes("not_found")) {
    return new GeminiCoverEnhanceError(
      "Modelul Gemini pentru editarea imaginii de copertă nu este disponibil momentan.",
      502,
      "GEMINI_MODEL_NOT_FOUND"
    );
  }
  return new GeminiCoverEnhanceError(
    `Îmbunătățirea AI a pozei de copertă a eșuat: ${rawMsg.slice(0, 220)}`,
    502,
    "GEMINI_UPSTREAM_ERROR"
  );
}

function isRetryableCoverGeminiError(err: any): boolean {
  const status = Number(err?.status || err?.statusCode || err?.code || 0);
  const rawMsg = String(err?.message || err || "").toLowerCase();
  if (isCreditsDepletedError(status, rawMsg) || isHardZeroQuotaError(rawMsg)) {
    return false;
  }
  if (
    status === 429 ||
    status === 503 ||
    status === 500 ||
    status === 504 ||
    rawMsg.includes("resource_exhausted") ||
    rawMsg.includes("rate limit") ||
    rawMsg.includes("temporarily unavailable") ||
    rawMsg.includes("overloaded")
  ) {
    return true;
  }
  return false;
}

function parseCoverRetryDelayMs(err: any, attempt: number): number {
  const raw = String(err?.message || "");
  const secMatch = raw.match(/retry(?:Delay| in)\s*[:=]?\s*"?(\d+(?:\.\d+)?)s/i);
  if (secMatch) {
    const parsedMs = Math.ceil(parseFloat(secMatch[1]) * 1000);
    if (Number.isFinite(parsedMs) && parsedMs > 0) {
      return Math.min(6000, Math.max(1200, parsedMs));
    }
  }
  const baseMs = attempt === 0 ? 1800 : 3800;
  const jitter = Math.floor(Math.random() * 450);
  return baseMs + jitter;
}

export function resolveClosestAspectRatio(width: number, height: number): SupportedCoverAspectRatio {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return "4:3";
  }
  const actual = width / height;
  let best = ASPECT_RATIO_CANDIDATES[1]; // default 4:3
  let bestDiff = Infinity;
  for (const candidate of ASPECT_RATIO_CANDIDATES) {
    const diff = Math.abs(Math.log(actual / candidate.ratio));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = candidate;
    }
  }
  return best.label;
}

async function prepareInputImageForGemini(inputBuffer: Buffer): Promise<{
  base64: string;
  mimeType: "image/jpeg";
  aspectRatio: SupportedCoverAspectRatio;
}> {
  const sharp = await loadSharp();
  const normalized = await sharp(inputBuffer, { failOn: "none" })
    .rotate()
    .toColorspace("srgb")
    .resize({
      width: COVER_INPUT_MAX_LONGEST_SIDE_PX,
      height: COVER_INPUT_MAX_LONGEST_SIDE_PX,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 92 })
    .toBuffer({ resolveWithObject: true });

  const width = normalized.info.width || 1200;
  const height = normalized.info.height || 900;
  return {
    base64: normalized.data.toString("base64"),
    mimeType: "image/jpeg",
    aspectRatio: resolveClosestAspectRatio(width, height),
  };
}

export async function normalizeEnhancedCoverTo1024(rawImageBuffer: Buffer): Promise<{
  buffer: Buffer;
  mimeType: "image/jpeg";
  width: number;
  height: number;
}> {
  const sharp = await loadSharp();
  const out = await sharp(rawImageBuffer, { failOn: "none" })
    .rotate()
    .toColorspace("srgb")
    .resize({
      width: COVER_OUTPUT_MAX_LONGEST_SIDE_PX,
      height: COVER_OUTPUT_MAX_LONGEST_SIDE_PX,
      fit: "inside",
      withoutEnlargement: true,
      kernel: sharp.kernel.lanczos3,
    })
    .sharpen({ sigma: 0.55, m1: 0.4, m2: 1.15 })
    .jpeg({ quality: 94, chromaSubsampling: "4:4:4", mozjpeg: true })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: out.data,
    mimeType: "image/jpeg",
    width: out.info.width || COVER_OUTPUT_MAX_LONGEST_SIDE_PX,
    height: out.info.height || COVER_OUTPUT_MAX_LONGEST_SIDE_PX,
  };
}

function extractImageBase64FromInteraction(interaction: any): string | null {
  if (typeof interaction?.output_image?.data === "string" && interaction.output_image.data.trim()) {
    return interaction.output_image.data.trim();
  }
  const outputs = Array.isArray(interaction?.outputs) ? interaction.outputs : [];
  for (const item of outputs) {
    if (item?.type === "image" && typeof item?.data === "string" && item.data.trim()) {
      return item.data.trim();
    }
  }
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  for (const step of steps) {
    const content = Array.isArray(step?.content) ? step.content : [];
    for (const block of content) {
      if (block?.type === "image" && typeof block?.data === "string" && block.data.trim()) {
        return block.data.trim();
      }
    }
  }
  return null;
}

function extractImageBase64FromGenerateResponse(responseObj: any): string | null {
  const candidates = Array.isArray(responseObj?.candidates) ? responseObj.candidates : [];
  for (const candidate of candidates) {
    const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
    for (const part of parts) {
      const data = part?.inlineData?.data || part?.inline_data?.data;
      if (typeof data === "string" && data.trim()) {
        return data.trim();
      }
    }
  }
  return null;
}

/**
 * Real-time Gemini cover enhancement using `ai.interactions.create` + `gemini-3.1-flash-lite-image`.
 * Enforces max 1024px longest side on output.
 */
export async function enhanceCoverPhotoWithGemini(params: {
  inputBuffer: Buffer;
  tenantId?: string;
  actor?: AiUsageActor;
  propertyId?: string;
  prompt?: string;
}): Promise<CoverEnhanceResult> {
  const startedAt = Date.now();
  const ai = getGeminiClient();
  const prepared = await prepareInputImageForGemini(params.inputBuffer);
  const effectivePrompt =
    typeof params.prompt === "string" && params.prompt.trim()
      ? params.prompt.trim()
      : ARCHITECTURAL_COVER_RETOUCH_PROMPT;
  const actor: AiUsageActor | null = params.actor
    ? params.actor
    : params.tenantId
      ? { tenantId: params.tenantId }
      : null;

  const maxAttempts = 3; // initial + up to 2 gentle retries on transient 429/503 spikes
  let lastErr: any = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_COVER_IMAGE_MODEL,
        input: [
          { type: "image", data: prepared.base64, mime_type: prepared.mimeType },
          { type: "text", text: effectivePrompt },
        ],
        response_format: {
          type: "image",
          aspect_ratio: prepared.aspectRatio,
        },
        store: false,
      });

      const imageBase64 = extractImageBase64FromInteraction(interaction);
      if (!imageBase64) {
        throw new GeminiCoverEnhanceError(
          "Modelul Gemini nu a returnat nicio imagine procesată pentru copertă.",
          502,
          "GEMINI_EMPTY_IMAGE_OUTPUT"
        );
      }

      const rawOutputBuffer = Buffer.from(imageBase64, "base64");
      const normalized = await normalizeEnhancedCoverTo1024(rawOutputBuffer);
      const durationMs = Date.now() - startedAt;

      try {
        DailyQuotaTracker.recordGeminiResponse({
          model: GEMINI_COVER_IMAGE_MODEL,
          response: interaction as any,
          fallbackPromptChars: effectivePrompt.length + 1200,
          fallbackOutputChars: 1290 * 4,
        });
        if (params.tenantId) {
          TelemetryCollectorService.recordGeminiResponseForTenant({
            tenantId: params.tenantId,
            model: GEMINI_COVER_IMAGE_MODEL,
            response: interaction as any,
            fallbackPromptChars: effectivePrompt.length + 1200,
            fallbackOutputChars: 1290 * 4,
          });
        }
        if (actor) {
          AiUsageEventRepository.recordFromGeminiResponse({
            featureId: "cover_photo_ai",
            actor,
            model: GEMINI_COVER_IMAGE_MODEL,
            response: interaction as any,
            isBatch: false,
            fallbackPromptChars: effectivePrompt.length + 1200,
            isImageOutput: true,
            propertyId: params.propertyId,
            durationMs,
          });
        }
      } catch {
        // Telemetry is non-fatal
      }

      return {
        buffer: normalized.buffer,
        mimeType: normalized.mimeType,
        width: normalized.width,
        height: normalized.height,
        aspectRatio: prepared.aspectRatio,
        model: GEMINI_COVER_IMAGE_MODEL,
        durationMs,
      };
    } catch (err: any) {
      lastErr = err;
      if (attempt < maxAttempts - 1 && isRetryableCoverGeminiError(err)) {
        const delayMs = parseCoverRetryDelayMs(err, attempt);
        logger.warn(
          `[CoverAI] Transient Gemini limit/error on attempt ${attempt + 1}/${maxAttempts}, retrying in ${delayMs}ms: ${String(err?.message || err).slice(0, 180)}`,
          { module: "media" }
        );
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      break;
    }
  }

  const classified = classifyCoverGeminiError(lastErr);
  const upstreamSnippet = String(lastErr?.message || "").replace(/\s+/g, " ").trim().slice(0, 140);
  const logErrorMessage =
    upstreamSnippet && !classified.message.includes(upstreamSnippet)
      ? `${classified.message} (${upstreamSnippet})`
      : classified.message;
  logger.warn(`[CoverAI] Real-time enhance failed: ${String(lastErr?.message || lastErr).slice(0, 260)}`, {
    module: "media",
  });
  if (actor) {
    try {
      AiUsageEventRepository.record({
        featureId: "cover_photo_ai",
        actor,
        model: GEMINI_COVER_IMAGE_MODEL,
        isBatch: false,
        promptTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        status: classified.statusCode === 429 ? "rate_limited" : "error",
        errorCode: classified.code,
        errorMessage: logErrorMessage,
        httpStatus: classified.statusCode,
        propertyId: params.propertyId,
        durationMs: Date.now() - startedAt,
      });
    } catch {
      // Telemetry is non-fatal
    }
  }
  throw classified;
}

// ---------------------------------------------------------------------------
// Tenant-Scoped Batch Job Persistence (disk-backed JSON ledger inside uploadsDir)
// ---------------------------------------------------------------------------

const MAX_STORED_BATCH_JOBS = 500;
const BATCH_STORE_FILENAME = ".cover-ai-batch-jobs.json";
const inMemoryBatchJobs = new Map<string, CoverBatchJobRecord>();
let batchStoreLoadedPath: string | null = null;

function ensureBatchStoreLoaded(uploadsDir: string): string {
  const storePath = path.join(uploadsDir, BATCH_STORE_FILENAME);
  if (batchStoreLoadedPath === storePath) return storePath;
  try {
    if (fs.existsSync(storePath)) {
      const raw = fs.readFileSync(storePath, "utf8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        inMemoryBatchJobs.clear();
        for (const item of parsed) {
          if (item && typeof item.jobId === "string" && typeof item.tenantId === "string") {
            inMemoryBatchJobs.set(item.jobId, item as CoverBatchJobRecord);
          }
        }
      }
    }
  } catch (err: any) {
    logger.warn(`[CoverAI] Could not load batch job store: ${err?.message || err}`, {
      module: "media",
    });
  }
  batchStoreLoadedPath = storePath;
  return storePath;
}

function flushBatchStore(uploadsDir: string): void {
  const storePath = ensureBatchStoreLoaded(uploadsDir);
  try {
    const entries = Array.from(inMemoryBatchJobs.values())
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, MAX_STORED_BATCH_JOBS);

    if (inMemoryBatchJobs.size > MAX_STORED_BATCH_JOBS) {
      inMemoryBatchJobs.clear();
      for (const item of entries) {
        inMemoryBatchJobs.set(item.jobId, item);
      }
    }

    const tmpPath = `${storePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(entries, null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmpPath, storePath);
  } catch (err: any) {
    logger.warn(`[CoverAI] Could not persist batch job store: ${err?.message || err}`, {
      module: "media",
    });
  }
}

export function getStoredCoverBatchJob(
  uploadsDir: string,
  jobId: string,
  tenantId: string
): CoverBatchJobRecord | null {
  ensureBatchStoreLoaded(uploadsDir);
  const record = inMemoryBatchJobs.get(jobId);
  if (!record || record.tenantId !== tenantId) return null;
  return record;
}

export function upsertStoredCoverBatchJob(
  uploadsDir: string,
  record: CoverBatchJobRecord
): CoverBatchJobRecord {
  ensureBatchStoreLoaded(uploadsDir);
  inMemoryBatchJobs.set(record.jobId, record);
  flushBatchStore(uploadsDir);
  return record;
}

/**
 * Submits a Gemini Batch API (50% discount) job for the cover photo only.
 */
export async function submitCoverBatchJobWithGemini(params: {
  uploadsDir: string;
  inputBuffer: Buffer;
  tenantId: string;
  propertyId: string;
  userId: string;
  actor?: AiUsageActor;
  originalCoverUrl: string;
  prompt?: string;
}): Promise<CoverBatchJobRecord> {
  const ai = getGeminiClient();
  const prepared = await prepareInputImageForGemini(params.inputBuffer);
  const effectivePrompt =
    typeof params.prompt === "string" && params.prompt.trim()
      ? params.prompt.trim()
      : ARCHITECTURAL_COVER_RETOUCH_PROMPT;

  try {
    const batchJob = await ai.batches.create({
      model: GEMINI_COVER_IMAGE_MODEL,
      src: [
        {
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType: prepared.mimeType,
                    data: prepared.base64,
                  },
                },
                { text: effectivePrompt },
              ],
            },
          ],
          config: {
            responseModalities: ["IMAGE"],
            imageConfig: {
              aspectRatio: prepared.aspectRatio,
            },
          },
        },
      ],
      config: {
        displayName: `cover-ai-${params.propertyId.slice(0, 24)}-${Date.now()}`,
      },
    });

    const batchName = typeof batchJob?.name === "string" ? batchJob.name.trim() : "";
    if (!batchName) {
      throw new GeminiCoverEnhanceError(
        "Gemini Batch API nu a returnat un identificator valid pentru job.",
        502,
        "GEMINI_BATCH_NO_NAME"
      );
    }

    const nowIso = new Date().toISOString();
    const record: CoverBatchJobRecord = {
      jobId: crypto.randomUUID(),
      tenantId: params.tenantId,
      agencyName: params.actor?.agencyName,
      propertyId: params.propertyId,
      userId: params.userId,
      agentName: params.actor?.agentName,
      agentEmail: params.actor?.agentEmail,
      promptChars: effectivePrompt.length,
      originalCoverUrl: params.originalCoverUrl,
      batchName,
      model: GEMINI_COVER_IMAGE_MODEL,
      aspectRatio: prepared.aspectRatio,
      status: mapGeminiJobState(batchJob.state),
      rawState: batchJob.state ? String(batchJob.state) : undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    upsertStoredCoverBatchJob(params.uploadsDir, record);
    return record;
  } catch (err: any) {
    const classified = classifyCoverGeminiError(err);
    logger.warn(`[CoverAI] Batch submit failed: ${String(err?.message || err).slice(0, 260)}`, {
      module: "media",
    });
    try {
      AiUsageEventRepository.record({
        featureId: "cover_photo_batch",
        actor: params.actor || {
          tenantId: params.tenantId,
          agentUserId: params.userId,
        },
        model: GEMINI_COVER_IMAGE_MODEL,
        isBatch: true,
        promptTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        status: classified.statusCode === 429 ? "rate_limited" : "error",
        errorCode: classified.code,
        errorMessage: classified.message,
        httpStatus: classified.statusCode,
        propertyId: params.propertyId,
      });
    } catch {
      // Telemetry is non-fatal
    }
    throw classified;
  }
}

function mapGeminiJobState(state: JobState | string | undefined): CoverBatchJobStatus {
  const normalized = String(state || "").toUpperCase();
  if (normalized === JobState.JOB_STATE_SUCCEEDED || normalized === "JOB_STATE_SUCCEEDED") {
    return "succeeded";
  }
  if (
    normalized === JobState.JOB_STATE_FAILED ||
    normalized === JobState.JOB_STATE_CANCELLED ||
    normalized === JobState.JOB_STATE_EXPIRED ||
    normalized === "JOB_STATE_FAILED" ||
    normalized === "JOB_STATE_CANCELLED" ||
    normalized === "JOB_STATE_EXPIRED"
  ) {
    return "failed";
  }
  if (normalized === JobState.JOB_STATE_RUNNING || normalized === "JOB_STATE_RUNNING") {
    return "running";
  }
  return "pending";
}

export interface PollCoverBatchResult {
  status: CoverBatchJobStatus;
  rawState?: string;
  imageBuffer?: Buffer;
  mimeType?: string;
  width?: number;
  height?: number;
  errorMessage?: string;
}

/**
 * Checks Gemini Batch API status for an existing job and extracts + normalizes
 * the 1024px output image once `JOB_STATE_SUCCEEDED`.
 */
export async function pollCoverBatchJobWithGemini(params: {
  batchName: string;
  tenantId?: string;
  actor?: AiUsageActor;
  propertyId?: string;
  promptChars?: number;
}): Promise<PollCoverBatchResult> {
  const ai = getGeminiClient();
  try {
    const batchJob = await ai.batches.get({ name: params.batchName });
    const status = mapGeminiJobState(batchJob.state);
    const rawState = batchJob.state ? String(batchJob.state) : undefined;

    if (status === "pending" || status === "running") {
      return { status, rawState };
    }

    if (status === "failed") {
      const errMsg =
        batchJob.error?.message ||
        `Job-ul Batch Gemini s-a încheiat cu starea ${rawState || "FAILED"}.`;
      const actor = params.actor || (params.tenantId ? { tenantId: params.tenantId } : null);
      if (actor) {
        try {
          AiUsageEventRepository.record({
            featureId: "cover_photo_batch",
            actor,
            model: GEMINI_COVER_IMAGE_MODEL,
            isBatch: true,
            promptTokens: 0,
            outputTokens: 0,
            costUsd: 0,
            status: errMsg.toLowerCase().includes("quota") || errMsg.toLowerCase().includes("resource_exhausted")
              ? "rate_limited"
              : "error",
            errorCode: rawState || "GEMINI_BATCH_FAILED",
            errorMessage: errMsg,
            propertyId: params.propertyId,
          });
        } catch {
          // non-fatal
        }
      }
      return { status: "failed", rawState, errorMessage: errMsg };
    }

    // Succeeded: extract generated image + usageMetadata from inlinedResponses first
    let imageBase64: string | null = null;
    let rawGeminiResponse: any = null;
    const inlined = batchJob.dest?.inlinedResponses;
    if (Array.isArray(inlined) && inlined.length > 0) {
      const first = inlined[0];
      if (first?.error?.message) {
        const actor = params.actor || (params.tenantId ? { tenantId: params.tenantId } : null);
        if (actor) {
          try {
            const msg = String(first.error.message);
            AiUsageEventRepository.record({
              featureId: "cover_photo_batch",
              actor,
              model: GEMINI_COVER_IMAGE_MODEL,
              isBatch: true,
              promptTokens: 0,
              outputTokens: 0,
              costUsd: 0,
              status: msg.toLowerCase().includes("quota") || msg.toLowerCase().includes("resource_exhausted")
                ? "rate_limited"
                : "error",
              errorCode: "GEMINI_BATCH_ITEM_FAILED",
              errorMessage: msg,
              propertyId: params.propertyId,
            });
          } catch {
            // non-fatal
          }
        }
        return {
          status: "failed",
          rawState,
          errorMessage: first.error.message,
        };
      }
      rawGeminiResponse = first?.response || null;
      imageBase64 = extractImageBase64FromGenerateResponse(rawGeminiResponse);
    }

    // Fallback if Gemini wrote output to a JSONL file resource
    if (!imageBase64 && typeof batchJob.dest?.fileName === "string" && batchJob.dest.fileName.trim()) {
      const apiKey = (process.env.GEMINI_API_KEY || "").trim();
      const fileResName = batchJob.dest.fileName.trim().replace(/^\/+/, "");
      const dlUrl = `https://generativelanguage.googleapis.com/download/v1beta/${fileResName}:download?alt=media`;
      const dlRes = await fetch(dlUrl, {
        headers: {
          "x-goog-api-key": apiKey,
          "User-Agent": "aistudio-build",
        },
      });
      if (dlRes.ok) {
        const text = await dlRes.text();
        const firstLine = text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find(Boolean);
        if (firstLine) {
          const parsedLine = JSON.parse(firstLine);
          rawGeminiResponse = parsedLine?.response || parsedLine;
          imageBase64 = extractImageBase64FromGenerateResponse(rawGeminiResponse);
        }
      }
    }

    if (!imageBase64) {
      return {
        status: "failed",
        rawState,
        errorMessage: "Job-ul Batch s-a finalizat, dar nu conține o imagine generată validă.",
      };
    }

    const rawBuf = Buffer.from(imageBase64, "base64");
    const normalized = await normalizeEnhancedCoverTo1024(rawBuf);
    const fallbackPromptChars =
      (params.promptChars || ARCHITECTURAL_COVER_RETOUCH_PROMPT.length) + 1200;

    try {
      if (params.tenantId) {
        TelemetryCollectorService.recordGeminiResponseForTenant({
          tenantId: params.tenantId,
          model: GEMINI_COVER_IMAGE_MODEL,
          response: rawGeminiResponse || {},
          fallbackPromptChars,
          fallbackOutputChars: 1290 * 4,
        });
      }
      const actor = params.actor || (params.tenantId ? { tenantId: params.tenantId } : null);
      if (actor) {
        AiUsageEventRepository.recordFromGeminiResponse({
          featureId: "cover_photo_batch",
          actor,
          model: GEMINI_COVER_IMAGE_MODEL,
          response: rawGeminiResponse || {},
          isBatch: true,
          fallbackPromptChars,
          isImageOutput: true,
          propertyId: params.propertyId,
        });
      }
    } catch {
      // non-fatal
    }

    return {
      status: "succeeded",
      rawState,
      imageBuffer: normalized.buffer,
      mimeType: normalized.mimeType,
      width: normalized.width,
      height: normalized.height,
    };
  } catch (err: any) {
    const classified = classifyCoverGeminiError(err);
    logger.warn(`[CoverAI] Batch poll failed: ${String(err?.message || err).slice(0, 260)}`, {
      module: "media",
    });
    const actor = params.actor || (params.tenantId ? { tenantId: params.tenantId } : null);
    if (actor) {
      try {
        AiUsageEventRepository.record({
          featureId: "cover_photo_batch",
          actor,
          model: GEMINI_COVER_IMAGE_MODEL,
          isBatch: true,
          promptTokens: 0,
          outputTokens: 0,
          costUsd: 0,
          status: classified.statusCode === 429 ? "rate_limited" : "error",
          errorCode: classified.code,
          errorMessage: classified.message,
          httpStatus: classified.statusCode,
          propertyId: params.propertyId,
        });
      } catch {
        // non-fatal
      }
    }
    throw classified;
  }
}
