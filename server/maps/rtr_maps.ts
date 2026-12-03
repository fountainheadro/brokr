import { Router, type Request, type Response } from "express";
import axios from "axios";
import { mwAuthentication } from "../middleware/mw_authentication";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";

/**
 * Authenticated Google Maps Platform runtime config & Geocoding REST API proxy.
 * Uses the Geocoding HTTP REST API (https://developers.google.com/maps/documentation/geocoding/overview?utm_campaign=gmp_mcp_codeassist_v1_aistudio)
 * server-side to avoid browser CORS restrictions and legacy JS Geocoder activation errors.
 */
export const mapsRouter = Router();

const GEOCODING_API_URL = "https://maps.googleapis.com/maps/api/geocode/json";

function getGoogleMapsApiKey(): string {
  const key = (
    process.env.GOOGLE_MAPS_PLATFORM_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    ""
  ).trim();
  if (!key || key === "YOUR_API_KEY") {
    return "";
  }
  return key;
}

/**
 * Forwards the browser Origin/Referer when calling Google APIs so Website-restricted
 * browser API keys remain valid through the same-origin backend proxy.
 */
function resolveForwardReferer(req: Request): string {
  const rawReferer = typeof req.headers.referer === "string" ? req.headers.referer.trim() : "";
  if (rawReferer && /^https?:\/\//i.test(rawReferer)) {
    return rawReferer;
  }
  const rawOrigin = typeof req.headers.origin === "string" ? req.headers.origin.trim() : "";
  if (rawOrigin && /^https?:\/\//i.test(rawOrigin)) {
    return `${rawOrigin.replace(/\/+$/, "")}/`;
  }
  const forwardedHost = Array.isArray(req.headers["x-forwarded-host"])
    ? req.headers["x-forwarded-host"][0]
    : req.headers["x-forwarded-host"];
  const host = (forwardedHost || req.get("host") || "").trim();
  if (!host) return "";
  const isLocal = host.includes("localhost") || host.includes("127.0.0.1");
  return `${isLocal ? "http" : "https"}://${host}/`;
}

function extractAddressComponent(
  components: Array<{ long_name?: string; short_name?: string; types?: string[] }> | undefined,
  type: string
): string {
  if (!Array.isArray(components)) return "";
  const match = components.find((c) => Array.isArray(c.types) && c.types.includes(type));
  return (match?.long_name || match?.short_name || "").trim();
}

mapsRouter.use(mwAuthentication);

/**
 * Returns the runtime Google Maps JavaScript API browser key configured on the server
 * (e.g. Cloud Run environment variable GOOGLE_MAPS_PLATFORM_KEY).
 */
mapsRouter.get("/config", (_req: Request, res: Response) => {
  const apiKey = getGoogleMapsApiKey();
  res.setHeader("Cache-Control", "private, max-age=300");
  res.json(
    createSuccessResponse({
      apiKey,
      configured: Boolean(apiKey),
    })
  );
});

/**
 * Forward Geocoding proxy: converts a street address into { lat, lng, formattedAddress }.
 */
