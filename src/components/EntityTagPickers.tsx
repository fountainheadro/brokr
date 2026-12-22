import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Check,
  CornerDownLeft,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Search,
  User,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  contactsService,
  getDefaultContactStatus,
  type Contact,
  type ContactType,
} from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import type { Lead } from "../services/leadsService";
import {
  useSelectableProperties,
  type SelectablePropertyTx,
} from "../hooks/useSelectableProperties";
import { buildContactSearchHaystack } from "../utils/contactFilterUtils";
import { normalizeRoText } from "../utils/olxFilterUtils";
import {
  areContactCodesEquivalent,
  areStaffCodesEquivalent,
  normalizeSequentialEntityCode,
  resolveContactDisplayCode,
  resolveStaffDisplayCode,
} from "../utils/entityIdFormat";

export interface SelectedContactItem {
  id: string;
  code: string;
  name: string;
  phone?: string;
  email?: string;
}

export interface SelectedStaffItem {
  id: string;
  code: string;
  name: string;
  role?: string;
  phone?: string;
  email?: string;
}

export interface SelectedPropertyItem {
  id: string;
  code: string;
  title: string;
  zone?: string;
  price?: string;
}

const CONTACT_TYPE_LABELS: Record<string, string> = {
  Landlord: "Locator",
  Seller: "Vânzător",
  Owner: "Locator",
  Buyer: "Cumpărător",
  Renter: "Chiriaș",
};

export const getContactDisplayName = (contact: Contact): string => {
  if (contact.personType === "juridica" && contact.companyDetails?.denumireSocietate?.trim()) {
    return contact.companyDetails.denumireSocietate.trim();
  }
  const combined = `${contact.firstName || ""} ${contact.lastName || ""}`.trim();
  return combined || contact.companyDetails?.denumireSocietate?.trim() || "Contact fără nume";
};

export const getContactPhone = (contact: Contact): string => {
  return (
    contact.phone?.trim() ||
    contact.companyDetails?.telefonCompanie?.trim() ||
    contact.advancedContact?.telefon?.trim() ||
    contact.legalRepresentative?.telefon?.trim() ||
    ""
  );
};

export const getContactEmail = (contact: Contact): string => {
  return (
    contact.email?.trim() ||
    contact.companyDetails?.emailCompanie?.trim() ||
    contact.advancedContact?.email?.trim() ||
    contact.legalRepresentative?.email?.trim() ||
    ""
  );
};

export interface MatchedExistingContact {
  contact: Contact;
  item: SelectedContactItem;
}

export const normalizePhoneForMatch = (raw?: string): string => {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0040") && digits.length >= 13) {
    return `0${digits.slice(4)}`;
  }
  if (digits.startsWith("40") && digits.length === 11) {
    return `0${digits.slice(2)}`;
  }
  if (digits.length === 9 && /^[237]/.test(digits)) {
    return `0${digits}`;
  }
  return digits;
};

export const findExistingContactByPhone = (
  contacts: Contact[],
  rawPhone?: string
): MatchedExistingContact | null => {
  const target = normalizePhoneForMatch(rawPhone);
  if (target.length < 7) return null;

  for (let idx = 0; idx < contacts.length; idx++) {
    const contact = contacts[idx];
    const candidates: Array<string | undefined> = [
      contact.phone,
      contact.companyDetails?.telefonCompanie,
      contact.legalRepresentative?.telefon,
      ...(contact.legalRepresentatives || []).map((r) => r.telefon),
    ];

    const hasMatch = candidates.some((candidate) => {
      if (!candidate) return false;
      return candidate
        .split(/[,;/]+/)
        .some((part) => {
          const normalized = normalizePhoneForMatch(part);
          return normalized.length >= 7 && normalized === target;
        });
    });

    if (hasMatch) {
      const code = resolveContactDisplayCode(contact.contactId, idx);
      return {
        contact,
        item: {
          id: contact.id || "",
          code,
          name: getContactDisplayName(contact),
          phone: getContactPhone(contact),
          email: getContactEmail(contact),
        },
      };
    }
  }

  return null;
};

export const DuplicateContactPhoneWarning: React.FC<{
  matched: MatchedExistingContact;
  onUse: (matched: MatchedExistingContact) => void;
  onEdit: (matched: MatchedExistingContact) => void;
  disabled?: boolean;
}> = ({ matched, onUse, onEdit, disabled = false }) => (
  <div className="rounded-lg border border-amber-300/80 bg-amber-50/90 p-2.5 space-y-2">
    <div className="flex items-start gap-2">
      <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
      <div className="min-w-0 flex-1 text-[11px] leading-snug text-amber-950">
        <p className="font-semibold text-amber-950">
          Există deja un contact cu acest număr de telefon:{" "}
          <span className="text-brand-navy">{matched.item.name}</span>
          {matched.item.code ? (
            <span className="ml-1 inline-flex items-center gap-1 px-1 py-0.2 rounded bg-brand-gold/20 text-brand-navy border border-brand-gold/30 text-[10px] font-semibold tabular-nums">
              <Users size={10} className="text-brand-gold shrink-0" />
              <span>{matched.item.code.replace(/^#+/, "")}</span>
            </span>
          ) : null}
        </p>
        <p className="text-[11px] text-amber-900/85 mt-0.5">
          Folosește sau editează contactul existent în loc să creezi unul nou.
        </p>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2 pl-5">
      <button
        type="button"
        disabled={disabled}
        onClick={() => onUse(matched)}
        className="h-7 px-2.5 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
      >
        <UserCheck size={12} className="text-brand-gold" />
        <span>Folosește contactul</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onEdit(matched)}
        className="h-7 px-2.5 rounded-md bg-white hover:bg-amber-100/70 border border-amber-300 text-brand-navy text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
      >
        <Pencil size={11} className="text-brand-gold" />
        <span>Editează contactul</span>
      </button>
    </div>
  </div>
);

export const getStaffDisplayCode = (member: StaffMember, idx?: number): string => {
  return resolveStaffDisplayCode(member.staffId, member.personalId, idx) || (member.id || "").trim();
};

export function resolveCurrentUserAsStaffItem(
  currentUser:
    | { uid?: string | null; email?: string | null; displayName?: string | null }
    | null
    | undefined,
  staffMembers: StaffMember[]
): SelectedStaffItem | null {
  if (!currentUser) return null;
  const uid = (currentUser.uid || "").trim();
  const email = (currentUser.email || "").trim().toLowerCase();
  const name = (currentUser.displayName || "").trim().toLowerCase();

  const activeStaff = staffMembers.filter(
    (m) => String(m.status || "").toLowerCase() !== "inactiv" && Boolean((m.name || "").trim())
  );
  const candidates = activeStaff.length > 0 ? activeStaff : staffMembers;

  if (uid || email || name) {
    const idx = candidates.findIndex((m) => {
      const mEmail = (m.email || "").trim().toLowerCase();
      const mName = (m.name || "").trim().toLowerCase();
      return (
        (Boolean(uid) && Boolean(m.userId) && m.userId === uid) ||
        (Boolean(email) && Boolean(mEmail) && mEmail === email) ||
        (Boolean(name) && Boolean(mName) && mName === name)
      );
    });
    if (idx >= 0) {
      const m = candidates[idx];
      return {
        id: m.id || "",
        code: getStaffDisplayCode(m, idx),
        name: (m.name || currentUser.displayName || currentUser.email || "Agent").trim(),
        role: m.role,
        phone: m.phone,
        email: m.email || currentUser.email || undefined,
      };
    }
  }

  const fallbackName = (currentUser.displayName || currentUser.email || "").trim();
  if (!fallbackName) return null;
  return {
    id: uid,
    code: "",
    name: fallbackName,
    email: currentUser.email || undefined,
  };
}

export const getPropertyDisplayCode = (prop: Lead, idx?: number): string => {
  const raw = (prop.propertyId || (idx !== undefined ? `P${idx + 1}` : prop.id || "")).trim();
  return normalizeSequentialEntityCode(raw) || raw;
};

const buildEntitySearchPlaceholder = (label: string | undefined, fallbackNoun: string): string => {
  const cleaned = (label || "")
    .replace(/\*/g, "")
    .replace(/^(selectează|selecteaza|caută|cauta|adaugă|adauga)\s+/i, "")
    .replace(/^id\s*(și|si)?\s*(nume\s*)?/i, "")
    .trim();

  if (
    !cleaned ||
    /^id$/i.test(cleaned) ||
    /^adăugat de$/i.test(cleaned) ||
    /^adaugat de$/i.test(cleaned)
  ) {
    return `Caută ${fallbackNoun}...`;
  }

  const primary = cleaned.split("/")[0].trim().toLowerCase();
  return `Caută ${primary || fallbackNoun}...`;
};

const inferContactCategoryFromText = (
  raw?: string
): { noun: string; type?: ContactType } => {
  const text = (raw || "")
    .replace(/\*/g, "")
    .replace(/^(caută|cauta|selectează|selecteaza|adaugă|adauga)\s+/i, "")
    .replace(/\.+$/g, "")
    .trim();
  const norm = normalizeRoText(text);
  if (norm.includes("vanzator")) return { noun: "vânzător", type: "Seller" };
  if (norm.includes("locator")) return { noun: "locator", type: "Landlord" };
  if (norm.includes("proprietar")) return { noun: "proprietar", type: "Landlord" };
  if (norm.includes("chirias")) return { noun: "chiriaș", type: "Renter" };
  if (norm.includes("cumparator")) return { noun: "cumpărător", type: "Buyer" };
  if (norm.includes("agent")) return { noun: "agent", type: "Agent" };
  if (text && !/^id$/i.test(text) && !/^contact$/i.test(text)) {
    return { noun: text.split("/")[0].trim().toLowerCase() };
  }
  return { noun: "contact" };
};

export const DashedAccordionDivider: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div
    className={`h-px bg-[repeating-linear-gradient(to_right,#e5e7eb_0px,#e5e7eb_4px,transparent_4px,transparent_8px)] ${className}`}
    aria-hidden="true"
  />
);

