import type { Request, Response } from "express";
import { GoogleGenAI } from "@google/genai";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import { logger } from "../../src/core/logger/logger";
import { loadSharp } from "../utils/utl_lazy-native";
import {
  buildCoordinateGridSvg,
  computeAlignedImageBounds,
  latLngToMercatorPx,
  solveAlignmentFromLandmarks,
  type GeoBoundsBox,
  type LandmarkMatchPair,
  type OsmCanvasGeometry,
  type SolvedAlignment,
} from "./utl_geo-image-align-math";

const GEMINI_ALIGN_MODEL = "gemini-helium";
const MAX_TILES_PER_REQUEST = 16; // max 4x4 grid = 1024x1024px (fast, avoids OSM throttling)
const MAX_VISION_DIMENSION = 960;
const OSM_TILE_TIMEOUT_MS = 4500;
const GEMINI_CALL_TIMEOUT_MS = 22_000;
const TOTAL_TIME_BUDGET_MS = 32_000;
const MIN_BUDGET_FOR_PASS2_MS = 15_000;

interface AlignRequestBody {
  imageBase64?: string;
  mimeType?: string;
  aspectRatio?: number;
  cityName?: string;
  bounds?: GeoBoundsBox;
  zoom?: number;
}

interface GeminiLandmarkResponse {
  landmarks: LandmarkMatchPair[];
  estimatedRotationDeg?: number;
  notes?: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error(
      "Cheia API Gemini (GEMINI_API_KEY) nu este configurată pe server. Verifică Settings > Secrets."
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

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function chooseTileZoomForBounds(bounds: GeoBoundsBox, preferredZoom: number): number {
  let z = Math.max(9, Math.min(17, Math.round(preferredZoom)));
  while (z > 9) {
    const nw = latLngToMercatorPx(bounds.north, bounds.west, z);
    const se = latLngToMercatorPx(bounds.south, bounds.east, z);
    const minTx = Math.floor(nw.x / 256);
    const maxTx = Math.floor(se.x / 256);
    const minTy = Math.floor(nw.y / 256);
    const maxTy = Math.floor(se.y / 256);
    const cols = Math.max(1, maxTx - minTx + 1);
    const rows = Math.max(1, maxTy - minTy + 1);
    if (cols * rows <= MAX_TILES_PER_REQUEST) {
      break;
    }
    z -= 1;
  }
  return z;
}

async function fetchTileFromUrl(url: string, timeoutMs: number): Promise<Buffer | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      headers: {
        "User-Agent": "BrokrCRM-MapStudio/1.0 (+https://brokr.ro)",
        Accept: "image/png,image/*;q=0.8",
      },
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const arrBuf = await resp.arrayBuffer();
    return arrBuf.byteLength > 100 ? Buffer.from(arrBuf) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchSingleOsmTile(z: number, x: number, y: number): Promise<Buffer | null> {
  const maxIndex = Math.pow(2, z) - 1;
  if (x < 0 || y < 0 || x > maxIndex || y > maxIndex) return null;

  const primary = await fetchTileFromUrl(
    `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
    OSM_TILE_TIMEOUT_MS
  );
  if (primary) return primary;

  // Fast fallback to CartoDB Voyager OSM raster tiles if tile.openstreetmap.org throttles
  return fetchTileFromUrl(
    `https://a.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}.png`,
    OSM_TILE_TIMEOUT_MS
  );
}

/**
 * Fetches OpenStreetMap raster tiles covering `bounds`, composites them into a crisp
 * cropped canvas, and overlays the subtle 100..900 coordinate grid for Gemini vision.
 */
async function buildOsmAnnotatedImage(
  bounds: GeoBoundsBox,
  preferredZoom: number
): Promise<{ jpegBase64: string; geom: OsmCanvasGeometry }> {
  const sharp = await loadSharp();
  const tileZoom = chooseTileZoomForBounds(bounds, preferredZoom);

  const nwPx = latLngToMercatorPx(bounds.north, bounds.west, tileZoom);
  const sePx = latLngToMercatorPx(bounds.south, bounds.east, tileZoom);

  const minTx = Math.floor(nwPx.x / 256);
  const maxTx = Math.floor(sePx.x / 256);
  const minTy = Math.floor(nwPx.y / 256);
  const maxTy = Math.floor(sePx.y / 256);

  const cols = Math.max(1, maxTx - minTx + 1);
  const rows = Math.max(1, maxTy - minTy + 1);
  const canvasW = cols * 256;
  const canvasH = rows * 256;

  const tileTasks: Array<Promise<{ input: Buffer; left: number; top: number } | null>> = [];
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      tileTasks.push(
        fetchSingleOsmTile(tileZoom, tx, ty).then((buf) =>
          buf
            ? {
                input: buf,
                left: (tx - minTx) * 256,
                top: (ty - minTy) * 256,
              }
            : null
        )
      );
    }
  }

