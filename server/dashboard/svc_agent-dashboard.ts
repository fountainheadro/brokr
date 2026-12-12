import {
  getRecordTransactionSection,
  isCerereRecord,
  isClientLeadRecord,
  isPropertyRecord,
  type Lead,
} from "../../src/services/leadsService";
import { CrmTenantStoreService } from "../../src/core/crm/svc_crm-tenant-store";
import { MatchingWorkspaceService } from "../../src/core/matching/svc_matching-workspace";
import { hasModuleAccess } from "../../src/core/subscription/cfg_modules";
import { TenantMembershipService } from "../../src/core/tenancy/svc_tenant-membership";
import { NewsStoreService } from "../news/svc_news-store";
import type {
  AgentDashboardPayload,
  DashboardActivityItem,
  DashboardAttentionItem,
  DashboardMatchingItem,
  DashboardRecentCerereItem,
  DashboardRecentLeadItem,
  DashboardRecentPropertyItem,
} from "../../src/core/news/typ_news";
import {
  CERERE_STATUS_IDS,
  CERERE_STATUS_META,
  LEAD_STATUS_IDS,
  LEAD_STATUS_META,
  PROPERTY_STATUS_IDS,
  PROPERTY_STATUS_META,
  addNameVariants,
  addStaffCodeVariants,
  buildEntityChartData,
  formatAgeLabel,
  formatEmailDisplayName,
  isActivityAssignedToAgent,
  isLeadAssignedToAgent,
  normalizeCererePipelineStatus,
  normalizeLeadPipelineStatus,
  normalizePropertyPipelineStatus,
  normalizeText,
  parseActivityDateTimeMs,
  parseTimestampMs,
  resolveDisplayTransaction,
  resolveLeadDisplayName,
  resolvePropertyAddress,
  resolvePropertyPrice,
  resolvePropertyTitle,
  toIsoString,
  type AgentIdentity,
} from "./utl_agent-dashboard-helpers";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * ONE_DAY_MS;
const FOURTEEN_DAYS_MS = 14 * ONE_DAY_MS;

