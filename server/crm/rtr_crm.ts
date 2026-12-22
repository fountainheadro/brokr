import { Router, Request, Response } from "express";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import {
  checkTenantModuleAccessAsync,
  requireModule,
  sendModuleDisabledResponse,
} from "../middleware/mw_entitlement";
import type { ModuleId } from "../../src/core/subscription/typ_subscription";
import {
  CrmEntityType,
  CrmTenantStoreService,
} from "../../src/core/crm/svc_crm-tenant-store";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import { backfillTenantLeadSummaries } from "../migration/job_backfill-summaries";
import { reconcileTenantLeadSummaries } from "../migration/job_reconcile-summaries";
import {
  invalidateEntityPublicShareCaches,
  schedulePublicShareImagePrewarm,
  schedulePublicSharePrewarmFromRecord,
} from "../cache/svc_share-cache-invalidator";
import { canDeleteCrmRecordsRole, isFullAgencyAdminRole } from "../../src/core/tenancy/svc_rbac";
import { PlatformAdminService } from "../../src/core/platform/svc_platform-admin";
import { TenantMembershipService } from "../../src/core/tenancy/svc_tenant-membership";
import { matchesLeadSearchQuery } from "../../src/core/crm/svc_lead-projection";
import { matchesCollectionRecordSearch } from "../../src/utils/crmSearchMatcher";
import {
  buildContactModifiedNotificationContent,
  buildLeadAssignmentNotificationSpec,
  buildMatchingNotificationContent,
  resolveRecordNotificationCategory,
} from "../../src/core/notifications/cfg_notifications";
import { MatchingWorkspaceService } from "../../src/core/matching/svc_matching-workspace";
import { computeTenantWorkspaceCounts, invalidateTenantCountsCache } from "./svc_crm-counts";

export const crmRouter = Router();

interface ExtractedAgentRef {
  uid: string;
  staffId: string;
  email: string;
  name: string;
}

