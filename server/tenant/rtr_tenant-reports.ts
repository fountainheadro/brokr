import { Router, Request, Response } from "express";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { requireRole } from "../middleware/mw_authorization";
import { ADMIN_OPS_ROLES, normalizeUserRole } from "../../src/core/tenancy/svc_rbac";
import {
  TenantMembershipService,
  sanitizeContractRefs,
  sanitizeSafeMemberUrl,
} from "../../src/core/tenancy/svc_tenant-membership";
import { CrmTenantStoreService } from "../../src/core/crm/svc_crm-tenant-store";
import { PersistentStoreService } from "../../src/core/database/svc_persistent-store";
import { summaryToLeadRecord, type LeadSummary } from "../../src/core/crm/svc_lead-projection";
import { normalizeStaffCode } from "../../src/utils/entityIdFormat";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import { AppError } from "../../src/core/errors/app_error";
import {
  ISO_DATE_ONLY_RE,
  aggregateAgentReportPayload,
} from "../../src/core/agency/utl_agent-reports-aggregator";
import { aggregateCallCenterReportPayload } from "../../src/core/agency/utl_call-center-reports-aggregator";
import { PortalPublishingOrchestrator } from "../../src/core/portals/svc_portal-orchestrator";
import { getTenantSocialMediaSettingsAsync } from "./rtr_tenant-social-media";
import type { AdminTeamMember } from "../../src/core/agency/svc_admin-workspace-team";

export const tenantReportsRouter = Router();

function isExpectedUserScoped403(err: any): boolean {
  const statusCode = Number(err?.statusCode || err?.response?.status || 0);
  return statusCode === 403 && PersistentStoreService.isUsingUserScopedToken();
}

function buildAdminMemberFromRaw(
  m: any,
  staffByUid: Map<string, Record<string, any>>,
  staffByEmail: Map<string, Record<string, any>>
): AdminTeamMember {
  const uid = String(m?.userId || "").trim();
  const email = String(m?.email || "").trim().toLowerCase();
  const linkedStaff =
    (uid ? staffByUid.get(uid) : undefined) ||
    (email ? staffByEmail.get(email) : undefined);

  const staffId =
    normalizeStaffCode(m?.staffId) ||
    normalizeStaffCode(linkedStaff?.staffId) ||
    normalizeStaffCode(linkedStaff?.personalId) ||
    "";

  return {
    id: String(m?.id || m?.userId || m?.email || ""),
    userId: String(m?.userId || m?.id || m?.email || ""),
    staffId,
    name: String(m?.name || "").trim() || String(m?.email || "").trim(),
    firstName: String(m?.firstName || "").trim(),
    lastName: String(m?.lastName || "").trim(),
    email: String(m?.email || "").trim(),
    phone: String(m?.phone || "").trim(),
    photoURL: sanitizeSafeMemberUrl(m?.photoURL || linkedStaff?.photoURL || ""),
    role: normalizeUserRole(m?.role),
    status: (m?.status || "active") as AdminTeamMember["status"],
    startDate: String(m?.startDate || linkedStaff?.startDate || "").trim(),
    endDate: String(m?.endDate || linkedStaff?.endDate || "").trim(),
    contractType: String(m?.contractType ?? linkedStaff?.contractType ?? "").trim(),
    contractFileUrl: sanitizeSafeMemberUrl(m?.contractFileUrl ?? linkedStaff?.contractFileUrl ?? ""),
    contractFileKey: String(m?.contractFileKey ?? linkedStaff?.contractFileKey ?? "").trim(),
    contractFileName: String(m?.contractFileName ?? linkedStaff?.contractFileName ?? "").trim(),
    contractIds: sanitizeContractRefs(
      Array.isArray(m?.contractIds) && m.contractIds.length > 0
        ? m.contractIds
        : linkedStaff?.contractIds
    ),
    commissionType: String(m?.commissionType ?? linkedStaff?.commissionType ?? "").trim(),
    commissionValue: String(m?.commissionValue ?? linkedStaff?.commissionValue ?? "").trim(),
    commissionNotes: String(m?.commissionNotes ?? linkedStaff?.commissionNotes ?? "").trim(),
    isPendingInvite: Boolean(m?.isPendingInvite),
    invitedByEmail: m?.invitedByEmail ? String(m.invitedByEmail) : undefined,
    createdAt: m?.createdAt ? String(m.createdAt) : undefined,
    updatedAt: m?.updatedAt ? String(m.updatedAt) : undefined,
  };
}

