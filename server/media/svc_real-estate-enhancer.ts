import type { OverlayOptions } from "sharp";
import { loadSharp } from "../utils/utl_lazy-native";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { DailyQuotaTracker } from "../monitoring/svc_daily-quota-tracker";
import { TelemetryCollectorService } from "../../src/core/telemetry/svc_telemetry-collector";
import { AiUsageEventRepository } from "../../src/core/telemetry/repo_ai-usage-events";
import type { AiUsageActor } from "../../src/core/telemetry/typ_ai-usage-events";
import { logger } from "../../src/core/logger/logger";

export const GEMINI_PHOTO_GRADER_MODEL = "gemini-3.1-flash-lite";
export const GEMINI_PHOTO_GRADER_FALLBACK_MODEL = "gemini-4-hydrogen";

export type PhotoGradeRole =
  | "reference"
  | "fix_dark"
  | "fix_color_cast"
  | "fix_overexposed"
  | "fix_flat"
  | "minor_polish";

export interface PhotoGradeRecipe {
  index: number;
  role: PhotoGradeRole;
  /** Highlight-safe gamma curve (>1 lifts dark shadows/midtones, <1 recovers bright highlights, 1 = neutral). */
  exposureGamma: number;
  /** Overall linear brightness multiplier (0.90..1.15). */
  brightness: number;
  /** Midtone contrast pivot around 128 (0.94..1.16). */
  contrast: number;
  /** Selective local shadow recovery / CLAHE strength: 0=off, 1=subtle, 2=medium, 3=strong. */
  shadowLift: 0 | 1 | 2 | 3;
  /** Semantic white balance RGB channel multipliers (luminance-normalized when applied). */
  redGain: number;
  greenGain: number;
  blueGain: number;
  /** Color saturation multiplier (0.90..1.15). */
  saturation: number;
  /** Noise reduction level: 0=none, 1=light sub-pixel denoise, 2=medium median denoise. */
  denoise: 0 | 1 | 2;
  /** Architectural sharpening level: 0=none, 1=subtle, 2=crisp. */
  sharpen: 0 | 1 | 2;
}

export interface PhotoSetAnalysisResult {
  model: string;
  setTargetMood: string;
  referencePhotoIndices: number[];
  grades: Map<number, PhotoGradeRecipe>;
  analysisDurationMs: number;
}

export interface RealEstateEnhanceResult {
  buffer: Buffer;
  mimeType: string;
  durationMs: number;
  recipe: PhotoGradeRecipe;
  compactGrade: string;
  metrics: {
    width: number;
    height: number;
    beforeLuma: number;
    afterLuma: number;
  };
}

