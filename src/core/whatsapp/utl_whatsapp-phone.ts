import { WHATSAPP_CUSTOMER_WINDOW_MS } from "./typ_whatsapp";

/**
 * Normalizes Romanian and international phone numbers to canonical E.164 (`+40723911931`).
 * Returns empty string if input has fewer than 8 digits.
 */
export function normalizePhoneToE164(raw: string | null | undefined): string {
  const str = String(raw || "").trim();
  if (!str) return "";

  const hasLeadingPlus = str.startsWith("+");
  const digits = str.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return "";

  if (hasLeadingPlus) {
    return `+${digits}`;
  }
  if (digits.startsWith("00") && digits.length >= 10) {
    return `+${digits.slice(2)}`;
  }
  // Standard Romanian 10-digit mobile/landline starting with 0 (e.g. 0723911931 -> +40723911931)
  if (digits.length === 10 && digits.startsWith("0")) {
    return `+40${digits.slice(1)}`;
  }
  // Romanian 9-digit mobile without leading 0 (e.g. 723911931 -> +40723911931)
  if (digits.length === 9 && digits.startsWith("7")) {
    return `+40${digits}`;
  }
  // Already prefixed with 40 (e.g. 40723911931)
  if (digits.length === 11 && digits.startsWith("40")) {
    return `+${digits}`;
  }

  return `+${digits}`;
}

/**
 * Returns Meta Cloud API digits-only format (`40723911931`) without leading `+`.
 */
export function toMetaPhoneDigits(phone: string | null | undefined): string {
  const e164 = normalizePhoneToE164(phone);
  return e164 ? e164.replace(/^\+/, "") : "";
}

/**
 * Formats an E.164 phone for clean Romanian UI display (`+40 723 911 931`).
 */
export function formatPhoneForDisplay(raw: string | null | undefined): string {
  const e164 = normalizePhoneToE164(raw);
  if (!e164) return String(raw || "").trim();
  const digits = e164.slice(1);
  if (digits.length === 11 && digits.startsWith("40")) {
    return `+40 ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  return e164;
}

/**
 * Checks whether two raw phone strings represent the same phone number.
 */
export function phonesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const normA = normalizePhoneToE164(a);
  const normB = normalizePhoneToE164(b);
  if (!normA || !normB) return false;
  return normA === normB;
}

/**
 * Builds a deterministic, Firestore-safe conversation document ID (`wa_40723911931`)
 * so each phone number maps O(1) to a single conversation thread per agency.
 */
export function buildConversationDocId(phone: string): string {
  const digits = toMetaPhoneDigits(phone);
  if (!digits) return "";
  return `wa_${digits}`;
}

/**
 * Returns true if the 24-hour customer service window is currently open.
 */
export function isCustomerServiceWindowOpen(
  windowExpiresAt: string | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!windowExpiresAt) return false;
  const expMs = Date.parse(windowExpiresAt);
  return Number.isFinite(expMs) && expMs > nowMs;
}

/**
 * Computes a new 24h customer service window expiration ISO timestamp from an inbound message time.
 */
export function computeWindowExpiresAt(fromIso?: string): string {
  const baseMs = fromIso ? Date.parse(fromIso) : Date.now();
  const safeBase = Number.isFinite(baseMs) ? baseMs : Date.now();
  return new Date(safeBase + WHATSAPP_CUSTOMER_WINDOW_MS).toISOString();
}

/**
 * Formats remaining time inside the 24h customer service window in Romanian.
 */
export function formatWindowRemainingLabel(
  windowExpiresAt: string | null | undefined,
  nowMs: number = Date.now()
): string | null {
  if (!windowExpiresAt) return null;
  const expMs = Date.parse(windowExpiresAt);
  if (!Number.isFinite(expMs) || expMs <= nowMs) return null;
  const diffMin = Math.max(1, Math.floor((expMs - nowMs) / 60000));
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours > 0) {
    return `${hours}h ${mins}m rămase`;
  }
  return `${mins}m rămase`;
}

/**
 * Substitutes `{{1}}`, `{{2}}`, ... placeholders in a WhatsApp template body.
 */
export function renderWhatsAppTemplateBody(bodyText: string, params: string[]): string {
  return String(bodyText || "").replace(/\{\{(\d+)\}\}/g, (_match, rawIndex) => {
    const idx = Number(rawIndex) - 1;
    const val = idx >= 0 && idx < params.length ? String(params[idx] ?? "").trim() : "";
    return val || `{{${rawIndex}}}`;
  });
}

/**
 * Formats chat timestamp cleanly (HH:mm for today, "Ieri" for yesterday, DD.MM.YYYY otherwise).
 */
export function formatChatTimestamp(iso: string | null | undefined, nowMs: number = Date.now()): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date(nowMs);
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) return "Ieri";
  return date.toLocaleDateString("ro-RO", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function formatChatDayDivider(iso: string | null | undefined, nowMs: number = Date.now()): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date(nowMs);
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) return "Astăzi";
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) return "Ieri";
  return date.toLocaleDateString("ro-RO", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function getInitials(name: string | null | undefined): string {
  const clean = String(name || "").trim();
  if (!clean) return "WA";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
}