function normalizeAgentToken(val: unknown): string {
  return String(val || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function extractAgentRef(record: Record<string, any> | null | undefined): ExtractedAgentRef {
  if (!record || typeof record !== "object") {
    return { uid: "", staffId: "", email: "", name: "" };
  }
  const cf = (record.criteriiFormular || record.extractedData?.crmData?.criteriiFormular || {}) as Record<string, any>;
  const uid = String(record.agentUid || cf.agentUid || "").trim();
  const staffId = String(record.agentId || cf.agentId || "").trim();
  const email = String(record.agentEmail || cf.agentEmail || "").trim().toLowerCase();
  const rawName = String(record.agent || cf.agentName || "").trim();
  const name =
    rawName && !["nespecificat", "neasignat", "fără agent", "fara agent", "-"].includes(normalizeAgentToken(rawName))
      ? rawName
      : "";
  return { uid, staffId, email, name };
}

function hasAnyAgentRef(ref: ExtractedAgentRef): boolean {
  return Boolean(ref.uid || ref.staffId || ref.email || ref.name);
}

function buildAgentRefSignature(ref: ExtractedAgentRef): string {
  return [
    ref.uid.trim(),
    normalizeAgentToken(ref.staffId),
    ref.email.trim().toLowerCase(),
    normalizeAgentToken(ref.name),
  ].join("|");
}

function patchTouchesAgentFields(patch: Record<string, any> | null | undefined): boolean {
  if (!patch || typeof patch !== "object") return false;
  if (
    "agent" in patch ||
    "agentId" in patch ||
    "agentUid" in patch ||
    "agentEmail" in patch
  ) {
    return true;
  }
  const cf = patch.criteriiFormular;
  if (cf && typeof cf === "object" && ("agentId" in cf || "agentName" in cf || "agentEmail" in cf || "agentUid" in cf)) {
    return true;
  }
  return Object.keys(patch).some(
    (k) =>
      k.startsWith("criteriiFormular.agent") ||
      k.endsWith(".agent") ||
      k.endsWith(".agentId") ||
      k.endsWith(".agentName") ||
      k.endsWith(".agentEmail")
  );
}

async function resolveAssignedAgentUid(
  tenantId: string,
  ref: ExtractedAgentRef,
  actor?: { userId?: string; userEmail?: string }
): Promise<string | null> {
  if (!hasAnyAgentRef(ref)) return null;
  if (ref.uid) return ref.uid;

  const targetStaffIdNorm = normalizeAgentToken(ref.staffId);
  const targetEmail = ref.email.toLowerCase();
  const targetNameNorm = normalizeAgentToken(ref.name);

  if (actor?.userId && actor?.userEmail && targetEmail && actor.userEmail.toLowerCase() === targetEmail) {
    return actor.userId;
  }

  const [staffList, members] = await Promise.all([
    CrmTenantStoreService.list(tenantId, "staff").catch(() => []),
    TenantMembershipService.listTenantMembersAsync(tenantId).catch(() => []),
  ]);

  let matchedEmail = targetEmail;
  let matchedNameNorm = targetNameNorm;

  for (const s of staffList) {
    const sRec = s as Record<string, any>;
    const sId = normalizeAgentToken(sRec.id);
    const sCode = normalizeAgentToken(sRec.staffId || sRec.personalId);
    const sEmail = String(sRec.email || "").trim().toLowerCase();
    const sName = normalizeAgentToken(sRec.name);
    const sUid = typeof sRec.userId === "string" ? sRec.userId.trim() : "";

    const isMatch =
      (targetStaffIdNorm && (sId === targetStaffIdNorm || sCode === targetStaffIdNorm)) ||
      (targetEmail && sEmail === targetEmail) ||
      (targetNameNorm && sName === targetNameNorm);

    if (isMatch) {
      if (sUid) return sUid;
      if (sEmail && !matchedEmail) matchedEmail = sEmail;
      if (sName && !matchedNameNorm) matchedNameNorm = sName;
    }
  }

  for (const m of members) {
    if (m.status !== "active" || !m.userId) continue;
    const mEmail = String(m.email || "").trim().toLowerCase();
    const mName = normalizeAgentToken(m.displayName || "");
    if (
      (matchedEmail && mEmail === matchedEmail) ||
      (matchedNameNorm && mName && mName === matchedNameNorm)
    ) {
      return m.userId;
    }
  }

  if (actor?.userId) {
    const actorEmail = String(actor.userEmail || "").trim().toLowerCase();
    if (
      (matchedEmail && actorEmail && matchedEmail === actorEmail) ||
      (targetNameNorm && actorEmail && normalizeAgentToken(actorEmail.split("@")[0]) === targetNameNorm)
    ) {
      return actor.userId;
    }
  }

  return null;
}

const emittedMatchingNotificationKeys = new Set<string>();

async function emitLeadAssignmentNotification(
  tenantId: string,
  record: Record<string, any>,
  targetUid: string,
  actorUid: string
): Promise<void> {
  if (!targetUid || !record || record.deletedAt || record.status === "Sterse") return;

  try {
    const spec = buildLeadAssignmentNotificationSpec(record);
    await CrmTenantStoreService.create(
      tenantId,
      "notifications",
      {
        title: spec.title,
        message: spec.message,
        type: spec.category,
        subtype: spec.subtype,
        targetType: spec.targetType,
        entityId: record.id,
        ...(record.propertyId ? { propertyId: record.propertyId } : {}),
        ...(record.transactionType ? { transactionType: record.transactionType } : {}),
        read: false,
        userId: targetUid,
      },
      actorUid
    );
  } catch {
    // Never block lead/cerere/property persistence on notification failure
  }
}

async function emitContactModifiedNotification(
  tenantId: string,
  previousContact: Record<string, any> | null,
  updatedContact: Record<string, any>,
  actorUid: string
): Promise<void> {
  if (!previousContact || !updatedContact || updatedContact.deletedAt) return;
  try {
    const creatorUid = String(
      previousContact.createdByUid || previousContact.createdBy || previousContact.userId || ""
    ).trim();
    if (!creatorUid) return;

    const fullName =
      `${updatedContact.firstName || ""} ${updatedContact.lastName || ""}`.trim() ||
      updatedContact.company ||
      updatedContact.phone ||
      "Contact";
    const contactCode = String(updatedContact.contactId || updatedContact.id || "").trim();
    const content = buildContactModifiedNotificationContent({
      contactName: fullName,
      contactCode,
    });

    await CrmTenantStoreService.create(
      tenantId,
      "notifications",
      {
        title: content.title,
        message: content.message,
        type: content.category,
        subtype: content.subtype,
        targetType: "contact",
        entityId: updatedContact.id,
        contactId: updatedContact.id,
        read: false,
        userId: creatorUid,
      },
      actorUid
    );
  } catch {
    // Never block contact updates on notification failure
  }
}

async function emitNewMatchingNotificationsForRecord(
  tenantId: string,
  record: Record<string, any>,
  actorUid: string,
  actorEmail?: string
): Promise<void> {
  if (!record || record.deletedAt || record.status === "Sterse") return;
  const rawKind = String(record.entityKind || "").toLowerCase();
  if (rawKind !== "cerere" && rawKind !== "property" && rawKind !== "proprietate") {
    return;
  }

  try {
    const category = resolveRecordNotificationCategory(record);
    const scope = category === "vanzari" ? "sale" : "rent";
    const payload = await MatchingWorkspaceService.getWorkspacePayloadAsync(tenantId, scope);
    if (!payload?.matches?.length) return;

    const recordId = String(record.id || "").trim();
    const relevantMatches = payload.matches.filter(
      (m) =>
        m.workflowStatus === "Noi" &&
        (m.cerereId === recordId || m.propertyId === recordId)
    );
    if (relevantMatches.length === 0) return;

    for (const match of relevantMatches.slice(0, 15)) {
      const dedupeKey = `match_new__${tenantId}__${scope}__${match.cerereId}__${match.propertyId}`;
      if (emittedMatchingNotificationKeys.has(dedupeKey)) continue;

      const recipientUids = new Set<string>();
      const cerereAgentName = match.cerere?.agentName || "";
      const propAgentName = match.property?.agentName || "";
      for (const agentName of [cerereAgentName, propAgentName]) {
        if (!agentName) continue;
        const uid = await resolveAssignedAgentUid(
          tenantId,
          { uid: "", staffId: "", email: "", name: agentName },
          { userId: actorUid, userEmail: actorEmail }
        );
        if (uid) recipientUids.add(uid);
      }
      if (recipientUids.size === 0 && actorUid) {
        recipientUids.add(actorUid);
      }

      const content = buildMatchingNotificationContent({
        scope,
        score: match.evaluation?.overallScore ?? 0,
        cerereCode: match.cerere?.code || match.cerereId,
        propertyCode: match.property?.code || match.propertyId,
      });

      for (const uid of recipientUids) {
        try {
          await CrmTenantStoreService.create(
            tenantId,
            "notifications",
            {
              title: content.title,
              message: content.message,
              type: content.category,
              subtype: content.subtype,
              targetType: "matching",
              entityId: match.cerereId,
              cerereId: match.cerereId,
              propertyId: match.propertyId,
              matchingScope: scope,
              dedupeKey,
              read: false,
              userId: uid,
            },
            actorUid
          );
        } catch {
          // ignore individual notification write errors
        }
      }

      if (emittedMatchingNotificationKeys.size >= 4000) {
        const first = emittedMatchingNotificationKeys.values().next().value;
        if (first) emittedMatchingNotificationKeys.delete(first);
      }
      emittedMatchingNotificationKeys.add(dedupeKey);
    }
  } catch {
    // Never block CRM writes on matching notification evaluation
  }
}

// All CRM endpoints strictly enforce authenticated, server-verified TenantContext
crmRouter.use(...requireTenantContext);

/**
 * Rejects any attempt by the client to pass a conflicting tenantId / tenant_id
 * in request body or query params. Tenant identity MUST come exclusively from server context.
 */
function assertNoTenantSpoofing(req: Request, res: Response): boolean {
  const ctx = req.tenantContext!;
  const bodyTenant =
    typeof req.body?.tenantId === "string"
      ? req.body.tenantId.trim()
      : typeof req.body?.tenant_id === "string"
      ? req.body.tenant_id.trim()
      : "";
  const queryTenant =
    typeof req.query?.tenantId === "string"
      ? req.query.tenantId.trim()
      : typeof req.query?.tenant_id === "string"
      ? req.query.tenant_id.trim()
      : "";

  if ((bodyTenant && bodyTenant !== ctx.tenantId) || (queryTenant && queryTenant !== ctx.tenantId)) {
    res
      .status(403)
      .json(
        createErrorResponse(
          "FORBIDDEN",
          "Acces interzis: tenantId nu poate fi selectat sau suprascris din client."
        )
      );
    return false;
  }
  return true;
}

function resolveCollectionRequiredModules(col: string): { modules: ModuleId[]; mode: "all" | "any" } | null {
  switch (col) {
    case "activities":
    case "tours":
    case "viewings":
      return { modules: ["mod_calendar"], mode: "all" };
    case "documents":
    case "contract_templates":
    case "generated_contracts":
      return { modules: ["mod_documents"], mode: "all" };
    case "leads":
    case "leads_summary":
      return { modules: ["mod_rentals", "mod_sales"], mode: "any" };
    default:
      return null;
  }
}

function resolveVerticalModuleFromValue(rawTx: unknown): ModuleId | null {
  const norm = String(rawTx || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!norm) return null;
  if (norm.includes("vanz")) return "mod_sales";
  if (norm.includes("inchir") || norm.includes("chir")) return "mod_rentals";
  return null;
}

function resolveLeadRecordVerticalModule(record: Record<string, any> | null | undefined): ModuleId | null {
  if (!record || typeof record !== "object") return null;
  const candidate =
    record.transactionType ||
    record.tipTranzactie ||
    record.extractedData?.crmData?.detaliiGenerale?.tipTranzactie ||
    record.criteriiFormular?.tipTranzactie ||
    record.criteriiFormular?.transactionType;
  return resolveVerticalModuleFromValue(candidate);
}

async function enforceCollectionModuleAccess(
  tenantId: string,
  col: string,
  res: Response
): Promise<{ allowed: boolean; effectiveModules: ModuleId[] }> {
  const requirement = resolveCollectionRequiredModules(col);
  if (!requirement) {
    return { allowed: true, effectiveModules: [] };
  }
  const check = await checkTenantModuleAccessAsync(tenantId, requirement.modules, requirement.mode);
  if (!check.allowed) {
    sendModuleDisabledResponse(
      res,
      check.missingModuleId || requirement.modules[0],
      check.missingModuleName
    );
    return { allowed: false, effectiveModules: check.effectiveModules };
  }
  return { allowed: true, effectiveModules: check.effectiveModules };
}

function filterLeadItemsByAllowedVerticals<T extends Record<string, any>>(
  items: T[],
  effectiveModules: ModuleId[]
): T[] {
  const hasRentals = effectiveModules.includes("mod_rentals");
  const hasSales = effectiveModules.includes("mod_sales");
  if (hasRentals && hasSales) return items;
  return items.filter((item) => {
    const verticalMod = resolveLeadRecordVerticalModule(item) || "mod_rentals";
    return verticalMod === "mod_sales" ? hasSales : hasRentals;
  });
}

/**
 * POST /api/crm/counters/next-id
 * Generates sequential entity IDs isolated per verified tenant.
 */
crmRouter.post("/counters/next-id", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  try {
    const ctx = req.tenantContext!;
    const entityType = String(req.body?.type || "lead") as CrmEntityType;
    const nextId = await CrmTenantStoreService.getNextEntityId(ctx.tenantId, entityType);
    res.json(createSuccessResponse({ nextId, tenantId: ctx.tenantId }));
  } catch (err: any) {
    const status = err?.statusCode || 400;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * POST /api/crm/fcm-tokens
 * Registers an FCM push token scoped to (verified tenantId, authenticated userId).
 */
crmRouter.post("/fcm-tokens", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  try {
    const ctx = req.tenantContext!;
    const token = String(req.body?.token || "").trim();
    if (!token) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Lipsește token-ul FCM."));
      return;
    }

    const saved = await CrmTenantStoreService.upsertFcmToken({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      email: ctx.userEmail,
      token,
      devicePlatform: req.body?.devicePlatform,
      userAgent: req.body?.userAgent,
    });
    res.status(201).json(createSuccessResponse(saved));
  } catch (err: any) {
    const status = err?.statusCode || 500;
    res.status(status).json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || String(err)));
  }
});

