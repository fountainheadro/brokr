import { collection, doc, getDoc, getDocs, limit, query } from "firebase/firestore";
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
  PORTAL_SETTINGS_DOC_ID,
  SOCIAL_MEDIA_SETTINGS_DOC_ID,
} from "./svc_social-media-config";
import { sanitizeEnabledSocialMediaIds } from "./cfg_social-media-platforms";
import { normalizeDateRange } from "./utl_agent-reports-aggregator";
import {
  aggregateCallCenterReportPayload,
  type CallCenterReportPayload,
} from "./utl_call-center-reports-aggregator";

export type {
  CallCenterLeadsReport,
  CallCenterOperatorCounts,
  CallCenterReportPayload,
  CallCenterReportRow,
  CallCenterSolicitariReport,
} from "./utl_call-center-reports-aggregator";
export type {
  CallCenterEvolutionByTransaction,
  CallCenterEvolutionPoint,
  CallCenterEvolutionSeries,
} from "./utl_report-time-buckets";

async function readClientCollection(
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

async function readClientSetting(
  tenantId: string,
  settingId: string
): Promise<Record<string, any> | null> {
  try {
    const snap = await getDoc(doc(db, "tenants", tenantId, "settings", settingId));
    return snap.exists() ? (snap.data() as Record<string, any>) : null;
  } catch {
    return null;
  }
}

async function hydrateCallCenterReportFromClientFirestore(params: {
  tenantId: string;
  members: AdminTeamMember[];
  fallbackEnabledPortalIds: string[];
  fallbackEnabledSocialIds: string[];
  dateFrom: string;
  dateTo: string;
}): Promise<CallCenterReportPayload> {
  const [
    summariesRaw,
    staffDocs,
    contacts,
    activities,
    callSessions,
    portalSettings,
    socialSettings,
  ] = await Promise.all([
    readClientCollection(params.tenantId, LEAD_SUMMARY_COLLECTION, 2000),
    readClientCollection(params.tenantId, "staff", 500),
    readClientCollection(params.tenantId, "contacts", 2000),
    readClientCollection(params.tenantId, "activities", 2000),
    readClientCollection(params.tenantId, "call_sessions", 1000),
    readClientSetting(params.tenantId, PORTAL_SETTINGS_DOC_ID),
    readClientSetting(params.tenantId, SOCIAL_MEDIA_SETTINGS_DOC_ID),
  ]);

  let leadRecords: Array<Record<string, any>> = summariesRaw.map((s) =>
    summaryToLeadRecord(s as LeadSummary & Record<string, any>)
  );
  if (leadRecords.length === 0) {
    leadRecords = await readClientCollection(params.tenantId, "leads", 2000);
  }

  const enabledPortalIds = Array.isArray(portalSettings?.enabledProviders)
    ? portalSettings.enabledProviders.map((id: unknown) => String(id || "").trim())
    : params.fallbackEnabledPortalIds;

  const enabledSocialMediaIds = Array.isArray(socialSettings?.enabledPlatforms)
    ? sanitizeEnabledSocialMediaIds(socialSettings.enabledPlatforms)
    : sanitizeEnabledSocialMediaIds(params.fallbackEnabledSocialIds);

  return aggregateCallCenterReportPayload({
    members: params.members,
    staffDocs,
    leadRecords,
    contacts,
    activities,
    callSessions,
    enabledPortalIds,
    enabledSocialMediaIds,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
    recordsUnavailable: false,
  });
}

/**
 * Fetches per-operator Call Center Solicitări & Lead-uri reports for the selected period,
 * with automatic client Firestore fallback when the server runs under user-scoped token rules.
 */
export async function fetchAdminCallCenterReports(params: {
  tenantId?: string;
  dateFrom?: string;
  dateTo?: string;
  signal?: AbortSignal;
}): Promise<CallCenterReportPayload> {
  const { dateFrom, dateTo } = normalizeDateRange(params.dateFrom, params.dateTo);
  const queryParams = new URLSearchParams();
  if (dateFrom) queryParams.set("dateFrom", dateFrom);
  if (dateTo) queryParams.set("dateTo", dateTo);

  const qs = queryParams.toString();
  const url = `/api/tenant/reports/call-center${qs ? `?${qs}` : ""}`;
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
    throw new Error(json?.error?.message || "Nu s-au putut încărca rapoartele Call Center.");
  }

  const rawData = json.data as CallCenterReportPayload;
  const normalizedRows = Array.isArray(rawData.rows)
    ? rawData.rows.map((row) => ({
        ...row,
        member: normalizeAdminTeamMember(row.member),
      }))
    : [];

  const serverPayload: CallCenterReportPayload = {
    rows: normalizedRows,
    dateFrom: String(rawData.dateFrom || dateFrom),
    dateTo: String(rawData.dateTo || dateTo),
    enabledPortals: Array.isArray(rawData.enabledPortals) ? rawData.enabledPortals : [],
    enabledSocialMedia: Array.isArray(rawData.enabledSocialMedia) ? rawData.enabledSocialMedia : [],
    sourceRecordCount: Number(rawData.sourceRecordCount || 0),
    recordsUnavailable: Boolean(rawData.recordsUnavailable),
  };

  if (serverPayload.recordsUnavailable && resolvedTenantId && normalizedRows.length > 0) {
    const hydrated = await hydrateCallCenterReportFromClientFirestore({
      tenantId: resolvedTenantId,
      members: normalizedRows.map((r) => r.member),
      fallbackEnabledPortalIds: serverPayload.enabledPortals.map((p) => p.providerId),
      fallbackEnabledSocialIds: serverPayload.enabledSocialMedia.map((p) => p.id),
      dateFrom,
      dateTo,
    }).catch(() => null);
    if (hydrated) {
      return hydrated;
    }
  }

  return serverPayload;
}
