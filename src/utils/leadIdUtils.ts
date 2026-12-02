export const DAILY_LEAD_ID_REGEX = /^(\d{4}-\d{2}-\d{2})-(\d+)$/;

// Canonical sequential agency entity ID formats (each sequence starts at 1, incrementing by +1)
export const LEAD_RENT_ID_REGEX = /^LR(\d+)$/i;
export const LEAD_BUY_ID_REGEX = /^LB(\d+)$/i;
export const CERERE_RENT_ID_REGEX = /^RR(\d+)$/i;
export const CERERE_BUY_ID_REGEX = /^RB(\d+)$/i;
export const PROPERTY_RENT_ID_REGEX = /^PR(\d+)$/i;
export const PROPERTY_SALE_ID_REGEX = /^PS(\d+)$/i;
export const CONTACT_ID_REGEX = /^C(\d+)$/i;
export const STAFF_ID_REGEX = /^S(\d+)$/i;
export const ACTIVITY_ID_REGEX = /^A(\d+)$/i;

// Matches current (LR*/LB*, RR*/RB*, PR*/PS*) as well as legacy (L*, RS*/R*/RE*, P*) permanent agency IDs
export const AGENCY_LEAD_ID_REGEX = /^(?:LR|LB|L)(\d+)$/i;
export const AGENCY_CERERE_ID_REGEX = /^(?:RR|RB|RS|RE|R)(\d+)$/i;
export const AGENCY_PROPERTY_ID_REGEX = /^(?:PR|PS|P)(\d+)$/i;

export type LeadOrPropertyEntityIdType =
  | "lead_rent"
  | "lead_buy"
  | "cerere_rent"
  | "cerere_buy"
  | "property_rent"
  | "property_sale";

const LEAD_PIPELINE_STATUSES = new Set([
  "Nou",
  "InLucru",
  "Calificat",
  "Convertit",
  "Pierdut",
  "Inactiv",
]);

const PROPERTY_PIPELINE_STATUSES = new Set([
  "Disponibile",
  "Prospectare",
  "Portofoliu",
  "Convertite",
  "Arhivate",
  "Noua",
  "Colaborare",
  "Vizionare",
  "Ofertare",
  "Antecontract",
  "Contract",
  "Activa",
  "InNegociere",
  "Finalizata",
  "Arhiva",
]);