/**
 * DELETE /api/crm/fcm-tokens/:token
 */
crmRouter.delete("/fcm-tokens/:token", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  try {
    const ctx = req.tenantContext!;
    const deleted = await CrmTenantStoreService.deleteFcmToken(
      ctx.tenantId,
      ctx.userId,
      req.params.token
    );
    res.json(createSuccessResponse({ deleted }));
  } catch (err: any) {
    const status = err?.statusCode || 403;
    res.status(status).json(createErrorResponse(err?.code || "FORBIDDEN", err?.message || String(err)));
  }
});

/**
 * DELETE /api/crm/leads
 * Clears all leads strictly within the authenticated agency tenant (admin roles only).
 */
crmRouter.delete("/leads", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  try {
    const ctx = req.tenantContext!;
    if (!isFullAgencyAdminRole(ctx.role)) {
      res
        .status(403)
        .json(
          createErrorResponse(
            "FORBIDDEN",
            "Doar administratorii agenției pot șterge în bloc înregistrările propriei agenții."
          )
        );
      return;
    }
    await CrmTenantStoreService.clearTenantCollection(ctx.tenantId, "leads");
    invalidateEntityPublicShareCaches(null, ctx.tenantId);
    invalidateTenantCountsCache(ctx.tenantId);
    res.json(createSuccessResponse({ cleared: true, tenantId: ctx.tenantId }));
  } catch (err: any) {
    const status = err?.statusCode || 500;
    res.status(status).json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || String(err)));
  }
});

