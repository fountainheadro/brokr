import { AppError, ForbiddenError, TenantError, NotFoundError } from "../errors/app_error";
import { TenantMembershipRecord, TenantRecord, UserRole, TenantMembershipStatus } from "./typ_tenant-context";
import { InviteTenantMemberInput, UpdateMembershipProfileInput } from "./sch_tenant-membership";
import { TenantResolutionService } from "./svc_tenant-resolution";
import { PersistentStoreService } from "../database/svc_persistent-store";
import { CustomClaimsService } from "../auth/svc_custom-claims";
import {
  ROLE_DISPLAY_LABELS,
  normalizeUserRole,
  isFullAgencyAdminRole,
  canManageAgencyMembersRole,
  canModifyTargetMember,
} from "./svc_rbac";
import { formatStaffCode, normalizeStaffCode } from "../../utils/entityIdFormat";

const COL_MEMBERSHIPS = "tenant_memberships";
const COL_INVITES = "tenant_invites";
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface TenantMemberListEntry extends TenantMembershipRecord {
  isPendingInvite?: boolean;
  invitedByEmail?: string;
}

export function splitFullName(fullName?: string): { firstName: string; lastName: string } {
  const cleaned = String(fullName || "").trim().replace(/\s+/g, " ");
  if (!cleaned) return { firstName: "", lastName: "" };
  const parts = cleaned.split(" ");
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: "" };
  }
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(" "),
  };
}

export function joinFullName(firstName?: string, lastName?: string, fallback?: string): string {
  const combined = [String(firstName || "").trim(), String(lastName || "").trim()]
    .filter(Boolean)
    .join(" ");
  return combined || String(fallback || "").trim();
}

export function getTodayIsoDate(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Bucharest",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function isEndDatePassed(endDate?: string | null, todayIso?: string): boolean {
  const trimmed = String(endDate || "").trim();
  if (!trimmed || !ISO_DATE_RE.test(trimmed)) return false;
  const referenceDay = todayIso || getTodayIsoDate();
  return referenceDay > trimmed;
}

export function normalizeMemberProfileFields<T extends TenantMembershipRecord>(record: T): T {
  const existingFirst = String(record.firstName || "").trim();
  const existingLast = String(record.lastName || "").trim();
  const derivedFromName = splitFullName(record.name || record.email?.split("@")[0] || "");
  const firstName = existingFirst || derivedFromName.firstName;
  const lastName = existingFirst || existingLast ? existingLast : derivedFromName.lastName;
  const name = joinFullName(firstName, lastName, record.name || record.email || "");
  return {
    ...record,
    role: normalizeUserRole(record.role),
    name,
    firstName,
    lastName,
    phone: String(record.phone || "").trim(),
    startDate: String(record.startDate || "").trim(),
    endDate: String(record.endDate || "").trim(),
  };
}

export function mapTenantRoleToStaffLabel(role: UserRole): string {
  return ROLE_DISPLAY_LABELS[normalizeUserRole(role)] || "Agent";
}

function getMembershipKey(tenantId: string, userId: string): string {
  return `${tenantId}::${userId}`;
}

function getInviteKey(tenantId: string, email: string): string {
  return `${tenantId}::${email.toLowerCase().trim()}`;
}

const SEED_MEMBERSHIPS: TenantMembershipRecord[] = [
  {
    id: "mem_usr_admin_brokr",
    tenantId: "ten_brokr_default",
    userId: "usr_admin_1",
    email: "adrian@brokr.ro",
    name: "Adrian Marius",
    role: "administrator",
    status: "active",
    permissions: ["*"],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "mem_usr_agent_brokr",
    tenantId: "ten_brokr_default",
    userId: "usr_agent_1",
    email: "agent@brokr.ro",
    name: "Alex Agent",
    role: "agent",
    status: "active",
    permissions: ["leads:read", "leads:write", "properties:read"],
    createdAt: "2026-01-10T00:00:00.000Z",
    updatedAt: "2026-01-10T00:00:00.000Z",
  },
  {
    id: "mem_usr_pilot_owner_1",
    tenantId: "ten_brokr_default",
    userId: "usr_pilot_fountainhead",
    email: "fountainheadro@gmail.com",
    name: "Pilot Owner",
    role: "administrator",
    status: "active",
    permissions: ["*"],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "mem_usr_pilot_owner_2",
    tenantId: "ten_brokr_default",
    userId: "usr_pilot_adrianmp",
    email: "adrianmariusmp@gmail.com",
    name: "Adrian Marius",
    role: "administrator",
    status: "active",
    permissions: ["*"],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "mem_usr_pilot_owner_3",
    tenantId: "ten_brokr_default",
    userId: "usr_pilot_adrian_cl",
    email: "adrian@cautlocuinta.ro",
    name: "Adrian",
    role: "administrator",
    status: "active",
    permissions: ["*"],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "mem_usr_petru_buliga",
    tenantId: "ten_brokr_default",
    userId: "usr_petru_buliga",
    email: "officepimob@gmail.com",
    name: "Petru Buliga",
    role: "administrator",
    status: "active",
    permissions: ["*"],
    createdAt: "2026-11-23T00:00:00.000Z",
    updatedAt: "2026-11-23T00:00:00.000Z",
  },
  {
    id: "mem_usr_suspended_brokr",
    tenantId: "ten_brokr_default",
    userId: "usr_suspended_1",
    email: "suspended@brokr.ro",
    name: "Suspended User",
    role: "agent",
    status: "suspended",
    permissions: [],
    createdAt: "2026-01-15T00:00:00.000Z",
    updatedAt: "2026-02-01T00:00:00.000Z",
  },
  {
    id: "mem_usr_alpha_owner",
    tenantId: "ten_agency_a",
    userId: "usr_alpha_owner",
    email: "owner@agency-alpha.ro",
    name: "Alpha Owner",
    role: "administrator",
    status: "active",
    permissions: ["*"],
    createdAt: "2026-02-01T00:00:00.000Z",
    updatedAt: "2026-02-01T00:00:00.000Z",
  },
  {
    id: "mem_usr_alpha_agent",
    tenantId: "ten_agency_a",
    userId: "usr_alpha_agent",
    email: "agent@agency-alpha.ro",
    name: "Alpha Agent",
    role: "agent",
    status: "active",
    permissions: ["leads:read"],
    createdAt: "2026-02-01T00:00:00.000Z",
    updatedAt: "2026-02-01T00:00:00.000Z",
  },
  {
    id: "mem_usr_beta_owner",
    tenantId: "ten_agency_b",
    userId: "usr_beta_owner",
    email: "owner@agency-beta.ro",
    name: "Beta Owner",
    role: "administrator",
    status: "active",
    permissions: ["*"],
    createdAt: "2026-02-01T00:00:00.000Z",
    updatedAt: "2026-02-01T00:00:00.000Z",
  },
  {
    id: "mem_usr_multi_alpha",
    tenantId: "ten_agency_a",
    userId: "usr_multi_tenant",
    email: "multi@example.com",
    name: "Multi-Agency Consultant",
    role: "manager",
    status: "active",
    permissions: ["*"],
    createdAt: "2026-02-10T00:00:00.000Z",
    updatedAt: "2026-02-10T00:00:00.000Z",
  },
  {
    id: "mem_usr_multi_beta",
    tenantId: "ten_agency_b",
    userId: "usr_multi_tenant",
    email: "multi@example.com",
    name: "Multi-Agency Consultant",
    role: "agent",
    status: "active",
    permissions: ["leads:read"],
    createdAt: "2026-02-10T00:00:00.000Z",
    updatedAt: "2026-02-10T00:00:00.000Z",
  },
  {
    id: "mem_usr_suspended_agency",
    tenantId: "ten_suspended_agency",
    userId: "usr_suspended_agency_owner",
    email: "owner@suspended.ro",
    name: "Suspended Agency Owner",
    role: "administrator",
    status: "active",
    permissions: ["*"],
    createdAt: "2026-01-15T00:00:00.000Z",
    updatedAt: "2026-01-15T00:00:00.000Z",
  },
];

function ensureMembershipsSeeded(): Record<string, TenantMembershipRecord> {
  return PersistentStoreService.seedIfEmpty<TenantMembershipRecord>(
    COL_MEMBERSHIPS,
    SEED_MEMBERSHIPS.map((m) => ({
      id: getMembershipKey(m.tenantId, m.userId),
      value: { ...m },
    }))
  );
}

export function mapStaffRoleToTenantRole(rawRole?: string): UserRole {
  return normalizeUserRole(rawRole);
}

function defaultPermissionsForRole(role: UserRole): string[] {
  const canonical = normalizeUserRole(role);
  switch (canonical) {
    case "administrator":
      return ["*"];
    case "manager":
    case "back_office":
      return [
        "crm.read",
        "crm.write",
        "leads:read",
        "leads:write",
        "cereri:read",
        "cereri:write",
        "properties:read",
        "properties:write",
        "contacts:read",
        "contacts:write",
        "calendar:read",
        "calendar:write",
        "documents:read",
        "documents:write",
        "agency.users.manage",
        "agency.ai.manage",
        "agency.automation.manage",
        "agency.contracts.manage",
      ];
    case "call_center":
      return ["leads:read", "leads:write", "contacts:read", "contacts:write"];
    case "agent":
    default:
      return [
        "crm.read",
        "crm.write",
        "leads:read",
        "leads:write",
        "cereri:read",
        "cereri:write",
        "properties:read",
        "properties:write",
        "contacts:read",
        "contacts:write",
        "calendar:read",
        "calendar:write",
        "documents:read",
        "documents:write",
      ];
  }
}

function assertMembershipStatusAllowed(membership: TenantMembershipRecord): void {
  if (membership.status === "suspended") {
    throw new ForbiddenError("Contul dumneavoastră de utilizator în această agenție este suspendat.");
  }
  if (isEndDatePassed(membership.endDate)) {
    throw new ForbiddenError(
      "Contul dumneavoastră a fost suspendat automat deoarece data de încetare a colaborării a expirat."
    );
  }
  if (membership.status === "revoked") {
    throw new ForbiddenError("Accesul dumneavoastră în această agenție a fost revocat.");
  }
  if (membership.status === "invited") {
    throw new ForbiddenError("Invitația dumneavoastră în această agenție nu a fost încă acceptată.");
  }
  if (membership.status !== "active") {
    throw new ForbiddenError("Statusul contului dumneavoastră nu permite accesul la datele agenției.");
  }
}