  const fetched = (await Promise.all(tileTasks)).filter(
    (item): item is { input: Buffer; left: number; top: number } => item !== null
  );
  if (fetched.length === 0) {
    throw new Error("Nu s-au putut descărca tile-urile OpenStreetMap pentru zona curentă.");
  }

  const originTilePxX = minTx * 256;
  const originTilePxY = minTy * 256;

  // Tightly crop to the requested bounds inside the stitched tile mosaic
  const cropLeft = Math.max(0, Math.min(canvasW - 64, Math.floor(nwPx.x - originTilePxX)));
  const cropTop = Math.max(0, Math.min(canvasH - 64, Math.floor(nwPx.y - originTilePxY)));
  const cropRight = Math.max(cropLeft + 64, Math.min(canvasW, Math.ceil(sePx.x - originTilePxX)));
  const cropBottom = Math.max(cropTop + 64, Math.min(canvasH, Math.ceil(sePx.y - originTilePxY)));
  const cropW = cropRight - cropLeft;
  const cropH = cropBottom - cropTop;

  const stitchedBuf = await sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 4,
      background: { r: 242, g: 239, b: 233, alpha: 1 },
    },
  })
    .composite(fetched)
    .extract({ left: cropLeft, top: cropTop, width: cropW, height: cropH })
    .resize({
      width: MAX_VISION_DIMENSION,
      height: MAX_VISION_DIMENSION,
      fit: "inside",
      withoutEnlargement: true,
    })
    .png()
    .toBuffer();

  const meta = await sharp(stitchedBuf).metadata();
  const dispW = meta.width || cropW;
  const dispH = meta.height || cropH;
  const gridSvg = buildCoordinateGridSvg(dispW, dispH);

  const annotatedJpeg = await sharp(stitchedBuf)
    .composite([{ input: gridSvg, top: 0, left: 0 }])
    .jpeg({ quality: 84 })
    .toBuffer();

  return {
    jpegBase64: annotatedJpeg.toString("base64"),
    geom: {
      tileZoom,
      originPxX: originTilePxX + cropLeft,
      originPxY: originTilePxY + cropTop,
      osmWidthPx: cropW,
      osmHeightPx: cropH,
    },
  };
}

/**
 * Prepares the uploaded reference image with the same 100..900 coordinate grid overlay
 * (without altering its aspect ratio) so Gemini can read exact normalized coordinates.
 */
async function buildAnnotatedReferenceImage(
  rawBase64: string
): Promise<{ jpegBase64: string; aspectRatio: number }> {
  const sharp = await loadSharp();
  const cleanBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
  const inputBuf = Buffer.from(cleanBase64, "base64");

  const resizedBuf = await sharp(inputBuf)
    .rotate() // honor EXIF orientation
    .resize({
      width: MAX_VISION_DIMENSION,
      height: MAX_VISION_DIMENSION,
      fit: "inside",
      withoutEnlargement: true,
    })
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .png()
    .toBuffer();

  const meta = await sharp(resizedBuf).metadata();
  const dispW = meta.width || 800;
  const dispH = meta.height || 600;
  const gridSvg = buildCoordinateGridSvg(dispW, dispH);

  const annotatedJpeg = await sharp(resizedBuf)
    .composite([{ input: gridSvg, top: 0, left: 0 }])
    .jpeg({ quality: 84 })
    .toBuffer();

  return {
    jpegBase64: annotatedJpeg.toString("base64"),
    aspectRatio: dispW / Math.max(1, dispH),
  };
}