/**
 * GET /api/crm/counts
 * Cached server-side aggregation of true total counts per section and per status/category tab
 * across ALL pages (so paginated 9-item UI slices always display exact total counts in tabs & headers).
 */
crmRouter.get("/counts", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  try {
    const ctx = req.tenantContext!;
    const modCheck = await checkTenantModuleAccessAsync(
      ctx.tenantId,
      ["mod_rentals", "mod_sales", "mod_contacts", "mod_documents"],
      "any"
    );
    const force = req.query.force === "1" || req.query.force === "true";
    const rawAgents =
      typeof req.query.agents === "string" && req.query.agents.trim()
        ? req.query.agents
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 50)
        : [];
    const counts = await computeTenantWorkspaceCounts(ctx.tenantId, modCheck.effectiveModules, {
      force,
      agentTokens: rawAgents,
    });
    res.json(createSuccessResponse(counts));
  } catch (err: any) {
    const status = err?.statusCode || 500;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || String(err)));
  }
});

/**
 * Phase 2 Read-Only Slim Summary Endpoints:
 * `leads_summary` is strictly server-projected via atomic `:commit` dual-write.
 * Any client write attempt returns HTTP 403 FORBIDDEN.
 */
crmRouter.get("/leads_summary", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  try {
    const ctx = req.tenantContext!;
    const modCheck = await enforceCollectionModuleAccess(ctx.tenantId, "leads_summary", res);
    if (!modCheck.allowed) return;

    const propertyId =
      typeof req.query.propertyId === "string" && req.query.propertyId.trim()
        ? req.query.propertyId.trim()
        : undefined;
    const statusFilter =
      typeof req.query.status === "string" && req.query.status.trim()
        ? req.query.status.trim()
        : undefined;
    const rawEntityKind =
      typeof req.query.entityKind === "string" ? req.query.entityKind.trim() : "";
    const entityKind =
      rawEntityKind === "lead" || rawEntityKind === "property" || rawEntityKind === "cerere"
        ? rawEntityKind
        : undefined;
    const rawTransactionType =
      typeof req.query.transactionType === "string" ? req.query.transactionType.trim() : "";
    const transactionType =
      rawTransactionType === "Închiriere" || rawTransactionType === "Vânzare"
        ? rawTransactionType
        : undefined;

    if (transactionType) {
      const requestedVertical = resolveVerticalModuleFromValue(transactionType);
      if (requestedVertical && !modCheck.effectiveModules.includes(requestedVertical)) {
        sendModuleDisabledResponse(res, requestedVertical);
        return;
      }
    }

    const excludeDeleted = req.query.excludeDeleted === "true";
    const rawLimit = typeof req.query.limit === "string" ? parseInt(req.query.limit, 10) : NaN;
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(2000, rawLimit) : undefined;
    const cursor =
      typeof req.query.cursor === "string" && req.query.cursor.trim()
        ? req.query.cursor.trim()
        : undefined;
    const paginated = req.query.paginated === "true" || Boolean(cursor);

    if (paginated) {
      const pageSize = Math.min(200, Math.max(1, limit ?? 50));
      const allRaw = await CrmTenantStoreService.listLeadSummaries(ctx.tenantId, {
        propertyId,
        status: statusFilter,
        entityKind,
        transactionType,
        excludeDeleted,
        limit: 2000,
      });
      const all = filterLeadItemsByAllowedVerticals(allRaw as any[], modCheck.effectiveModules);
      const startIndex = cursor
        ? Math.max(0, all.findIndex((item) => item.id === cursor) + 1)
        : 0;
      const items = all.slice(startIndex, startIndex + pageSize);
      const hasMore = startIndex + pageSize < all.length;
      const nextCursor = hasMore && items.length > 0 ? items[items.length - 1].id : null;
      res.json(createSuccessResponse({ items, nextCursor, hasMore, totalCount: all.length }));
      return;
    }

    const summariesRaw = await CrmTenantStoreService.listLeadSummaries(ctx.tenantId, {
      propertyId,
      status: statusFilter,
      entityKind,
      transactionType,
      excludeDeleted,
      limit,
    });
    const summaries = filterLeadItemsByAllowedVerticals(summariesRaw as any[], modCheck.effectiveModules);
    res.json(createSuccessResponse(summaries));
  } catch (err: any) {
    const status = err?.statusCode || 500;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || String(err)));
  }
});

