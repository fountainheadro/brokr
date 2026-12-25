import { toDisplayLeadStatus } from "../crm/svc_crm-normalizer";
import {
  CERERE_BUY_ID_REGEX,
  CERERE_RENT_ID_REGEX,
  LEAD_BUY_ID_REGEX,
  LEAD_RENT_ID_REGEX,
  PROPERTY_RENT_ID_REGEX,
  isAgencyCerereId,
  isAgencyLeadId,
  isAgencyPropertyId,
  isDailyLeadId,
} from "../../utils/leadIdUtils";
import { normalizeStaffCode, resolveStaffDisplayCode } from "../../utils/entityIdFormat";
import { normalizeUserRole } from "../tenancy/svc_rbac";
import type { AdminTeamMember } from "./svc_admin-workspace-team";

import type {
  DashboardEntityChartData,
  DashboardEntityDistribution,
  DashboardStatusSegment,
} from "../news/typ_news";

export type AgentReportTransactionTab = "Inchiriere" | "Vanzare";

export interface AgentReportCounts {
  leads: number;
  convLeads: number;
  cereri: number;
  convCereri: number;
  proprietati: number;
  convProprietati: number;
}

export interface AgentReportChartsBundle {
  leads: DashboardEntityChartData;
  cereri: DashboardEntityChartData;
  properties: DashboardEntityChartData;
}

export interface AgentReportEvolutionPoint {
  key: string;
  label: string;
  total: number;
  rent: number;
  sale: number;
}

export interface AgentReportEvolutionBundle {
  leads: AgentReportEvolutionPoint[];
  cereri: AgentReportEvolutionPoint[];
  properties: AgentReportEvolutionPoint[];
}

export interface AgentReportRow {
  member: AdminTeamMember;
  displayId: string;
  counts: {
    Inchiriere: AgentReportCounts;
    Vanzare: AgentReportCounts;
  };
  charts: AgentReportChartsBundle;
  closureCharts: AgentReportChartsBundle;
  conversionCharts: AgentReportChartsBundle;
  evolution: AgentReportEvolutionBundle;
}

export interface AgentReportPayload {
  rows: AgentReportRow[];
  dateFrom: string;
  dateTo: string;
  sourceRecordCount: number;
  totals: {
    Inchiriere: AgentReportCounts;
    Vanzare: AgentReportCounts;
  };
  recordsUnavailable?: boolean;
}

const LEAD_PIPELINE_STATUS_SET = new Set<string>([
  "Nou",
  "InLucru",
  "Calificat",
  "Convertit",
  "Pierdut",
  "Inactiv",
]);

const LEGACY_PROPERTY_PORTFOLIO_STATUSES = new Set<string>([
  "Portofoliu",
  "Activa",
  "Colaborare",
  "Vizionare",
  "Ofertare",
  "Contract",
  "InNegociere",
  "Finalizata",
]);

const LEGACY_PROPERTY_AVAILABLE_STATUSES = new Set<string>(["Disponibile", "Noua"]);
const LEGACY_PROPERTY_ARCHIVED_STATUSES = new Set<string>([
  "Arhivate",
  "Arhiva",
  "archived_property",
]);
const LEGACY_REMOVED_CERERE_STATUSES = new Set<string>(["AreInteres", "Calificare", "Matching"]);

const SYSTEM_AGENT_PLACEHOLDERS = new Set<string>([
  "auto crawl platform",
  "auto crawl",
  "autocrawl",
  "nespecificat",
  "neasignat",
  "nealocat",
  "neatribuit",
  "fara agent",
  "n/a",
  "-",
  "consilier brokr.",
  "consilier brokr",
  "consilier imobiliar",
  "system",
  "administrator agentie",
  "migration",
  "usr_superadmin_sim",
]);

const REPORT_LEAD_STATUS_IDS = [
  "Nou",
  "InLucru",
  "Calificat",
  "Convertit",
  "Pierdut",
  "Inactiv",
  "Sterse",
] as const;

const REPORT_CERERE_STATUS_IDS = [
  "Nou",
  "InLucru",
  "Calificat",
  "Vizionare",
  "Convertit",
  "Pierdut",
  "Inactiv",
  "Sterse",
] as const;

const REPORT_PROPERTY_STATUS_IDS = [
  "Disponibile",
  "Prospectare",
  "Portofoliu",
  "Antecontract",
  "Convertite",
  "Pierdute",
  "Sterse",
] as const;

const REPORT_LEAD_STATUS_META: Record<string, { label: string; color: string }> = {
  Nou: { label: "Nou", color: "#CCF7DA" },
  InLucru: { label: "În lucru", color: "#86EFAC" },
  Calificat: { label: "Calificat", color: "#38D171" },
  Convertit: { label: "Convertit", color: "#16A34A" },
  Pierdut: { label: "Pierdut", color: "#DC2626" },
  Inactiv: { label: "Inactiv", color: "#94A3B8" },
  Sterse: { label: "Șterse", color: "#64748B" },
};

const REPORT_CERERE_STATUS_META: Record<string, { label: string; color: string }> = {
  Nou: { label: "Nou", color: "#CCF7DA" },
  InLucru: { label: "În lucru", color: "#95EEB4" },
  Calificat: { label: "Calificat", color: "#5CD989" },
  Vizionare: { label: "Vizionare", color: "#2EC065" },
  Convertit: { label: "Convertit", color: "#16A34A" },
  Pierdut: { label: "Pierdut", color: "#DC2626" },
  Inactiv: { label: "Inactiv", color: "#94A3B8" },
  Sterse: { label: "Șterse", color: "#64748B" },
};

