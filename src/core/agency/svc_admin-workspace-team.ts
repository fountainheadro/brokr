import { updateProfile } from "firebase/auth";
import { auth } from "../../lib/firebase";
import { getApiAuthHeaders } from "../../lib/apiAuth";
import { clientDataHub } from "../crm/svc_client-data-hub";
import { emitCrmCollectionUpdated } from "../crm/svc_crm-client";
import { normalizeUserRole } from "../tenancy/svc_rbac";
import type {
  TenantMemberContractRef,
  TenantMembershipStatus,
  UserRole,
} from "../tenancy/typ_tenant-context";
import { splitMemberFullName } from "../../utils/userProfileSync";

export interface AdminTeamMember {
  id: string;
  userId: string;
  staffId?: string;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  photoURL: string;
  role: UserRole;
  status: TenantMembershipStatus;
  startDate: string;
  endDate: string;
  contractType: string;
  contractFileUrl: string;
  contractFileKey: string;
  contractFileName: string;
  contractIds: TenantMemberContractRef[];
  commissionType: string;
  commissionValue: string;
  commissionNotes: string;
  isPendingInvite?: boolean;
  invitedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminTeamMemberPatch {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  photoURL?: string;
  role?: UserRole;
  status?: TenantMembershipStatus;
  startDate?: string;
  endDate?: string;
  contractType?: string;
  contractFileUrl?: string;
  contractFileKey?: string;
  contractFileName?: string;
  contractIds?: TenantMemberContractRef[];
  commissionType?: string;
  commissionValue?: string;
  commissionNotes?: string;
}

export const ADMINISTRATIV_TEAM_ROUTE_TO_ROLE: Record<string, UserRole> = {
  "echipa-call-center": "call_center",
  "echipa-agenti": "agent",
  "echipa-back-office": "back_office",
  "echipa-management": "manager",
  "echipa-administratori": "administrator",
};

/** Maps an Administrativ team sidebar route ID to its corresponding RBAC user role. */
export function resolveAdminTeamRoleFromRouteId(routeId: string): UserRole | null {
  return ADMINISTRATIV_TEAM_ROUTE_TO_ROLE[routeId] || null;
}

async function buildTenantAuthHeaders(includeJson = true): Promise<Record<string, string>> {
  return getApiAuthHeaders(includeJson ? { "Content-Type": "application/json" } : {});
}

/** Normalizes raw `/api/tenant/members` payloads into a strict `AdminTeamMember` record. */
export function normalizeAdminTeamMember(raw: any): AdminTeamMember {
  const fullName = String(raw?.name || "").trim();
  const split = splitMemberFullName(fullName);
  const firstName = String(raw?.firstName || "").trim() || split.firstName;
  const lastName =
    String(raw?.firstName || "").trim() || String(raw?.lastName || "").trim()
      ? String(raw?.lastName || "").trim()
      : split.lastName;
  const joinedName = [firstName, lastName].filter(Boolean).join(" ") || fullName || String(raw?.email || "");

  return {
    id: String(raw?.id || raw?.userId || raw?.email || ""),
    userId: String(raw?.userId || raw?.id || raw?.email || ""),
    staffId: String(raw?.staffId || "").trim(),
    name: joinedName,
    firstName,
    lastName,
    email: String(raw?.email || "").trim(),
    phone: String(raw?.phone || "").trim(),
    photoURL: String(raw?.photoURL || "").trim(),
    role: normalizeUserRole(raw?.role),
    status: (raw?.status || "active") as TenantMembershipStatus,
    startDate: String(raw?.startDate || "").trim(),
    endDate: String(raw?.endDate || "").trim(),
    contractType: String(raw?.contractType || "").trim(),
    contractFileUrl: String(raw?.contractFileUrl || "").trim(),
    contractFileKey: String(raw?.contractFileKey || "").trim(),
    contractFileName: String(raw?.contractFileName || "").trim(),
    contractIds: Array.isArray(raw?.contractIds) ? raw.contractIds : [],
    commissionType: String(raw?.commissionType || "").trim(),
    commissionValue: String(raw?.commissionValue || "").trim(),
    commissionNotes: String(raw?.commissionNotes || "").trim(),
    isPendingInvite: Boolean(raw?.isPendingInvite),
    invitedByEmail: raw?.invitedByEmail ? String(raw.invitedByEmail) : undefined,
    createdAt: raw?.createdAt ? String(raw.createdAt) : undefined,
    updatedAt: raw?.updatedAt ? String(raw.updatedAt) : undefined,
  };
}

/** Invalidates cached user/staff collections and notifies open views of a member update. */
export function broadcastAdminTeamMemberChange(updated?: Partial<AdminTeamMember>): void {
  clientDataHub.invalidateCollection("users");
  clientDataHub.invalidateCollection("staff");
  clientDataHub.invalidateCollection("personal");
  emitCrmCollectionUpdated("users");
  emitCrmCollectionUpdated("staff");
  emitCrmCollectionUpdated("personal");
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("brokr:member-updated", { detail: updated }));
  }
}

/** Fetches all active, suspended, and pending team members for the active tenant. */
export async function fetchAdminTeamMembers(): Promise<AdminTeamMember[]> {
  const headers = await buildTenantAuthHeaders(false);
  const res = await fetch("/api/tenant/members?includeAll=true", {
    headers,
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error?.message || "Nu s-a putut încărca lista membrilor.");
  }
  const rows = Array.isArray(json.data) ? json.data : [];
  return rows.map(normalizeAdminTeamMember);
}

