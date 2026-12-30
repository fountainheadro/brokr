import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  AtmSortableTh,
  compareTableValues,
  toggleTableSort,
  type TableSortState,
} from "../../atoms/common/atm_sortable-th";
import { AtmInlineSearchInput } from "../../atoms/common/atm_inline-search-input";
import { MolPageHeaderBar } from "../../molecules/common/mol_page-header-bar";
import { MolPageSubmenuBar } from "../../molecules/common/mol_page-submenu-bar";
import { MolEmptyState } from "../../molecules/common/mol_empty-state";
import { VirtualizedTbody } from "../../../components/VirtualizedList";
import { canModifyTargetMember } from "../../../core/tenancy/svc_rbac";
import type { UserRole } from "../../../core/tenancy/typ_tenant-context";
import type { AdminTeamMember } from "../../../core/agency/svc_admin-workspace-team";
import { resolveStaffDisplayCode } from "../../../utils/entityIdFormat";
import { buildSafeTelHref } from "../../../utils/urlUtils";
import { copyTextToClipboard } from "../../../utils/clipboardUtils";

type TeamTableSortKey = "id" | "name" | "email" | "phone";

export interface OrgAdministrativTeamTableProps {
  icon?: React.ReactNode;
  roleLabel: string;
  members: AdminTeamMember[];
  isLoading: boolean;
  loadError: string | null;
  actorRole?: UserRole | string;
  currentUserId?: string;
  currentUserEmail?: string;
  busyMemberId?: string | null;
  onRetry?: () => void;
  onSelectMember: (member: AdminTeamMember) => void;
  onEditMember: (member: AdminTeamMember) => void;
  onToggleSuspendMember: (member: AdminTeamMember) => void;
  onDeleteMember: (member: AdminTeamMember) => void;
}

function getMemberInitials(member: AdminTeamMember): string {
  const first = member.firstName?.[0] || "";
  const last = member.lastName?.[0] || "";
  if (first || last) return `${first}${last}`.toUpperCase();
  const clean = (member.name || member.email || "?").trim();
  return clean.slice(0, 2).toUpperCase();
}