const LANDMARK_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    landmarks: {
      type: "array",
      description:
        "List of 5 to 8 unmistakable geographic control-point pairs visible in BOTH Image 1 (OpenStreetMap) and Image 2 (Reference Map).",
      items: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description: "Short name of the landmark (e.g., 'Piața Victoriei', 'Lacul Herăstrău nord', 'Pod Basarab').",
          },
          featureType: {
            type: "string",
            description: "Feature category: lake, river, road_junction, roundabout, park_corner, railway, bridge, coastline.",
          },
          osmX: {
            type: "number",
            description: "Exact X coordinate (0..1000) of this landmark on Image 1 (OpenStreetMap), using the red 100..900 grid.",
          },
          osmY: {
            type: "number",
            description: "Exact Y coordinate (0..1000) of this landmark on Image 1 (OpenStreetMap), using the red 100..900 grid.",
          },
          refX: {
            type: "number",
            description: "Exact X coordinate (0..1000) of the EXACT SAME landmark on Image 2 (Reference Map), using the red 100..900 grid.",
          },
          refY: {
            type: "number",
            description: "Exact Y coordinate (0..1000) of the EXACT SAME landmark on Image 2 (Reference Map), using the red 100..900 grid.",
          },
          confidence: {
            type: "number",
            description: "Visual match confidence between 0.0 and 1.0.",
          },
        },
        required: ["name", "featureType", "osmX", "osmY", "refX", "refY", "confidence"],
      },
    },
    estimatedRotationDeg: {
      type: "number",
      description: "Approximate clockwise rotation angle in degrees needed to align Image 2 onto Image 1 (-180..180).",
    },
    notes: {
      type: "string",
      description: "Brief Romanian note about what geographic features anchored the alignment.",
    },
  },
  required: ["landmarks", "estimatedRotationDeg", "notes"],
};

async function matchLandmarksWithGemini(
  ai: GoogleGenAI,
  osmBase64: string,
  refBase64: string,
  cityName: string,
  passLabel: "coarse" | "fine",
  timeoutMs: number
): Promise<GeminiLandmarkResponse> {
  const systemInstruction =
    "You are an expert cartographic photogrammetry and georeferencing analyst. " +
    "You receive two map images that BOTH have a red dashed coordinate grid labeled 100..900 along the top (X) and left (Y) edges, where 0 is the top/left border and 1000 is the bottom/right border. " +
    "Find 5 to 8 unmistakable, sharply localized point landmarks visible in BOTH images—such as exact major road intersections, roundabouts, river bends, bridges, sharp lake shoreline peninsulas/bays, park corners, or railway junctions. " +
    "Spread the landmarks widely across all quadrants of the overlapping area so a 2D similarity transform (position, scale, rotation) can be computed with high precision. " +
    "NEVER pick broad vague areas; pick the EXACT geometric point (e.g., center of roundabout, tip of peninsula, exact T-junction). " +
    "Use the red 100..900 grid lines in each image to read coordinates accurately to the nearest 5 units. " +
    "Image 1 (OpenStreetMap) is always North-up; Image 2 may be rotated, scaled, cropped, or stylized.";

  const promptText =
    `City context: ${cityName || "Romania"}. Pass: ${passLabel === "fine" ? "High-resolution fine alignment" : "Initial alignment"}.\n` +
    "Image 1 is the OpenStreetMap ground-truth map (North-up).\n" +
    "Image 2 is the uploaded reference map image to be aligned onto Image 1.\n" +
    "Return 5 to 8 exact corresponding geometric landmarks present in BOTH Image 1 and Image 2 with (osmX, osmY) and (refX, refY) in 0..1000 using the red grid.";

  // `thinking_level: "low"` keeps latency around ~5-8s instead of 60s+ default deep thinking;
  // `maxRetries: 0` prevents 32s+ silent SDK retry stalls on hard 429 spend-cap / quota errors.
  const interaction = await withTimeout(
    ai.interactions.create(
      {
        model: GEMINI_ALIGN_MODEL,
        store: false,
        generation_config: {
          thinking_level: "low",
        },
        system_instruction: systemInstruction,
        input: [
          { type: "text", text: "IMAGE 1 — OpenStreetMap (North-up ground truth, red grid 0..1000):" },
          { type: "image", data: osmBase64, mime_type: "image/jpeg" },
          { type: "text", text: "IMAGE 2 — Uploaded Reference Image to align (red grid 0..1000):" },
          { type: "image", data: refBase64, mime_type: "image/jpeg" },
          { type: "text", text: promptText },
        ],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: LANDMARK_RESPONSE_SCHEMA,
        },
      },
      { maxRetries: 0, timeout: timeoutMs }
    ),
    timeoutMs + 1000,
    "Analiza vizuală Gemini a depășit timpul maxim de răspuns. Încearcă din nou cu un zoom mai apropiat pe zona imaginii."
  );

  const rawText = (interaction.output_text || "").trim();
  if (!rawText) {
    throw new Error("Gemini nu a returnat coordonate de aliniere.");
  }

  let parsed: GeminiLandmarkResponse;
  try {
    parsed = JSON.parse(rawText) as GeminiLandmarkResponse;
  } catch {
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("Răspunsul AI nu a putut fi interpretat ca JSON valid.");
    }
    parsed = JSON.parse(jsonMatch[0]) as GeminiLandmarkResponse;
  }

  return {
    landmarks: Array.isArray(parsed.landmarks) ? parsed.landmarks : [],
    estimatedRotationDeg: Number.isFinite(Number(parsed.estimatedRotationDeg))
      ? Number(parsed.estimatedRotationDeg)
      : 0,
    notes: typeof parsed.notes === "string" ? parsed.notes.trim() : "",
  };
}