/** Persists profile, contract, and commission updates for a tenant member. */
export async function saveAdminTeamMemberProfile(
  member: AdminTeamMember,
  patch: AdminTeamMemberPatch,
  currentUserId?: string
): Promise<AdminTeamMember> {
  const targetKey = member.userId || member.id || member.email;
  const headers = await buildTenantAuthHeaders(true);

  const payload = {
    firstName: patch.firstName !== undefined ? patch.firstName.trim() : member.firstName,
    lastName: patch.lastName !== undefined ? patch.lastName.trim() : member.lastName,
    email: (patch.email !== undefined ? patch.email : member.email).trim().toLowerCase(),
    phone: patch.phone !== undefined ? patch.phone.trim() : member.phone,
    photoURL: patch.photoURL !== undefined ? patch.photoURL.trim() : member.photoURL,
    role: patch.role ?? member.role,
    status: patch.status ?? member.status,
    startDate: patch.startDate !== undefined ? patch.startDate.trim() : member.startDate,
    endDate: patch.endDate !== undefined ? patch.endDate.trim() : member.endDate,
    contractType: patch.contractType !== undefined ? patch.contractType.trim() : member.contractType,
    contractFileUrl:
      patch.contractFileUrl !== undefined ? patch.contractFileUrl.trim() : member.contractFileUrl,
    contractFileKey:
      patch.contractFileKey !== undefined ? patch.contractFileKey.trim() : member.contractFileKey,
    contractFileName:
      patch.contractFileName !== undefined ? patch.contractFileName.trim() : member.contractFileName,
    contractIds: patch.contractIds !== undefined ? patch.contractIds : member.contractIds,
    commissionType:
      patch.commissionType !== undefined ? patch.commissionType.trim() : member.commissionType,
    commissionValue:
      patch.commissionValue !== undefined ? patch.commissionValue.trim() : member.commissionValue,
    commissionNotes:
      patch.commissionNotes !== undefined ? patch.commissionNotes.trim() : member.commissionNotes,
  };

  const res = await fetch(`/api/tenant/members/${encodeURIComponent(targetKey)}`, {
    method: "PUT",
    headers,
    cache: "no-store",
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success || !json?.data) {
    throw new Error(json?.error?.message || "Nu s-au putut salva modificările membrului.");
  }

  const updated = normalizeAdminTeamMember(json.data);

  const isSelf = Boolean(currentUserId) && updated.userId === currentUserId;
  if (isSelf && auth.currentUser && updated.name && auth.currentUser.displayName !== updated.name) {
    void updateProfile(auth.currentUser, { displayName: updated.name }).catch(() => {});
  }

  broadcastAdminTeamMemberChange(updated);
  return updated;
}

/** Toggles a member's account status between `active` and `suspended`. */
export async function toggleSuspendAdminTeamMember(
  member: AdminTeamMember
): Promise<AdminTeamMember> {
  const nextStatus: TenantMembershipStatus =
    member.status === "suspended" ? "active" : "suspended";

  if (member.isPendingInvite) {
    return saveAdminTeamMemberProfile(member, { status: nextStatus });
  }

  const headers = await buildTenantAuthHeaders(true);
  const res = await fetch(`/api/tenant/members/${encodeURIComponent(member.userId)}/status`, {
    method: "POST",
    headers,
    cache: "no-store",
    body: JSON.stringify({ newStatus: nextStatus }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error?.message || "Nu s-a putut actualiza starea contului.");
  }

  const updated: AdminTeamMember = {
    ...member,
    status: nextStatus,
    updatedAt: new Date().toISOString(),
  };
  broadcastAdminTeamMemberChange(updated);
  return updated;
}

/** Removes a member or revokes a pending team invitation from the active tenant. */
export async function deleteAdminTeamMember(member: AdminTeamMember): Promise<void> {
  const headers = await buildTenantAuthHeaders(false);
  const endpoint = member.isPendingInvite
    ? `/api/tenant/members/invites/${encodeURIComponent(member.email)}`
    : `/api/tenant/members/${encodeURIComponent(member.userId || member.id || member.email)}`;

  const res = await fetch(endpoint, {
    method: "DELETE",
    headers,
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error?.message || "Nu s-a putut șterge membrul din echipă.");
  }
  broadcastAdminTeamMemberChange();
}

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Nu s-a putut citi fișierul imagine."));
    reader.readAsDataURL(file);
  });
}

/** Uploads a member profile photo (up to 8 MB) and returns the stored public URL. */
export async function uploadAdminTeamMemberPhoto(
  member: AdminTeamMember,
  file: File
): Promise<string> {
  if (file.size > 8 * 1024 * 1024) {
    throw new Error("Fotografia depășește limita maximă de 8 MB.");
  }
  const dataUrl = await readImageAsDataUrl(file);
  const headers = await buildTenantAuthHeaders(true);
  const targetKey = member.userId || member.id || member.email;

  const res = await fetch(`/api/tenant/members/${encodeURIComponent(targetKey)}/photo`, {
    method: "POST",
    headers,
    body: JSON.stringify({ dataUrl }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success || !json?.data?.url) {
    throw new Error(json?.error?.message || "Încărcarea fotografiei a eșuat.");
  }
  return String(json.data.url);
}