crmRouter.get("/leads_summary/:id", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  try {
    const ctx = req.tenantContext!;
    const modCheck = await enforceCollectionModuleAccess(ctx.tenantId, "leads_summary", res);
    if (!modCheck.allowed) return;
    const item = await CrmTenantStoreService.getLeadSummaryById(ctx.tenantId, req.params.id);
    if (!item) {
      res
        .status(404)
        .json(createErrorResponse("NOT_FOUND", "Sumarul solicitat nu există în agenția curentă."));
      return;
    }
    const verticalMod = resolveLeadRecordVerticalModule(item as any);
    if (verticalMod && !modCheck.effectiveModules.includes(verticalMod)) {
      sendModuleDisabledResponse(res, verticalMod);
      return;
    }
    res.json(createSuccessResponse(item));
  } catch (err: any) {
    const status = err?.statusCode || 404;
    res.status(status).json(createErrorResponse(err?.code || "FORBIDDEN", err?.message || String(err)));
  }
});

crmRouter.all("/leads_summary", (_req: Request, res: Response) => {
  res
    .status(403)
    .json(
      createErrorResponse(
        "FORBIDDEN",
        "Proiecția leads_summary este exclusiv read-only și este gestionată atomic de server."
      )
    );
});

crmRouter.all("/leads_summary/:id", (_req: Request, res: Response) => {
  res
    .status(403)
    .json(
      createErrorResponse(
        "FORBIDDEN",
        "Proiecția leads_summary este exclusiv read-only și este gestionată atomic de server."
      )
    );
});

const SUMMARY_SYNC_COOLDOWN_MS = 10 * 60 * 1000;
const inFlightSummarySyncByTenant = new Map<string, Promise<any>>();
const lastSummarySyncByTenant = new Map<string, { syncedAt: number; report: any }>();

/**
 * POST /api/crm/sync-lead-summaries
 * Idempotent, tenant-scoped self-healing backfill of missing/drifted `leads_summary` docs
 * for any authenticated active member of the verified tenant.
 * Deduplicated in-flight and cooled down for 10 minutes per tenant to avoid redundant Firestore reads.
 */
crmRouter.post("/sync-lead-summaries", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  const ctx = req.tenantContext!;
  const tenantId = ctx.tenantId;
  const force = Boolean(req.body?.force);

  try {
    const cached = lastSummarySyncByTenant.get(tenantId);
    if (!force && cached && Date.now() - cached.syncedAt < SUMMARY_SYNC_COOLDOWN_MS) {
      res.json(createSuccessResponse({ ...cached.report, cached: true }));
      return;
    }

    let pending = inFlightSummarySyncByTenant.get(tenantId);
    if (!pending) {
      pending = backfillTenantLeadSummaries(tenantId, { dryRun: false })
        .then((report) => {
          lastSummarySyncByTenant.set(tenantId, { syncedAt: Date.now(), report });
          return report;
        })
        .finally(() => {
          inFlightSummarySyncByTenant.delete(tenantId);
        });
      inFlightSummarySyncByTenant.set(tenantId, pending);
    }

    const report = await pending;
    invalidateTenantCountsCache(tenantId);
    res.json(createSuccessResponse({ ...report, cached: false }));
  } catch (err: any) {
    const status = err?.statusCode || 500;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || String(err)));
  }
});

/**
 * POST /api/crm/admin/backfill-summaries
 * Idempotent Phase 2 summary projection backfill for the authenticated agency (admin roles only).
 */
crmRouter.post("/admin/backfill-summaries", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  const ctx = req.tenantContext!;
  if (!isFullAgencyAdminRole(ctx.role)) {
    res
      .status(403)
      .json(createErrorResponse("FORBIDDEN", "Doar administratorii agenției pot rula backfill-ul."));
    return;
  }
  try {
    const dryRun = Boolean(req.body?.dryRun);
    const report = await backfillTenantLeadSummaries(ctx.tenantId, { dryRun });
    if (!dryRun) {
      lastSummarySyncByTenant.set(ctx.tenantId, { syncedAt: Date.now(), report });
    }
    res.json(createSuccessResponse(report));
  } catch (err: any) {
    const status = err?.statusCode || 500;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || String(err)));
  }
});

