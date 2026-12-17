/**
 * Privacy & publishing mode utilities for property geolocation.
 *
 * The CRM always stores the true internal address and pin coordinates so agents and
 * matching tools remain accurate, while external portals and public shares apply the
 * chosen `LocationPublishMode` ("none" | "approximate" | "exact").
 */

export type LocationPublishMode = "none" | "approximate" | "exact";

export const DEFAULT_LOCATION_PUBLISH_MODE: LocationPublishMode = "approximate";

/** Visual & publishing radius (meters) for approximate map disclosure. */
export const APPROXIMATE_LOCATION_RADIUS_METERS = 260;
export const MIN_APPROXIMATE_RADIUS_METERS = 80;
export const MAX_APPROXIMATE_RADIUS_METERS = 2000;

export function clampApproximateRadius(raw?: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return APPROXIMATE_LOCATION_RADIUS_METERS;
  return Math.round(
    Math.max(MIN_APPROXIMATE_RADIUS_METERS, Math.min(MAX_APPROXIMATE_RADIUS_METERS, num))
  );
}

export const LOCATION_PUBLISH_MODE_OPTIONS: ReadonlyArray<{
  value: LocationPublishMode;
  label: string;
}> = [
  { value: "none", label: "Nu publica localizare" },
  { value: "approximate", label: "Publică localizare aproximativă" },
  { value: "exact", label: "Publică localizare exactă" },
];

export function normalizeLocationPublishMode(raw?: unknown): LocationPublishMode {
  if (raw === "none" || raw === "approximate" || raw === "exact") {
    return raw;
  }
  const str = String(raw || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!str) return DEFAULT_LOCATION_PUBLISH_MODE;
  if (str === "nu publica localizare" || str === "fara" || str === "hidden" || str === "off") {
    return "none";
  }
  if (str === "publica localizare exacta" || str === "exacta" || str === "exact") {
    return "exact";
  }
  if (
    str === "publica localizare aproximativa" ||
    str === "aproximativa" ||
    str === "approx" ||
    str === "approximate"
  ) {
    return "approximate";
  }
  return DEFAULT_LOCATION_PUBLISH_MODE;
}

export function getLocationPublishModeLabel(mode?: unknown): string {
  const normalized = normalizeLocationPublishMode(mode);
  const found = LOCATION_PUBLISH_MODE_OPTIONS.find((opt) => opt.value === normalized);
  return found ? found.label : LOCATION_PUBLISH_MODE_OPTIONS[1].label;
}

function fnv1aHash32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Computes a deterministic off-center coordinate pair so the real property lies safely
 * inside a ~260m approximate circle without ever sitting at the exact mathematical center
 * and without jumping randomly across republishes.
 */
export function computeApproximateCoordinates(
  lat: number,
  lng: number,
  seed?: string | null
): { lat: number; lng: number; radiusMeters: number } {
  const key = (seed && String(seed).trim()) || `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const h1 = fnv1aHash32(`brokr:loc:angle:${key}`);
  const h2 = fnv1aHash32(`brokr:loc:dist:${key}`);

  const angleRad = ((h1 % 3600) / 3600) * Math.PI * 2;
  // Offset between 85m and 145m inside a 260m radius circle -> real pin always stays comfortably inside
  const offsetMeters = 85 + ((h2 % 1000) / 1000) * 60;

  const metersPerDegLat = 111_320;
  const metersPerDegLng = Math.max(10_000, 111_320 * Math.cos((lat * Math.PI) / 180));

  const dLat = (Math.sin(angleRad) * offsetMeters) / metersPerDegLat;
  const dLng = (Math.cos(angleRad) * offsetMeters) / metersPerDegLng;

  return {
    lat: Number((lat + dLat).toFixed(6)),
    lng: Number((lng + dLng).toFixed(6)),
    radiusMeters: APPROXIMATE_LOCATION_RADIUS_METERS,
  };
}

export interface ResolvedPublishableLocation {
  mode: LocationPublishMode;
  lat?: number;
  lng?: number;
  hideExactAddress: boolean;
  approximateRadiusMeters?: number;
}

/**
 * Translates internal coordinates + `LocationPublishMode` (and optional custom approximate
 * circle center & radius) into publishable coordinates and privacy flags.
 */
export function resolvePublishableLocation(params: {
  lat?: number | null;
  lng?: number | null;
  approxLat?: number | null;
  approxLng?: number | null;
  approxRadius?: number | null;
  mode?: unknown;
  seed?: string | null;
}): ResolvedPublishableLocation {
  const mode = normalizeLocationPublishMode(params.mode);
  const hasValidCoords =
    typeof params.lat === "number" &&
    typeof params.lng === "number" &&
    Number.isFinite(params.lat) &&
    Number.isFinite(params.lng) &&
    params.lat !== 0 &&
    params.lng !== 0;

  const hasCustomApproxCenter =
    typeof params.approxLat === "number" &&
    typeof params.approxLng === "number" &&
    Number.isFinite(params.approxLat) &&
    Number.isFinite(params.approxLng) &&
    params.approxLat !== 0 &&
    params.approxLng !== 0;

  if (mode === "none") {
    return {
      mode,
      hideExactAddress: true,
    };
  }

  if (mode === "exact") {
    return {
      mode,
      ...(hasValidCoords
        ? {
            lat: Number((params.lat as number).toFixed(6)),
            lng: Number((params.lng as number).toFixed(6)),
          }
        : {}),
      hideExactAddress: false,
    };
  }

  // "approximate"
  const radiusMeters = clampApproximateRadius(params.approxRadius);

  if (hasCustomApproxCenter) {
    return {
      mode,
      lat: Number((params.approxLat as number).toFixed(6)),
      lng: Number((params.approxLng as number).toFixed(6)),
      hideExactAddress: true,
      approximateRadiusMeters: radiusMeters,
    };
  }

  if (!hasValidCoords) {
    return {
      mode,
      hideExactAddress: true,
      approximateRadiusMeters: radiusMeters,
    };
  }

  const approx = computeApproximateCoordinates(params.lat as number, params.lng as number, params.seed);
  return {
    mode,
    lat: approx.lat,
    lng: approx.lng,
    hideExactAddress: true,
    approximateRadiusMeters: radiusMeters,
  };
}
