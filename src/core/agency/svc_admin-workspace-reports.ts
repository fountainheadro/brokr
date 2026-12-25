import { collection, getDocs, limit, query } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { getApiAuthHeaders } from "../../lib/apiAuth";
import { getActiveCrmTenantId } from "../crm/svc_crm-client";
import {
  LEAD_SUMMARY_COLLECTION,
  summaryToLeadRecord,
  type LeadSummary,
} from "../crm/svc_lead-projection";
import {
  normalizeAdminTeamMember,
  type AdminTeamMember,
} from "./svc_admin-workspace-team";
import {
  ISO_DATE_ONLY_RE,
  aggregateAgentReportPayload,
  normalizeDateRange,
  type AgentReportPayload,
} from "./utl_agent-reports-aggregator";

export type {
  AgentReportCounts,
  AgentReportEvolutionBundle,
  AgentReportEvolutionPoint,
  AgentReportPayload,
  AgentReportRow,
  AgentReportTransactionTab,
} from "./utl_agent-reports-aggregator";

export type AgentReportDatePresetId =
  | "all"
  | "today"
  | "yesterday"
  | "last_7_days"
  | "last_30_days"
  | "this_month"
  | "last_month"
  | "this_year"
  | "custom";

export interface AgentReportDateFilter {
  dateFrom: string;
  dateTo: string;
}

export const EMPTY_AGENT_REPORT_DATE_FILTER: AgentReportDateFilter = {
  dateFrom: "",
  dateTo: "",
};

const RO_ISO_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Bucharest",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getTodayRoIsoDate(): string {
  return RO_ISO_FORMATTER.format(new Date());
}

function parseIsoDateToLocalMidday(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

/** Resolves a quick date preset into an inclusive `dateFrom` / `dateTo` pair (`YYYY-MM-DD`). */
export function resolveDatePresetRange(
  preset: Exclude<AgentReportDatePresetId, "custom">
): AgentReportDateFilter {
  if (preset === "all") return { dateFrom: "", dateTo: "" };

  const todayIso = getTodayRoIsoDate();
  const today = parseIsoDateToLocalMidday(todayIso);

  if (preset === "today") {
    return { dateFrom: todayIso, dateTo: todayIso };
  }

  if (preset === "yesterday") {
    const d = new Date(today);
    d.setDate(d.getDate() - 1);
    const iso = formatLocalIsoDate(d);
    return { dateFrom: iso, dateTo: iso };
  }

  if (preset === "last_7_days") {
    const start = new Date(today);
    start.setDate(start.getDate() - 6);
    return { dateFrom: formatLocalIsoDate(start), dateTo: todayIso };
  }

  if (preset === "last_30_days") {
    const start = new Date(today);
    start.setDate(start.getDate() - 29);
    return { dateFrom: formatLocalIsoDate(start), dateTo: todayIso };
  }

  if (preset === "this_month") {
    const start = new Date(today.getFullYear(), today.getMonth(), 1, 12, 0, 0);
    return { dateFrom: formatLocalIsoDate(start), dateTo: todayIso };
  }

  if (preset === "last_month") {
    const start = new Date(today.getFullYear(), today.getMonth() - 1, 1, 12, 0, 0);
    const end = new Date(today.getFullYear(), today.getMonth(), 0, 12, 0, 0);
    return { dateFrom: formatLocalIsoDate(start), dateTo: formatLocalIsoDate(end) };
  }

  // this_year
  const start = new Date(today.getFullYear(), 0, 1, 12, 0, 0);
  return { dateFrom: formatLocalIsoDate(start), dateTo: todayIso };
}

/** Detects which quick preset (if any) matches the given `dateFrom` / `dateTo` pair. */
export function detectMatchingDatePreset(filter: AgentReportDateFilter): AgentReportDatePresetId {
  const { dateFrom, dateTo } = normalizeDateRange(filter.dateFrom, filter.dateTo);
  if (!dateFrom && !dateTo) return "all";

  const presets: Array<Exclude<AgentReportDatePresetId, "all" | "custom">> = [
    "today",
    "yesterday",
    "last_7_days",
    "last_30_days",
    "this_month",
    "last_month",
    "this_year",
  ];

  for (const preset of presets) {
    const range = resolveDatePresetRange(preset);
    if (range.dateFrom === dateFrom && range.dateTo === dateTo) {
      return preset;
    }
  }
  return "custom";
}

export function formatIsoDateRo(iso: string): string {
  if (!ISO_DATE_ONLY_RE.test(iso)) return iso;
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

export function formatDateFilterLabel(filter: AgentReportDateFilter): string {
  const { dateFrom, dateTo } = normalizeDateRange(filter.dateFrom, filter.dateTo);
  if (!dateFrom && !dateTo) return "";
  if (dateFrom && dateTo) {
    if (dateFrom === dateTo) {
      return `Data: ${formatIsoDateRo(dateFrom)}`;
    }
    return `Perioadă: ${formatIsoDateRo(dateFrom)} – ${formatIsoDateRo(dateTo)}`;
  }
  if (dateFrom) return `De la: ${formatIsoDateRo(dateFrom)}`;
  return `Până la: ${formatIsoDateRo(dateTo)}`;
}

async function readClientTenantCollection(
  tenantId: string,
  collectionName: string,
  maxDocs: number
): Promise<Array<Record<string, any>>> {
  try {
    const snap = await getDocs(
      query(collection(db, "tenants", tenantId, collectionName), limit(maxDocs))
    );
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Record<string, any>),
    }));
  } catch {
    return [];
  }
}

