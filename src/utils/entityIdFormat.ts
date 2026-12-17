/**
 * Shared agency-local entity ID formatting and legacy-safe normalization helpers.
 * All sequential IDs start at 1 and increment by +1 with NO leading zeros:
 * - Staff:               ST1, ST2, ..., ST18 (normalizes legacy S1 / ST00018 -> ST1 / ST18)
 * - Contacts:            CO1, CO2, ..., CO18 (normalizes legacy C1 / CO00018 -> CO1 / CO18)
 * - Generated Documents: DO1, DO2, ..., DO18 (normalizes legacy CTR1 / DO00018 -> DO1 / DO18)
 * - Other prefixed IDs:  RL1, RR1, RP1, RM1, SL1, SR1, SP1, SM1, CT1, D1, A1, ...
 */

export const ENTITY_ID_PAD_LENGTH = 0;

const STAFF_CODE_RE = /^(?:ST|S)(\d+)$/i;
const CONTACT_CODE_RE = /^(?:CO|C)(\d+)$/i;
const GENERATED_DOC_CODE_RE = /^(?:DO|CTR)(\d+)$/i;
const PREFIXED_SEQ_CODE_RE = /^([A-Z]{1,3})0*(\d+)$/i;
const DAILY_SEQ_CODE_RE = /^(\d{4}-\d{2}-\d{2})-0*(\d+)$/;

function formatEntityNumber(num: number | string): string {
  const digits = String(num).replace(/^0+(?=\d)/, "");
  const parsed = parseInt(digits, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return "1";
  return String(Math.floor(parsed));
}

export function formatMatchingCode(scope: "rent" | "sale", num: number | string): string {
  const prefix = scope === "rent" ? "RM" : "SM";
  return `${prefix}${formatEntityNumber(num)}`;
}

export function formatStaffCode(num: number): string {
  return `ST${formatEntityNumber(num)}`;
}

export function formatContactCode(num: number): string {
  return `CO${formatEntityNumber(num)}`;
}

export function formatGeneratedDocumentCode(num: number): string {
  return `DO${formatEntityNumber(num)}`;
}

/**
 * Normalizes a staff ID (`ST00001`, `ST12`, or legacy `S1`) into `ST1` / `ST12` (no leading zeros).
 * Returns `""` for non-code identifiers such as Firestore doc slugs (`stf_...`).
 */
export function normalizeStaffCode(raw?: unknown): string {
  const clean = String(raw ?? "").trim();
  const match = clean.match(STAFF_CODE_RE);
  if (!match || !match[1]) return "";
  return `ST${formatEntityNumber(match[1])}`;
}

/**
 * Normalizes a contact ID (`CO00018`, `CO18`, or legacy `C1`) into `CO18` / `CO1` (no leading zeros).
 * Returns `""` if not a valid contact code.
 */
export function normalizeContactCode(raw?: unknown): string {
  const clean = String(raw ?? "").trim();
  const match = clean.match(CONTACT_CODE_RE);
  if (!match || !match[1]) return "";
  return `CO${formatEntityNumber(match[1])}`;
}

/**
 * Normalizes a generated document code (`DO00001`, `DO12`, or legacy `CTR1`) into `DO1` / `DO12` (no leading zeros).
 * Returns `""` if not a valid generated document code.
 */
export function normalizeGeneratedDocumentCode(raw?: unknown): string {
  const clean = String(raw ?? "").trim();
  const match = clean.match(GENERATED_DOC_CODE_RE);
  if (!match || !match[1]) return "";
  return `DO${formatEntityNumber(match[1])}`;
}

/**
 * Strips leading zeros from any sequential prefixed entity ID (e.g. `CO0018` -> `CO18`,
 * `ST00001` -> `ST1`, `DO00003` -> `DO3`, `RP0007` -> `RP7`, `D01` -> `D1`, `CT002` -> `CT2`,
 * `2026-12-06-01` -> `2026-12-06-1`) while leaving non-sequential slugs/UUIDs untouched.
 */
export function normalizeSequentialEntityCode(raw?: unknown): string {
  const clean = String(raw ?? "").trim();
  if (!clean) return "";

  const dailyMatch = clean.match(DAILY_SEQ_CODE_RE);
  if (dailyMatch && dailyMatch[1] && dailyMatch[2]) {
    return `${dailyMatch[1]}-${formatEntityNumber(dailyMatch[2])}`;
  }

  const staffNorm = normalizeStaffCode(clean);
  if (staffNorm) return staffNorm;

  const contactNorm = normalizeContactCode(clean);
  if (contactNorm) return contactNorm;

  const docNorm = normalizeGeneratedDocumentCode(clean);
  if (docNorm) return docNorm;

  const seqMatch = clean.match(PREFIXED_SEQ_CODE_RE);
  if (seqMatch && seqMatch[1] && seqMatch[2]) {
    return `${seqMatch[1].toUpperCase()}${formatEntityNumber(seqMatch[2])}`;
  }

  return clean;
}

export function resolveStaffDisplayCode(
  staffId?: unknown,
  personalId?: unknown,
  fallbackIndex?: number
): string {
  const normalized = normalizeStaffCode(staffId) || normalizeStaffCode(personalId);
  if (normalized) return normalized;
  if (typeof fallbackIndex === "number" && fallbackIndex >= 0) {
    return formatStaffCode(fallbackIndex + 1);
  }
  return "";
}

export function resolveContactDisplayCode(
  contactId?: unknown,
  fallbackIndex?: number
): string {
  const normalized = normalizeContactCode(contactId);
  if (normalized) return normalized;
  if (typeof fallbackIndex === "number" && fallbackIndex >= 0) {
    return formatContactCode(fallbackIndex + 1);
  }
  return String(contactId ?? "").trim();
}

export function areContactCodesEquivalent(a?: unknown, b?: unknown): boolean {
  const rawA = String(a ?? "").trim().toUpperCase();
  const rawB = String(b ?? "").trim().toUpperCase();
  if (!rawA || !rawB) return false;
  if (rawA === rawB) return true;
  const normA = normalizeContactCode(rawA);
  const normB = normalizeContactCode(rawB);
  return Boolean(normA && normB && normA === normB);
}

export function areStaffCodesEquivalent(a?: unknown, b?: unknown): boolean {
  const rawA = String(a ?? "").trim().toUpperCase();
  const rawB = String(b ?? "").trim().toUpperCase();
  if (!rawA || !rawB) return false;
  if (rawA === rawB) return true;
  const normA = normalizeStaffCode(rawA);
  const normB = normalizeStaffCode(rawB);
  return Boolean(normA && normB && normA === normB);
}
