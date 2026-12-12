import {
  CERERE_PIPELINE_STATUSES,
  LEAD_PIPELINE_STATUSES,
  PROPRIETATI_STATUSES,
  getRecordTransactionSection,
  type Lead,
} from "../../src/services/leadsService";
import type {
  DashboardEntityChartData,
  DashboardEntityDistribution,
  DashboardStatusSegment,
} from "../../src/core/news/typ_news";

export interface AgentIdentity {
  uid: string;
  emailLower: string;
  displayName: string;
  normalizedNames: Set<string>;
  staffIds: Set<string>;
}

export const LEAD_STATUS_IDS: readonly string[] = LEAD_PIPELINE_STATUSES.map((s) => s.id);
export const CERERE_STATUS_IDS: readonly string[] = CERERE_PIPELINE_STATUSES.map((s) => s.id);
export const PROPERTY_STATUS_IDS: readonly string[] = [...PROPRIETATI_STATUSES];

export const LEAD_STATUS_META: Record<string, { label: string; color: string }> = {
  Nou: { label: "Nou", color: "#2563EB" },
  InLucru: { label: "În lucru", color: "#D97706" },
  Calificat: { label: "Calificat", color: "#0D9488" },
  Convertit: { label: "Convertit", color: "#16A34A" },
  Pierdut: { label: "Pierdut", color: "#DC2626" },
  Inactiv: { label: "Inactiv", color: "#94A3B8" },
};

export const CERERE_STATUS_META: Record<string, { label: string; color: string }> = {
  Nou: { label: "Nou", color: "#2563EB" },
  InLucru: { label: "În lucru", color: "#D97706" },
  Calificat: { label: "Calificat", color: "#0D9488" },
  Vizionare: { label: "Vizionare", color: "#7C3AED" },
  Convertit: { label: "Convertit", color: "#16A34A" },
  Pierdut: { label: "Pierdut", color: "#DC2626" },
  Inactiv: { label: "Inactiv", color: "#94A3B8" },
};

export const PROPERTY_STATUS_META: Record<string, { label: string; color: string }> = {
  Disponibile: { label: "Disponibile", color: "#16A34A" },
  Prospectare: { label: "Prospectare", color: "#2563EB" },
  Portofoliu: { label: "Portofoliu", color: "#BE9662" },
  Antecontract: { label: "Antecontract", color: "#7C3AED" },
  Convertite: { label: "Convertite", color: "#0D9488" },
  Pierdute: { label: "Pierdute", color: "#DC2626" },
  Arhivate: { label: "Arhivate", color: "#94A3B8" },
};

export function normalizeText(value: unknown): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function addNameVariants(set: Set<string>, rawName?: string | null): void {
  const clean = normalizeText(rawName);
  if (!clean) return;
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

function matchesIdentityValue(value: unknown, identity: AgentIdentity): boolean {
  if (!value) return false;
  if (typeof value === "object") {
    const obj = value as Record<string, any>;
    return (
      matchesIdentityValue(obj.uid, identity) ||
      matchesIdentityValue(obj.userId, identity) ||
      matchesIdentityValue(obj.id, identity) ||
      matchesIdentityValue(obj.staffId, identity) ||
      matchesIdentityValue(obj.email, identity) ||
      matchesIdentityValue(obj.name, identity) ||
      matchesIdentityValue(obj.fullName, identity)
    );
  }
  const raw = String(value).trim();
  if (!raw) return false;
  if (raw === identity.uid || identity.staffIds.has(raw)) return true;
  const lower = normalizeText(raw);
  return Boolean(
    (identity.emailLower && lower === identity.emailLower) ||
      identity.normalizedNames.has(lower)
  );
}

export function isLeadAssignedToAgent(
  lead: Record<string, any>,
  identity: AgentIdentity
): boolean {
  const explicitCandidates: unknown[] = [
    lead.agentUid,
    lead.assignedUserId,
    lead.assignedAgentUid,
    lead.agentId,
    lead.assignedAgentId,
    lead.staffId,
    lead.personalId,
    lead.agentEmail,
    lead.agentName,
    lead.agent,
    lead.crmData?.agent?.uid,
    lead.crmData?.agent?.userId,
    lead.crmData?.agent?.id,
    lead.crmData?.agent?.staffId,
    lead.crmData?.agent?.email,
    lead.crmData?.agent?.name,
    lead.crmData?.agent,
  ].filter((c) => {
    if (c === null || c === undefined) return false;
    if (typeof c === "string") {
      const n = normalizeText(c);
      return Boolean(n && n !== "nealocat" && n !== "neatribuit" && n !== "-");
    }
    if (typeof c === "object") {
      return Object.values(c as Record<string, any>).some(
        (v) => typeof v === "string" && normalizeText(v).length > 0
      );
    }
    return false;
  });

  if (explicitCandidates.length > 0) {
    return explicitCandidates.some((val) => matchesIdentityValue(val, identity));
  }

  return [
    lead.createdByUid,
    lead.ownerUid,
    lead.userId,
    lead.createdByEmail,
    lead.createdBy,
    lead.authorEmail,
    lead.author,
  ].some((val) => matchesIdentityValue(val, identity));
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
    activity.staffEmail,
    activity.staffName,
  ].filter((c) => c !== null && c !== undefined && String(c).trim() !== "");

  if (explicitCandidates.length > 0) {
    return explicitCandidates.some((val) => matchesIdentityValue(val, identity));
  }

  return [
    activity.createdByUid,
    activity.userId,
    activity.createdByEmail,
    activity.createdBy,
  ].some((val) => matchesIdentityValue(val, identity));
}

export function normalizeLeadPipelineStatus(rawStatus: unknown): string {
  const norm = normalizeText(rawStatus);
  if (!norm || norm === "nou" || norm === "noi" || norm === "new") return "Nou";
  if (norm === "inlucru" || norm === "in lucru" || norm === "contactat") return "InLucru";
  if (norm === "calificat" || norm === "calificate") return "Calificat";
  if (norm === "convertit" || norm === "convertite") return "Convertit";
  if (norm === "pierdut" || norm === "pierdute") return "Pierdut";
  if (norm === "inactiv" || norm === "inactive" || norm === "arhiva" || norm === "arhivate") {
    return "Inactiv";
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
  if (norm === "inactiv" || norm === "inactive" || norm === "arhiva" || norm === "arhivate") {
    return "Inactiv";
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
  if (norm === "arhivate" || norm === "arhiva" || norm === "inactiv") return "Arhivate";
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
  return String(
    lead.ownerName ||
      lead.clientName ||
      lead.crmData?.proprietar?.nume ||
      lead.crmData?.contact?.nume ||
      lead.title ||
      lead.propertyId ||
      "Lead fără nume"
  ).trim();
}

export function resolvePropertyTitle(lead: Record<string, any>): string {
  return String(
    lead.title ||
      lead.crmData?.descriere?.titlu ||
      [lead.categoria, lead.zone].filter(Boolean).join(" • ") ||
      lead.propertyId ||
      "Proprietate"
  ).trim();
}

export function resolvePropertyAddress(lead: Record<string, any>): string {
  return String(
    lead.zone ||
      lead.crmData?.localizare?.zona ||
      lead.crmData?.localizare?.oras ||
      lead.city ||
      ""
  ).trim();
}

export function resolvePropertyPrice(lead: Record<string, any>): string {
  const text = String(
    lead.price || lead.crmData?.pret?.pret || lead.crmData?.pret?.valoare || ""
  ).trim();
  if (!text) return "—";
  return /[€$]|eur|ron|lei/i.test(text) ? text : `${text} €`;
}