export class GeminiPhotoEnhanceError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 502, code = "GEMINI_PHOTO_ENHANCE_ERROR") {
    super(message);
    this.name = "GeminiPhotoEnhanceError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

const VALID_ROLES = new Set<PhotoGradeRole>([
  "reference",
  "fix_dark",
  "fix_color_cast",
  "fix_overexposed",
  "fix_flat",
  "minor_polish",
]);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new GeminiPhotoEnhanceError(
      "Cheia API Gemini (GEMINI_API_KEY) nu este configurată pe server. Verificați Settings > Secrets.",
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

export function sanitizePhotoGradeRecipe(
  raw: Partial<PhotoGradeRecipe>,
  index: number
): PhotoGradeRecipe {
  const num = (val: unknown, fallback: number): number => {
    const parsed = typeof val === "number" ? val : Number(val);
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  const roleCandidate = typeof raw.role === "string" ? (raw.role.trim() as PhotoGradeRole) : "minor_polish";
  const role: PhotoGradeRole = VALID_ROLES.has(roleCandidate) ? roleCandidate : "minor_polish";

  const exposureGamma = roundTo(clamp(num(raw.exposureGamma, 1.04), 0.85, 1.42), 2);
  const brightness = roundTo(clamp(num(raw.brightness, 1.02), 0.9, 1.15), 2);
  const contrast = roundTo(clamp(num(raw.contrast, 1.03), 0.94, 1.16), 2);
  const shadowLift = clamp(Math.round(num(raw.shadowLift, 1)), 0, 3) as 0 | 1 | 2 | 3;

  // Luminance-normalize white balance gains so color cast neutralization never causes unexpected exposure swings
  let rGain = clamp(num(raw.redGain, 1.0), 0.84, 1.16);
  let gGain = clamp(num(raw.greenGain, 1.0), 0.9, 1.1);
  let bGain = clamp(num(raw.blueGain, 1.0), 0.84, 1.18);
  const lumaWeight = 0.299 * rGain + 0.587 * gGain + 0.114 * bGain;
  if (lumaWeight > 0.01) {
    rGain = clamp(rGain / lumaWeight, 0.84, 1.18);
    gGain = clamp(gGain / lumaWeight, 0.88, 1.12);
    bGain = clamp(bGain / lumaWeight, 0.84, 1.2);
  }

  const saturation = roundTo(clamp(num(raw.saturation, 1.04), 0.9, 1.15), 2);
  const denoise = clamp(Math.round(num(raw.denoise, 1)), 0, 2) as 0 | 1 | 2;
  const sharpen = clamp(Math.round(num(raw.sharpen, 1)), 0, 2) as 0 | 1 | 2;

  return {
    index,
    role,
    exposureGamma,
    brightness,
    contrast,
    shadowLift,
    redGain: roundTo(rGain, 3),
    greenGain: roundTo(gGain, 3),
    blueGain: roundTo(bGain, 3),
    saturation,
    denoise,
    sharpen,
  };
}

/**
 * Serializes a 10-value per-photo grading recipe into a compact URL-safe query token:
 *   exposureGamma,brightness,contrast,shadowLift,redGain,greenGain,blueGain,saturation,denoise,sharpen
 */
export function serializeCompactGradeParam(recipe: PhotoGradeRecipe): string {
  const safe = sanitizePhotoGradeRecipe(recipe, recipe.index);
  return [
    safe.exposureGamma,
    safe.brightness,
    safe.contrast,
    safe.shadowLift,
    safe.redGain,
    safe.greenGain,
    safe.blueGain,
    safe.saturation,
    safe.denoise,
    safe.sharpen,
  ].join(",");
}

/**
 * Strictly parses and clamps a compact grade query parameter back into a safe PhotoGradeRecipe.
 * Returns null if missing or malformed.
 */
export function parseCompactGradeParam(rawParam: unknown): PhotoGradeRecipe | null {
  if (typeof rawParam !== "string") return null;
  const trimmed = rawParam.trim();
  if (!trimmed || trimmed.length > 96) return null;
  if (!/^[0-9.,]+$/.test(trimmed)) return null;
  const parts = trimmed.split(",");
  if (parts.length !== 10) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n))) return null;

  return sanitizePhotoGradeRecipe(
    {
      role: "minor_polish",
      exposureGamma: nums[0],
      brightness: nums[1],
      contrast: nums[2],
      shadowLift: nums[3] as 0 | 1 | 2 | 3,
      redGain: nums[4],
      greenGain: nums[5],
      blueGain: nums[6],
      saturation: nums[7],
      denoise: nums[8] as 0 | 1 | 2,
      sharpen: nums[9] as 0 | 1 | 2,
    },
    0
  );
}

interface CellThumbnailForAnalysis {
  index: number;
  cellBuffer: Buffer;
  width: number;
  height: number;
  meanLuma: number;
  rMean: number;
  gMean: number;
  bMean: number;
  stdev: number;
}

const CONTACT_CELL_W = 240;
const CONTACT_CELL_H = 180;
const CONTACT_GAP = 6;
const CONTACT_MAX_PER_SHEET = 16;

async function prepareCellForContactSheet(
  index: number,
  buffer: Buffer
): Promise<CellThumbnailForAnalysis> {
  const sharp = await loadSharp();
  const resized = await sharp(buffer, { failOn: "none" })
    .rotate()
    .toColorspace("srgb")
    .resize({
      width: CONTACT_CELL_W,
      height: CONTACT_CELL_H,
      fit: "contain",
      background: { r: 34, g: 34, b: 34, alpha: 1 },
    })
    .jpeg({ quality: 82 })
    .toBuffer({ resolveWithObject: true });

  // Measure stats on the un-padded image so dark letterboxing never skews luminance stats
  const unpaddedStats = await sharp(buffer, { failOn: "none" })
    .rotate()
    .toColorspace("srgb")
    .resize({ width: 240, height: 240, fit: "inside", withoutEnlargement: true })
    .stats();

  const ch = unpaddedStats.channels || [];
  const rMean = ch[0]?.mean ?? 128;
  const gMean = ch[1]?.mean ?? rMean;
  const bMean = ch[2]?.mean ?? rMean;
  const stdev = ((ch[0]?.stdev ?? 50) + (ch[1]?.stdev ?? 50) + (ch[2]?.stdev ?? 50)) / 3;
  const meanLuma = 0.299 * rMean + 0.587 * gMean + 0.114 * bMean;

  return {
    index,
    cellBuffer: resized.data,
    width: resized.info.width || CONTACT_CELL_W,
    height: resized.info.height || CONTACT_CELL_H,
    meanLuma: Math.round(meanLuma),
    rMean: Math.round(rMean),
    gMean: Math.round(gMean),
    bMean: Math.round(bMean),
    stdev: Math.round(stdev),
  };
}

