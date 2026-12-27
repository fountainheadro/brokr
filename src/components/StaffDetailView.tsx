import React, { useState, useEffect } from "react";
import { Check, Loader2, Mail, Pencil, Phone, UserCheck, X } from "lucide-react";
import { StaffMember, StaffStatus, staffService } from "../services/staffService";
import { InlineDetailField } from "./InlineDetailField";
import { MolDetailHeaderBar } from "../ui/molecules/common/mol_detail-header-bar";
import { splitMemberFullName } from "../utils/userProfileSync";
import { resolveStaffDisplayCode } from "../utils/entityIdFormat";
import toast from "react-hot-toast";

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
  "Administrator",
];

const STATUS_OPTIONS: StaffStatus[] = ["Activ", "Inactiv"];

interface StaffDetailViewProps {
  member: StaffMember;
  onBack: () => void;
  onMemberUpdated: (updated: StaffMember) => void;
}

/**
 * Staff member profile view with inline editing backed by `staffService`.
 */
export const StaffDetailView: React.FC<StaffDetailViewProps> = ({
  member,
  onBack,
  onMemberUpdated,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [nameDraft, setNameDraft] = useState(member.name || "");
  const [roleDraft, setRoleDraft] = useState(member.role || "Agent Imobiliar");
  const [statusDraft, setStatusDraft] = useState<StaffStatus>(member.status || "Activ");
  const [phoneDraft, setPhoneDraft] = useState(member.phone || "");
  const [emailDraft, setEmailDraft] = useState(member.email || "");
  const [zoneDraft, setZoneDraft] = useState(member.zone || "");
  const [notesDraft, setNotesDraft] = useState(member.notes || "");

  useEffect(() => {
    if (isEditing) return;
    setNameDraft(member.name || "");
    setRoleDraft(member.role || "Agent Imobiliar");
    setStatusDraft(member.status || "Activ");
    setPhoneDraft(member.phone || "");
    setEmailDraft(member.email || "");
    setZoneDraft(member.zone || "");
    setNotesDraft(member.notes || "");
  }, [member, isEditing]);

  const startEdit = () => {
    setNameDraft(member.name || "");
    setRoleDraft(member.role || "Agent Imobiliar");
    setStatusDraft(member.status || "Activ");
    setPhoneDraft(member.phone || "");
    setEmailDraft(member.email || "");
    setZoneDraft(member.zone || "");
    setNotesDraft(member.notes || "");
    setIsEditing(true);
  };

  useEffect(() => {
    if (!isEditing || isSaving) return;
    const handleEscapeCancel = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setIsEditing(false);
    };
    window.addEventListener("keydown", handleEscapeCancel);
    return () => window.removeEventListener("keydown", handleEscapeCancel);
  }, [isEditing, isSaving]);

  const handleSave = async () => {
    const cleanName = nameDraft.trim();
    if (!cleanName) {
      toast.error("Numele este obligatoriu.");
      return;
    }
    if (!member.id) {
      setIsEditing(false);
      return;
    }

    const { firstName, lastName } = splitMemberFullName(cleanName);
    setIsSaving(true);
    try {
      const updates: Partial<StaffMember> = {
        name: cleanName,
        firstName,
        lastName,
        role: roleDraft.trim() || "Agent Imobiliar",
        status: statusDraft,
        phone: phoneDraft.trim(),
        email: emailDraft.trim(),
        zone: zoneDraft.trim(),
        notes: notesDraft.trim(),
      };
      await staffService.updateStaffMember(member.id, updates);
      onMemberUpdated({ ...member, ...updates });
      setIsEditing(false);
      toast.success("Datele membrului au fost salvate!");
    } catch (err) {
      console.error("Failed to update staff member:", err);
      toast.error("Eroare la salvarea datelor membrului.");
    } finally {
      setIsSaving(false);
    }
  };

  const roleChoices = COMMON_ROLES.includes(roleDraft)
    ? COMMON_ROLES
    : roleDraft
      ? [roleDraft, ...COMMON_ROLES]
      : COMMON_ROLES;

  return (
    <div className="w-full h-full bg-gray-50 flex flex-col overflow-hidden font-sans">
      {/* Top Sticky Header */}
      <MolDetailHeaderBar
        onBack={onBack}
        backTitle="Înapoi"
        title={member.name}
        entityId={resolveStaffDisplayCode(member.staffId, member.personalId) || member.staffId || member.personalId}
      />

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
        <div className="max-w-4xl mx-auto space-y-4">
          <div className="p-5 sm:p-6 bg-white border border-gray-200 rounded-xl shadow-2xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <UserCheck size={14} className="text-brand-gold" />
                <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  Date Membru Echipă
                </h3>
              </div>

              {isEditing ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setIsEditing(false)}
                    className="h-[40px] sm:h-7 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[13px] sm:text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <X size={12} />
                    <span>Anulează</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleSave()}
                    className="h-[40px] sm:h-7 px-3 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-semibold flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer shadow-2xs"
                  >
                    {isSaving ? (
                      <Loader2 size={12} className="animate-spin text-brand-gold" />
                    ) : (
                      <Check size={12} className="text-brand-gold" />
                    )}
                    <span>{isSaving ? "Se salvează..." : "Salvează"}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={startEdit}
                  className="h-[40px] sm:h-7 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy text-[13px] sm:text-[11px] font-semibold flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
                >
                  <Pencil size={11} className="text-brand-gold" />
                  <span>Modifică</span>
                </button>
              )}
            </div>

            <div className={`grid grid-cols-1 md:grid-cols-2 ${isEditing ? "gap-[16px]" : "gap-4"}`}>
              <InlineDetailField
                label="Nume și prenume"
                value={member.name || "-"}
                editValue={nameDraft}
                isEditing={isEditing}
                onChange={setNameDraft}
                placeholder="ex: Alexandru Popescu"
                valueClassName="text-brand-navy font-normal"
                className="md:col-span-2"
              />

              <InlineDetailField
                label="Rol / Funcție"
                value={member.role || "-"}
                editValue={roleDraft}
                isEditing={isEditing}
                onChange={setRoleDraft}
                options={roleChoices}
              />

              <InlineDetailField
                label="Status"
                value={member.status || "Activ"}
                editValue={statusDraft}
                isEditing={isEditing}
                onChange={(val) => setStatusDraft(val as StaffStatus)}
                options={STATUS_OPTIONS}
              />

              <InlineDetailField
                label="Telefon"
                type="tel"
                value={member.phone || "-"}
                editValue={phoneDraft}
                isEditing={isEditing}
                onChange={setPhoneDraft}
                placeholder="0722 000 000"
                valueClassName="text-gray-900 font-normal tabular-nums"
                viewActions={
                  member.phone ? (
                    <a
                      href={`tel:${member.phone}`}
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center justify-center w-6 h-6 rounded-md bg-white border border-gray-200 text-gray-400 hover:text-brand-gold hover:border-gray-300 shadow-2xs transition-colors"
                      title="Apelează"
                    >
                      <Phone size={11} />
                    </a>
                  ) : undefined
                }
              />

              <InlineDetailField
                label="Email"
                type="email"
                value={member.email || "-"}
                editValue={emailDraft}
                isEditing={isEditing}
                onChange={setEmailDraft}
                placeholder="agent@brokr.ro"
                viewActions={
                  member.email ? (
                    <a
                      href={`mailto:${member.email}`}
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center justify-center w-6 h-6 rounded-md bg-white border border-gray-200 text-gray-400 hover:text-brand-gold hover:border-gray-300 shadow-2xs transition-colors"
                      title="Trimite email"
                    >
                      <Mail size={11} />
                    </a>
                  ) : undefined
                }
              />

              <InlineDetailField
                label="Zonă / Cartiere atribuite"
                value={member.zone || "Toate zonele"}
                editValue={zoneDraft}
                isEditing={isEditing}
                onChange={setZoneDraft}
                placeholder="ex: Nord, Aviației, Floreasca"
                className="md:col-span-2"
              />

              <InlineDetailField
                label="Notițe interne"
                value={member.notes || ""}
                editValue={notesDraft}
                isEditing={isEditing}
                onChange={setNotesDraft}
                placeholder="Detalii adiționale, limbi vorbite, orar..."
                emptyText="Fără notițe"
                multiline
                rows={3}
                className="md:col-span-2"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