export const ReadOnlyEntityTags: React.FC<{
  label: string;
  items: Array<{ key: string; code?: string; name: string }>;
  emptyText?: string;
  entityType?: "staff" | "contact" | "property";
}> = ({ label, items, emptyText = "-", entityType = "staff" }) => {
  const renderIcon = (className: string) => {
    if (entityType === "contact") return <Users size={10} className={className} />;
    if (entityType === "property") return <Building2 size={10} className={className} />;
    return <UserCheck size={10} className={className} />;
  };
  return (
    <div className="min-w-0 font-sans">
      <div className="text-[12px] leading-4 mb-1 font-semibold text-brand-navy select-none">
        {label}
      </div>
      <div className="min-h-9 p-[4px] border border-transparent flex flex-wrap items-center gap-1">
        {items.length === 0 ? (
          <span className="inline-flex items-center h-[26px] text-[12px] text-gray-400 font-normal">{emptyText}</span>
        ) : (
          items.map((item) => (
            <span
              key={item.key}
              className="inline-flex items-stretch h-[26px] max-w-full rounded border border-gray-200 bg-gray-100 text-gray-800 text-[11px] font-normal overflow-hidden"
            >
              {item.code ? (
                <span className="inline-flex items-center gap-1 px-1.5 bg-brand-gold/15 text-brand-navy border-r border-brand-gold/30 text-[10px] font-sans font-semibold tabular-nums shrink-0">
                  {renderIcon("text-brand-gold shrink-0")}
                  <span>{item.code.replace(/^#+/, "")}</span>
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1 px-2 min-w-0">
                {!item.code && renderIcon("text-gray-400 shrink-0")}
                <span className="truncate">{item.name}</span>
              </span>
            </span>
          ))
        )}
      </div>
    </div>
  );
};

interface ContactTagsPickerProps {
  label: string;
  contacts: Contact[];
  selected: SelectedContactItem[];
  onChange: (next: SelectedContactItem[]) => void;
  disabled?: boolean;
  placeholder?: string;
  allowInlineEdit?: boolean;
  allowInlineCreate?: boolean;
  defaultContactType?: ContactType;
  entityLabel?: string;
  onSwitchToManual?: (pendingQuery: string) => void;
  firstInputRef?: React.RefObject<HTMLInputElement | null>;
  labelClassName?: string;
  containerClassName?: string;
  singleSelect?: boolean;
  singleColumn?: boolean;
  autoEditContactKey?: string | null;
  onAutoEditHandled?: () => void;
}

export const ContactTagsPicker: React.FC<ContactTagsPickerProps> = ({
  label,
  contacts,
  selected,
  onChange,
  disabled = false,
  placeholder,
  allowInlineEdit = true,
  allowInlineCreate = true,
  defaultContactType,
  entityLabel,
  onSwitchToManual,
  firstInputRef,
  labelClassName = "block text-[11px] leading-4 font-semibold text-gray-700 mb-1 select-none",
  containerClassName = "min-h-8 h-auto border border-gray-200 rounded-md p-[3px] bg-white focus-within:border-brand-gold flex flex-wrap gap-1 items-center transition-colors cursor-text",
  singleSelect = false,
  singleColumn = false,
  autoEditContactKey = null,
  onAutoEditHandled,
}) => {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<{
    id: string;
    code: string;
    originalName: string;
    isCompany: boolean;
    firstName: string;
    lastName: string;
    companyName: string;
    phone: string;
    email: string;
  } | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [creatingContact, setCreatingContact] = useState<{
    firstName: string;
    lastName: string;
    phone: string;
    email: string;
    contactType: ContactType;
  } | null>(null);
  const [isSavingCreate, setIsSavingCreate] = useState(false);
  const [localUpdatedContacts, setLocalUpdatedContacts] = useState<Record<string, Contact>>({});

  const resolvedContacts = useMemo(() => {
    const overrideKeys = Object.keys(localUpdatedContacts);
    if (overrideKeys.length === 0) return contacts;
    const seenIds = new Set<string>();
    const merged = contacts.map((contact) => {
      if (contact.id && localUpdatedContacts[contact.id]) {
        seenIds.add(contact.id);
        return { ...contact, ...localUpdatedContacts[contact.id] };
      }
      return contact;
    });
    for (const id of overrideKeys) {
      if (!seenIds.has(id)) {
        merged.unshift(localUpdatedContacts[id]);
      }
    }
    return merged;
  }, [contacts, localUpdatedContacts]);

  const findMatchingContact = (target: {
    id?: string;
    code?: string;
    phone?: string;
  }): Contact | undefined => {
    if (target.id) {
      const byId = resolvedContacts.find((c) => c.id === target.id);
      if (byId) return byId;
    }
    if (target.code) {
      const byCode = resolvedContacts.find(
        (c, idx) =>
          areContactCodesEquivalent(c.contactId, target.code) ||
          areContactCodesEquivalent(resolveContactDisplayCode(c.contactId, idx), target.code)
      );
      if (byCode) return byCode;
    }
    const normPhone = normalizePhoneForMatch(target.phone);
    if (normPhone.length >= 7) {
      return resolvedContacts.find((c) => normalizePhoneForMatch(getContactPhone(c)) === normPhone);
    }
    return undefined;
  };

  const wrapperRef = useRef<HTMLDivElement>(null);
  const localInputRef = useRef<HTMLInputElement>(null);
  const inputRef = firstInputRef || localInputRef;

  const inferredCategory = useMemo(() => {
    const fromEntity = entityLabel ? inferContactCategoryFromText(entityLabel) : null;
    if (fromEntity && (fromEntity.type || fromEntity.noun !== "contact")) return fromEntity;
    const fromPlaceholder = placeholder ? inferContactCategoryFromText(placeholder) : null;
    if (fromPlaceholder && (fromPlaceholder.type || fromPlaceholder.noun !== "contact")) {
      return fromPlaceholder;
    }
    return inferContactCategoryFromText(label);
  }, [entityLabel, placeholder, label]);

  const resolvedFixedContactType: ContactType | undefined =
    defaultContactType || inferredCategory.type;
  const resolvedEntityNoun = (entityLabel
    ? entityLabel.replace(/\*/g, "").split("/")[0].trim().toLowerCase()
    : inferredCategory.noun) || "contact";

  useEffect(() => {
    if (!editingContact && !creatingContact) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setEditingContact(null);
        setCreatingContact(null);
      }
    };
    window.addEventListener("keydown", handleEsc, true);
    return () => window.removeEventListener("keydown", handleEsc, true);
  }, [editingContact, creatingContact]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [isOpen]);

  const matchedContacts = useMemo(() => {
    const selectedKeys = new Set(selected.flatMap((s) => [s.id, s.code].filter(Boolean)));
    const normalizedQuery = normalizeRoText(query);
    const tokens = normalizedQuery
      .split(" ")
      .map((t) => t.replace(/^#/, ""))
      .filter(Boolean);

    return resolvedContacts
      .map((contact, idx) => ({ contact, idx }))
      .filter(({ contact, idx }) => {
        const displayId = resolveContactDisplayCode(contact.contactId, idx);
        if ((contact.id && selectedKeys.has(contact.id)) || selectedKeys.has(displayId)) {
          return false;
        }
        if (tokens.length === 0) return true;
        const hay = buildContactSearchHaystack(contact, idx);
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 8);
  }, [resolvedContacts, query, selected]);

  const handleSelect = (contact: Contact, fallbackDisplayId: string) => {
    const displayName = getContactDisplayName(contact);
    const contactCode = (resolveContactDisplayCode(contact.contactId) || fallbackDisplayId || contact.id || "").trim();
    const contactPhone = getContactPhone(contact);
    const contactEmail = getContactEmail(contact);
    const newItem: SelectedContactItem = {
      id: contact.id || "",
      code: contactCode,
      name: displayName,
      phone: contactPhone,
      email: contactEmail,
    };
    if (singleSelect) {
      onChange([newItem]);
    } else {
      const exists = selected.some(
        (item) =>
          (newItem.id && item.id === newItem.id) || (newItem.code && item.code === newItem.code)
      );
      if (!exists) {
        onChange([...selected, newItem]);
      }
    }
    setQuery("");
    setIsOpen(false);
    if (!singleSelect) {
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  const handleRemove = (target: SelectedContactItem) => {
    if (
      editingContact &&
      ((target.id && editingContact.id === target.id) ||
        (target.code && editingContact.code === target.code))
    ) {
      setEditingContact(null);
    }
    onChange(
      selected.filter(
        (item) =>
          !(
            (target.id && item.id === target.id) ||
            (target.code && item.code === target.code) ||
            (!target.id && !target.code && item.name === target.name)
          )
      )
    );
  };

  const handleStartEdit = (item: SelectedContactItem) => {
    const found = findMatchingContact(item);
    const isCompany = found?.personType === "juridica";
    const nameParts = item.name.trim().split(/\s+/);
    const rawPhone = found ? getContactPhone(found) : item.phone || "";
    const cleanInitialPhone =
      /^(nespecificat|n\/a|-)$/i.test(rawPhone.trim()) ? "" : rawPhone.trim();
    setEditingContact({
      id: found?.id || item.id || "",
      code: item.code,
      originalName: item.name,
      isCompany: Boolean(isCompany),
      firstName: found?.firstName ?? nameParts[0] ?? "",
      lastName: found?.lastName ?? nameParts.slice(1).join(" ") ?? "",
      companyName:
        found?.companyDetails?.denumireSocietate ||
        found?.company ||
        (isCompany ? item.name : ""),
      phone: cleanInitialPhone,
      email: found ? getContactEmail(found) : item.email || "",
    });
    setCreatingContact(null);
    setIsOpen(false);
  };

  useEffect(() => {
    if (!allowInlineEdit || !autoEditContactKey) return;
    const target = selected.find(
      (item) =>
        (item.id && item.id === autoEditContactKey) ||
        (item.code && item.code === autoEditContactKey)
    );
    if (!target) return;
    handleStartEdit(target);
    onAutoEditHandled?.();
  }, [allowInlineEdit, autoEditContactKey, selected]);

  const handleSaveEdit = async () => {
    if (!editingContact || isSavingEdit) return;
    const cleanCompany = editingContact.companyName.trim();
    const cleanFirst = editingContact.firstName.trim();
    const cleanLast = editingContact.lastName.trim();
    const cleanPhone = editingContact.phone.trim();
    const cleanEmail = editingContact.email.trim();
    const updatedName = editingContact.isCompany
      ? cleanCompany
      : `${cleanFirst} ${cleanLast}`.trim();
    if (!updatedName) {
      toast.error("Numele contactului este obligatoriu.");
      return;
    }

    const found = findMatchingContact(editingContact);
    const resolvedId = (editingContact.id || found?.id || "").trim();

    setIsSavingEdit(true);
    try {
      if (!resolvedId) {
        if (cleanPhone) {
          const duplicateByPhone = findExistingContactByPhone(resolvedContacts, cleanPhone);
          if (duplicateByPhone) {
            toast.error(
              `Există deja un contact cu acest număr de telefon (${duplicateByPhone.item.name}). Folosește contactul existent.`
            );
            return;
          }
        }
        const contactType: ContactType = resolvedFixedContactType || "Landlord";
        const created = await contactsService.addContact(
          editingContact.isCompany
            ? {
                personType: "juridica",
                firstName: "",
                lastName: cleanCompany,
                company: cleanCompany,
                type: contactType,
                phone: cleanPhone,
                email: cleanEmail,
                status: getDefaultContactStatus(contactType),
                propertyId: "",
                addedDate: new Date().toISOString().split("T")[0],
                companyDetails: {
                  denumireSocietate: cleanCompany,
                  cuiCif: "",
                  nrRegCom: "",
                  tipSocietate: "",
                  taraInregistrare: "România",
                  telefonCompanie: cleanPhone,
                  emailCompanie: cleanEmail,
                  website: "",
                  dataInfiintarii: "",
                  codCaenPrincipal: "",
                },
              }
            : {
                personType: "fizica",
                firstName: cleanFirst || cleanLast,
                lastName: cleanFirst ? cleanLast : "",
                type: contactType,
                phone: cleanPhone,
                email: cleanEmail,
                status: getDefaultContactStatus(contactType),
                propertyId: "",
                addedDate: new Date().toISOString().split("T")[0],
              }
        );

        const createdId = created.id || "";
        const createdCode = (
          resolveContactDisplayCode(created.contactId) ||
          created.contactId ||
          ""
        ).trim();

        if (createdId) {
          setLocalUpdatedContacts((prev) => ({
            ...prev,
            [createdId]: created,
          }));
        }

        onChange(
          selected.map((item) => {
            const isTarget =
              (!item.id && !item.code && item.name === editingContact.originalName) ||
              (editingContact.code &&
                item.code &&
                areContactCodesEquivalent(item.code, editingContact.code));
            if (!isTarget) return item;
            return {
              ...item,
              id: createdId,
              code: createdCode,
              name: updatedName,
              phone: cleanPhone,
              email: cleanEmail,
            };
          })
        );
        setEditingContact(null);
        toast.success("Contactul a fost creat și actualizat!");
        return;
      }

      const updates: Partial<Contact> = editingContact.isCompany
        ? {
            firstName: "",
            lastName: cleanCompany,
            company: cleanCompany,
            phone: cleanPhone,
            email: cleanEmail,
            companyDetails: {
              ...(found?.companyDetails || {
                denumireSocietate: "",
                cuiCif: "",
                nrRegCom: "",
                tipSocietate: "",
                taraInregistrare: "România",
                telefonCompanie: "",
                emailCompanie: "",
                website: "",
                dataInfiintarii: "",
                codCaenPrincipal: "",
              }),
              denumireSocietate: cleanCompany,
              telefonCompanie: cleanPhone,
              emailCompanie: cleanEmail,
            },
          }
        : {
            firstName: cleanFirst,
            lastName: cleanLast,
            phone: cleanPhone,
            email: cleanEmail,
            ...(found?.advancedContact
              ? {
                  advancedContact: {
                    ...found.advancedContact,
                    telefon: cleanPhone,
                    email: cleanEmail,
                  },
                }
              : {}),
          };

      const persisted = await contactsService.updateContact(resolvedId, updates);
      const mergedContact: Contact = {
        ...(found || ({} as Contact)),
        ...updates,
        ...(persisted || {}),
        id: resolvedId,
      };

      setLocalUpdatedContacts((prev) => ({
        ...prev,
        [resolvedId]: mergedContact,
      }));

      const resolvedCode = (
        resolveContactDisplayCode(mergedContact.contactId) ||
        mergedContact.contactId ||
        editingContact.code ||
        ""
      ).trim();

      onChange(
        selected.map((item) => {
          const isTarget =
            (resolvedId && item.id === resolvedId) ||
            (editingContact.id && item.id === editingContact.id) ||
            (editingContact.code &&
              item.code &&
              areContactCodesEquivalent(item.code, editingContact.code));
          if (!isTarget) return item;
          return {
            ...item,
            id: resolvedId,
            code: resolvedCode || item.code,
            name: updatedName,
            phone: cleanPhone,
            email: cleanEmail,
          };
        })
      );
      setEditingContact(null);
      toast.success("Contactul a fost actualizat!");
    } catch (err) {
      console.error("Failed to update contact inline:", err);
      toast.error("Eroare la actualizarea contactului.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleEditInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      void handleSaveEdit();
    }
  };

  const handleCreateInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      void handleSaveCreate();
    }
  };

  const handleToggleCreate = () => {
    if (disabled) return;
    if (creatingContact) {
      setCreatingContact(null);
      return;
    }
    const trimmed = query.trim();
    const parts = trimmed ? trimmed.split(/\s+/) : [];
    const looksLikePhone = trimmed && /^[+\d\s\-()]{6,}$/.test(trimmed);
    setEditingContact(null);
    setIsOpen(false);
    setCreatingContact({
      firstName: looksLikePhone ? "" : parts[0] || "",
      lastName: looksLikePhone ? "" : parts.slice(1).join(" "),
      phone: looksLikePhone ? trimmed : "",
      email: "",
      contactType: resolvedFixedContactType || "Landlord",
    });
    if (trimmed) setQuery("");
  };

  const handleSaveCreate = async () => {
    if (!creatingContact) return;
    const firstName = creatingContact.firstName.trim();
    const lastName = creatingContact.lastName.trim();
    if (!firstName && !lastName) {
      toast.error("Prenumele sau numele contactului este obligatoriu.");
      return;
    }

    setIsSavingCreate(true);
    try {
      const created = await contactsService.addContact({
        personType: "fizica",
        firstName: firstName || lastName,
        lastName: firstName ? lastName : "",
        type: creatingContact.contactType,
        phone: creatingContact.phone.trim(),
        email: creatingContact.email.trim(),
        status: getDefaultContactStatus(creatingContact.contactType),
        propertyId: "",
        addedDate: new Date().toISOString().split("T")[0],
      });

      const createdCode = (
        resolveContactDisplayCode(created.contactId) ||
        created.contactId ||
        ""
      ).trim();
      const fullName = `${firstName} ${lastName}`.trim();
      const newItem: SelectedContactItem = {
        id: created.id || "",
        code: createdCode,
        name: fullName,
        phone: creatingContact.phone.trim(),
        email: creatingContact.email.trim(),
      };

      if (created.id) {
        setLocalUpdatedContacts((prev) => ({
          ...prev,
          [created.id!]: created,
        }));
      }

      if (singleSelect) {
        onChange([newItem]);
      } else {
        const exists = selected.some(
          (item) =>
            (newItem.id && item.id === newItem.id) || (newItem.code && item.code === newItem.code)
        );
        if (!exists) {
          onChange([...selected, newItem]);
        }
      }

      setCreatingContact(null);
      toast.success("Contactul a fost adăugat!");
    } catch (err) {
      console.error("Failed to create contact inline:", err);
      toast.error("Eroare la adăugarea contactului.");
    } finally {
      setIsSavingCreate(false);
    }
  };

  const duplicateCreatePhoneMatch = useMemo(() => {
    if (!creatingContact || !creatingContact.phone.trim()) return null;
    return findExistingContactByPhone(resolvedContacts, creatingContact.phone);
  }, [resolvedContacts, creatingContact]);

  const resolvedContainerClassName = useMemo(() => {
    if (!allowInlineCreate) return containerClassName;
    return `${containerClassName
      .replace(/\bflex-wrap\b/g, "flex-nowrap")
      .replace(/\bitems-center\b/g, "items-start")} flex-nowrap items-start justify-between`;
  }, [containerClassName, allowInlineCreate]);

  const editInputClass =
    "w-full h-8 px-2.5 text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold bg-white";

  return (
    <div ref={wrapperRef} className="space-y-2 relative">
      <div className="relative">
        <label className={labelClassName}>{label}</label>
        <div
          onClick={() => {
            if (!disabled) {
              setIsOpen(true);
              inputRef.current?.focus();
            }
          }}
          className={resolvedContainerClassName}
        >
          <div className="flex-1 min-w-0 flex flex-wrap gap-1 items-center">
            {selected.map((item) => {
              const matched = findMatchingContact(item);
              const chipDisplayName = matched ? getContactDisplayName(matched) : item.name;
              return (
              <span
                key={item.id || item.code || item.name}
                className="inline-flex items-stretch h-6 max-w-full rounded border border-gray-200 bg-gray-100 text-gray-800 text-[11px] font-normal overflow-hidden"
              >
                {item.code && (
                  <span className="inline-flex items-center gap-1 px-1.5 bg-brand-gold/15 text-brand-navy border-r border-brand-gold/30 text-[10px] font-sans font-semibold tabular-nums shrink-0">
                    <Users size={10} className="text-brand-gold shrink-0" />
                    <span>{item.code.replace(/^#+/, "")}</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1 px-2 min-w-0">
                  {!item.code && <Users size={10} className="text-gray-400 shrink-0" />}
                  <span className="truncate">{chipDisplayName}</span>
                </span>
                {allowInlineEdit && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStartEdit(item);
                    }}
                    className="inline-flex items-center justify-center w-6 border-l border-gray-200 bg-white/70 hover:bg-brand-gold/20 text-gray-500 hover:text-brand-navy transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                    title="Editează contactul"
                    aria-label="Editează contactul"
                  >
                    <Pencil size={10} />
                  </button>
                )}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemove(item);
                  }}
                  className="inline-flex items-center justify-center w-6 border-l border-gray-200 bg-white/70 hover:bg-red-50 text-gray-500 hover:text-red-600 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                  title="Elimină contactul"
                  aria-label="Elimină contactul"
                >
                  <X size={11} />
                </button>
              </span>
              );
            })}

            <div className="relative flex-1 min-w-[96px] flex items-center">
              <Search
                size={13}
                className="absolute left-1.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
              />
              <input
                ref={inputRef}
                type="text"
                data-tag-inline="true"
                disabled={disabled}
                value={query}
                onFocus={() => setIsOpen(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setIsOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setIsOpen(false);
                }}
                placeholder={
                  selected.length === 0
                    ? placeholder ?? buildEntitySearchPlaceholder(label, "contact")
                    : singleSelect
                      ? "Schimbă..."
                      : "Adaugă..."
                }
                autoComplete="off"
                className={`w-full h-6 leading-6 py-0 pl-6 ${query ? "pr-6" : "pr-1.5"} text-xs font-normal bg-transparent border-0 outline-none shadow-none ring-0 placeholder:text-gray-400`}
              />
              {query && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setQuery("");
                    inputRef.current?.focus();
                  }}
                  className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                  title="Șterge căutarea"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          {allowInlineCreate && (
            <button
              type="button"
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                handleToggleCreate();
              }}
              className={`shrink-0 self-start ml-1 h-6 w-6 rounded border inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 ${
                creatingContact
                  ? "border-brand-navy bg-brand-navy text-white"
                  : "border-brand-gold/35 bg-brand-gold/10 hover:bg-brand-gold/20 text-brand-navy"
              }`}
              title={`Adaugă ${resolvedEntityNoun} nou`}
              aria-label={`Adaugă ${resolvedEntityNoun} nou`}
            >
              <UserPlus size={12} className="text-brand-gold shrink-0" />
            </button>
          )}
        </div>

        {isOpen && !disabled && (
          <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-50 max-h-[260px] overflow-y-auto divide-y divide-gray-100">
            <div>
              <div className="px-3 py-1.5 bg-brand-gold/10 text-[10px] font-semibold uppercase tracking-wider text-brand-navy border-b border-gray-100 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Users size={11} className="text-brand-gold" />
                  Contacte ({matchedContacts.length})
                </span>
              </div>
              {matchedContacts.length === 0 ? (
                <div className="px-3 py-3 text-center space-y-2">
                  <p className="text-[11px] text-gray-400">
                    {query.trim()
                      ? `Niciun contact găsit pentru „${query.trim()}”`
                      : "Nu există contacte disponibile"}
                  </p>
                  {onSwitchToManual && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        const pending = query.trim();
                        setQuery("");
                        setIsOpen(false);
                        onSwitchToManual(pending);
                      }}
                      className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[11px] font-medium transition-colors cursor-pointer"
                    >
                      <UserPlus size={12} className="text-brand-gold" />
                      <span>Introducere manuală</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-gray-50">
                  {matchedContacts.map(({ contact, idx }) => {
                    const displayName = getContactDisplayName(contact);
                    const displayId = resolveContactDisplayCode(contact.contactId, idx);
                    const isCompany = contact.personType === "juridica";
                    const phone = getContactPhone(contact);
                    const email = getContactEmail(contact);
                    return (
                      <button
                        key={contact.id || displayId}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleSelect(contact, displayId)}
                        className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-brand-gold/10 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-md bg-brand-gold/10 text-brand-navy border border-brand-gold/25 flex items-center justify-center shrink-0">
                            {isCompany ? <Building2 size={12} /> : <User size={12} />}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-gray-900 truncate flex items-center gap-1.5">
                              <span className="truncate">{displayName}</span>
                              <span className="inline-flex items-center gap-1 text-[10px] font-normal px-1 rounded bg-brand-gold/15 text-brand-navy border border-brand-gold/30 tabular-nums shrink-0">
                                <Users size={10} className="text-brand-gold shrink-0" />
                                <span>{displayId.replace(/^#+/, "")}</span>
                              </span>
                            </div>
                            <div className="text-[10px] text-gray-500 truncate mt-0.5">
                              {[CONTACT_TYPE_LABELS[contact.type] || contact.type, phone, email]
                                .filter(Boolean)
                                .join(" • ")}
                            </div>
                          </div>
                        </div>
                        <CornerDownLeft size={11} className="text-gray-300 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {!editingContact && !creatingContact && selected.length > 0 && (
        <div className="space-y-1">
          {selected.map((item) => {
            const matched = findMatchingContact(item);
            const liveName = matched ? getContactDisplayName(matched) : item.name;
            const livePhone = matched ? getContactPhone(matched) : item.phone || "";
            const liveEmail = matched ? getContactEmail(matched) : item.email || "";
            if (!livePhone && !liveEmail) return null;
            return (
              <div
                key={`summary-${item.id || item.code || item.name}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-2 py-1 rounded-md bg-gray-50 border border-gray-100 text-[11px] text-gray-600"
              >
                {selected.length > 1 && (
                  <span className="font-medium text-brand-navy truncate max-w-[140px]">
                    {liveName}
                  </span>
                )}
                {livePhone && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Phone size={10} className="text-brand-gold shrink-0" />
                    <span>{livePhone}</span>
                  </span>
                )}
                {liveEmail && (
                  <span className="inline-flex items-center gap-1 min-w-0">
                    <Mail size={10} className="text-brand-gold shrink-0" />
                    <span className="truncate">{liveEmail}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {allowInlineEdit && editingContact && (
        <div className="p-3 rounded-lg border border-brand-gold/40 bg-brand-gold/5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-brand-navy flex items-center gap-1.5">
              <Pencil size={11} className="text-brand-gold" />
              <span>Editează contact</span>
              {editingContact.code && (
                <span className="inline-flex items-center gap-1 text-[10px] font-normal px-1 rounded bg-brand-gold/15 text-brand-navy border border-brand-gold/30 tabular-nums">
                  <Users size={10} className="text-brand-gold shrink-0" />
                  <span>{editingContact.code.replace(/^#+/, "")}</span>
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={() => setEditingContact(null)}
              className="text-gray-400 hover:text-gray-700 cursor-pointer"
              title="Închide editarea"
            >
              <X size={13} />
            </button>
          </div>

          {editingContact.isCompany ? (
            <div>
              <label className="block text-[10px] font-semibold text-gray-700 mb-1">
                Denumire societate *
              </label>
              <input
                type="text"
                value={editingContact.companyName}
                onKeyDown={handleEditInputKeyDown}
                onChange={(e) =>
                  setEditingContact((prev) =>
                    prev ? { ...prev, companyName: e.target.value } : null
                  )
                }
                className={editInputClass}
              />
            </div>
          ) : (
            <div className={singleColumn ? "grid grid-cols-1 gap-2" : "grid grid-cols-2 gap-2"}>
              <div>
                <label className="block text-[10px] font-semibold text-gray-700 mb-1">
                  Prenume *
                </label>
                <input
                  type="text"
                  value={editingContact.firstName}
                  onKeyDown={handleEditInputKeyDown}
                  onChange={(e) =>
                    setEditingContact((prev) =>
                      prev ? { ...prev, firstName: e.target.value } : null
                    )
                  }
                  className={editInputClass}
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-gray-700 mb-1">
                  Nume
                </label>
                <input
                  type="text"
                  value={editingContact.lastName}
                  onKeyDown={handleEditInputKeyDown}
                  onChange={(e) =>
                    setEditingContact((prev) =>
                      prev ? { ...prev, lastName: e.target.value } : null
                    )
                  }
                  className={editInputClass}
                />
              </div>
            </div>
          )}

          <div className={singleColumn ? "grid grid-cols-1 gap-2" : "grid grid-cols-2 gap-2"}>
            <div>
              <label className="block text-[10px] font-semibold text-gray-700 mb-1">
                Telefon
              </label>
              <input
                type="tel"
                value={editingContact.phone}
                onKeyDown={handleEditInputKeyDown}
                onChange={(e) =>
                  setEditingContact((prev) =>
                    prev ? { ...prev, phone: e.target.value } : null
                  )
                }
                placeholder="07xxxxxxxx"
                className={editInputClass}
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-gray-700 mb-1">
                Email
              </label>
              <input
                type="email"
                value={editingContact.email}
                onKeyDown={handleEditInputKeyDown}
                onChange={(e) =>
                  setEditingContact((prev) =>
                    prev ? { ...prev, email: e.target.value } : null
                  )
                }
                placeholder="email@domeniu.ro"
                className={editInputClass}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-1.5 pt-0.5">
            <button
              type="button"
              disabled={isSavingEdit}
              onClick={() => setEditingContact(null)}
              className="h-7 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[11px] font-medium cursor-pointer"
            >
              Anulează
            </button>
            <button
              type="button"
              disabled={isSavingEdit}
              onClick={() => void handleSaveEdit()}
              className="h-7 px-2.5 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSavingEdit ? (
                <Loader2 size={11} className="animate-spin text-brand-gold" />
              ) : (
                <Check size={11} className="text-brand-gold" />
              )}
              <span>Salvează</span>
            </button>
          </div>
        </div>
      )}

      {allowInlineCreate && creatingContact && (
        <div className="p-3 rounded-lg border border-brand-gold/40 bg-brand-gold/5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-brand-navy flex items-center gap-1.5">
              <UserPlus size={11} className="text-brand-gold" />
              <span>Adaugă {resolvedEntityNoun} nou</span>
              <span className="text-[10px] font-normal px-1 rounded bg-brand-gold/15 text-brand-navy border border-brand-gold/30">
                {CONTACT_TYPE_LABELS[creatingContact.contactType] || creatingContact.contactType}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setCreatingContact(null)}
              className="text-gray-400 hover:text-gray-700 cursor-pointer"
              title="Închide adăugarea"
            >
              <X size={13} />
            </button>
          </div>

          {!resolvedFixedContactType && (
            <div>
              <label className="block text-[10px] font-semibold text-gray-700 mb-1">
                Categorie contact
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 bg-white/80 p-0.5 rounded-md border border-gray-200">
                {(["Landlord", "Seller", "Renter", "Buyer"] as ContactType[]).map((ct) => (
                  <button
                    key={ct}
                    type="button"
                    onClick={() =>
                      setCreatingContact((prev) => (prev ? { ...prev, contactType: ct } : null))
                    }
                    className={`h-6 text-[10px] font-semibold rounded transition-colors cursor-pointer ${
                      creatingContact.contactType === ct
                        ? "bg-brand-navy text-white"
                        : "text-gray-600 hover:text-brand-navy hover:bg-gray-100"
                    }`}
                  >
                    {CONTACT_TYPE_LABELS[ct]}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className={singleColumn ? "grid grid-cols-1 gap-2" : "grid grid-cols-2 gap-2"}>
            <div>
              <label className="block text-[10px] font-semibold text-gray-700 mb-1">
                Prenume *
              </label>
              <input
                type="text"
                value={creatingContact.firstName}
                onKeyDown={handleCreateInputKeyDown}
                onChange={(e) =>
                  setCreatingContact((prev) =>
                    prev ? { ...prev, firstName: e.target.value } : null
                  )
                }
                placeholder="ex. Ion"
                className={editInputClass}
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-gray-700 mb-1">
                Nume
              </label>
              <input
                type="text"
                value={creatingContact.lastName}
                onKeyDown={handleCreateInputKeyDown}
                onChange={(e) =>
                  setCreatingContact((prev) =>
                    prev ? { ...prev, lastName: e.target.value } : null
                  )
                }
                placeholder="ex. Popescu"
                className={editInputClass}
              />
            </div>
          </div>

          <div className={singleColumn ? "grid grid-cols-1 gap-2" : "grid grid-cols-2 gap-2"}>
            <div>
              <label className="block text-[10px] font-semibold text-gray-700 mb-1">
                Telefon
              </label>
              <input
                type="tel"
                value={creatingContact.phone}
                onKeyDown={handleCreateInputKeyDown}
                onChange={(e) =>
                  setCreatingContact((prev) =>
                    prev ? { ...prev, phone: e.target.value } : null
                  )
                }
                placeholder="07xxxxxxxx"
                className={editInputClass}
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-gray-700 mb-1">
                Email
              </label>
              <input
                type="email"
                value={creatingContact.email}
                onKeyDown={handleCreateInputKeyDown}
                onChange={(e) =>
                  setCreatingContact((prev) =>
                    prev ? { ...prev, email: e.target.value } : null
                  )
                }
                placeholder="email@domeniu.ro"
                className={editInputClass}
              />
            </div>
          </div>

          {duplicateCreatePhoneMatch && (
            <DuplicateContactPhoneWarning
              matched={duplicateCreatePhoneMatch}
              disabled={isSavingCreate}
              onUse={(matched) => {
                const item = matched.item;
                if (singleSelect) {
                  onChange([item]);
                } else {
                  const exists = selected.some(
                    (s) => (item.id && s.id === item.id) || (item.code && s.code === item.code)
                  );
                  if (!exists) onChange([...selected, item]);
                }
                setCreatingContact(null);
              }}
              onEdit={(matched) => {
                const item = matched.item;
                if (singleSelect) {
                  onChange([item]);
                } else {
                  const exists = selected.some(
                    (s) => (item.id && s.id === item.id) || (item.code && s.code === item.code)
                  );
                  if (!exists) onChange([...selected, item]);
                }
                setCreatingContact(null);
                handleStartEdit(item);
              }}
            />
          )}

          <div className="flex items-center justify-end gap-1.5 pt-0.5">
            <button
              type="button"
              disabled={isSavingCreate}
              onClick={() => setCreatingContact(null)}
              className="h-7 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[11px] font-medium cursor-pointer"
            >
              Anulează
            </button>
            <button
              type="button"
              disabled={isSavingCreate}
              onClick={() => void handleSaveCreate()}
              className="h-7 px-2.5 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSavingCreate ? (
                <Loader2 size={11} className="animate-spin text-brand-gold" />
              ) : (
                <Check size={11} className="text-brand-gold" />
              )}
              <span>Salvează</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface StaffSingleSelectPickerProps {
  label?: string;
  staffMembers: StaffMember[];
  value: SelectedStaffItem | null;
  onChange: (next: SelectedStaffItem | null) => void;
  disabled?: boolean;
  placeholder?: string;
  labelClassName?: string;
  containerClassName?: string;
}

export const StaffSingleSelectPicker: React.FC<StaffSingleSelectPickerProps> = ({
  label = "ID și nume agent",
  staffMembers,
  value,
  onChange,
  disabled = false,
  placeholder,
  labelClassName = "block text-[11px] leading-4 font-semibold text-gray-700 mb-1 select-none",
  containerClassName = "min-h-8 h-auto border border-gray-200 rounded-md p-[3px] bg-white focus-within:border-brand-gold flex flex-wrap gap-1 items-center transition-colors cursor-text",
}) => {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [isOpen]);

  const matchedStaff = useMemo(() => {
    const normalizedQuery = normalizeRoText(query);
    const tokens = normalizedQuery
      .split(" ")
      .map((t) => t.replace(/^#/, ""))
      .filter(Boolean);

    return staffMembers
      .map((member, idx) => ({ member, idx }))
      .filter(({ member, idx }) => {
        if (tokens.length === 0) return true;
        const code = getStaffDisplayCode(member, idx);
        const hay = normalizeRoText(
          `${code} ${member.name || ""} ${member.role || ""} ${member.phone || ""} ${member.email || ""}`
        );
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 8);
  }, [staffMembers, query]);

  const handleSelect = (member: StaffMember, idx: number) => {
    const code = getStaffDisplayCode(member, idx);
    onChange({
      id: member.id || "",
      code,
      name: (member.name || "Agent").trim(),
      role: member.role,
      phone: member.phone,
      email: member.email,
    });
    setQuery("");
    setIsOpen(false);
  };

  return (
    <div ref={wrapperRef} className="relative">
      <label className={labelClassName}>{label}</label>
      <div
        onClick={() => {
          if (!disabled) {
            setIsOpen(true);
            inputRef.current?.focus();
          }
        }}
        className={containerClassName}
      >
        {value && (value.name || value.code) && (
          <span className="inline-flex items-stretch h-6 max-w-full rounded border border-gray-200 bg-gray-100 text-gray-800 text-[11px] font-normal overflow-hidden">
            {value.code && (
              <span className="inline-flex items-center gap-1 px-1.5 bg-brand-gold/15 text-brand-navy border-r border-brand-gold/30 text-[10px] font-sans font-semibold tabular-nums shrink-0">
                <UserCheck size={10} className="text-brand-gold shrink-0" />
                <span>{value.code.replace(/^#+/, "")}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1 px-2 min-w-0">
              {!value.code && <UserCheck size={10} className="text-gray-400 shrink-0" />}
              <span className="truncate">{value.name || value.code}</span>
            </span>
            <button
              type="button"
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
                setQuery("");
                setTimeout(() => inputRef.current?.focus(), 0);
              }}
              className="inline-flex items-center justify-center w-6 border-l border-gray-200 bg-white/70 hover:bg-red-50 text-gray-500 hover:text-red-600 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              title="Elimină agentul"
              aria-label="Elimină agentul"
            >
              <X size={11} />
            </button>
          </span>
        )}

        <div className="relative flex-1 min-w-[96px] flex items-center">
          <Search
            size={13}
            className="absolute left-1.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
          />
          <input
            ref={inputRef}
            type="text"
            data-tag-inline="true"
            disabled={disabled}
            value={query}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setIsOpen(false);
            }}
            placeholder={
              value && (value.name || value.code)
                ? "Schimbă..."
                : placeholder ?? buildEntitySearchPlaceholder(label, "agent")
            }
            autoComplete="off"
            className={`w-full h-6 leading-6 py-0 pl-6 ${query ? "pr-6" : "pr-1.5"} text-xs font-normal bg-transparent border-0 outline-none shadow-none ring-0 placeholder:text-gray-400`}
          />
          {query && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setQuery("");
                inputRef.current?.focus();
              }}
              className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              title="Șterge căutarea"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {isOpen && !disabled && (
        <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-50 max-h-[260px] overflow-y-auto divide-y divide-gray-100">
          <div>
            <div className="px-3 py-1.5 bg-brand-gold/10 text-[10px] font-semibold uppercase tracking-wider text-brand-navy border-b border-gray-100 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <UserCheck size={11} className="text-brand-gold" />
                Personal / Agenți ({matchedStaff.length})
              </span>
            </div>
            {matchedStaff.length === 0 ? (
              <div className="px-3 py-3 text-center text-[11px] text-gray-400">
                {query.trim()
                  ? `Niciun membru din echipă găsit pentru „${query.trim()}”`
                  : "Nu există personal înregistrat"}
              </div>
            ) : (
              <div className="divide-y divide-gray-50">
                {matchedStaff.map(({ member, idx }) => {
                  const code = getStaffDisplayCode(member, idx);
                  const isSelected = Boolean(
                    value &&
                      ((value.id && value.id === member.id) ||
                        (value.code && areStaffCodesEquivalent(value.code, code)))
                  );
                  return (
                    <button
                      key={member.id || code}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelect(member, idx)}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isSelected ? "bg-brand-gold/15" : "hover:bg-brand-gold/10"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-6 h-6 rounded-md bg-brand-gold/10 text-brand-navy border border-brand-gold/25 flex items-center justify-center shrink-0">
                          <UserCheck size={12} />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-gray-900 truncate flex items-center gap-1.5">
                            <span className="truncate">{member.name || "Membru echipă"}</span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-normal px-1 rounded bg-brand-gold/15 text-brand-navy border border-brand-gold/30 tabular-nums shrink-0">
                              <UserCheck size={10} className="text-brand-gold shrink-0" />
                              <span>{code.replace(/^#+/, "")}</span>
                            </span>
                          </div>
                          <div className="text-[10px] text-gray-500 truncate mt-0.5">
                            {[member.role, member.phone, member.email].filter(Boolean).join(" • ")}
                          </div>
                        </div>
                      </div>
                      {isSelected ? (
                        <Check size={12} className="text-brand-gold shrink-0" />
                      ) : (
                        <CornerDownLeft size={11} className="text-gray-300 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface StaffTagsPickerProps {
  label?: string;
  staffMembers: StaffMember[];
  extraNames?: string[];
  selectedNames: string[];
  onChange: (nextNames: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
  labelClassName?: string;
  containerClassName?: string;
  dropdownClassName?: string;
}

export const StaffTagsPicker: React.FC<StaffTagsPickerProps> = ({
  label = "Adăugat de",
  staffMembers,
  extraNames = [],
  selectedNames,
  onChange,
  disabled = false,
  placeholder,
  labelClassName = "block text-[12px] leading-4 font-semibold text-brand-navy select-none",
  containerClassName = "min-h-8 h-auto border border-gray-200 rounded-md p-[3px] bg-white focus-within:border-brand-gold flex flex-wrap gap-1 items-center transition-colors cursor-text",
  dropdownClassName = "absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-50 max-h-[260px] overflow-y-auto divide-y divide-gray-100",
}) => {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [isOpen]);

  const staffOptions = useMemo(() => {
    const items: Array<{
      key: string;
      name: string;
      code: string;
      role?: string;
      phone?: string;
      email?: string;
    }> = [];
    const seen = new Set<string>();

    staffMembers.forEach((member, idx) => {
      const name = (member.name || "").trim();
      if (!name) return;
      const norm = normalizeRoText(name);
      if (seen.has(norm)) return;
      seen.add(norm);
      items.push({
        key: member.id || `staff-${idx}`,
        name,
        code: getStaffDisplayCode(member, idx),
        role: member.role,
        phone: member.phone,
        email: member.email,
      });
    });

    extraNames.forEach((rawName, idx) => {
      const name = (rawName || "").trim();
      if (!name) return;
      const norm = normalizeRoText(name);
      if (seen.has(norm)) return;
      seen.add(norm);
      items.push({
        key: `extra-${idx}-${norm}`,
        name,
        code: "",
      });
    });

    return items;
  }, [staffMembers, extraNames]);

  const staffCodeByNormName = useMemo(() => {
    const map = new Map<string, string>();
    staffOptions.forEach((opt) => {
      if (opt.code) {
        map.set(normalizeRoText(opt.name), opt.code);
      }
    });
    return map;
  }, [staffOptions]);

  const selectedNormSet = useMemo(
    () => new Set(selectedNames.map((n) => normalizeRoText(n))),
    [selectedNames]
  );

  const matchedOptions = useMemo(() => {
    const normalizedQuery = normalizeRoText(query);
    const tokens = normalizedQuery
      .split(" ")
      .map((t) => t.replace(/^#/, ""))
      .filter(Boolean);

    return staffOptions
      .filter((opt) => {
        if (selectedNormSet.has(normalizeRoText(opt.name))) return false;
        if (tokens.length === 0) return true;
        const hay = normalizeRoText(
          `${opt.code} ${opt.name} ${opt.role || ""} ${opt.phone || ""} ${opt.email || ""}`
        );
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 8);
  }, [staffOptions, selectedNormSet, query]);

  const handleSelect = (name: string) => {
    const norm = normalizeRoText(name);
    if (!selectedNormSet.has(norm)) {
      onChange([...selectedNames, name]);
    }
    setQuery("");
    inputRef.current?.focus();
  };

  const handleRemove = (nameToRemove: string) => {
    const norm = normalizeRoText(nameToRemove);
    onChange(selectedNames.filter((n) => normalizeRoText(n) !== norm));
  };

  return (
    <div ref={wrapperRef} className="relative space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className={labelClassName}>{label}</label>
        {selectedNames.length > 0 && (
          <span className="text-[11px] leading-4 font-normal text-brand-gold tabular-nums shrink-0">
            {selectedNames.length} {selectedNames.length === 1 ? "selectat" : "selectați"}
          </span>
        )}
      </div>

      <div
        onClick={() => {
          if (!disabled) {
            setIsOpen(true);
            inputRef.current?.focus();
          }
        }}
        className={containerClassName}
      >
        {selectedNames.map((name) => {
          const code = staffCodeByNormName.get(normalizeRoText(name)) || "";
          return (
            <span
              key={name}
              className="inline-flex items-stretch h-6 max-w-full rounded border border-gray-200 bg-gray-100 text-gray-800 text-[11px] font-normal overflow-hidden"
            >
              {code && (
                <span className="inline-flex items-center gap-1 px-1.5 bg-brand-gold/15 text-brand-navy border-r border-brand-gold/30 text-[10px] font-sans font-semibold tabular-nums shrink-0">
                  <UserCheck size={10} className="text-brand-gold shrink-0" />
                  <span>{code.replace(/^#+/, "")}</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 min-w-0">
                {!code && <UserCheck size={10} className="text-gray-400 shrink-0" />}
                <span className="truncate">{name}</span>
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  handleRemove(name);
                }}
                className="inline-flex items-center justify-center w-6 border-l border-gray-200 bg-white/70 hover:bg-red-50 text-gray-500 hover:text-red-600 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                title="Elimină agentul"
                aria-label={`Elimină ${name}`}
              >
                <X size={11} />
              </button>
            </span>
          );
        })}

        <div className="relative flex-1 min-w-[96px] flex items-center">
          <Search
            size={13}
            className="absolute left-1.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
          />
          <input
            ref={inputRef}
            type="text"
            data-tag-inline="true"
            disabled={disabled}
            value={query}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setIsOpen(false);
              } else if (e.key === "Backspace" && !query && selectedNames.length > 0) {
                onChange(selectedNames.slice(0, -1));
              }
            }}
            placeholder={
              selectedNames.length > 0
                ? "Adaugă..."
                : placeholder ?? buildEntitySearchPlaceholder(label, "agent")
            }
            autoComplete="off"
            className={`w-full h-6 leading-6 py-0 pl-6 ${query ? "pr-6" : "pr-1.5"} text-xs font-normal bg-transparent border-0 outline-none shadow-none ring-0 placeholder:text-gray-400`}
          />
          {query && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setQuery("");
                inputRef.current?.focus();
              }}
              className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              title="Șterge căutarea"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {isOpen && !disabled && (
        <div className={dropdownClassName}>
          <div>
            <div className="px-3 py-1.5 bg-brand-gold/10 text-[10px] font-semibold uppercase tracking-wider text-brand-navy border-b border-gray-100 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <UserCheck size={11} className="text-brand-gold" />
                Personal / Agenți ({matchedOptions.length})
              </span>
            </div>
            {matchedOptions.length === 0 ? (
              <div className="px-3 py-3 text-center text-[11px] text-gray-400">
                {query.trim()
                  ? `Niciun membru din echipă găsit pentru „${query.trim()}”`
                  : staffOptions.length > 0
                    ? "Toți agenții au fost selectați"
                    : "Nu există personal înregistrat"}
              </div>
            ) : (
              <div className="divide-y divide-gray-50">
                {matchedOptions.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelect(opt.name)}
                    className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-brand-gold/10 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-md bg-brand-gold/10 text-brand-navy border border-brand-gold/25 flex items-center justify-center shrink-0">
                        <UserCheck size={12} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-gray-900 truncate flex items-center gap-1.5">
                          <span className="truncate">{opt.name}</span>
                          {opt.code && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-normal px-1 rounded bg-brand-gold/15 text-brand-navy border border-brand-gold/30 tabular-nums shrink-0">
                              <UserCheck size={10} className="text-brand-gold shrink-0" />
                              <span>{opt.code.replace(/^#+/, "")}</span>
                            </span>
                          )}
                        </div>
                        {(opt.role || opt.phone || opt.email) && (
                          <div className="text-[10px] text-gray-500 truncate mt-0.5">
                            {[opt.role, opt.phone, opt.email].filter(Boolean).join(" • ")}
                          </div>
                        )}
                      </div>
                    </div>
                    <CornerDownLeft size={11} className="text-gray-300 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface PropertyTagsPickerProps {
  label?: string;
  properties: Lead[];
  selected: SelectedPropertyItem[];
  onChange: (next: SelectedPropertyItem[]) => void;
  disabled?: boolean;
  placeholder?: string;
  labelClassName?: string;
  containerClassName?: string;
  transactionType?: SelectablePropertyTx;
  enableRemoteSearch?: boolean;
}

export const PropertyTagsPicker: React.FC<PropertyTagsPickerProps> = ({
  label = "ID Proprietate",
  properties,
  selected,
  onChange,
  disabled = false,
  placeholder,
  labelClassName = "block text-[11px] leading-4 font-semibold text-gray-700 mb-1 select-none",
  containerClassName = "min-h-8 h-auto border border-gray-200 rounded-md p-[3px] bg-white focus-within:border-brand-gold flex flex-wrap gap-1 items-center transition-colors cursor-text",
  transactionType,
  enableRemoteSearch = false,
}) => {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const { properties: availableProperties, isLoading: isRemoteLoading } =
    useSelectableProperties({
      initialProperties: properties,
      transactionType,
      enabled: Boolean(enableRemoteSearch && !disabled && (isOpen || query.trim().length >= 2)),
      query,
    });

  const effectiveProperties = enableRemoteSearch ? availableProperties : properties;

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [isOpen]);

  const matchedProperties = useMemo(() => {
    const selectedKeys = new Set(selected.flatMap((s) => [s.id, s.code].filter(Boolean)));
    const normalizedQuery = normalizeRoText(query);
    const tokens = normalizedQuery
      .split(" ")
      .map((t) => t.replace(/^#/, ""))
      .filter(Boolean);

    return effectiveProperties
      .map((prop, idx) => ({ prop, idx }))
      .filter(({ prop, idx }) => {
        const code = getPropertyDisplayCode(prop, idx);
        if ((prop.id && selectedKeys.has(prop.id)) || selectedKeys.has(code)) {
          return false;
        }
        if (tokens.length === 0) return true;
        const hay = normalizeRoText(
          `${code} ${prop.title || ""} ${prop.zone || ""} ${prop.price || ""} ${prop.categoria || ""}`
        );
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 8);
  }, [effectiveProperties, query, selected]);

  const handleSelect = (prop: Lead, idx: number) => {
    const code = getPropertyDisplayCode(prop, idx);
    const newItem: SelectedPropertyItem = {
      id: prop.id || "",
      code,
      title: (prop.title || `Proprietate #${code}`).trim(),
      zone: prop.zone,
      price: prop.price,
    };
    const exists = selected.some(
      (item) =>
        (newItem.id && item.id === newItem.id) || (newItem.code && item.code === newItem.code)
    );
    if (!exists) {
      onChange([...selected, newItem]);
    }
    setQuery("");
    setIsOpen(false);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const handleRemove = (target: SelectedPropertyItem) => {
    onChange(
      selected.filter(
        (item) =>
          !(
            (target.id && item.id === target.id) ||
            (target.code && item.code === target.code) ||
            (!target.id && !target.code && item.title === target.title)
          )
      )
    );
  };

  return (
    <div ref={wrapperRef} className="relative">
      <label className={labelClassName}>{label}</label>
      <div
        onClick={() => {
          if (!disabled) {
            setIsOpen(true);
            inputRef.current?.focus();
          }
        }}
        className={containerClassName}
      >
        {selected.map((item) => (
          <span
            key={item.id || item.code || item.title}
            className="inline-flex items-stretch h-6 max-w-full rounded border border-gray-200 bg-gray-100 text-gray-800 text-[11px] font-normal overflow-hidden"
          >
            {item.code && (
              <span className="inline-flex items-center gap-1 px-1.5 bg-brand-gold/15 text-brand-navy border-r border-brand-gold/30 text-[10px] font-sans font-semibold tabular-nums shrink-0">
                <Building2 size={10} className="text-brand-gold shrink-0" />
                <span>{item.code.replace(/^#+/, "")}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1 px-2 min-w-0 max-w-[200px]">
              {!item.code && <Building2 size={10} className="text-gray-400 shrink-0" />}
              <span className="truncate">{item.title || item.code}</span>
            </span>
            <button
              type="button"
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                handleRemove(item);
              }}
              className="inline-flex items-center justify-center w-6 border-l border-gray-200 bg-white/70 hover:bg-red-50 text-gray-500 hover:text-red-600 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              title="Elimină proprietatea"
              aria-label="Elimină proprietatea"
            >
              <X size={11} />
            </button>
          </span>
        ))}

        <div className="relative flex-1 min-w-[96px] flex items-center">
          <Search
            size={13}
            className="absolute left-1.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
          />
          <input
            ref={inputRef}
            type="text"
            data-tag-inline="true"
            disabled={disabled}
            value={query}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setIsOpen(false);
            }}
            placeholder={
              selected.length === 0
                ? placeholder ?? buildEntitySearchPlaceholder(label, "proprietate")
                : "Adaugă..."
            }
            autoComplete="off"
            className={`w-full h-6 leading-6 py-0 pl-6 ${query ? "pr-6" : "pr-1.5"} text-xs font-normal bg-transparent border-0 outline-none shadow-none ring-0 placeholder:text-gray-400`}
          />
          {query && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setQuery("");
                inputRef.current?.focus();
              }}
              className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              title="Șterge căutarea"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {isOpen && !disabled && (
        <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-50 max-h-[260px] overflow-y-auto divide-y divide-gray-100">
          <div>
            <div className="px-3 py-1.5 bg-brand-gold/10 text-[10px] font-semibold uppercase tracking-wider text-brand-navy border-b border-gray-100 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Building2 size={11} className="text-brand-gold" />
                Proprietăți ({matchedProperties.length})
              </span>
              {isRemoteLoading && (
                <Loader2 size={11} className="animate-spin text-brand-gold" />
              )}
            </div>
            {matchedProperties.length === 0 ? (
              <div className="px-3 py-3 text-center text-[11px] text-gray-400">
                {isRemoteLoading
                  ? "Se încarcă proprietățile..."
                  : query.trim()
                    ? `Nicio proprietate găsită pentru „${query.trim()}”`
                    : "Nu există proprietăți disponibile"}
              </div>
            ) : (
              <div className="divide-y divide-gray-50">
                {matchedProperties.map(({ prop, idx }) => {
                  const code = getPropertyDisplayCode(prop, idx);
                  return (
                    <button
                      key={prop.id || code}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelect(prop, idx)}
                      className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-brand-gold/10 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-6 h-6 rounded-md bg-brand-gold/10 text-brand-navy border border-brand-gold/25 flex items-center justify-center shrink-0">
                          <Building2 size={12} />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-gray-900 truncate flex items-center gap-1.5">
                            <span className="truncate">{prop.title || `Proprietate #${code}`}</span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-normal px-1 rounded bg-brand-gold/15 text-brand-navy border border-brand-gold/30 tabular-nums shrink-0">
                              <Building2 size={10} className="text-brand-gold shrink-0" />
                              <span>{code.replace(/^#+/, "")}</span>
                            </span>
                          </div>
                          <div className="text-[10px] text-gray-500 truncate mt-0.5">
                            {[prop.zone, prop.price, prop.categoria].filter(Boolean).join(" • ")}
                          </div>
                        </div>
                      </div>
                      <CornerDownLeft size={11} className="text-gray-300 shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