/**
 * Packs up to 16 property thumbnails into ONE single labeled contact-sheet JPEG (~960x720).
 * Reduces Gemini Vision input tokens by ~10x-15x while placing all rooms side-by-side
 * on a neutral gray canvas for far more accurate cross-photo color & exposure harmonization.
 */
export async function buildLabeledContactSheet(
  cells: CellThumbnailForAnalysis[],
  anchorIndex?: number
): Promise<{
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  layoutDescription: string;
}> {
  const count = cells.length;
  const cols = count <= 1 ? 1 : count <= 4 ? 2 : count <= 9 ? 3 : 4;
  const rows = Math.ceil(count / cols);

  const sheetW = cols * CONTACT_CELL_W + (cols + 1) * CONTACT_GAP;
  const sheetH = rows * CONTACT_CELL_H + (rows + 1) * CONTACT_GAP;

  const composites: OverlayOptions[] = [];
  const positions: string[] = [];

  for (let i = 0; i < count; i++) {
    const cell = cells[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const left = CONTACT_GAP + col * (CONTACT_CELL_W + CONTACT_GAP);
    const top = CONTACT_GAP + row * (CONTACT_CELL_H + CONTACT_GAP);

    composites.push({
      input: cell.cellBuffer,
      left,
      top,
    });

    const isAnchor = anchorIndex !== undefined && cell.index === anchorIndex;
    const labelText = isAnchor ? `REF #${cell.index}` : `#${cell.index}`;
    const badgeW = isAnchor ? 64 : 42;
    const badgeFill = isAnchor ? "#BE9662" : "#051D35";
    const badgeSvg = Buffer.from(
      `<svg width="${badgeW}" height="22" xmlns="http://www.w3.org/2000/svg">` +
        `<rect x="0" y="0" width="${badgeW}" height="22" rx="4" fill="${badgeFill}" fill-opacity="0.92"/>` +
        `<text x="${Math.round(badgeW / 2)}" y="15" font-family="sans-serif" font-size="12" font-weight="700" fill="#FFFFFF" text-anchor="middle">${labelText}</text>` +
      `</svg>`
    );

    composites.push({
      input: badgeSvg,
      left: left + 4,
      top: top + 4,
    });

    positions.push(`r${row + 1}c${col + 1}=#${cell.index}${isAnchor ? "(REF)" : ""}`);
  }

  const sharp = await loadSharp();
  const sheetBuf = await sharp({
    create: {
      width: sheetW,
      height: sheetH,
      channels: 3,
      background: { r: 42, g: 42, b: 42 },
    },
  })
    .composite(composites)
    .jpeg({ quality: 80 })
    .toBuffer();

  return {
    base64: sheetBuf.toString("base64"),
    mimeType: "image/jpeg",
    width: sheetW,
    height: sheetH,
    layoutDescription: `${rows}x${cols} grid (${positions.join(", ")})`,
  };
}

function isQuotaOrRateLimitError(err: any): boolean {
  const status = Number(err?.status || err?.statusCode || err?.code || 0);
  const lower = String(err?.message || err || "").toLowerCase();
  return (
    status === 429 ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests")
  );
}

function parseRetryDelayMs(err: any): number {
  const msg = String(err?.message || "");
  const match = msg.match(/retry(?:Delay| in)\s*[:=]?\s*"?(\d+(?:\.\d+)?)\s*s/i);
  if (match) {
    const secs = Number(match[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return clamp(Math.round(secs * 1000), 600, 3000);
    }
  }
  return 1200;
}

function classifyGeminiApiError(err: any): GeminiPhotoEnhanceError {
  const status = Number(err?.status || err?.statusCode || err?.code || 0);
  const rawMsg = String(err?.message || err || "Unknown Gemini error");
  const lower = rawMsg.toLowerCase();

  if (status === 403 || (status === 400 && (lower.includes("api key") || lower.includes("api_key_invalid")))) {
    return new GeminiPhotoEnhanceError(
      "Cheia API Gemini este invalidă sau nu are permisiuni. Verificați configurarea în Settings > Secrets.",
      403,
      "GEMINI_API_KEY_INVALID"
    );
  }
  if (isQuotaOrRateLimitError(err)) {
    return new GeminiPhotoEnhanceError(
      "Limita de solicitări Gemini a fost atinsă temporar. Reîncercați peste câteva secunde sau verificați planul API în Settings > Secrets.",
      429,
      "GEMINI_QUOTA_EXCEEDED"
    );
  }
  if (status === 404 || lower.includes("not_found")) {
    return new GeminiPhotoEnhanceError(
      `Modelul Gemini pentru analiza fotografiilor nu a fost găsit pe endpoint-ul API.`,
      502,
      "GEMINI_MODEL_NOT_FOUND"
    );
  }
  return new GeminiPhotoEnhanceError(
    `Analiza fotografiilor cu Gemini a eșuat: ${rawMsg.slice(0, 220)}`,
    502,
    "GEMINI_UPSTREAM_ERROR"
  );
}

const PHOTO_SET_GRADE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    setTargetMood: {
      type: Type.STRING,
      description: "Short summary of the unified target lighting and color style chosen for the whole property.",
    },
    referencePhotoIndices: {
      type: Type.ARRAY,
      items: { type: Type.INTEGER },
      description: "Indices of the 1-3 best-lit, most naturally balanced photos in this listing used as the visual reference.",
    },
    grades: {
      type: Type.ARRAY,
      description: "One tailored color & exposure grading recipe per input photo index so the entire gallery looks uniform and professionally shot.",
      items: {
        type: Type.OBJECT,
        properties: {
          index: { type: Type.INTEGER, description: "Exact photo index (#N) shown on the contact sheet tile." },
          role: {
            type: Type.STRING,
            description: "One of: reference, fix_dark, fix_color_cast, fix_overexposed, fix_flat, minor_polish",
          },
          exposureGamma: {
            type: Type.NUMBER,
            description: "Highlight-safe gamma curve (0.85..1.42). 1.00 = no change; 1.10..1.35 lifts dark/underexposed rooms without blowing out windows; 0.88..0.96 tames overexposed rooms.",
          },
          brightness: {
            type: Type.NUMBER,
            description: "Overall exposure multiplier (0.90..1.15). Keep ~1.00-1.03 for good photos, up to 1.12 for dim rooms, 0.92-0.97 for overly bright photos.",
          },
          contrast: {
            type: Type.NUMBER,
            description: "Midtone contrast around 128 (0.94..1.16). 1.00 = unchanged; 1.04..1.12 adds crispness to hazy/flat rooms.",
          },
          shadowLift: {
            type: Type.INTEGER,
            description: "Local CLAHE shadow recovery strength: 0 = OFF (use for already well-lit reference photos), 1 = subtle, 2 = medium (dark corners/backlit windows), 3 = strong (very dark interior).",
          },
          redGain: {
            type: Type.NUMBER,
            description: "White balance red channel multiplier (0.84..1.16). Lower (0.86..0.95) ONLY to neutralize yellow/orange artificial bulb casts; keep ~1.00 if wood/warmth is natural material color.",
          },
          greenGain: {
            type: Type.NUMBER,
            description: "White balance green channel multiplier (0.90..1.10). Slightly lower (0.94..0.97) to remove greenish fluorescent casts.",
          },
          blueGain: {
            type: Type.NUMBER,
            description: "White balance blue channel multiplier (0.84..1.18). Raise (1.05..1.16) to cool down yellow/orange tungsten rooms to match daylight reference photos; lower (0.90..0.96) if overly cold/blue.",
          },
          saturation: {
            type: Type.NUMBER,
            description: "Color saturation multiplier (0.90..1.15). Harmonize dull/washed rooms (1.05..1.12) and tame oversaturated rooms (0.92..0.97).",
          },
          denoise: {
            type: Type.INTEGER,
            description: "Noise reduction: 0 = none (clean bright photos), 1 = light grain suppression, 2 = medium (dim/high-ISO noisy rooms).",
          },
          sharpen: {
            type: Type.INTEGER,
            description: "Architectural sharpening: 0 = none (already razor sharp), 1 = subtle crispness, 2 = medium (soft phone photos).",
          },
        },
        required: [
          "index",
          "role",
          "exposureGamma",
          "brightness",
          "contrast",
          "shadowLift",
          "redGain",
          "greenGain",
          "blueGain",
          "saturation",
          "denoise",
          "sharpen",
        ],
      },
    },
  },
  required: ["setTargetMood", "referencePhotoIndices", "grades"],
};

const SYSTEM_INSTRUCTION = `You are a senior real-estate architectural photo colorist harmonizing an ENTIRE property listing gallery shown on labeled contact sheets (#0, #1, #2, ...) so every room looks cohesive, bright, clean, and professionally photographed in natural daylight.

Your job is NOT to apply the same preset to every photo. Instead:
1. Inspect ALL tiles on the contact sheet(s) together first. Identify the 1-3 best-lit, most naturally color-balanced photos as the visual REFERENCE anchor for this property.
2. For photos that ALREADY look well-exposed and naturally colored ("reference" or "minor_polish"): apply minimal, gentle polish (exposureGamma ~1.00-1.04, brightness ~1.00-1.02, shadowLift 0 or 1, white balance gains near 1.00, sharpen 1). Do NOT over-brighten or over-process already great photos!
3. For DARK / dim rooms (hallways, bathrooms, north-facing bedrooms, backlit rooms with bright windows): lift exposureGamma (1.14..1.38), brightness (1.03..1.12), shadowLift (2 or 3), and denoise (1 or 2) so they match the airy brightness of the reference photos while keeping window highlights clean.
4. For OFF-COLOR rooms (yellow/orange tungsten bulbs, green fluorescent kitchen lights, cold blue twilight/shade): semantically distinguish true lighting casts from real material colors (warm oak parquet, beige walls, colored tiles). Correct ONLY the lighting cast via redGain/greenGain/blueGain so white ceilings, walls, and door frames look consistently clean daylight-neutral across the whole property.
5. For OVEREXPOSED / washed-out photos: gently pull exposureGamma (0.88..0.96), brightness (0.93..0.98), increase contrast (1.05..1.12) and saturation (1.04..1.10) with shadowLift 0.
6. Return one JSON grade entry for EVERY photo index listed in the prompt. Never omit an index.`;

async function invokeGeminiWithModelFallback(params: {
  ai: GoogleGenAI;
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  fallbackPromptChars: number;
  tenantId?: string;
  actor?: AiUsageActor;
  propertyId?: string;
}): Promise<{ model: string; text: string }> {
  const { ai, parts, fallbackPromptChars, tenantId, actor, propertyId } = params;
  const effectiveActor: AiUsageActor | null = actor || (tenantId ? { tenantId } : null);
  const startedAt = Date.now();
  const candidateModels = [GEMINI_PHOTO_GRADER_MODEL, GEMINI_PHOTO_GRADER_FALLBACK_MODEL];
  let lastErr: any = null;

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const model = candidateModels[mIdx];
    const maxAttempts = model === GEMINI_PHOTO_GRADER_MODEL ? 2 : 2;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const config: Record<string, any> = {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: PHOTO_SET_GRADE_SCHEMA,
        };
        if (model === GEMINI_PHOTO_GRADER_FALLBACK_MODEL) {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }

        const response = await ai.models.generateContent({
          model,
          contents: { parts },
          config,
        });

        const text = (response.text || "").trim();
        DailyQuotaTracker.recordGeminiResponse({
          model,
          response,
          fallbackPromptChars,
          fallbackOutputChars: text.length,
        });
        if (tenantId) {
          TelemetryCollectorService.recordGeminiResponseForTenant({
            tenantId,
            model,
            response,
            fallbackPromptChars,
            fallbackOutputChars: text.length,
          });
        }
        if (effectiveActor) {
          AiUsageEventRepository.recordFromGeminiResponse({
            featureId: "photo_set_enhance",
            actor: effectiveActor,
            model,
            response,
            fallbackPromptChars,
            fallbackOutputChars: text.length,
            propertyId,
            durationMs: Date.now() - startedAt,
          });
        }

        if (!text) {
          throw new Error(`${model} returned an empty grading response.`);
        }

        return { model, text };
      } catch (err: any) {
        lastErr = err;
        const status = Number(err?.status || err?.statusCode || 0);
        const rawMessage = String(err?.message || err || "").slice(0, 300);
        const isQuota = isQuotaOrRateLimitError(err);
        const isTransient = status === 500 || status === 503 || status === 504 || status === 0;

        logger.warn(
          `[PhotoGrader] ${model} attempt ${attempt + 1}/${maxAttempts} failed (status=${status || "unknown"}): ${rawMessage}`,
          { module: "media" }
        );

        // Immediately fail on auth / invalid key errors
        if (status === 403 || (status === 400 && rawMessage.toLowerCase().includes("api key"))) {
          const authClassified = classifyGeminiApiError(err);
          if (effectiveActor) {
            try {
              AiUsageEventRepository.record({
                featureId: "photo_set_enhance",
                actor: effectiveActor,
                model,
                promptTokens: 0,
                outputTokens: 0,
                costUsd: 0,
                status: "error",
                errorCode: authClassified.code,
                errorMessage: authClassified.message,
                httpStatus: authClassified.statusCode,
                propertyId,
                durationMs: Date.now() - startedAt,
              });
            } catch {
              // non-fatal
            }
          }
          throw authClassified;
        }

        // On 429 quota/rate-limit: wait briefly once, then fall back to next model's independent quota bucket
        if (isQuota) {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, parseRetryDelayMs(err)));
            continue;
          }
          break; // Move to fallback model
        }

        if (isTransient && attempt < maxAttempts - 1) {
          await new Promise((r) => setTimeout(r, 700));
          continue;
        }

        // On model not found or non-retryable error, try next candidate model if available
        break;
      }
    }
  }

  const classified = classifyGeminiApiError(lastErr);
  if (effectiveActor) {
    try {
      AiUsageEventRepository.record({
        featureId: "photo_set_enhance",
        actor: effectiveActor,
        model: GEMINI_PHOTO_GRADER_MODEL,
        promptTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        status: classified.statusCode === 429 ? "rate_limited" : "error",
        errorCode: classified.code,
        errorMessage: classified.message,
        httpStatus: classified.statusCode,
        propertyId,
        durationMs: Date.now() - startedAt,
      });
    } catch {
      // Telemetry is non-fatal
    }
  }
  throw classified;
}

