import { PORTAL_CATALOG, type PortalCatalogEntry } from "../portals/cfg_portal-catalog";

export type SocialMediaPlatformId =
  | "facebook"
  | "instagram"
  | "threads"
  | "tiktok"
  | "x"
  | "youtube";

export interface SocialMediaPlatformDefinition {
  id: SocialMediaPlatformId;
  label: string;
  color: string;
  description: string;
  aliases: readonly string[];
}

/**
 * Canonical Social Media platforms configured in `Administrativ -> Configurare -> Social media`.
 * Strictly ordered alphabetically.
 */
export const SOCIAL_MEDIA_PLATFORMS: readonly SocialMediaPlatformDefinition[] = [
  {
    id: "facebook",
    label: "Facebook",
    color: "#1877F2",
    description: "Solicitări și lead-uri provenite din pagini, grupuri sau reclame Facebook.",
    aliases: ["facebook", "fb", "facebook.com", "fb.com", "meta", "messenger"],
  },
  {
    id: "instagram",
    label: "Instagram",
    color: "#E1306C",
    description: "Solicitări și lead-uri provenite din profil, mesaje directe sau campanii Instagram.",
    aliases: ["instagram", "ig", "insta", "instagram.com"],
  },
  {
    id: "threads",
    label: "Threads",
    color: "#111827",
    description: "Solicitări și lead-uri provenite din postări sau mesaje Threads.",
    aliases: ["threads", "threads.net"],
  },
  {
    id: "tiktok",
    label: "TikTok",
    color: "#0D9488",
    description: "Solicitări și lead-uri provenite din clipuri sau campanii TikTok.",
    aliases: ["tiktok", "tik tok", "tiktok.com"],
  },
  {
    id: "x",
    label: "X",
    color: "#334155",
    description: "Solicitări și lead-uri provenite de pe platforma X (fost Twitter).",
    aliases: ["x", "x.com", "twitter", "twitter.com"],
  },
  {
    id: "youtube",
    label: "YouTube",
    color: "#DC2626",
    description: "Solicitări și lead-uri provenite din videoclipuri sau campanii YouTube.",
    aliases: ["youtube", "yt", "youtube.com", "youtu.be"],
  },
] as const;

export const SOCIAL_MEDIA_PLATFORM_IDS: readonly SocialMediaPlatformId[] =
  SOCIAL_MEDIA_PLATFORMS.map((p) => p.id);

const SOCIAL_MEDIA_BY_ID = new Map<SocialMediaPlatformId, SocialMediaPlatformDefinition>(
  SOCIAL_MEDIA_PLATFORMS.map((p) => [p.id, p])
);

export type OtherSourceKey = "Telefon" | "Email" | "Vizita" | "Altele";

export interface OtherSourceDefinition {
  key: OtherSourceKey;
  label: string;
  color: string;
}

export const OTHER_SOURCE_OPTIONS: readonly OtherSourceDefinition[] = [
  { key: "Telefon", label: "Telefon", color: "#1E3A5F" },
  { key: "Email", label: "Email", color: "#2563EB" },
  { key: "Vizita", label: "Vizită", color: "#C9A227" },
  { key: "Altele", label: "Altele", color: "#94A3B8" },
] as const;

export type CallCenterMainSourceCategory = "portals" | "socialMedia" | "otherSources";

export const CALL_CENTER_CATEGORY_META: Record<
  CallCenterMainSourceCategory,
  { key: CallCenterMainSourceCategory; label: string; color: string }
> = {
  portals: {
    key: "portals",
    label: "Platforme imobiliare",
    color: "#2563EB",
  },
  socialMedia: {
    key: "socialMedia",
    label: "Social media",
    color: "#C9A227",
  },
  otherSources: {
    key: "otherSources",
    label: "Alte surse",
    color: "#1E293B",
  },
};

const PORTAL_COLOR_PALETTE: Record<string, string> = {
  publi24_romimo: "#D97706",
  storia_ro: "#4F46E5",
  imobiliare_ro: "#16A34A",
  olx_ro: "#0D9488",
  anuntul_ro: "#E11D48",
};

const FALLBACK_PORTAL_COLORS = ["#2563EB", "#7C3AED", "#0284C7", "#059669", "#EA580C"] as const;

export interface ActivePortalSourceOption {
  providerId: string;
  label: string;
  color: string;
}

export function getPortalChartColor(providerId: string, idx = 0): string {
  return PORTAL_COLOR_PALETTE[providerId] || FALLBACK_PORTAL_COLORS[idx % FALLBACK_PORTAL_COLORS.length];
}

export function resolveEnabledPortalSourceOptions(
  enabledProviderIds: readonly string[]
): ActivePortalSourceOption[] {
  const enabledSet = new Set(
    (enabledProviderIds || [])
      .map((id) => String(id || "").trim())
      .filter((id) => Boolean(id) && id !== "mock_portal")
  );
  const catalogById = new Map<string, PortalCatalogEntry>(
    PORTAL_CATALOG.map((entry) => [entry.providerId, entry])
  );

  const ordered: ActivePortalSourceOption[] = [];
  for (const entry of PORTAL_CATALOG) {
    if (enabledSet.has(entry.providerId)) {
      ordered.push({
        providerId: entry.providerId,
        label: entry.displayName,
        color: getPortalChartColor(entry.providerId, ordered.length),
      });
      enabledSet.delete(entry.providerId);
    }
  }
  for (const extraId of enabledSet) {
    const entry = catalogById.get(extraId);
    ordered.push({
      providerId: extraId,
      label: entry?.displayName || extraId,
      color: getPortalChartColor(extraId, ordered.length),
    });
  }
  return ordered;
}

