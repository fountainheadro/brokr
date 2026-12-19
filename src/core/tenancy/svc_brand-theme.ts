export const DEFAULT_BRAND_PRIMARY = "#051D35";
export const DEFAULT_BRAND_ACCENT = "#BE9662";

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const THEME_CACHE_STORAGE_KEY = "brokr_brand_theme_v1";

export interface ResolvedBrandPalette {
  primary: string;
  primaryHover: string;
  primaryRgb: string;
  accent: string;
  accentHover: string;
  accentRgb: string;
}

export function normalizeHexColor(raw: string | null | undefined, fallback: string): string {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (HEX_COLOR_RE.test(trimmed)) {
      return trimmed.toUpperCase();
    }
  }
  return fallback;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 5,
    Number.isFinite(g) ? g : 29,
    Number.isFinite(b) ? b : 53,
  ];
}

function rgbTupleToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function hexToRgbTriplet(hex: string): string {
  const [r, g, b] = hexToRgbTuple(hex);
  return `${r}, ${g}, ${b}`;
}

/**
 * Computes a visually balanced hover shade for any brand color:
 * - Very dark colors (like default #051D35) gently lighten so hover states stay crisp.
 * - Medium and light colors (like default #BE9662) gently darken for clear feedback.
 */
export function deriveBrandHoverColor(hex: string, role: "primary" | "accent"): string {
  const normalized = normalizeHexColor(
    hex,
    role === "primary" ? DEFAULT_BRAND_PRIMARY : DEFAULT_BRAND_ACCENT
  );

  // Preserve exact canonical default hover tones for the default palette
  if (role === "primary" && normalized === DEFAULT_BRAND_PRIMARY) {
    return "#0A2B4A";
  }
  if (role === "accent" && normalized === DEFAULT_BRAND_ACCENT) {
    return "#A8824F";
  }

  const rgb = hexToRgbTuple(normalized);
  const lum = relativeLuminance(rgb);

  if (lum < 0.09) {
    // Lift very dark colors slightly toward white/tint
    const lift = 0.11;
    return rgbTupleToHex(
      rgb[0] + (255 - rgb[0]) * lift,
      rgb[1] + (255 - rgb[1]) * lift,
      rgb[2] + (255 - rgb[2]) * lift
    );
  }

  // Darken medium/light colors by ~12%
  const factor = 0.88;
  return rgbTupleToHex(rgb[0] * factor, rgb[1] * factor, rgb[2] * factor);
}

export function resolveBrandPalette(
  primaryHex?: string | null,
  accentHex?: string | null
): ResolvedBrandPalette {
  const primary = normalizeHexColor(primaryHex, DEFAULT_BRAND_PRIMARY);
  const accent = normalizeHexColor(accentHex, DEFAULT_BRAND_ACCENT);
  return {
    primary,
    primaryHover: deriveBrandHoverColor(primary, "primary"),
    primaryRgb: hexToRgbTriplet(primary),
    accent,
    accentHover: deriveBrandHoverColor(accent, "accent"),
    accentRgb: hexToRgbTriplet(accent),
  };
}

/**
 * Applies the active agency's primary and accent colors globally to `:root` CSS custom properties
 * so every Tailwind utility (`bg-brand-navy`, `text-brand-gold`, opacity modifiers, borders,
 * focus rings, SVGs, map pins, and canvas strokes) updates dynamically in real time.
 */
export function applyAgencyBrandTheme(
  primaryHex?: string | null,
  accentHex?: string | null,
  options?: { persistCache?: boolean }
): ResolvedBrandPalette {
  const palette = resolveBrandPalette(primaryHex, accentHex);

  if (typeof document !== "undefined" && document.documentElement) {
    const root = document.documentElement.style;
    root.setProperty("--brand-primary", palette.primary);
    root.setProperty("--brand-primary-hover", palette.primaryHover);
    root.setProperty("--brand-primary-rgb", palette.primaryRgb);
    root.setProperty("--color-primary", palette.primary);
    root.setProperty("--color-brand-navy", palette.primary);
    root.setProperty("--color-brand-navy-hover", palette.primaryHover);
    root.setProperty("--color-brand-navy-light", `rgba(${palette.primaryRgb}, 0.06)`);
    root.setProperty("--color-brand-navy-border", `rgba(${palette.primaryRgb}, 0.15)`);
    root.setProperty("--color-text-main", palette.primary);

    root.setProperty("--brand-accent", palette.accent);
    root.setProperty("--brand-accent-hover", palette.accentHover);
    root.setProperty("--brand-accent-rgb", palette.accentRgb);
    root.setProperty("--color-accent", palette.accent);
    root.setProperty("--color-accent-light", `rgba(${palette.accentRgb}, 0.12)`);
    root.setProperty("--color-brand-gold", palette.accent);
    root.setProperty("--color-brand-gold-hover", palette.accentHover);
    root.setProperty("--color-brand-gold-light", `rgba(${palette.accentRgb}, 0.12)`);
    root.setProperty("--color-brand-gold-border", `rgba(${palette.accentRgb}, 0.28)`);
    root.setProperty("--sign-glow-rgb", palette.accentRgb);
  }

  if (options?.persistCache !== false && typeof window !== "undefined") {
    try {
      const host = window.location.hostname.toLowerCase();
      if (!host.startsWith("admin.") && !window.location.pathname.startsWith("/platform")) {
        localStorage.setItem(
          THEME_CACHE_STORAGE_KEY,
          JSON.stringify({
            host,
            primary: palette.primary,
            accent: palette.accent,
          })
        );
      }
    } catch {
      // Ignore storage quota or private mode restrictions
    }
  }

  return palette;
}

/**
 * Restores cached agency colors synchronously on boot to avoid a flash of default colors
 * while `/api/tenant/me` or `/api/tenant/resolve` completes.
 */
export function hydrateCachedAgencyBrandTheme(): void {
  if (typeof window === "undefined") return;
  try {
    const host = window.location.hostname.toLowerCase();
    if (host.startsWith("admin.") || window.location.pathname.startsWith("/platform")) {
      applyAgencyBrandTheme(DEFAULT_BRAND_PRIMARY, DEFAULT_BRAND_ACCENT, { persistCache: false });
      return;
    }
    const raw = localStorage.getItem(THEME_CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.host === host && (parsed.primary || parsed.accent)) {
      applyAgencyBrandTheme(parsed.primary, parsed.accent, { persistCache: false });
    }
  } catch {
    // Ignore malformed cache
  }
}

/**
 * Reads the currently active runtime brand colors from `:root` (for imperative APIs like Canvas 2D or Leaflet).
 */
export function getActiveBrandColors(): ResolvedBrandPalette {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return resolveBrandPalette(DEFAULT_BRAND_PRIMARY, DEFAULT_BRAND_ACCENT);
  }
  const computed = getComputedStyle(document.documentElement);
  const primary = computed.getPropertyValue("--color-brand-navy").trim() || DEFAULT_BRAND_PRIMARY;
  const accent = computed.getPropertyValue("--color-brand-gold").trim() || DEFAULT_BRAND_ACCENT;
  return resolveBrandPalette(primary, accent);
}