mapsRouter.get("/geocode", async (req: Request, res: Response) => {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    res
      .status(503)
      .json(createErrorResponse("CONFIGURATION_ERROR", "Cheia Google Maps Platform nu este configurată pe server."));
    return;
  }

  const address = typeof req.query.address === "string" ? req.query.address.trim() : "";
  if (!address || address.length > 300) {
    res
      .status(400)
      .json(createErrorResponse("VALIDATION_ERROR", "Parametrul address este obligatoriu (max 300 caractere)."));
    return;
  }

  try {
    const referer = resolveForwardReferer(req);
    const response = await axios.get(GEOCODING_API_URL, {
      params: {
        address,
        region: "ro",
        language: "ro",
        components: "country:RO",
        key: apiKey,
      },
      headers: referer ? { Referer: referer } : undefined,
      timeout: 8_000,
    });

    const data = response.data || {};
    const status = String(data.status || "");

    if (status === "OVER_QUERY_LIMIT") {
      res
        .status(429)
        .json(createErrorResponse("RATE_LIMIT_EXCEEDED", "Limita de cereri Google Geocoding a fost atinsă."));
      return;
    }

    if (status === "REQUEST_DENIED") {
      res
        .status(403)
        .json(
          createErrorResponse(
            "FORBIDDEN",
            data.error_message || "Accesul la Google Geocoding API a fost refuzat."
          )
        );
      return;
    }

    const firstResult = Array.isArray(data.results) ? data.results[0] : null;
    const loc = firstResult?.geometry?.location;
    if (
      status !== "OK" ||
      !loc ||
      typeof loc.lat !== "number" ||
      typeof loc.lng !== "number"
    ) {
      res.json(createSuccessResponse({ found: false, location: null }));
      return;
    }

    res.json(
      createSuccessResponse({
        found: true,
        location: { lat: loc.lat, lng: loc.lng },
        formattedAddress: String(firstResult.formatted_address || ""),
      })
    );
  } catch (err: any) {
    const httpStatus = err?.response?.status === 429 ? 429 : 502;
    res
      .status(httpStatus)
      .json(
        createErrorResponse(
          httpStatus === 429 ? "RATE_LIMIT_EXCEEDED" : "INTERNAL_ERROR",
          "Nu s-a putut geocoda adresa prin Google Maps Platform."
        )
      );
  }
});

/**
 * Reverse Geocoding proxy: converts { lat, lng } into structured { strada, numar, formattedAddress }.
 */
mapsRouter.get("/reverse-geocode", async (req: Request, res: Response) => {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    res
      .status(503)
      .json(createErrorResponse("CONFIGURATION_ERROR", "Cheia Google Maps Platform nu este configurată pe server."));
    return;
  }

  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    res
      .status(400)
      .json(createErrorResponse("VALIDATION_ERROR", "Coordonatele lat/lng sunt invalide."));
    return;
  }

  const referer = resolveForwardReferer(req);
  const fetchReverse = async (withResultTypeFilter: boolean) => {
    const params: Record<string, string> = {
      latlng: `${lat},${lng}`,
      language: "ro",
      key: apiKey,
    };
    if (withResultTypeFilter) {
      params.result_type = "street_address|route|premise";
    }
    const response = await axios.get(GEOCODING_API_URL, {
      params,
      headers: referer ? { Referer: referer } : undefined,
      timeout: 8_000,
    });
    return response.data || {};
  };

  try {
    let data = await fetchReverse(true);
    if (data.status === "ZERO_RESULTS") {
      data = await fetchReverse(false);
    }

    const status = String(data.status || "");
    if (status === "OVER_QUERY_LIMIT") {
      res
        .status(429)
        .json(createErrorResponse("RATE_LIMIT_EXCEEDED", "Limita de cereri Google Reverse Geocoding a fost atinsă."));
      return;
    }

    if (status === "REQUEST_DENIED") {
      res
        .status(403)
        .json(
          createErrorResponse(
            "FORBIDDEN",
            data.error_message || "Accesul la Google Geocoding API a fost refuzat."
          )
        );
      return;
    }

    const results = Array.isArray(data.results) ? data.results : [];
    const bestResult =
      results.find((r: any) => Boolean(extractAddressComponent(r?.address_components, "route"))) ||
      results[0];

    if (status !== "OK" || !bestResult) {
      res.json(createSuccessResponse({ found: false, strada: "", numar: "" }));
      return;
    }

    const strada = extractAddressComponent(bestResult.address_components, "route");
    const numar = extractAddressComponent(bestResult.address_components, "street_number");

    res.json(
      createSuccessResponse({
        found: Boolean(strada),
        strada,
        numar,
        formattedAddress: String(bestResult.formatted_address || ""),
      })
    );
  } catch (err: any) {
    const httpStatus = err?.response?.status === 429 ? 429 : 502;
    res
      .status(httpStatus)
      .json(
        createErrorResponse(
          httpStatus === 429 ? "RATE_LIMIT_EXCEEDED" : "INTERNAL_ERROR",
          "Nu s-a putut identifica adresa pentru coordonatele selectate."
        )
      );
  }
});
