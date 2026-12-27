import React, { useState, useMemo, useRef, useEffect } from "react";
import { 
  UserCheck, 
  Plus,
  Phone, 
  Trash2, 
  Copy, 
  Check, 
  MapPin, 
  Edit3, 
  X,
  Briefcase
} from "lucide-react";
import { StaffMember, staffService, StaffStatus } from "../services/staffService";
import { StaffDetailView } from "./StaffDetailView";
import { VirtualizedTbody } from "./VirtualizedList";
import { AtmInlineSearchInput } from "../ui/atoms/common/atm_inline-search-input";
import { AtmPrimaryActionButton } from "../ui/atoms/common/atm_primary-action-button";
import {
  AtmSortableTh,
  compareTableValues,
  toggleTableSort,
  type TableSortState,
} from "../ui/atoms/common/atm_sortable-th";
import { MolPageHeaderBar } from "../ui/molecules/common/mol_page-header-bar";
import { MolPageSubmenuBar } from "../ui/molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs } from "../ui/molecules/common/mol_submenu-tabs";
import { MolEmptyState } from "../ui/molecules/common/mol_empty-state";
import { motion, AnimatePresence, type Transition } from "motion/react";
import toast from "react-hot-toast";
import { copyTextToClipboard } from "../utils/clipboardUtils";
import { splitMemberFullName } from "../utils/userProfileSync";
import { resolveStaffDisplayCode } from "../utils/entityIdFormat";

const staffSlideTransition: Transition = {
  type: "tween",
  duration: 0.34,
  ease: [0.32, 0.72, 0, 1],
};

interface StaffViewProps {
  personal: StaffMember[];
  onAddMemberClick?: () => void;
  onSelectMember?: (member: StaffMember) => void;
}

const COMMON_ROLES = [
  "Agent Imobiliar",
  "Broker Senior",
  "Broker Junior",
  "Manager Vânzări",
  "Team Leader",
  "Coordonator Tranzacții",
  "Asistent",
  "Fotograf Imobiliar",
  "Jurist",
  "Administrator"
];

/**
 * Staff directory view with search, status filtering, virtualized rows,
 * inline member detail slide-over, and add/edit modal.
 */
