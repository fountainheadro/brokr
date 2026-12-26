import type { Lead } from "../../services/leadsService";
import {
  CERERE_PIPELINE_STATUSES,
  LEAD_PIPELINE_STATUSES,
  PROPRIETATI_STATUSES,
  getRecordTransactionSection,
} from "../../utils/leadClassificationUtils";
import type {
  DashboardEntityChartData,
  DashboardEntityDistribution,
  DashboardStatusSegment,
} from "../news/typ_news";

export interface AgentIdentity {
  uids: Set<string>;
  emailsLower: Set<string>;
  displayName: string;
  normalizedNames: Set<string>;
  staffIds: Set<string>;
  staffCodes: Set<string>;
}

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

export const LEAD_STATUS_IDS: readonly string[] = LEAD_PIPELINE_STATUSES.map((s) => s.id);
export const CERERE_STATUS_IDS: readonly string[] = CERERE_PIPELINE_STATUSES.map((s) => s.id);
export const PROPERTY_STATUS_IDS: readonly string[] = [...PROPRIETATI_STATUSES];

export const LEAD_STATUS_META: Record<string, { label: string; color: string }> = {
  Nou: { label: "Nou", color: "#CCF7DA" },
  InLucru: { label: "În lucru", color: "#86EFAC" },
  Calificat: { label: "Calificat", color: "#38D171" },
  Convertit: { label: "Convertit", color: "#16A34A" },
  Pierdut: { label: "Pierdut", color: "#DC2626" },
  Inactiv: { label: "Inactiv", color: "#94A3B8" },
  Sterse: { label: "Șterse", color: "#64748B" },
};

export const CERERE_STATUS_META: Record<string, { label: string; color: string }> = {
  Nou: { label: "Nou", color: "#CCF7DA" },
  InLucru: { label: "În lucru", color: "#95EEB4" },
  Calificat: { label: "Calificat", color: "#5CD989" },
  Vizionare: { label: "Vizionare", color: "#2EC065" },
  Convertit: { label: "Convertit", color: "#16A34A" },
  Pierdut: { label: "Pierdut", color: "#DC2626" },
  Inactiv: { label: "Inactiv", color: "#94A3B8" },
  Sterse: { label: "Șterse", color: "#64748B" },
};

export const PROPERTY_STATUS_META: Record<string, { label: string; color: string }> = {
  Disponibile: { label: "Disponibile", color: "#CCF7DA" },
  Prospectare: { label: "Prospectare", color: "#95EEB4" },
  Portofoliu: { label: "Portofoliu", color: "#5CD989" },
  Antecontract: { label: "Antecontract", color: "#2EC065" },
  Convertite: { label: "Convertite", color: "#16A34A" },
  Pierdute: { label: "Pierdute", color: "#DC2626" },
  Sterse: { label: "Șterse", color: "#94A3B8" },
};

export function normalizeText(value: unknown): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function isSystemAgentPlaceholder(value: unknown): boolean {
  const norm = normalizeText(value);
  if (!norm) return true;
  return SYSTEM_AGENT_PLACEHOLDERS.has(norm);
}

