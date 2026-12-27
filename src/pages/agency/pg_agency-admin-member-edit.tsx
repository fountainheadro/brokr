import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import {
  AlertCircle,
  Calendar,
  Check,
  Loader2,
  Mail,
  Phone,
  Shield,
  UserCheck,
  X,
  AlertTriangle,
} from "lucide-react";
import { updateProfile } from "firebase/auth";
import { collection, doc, getDoc, getDocs, setDoc } from "firebase/firestore";
import { CmpAgencyAdminLayout } from "../../ui/agency/cmp_agency-admin-layout";
import { MolDetailHeaderBar } from "../../ui/molecules/common/mol_detail-header-bar";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import { auth, db } from "../../lib/firebase";
import { clientDataHub } from "../../core/crm/svc_client-data-hub";
import { emitCrmCollectionUpdated } from "../../core/crm/svc_crm-client";
import type { TenantMembershipStatus, UserRole } from "../../core/tenancy/typ_tenant-context";
import {
  STATUS_DISPLAY_LABELS,
  formatIsoDateRo,
  isMemberEndDateExpired,
  splitMemberFullName,
} from "../../utils/userProfileSync";
import {
  ROLE_DISPLAY_LABELS,
  ROLE_DESCRIPTIONS,
  normalizeUserRole,
  canModifyTargetMember,
  getAssignableRolesForActor,
} from "../../core/tenancy/svc_rbac";

