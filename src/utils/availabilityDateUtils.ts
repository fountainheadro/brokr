/**
 * Utilities for handling "Disponibilitate" as a single-day ISO date (YYYY-MM-DD),
 * restricting selection to today or future dates, and formatting for display (DD.MM.YYYY).
 */

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const RO_DATE_RE = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

/**
 * Returns today's date in the user's local timezone as YYYY-MM-DD.
 */
export function getTodayLocalIsoDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/**
 * Parses a supported date string (YYYY-MM-DD, DD.MM.YYYY, DD/MM/YYYY, DD-MM-YYYY)
 * into a canonical YYYY-MM-DD string. Returns "" for empty or non-date strings.
 */
export function parseAvailabilityIsoDate(raw?: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const isoMatch = trimmed.match(ISO_DATE_RE);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
    return "";
  }

  const roMatch = trimmed.match(RO_DATE_RE);
  if (roMatch) {
    const day = Number(roMatch[1]);
    const month = Number(roMatch[2]);
    const year = Number(roMatch[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
    return "";
  }

  return "";
}

/**
 * Returns true if the provided string is a valid YYYY-MM-DD date representing today or a future day.
 */
export function isTodayOrFutureIsoDate(raw?: unknown): boolean {
  const iso = parseAvailabilityIsoDate(raw);
  if (!iso) return false;
  return iso >= getTodayLocalIsoDate();
}

/**
 * Sanitizes a date input value so that only empty string or today/future YYYY-MM-DD is accepted.
 * Returns "" if invalid or in the past (for strict validation on submit/save).
 */
export function normalizeTodayOrFutureIsoDate(raw?: unknown): string {
  const iso = parseAvailabilityIsoDate(raw);
  if (!iso) return "";
  return iso >= getTodayLocalIsoDate() ? iso : "";
}

/**
 * Formats an availability value for view-only UI.
 * - Valid dates -> DD.MM.YYYY
 * - Legacy non-empty plain text (excluding "-", "N/A", "null") -> preserved as-is
 * - Empty/placeholder -> ""
 */
export function formatAvailabilityDisplayDate(raw?: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-" || trimmed.toLowerCase() === "n/a" || trimmed.toLowerCase() === "null") {
    return "";
  }
  const iso = parseAvailabilityIsoDate(trimmed);
  if (iso) {
    const [year, month, day] = iso.split("-");
    return `${day}.${month}.${year}`;
  }
  return trimmed;
}

/**
 * Extracts the canonical availability ISO date (YYYY-MM-DD) from any lead/property record
 * (both slim LeadSummary projections and full canonical/hydrated lead objects).
 */
export function extractLeadAvailabilityDate(lead: any): string {
  if (!lead || typeof lead !== "object") return "";
  const candidates: unknown[] = [
    lead.disponibilitate,
    lead.criteriiFormular?.disponibilitate,
    lead.extractedData?.presentationSections?.pret_conditii?.["Disponibilitate"],
    lead.extractedData?.crmData?.criteriiFormular?.disponibilitate,
    lead.extractedData?.crmData?.pret?.detalii?.disponibilitate,
    lead.extractedData?.crmData?.descriere?.disponibilitate,
    lead.extractedData?.presentationSections?.acte?.["Disponibilitate"],
  ];

  for (const candidate of candidates) {
    const iso = parseAvailabilityIsoDate(candidate);
    if (iso) return iso;
  }
  return "";
}
