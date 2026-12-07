/**
 * Pure image URL normalization & proxy-blocklist validation helpers
 * shared across media proxy, regeneration, enhancement, and scraping handlers.
 */

export function normalizeCleanImageUrl(rawUrl: string): string {
  let cleanUrl = rawUrl.trim();
  if (cleanUrl.startsWith("//")) {
    cleanUrl = "https:" + cleanUrl;
  }
  if (cleanUrl.startsWith("https://") && cleanUrl.includes(":443/")) {
    cleanUrl = cleanUrl.replace(":443/", "/");
  }
  return cleanUrl;
}

const IMAGE_PROXY_SOCIAL_BLOCKED = [
  "facebook.com",
  "linkedin.com",
  "twitter.com",
  "instagram.com",
  "youtube.com",
];

const IMAGE_PROXY_ASSET_BLOCKLIST = [
  "splash",
  "manifest",
  "android-icon",
  "apple-icon",
  "apple-touch-icon",
  "favicon",
  "site-logo",
  "loading",
  "loader",
  "default-image",
  "placeholder",
];

export function getCleanImageValidationError(cleanUrl: string): string | null {
  const lowerUrl = cleanUrl.toLowerCase();
  if (IMAGE_PROXY_SOCIAL_BLOCKED.some((s) => lowerUrl.includes(s))) {
    return "Social media links are not images";
  }
  if (IMAGE_PROXY_ASSET_BLOCKLIST.some((b) => lowerUrl.includes(b))) {
    return "Skipped application assets / placeholders";
  }
  return null;
}
