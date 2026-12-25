import React, { createContext, useCallback, useContext, useMemo } from "react";
import {
  getRecordTransactionSection,
  leadsService,
  type Lead,
} from "../../services/leadsService";
import {
  contactsService,
  isOwnerContactType,
  type Contact,
  type ContactType,
} from "../../services/contactsService";
import { staffService, type StaffMember } from "../../services/staffService";
import { normalizeSequentialEntityCode } from "../../utils/entityIdFormat";
import { splitMemberFullName } from "../../utils/userProfileSync";

export interface AgencyMemberRef {
  id?: string;
  userId?: string;
  name?: string;
  email?: string;
  role?: string;
  status?: string;
  phone?: string;
}

export interface SyncedUserProfileRef {
  uid?: string;
  fullName?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  role?: string;
}

export interface ContactNavRef {
  contact?: Contact | null;
  id?: string | null;
  code?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  recordId?: string | null;
  recordCode?: string | null;
  roleHint?: "owner" | "client" | "property" | "cerere";
  transactionHint?: "Inchiriere" | "Vanzare";
}

export interface StaffNavRef {
  member?: StaffMember | null;
  id?: string | null;
  userId?: string | null;
  code?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  recordId?: string | null;
}

interface EntityNavigationContextValue {
  isAvailable: boolean;
  openContact: (ref: ContactNavRef) => void;
  openStaff: (ref: StaffNavRef) => void;
}

const DEFAULT_CONTEXT: EntityNavigationContextValue = {
  isAvailable: false,
  openContact: () => {},
  openStaff: () => {},
};

const EntityNavigationContext = createContext<EntityNavigationContextValue>(DEFAULT_CONTEXT);

const PLACEHOLDER_LABELS = new Set([
  "",
  "-",
  "—",
  "–",
  "n/a",
  "na",
  "nespecificat",
  "nespecificata",
  "neasignat",
  "nealocat",
  "fara agent",
  "fara contact",
  "fara nume",
  "necunoscut",
  "neprecizat",
  "necompletat",
  "anonim",
]);

export const normalizePersonText = (value?: string | null): string =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

