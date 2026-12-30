import React, { useState, useEffect, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  Globe,
  Loader2,
  Building2,
  Plus,
  Bookmark,
  Code2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  FileEdit,
} from "lucide-react";
import {
  leadsService,
  getRecordTransactionSection,
  isPropertyRecord,
  type Lead,
} from "../services/leadsService";
import { contactsService, type Contact, type ContactType } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import toast from "react-hot-toast";
import {
  PropertyCriteriaAccordionForm,
  createInitialPropertyCriteriaState,
  buildLeadPayloadFromCriteria,
  type PropertyCriteriaFormState,
  type SelectedStaffItem,
} from "./PropertyCriteriaAccordionForm";
import {
  findExistingContactByPhone,
  resolveCurrentUserAsStaffItem,
} from "./EntityTagPickers";
import {
  buildContactPayloadFromManualData,
  formatManualContactFullName,
} from "./ManualContactFields";
import { isTodayOrFutureIsoDate } from "../utils/availabilityDateUtils";
import {
  importPropertyFromCrawl,
  buildImportBookmarkletCode,
  CrawlBlockedError,
} from "../utils/importPropertyFromCrawl";
import { getApiAuthHeaders } from "../lib/apiAuth";
import { normalizeStoredImageUrl } from "../utils/publicContentUtils";
import { agencyMarketService } from "../services/agencyMarketService";
import { getActiveCrmTenantId } from "../core/crm/svc_crm-client";
import { useCallCenterSources } from "../hooks/useCallCenterSources";

interface AddLeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectExistingLead?: (lead: Lead) => void;
  tenantId?: string;
  propertyOnly?: boolean;
  entityKind?: "lead" | "cerere";
  showTypeTabs?: boolean;
  defaultLeadRole?: "Proprietar" | "Chirias" | "Cumparator";
  defaultPropertyTx?: "Închiriere" | "Vânzare";
  actionLabel?: string;
  contacts?: Contact[];
  staffMembers?: StaffMember[];
  properties?: Lead[];
  currentUser?: {
    uid?: string;
    email?: string;
    displayName?: string;
  } | null;
}

function resolveCurrentUserAsAgent(
  currentUser: AddLeadModalProps["currentUser"],
  staffMembers: StaffMember[]
): SelectedStaffItem | null {
  return resolveCurrentUserAsStaffItem(currentUser, staffMembers);
}