export const OrgAdministrativTeamTable: React.FC<OrgAdministrativTeamTableProps> = React.memo(({
  icon,
  roleLabel,
  members,
  isLoading,
  loadError,
  actorRole,
  currentUserId,
  currentUserEmail,
  busyMemberId,
  onRetry,
  onSelectMember,
  onEditMember,
  onToggleSuspendMember,
  onDeleteMember,
}) => {
  const [search, setSearch] = useState("");
  const [sortState, setSortState] = useState<TableSortState<TeamTableSortKey> | null>(null);
  const [copiedPhoneId, setCopiedPhoneId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setConfirmDeleteId(null);
  }, [roleLabel]);

  const handleSort = (key: TeamTableSortKey) => {
    setSortState((prev) => toggleTableSort(prev, key));
  };

  const handleCopyPhone = async (phone: string, rowKey: string) => {
    const ok = await copyTextToClipboard(phone);
    if (ok) {
      setCopiedPhoneId(rowKey);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedPhoneId(null);
        copyTimerRef.current = null;
      }, 2000);
      toast.success("Numărul a fost copiat!");
    } else {
      toast.error("Nu s-a putut copia numărul.");
    }
  };

  const indexedMembers = useMemo(() => {
    return members.map((member, idx) => ({
      member,
      displayId: resolveStaffDisplayCode(member.staffId, undefined, idx) || `ST${idx + 1}`,
    }));
  }, [members]);

  const filteredAndSorted = useMemo(() => {
    const q = search.toLowerCase().trim();
    const filtered = q
      ? indexedMembers.filter(({ member, displayId }) => {
          return (
            displayId.toLowerCase().includes(q) ||
            member.name.toLowerCase().includes(q) ||
            member.email.toLowerCase().includes(q) ||
            member.phone.toLowerCase().includes(q)
          );
        })
      : indexedMembers;

    if (!sortState) return filtered;
    const { key, direction } = sortState;
    return [...filtered].sort((a, b) => {
      switch (key) {
        case "id":
          return compareTableValues(a.displayId, b.displayId, direction);
        case "name":
          return compareTableValues(a.member.name, b.member.name, direction);
        case "email":
          return compareTableValues(a.member.email, b.member.email, direction);
        case "phone":
          return compareTableValues(a.member.phone, b.member.phone, direction);
        default:
          return 0;
      }
    });
  }, [indexedMembers, search, sortState]);

  const normalizedActorEmail = (currentUserEmail || "").toLowerCase().trim();

  return (
    <div className="w-full h-full flex flex-col overflow-hidden bg-gray-50 font-sans">
      {/* Row 2: Operational Page Header Bar */}
      <MolPageHeaderBar
        icon={icon ?? <Users size={16} className="text-brand-gold shrink-0" />}
        title={roleLabel}
        titleClassName="text-gray-900"
        totalCount={filteredAndSorted.length}
      />

      {/* Row 3: Operational Submenu / Filter Bar */}
      <MolPageSubmenuBar surface="transparent">
        <div className="w-full sm:w-72">
          <AtmInlineSearchInput
            value={search}
            onChange={setSearch}
            placeholder="Caută după ID, nume, email, telefon..."
          />
        </div>
      </MolPageSubmenuBar>

      {/* Table Canvas */}
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
        {loadError && (
          <div className="mb-4 flex items-center justify-between gap-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[13px] sm:text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle size={14} className="shrink-0" />
              <span className="truncate">{loadError}</span>
            </div>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="px-2.5 py-1 rounded-md bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 text-[13px] sm:text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
              >
                Reîncearcă
              </button>
            )}
          </div>
        )}

        {isLoading && members.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 py-14 flex items-center justify-center gap-2 text-[13px] sm:text-xs text-gray-500 shadow-xs">
            <Loader2 size={15} className="animate-spin text-brand-gold" />
            <span>Se încarcă membrii echipei...</span>
          </div>
        ) : filteredAndSorted.length === 0 ? (
          <MolEmptyState
            icon={<Users size={22} />}
            title={
              search.trim()
                ? "Niciun membru nu corespunde căutării"
                : `Nu există membri în categoria ${roleLabel}`
            }
            description={
              search.trim()
                ? "Încearcă un alt termen de căutare sau șterge filtrul curent."
                : `Membrii cu rolul ${roleLabel} vor apărea în acest tabel odată ce sunt adăugați în agenție.`
            }
            actions={
              search.trim() ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="h-[44px] sm:h-8 px-3.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-xs font-medium text-gray-700 transition-colors cursor-pointer"
                >
                  Resetează căutarea
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto shadow-xs">
            <table className="w-full table-auto text-left border-collapse text-[13px] sm:text-xs">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                  <AtmSortableTh
                    label="ID"
                    sortKey="id"
                    activeSort={sortState}
                    onSort={handleSort}
                    compact
                  />
                  <th className="py-3 px-4 whitespace-nowrap w-[1%] select-none">Poză</th>
                  <AtmSortableTh
                    label="Nume și Prenume"
                    sortKey="name"
                    activeSort={sortState}
                    onSort={handleSort}
                  />
                  <AtmSortableTh
                    label="Email"
                    sortKey="email"
                    activeSort={sortState}
                    onSort={handleSort}
                  />
                  <AtmSortableTh
                    label="Telefon"
                    sortKey="phone"
                    activeSort={sortState}
                    onSort={handleSort}
                    compact
                  />
                  <th className="py-3 px-4 text-right whitespace-nowrap w-[1%] select-none">
                    Acțiuni
                  </th>
                </tr>
              </thead>

              <VirtualizedTbody
                items={filteredAndSorted}
                colSpan={6}
                scrollContainerRef={scrollContainerRef}
                estimateRowHeight={56}
                getItemKey={(entry, idx) => entry.member.id || entry.member.email || `member-${idx}`}
                className="divide-y divide-gray-100"
                renderRow={({ member, displayId }, _idx, rowRef) => {
                  const rowKey = member.id || member.userId || member.email;
                  const isSelf =
                    (Boolean(currentUserId) && member.userId === currentUserId) ||
                    (Boolean(normalizedActorEmail) &&
                      member.email.toLowerCase().trim() === normalizedActorEmail);
                  const canManageOther =
                    !isSelf && canModifyTargetMember(actorRole, member.role, false);
                  const canEdit = isSelf || canManageOther;
                  const isBusy = busyMemberId === rowKey || busyMemberId === member.userId;
                  const isSuspended = member.status === "suspended" || member.status === "revoked";
                  const isConfirmingDelete = confirmDeleteId === rowKey;
                  const safeTelHref = buildSafeTelHref(member.phone);

                  return (
                    <tr
                      ref={rowRef}
                      onClick={() => onSelectMember({ ...member, staffId: member.staffId || displayId })}
                      className={`hover:bg-gray-50/70 transition-colors group cursor-pointer ${
                        isSuspended ? "opacity-75" : ""
                      }`}
                    >
                      {/* 1. ID */}
                      <td className="py-3 px-4 font-normal text-gray-900 tabular-nums whitespace-nowrap w-[1%]">
                        <span className="table-id-badge group-hover:bg-gray-200/80 group-hover:border-gray-300 group-hover:text-brand-navy transition-colors">
                          <UserCheck size={11} className="text-gray-400 shrink-0" />
                          <span>{displayId.replace(/^#+/, "")}</span>
                        </span>
                      </td>

                      {/* 2. Poză */}
                      <td className="py-2.5 px-4 whitespace-nowrap w-[1%]">
                        <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-full overflow-hidden border border-gray-200 bg-brand-navy/5 flex items-center justify-center shrink-0">
                          {member.photoURL ? (
                            <img
                              src={member.photoURL}
                              alt={member.name}
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <span className="text-[13px] sm:text-[11px] font-semibold text-brand-navy uppercase select-none">
                              {getMemberInitials(member)}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 3. Nume și Prenume */}
                      <td className="py-3 px-4 font-normal text-gray-900">
                        <div className="flex items-center gap-2 min-w-0 max-w-[260px]" title={member.name}>
                          <span className="table-cell-clamp font-medium text-brand-navy group-hover:text-brand-gold group-hover:underline">
                            {member.name}
                          </span>
                          {isSuspended && (
                            <span className="shrink-0 text-[12px] sm:text-[10px] font-medium px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                              Suspendat
                            </span>
                          )}
                          {member.isPendingInvite && !isSuspended && (
                            <span className="shrink-0 text-[12px] sm:text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                              Invitat
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 4. Email */}
                      <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                        {member.email ? (
                          <a
                            href={`mailto:${member.email}`}
                            title={member.email}
                            className="text-gray-700 hover:text-brand-gold hover:underline flex items-center gap-1.5 font-normal max-w-[240px]"
                          >
                            <Mail size={12} className="text-gray-400 shrink-0" />
                            <span className="table-cell-clamp">{member.email}</span>
                          </a>
                        ) : (
                          <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                        )}
                      </td>

                      {/* 5. Telefon */}
                      <td className="py-3 px-4 whitespace-nowrap w-[1%]" onClick={(e) => e.stopPropagation()}>
                        {member.phone ? (
                          <div className="flex items-center gap-2">
                            <a
                              href={safeTelHref || undefined}
                              className="text-gray-700 hover:text-brand-gold hover:underline flex items-center gap-1 tabular-nums font-normal"
                            >
                              <Phone size={12} className="text-gray-400 shrink-0" />
                              <span>{member.phone}</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleCopyPhone(member.phone, rowKey)}
                              className="p-1 text-gray-400 hover:text-brand-navy rounded transition-colors cursor-pointer"
                              title="Copiază numărul"
                            >
                              {copiedPhoneId === rowKey ? (
                                <Check size={12} className="text-brand-gold" />
                              ) : (
                                <Copy size={12} />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                        )}
                      </td>

                      {/* 6. Acțiuni: Modifică, Suspendă, Șterge */}
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap w-[1%] table-cell-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1">
                          {isBusy ? (
                            <span className="inline-flex items-center justify-center w-[40px] sm:w-7 h-[40px] sm:h-7 text-brand-gold">
                              <Loader2 size={13} className="animate-spin" />
                            </span>
                          ) : isConfirmingDelete ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  onDeleteMember(member);
                                }}
                                className="px-2 py-1 bg-rose-600 text-white text-[12px] sm:text-[10px] font-semibold rounded hover:bg-rose-700 transition-colors cursor-pointer"
                              >
                                Șterge
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 bg-gray-200 text-gray-700 text-[12px] sm:text-[10px] font-medium rounded hover:bg-gray-300 transition-colors cursor-pointer"
                              >
                                Anulează
                              </button>
                            </div>
                          ) : (
                            <>
                              {/* Modifică */}
                              <button
                                type="button"
                                disabled={!canEdit}
                                onClick={() =>
                                  onEditMember({ ...member, staffId: member.staffId || displayId })
                                }
                                title="Modifică"
                                aria-label={`Modifică ${member.name}`}
                                className="p-1.5 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              >
                                <Pencil size={13} />
                              </button>

                              {/* Suspendă / Reactivează */}
                              <button
                                type="button"
                                disabled={!canManageOther}
                                onClick={() => onToggleSuspendMember(member)}
                                title={
                                  isSelf
                                    ? "Nu vă puteți suspenda propriul cont"
                                    : isSuspended
                                      ? "Reactivează"
                                      : "Suspendă"
                                }
                                aria-label={
                                  isSuspended
                                    ? `Reactivează ${member.name}`
                                    : `Suspendă ${member.name}`
                                }
                                className={`p-1.5 rounded-md transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                                  isSuspended
                                    ? "text-emerald-600 hover:bg-emerald-50"
                                    : "text-gray-400 hover:text-amber-600 hover:bg-amber-50"
                                }`}
                              >
                                {isSuspended ? <CheckCircle2 size={13} /> : <Ban size={13} />}
                              </button>

                              {/* Șterge */}
                              <button
                                type="button"
                                disabled={!canManageOther}
                                onClick={() => setConfirmDeleteId(rowKey)}
                                title={
                                  isSelf
                                    ? "Nu vă puteți șterge propriul cont"
                                    : "Șterge"
                                }
                                aria-label={`Șterge ${member.name}`}
                                className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              >
                                <Trash2 size={13} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                }}
              />
            </table>
          </div>
        )}
      </div>
    </div>
  );
});

OrgAdministrativTeamTable.displayName = "OrgAdministrativTeamTable";
