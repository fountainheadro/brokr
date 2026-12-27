import React, { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Camera,
  Check,
  FileSignature,
  Loader2,
  Mail,
  Pencil,
  Percent,
  Phone,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { MolDetailHeaderBar } from "../../molecules/common/mol_detail-header-bar";
import { MolIntermediereContractFile } from "../../molecules/common/mol_intermediere-contract-file";
import {
  MolGeneratedContractsPicker,
  type SelectedGeneratedContractItem,
} from "../../molecules/common/mol_generated-contracts-picker";
import { InlineDetailField } from "../../../components/InlineDetailField";
import { AutoResizeTextarea } from "../../../components/AutoResizeTextarea";
import {
  getIntermediereContractOptions,
  isIntermediereFileContractOption,
  isIntermedierePlatformContractOption,
} from "../../../components/DomainExtraSections";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { canModifyTargetMember } from "../../../core/tenancy/svc_rbac";
import type { UserRole } from "../../../core/tenancy/typ_tenant-context";
import {
  saveAdminTeamMemberProfile,
  uploadAdminTeamMemberPhoto,
  type AdminTeamMember,
} from "../../../core/agency/svc_admin-workspace-team";
import { formatIsoDateRo, isMemberEndDateExpired } from "../../../utils/userProfileSync";
import { resolveStaffDisplayCode } from "../../../utils/entityIdFormat";
import { buildSafeTelHref } from "../../../utils/urlUtils";

const COMMISSION_TYPE_OPTIONS = [
  "Procent (%)",
  "Sumă fixă (€)",
  "Mixt",
] as const;

export interface OrgAdministrativMemberDetailProps {
  member: AdminTeamMember;
  actorRole?: UserRole | string;
  currentUserId?: string;
  currentUserEmail?: string;
  initialEditGeneral?: boolean;
  onBack: () => void;
  onMemberUpdated: (updated: AdminTeamMember) => void;
}

function getInitials(firstName: string, lastName: string, fallback: string): string {
  const f = firstName.trim()[0] || "";
  const l = lastName.trim()[0] || "";
  if (f || l) return `${f}${l}`.toUpperCase();
  return (fallback.trim().slice(0, 2) || "?").toUpperCase();
}

export const OrgAdministrativMemberDetail: React.FC<OrgAdministrativMemberDetailProps> = React.memo(({
  member,
  actorRole,
  currentUserId,
  currentUserEmail,
  initialEditGeneral = false,
  onBack,
  onMemberUpdated,
}) => {
  const { hasModule } = useTenantContext();
  const hasDocumentsAccess = hasModule("mod_documents");
  const contractOptions = getIntermediereContractOptions(hasDocumentsAccess);

  const normalizedActorEmail = (currentUserEmail || "").toLowerCase().trim();
  const isSelf =
    (Boolean(currentUserId) && member.userId === currentUserId) ||
    (Boolean(normalizedActorEmail) && member.email.toLowerCase().trim() === normalizedActorEmail);
  const canEdit = isSelf || canModifyTargetMember(actorRole, member.role, false);

  const displayId = resolveStaffDisplayCode(member.staffId) || member.staffId || "";

  // Section 1: General edit state
  const [isEditingGeneral, setIsEditingGeneral] = useState(Boolean(initialEditGeneral && canEdit));
  const [isSavingGeneral, setIsSavingGeneral] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [firstNameDraft, setFirstNameDraft] = useState(member.firstName || "");
  const [lastNameDraft, setLastNameDraft] = useState(member.lastName || "");
  const [emailDraft, setEmailDraft] = useState(member.email || "");
  const [phoneDraft, setPhoneDraft] = useState(member.phone || "");
  const [photoUrlDraft, setPhotoUrlDraft] = useState(member.photoURL || "");
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Section 2: Contract edit state
  const [isEditingContract, setIsEditingContract] = useState(false);
  const [isSavingContract, setIsSavingContract] = useState(false);
  const [startDateDraft, setStartDateDraft] = useState(member.startDate || "");
  const [endDateDraft, setEndDateDraft] = useState(member.endDate || "");
  const [contractTypeDraft, setContractTypeDraft] = useState(member.contractType || "");
  const [contractFileUrlDraft, setContractFileUrlDraft] = useState(member.contractFileUrl || "");
  const [contractFileKeyDraft, setContractFileKeyDraft] = useState(member.contractFileKey || "");
  const [contractFileNameDraft, setContractFileNameDraft] = useState(member.contractFileName || "");
  const [contractIdsDraft, setContractIdsDraft] = useState<SelectedGeneratedContractItem[]>(
    member.contractIds || []
  );

  // Section 3: Comision edit state
  const [isEditingCommission, setIsEditingCommission] = useState(false);
  const [isSavingCommission, setIsSavingCommission] = useState(false);
  const [commissionTypeDraft, setCommissionTypeDraft] = useState(member.commissionType || "");
  const [commissionValueDraft, setCommissionValueDraft] = useState(member.commissionValue || "");
  const [commissionNotesDraft, setCommissionNotesDraft] = useState(member.commissionNotes || "");

  // Sync drafts when switching member or receiving external updates
  useEffect(() => {
    if (!isEditingGeneral) {
      setFirstNameDraft(member.firstName || "");
      setLastNameDraft(member.lastName || "");
      setEmailDraft(member.email || "");
      setPhoneDraft(member.phone || "");
      setPhotoUrlDraft(member.photoURL || "");
    }
  }, [member, isEditingGeneral]);

  useEffect(() => {
    if (!isEditingContract) {
      setStartDateDraft(member.startDate || "");
      setEndDateDraft(member.endDate || "");
      setContractTypeDraft(member.contractType || "");
      setContractFileUrlDraft(member.contractFileUrl || "");
      setContractFileKeyDraft(member.contractFileKey || "");
      setContractFileNameDraft(member.contractFileName || "");
      setContractIdsDraft(member.contractIds || []);
    }
  }, [member, isEditingContract]);

  useEffect(() => {
    if (!isEditingCommission) {
      setCommissionTypeDraft(member.commissionType || "");
      setCommissionValueDraft(member.commissionValue || "");
      setCommissionNotesDraft(member.commissionNotes || "");
    }
  }, [member, isEditingCommission]);

  // Escape cancels whichever card is currently being edited
  useEffect(() => {
    const anyEditing = isEditingGeneral || isEditingContract || isEditingCommission;
    const anySaving = isSavingGeneral || isSavingContract || isSavingCommission || isUploadingPhoto;
    if (!anyEditing || anySaving) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setIsEditingGeneral(false);
      setIsEditingContract(false);
      setIsEditingCommission(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isEditingGeneral,
    isEditingContract,
    isEditingCommission,
    isSavingGeneral,
    isSavingContract,
    isSavingCommission,
    isUploadingPhoto,
  ]);

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setIsUploadingPhoto(true);
    try {
      const url = await uploadAdminTeamMemberPhoto(member, file);
      setPhotoUrlDraft(url);
      toast.success("Fotografia a fost încărcată.");
    } catch (err: any) {
      toast.error(err?.message || "Eroare la încărcarea fotografiei.");
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleSaveGeneral = async () => {
    const cleanFirst = firstNameDraft.trim();
    const cleanLast = lastNameDraft.trim();
    const cleanEmail = emailDraft.trim().toLowerCase();
    const cleanPhone = phoneDraft.trim();

    if (!cleanFirst) {
      toast.error("Prenumele este obligatoriu.");
      return;
    }
    if (!cleanEmail || !cleanEmail.includes("@")) {
      toast.error("Adresa de email introdusă nu este validă.");
      return;
    }

    setIsSavingGeneral(true);
    try {
      const updated = await saveAdminTeamMemberProfile(
        member,
        {
          firstName: cleanFirst,
          lastName: cleanLast,
          email: cleanEmail,
          phone: cleanPhone,
          photoURL: photoUrlDraft.trim(),
        },
        currentUserId
      );
      onMemberUpdated({
        ...updated,
        staffId: updated.staffId || displayId,
      });
      setIsEditingGeneral(false);
      toast.success("Datele generale au fost salvate!");
    } catch (err: any) {
      toast.error(err?.message || "Eroare la salvarea datelor generale.");
    } finally {
      setIsSavingGeneral(false);
    }
  };

  const handleSaveContract = async () => {
    const cleanStart = startDateDraft.trim();
    const cleanEnd = endDateDraft.trim();
    if (cleanStart && cleanEnd && cleanEnd < cleanStart) {
      toast.error("Data de încheiere nu poate fi anterioară datei de start.");
      return;
    }

    setIsSavingContract(true);
    try {
      const updated = await saveAdminTeamMemberProfile(
        member,
        {
          startDate: cleanStart,
          endDate: cleanEnd,
          contractType: contractTypeDraft.trim(),
          contractFileUrl: contractFileUrlDraft.trim(),
          contractFileKey: contractFileKeyDraft.trim(),
          contractFileName: contractFileNameDraft.trim(),
          contractIds: contractIdsDraft,
        },
        currentUserId
      );
      onMemberUpdated({
        ...updated,
        staffId: updated.staffId || displayId,
      });
      setIsEditingContract(false);
      toast.success(
        updated.status === "suspended" && isMemberEndDateExpired(updated.endDate)
          ? "Datele de contract au fost salvate (cont suspendat automat — data de încheiere expirată)."
          : "Datele de contract au fost salvate!"
      );
    } catch (err: any) {
      toast.error(err?.message || "Eroare la salvarea datelor de contract.");
    } finally {
      setIsSavingContract(false);
    }
  };

  const handleSaveCommission = async () => {
    setIsSavingCommission(true);
    try {
      const updated = await saveAdminTeamMemberProfile(
        member,
        {
          commissionType: commissionTypeDraft.trim(),
          commissionValue: commissionValueDraft.trim(),
          commissionNotes: commissionNotesDraft.trim(),
        },
        currentUserId
      );
      onMemberUpdated({
        ...updated,
        staffId: updated.staffId || displayId,
      });
      setIsEditingCommission(false);
      toast.success("Datele de comision au fost salvate!");
    } catch (err: any) {
      toast.error(err?.message || "Eroare la salvarea datelor de comision.");
    } finally {
      setIsSavingCommission(false);
    }
  };

  const activeContractType = isEditingContract ? contractTypeDraft : member.contractType;
  const showFilePicker = isIntermediereFileContractOption(activeContractType);
  const showPlatformContracts =
    hasDocumentsAccess && isIntermedierePlatformContractOption(activeContractType);

  const activePhotoUrl = isEditingGeneral ? photoUrlDraft : member.photoURL;
  const safeTelHref = buildSafeTelHref(member.phone);

  return (
    <div className="w-full h-full bg-gray-50 flex flex-col overflow-hidden font-sans">
      {/* Top Sticky Header matching ContactDetailView */}
      <MolDetailHeaderBar
        onBack={onBack}
        backTitle="Înapoi"
        title={member.name || member.email}
        entityId={displayId || undefined}
      />

      {/* Scrollable Content matching ContactDetailView */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
        <div className="max-w-5xl mx-auto space-y-4">
          {/* 1. GENERAL SECTION */}
          <section className="p-5 sm:p-6 bg-white border border-gray-200 rounded-xl shadow-2xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <UserCheck size={14} className="text-brand-gold" />
                <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  General
                </h2>
              </div>

              {canEdit &&
                (isEditingGeneral ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isSavingGeneral || isUploadingPhoto}
                      onClick={() => setIsEditingGeneral(false)}
                      className="h-[40px] sm:h-7 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[13px] sm:text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <X size={12} />
                      <span>Anulează</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSavingGeneral || isUploadingPhoto}
                      onClick={() => void handleSaveGeneral()}
                      className="h-[40px] sm:h-7 px-3 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-semibold flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer shadow-2xs"
                    >
                      {isSavingGeneral ? (
                        <Loader2 size={12} className="animate-spin text-brand-gold" />
                      ) : (
                        <Check size={12} className="text-brand-gold" />
                      )}
                      <span>{isSavingGeneral ? "Se salvează..." : "Salvează"}</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setFirstNameDraft(member.firstName || "");
                      setLastNameDraft(member.lastName || "");
                      setEmailDraft(member.email || "");
                      setPhoneDraft(member.phone || "");
                      setPhotoUrlDraft(member.photoURL || "");
                      setIsEditingGeneral(true);
                    }}
                    className="h-[40px] sm:h-7 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy text-[13px] sm:text-[11px] font-semibold flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
                  >
                    <Pencil size={11} className="text-brand-gold" />
                    <span>Modifică</span>
                  </button>
                ))}
            </div>

            {/* Avatar + ID row */}
            <div className="flex flex-wrap items-center gap-4 pb-2 border-b border-gray-100/80">
              <div className="w-16 h-16 rounded-full overflow-hidden border border-gray-200 bg-brand-navy/5 flex items-center justify-center shrink-0">
                {activePhotoUrl ? (
                  <img
                    src={activePhotoUrl}
                    alt={member.name}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="text-[16px] sm:text-base font-semibold text-brand-navy uppercase select-none">
                    {getInitials(
                      isEditingGeneral ? firstNameDraft : member.firstName,
                      isEditingGeneral ? lastNameDraft : member.lastName,
                      member.name || member.email
                    )}
                  </span>
                )}
              </div>

              <div className="flex-1 min-w-[180px] space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[14px] sm:text-[12px] font-semibold text-brand-navy">Poză profil</span>
                  {displayId && (
                    <span className="table-id-badge">
                      <UserCheck size={11} className="text-gray-400 shrink-0" />
                      <span>{displayId.replace(/^#+/, "")}</span>
                    </span>
                  )}
                </div>

                {isEditingGeneral ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handlePhotoSelected}
                      disabled={isUploadingPhoto || isSavingGeneral}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isUploadingPhoto || isSavingGeneral}
                      onClick={() => photoInputRef.current?.click()}
                      className="h-[40px] sm:h-7 px-2.5 rounded-md border border-gray-200 bg-gray-50 hover:bg-amber-50/40 hover:border-brand-gold text-[13px] sm:text-[11px] font-medium text-brand-navy inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isUploadingPhoto ? (
                        <Loader2 size={12} className="animate-spin text-brand-gold" />
                      ) : (
                        <Camera size={12} className="text-brand-gold" />
                      )}
                      <span>
                        {isUploadingPhoto
                          ? "Se încarcă..."
                          : activePhotoUrl
                            ? "Schimbă poza"
                            : "Încarcă poză"}
                      </span>
                    </button>
                    {activePhotoUrl && (
                      <button
                        type="button"
                        disabled={isUploadingPhoto || isSavingGeneral}
                        onClick={() => setPhotoUrlDraft("")}
                        className="h-[40px] sm:h-7 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 text-[13px] sm:text-[11px] font-medium text-gray-600 inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 size={11} />
                        <span>Elimină</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-[13px] sm:text-[11px] text-gray-500">
                    {activePhotoUrl ? "Fotografie profil activă" : "Fără fotografie încărcată"}
                  </p>
                )}
              </div>
            </div>

            {/* Table fields in ContactDetailView inline grid */}
            <div className={`grid grid-cols-1 md:grid-cols-2 ${isEditingGeneral ? "gap-[16px]" : "gap-4"}`}>
              <InlineDetailField
                label="Prenume"
                value={member.firstName || "-"}
                editValue={firstNameDraft}
                isEditing={isEditingGeneral}
                onChange={setFirstNameDraft}
                placeholder="ex: Andrei"
                valueClassName="text-brand-navy font-normal"
              />

              <InlineDetailField
                label="Nume"
                value={member.lastName || "-"}
                editValue={lastNameDraft}
                isEditing={isEditingGeneral}
                onChange={setLastNameDraft}
                placeholder="ex: Popescu"
                valueClassName="text-brand-navy font-normal"
              />

              <InlineDetailField
                label="Email"
                type="email"
                value={
                  member.email ? (
                    <a
                      href={`mailto:${member.email}`}
                      className="inline-flex items-center gap-1.5 text-brand-navy hover:text-brand-gold transition-colors"
                    >
                      <Mail size={12} className="text-brand-gold shrink-0" />
                      <span>{member.email}</span>
                    </a>
                  ) : (
                    "-"
                  )
                }
                editValue={emailDraft}
                copyValue={member.email || undefined}
                isEditing={isEditingGeneral}
                onChange={setEmailDraft}
                placeholder="ex: andrei@agentie.ro"
              />

              <InlineDetailField
                label="Telefon"
                type="tel"
                value={
                  member.phone ? (
                    <a
                      href={safeTelHref || undefined}
                      className="inline-flex items-center gap-1.5 text-brand-navy hover:text-brand-gold transition-colors tabular-nums"
                    >
                      <Phone size={12} className="text-brand-gold shrink-0" />
                      <span>{member.phone}</span>
                    </a>
                  ) : (
                    "-"
                  )
                }
                editValue={phoneDraft}
                copyValue={member.phone || undefined}
                isEditing={isEditingGeneral}
                onChange={setPhoneDraft}
                placeholder="ex: 0722 000 000"
              />
            </div>
          </section>

          {/* 2 & 3. CONTRACT + COMISION ON THE SAME ROW */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {/* CONTRACT SECTION */}
            <section className="p-5 sm:p-6 bg-white border border-gray-200 rounded-xl shadow-2xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div className="flex items-center gap-2">
                  <FileSignature size={14} className="text-brand-gold" />
                  <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                    Contract
                  </h2>
                </div>

                {canEdit &&
                  (isEditingContract ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isSavingContract}
                        onClick={() => setIsEditingContract(false)}
                        className="h-[40px] sm:h-7 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[13px] sm:text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <X size={12} />
                        <span>Anulează</span>
                      </button>
                      <button
                        type="button"
                        disabled={isSavingContract}
                        onClick={() => void handleSaveContract()}
                        className="h-[40px] sm:h-7 px-3 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-semibold flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer shadow-2xs"
                      >
                        {isSavingContract ? (
                          <Loader2 size={12} className="animate-spin text-brand-gold" />
                        ) : (
                          <Check size={12} className="text-brand-gold" />
                        )}
                        <span>{isSavingContract ? "Se salvează..." : "Salvează"}</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setStartDateDraft(member.startDate || "");
                        setEndDateDraft(member.endDate || "");
                        setContractTypeDraft(member.contractType || "");
                        setContractFileUrlDraft(member.contractFileUrl || "");
                        setContractFileKeyDraft(member.contractFileKey || "");
                        setContractFileNameDraft(member.contractFileName || "");
                        setContractIdsDraft(member.contractIds || []);
                        setIsEditingContract(true);
                      }}
                      className="h-[40px] sm:h-7 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy text-[13px] sm:text-[11px] font-semibold flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
                    >
                      <Pencil size={11} className="text-brand-gold" />
                      <span>Modifică</span>
                    </button>
                  ))}
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Data start */}
                  <div className="min-w-0 font-sans">
                    <label className="text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy block select-none">
                      Data start
                    </label>
                    {isEditingContract ? (
                      <input
                        type="date"
                        value={startDateDraft}
                        onChange={(e) => setStartDateDraft(e.target.value)}
                        disabled={isSavingContract}
                        className="w-full h-[48px] sm:h-9 px-3 bg-gray-50/90 hover:bg-gray-100/70 focus:bg-amber-50/35 border border-gray-200 focus:border-brand-gold rounded-md text-[14px] sm:text-[12px] text-gray-900 outline-none transition-colors tabular-nums"
                      />
                    ) : (
                      <div className="min-h-[48px] sm:min-h-9 py-[7px] border border-transparent text-[14px] sm:text-[12px] leading-[20px] font-normal text-gray-900 tabular-nums">
                        {member.startDate ? (
                          formatIsoDateRo(member.startDate)
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Data încheiere */}
                  <div className="min-w-0 font-sans">
                    <label className="text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy block select-none">
                      Data încheiere
                    </label>
                    {isEditingContract ? (
                      <input
                        type="date"
                        value={endDateDraft}
                        onChange={(e) => setEndDateDraft(e.target.value)}
                        disabled={isSavingContract}
                        className="w-full h-[48px] sm:h-9 px-3 bg-gray-50/90 hover:bg-gray-100/70 focus:bg-amber-50/35 border border-gray-200 focus:border-brand-gold rounded-md text-[14px] sm:text-[12px] text-gray-900 outline-none transition-colors tabular-nums"
                      />
                    ) : (
                      <div className="min-h-[48px] sm:min-h-9 py-[7px] border border-transparent text-[14px] sm:text-[12px] leading-[20px] font-normal text-gray-900 tabular-nums">
                        {member.endDate ? (
                          formatIsoDateRo(member.endDate)
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Document (contract) — identical Intermediere contract field pattern */}
                <div className="space-y-3">
                  <InlineDetailField
                    label="Document (contract)"
                    options={contractOptions}
                    emptyOptionLabel="Selectează tipul de contract..."
                    isEditing={isEditingContract}
                    value={member.contractType || "-"}
                    editValue={contractTypeDraft}
                    onChange={setContractTypeDraft}
                  />

                  {showFilePicker && (
                    <MolIntermediereContractFile
                      size="md"
                      label="Fișier contract"
                      isEditing={isEditingContract}
                      disabled={isSavingContract}
                      value={{
                        fileUrl: isEditingContract
                          ? contractFileUrlDraft
                          : member.contractFileUrl,
                        fileKey: isEditingContract
                          ? contractFileKeyDraft
                          : member.contractFileKey,
                        fileName: isEditingContract
                          ? contractFileNameDraft
                          : member.contractFileName,
                      }}
                      onChange={(next) => {
                        setContractFileUrlDraft(next.fileUrl);
                        setContractFileKeyDraft(next.fileKey);
                        setContractFileNameDraft(next.fileName);
                      }}
                    />
                  )}

                  {showPlatformContracts && (
                    <MolGeneratedContractsPicker
                      size="md"
                      label="Contracte generate"
                      isEditing={isEditingContract}
                      disabled={isSavingContract}
                      selected={isEditingContract ? contractIdsDraft : member.contractIds}
                      onChange={setContractIdsDraft}
                    />
                  )}
                </div>
              </div>
            </section>

            {/* COMISION SECTION (on the same row as Contract) */}
            <section className="p-5 sm:p-6 bg-white border border-gray-200 rounded-xl shadow-2xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div className="flex items-center gap-2">
                  <Percent size={14} className="text-brand-gold" />
                  <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                    Comision
                  </h2>
                </div>

                {canEdit &&
                  (isEditingCommission ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isSavingCommission}
                        onClick={() => setIsEditingCommission(false)}
                        className="h-[40px] sm:h-7 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[13px] sm:text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <X size={12} />
                        <span>Anulează</span>
                      </button>
                      <button
                        type="button"
                        disabled={isSavingCommission}
                        onClick={() => void handleSaveCommission()}
                        className="h-[40px] sm:h-7 px-3 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-semibold flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer shadow-2xs"
                      >
                        {isSavingCommission ? (
                          <Loader2 size={12} className="animate-spin text-brand-gold" />
                        ) : (
                          <Check size={12} className="text-brand-gold" />
                        )}
                        <span>{isSavingCommission ? "Se salvează..." : "Salvează"}</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setCommissionTypeDraft(member.commissionType || "");
                        setCommissionValueDraft(member.commissionValue || "");
                        setCommissionNotesDraft(member.commissionNotes || "");
                        setIsEditingCommission(true);
                      }}
                      className="h-[40px] sm:h-7 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy text-[13px] sm:text-[11px] font-semibold flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
                    >
                      <Pencil size={11} className="text-brand-gold" />
                      <span>Modifică</span>
                    </button>
                  ))}
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <InlineDetailField
                    label="Tip comision"
                    options={[...COMMISSION_TYPE_OPTIONS]}
                    emptyOptionLabel="Selectează tipul..."
                    isEditing={isEditingCommission}
                    value={member.commissionType || "-"}
                    editValue={commissionTypeDraft}
                    onChange={setCommissionTypeDraft}
                  />

                  <InlineDetailField
                    label="Valoare comision"
                    type="text"
                    isEditing={isEditingCommission}
                    value={
                      member.commissionValue ? (
                        <span className="inline-flex items-center gap-1 tabular-nums text-brand-navy">
                          <Percent size={11} className="text-brand-gold shrink-0" />
                          <span>{member.commissionValue}</span>
                        </span>
                      ) : (
                        "-"
                      )
                    }
                    editValue={commissionValueDraft}
                    placeholder="ex: 50% sau 500 €"
                    onChange={setCommissionValueDraft}
                  />
                </div>

                <div className="min-w-0 font-sans">
                  <label className="text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy block select-none">
                    Observații comision
                  </label>
                  {isEditingCommission ? (
                    <AutoResizeTextarea
                      sizeVariant="md"
                      value={commissionNotesDraft}
                      onChange={(e) => setCommissionNotesDraft(e.target.value)}
                      disabled={isSavingCommission}
                      placeholder="Detalii grilă, praguri sau condiții speciale de comisionare..."
                    />
                  ) : (
                    <div className="min-h-[48px] sm:min-h-9 py-[7px] border border-transparent text-[14px] sm:text-[12px] leading-[20px] font-normal text-gray-900 whitespace-pre-wrap break-words">
                      {member.commissionNotes.trim() || <span className="text-gray-400">-</span>}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* 4. STATISTICI SECTION (intentionally empty for now per user instructions) */}
          <section className="p-5 sm:p-6 bg-white border border-gray-200 rounded-xl shadow-2xs">
            <div className="flex items-center gap-2 pb-3 border-b border-gray-100">
              <BarChart3 size={14} className="text-brand-gold" />
              <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                Statistici
              </h2>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
});

OrgAdministrativMemberDetail.displayName = "OrgAdministrativMemberDetail";