async function listTenantRecordsForReport(
  tenantId: string
): Promise<{ records: Array<Record<string, any>>; recordsUnavailable: boolean }> {
  try {
    const summaries = await CrmTenantStoreService.listLeadSummaries(tenantId, {
      excludeDeleted: true,
      limit: 2000,
    });
    if (summaries.length > 0) {
      return {
        records: summaries.map((s) => summaryToLeadRecord(s as LeadSummary & Record<string, any>)),
        recordsUnavailable: false,
      };
    }
  } catch (err: any) {
    if (isExpectedUserScoped403(err)) {
      return { records: [], recordsUnavailable: true };
    }
  }

  try {
    const canonical = await CrmTenantStoreService.list(tenantId, "leads", {
      excludeDeleted: true,
      limit: 2000,
    });
    return { records: canonical, recordsUnavailable: false };
  } catch (err: any) {
    if (isExpectedUserScoped403(err)) {
      return { records: [], recordsUnavailable: true };
    }
    throw err;
  }
}

/**
 * GET /api/tenant/reports/agents?dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD
 * Protected: Returns per-agent totals for Lead-uri, Cereri, and Proprietăți,
 * split strictly by Închirieri vs Vânzări for the selected date / period.
 */
tenantReportsRouter.get(
  "/reports/agents",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const tenantId = req.tenantContext!.tenantId;
      const rawDateFrom = typeof req.query.dateFrom === "string" ? req.query.dateFrom.trim() : "";
      const rawDateTo = typeof req.query.dateTo === "string" ? req.query.dateTo.trim() : "";

      if (rawDateFrom && !ISO_DATE_ONLY_RE.test(rawDateFrom)) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Parametrul dateFrom trebuie să fie în format YYYY-MM-DD."
            )
          );
        return;
      }

      if (rawDateTo && !ISO_DATE_ONLY_RE.test(rawDateTo)) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Parametrul dateTo trebuie să fie în format YYYY-MM-DD."
            )
          );
        return;
      }

      const [rawMembers, staffDocs, recordsResult] = await Promise.all([
        TenantMembershipService.listTenantMembersWithInvitesAsync(tenantId),
        CrmTenantStoreService.list(tenantId, "staff", { limit: 500 }).catch(() => []),
        listTenantRecordsForReport(tenantId),
      ]);

      const staffByUid = new Map<string, Record<string, any>>();
      const staffByEmail = new Map<string, Record<string, any>>();
      for (const row of staffDocs) {
        if (!row || typeof row !== "object") continue;
        const uid = String((row as any).userId || "").trim();
        const email = String((row as any).email || "").trim().toLowerCase();
        if (uid) staffByUid.set(uid, row as Record<string, any>);
        if (email) staffByEmail.set(email, row as Record<string, any>);
      }

      const members = rawMembers.map((m) => buildAdminMemberFromRaw(m, staffByUid, staffByEmail));

      const payload = aggregateAgentReportPayload({
        members,
        staffDocs,
        records: recordsResult.records,
        dateFrom: rawDateFrom,
        dateTo: rawDateTo,
        recordsUnavailable: recordsResult.recordsUnavailable,
      });

      res.json(createSuccessResponse(payload));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      const status =
        typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
      res
        .status(status)
        .json(
          createErrorResponse(
            err?.code || "INTERNAL_ERROR",
            err?.message || "Eroare la calcularea raportului pentru agenți."
          )
        );
    }
  }
);