export const stripTrailingEntityCode = (value?: string | null): string =>
  String(value || "")
    .replace(/\s*\(\s*#?(?:st|co|pr|ld|cr)\d+\s*\)\s*$/i, "")
    .replace(/\s+#?(?:st|co)\d+\s*$/i, "")
    .trim();

export const isMeaningfulPersonLabel = (value?: string | null): boolean => {
  const cleaned = stripTrailingEntityCode(value);
  if (!cleaned) return false;
  return !PLACEHOLDER_LABELS.has(normalizePersonText(cleaned));
};

const normalizePhoneTail = (value?: string | null): string => {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length < 7) return "";
  return digits.length > 9 ? digits.slice(-9) : digits;
};

const normalizeCodeKey = (value?: string | null): string => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const normalized = normalizeSequentialEntityCode(raw.replace(/^#/, ""));
  return (normalized || raw.replace(/^#/, "")).toUpperCase();
};

const normalizeEmail = (value?: string | null): string =>
  String(value || "").trim().toLowerCase();

interface ContactLookupHints {
  ids: Set<string>;
  codes: Set<string>;
  phones: Set<string>;
  emails: Set<string>;
  names: Set<string>;
  recordIds: Set<string>;
  recordCodes: Set<string>;
}

const buildContactHints = (ref: ContactNavRef, linkedLead?: Lead | null): ContactLookupHints => {
  const ids = new Set<string>();
  const codes = new Set<string>();
  const phones = new Set<string>();
  const emails = new Set<string>();
  const names = new Set<string>();
  const recordIds = new Set<string>();
  const recordCodes = new Set<string>();

  const addId = (v?: string | null) => {
    const t = String(v || "").trim();
    if (t && !/^(?:fallback|temp|contact)-/i.test(t)) ids.add(t);
  };
  const addCode = (v?: string | null) => {
    const k = normalizeCodeKey(v);
    if (k && /^(?:CO|CL|C)\d+$/i.test(k)) codes.add(k);
  };
  const addPhone = (v?: string | null) => {
    const tail = normalizePhoneTail(v);
    if (tail) phones.add(tail);
  };
  const addEmail = (v?: string | null) => {
    const e = normalizeEmail(v);
    if (e && e.includes("@")) emails.add(e);
  };
  const addName = (v?: string | null) => {
    const cleaned = stripTrailingEntityCode(v);
    if (isMeaningfulPersonLabel(cleaned)) {
      const n = normalizePersonText(cleaned);
      if (n.length >= 2) names.add(n);
    }
  };

  addId(ref.id);
  addCode(ref.code);
  addPhone(ref.phone);
  addEmail(ref.email);
  addName(ref.name);
  if (ref.recordId) recordIds.add(String(ref.recordId).trim());
  if (ref.recordCode) recordCodes.add(normalizeCodeKey(ref.recordCode));

  if (linkedLead) {
    if (linkedLead.id) recordIds.add(String(linkedLead.id).trim());
    const anyLead = linkedLead as Lead & Record<string, any>;
    if (anyLead.propertyId) recordCodes.add(normalizeCodeKey(anyLead.propertyId));
    if (anyLead.cerereId) recordCodes.add(normalizeCodeKey(anyLead.cerereId));
    if (anyLead.leadId) recordCodes.add(normalizeCodeKey(anyLead.leadId));

    const selectedContacts = linkedLead.criteriiFormular?.selectedContacts;
    if (Array.isArray(selectedContacts)) {
      for (const sc of selectedContacts) {
        addId(sc?.id);
        addCode(sc?.code);
        addName(sc?.name);
        addPhone(sc?.phone);
      }
    }

    const cf = anyLead.customFields as Record<string, any> | undefined;
    addId(cf?.contactDocId);
    addId(cf?.contactId);
    addId(cf?.ownerContactId);
    addId(cf?.clientContactId);
    addCode(cf?.contactCode);
    addCode(cf?.contactId);

    const isPropertyLike = ref.roleHint === "owner" || ref.roleHint === "property";
    if (isPropertyLike) {
      addName(linkedLead.ownerName);
      addPhone(linkedLead.ownerPhone);
      addName(cf?.ownerName);
      addPhone(cf?.ownerPhone);
      addEmail(cf?.ownerEmail);
    }
    addName(cf?.clientName);
    addName(cf?.ownerName);
    addName(linkedLead.ownerName);
    addName(anyLead.name);
    addPhone(cf?.clientPhone);
    addPhone(cf?.ownerPhone);
    addPhone(linkedLead.ownerPhone);
    addPhone(anyLead.phone);
    addEmail(cf?.clientEmail);
    addEmail(cf?.ownerEmail);
    addEmail(anyLead.email);
  }

  return { ids, codes, phones, emails, names, recordIds, recordCodes };
};

const findContactInList = (
  list: Contact[],
  hints: ContactLookupHints,
  roleHint?: ContactNavRef["roleHint"]
): Contact | undefined => {
  if (!list.length) return undefined;

  if (hints.ids.size > 0) {
    const byId = list.find((c) => c.id && hints.ids.has(c.id));
    if (byId) return byId;
  }

  if (hints.codes.size > 0) {
    const byCode = list.find((c) => {
      const code = normalizeCodeKey(c.contactId);
      return Boolean(code && hints.codes.has(code));
    });
    if (byCode) return byCode;
  }

  const preferOwner = roleHint === "owner" || roleHint === "property";

  if (hints.phones.size > 0) {
    const phoneMatches = list.filter((c) => {
      const p1 = normalizePhoneTail(c.phone);
      const p2 = normalizePhoneTail(c.advancedContact?.telefon);
      return (p1 && hints.phones.has(p1)) || (p2 && hints.phones.has(p2));
    });
    if (phoneMatches.length > 0) {
      if (preferOwner) {
        return phoneMatches.find((c) => isOwnerContactType(c.type)) || phoneMatches[0];
      }
      return phoneMatches.find((c) => !isOwnerContactType(c.type)) || phoneMatches[0];
    }
  }

  if (hints.emails.size > 0) {
    const byEmail = list.find((c) => {
      const e1 = normalizeEmail(c.email);
      const e2 = normalizeEmail(c.advancedContact?.email);
      return (e1 && hints.emails.has(e1)) || (e2 && hints.emails.has(e2));
    });
    if (byEmail) return byEmail;
  }

  if (hints.names.size > 0) {
    const nameMatches = list.filter((c) => {
      const full = normalizePersonText(`${c.firstName || ""} ${c.lastName || ""}`);
      const rev = normalizePersonText(`${c.lastName || ""} ${c.firstName || ""}`);
      const comp = normalizePersonText(c.company);
      return (
        (full && hints.names.has(full)) ||
        (rev && hints.names.has(rev)) ||
        (comp && hints.names.has(comp))
      );
    });
    if (nameMatches.length > 0) {
      if (preferOwner) {
        return nameMatches.find((c) => isOwnerContactType(c.type)) || nameMatches[0];
      }
      return nameMatches.find((c) => !isOwnerContactType(c.type)) || nameMatches[0];
    }
  }

  if (hints.recordIds.size > 0 || hints.recordCodes.size > 0) {
    const recordMatches = list.filter((c) => {
      const pid = String(c.propertyId || "").trim();
      const pidCode = normalizeCodeKey(pid);
      return Boolean(
        (pid && hints.recordIds.has(pid)) || (pidCode && hints.recordCodes.has(pidCode))
      );
    });
    if (recordMatches.length > 0) {
      if (preferOwner) {
        return recordMatches.find((c) => isOwnerContactType(c.type)) || recordMatches[0];
      }
      return recordMatches.find((c) => !isOwnerContactType(c.type)) || recordMatches[0];
    }
  }

  return undefined;
};

const buildFallbackContact = (ref: ContactNavRef, linkedLead?: Lead | null): Contact => {
  const anyLead = linkedLead as (Lead & Record<string, any>) | null | undefined;
  const cf = anyLead?.customFields as Record<string, any> | undefined;
  const firstSelected = linkedLead?.criteriiFormular?.selectedContacts?.[0];
  const isOwnerLike = ref.roleHint === "owner" || ref.roleHint === "property";
  const rawName =
    stripTrailingEntityCode(ref.name) ||
    (isOwnerLike
      ? stripTrailingEntityCode(linkedLead?.ownerName) ||
        stripTrailingEntityCode(cf?.ownerName) ||
        stripTrailingEntityCode(firstSelected?.name) ||
        stripTrailingEntityCode(anyLead?.name)
      : stripTrailingEntityCode(firstSelected?.name) ||
        stripTrailingEntityCode(cf?.clientName) ||
        stripTrailingEntityCode(anyLead?.name)) ||
    "Contact";

  const { firstName, lastName } = splitMemberFullName(rawName);
  const phone =
    String(
      ref.phone ||
        (isOwnerLike
          ? linkedLead?.ownerPhone || cf?.ownerPhone || firstSelected?.phone || anyLead?.phone
          : firstSelected?.phone || cf?.clientPhone || anyLead?.phone) ||
        ""
    ).trim();
  const email =
    String(
      ref.email ||
        (isOwnerLike
          ? cf?.ownerEmail || anyLead?.email
          : cf?.clientEmail || anyLead?.email) ||
        ""
    ).trim();

  const tx =
    ref.transactionHint ||
    (linkedLead && getRecordTransactionSection(linkedLead) === "Vanzare"
      ? "Vanzare"
      : "Inchiriere");
  const type: ContactType = isOwnerLike
    ? tx === "Vanzare"
      ? "Seller"
      : "Landlord"
    : tx === "Vanzare"
      ? "Buyer"
      : "Renter";

  const displayCode = normalizeCodeKey(ref.code || firstSelected?.code) || undefined;

  return {
    id: ref.id || `contact-${ref.recordId || displayCode || normalizePersonText(rawName) || Date.now()}`,
    contactId: displayCode,
    firstName: firstName || rawName,
    lastName: lastName || "",
    type,
    phone,
    email: email || undefined,
    propertyId: ref.recordId || linkedLead?.id || "",
    createdAt: linkedLead?.createdAt || new Date().toISOString(),
    updatedAt: linkedLead?.updatedAt || new Date().toISOString(),
  };
};

const matchStaffInList = (personal: StaffMember[], ref: StaffNavRef): StaffMember | undefined => {
  if (!personal.length) return undefined;

  const targetId = String(ref.id || "").trim();
  const targetUid = String(ref.userId || "").trim();
  const targetCode = normalizeCodeKey(ref.code);
  const targetEmail = normalizeEmail(ref.email);
  const targetPhone = normalizePhoneTail(ref.phone);
  const cleanedName = stripTrailingEntityCode(ref.name);
  const targetName = isMeaningfulPersonLabel(cleanedName) ? normalizePersonText(cleanedName) : "";

  if (targetId) {
    const byId = personal.find((m) => m.id === targetId || m.userId === targetId);
    if (byId) return byId;
  }

  if (targetUid) {
    const byUid = personal.find((m) => m.userId === targetUid || m.id === targetUid);
    if (byUid) return byUid;
  }

  if (targetCode) {
    const byCode = personal.find((m) => {
      const c1 = normalizeCodeKey(m.staffId);
      const c2 = normalizeCodeKey(m.personalId);
      return (c1 && c1 === targetCode) || (c2 && c2 === targetCode);
    });
    if (byCode) return byCode;
  }

  if (targetEmail && targetEmail.includes("@")) {
    const byEmail = personal.find((m) => normalizeEmail(m.email) === targetEmail);
    if (byEmail) return byEmail;
  }

  if (targetName) {
    const byName = personal.find((m) => {
      const mName = normalizePersonText(stripTrailingEntityCode(m.name));
      const mFirstLast = normalizePersonText(`${m.firstName || ""} ${m.lastName || ""}`);
      const mLastFirst = normalizePersonText(`${m.lastName || ""} ${m.firstName || ""}`);
      return (
        (mName && mName === targetName) ||
        (mFirstLast && mFirstLast === targetName) ||
        (mLastFirst && mLastFirst === targetName)
      );
    });
    if (byName) return byName;
  }

  if (targetPhone) {
    const byPhone = personal.find((m) => normalizePhoneTail(m.phone) === targetPhone);
    if (byPhone) return byPhone;
  }

  return undefined;
};

const matchAgencyMember = (
  agencyMembers: AgencyMemberRef[],
  syncedCurrentUserProfile: SyncedUserProfileRef | undefined,
  ref: StaffNavRef
): StaffMember | undefined => {
  const targetId = String(ref.id || "").trim();
  const targetUid = String(ref.userId || "").trim();
  const targetEmail = normalizeEmail(ref.email);
  const cleanedName = stripTrailingEntityCode(ref.name);
  const targetName = isMeaningfulPersonLabel(cleanedName) ? normalizePersonText(cleanedName) : "";

  const toStaffMember = (m: AgencyMemberRef): StaffMember => {
    const displayName = stripTrailingEntityCode(m.name) || m.email || "Agent";
    const { firstName, lastName } = splitMemberFullName(displayName);
    return {
      id: m.id || m.userId || `staff-${normalizePersonText(displayName)}`,
      userId: m.userId || m.id,
      staffId: normalizeCodeKey(ref.code) || undefined,
      name: displayName,
      firstName,
      lastName,
      role: m.role || "Agent imobiliar",
      phone: m.phone || ref.phone || "",
      email: m.email || ref.email || undefined,
      status: "Activ",
    };
  };

  if (agencyMembers.length > 0) {
    const matched = agencyMembers.find((m) => {
      if (targetId && (m.id === targetId || m.userId === targetId)) return true;
      if (targetUid && (m.userId === targetUid || m.id === targetUid)) return true;
      if (targetEmail && normalizeEmail(m.email) === targetEmail) return true;
      if (targetName) {
        const mName = normalizePersonText(stripTrailingEntityCode(m.name));
        const { firstName, lastName } = splitMemberFullName(m.name || "");
        const rev = normalizePersonText(`${lastName} ${firstName}`);
        if (mName === targetName || (rev && rev === targetName)) return true;
      }
      return false;
    });
    if (matched) return toStaffMember(matched);
  }

  if (syncedCurrentUserProfile) {
    const profileFull = stripTrailingEntityCode(
      syncedCurrentUserProfile.fullName ||
        `${syncedCurrentUserProfile.firstName || ""} ${syncedCurrentUserProfile.lastName || ""}`.trim()
    );
    const profileNorm = normalizePersonText(profileFull);
    const profileEmail = normalizeEmail(syncedCurrentUserProfile.email);
    const matchesProfile =
      (targetUid && syncedCurrentUserProfile.uid === targetUid) ||
      (targetId && syncedCurrentUserProfile.uid === targetId) ||
      (targetEmail && profileEmail && profileEmail === targetEmail) ||
      (targetName && profileNorm && profileNorm === targetName);

    if (matchesProfile) {
      const { firstName, lastName } = splitMemberFullName(profileFull || "Agent");
      return {
        id: syncedCurrentUserProfile.uid || targetId || `staff-${profileNorm}`,
        userId: syncedCurrentUserProfile.uid,
        staffId: normalizeCodeKey(ref.code) || undefined,
        name: profileFull || syncedCurrentUserProfile.email || "Agent",
        firstName: syncedCurrentUserProfile.firstName || firstName,
        lastName: syncedCurrentUserProfile.lastName || lastName,
        role: syncedCurrentUserProfile.role || "Agent imobiliar",
        phone: syncedCurrentUserProfile.phone || ref.phone || "",
        email: syncedCurrentUserProfile.email || ref.email || undefined,
        status: "Activ",
      };
    }
  }

  return undefined;
};

interface EntityNavigationProviderProps {
  leads: Lead[];
  contacts: Contact[];
  personal: StaffMember[];
  agencyMembers: AgencyMemberRef[];
  syncedCurrentUserProfile?: SyncedUserProfileRef;
  onSelectContact: (contact: Contact) => void;
  onSelectStaff: (member: StaffMember) => void;
  children: React.ReactNode;
}

export const EntityNavigationProvider: React.FC<EntityNavigationProviderProps> = ({
  leads,
  contacts,
  personal,
  agencyMembers,
  syncedCurrentUserProfile,
  onSelectContact,
  onSelectStaff,
  children,
}) => {
  const openContact = useCallback(
    (ref: ContactNavRef) => {
      if (ref.contact) {
        onSelectContact(ref.contact);
        return;
      }

      const hasAnyIdentifier = Boolean(
        String(ref.id || "").trim() ||
          normalizeCodeKey(ref.code) ||
          isMeaningfulPersonLabel(ref.name) ||
          normalizePhoneTail(ref.phone) ||
          normalizeEmail(ref.email) ||
          String(ref.recordId || "").trim()
      );
      if (!hasAnyIdentifier) return;

      const linkedLead = ref.recordId
        ? leads.find((l) => l.id === ref.recordId) || null
        : null;

      const initialHints = buildContactHints(ref, linkedLead);
      const immediateMatch = findContactInList(contacts, initialHints, ref.roleHint);
      if (immediateMatch) {
        onSelectContact(immediateMatch);
        return;
      }

      void (async () => {
        let resolvedLead: Lead | null = linkedLead;
        let activeHints = initialHints;
        try {
          if (ref.recordId && !resolvedLead) {
            const fetchedLead = await leadsService.getLead(ref.recordId);
            if (fetchedLead) {
              resolvedLead = fetchedLead;
              activeHints = buildContactHints(ref, fetchedLead);
              const matchedAfterLead = findContactInList(contacts, activeHints, ref.roleHint);
              if (matchedAfterLead) {
                onSelectContact(matchedAfterLead);
                return;
              }
            }
          }

          for (const candidateId of activeHints.ids) {
            const fetchedContact = await contactsService.getContact(candidateId);
            if (fetchedContact) {
              onSelectContact(fetchedContact);
              return;
            }
          }

          const page = await contactsService.fetchContactsPage({ pageSize: 200 });
          const matchedFromPage = findContactInList(page.items || [], activeHints, ref.roleHint);
          if (matchedFromPage) {
            onSelectContact(matchedFromPage);
            return;
          }
        } catch {
          // Fall back cleanly to synthetic Contact detail view
        }
        onSelectContact(buildFallbackContact(ref, resolvedLead));
      })();
    },
    [contacts, leads, onSelectContact]
  );

  const openStaff = useCallback(
    (ref: StaffNavRef) => {
      if (ref.member) {
        onSelectStaff(ref.member);
        return;
      }

      const cleanedName = stripTrailingEntityCode(ref.name);
      const hasMeaningfulName = isMeaningfulPersonLabel(cleanedName);
      const hasAnyIdentifier = Boolean(
        String(ref.id || "").trim() ||
          String(ref.userId || "").trim() ||
          normalizeCodeKey(ref.code) ||
          hasMeaningfulName ||
          normalizeEmail(ref.email)
      );
      if (!hasAnyIdentifier) return;

      // 1. Try local staff directory
      const localStaff = matchStaffInList(personal, ref);
      if (localStaff) {
        onSelectStaff(localStaff);
        return;
      }

      // 2. Try active agency users directory & current synced profile
      const fromAgency = matchAgencyMember(agencyMembers, syncedCurrentUserProfile, ref);
      if (fromAgency) {
        onSelectStaff(fromAgency);
        return;
      }

      // 3. Try direct Firestore fetch if a staff doc ID was provided, otherwise build clean fallback
      const candidateId = String(ref.id || "").trim();
      const buildFallbackStaff = (): StaffMember => {
        const displayName =
          (hasMeaningfulName ? cleanedName : "") ||
          String(ref.email || "").trim() ||
          normalizeCodeKey(ref.code) ||
          "Agent";
        const { firstName, lastName } = splitMemberFullName(displayName);
        return {
          id: candidateId || String(ref.userId || "").trim() || `staff-${normalizePersonText(displayName) || Date.now()}`,
          userId: String(ref.userId || "").trim() || undefined,
          staffId: normalizeCodeKey(ref.code) || undefined,
          name: displayName,
          firstName,
          lastName,
          role: "Agent imobiliar",
          phone: String(ref.phone || "").trim(),
          email: String(ref.email || "").trim() || undefined,
          status: "Activ",
        };
      };

      if (candidateId && !/^(?:staff|fallback|temp)-/i.test(candidateId)) {
        void (async () => {
          try {
            const fetched = await staffService.getStaffMember(candidateId);
            if (fetched) {
              onSelectStaff(fetched);
              return;
            }
          } catch {
            // Fall through to clean fallback
          }
          onSelectStaff(buildFallbackStaff());
        })();
        return;
      }

      onSelectStaff(buildFallbackStaff());
    },
    [agencyMembers, onSelectStaff, personal, syncedCurrentUserProfile]
  );

  const value = useMemo<EntityNavigationContextValue>(
    () => ({
      isAvailable: true,
      openContact,
      openStaff,
    }),
    [openContact, openStaff]
  );

  return (
    <EntityNavigationContext.Provider value={value}>
      {children}
    </EntityNavigationContext.Provider>
  );
};

export const useEntityNavigation = (): EntityNavigationContextValue =>
  useContext(EntityNavigationContext);
