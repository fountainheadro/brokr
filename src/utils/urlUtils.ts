/**
 * URL validation and normalization utilities for safe external linking.
 *
 * Ensures user- or scraper-supplied URLs only use safe `http:` or `https:` schemes,
 * neutralizing `javascript:`, `data:`, `vbscript:`, or malformed links before rendering.
 */

const ALLOWED_EXTERNAL_PROTOCOLS = new Set(["http:", "https:"]);
const SCHEME_PREFIX_REGEX = /^[a-zA-Z][a-zA-Z\d+\-.]*:/;

/**
 * Sanitizes an untrusted external URL string and guarantees an `http:` or `https:` protocol.
 *
 * - Returns `null` if the input is empty, malformed, or uses a disallowed protocol
 *   (e.g., `javascript:`, `data:`, `file:`).
 * - Prepends `https://` for protocol-relative (`//example.com`) or bare host URLs
 *   (`olx.ro/d/oferta/...`) when no scheme is present.
 */
export function sanitizeExternalHttpUrl(rawUrl?: string | null): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Reject ASCII control characters that could break URL parsing or headers
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  let candidate = trimmed;
  if (candidate.startsWith("//")) {
    candidate = `https:${candidate}`;
  } else if (!SCHEME_PREFIX_REGEX.test(candidate)) {
    // Only treat bare strings with a valid domain-like dot as external URLs
    if (!/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+([/:?#].*)?$/.test(candidate)) {
      return null;
    }
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (!ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol)) {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Builds a safe `tel:` href from an arbitrary phone string.
 * Preserves a leading `+` and strips all non-digit characters.
 */
export function buildSafeTelHref(rawPhone?: string | null): string {
  if (!rawPhone) return "";
  const cleaned = rawPhone.replace(/[^\d+]/g, "");
  if (!cleaned) return "";
  // Ensure `+` only appears at index 0
  const normalized = cleaned.startsWith("+")
    ? `+${cleaned.slice(1).replace(/\+/g, "")}`
    : cleaned.replace(/\+/g, "");
  return normalized.length >= 6 ? `tel:${normalized}` : "";
}