const REPORT_PROPERTY_STATUS_META: Record<string, { label: string; color: string }> = {
  Disponibile: { label: "Disponibile", color: "#CCF7DA" },
  Prospectare: { label: "Prospectare", color: "#95EEB4" },
  Portofoliu: { label: "Portofoliu", color: "#5CD989" },
  Antecontract: { label: "Antecontract", color: "#2EC065" },
  Convertite: { label: "Convertite", color: "#16A34A" },
  Pierdute: { label: "Pierdute", color: "#DC2626" },
  Sterse: { label: "Șterse", color: "#94A3B8" },
};

const RO_DAY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Bucharest",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const RO_HOUR_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Bucharest",
  hour: "2-digit",
  hour12: false,
});

const RO_MONTH_SHORT = [
  "Ian",
  "Feb",
  "Mar",
  "Apr",
  "Mai",
  "Iun",
  "Iul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const ISO_DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

function normalizeText(value: unknown): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function isSystemAgentPlaceholder(value: unknown): boolean {
  const norm = normalizeText(value);
  if (!norm) return true;
  return SYSTEM_AGENT_PLACEHOLDERS.has(norm);
}

function normalizeStaffCodeToken(value: unknown): string {
  const clean = String(value || "")
    .trim()
    .replace(/^#+/, "")
    .toUpperCase();
  if (!clean) return "";
  const match = clean.match(/^([A-Z]+)0*(\d+)$/);
  return match ? `${match[1]}${match[2]}` : clean;
}

function addStaffCodeVariants(set: Set<string>, rawCode?: unknown): void {
  const normalized = normalizeStaffCode(rawCode);
  if (normalized) set.add(normalized);
  const token = normalizeStaffCodeToken(rawCode);
  if (token) set.add(token);
  const rawClean = String(rawCode || "")
    .trim()
    .replace(/^#+/, "")
    .toUpperCase();
  if (rawClean) set.add(rawClean);
}

function addNameVariants(set: Set<string>, rawName?: string | null): void {
  const clean = normalizeText(rawName);
  if (!clean || SYSTEM_AGENT_PLACEHOLDERS.has(clean)) return;
  set.add(clean);
  const parts = clean.split(" ").filter(Boolean);
  if (parts.length === 2) {
    set.add(`${parts[1]} ${parts[0]}`);
  }
}

export function parseRecordTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw > 1e12 ? raw : raw * 1000;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return 0;
    if (ISO_DATE_ONLY_RE.test(trimmed)) {
      const parsed = Date.parse(`${trimmed}T12:00:00Z`);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof raw === "object") {
    const obj = raw as Record<string, any>;
    if (typeof obj.seconds === "number") return obj.seconds * 1000;
    if (typeof obj._seconds === "number") return obj._seconds * 1000;
    if (typeof obj.toMillis === "function") {
      try {
        return obj.toMillis();
      } catch {
        return 0;
      }
    }
    if (typeof obj.toDate === "function") {
      try {
        return obj.toDate().getTime();
      } catch {
        return 0;
      }
    }
  }
  return 0;
}

/** Converts a record's creation timestamp into a Bucharest calendar date (`YYYY-MM-DD`) and hour. */
export function resolveRecordRoDateTime(record: Record<string, any>): {
  day: string;
  hour: number;
} {
  const candidates = [
    record.createdAt,
    record.dateAdded,
    record.publishedAt,
    record.updatedAt,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && ISO_DATE_ONLY_RE.test(candidate.trim())) {
      return { day: candidate.trim(), hour: 12 };
    }
    const ms = parseRecordTimestampMs(candidate);
    if (ms > 0) {
      const d = new Date(ms);
      const day = RO_DAY_FORMATTER.format(d);
      const rawHour = Number(RO_HOUR_FORMATTER.format(d));
      const hour = Number.isFinite(rawHour) ? Math.max(0, Math.min(23, rawHour % 24)) : 12;
      return { day, hour };
    }
  }
  return { day: "", hour: 12 };
}

/** Converts a record's creation timestamp into a Bucharest calendar date (`YYYY-MM-DD`). */
export function resolveRecordRoCalendarDate(record: Record<string, any>): string {
  return resolveRecordRoDateTime(record).day;
}

function mapStatus(rawStatus: string): string {
  const status = String(rawStatus || "").trim();
  if (status === "Disponibile" || status === "Publicare") return "Disponibile";
  if (status === "Prospectare") return "Prospectare";
  if (status === "Portofoliu") return "Portofoliu";
  if (status === "Antecontract") return "Antecontract";
  if (status === "Convertite") return "Convertite";
  if (status === "Pierdute") return "Pierdute";
  if (
    status === "Arhivate" ||
    status === "Arhiva" ||
    status === "archived_property" ||
    status === "Sterse" ||
    status === "deleted"
  ) {
    return "Sterse";
  }
  if (status === "Vizionare" || status === "Vizionari" || status === "Vizionări") {
    return "Vizionare";
  }
  if (
    status === "Nou" ||
    status === "Calificat" ||
    status === "InLucru" ||
    status === "Convertit" ||
    status === "Pierdut" ||
    status === "Inactiv"
  ) {
    return status;
  }
  if (
    status === "Lead-uri" ||
    status === "Intrata" ||
    status === "Nevalidate" ||
    status === "Nevalidata" ||
    status === "Listate" ||
    status === "Lista Piata"
  ) {
    return "Noi";
  }
  if (status === "Lista Mea" || status === "ListaMea" || status === "Selectate") {
    return "ListaMea";
  }
  return toDisplayLeadStatus(status) || status;
}

function getLeadRole(lead: Record<string, any>): "Proprietar" | "Chirias" | "Cumparator" {
  const explicit = lead.leadType || lead.role || lead.clientType || lead.tipLead;
  if (explicit) {
    const norm = normalizeText(explicit);
    if (norm.includes("proprietar") || norm === "owner") return "Proprietar";
    if (norm.includes("chirias") || norm === "renter") return "Chirias";
    if (norm.includes("cumparator") || norm === "buyer") return "Cumparator";
  }

  const textCombo = normalizeText(`${lead.title || ""} ${lead.notes || ""}`);
  if (
    textCombo.includes("chirias") ||
    textCombo.includes("caut chirie") ||
    textCombo.includes("caut apartament de inchiriat") ||
    textCombo.includes("chirie client")
  ) {
    return "Chirias";
  }
  if (
    textCombo.includes("cumparator") ||
    textCombo.includes("caut sa cumpar") ||
    textCombo.includes("cumparare client") ||
    textCombo.includes("buget cumparare")
  ) {
    return "Cumparator";
  }

  const code = String(lead.propertyId || "").trim().toUpperCase();
  if (LEAD_RENT_ID_REGEX.test(code) || CERERE_RENT_ID_REGEX.test(code)) return "Chirias";
  if (LEAD_BUY_ID_REGEX.test(code) || CERERE_BUY_ID_REGEX.test(code)) return "Cumparator";
  return "Proprietar";
}

function isRecordDeleted(record: Record<string, any>, status: string): boolean {
  const rawStatus = String(record.status || "").trim();
  return (
    status === "Sterse" ||
    rawStatus === "Sterse" ||
    rawStatus === "deleted" ||
    LEGACY_PROPERTY_ARCHIVED_STATUSES.has(status) ||
    LEGACY_PROPERTY_ARCHIVED_STATUSES.has(rawStatus) ||
    Boolean(record.deletedAt)
  );
}

function isConvertedStatus(
  kind: "lead" | "cerere" | "property",
  rawStatus: unknown,
  mappedStatus: string
): boolean {
  const candidates = [normalizeText(rawStatus), normalizeText(mappedStatus)];
  for (const norm of candidates) {
    if (!norm) continue;
    if (norm === "convertit" || norm === "convertite" || norm === "converted") {
      return true;
    }
    if (
      kind === "property" &&
      (norm === "vandut" ||
        norm === "vandute" ||
        norm === "vanduta" ||
        norm === "inchiriat" ||
        norm === "inchiriate" ||
        norm === "inchiriata" ||
        norm === "tranzactionat" ||
        norm === "tranzactionate")
    ) {
      return true;
    }
  }
  return false;
}

function isClosedStatus(
  kind: "lead" | "cerere" | "property",
  rawStatus: unknown,
  mappedStatus: string
): boolean {
  if (isConvertedStatus(kind, rawStatus, mappedStatus)) return true;
  const candidates = [normalizeText(rawStatus), normalizeText(mappedStatus)];
  for (const norm of candidates) {
    if (!norm) continue;
    if (
      norm === "pierdut" ||
      norm === "pierdute" ||
      norm === "inactiv" ||
      norm === "inactive" ||
      norm === "retras" ||
      norm === "retrase" ||
      norm === "inchis" ||
      norm === "inchise" ||
      norm === "finalizat" ||
      norm === "finalizata"
    ) {
      return true;
    }
  }
  return false;
}

function classifyRecordKind(
  record: Record<string, any>
): { kind: "lead" | "cerere" | "property"; isConverted: boolean; isClosed: boolean } | null {
  if (!record || record.isSharedLead) return null;
  const status = mapStatus(String(record.status || ""));
  if (isRecordDeleted(record, status)) return null;

  const code = String(record.propertyId || "").trim().toUpperCase();

  let kind: "lead" | "cerere" | "property";

  // 1. Cerere
  if (
    record.entityKind === "cerere" ||
    isAgencyCerereId(code) ||
    (status && LEGACY_REMOVED_CERERE_STATUSES.has(status))
  ) {
    kind = "cerere";
  } else if (record.entityKind === "lead") {
    // 2. Lead explicit
    kind = "lead";
  } else if (record.entityKind === "property") {
    // 3. Property explicit
    kind = "property";
  } else {
    const explicitType = normalizeText(record.leadType || "");
    if (explicitType.includes("chirias") || explicitType.includes("cumparator")) {
      kind = "lead";
    } else if (isAgencyLeadId(code)) {
      kind = "lead";
    } else if (isAgencyPropertyId(code)) {
      kind = "property";
    } else if (LEAD_PIPELINE_STATUS_SET.has(status)) {
      kind = "lead";
    } else if (
      status === "Disponibile" ||
      status === "Prospectare" ||
      status === "Antecontract" ||
      status === "Convertite" ||
      LEGACY_PROPERTY_PORTFOLIO_STATUSES.has(status) ||
      LEGACY_PROPERTY_AVAILABLE_STATUSES.has(status)
    ) {
      kind = "property";
    } else if (isDailyLeadId(code)) {
      kind = "lead";
    } else {
      kind = getLeadRole(record) === "Proprietar" ? "property" : "lead";
    }
  }

  return {
    kind,
    isConverted: isConvertedStatus(kind, record.status, status),
    isClosed: isClosedStatus(kind, record.status, status),
  };
}

function classifyRecordTransaction(record: Record<string, any>): AgentReportTransactionTab {
  const role = getLeadRole(record);
  if (role === "Chirias") return "Inchiriere";
  if (role === "Cumparator") return "Vanzare";

  const txRaw =
    record.transactionType || record.extractedData?.crmData?.detaliiGenerale?.tranzactie || "";
  const txNorm = normalizeText(txRaw);
  if (txNorm.includes("inchir")) return "Inchiriere";
  if (txNorm.includes("vanz") || txNorm.includes("cump")) return "Vanzare";

  const code = String(record.propertyId || "").trim().toUpperCase();
  if (
    LEAD_RENT_ID_REGEX.test(code) ||
    CERERE_RENT_ID_REGEX.test(code) ||
    PROPERTY_RENT_ID_REGEX.test(code)
  ) {
    return "Inchiriere";
  }
  return "Vanzare";
}

interface StrictAgentIdentity {
  uids: Set<string>;
  emailsLower: Set<string>;
  normalizedNames: Set<string>;
  staffIds: Set<string>;
  staffCodes: Set<string>;
}

function buildStrictAgentIdentity(
  member: AdminTeamMember,
  displayId: string,
  linkedStaff?: Record<string, any>
): StrictAgentIdentity {
  const uids = new Set<string>();
  const emailsLower = new Set<string>();
  const normalizedNames = new Set<string>();
  const staffIds = new Set<string>();
  const staffCodes = new Set<string>();

  const addUid = (v: unknown) => {
    const clean = String(v || "").trim();
    if (clean && !isSystemAgentPlaceholder(clean)) uids.add(clean);
  };
  const addEmail = (v: unknown) => {
    const clean = String(v || "").trim().toLowerCase();
    if (clean && clean.includes("@")) emailsLower.add(clean);
  };

  addUid(member.userId);
  addUid(member.id);
  addEmail(member.email);
  addNameVariants(normalizedNames, member.name);
  addNameVariants(normalizedNames, `${member.firstName || ""} ${member.lastName || ""}`.trim());
  addStaffCodeVariants(staffCodes, member.staffId);
  addStaffCodeVariants(staffCodes, displayId);

  if (linkedStaff) {
    const staffDocId = String(linkedStaff.id || "").trim();
    if (staffDocId) staffIds.add(staffDocId);
    addUid(linkedStaff.userId);
    addEmail(linkedStaff.email);
    addNameVariants(normalizedNames, linkedStaff.name);
    addNameVariants(
      normalizedNames,
      `${linkedStaff.firstName || ""} ${linkedStaff.lastName || ""}`.trim()
    );
    addStaffCodeVariants(staffCodes, linkedStaff.staffId);
    addStaffCodeVariants(staffCodes, linkedStaff.personalId);
  }

  return { uids, emailsLower, normalizedNames, staffIds, staffCodes };
}

function isMeaningfulCandidate(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return false;
    if (/^#[A-Z]+\d+/i.test(trimmed)) return true;
    const stripped = trimmed.replace(/^#[A-Z0-9_-]+\s*/i, "").trim();
    return !isSystemAgentPlaceholder(stripped || trimmed);
  }
  if (typeof value === "object") {
    return Object.values(value as Record<string, any>).some((v) => isMeaningfulCandidate(v));
  }
  return false;
}

function matchesIdentityValue(value: unknown, identity: StrictAgentIdentity): boolean {
  if (!value) return false;
  if (typeof value === "object") {
    const obj = value as Record<string, any>;
    return (
      matchesIdentityValue(obj.uid, identity) ||
      matchesIdentityValue(obj.userId, identity) ||
      matchesIdentityValue(obj.id, identity) ||
      matchesIdentityValue(obj.staffId, identity) ||
      matchesIdentityValue(obj.personalId, identity) ||
      matchesIdentityValue(obj.code, identity) ||
      matchesIdentityValue(obj.agentCode, identity) ||
      matchesIdentityValue(obj.email, identity) ||
      matchesIdentityValue(obj.name, identity) ||
      matchesIdentityValue(obj.fullName, identity)
    );
  }

  const raw = String(value).trim();
  if (!raw || isSystemAgentPlaceholder(raw)) return false;

  if (identity.uids.has(raw) || identity.staffIds.has(raw)) return true;

  // Handle formatted "#ST1 Name" or "Name (#ST1)" strings
  const prefixMatch = raw.match(/^#([A-Z]+\d+)\b\s*(.*)$/i);
  if (prefixMatch) {
    const prefixCode = normalizeStaffCodeToken(prefixMatch[1]);
    if (prefixCode && identity.staffCodes.has(prefixCode)) return true;
    const remainderName = normalizeText(prefixMatch[2]);
    if (remainderName && identity.normalizedNames.has(remainderName)) return true;
  }

  const suffixCodeMatch = raw.match(/\(\s*#?([A-Z]+\d+)\s*\)\s*$/i);
  if (suffixCodeMatch) {
    const suffixCode = normalizeStaffCodeToken(suffixCodeMatch[1]);
    if (suffixCode && identity.staffCodes.has(suffixCode)) return true;
    const strippedName = normalizeText(raw.replace(/\s*\(\s*#?[A-Z]+\d+\s*\)\s*$/i, ""));
    if (strippedName && identity.normalizedNames.has(strippedName)) return true;
  }

  const codeToken = normalizeStaffCodeToken(raw);
  if (codeToken && identity.staffCodes.has(codeToken)) return true;

  const lower = normalizeText(raw);
  if (identity.emailsLower.has(lower)) return true;
  if (identity.normalizedNames.has(lower)) return true;

  return false;
}

/**
 * Strictly checks whether a CRM record belongs to a given agent.
 * Unassigned records ALWAYS return `false` (never inflated across all agents).
 */
function isRecordAttributedToAgent(
  record: Record<string, any>,
  identity: StrictAgentIdentity
): boolean {
  const cf = (record.criteriiFormular || {}) as Record<string, any>;
  const extCrm = (record.extractedData?.crmData || record.crmData || {}) as Record<string, any>;
  const extCf = (extCrm.criteriiFormular || {}) as Record<string, any>;
  const crmAgent = extCrm.agent;

  const explicitCandidates: unknown[] = [
    record.agentUid,
    record.assignedUserId,
    record.assignedAgentUid,
    record.agentId,
    record.assignedAgentId,
    record.agentCode,
    record.staffId,
    record.personalId,
    record.agentEmail,
    record.agentName,
    record.agent,
    record.assignedTo,
    cf.agentUid,
    cf.agentId,
    cf.agentCode,
    cf.agentEmail,
    cf.agentName,
    extCf.agentUid,
    extCf.agentId,
    extCf.agentCode,
    extCf.agentEmail,
    extCf.agentName,
    crmAgent?.uid,
    crmAgent?.userId,
    crmAgent?.id,
    crmAgent?.staffId,
    crmAgent?.code,
    crmAgent?.email,
    crmAgent?.name,
    crmAgent,
  ].filter(isMeaningfulCandidate);

  if (explicitCandidates.length > 0) {
    return explicitCandidates.some((val) => matchesIdentityValue(val, identity));
  }

  const creatorCandidates: unknown[] = [
    record.createdByUid,
    record.ownerUid,
    record.userId,
    record.createdByEmail,
    record.createdByName,
    record.createdBy,
    record.authorEmail,
    record.author,
  ].filter(isMeaningfulCandidate);

  if (creatorCandidates.length > 0) {
    return creatorCandidates.some((val) => matchesIdentityValue(val, identity));
  }

  return false;
}

function normalizeLeadBucketStatus(rawStatus: unknown, mappedStatus: string): string {
  const norm = normalizeText(mappedStatus || rawStatus);
  if (!norm || norm === "nou" || norm === "noi" || norm === "new") return "Nou";
  if (norm === "inlucru" || norm === "in lucru" || norm === "contactat") return "InLucru";
  if (norm === "calificat" || norm === "calificate") return "Calificat";
  if (norm === "convertit" || norm === "convertite" || norm === "converted") return "Convertit";
  if (norm === "pierdut" || norm === "pierdute") return "Pierdut";
  if (norm === "inactiv" || norm === "inactive") return "Inactiv";
  if (norm === "sterse" || norm === "deleted" || norm === "arhiva" || norm === "arhivate") {
    return "Sterse";
  }
  return REPORT_LEAD_STATUS_IDS.find((s) => normalizeText(s) === norm) || "Nou";
}

function normalizeCerereBucketStatus(rawStatus: unknown, mappedStatus: string): string {
  const norm = normalizeText(mappedStatus || rawStatus);
  if (norm === "vizionare" || norm === "vizionari") return "Vizionare";
  return normalizeLeadBucketStatus(rawStatus, mappedStatus);
}

function normalizePropertyBucketStatus(rawStatus: unknown, mappedStatus: string): string {
  const norm = normalizeText(mappedStatus || rawStatus);
  if (
    !norm ||
    norm === "disponibile" ||
    norm === "disponibil" ||
    norm === "activ" ||
    norm === "active"
  ) {
    return "Disponibile";
  }
  if (norm === "prospectare" || norm === "nou" || norm === "in lucru" || norm === "inlucru") {
    return "Prospectare";
  }
  if (
    norm === "portofoliu" ||
    norm === "prezentare" ||
    norm === "promovare" ||
    norm === "colaborare" ||
    norm === "vizionare" ||
    norm === "ofertare" ||
    norm === "contract" ||
    norm === "innegociere" ||
    norm === "finalizata"
  ) {
    return "Portofoliu";
  }
  if (norm === "antecontract" || norm === "rezervat" || norm === "rezervate") {
    return "Antecontract";
  }
  if (
    norm === "convertite" ||
    norm === "convertit" ||
    norm === "converted" ||
    norm === "vandut" ||
    norm === "vandute" ||
    norm === "vanduta" ||
    norm === "inchiriat" ||
    norm === "inchiriate" ||
    norm === "inchiriata" ||
    norm === "tranzactionat" ||
    norm === "tranzactionate"
  ) {
    return "Convertite";
  }
  if (norm === "pierdute" || norm === "pierdut") return "Pierdute";
  if (norm === "sterse" || norm === "deleted" || norm === "arhivate" || norm === "arhiva") {
    return "Sterse";
  }
  return REPORT_PROPERTY_STATUS_IDS.find((s) => normalizeText(s) === norm) || "Disponibile";
}

function createZeroStatusMap(statuses: readonly string[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const s of statuses) map[s] = 0;
  return map;
}

function buildStatusDistribution(
  countsByStatus: Record<string, number>,
  statuses: readonly string[],
  metaMap: Record<string, { label: string; color: string }>
): DashboardEntityDistribution {
  let total = 0;
  const segments: DashboardStatusSegment[] = statuses.map((status) => {
    const count = countsByStatus[status] || 0;
    total += count;
    return {
      status,
      label: metaMap[status]?.label || status,
      count,
      color: metaMap[status]?.color || "#64748B",
    };
  });
  return { total, segments };
}

function buildEntityChartFromBuckets(
  rentCounts: Record<string, number>,
  saleCounts: Record<string, number>,
  statuses: readonly string[],
  metaMap: Record<string, { label: string; color: string }>
): DashboardEntityChartData {
  const totalCounts: Record<string, number> = {};
  for (const s of statuses) {
    totalCounts[s] = (rentCounts[s] || 0) + (saleCounts[s] || 0);
  }
  return {
    total: buildStatusDistribution(totalCounts, statuses, metaMap),
    rent: buildStatusDistribution(rentCounts, statuses, metaMap),
    sale: buildStatusDistribution(saleCounts, statuses, metaMap),
  };
}

function buildConversionDistribution(
  converted: number,
  nonConverted: number,
  convertedLabel: string
): DashboardEntityDistribution {
  const total = converted + nonConverted;
  return {
    total,
    segments: [
      {
        status: "Convertit",
        label: convertedLabel,
        count: converted,
        color: "#16A34A",
      },
      {
        status: "AlteStatusuri",
        label: "Alte statusuri",
        count: nonConverted,
        color: "#94A3B8",
      },
    ],
  };
}

function buildConversionChartData(params: {
  rentConverted: number;
  rentNonConverted: number;
  saleConverted: number;
  saleNonConverted: number;
  convertedLabel: string;
}): DashboardEntityChartData {
  const { rentConverted, rentNonConverted, saleConverted, saleNonConverted, convertedLabel } =
    params;
  return {
    total: buildConversionDistribution(
      rentConverted + saleConverted,
      rentNonConverted + saleNonConverted,
      convertedLabel
    ),
    rent: buildConversionDistribution(rentConverted, rentNonConverted, convertedLabel),
    sale: buildConversionDistribution(saleConverted, saleNonConverted, convertedLabel),
  };
}

function buildClosureDistribution(
  closed: number,
  open: number
): DashboardEntityDistribution {
  const total = closed + open;
  return {
    total,
    segments: [
      {
        status: "Inchise",
        label: "Închise",
        count: closed,
        color: "#1E3A5F",
      },
      {
        status: "Deschise",
        label: "Deschise",
        count: open,
        color: "#94A3B8",
      },
    ],
  };
}

function buildClosureChartData(params: {
  rentClosed: number;
  rentOpen: number;
  saleClosed: number;
  saleOpen: number;
}): DashboardEntityChartData {
  const { rentClosed, rentOpen, saleClosed, saleOpen } = params;
  return {
    total: buildClosureDistribution(rentClosed + saleClosed, rentOpen + saleOpen),
    rent: buildClosureDistribution(rentClosed, rentOpen),
    sale: buildClosureDistribution(saleClosed, saleOpen),
  };
}

interface EvolutionSample {
  day: string;
  hour: number;
  tx: AgentReportTransactionTab;
}

function parseIsoDayUtc(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y || 2025, (m || 1) - 1, d || 1, 12, 0, 0));
}

function formatUtcIsoDay(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function diffDaysInclusive(startIso: string, endIso: string): number {
  const start = parseIsoDayUtc(startIso).getTime();
  const end = parseIsoDayUtc(endIso).getTime();
  return Math.max(1, Math.round((end - start) / 86_400_000) + 1);
}

function getMondayOfIsoWeek(iso: string): string {
  const d = parseIsoDayUtc(iso);
  const dow = d.getUTCDay(); // 0=Sun..6=Sat
  const offset = dow === 0 ? -6 : 1 - dow;
  d.setUTCDate(d.getUTCDate() + offset);
  return formatUtcIsoDay(d);
}

function formatShortDayRo(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}.${m}`;
}

function formatShortMonthRo(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const monthLabel = RO_MONTH_SHORT[(m || 1) - 1] || String(m);
  return `${monthLabel} ${String(y).slice(-2)}`;
}

function buildEvolutionSeries(
  samples: EvolutionSample[],
  dateFrom: string,
  dateTo: string
): AgentReportEvolutionPoint[] {
  const validSamples = samples.filter((s) => Boolean(s.day));

  // Resolve effective start & end day
  let startDay = dateFrom;
  let endDay = dateTo;

  if (!startDay || !endDay) {
    if (validSamples.length === 0) return [];
    let minDay = validSamples[0].day;
    let maxDay = validSamples[0].day;
    for (const s of validSamples) {
      if (s.day < minDay) minDay = s.day;
      if (s.day > maxDay) maxDay = s.day;
    }
    if (!startDay) startDay = minDay;
    if (!endDay) endDay = maxDay;
  }

  if (startDay > endDay) {
    const tmp = startDay;
    startDay = endDay;
    endDay = tmp;
  }

  // Case 1: Single day selected -> 6 four-hour intervals across the day
  if (startDay === endDay) {
    const slots = [0, 4, 8, 12, 16, 20];
    const buckets = new Map<string, AgentReportEvolutionPoint>();
    for (const h of slots) {
      const key = `${startDay}-${String(h).padStart(2, "0")}`;
      buckets.set(key, {
        key,
        label: `${String(h).padStart(2, "0")}:00`,
        total: 0,
        rent: 0,
        sale: 0,
      });
    }
    for (const s of validSamples) {
      if (s.day !== startDay) continue;
      const slotHour = Math.floor(s.hour / 4) * 4;
      const key = `${startDay}-${String(slotHour).padStart(2, "0")}`;
      const pt = buckets.get(key);
      if (!pt) continue;
      pt.total++;
      if (s.tx === "Inchiriere") pt.rent++;
      else pt.sale++;
    }
    return Array.from(buckets.values());
  }

  const spanDays = diffDaysInclusive(startDay, endDay);

  // Case 2: <= 31 days -> daily buckets
  if (spanDays <= 31) {
    const buckets = new Map<string, AgentReportEvolutionPoint>();
    const cur = parseIsoDayUtc(startDay);
    const end = parseIsoDayUtc(endDay);
    while (cur.getTime() <= end.getTime()) {
      const iso = formatUtcIsoDay(cur);
      buckets.set(iso, {
        key: iso,
        label: formatShortDayRo(iso),
        total: 0,
        rent: 0,
        sale: 0,
      });
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    for (const s of validSamples) {
      const pt = buckets.get(s.day);
      if (!pt) continue;
      pt.total++;
      if (s.tx === "Inchiriere") pt.rent++;
      else pt.sale++;
    }
    return Array.from(buckets.values());
  }

  // Case 3: 32..120 days -> weekly buckets
  if (spanDays <= 120) {
    const buckets = new Map<string, AgentReportEvolutionPoint>();
    const firstMonday = getMondayOfIsoWeek(startDay);
    const lastMonday = getMondayOfIsoWeek(endDay);
    const cur = parseIsoDayUtc(firstMonday);
    const end = parseIsoDayUtc(lastMonday);
    while (cur.getTime() <= end.getTime()) {
      const weekIso = formatUtcIsoDay(cur);
      buckets.set(weekIso, {
        key: weekIso,
        label: formatShortDayRo(weekIso),
        total: 0,
        rent: 0,
        sale: 0,
      });
      cur.setUTCDate(cur.getUTCDate() + 7);
    }
    for (const s of validSamples) {
      const weekIso = getMondayOfIsoWeek(s.day);
      const pt = buckets.get(weekIso);
      if (!pt) continue;
      pt.total++;
      if (s.tx === "Inchiriere") pt.rent++;
      else pt.sale++;
    }
    return Array.from(buckets.values());
  }

  // Case 4: > 120 days -> monthly buckets (capped to last 24 months for visual clarity)
  const [startY, startM] = startDay.split("-").map(Number);
  const [endY, endM] = endDay.split("-").map(Number);
  const allMonths: string[] = [];
  let y = startY || 2025;
  let m = startM || 1;
  const targetY = endY || y;
  const targetM = endM || m;
  let guard = 0;
  while ((y < targetY || (y === targetY && m <= targetM)) && guard < 120) {
    allMonths.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
    guard++;
  }
  const visibleMonths = allMonths.length > 24 ? allMonths.slice(-24) : allMonths;
  const buckets = new Map<string, AgentReportEvolutionPoint>();
  for (const ym of visibleMonths) {
    buckets.set(ym, {
      key: ym,
      label: formatShortMonthRo(ym),
      total: 0,
      rent: 0,
      sale: 0,
    });
  }
  for (const s of validSamples) {
    const ym = s.day.slice(0, 7);
    const pt = buckets.get(ym);
    if (!pt) continue;
    pt.total++;
    if (s.tx === "Inchiriere") pt.rent++;
    else pt.sale++;
  }
  return Array.from(buckets.values());
}

function emptyCounts(): AgentReportCounts {
  return {
    leads: 0,
    convLeads: 0,
    cereri: 0,
    convCereri: 0,
    proprietati: 0,
    convProprietati: 0,
  };
}

export function normalizeDateRange(
  rawDateFrom?: string | null,
  rawDateTo?: string | null
): { dateFrom: string; dateTo: string } {
  const cleanFrom =
    typeof rawDateFrom === "string" && ISO_DATE_ONLY_RE.test(rawDateFrom.trim())
      ? rawDateFrom.trim()
      : "";
  const cleanTo =
    typeof rawDateTo === "string" && ISO_DATE_ONLY_RE.test(rawDateTo.trim())
      ? rawDateTo.trim()
      : "";

  if (cleanFrom && cleanTo && cleanFrom > cleanTo) {
    return { dateFrom: cleanTo, dateTo: cleanFrom };
  }
  return { dateFrom: cleanFrom, dateTo: cleanTo };
}

/**
 * Pure aggregator for `Administrativ -> Rapoarte -> Agenți`.
 * Filters agency members to role `agent` (matching `Echipă -> Agenți`),
 * filters CRM records strictly by the selected date range, and counts
 * Lead-uri, Cereri, and Proprietăți separately for `Inchiriere` and `Vanzare`,
 * along with per-agent Dashboard status distributions, closure rates,
 * conversion rates, and time-series evolution data.
 */
export function aggregateAgentReportPayload(params: {
  members: AdminTeamMember[];
  staffDocs: Array<Record<string, any>>;
  records: Array<Record<string, any>>;
  dateFrom?: string;
  dateTo?: string;
  recordsUnavailable?: boolean;
}): AgentReportPayload {
  const { dateFrom, dateTo } = normalizeDateRange(params.dateFrom, params.dateTo);
  const hasDateFilter = Boolean(dateFrom || dateTo);

  // Build lookup from staff collection by uid/email to enrich identity matching
  const staffByUid = new Map<string, Record<string, any>>();
  const staffByEmail = new Map<string, Record<string, any>>();
  for (const doc of params.staffDocs || []) {
    if (!doc || typeof doc !== "object") continue;
    const uid = String(doc.userId || "").trim();
    const email = String(doc.email || "").trim().toLowerCase();
    if (uid) staffByUid.set(uid, doc);
    if (email) staffByEmail.set(email, doc);
  }

  const agentMembers = (params.members || []).filter(
    (m) => normalizeUserRole(m.role) === "agent"
  );

  const prepared = agentMembers.map((member, idx) => {
    const linkedStaff =
      (member.userId ? staffByUid.get(member.userId) : undefined) ||
      (member.email ? staffByEmail.get(member.email.toLowerCase().trim()) : undefined);
    const displayId =
      resolveStaffDisplayCode(
        member.staffId || linkedStaff?.staffId,
        linkedStaff?.personalId,
        idx
      ) || `ST${idx + 1}`;
    const identity = buildStrictAgentIdentity(member, displayId, linkedStaff);
    return {
      member: { ...member, staffId: member.staffId || displayId },
      displayId,
      identity,
      counts: {
        Inchiriere: emptyCounts(),
        Vanzare: emptyCounts(),
      },
      closureCounts: {
        leads: {
          Inchiriere: { closed: 0, open: 0 },
          Vanzare: { closed: 0, open: 0 },
        },
        cereri: {
          Inchiriere: { closed: 0, open: 0 },
          Vanzare: { closed: 0, open: 0 },
        },
        properties: {
          Inchiriere: { closed: 0, open: 0 },
          Vanzare: { closed: 0, open: 0 },
        },
      },
      statusBuckets: {
        leads: {
          Inchiriere: createZeroStatusMap(REPORT_LEAD_STATUS_IDS),
          Vanzare: createZeroStatusMap(REPORT_LEAD_STATUS_IDS),
        },
        cereri: {
          Inchiriere: createZeroStatusMap(REPORT_CERERE_STATUS_IDS),
          Vanzare: createZeroStatusMap(REPORT_CERERE_STATUS_IDS),
        },
        properties: {
          Inchiriere: createZeroStatusMap(REPORT_PROPERTY_STATUS_IDS),
          Vanzare: createZeroStatusMap(REPORT_PROPERTY_STATUS_IDS),
        },
      },
      evolutionSamples: {
        leads: [] as EvolutionSample[],
        cereri: [] as EvolutionSample[],
        properties: [] as EvolutionSample[],
      },
    };
  });

  const totals = {
    Inchiriere: emptyCounts(),
    Vanzare: emptyCounts(),
  };

  let matchedRecordCount = 0;

  for (const record of params.records || []) {
    const classified = classifyRecordKind(record);
    if (!classified) continue;

    const { day: recordDay, hour: recordHour } = resolveRecordRoDateTime(record);

    if (hasDateFilter) {
      if (!recordDay) continue;
      if (dateFrom && recordDay < dateFrom) continue;
      if (dateTo && recordDay > dateTo) continue;
    }

    matchedRecordCount++;
    const tx = classifyRecordTransaction(record);
    const { kind, isConverted, isClosed } = classified;
    const mappedStatus = mapStatus(String(record.status || ""));

    for (const entry of prepared) {
      if (!isRecordAttributedToAgent(record, entry.identity)) continue;
      if (kind === "lead") {
        const bucket = normalizeLeadBucketStatus(record.status, mappedStatus);
        entry.statusBuckets.leads[tx][bucket] =
          (entry.statusBuckets.leads[tx][bucket] || 0) + 1;
        if (isClosed) entry.closureCounts.leads[tx].closed++;
        else entry.closureCounts.leads[tx].open++;
        if (recordDay) entry.evolutionSamples.leads.push({ day: recordDay, hour: recordHour, tx });
        if (isConverted) {
          entry.counts[tx].convLeads++;
          totals[tx].convLeads++;
        } else {
          entry.counts[tx].leads++;
          totals[tx].leads++;
        }
      } else if (kind === "cerere") {
        const bucket = normalizeCerereBucketStatus(record.status, mappedStatus);
        entry.statusBuckets.cereri[tx][bucket] =
          (entry.statusBuckets.cereri[tx][bucket] || 0) + 1;
        if (isClosed) entry.closureCounts.cereri[tx].closed++;
        else entry.closureCounts.cereri[tx].open++;
        if (recordDay) entry.evolutionSamples.cereri.push({ day: recordDay, hour: recordHour, tx });
        if (isConverted) {
          entry.counts[tx].convCereri++;
          totals[tx].convCereri++;
        } else {
          entry.counts[tx].cereri++;
          totals[tx].cereri++;
        }
      } else {
        const bucket = normalizePropertyBucketStatus(record.status, mappedStatus);
        entry.statusBuckets.properties[tx][bucket] =
          (entry.statusBuckets.properties[tx][bucket] || 0) + 1;
        if (isClosed) entry.closureCounts.properties[tx].closed++;
        else entry.closureCounts.properties[tx].open++;
        if (recordDay) {
          entry.evolutionSamples.properties.push({ day: recordDay, hour: recordHour, tx });
        }
        if (isConverted) {
          entry.counts[tx].convProprietati++;
          totals[tx].convProprietati++;
        } else {
          entry.counts[tx].proprietati++;
          totals[tx].proprietati++;
        }
      }
      // Each record belongs to at most one agent row
      break;
    }
  }

  return {
    rows: prepared.map(
      ({ member, displayId, counts, closureCounts, statusBuckets, evolutionSamples }) => ({
        member,
        displayId,
        counts,
        charts: {
          leads: buildEntityChartFromBuckets(
            statusBuckets.leads.Inchiriere,
            statusBuckets.leads.Vanzare,
            REPORT_LEAD_STATUS_IDS,
            REPORT_LEAD_STATUS_META
          ),
          cereri: buildEntityChartFromBuckets(
            statusBuckets.cereri.Inchiriere,
            statusBuckets.cereri.Vanzare,
            REPORT_CERERE_STATUS_IDS,
            REPORT_CERERE_STATUS_META
          ),
          properties: buildEntityChartFromBuckets(
            statusBuckets.properties.Inchiriere,
            statusBuckets.properties.Vanzare,
            REPORT_PROPERTY_STATUS_IDS,
            REPORT_PROPERTY_STATUS_META
          ),
        },
        closureCharts: {
          leads: buildClosureChartData({
            rentClosed: closureCounts.leads.Inchiriere.closed,
            rentOpen: closureCounts.leads.Inchiriere.open,
            saleClosed: closureCounts.leads.Vanzare.closed,
            saleOpen: closureCounts.leads.Vanzare.open,
          }),
          cereri: buildClosureChartData({
            rentClosed: closureCounts.cereri.Inchiriere.closed,
            rentOpen: closureCounts.cereri.Inchiriere.open,
            saleClosed: closureCounts.cereri.Vanzare.closed,
            saleOpen: closureCounts.cereri.Vanzare.open,
          }),
          properties: buildClosureChartData({
            rentClosed: closureCounts.properties.Inchiriere.closed,
            rentOpen: closureCounts.properties.Inchiriere.open,
            saleClosed: closureCounts.properties.Vanzare.closed,
            saleOpen: closureCounts.properties.Vanzare.open,
          }),
        },
        conversionCharts: {
          leads: buildConversionChartData({
            rentConverted: counts.Inchiriere.convLeads,
            rentNonConverted: counts.Inchiriere.leads,
            saleConverted: counts.Vanzare.convLeads,
            saleNonConverted: counts.Vanzare.leads,
            convertedLabel: "Convertit",
          }),
          cereri: buildConversionChartData({
            rentConverted: counts.Inchiriere.convCereri,
            rentNonConverted: counts.Inchiriere.cereri,
            saleConverted: counts.Vanzare.convCereri,
            saleNonConverted: counts.Vanzare.cereri,
            convertedLabel: "Convertit",
          }),
          properties: buildConversionChartData({
            rentConverted: counts.Inchiriere.convProprietati,
            rentNonConverted: counts.Inchiriere.proprietati,
            saleConverted: counts.Vanzare.convProprietati,
            saleNonConverted: counts.Vanzare.proprietati,
            convertedLabel: "Convertite",
          }),
        },
        evolution: {
          leads: buildEvolutionSeries(evolutionSamples.leads, dateFrom, dateTo),
          cereri: buildEvolutionSeries(evolutionSamples.cereri, dateFrom, dateTo),
          properties: buildEvolutionSeries(evolutionSamples.properties, dateFrom, dateTo),
        },
      })
    ),
    dateFrom,
    dateTo,
    sourceRecordCount: matchedRecordCount,
    totals,
    recordsUnavailable: params.recordsUnavailable,
  };
}
