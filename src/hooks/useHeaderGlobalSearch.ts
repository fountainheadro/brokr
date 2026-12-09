import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  leadsService,
  type Lead,
  isCerereRecord,
  isPropertyRecord,
} from "../services/leadsService";
import type { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import type { DocumentItem } from "../services/documentService";
import type { Activity } from "../services/activityService";
import type { Tour } from "../services/tourService";
import {
  getContractSigningProgress,
  type ContractTemplate,
  type GeneratedContract,
} from "../types/contracts";
import { crmApiClient } from "../core/crm/svc_crm-client";
import { resolveContactDisplayCode, resolveStaffDisplayCode } from "../utils/entityIdFormat";
import { filterHeaderSearchResults } from "../utils/headerSearchFilter";
import { normalizeSearchText } from "../utils/crmSearchMatcher";
import {
  getRecentSearches,
  saveRecentSearch,
  saveRecentFreeTextSearch,
  removeRecentSearch,
  clearRecentSearches,
  type RecentSearchEntry,
} from "../utils/recentSearchUtils";

export interface UseHeaderGlobalSearchParams {
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  onSelectLead?: (lead: Lead) => void;
  onSelectContact?: (contact: Contact) => void;
  onSelectPersonal?: (member: StaffMember) => void;
  onSelectDocument?: (doc: DocumentItem) => void;
  onSelectGeneratedContract?: (contract: GeneratedContract) => void;
  onSelectContractTemplate?: (template: ContractTemplate) => void;
  onSelectTour?: (tour: Tour) => void;
  onSelectActivity?: (activity: Activity) => void;
}

export function useHeaderGlobalSearch({
  searchQuery = "",
  onSearchChange,
  onSelectLead,
  onSelectContact,
  onSelectPersonal,
  onSelectDocument,
  onSelectGeneratedContract,
  onSelectContractTemplate,
  onSelectTour,
  onSelectActivity,
}: UseHeaderGlobalSearchParams) {
  const navigate = useNavigate();
  const location = useLocation();

  const [localQuery, setLocalQuery] = useState(searchQuery);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [recentSearches, setRecentSearches] = useState<RecentSearchEntry[]>(() =>
    getRecentSearches("global")
  );
  const searchContainerRef = useRef<HTMLDivElement>(null);

  const [allLeads, setAllLeads] = useState<Lead[]>([]);
  const [isSearchingLeads, setIsSearchingLeads] = useState(false);
  const searchReqSeqRef = useRef(0);
  const [allContacts, setAllContacts] = useState<Contact[]>([]);
  const [allPersonal, setAllPersonal] = useState<StaffMember[]>([]);
  const [allGeneratedContracts, setAllGeneratedContracts] = useState<GeneratedContract[]>([]);
  const [allContractTemplates, setAllContractTemplates] = useState<ContractTemplate[]>([]);
  const [allDocuments, setAllDocuments] = useState<DocumentItem[]>([]);
  const [allActivities, setAllActivities] = useState<Activity[]>([]);

  // Zero onSnapshot listeners: strictly bounded, debounced (400ms), 30s-cached on-demand search
  const executeGlobalSearchNow = useCallback(async (rawQuery: string) => {
    const trimmed = rawQuery.trim();
    const seq = ++searchReqSeqRef.current;
    if (trimmed.length < 2) {
      setAllLeads([]);
      setAllContacts([]);
      setAllPersonal([]);
      setAllGeneratedContracts([]);
      setAllContractTemplates([]);
      setAllDocuments([]);
      setAllActivities([]);
      setIsSearchingLeads(false);
      return;
    }
    setIsSearchingLeads(true);
    try {
      const [
        leadsRes,
        contactsRes,
        staffRes,
        generatedContractsRes,
        contractTemplatesRes,
        docsRes,
        activitiesRes,
      ] = await Promise.allSettled([
        leadsService.searchLeads(trimmed, { limit: 20 }),
        crmApiClient.searchCollection<Contact>("contacts", trimmed, { limit: 15 }),
        crmApiClient.searchCollection<StaffMember>("staff", trimmed, { limit: 15 }),
        crmApiClient.searchCollection<GeneratedContract>("generated_contracts", trimmed, {
          limit: 15,
        }),
        crmApiClient.searchCollection<ContractTemplate>("contract_templates", trimmed, {
          limit: 15,
        }),
        crmApiClient.searchCollection<DocumentItem>("documents", trimmed, { limit: 15 }),
        crmApiClient.searchCollection<Activity>("activities", trimmed, { limit: 15 }),
      ]);
      if (searchReqSeqRef.current === seq) {
        setAllLeads(leadsRes.status === "fulfilled" ? leadsRes.value : []);
        setAllContacts(contactsRes.status === "fulfilled" ? contactsRes.value : []);
        setAllPersonal(staffRes.status === "fulfilled" ? staffRes.value : []);
        setAllGeneratedContracts(
          generatedContractsRes.status === "fulfilled" ? generatedContractsRes.value : []
        );
        setAllContractTemplates(
          contractTemplatesRes.status === "fulfilled" ? contractTemplatesRes.value : []
        );
        setAllDocuments(docsRes.status === "fulfilled" ? docsRes.value : []);
        setAllActivities(activitiesRes.status === "fulfilled" ? activitiesRes.value : []);
      }
    } catch (err) {
      console.warn("[Header] On-demand global search failed:", err);
      if (searchReqSeqRef.current === seq) {
        setAllLeads([]);
        setAllContacts([]);
        setAllPersonal([]);
        setAllGeneratedContracts([]);
        setAllContractTemplates([]);
        setAllDocuments([]);
        setAllActivities([]);
      }
    } finally {
      if (searchReqSeqRef.current === seq) {
        setIsSearchingLeads(false);
      }
    }
  }, []);

  useEffect(() => {
    const trimmed = localQuery.trim();
    if (trimmed.length < 2) {
      searchReqSeqRef.current += 1;
      setAllLeads([]);
      setAllContacts([]);
      setAllPersonal([]);
      setAllGeneratedContracts([]);
      setAllContractTemplates([]);
      setAllDocuments([]);
      setAllActivities([]);
      setIsSearchingLeads(false);
      return;
    }

    setIsSearchingLeads(true);
    const timer = setTimeout(() => {
      void executeGlobalSearchNow(trimmed);
    }, 400);

    return () => clearTimeout(timer);
  }, [localQuery, executeGlobalSearchNow]);

  useEffect(() => {
    setLocalQuery(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleQueryChange = useCallback(
    (val: string) => {
      setLocalQuery(val);
      onSearchChange?.(val);
      setIsSearchOpen(val.trim().length > 0 || recentSearches.length > 0);
    },
    [onSearchChange, recentSearches.length]
  );

  const handleFocusSearch = useCallback(() => {
    const latest = getRecentSearches("global");
    setRecentSearches(latest);
    if (localQuery.trim().length > 0 || latest.length > 0) {
      setIsSearchOpen(true);
    }
  }, [localQuery]);

  const commitGlobalFreeText = useCallback((rawText: string) => {
    const trimmed = rawText.trim();
    if (trimmed.length >= 2) {
      setRecentSearches(saveRecentFreeTextSearch("global", trimmed));
    }
  }, []);

  const handleClearRecentSearches = useCallback(() => {
    setRecentSearches(clearRecentSearches("global"));
  }, []);

  const handleRemoveRecentSearch = useCallback((entryId: string) => {
    setRecentSearches(removeRecentSearch("global", entryId));
  }, []);

  const searchResults = useMemo(
    () =>
      filterHeaderSearchResults({
        query: localQuery,
        allLeads,
        allContacts,
        allPersonal,
        allGeneratedContracts,
        allContractTemplates,
        allDocuments,
        allActivities,
      }),
    [
      allLeads,
      allContacts,
      allPersonal,
      allGeneratedContracts,
      allContractTemplates,
      allDocuments,
      allActivities,
      localQuery,
    ]
  );

  const matchingRecentSearches = useMemo(() => {
    const q = normalizeSearchText(localQuery).replace(/^#+/, "");
    if (!q) return recentSearches;
    return recentSearches.filter((entry) => {
      const hay = normalizeSearchText(
        `${entry.label} ${entry.subtitle || ""} ${(entry.badge || "").replace(/^#+/, "")}`
      );
      return hay.includes(q);
    });
  }, [recentSearches, localQuery]);

  const handleSelectProperty = useCallback(
    (lead: Lead, kindOverride?: "property" | "lead" | "cerere") => {
      const inferredKind: "property" | "lead" | "cerere" =
        kindOverride ||
        (isCerereRecord(lead) ? "cerere" : isPropertyRecord(lead) ? "property" : "lead");
      const defaultTitle =
        inferredKind === "cerere"
          ? "Cerere fără titlu"
          : inferredKind === "lead"
            ? "Lead fără titlu"
            : "Proprietate fără titlu";
      const label = lead.title?.trim() || defaultTitle;
      const subtitle = [lead.zone || "Zonă nespecificată", lead.price || ""]
        .filter(Boolean)
        .join(" • ");

      setRecentSearches(
        saveRecentSearch("global", {
          id: `${inferredKind}:${lead.id || lead.propertyId || label}`,
          kind: inferredKind,
          label,
          subtitle,
          entityId: lead.id,
          badge: lead.propertyId ? lead.propertyId.replace(/^#+/, "") : undefined,
          queryText: label,
        })
      );
      setIsSearchOpen(false);
      if (!onSelectLead && location.pathname !== "/") navigate("/");
      onSelectLead?.(lead);
    },
    [location.pathname, navigate, onSelectLead]
  );

  const handleSelectContact = useCallback(
    (contact: Contact) => {
      const fullName = `${contact.firstName || ""} ${contact.lastName || ""}`.trim() || "Contact";
      const resolvedContactCode = resolveContactDisplayCode(contact.contactId);
      setRecentSearches(
        saveRecentSearch("global", {
          id: `contact:${contact.id || resolvedContactCode || fullName}`,
          kind: "contact",
          label: fullName,
          subtitle: [contact.type, contact.phone].filter(Boolean).join(" • "),
          entityId: contact.id,
          badge: resolvedContactCode ? resolvedContactCode.replace(/^#+/, "") : undefined,
          queryText: fullName,
        })
      );
      setIsSearchOpen(false);
      if (!onSelectContact && location.pathname !== "/") navigate("/");
      onSelectContact?.(contact);
    },
    [location.pathname, navigate, onSelectContact]
  );

  const handleSelectPersonal = useCallback(
    (member: StaffMember) => {
      const label = member.name?.trim() || "Membru echipă";
      const resolvedStaffCode = resolveStaffDisplayCode(member.staffId, member.personalId);
      setRecentSearches(
        saveRecentSearch("global", {
          id: `personal:${member.id || resolvedStaffCode || label}`,
          kind: "personal",
          label,
          subtitle: [member.role, member.phone].filter(Boolean).join(" • "),
          entityId: member.id,
          badge: resolvedStaffCode ? resolvedStaffCode.replace(/^#+/, "") : undefined,
          queryText: label,
        })
      );
      setIsSearchOpen(false);
      if (location.pathname !== "/") navigate("/");
      onSelectPersonal?.(member);
    },
    [location.pathname, navigate, onSelectPersonal]
  );

  const handleSelectGeneratedContract = useCallback(
    (contract: GeneratedContract) => {
      const label = contract.templateName?.trim() || contract.documentType || "Document generat";
      const progress = getContractSigningProgress(contract);
      const signerNames = (contract.signers || [])
        .map((s) => s.fullName || `${s.firstName || ""} ${s.lastName || ""}`.trim())
        .filter(Boolean)
        .join(", ");
      setRecentSearches(
        saveRecentSearch("global", {
          id: `generated_contract:${contract.id || contract.contractCode || label}`,
          kind: "generated_contract",
          label,
          subtitle: [contract.documentType, signerNames || progress.displayLabel]
            .filter(Boolean)
            .join(" • "),
          entityId: contract.id,
          badge: contract.contractCode ? contract.contractCode.replace(/^#+/, "") : undefined,
          queryText: contract.contractCode || label,
        })
      );
      setIsSearchOpen(false);
      if (location.pathname !== "/") {
        navigate("/", {
          state: { sidebarNav: { subItem: "Contracte", contractSubTab: "Documente generate" } },
        });
      }
      onSelectGeneratedContract?.(contract);
    },
    [location.pathname, navigate, onSelectGeneratedContract]
  );

  const handleSelectContractTemplate = useCallback(
    (template: ContractTemplate) => {
      const label = template.name?.trim() || "Model document";
      setRecentSearches(
        saveRecentSearch("global", {
          id: `contract_template:${template.id || template.templateCode || label}`,
          kind: "contract_template",
          label,
          subtitle: [template.documentType, template.fileName].filter(Boolean).join(" • "),
          entityId: template.id,
          badge: template.templateCode ? template.templateCode.replace(/^#+/, "") : undefined,
          queryText: template.templateCode || label,
        })
      );
      setIsSearchOpen(false);
      if (location.pathname !== "/") {
        navigate("/", {
          state: { sidebarNav: { subItem: "Contracte", contractSubTab: "Modele" } },
        });
      }
      onSelectContractTemplate?.(template);
    },
    [location.pathname, navigate, onSelectContractTemplate]
  );

  const handleSelectDocument = useCallback(
    (doc: DocumentItem) => {
      const label = doc.title?.trim() || "Document";
      setRecentSearches(
        saveRecentSearch("global", {
          id: `document:${doc.id || doc.documentId || label}`,
          kind: "document",
          label,
          subtitle: [doc.type, doc.propertyId ? `Prop: #${doc.propertyId}` : ""]
            .filter(Boolean)
            .join(" • "),
          entityId: doc.id,
          badge: doc.documentId ? doc.documentId.replace(/^#+/, "") : undefined,
          queryText: doc.documentId || label,
        })
      );
      setIsSearchOpen(false);
      if (location.pathname !== "/") {
        navigate("/", {
          state: { sidebarNav: { subItem: "Contracte", contractSubTab: "Toate" } },
        });
      }
      onSelectDocument?.(doc);
    },
    [location.pathname, navigate, onSelectDocument]
  );

  const handleSelectActivity = useCallback(
    (activity: Activity) => {
      const displayId = activity.activityId || (activity as any).tourId;
      const label = activity.clientName?.trim() || activity.type || "Activitate";
      setRecentSearches(
        saveRecentSearch("global", {
          id: `activity:${activity.id || displayId || label}`,
          kind: "activity",
          label,
          subtitle: [`${activity.date || ""} ${activity.hour || ""}`.trim(), activity.type]
            .filter(Boolean)
            .join(" • "),
          entityId: activity.id,
          badge: displayId ? String(displayId).replace(/^#+/, "") : undefined,
          queryText: label,
        })
      );
      setIsSearchOpen(false);
      if (location.pathname !== "/") navigate("/");
      if (onSelectActivity) {
        onSelectActivity(activity);
      } else if (onSelectTour) {
        onSelectTour(activity as any);
      } else {
        navigate("/?calendar=true");
      }
    },
    [location.pathname, navigate, onSelectActivity, onSelectTour]
  );

  const handleSelectRecentGlobalEntry = useCallback(
    async (entry: RecentSearchEntry) => {
      if (entry.kind === "text") {
        const nextQuery = entry.queryText || entry.label;
        setLocalQuery(nextQuery);
        onSearchChange?.(nextQuery);
        setRecentSearches(saveRecentFreeTextSearch("global", nextQuery));
        setIsSearchOpen(true);
        void executeGlobalSearchNow(nextQuery);
        return;
      }

      if (entry.entityId) {
        if (entry.kind === "property" || entry.kind === "lead" || entry.kind === "cerere") {
          const found =
            allLeads.find((l) => l.id === entry.entityId) ||
            (await leadsService.getLead(entry.entityId));
          if (found) {
            handleSelectProperty(found, entry.kind);
            return;
          }
        } else if (entry.kind === "contact") {
          const found =
            allContacts.find((c) => c.id === entry.entityId) ||
            (await crmApiClient.getById<Contact>("contacts", entry.entityId));
          if (found) {
            handleSelectContact(found);
            return;
          }
        } else if (entry.kind === "personal") {
          const found =
            allPersonal.find((p) => p.id === entry.entityId) ||
            (await crmApiClient.getById<StaffMember>("staff", entry.entityId));
          if (found) {
            handleSelectPersonal(found);
            return;
          }
        } else if (entry.kind === "generated_contract") {
          const found =
            allGeneratedContracts.find((c) => c.id === entry.entityId) ||
            (await crmApiClient.getById<GeneratedContract>("generated_contracts", entry.entityId));
          if (found) {
            handleSelectGeneratedContract(found);
            return;
          }
        } else if (entry.kind === "contract_template") {
          const found =
            allContractTemplates.find((t) => t.id === entry.entityId) ||
            (await crmApiClient.getById<ContractTemplate>("contract_templates", entry.entityId));
          if (found) {
            handleSelectContractTemplate(found);
            return;
          }
        } else if (entry.kind === "document") {
          const found =
            allDocuments.find((d) => d.id === entry.entityId) ||
            (await crmApiClient.getById<DocumentItem>("documents", entry.entityId));
          if (found) {
            handleSelectDocument(found);
            return;
          }
        } else if (entry.kind === "activity") {
          const found =
            allActivities.find((a) => a.id === entry.entityId) ||
            (await crmApiClient.getById<Activity>("activities", entry.entityId));
          if (found) {
            handleSelectActivity(found);
            return;
          }
        }
      }

      const fallbackQuery = entry.queryText || entry.label;
      setLocalQuery(fallbackQuery);
      onSearchChange?.(fallbackQuery);
      setIsSearchOpen(true);
    },
    [
      allLeads,
      allContacts,
      allPersonal,
      allGeneratedContracts,
      allContractTemplates,
      allDocuments,
      allActivities,
      executeGlobalSearchNow,
      handleSelectProperty,
      handleSelectContact,
      handleSelectPersonal,
      handleSelectGeneratedContract,
      handleSelectContractTemplate,
      handleSelectDocument,
      handleSelectActivity,
      onSearchChange,
    ]
  );

  return {
    localQuery,
    isSearchOpen,
    setIsSearchOpen,
    recentSearches,
    matchingRecentSearches,
    isSearchingLeads,
    searchContainerRef,
    ...searchResults,
    executeGlobalSearchNow,
    handleQueryChange,
    handleFocusSearch,
    commitGlobalFreeText,
    handleClearRecentSearches,
    handleRemoveRecentSearch,
    handleSelectProperty,
    handleSelectContact,
    handleSelectPersonal,
    handleSelectGeneratedContract,
    handleSelectContractTemplate,
    handleSelectDocument,
    handleSelectActivity,
    handleSelectRecentGlobalEntry,
  };
}