/**
 * GET /api/crm/admin/reconcile-summaries
 * Verifies canonical vs leads_summary parity for the authenticated agency (admin roles only).
 */
crmRouter.get("/admin/reconcile-summaries", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  const ctx = req.tenantContext!;
  if (!isFullAgencyAdminRole(ctx.role)) {
    res
      .status(403)
      .json(createErrorResponse("FORBIDDEN", "Doar administratorii agenției pot verifica paritatea."));
    return;
  }
  try {
    const autoRepair = req.query.repair === "true";
    const report = await reconcileTenantLeadSummaries(ctx.tenantId, { autoRepair });
    res.json(createSuccessResponse(report));
  } catch (err: any) {
    const status = err?.statusCode || 500;
    res
      .status(status)
      .json(createErrorResponse(err?.code || "INTERNAL_ERROR", err?.message || String(err)));
  }
});

/**
 * POST /api/crm/public-cache/invalidate
 * Instantly busts server-side public share RAM cache after client-side Firestore edits
 * so /share/:id always reflects newly saved title/description/gallery changes immediately.
 */
crmRouter.post("/public-cache/invalidate", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  const ctx = req.tenantContext!;
  const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const ids = rawIds
    .filter((item: unknown): item is string => typeof item === "string" && item.trim().length > 0)
    .slice(0, 20);
  const result =
    ids.length > 0
      ? invalidateEntityPublicShareCaches(ids, ctx.tenantId)
      : { propertyCacheRemoved: 0, ogCacheRemoved: 0, imageCacheRemoved: 0 };

  const warmImages = Array.isArray(req.body?.warmImages) ? req.body.warmImages : [];
  const shareCode =
    typeof req.body?.shareCode === "string" && req.body.shareCode.trim()
      ? req.body.shareCode.trim()
      : ids[0] || "";
  const prewarmed =
    warmImages.length > 0 && shareCode
      ? schedulePublicShareImagePrewarm(shareCode, warmImages)
      : 0;

  res.json(
    createSuccessResponse({
      invalidated: result.propertyCacheRemoved,
      ogCacheRemoved: result.ogCacheRemoved,
      imageCacheRemoved: result.imageCacheRemoved,
      prewarmed,
    })
  );
});

/**
 * POST /api/crm/public-cache/prewarm
 * Non-blocking endpoint invoked on share-link copy or property save to pre-generate
 * the hero (w=1280) + 4 mosaic (w=640) WebP variants before the first external visitor opens /share/:id.
 */
crmRouter.post("/public-cache/prewarm", requireModule("mod_public_share"), async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  const shareCode =
    typeof req.body?.shareCode === "string" && req.body.shareCode.trim()
      ? req.body.shareCode.trim()
      : "";
  const images = Array.isArray(req.body?.images) ? req.body.images : [];
  const prewarmed =
    shareCode && images.length > 0
      ? schedulePublicShareImagePrewarm(shareCode, images)
      : 0;
  res.json(createSuccessResponse({ prewarmed }));
});

/**
 * GET /api/crm/:collection
 * Lists all documents in a collection strictly for req.tenantContext.tenantId.
 */