export function normalizeStaffCodeToken(value: unknown): string {
  const clean = String(value || "")
    .trim()
    .replace(/^#+/, "")
    .toUpperCase();
  if (!clean) return "";
  const m = clean.match(/^([A-Z]+)0*(\d+)$/);
  return m ? `${m[1]}${m[2]}` : clean;
}

export function addStaffCodeVariants(set: Set<string>, rawCode?: unknown): void {
  const norm = normalizeStaffCodeToken(rawCode);
  if (norm) set.add(norm);
  const rawClean = String(rawCode || "")
    .trim()
    .replace(/^#+/, "")
    .toUpperCase();
  if (rawClean) set.add(rawClean);
}

export function formatEmailDisplayName(email?: string | null): string {
  const clean = String(email || "").trim().toLowerCase();
  if (!clean || !clean.includes("@")) return "";
  const local = clean.split("@")[0] || "";
  if (!local) return "";
  return local
    .replace(/[._-]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function addNameVariants(set: Set<string>, rawName?: string | null): void {
  const clean = normalizeText(rawName);
  if (!clean || SYSTEM_AGENT_PLACEHOLDERS.has(clean)) return;
  set.add(clean);
  const parts = clean.split(" ").filter(Boolean);
  if (parts.length === 2) {
    set.add(`${parts[1]} ${parts[0]}`);
  }
}

export function parseTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw > 1e12 ? raw : raw * 1000;
  }
  if (typeof raw === "string") {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof raw === "object") {
    const obj = raw as Record<string, any>;
    if (typeof obj.seconds === "number") return obj.seconds * 1000;
    if (typeof obj._seconds === "number") return obj._seconds * 1000;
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

export function toIsoString(raw: unknown): string {
  const ms = parseTimestampMs(raw);
  return ms > 0 ? new Date(ms).toISOString() : "";
}

function isMeaningfulAgentCandidate(c: unknown): boolean {
  if (c === null || c === undefined) return false;
  if (typeof c === "string") {
    const stripped = c.trim().replace(/^#[A-Z0-9_-]+\s*/i, "").trim();
    if (c.trim().startsWith("#") && /^#[A-Z]+\d+/i.test(c.trim())) {
      return true;
    }
    return !isSystemAgentPlaceholder(stripped || c);
  }
  if (typeof c === "object") {
    return Object.values(c as Record<string, any>).some((v) => isMeaningfulAgentCandidate(v));
  }
  return false;
}

function matchesIdentityValue(value: unknown, identity: AgentIdentity): boolean {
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

  // Handle formatted "#ST0001 Name" strings
  const codePrefixMatch = raw.match(/^#([A-Z]+\d+)\b\s*(.*)$/i);
  if (codePrefixMatch) {
    const prefixCode = normalizeStaffCodeToken(codePrefixMatch[1]);
    if (prefixCode && identity.staffCodes.has(prefixCode)) return true;
    const remainderName = normalizeText(codePrefixMatch[2]);
    if (remainderName && identity.normalizedNames.has(remainderName)) return true;
  }

  const codeToken = normalizeStaffCodeToken(raw);
  if (codeToken && identity.staffCodes.has(codeToken)) return true;

  const lower = normalizeText(raw);
  if (identity.emailsLower.has(lower)) return true;
  if (identity.normalizedNames.has(lower)) return true;

  return false;
}

export function isLeadAssignedToAgent(
  lead: Record<string, any>,
  identity: AgentIdentity
): boolean {
  const cf = (lead.criteriiFormular || {}) as Record<string, any>;
  const extCrm = (lead.extractedData?.crmData || lead.crmData || {}) as Record<string, any>;
  const extCf = (extCrm.criteriiFormular || {}) as Record<string, any>;
  const crmAgent = extCrm.agent;

  const explicitCandidates: unknown[] = [
    lead.agentUid,
    lead.assignedUserId,
    lead.assignedAgentUid,
    lead.agentId,
    lead.assignedAgentId,
    lead.agentCode,
    lead.staffId,
    lead.personalId,
    lead.agentEmail,
    lead.agentName,
    lead.agent,
    lead.assignedTo,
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
  ].filter(isMeaningfulAgentCandidate);

  if (explicitCandidates.length > 0) {
    return explicitCandidates.some((val) => matchesIdentityValue(val, identity));
  }

  const creatorCandidates: unknown[] = [
    lead.createdByUid,
    lead.ownerUid,
    lead.userId,
    lead.createdByEmail,
    lead.createdByName,
    lead.createdBy,
    lead.authorEmail,
    lead.author,
  ].filter(isMeaningfulAgentCandidate);

  if (creatorCandidates.length > 0) {
    return creatorCandidates.some((val) => matchesIdentityValue(val, identity));
  }

  // Record has no assigned agent and no attributed creator (e.g. unassigned or legacy imported tenant record)
  return true;
}

export function isActivityAssignedToAgent(
  activity: Record<string, any>,
  identity: AgentIdentity
): boolean {
  const explicitCandidates = [
    activity.assignedUserId,
    activity.staffUid,
    activity.staffId,
    activity.agentUid,
    activity.agentId,
    activity.agentCode,
    activity.staffEmail,
    activity.agentEmail,
    activity.staffName,
    activity.agentName,
    activity.assignedTo,
  ].filter(isMeaningfulAgentCandidate);

  if (explicitCandidates.length > 0) {
    return explicitCandidates.some((val) => matchesIdentityValue(val, identity));
  }

  const creatorCandidates = [
    activity.createdByUid,
    activity.userId,
    activity.createdByEmail,
    activity.createdByName,
    activity.createdBy,
  ].filter(isMeaningfulAgentCandidate);

  if (creatorCandidates.length > 0) {
    return creatorCandidates.some((val) => matchesIdentityValue(val, identity));
  }

  return true;
}

export function normalizeLeadPipelineStatus(rawStatus: unknown): string {
  const norm = normalizeText(rawStatus);
  if (!norm || norm === "nou" || norm === "noi" || norm === "new") return "Nou";
  if (norm === "inlucru" || norm === "in lucru" || norm === "contactat") return "InLucru";
  if (norm === "calificat" || norm === "calificate") return "Calificat";
  if (norm === "convertit" || norm === "convertite") return "Convertit";
  if (norm === "pierdut" || norm === "pierdute") return "Pierdut";
  if (norm === "inactiv" || norm === "inactive") {
    return "Inactiv";
  }
  if (norm === "sterse" || norm === "deleted" || norm === "arhiva" || norm === "arhivate") {
    return "Sterse";
  }
  return LEAD_STATUS_IDS.find((s) => normalizeText(s) === norm) || "Nou";
}

export function normalizeCererePipelineStatus(rawStatus: unknown): string {
  const norm = normalizeText(rawStatus);
  if (!norm || norm === "nou" || norm === "noi" || norm === "new") return "Nou";
  if (norm === "inlucru" || norm === "in lucru" || norm === "contactat") return "InLucru";
  if (norm === "calificat" || norm === "calificate") return "Calificat";
  if (norm === "vizionare" || norm === "vizionari") return "Vizionare";
  if (norm === "convertit" || norm === "convertite") return "Convertit";
  if (norm === "pierdut" || norm === "pierdute") return "Pierdut";
  if (norm === "inactiv" || norm === "inactive") {
    return "Inactiv";
  }
  if (norm === "sterse" || norm === "deleted" || norm === "arhiva" || norm === "arhivate") {
    return "Sterse";
  }
  return CERERE_STATUS_IDS.find((s) => normalizeText(s) === norm) || "Nou";
}

export function normalizePropertyPipelineStatus(rawStatus: unknown): string {
  const norm = normalizeText(rawStatus);
  if (!norm || norm === "disponibile" || norm === "disponibil" || norm === "activ" || norm === "active") {
    return "Disponibile";
  }
  if (norm === "prospectare" || norm === "nou" || norm === "in lucru" || norm === "inlucru") {
    return "Prospectare";
  }
  if (norm === "portofoliu" || norm === "prezentare" || norm === "promovare") return "Portofoliu";
  if (norm === "antecontract" || norm === "rezervat" || norm === "rezervate") return "Antecontract";
  if (norm === "convertite" || norm === "convertit" || norm === "vandut" || norm === "inchiriat") {
    return "Convertite";
  }
  if (norm === "pierdute" || norm === "pierdut") return "Pierdute";
  if (norm === "sterse" || norm === "deleted" || norm === "arhivate" || norm === "arhiva" || norm === "inactiv") {
    return "Sterse";
  }
  return PROPERTY_STATUS_IDS.find((s) => normalizeText(s) === norm) || "Disponibile";
}

function buildDistribution(
  records: Lead[],
  allowedStatuses: readonly string[],
  metaMap: Record<string, { label: string; color: string }>,
  normalizer: (raw: unknown) => string
): DashboardEntityDistribution {
  const counts = new Map<string, number>();
  for (const status of allowedStatuses) counts.set(status, 0);
  for (const rec of records) {
    const normalized = normalizer(rec.status);
    counts.set(normalized, (counts.get(normalized) || 0) + 1);
  }
  const segments: DashboardStatusSegment[] = allowedStatuses.map((status) => ({
    status,
    label: metaMap[status]?.label || status,
    count: counts.get(status) || 0,
    color: metaMap[status]?.color || "#64748B",
  }));
  return { total: records.length, segments };
}

export function buildEntityChartData(
  records: Lead[],
  allowedStatuses: readonly string[],
  metaMap: Record<string, { label: string; color: string }>,
  normalizer: (raw: unknown) => string
): DashboardEntityChartData {
  const rentRecords = records.filter((r) => getRecordTransactionSection(r) === "Inchiriere");
  const saleRecords = records.filter((r) => getRecordTransactionSection(r) === "Vanzare");
  return {
    total: buildDistribution(records, allowedStatuses, metaMap, normalizer),
    rent: buildDistribution(rentRecords, allowedStatuses, metaMap, normalizer),
    sale: buildDistribution(saleRecords, allowedStatuses, metaMap, normalizer),
  };
}

export function parseActivityDateTimeMs(dateStr?: string, hourStr?: string): number {
  const cleanDate = String(dateStr || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return 0;
  const timeMatch = String(hourStr || "09:00").trim().match(/^(\d{1,2}):(\d{2})/);
  const hh = timeMatch ? timeMatch[1].padStart(2, "0") : "09";
  const mm = timeMatch ? timeMatch[2] : "00";
  const parsed = Date.parse(`${cleanDate}T${hh}:${mm}:00`);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatAgeLabel(ageMs: number): string {
  const hours = Math.max(1, Math.floor(ageMs / (60 * 60 * 1000)));
  if (hours < 24) return `${hours} ${hours === 1 ? "oră" : "ore"}`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "zi" : "zile"}`;
}

export function resolveDisplayTransaction(lead: Lead): "Închiriere" | "Vânzare" {
  return getRecordTransactionSection(lead) === "Vanzare" ? "Vânzare" : "Închiriere";
}

export function resolveLeadDisplayName(lead: Record<string, any>): string {
  const extCrm = (lead.extractedData?.crmData || lead.crmData || {}) as Record<string, any>;
  const selectedContactName = Array.isArray(lead.criteriiFormular?.selectedContacts)
    ? lead.criteriiFormular.selectedContacts[0]?.name
    : "";
  return String(
    lead.ownerName ||
      lead.clientName ||
      selectedContactName ||
      extCrm?.proprietar?.nume ||
      extCrm?.contact?.nume ||
      lead.title ||
      lead.propertyId ||
      "Lead fără nume"
  ).trim();
}

export function resolvePropertyTitle(lead: Record<string, any>): string {
  const extCrm = (lead.extractedData?.crmData || lead.crmData || {}) as Record<string, any>;
  return String(
    lead.title ||
      lead.criteriiFormular?.propertyTitle ||
      extCrm?.descriere?.titlu ||
      [lead.categoria, lead.zone || lead.zona].filter(Boolean).join(" • ") ||
      lead.propertyId ||
      "Proprietate"
  ).trim();
}

export function resolvePropertyAddress(lead: Record<string, any>): string {
  const extCrm = (lead.extractedData?.crmData || lead.crmData || {}) as Record<string, any>;
  const cfZone =
    lead.criteriiFormular?.zona ||
    (Array.isArray(lead.criteriiFormular?.zoneList) ? lead.criteriiFormular.zoneList[0] : "");
  return String(
    lead.zone ||
      lead.zona ||
      cfZone ||
      extCrm?.localizare?.zona ||
      extCrm?.localizare?.oras ||
      lead.city ||
      ""
  ).trim();
}

export function resolvePropertyPrice(lead: Record<string, any>): string {
  const extCrm = (lead.extractedData?.crmData || lead.crmData || {}) as Record<string, any>;
  const text = String(
    lead.price ||
      lead.criteriiFormular?.pret ||
      extCrm?.pret?.detalii?.pret ||
      extCrm?.pret?.pret ||
      extCrm?.pret?.valoare ||
      ""
  ).trim();
  if (!text) return "—";
  return /[€$]|eur|ron|lei/i.test(text) ? text : `${text} €`;
}
