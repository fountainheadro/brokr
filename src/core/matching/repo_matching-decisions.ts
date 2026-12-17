import crypto from "node:crypto";
import { ValidationError } from "../errors/app_error";
import { PersistentStoreService } from "../database/svc_persistent-store";
import { isValidMatchingScope } from "./cfg_matching-catalog";
import {
  MATCHING_WORKFLOW_STATUSES,
  type MatchingDecisionRecord,
  type MatchingScope,
  type MatchingWorkflowStatus,
} from "./typ_matching";

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function assertSafeSegment(value: string, label: string): string {
  const clean = String(value || "").trim();
  if (!SAFE_ID_REGEX.test(clean)) {
    throw new ValidationError(`${label} invalid.`, { [label]: clean });
  }
  return clean;
}

export function isValidMatchingWorkflowStatus(val: unknown): val is MatchingWorkflowStatus {
  return (
    typeof val === "string" &&
    (MATCHING_WORKFLOW_STATUSES as readonly string[]).includes(val)
  );
}

/**
 * Produces a deterministic, Firestore-safe document ID for a (scope, cerereId, propertyId) pair.
 */
export function buildMatchingDecisionId(
  scope: MatchingScope,
  cerereId: string,
  propertyId: string
): string {
  const safeCerere = assertSafeSegment(cerereId, "cerereId");
  const safeProperty = assertSafeSegment(propertyId, "propertyId");
  const direct = `${scope}_${safeCerere}_${safeProperty}`;
  if (direct.length <= 120 && SAFE_ID_REGEX.test(direct)) {
    return direct;
  }
  const hash = crypto
    .createHash("sha256")
    .update(`${scope}::${safeCerere}::${safeProperty}`)
    .digest("hex")
    .slice(0, 40);
  return `${scope}_md_${hash}`;
}

/**
 * Tenant-isolated repository persisting Matching workflow decisions
 * (Noi / Propuse / Vizionare / Respinse) in Firestore at:
 * `/tenants/{tenantId}/matching_decisions/{decisionId}`.
 */
export class MatchingDecisionsRepository {
  private static storeKey(tenantId: string): string {
    return `tenants__${tenantId}__matching_decisions`;
  }

  private static firestoreCollectionPath(tenantId: string): string {
    const safeTenant = assertSafeSegment(tenantId, "tenantId");
    return `tenants/${safeTenant}/matching_decisions`;
  }

  private static firestoreDocPath(tenantId: string, decisionId: string): string {
    const safeTenant = assertSafeSegment(tenantId, "tenantId");
    const safeDoc = assertSafeSegment(decisionId, "decisionId");
    return `tenants/${safeTenant}/matching_decisions/${safeDoc}`;
  }

  public static async listByScopeAsync(
    tenantId: string,
    scope: MatchingScope
  ): Promise<MatchingDecisionRecord[]> {
    const safeTenant = assertSafeSegment(tenantId, "tenantId");
    if (!isValidMatchingScope(scope)) {
      throw new ValidationError(`Scope invalid: ${String(scope)}`);
    }

    let rawItems: MatchingDecisionRecord[] = [];
    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      const isUserScoped = PersistentStoreService.isUsingUserScopedToken();
      try {
        rawItems = await PersistentStoreService.remoteListAtPath<MatchingDecisionRecord>(
          this.firestoreCollectionPath(safeTenant),
          300,
          10,
          { silentOnStatuses: isUserScoped ? [403, 404] : [404] }
        );
      } catch (err: any) {
        const statusCode = Number(err?.statusCode || err?.response?.status || 0);
        if (isUserScoped && statusCode === 403) {
          rawItems = [];
        } else {
          throw err;
        }
      }
    } else {
      rawItems = Object.values(
        PersistentStoreService.getAll<MatchingDecisionRecord>(this.storeKey(safeTenant))
      );
    }

    return rawItems.filter(
      (doc) =>
        doc &&
        doc.tenantId === safeTenant &&
        doc.scope === scope &&
        isValidMatchingWorkflowStatus(doc.status)
    );
  }

  public static async upsertDecisionAsync(params: {
    tenantId: string;
    scope: MatchingScope;
    cerereId: string;
    propertyId: string;
    status: MatchingWorkflowStatus;
    note?: string;
    actorUid: string;
    actorEmail?: string;
  }): Promise<MatchingDecisionRecord> {
    const safeTenant = assertSafeSegment(params.tenantId, "tenantId");
    if (!isValidMatchingScope(params.scope)) {
      throw new ValidationError(`Scope invalid: ${String(params.scope)}`);
    }
    if (!isValidMatchingWorkflowStatus(params.status)) {
      throw new ValidationError(`Status Matching invalid: ${String(params.status)}`);
    }

    const safeCerereId = assertSafeSegment(params.cerereId, "cerereId");
    const safePropertyId = assertSafeSegment(params.propertyId, "propertyId");
    const decisionId = buildMatchingDecisionId(params.scope, safeCerereId, safePropertyId);
    const now = new Date().toISOString();

    let existing: MatchingDecisionRecord | null = null;
    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      existing = await PersistentStoreService.remoteGetAtPath<MatchingDecisionRecord>(
        this.firestoreDocPath(safeTenant, decisionId)
      );
    } else {
      existing = PersistentStoreService.get<MatchingDecisionRecord>(
        this.storeKey(safeTenant),
        decisionId
      );
    }

    const cleanNote =
      typeof params.note === "string" ? params.note.trim().slice(0, 500) : existing?.note || "";

    const record: MatchingDecisionRecord = {
      id: decisionId,
      tenantId: safeTenant,
      scope: params.scope,
      cerereId: safeCerereId,
      propertyId: safePropertyId,
      status: params.status,
      ...(cleanNote ? { note: cleanNote } : {}),
      updatedByUid: String(params.actorUid || "").trim().slice(0, 128),
      updatedByEmail: String(params.actorEmail || "").trim().slice(0, 200),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      await PersistentStoreService.remoteSetAtPath(
        this.firestoreDocPath(safeTenant, decisionId),
        record
      );
    } else {
      PersistentStoreService.set(this.storeKey(safeTenant), decisionId, record);
    }

    return record;
  }
}
