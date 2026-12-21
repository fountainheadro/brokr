/**
 * Pure Web Mercator & 2D Similarity Transform (RANSAC + Weighted Least Squares)
 * math utilities for aligning an uploaded reference map image onto OpenStreetMap.
 *
 * Coordinate conventions match Leaflet EPSG:3857 and `utl_leaflet-reference-image-overlay.ts`:
 * - Screen / Mercator pixel axes: +X East (right), +Y South (down)
 * - Rotation angle `rotationDeg`: positive clockwise in CSS `rotate(deg)`
 * - Image center at `(centerLat, centerLng)`, width in meters `widthMeters`, height `widthMeters / aspectRatio`
 */

export interface GeoBoundsBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface LandmarkMatchPair {
  name: string;
  featureType: string;
  osmX: number; // 0..1000 on OSM cropped image
  osmY: number; // 0..1000 on OSM cropped image
  refX: number; // 0..1000 on uploaded reference image
  refY: number; // 0..1000 on uploaded reference image
  confidence: number; // 0..1
}

export interface OsmCanvasGeometry {
  tileZoom: number;
  originPxX: number; // global Mercator pixel X of cropped OSM image left edge
  originPxY: number; // global Mercator pixel Y of cropped OSM image top edge
  osmWidthPx: number; // width of cropped OSM image in global Mercator pixels at tileZoom
  osmHeightPx: number; // height of cropped OSM image in global Mercator pixels at tileZoom
}

export interface SolvedAlignment {
  centerLat: number;
  centerLng: number;
  widthMeters: number;
  rotationDeg: number;
  residualMeters: number;
  inlierCount: number;
  totalLandmarks: number;
  inliers: LandmarkMatchPair[];
}

export const MIN_WIDTH_METERS = 100;
export const MAX_WIDTH_METERS = 45_000;

export function latLngToMercatorPx(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const worldSize = 256 * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * worldSize;
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * worldSize;
  return { x, y };
}

export function mercatorPxToLatLng(px: number, py: number, zoom: number): { lat: number; lng: number } {
  const worldSize = 256 * Math.pow(2, zoom);
  const lng = (px / worldSize) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * py) / worldSize;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(n));
  return { lat, lng };
}

/** Identical formula to `utl_leaflet-reference-image-overlay.ts` */
export function metersPerPixelAt(lat: number, zoom: number): number {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
}

export function normalizeRotationDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let r = (((deg + 180) % 360) + 360) % 360 - 180;
  if (r === -180) r = 180;
  return Math.round(r * 10) / 10;
}

export function clampWidthMeters(meters: number): number {
  if (!Number.isFinite(meters)) return 2500;
  return Math.max(MIN_WIDTH_METERS, Math.min(MAX_WIDTH_METERS, Math.round(meters)));
}

interface PtPair {
  u: number; // isotropic ref coord X relative to center (width = 1.0)
  v: number; // isotropic ref coord Y relative to center (height = 1 / aspectRatio)
  x: number; // target OSM Mercator pixel X
  y: number; // target OSM Mercator pixel Y
  w: number; // confidence weight
  raw: LandmarkMatchPair;
}

interface SimilarityParams {
  a: number; // s * cos(theta)
  b: number; // s * sin(theta)
  tx: number; // center X in Mercator px
  ty: number; // center Y in Mercator px
  scalePx: number; // sqrt(a^2 + b^2) = rendered ref image width in Mercator px
}

function fitWeightedSimilarity(pairs: PtPair[]): SimilarityParams | null {
  if (pairs.length < 2) return null;

  let sumW = 0;
  let meanU = 0;
  let meanV = 0;
  let meanX = 0;
  let meanY = 0;

  for (const p of pairs) {
    sumW += p.w;
    meanU += p.w * p.u;
    meanV += p.w * p.v;
    meanX += p.w * p.x;
    meanY += p.w * p.y;
  }
  if (sumW <= 1e-9) return null;

  meanU /= sumW;
  meanV /= sumW;
  meanX /= sumW;
  meanY /= sumW;

  let denom = 0;
  let numA = 0;
  let numB = 0;
  for (const p of pairs) {
    const du = p.u - meanU;
    const dv = p.v - meanV;
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    denom += p.w * (du * du + dv * dv);
    numA += p.w * (du * dx + dv * dy);
    numB += p.w * (du * dy - dv * dx);
  }

  if (denom < 1e-5) return null;

  const a = numA / denom;
  const b = numB / denom;
  const scalePx = Math.hypot(a, b);
  if (!Number.isFinite(scalePx) || scalePx < 10) return null;

  const tx = meanX - (a * meanU - b * meanV);
  const ty = meanY - (b * meanU + a * meanV);

  return { a, b, tx, ty, scalePx };
}