export class AgentDashboardService {
  public static async buildDashboardPayload(params: {
    tenantId: string;
    userId: string;
    authUid?: string;
    membershipId?: string;
    userEmail: string;
    authEmail?: string;
    userName?: string;
    authName?: string;
    effectiveModules: readonly string[];
  }): Promise<AgentDashboardPayload> {
    const {
      tenantId,
      userId,
      authUid,
      membershipId,
      userEmail,
      authEmail,
      userName,
      authName,
      effectiveModules,
    } = params;

    const canRent = hasModuleAccess(effectiveModules, "mod_rentals");
    const canSale = hasModuleAccess(effectiveModules, "mod_sales");
    const canMatching = hasModuleAccess(effectiveModules, "mod_matching") && (canRent || canSale);
    const canCalendar = hasModuleAccess(effectiveModules, "mod_calendar");

    // 1. Fetch bounded tenant CRM data + memberships + news in parallel
    const [
      rawLeads,
      rawStaff,
      rawMembers,
      rawActivities,
      rawViewings,
      platformNews,
      agencyNews,
      rentMatchingPayload,
      saleMatchingPayload,
    ] = await Promise.all([
      CrmTenantStoreService.list(tenantId, "leads", {
        excludeDeleted: true,
        limit: 1000,
      }).catch((err) => {
        console.warn("[AgentDashboardService] Failed to list leads:", err?.message || err);
        return [];
      }),
      CrmTenantStoreService.list(tenantId, "staff", { limit: 200 }).catch((err) => {
        console.warn("[AgentDashboardService] Failed to list staff:", err?.message || err);
        return [];
      }),
      TenantMembershipService.listTenantMembersAsync(tenantId).catch(() => []),
      canCalendar
        ? CrmTenantStoreService.list(tenantId, "activities", { limit: 300 }).catch(() => [])
        : Promise.resolve([]),
      canCalendar
        ? CrmTenantStoreService.list(tenantId, "viewings", { limit: 200 }).catch(() => [])
        : Promise.resolve([]),
      NewsStoreService.listPublishedPlatformNews(3).catch(() => []),
      NewsStoreService.listAgencyNews(tenantId, userId, 20).catch(() => []),
      canMatching && canRent
        ? MatchingWorkspaceService.getWorkspacePayloadAsync(tenantId, "rent").catch(() => null)
        : Promise.resolve(null),
      canMatching && canSale
        ? MatchingWorkspaceService.getWorkspacePayloadAsync(tenantId, "sale").catch(() => null)
        : Promise.resolve(null),
    ]);

    // 2. Build authenticated agent identity set (UIDs + emails + membership + linked staff IDs/codes/names)
    const uids = new Set<string>();
    const emailsLower = new Set<string>();
    const normalizedNames = new Set<string>();
    const staffIds = new Set<string>();
    const staffCodes = new Set<string>();

    if (userId) uids.add(userId.trim());
    if (authUid) uids.add(authUid.trim());
    if (membershipId) staffIds.add(membershipId.trim());

    for (const rawEmail of [userEmail, authEmail]) {
      const e = normalizeText(rawEmail);
      if (e) {
        emailsLower.add(e);
        addNameVariants(normalizedNames, formatEmailDisplayName(e));
      }
    }

    addNameVariants(normalizedNames, userName);
    addNameVariants(normalizedNames, authName);

    let resolvedDisplayName = (userName || authName || userEmail || authEmail || "Agent").trim();

    // Link authenticated user's tenant membership record
    for (const m of rawMembers) {
      const mUid = String(m.userId || "").trim();
      const mId = String(m.id || "").trim();
      const mEmail = normalizeText(m.email);
      if (
        (mUid && uids.has(mUid)) ||
        (mId && staffIds.has(mId)) ||
        (mEmail && emailsLower.has(mEmail))
      ) {
        if (mUid) uids.add(mUid);
        if (mId) staffIds.add(mId);
        if (mEmail) {
          emailsLower.add(mEmail);
          addNameVariants(normalizedNames, formatEmailDisplayName(mEmail));
        }
        const fullMemberName =
          [m.firstName, m.lastName].filter(Boolean).join(" ").trim() || String(m.name || "").trim();
        if (fullMemberName) {
          addNameVariants(normalizedNames, fullMemberName);
          resolvedDisplayName = fullMemberName;
        }
        if (m.name) addNameVariants(normalizedNames, m.name);
      }
    }

    // Link agency staff records (pass 1: UID/email/ID, pass 2: normalized name match)
    const absorbStaffRecord = (s: Record<string, any>) => {
      if (s.id) staffIds.add(String(s.id).trim());
      if (s.staffId) {
        staffIds.add(String(s.staffId).trim());
        addStaffCodeVariants(staffCodes, s.staffId);
      }
      if (s.personalId) {
        staffIds.add(String(s.personalId).trim());
        addStaffCodeVariants(staffCodes, s.personalId);
      }
      if (s.code) addStaffCodeVariants(staffCodes, s.code);
      const sUid = String(s.uid || s.userId || "").trim();
      if (sUid) uids.add(sUid);
      const sEmail = normalizeText(s.email);
      if (sEmail) {
        emailsLower.add(sEmail);
        addNameVariants(normalizedNames, formatEmailDisplayName(sEmail));
      }
      const fullName = [s.firstName, s.lastName].filter(Boolean).join(" ").trim() || s.name;
      if (fullName) {
        addNameVariants(normalizedNames, fullName);
        if (!userName || resolvedDisplayName === userEmail) {
          resolvedDisplayName = String(fullName).trim();
        }
      }
      if (s.name) addNameVariants(normalizedNames, s.name);
    };

    for (const s of rawStaff as Array<Record<string, any>>) {
      const sUid = String(s.uid || s.userId || "").trim();
      const sEmail = normalizeText(s.email);
      const sId = String(s.id || "").trim();
      if (
        (sUid && uids.has(sUid)) ||
        (sEmail && emailsLower.has(sEmail)) ||
        (sId && staffIds.has(sId))
      ) {
        absorbStaffRecord(s);
      }
    }
    for (const s of rawStaff as Array<Record<string, any>>) {
      const sFullName = normalizeText(
        [s.firstName, s.lastName].filter(Boolean).join(" ").trim() || s.name
      );
      const sName = normalizeText(s.name);
      if ((sFullName && normalizedNames.has(sFullName)) || (sName && normalizedNames.has(sName))) {
        absorbStaffRecord(s);
      }
    }

    const identity: AgentIdentity = {
      uids,
      emailsLower,
      displayName: resolvedDisplayName,
      normalizedNames,
      staffIds,
      staffCodes,
    };

    // 3. Filter CRM records strictly to authenticated agent + enabled verticals
    const allTenantLeads = (rawLeads as unknown as Lead[]).filter((rec) => {
      if (!rec || String(rec.status || "") === "Sterse" || rec.deletedAt) return false;
      const tx = getRecordTransactionSection(rec);
      if (tx === "Inchiriere" && !canRent) return false;
      if (tx === "Vanzare" && !canSale) return false;
      return true;
    });

    const propertyTitleById = new Map<string, string>();
    for (const rec of allTenantLeads) {
      const title = resolvePropertyTitle(rec as Record<string, any>);
      if (rec.id) propertyTitleById.set(rec.id, title);
      if (rec.propertyId) propertyTitleById.set(rec.propertyId, title);
    }

    const agentRecords = allTenantLeads.filter((rec) =>
      isLeadAssignedToAgent(rec as Record<string, any>, identity)
    );

    const agentClientLeads = agentRecords.filter((rec) => isClientLeadRecord(rec));
    const agentCereri = agentRecords.filter((rec) => isCerereRecord(rec));
    const agentProperties = agentRecords.filter((rec) => isPropertyRecord(rec));

    const agentRecordIdSet = new Set<string>();
    for (const rec of agentRecords) {
      if (rec.id) agentRecordIdSet.add(rec.id);
      if (rec.propertyId) agentRecordIdSet.add(rec.propertyId);
    }

    // 4. Row 1: Charts (Donut distributions per entity with Total / Închirieri / Vânzări)
    const charts = {
      leads: buildEntityChartData(
        agentClientLeads,
        LEAD_STATUS_IDS,
        LEAD_STATUS_META,
        normalizeLeadPipelineStatus
      ),
      cereri: buildEntityChartData(
        agentCereri,
        CERERE_STATUS_IDS,
        CERERE_STATUS_META,
        normalizeCererePipelineStatus
      ),
      properties: buildEntityChartData(
        agentProperties,
        PROPERTY_STATUS_IDS,
        PROPERTY_STATUS_META,
        normalizePropertyPipelineStatus
      ),
    };

    // 5. Row 2.3: Activities (merge activities + non-duplicate viewings for this agent)
    const nowMs = Date.now();
    const seenActivityKeys = new Set<string>();
    const agentScheduledActivities: Array<DashboardActivityItem & { timestampMs: number }> = [];

    const pushActivityRecord = (raw: Record<string, any>, fallbackType: string) => {
      if (!raw || !isActivityAssignedToAgent(raw, identity)) return;
      const status = String(raw.status || "Programată").trim();
      if (status === "Realizată" || status === "Anulată") return;
      const date = String(raw.date || "").trim();
      const hour = String(raw.hour || "").trim();
      const ts = parseActivityDateTimeMs(date, hour);
      if (!ts) return;

      const dedupKey = `${date}__${hour}__${String(raw.propertyId || "")}__${String(raw.clientId || raw.clientName || "")}`;
      if (seenActivityKeys.has(dedupKey)) return;
      seenActivityKeys.add(dedupKey);

      const type = String(raw.type || fallbackType || "Activitate").trim();
      const propId = raw.propertyId ? String(raw.propertyId) : undefined;
      const propTitle = propId ? propertyTitleById.get(propId) : undefined;
      const clientName = raw.clientName ? String(raw.clientName).trim() : undefined;
      const title =
        String(raw.title || "").trim() ||
        [type, clientName || propTitle].filter(Boolean).join(" – ") ||
        type;

      agentScheduledActivities.push({
        id: String(raw.id || dedupKey),
        title,
        type,
        date,
        hour: hour || "09:00",
        status,
        clientId: raw.clientId ? String(raw.clientId) : undefined,
        clientName,
        propertyId: propId,
        propertyTitle: propTitle,
        notes: raw.notes ? String(raw.notes).trim() : undefined,
        timestampMs: ts,
      });
    };

    for (const act of rawActivities as Array<Record<string, any>>) {
      pushActivityRecord(act, "Activitate");
    }
    for (const v of rawViewings as Array<Record<string, any>>) {
      pushActivityRecord(v, "Vizionare");
    }

    const upcomingActivities: DashboardActivityItem[] = agentScheduledActivities
      .filter((a) => a.timestampMs >= nowMs)
      .sort((a, b) => a.timestampMs - b.timestampMs)
      .slice(0, 10)
      .map(({ timestampMs: _ts, ...rest }) => rest);

    const overdueActivities = agentScheduledActivities
      .filter((a) => a.timestampMs < nowMs)
      .sort((a, b) => a.timestampMs - b.timestampMs);

    const upcomingPropertyIds = new Set(
      upcomingActivities.map((a) => a.propertyId).filter(Boolean) as string[]
    );

    // 6. Row 2.2: Ultimele Matching (strictly separated rent vs sale, scoped to agent's records)
    const mapMatchesForScope = (
      payload: Awaited<ReturnType<typeof MatchingWorkspaceService.getWorkspacePayloadAsync>> | null,
      scope: "rent" | "sale"
    ): DashboardMatchingItem[] => {
      if (!payload || !Array.isArray(payload.matches)) return [];
      const relevant = payload.matches.filter((m) => {
        if (m.workflowStatus === "Respinse") return false;
        return (
          agentRecordIdSet.has(m.cerereId) ||
          agentRecordIdSet.has(m.cerere.code) ||
          agentRecordIdSet.has(m.propertyId) ||
          agentRecordIdSet.has(m.property.code)
        );
      });
      relevant.sort((a, b) => {
        const bMs = parseTimestampMs(b.decisionUpdatedAt || payload.evaluatedAt);
        const aMs = parseTimestampMs(a.decisionUpdatedAt || payload.evaluatedAt);
        if (bMs !== aMs) return bMs - aMs;
        return (b.evaluation.overallScore ?? 0) - (a.evaluation.overallScore ?? 0);
      });
      return relevant.slice(0, 8).map((m) => ({
        id: m.matchKey,
        scope,
        cerereId: m.cerereId,
        cerereCode: m.cerere.code,
        cerereClientName: m.cerere.clientName,
        cerereTitle: m.cerere.title,
        propertyId: m.propertyId,
        propertyCode: m.property.code,
        propertyTitle: m.property.title,
        propertyZone: m.property.zone,
        propertyPrice: m.property.price,
        score: m.evaluation.overallScore ?? 0,
        status: m.workflowStatus,
        generatedAt: m.decisionUpdatedAt || payload.evaluatedAt,
      }));
    };

    const matching = {
      rent: mapMatchesForScope(rentMatchingPayload, "rent"),
      sale: mapMatchesForScope(saleMatchingPayload, "sale"),
    };

    // 7. Row 2.1: Atenție necesară (objective, urgency-prioritized from real CRM records)
    const attentionScored: Array<{ rank: number; ageMs: number; item: DashboardAttentionItem }> = [];

    for (const overdue of overdueActivities.slice(0, 5)) {
      const ageMs = Math.max(0, nowMs - overdue.timestampMs);
      attentionScored.push({
        rank: 1,
        ageMs,
        item: {
          id: `att_act_${overdue.id}`,
          severity: "high",
          entityType: overdue.propertyId ? "property" : "activity",
          recordId: overdue.propertyId || overdue.id,
          title: overdue.title,
          subtitle: overdue.clientName || overdue.propertyTitle,
          reason: `Activitate programată depășită (${overdue.date}, ${overdue.hour})`,
          dateIso: new Date(overdue.timestampMs).toISOString(),
          actionLabel: overdue.propertyId ? "Deschide proprietatea" : "Deschide Calendar",
        },
      });
    }

    for (const lead of agentClientLeads) {
      const status = normalizeLeadPipelineStatus(lead.status);
      const createdMs = parseTimestampMs(lead.createdAt);
      const updatedMs = parseTimestampMs(lead.updatedAt || lead.lastMovedAt || lead.createdAt);
      const tx = resolveDisplayTransaction(lead);

      if (status === "Nou") {
        const ageMs = createdMs > 0 ? Math.max(0, nowMs - createdMs) : 0;
        const isOver24h = ageMs >= ONE_DAY_MS;
        attentionScored.push({
          rank: isOver24h ? 1 : 2,
          ageMs,
          item: {
            id: `att_lead_new_${lead.id}`,
            severity: isOver24h ? "high" : "medium",
            entityType: "lead",
            recordId: String(lead.id || ""),
            recordCode: lead.propertyId,
            title: resolveLeadDisplayName(lead as Record<string, any>),
            subtitle: lead.zone || lead.categoria,
            reason: isOver24h
              ? `Lead nou necontactat de ${formatAgeLabel(ageMs)}`
              : "Lead nou care necesită prim contact",
            transactionType: tx,
            dateIso: toIsoString(lead.createdAt),
            actionLabel: "Deschide lead",
          },
        });
      } else if ((status === "InLucru" || status === "Calificat") && updatedMs > 0) {
        const staleMs = nowMs - updatedMs;
        if (staleMs >= SEVEN_DAYS_MS && !upcomingPropertyIds.has(String(lead.id || ""))) {
          attentionScored.push({
            rank: 2,
            ageMs: staleMs,
            item: {
              id: `att_lead_stale_${lead.id}`,
              severity: "medium",
              entityType: "lead",
              recordId: String(lead.id || ""),
              recordCode: lead.propertyId,
              title: resolveLeadDisplayName(lead as Record<string, any>),
              subtitle: `Status: ${LEAD_STATUS_META[status]?.label || status}`,
              reason: `Fără actualizare de ${formatAgeLabel(staleMs)} – clientul poate aștepta un răspuns`,
              transactionType: tx,
              dateIso: toIsoString(lead.updatedAt || lead.createdAt),
              actionLabel: "Deschide lead",
            },
          });
        }
      }
    }

    const zeroMatchCerereIds = new Set<string>();
    const collectZeroMatchCereri = (
      payload: Awaited<ReturnType<typeof MatchingWorkspaceService.getWorkspacePayloadAsync>> | null,
      txLabel: "Închiriere" | "Vânzare"
    ) => {
      if (!payload || !Array.isArray(payload.cereri)) return;
      for (const cer of payload.cereri) {
        if (
          cer.eligibleCount === 0 &&
          (agentRecordIdSet.has(cer.id) || agentRecordIdSet.has(cer.code))
        ) {
          zeroMatchCerereIds.add(cer.id);
          attentionScored.push({
            rank: 2,
            ageMs: SEVEN_DAYS_MS,
            item: {
              id: `att_cerere_nomatch_${cer.id}`,
              severity: "medium",
              entityType: "cerere",
              recordId: cer.id,
              recordCode: cer.code,
              title: cer.clientName || cer.title,
              subtitle: cer.zone || cer.price,
              reason: `Cerere activă fără proprietăți compatibile în Matching (${txLabel})`,
              transactionType: txLabel,
              actionLabel: "Deschide cererea",
            },
          });
        }
      }
    };
    collectZeroMatchCereri(rentMatchingPayload, "Închiriere");
    collectZeroMatchCereri(saleMatchingPayload, "Vânzare");

    for (const cer of agentCereri) {
      if (!cer.id || zeroMatchCerereIds.has(cer.id)) continue;
      const status = normalizeCererePipelineStatus(cer.status);
      if (status !== "Nou" && status !== "InLucru" && status !== "Calificat" && status !== "Vizionare") {
        continue;
      }
      const updatedMs = parseTimestampMs(cer.updatedAt || cer.lastMovedAt || cer.createdAt);
      if (updatedMs > 0 && nowMs - updatedMs >= SEVEN_DAYS_MS) {
        const staleMs = nowMs - updatedMs;
        attentionScored.push({
          rank: 2,
          ageMs: staleMs,
          item: {
            id: `att_cerere_stale_${cer.id}`,
            severity: "medium",
            entityType: "cerere",
            recordId: cer.id,
            recordCode: cer.propertyId,
            title: resolveLeadDisplayName(cer as Record<string, any>),
            subtitle: `Status: ${CERERE_STATUS_META[status]?.label || status}`,
            reason: `Cerere activă fără activitate de ${formatAgeLabel(staleMs)}`,
            transactionType: resolveDisplayTransaction(cer),
            dateIso: toIsoString(cer.updatedAt || cer.createdAt),
            actionLabel: "Deschide cererea",
          },
        });
      }
    }

    for (const prop of agentProperties) {
      if (!prop.id) continue;
      const status = normalizePropertyPipelineStatus(prop.status);
      if (status !== "Disponibile" && status !== "Prospectare" && status !== "Portofoliu") {
        continue;
      }
      if (
        upcomingPropertyIds.has(prop.id) ||
        (prop.propertyId && upcomingPropertyIds.has(prop.propertyId))
      ) {
        continue;
      }
      const updatedMs = parseTimestampMs(prop.updatedAt || prop.lastMovedAt || prop.createdAt);
      if (updatedMs > 0 && nowMs - updatedMs >= FOURTEEN_DAYS_MS) {
        const staleMs = nowMs - updatedMs;
        attentionScored.push({
          rank: 3,
          ageMs: staleMs,
          item: {
            id: `att_prop_stale_${prop.id}`,
            severity: "low",
            entityType: "property",
            recordId: prop.id,
            recordCode: prop.propertyId,
            title: resolvePropertyTitle(prop as Record<string, any>),
            subtitle: resolvePropertyAddress(prop as Record<string, any>),
            reason: `Proprietate fără activitate de ${formatAgeLabel(staleMs)}`,
            transactionType: resolveDisplayTransaction(prop),
            dateIso: toIsoString(prop.updatedAt || prop.createdAt),
            actionLabel: "Deschide proprietatea",
          },
        });
      }
    }

    const attentionItems = attentionScored
      .sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : b.ageMs - a.ageMs))
      .slice(0, 12)
      .map((entry) => entry.item);

    // 8. Row 3: Latest 5 Leads, Cereri, Properties for the agent
    const byCreatedDesc = (a: Lead, b: Lead) =>
      parseTimestampMs(b.createdAt || b.updatedAt) - parseTimestampMs(a.createdAt || a.updatedAt);

    const recentLeads: DashboardRecentLeadItem[] = [...agentClientLeads]
      .sort(byCreatedDesc)
      .slice(0, 5)
      .map((l) => ({
        id: String(l.id || ""),
        code: String(l.propertyId || ""),
        name: resolveLeadDisplayName(l as Record<string, any>),
        type: String(l.categoria || resolveDisplayTransaction(l)),
        transactionType: resolveDisplayTransaction(l),
        status: normalizeLeadPipelineStatus(l.status),
        createdAt: toIsoString(l.createdAt || l.updatedAt),
      }));

    const recentCereri: DashboardRecentCerereItem[] = [...agentCereri]
      .sort(byCreatedDesc)
      .slice(0, 5)
      .map((c) => ({
        id: String(c.id || ""),
        code: String(c.propertyId || ""),
        clientName: resolveLeadDisplayName(c as Record<string, any>),
        requestType: String(
          c.categoria ||
            (c as Record<string, any>).crmData?.cerere?.tipImobil ||
            resolveDisplayTransaction(c)
        ),
        transactionType: resolveDisplayTransaction(c),
        status: normalizeCererePipelineStatus(c.status),
        createdAt: toIsoString(c.createdAt || c.updatedAt),
      }));

    const recentProperties: DashboardRecentPropertyItem[] = [...agentProperties]
      .sort(byCreatedDesc)
      .slice(0, 5)
      .map((p) => ({
        id: String(p.id || ""),
        code: String(p.propertyId || ""),
        title: resolvePropertyTitle(p as Record<string, any>),
        address: resolvePropertyAddress(p as Record<string, any>),
        propertyType: String(p.categoria || "Proprietate"),
        transactionType: resolveDisplayTransaction(p),
        price: resolvePropertyPrice(p as Record<string, any>),
        status: normalizePropertyPipelineStatus(p.status),
        createdAt: toIsoString(p.createdAt || p.updatedAt),
      }));

    return {
      generatedAt: new Date().toISOString(),
      agentName: resolvedDisplayName,
      agentUid: userId,
      enabledVerticals: {
        rent: canRent,
        sale: canSale,
        matching: canMatching,
        calendar: canCalendar,
      },
      platformNews,
      charts,
      attentionItems,
      matching,
      upcomingActivities,
      recentLeads,
      recentCereri,
      recentProperties,
      agencyNews,
    };
  }
}