function normalizeText(value: unknown): string {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/**
 * Formats a calendar date as `YYYY-MM-DD` in Romania's timezone (`Europe/Bucharest`).
 */
export function getDailyLeadDateKey(dateInput?: Date | string | number | null): string {
  let dateObj: Date;
  if (dateInput instanceof Date) {
    dateObj = dateInput;
  } else if (typeof dateInput === "string" || typeof dateInput === "number") {
    const parsed = new Date(dateInput);
    dateObj = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  } else {
    dateObj = new Date();
  }

  try {
    const formatted = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Bucharest",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(dateObj);
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fall back to local date formatting if Intl timezone data is unavailable
  }

  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isDailyLeadId(value?: unknown): boolean {
  return typeof value === "string" && DAILY_LEAD_ID_REGEX.test(value.trim());
}

export function isAgencyLeadId(value?: unknown): boolean {
  return typeof value === "string" && AGENCY_LEAD_ID_REGEX.test(value.trim());
}

export function isAgencyCerereId(value?: unknown): boolean {
  return typeof value === "string" && AGENCY_CERERE_ID_REGEX.test(value.trim());
}

export function isAgencyPropertyId(value?: unknown): boolean {
  return typeof value === "string" && AGENCY_PROPERTY_ID_REGEX.test(value.trim());
}

export function isPermanentLeadOrPropertyId(value?: unknown): boolean {
  return isAgencyLeadId(value) || isAgencyCerereId(value) || isAgencyPropertyId(value);
}

/**
 * Deterministically resolves the exact permanent entity ID sequence for a lead, cerere, or property record:
 * - Leads Închiriere (Chiriaș): `lead_rent` -> `LR1`, `LR2`, ...
 * - Leads Cumpărare (Cumpărător): `lead_buy` -> `LB1`, `LB2`, ...
 * - Cereri Închiriere: `cerere_rent` -> `RR1`, `RR2`, ...
 * - Cereri Cumpărare / Vânzare: `cerere_buy` -> `RB1`, `RB2`, ...
 * - Proprietăți Închiriere: `property_rent` -> `PR1`, `PR2`, ...
 * - Proprietăți Vânzare: `property_sale` -> `PS1`, `PS2`, ...
 */
export function resolveLeadOrPropertyEntityType(
  record?: Record<string, any> | null
): LeadOrPropertyEntityIdType {
  if (!record || typeof record !== "object") {
    return "property_sale";
  }

  const propCode = String(record.propertyId || "").trim().toUpperCase();
  const roleNorm = normalizeText(
    record.leadType || record.role || record.clientType || record.tipLead || ""
  );
  const status = String(record.status || "").trim();
  const txNorm = normalizeText(
    record.transactionType ||
      record.extractedData?.crmData?.detaliiGenerale?.tranzactie ||
      record.criteriiFormular?.tranzactie ||
      ""
  );

  // Explicit Cerere classification
  const isCerere =
    record.entityKind === "cerere" ||
    isAgencyCerereId(propCode);

  if (isCerere) {
    if (CERERE_RENT_ID_REGEX.test(propCode)) return "cerere_rent";
    if (CERERE_BUY_ID_REGEX.test(propCode)) return "cerere_buy";
    if (roleNorm.includes("chirias") || roleNorm === "renter") return "cerere_rent";
    if (roleNorm.includes("cumparator") || roleNorm === "buyer") return "cerere_buy";
    return txNorm.includes("inchir") ? "cerere_rent" : "cerere_buy";
  }

  // Explicit client-lead classification
  const isClientLead =
    LEAD_RENT_ID_REGEX.test(propCode) ||
    LEAD_BUY_ID_REGEX.test(propCode) ||
    roleNorm.includes("chirias") ||
    roleNorm.includes("cumparator") ||
    roleNorm === "renter" ||
    roleNorm === "buyer" ||
    LEAD_PIPELINE_STATUSES.has(status);

  if (isClientLead) {
    if (LEAD_RENT_ID_REGEX.test(propCode)) return "lead_rent";
    if (LEAD_BUY_ID_REGEX.test(propCode)) return "lead_buy";
    if (roleNorm.includes("chirias") || roleNorm === "renter") return "lead_rent";
    if (roleNorm.includes("cumparator") || roleNorm === "buyer") return "lead_buy";
    return txNorm.includes("inchir") ? "lead_rent" : "lead_buy";
  }

  // Explicit property classification (or default for owner/property records)
  if (PROPERTY_RENT_ID_REGEX.test(propCode)) return "property_rent";
  if (PROPERTY_SALE_ID_REGEX.test(propCode)) return "property_sale";

  if (
    PROPERTY_PIPELINE_STATUSES.has(status) ||
    isAgencyPropertyId(propCode) ||
    roleNorm.includes("proprietar") ||
    roleNorm === "owner" ||
    !roleNorm
  ) {
    return txNorm.includes("inchir") ? "property_rent" : "property_sale";
  }

  return txNorm.includes("inchir") ? "lead_rent" : "lead_buy";
}

export function parseDailyLeadId(value?: unknown): { dateKey: string; sequence: number } | null {
  if (typeof value !== "string") return null;
  const match = value.trim().match(DAILY_LEAD_ID_REGEX);
  if (!match) return null;
  const sequence = parseInt(match[2], 10);
  if (!Number.isFinite(sequence) || sequence <= 0) return null;
  return {
    dateKey: match[1],
    sequence,
  };
}

export function formatDailyLeadId(dateKey: string, sequence: number): string {
  return `${dateKey}-${Math.max(1, Math.floor(sequence))}`;
}

export function getMaxDailyLeadSequenceForDate(
  records: Array<{ propertyId?: unknown }>,
  dateKey: string
): number {
  let maxSeq = 0;
  for (const record of records) {
    const parsed = parseDailyLeadId(record?.propertyId);
    if (parsed && parsed.dateKey === dateKey && parsed.sequence > maxSeq) {
      maxSeq = parsed.sequence;
    }
  }
  return maxSeq;
}
