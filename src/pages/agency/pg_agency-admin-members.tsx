import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import { collection, onSnapshot } from "firebase/firestore";
import { CmpAgencyAdminLayout } from "../../ui/agency/cmp_agency-admin-layout";
import {
  AtmSortableTh,
  compareTableValues,
  toggleTableSort,
  type TableSortState,
} from "../../ui/atoms/common/atm_sortable-th";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import { auth, db } from "../../lib/firebase";
import { clientDataHub } from "../../core/crm/svc_client-data-hub";
import { emitCrmCollectionUpdated } from "../../core/crm/svc_crm-client";
import {
  UserPlus,
  Shield,
  MoreVertical,
  Trash2,
  Ban,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Calendar,
  Users,
} from "lucide-react";
import { MolEmptyState } from "../../ui/molecules/common/mol_empty-state";
import { VirtualizedTbody } from "../../components/VirtualizedList";
import { OrgDrawerBase } from "../../ui/organisms/common/org_drawer-base";
import {
  STATUS_DISPLAY_LABELS,
  formatIsoDateRo,
  isMemberEndDateExpired,
} from "../../utils/userProfileSync";
import type { UserRole } from "../../core/tenancy/typ_tenant-context";
import {
  ROLE_DISPLAY_LABELS,
  ROLE_DESCRIPTIONS,
  normalizeUserRole,
  canModifyTargetMember,
  getAssignableRolesForActor,
} from "../../core/tenancy/svc_rbac";

interface MemberItem {
  id: string;
  userId: string;
  name: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  email: string;
  role: UserRole;
  status: "active" | "invited" | "suspended" | "revoked";
  startDate?: string;
  endDate?: string;
  isPendingInvite?: boolean;
  invitedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

const ROLE_LABELS: Record<string, string> = ROLE_DISPLAY_LABELS;
const STATUS_LABELS: Record<string, string> = STATUS_DISPLAY_LABELS;

async function buildTenantAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    const idToken = await currentUser.getIdToken();
    headers.Authorization = `Bearer ${idToken}`;
  }
  if (typeof localStorage !== "undefined") {
    const previewToken = localStorage.getItem("brokr_preview_token");
    if (previewToken) {
      headers["x-preview-token"] = previewToken;
    }
  }
  return headers;
}

function broadcastMemberChange(updatedMember?: Partial<MemberItem>) {
  clientDataHub.invalidateCollection("users");
  clientDataHub.invalidateCollection("staff");
  clientDataHub.invalidateCollection("personal");
  emitCrmCollectionUpdated("users");
  emitCrmCollectionUpdated("staff");
  emitCrmCollectionUpdated("personal");
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("brokr:member-updated", { detail: updatedMember }));
  }
}

function isSyntheticMemberId(id?: string | null): boolean {
  const raw = String(id || "").trim();
  if (!raw) return true;
  return (
    raw.startsWith("usr_") ||
    raw.startsWith("mem_") ||
    raw.startsWith("mock_") ||
    raw.includes("@") ||
    raw.includes("::")
  );
}

function getMemberTimestampMs(item?: { updatedAt?: string; createdAt?: string } | null): number {
  if (!item) return 0;
  const parsed = Date.parse(item.updatedAt || item.createdAt || "");
  return Number.isNaN(parsed) ? 0 : parsed;
}

function mergeUpdatedMemberIntoList(list: MemberItem[], updated: MemberItem): MemberItem[] {
  const updatedEmail = (updated.email || "").toLowerCase().trim();
  const idx = list.findIndex(
    (m) =>
      (updated.userId && m.userId === updated.userId) ||
      (updated.id && m.id === updated.id) ||
      (Boolean(updatedEmail) && m.email.toLowerCase().trim() === updatedEmail)
  );
  const normalizedUpdated: MemberItem = {
    ...updated,
    role: normalizeUserRole(updated.role),
  };
  if (idx === -1) {
    return list;
  }
  const existing = list[idx];
  const existingTs = getMemberTimestampMs(existing);
  const updatedTs = getMemberTimestampMs(normalizedUpdated);
  if (existingTs > 0 && updatedTs > 0 && existingTs > updatedTs) {
    return list;
  }
  const copy = [...list];
  copy[idx] = { ...existing, ...normalizedUpdated };
  return copy;
}