export interface EditableMemberRecord {
  id: string;
  userId: string;
  name: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  email: string;
  role: UserRole;
  status: TenantMembershipStatus;
  startDate?: string;
  endDate?: string;
  isPendingInvite?: boolean;
  invitedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

const INPUT_CLASS =
  "w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal text-gray-900 focus:bg-white focus:outline-none focus:border-brand-gold disabled:opacity-60 disabled:cursor-not-allowed transition-colors";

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

export const PgAgencyAdminMemberEdit: React.FC = () => {
  const navigate = useNavigate();
  const { memberId } = useParams<{ memberId: string }>();
  const location = useLocation();
  const stateMember = (location.state as { member?: EditableMemberRecord } | null)?.member || null;

  const { tenantContext, previewSession } = useTenantContext();

  const [member, setMember] = useState<EditableMemberRecord | null>(stateMember);
  const [isLoading, setIsLoading] = useState<boolean>(!stateMember);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Track whether the user has started editing so background fetches never overwrite typed changes
  const hasUserEditedRef = useRef<boolean>(false);
  const hydratedMemberKeyRef = useRef<string | null>(null);

  // Editable form drafts
  const [firstName, setFirstName] = useState<string>("");
  const [lastName, setLastName] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [role, setRole] = useState<UserRole>("agent");
  const [status, setStatus] = useState<TenantMembershipStatus>("active");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");

  const normalizeDateInput = (raw?: string | null): string => {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return "";
    const isoPrefix = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
    return isoPrefix ? isoPrefix[1] : trimmed;
  };

  const hydrateFormFromMember = useCallback((rec: EditableMemberRecord) => {
    const split = splitMemberFullName(rec.name || "");
    const resolvedFirst = (rec.firstName ?? "").trim() || split.firstName;
    const resolvedLast =
      (rec.firstName ?? "").trim() || (rec.lastName ?? "").trim()
        ? (rec.lastName ?? "").trim()
        : split.lastName;
    setFirstName(resolvedFirst);
    setLastName(resolvedLast);
    setPhone((rec.phone || "").trim());
    setEmail((rec.email || "").trim());
    setRole(normalizeUserRole(rec.role));
    setStatus(rec.status || "active");
    setStartDate(normalizeDateInput(rec.startDate));
    setEndDate(normalizeDateInput(rec.endDate));
  }, []);

  useEffect(() => {
    hasUserEditedRef.current = false;
    hydratedMemberKeyRef.current = null;
  }, [memberId]);

  useEffect(() => {
    if (stateMember && !hasUserEditedRef.current) {
      const stateKey = `state::${memberId || ""}::${stateMember.userId || stateMember.id || stateMember.email}`;
      if (hydratedMemberKeyRef.current !== stateKey) {
        hydratedMemberKeyRef.current = stateKey;
        setMember(stateMember);
        hydrateFormFromMember(stateMember);
      }
    }
  }, [stateMember, memberId, hydrateFormFromMember]);

  useEffect(() => {
    if (!tenantContext?.tenantId || !memberId) return;
    let cancelled = false;

    const loadMember = async () => {
      setIsLoading((prev) => (stateMember ? prev : true));
      setLoadError(null);
      try {
        const headers = await buildTenantAuthHeaders();
        const res = await fetch(`/api/tenant/members/${encodeURIComponent(memberId)}`, {
          headers,
          cache: "no-store",
        });
        let json: any = null;
        try {
          json = await res.json();
        } catch {
          json = null;
        }
        if (!res.ok || !json?.success || !json?.data) {
          throw new Error(json?.error?.message || "Nu s-au putut încărca datele membrului.");
        }
        if (cancelled) return;
        const fetched: EditableMemberRecord = json.data;
        if (!hasUserEditedRef.current) {
          setMember(fetched);
          hydrateFormFromMember(fetched);
        }
      } catch (err: any) {
        if (!cancelled) {
          setLoadError(err?.message || "Eroare la încărcarea membrului din baza de date.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadMember();
    return () => {
      cancelled = true;
    };
  }, [tenantContext?.tenantId, memberId, stateMember, hydrateFormFromMember]);

  const currentUserId = tenantContext?.userId || auth.currentUser?.uid || "";
  const currentUserEmail = (tenantContext?.userEmail || auth.currentUser?.email || "").toLowerCase();

  const isSelf = useMemo(() => {
    if (!member) return false;
    return (
      member.userId === currentUserId ||
      (Boolean(currentUserEmail) && member.email.toLowerCase() === currentUserEmail)
    );
  }, [member, currentUserId, currentUserEmail]);

  const assignableRoles = useMemo(
    () => getAssignableRolesForActor(tenantContext?.role),
    [tenantContext?.role]
  );

  const roleSelectOptions = useMemo(() => {
    const normalizedCurrent = normalizeUserRole(role);
    return assignableRoles.includes(normalizedCurrent)
      ? assignableRoles
      : [normalizedCurrent, ...assignableRoles];
  }, [assignableRoles, role]);

  const isProtectedOwner = Boolean(
    member &&
      tenantContext?.role &&
      !canModifyTargetMember(tenantContext.role, normalizeUserRole(member.role), isSelf)
  );
  const endDateExpired = isMemberEndDateExpired(endDate);
  const displayFullName =
    [firstName.trim(), lastName.trim()].filter(Boolean).join(" ") ||
    member?.name ||
    email ||
    "Editare Membru";
  const effectivePreviewStatus: TenantMembershipStatus =
    endDateExpired && status !== "revoked" ? "suspended" : status;

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!member || !memberId || isProtectedOwner) return;

    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();
    const cleanStart = normalizeDateInput(startDate);
    const cleanEnd = normalizeDateInput(endDate);

    if (!cleanFirst) {
      setSaveError("Prenumele este obligatoriu.");
      toast.error("Prenumele este obligatoriu.");
      return;
    }
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setSaveError("Adresa de email introdusă nu este validă.");
      toast.error("Adresa de email introdusă nu este validă.");
      return;
    }
    if (cleanStart && cleanEnd && cleanEnd < cleanStart) {
      setSaveError("Data de încetare nu poate fi anterioară datei de început.");
      toast.error("Data de încetare nu poate fi anterioară datei de început.");
      return;
    }
    if (isSelf && isMemberEndDateExpired(cleanEnd)) {
      setSaveError("Nu puteți seta o dată de încetare expirată pentru propriul cont.");
      toast.error("Nu puteți seta o dată de încetare expirată pentru propriul cont.");
      return;
    }

    setIsSaving(true);
    setSaveError(null);

    const effectiveRole = normalizeUserRole(isSelf ? (tenantContext?.role || member.role) : role);
    const effectiveStatus: TenantMembershipStatus = isSelf
      ? "active"
      : isMemberEndDateExpired(cleanEnd) && status !== "revoked"
        ? "suspended"
        : status;
    const fullName = [cleanFirst, cleanLast].filter(Boolean).join(" ") || cleanEmail.split("@")[0];
    const nowIso = new Date().toISOString();

    const syncStaffDirectlyInFirestore = async (
      tenantId: string,
      savedRec: EditableMemberRecord,
      previousEmailLower: string
    ) => {
      try {
        const staffSnap = await getDocs(collection(db, "tenants", tenantId, "staff"));
        const roleLabel = ROLE_DISPLAY_LABELS[normalizeUserRole(savedRec.role)] || "Agent";
        const staffStatus =
          savedRec.status === "active" || savedRec.status === "invited" ? "Activ" : "Inactiv";
        const updates: Promise<void>[] = [];
        staffSnap.forEach((docSnap) => {
          const data = docSnap.data() as Record<string, any>;
          const dEmail = String(data?.email || "").toLowerCase().trim();
          const dUid = String(data?.userId || "").trim();
          if (
            (dUid && (dUid === savedRec.userId || dUid === member.userId)) ||
            (dEmail && (dEmail === previousEmailLower || dEmail === savedRec.email.toLowerCase()))
          ) {
            updates.push(
              setDoc(
                doc(db, "tenants", tenantId, "staff", docSnap.id),
                {
                  tenantId,
                  userId: savedRec.userId,
                  name: savedRec.name,
                  firstName: savedRec.firstName || "",
                  lastName: savedRec.lastName || "",
                  phone: savedRec.phone || "",
                  email: savedRec.email,
                  role: roleLabel,
                  status: staffStatus,
                  startDate: savedRec.startDate || "",
                  endDate: savedRec.endDate || "",
                  updatedAt: savedRec.updatedAt || nowIso,
                },
                { merge: true }
              ).catch(() => {})
            );
          }
        });
        if (updates.length > 0) {
          await Promise.all(updates);
        }
      } catch {
        // Non-fatal: canonical membership doc is already saved
      }
    };

    const persistDirectlyToFirestore = async (): Promise<EditableMemberRecord> => {
      const tenantId = tenantContext?.tenantId;
      if (!tenantId || previewSession || !auth.currentUser) {
        throw new Error("Nu s-au putut salva modificările membrului.");
      }

      const previousEmailLower = (member.email || "").toLowerCase().trim();
      const canonicalUid = isSelf
        ? auth.currentUser.uid
        : member.userId || memberId || member.email;

      if (!isSelf && member.isPendingInvite) {
        const inviteRef = doc(db, "tenants", tenantId, "invites", cleanEmail);
        const storedInviteStatus: TenantMembershipStatus =
          effectiveStatus === "suspended" || effectiveStatus === "revoked"
            ? effectiveStatus
            : "active";
        await setDoc(
          inviteRef,
          {
            id: cleanEmail,
            tenantId,
            userId: cleanEmail,
            email: cleanEmail,
            name: fullName,
            firstName: cleanFirst,
            lastName: cleanLast,
            phone: cleanPhone,
            startDate: cleanStart,
            endDate: cleanEnd,
            role: effectiveRole,
            status: storedInviteStatus,
            updatedAt: nowIso,
          },
          { merge: true }
        );
        const directUpdated: EditableMemberRecord = {
          ...member,
          id: cleanEmail,
          userId: cleanEmail,
          email: cleanEmail,
          name: fullName,
          firstName: cleanFirst,
          lastName: cleanLast,
          phone: cleanPhone,
          startDate: cleanStart,
          endDate: cleanEnd,
          role: effectiveRole,
          status:
            storedInviteStatus === "suspended" || storedInviteStatus === "revoked"
              ? storedInviteStatus
              : "invited",
          isPendingInvite: true,
          updatedAt: nowIso,
        };
        await syncStaffDirectlyInFirestore(tenantId, directUpdated, previousEmailLower);
        return directUpdated;
      }

      const userDocRef = doc(db, "tenants", tenantId, "users", canonicalUid);
      const existingSnap = await getDoc(userDocRef).catch(() => null);
      const existingData = existingSnap?.exists()
        ? (existingSnap.data() as Record<string, any>)
        : null;

      if (existingData) {
        const mutableFields: Record<string, any> = {
          name: fullName,
          firstName: cleanFirst,
          lastName: cleanLast,
          phone: cleanPhone,
          email: cleanEmail,
          startDate: cleanStart,
          endDate: cleanEnd,
          updatedAt: nowIso,
        };
        if (existingData.tenantId !== tenantId) {
          mutableFields.tenantId = tenantId;
        }
        if (!isSelf) {
          mutableFields.role = effectiveRole;
          mutableFields.status = effectiveStatus;
        }
        await setDoc(userDocRef, mutableFields, { merge: true });
      } else {
        await setDoc(userDocRef, {
          id: canonicalUid,
          tenantId,
          userId: canonicalUid,
          email: cleanEmail,
          name: fullName,
          firstName: cleanFirst,
          lastName: cleanLast,
          phone: cleanPhone,
          startDate: cleanStart,
          endDate: cleanEnd,
          role: effectiveRole,
          status: effectiveStatus,
          permissions: tenantContext?.permissions || ["*"],
          authVersion: tenantContext?.userAuthVersion ?? 1,
          createdAt: member.createdAt || nowIso,
          updatedAt: nowIso,
        });
      }

      const verifiedSnap = await getDoc(userDocRef);
      if (!verifiedSnap.exists()) {
        throw new Error("Salvarea în baza de date nu a putut fi confirmată.");
      }

      const directUpdated: EditableMemberRecord = {
        ...member,
        id: canonicalUid,
        userId: canonicalUid,
        email: cleanEmail,
        name: fullName,
        firstName: cleanFirst,
        lastName: cleanLast,
        phone: cleanPhone,
        startDate: cleanStart,
        endDate: cleanEnd,
        role: effectiveRole,
        status: effectiveStatus,
        isPendingInvite: false,
        updatedAt: nowIso,
      };
      await syncStaffDirectlyInFirestore(tenantId, directUpdated, previousEmailLower);
      return directUpdated;
    };

    try {
      const headers = await buildTenantAuthHeaders();
      const targetKey = isSelf
        ? currentUserId || member.userId || memberId || member.email
        : member.userId || memberId || member.email;

      let updated: EditableMemberRecord | null = null;
      let apiError: Error | null = null;
      let isBusinessValidationError = false;

      try {
        const res = await fetch(`/api/tenant/members/${encodeURIComponent(targetKey)}`, {
          method: "PUT",
          headers,
          cache: "no-store",
          body: JSON.stringify({
            firstName: cleanFirst,
            lastName: cleanLast,
            phone: cleanPhone,
            email: cleanEmail,
            role: effectiveRole,
            status: effectiveStatus,
            startDate: cleanStart,
            endDate: cleanEnd,
          }),
        });
        let json: any = null;
        try {
          json = await res.json();
        } catch {
          json = null;
        }
        if (res.ok && json?.success && json?.data) {
          updated = json.data as EditableMemberRecord;
        } else {
          if (res.status === 400 || res.status === 409) {
            isBusinessValidationError = true;
          }
          apiError = new Error(
            json?.error?.message || `Nu s-au putut salva modificările membrului (HTTP ${res.status}).`
          );
        }
      } catch (networkErr: any) {
        apiError = networkErr instanceof Error ? networkErr : new Error("Eroare de conexiune la salvare.");
      }

      // If the server route failed for a non-validation reason (e.g. proxy/token hiccup),
      // persist directly through the authenticated Firebase Client SDK and verify read-back.
      if (!updated) {
        if (isBusinessValidationError) {
          throw apiError || new Error("Datele introduse nu sunt valide.");
        }
        try {
          updated = await persistDirectlyToFirestore();
        } catch (directErr: any) {
          throw new Error(
            apiError?.message ||
              directErr?.message ||
              "Nu s-au putut salva modificările membrului."
          );
        }
      } else if (isSelf && !previewSession && tenantContext?.tenantId && auth.currentUser?.uid) {
        // Double-check the canonical self Firestore doc matches the saved profile
        try {
          const selfRef = doc(db, "tenants", tenantContext.tenantId, "users", auth.currentUser.uid);
          const selfSnap = await getDoc(selfRef);
          const selfData = selfSnap.exists() ? (selfSnap.data() as Record<string, any>) : null;
          if (!selfData || selfData.name !== updated.name || selfData.firstName !== (updated.firstName || "")) {
            await persistDirectlyToFirestore();
          }
        } catch {
          // Already persisted via API
        }
      }

      // Keep Firebase Auth displayName aligned when editing own profile
      if (isSelf && auth.currentUser && updated.name && auth.currentUser.displayName !== updated.name) {
        void updateProfile(auth.currentUser, { displayName: updated.name }).catch(() => {});
      }

      hasUserEditedRef.current = false;
      setMember(updated);
      hydrateFormFromMember(updated);

      // Immediately propagate changes across CRM UI caches, collections, & tenant context
      clientDataHub.invalidateCollection("users");
      clientDataHub.invalidateCollection("staff");
      clientDataHub.invalidateCollection("personal");
      emitCrmCollectionUpdated("users");
      emitCrmCollectionUpdated("staff");
      emitCrmCollectionUpdated("personal");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("brokr:member-updated", { detail: updated }));
      }

      toast.success(
        updated.status === "suspended" && isMemberEndDateExpired(updated.endDate)
          ? `Modificările au fost salvate. Contul ${updated.name} a fost suspendat automat (data de încetare expirată).`
          : `Modificările pentru ${updated.name} au fost salvate și sincronizate.`
      );
      navigate("/agency/admin/members", { state: { updatedMember: updated } });
    } catch (err: any) {
      const msg = err?.message || "Eroare la salvarea modificărilor.";
      setSaveError(msg);
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const detailHeaderBar = (
    <MolDetailHeaderBar
      sticky={false}
      onBack={() =>
        window.history.length > 1 ? navigate(-1) : navigate("/agency/admin/members")
      }
      backTitle="Înapoi"
      centerSlot={
        <div className="flex-1 min-w-0 px-4 flex items-center gap-2.5">
          <h2 className="font-title text-[16px] sm:text-[14px] font-semibold text-brand-navy truncate tracking-tight leading-tight">
            {displayFullName}
          </h2>
          {isSelf && (
            <span className="text-[12px] sm:text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 border border-gray-200 shrink-0">
              Tu
            </span>
          )}
          {member && (
            <span
              className={`inline-flex items-center gap-1.5 text-[13px] sm:text-[11px] font-normal px-2 py-0.5 rounded border shrink-0 ${
                effectivePreviewStatus === "active"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : effectivePreviewStatus === "invited"
                    ? "bg-amber-50 text-amber-700 border-amber-200"
                    : "bg-red-50 text-red-700 border-red-200"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
              <span>{STATUS_DISPLAY_LABELS[effectivePreviewStatus] || effectivePreviewStatus}</span>
            </span>
          )}
        </div>
      }
      trailingSlot={
        member && !isProtectedOwner ? (
          <div className="flex items-center gap-2 px-4 border-l border-gray-200 h-full">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => navigate("/agency/admin/members")}
              className="h-[40px] sm:h-7 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[13px] sm:text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
            >
              <X size={12} />
              <span>Anulează</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving}
              className="h-[40px] sm:h-7 px-3 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer shadow-2xs"
            >
              {isSaving ? (
                <Loader2 size={12} className="animate-spin text-brand-gold" />
              ) : (
                <Check size={12} className="text-brand-gold" />
              )}
              <span>{isSaving ? "Se salvează..." : "Salvează"}</span>
            </button>
          </div>
        ) : undefined
      }
    />
  );

  return (
    <CmpAgencyAdminLayout title="Editare Membru Echipă" subHeader={detailHeaderBar}>
      <div className="max-w-4xl mx-auto space-y-4">
        {isLoading && !member ? (
          <div className="p-10 bg-white border border-gray-200 rounded-xl shadow-2xs text-center text-[13px] sm:text-xs text-gray-500">
            <span className="inline-flex items-center gap-2">
              <Loader2 size={14} className="animate-spin text-brand-gold" />
              Se încarcă profilul membrului...
            </span>
          </div>
        ) : loadError && !member ? (
          <div className="p-6 bg-white border border-red-200 rounded-xl shadow-2xs space-y-3">
            <div className="flex items-center gap-2 text-red-700 text-[13px] sm:text-xs font-medium">
              <AlertCircle size={15} className="shrink-0" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => navigate("/agency/admin/members")}
              className="h-[44px] sm:h-8 px-3 rounded-md bg-brand-navy text-white text-[13px] sm:text-xs font-semibold cursor-pointer"
            >
              Înapoi la Echipă & Roluri
            </button>
          </div>
        ) : member ? (
          <form id="agency-edit-member-form" onSubmit={handleSave} noValidate className="space-y-4">
            {loadError && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[13px] sm:text-xs">
                <AlertCircle size={14} className="shrink-0" />
                <span>{loadError}</span>
              </div>
            )}
            {saveError && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[13px] sm:text-xs">
                <AlertCircle size={14} className="shrink-0" />
                <span>{saveError}</span>
              </div>
            )}

            {isProtectedOwner && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[13px] sm:text-xs">
                <AlertTriangle size={14} className="shrink-0" />
                <span>Doar un Administrator poate modifica profilul sau rolul unui alt Administrator.</span>
              </div>
            )}

            {/* Section 1: Date Personale & Contact */}
            <div className="p-5 sm:p-6 bg-white border border-gray-200 rounded-xl shadow-2xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div className="flex items-center gap-2">
                  <UserCheck size={14} className="text-brand-gold" />
                  <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                    Date Personale & Contact
                  </h3>
                </div>
                <span className="text-[13px] sm:text-[11px] text-gray-400">
                  Sincronizat automat în întregul CRM
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-[13px] sm:text-[11px] font-semibold text-gray-600 block mb-1.5">
                    Prenume <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => {
                      hasUserEditedRef.current = true;
                      setFirstName(e.target.value);
                    }}
                    disabled={isSaving || isProtectedOwner}
                    placeholder="Ex: Alexandru"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className="text-[13px] sm:text-[11px] font-semibold text-gray-600 block mb-1.5">
                    Nume
                  </label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => {
                      hasUserEditedRef.current = true;
                      setLastName(e.target.value);
                    }}
                    disabled={isSaving || isProtectedOwner}
                    placeholder="Ex: Popescu"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className="text-[13px] sm:text-[11px] font-semibold text-gray-600 flex items-center gap-1.5 mb-1.5">
                    <Phone size={11} className="text-brand-gold" />
                    <span>Telefon</span>
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => {
                      hasUserEditedRef.current = true;
                      setPhone(e.target.value);
                    }}
                    disabled={isSaving || isProtectedOwner}
                    placeholder="Ex: 0722 123 456"
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>

                <div>
                  <label className="text-[13px] sm:text-[11px] font-semibold text-gray-600 flex items-center gap-1.5 mb-1.5">
                    <Mail size={11} className="text-brand-gold" />
                    <span>Email <span className="text-red-500">*</span></span>
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      hasUserEditedRef.current = true;
                      setEmail(e.target.value);
                    }}
                    disabled={isSaving || isProtectedOwner}
                    placeholder="nume@agentie.ro"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Rol, Stare Cont & Perioadă Colaborare */}
            <div className="p-5 sm:p-6 bg-white border border-gray-200 rounded-xl shadow-2xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div className="flex items-center gap-2">
                  <Shield size={14} className="text-brand-gold" />
                  <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                    Rol, Acces & Perioadă Colaborare
                  </h3>
                </div>
                {member.isPendingInvite && (
                  <span className="text-[13px] sm:text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                    Invitație în așteptare
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-[13px] sm:text-[11px] font-semibold text-gray-600 block mb-1.5">
                    Rol Atribuit
                  </label>
                  <select
                    value={role}
                    onChange={(e) => {
                      hasUserEditedRef.current = true;
                      setRole(e.target.value as UserRole);
                    }}
                    disabled={isSaving || isProtectedOwner || isSelf}
                    className={INPUT_CLASS}
                  >
                    {roleSelectOptions.map((roleOpt) => (
                      <option key={roleOpt} value={roleOpt}>
                        {ROLE_DISPLAY_LABELS[roleOpt]}
                      </option>
                    ))}
                  </select>
                  <p className="text-[12px] sm:text-[10px] text-gray-400 mt-1">
                    {isSelf
                      ? "Propriul rol nu poate fi modificat din motive de securitate."
                      : ROLE_DESCRIPTIONS[role]}
                  </p>
                </div>

                <div>
                  <label className="text-[13px] sm:text-[11px] font-semibold text-gray-600 block mb-1.5">
                    Stare Cont
                  </label>
                  <select
                    value={effectivePreviewStatus}
                    onChange={(e) => {
                      hasUserEditedRef.current = true;
                      setStatus(e.target.value as TenantMembershipStatus);
                    }}
                    disabled={isSaving || isProtectedOwner || isSelf || endDateExpired}
                    className={INPUT_CLASS}
                  >
                    {member.isPendingInvite && (
                      <option value="invited">{STATUS_DISPLAY_LABELS.invited}</option>
                    )}
                    <option value="active">{STATUS_DISPLAY_LABELS.active}</option>
                    <option value="suspended">{STATUS_DISPLAY_LABELS.suspended}</option>
                    <option value="revoked">{STATUS_DISPLAY_LABELS.revoked}</option>
                  </select>
                  {isSelf && (
                    <p className="text-[12px] sm:text-[10px] text-gray-400 mt-1">
                      Nu vă puteți suspenda sau revoca propriul cont.
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-[13px] sm:text-[11px] font-semibold text-gray-600 flex items-center gap-1.5 mb-1.5">
                    <Calendar size={11} className="text-brand-gold" />
                    <span>Data Început</span>
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      hasUserEditedRef.current = true;
                      setStartDate(e.target.value);
                    }}
                    disabled={isSaving || isProtectedOwner}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>

                <div>
                  <label className="text-[13px] sm:text-[11px] font-semibold text-gray-600 flex items-center gap-1.5 mb-1.5">
                    <Calendar size={11} className="text-brand-gold" />
                    <span>Data Încetare (Suspendare Automată)</span>
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    min={startDate || undefined}
                    onChange={(e) => {
                      hasUserEditedRef.current = true;
                      setEndDate(e.target.value);
                    }}
                    disabled={isSaving || isProtectedOwner}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                  <p className="text-[12px] sm:text-[10px] text-gray-400 mt-1">
                    Opțional. După expirarea datei de încetare, accesul utilizatorului este suspendat automat.
                  </p>
                </div>
              </div>

              {endDate && (
                <div
                  className={`flex items-start gap-2.5 p-3 rounded-lg border text-[13px] sm:text-xs ${
                    endDateExpired
                      ? "bg-red-50 border-red-200 text-red-700"
                      : "bg-amber-50/70 border-amber-200 text-amber-800"
                  }`}
                >
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    {endDateExpired ? (
                      isSelf ? (
                        <span>
                          Data de încetare ({formatIsoDateRo(endDate)}) este în trecut. Nu puteți seta o dată
                          expirată pentru propriul cont.
                        </span>
                      ) : (
                        <span>
                          Data de încetare (<strong>{formatIsoDateRo(endDate)}</strong>) a trecut. La salvare,
                          contul acestui utilizator va fi trecut automat în starea <strong>Suspendat</strong>, iar
                          accesul său va fi blocat imediat.
                        </span>
                      )
                    ) : (
                      <span>
                        Contul va rămâne activ până inclusiv pe{" "}
                        <strong>{formatIsoDateRo(endDate)}</strong>, urmând să fie suspendat automat după această
                        dată.
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Action Bar */}
            {!isProtectedOwner && (
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => navigate("/agency/admin/members")}
                  className="h-[44px] sm:h-8 px-3.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  Anulează
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="h-[44px] sm:h-8 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-2 transition-colors shadow-xs cursor-pointer disabled:opacity-60"
                >
                  {isSaving ? (
                    <Loader2 size={13} className="animate-spin text-brand-gold" />
                  ) : (
                    <Check size={13} className="text-brand-gold" />
                  )}
                  <span>{isSaving ? "Se salvează..." : "Salvează Modificările"}</span>
                </button>
              </div>
            )}
          </form>
        ) : null}
      </div>
    </CmpAgencyAdminLayout>
  );
};