async function listOptionalTenantCollection(
  tenantId: string,
  collectionName: "contacts" | "activities" | "call_sessions",
  maxDocs: number
): Promise<Array<Record<string, any>>> {
  if (collectionName === "call_sessions") {
    try {
      const items = await PersistentStoreService.remoteListAtPath<Record<string, any>>(
        `tenants/${tenantId}/call_sessions`,
        maxDocs
      );
      return Array.isArray(items) ? items : [];
    } catch {
      return [];
    }
  }
  try {
    return await CrmTenantStoreService.list(tenantId, collectionName, {
      excludeDeleted: true,
      limit: maxDocs,
    });
  } catch {
    return [];
  }
}

/**
 * GET /api/tenant/reports/call-center?dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD
 * Protected: Returns per-operator Call Center Solicitări & Lead-uri distributions and evolutions
 * based strictly on the agency's active publishing portals, active social media platforms, and CRM records.
 */
tenantReportsRouter.get(
  "/reports/call-center",
  requireTenantContext,
  requireRole(ADMIN_OPS_ROLES),
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const tenantId = req.tenantContext!.tenantId;
      const rawDateFrom = typeof req.query.dateFrom === "string" ? req.query.dateFrom.trim() : "";
      const rawDateTo = typeof req.query.dateTo === "string" ? req.query.dateTo.trim() : "";

      if (rawDateFrom && !ISO_DATE_ONLY_RE.test(rawDateFrom)) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Parametrul dateFrom trebuie să fie în format YYYY-MM-DD."
            )
          );
        return;
      }

      if (rawDateTo && !ISO_DATE_ONLY_RE.test(rawDateTo)) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Parametrul dateTo trebuie să fie în format YYYY-MM-DD."
            )
          );
        return;
      }

      const [
        rawMembers,
        staffDocs,
        recordsResult,
        contacts,
        activities,
        callSessions,
        portalSettings,
        socialSettings,
      ] = await Promise.all([
        TenantMembershipService.listTenantMembersWithInvitesAsync(tenantId),
        CrmTenantStoreService.list(tenantId, "staff", { limit: 500 }).catch(() => []),
        listTenantRecordsForReport(tenantId),
        listOptionalTenantCollection(tenantId, "contacts", 2000),
        listOptionalTenantCollection(tenantId, "activities", 2000),
        listOptionalTenantCollection(tenantId, "call_sessions", 1000),
        PortalPublishingOrchestrator.getTenantPortalSettings(tenantId).catch(() => null),
        getTenantSocialMediaSettingsAsync(tenantId).catch(() => null),
      ]);

      const staffByUid = new Map<string, Record<string, any>>();
      const staffByEmail = new Map<string, Record<string, any>>();
      for (const row of staffDocs) {
        if (!row || typeof row !== "object") continue;
        const uid = String((row as any).userId || "").trim();
        const email = String((row as any).email || "").trim().toLowerCase();
        if (uid) staffByUid.set(uid, row as Record<string, any>);
        if (email) staffByEmail.set(email, row as Record<string, any>);
      }

      const members = rawMembers.map((m) => buildAdminMemberFromRaw(m, staffByUid, staffByEmail));
      const enabledPortalIds = Array.isArray(portalSettings?.enabledProviders)
        ? portalSettings.enabledProviders.filter((id) => id && id !== "mock_portal")
        : [];
      const enabledSocialMediaIds = Array.isArray(socialSettings?.enabledPlatforms)
        ? socialSettings.enabledPlatforms
        : [];

      const payload = aggregateCallCenterReportPayload({
        members,
        staffDocs,
        leadRecords: recordsResult.records,
        contacts,
        activities,
        callSessions,
        enabledPortalIds,
        enabledSocialMediaIds,
        dateFrom: rawDateFrom,
        dateTo: rawDateTo,
        recordsUnavailable:
          recordsResult.recordsUnavailable || Boolean(socialSettings?.settingsUnavailable),
      });

      res.json(createSuccessResponse(payload));
    } catch (err: any) {
      if (err instanceof AppError) {
        res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
        return;
      }
      const status =
        typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
      res
        .status(status)
        .json(
          createErrorResponse(
            err?.code || "INTERNAL_ERROR",
            err?.message || "Eroare la calcularea raportului Call Center."
          )
        );
    }
  }
);