const PROVISIONED_SEED_INVITES: Array<{
  tenantId: string;
  email: string;
  name: string;
  role: UserRole;
  staffDocId: string;
}> = [
  {
    tenantId: "ten_brokr_default",
    email: "officepimob@gmail.com",
    name: "Petru Buliga",
    role: "administrator",
    staffDocId: "stf_petru_buliga",
  },
];

export class TenantMembershipService {
  private static syncedSeedInvites = new Set<string>();

  /**
   * Allocates the next agency-local sequential staff ID (`ST1`, `ST2`, ...)
   * using the same per-tenant sharded atomic counter `/tenants/{tenantId}/counters/staff`
   * and mutex key as `CrmTenantStoreService.getNextEntityId(tenantId, "staff")`.
   */
  private static async allocateAgencyStaffIdAsync(
    tenantId: string,
    existingStaffDocs: Array<Record<string, any>>,
    useRemote: boolean
  ): Promise<string> {
    const computeMaxFromDocs = (): number => {
      let max = 0;
      for (const s of existingStaffDocs) {
        for (const candidate of [s?.staffId, s?.personalId]) {
          const m = String(candidate || "").trim().match(/^(?:ST|S)(\d+)$/i);
          if (m && m[1]) {
            const n = parseInt(m[1], 10);
            if (!Number.isNaN(n) && n > max) max = n;
          }
        }
      }
      return max;
    };

    const nextNum = await PersistentStoreService.withKeyMutex(
      `crm_counter::${tenantId}::staff`,
      async () => {
        if (useRemote) {
          const shardedPath = `tenants/${tenantId}/counters/staff`;
          const now = new Date().toISOString();
          const incremented = await PersistentStoreService.remoteAtomicIncrement(
            shardedPath,
            "value",
            1,
            { tenantId, key: "staff", updatedAt: now }
          );
          if (incremented === 1) {
            const baseline = computeMaxFromDocs();
            if (baseline > 0) {
              return await PersistentStoreService.remoteAtomicIncrement(
                shardedPath,
                "value",
                baseline,
                { tenantId, key: "staff", updatedAt: new Date().toISOString() }
              );
            }
          }
          return incremented;
        }

        const counterStoreKey = `crm:${tenantId}:counters`;
        let counters = PersistentStoreService.get<Record<string, any>>(counterStoreKey, "entities") || null;
        if (!counters || typeof counters.staff !== "number") {
          counters = {
            ...(counters || {}),
            tenantId,
            staff: computeMaxFromDocs(),
          };
        }
        const newCount = Number(counters.staff || 0) + 1;
        counters.staff = newCount;
        counters.tenantId = tenantId;
        delete counters.tenant_id;
        counters.updatedAt = new Date().toISOString();
        PersistentStoreService.set(counterStoreKey, "entities", counters);
        return newCount;
      }
    );

    return formatStaffCode(nextNum);
  }

  /**
   * Synchronizes an Agency Admin member record into `/tenants/{tenantId}/staff`
   * (or local test store) so that names, phones, emails, roles, dates, and active/inactive
   * status are immediately reflected across Personal, agent pickers, contracts, and CRM forms.
   */
  public static async syncMemberToStaffCollectionAsync(
    tenantId: string,
    member: TenantMembershipRecord,
    previousEmail?: string
  ): Promise<void> {
    if (!tenantId || !member) return;
    const normalized = normalizeMemberProfileFields(member);
    const now = new Date().toISOString();
    const targetEmail = (normalized.email || "").toLowerCase().trim();
    const prevEmail = (previousEmail || "").toLowerCase().trim();
    const staffStatus =
      normalized.status === "active" || normalized.status === "invited" ? "Activ" : "Inactiv";
    const staffRoleLabel = mapTenantRoleToStaffLabel(normalized.role);
    const useRemote =
      process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured();

    if (useRemote) {
      try {
        const existingStaff = await PersistentStoreService.remoteListAtPath<Record<string, any>>(
          `tenants/${tenantId}/staff`,
          300,
          10,
          { silentOnStatuses: [403] }
        );
        const matched = existingStaff.find((s) => {
          const sUid = String(s?.userId || "").trim();
          const sEmail = String(s?.email || "").toLowerCase().trim();
          return (
            (normalized.userId && sUid && sUid === normalized.userId) ||
            (prevEmail && sEmail && sEmail === prevEmail) ||
            (targetEmail && sEmail && sEmail === targetEmail)
          );
        });

        const safeSlug = (normalized.userId || targetEmail || normalized.id || "member")
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "_")
          .slice(0, 64);
        const staffDocId = matched?.id || `stf_${safeSlug}`;
        const existingNormalizedCode =
          normalizeStaffCode(matched?.staffId) || normalizeStaffCode(matched?.personalId);
        const staffDisplayId =
          existingNormalizedCode ||
          (await this.allocateAgencyStaffIdAsync(tenantId, existingStaff, true));

        const staffPayload: Record<string, any> = {
          ...(matched || {}),
          id: staffDocId,
          staffId: staffDisplayId,
          personalId: staffDisplayId,
          tenantId,
          userId: normalized.userId,
          name: normalized.name || targetEmail,
          firstName: normalized.firstName || "",
          lastName: normalized.lastName || "",
          role: staffRoleLabel,
          phone: normalized.phone || "",
          email: targetEmail,
          status: staffStatus,
          startDate: normalized.startDate || "",
          endDate: normalized.endDate || "",
          createdAt: matched?.createdAt || normalized.createdAt || now,
          updatedAt: now,
        };
        delete staffPayload.tenant_id;

        await PersistentStoreService.remoteSetAtPath(
          `tenants/${tenantId}/staff/${staffDocId}`,
          staffPayload
        );
      } catch {
        // Non-fatal: membership document itself is already persisted
      }
      return;
    }