function pointErrorPx(params: SimilarityParams, p: PtPair): number {
  const predX = params.a * p.u - params.b * p.v + params.tx;
  const predY = params.b * p.u + params.a * p.v + params.ty;
  return Math.hypot(predX - p.x, predY - p.y);
}

/**
 * Solves exact 2D Similarity Transform (position, uniform scale, rotation) from
 * Gemini-matched normalized landmark pairs using exhaustive 2-point RANSAC
 * followed by weighted least-squares refinement on all inliers.
 */
export function solveAlignmentFromLandmarks(
  landmarks: LandmarkMatchPair[],
  aspectRatio: number,
  geom: OsmCanvasGeometry
): SolvedAlignment | null {
  const safeAspect = Number.isFinite(aspectRatio) && aspectRatio > 0.1 && aspectRatio < 10 ? aspectRatio : 1;

  const pairs: PtPair[] = landmarks
    .filter(
      (lm) =>
        Number.isFinite(lm.osmX) &&
        Number.isFinite(lm.osmY) &&
        Number.isFinite(lm.refX) &&
        Number.isFinite(lm.refY) &&
        lm.osmX >= 0 &&
        lm.osmX <= 1000 &&
        lm.osmY >= 0 &&
        lm.osmY <= 1000 &&
        lm.refX >= 0 &&
        lm.refX <= 1000 &&
        lm.refY >= 0 &&
        lm.refY <= 1000
    )
    .map((lm) => ({
      u: (lm.refX - 500) / 1000,
      v: (lm.refY - 500) / (1000 * safeAspect),
      x: geom.originPxX + (lm.osmX / 1000) * geom.osmWidthPx,
      y: geom.originPxY + (lm.osmY / 1000) * geom.osmHeightPx,
      w: Math.max(0.2, Math.min(1, Number.isFinite(lm.confidence) ? lm.confidence : 0.7)),
      raw: lm,
    }));

  if (pairs.length < 2) return null;

  const osmDiag = Math.hypot(geom.osmWidthPx, geom.osmHeightPx);
  const inlierThreshPx = Math.max(22, osmDiag * 0.045);

  // Exhaustive 2-point RANSAC (pairs.length is small, typically 4..12)
  let bestParams: SimilarityParams | null = null;
  let bestScore = -1;

  if (pairs.length === 2) {
    bestParams = fitWeightedSimilarity(pairs);
  } else {
    for (let i = 0; i < pairs.length; i++) {
      for (let j = i + 1; j < pairs.length; j++) {
        // Skip pairs that are too close together on the reference image
        const refDist = Math.hypot(pairs[i].u - pairs[j].u, pairs[i].v - pairs[j].v);
        if (refDist < 0.08) continue;

        const candidate = fitWeightedSimilarity([pairs[i], pairs[j]]);
        if (!candidate) continue;

        // Sanity check scale relative to OSM viewport (avoid wild degenerate flips/explosions)
        if (candidate.scalePx < geom.osmWidthPx * 0.08 || candidate.scalePx > geom.osmWidthPx * 6.5) {
          continue;
        }

        // Smooth truncated score favoring more inliers with tighter residuals
        let score = 0;
        for (const p of pairs) {
          const err = pointErrorPx(candidate, p);
          if (err < inlierThreshPx) {
            const norm = err / inlierThreshPx;
            score += p.w * (1 - norm * norm * 0.75);
          }
        }
        if (score > bestScore) {
          bestScore = score;
          bestParams = candidate;
        }
      }
    }
  }

  if (!bestParams) {
    bestParams = fitWeightedSimilarity(pairs);
  }
  if (!bestParams) return null;

  // Gather inliers and refine with weighted least squares
  let inlierPairs = pairs.filter((p) => pointErrorPx(bestParams!, p) <= inlierThreshPx);
  if (inlierPairs.length < 2) {
    // Fallback to the 2–3 tightest pairs if threshold was slightly strict
    const sorted = [...pairs].sort((a, b) => pointErrorPx(bestParams!, a) - pointErrorPx(bestParams!, b));
    inlierPairs = sorted.slice(0, Math.min(3, sorted.length));
  }

  const refined = fitWeightedSimilarity(inlierPairs) || bestParams;

  // One more IRLS pass (Huber-like downweighting of borderline points)
  if (inlierPairs.length >= 4) {
    const errors = inlierPairs.map((p) => pointErrorPx(refined, p));
    const medianErr = [...errors].sort((a, b) => a - b)[Math.floor(errors.length / 2)] || 10;
    const tightThresh = Math.max(14, medianErr * 2.2);
    const tightPairs = inlierPairs.filter((p) => pointErrorPx(refined, p) <= tightThresh);
    if (tightPairs.length >= 3) {
      const tighter = fitWeightedSimilarity(tightPairs);
      if (tighter) {
        inlierPairs = tightPairs;
        Object.assign(refined, tighter);
      }
    }
  }

  const center = mercatorPxToLatLng(refined.tx, refined.ty, geom.tileZoom);
  const mpp = metersPerPixelAt(center.lat, geom.tileZoom);
  const widthMeters = clampWidthMeters(refined.scalePx * mpp);
  const rotationDeg = normalizeRotationDeg((Math.atan2(refined.b, refined.a) * 180) / Math.PI);

  const rmsPx = Math.sqrt(
    inlierPairs.reduce((acc, p) => {
      const e = pointErrorPx(refined, p);
      return acc + e * e;
    }, 0) / Math.max(1, inlierPairs.length)
  );
  const residualMeters = Math.round(rmsPx * mpp);

  return {
    centerLat: Number(center.lat.toFixed(6)),
    centerLng: Number(center.lng.toFixed(6)),
    widthMeters,
    rotationDeg,
    residualMeters,
    inlierCount: inlierPairs.length,
    totalLandmarks: pairs.length,
    inliers: inlierPairs.map((p) => p.raw),
  };
}