async function hydrateAgentReportFromClientFirestore(params: {
  tenantId: string;
  members: AdminTeamMember[];
  dateFrom: string;
  dateTo: string;
}): Promise<AgentReportPayload | null> {
  const [summariesRaw, staffDocs] = await Promise.all([
    readClientTenantCollection(params.tenantId, LEAD_SUMMARY_COLLECTION, 2000),
    readClientTenantCollection(params.tenantId, "staff", 500),
  ]);

  let records: Array<Record<string, any>> = summariesRaw.map((s) =>
    summaryToLeadRecord(s as LeadSummary & Record<string, any>)
  );

  if (records.length === 0) {
    records = await readClientTenantCollection(params.tenantId, "leads", 2000);
  }

  return aggregateAgentReportPayload({
    members: params.members,
    staffDocs,
    records,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
    recordsUnavailable: false,
  });
}

/**
 * Fetches per-agent Lead-uri / Cereri / Proprietăți counts split by Închirieri and Vânzări
 * for the selected date filter, with automatic client Firestore fallback when the server
 * operates under user-scoped token rules.
 */
export async function fetchAdminAgentReports(params: {
  tenantId?: string;
  dateFrom?: string;
  dateTo?: string;
  signal?: AbortSignal;
}): Promise<AgentReportPayload> {
  const { dateFrom, dateTo } = normalizeDateRange(params.dateFrom, params.dateTo);
  const queryParams = new URLSearchParams();
  if (dateFrom) queryParams.set("dateFrom", dateFrom);
  if (dateTo) queryParams.set("dateTo", dateTo);

  const qs = queryParams.toString();
  const url = `/api/tenant/reports/agents${qs ? `?${qs}` : ""}`;
  const resolvedTenantId = (params.tenantId || getActiveCrmTenantId() || "").trim();
  const headers = await getApiAuthHeaders(
    resolvedTenantId ? { "x-tenant-id": resolvedTenantId } : {}
  );

  const res = await fetch(url, {
    method: "GET",
    headers,
    cache: "no-store",
    signal: params.signal,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success || !json?.data) {
    throw new Error(json?.error?.message || "Nu s-au putut încărca rapoartele agenților.");
  }

  const rawData = json.data as AgentReportPayload;
  const normalizedRows = Array.isArray(rawData.rows)
    ? rawData.rows.map((row) => ({
        ...row,
        member: normalizeAdminTeamMember(row.member),
      }))
    : [];

  const serverPayload: AgentReportPayload = {
    rows: normalizedRows,
    dateFrom: String(rawData.dateFrom || dateFrom),
    dateTo: String(rawData.dateTo || dateTo),
    sourceRecordCount: Number(rawData.sourceRecordCount || 0),
    totals: rawData.totals || {
      Inchiriere: {
        leads: 0,
        convLeads: 0,
        cereri: 0,
        convCereri: 0,
        proprietati: 0,
        convProprietati: 0,
      },
      Vanzare: {
        leads: 0,
        convLeads: 0,
        cereri: 0,
        convCereri: 0,
        proprietati: 0,
        convProprietati: 0,
      },
    },
    recordsUnavailable: Boolean(rawData.recordsUnavailable),
  };

  if (serverPayload.recordsUnavailable && resolvedTenantId && normalizedRows.length > 0) {
    const hydrated = await hydrateAgentReportFromClientFirestore({
      tenantId: resolvedTenantId,
      members: normalizedRows.map((r) => r.member),
      dateFrom,
      dateTo,
    }).catch(() => null);
    if (hydrated) {
      return hydrated;
    }
  }

  return serverPayload;
}