export const AddLeadModal: React.FC<AddLeadModalProps> = ({
  isOpen,
  onClose,
  onSelectExistingLead,
  tenantId,
  propertyOnly = false,
  entityKind = "lead",
  showTypeTabs = false,
  defaultLeadRole = "Proprietar",
  defaultPropertyTx = "Închiriere",
  actionLabel,
  contacts = [],
  staffMembers = [],
  properties = [],
  currentUser = null,
}) => {
  const [url, setUrl] = useState("");
  const [pastedHtml, setPastedHtml] = useState("");
  const [showHtmlFallback, setShowHtmlFallback] = useState(false);
  const [wasBlocked, setWasBlocked] = useState(false);
  const [policyRefusal, setPolicyRefusal] = useState<{
    message: string;
    reasons: string[];
    title?: string;
    zone?: string;
    price?: string;
  } | null>(null);
  const [leadRole, setLeadRole] = useState<"Proprietar" | "Chirias" | "Cumparator">(defaultLeadRole);
  const [propertyInputMode, setPropertyInputMode] = useState<"url" | "manual">("url");
  const [manualPropertyTx, setManualPropertyTx] = useState<"Închiriere" | "Vânzare">(defaultPropertyTx);
  const defaultAgent = useMemo(
    () => resolveCurrentUserAsAgent(currentUser, staffMembers),
    [currentUser, staffMembers]
  );
  const [formState, setFormState] = useState<PropertyCriteriaFormState>(() => ({
    ...createInitialPropertyCriteriaState(),
    selectedAgent: resolveCurrentUserAsAgent(currentUser, staffMembers),
  }));
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [selectedSource, setSelectedSource] = useState("");
  const { portals: sourcePortals, socialMedia: sourceSocialMedia, otherSources } =
    useCallCenterSources(isOpen);
  const bookmarkletRef = useRef<HTMLAnchorElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setLeadRole(defaultLeadRole);
      setManualPropertyTx(defaultPropertyTx);
      setSelectedSource("");
      setFormState((prev) => {
        if (!defaultAgent) return prev;
        if (!prev.selectedAgent) {
          return { ...prev, selectedAgent: defaultAgent };
        }
        if (
          !prev.selectedAgent.code &&
          defaultAgent.code &&
          prev.selectedAgent.email &&
          prev.selectedAgent.email.toLowerCase() === (defaultAgent.email || "").toLowerCase()
        ) {
          return { ...prev, selectedAgent: defaultAgent };
        }
        return prev;
      });
    }
  }, [isOpen, defaultLeadRole, defaultPropertyTx, defaultAgent]);

  const bookmarkletCode = useMemo(() => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://agency.highline.ro";
    return buildImportBookmarkletCode(origin);
  }, []);

  useEffect(() => {
    if (bookmarkletRef.current) {
      bookmarkletRef.current.setAttribute("href", bookmarkletCode);
    }
  }, [bookmarkletCode, isOpen, leadRole, manualPropertyTx, propertyInputMode]);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [isOpen, leadRole, manualPropertyTx, propertyInputMode]);

  const effectiveLeadRole: "Proprietar" | "Chirias" | "Cumparator" = propertyOnly
    ? "Proprietar"
    : showTypeTabs
      ? leadRole
      : defaultLeadRole;
  const isManualProperty = effectiveLeadRole === "Proprietar" && propertyInputMode === "manual";
  const manualAccordionRole: "Chirias" | "Cumparator" =
    manualPropertyTx === "Închiriere" ? "Chirias" : "Cumparator";

  const targetEntityKind: "property" | "lead" | "cerere" = propertyOnly ? "property" : entityKind;

  const resolvedActionLabel =
    actionLabel ||
    (propertyOnly
      ? "Adaugă Proprietate"
      : entityKind === "cerere"
        ? effectiveLeadRole === "Proprietar"
          ? defaultPropertyTx === "Închiriere"
            ? "Adaugă Cerere Locator"
            : "Adaugă Cerere Proprietar"
          : effectiveLeadRole === "Cumparator"
            ? "Adaugă Cerere Vânzare"
            : "Adaugă Cerere Închiriere"
        : effectiveLeadRole === "Proprietar"
          ? defaultPropertyTx === "Închiriere"
            ? "Adaugă Lead Locator"
            : "Adaugă Lead Proprietar"
          : effectiveLeadRole === "Cumparator"
            ? "Adaugă Lead Cumpărare"
            : "Adaugă Lead Închiriere");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (effectiveLeadRole === "Proprietar" && propertyInputMode === "url") {
      const trimmedUrl = url.trim();
      const trimmedHtml = pastedHtml.trim();
      if (!trimmedUrl && !trimmedHtml) return;

      setLoading(true);
      setPolicyRefusal(null);
      setStatus(
        trimmedUrl
          ? "Verificare în baza agenției și pool-ul global..."
          : "Procesare sursă pagină..."
      );
      try {
        if (trimmedUrl) {
          const resolvedTenantId = tenantId || getActiveCrmTenantId() || undefined;
          const poolCheck = await agencyMarketService.resolveAgentUrlImport({
            url: trimmedUrl,
            tenantId: resolvedTenantId,
            actor: {
              name: currentUser?.displayName || currentUser?.email?.split("@")[0] || "Agent",
              email: currentUser?.email || "",
              uid: currentUser?.uid || "",
            },
          });

          if (poolCheck.outcome === "existing_agency") {
            const refCode = poolCheck.lead.propertyId ? ` (#${poolCheck.lead.propertyId})` : "";
            setUrl("");
            setPastedHtml("");
            setWasBlocked(false);
            setShowHtmlFallback(false);
            setPolicyRefusal(null);
            onClose();
            toast.success(
              `Anunțul există deja în baza agenției${refCode}. Te redirecționăm către fișa existentă.`
            );
            onSelectExistingLead?.(poolCheck.lead);
            return;
          }

          if (poolCheck.outcome === "imported_from_global") {
            setUrl("");
            setPastedHtml("");
            setWasBlocked(false);
            setShowHtmlFallback(false);
            setPolicyRefusal(null);
            onClose();
            toast.success(
              `Importat instant din pool-ul global (#${poolCheck.propertyId}) fără re-crawl!`
            );
            onSelectExistingLead?.(poolCheck.lead);
            return;
          }

          if (poolCheck.outcome === "refused_by_policy") {
            setPolicyRefusal({
              message: poolCheck.message,
              reasons: poolCheck.reasons,
              title: poolCheck.sharedLead.title,
              zone: poolCheck.sharedLead.zone,
              price: poolCheck.sharedLead.price,
            });
            toast.error(
              "Import refuzat: anunțul nu respectă parametrii de filtrare setați de administratorul agenției."
            );
            return;
          }
        }

        setStatus(trimmedHtml ? "Procesare pagină capturată..." : "Accesare URL...");
        await importPropertyFromCrawl({
          url: trimmedUrl,
          html: trimmedHtml || undefined,
          targetEntityKind,
          defaultTransactionType: defaultPropertyTx,
          onStatus: setStatus,
        });

        setUrl("");
        setPastedHtml("");
        setWasBlocked(false);
        setShowHtmlFallback(false);
        setPolicyRefusal(null);
        onClose();
        toast.success(
          targetEntityKind === "lead"
            ? defaultPropertyTx === "Închiriere"
              ? "Lead-ul locator a fost adăugat cu succes!"
              : "Lead-ul proprietar a fost adăugat cu succes!"
            : targetEntityKind === "cerere"
              ? defaultPropertyTx === "Închiriere"
                ? "Cererea locator a fost adăugată cu succes!"
                : "Cererea proprietar a fost adăugată cu succes!"
              : "Proprietatea a fost adăugată cu succes!"
        );
      } catch (error: any) {
        console.warn("[AddLeadModal] Add lead error:", error?.message || error);
        setStatus("Eroare la adăugare");
        const isAbort = error?.name === "AbortError";
        const isFetchError = error instanceof TypeError || error?.message?.includes("fetch");
        if (error instanceof CrawlBlockedError) {
          setWasBlocked(true);
          setShowHtmlFallback(true);
          toast.error(
            "Site-ul a blocat accesul automat (403). Folosește butonul din bara de marcaje sau lipește sursa paginii mai jos."
          );
        } else if (isAbort) {
          toast.error(
            "Conectarea la site-ul extern a durat prea mult. Verificați link-ul și reîncercați."
          );
        } else if (isFetchError) {
          toast.error(
            "Nu s-a putut accesa link-ul extern sau conexiunea a fost întreruptă. Verificați link-ul și reîncercați."
          );
        } else if (error?.message?.includes("HTML instead of JSON")) {
          toast.error(
            "Serviciul de scanare este momentan indisponibil. Reîncercați în câteva secunde."
          );
        } else {
          toast.error(
            `Eroare la adăugarea proprietății: ${error?.message || "Eroare necunoscută"}`
          );
        }
      } finally {
        setLoading(false);
        setStatus("");
      }
      return;
    }

    const hasSelectedContacts =
      formState.selectedContacts.length > 0 ||
      Boolean(formState.selectedContactId || formState.selectedContactCode);
    const rolePersonGenitive = "contactului";
    const rolePersonNoun = "un contact";

    if (!hasSelectedContacts && !formState.manualContactMode) {
      toast.error(
        `Selectează ${rolePersonNoun} din listă sau treci pe tab-ul «Introducere manuală».`
      );
      return;
    }

    if (!hasSelectedContacts && formState.manualContactMode) {
      if (isManualProperty && formState.manualContact.personType === "fizica") {
        const manualOwners =
          formState.manualContacts && formState.manualContacts.length > 0
            ? formState.manualContacts
            : [formState.manualContact];
        for (let i = 0; i < manualOwners.length; i++) {
          const owner = manualOwners[i];
          const suffix = manualOwners.length > 1 ? ` (${i + 1})` : "";
          if (!owner.lastName.trim() || !owner.firstName.trim()) {
            toast.error(`Numele și prenumele ${rolePersonGenitive}${suffix} sunt obligatorii.`);
            return;
          }
          if (!owner.phone.trim()) {
            toast.error(`Telefonul ${rolePersonGenitive}${suffix} este obligatoriu.`);
            return;
          }
        }
      } else if (formState.manualContact.personType === "juridica") {
        if (!formState.manualContact.denumire.trim()) {
          toast.error(`Denumirea ${rolePersonGenitive} este obligatorie.`);
          return;
        }
        if (!formState.manualContact.phone.trim()) {
          toast.error(`Telefonul ${rolePersonGenitive} este obligatoriu.`);
          return;
        }
      } else {
        if (
          !formState.manualContact.lastName.trim() ||
          !formState.manualContact.firstName.trim()
        ) {
          toast.error(`Numele și prenumele ${rolePersonGenitive} sunt obligatorii.`);
          return;
        }
        if (!formState.manualContact.phone.trim()) {
          toast.error(`Telefonul ${rolePersonGenitive} este obligatoriu.`);
          return;
        }
      }

      const entriesToCheck =
        isManualProperty && formState.manualContact.personType === "fizica"
          ? formState.manualContacts && formState.manualContacts.length > 0
            ? formState.manualContacts
            : [formState.manualContact]
          : [formState.manualContact];
      for (const entry of entriesToCheck) {
        const existingMatch = findExistingContactByPhone(contacts, entry.phone);
        if (existingMatch) {
          toast.error(
            `Există deja un contact cu acest număr de telefon (${existingMatch.item.name}). Folosește sau editează contactul existent.`
          );
          return;
        }
      }
    } else if (
      !hasSelectedContacts &&
      (!formState.clientName.trim() || !formState.clientPhone.trim())
    ) {
      toast.error(`Numele ${rolePersonGenitive} și telefonul sunt obligatorii.`);
      return;
    }

    if (
      !formState.selectedAgent ||
      !(formState.selectedAgent.name || formState.selectedAgent.code).trim()
    ) {
      toast.error("Agentul este obligatoriu.");
      return;
    }

    if (
      formState.disponibilitate.trim() &&
      !isTodayOrFutureIsoDate(formState.disponibilitate)
    ) {
      toast.error("Disponibilitatea trebuie să fie azi sau o dată viitoare.");
      return;
    }

    const resolvedAutoContactType: ContactType = isManualProperty
      ? manualPropertyTx === "Vânzare"
        ? "Seller"
        : "Landlord"
      : effectiveLeadRole === "Cumparator"
        ? "Buyer"
        : "Renter";

    const linkSelectedContactsToRecord = async (
      contactDocIdsToLink: string[],
      createdRef?: string
    ) => {
      if (!createdRef) return;
      for (const docId of contactDocIdsToLink) {
        const matched = contacts.find((c) => c.id === docId);
        const updates: Partial<Contact> = {};
        if (!matched || !matched.propertyId) {
          updates.propertyId = createdRef;
        }
        if (matched && matched.type !== "Agent" && matched.type !== resolvedAutoContactType) {
          updates.type = resolvedAutoContactType;
        }
        if (Object.keys(updates).length > 0) {
          await contactsService.updateContact(docId, updates);
        }
      }
    };

    setLoading(true);
    try {
      let effectiveFormState = formState;
      const contactDocIdsToLink: string[] = [];

      if (!hasSelectedContacts && formState.manualContactMode) {
        const manualContactType = resolvedAutoContactType;
        const entriesToCreate =
          isManualProperty && formState.manualContact.personType === "fizica"
            ? formState.manualContacts && formState.manualContacts.length > 0
              ? formState.manualContacts
              : [formState.manualContact]
            : [formState.manualContact];

        const createdItems: Array<{ id: string; code: string; name: string; phone: string }> = [];
        for (const entry of entriesToCreate) {
          const createdContact = await contactsService.addContact({
            ...buildContactPayloadFromManualData(entry, {
              type: manualContactType,
              propertyId: "",
            }),
            ...(selectedSource ? { source: selectedSource } : {}),
          });
          const createdFullName = formatManualContactFullName(entry);
          const createdItem = {
            id: createdContact.id || "",
            code: createdContact.contactId || "",
            name: createdFullName,
            phone: entry.phone.trim(),
          };
          if (createdItem.id) {
            contactDocIdsToLink.push(createdItem.id);
          }
          createdItems.push(createdItem);
        }

        const primaryItem = createdItems[0];
        effectiveFormState = {
          ...formState,
          clientName: createdItems.map((c) => c.name).filter(Boolean).join(", "),
          clientPhone: createdItems.map((c) => c.phone).filter(Boolean).join(", "),
          selectedContacts: createdItems,
          selectedContactId: primaryItem?.id || "",
          selectedContactCode: primaryItem?.code || "",
          selectedContactName: primaryItem?.name || "",
        };
      } else {
        for (const item of formState.selectedContacts) {
          if (item.id) contactDocIdsToLink.push(item.id);
        }
        if (contactDocIdsToLink.length === 0 && formState.selectedContactId) {
          contactDocIdsToLink.push(formState.selectedContactId);
        }
      }

      if (isManualProperty) {
        const uploadedPhotos: string[] = [];
        if (propertyOnly && Array.isArray(effectiveFormState.manualPhotos) && effectiveFormState.manualPhotos.length > 0) {
          for (let i = 0; i < effectiveFormState.manualPhotos.length; i++) {
            const rawPhoto = effectiveFormState.manualPhotos[i];
            if (!rawPhoto || typeof rawPhoto !== "string") continue;
            if (rawPhoto.startsWith("data:")) {
              const authHeaders = await getApiAuthHeaders({ "Content-Type": "application/json" });
              const res = await fetch("/api/upload-photo", {
                method: "POST",
                headers: authHeaders,
                body: JSON.stringify({
                  dataUrl: rawPhoto,
                  propertyId: `manual_${Date.now()}`,
                  fileName: `manual_${Date.now()}_${i}.jpg`,
                }),
              });
              if (res.ok) {
                const uploadData = await res.json();
                const uploadedUrl = typeof uploadData?.url === "string" ? uploadData.url.trim() : "";
                if (uploadedUrl) uploadedPhotos.push(uploadedUrl);
              }
            } else {
              const canonical = normalizeStoredImageUrl(rawPhoto);
              if (canonical && !canonical.startsWith("blob:")) {
                uploadedPhotos.push(canonical);
              }
            }
          }
        }

        const payload = buildLeadPayloadFromCriteria({
          state: effectiveFormState,
          role: manualAccordionRole,
          mode: "property",
          status: targetEntityKind === "property" ? "Disponibile" : "Nou",
        });

        const finalManualPayload = {
          ...payload,
          entityKind: targetEntityKind,
          leadType: "Proprietar" as const,
          origin: "agency_manual" as const,
          isDetached: true,
          ...(selectedSource ? { source: selectedSource } : {}),
          ...(currentUser?.uid ? { createdByUid: currentUser.uid } : {}),
          ...(currentUser?.displayName || currentUser?.email
            ? { author: currentUser.displayName || currentUser.email }
            : {}),
          ...(uploadedPhotos.length > 0
            ? {
                images: uploadedPhotos,
                coverImage: uploadedPhotos[0],
              }
            : {}),
        };

        const created = await leadsService.addLead(finalManualPayload);
        await linkSelectedContactsToRecord(
          contactDocIdsToLink,
          created?.propertyId || created?.id
        );

        toast.success(
          targetEntityKind === "lead"
            ? manualPropertyTx === "Închiriere"
              ? "Lead-ul locator a fost salvat cu succes!"
              : "Lead-ul proprietar a fost salvat cu succes!"
            : targetEntityKind === "cerere"
              ? manualPropertyTx === "Închiriere"
                ? "Cererea locator a fost salvată cu succes!"
                : "Cererea proprietar a fost salvată cu succes!"
              : "Proprietatea a fost adăugată în Disponibile!"
        );

        if (
          targetEntityKind === "property" &&
          created?.id &&
          Array.isArray(effectiveFormState.selectedPublishingPortals) &&
          effectiveFormState.selectedPublishingPortals.length > 0
        ) {
          const authHeaders = await getApiAuthHeaders({ "Content-Type": "application/json" });
          const results = await Promise.allSettled(
            effectiveFormState.selectedPublishingPortals.map(async (providerId) => {
              const opts = effectiveFormState.publishingPortalOptions?.[providerId];
              const res = await fetch(
                `/api/portals/properties/${encodeURIComponent(created.id)}/publish`,
                {
                  method: "POST",
                  headers: authHeaders,
                  body: JSON.stringify({ providerId, ...(opts ? { options: opts } : {}) }),
                }
              );
              const json = await res.json().catch(() => null);
              return { providerId, ok: res.ok && json?.data?.accepted, message: json?.data?.publication?.lastError || json?.error?.message };
            })
          );
          const publishedCount = results.filter(
            (r) => r.status === "fulfilled" && r.value.ok
          ).length;
          const failedCount = results.length - publishedCount;
          if (publishedCount > 0) {
            toast.success(
              `Publicare trimisă către ${publishedCount} ${publishedCount === 1 ? "platformă" : "platforme"}.`
            );
          }
          if (failedCount > 0) {
            toast.error(
              `${failedCount} ${failedCount === 1 ? "platformă necesită" : "platforme necesită"} verificări suplimentare în secțiunea Publicare a proprietății.`
            );
          }
        }
      } else {
        const activeRole: "Chirias" | "Cumparator" =
          effectiveLeadRole === "Cumparator" ? "Cumparator" : "Chirias";
        const payload = buildLeadPayloadFromCriteria({
          state: effectiveFormState,
          role: activeRole,
          mode: "lead",
          status: "Nou",
        });

        const creatorMeta = {
          ...(selectedSource ? { source: selectedSource } : {}),
          ...(currentUser?.uid ? { createdByUid: currentUser.uid } : {}),
          ...(currentUser?.displayName || currentUser?.email
            ? { author: currentUser.displayName || currentUser.email }
            : {}),
        };
        const finalPayload =
          entityKind === "cerere"
            ? {
                ...payload,
                ...creatorMeta,
                entityKind: "cerere" as const,
                origin: "agency_manual" as const,
                isDetached: true,
                transactionType:
                  activeRole === "Cumparator"
                    ? ("Vânzare" as const)
                    : ("Închiriere" as const),
              }
            : {
                ...payload,
                ...creatorMeta,
                entityKind: "lead" as const,
                origin: "agency_manual" as const,
                isDetached: true,
              };

        const createdLead = await leadsService.addLead(finalPayload);
        await linkSelectedContactsToRecord(
          contactDocIdsToLink,
          createdLead?.propertyId || createdLead?.id
        );

        toast.success(
          entityKind === "cerere"
            ? "Cererea a fost salvată cu succes!"
            : "Înregistrarea a fost salvată cu succes!"
        );
      }

      setFormState({
        ...createInitialPropertyCriteriaState(),
        selectedAgent: defaultAgent,
      });
      onClose();
    } catch (err: any) {
      console.error("Eroare la salvare:", err);
      toast.error("Eroare la salvare. Încercați din nou.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[300]">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/30 backdrop-blur-xs"
          />

          {/* Right Drawer (matching ProfileDrawer look & feel on mobile) */}
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
            className="fixed inset-y-0 right-0 w-[calc(100vw-3.5rem)] md:w-[30%] md:min-w-[320px] md:max-w-[30%] bg-white shadow-2xl z-[301] flex flex-col border-l border-gray-200 font-sans"
          >
            {/* Header */}
            <div className="h-[64px] sm:h-14 px-4 sm:px-5 border-b border-gray-200 flex items-center justify-between gap-2 shrink-0 bg-white select-none">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 sm:w-7 sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/15 flex items-center justify-center text-brand-navy shrink-0">
                  <Building2 size={14} />
                </span>
                <h3 className="text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                  {resolvedActionLabel}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer shrink-0 focus:outline-none"
                title="Închide meniul"
                aria-label="Închide meniul"
              >
                <X size={15} />
              </button>
            </div>

            {/* Horizontal Tabs right under the header — Proprietari | Chiriași/Cumpărători (Lead-uri & Cereri) */}
            {showTypeTabs && (
              <div className="h-[48px] sm:h-10 border-b border-gray-200 bg-white flex items-stretch shrink-0 overflow-x-auto no-scrollbar">
                <div className="flex items-stretch h-full divide-x divide-gray-100 border-r border-gray-100 font-sans">
                  {propertyOnly
                    ? (
                        [
                          { id: "Închiriere", label: "Închiriere" },
                          { id: "Vânzare", label: "Vânzare" },
                        ] as const
                      ).map((tab) => {
                        const isActive = manualPropertyTx === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            disabled={loading}
                            onClick={() => setManualPropertyTx(tab.id)}
                            className={`h-full px-4 rounded-none bg-transparent flex items-center justify-center whitespace-nowrap transition-colors cursor-pointer select-none font-sans text-[15px] sm:text-[13px] border-b-4 disabled:opacity-60 ${
                              isActive
                                ? "text-gray-900 font-semibold border-b-brand-gold"
                                : "text-gray-600 font-medium hover:text-gray-900 border-b-transparent"
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })
                    : (
                        defaultPropertyTx === "Închiriere"
                          ? ([
                              { id: "Proprietar", label: "Locatori" },
                              { id: "Chirias", label: "Chiriași" },
                            ] as const)
                          : ([
                              { id: "Proprietar", label: "Proprietari" },
                              { id: "Cumparator", label: "Cumpărători" },
                            ] as const)
                      ).map((tab) => {
                        const isActive = effectiveLeadRole === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            disabled={loading}
                            onClick={() => setLeadRole(tab.id)}
                            className={`h-full px-4 rounded-none bg-transparent flex items-center justify-center whitespace-nowrap transition-colors cursor-pointer select-none font-sans text-[15px] sm:text-[13px] border-b-4 disabled:opacity-60 ${
                              isActive
                                ? "text-gray-900 font-semibold border-b-brand-gold"
                                : "text-gray-600 font-medium hover:text-gray-900 border-b-transparent"
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                </div>
              </div>
            )}

            {/* Form wrapping scrollable body + pinned footer */}
            <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4 text-[13px] sm:text-xs custom-scrollbar">
                <fieldset disabled={loading} className="border-0 p-0 m-0 min-w-0 space-y-4">
                  {effectiveLeadRole === "Proprietar" ? (
                    <>
                      {/* Mode switcher: URL crawl vs Manual entry */}
                      <div className="grid grid-cols-2 gap-1 bg-gray-100 p-1 rounded-lg">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => setPropertyInputMode("url")}
                          className={`h-[40px] sm:h-7 px-2 text-[13px] sm:text-[11px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                            propertyInputMode === "url"
                              ? "bg-white text-brand-navy shadow-xs"
                              : "text-gray-600 hover:text-brand-navy"
                          }`}
                        >
                          <Globe size={12} />
                          <span>Import din URL</span>
                        </button>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => setPropertyInputMode("manual")}
                          className={`h-[40px] sm:h-7 px-2 text-[13px] sm:text-[11px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                            propertyInputMode === "manual"
                              ? "bg-white text-brand-navy shadow-xs"
                              : "text-gray-600 hover:text-brand-navy"
                          }`}
                        >
                          <FileEdit size={12} />
                          <span>Introducere manuală</span>
                        </button>
                      </div>

                      {/* Manual property transaction type is bound to the active Închirieri / Vânzări section */}

                      {propertyInputMode === "url" ? (
                        <>
                          <div>
                            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                              Link Anunț Imobiliar{" "}
                              <span className="font-normal text-gray-400">
                                (sau lipește sursa paginii mai jos)
                              </span>
                            </label>
                            <div className="relative">
                              <Globe
                                size={14}
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                              />
                              <input
                                ref={inputRef}
                                type="url"
                                required={!pastedHtml.trim()}
                                placeholder="https://www.storia.ro/... sau olx.ro, imobiliare.ro"
                                value={url}
                                onChange={(e) => {
                                  setUrl(e.target.value);
                                  if (wasBlocked) setWasBlocked(false);
                                  if (policyRefusal) setPolicyRefusal(null);
                                }}
                                className="w-full h-[44px] sm:h-8 pl-8 pr-3 text-[13px] sm:text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold"
                              />
                            </div>
                            <p className="text-[13px] sm:text-[11px] text-gray-400 font-normal mt-2 leading-relaxed">
                              Se verifică mai întâi baza agenției, apoi pool-ul global (conform filtrelor agenției), și doar la final se extrage live.
                            </p>
                          </div>

                          {policyRefusal && (
                            <div className="rounded-lg border border-red-200 bg-red-50/90 p-3.5 space-y-2">
                              <div className="flex items-start gap-2">
                                <AlertTriangle size={14} className="text-red-600 shrink-0 mt-0.5" />
                                <div className="min-w-0 flex-1 space-y-1">
                                  <p className="text-[13px] sm:text-[11px] font-semibold text-red-900">
                                    Import refuzat conform politicii agenției
                                  </p>
                                  <p className="text-[13px] sm:text-[11px] text-red-800 leading-relaxed">
                                    {policyRefusal.message}
                                  </p>
                                  {(policyRefusal.title || policyRefusal.zone || policyRefusal.price) && (
                                    <p className="text-[12px] sm:text-[10px] text-red-700 font-medium">
                                      Anunț găsit în pool-ul global:{" "}
                                      {[policyRefusal.title, policyRefusal.zone, policyRefusal.price]
                                        .filter(Boolean)
                                        .join(" • ")}
                                    </p>
                                  )}
                                  {policyRefusal.reasons.length > 0 && (
                                    <ul className="list-disc pl-4 space-y-0.5 text-[13px] sm:text-[11px] text-red-800 pt-1">
                                      {policyRefusal.reasons.map((reason, idx) => (
                                        <li key={idx}>{reason}</li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}

                          {/* 1-Click Browser Bookmarklet + Paste HTML fallback */}
                          <div
                            className={`rounded-lg border p-3.5 space-y-2.5 transition-colors ${
                              wasBlocked
                                ? "bg-amber-50/80 border-amber-300"
                                : "bg-gray-50/90 border-gray-200"
                            }`}
                          >
                            <div className="flex items-start gap-2">
                              {wasBlocked ? (
                                <AlertTriangle
                                  size={14}
                                  className="text-amber-600 shrink-0 mt-0.5"
                                />
                              ) : (
                                <Bookmark
                                  size={14}
                                  className="text-brand-navy shrink-0 mt-0.5"
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="text-[13px] sm:text-[11px] font-semibold text-brand-navy">
                                  {wasBlocked
                                    ? "Site-ul a blocat serverul (HTTP 403) — Importă direct din browser"
                                    : "Import rapid 1-Click din browser (Anti-blocare OLX)"}
                                </p>
                                <p className="text-[13px] sm:text-[11px] text-gray-600 leading-relaxed mt-0.5">
                                  Trage butonul de mai jos în bara de marcaje Chrome (o singură dată). Apoi apasă-l direct când ești pe orice anunț OLX, Storia sau Imobiliare.ro:
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <a
                                ref={bookmarkletRef}
                                draggable
                                onClick={(e) => {
                                  e.preventDefault();
                                  toast(
                                    "Trage acest buton în bara de marcaje (Bookmarks Bar) din Chrome, apoi apasă-l pe un anunț OLX/Storia.",
                                    { icon: "📌" }
                                  );
                                }}
                                className="inline-flex items-center gap-1.5 h-[40px] sm:h-7 px-3 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-semibold cursor-grab active:cursor-grabbing shadow-2xs select-none"
                                title="Trage în bara de marcaje Chrome"
                              >
                                <Bookmark size={12} className="text-brand-gold" />
                                <span>Importă în CRM</span>
                              </a>
                              <span className="text-[12px] sm:text-[10px] text-gray-500">
                                ← Trage în bara de marcaje (Ctrl+Shift+B)
                              </span>
                            </div>

                            <div className="pt-1 border-t border-gray-200/80">
                              <button
                                type="button"
                                onClick={() => setShowHtmlFallback((v) => !v)}
                                className="w-full flex items-center justify-between text-[13px] sm:text-[11px] font-medium text-gray-600 hover:text-brand-navy py-1 cursor-pointer"
                              >
                                <span className="flex items-center gap-1.5">
                                  <Code2 size={12} />
                                  <span>
                                    Sau lipește sursa paginii (Ctrl+U → Ctrl+A → Ctrl+C)
                                  </span>
                                </span>
                                {showHtmlFallback ? (
                                  <ChevronUp size={13} />
                                ) : (
                                  <ChevronDown size={13} />
                                )}
                              </button>

                              {showHtmlFallback && (
                                <div className="mt-1.5 space-y-1">
                                  <textarea
                                    rows={3}
                                    value={pastedHtml}
                                    onChange={(e) => setPastedHtml(e.target.value)}
                                    placeholder="Deschide anunțul OLX în browser, apasă Ctrl+U, apoi Ctrl+A, Ctrl+C și lipește aici..."
                                    className="w-full px-2.5 py-2 text-[13px] sm:text-[11px] font-mono bg-white border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold resize-none"
                                  />
                                  {pastedHtml.trim().length > 0 && (
                                    <p className="text-[12px] sm:text-[10px] text-emerald-700 font-medium">
                                      Sursă HTML pregătită ({Math.round(pastedHtml.length / 1024)} KB) — apasă „{resolvedActionLabel}”.
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          {loading && status && (
                            <div className="flex items-center gap-2 px-3 py-2 bg-brand-gold/10 border border-brand-gold/20 rounded-lg text-[13px] sm:text-xs text-brand-navy">
                              <Loader2
                                size={14}
                                className="animate-spin text-brand-gold shrink-0"
                              />
                              <span className="font-normal">{status}</span>
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          {!propertyOnly && (
                            <div>
                              <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                                Sursă solicitare
                              </label>
                              <select
                                value={selectedSource}
                                onChange={(e) => setSelectedSource(e.target.value)}
                                disabled={loading}
                                className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                              >
                                <option value="">Selectează sursa...</option>
                                {sourcePortals.length > 0 && (
                                  <optgroup label="Platforme imobiliare">
                                    {sourcePortals.map((p) => (
                                      <option key={p.providerId} value={p.label}>
                                        {p.label}
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                                {sourceSocialMedia.length > 0 && (
                                  <optgroup label="Social media">
                                    {sourceSocialMedia.map((sm) => (
                                      <option key={sm.id} value={sm.label}>
                                        {sm.label}
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                                <optgroup label="Alte surse">
                                  {otherSources.map((o) => (
                                    <option key={o.key} value={o.label}>
                                      {o.label}
                                    </option>
                                  ))}
                                </optgroup>
                              </select>
                            </div>
                          )}
                          <PropertyCriteriaAccordionForm
                            role={manualAccordionRole}
                            mode="property"
                            formVariant={propertyOnly ? "propertyInternal" : "ownerLead"}
                            isInchirieriLeadLayout={
                              !propertyOnly &&
                              entityKind === "lead" &&
                              defaultPropertyTx === "Închiriere"
                            }
                            isInchirieriCerereLayout={
                              !propertyOnly &&
                              entityKind === "cerere" &&
                              defaultPropertyTx === "Închiriere"
                            }
                            hideComision={!propertyOnly && entityKind === "cerere"}
                            state={formState}
                            onChange={setFormState}
                            contacts={contacts}
                            staffMembers={staffMembers}
                            properties={properties}
                            disabled={loading}
                            firstInputRef={inputRef}
                            hideInteresati
                            hidePropuse
                            hidePersonAdvanced
                          />
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <div>
                        <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                          Sursă solicitare
                        </label>
                        <select
                          value={selectedSource}
                          onChange={(e) => setSelectedSource(e.target.value)}
                          disabled={loading}
                          className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                        >
                          <option value="">Selectează sursa...</option>
                          {sourcePortals.length > 0 && (
                            <optgroup label="Platforme imobiliare">
                              {sourcePortals.map((p) => (
                                <option key={p.providerId} value={p.label}>
                                  {p.label}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {sourceSocialMedia.length > 0 && (
                            <optgroup label="Social media">
                              {sourceSocialMedia.map((sm) => (
                                <option key={sm.id} value={sm.label}>
                                  {sm.label}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          <optgroup label="Alte surse">
                            {otherSources.map((o) => (
                              <option key={o.key} value={o.label}>
                                {o.label}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      </div>
                      <PropertyCriteriaAccordionForm
                        role={effectiveLeadRole === "Cumparator" ? "Cumparator" : "Chirias"}
                        mode="lead"
                        formVariant="client"
                        isInchirieriLeadLayout={
                          !propertyOnly &&
                          entityKind === "lead" &&
                          defaultPropertyTx === "Închiriere"
                        }
                        isInchirieriCerereLayout={
                          !propertyOnly &&
                          entityKind === "cerere" &&
                          defaultPropertyTx === "Închiriere"
                        }
                        hideComision={entityKind === "cerere"}
                        state={formState}
                        onChange={setFormState}
                        contacts={contacts}
                        staffMembers={staffMembers}
                        properties={properties.filter(
                          (p) =>
                            isPropertyRecord(p) &&
                            getRecordTransactionSection(p) ===
                              (effectiveLeadRole === "Cumparator" ? "Vanzare" : "Inchiriere")
                        )}
                        disabled={loading}
                        firstInputRef={inputRef}
                        hidePropuse
                        showAdditionalSections
                      />
                    </>
                  )}
                </fieldset>
              </div>

              {/* Footer pinned at base */}
              <div className="p-4 border-t border-gray-200 bg-gray-50/80 shrink-0 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  className="h-[44px] sm:h-8 px-3 text-[14px] sm:text-[12px] font-normal text-gray-600 hover:text-brand-navy bg-white border border-gray-200 hover:bg-gray-100 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Anulează
                </button>
                <button
                  type="submit"
                  disabled={
                    loading ||
                    (effectiveLeadRole === "Proprietar" &&
                      propertyInputMode === "url" &&
                      !url.trim() &&
                      !pastedHtml.trim())
                  }
                  className="h-[44px] sm:h-8 px-4 text-[14px] sm:text-[12px] font-semibold bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md transition-colors flex items-center gap-2 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {loading ? (
                    <>
                      <Loader2 size={13} className="animate-spin text-brand-gold" />
                      <span>Se procesează...</span>
                    </>
                  ) : (
                    <>
                      <Plus size={14} className="text-brand-gold" />
                      <span>{resolvedActionLabel}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