/**
 * Computes the geographic bounding box covering an aligned reference image,
 * expanded by `paddingRatio` (e.g., 0.18 = +18% on each side) for Pass 2 zoom refinement.
 */
export function computeAlignedImageBounds(
  alignment: Pick<SolvedAlignment, "centerLat" | "centerLng" | "widthMeters" | "rotationDeg">,
  aspectRatio: number,
  paddingRatio = 0.2
): GeoBoundsBox {
  const safeAspect = Number.isFinite(aspectRatio) && aspectRatio > 0.1 ? aspectRatio : 1;
  const zoom = 15;
  const centerPx = latLngToMercatorPx(alignment.centerLat, alignment.centerLng, zoom);
  const mpp = Math.max(0.01, metersPerPixelAt(alignment.centerLat, zoom));
  const halfW = (alignment.widthMeters / mpp) * 0.5 * (1 + paddingRatio);
  const halfH = (alignment.widthMeters / safeAspect / mpp) * 0.5 * (1 + paddingRatio);

  const rad = (alignment.rotationDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const rotHalfW = halfW * cos + halfH * sin;
  const rotHalfH = halfW * sin + halfH * cos;

  const nw = mercatorPxToLatLng(centerPx.x - rotHalfW, centerPx.y - rotHalfH, zoom);
  const se = mercatorPxToLatLng(centerPx.x + rotHalfW, centerPx.y + rotHalfH, zoom);

  return {
    north: nw.lat,
    west: nw.lng,
    south: se.lat,
    east: se.lng,
  };
}

/**
 * Generates an SVG overlay with a subtle 10×10 normalized coordinate grid (100..900)
 * so the multimodal vision model can read off exact landmark coordinates with <1% drift.
 */
export function buildCoordinateGridSvg(width: number, height: number): Buffer {
  const lines: string[] = [];
  const labels: string[] = [];

  for (let step = 1; step <= 9; step++) {
    const val = step * 100;
    const x = Math.round((width * step) / 10);
    const y = Math.round((height * step) / 10);

    lines.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="rgba(220,38,38,0.28)" stroke-width="1" stroke-dasharray="4,4"/>`
    );
    lines.push(
      `<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="rgba(220,38,38,0.28)" stroke-width="1" stroke-dasharray="4,4"/>`
    );

    // Top X tick label
    labels.push(
      `<rect x="${x - 15}" y="2" width="30" height="14" rx="3" fill="rgba(255,255,255,0.82)"/>`,
      `<text x="${x}" y="12" text-anchor="middle" font-family="Arial,sans-serif" font-size="10" font-weight="700" fill="#b91c1c">${val}</text>`
    );
    // Left Y tick label
    labels.push(
      `<rect x="2" y="${y - 7}" width="26" height="14" rx="3" fill="rgba(255,255,255,0.82)"/>`,
      `<text x="15" y="${y + 3}" text-anchor="middle" font-family="Arial,sans-serif" font-size="10" font-weight="700" fill="#b91c1c">${val}</text>`
    );
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    ${lines.join("\n")}
    ${labels.join("\n")}
  </svg>`;
  return Buffer.from(svg, "utf8");
}