export const StaffView: React.FC<StaffViewProps> = ({
  personal,
  onAddMemberClick,
  onSelectMember,
}) => {
  const [search, setSearch] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<string>("Toți");
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedMember, setSelectedMember] = useState<StaffMember | null>(null);
  const [sortState, setSortState] = useState<
    TableSortState<"id" | "name" | "role" | "phone" | "email" | "zone" | "status"> | null
  >(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Edit modal state
  const [editingMember, setEditingMember] = useState<StaffMember | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formName, setFormName] = useState("");
  const [formRole, setFormRole] = useState("Agent Imobiliar");
  const [formPhone, setFormPhone] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formZone, setFormZone] = useState("");
  const [formStatus, setFormStatus] = useState<StaffStatus>("Activ");
  const [formNotes, setFormNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!selectedMember?.id) return;
    const latest = personal.find((m) => m.id === selectedMember.id);
    if (latest && latest !== selectedMember) {
      setSelectedMember(latest);
    }
  }, [personal, selectedMember]);

  const handleCopy = async (text: string, id: string) => {
    const copiedOk = await copyTextToClipboard(text);
    if (copiedOk) {
      setCopiedField(id);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedField(null);
        copyTimerRef.current = null;
      }, 2000);
      toast.success("Copiat în clipboard!");
    } else {
      toast.error("Nu s-a putut copia.");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await staffService.deleteStaffMember(id);
      setConfirmDeleteId(null);
      toast.success("Membrul a fost șters!");
    } catch (e) {
      console.error(e);
      toast.error("Eroare la ștergerea membrului.");
    }
  };

  const handleOpenAdd = () => {
    if (onAddMemberClick) {
      onAddMemberClick();
      return;
    }
    setEditingMember(null);
    setFormName("");
    setFormRole("Agent Imobiliar");
    setFormPhone("");
    setFormEmail("");
    setFormZone("");
    setFormStatus("Activ");
    setFormNotes("");
    setIsModalOpen(true);
  };

  const handleOpenEdit = (member: StaffMember) => {
    setEditingMember(member);
    setFormName(member.name || "");
    setFormRole(member.role || "Agent Imobiliar");
    setFormPhone(member.phone || "");
    setFormEmail(member.email || "");
    setFormZone(member.zone || "");
    setFormStatus(member.status || "Activ");
    setFormNotes(member.notes || "");
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    if (!cleanName) {
      toast.error("Numele este obligatoriu.");
      return;
    }
    const { firstName, lastName } = splitMemberFullName(cleanName);

    setIsSubmitting(true);
    try {
      if (editingMember?.id) {
        await staffService.updateStaffMember(editingMember.id, {
          name: cleanName,
          firstName,
          lastName,
          role: formRole.trim(),
          phone: formPhone.trim(),
          email: formEmail.trim(),
          zone: formZone.trim(),
          status: formStatus,
          notes: formNotes.trim()
        });
        toast.success("Datele membrului au fost actualizate!");
      } else {
        await staffService.addStaffMember({
          name: cleanName,
          firstName,
          lastName,
          role: formRole.trim(),
          phone: formPhone.trim(),
          email: formEmail.trim(),
          zone: formZone.trim(),
          status: formStatus,
          notes: formNotes.trim()
        });
        toast.success("Membru nou adăugat în echipă!");
      }
      setIsModalOpen(false);
    } catch (error) {
      console.error(error);
      toast.error("Eroare la salvarea membrului.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredMembers = useMemo(() => {
    return personal.filter((m, idx) => {
      // Category / Status Filter
      if (selectedFilter === "Administratori" && !m.role.toLowerCase().includes("admin")) return false;
      if (selectedFilter === "Manageri" && 
          !m.role.toLowerCase().includes("manager") && 
          !m.role.toLowerCase().includes("leader") && 
          !m.role.toLowerCase().includes("director") && 
          !m.role.toLowerCase().includes("coordonator")) {
        return false;
      }
      if (selectedFilter === "Agenți" && 
          !m.role.toLowerCase().includes("agent") && 
          !m.role.toLowerCase().includes("broker")) {
        return false;
      }

      // Search filter
      const q = search.toLowerCase().trim();
      if (!q) return true;

      const formattedId = resolveStaffDisplayCode(m.staffId, m.personalId, idx).toLowerCase();
      const nameMatch = (m.name || "").toLowerCase().includes(q);
      const roleMatch = (m.role || "").toLowerCase().includes(q);
      const phoneMatch = (m.phone || "").toLowerCase().includes(q);
      const emailMatch = (m.email || "").toLowerCase().includes(q);
      const zoneMatch = (m.zone || "").toLowerCase().includes(q);

      return formattedId.includes(q) || nameMatch || roleMatch || phoneMatch || emailMatch || zoneMatch;
    });
  }, [personal, search, selectedFilter]);

  const sortedMembers = useMemo(() => {
    if (!sortState) return filteredMembers;
    const { key, direction } = sortState;
    return [...filteredMembers].sort((a, b) => {
      switch (key) {
        case "id":
          return compareTableValues(
            resolveStaffDisplayCode(a.staffId, a.personalId) || a.id,
            resolveStaffDisplayCode(b.staffId, b.personalId) || b.id,
            direction
          );
        case "name":
          return compareTableValues(a.name, b.name, direction);
        case "role":
          return compareTableValues(a.role, b.role, direction);
        case "phone":
          return compareTableValues(a.phone, b.phone, direction);
        case "email":
          return compareTableValues(a.email, b.email, direction);
        case "zone":
          return compareTableValues(a.zone, b.zone, direction);
        case "status":
          return compareTableValues(a.status, b.status, direction);
        default:
          return 0;
      }
    });
  }, [filteredMembers, sortState]);

  const handleSort = (key: "id" | "name" | "role" | "phone" | "email" | "zone" | "status") => {
    setSortState((prev) => toggleTableSort(prev, key));
  };

  const roleFilterTabs = useMemo(() => {
    let admins = 0;
    let managers = 0;
    let agents = 0;
    for (const p of personal) {
      const r = (p.role || "").toLowerCase();
      if (r.includes("admin")) admins++;
      if (r.includes("manager") || r.includes("leader") || r.includes("director") || r.includes("coordonator")) managers++;
      if (r.includes("agent") || r.includes("broker")) agents++;
    }
    return [
      { id: "Toți", label: "Toți", count: personal.length },
      { id: "Administratori", label: "Administratori", count: admins },
      { id: "Manageri", label: "Manageri", count: managers },
      { id: "Agenți", label: "Agenți", count: agents },
    ];
  }, [personal]);

  return (
    <div className="flex-1 relative h-full bg-gray-50 overflow-hidden">
      <motion.div
        initial={false}
        animate={{ x: selectedMember ? "-100%" : "0%" }}
        transition={staffSlideTransition}
        className={`absolute inset-0 w-full h-full flex flex-col bg-gray-50 overflow-hidden will-change-transform ${
          selectedMember ? "pointer-events-none" : ""
        }`}
      >
      {/* Top Header / Action Bar */}
      <MolPageHeaderBar
        icon={<UserCheck size={16} className="text-brand-gold shrink-0" />}
        title="Personal"
        totalCount={personal.length}
        rightSlot={
          <div className="flex items-center gap-4">
            <AtmInlineSearchInput
              value={search}
              onChange={setSearch}
              placeholder="Caută după nume, ID (#ST...), telefon..."
            />
            <AtmPrimaryActionButton
              label="Adaugă Personal"
              weight="medium"
              onClick={handleOpenAdd}
            />
          </div>
        }
      />

      {/* Sub-header Filter Tabs */}
      <MolPageSubmenuBar surface="transparent" className="overflow-x-auto no-scrollbar">
        <MolSubmenuTabs
          tabs={roleFilterTabs}
          activeId={selectedFilter}
          onSelect={setSelectedFilter}
          weight="medium"
          className="flex items-center gap-2"
        />
      </MolPageSubmenuBar>

      {/* Table Container */}
      <div
        ref={scrollContainerRef}
        className={`flex-1 overflow-y-auto ${filteredMembers.length === 0 ? "flex items-center justify-center" : "p-6"}`}
      >
        {filteredMembers.length === 0 ? (() => {
          const staffEmptyByTab: Record<string, { title: string; description: string }> = {
            Toți: {
              title: "Niciun membru momentan",
              description: "Membrii înregistrați în echipa agenției vor apărea în această secțiune.",
            },
            Administratori: {
              title: "Niciun administrator momentan",
              description: "Administratorii înregistrați în echipă vor apărea aici.",
            },
            Manageri: {
              title: "Niciun manager momentan",
              description: "Managerii înregistrați în echipă vor apărea aici.",
            },
            Agenți: {
              title: "Niciun agent momentan",
              description: "Agenții imobiliari înregistrați în echipă vor apărea aici.",
            },
          };
          const meta = search
            ? {
                title: "Niciun membru găsit",
                description: `Nu există niciun membru care să corespundă căutării „${search}”.`,
              }
            : staffEmptyByTab[selectedFilter] || staffEmptyByTab["Toți"];

          return (
            <MolEmptyState
              icon={<UserCheck size={20} />}
              title={meta.title}
              description={meta.description}
              actions={
                <button
                  type="button"
                  onClick={handleOpenAdd}
                  className="h-[44px] sm:h-8 px-4 flex items-center gap-2 text-[13px] sm:text-xs font-medium bg-brand-navy text-white rounded-md hover:bg-brand-navy-hover transition-colors cursor-pointer"
                >
                  <Plus size={14} className="text-brand-gold" />
                  <span>Adaugă primul membru</span>
                </button>
              }
            />
          );
        })() : (
          <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto shadow-xs">
            <table className="w-full table-auto text-left border-collapse text-[13px] sm:text-xs">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                  <AtmSortableTh label="ID" sortKey="id" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Nume și Prenume" sortKey="name" activeSort={sortState} onSort={handleSort} />
                  <AtmSortableTh label="Funcție / Rol" sortKey="role" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Telefon" sortKey="phone" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Email" sortKey="email" activeSort={sortState} onSort={handleSort} />
                  <AtmSortableTh label="Zonă / Cartiere" sortKey="zone" activeSort={sortState} onSort={handleSort} />
                  <AtmSortableTh label="Status" sortKey="status" activeSort={sortState} onSort={handleSort} compact />
                  <th className="py-3 px-4 text-right whitespace-nowrap w-[1%]">Acțiuni</th>
                </tr>
              </thead>
              <VirtualizedTbody
                items={sortedMembers}
                colSpan={8}
                scrollContainerRef={scrollContainerRef}
                estimateRowHeight={56}
                getItemKey={(member, idx) => member.id || `member-${idx}`}
                className="divide-y divide-gray-100"
                renderRow={(member, idx, rowRef) => {
                  const displayId = resolveStaffDisplayCode(member.staffId, member.personalId, idx);
                  const isConfirmingDelete = confirmDeleteId === member.id;

                  return (
                    <tr
                      ref={rowRef}
                      onClick={() => (onSelectMember ? onSelectMember(member) : setSelectedMember(member))}
                      className="hover:bg-gray-50/70 transition-colors group cursor-pointer"
                    >
                      {/* ID Badge */}
                      <td className="py-3 px-4 font-normal text-gray-900 tabular-nums whitespace-nowrap w-[1%]">
                        <span className="table-id-badge group-hover:bg-gray-200/80 group-hover:border-gray-300 group-hover:text-brand-navy transition-colors">
                          <UserCheck size={11} className="text-gray-400 shrink-0" />
                          <span>{displayId.replace(/^#+/, "")}</span>
                        </span>
                      </td>

                      {/* Name with Avatar */}
                      <td className="py-3 px-4 font-normal text-gray-900">
                        <div className="flex items-center gap-2.5 max-w-[240px]">
                          <div className="w-6 h-6 rounded-full bg-brand-navy text-brand-gold flex items-center justify-center text-[12px] sm:text-[10px] font-semibold uppercase tracking-wider shrink-0">
                            {(member.name.split(" ")[0]?.[0] || "") + (member.name.split(" ")[1]?.[0] || "")}
                          </div>
                          <div className="min-w-0">
                            <div
                              className={`${
                                member.notes ? "truncate" : "table-cell-clamp"
                              } text-brand-navy hover:text-brand-gold hover:underline font-normal`}
                              title={member.name}
                            >
                              {member.name}
                            </div>
                            {member.notes && (
                              <p className="text-[12px] sm:text-[10px] text-gray-400 font-normal truncate" title={member.notes}>
                                {member.notes}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Role */}
                      <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded text-[13px] sm:text-[11px] font-normal bg-gray-100 text-gray-700 border border-gray-200">
                          <Briefcase size={11} className="text-gray-400 shrink-0" />
                          {member.role}
                        </span>
                      </td>

                      {/* Phone */}
                      <td className="py-3 px-4 whitespace-nowrap w-[1%]" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-2">
                          <a 
                            href={`tel:${member.phone}`}
                            className="text-gray-700 hover:text-brand-gold hover:underline flex items-center gap-1 tabular-nums font-normal"
                          >
                            <Phone size={12} className="text-gray-400 shrink-0" />
                            {member.phone}
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopy(member.phone, `phone-${member.id || displayId}`)}
                            className="p-1 text-gray-400 hover:text-gray-700 rounded transition-colors"
                            title="Copiază telefonul"
                          >
                            {copiedField === `phone-${member.id || displayId}` ? (
                              <Check size={12} className="text-emerald-600" />
                            ) : (
                              <Copy size={12} />
                            )}
                          </button>
                        </div>
                      </td>

                      {/* Email */}
                      <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                        {member.email ? (
                          <div className="flex items-center gap-2 max-w-[220px]">
                            <a 
                              href={`mailto:${member.email}`}
                              className="text-gray-700 hover:text-brand-gold hover:underline table-cell-clamp font-normal"
                              title={member.email}
                            >
                              {member.email}
                            </a>
                            <button
                              type="button"
                              onClick={() => handleCopy(member.email!, `mail-${member.id || displayId}`)}
                              className="p-1 text-gray-400 hover:text-gray-700 rounded transition-colors shrink-0"
                              title="Copiază emailul"
                            >
                              {copiedField === `mail-${member.id || displayId}` ? (
                                <Check size={12} className="text-emerald-600" />
                              ) : (
                                <Copy size={12} />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                        )}
                      </td>

                      {/* Zone */}
                      <td className="py-3 px-4">
                        {member.zone ? (
                          <div className="flex items-center gap-1 text-gray-700 font-normal max-w-[200px]" title={member.zone}>
                            <MapPin size={11} className="text-gray-400 shrink-0" />
                            <span className="table-cell-clamp">{member.zone}</span>
                          </div>
                        ) : (
                          <span className="text-gray-400 italic text-[13px] sm:text-[11px] whitespace-nowrap">Toate zonele</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[13px] sm:text-[11px] font-normal ${
                          member.status === "Activ"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-gray-100 text-gray-500 border border-gray-200"
                        }`}>
                          <span className={`w-2 h-2 rounded-full ${
                            member.status === "Activ" ? "bg-emerald-500" : "bg-gray-400"
                          }`} />
                          {member.status}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] table-cell-actions" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(member)}
                            className="p-2 text-gray-400 hover:text-gray-900 hover:bg-gray-100 rounded-md transition-colors"
                            title="Editează"
                          >
                            <Edit3 size={13} />
                          </button>

                          {member.id && (
                            isConfirmingDelete ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDelete(member.id!)}
                                  className="px-2 py-1 bg-red-600 text-white text-[12px] sm:text-[10px] font-semibold rounded hover:bg-red-700 transition-colors"
                                >
                                  Șterge
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 bg-gray-200 text-gray-700 text-[12px] sm:text-[10px] rounded hover:bg-gray-300 transition-colors"
                                >
                                  Anulează
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(member.id!)}
                                className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                                title="Șterge membru"
                              >
                                <Trash2 size={13} />
                              </button>
                            )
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
      </motion.div>

      {/* Staff Member Detail Slide-Over */}
      <AnimatePresence initial={false}>
        {selectedMember && (
          <motion.div
            key="personal-detail"
            initial={{ x: "100%" }}
            animate={{ x: "0%" }}
            exit={{ x: "100%" }}
            transition={staffSlideTransition}
            className="absolute inset-0 w-full h-full bg-gray-50 overflow-hidden flex flex-col z-20 will-change-transform"
          >
            <StaffDetailView
              member={selectedMember}
              onBack={() => setSelectedMember(null)}
              onMemberUpdated={(updated) => setSelectedMember(updated)}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Add / Edit Member Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[400] flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
              <div className="flex items-center gap-2">
                <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/10 flex items-center justify-center text-brand-gold">
                  <UserCheck size={14} />
                </div>
                <div>
                  <h3 className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy">
                    {editingMember ? "Editează membru personal" : "Adaugă membru personal"}
                  </h3>
                  {editingMember && resolveStaffDisplayCode(editingMember.staffId, editingMember.personalId) && (
                    <span className="text-[12px] sm:text-[10px] text-brand-gold tabular-nums">
                      ID: #{resolveStaffDisplayCode(editingMember.staffId, editingMember.personalId)}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 text-[13px] sm:text-xs">
              <div>
                <label className="block text-gray-700 font-semibold mb-1">
                  Nume și prenume *
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="ex: Alexandru Popescu"
                  className="w-full h-[44px] sm:h-8 px-3 font-normal border border-gray-200 rounded-md focus:outline-none focus:border-gray-400 bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-700 font-semibold mb-1">
                    Rol / Funcție
                  </label>
                  <select
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value)}
                    className="w-full h-[44px] sm:h-8 px-3 font-normal border border-gray-200 rounded-md focus:outline-none focus:border-gray-400 bg-white cursor-pointer"
                  >
                    {COMMON_ROLES.map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-gray-700 font-semibold mb-1">
                    Status
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as StaffStatus)}
                    className="w-full h-[44px] sm:h-8 px-3 font-normal border border-gray-200 rounded-md focus:outline-none focus:border-gray-400 bg-white cursor-pointer"
                  >
                    <option value="Activ">Activ</option>
                    <option value="Inactiv">Inactiv</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-700 font-semibold mb-1">
                    Telefon
                  </label>
                  <input
                    type="tel"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="ex: 0722 000 000"
                    className="w-full h-[44px] sm:h-8 px-3 font-normal border border-gray-200 rounded-md focus:outline-none focus:border-gray-400 bg-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-semibold mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="agent@cautlocuinta.ro"
                    className="w-full h-[44px] sm:h-8 px-3 font-normal border border-gray-200 rounded-md focus:outline-none focus:border-gray-400 bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-700 font-semibold mb-1">
                  Zonă / Cartiere atribuite
                </label>
                <input
                  type="text"
                  value={formZone}
                  onChange={(e) => setFormZone(e.target.value)}
                  placeholder="ex: Nord, Aviatiei, Floreasca, Pipera"
                  className="w-full h-[44px] sm:h-8 px-3 font-normal border border-gray-200 rounded-md focus:outline-none focus:border-gray-400 bg-white"
                />
              </div>

              <div>
                <label className="block text-gray-700 font-semibold mb-1">
                  Notițe interne
                </label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Detalii adiționale, limbi vorbite, orar..."
                  className="w-full p-2 font-normal border border-gray-200 rounded-md focus:outline-none focus:border-gray-400 bg-white resize-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="h-[44px] sm:h-8 px-3 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-md transition-colors"
                >
                  Anulează
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-[44px] sm:h-8 px-4 bg-brand-navy hover:bg-brand-navy-hover text-white font-medium rounded-md transition-colors shadow-xs disabled:opacity-50"
                >
                  {isSubmitting ? "Se salvează..." : editingMember ? "Salvează modificările" : "Creează membru (#ST...)"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