/**
 * Packs ALL property photos into 1–3 compact labeled contact sheets and sends them
 * in ONE single multimodal call to Gemini 3.1 Flash-Lite (with automatic fallback to
 * Gemini 4 Hydrogen if Flash-Lite's quota bucket is temporarily rate-limited).
 * Returns tailored, set-harmonized per-photo grading recipes.
 */
export async function analyzePropertyPhotoSetWithGemini(
  photos: Array<{ index: number; buffer: Buffer; mimeType: string }>,
  options: { tenantId?: string; actor?: AiUsageActor; propertyId?: string } = {}
): Promise<PhotoSetAnalysisResult> {
  const startedAt = Date.now();
  const ai = getGeminiClient();

  if (photos.length === 0) {
    return {
      model: GEMINI_PHOTO_GRADER_MODEL,
      setTargetMood: "",
      referencePhotoIndices: [],
      grades: new Map(),
      analysisDurationMs: 0,
    };
  }

  // Prepare 240x180 cells + per-photo luminance/RGB telemetry in parallel
  const cells = await Promise.all(
    photos.map((p) => prepareCellForContactSheet(p.index, p.buffer))
  );

  // Build 1 contact sheet per up to 16 photos (e.g. 20 photos = just 2 compact images total!)
  const sheets: Array<{
    sheetNum: number;
    base64: string;
    mimeType: string;
    layoutDescription: string;
  }> = [];

  for (let offset = 0; offset < cells.length; offset += CONTACT_MAX_PER_SHEET) {
    const chunk = cells.slice(offset, offset + CONTACT_MAX_PER_SHEET);
    const built = await buildLabeledContactSheet(chunk);
    sheets.push({
      sheetNum: sheets.length + 1,
      base64: built.base64,
      mimeType: built.mimeType,
      layoutDescription: built.layoutDescription,
    });
  }

  const statsLines = cells
    .map(
      (c) =>
        `#${c.index}: luma=${c.meanLuma}/255 RGB=(${c.rMean},${c.gMean},${c.bMean}) stdev=${c.stdev}`
    )
    .join("\n");

  const promptText = `Analyze ALL ${cells.length} photos of this real-estate property together across the attached labeled contact sheet(s) and return a custom per-photo grading recipe for EVERY index so the entire gallery looks uniform, bright, clean, and professionally photographed.

Measured image telemetry:
${statsLines}

Return grades strictly for every index: [${cells.map((c) => c.index).join(", ")}].`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: promptText },
  ];

  for (const sheet of sheets) {
    parts.push({
      text: `[Contact Sheet ${sheet.sheetNum}/${sheets.length} — ${sheet.layoutDescription}]:`,
    });
    parts.push({
      inlineData: {
        mimeType: sheet.mimeType,
        data: sheet.base64,
      },
    });
  }

  const { model, text } = await invokeGeminiWithModelFallback({
    ai,
    parts,
    fallbackPromptChars: promptText.length + sheets.length * 1600,
    tenantId: options.tenantId,
    actor: options.actor,
    propertyId: options.propertyId,
  });

  const parsed = JSON.parse(text);
  const rawGrades = Array.isArray(parsed?.grades) ? parsed.grades : [];
  const gradesMap = new Map<number, PhotoGradeRecipe>();

  for (const g of rawGrades) {
    const idx = Number(g?.index);
    if (!Number.isInteger(idx) || gradesMap.has(idx)) continue;
    gradesMap.set(idx, sanitizePhotoGradeRecipe(g, idx));
  }

  // Ensure every requested photo index has a recipe even if omitted
  for (const cell of cells) {
    if (!gradesMap.has(cell.index)) {
      gradesMap.set(cell.index, sanitizePhotoGradeRecipe({ role: "minor_polish" }, cell.index));
    }
  }

  const setTargetMood =
    typeof parsed?.setTargetMood === "string" && parsed.setTargetMood.trim()
      ? parsed.setTargetMood.trim().slice(0, 180)
      : "Bright natural daylight, neutral whites, consistent gallery tone";

  const referencePhotoIndices = Array.isArray(parsed?.referencePhotoIndices)
    ? parsed.referencePhotoIndices
        .map((n: unknown) => Number(n))
        .filter((n: number) => Number.isInteger(n))
    : [];

  return {
    model,
    setTargetMood,
    referencePhotoIndices,
    grades: gradesMap,
    analysisDurationMs: Date.now() - startedAt,
  };
}

