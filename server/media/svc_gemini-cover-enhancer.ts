import crypto from "crypto";
import fs from "fs";
import path from "path";
import { GoogleGenAI, JobState } from "@google/genai";
import { loadSharp } from "../utils/utl_lazy-native";
import { DailyQuotaTracker } from "../monitoring/svc_daily-quota-tracker";
import { TelemetryCollectorService } from "../../src/core/telemetry/svc_telemetry-collector";
import { logger } from "../../src/core/logger/logger";

export const GEMINI_COVER_IMAGE_MODEL = "gemini-3.1-flash-lite-image";
export const COVER_OUTPUT_MAX_LONGEST_SIDE_PX = 1024;
const COVER_INPUT_MAX_LONGEST_SIDE_PX = 1600;

export const ARCHITECTURAL_COVER_RETOUCH_PROMPT = `Act as an elite architectural and luxury real-estate photo retoucher. Transform this raw, low-light smartphone photo into a crisp, bright, magazine-grade real-estate listing photograph while keeping the property 100% authentic and truthful for real in-person viewings.

1. STRICT STRUCTURAL & FACTUAL PRESERVATION (DO NOT VIOLATE)
- Preserve the exact room architecture, dimensions, walls, ceiling height, windows, doors, radiators, outlets, light fixtures, flooring material/color, tile patterns, cabinetry, and existing furniture shapes and placements.
- NEVER renovate, modernize, replace, or invent structural elements, appliances, or furniture. A buyer walking into this room must immediately recognize it as the exact same space.
- Preserve the original camera framing and aspect ratio; do not crop out key features of the room.

2. PROFESSIONAL ARCHITECTURAL LIGHTING & COLOR GRADING
- Lift dark, muddy shadows naturally as if shot with balanced softbox fill light plus bright overcast daylight entering through the windows.
- Neutralize harsh yellow/orange tungsten casts, sickly green fluorescent tints, and heavy blue shadow casts so whites look clean and true-to-life (neutral warm-daylight balance, ~5200K).
- Apply subtle, natural HDR window pull: recover blown-out window highlights so outdoor views/light look soft and airy without gray halos around window frames.
- Keep wood tones, fabrics, and painted walls rich and natural—never oversaturated, never artificial neon, never flat or washed out.

3. OPTICAL QUALITY, SHARPNESS & PERSPECTIVE (OPTIMIZED FOR 1024PX)
- Straighten vertical lines (walls, doorframes, window edges, cabinets) and level the horizon like a professional tilt-shift architectural lens.
- Remove low-light digital grain, color blotching, JPEG compression blocks, motion blur, and phone lens haze.
- Restore crisp, realistic micro-texture on wood grain, tiles, plaster, and textiles with clean edge acutance tuned for sharp 1024px web display—zero sharpening halos, zero waxy/plastic AI smoothing.

4. LIGHT TIDYING & DECLUTTERING (OPTIONAL — REMOVE ONLY LOOSE CLUTTER)
- Remove small everyday clutter and personal items: loose cables, plastic bags, stray clothes, shoes, dishes on counters, toiletries/sponges/shampoo bottles, trash bins, laundry drying racks, cleaning supplies, magnets/papers on fridges, and stray pet items.
- Gently smooth wrinkled bedsheets/blankets and straighten crooked cushions, chairs, rugs, or curtains.
- Remove any camera timestamps, phone reflections in mirrors, or accidental people/fingers.
- Do NOT remove permanent furniture, fixtures, or hide real damage/defects on walls or floors.

5. OUTPUT STYLE
- Photorealistic DSLR real-estate photography (Canon/Sony full-frame 16–24mm aesthetic, f/8 sharpness front-to-back).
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
  propertyId: string;
  userId: string;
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

function classifyCoverGeminiError(err: any): GeminiCoverEnhanceError {
  if (err instanceof GeminiCoverEnhanceError) return err;
  const status = Number(err?.status || err?.statusCode || err?.code || 0);
  const rawMsg = String(err?.message || err || "Unknown Gemini error");
  const lower = rawMsg.toLowerCase();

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
    })
    .jpeg({ quality: 90, mozjpeg: true })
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
}): Promise<CoverEnhanceResult> {
  const startedAt = Date.now();
  const ai = getGeminiClient();
  const prepared = await prepareInputImageForGemini(params.inputBuffer);

  try {
    const interaction = await ai.interactions.create({
      model: GEMINI_COVER_IMAGE_MODEL,
      input: [
        { type: "image", data: prepared.base64, mime_type: prepared.mimeType },
        { type: "text", text: ARCHITECTURAL_COVER_RETOUCH_PROMPT },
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

    try {
      DailyQuotaTracker.recordGeminiResponse({
        model: GEMINI_COVER_IMAGE_MODEL,
        response: interaction as any,
        fallbackPromptChars: ARCHITECTURAL_COVER_RETOUCH_PROMPT.length + 1200,
        fallbackOutputChars: 1290,
      });
      if (params.tenantId) {
        TelemetryCollectorService.recordGeminiResponseForTenant({
          tenantId: params.tenantId,
          model: GEMINI_COVER_IMAGE_MODEL,
          response: interaction as any,
          fallbackPromptChars: ARCHITECTURAL_COVER_RETOUCH_PROMPT.length + 1200,
          fallbackOutputChars: 1290,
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
      durationMs: Date.now() - startedAt,
    };
  } catch (err: any) {
    logger.warn(`[CoverAI] Real-time enhance failed: ${String(err?.message || err).slice(0, 260)}`, {
      module: "media",
    });
    throw classifyCoverGeminiError(err);
  }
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
  originalCoverUrl: string;
}): Promise<CoverBatchJobRecord> {
  const ai = getGeminiClient();
  const prepared = await prepareInputImageForGemini(params.inputBuffer);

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
                { text: ARCHITECTURAL_COVER_RETOUCH_PROMPT },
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
      propertyId: params.propertyId,
      userId: params.userId,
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
    logger.warn(`[CoverAI] Batch submit failed: ${String(err?.message || err).slice(0, 260)}`, {
      module: "media",
    });
    throw classifyCoverGeminiError(err);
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
      return { status: "failed", rawState, errorMessage: errMsg };
    }

    // Succeeded: extract generated image from inlinedResponses first
    let imageBase64: string | null = null;
    const inlined = batchJob.dest?.inlinedResponses;
    if (Array.isArray(inlined) && inlined.length > 0) {
      const first = inlined[0];
      if (first?.error?.message) {
        return {
          status: "failed",
          rawState,
          errorMessage: first.error.message,
        };
      }
      imageBase64 = extractImageBase64FromGenerateResponse(first?.response);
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
          imageBase64 = extractImageBase64FromGenerateResponse(
            parsedLine?.response || parsedLine
          );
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

    try {
      if (params.tenantId) {
        TelemetryCollectorService.recordGeminiResponseForTenant({
          tenantId: params.tenantId,
          model: GEMINI_COVER_IMAGE_MODEL,
          response: {},
          fallbackPromptChars: ARCHITECTURAL_COVER_RETOUCH_PROMPT.length + 1200,
          fallbackOutputChars: 1290,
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
    logger.warn(`[CoverAI] Batch poll failed: ${String(err?.message || err).slice(0, 260)}`, {
      module: "media",
    });
    throw classifyCoverGeminiError(err);
  }
}