crmRouter.get("/:collection", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  try {
    const ctx = req.tenantContext!;
    const col = CrmTenantStoreService.assertValidCollection(req.params.collection);
    const modCheck = await enforceCollectionModuleAccess(ctx.tenantId, col, res);
    if (!modCheck.allowed) return;

    const propertyId =
      typeof req.query.propertyId === "string" && req.query.propertyId.trim()
        ? req.query.propertyId.trim()
        : undefined;
    const statusFilter =
      typeof req.query.status === "string" && req.query.status.trim()
        ? req.query.status.trim()
        : undefined;
    const rawEntityKind =
      typeof req.query.entityKind === "string" ? req.query.entityKind.trim() : "";
    const entityKind =
      rawEntityKind === "lead" || rawEntityKind === "property" || rawEntityKind === "cerere"
        ? rawEntityKind
        : undefined;
    const rawTransactionType =
      typeof req.query.transactionType === "string" ? req.query.transactionType.trim() : "";
    const transactionType =
      rawTransactionType === "Închiriere" || rawTransactionType === "Vânzare"
        ? rawTransactionType
        : undefined;

    if (col === "leads" && transactionType) {
      const requestedVertical = resolveVerticalModuleFromValue(transactionType);
      if (requestedVertical && !modCheck.effectiveModules.includes(requestedVertical)) {
        sendModuleDisabledResponse(res, requestedVertical);
        return;
      }
    }

    const excludeDeleted = req.query.excludeDeleted === "true";
    const rawLimit = typeof req.query.limit === "string" ? parseInt(req.query.limit, 10) : NaN;
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(2000, rawLimit) : undefined;
    const scopeUser =
      col === "notifications" &&
      (req.query.onlyMine === "true" ||
        (!PlatformAdminService.isPlatformAdmin(ctx.userId, ctx.userEmail) &&
          !isFullAgencyAdminRole(ctx.role)))
        ? ctx.userId
        : undefined;

    const rawSearch =
      typeof req.query.search === "string" && req.query.search.trim().length >= 2
        ? req.query.search.trim()
        : undefined;

    const rawItems = await CrmTenantStoreService.list(ctx.tenantId, col, {
      propertyId,
      userId: scopeUser,
      status: statusFilter,
      entityKind,
      transactionType,
      excludeDeleted,
      limit: rawSearch ? 500 : limit,
    });
    const items =
      col === "leads"
        ? filterLeadItemsByAllowedVerticals(rawItems as any[], modCheck.effectiveModules)
        : rawItems;
    const finalItems = rawSearch
      ? items
          .filter((item) =>
            matchesCollectionRecordSearch(col, item as Record<string, any>, rawSearch)
          )
          .slice(0, limit ?? 15)
      : items;
    res.json(createSuccessResponse(finalItems));
  } catch (err: any) {
    const status = err?.statusCode || 400;
    res.status(status).json(createErrorResponse(err?.code || "VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * GET /api/crm/:collection/:id
 * Fetches a single document strictly owned by req.tenantContext.tenantId.
 */
crmRouter.get("/:collection/:id", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  try {
    const ctx = req.tenantContext!;
    const col = CrmTenantStoreService.assertValidCollection(req.params.collection);
    const modCheck = await enforceCollectionModuleAccess(ctx.tenantId, col, res);
    if (!modCheck.allowed) return;
    const item = await CrmTenantStoreService.getById(ctx.tenantId, col, req.params.id);
    if (!item) {
      res.status(404).json(createErrorResponse("NOT_FOUND", "Înregistrarea solicitată nu există în agenția curentă."));
      return;
    }
    if (col === "leads") {
      const verticalMod = resolveLeadRecordVerticalModule(item as any);
      if (verticalMod && !modCheck.effectiveModules.includes(verticalMod)) {
        sendModuleDisabledResponse(res, verticalMod);
        return;
      }
    }
    res.json(createSuccessResponse(item));
  } catch (err: any) {
    const status = err?.statusCode || 404;
    res.status(status).json(createErrorResponse(err?.code || "FORBIDDEN", err?.message || String(err)));
  }
});

/**
 * POST /api/crm/:collection
 * Creates a document strictly inside /tenants/{verifiedTenantId}/{collection}.
 */
crmRouter.post("/:collection", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  try {
    const ctx = req.tenantContext!;
    const col = CrmTenantStoreService.assertValidCollection(req.params.collection);
    const modCheck = await enforceCollectionModuleAccess(ctx.tenantId, col, res);
    if (!modCheck.allowed) return;

    const payload = { ...(req.body || {}) };
    if (col === "leads") {
      const verticalMod = resolveLeadRecordVerticalModule(payload) || "mod_rentals";
      if (!modCheck.effectiveModules.includes(verticalMod)) {
        sendModuleDisabledResponse(res, verticalMod);
        return;
      }
    }
    if (col === "notifications" && !payload.userId) {
      payload.userId = ctx.userId;
    }
    const created = await CrmTenantStoreService.create(ctx.tenantId, col, payload, ctx.userId);
    if (
      col === "leads" ||
      col === "contacts" ||
      col === "generated_contracts" ||
      col === "contract_templates"
    ) {
      invalidateTenantCountsCache(ctx.tenantId);
    }
    if (col === "leads") {
      invalidateEntityPublicShareCaches(
        [
          created?.id,
          (created as any)?.propertyId,
          (created as any)?.sourcePropertyId,
          (created as any)?.sharedLeadId,
          payload?.propertyId,
          payload?.sourcePropertyId,
          payload?.sharedLeadId,
        ].filter(Boolean),
        ctx.tenantId
      );
      schedulePublicSharePrewarmFromRecord(created as any, created?.id);

      const assignedRef = extractAgentRef(created as any);
      if (hasAnyAgentRef(assignedRef)) {
        const assignedUid = await resolveAssignedAgentUid(ctx.tenantId, assignedRef, {
          userId: ctx.userId,
          userEmail: ctx.userEmail,
        });
        if (assignedUid) {
          void emitLeadAssignmentNotification(ctx.tenantId, created as any, assignedUid, ctx.userId);
        }
      }
      void emitNewMatchingNotificationsForRecord(
        ctx.tenantId,
        created as any,
        ctx.userId,
        ctx.userEmail
      );
    }
    res.status(201).json(createSuccessResponse(created));
  } catch (err: any) {
    const status = err?.statusCode || 400;
    res.status(status).json(createErrorResponse(err?.code || "VALIDATION_ERROR", err?.message || String(err)));
  }
});

/**
 * PATCH /api/crm/:collection/:id
 * Updates a document strictly verifying tenant ownership beforehand.
 */
crmRouter.patch("/:collection/:id", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  try {
    const ctx = req.tenantContext!;
    const col = CrmTenantStoreService.assertValidCollection(req.params.collection);
    const modCheck = await enforceCollectionModuleAccess(ctx.tenantId, col, res);
    if (!modCheck.allowed) return;

    const patchBody = req.body || {};
    const shouldCheckAssignment = col === "leads" && patchTouchesAgentFields(patchBody);
    const needsExistingLead =
      col === "leads" &&
      (shouldCheckAssignment ||
        !modCheck.effectiveModules.includes("mod_rentals") ||
        !modCheck.effectiveModules.includes("mod_sales"));
    const previousRecord = needsExistingLead
      ? await CrmTenantStoreService.getById(ctx.tenantId, "leads", req.params.id).catch(() => null)
      : col === "contacts"
        ? await CrmTenantStoreService.getById(ctx.tenantId, "contacts", req.params.id).catch(
            () => null
          )
        : null;

    if (col === "leads") {
      const targetVertical =
        resolveLeadRecordVerticalModule(patchBody) ||
        resolveLeadRecordVerticalModule(previousRecord as any);
      if (targetVertical && !modCheck.effectiveModules.includes(targetVertical)) {
        sendModuleDisabledResponse(res, targetVertical);
        return;
      }
    }

    const updated = await CrmTenantStoreService.update(
      ctx.tenantId,
      col,
      req.params.id,
      patchBody
    );
    if (
      col === "leads" ||
      col === "contacts" ||
      col === "generated_contracts" ||
      col === "contract_templates"
    ) {
      invalidateTenantCountsCache(ctx.tenantId);
    }
    if (col === "leads") {
      invalidateEntityPublicShareCaches(
        [
          req.params.id,
          updated?.id,
          (updated as any)?.propertyId,
          (updated as any)?.sourcePropertyId,
          (updated as any)?.sharedLeadId,
          req.body?.propertyId,
          req.body?.sourcePropertyId,
          req.body?.sharedLeadId,
        ].filter(Boolean),
        ctx.tenantId
      );
      schedulePublicSharePrewarmFromRecord(updated as any, req.params.id);

      if (shouldCheckAssignment) {
        const prevRef = extractAgentRef(previousRecord as any);
        const nextRef = extractAgentRef(updated as any);
        if (
          hasAnyAgentRef(nextRef) &&
          buildAgentRefSignature(prevRef) !== buildAgentRefSignature(nextRef)
        ) {
          const [prevUid, nextUid] = await Promise.all([
            hasAnyAgentRef(prevRef)
              ? resolveAssignedAgentUid(ctx.tenantId, prevRef, {
                  userId: ctx.userId,
                  userEmail: ctx.userEmail,
                })
              : Promise.resolve(null),
            resolveAssignedAgentUid(ctx.tenantId, nextRef, {
              userId: ctx.userId,
              userEmail: ctx.userEmail,
            }),
          ]);
          if (nextUid && nextUid !== prevUid) {
            void emitLeadAssignmentNotification(ctx.tenantId, updated as any, nextUid, ctx.userId);
          }
        }
      }
      void emitNewMatchingNotificationsForRecord(
        ctx.tenantId,
        updated as any,
        ctx.userId,
        ctx.userEmail
      );
    } else if (col === "contacts") {
      void emitContactModifiedNotification(
        ctx.tenantId,
        previousRecord as any,
        updated as any,
        ctx.userId
      );
    }
    res.json(createSuccessResponse(updated));
  } catch (err: any) {
    const status = err?.statusCode || 400;
    res.status(status).json(createErrorResponse(err?.code || "ERROR", err?.message || String(err)));
  }
});

/**
 * DELETE /api/crm/:collection/:id
 * Deletes a document strictly verifying tenant ownership beforehand.
 */
crmRouter.delete("/:collection/:id", async (req: Request, res: Response) => {
  if (!assertNoTenantSpoofing(req, res)) return;
  try {
    const ctx = req.tenantContext!;
    const col = CrmTenantStoreService.assertValidCollection(req.params.collection);
    const modCheck = await enforceCollectionModuleAccess(ctx.tenantId, col, res);
    if (!modCheck.allowed) return;

    if (col === "leads" && !canDeleteCrmRecordsRole(ctx.role)) {
      res
        .status(403)
        .json(
          createErrorResponse(
            "FORBIDDEN",
            "Doar administratorii și managerii pot șterge proprietăți, cereri sau lead-uri."
          )
        );
      return;
    }

    const existingLead =
      col === "leads"
        ? await CrmTenantStoreService.getById(ctx.tenantId, "leads", req.params.id).catch(() => null)
        : null;
    if (col === "leads" && existingLead) {
      const verticalMod = resolveLeadRecordVerticalModule(existingLead as any);
      if (verticalMod && !modCheck.effectiveModules.includes(verticalMod)) {
        sendModuleDisabledResponse(res, verticalMod);
        return;
      }
    }
    await CrmTenantStoreService.delete(ctx.tenantId, col, req.params.id);
    if (
      col === "leads" ||
      col === "contacts" ||
      col === "generated_contracts" ||
      col === "contract_templates"
    ) {
      invalidateTenantCountsCache(ctx.tenantId);
    }
    if (col === "leads") {
      invalidateEntityPublicShareCaches(
        [
          req.params.id,
          existingLead?.id,
          existingLead?.propertyId,
          existingLead?.sourcePropertyId,
          existingLead?.sharedLeadId,
        ].filter(Boolean),
        ctx.tenantId
      );
    }
    res.json(createSuccessResponse({ deleted: true, id: req.params.id }));
  } catch (err: any) {
    const status = err?.statusCode || 400;
    res.status(status).json(createErrorResponse(err?.code || "ERROR", err?.message || String(err)));
  }
});