    // Local / unit-test store mirror (`crm:${tenantId}:staff`)
    const storeKey = `crm:${tenantId}:staff`;
    const allLocalStaff = PersistentStoreService.getAll<Record<string, any>>(storeKey);
    const allLocalStaffList = Object.values(allLocalStaff);
    const matchedLocal = allLocalStaffList.find((s) => {
      const sUid = String(s?.userId || "").trim();
      const sEmail = String(s?.email || "").toLowerCase().trim();
      return (
        (normalized.userId && sUid && sUid === normalized.userId) ||
        (prevEmail && sEmail && sEmail === prevEmail) ||
        (targetEmail && sEmail && sEmail === targetEmail)
      );
    });
    const safeSlug = (normalized.userId || targetEmail || normalized.id || "member")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "_")
      .slice(0, 64);
    const staffDocId = matchedLocal?.id || `stf_${safeSlug}`;
    const existingLocalCode =
      normalizeStaffCode(matchedLocal?.staffId) || normalizeStaffCode(matchedLocal?.personalId);
    const staffDisplayId =
      existingLocalCode ||
      (await this.allocateAgencyStaffIdAsync(tenantId, allLocalStaffList, false));
    const localPayload: Record<string, any> = {
      ...(matchedLocal || {}),
      id: staffDocId,
      staffId: staffDisplayId,
      personalId: staffDisplayId,
      tenantId,
      userId: normalized.userId,
      name: normalized.name || targetEmail,
      firstName: normalized.firstName || "",
      lastName: normalized.lastName || "",
      role: staffRoleLabel,
      phone: normalized.phone || "",
      email: targetEmail,
      status: staffStatus,
      startDate: normalized.startDate || "",
      endDate: normalized.endDate || "",
      createdAt: matchedLocal?.createdAt || normalized.createdAt || now,
      updatedAt: now,
    };
    PersistentStoreService.set(storeKey, staffDocId, localPayload);
  }

  /**
   * Automatically suspends a member in the database (and synced staff record) once their
   * configured `endDate` has passed (`today > endDate`).
   */
  private static async enforceEndDateSuspensionIfExpiredAsync<T extends TenantMembershipRecord>(
    membership: T,
    options?: { isInviteDoc?: boolean; skipPersist?: boolean }
  ): Promise<T> {
    const normalized = normalizeMemberProfileFields(membership);
    if (
      normalized.status === "suspended" ||
      normalized.status === "revoked" ||
      !isEndDatePassed(normalized.endDate)
    ) {
      return normalized;
    }

    const now = new Date().toISOString();
    const suspended: T = {
      ...normalized,
      status: "suspended",
      authVersion: (normalized.authVersion ?? 1) + 1,
      updatedAt: now,
    };

    if (!options?.skipPersist) {
      const tenantId = suspended.tenantId;
      const isRemote =
        process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured();
      try {
        if (options?.isInviteDoc) {
          const emailKey = (suspended.email || suspended.id || "").toLowerCase().trim();
          if (emailKey) {
            if (isRemote) {
              await PersistentStoreService.remoteSetAtPath(
                `tenants/${tenantId}/invites/${emailKey}`,
                suspended
              );
            } else {
              PersistentStoreService.set(COL_INVITES, getInviteKey(tenantId, emailKey), suspended);
            }
            PersistentStoreService.setCacheOnly(
              COL_INVITES,
              getInviteKey(tenantId, emailKey),
              suspended
            );
          }
        } else {
          const memKey = getMembershipKey(tenantId, suspended.userId);
          PersistentStoreService.setCacheOnly(COL_MEMBERSHIPS, memKey, suspended);
          this.membershipVerifiedAt.delete(memKey);
          if (isRemote) {
            await PersistentStoreService.remoteSetAtPath(
              `tenants/${tenantId}/users/${suspended.userId}`,
              suspended
            );
          } else {
            PersistentStoreService.set(COL_MEMBERSHIPS, memKey, suspended);
          }
          const tenantRec = TenantResolutionService.getTenantById(tenantId);
          void CustomClaimsService.syncUserClaims(suspended.userId, {
            tenantId,
            role: suspended.role,
            tenantStatus: tenantRec?.status || "active",
            userAuthVersion: suspended.authVersion ?? 1,
            tenantAuthVersion: tenantRec?.authVersion ?? 1,
            revokeRefreshTokens: true,
          }).catch(() => {});
        }
        await this.syncMemberToStaffCollectionAsync(tenantId, suspended);
      } catch {
        // Even if write fails due to non-admin caller permissions, returned status is suspended
      }
    }

    return suspended;
  }

  /**
   * Idempotently ensures provisioned seed invites (and matching staff cards) exist in Cloud
   * Firestore for the given tenant when an authenticated agency admin/owner accesses it.
   */
  public static async ensureSeedInvitesSyncedAsync(tenantId: string): Promise<void> {
    if (process.env.NODE_ENV === "test") return;
    if (this.syncedSeedInvites.has(tenantId)) return;
    if (!PersistentStoreService.isRemoteFirestoreConfigured()) return;

    const entries = PROVISIONED_SEED_INVITES.filter((e) => e.tenantId === tenantId);
    if (entries.length === 0) {
      this.syncedSeedInvites.add(tenantId);
      return;
    }

    let allSynced = true;
    for (const entry of entries) {
      const normalizedEmail = entry.email.toLowerCase().trim();
      const now = new Date().toISOString();
      try {
        const existingInvite = await PersistentStoreService.remoteGetAtPath<TenantMembershipRecord>(
          `tenants/${tenantId}/invites/${normalizedEmail}`,
          { silentOnStatuses: [403] }
        );
        if (!existingInvite) {
          const inviteRecord: TenantMembershipRecord = {
            id: normalizedEmail,
            tenantId,
            userId: normalizedEmail,
            email: normalizedEmail,
            name: entry.name,
            role: entry.role,
            status: "active",
            authVersion: 1,
            permissions: defaultPermissionsForRole(entry.role),
            createdAt: now,
            updatedAt: now,
          };
          await PersistentStoreService.remoteSetAtPath(
            `tenants/${tenantId}/invites/${normalizedEmail}`,
            inviteRecord
          );
        }

        const existingStaff = await PersistentStoreService.remoteListAtPath<Record<string, any>>(
          `tenants/${tenantId}/staff`,
          200,
          5,
          { silentOnStatuses: [403] }
        );
        const alreadyInStaff = existingStaff.some(
          (s) => String(s?.email || "").toLowerCase().trim() === normalizedEmail
        );
        if (!alreadyInStaff) {
          const allocatedStaffId = await this.allocateAgencyStaffIdAsync(tenantId, existingStaff, true);
          await PersistentStoreService.remoteSetAtPath(
            `tenants/${tenantId}/staff/${entry.staffDocId}`,
            {
              id: entry.staffDocId,
              staffId: allocatedStaffId,
              personalId: allocatedStaffId,
              tenantId,
              tenant_id: tenantId,
              name: entry.name,
              role: entry.role,
              phone: "",
              email: normalizedEmail,
              status: "Activ",
              createdAt: now,
              updatedAt: now,
            }
          );
        }
      } catch {
        allSynced = false;
      }
    }

    if (allSynced) {
      this.syncedSeedInvites.add(tenantId);
    }
  }
  /**
   * Fail-closed authVersion verification against optional compact Firebase custom claims.
   * Backward-compatible: if custom claims are not minted yet, passes cleanly;
   * once custom claims carry `uVer`, `tVer`, or `tid`, any stale or cross-tenant claim is denied immediately.
   */
  public static verifyAuthVersion(
    membership: TenantMembershipRecord,
    tenant: TenantRecord,
    tokenClaims?: { tid?: string; role?: string; tst?: string; uVer?: number; tVer?: number }
  ): void {
    if (!tokenClaims) return;

    if (tokenClaims.tid && tokenClaims.tid !== tenant.id) {
      throw new AppError({
        message: "Tokenul de sesiune aparține unei alte agenții.",
        code: "AUTH_TENANT_MISMATCH",
        statusCode: 403,
      });
    }

    const minUserVersion = membership.authVersion ?? 1;
    if (typeof tokenClaims.uVer === "number" && tokenClaims.uVer < minUserVersion) {
      throw new AppError({
        message: "Permisiunile contului au fost actualizate sau revocate. Vă rugăm să reîmprospătați sesiunea.",
        code: "AUTH_REVOKED",
        statusCode: 403,
      });
    }

    const minTenantVersion = tenant.authVersion ?? 1;
    if (typeof tokenClaims.tVer === "number" && tokenClaims.tVer < minTenantVersion) {
      throw new AppError({
        message: "Sesiunea agenției a fost invalidată. Vă rugăm să vă reautentificați.",
        code: "AUTH_REVOKED",
        statusCode: 403,
      });
    }
  }

  /**
   * Authoritative async membership check scaled for thousands of users per agency:
   * 1. O(1) direct Firestore lookup at /tenants/{tenantId}/users/{userId}
   * 2. O(1) invite lookup at /tenants/{tenantId}/invites/{normalizedEmail} (or indexed email query / pilot seed)
   * 3. Auto-binds the verified Firebase UID document at /tenants/{tenantId}/users/{userId}
   *    so Firestore security rules evaluate `isTenantMember(tenantId)` with zero scans.
   */
  public static async verifyMembershipAsync(
    tenantId: string,
    userId: string,
    email?: string,
    emailVerified?: boolean
  ): Promise<TenantMembershipRecord> {
    if (!tenantId || !userId) {
      throw new ForbiddenError("Date de autentificare sau identificator de agenție lipsă.");
    }

    if (process.env.NODE_ENV === "test" && !PersistentStoreService.isRemoteFirestoreConfigured()) {
      return this.verifyMembership(tenantId, userId, email, emailVerified);
    }

    await TenantResolutionService.hydrateSingleTenantFromFirestore(tenantId);
    const tenant = TenantResolutionService.getTenantById(tenantId);
    if (!tenant) {
      throw new TenantError(`Agenția "${tenantId}" nu a fost găsită.`, "TENANT_NOT_FOUND", tenantId);
    }

    if (tenant.status === "suspended") {
      throw new TenantError(
        `Contul agenției "${tenant.name}" este suspendat. Vă rugăm să contactați suportul.`,
        "TENANT_SUSPENDED",
        tenantId
      );
    }

    if (tenant.status === "cancelled") {
      throw new TenantError(
        `Contul agenției "${tenant.name}" a fost anulat.`,
        "TENANT_SUSPENDED",
        tenantId
      );
    }

    await TenantResolutionService.ensureTenantExistsInFirestore(tenantId);

    const normalizedEmail = email ? email.toLowerCase().trim() : "";
    const membershipCacheKey = getMembershipKey(tenantId, userId);

    // Fast path: reuse verified in-memory membership for 60s so concurrent page-load API
    // requests share a single Firestore read instead of hitting Firestore on every request.
    let membership = PersistentStoreService.get<TenantMembershipRecord>(
      COL_MEMBERSHIPS,
      membershipCacheKey
    );
    const lastVerifiedAt = this.membershipVerifiedAt.get(membershipCacheKey) || 0;
    if (
      membership &&
      process.env.NODE_ENV !== "test" &&
      Date.now() - lastVerifiedAt < 60_000
    ) {
      assertMembershipStatusAllowed(membership);
      return membership;
    }

    if (PersistentStoreService.isRemoteFirestoreConfigured()) {
      // Serialize concurrent membership lookups for the same (tenantId, userId)
      const mutexResult = await PersistentStoreService.withKeyMutex(
        `verify-membership::${membershipCacheKey}`,
        async (): Promise<TenantMembershipRecord | null> => {
          const cachedAgain = PersistentStoreService.get<TenantMembershipRecord>(
            COL_MEMBERSHIPS,
            membershipCacheKey
          );
          const verifiedAgainAt = this.membershipVerifiedAt.get(membershipCacheKey) || 0;
          if (
            cachedAgain &&
            process.env.NODE_ENV !== "test" &&
            Date.now() - verifiedAgainAt < 60_000
          ) {
            assertMembershipStatusAllowed(cachedAgain);
            return cachedAgain;
          }

          // 1. O(1) direct lookup in /tenants/{tenantId}/users/{userId}
          try {
            const remoteDoc = await PersistentStoreService.remoteGetAtPath<TenantMembershipRecord>(
              `tenants/${tenantId}/users/${userId}`,
              { silentOnStatuses: [403] }
            );
            if (remoteDoc && remoteDoc.role && remoteDoc.status) {
              const resolvedRaw: TenantMembershipRecord = normalizeMemberProfileFields({
                ...remoteDoc,
                id: remoteDoc.id || userId,
                tenantId,
                userId,
                authVersion: remoteDoc.authVersion ?? 1,
              });
              const resolved = await this.enforceEndDateSuspensionIfExpiredAsync(resolvedRaw);
              PersistentStoreService.setCacheOnly(
                COL_MEMBERSHIPS,
                membershipCacheKey,
                resolved
              );
              this.membershipVerifiedAt.set(membershipCacheKey, Date.now());
              assertMembershipStatusAllowed(resolved);
              if (isFullAgencyAdminRole(resolved.role)) {
                const reqAuth = PersistentStoreService.getRequestAuth();
                const syncPromise = reqAuth
                  ? PersistentStoreService.runWithRequestAuth(reqAuth, () =>
                      this.ensureSeedInvitesSyncedAsync(tenantId)
                    )
                  : this.ensureSeedInvitesSyncedAsync(tenantId);
                void syncPromise.catch(() => {});
              }
              return resolved;
            }
          } catch (err: any) {
            const statusCode = err instanceof AppError ? err.statusCode : Number(err?.response?.status || 0);
            // On Firestore daily quota exhaustion (429), serve previously verified cached membership
            // if available, or fail fast with 429 instead of cascading into extra invite/query reads.
            if (statusCode === 429) {
              if (cachedAgain) {
                assertMembershipStatusAllowed(cachedAgain);
                return cachedAgain;
              }
              throw new AppError({
                message:
                  "Limita zilnică gratuită de citiri Firestore a fost atinsă. Încercați din nou după resetarea cotei.",
                code: "RATE_LIMIT_EXCEEDED",
                statusCode: 429,
              });
            }
            // Fail closed in production on upstream auth/Firestore 5xx/network outages instead of serving stale cache
            if (process.env.NODE_ENV === "production" && statusCode !== 403 && statusCode !== 404) {
              throw new AppError({
                message: "Serviciul de verificare a accesului este temporar indisponibil. Vă rugăm să încercați din nou.",
                code: "AUTH_BACKEND_UNAVAILABLE",
                statusCode: 503,
              });
            }
            // Might be 403 before user doc exists; fall through to invite / seed auto-binding
          }

          return null;
        }
      );

      if (mutexResult) {
        return mutexResult;
      }

      // 2. If not bound to UID yet and user has verified email, look up O(1) invite or indexed email
      if (!membership && normalizedEmail && emailVerified === true && !userId.startsWith("usr_") && !userId.startsWith("mock_")) {
        let candidate: TenantMembershipRecord | null = null;

        // 2a. O(1) lookup at /tenants/{tenantId}/invites/{normalizedEmail}
        try {
          const inviteDoc = await PersistentStoreService.remoteGetAtPath<TenantMembershipRecord>(
            `tenants/${tenantId}/invites/${normalizedEmail}`,
            { silentOnStatuses: [403] }
          );
          if (inviteDoc && inviteDoc.role && inviteDoc.status) {
            candidate = inviteDoc;
          }
        } catch {
          // Invite doc missing or inaccessible
        }

        // 2b. Indexed query on /tenants/{tenantId}/users WHERE email == normalizedEmail LIMIT 1
        if (!candidate) {
          try {
            const matched = await PersistentStoreService.remoteRunQueryAtPath<TenantMembershipRecord>(
              `tenants/${tenantId}`,
              {
                from: [{ collectionId: "users" }],
                where: {
                  fieldFilter: {
                    field: { fieldPath: "email" },
                    op: "EQUAL",
                    value: { stringValue: normalizedEmail },
                  },
                },
                limit: 1,
              },
              { silentOnStatuses: [403] }
            );
            if (matched.length > 0 && matched[0].data) {
              candidate = matched[0].data;
            }
          } catch {
            // Non-member cannot list users before binding; expected for first-time agent login
          }
        }

        // 2c. Built-in pilot owners/members seed fallback
        if (!candidate) {
          const seedMatch = SEED_MEMBERSHIPS.find(
            (m) => m.tenantId === tenantId && m.email.toLowerCase().trim() === normalizedEmail
          );
          if (seedMatch) {
            candidate = { ...seedMatch };
          }
        }

        if (candidate) {
          const normalizedCandidate = normalizeMemberProfileFields(candidate);
          assertMembershipStatusAllowed(normalizedCandidate);
          const now = new Date().toISOString();
          const boundRecord: TenantMembershipRecord = normalizeMemberProfileFields({
            id: userId,
            tenantId,
            userId,
            email: normalizedEmail,
            name: normalizedCandidate.name || normalizedEmail,
            firstName: normalizedCandidate.firstName || "",
            lastName: normalizedCandidate.lastName || "",
            phone: normalizedCandidate.phone || "",
            startDate: normalizedCandidate.startDate || "",
            endDate: normalizedCandidate.endDate || "",
            role: normalizedCandidate.role,
            status: normalizedCandidate.status,
            authVersion: normalizedCandidate.authVersion ?? 1,
            permissions:
              Array.isArray(normalizedCandidate.permissions) && normalizedCandidate.permissions.length > 0
                ? normalizedCandidate.permissions
                : defaultPermissionsForRole(normalizedCandidate.role),
            createdAt: normalizedCandidate.createdAt || now,
            updatedAt: now,
          });

          // Auto-provision /tenants/{tenantId}/users/{uid} in Firestore so subsequent Firestore Rules
          // & client SDK onSnapshot subscriptions work seamlessly for this user.
          try {
            await PersistentStoreService.remoteSetAtPath(
              `tenants/${tenantId}/users/${userId}`,
              boundRecord
            );
          } catch {
            // If rules blocked auto-provision (e.g. non-admin pilot seed without invite doc), continue
          }

          PersistentStoreService.setCacheOnly(
            COL_MEMBERSHIPS,
            getMembershipKey(tenantId, userId),
            boundRecord
          );
          if (isFullAgencyAdminRole(boundRecord.role)) {
            const reqAuth = PersistentStoreService.getRequestAuth();
            const syncPromise = reqAuth
              ? PersistentStoreService.runWithRequestAuth(reqAuth, () =>
                  this.ensureSeedInvitesSyncedAsync(tenantId)
                )
              : this.ensureSeedInvitesSyncedAsync(tenantId);
            void syncPromise.catch(() => {});
          }
          return boundRecord;
        }
      }
    }

    if (membership) {
      assertMembershipStatusAllowed(membership);
      return membership;
    }

    // Final fallback to seeded / cached check
    return this.verifyMembership(tenantId, userId, email, emailVerified);
  }

  public static verifyMembership(
    tenantId: string,
    userId: string,
    email?: string,
    emailVerified?: boolean
  ): TenantMembershipRecord {
    if (!tenantId || !userId) {
      throw new ForbiddenError("Date de autentificare sau identificator de agenție lipsă.");
    }

    const tenant = TenantResolutionService.getTenantById(tenantId);
    if (!tenant) {
      throw new TenantError(`Agenția "${tenantId}" nu a fost găsită.`, "TENANT_NOT_FOUND", tenantId);
    }

    if (tenant.status === "suspended") {
      throw new TenantError(
        `Contul agenției "${tenant.name}" este suspendat. Vă rugăm să contactați suportul.`,
        "TENANT_SUSPENDED",
        tenantId
      );
    }

    if (tenant.status === "cancelled") {
      throw new TenantError(
        `Contul agenției "${tenant.name}" a fost anulat.`,
        "TENANT_SUSPENDED",
        tenantId
      );
    }

    const allMemberships = ensureMembershipsSeeded();
    let membership =
      PersistentStoreService.get<TenantMembershipRecord>(
        COL_MEMBERSHIPS,
        getMembershipKey(tenantId, userId)
      ) || allMemberships[getMembershipKey(tenantId, userId)];
    if (!membership && email && emailVerified === true && !userId.startsWith("usr_") && !userId.startsWith("mock_")) {
      const normalizedEmail = email.toLowerCase().trim();
      for (const [key, candidate] of Object.entries(allMemberships)) {
        if (key.startsWith(`${tenantId}::`) && candidate.email.toLowerCase().trim() === normalizedEmail) {
          membership = candidate;
          break;
        }
      }
    }

    if (!membership) {
      throw new ForbiddenError("Utilizatorul nu are acces sau nu este membru al acestei agenții.");
    }

    const normalized = normalizeMemberProfileFields(membership);
    assertMembershipStatusAllowed(normalized);
    return normalized;
  }

  public static getMembership(tenantId: string, userId: string): TenantMembershipRecord | null {
    ensureMembershipsSeeded();
    return PersistentStoreService.get<TenantMembershipRecord>(
      COL_MEMBERSHIPS,
      getMembershipKey(tenantId, userId)
    );
  }

  public static async getMembershipAsync(
    tenantId: string,
    userId: string
  ): Promise<TenantMembershipRecord | null> {
    if (PersistentStoreService.isRemoteFirestoreConfigured()) {
      const remote = await PersistentStoreService.remoteGetAtPath<TenantMembershipRecord>(
        `tenants/${tenantId}/users/${userId}`
      );
      if (remote) {
        PersistentStoreService.setCacheOnly(
          COL_MEMBERSHIPS,
          getMembershipKey(tenantId, userId),
          remote
        );
        return remote;
      }
    }
    return this.getMembership(tenantId, userId);
  }

  private static membershipVerifiedAt = new Map<string, number>();

  public static invalidateMembershipCache(tenantId: string, userId: string): void {
    this.membershipVerifiedAt.delete(getMembershipKey(tenantId, userId));
  }

  public static setMembership(membership: TenantMembershipRecord): void {
    ensureMembershipsSeeded();
    const key = getMembershipKey(membership.tenantId, membership.userId);
    PersistentStoreService.setCacheOnly(COL_MEMBERSHIPS, key, membership);
    if (membership.status === "active") {
      this.membershipVerifiedAt.set(key, Date.now());
    } else {
      this.membershipVerifiedAt.delete(key);
    }
    if (process.env.NODE_ENV === "test") {
      PersistentStoreService.set(COL_MEMBERSHIPS, key, membership);
    } else if (PersistentStoreService.isRemoteFirestoreConfigured()) {
      const reqAuth = PersistentStoreService.getRequestAuth();
      const writePromise = reqAuth
        ? PersistentStoreService.runWithRequestAuth(reqAuth, () =>
            PersistentStoreService.remoteSetAtPath(
              `tenants/${membership.tenantId}/users/${membership.userId}`,
              membership
            )
          )
        : PersistentStoreService.remoteSetAtPath(
            `tenants/${membership.tenantId}/users/${membership.userId}`,
            membership
          );
      void writePromise.catch(() => {});
    }
  }

  public static async setMembershipAsync(
    membership: TenantMembershipRecord,
    options?: { updateMask?: string[] }
  ): Promise<TenantMembershipRecord> {
    const key = getMembershipKey(membership.tenantId, membership.userId);
    PersistentStoreService.setCacheOnly(COL_MEMBERSHIPS, key, membership);
    if (membership.status === "active") {
      this.membershipVerifiedAt.set(key, Date.now());
    } else {
      this.membershipVerifiedAt.delete(key);
    }
    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      await PersistentStoreService.remoteSetAtPath(
        `tenants/${membership.tenantId}/users/${membership.userId}`,
        membership,
        options
      );
    } else {
      PersistentStoreService.set(COL_MEMBERSHIPS, key, membership);
    }
    return membership;
  }

  /**
   * Automatically provisions/updates an agency invite document at
   * `/tenants/{tenantId}/invites/{normalizedEmail}` whenever an Agency Admin adds or updates
   * a staff member with an email, so the agent automatically receives permanent Firestore access
   * with their exact assigned role upon sign-in.
   */
  public static async upsertInviteForStaffEmailAsync(
    tenantId: string,
    params: {
      email: string;
      name?: string;
      firstName?: string;
      lastName?: string;
      phone?: string;
      startDate?: string;
      endDate?: string;
      role?: string;
      active?: boolean;
    }
  ): Promise<void> {
    const normalizedEmail = String(params.email || "").toLowerCase().trim();
    if (!normalizedEmail || !normalizedEmail.includes("@")) return;
    if (process.env.NODE_ENV === "test" && !PersistentStoreService.isRemoteFirestoreConfigured()) {
      return;
    }
    if (!PersistentStoreService.isRemoteFirestoreConfigured()) return;

    const now = new Date().toISOString();
    const mappedRole = mapStaffRoleToTenantRole(params.role);
    const expired = isEndDatePassed(params.endDate);
    const status: TenantMembershipStatus =
      params.active === false || expired ? "suspended" : "active";
    const resolvedName = joinFullName(params.firstName, params.lastName, params.name || normalizedEmail);
    const split = splitFullName(resolvedName);

    const inviteRecord: TenantMembershipRecord = normalizeMemberProfileFields({
      id: normalizedEmail,
      tenantId,
      userId: normalizedEmail,
      email: normalizedEmail,
      name: resolvedName,
      firstName: params.firstName ?? split.firstName,
      lastName: params.lastName ?? split.lastName,
      phone: params.phone ?? "",
      startDate: params.startDate ?? "",
      endDate: params.endDate ?? "",
      role: mappedRole,
      status,
      permissions: defaultPermissionsForRole(mappedRole),
      createdAt: now,
      updatedAt: now,
    });

    try {
      await PersistentStoreService.remoteSetAtPath(
        `tenants/${tenantId}/invites/${normalizedEmail}`,
        inviteRecord
      );
    } catch {
      // Non-admin staff edits or protected admin invites may not be writable; still try syncing /users below
    }

    try {
      // If this user has already linked a Firebase UID in /tenants/{tenantId}/users, keep it in sync
      const existingUsers = await PersistentStoreService.remoteRunQueryAtPath<TenantMembershipRecord>(
        `tenants/${tenantId}`,
        {
          from: [{ collectionId: "users" }],
          where: {
            fieldFilter: {
              field: { fieldPath: "email" },
              op: "EQUAL",
              value: { stringValue: normalizedEmail },
            },
          },
          limit: 5,
        },
        { silentOnStatuses: [403] }
      );

      const callerUid = PersistentStoreService.getRequestAuth()?.uid || "";
      for (const { docId, data } of existingUsers) {
        const isSelfUpdate = Boolean(callerUid && (docId === callerUid || data.userId === callerUid));
        // Never overwrite administrator role via staff edit
        const existingCanonicalRole = normalizeUserRole(data.role);
        const effectiveRole =
          isSelfUpdate || existingCanonicalRole === "administrator"
            ? existingCanonicalRole
            : mappedRole;
        const effectiveStatus =
          isSelfUpdate || existingCanonicalRole === "administrator" ? data.status : status;
        const privilegeChanged =
          !isSelfUpdate && (effectiveRole !== existingCanonicalRole || effectiveStatus !== data.status);
        const nextAuthVersion = privilegeChanged
          ? (data.authVersion ?? 1) + 1
          : (data.authVersion ?? 1);

        const updatedUser: TenantMembershipRecord = normalizeMemberProfileFields({
          ...data,
          id: docId,
          tenantId,
          userId: docId,
          email: normalizedEmail,
          name: resolvedName || data.name || normalizedEmail,
          firstName: params.firstName !== undefined ? params.firstName : split.firstName,
          lastName: params.lastName !== undefined ? params.lastName : split.lastName,
          phone: params.phone !== undefined ? params.phone : data.phone,
          startDate: params.startDate !== undefined ? params.startDate : data.startDate,
          endDate: params.endDate !== undefined ? params.endDate : data.endDate,
          role: effectiveRole,
          status: effectiveStatus,
          authVersion: nextAuthVersion,
          permissions: isSelfUpdate ? data.permissions : defaultPermissionsForRole(effectiveRole),
          updatedAt: now,
        });
        const useSelfMask = isSelfUpdate && data.tenantId === tenantId;
        await PersistentStoreService.remoteSetAtPath(
          `tenants/${tenantId}/users/${docId}`,
          updatedUser,
          useSelfMask
            ? {
                updateMask: [
                  "name",
                  "firstName",
                  "lastName",
                  "phone",
                  "email",
                  "startDate",
                  "endDate",
                  "updatedAt",
                ],
              }
            : undefined
        );
        PersistentStoreService.setCacheOnly(
          COL_MEMBERSHIPS,
          getMembershipKey(tenantId, updatedUser.userId),
          updatedUser
        );
        this.invalidateMembershipCache(tenantId, updatedUser.userId);
        if (privilegeChanged) {
          const tenantRec = TenantResolutionService.getTenantById(tenantId);
          void CustomClaimsService.syncUserClaims(updatedUser.userId, {
            tenantId,
            role: updatedUser.role,
            tenantStatus: tenantRec?.status || "active",
            userAuthVersion: nextAuthVersion,
            tenantAuthVersion: tenantRec?.authVersion ?? 1,
            revokeRefreshTokens: effectiveStatus === "suspended" || effectiveStatus === "revoked",
          }).catch(() => {});
        }
      }
    } catch {
      // Non-admin staff edits cannot write invites/users (enforced by Firestore rules)
    }
  }

  public static updateMemberRole(
    actorMembership: TenantMembershipRecord,
    targetUserId: string,
    newRole: UserRole
  ): TenantMembershipRecord {
    if (actorMembership.userId === targetUserId) {
      throw new ForbiddenError("Nu vă puteți modifica propriul rol sau nivel de permisiune.");
    }

    if (!canManageAgencyMembersRole(actorMembership.role)) {
      throw new ForbiddenError("Nu aveți permisiunea de a modifica rolurile membrilor.");
    }

    const target = this.getMembership(actorMembership.tenantId, targetUserId);
    if (!target) {
      throw new NotFoundError("Membrul agenției", targetUserId);
    }

    const canonicalNewRole = normalizeUserRole(newRole);
    if (!canModifyTargetMember(actorMembership.role, target.role, false)) {
      throw new ForbiddenError("Doar un Administrator poate modifica rolul unui alt Administrator.");
    }
    if (canonicalNewRole === "administrator" && !isFullAgencyAdminRole(actorMembership.role)) {
      throw new ForbiddenError("Doar un Administrator poate atribui rolul de Administrator.");
    }

    const roleChanged = normalizeUserRole(target.role) !== canonicalNewRole;
    target.role = canonicalNewRole;
    target.permissions = defaultPermissionsForRole(canonicalNewRole);
    target.authVersion = roleChanged ? (target.authVersion ?? 1) + 1 : (target.authVersion ?? 1);
    target.updatedAt = new Date().toISOString();
    this.setMembership(target);

    if (roleChanged) {
      const tenantRec = TenantResolutionService.getTenantById(actorMembership.tenantId);
      void CustomClaimsService.syncUserClaims(target.userId, {
        tenantId: actorMembership.tenantId,
        role: target.role,
        tenantStatus: tenantRec?.status || "active",
        userAuthVersion: target.authVersion,
        tenantAuthVersion: tenantRec?.authVersion ?? 1,
      }).catch(() => {});
    }

    return target;
  }

  public static async updateMemberRoleAsync(
    actorMembership: TenantMembershipRecord,
    targetUserId: string,
    newRole: UserRole
  ): Promise<TenantMembershipRecord> {
    if (actorMembership.userId === targetUserId) {
      throw new ForbiddenError("Nu vă puteți modifica propriul rol sau nivel de permisiune.");
    }

    if (!canManageAgencyMembersRole(actorMembership.role)) {
      throw new ForbiddenError("Nu aveți permisiunea de a modifica rolurile membrilor.");
    }

    const target = await this.getMembershipAsync(actorMembership.tenantId, targetUserId);
    if (!target) {
      throw new NotFoundError("Membrul agenției", targetUserId);
    }

    const canonicalNewRole = normalizeUserRole(newRole);
    if (!canModifyTargetMember(actorMembership.role, target.role, false)) {
      throw new ForbiddenError("Doar un Administrator poate modifica rolul unui alt Administrator.");
    }
    if (canonicalNewRole === "administrator" && !isFullAgencyAdminRole(actorMembership.role)) {
      throw new ForbiddenError("Doar un Administrator poate atribui rolul de Administrator.");
    }

    const roleChanged = normalizeUserRole(target.role) !== canonicalNewRole;
    target.role = canonicalNewRole;
    target.permissions = defaultPermissionsForRole(canonicalNewRole);
    target.authVersion = roleChanged ? (target.authVersion ?? 1) + 1 : (target.authVersion ?? 1);
    target.updatedAt = new Date().toISOString();
    const saved = await this.setMembershipAsync(normalizeMemberProfileFields(target));
    await this.syncMemberToStaffCollectionAsync(actorMembership.tenantId, saved);

    if (roleChanged) {
      const tenantRec = TenantResolutionService.getTenantById(actorMembership.tenantId);
      void CustomClaimsService.syncUserClaims(saved.userId, {
        tenantId: actorMembership.tenantId,
        role: saved.role,
        tenantStatus: tenantRec?.status || "active",
        userAuthVersion: saved.authVersion ?? 1,
        tenantAuthVersion: tenantRec?.authVersion ?? 1,
      }).catch(() => {});
    }

    return saved;
  }

  public static updateMemberStatus(
    actorMembership: TenantMembershipRecord,
    targetUserId: string,
    newStatus: TenantMembershipStatus
  ): TenantMembershipRecord {
    if (actorMembership.userId === targetUserId) {
      throw new ForbiddenError("Nu vă puteți modifica propriul status de membru.");
    }

    if (!canManageAgencyMembersRole(actorMembership.role)) {
      throw new ForbiddenError("Nu aveți permisiunea de a modifica statusul membrilor.");
    }

    const target = this.getMembership(actorMembership.tenantId, targetUserId);
    if (!target) {
      throw new NotFoundError("Membrul agenției", targetUserId);
    }

    if (!canModifyTargetMember(actorMembership.role, target.role, false)) {
      throw new ForbiddenError("Doar un Administrator poate modifica statusul unui alt Administrator.");
    }

    const statusChanged = target.status !== newStatus;
    target.status = newStatus;
    target.authVersion = statusChanged ? (target.authVersion ?? 1) + 1 : (target.authVersion ?? 1);
    target.updatedAt = new Date().toISOString();
    this.setMembership(target);

    if (statusChanged) {
      const tenantRec = TenantResolutionService.getTenantById(actorMembership.tenantId);
      void CustomClaimsService.syncUserClaims(target.userId, {
        tenantId: actorMembership.tenantId,
        role: target.role,
        tenantStatus: tenantRec?.status || "active",
        userAuthVersion: target.authVersion,
        tenantAuthVersion: tenantRec?.authVersion ?? 1,
        revokeRefreshTokens: newStatus === "suspended" || newStatus === "revoked",
      }).catch(() => {});
    }

    return target;
  }

  public static async updateMemberStatusAsync(
    actorMembership: TenantMembershipRecord,
    targetUserId: string,
    newStatus: TenantMembershipStatus
  ): Promise<TenantMembershipRecord> {
    if (actorMembership.userId === targetUserId) {
      throw new ForbiddenError("Nu vă puteți modifica propriul status de membru.");
    }

    if (!canManageAgencyMembersRole(actorMembership.role)) {
      throw new ForbiddenError("Nu aveți permisiunea de a modifica statusul membrilor.");
    }

    const target = await this.getMembershipAsync(actorMembership.tenantId, targetUserId);
    if (!target) {
      throw new NotFoundError("Membrul agenției", targetUserId);
    }

    if (!canModifyTargetMember(actorMembership.role, target.role, false)) {
      throw new ForbiddenError("Doar un Administrator poate modifica statusul unui alt Administrator.");
    }

    const statusChanged = target.status !== newStatus;
    target.status = newStatus;
    target.authVersion = statusChanged ? (target.authVersion ?? 1) + 1 : (target.authVersion ?? 1);
    target.updatedAt = new Date().toISOString();
    const saved = await this.setMembershipAsync(normalizeMemberProfileFields(target));
    await this.syncMemberToStaffCollectionAsync(actorMembership.tenantId, saved);

    if (statusChanged) {
      const tenantRec = TenantResolutionService.getTenantById(actorMembership.tenantId);
      void CustomClaimsService.syncUserClaims(saved.userId, {
        tenantId: actorMembership.tenantId,
        role: saved.role,
        tenantStatus: tenantRec?.status || "active",
        userAuthVersion: saved.authVersion ?? 1,
        tenantAuthVersion: tenantRec?.authVersion ?? 1,
        revokeRefreshTokens: newStatus === "suspended" || newStatus === "revoked",
      }).catch(() => {});
    }

    return saved;
  }

  public static listTenantMembers(tenantId: string): TenantMembershipRecord[] {
    const all = ensureMembershipsSeeded();
    const list: TenantMembershipRecord[] = [];
    for (const [key, mem] of Object.entries(all)) {
      if (key.startsWith(`${tenantId}::`)) {
        const normalized = normalizeMemberProfileFields(mem);
        if (
          normalized.status !== "suspended" &&
          normalized.status !== "revoked" &&
          isEndDatePassed(normalized.endDate)
        ) {
          list.push({ ...normalized, status: "suspended" });
        } else {
          list.push(normalized);
        }
      }
    }
    return list;
  }

  public static async listTenantMembersAsync(tenantId: string): Promise<TenantMembershipRecord[]> {
    if (process.env.NODE_ENV === "test" && !PersistentStoreService.isRemoteFirestoreConfigured()) {
      const localList = this.listTenantMembers(tenantId);
      return Promise.all(localList.map((m) => this.enforceEndDateSuspensionIfExpiredAsync(m)));
    }

    if (PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remoteEntries = await PersistentStoreService.remoteListEntriesAtPath<TenantMembershipRecord>(
          `tenants/${tenantId}/users`,
          300,
          20,
          { silentOnStatuses: [403] }
        );
        const byEmail = new Map<string, TenantMembershipRecord>();
        const seenUserIds = new Set<string>();
        for (const { docId, data: u } of remoteEntries) {
          const resolvedUid = docId || u?.userId || u?.id;
          if (u && resolvedUid) {
            const checked = await this.enforceEndDateSuspensionIfExpiredAsync({
              ...u,
              id: docId || u.id || resolvedUid,
              tenantId: u.tenantId || tenantId,
              userId: resolvedUid,
            });
            PersistentStoreService.setCacheOnly(
              COL_MEMBERSHIPS,
              getMembershipKey(tenantId, checked.userId),
              checked
            );
            seenUserIds.add(checked.userId);
            byEmail.set((checked.email || checked.userId).toLowerCase().trim(), checked);
          }
        }
        // Include any seed defaults not yet present in Firestore
        for (const seed of SEED_MEMBERSHIPS) {
          if (seed.tenantId === tenantId) {
            const key = seed.email.toLowerCase().trim();
            if (!byEmail.has(key) && !seenUserIds.has(seed.userId)) {
              byEmail.set(key, normalizeMemberProfileFields(seed));
            }
          }
        }
        return Array.from(byEmail.values());
      } catch {
        // Fallback to cached list
      }
    }

    return this.listTenantMembers(tenantId);
  }

  /**
   * Lists all agency members AND pending email invitations from Cloud Firestore
   * (`/tenants/{tenantId}/users` + `/tenants/{tenantId}/invites`).
   * Bound users take precedence over pending invites with the same email.
   */
  public static async listTenantMembersWithInvitesAsync(
    tenantId: string
  ): Promise<TenantMemberListEntry[]> {
    const byEmail = new Map<string, TenantMemberListEntry>();

    if (process.env.NODE_ENV === "test" && !PersistentStoreService.isRemoteFirestoreConfigured()) {
      for (const mem of this.listTenantMembers(tenantId)) {
        const checked = await this.enforceEndDateSuspensionIfExpiredAsync(mem);
        const key = (checked.email || checked.userId).toLowerCase().trim();
        byEmail.set(key, { ...checked, isPendingInvite: false });
      }
      const cachedInvites = PersistentStoreService.getAll<TenantMembershipRecord>(COL_INVITES);
      for (const [k, inv] of Object.entries(cachedInvites)) {
        if (!k.startsWith(`${tenantId}::`) || !inv?.email) continue;
        const emailKey = inv.email.toLowerCase().trim();
        if (!byEmail.has(emailKey)) {
          const checkedInv = await this.enforceEndDateSuspensionIfExpiredAsync(inv, {
            isInviteDoc: true,
          });
          byEmail.set(emailKey, {
            ...checkedInv,
            id: emailKey,
            userId: emailKey,
            status:
              checkedInv.status === "suspended" || checkedInv.status === "revoked"
                ? checkedInv.status
                : "invited",
            isPendingInvite: true,
          });
        }
      }
      return Array.from(byEmail.values());
    }

    if (PersistentStoreService.isRemoteFirestoreConfigured()) {
      const [remoteUserEntries, remoteInvites] = await Promise.all([
        PersistentStoreService.remoteListEntriesAtPath<TenantMembershipRecord>(
          `tenants/${tenantId}/users`,
          300,
          20,
          { silentOnStatuses: [403] }
        ).catch(() => [] as Array<{ docId: string; data: TenantMembershipRecord }>),
        PersistentStoreService.remoteListAtPath<
          TenantMembershipRecord & { invitedByEmail?: string }
        >(`tenants/${tenantId}/invites`, 300, 20, { silentOnStatuses: [403] }).catch(
          () => [] as Array<TenantMembershipRecord & { invitedByEmail?: string }>
        ),
      ]);

      const seenUserIds = new Set<string>();
      for (const { docId, data: u } of remoteUserEntries) {
        const resolvedUid = docId || u?.userId || u?.id;
        if (u && resolvedUid) {
          const checked = await this.enforceEndDateSuspensionIfExpiredAsync({
            ...u,
            id: docId || u.id || resolvedUid,
            tenantId: u.tenantId || tenantId,
            userId: resolvedUid,
          });
          PersistentStoreService.setCacheOnly(
            COL_MEMBERSHIPS,
            getMembershipKey(tenantId, checked.userId),
            checked
          );
          seenUserIds.add(checked.userId);
          const emailKey = (checked.email || checked.userId).toLowerCase().trim();
          byEmail.set(emailKey, {
            ...checked,
            isPendingInvite: false,
          });
        }
      }

      for (const inv of remoteInvites) {
        const rawEmail = inv?.email || inv?.id || inv?.userId || "";
        const emailKey = rawEmail.toLowerCase().trim();
        if (!emailKey || !emailKey.includes("@")) continue;
        const checkedInv = await this.enforceEndDateSuspensionIfExpiredAsync(
          {
            ...inv,
            id: emailKey,
            tenantId,
            userId: emailKey,
            email: emailKey,
            name: inv.name || emailKey.split("@")[0],
            role: inv.role || "agent",
          },
          { isInviteDoc: true }
        );
        PersistentStoreService.setCacheOnly(COL_INVITES, getInviteKey(tenantId, emailKey), checkedInv);
        if (!byEmail.has(emailKey)) {
          byEmail.set(emailKey, {
            ...checkedInv,
            id: emailKey,
            tenantId,
            userId: emailKey,
            email: emailKey,
            status:
              checkedInv.status === "suspended" || checkedInv.status === "revoked"
                ? checkedInv.status
                : "invited",
            isPendingInvite: true,
            invitedByEmail: inv.invitedByEmail,
          });
        }
      }

      // Include built-in seed members for this tenant not yet in Firestore users/invites
      for (const seed of SEED_MEMBERSHIPS) {
        if (seed.tenantId === tenantId) {
          const emailKey = seed.email.toLowerCase().trim();
          if (!byEmail.has(emailKey) && !seenUserIds.has(seed.userId)) {
            byEmail.set(emailKey, {
              ...normalizeMemberProfileFields(seed),
              isPendingInvite: false,
            });
          }
        }
      }

      return Array.from(byEmail.values());
    }

    return this.listTenantMembers(tenantId).map((m) => ({ ...m, isPendingInvite: false }));
  }

  /**
   * Resolves a single agency member (bound user, pending invite, or seeded member) by userId or email.
   */
  public static async getMemberByIdentifierAsync(
    tenantId: string,
    identifier: string
  ): Promise<TenantMemberListEntry | null> {
    const rawIdentifier = String(identifier || "").trim();
    let decoded = rawIdentifier;
    try {
      decoded = decodeURIComponent(rawIdentifier).trim();
    } catch {
      decoded = rawIdentifier;
    }
    if (!decoded) return null;
    const lowered = decoded.toLowerCase();
    const all = await this.listTenantMembersWithInvitesAsync(tenantId);
    const match = all.find(
      (m) =>
        m.userId === decoded ||
        m.id === decoded ||
        (m.email && m.email.toLowerCase().trim() === lowered)
    );
    return match ? normalizeMemberProfileFields(match) : null;
  }

  /**
   * Updates an agency member's complete profile (firstName, lastName, phone, email, role,
   * status, startDate, endDate), automatically suspends them if `endDate` has passed,
   * persists to Firestore/store, syncs `/tenants/{tenantId}/staff`, and revokes tokens if suspended.
   */
  public static async updateMemberProfileAsync(
    actorMembership: TenantMembershipRecord,
    targetIdentifier: string,
    input: UpdateMembershipProfileInput
  ): Promise<TenantMemberListEntry> {
    if (!canManageAgencyMembersRole(actorMembership.role)) {
      throw new ForbiddenError("Nu aveți permisiunea de a modifica profilul membrilor.");
    }

    const tenantId = actorMembership.tenantId;
    const target = await this.getMemberByIdentifierAsync(tenantId, targetIdentifier);
    if (!target) {
      throw new NotFoundError("Membrul agenției", targetIdentifier);
    }

    const isSelf =
      target.userId === actorMembership.userId ||
      (Boolean(actorMembership.email) &&
        target.email.toLowerCase().trim() === actorMembership.email.toLowerCase().trim());

    const canonicalInputRole = normalizeUserRole(input.role);
    if (!isSelf && !canModifyTargetMember(actorMembership.role, target.role, false)) {
      throw new ForbiddenError("Doar un Administrator poate modifica un alt Administrator.");
    }
    if (!isSelf && canonicalInputRole === "administrator" && !isFullAgencyAdminRole(actorMembership.role)) {
      throw new ForbiddenError("Doar un Administrator poate atribui rolul de Administrator.");
    }

    const cleanFirstName = String(input.firstName || "").trim();
    const cleanLastName = String(input.lastName || "").trim();
    const cleanPhone = String(input.phone || "").trim();
    const cleanEmail = String(input.email || "").trim().toLowerCase();
    const cleanStartDate = String(input.startDate || "").trim();
    const cleanEndDate = String(input.endDate || "").trim();

    if (!cleanFirstName) {
      throw new AppError({
        message: "Prenumele este obligatoriu.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      });
    }
    if (!cleanEmail || !cleanEmail.includes("@") || cleanEmail.includes("/")) {
      throw new AppError({
        message: "Adresa de email introdusă nu este validă.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      });
    }
    if (cleanStartDate && cleanEndDate && cleanEndDate < cleanStartDate) {
      throw new AppError({
        message: "Data de încetare nu poate fi anterioară datei de început.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      });
    }

    if (isSelf) {
      if (canonicalInputRole !== normalizeUserRole(target.role)) {
        throw new ForbiddenError("Nu vă puteți modifica propriul rol sau nivel de permisiune.");
      }
      if (input.status && input.status !== target.status) {
        throw new ForbiddenError("Nu vă puteți modifica propriul status de membru.");
      }
      if (isEndDatePassed(cleanEndDate)) {
        throw new ForbiddenError(
          "Nu puteți seta o dată de încetare expirată pentru propriul cont."
        );
      }
    }

    const previousEmail = (target.email || "").toLowerCase().trim();
    if (cleanEmail !== previousEmail) {
      const existingMembers = await this.listTenantMembersWithInvitesAsync(tenantId);
      const conflict = existingMembers.find(
        (m) =>
          m.userId !== target.userId &&
          m.id !== target.id &&
          (m.email || "").toLowerCase().trim() === cleanEmail
      );
      if (conflict) {
        throw new AppError({
          message: `Există deja un membru în agenție cu adresa de email ${cleanEmail}.`,
          code: "CONFLICT",
          statusCode: 409,
        });
      }
    }

    const fullName = joinFullName(cleanFirstName, cleanLastName, cleanEmail.split("@")[0]);
    const nextRole: UserRole = isSelf ? normalizeUserRole(target.role) : canonicalInputRole;
    const requestedStatus: TenantMembershipStatus = isSelf
      ? target.status
      : input.status || target.status;
    const endDateExpired = isEndDatePassed(cleanEndDate);
    const effectiveStatus: TenantMembershipStatus =
      endDateExpired && requestedStatus !== "revoked" ? "suspended" : requestedStatus;
    const now = new Date().toISOString();
    const isRemote =
      process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured();

    if (target.isPendingInvite) {
      const storedInviteStatus: TenantMembershipStatus =
        effectiveStatus === "suspended" || effectiveStatus === "revoked"
          ? effectiveStatus
          : "active";
      const updatedInvite: TenantMembershipRecord & {
        invitePending?: boolean;
        invitedBy?: string;
        invitedByEmail?: string;
      } = normalizeMemberProfileFields({
        ...target,
        id: cleanEmail,
        tenantId,
        userId: cleanEmail,
        email: cleanEmail,
        name: fullName,
        firstName: cleanFirstName,
        lastName: cleanLastName,
        phone: cleanPhone,
        startDate: cleanStartDate,
        endDate: cleanEndDate,
        role: nextRole,
        status: storedInviteStatus,
        permissions: defaultPermissionsForRole(nextRole),
        authVersion: target.authVersion ?? 1,
        createdAt: target.createdAt || now,
        updatedAt: now,
      });

      if (isRemote) {
        await PersistentStoreService.remoteSetAtPath(
          `tenants/${tenantId}/invites/${cleanEmail}`,
          updatedInvite
        );
        if (previousEmail && previousEmail !== cleanEmail) {
          await PersistentStoreService.remoteDeleteAtPath(
            `tenants/${tenantId}/invites/${previousEmail}`
          ).catch(() => {});
        }
      } else {
        PersistentStoreService.set(COL_INVITES, getInviteKey(tenantId, cleanEmail), updatedInvite);
        if (previousEmail && previousEmail !== cleanEmail) {
          PersistentStoreService.delete(COL_INVITES, getInviteKey(tenantId, previousEmail));
        }
      }
      PersistentStoreService.setCacheOnly(
        COL_INVITES,
        getInviteKey(tenantId, cleanEmail),
        updatedInvite
      );
      if (previousEmail && previousEmail !== cleanEmail) {
        PersistentStoreService.deleteCacheOnly(
          COL_INVITES,
          getInviteKey(tenantId, previousEmail)
        );
      }

      const returnedEntry: TenantMemberListEntry = {
        ...updatedInvite,
        status:
          storedInviteStatus === "suspended" || storedInviteStatus === "revoked"
            ? storedInviteStatus
            : "invited",
        isPendingInvite: true,
        invitedByEmail: target.invitedByEmail,
      };
      await this.syncMemberToStaffCollectionAsync(tenantId, returnedEntry, previousEmail);
      return returnedEntry;
    }

    const privilegeChanged =
      !isSelf && (nextRole !== normalizeUserRole(target.role) || effectiveStatus !== target.status);
    const nextAuthVersion = privilegeChanged
      ? (target.authVersion ?? 1) + 1
      : (target.authVersion ?? 1);

    const updatedUser: TenantMembershipRecord = normalizeMemberProfileFields({
      id: target.id || target.userId,
      tenantId,
      userId: target.userId,
      email: cleanEmail,
      name: fullName,
      firstName: cleanFirstName,
      lastName: cleanLastName,
      phone: cleanPhone,
      startDate: cleanStartDate,
      endDate: cleanEndDate,
      role: nextRole,
      status: effectiveStatus,
      permissions:
        isSelf && Array.isArray(target.permissions) && target.permissions.length > 0
          ? target.permissions
          : defaultPermissionsForRole(nextRole),
      authVersion: nextAuthVersion,
      createdAt: target.createdAt || now,
      updatedAt: now,
    });

    let useSelfProfileMask = false;
    if (isSelf && isRemote) {
      const existingRemoteDoc = await PersistentStoreService.remoteGetAtPath<TenantMembershipRecord>(
        `tenants/${tenantId}/users/${updatedUser.userId}`,
        { silentOnStatuses: [403, 404] }
      ).catch(() => null);
      if (existingRemoteDoc && existingRemoteDoc.tenantId === tenantId) {
        useSelfProfileMask = true;
      }
    }

    const saved = await this.setMembershipAsync(
      updatedUser,
      useSelfProfileMask
        ? {
            updateMask: [
              "name",
              "firstName",
              "lastName",
              "phone",
              "email",
              "startDate",
              "endDate",
              "updatedAt",
            ],
          }
        : undefined
    );
    this.invalidateMembershipCache(tenantId, saved.userId);
    if (actorMembership.userId && actorMembership.userId !== saved.userId) {
      this.invalidateMembershipCache(tenantId, actorMembership.userId);
    }

    // Keep any matching invite document aligned (best effort)
    if (isRemote && (previousEmail || cleanEmail)) {
      try {
        const existingInvite = await PersistentStoreService.remoteGetAtPath<TenantMembershipRecord>(
          `tenants/${tenantId}/invites/${previousEmail || cleanEmail}`,
          { silentOnStatuses: [403] }
        );
        if (existingInvite) {
          await PersistentStoreService.remoteSetAtPath(
            `tenants/${tenantId}/invites/${cleanEmail}`,
            {
              ...existingInvite,
              id: cleanEmail,
              tenantId,
              userId: cleanEmail,
              email: cleanEmail,
              name: saved.name,
              firstName: saved.firstName,
              lastName: saved.lastName,
              phone: saved.phone,
              startDate: saved.startDate,
              endDate: saved.endDate,
              role: saved.role,
              status: saved.status,
              permissions: saved.permissions,
              updatedAt: now,
            }
          );
          if (previousEmail && previousEmail !== cleanEmail) {
            await PersistentStoreService.remoteDeleteAtPath(
              `tenants/${tenantId}/invites/${previousEmail}`
            ).catch(() => {});
          }
        }
      } catch {
        // Non-fatal
      }
    }

    if (privilegeChanged) {
      const tenantRec = TenantResolutionService.getTenantById(tenantId);
      void CustomClaimsService.syncUserClaims(saved.userId, {
        tenantId,
        role: saved.role,
        tenantStatus: tenantRec?.status || "active",
        userAuthVersion: saved.authVersion ?? 1,
        tenantAuthVersion: tenantRec?.authVersion ?? 1,
        revokeRefreshTokens: effectiveStatus === "suspended" || effectiveStatus === "revoked",
      }).catch(() => {});
    }

    await this.syncMemberToStaffCollectionAsync(tenantId, saved, previousEmail);
    return {
      ...saved,
      isPendingInvite: false,
    };
  }

  /**
   * Persists a new (or updated) member invitation directly into Cloud Firestore at
   * `/tenants/{tenantId}/invites/{normalizedEmail}` (and updates an existing bound user if
   * that email has already logged into this tenant).
   *
   * NOTE: Stored with `status: "active"` in `/invites/{email}` so `firestore.rules`'s
   * `isSelfBindingFromActiveInvite()` allows the invited user to auto-bind their real
   * Firebase UID on first Google sign-in, while returning `status: "invited"` +
   * `isPendingInvite: true` to the Agency Admin UI until first login completes.
   */
  public static async inviteMemberAsync(
    actorMembership: TenantMembershipRecord,
    input: InviteTenantMemberInput
  ): Promise<TenantMemberListEntry> {
    if (!canManageAgencyMembersRole(actorMembership.role)) {
      throw new ForbiddenError("Nu aveți permisiunea de a invita membri noi.");
    }

    const canonicalInputRole = normalizeUserRole(input.role);
    if (canonicalInputRole === "administrator" && !isFullAgencyAdminRole(actorMembership.role)) {
      throw new ForbiddenError("Doar un Administrator poate atribui rolul de Administrator.");
    }

    const normalizedEmail = String(input.email || "").toLowerCase().trim();
    if (!normalizedEmail || !normalizedEmail.includes("@") || normalizedEmail.includes("/")) {
      throw new AppError({
        message: "Adresa de email introdusă nu este validă.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      });
    }

    if (actorMembership.email && actorMembership.email.toLowerCase().trim() === normalizedEmail) {
      throw new ForbiddenError("Nu vă puteți invita sau modifica propriul cont prin invitație.");
    }

    const cleanStartDate = String(input.startDate || "").trim();
    const cleanEndDate = String(input.endDate || "").trim();
    if (cleanStartDate && cleanEndDate && cleanEndDate < cleanStartDate) {
      throw new AppError({
        message: "Data de încetare nu poate fi anterioară datei de început.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      });
    }

    const tenantId = actorMembership.tenantId;
    const cleanName = joinFullName(
      input.firstName,
      input.lastName,
      String(input.name || "").trim() || normalizedEmail.split("@")[0]
    );
    const split = splitFullName(cleanName);
    const cleanFirstName = String(input.firstName || "").trim() || split.firstName;
    const cleanLastName =
      String(input.firstName || "").trim() || String(input.lastName || "").trim()
        ? String(input.lastName || "").trim()
        : split.lastName;
    const cleanPhone = String(input.phone || "").trim();
    const initialStatus: TenantMembershipStatus = isEndDatePassed(cleanEndDate)
      ? "suspended"
      : "active";
    const now = new Date().toISOString();
    const isRemote =
      process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured();

    // Check if this email already belongs to a bound member in /tenants/{tenantId}/users
    if (isRemote) {
      await TenantResolutionService.ensureTenantExistsInFirestore(tenantId);
      const existingUsers = await PersistentStoreService.remoteRunQueryAtPath<TenantMembershipRecord>(
        `tenants/${tenantId}`,
        {
          from: [{ collectionId: "users" }],
          where: {
            fieldFilter: {
              field: { fieldPath: "email" },
              op: "EQUAL",
              value: { stringValue: normalizedEmail },
            },
          },
          limit: 5,
        },
        { silentOnStatuses: [403] }
      ).catch(() => [] as Array<{ docId: string; data: TenantMembershipRecord }>);

      if (existingUsers.length > 0 && existingUsers[0].data) {
        const existing = existingUsers[0].data;
        const docId = existingUsers[0].docId || existing.userId;
        if (!canModifyTargetMember(actorMembership.role, existing.role, false)) {
          throw new ForbiddenError(
            "Doar un Administrator poate modifica un membru cu rol de Administrator."
          );
        }

        const roleChanged = normalizeUserRole(existing.role) !== canonicalInputRole || existing.status !== initialStatus;
        const nextAuthVersion = roleChanged
          ? (existing.authVersion ?? 1) + 1
          : (existing.authVersion ?? 1);

        const updatedUser: TenantMembershipRecord = normalizeMemberProfileFields({
          ...existing,
          id: docId,
          tenantId,
          userId: existing.userId || docId,
          email: normalizedEmail,
          name: cleanName || existing.name,
          firstName: cleanFirstName,
          lastName: cleanLastName,
          phone: cleanPhone || existing.phone || "",
          startDate: cleanStartDate || existing.startDate || "",
          endDate: cleanEndDate || existing.endDate || "",
          role: canonicalInputRole,
          status: initialStatus,
          authVersion: nextAuthVersion,
          permissions: defaultPermissionsForRole(canonicalInputRole),
          updatedAt: now,
        });

        await PersistentStoreService.remoteSetAtPath(
          `tenants/${tenantId}/users/${docId}`,
          updatedUser
        );
        PersistentStoreService.setCacheOnly(
          COL_MEMBERSHIPS,
          getMembershipKey(tenantId, updatedUser.userId),
          updatedUser
        );
        await this.syncMemberToStaffCollectionAsync(tenantId, updatedUser);

        if (roleChanged) {
          const tenantRec = TenantResolutionService.getTenantById(tenantId);
          void CustomClaimsService.syncUserClaims(updatedUser.userId, {
            tenantId,
            role: updatedUser.role,
            tenantStatus: tenantRec?.status || "active",
            userAuthVersion: nextAuthVersion,
            tenantAuthVersion: tenantRec?.authVersion ?? 1,
            revokeRefreshTokens: initialStatus === "suspended",
          }).catch(() => {});
        }

        return {
          ...updatedUser,
          isPendingInvite: false,
        };
      }

      // Persist invite document directly to /tenants/{tenantId}/invites/{normalizedEmail}
      const existingInvite = await PersistentStoreService.remoteGetAtPath<TenantMembershipRecord>(
        `tenants/${tenantId}/invites/${normalizedEmail}`,
        { silentOnStatuses: [403] }
      ).catch(() => null);

      if (existingInvite && !canModifyTargetMember(actorMembership.role, existingInvite.role, false)) {
        throw new ForbiddenError("Doar un Administrator poate modifica o invitație de Administrator.");
      }

      const inviteRecord: TenantMembershipRecord & {
        invitePending: boolean;
        invitedBy: string;
        invitedByEmail: string;
      } = normalizeMemberProfileFields({
        id: normalizedEmail,
        tenantId,
        userId: normalizedEmail,
        email: normalizedEmail,
        name: cleanName,
        firstName: cleanFirstName,
        lastName: cleanLastName,
        phone: cleanPhone,
        startDate: cleanStartDate,
        endDate: cleanEndDate,
        role: canonicalInputRole,
        status: initialStatus,
        invitePending: true,
        invitedBy: actorMembership.userId,
        invitedByEmail: actorMembership.email || "",
        authVersion: 1,
        permissions: defaultPermissionsForRole(canonicalInputRole),
        createdAt: existingInvite?.createdAt || now,
        updatedAt: now,
      });

      await PersistentStoreService.remoteSetAtPath(
        `tenants/${tenantId}/invites/${normalizedEmail}`,
        inviteRecord
      );
      PersistentStoreService.setCacheOnly(
        COL_INVITES,
        getInviteKey(tenantId, normalizedEmail),
        inviteRecord
      );

      await this.syncMemberToStaffCollectionAsync(tenantId, inviteRecord);

      return {
        ...inviteRecord,
        status: initialStatus === "suspended" ? "suspended" : "invited",
        isPendingInvite: true,
      };
    }

    // Offline unit test mode
    const existingLocal = this.listTenantMembers(tenantId).find(
      (m) => (m.email || "").toLowerCase().trim() === normalizedEmail
    );
    if (existingLocal) {
      if (!canModifyTargetMember(actorMembership.role, existingLocal.role, false)) {
        throw new ForbiddenError(
          "Doar un Administrator poate modifica un membru cu rol de Administrator."
        );
      }
      const updatedLocal: TenantMembershipRecord = normalizeMemberProfileFields({
        ...existingLocal,
        name: cleanName || existingLocal.name,
        firstName: cleanFirstName,
        lastName: cleanLastName,
        phone: cleanPhone || existingLocal.phone || "",
        startDate: cleanStartDate || existingLocal.startDate || "",
        endDate: cleanEndDate || existingLocal.endDate || "",
        role: canonicalInputRole,
        status: initialStatus,
        permissions: defaultPermissionsForRole(canonicalInputRole),
        updatedAt: now,
      });
      this.setMembership(updatedLocal);
      await this.syncMemberToStaffCollectionAsync(tenantId, updatedLocal);
      return { ...updatedLocal, isPendingInvite: false };
    }

    const localInvite: TenantMembershipRecord & {
      invitePending: boolean;
      invitedBy: string;
      invitedByEmail: string;
    } = normalizeMemberProfileFields({
      id: normalizedEmail,
      tenantId,
      userId: normalizedEmail,
      email: normalizedEmail,
      name: cleanName,
      firstName: cleanFirstName,
      lastName: cleanLastName,
      phone: cleanPhone,
      startDate: cleanStartDate,
      endDate: cleanEndDate,
      role: canonicalInputRole,
      status: initialStatus,
      invitePending: true,
      invitedBy: actorMembership.userId,
      invitedByEmail: actorMembership.email || "",
      authVersion: 1,
      permissions: defaultPermissionsForRole(canonicalInputRole),
      createdAt: now,
      updatedAt: now,
    });
    PersistentStoreService.set(COL_INVITES, getInviteKey(tenantId, normalizedEmail), localInvite);
    await this.syncMemberToStaffCollectionAsync(tenantId, localInvite);
    return {
      ...localInvite,
      status: initialStatus === "suspended" ? "suspended" : "invited",
      isPendingInvite: true,
    };
  }

  /**
   * Cancels / deletes a pending email invitation from `/tenants/{tenantId}/invites/{email}`.
   */
  public static async revokeInviteAsync(
    actorMembership: TenantMembershipRecord,
    rawEmail: string
  ): Promise<boolean> {
    if (!canManageAgencyMembersRole(actorMembership.role)) {
      throw new ForbiddenError("Nu aveți permisiunea de a anula invitațiile.");
    }

    const normalizedEmail = decodeURIComponent(String(rawEmail || "")).toLowerCase().trim();
    if (!normalizedEmail || !normalizedEmail.includes("@") || normalizedEmail.includes("/")) {
      throw new AppError({
        message: "Adresa de email pentru invitație nu este validă.",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      });
    }

    const tenantId = actorMembership.tenantId;
    const isRemote =
      process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured();

    if (isRemote) {
      const existingInvite = await PersistentStoreService.remoteGetAtPath<TenantMembershipRecord>(
        `tenants/${tenantId}/invites/${normalizedEmail}`,
        { silentOnStatuses: [403, 404] }
      ).catch(() => null);
      if (existingInvite && !canModifyTargetMember(actorMembership.role, existingInvite.role, false)) {
        throw new ForbiddenError("Doar un Administrator poate anula o invitație de Administrator.");
      }
      await PersistentStoreService.remoteDeleteAtPath(
        `tenants/${tenantId}/invites/${normalizedEmail}`
      );
      PersistentStoreService.deleteCacheOnly(COL_INVITES, getInviteKey(tenantId, normalizedEmail));
      return true;
    }

    const localInvite = PersistentStoreService.get<TenantMembershipRecord>(
      COL_INVITES,
      getInviteKey(tenantId, normalizedEmail)
    );
    if (localInvite && !canModifyTargetMember(actorMembership.role, localInvite.role, false)) {
      throw new ForbiddenError("Doar un Administrator poate anula o invitație de Administrator.");
    }

    return PersistentStoreService.delete(COL_INVITES, getInviteKey(tenantId, normalizedEmail));
  }
}