/**
 * POST /api/platform/geo-grid/align-reference-image
 * Super Admin endpoint: aligns an uploaded reference map image onto OpenStreetMap
 * by matching geometric landmarks (roads, lakes, rivers, parks, intersections) with Gemini Vision
 * and solving a RANSAC + weighted least-squares 2D similarity transform in Web Mercator space.
 */
export async function handleAlignReferenceImage(req: Request, res: Response): Promise<void> {
  const startedAt = Date.now();
  try {
    const body = (req.body || {}) as AlignRequestBody;
    const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
    const cityName = typeof body.cityName === "string" ? body.cityName.trim().slice(0, 80) : "București";
    const bounds = body.bounds;
    const zoom = Number(body.zoom) || 13;

    if (!imageBase64 || imageBase64.length < 100) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Imaginea de referință lipsește sau este invalidă."));
      return;
    }

    if (
      !bounds ||
      !Number.isFinite(bounds.south) ||
      !Number.isFinite(bounds.west) ||
      !Number.isFinite(bounds.north) ||
      !Number.isFinite(bounds.east) ||
      bounds.north <= bounds.south ||
      bounds.east <= bounds.west
    ) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Limitele hărții (bounds) sunt invalide."));
      return;
    }

    const ai = getGeminiClient();

    // Prepare both annotated images in parallel for Pass 1
    const [osmPass1, refPrepared] = await Promise.all([
      buildOsmAnnotatedImage(bounds, zoom),
      buildAnnotatedReferenceImage(imageBase64),
    ]);

    const effectiveAspect =
      Number.isFinite(Number(body.aspectRatio)) && Number(body.aspectRatio) > 0.1
        ? Number(body.aspectRatio)
        : refPrepared.aspectRatio;

    const pass1Match = await matchLandmarksWithGemini(
      ai,
      osmPass1.jpegBase64,
      refPrepared.jpegBase64,
      cityName,
      "coarse",
      GEMINI_CALL_TIMEOUT_MS
    );

    const pass1Solved = solveAlignmentFromLandmarks(
      pass1Match.landmarks,
      effectiveAspect,
      osmPass1.geom
    );

    if (!pass1Solved) {
      res.status(422).json(
        createErrorResponse(
          "VALIDATION_ERROR",
          "AI nu a găsit suficiente repere comune între imagine și zona vizibilă din OpenStreetMap. Poziționează harta peste același oraș/cartier și încearcă din nou."
        )
      );
      return;
    }

    let finalAlignment: SolvedAlignment = pass1Solved;
    let finalNotes = pass1Match.notes || "";
    let passCount = 1;

    // Automatic Pass 2 Fine-Tuning ONLY when there is plenty of time budget left
    const elapsedAfterPass1 = Date.now() - startedAt;
    const remainingBudgetMs = TOTAL_TIME_BUDGET_MS - elapsedAfterPass1;
    const pass1Footprint = computeAlignedImageBounds(pass1Solved, effectiveAspect, 0.2);
    const viewportSpanLng = Math.max(1e-5, bounds.east - bounds.west);
    const footprintSpanLng = Math.max(1e-5, pass1Footprint.east - pass1Footprint.west);
    const shouldRunFinePass =
      remainingBudgetMs >= MIN_BUDGET_FOR_PASS2_MS &&
      pass1Solved.inlierCount >= 2 &&
      (pass1Solved.residualMeters > 30 || footprintSpanLng < viewportSpanLng * 0.72);

    if (shouldRunFinePass) {
      try {
        const fineZoom = Math.min(17, Math.max(zoom, Math.round(zoom + Math.log2(viewportSpanLng / footprintSpanLng))));
        const osmPass2 = await buildOsmAnnotatedImage(pass1Footprint, fineZoom);
        const pass2Timeout = Math.max(9000, TOTAL_TIME_BUDGET_MS - (Date.now() - startedAt));
        const pass2Match = await matchLandmarksWithGemini(
          ai,
          osmPass2.jpegBase64,
          refPrepared.jpegBase64,
          cityName,
          "fine",
          pass2Timeout
        );
        const pass2Solved = solveAlignmentFromLandmarks(
          pass2Match.landmarks,
          effectiveAspect,
          osmPass2.geom
        );

        if (
          pass2Solved &&
          pass2Solved.inlierCount >= 3 &&
          (pass2Solved.residualMeters <= pass1Solved.residualMeters * 1.15 ||
            pass2Solved.inlierCount > pass1Solved.inlierCount)
        ) {
          finalAlignment = pass2Solved;
          finalNotes = pass2Match.notes || finalNotes;
          passCount = 2;
        }
      } catch (fineErr) {
        logger.warn("[GeoGridAIAlign] Pass 2 fine alignment skipped after error:", {
          error: fineErr instanceof Error ? fineErr.message : String(fineErr),
        });
      }
    }

    const durationMs = Date.now() - startedAt;
    logger.info("[GeoGridAIAlign] Reference image aligned", {
      cityName,
      passCount,
      inliers: finalAlignment.inlierCount,
      totalLandmarks: finalAlignment.totalLandmarks,
      residualMeters: finalAlignment.residualMeters,
      widthMeters: finalAlignment.widthMeters,
      rotationDeg: finalAlignment.rotationDeg,
      durationMs,
    });

    res.json(
      createSuccessResponse({
        centerLat: finalAlignment.centerLat,
        centerLng: finalAlignment.centerLng,
        widthMeters: finalAlignment.widthMeters,
        rotationDeg: finalAlignment.rotationDeg,
        residualMeters: finalAlignment.residualMeters,
        inlierCount: finalAlignment.inlierCount,
        totalLandmarks: finalAlignment.totalLandmarks,
        matchedLandmarks: finalAlignment.inliers.map((lm) => ({
          name: lm.name,
          featureType: lm.featureType,
          confidence: lm.confidence,
        })),
        passCount,
        notes: finalNotes,
        durationMs,
      })
    );
  } catch (err: any) {
    const rawMsg = String(err?.message || "Alinierea automată cu AI a eșuat.");
    const statusNum = Number(err?.status || err?.statusCode || 0);
    logger.error("[GeoGridAIAlign] Alignment failed", {
      status: statusNum,
      error: rawMsg,
      durationMs: Date.now() - startedAt,
    });

    const isSpendCap = /spending cap/i.test(rawMsg);
    const isQuota429 =
      statusNum === 429 ||
      isSpendCap ||
      /429|RESOURCE_EXHAUSTED|quota/i.test(rawMsg);

    if (isQuota429) {
      const friendlyMsg = isSpendCap
        ? "Limita lunară de cheltuieli (monthly spending cap) pentru Gemini API a fost atinsă. Mărește limita în AI Studio (https://aistudio.google.com/spend) și încearcă din nou."
        : "Limita de cereri Gemini API (429) a fost atinsă temporar. Încearcă din nou în câteva secunde.";
      res.status(429).json(
        createErrorResponse(isSpendCap ? "QUOTA_EXCEEDED" : "RATE_LIMIT_EXCEEDED", friendlyMsg)
      );
      return;
    }

    const status = rawMsg.includes("GEMINI_API_KEY") ? 500 : 502;
    res.status(status).json(createErrorResponse("INTERNAL_ERROR", rawMsg));
  }
}