export function sanitizeEnabledSocialMediaIds(
  rawIds: unknown
): SocialMediaPlatformId[] {
  if (!Array.isArray(rawIds)) return [];
  const validSet = new Set<SocialMediaPlatformId>();
  for (const item of rawIds) {
    const clean = String(item || "").trim().toLowerCase() as SocialMediaPlatformId;
    if (SOCIAL_MEDIA_BY_ID.has(clean)) {
      validSet.add(clean);
    }
  }
  // Always return in canonical alphabetical order
  return SOCIAL_MEDIA_PLATFORM_IDS.filter((id) => validSet.has(id));
}

export function getSocialMediaPlatformById(
  id: SocialMediaPlatformId
): SocialMediaPlatformDefinition | undefined {
  return SOCIAL_MEDIA_BY_ID.get(id);
}

function normalizeSourceText(value: unknown): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export function resolveRealEstatePortalId(rawSource?: unknown, rawUrl?: unknown): string | null {
  const combined = `${normalizeSourceText(rawSource)} ${normalizeSourceText(rawUrl)}`.trim();
  if (!combined) return null;

  if (combined.includes("storia")) return "storia_ro";
  if (combined.includes("imobiliare.ro") || combined === "imobiliare" || combined.includes("imobiliare_ro")) {
    return "imobiliare_ro";
  }
  if (combined.includes("olx")) return "olx_ro";
  if (combined.includes("publi24") || combined.includes("romimo")) return "publi24_romimo";
  if (combined.includes("anuntul")) return "anuntul_ro";
  return null;
}

export function resolveSocialMediaPlatformId(
  rawSource?: unknown,
  rawUrl?: unknown
): SocialMediaPlatformId | null {
  const srcNorm = normalizeSourceText(rawSource);
  const urlNorm = normalizeSourceText(rawUrl);

  for (const platform of SOCIAL_MEDIA_PLATFORMS) {
    if (srcNorm) {
      if (srcNorm === platform.id || srcNorm === normalizeSourceText(platform.label)) {
        return platform.id;
      }
      for (const alias of platform.aliases) {
        if (alias.length <= 2) {
          if (srcNorm === alias) return platform.id;
        } else if (srcNorm === alias || srcNorm.includes(alias)) {
          return platform.id;
        }
      }
    }
    if (urlNorm) {
      for (const alias of platform.aliases) {
        if (alias.includes(".") && urlNorm.includes(alias)) {
          return platform.id;
        }
      }
    }
  }
  return null;
}

export function resolveOtherSourceKey(
  rawSource?: unknown,
  fallback?: OtherSourceKey
): OtherSourceKey {
  const norm = normalizeSourceText(rawSource);
  if (norm) {
    if (
      norm.includes("telefon") ||
      norm.includes("phone") ||
      norm.includes("apel") ||
      norm.includes("call") ||
      norm.includes("whatsapp") ||
      norm.includes("sms")
    ) {
      return "Telefon";
    }
    if (norm.includes("email") || norm.includes("e-mail") || norm.includes("mail")) {
      return "Email";
    }
    if (
      norm.includes("vizit") ||
      norm.includes("birou") ||
      norm.includes("sediu") ||
      norm.includes("direct") ||
      norm.includes("walk-in") ||
      norm.includes("office")
    ) {
      return "Vizita";
    }
  }
  return fallback || "Altele";
}

export interface ClassifiedCallCenterSource {
  category: CallCenterMainSourceCategory;
  portalId?: string;
  socialMediaId?: SocialMediaPlatformId;
  otherKey?: OtherSourceKey;
}

/**
 * Classifies a CRM record's real source into one of the three Call Center categories
 * using ONLY the agency's enabled publishing portals, enabled social media platforms,
 * and standard `Alte surse` (`Telefon`, `Email`, `Vizită`, `Altele`).
 */
export function classifyCallCenterSource(params: {
  source?: unknown;
  url?: unknown;
  enabledPortalIds: ReadonlySet<string>;
  enabledSocialIds: ReadonlySet<SocialMediaPlatformId>;
  fallbackOtherKey?: OtherSourceKey;
}): ClassifiedCallCenterSource {
  const portalId = resolveRealEstatePortalId(params.source, params.url);
  if (portalId && params.enabledPortalIds.has(portalId)) {
    return { category: "portals", portalId };
  }

  const socialId = resolveSocialMediaPlatformId(params.source, params.url);
  if (socialId && params.enabledSocialIds.has(socialId)) {
    return { category: "socialMedia", socialMediaId: socialId };
  }

  return {
    category: "otherSources",
    otherKey: resolveOtherSourceKey(params.source, params.fallbackOtherKey),
  };
}