export const PgAgencyAdminMembers: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { tenantContext, previewSession } = useTenantContext();

  const [members, setMembers] = useState<MemberItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const recentUpdatedMemberRef = useRef<MemberItem | null>(null);

  const [isInviteModalOpen, setIsInviteModalOpen] = useState<boolean>(false);
  const [inviteFirstName, setInviteFirstName] = useState<string>("");
  const [inviteLastName, setInviteLastName] = useState<string>("");
  const [invitePhone, setInvitePhone] = useState<string>("");
  const [inviteEmail, setInviteEmail] = useState<string>("");
  const [inviteRole, setInviteRole] = useState<MemberItem["role"]>("agent");
  const [inviteStartDate, setInviteStartDate] = useState<string>("");
  const [inviteEndDate, setInviteEndDate] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [sortState, setSortState] = useState<
    TableSortState<"name" | "phone" | "email" | "role" | "period" | "status"> | null
  >(null);

  const sortedMembers = useMemo(() => {
    if (!sortState) return members;
    const { key, direction } = sortState;
    return [...members].sort((a, b) => {
      switch (key) {
        case "name":
          return compareTableValues(a.name, b.name, direction);
        case "phone":
          return compareTableValues(a.phone || "", b.phone || "", direction);
        case "email":
          return compareTableValues(a.email, b.email, direction);
        case "role":
          return compareTableValues(ROLE_LABELS[a.role] || a.role, ROLE_LABELS[b.role] || b.role, direction);
        case "period":
          return compareTableValues(a.startDate || a.endDate || "", b.startDate || b.endDate || "", direction);
        case "status":
          return compareTableValues(
            STATUS_LABELS[a.status] || a.status,
            STATUS_LABELS[b.status] || b.status,
            direction
          );
        default:
          return 0;
      }
    });
  }, [members, sortState]);

  const handleSort = (key: "name" | "phone" | "email" | "role" | "period" | "status") => {
    setSortState((prev) => toggleTableSort(prev, key));
  };

  const assignableRoles = useMemo(
    () => getAssignableRolesForActor(tenantContext?.role),
    [tenantContext?.role]
  );
  const currentUserEmail = (tenantContext?.userEmail || auth.currentUser?.email || "").toLowerCase();
  const currentUserId = tenantContext?.userId || auth.currentUser?.uid || "";

  const fetchMembers = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setIsLoading(true);
    }
    setLoadError(null);
    try {
      const headers = await buildTenantAuthHeaders();
      const res = await fetch("/api/tenant/members?includeAll=true", {
        headers,
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Nu s-a putut încărca lista membrilor.");
      }
      let list: MemberItem[] = Array.isArray(json.data)
        ? json.data.map((item: any) => ({
            ...item,
            role: normalizeUserRole(item?.role),
          }))
        : [];
      if (recentUpdatedMemberRef.current) {
        list = mergeUpdatedMemberIntoList(list, recentUpdatedMemberRef.current);
      }
      setMembers(list);
    } catch (err: any) {
      setLoadError(err?.message || "Eroare la încărcarea echipei din baza de date.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const navState = location.state as { updatedMember?: MemberItem } | null;
    const updated = navState?.updatedMember;
    if (updated && (updated.userId || updated.id || updated.email)) {
      recentUpdatedMemberRef.current = updated;
      setMembers((prev) => mergeUpdatedMemberIntoList(prev, updated));
    }
  }, [location.state]);

  useEffect(() => {
    if (tenantContext?.tenantId) {
      void fetchMembers();
    }
  }, [tenantContext?.tenantId, fetchMembers]);

  // Real-time Firestore listener so team changes reflect automatically with zero manual refresh
  useEffect(() => {
    const activeTenantId = tenantContext?.tenantId;
    if (!activeTenantId || previewSession || !auth.currentUser) return;

    let liveUsers: MemberItem[] = [];
    let liveInvites: MemberItem[] = [];
    let hasUsersSnapshot = false;

    const reconcileLiveSnapshots = () => {
      if (!hasUsersSnapshot) return;
      const byEmail = new Map<string, MemberItem>();
      for (const u of liveUsers) {
        const emailKey = (u.email || u.userId || u.id).toLowerCase().trim();
        if (!emailKey) continue;
        const existing = byEmail.get(emailKey);
        if (!existing) {
          byEmail.set(emailKey, u);
          continue;
        }
        const existingSyn = isSyntheticMemberId(existing.userId);
        const nextSyn = isSyntheticMemberId(u.userId);
        if (existingSyn !== nextSyn) {
          if (!nextSyn) byEmail.set(emailKey, u);
        } else if (getMemberTimestampMs(u) >= getMemberTimestampMs(existing)) {
          byEmail.set(emailKey, u);
        }
      }

      for (const inv of liveInvites) {
        const emailKey = (inv.email || inv.id || "").toLowerCase().trim();
        if (!emailKey || byEmail.has(emailKey)) continue;
        byEmail.set(emailKey, inv);
      }

      if (byEmail.size === 0) return;

      setMembers((prev) => {
        const mergedMap = new Map<string, MemberItem>();
        // Keep any existing server-provided entries not yet in Firestore, then overwrite with live Firestore docs
        for (const item of prev) {
          const emailKey = (item.email || item.userId || item.id).toLowerCase().trim();
          if (emailKey) mergedMap.set(emailKey, item);
        }
        // Remove stale entries that were deleted from Firestore users/invites
        for (const [key, existing] of mergedMap.entries()) {
          if (!byEmail.has(key) && !isSyntheticMemberId(existing.userId)) {
            mergedMap.delete(key);
          }
        }
        for (const [key, liveItem] of byEmail.entries()) {
          mergedMap.set(key, liveItem);
        }
        let result = Array.from(mergedMap.values());
        if (recentUpdatedMemberRef.current) {
          result = mergeUpdatedMemberIntoList(result, recentUpdatedMemberRef.current);
        }
        return result;
      });
      setIsLoading(false);
    };

    let unsubUsers: (() => void) | null = null;
    let unsubInvites: (() => void) | null = null;

    unsubUsers = onSnapshot(
      collection(db, "tenants", activeTenantId, "users"),
      (snap) => {
        hasUsersSnapshot = true;
        liveUsers = snap.docs.map((d) => {
          const data = d.data() as Record<string, any>;
          const first = String(data.firstName || "").trim();
          const last = String(data.lastName || "").trim();
          const email = String(data.email || "").trim().toLowerCase();
          const combined = [first, last].filter(Boolean).join(" ");
          const name = combined || String(data.name || "").trim() || email;
          return {
            id: d.id,
            userId: d.id,
            name,
            firstName: first,
            lastName: last,
            phone: String(data.phone || "").trim(),
            email,
            role: normalizeUserRole(data.role),
            status: (data.status || "active") as MemberItem["status"],
            startDate: String(data.startDate || "").trim(),
            endDate: String(data.endDate || "").trim(),
            isPendingInvite: false,
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        });
        reconcileLiveSnapshots();
      },
      () => {
        unsubUsers = null;
      }
    );

    unsubInvites = onSnapshot(
      collection(db, "tenants", activeTenantId, "invites"),
      (snap) => {
        liveInvites = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, any>;
            const email = String(data.email || d.id || "").trim().toLowerCase();
            if (!email || !email.includes("@")) return null;
            const first = String(data.firstName || "").trim();
            const last = String(data.lastName || "").trim();
            const combined = [first, last].filter(Boolean).join(" ");
            const name = combined || String(data.name || "").trim() || email.split("@")[0];
            const rawStatus = String(data.status || "active");
            return {
              id: email,
              userId: email,
              name,
              firstName: first,
              lastName: last,
              phone: String(data.phone || "").trim(),
              email,
              role: normalizeUserRole(data.role),
              status: (rawStatus === "suspended" || rawStatus === "revoked"
                ? rawStatus
                : "invited") as MemberItem["status"],
              startDate: String(data.startDate || "").trim(),
              endDate: String(data.endDate || "").trim(),
              isPendingInvite: true,
              invitedByEmail: data.invitedByEmail,
              createdAt: data.createdAt,
              updatedAt: data.updatedAt,
            } as MemberItem;
          })
          .filter((item): item is MemberItem => Boolean(item));
        reconcileLiveSnapshots();
      },
      () => {
        unsubInvites = null;
      }
    );

    return () => {
      const fnUsers = unsubUsers;
      const fnInvites = unsubInvites;
      unsubUsers = null;
      unsubInvites = null;
      try {
        fnUsers?.();
      } catch {
        // ignore cleanup errors
      }
      try {
        fnInvites?.();
      } catch {
        // ignore cleanup errors
      }
    };
  }, [tenantContext?.tenantId, previewSession]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleMemberUpdated = (event: Event) => {
      const updated = (event as CustomEvent<MemberItem | undefined>)?.detail;
      if (updated && (updated.userId || updated.id || updated.email)) {
        recentUpdatedMemberRef.current = updated;
        setMembers((prev) => mergeUpdatedMemberIntoList(prev, updated));
      }
    };
    window.addEventListener("brokr:member-updated", handleMemberUpdated);
    return () => {
      window.removeEventListener("brokr:member-updated", handleMemberUpdated);
    };
  }, []);

  // Close row action dropdown on outside click
  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [openMenuId]);

  const openEditPage = (member: MemberItem) => {
    setOpenMenuId(null);
    const targetKey = member.userId || member.email || member.id;
    navigate(`/agency/admin/members/${encodeURIComponent(targetKey)}`, {
      state: { member },
    });
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = inviteEmail.trim().toLowerCase();
    if (!email) return;

    const cleanFirst = inviteFirstName.trim();
    const cleanLast = inviteLastName.trim();
    const cleanName = [cleanFirst, cleanLast].filter(Boolean).join(" ") || email.split("@")[0];

    if (inviteStartDate && inviteEndDate && inviteEndDate < inviteStartDate) {
      const msg = "Data de încetare nu poate fi anterioară datei de început.";
      setSubmitError(msg);
      toast.error(msg);
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const headers = await buildTenantAuthHeaders();
      const res = await fetch("/api/tenant/members/invite", {
        method: "POST",
        headers,
        body: JSON.stringify({
          email,
          name: cleanName,
          firstName: cleanFirst,
          lastName: cleanLast,
          phone: invitePhone.trim(),
          startDate: inviteStartDate.trim(),
          endDate: inviteEndDate.trim(),
          role: inviteRole,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Nu s-a putut salva invitația în baza de date.");
      }

      toast.success(`Invitația pentru ${email} a fost salvată în baza de date.`);
      setInviteFirstName("");
      setInviteLastName("");
      setInvitePhone("");
      setInviteEmail("");
      setInviteStartDate("");
      setInviteEndDate("");
      setInviteRole("agent");
      setIsInviteModalOpen(false);
      broadcastMemberChange();
      await fetchMembers();
    } catch (err: any) {
      const msg = err?.message || "Eroare la trimiterea invitației.";
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRoleChange = async (member: MemberItem, newRole: MemberItem["role"]) => {
    setBusyRowId(member.id);
    setOpenMenuId(null);
    try {
      const headers = await buildTenantAuthHeaders();
      if (member.isPendingInvite || member.status === "invited") {
        const res = await fetch("/api/tenant/members/invite", {
          method: "POST",
          headers,
          body: JSON.stringify({
            email: member.email,
            name: member.name,
            firstName: member.firstName || "",
            lastName: member.lastName || "",
            phone: member.phone || "",
            startDate: member.startDate || "",
            endDate: member.endDate || "",
            role: newRole,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json?.error?.message || "Nu s-a putut actualiza rolul invitației.");
        }
      } else {
        const res = await fetch(`/api/tenant/members/${encodeURIComponent(member.userId)}/role`, {
          method: "POST",
          headers,
          body: JSON.stringify({ newRole }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json?.error?.message || "Nu s-a putut actualiza rolul membrului.");
        }
      }
      toast.success(`Rol actualizat pentru ${member.name}.`);
      broadcastMemberChange();
      await fetchMembers();
    } catch (err: any) {
      toast.error(err?.message || "Eroare la actualizarea rolului.");
    } finally {
      setBusyRowId(null);
    }
  };

  const handleToggleStatus = async (member: MemberItem) => {
    setBusyRowId(member.id);
    setOpenMenuId(null);
    const nextStatus = member.status === "suspended" ? "active" : "suspended";
    try {
      const headers = await buildTenantAuthHeaders();
      const res = await fetch(`/api/tenant/members/${encodeURIComponent(member.userId)}/status`, {
        method: "POST",
        headers,
        body: JSON.stringify({ newStatus: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Nu s-a putut actualiza starea membrului.");
      }
      toast.success(
        nextStatus === "suspended"
          ? `Contul ${member.name} a fost suspendat.`
          : `Contul ${member.name} a fost reactivat.`
      );
      broadcastMemberChange();
      await fetchMembers();
    } catch (err: any) {
      toast.error(err?.message || "Eroare la modificarea stării contului.");
    } finally {
      setBusyRowId(null);
    }
  };

  const handleRevokeInvite = async (member: MemberItem) => {
    setBusyRowId(member.id);
    setOpenMenuId(null);
    try {
      const headers = await buildTenantAuthHeaders();
      const res = await fetch(`/api/tenant/members/invites/${encodeURIComponent(member.email)}`, {
        method: "DELETE",
        headers,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Nu s-a putut anula invitația.");
      }
      toast.success(`Invitația pentru ${member.email} a fost anulată.`);
      broadcastMemberChange();
      await fetchMembers();
    } catch (err: any) {
      toast.error(err?.message || "Eroare la anularea invitației.");
    } finally {
      setBusyRowId(null);
    }
  };

  return (
    <CmpAgencyAdminLayout title="Echipă">
      <div className="max-w-6xl mx-auto space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy">
              Membrii Agenției ({members.length})
            </h2>
            <p className="text-[13px] sm:text-xs text-gray-500 mt-0.5">
              Configurați membrii echipei și rolurile acestora (Administrator, Manager, Agent, Call Center, Back Office).
              Datele de contact și rolurile sunt sincronizate automat în tot CRM-ul.
            </p>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => {
                setSubmitError(null);
                setIsInviteModalOpen(true);
              }}
              title="Invită Membru Nou"
              aria-label="Invită Membru Nou"
              className="h-[44px] sm:h-8 w-[44px] sm:w-auto px-0 sm:px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md font-semibold text-[13px] sm:text-xs inline-flex items-center justify-center sm:gap-2 shadow-xs transition-colors cursor-pointer shrink-0"
            >
              <UserPlus size={13} className="text-brand-gold" />
              <span className="hidden sm:inline">Invită Membru Nou</span>
            </button>
          </div>
        </div>

        {loadError && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[13px] sm:text-xs">
            <AlertCircle size={14} className="shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        {/* Members Table (ContactsView anatomy) */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-visible shadow-xs">
          <table className="w-full table-auto text-left border-collapse text-[13px] sm:text-xs">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                <AtmSortableTh label="Utilizator" sortKey="name" activeSort={sortState} onSort={handleSort} />
                <AtmSortableTh label="Telefon" sortKey="phone" activeSort={sortState} onSort={handleSort} compact />
                <AtmSortableTh label="Email" sortKey="email" activeSort={sortState} onSort={handleSort} />
                <AtmSortableTh label="Rol Atribuit" sortKey="role" activeSort={sortState} onSort={handleSort} compact />
                <AtmSortableTh label="Perioadă" sortKey="period" activeSort={sortState} onSort={handleSort} compact />
                <AtmSortableTh label="Stare Cont" sortKey="status" activeSort={sortState} onSort={handleSort} compact />
                <th className="py-3 px-4 text-right whitespace-nowrap w-[1%]">Acțiuni</th>
              </tr>
            </thead>
            {isLoading && members.length === 0 ? (
              <tbody>
                <tr>
                  <td colSpan={7} className="py-10 text-center text-gray-500">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 size={14} className="animate-spin" />
                      Se încarcă membrii agenției din baza de date...
                    </span>
                  </td>
                </tr>
              </tbody>
            ) : members.length === 0 ? (
              <tbody>
                <tr>
                  <td colSpan={7}>
                    <MolEmptyState
                      icon={<Users size={20} />}
                      title="Niciun membru momentan"
                      description="Folosește butonul „Invită Membru Nou” pentru a adăuga echipa agenției."
                      compact
                    />
                  </td>
                </tr>
              </tbody>
            ) : (
              <VirtualizedTbody
                items={sortedMembers}
                colSpan={7}
                estimateRowHeight={56}
                getItemKey={(m) => `${m.id}_${m.email}`}
                className="divide-y divide-gray-100"
                renderRow={(m, _idx, rowRef) => {
                  const isSelf =
                    m.userId === currentUserId ||
                    (Boolean(currentUserEmail) && m.email.toLowerCase() === currentUserEmail);
                  const normalizedRole = normalizeUserRole(m.role);
                  const canEditRow = canModifyTargetMember(tenantContext?.role, normalizedRole, isSelf);
                  const canManageRow = !isSelf && canEditRow;
                  const isRowBusy = busyRowId === m.id;
                  const isPending = Boolean(m.isPendingInvite) || m.status === "invited";
                  const endExpired = isMemberEndDateExpired(m.endDate);
                  const effectiveStatus = endExpired && m.status !== "revoked" ? "suspended" : m.status;

                  return (
                    <tr ref={rowRef} className="hover:bg-gray-50/70 transition-colors group">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5 max-w-[230px]">
                          <div className="w-6 h-6 rounded-full bg-gray-100 border border-gray-200 flex items-center justify-center font-semibold text-[12px] sm:text-[10px] text-gray-600 uppercase shrink-0">
                            {(m.name || m.email || "?").charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-gray-900 flex items-center gap-1.5">
                              <span
                                className={isPending ? "truncate" : "table-cell-clamp"}
                                title={m.name}
                              >
                                {m.name}
                              </span>
                              {isSelf && (
                                <span className="text-[12px] sm:text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 border border-gray-200 shrink-0">
                                  Tu
                                </span>
                              )}
                            </div>
                            {isPending && (
                              <div className="text-[12px] sm:text-[10px] text-amber-700 flex items-center gap-1 mt-0.5 truncate">
                                <Mail size={10} className="shrink-0" />
                                <span className="truncate">Acces activ automat la conectarea cu Google</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap w-[1%] text-[13px] sm:text-[11px] text-gray-600 tabular-nums">
                        {m.phone ? (
                          <span className="inline-flex items-center gap-1">
                            <Phone size={10} className="text-gray-400 shrink-0" />
                            <span>{m.phone}</span>
                          </span>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-sans font-normal text-[13px] sm:text-[11px] text-gray-600">
                        <div className="table-cell-clamp max-w-[210px]" title={m.email}>
                          {m.email}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 leading-snug rounded text-[13px] sm:text-[11px] font-normal border ${
                            normalizedRole === "administrator"
                              ? "bg-brand-gold/15 text-brand-navy border-brand-gold/30"
                              : normalizedRole === "manager"
                              ? "bg-brand-navy/10 text-brand-navy border-brand-navy/20"
                              : normalizedRole === "back_office"
                              ? "bg-sky-50 text-sky-700 border-sky-200"
                              : normalizedRole === "call_center"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-gray-100 text-gray-700 border-gray-200"
                          }`}
                        >
                          <Shield size={10} className="shrink-0 text-brand-gold" />
                          <span>{ROLE_LABELS[normalizedRole] || normalizedRole.replace("_", " ")}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap w-[1%] text-[13px] sm:text-[11px] tabular-nums">
                        {m.startDate || m.endDate ? (
                          <div className="flex flex-col gap-0.5">
                            {m.startDate && (
                              <span className="text-gray-600 inline-flex items-center gap-1">
                                <Calendar size={10} className="text-gray-400 shrink-0" />
                                <span>De la {formatIsoDateRo(m.startDate)}</span>
                              </span>
                            )}
                            {m.endDate && (
                              <span
                                className={`inline-flex items-center gap-1 ${
                                  endExpired ? "text-red-600 font-medium" : "text-amber-700"
                                }`}
                              >
                                <Calendar size={10} className="shrink-0" />
                                <span>Până la {formatIsoDateRo(m.endDate)}</span>
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[13px] sm:text-[11px] font-normal ${
                            effectiveStatus === "active"
                              ? "text-emerald-700"
                              : effectiveStatus === "invited"
                              ? "text-amber-600"
                              : "text-red-600"
                          }`}
                        >
                          <span className="w-2 h-2 rounded-full bg-current shrink-0" />
                          <span>{STATUS_LABELS[effectiveStatus] || effectiveStatus}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right relative whitespace-nowrap w-[1%] table-cell-actions">
                        {isRowBusy ? (
                          <Loader2 size={14} className="inline animate-spin text-gray-400" />
                        ) : canEditRow ? (
                          <div
                            className="inline-flex items-center justify-end gap-1 relative"
                            onClick={(ev) => ev.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => openEditPage(m)}
                              className="p-1.5 text-gray-400 hover:text-brand-navy rounded hover:bg-brand-gold/15 transition-colors cursor-pointer"
                              title="Editează membru"
                            >
                              <Pencil size={13} />
                            </button>

                            {canManageRow && (
                              <button
                                type="button"
                                onClick={() => setOpenMenuId(openMenuId === m.id ? null : m.id)}
                                className="p-1 text-gray-400 hover:text-gray-700 rounded hover:bg-gray-100 transition-colors cursor-pointer"
                                title="Mai multe opțiuni"
                              >
                                <MoreVertical size={14} />
                              </button>
                            )}

                            {canManageRow && openMenuId === m.id && (
                              <div className="absolute right-0 top-full mt-1 w-52 bg-white border border-gray-200 rounded-lg shadow-lg z-30 py-1 text-left">
                                <button
                                  type="button"
                                  onClick={() => openEditPage(m)}
                                  className="w-full px-3 py-1.5 text-[13px] sm:text-xs text-gray-700 hover:bg-gray-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <Pencil size={12} className="text-brand-gold" />
                                  <span>Editează Profil Complet</span>
                                </button>

                                <div className="my-1 border-t border-gray-100" />

                                <div className="px-3 py-1.5 text-[12px] sm:text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                                  Schimbă Rol
                                </div>
                                {assignableRoles.map((roleOption) => (
                                  <button
                                    key={roleOption}
                                    type="button"
                                    disabled={normalizedRole === roleOption}
                                    onClick={() => void handleRoleChange(m, roleOption)}
                                    className="w-full px-3 py-1.5 text-[13px] sm:text-xs text-gray-700 hover:bg-gray-50 flex items-center justify-between disabled:opacity-40 cursor-pointer"
                                  >
                                    <span>{ROLE_LABELS[roleOption]}</span>
                                    {normalizedRole === roleOption && <CheckCircle2 size={12} className="text-emerald-600" />}
                                  </button>
                                ))}

                                <div className="my-1 border-t border-gray-100" />

                                {isPending ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleRevokeInvite(m)}
                                    className="w-full px-3 py-1.5 text-[13px] sm:text-xs text-red-600 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                                  >
                                    <Trash2 size={12} />
                                    <span>Anulează Invitația</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleStatus(m)}
                                    className={`w-full px-3 py-1.5 text-[13px] sm:text-xs flex items-center gap-2 cursor-pointer ${
                                      effectiveStatus === "suspended"
                                        ? "text-emerald-700 hover:bg-emerald-50"
                                        : "text-red-600 hover:bg-red-50"
                                    }`}
                                  >
                                    {effectiveStatus === "suspended" ? (
                                      <>
                                        <CheckCircle2 size={12} />
                                        <span>Reactivează Cont</span>
                                      </>
                                    ) : (
                                      <>
                                        <Ban size={12} />
                                        <span>Suspendă Cont</span>
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[12px] sm:text-[10px] text-gray-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                }}
              />
            )}
          </table>
        </div>

        {/* Invite Drawer (CRM OrgDrawerBase) */}
        <OrgDrawerBase
          isOpen={isInviteModalOpen}
          onClose={() => !isSubmitting && setIsInviteModalOpen(false)}
          title="Invitare Membru în Echipă"
          subtitle="Acces automat la autentificarea cu Google"
          icon={<UserPlus size={14} />}
          width="md"
          footer={
            <>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setIsInviteModalOpen(false)}
                className="h-[44px] sm:h-8 px-3 bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 hover:text-brand-navy rounded-md font-medium text-[13px] sm:text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                Anulează
              </button>
              <button
                type="submit"
                form="agency-invite-member-form"
                disabled={isSubmitting}
                className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md font-semibold text-[13px] sm:text-xs transition-colors shadow-xs flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isSubmitting ? (
                  <Loader2 size={13} className="animate-spin text-brand-gold" />
                ) : (
                  <UserPlus size={13} className="text-brand-gold" />
                )}
                <span>{isSubmitting ? "Se salvează..." : "Trimite Invitația"}</span>
              </button>
            </>
          }
        >
          <p className="text-[13px] sm:text-[11px] text-gray-500 leading-relaxed">
            Invitația este salvată imediat în Cloud Firestore. Membrul va primi automat rolul și datele configurate
            la autentificarea cu acest email Google.
          </p>

          {submitError && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[13px] sm:text-[11px]">
              <AlertCircle size={13} className="shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <form id="agency-invite-member-form" onSubmit={handleInvite} className="space-y-4">
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Prenume</label>
                <input
                  type="text"
                  required
                  value={inviteFirstName}
                  onChange={(e) => setInviteFirstName(e.target.value)}
                  placeholder="Ex: Petru"
                  disabled={isSubmitting}
                  className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:bg-white focus:outline-none focus:border-brand-gold disabled:opacity-60 transition-colors"
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Nume</label>
                <input
                  type="text"
                  value={inviteLastName}
                  onChange={(e) => setInviteLastName(e.target.value)}
                  placeholder="Ex: Buliga"
                  disabled={isSubmitting}
                  className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:bg-white focus:outline-none focus:border-brand-gold disabled:opacity-60 transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold text-gray-700 block mb-1">Telefon</label>
              <input
                type="tel"
                value={invitePhone}
                onChange={(e) => setInvitePhone(e.target.value)}
                placeholder="Ex: 0722 123 456"
                disabled={isSubmitting}
                className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:bg-white focus:outline-none focus:border-brand-gold disabled:opacity-60 transition-colors"
              />
            </div>

            <div>
              <label className="font-semibold text-gray-700 block mb-1">Adresă de Email (Google)</label>
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="nume@gmail.com"
                disabled={isSubmitting}
                className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:bg-white focus:outline-none focus:border-brand-gold disabled:opacity-60 transition-colors"
              />
            </div>

            <div>
              <label className="font-semibold text-gray-700 block mb-1">Rol Alocat</label>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as UserRole)}
                disabled={isSubmitting}
                className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:bg-white focus:outline-none focus:border-brand-gold disabled:opacity-60 transition-colors"
              >
                {assignableRoles.map((roleOption) => (
                  <option key={roleOption} value={roleOption}>
                    {ROLE_DISPLAY_LABELS[roleOption]}
                  </option>
                ))}
              </select>
              <p className="text-[12px] sm:text-[10px] text-gray-400 mt-1">
                {ROLE_DESCRIPTIONS[inviteRole]}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Data Început</label>
                <input
                  type="date"
                  value={inviteStartDate}
                  onChange={(e) => setInviteStartDate(e.target.value)}
                  disabled={isSubmitting}
                  className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:bg-white focus:outline-none focus:border-brand-gold disabled:opacity-60 transition-colors"
                />
              </div>
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Data Încetare</label>
                <input
                  type="date"
                  value={inviteEndDate}
                  min={inviteStartDate || undefined}
                  onChange={(e) => setInviteEndDate(e.target.value)}
                  disabled={isSubmitting}
                  className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:bg-white focus:outline-none focus:border-brand-gold disabled:opacity-60 transition-colors"
                />
              </div>
            </div>
            <p className="text-[12px] sm:text-[10px] text-gray-400 -mt-2">
              Dacă setați o dată de încetare, utilizatorul va fi suspendat automat după expirarea acesteia.
            </p>
          </form>
        </OrgDrawerBase>
      </div>
    </CmpAgencyAdminLayout>
  );
};