/**
 * Deterministically applies a Gemini PhotoGradeRecipe to a full-resolution
 * image buffer using Sharp. Strictly preserves 100% of room geometry, framing, and resolution.
 */
export async function applyPhotoGradeRecipe(
  inputBuffer: Buffer,
  inputMimeType = "image/jpeg",
  rawRecipe?: Partial<PhotoGradeRecipe>
): Promise<RealEstateEnhanceResult> {
  const startedAt = Date.now();
  const normalizedMime = (inputMimeType || "image/jpeg").toLowerCase();
  const recipe = sanitizePhotoGradeRecipe(rawRecipe || {}, rawRecipe?.index ?? 0);

  if (!inputBuffer || inputBuffer.length === 0 || normalizedMime.includes("svg")) {
    return {
      buffer: inputBuffer,
      mimeType: inputMimeType,
      durationMs: Date.now() - startedAt,
      recipe,
      compactGrade: serializeCompactGradeParam(recipe),
      metrics: { width: 0, height: 0, beforeLuma: 0, afterLuma: 0 },
    };
  }

  // Normalize EXIF orientation & color space once
  const sharp = await loadSharp();
  const normalizedRaw = await sharp(inputBuffer, { failOn: "none" })
    .rotate()
    .toColorspace("srgb")
    .toBuffer({ resolveWithObject: true });

  const width = normalizedRaw.info.width || 1200;
  const height = normalizedRaw.info.height || 800;
  const hasAlpha = Boolean(normalizedRaw.info.channels && normalizedRaw.info.channels >= 4);

  let beforeLuma = 128;
  try {
    const stats = await sharp(normalizedRaw.data).stats();
    const ch = stats.channels || [];
    const r = ch[0]?.mean ?? 128;
    const g = ch[1]?.mean ?? r;
    const b = ch[2]?.mean ?? r;
    beforeLuma = 0.299 * r + 0.587 * g + 0.114 * b;
  } catch {
    // Non-critical
  }

  let pipeline = sharp(normalizedRaw.data);

  // 1. Semantic White Balance (only apply matrix if Gemini requested a noticeable cast correction)
  if (
    Math.abs(recipe.redGain - 1) > 0.008 ||
    Math.abs(recipe.greenGain - 1) > 0.008 ||
    Math.abs(recipe.blueGain - 1) > 0.008
  ) {
    pipeline = pipeline.recomb([
      [recipe.redGain, 0, 0],
      [0, recipe.greenGain, 0],
      [0, 0, recipe.blueGain],
    ]);
  }

  // 2. Tailored Highlight-Safe Exposure / Gamma Curve
  let gammaIn = 1.0;
  let gammaOut = 1.0;
  if (recipe.exposureGamma > 1.01) {
    gammaIn = 1.0;
    gammaOut = recipe.exposureGamma;
    pipeline = pipeline.gamma(gammaIn, gammaOut);
  } else if (recipe.exposureGamma < 0.99) {
    gammaIn = clamp(1 / recipe.exposureGamma, 1.0, 1.25);
    gammaOut = 1.0;
    pipeline = pipeline.gamma(gammaIn, gammaOut);
  }

  // 3. Selective Shadow Recovery / Local Contrast (CLAHE only when needed by this photo)
  if (recipe.shadowLift >= 1) {
    const claheWidth = clamp(Math.round(width / 40), 20, 40);
    const claheHeight = clamp(Math.round(height / 40), 20, 40);
    pipeline = pipeline.clahe({
      width: claheWidth,
      height: claheHeight,
      maxSlope: recipe.shadowLift,
    });
  }

  // 4. Midtone Contrast Pivot around 128
  if (Math.abs(recipe.contrast - 1.0) > 0.015) {
    const offset = 128 * (1 - recipe.contrast);
    pipeline = pipeline.linear(recipe.contrast, offset);
  }

  // 5. Tailored Light Denoise
  if (recipe.denoise === 2) {
    pipeline = pipeline.median(3);
  } else if (recipe.denoise === 1) {
    pipeline = pipeline.blur(0.4);
  }

  // 6. Harmonized Brightness & Color Saturation
  if (Math.abs(recipe.brightness - 1.0) > 0.008 || Math.abs(recipe.saturation - 1.0) > 0.008) {
    pipeline = pipeline.modulate({
      brightness: recipe.brightness,
      saturation: recipe.saturation,
    });
  }

  // 7. Architectural Edge Sharpening (flat-area noise-suppressed)
  if (recipe.sharpen === 2) {
    pipeline = pipeline.sharpen({ sigma: 1.0, m1: 0.55, m2: 1.65 });
  } else if (recipe.sharpen === 1) {
    pipeline = pipeline.sharpen({ sigma: 0.8, m1: 0.55, m2: 1.3 });
  }

  // Output encoding
  let outMime = "image/jpeg";
  let outBuffer: Buffer;
  if (normalizedMime === "image/webp") {
    outMime = "image/webp";
    outBuffer = await pipeline.webp({ quality: 89, effort: 3 }).toBuffer();
  } else if (normalizedMime === "image/png" && hasAlpha) {
    outMime = "image/png";
    outBuffer = await pipeline.png({ compressionLevel: 6 }).toBuffer();
  } else {
    outMime = "image/jpeg";
    outBuffer = await pipeline.jpeg({ quality: 90 }).toBuffer();
  }

  const estimatedAfterLuma = clamp(
    Math.pow(clamp(beforeLuma / 255, 0.001, 1), gammaIn / gammaOut) * 255 * recipe.brightness,
    0,
    255
  );

  return {
    buffer: outBuffer,
    mimeType: outMime,
    durationMs: Date.now() - startedAt,
    recipe,
    compactGrade: serializeCompactGradeParam(recipe),
    metrics: {
      width,
      height,
      beforeLuma: Math.round(beforeLuma * 10) / 10,
      afterLuma: Math.round(estimatedAfterLuma * 10) / 10,
    },
  };
}

/**
 * Compatibility helper for legacy `?enhance=1` URLs without an explicit Gemini grade token.
 */
export async function enhanceRealEstatePhoto(
  inputBuffer: Buffer,
  inputMimeType = "image/jpeg",
  gradeRecipe?: PhotoGradeRecipe | null
): Promise<RealEstateEnhanceResult> {
  if (gradeRecipe) {
    return applyPhotoGradeRecipe(inputBuffer, inputMimeType, gradeRecipe);
  }
  return applyPhotoGradeRecipe(inputBuffer, inputMimeType, {
    role: "minor_polish",
    exposureGamma: 1.08,
    brightness: 1.02,
    contrast: 1.04,
    shadowLift: 2,
    redGain: 1.0,
    greenGain: 1.0,
    blueGain: 1.0,
    saturation: 1.05,
    denoise: 1,
    sharpen: 1,
  });
}
