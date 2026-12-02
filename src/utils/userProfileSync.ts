import type {
  TenantContext,
  TenantMembershipRecord,
  TenantMembershipStatus,
  TenantRecord,
  UserRole,
} from "../core/tenancy/typ_tenant-context";

export const ROLE_DISPLAY_LABELS: Record<UserRole, string> = {
  agency_owner: "Proprietar Agenție",
  agency_admin: "Administrator Agenție",
  manager: "Manager Echipă",
  agent: "Agent / Broker",
  assistant: "Asistent Imobiliar",
};

export const STATUS_DISPLAY_LABELS: Record<TenantMembershipStatus, string> = {
  active: "Activ",
  invited: "Invitat (în așteptare)",
  suspended: "Suspendat",
  revoked: "Revocat",
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function getRoleDisplayLabel(role?: string | null): string {
  if (!role) return "Agent / Broker";
  return ROLE_DISPLAY_LABELS[role as UserRole] || role.replace(/_/g, " ");
}

export function getStatusDisplayLabel(status?: string | null): string {
  if (!status) return "Activ";
  return STATUS_DISPLAY_LABELS[status as TenantMembershipStatus] || status;
}

export function getBucharestTodayIsoDate(): string {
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

export function isMemberEndDateExpired(endDate?: string | null): boolean {
  const trimmed = String(endDate || "").trim();
  if (!trimmed || !ISO_DATE_RE.test(trimmed)) return false;
  return getBucharestTodayIsoDate() > trimmed;
}

export function formatIsoDateRo(isoDate?: string | null): string {
  const trimmed = String(isoDate || "").trim();
  if (!trimmed) return "";
  if (ISO_DATE_RE.test(trimmed)) {
    const [year, month, day] = trimmed.split("-");
    return `${day}.${month}.${year}`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  return parsed.toLocaleDateString("ro-RO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function splitMemberFullName(fullName?: string | null): {
  firstName: string;
  lastName: string;
} {
  const cleaned = String(fullName || "").trim().replace(/\s+/g, " ");
  if (!cleaned) return { firstName: "", lastName: "" };
  const parts = cleaned.split(" ");
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export interface SyncedUserProfile {
  uid: string;
  fullName: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: UserRole;
  roleLabel: string;
  status: TenantMembershipStatus;
  statusLabel: string;
  agencyName: string;
  startDate: string;
  endDate: string;
  photoURL: string | null;
}

/**
 * Resolves the authenticated user's live profile strictly prioritizing the authoritative
 * Agency Admin ("Echipă & Roluri") membership record over Firebase Auth defaults.
 */
export function resolveSyncedCurrentUserProfile(params: {
  user?: {
    uid?: string | null;
    email?: string | null;
    displayName?: string | null;
    photoURL?: string | null;
  } | null;
  tenantContext?: TenantContext | null;
  membership?: TenantMembershipRecord | null;
  tenant?: TenantRecord | null;
}): SyncedUserProfile {
  const { user, tenantContext, membership, tenant } = params;

  const email = (
    membership?.email ||
    tenantContext?.userEmail ||
    user?.email ||
    ""
  ).trim();

  const firstFromRecord = (
    membership?.firstName ||
    tenantContext?.userFirstName ||
    ""
  ).trim();
  const lastFromRecord = (
    membership?.lastName ||
    tenantContext?.userLastName ||
    ""
  ).trim();

  const combinedFromParts = [firstFromRecord, lastFromRecord]
    .filter(Boolean)
    .join(" ");

  const fullName =
    combinedFromParts ||
    (membership?.name || "").trim() ||
    (tenantContext?.userName || "").trim() ||
    (user?.displayName || "").trim() ||
    (email ? email.split("@")[0] : "") ||
    "Utilizator";

  const split = splitMemberFullName(fullName);
  const firstName = firstFromRecord || split.firstName;
  const lastName = firstFromRecord || lastFromRecord ? lastFromRecord : split.lastName;

  const phone = (membership?.phone || tenantContext?.userPhone || "").trim();
  const role: UserRole = membership?.role || tenantContext?.role || "agent";
  const status: TenantMembershipStatus =
    membership?.status || tenantContext?.membershipStatus || "active";
  const startDate = (
    membership?.startDate ||
    tenantContext?.userStartDate ||
    ""
  ).trim();
  const endDate = (
    membership?.endDate ||
    tenantContext?.userEndDate ||
    ""
  ).trim();
  const agencyName =
    (tenant?.branding?.agencyName || "").trim() ||
    (tenant?.name || "").trim() ||
    (tenantContext?.tenantName || "").trim() ||
    "brokr.";

  return {
    uid: user?.uid || tenantContext?.userId || membership?.userId || "",
    fullName,
    firstName,
    lastName,
    email,
    phone,
    role,
    roleLabel: getRoleDisplayLabel(role),
    status,
    statusLabel: getStatusDisplayLabel(status),
    agencyName,
    startDate,
    endDate,
    photoURL: user?.photoURL || null,
  };
}
