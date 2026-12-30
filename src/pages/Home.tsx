import React, { useState, useEffect, useRef, useCallback, useMemo, Suspense } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { Loader2, Radar, ShieldAlert } from "lucide-react";
import { toast } from "react-hot-toast";
import { lazyWithRetry } from "../utils/lazyWithRetry";
import { Header } from "../components/Header";
import { Sidebar, type CrmEntityNavItem } from "../components/Sidebar";
import { leadsService, type Lead, type TransactionSection } from "../services/leadsService";
import { whatsappService } from "../services/whatsappService";
import type { WhatsAppChatLaunchTarget } from "../core/whatsapp/typ_whatsapp";
import {
  contactsService,
  isOwnerContactType,
  type Contact,
  type ContactType,
} from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import type { Viewing } from "../services/viewingsService";
import {
  isContractTemplateVisibleToRole,
  type ContractTemplate,
  type GeneratedContract,
} from "../types/contracts";
import { useAuth } from "../core/auth/ctx_auth";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { EntityNavigationProvider } from "../core/crm/ctx_entity-navigation";
import { setActiveWorkspaceSubdomain } from "../core/tenancy/svc_workspace-subdomain";
import {
  canAccessCrmSection,
  canDeleteCrmRecordsRole,
  canManageAgencyMembersRole,
} from "../core/tenancy/svc_rbac";
import { pageSlideTransition } from "../utils/homeWorkspaceUtils";
import { useHomeNavigation, useHomeLeadRouteSync } from "../hooks/useHomeNavigation";
import { useHomeWorkspaceData } from "../hooks/useHomeWorkspaceData";
import { useHomeLeadMutations } from "../hooks/useHomeLeadMutations";
import { useSidebarUnseenIndicators } from "../hooks/useSidebarUnseenIndicators";
import { OrgWorkspaceEntityList } from "../ui/organisms/workspace/org_workspace-entity-list";
import { OrgWorkspaceMatchingSection } from "../ui/organisms/workspace/org_workspace-matching-section";
import { OrgWorkspaceDetailLayer } from "../ui/organisms/workspace/org_workspace-detail-layer";
import { OrgWorkspaceModals } from "../ui/organisms/workspace/org_workspace-modals";
import { MolModuleLockedState } from "../ui/molecules/common/mol_module-locked-state";
import {
  getRequiredModuleForCrmSection,
  hasCrmSectionModuleAccess,
} from "../core/subscription/cfg_modules";

const OrgWorkspaceDashboardSection = lazyWithRetry(() =>
  import("../ui/organisms/workspace/org_workspace-dashboard-section").then((m) => ({
    default: m.OrgWorkspaceDashboardSection,
  }))
);
const OrgWorkspaceContractsSection = lazyWithRetry(() =>
  import("../ui/organisms/workspace/org_workspace-contracts-section").then((m) => ({
    default: m.OrgWorkspaceContractsSection,
  }))
);
const ContactsView = lazyWithRetry(() =>
  import("../components/ContactsView").then((m) => ({ default: m.ContactsView }))
);
const StaffView = lazyWithRetry(() =>
  import("../components/StaffView").then((m) => ({ default: m.StaffView }))
);
const CalendarView = lazyWithRetry(() =>
  import("../components/CalendarView").then((m) => ({ default: m.CalendarView }))
);
const OrgWorkspaceAcademySection = lazyWithRetry(() =>
  import("../ui/organisms/workspace/org_workspace-academy-section").then((m) => ({
    default: m.OrgWorkspaceAcademySection,
  }))
);
const OrgWorkspaceWhatsAppChat = lazyWithRetry(() =>
  import("../ui/organisms/whatsapp/org_workspace-whatsapp-chat").then((m) => ({
    default: m.OrgWorkspaceWhatsAppChat,
  }))
);

export const Home: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isLoading: authLoading, loginWithGoogle, logout } = useAuth();
  const {
    tenant,
    membership,
    tenantContext,
    platformRootDomain,
    isAccessDenied,
    accessDeniedReason,
    isLoading: isTenantLoading,
    effectiveModules,
    agencyDisabledModules,
    hasModule,
  } = useTenantContext();

  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const [isDocumentModalOpen, setIsDocumentModalOpen] = useState(false);
  const [isActivityModalOpen, setIsActivityModalOpen] = useState(false);
  const [isTourModalOpen, setIsTourModalOpen] = useState(false);
  const [activityDefaultDate, setActivityDefaultDate] = useState("");
  const [activityDefaultHour, setActivityDefaultHour] = useState("");
  const [isViewingModalOpen, setIsViewingModalOpen] = useState(false);
  const [isQuickViewOpen, setIsQuickViewOpen] = useState(false);
  const [selectedQuickViewLead, setSelectedQuickViewLead] = useState<Lead | null>(null);
  const [selectedViewing] = useState<Viewing | null>(null);
  const [isViewingDetailsOpen, setIsViewingDetailsOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isExtractionRulesOpen, setIsExtractionRulesOpen] = useState(false);
  const [activeUseTemplate, setActiveUseTemplate] = useState<ContractTemplate | null>(null);
  const [activeDraftContract, setActiveDraftContract] = useState<GeneratedContract | null>(null);
  const [focusedCalendarTarget, setFocusedCalendarTarget] = useState<{
    activityId?: string;
    date?: string;
    hour?: string;
  } | null>(null);
  const [focusedAcademyTarget, setFocusedAcademyTarget] = useState<{
    guideId: string;
    chapterId?: string;
  } | null>(null);
  const [pendingWhatsAppTarget, setPendingWhatsAppTarget] =
    useState<WhatsAppChatLaunchTarget | null>(null);
  const [chatUnreadCount, setChatUnreadCount] = useState(0);

  const lastOptimisticUpdateRef = useRef<{ id: string; time: number } | null>(null);

  const nav = useHomeNavigation({
    user,
    tenantRole: tenantContext?.role,
    effectiveModules,
  });

  // Allow Administrativ bridge to open Comunicare > Chat directly
  useEffect(() => {
    const state = location.state as { openSidebarItem?: string } | null;
    if (state?.openSidebarItem === "Chat") {
      nav.handleSelectSidebarItem("Chat");
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, nav.handleSelectSidebarItem, navigate]);

  // Fetch initial WhatsApp unread count for Sidebar badge
  useEffect(() => {
    if (!user || !tenantContext?.tenantId) {
      setChatUnreadCount(0);
      return;
    }
    let active = true;
    void whatsappService
      .listConversations({ status: "open", limit: 100 })
      .then((res) => {
        if (active) setChatUnreadCount(res.totalUnread || 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, tenantContext?.tenantId]);

  const handleOpenWhatsAppChat = useCallback(
    (target: WhatsAppChatLaunchTarget) => {
      setPendingWhatsAppTarget(target);
      nav.handleSelectSidebarItem("Chat");
    },
    [nav.handleSelectSidebarItem]
  );

  const needsContactsSubscription = Boolean(
    user &&
      (nav.activeSidebarItem === "Contacte" ||
        nav.activeSidebarItem === "Clienți" ||
        nav.activeSidebarItem === "Chat" ||
        isModalOpen ||
        isContactModalOpen ||
        isActivityModalOpen ||
        isTourModalOpen ||
        Boolean(nav.selectedLead) ||
        Boolean(activeUseTemplate) ||
        Boolean(nav.selectedContact))
  );

  const hasDocumentsModule = hasModule("mod_documents");
  const canSeeDocuments = Boolean(
    user && hasDocumentsModule && canAccessCrmSection(tenantContext?.role, "Contracte")
  );
  const needsContractTemplatesSubscription = Boolean(
    canSeeDocuments || Boolean(user && hasDocumentsModule && activeUseTemplate)
  );
  const needsGeneratedContractsSubscription = canSeeDocuments;
  const needsMatchingCounts = Boolean(
    user &&
      tenantContext?.tenantId &&
      canAccessCrmSection(tenantContext?.role, "Matching") &&
      hasModule("mod_matching") &&
      (hasModule("mod_rentals") || hasModule("mod_sales"))
  );
  const needsCalendarCounts = Boolean(
    user &&
      tenantContext?.tenantId &&
      canAccessCrmSection(tenantContext?.role, "Calendar") &&
      hasModule("mod_calendar")
  );

  const data = useHomeWorkspaceData({
    user,
    tenant,
    membership,
    tenantContext,
    searchQuery,
    activeTransactionSection: nav.activeTransactionSection,
    activeSidebarItem: nav.activeSidebarItem,
    needsContactsSubscription,
    needsContractTemplatesSubscription,
    needsGeneratedContractsSubscription,
    needsMatchingCounts,
    needsCalendarCounts,
  });

  const visibleContractTemplates = useMemo(
    () =>
      data.contractTemplates.filter((tpl) =>
        isContractTemplateVisibleToRole(tpl, tenantContext?.role)
      ),
    [data.contractTemplates, tenantContext?.role]
  );

  const visibleContractTemplatesCount = useMemo(() => {
    const hiddenLoadedCount = data.contractTemplates.length - visibleContractTemplates.length;
    if (hiddenLoadedCount <= 0) return data.contractTemplatesTotalCount;
    return data.hasMoreTemplates
      ? Math.max(
          visibleContractTemplates.length,
          data.contractTemplatesTotalCount - hiddenLoadedCount
        )
      : visibleContractTemplates.length;
  }, [
    data.contractTemplates.length,
    visibleContractTemplates.length,
    data.hasMoreTemplates,
    data.contractTemplatesTotalCount,
  ]);

  const sidebarUnseenIndicators = useSidebarUnseenIndicators({
    uid: user?.uid,
    tenantId: tenant?.id || tenantContext?.tenantId,
    activeSidebarItem: nav.activeSidebarItem,
    activeMatchingSection: nav.activeMatchingSection,
    activeContractSubTab: nav.activeContractSubTab,
    matchingCounts: data.matchingCounts,
    contractTemplates: visibleContractTemplates,
    generatedContracts: data.generatedContracts,
  });

  useHomeLeadRouteSync({
    leads: data.leads,
    user,
    tenantRole: tenantContext?.role,
    effectiveModules,
    activeSubTabKey: nav.activeSubTabKey,
    selectedLead: nav.selectedLead,
    selectedLeadRef: nav.selectedLeadRef,
    setSelectedLead: nav.setSelectedLead,
    setIsEditingDetails: nav.setIsEditingDetails,
    setActiveSidebarItem: nav.setActiveSidebarItem,
    setActiveTransactionSection: nav.setActiveTransactionSection,
    setActiveMatchingSection: nav.setActiveMatchingSection,
    setActiveMatchingDetailsCerereId: nav.setActiveMatchingDetailsCerereId,
    setLastVisitedTimes: nav.setLastVisitedTimes,
    prevPathnameRef: nav.prevPathnameRef,
    closingDetailRouteRef: nav.closingDetailRouteRef,
    skipRouteClearRef: nav.skipRouteClearRef,
    pendingTargetPathRef: nav.pendingTargetPathRef,
    navigationStackRef: nav.navigationStackRef,
    restoreSnapshot: nav.restoreSnapshot,
    lastOptimisticUpdateRef,
    selectedQuickViewLead,
    isQuickViewOpen,
    setSelectedQuickViewLead,
  });

  const mutations = useHomeLeadMutations({
    leads: data.leads,
    selectedLead: nav.selectedLead,
    setLeads: data.setLeads,
    setLiveLeads: data.setLiveLeads,
    setSelectedLead: nav.setSelectedLead,
    lastOptimisticUpdateRef,
    tenant,
    platformRootDomain,
  });

  useEffect(() => {
    if (!user) {
      document.title = "";
    }
  }, [user]);

  const handleLogin = useCallback(async () => {
    try {
      await loginWithGoogle();
    } catch {
      // handled by auth provider
    }
  }, [loginWithGoogle]);

  const handleOpenAddModal = useCallback(() => setIsModalOpen(true), []);
  const handleOpenAddLeadModal = useCallback(() => {
    nav.setActiveSidebarItem("Lead-uri");
    setIsModalOpen(true);
  }, [nav.setActiveSidebarItem]);
  const handleOpenContactModal = useCallback(() => setIsContactModalOpen(true), []);
  const handleOpenPersonalTab = useCallback(
    () => nav.setActiveSidebarItem("Personal"),
    [nav.setActiveSidebarItem]
  );
  const handleOpenDocumentModal = useCallback(() => setIsDocumentModalOpen(true), []);
  const handleOpenActivityModal = useCallback(() => setIsActivityModalOpen(true), []);
  const handleOpenNotificationsModal = useCallback(() => setIsNotificationsOpen(true), []);
  const handleOpenExtractionRulesModal = useCallback(() => setIsExtractionRulesOpen(true), []);

  const handleHeaderSelectContact = useCallback(
    (contact: Contact) => {
      nav.handleContactClick(contact);
    },
    [nav.handleContactClick]
  );

  const handleHeaderSelectActivity = useCallback(
    () => nav.handleSelectSidebarItem("Calendar"),
    [nav.handleSelectSidebarItem]
  );

  const handleOpenMatchingNotification = useCallback(
    (scope: "rent" | "sale", cerereId?: string) => {
      const tx: TransactionSection = scope === "sale" ? "Vanzare" : "Inchiriere";
      nav.handleSelectMatching(tx);
      if (cerereId) {
        nav.setActiveMatchingDetailsCerereId(cerereId);
        navigate(`/matching/${scope}/${encodeURIComponent(cerereId)}`);
      }
    },
    [nav.handleSelectMatching, nav.setActiveMatchingDetailsCerereId, navigate]
  );

  const handleOpenCalendarNotification = useCallback(
    (target: { activityId?: string; date?: string; hour?: string }) => {
      nav.handleSelectSidebarItem("Calendar");
      setFocusedCalendarTarget(target);
    },
    [nav.handleSelectSidebarItem]
  );

  const handleOpenContractNotification = useCallback(
    (contractId?: string) => {
      nav.handleSelectContractSubTab("Documente generate");
      if (!contractId) return;
      const found = data.generatedContracts.find(
        (c) => c.id === contractId || c.contractCode === contractId
      );
      if (found) {
        nav.handleContractClick({
          id: found.id,
          contractCode: found.contractCode,
          templateName: found.templateName,
          documentType: found.documentType,
          status: found.status,
        });
      }
    },
    [nav.handleSelectContractSubTab, nav.handleContractClick, data.generatedContracts]
  );

  const handleOpenAcademyNotification = useCallback(
    (target: { guideId?: string; chapterId?: string }) => {
      nav.handleSelectSidebarItem("Academie");
      if (target.guideId) {
        setFocusedAcademyTarget({ guideId: target.guideId, chapterId: target.chapterId });
      }
    },
    [nav.handleSelectSidebarItem]
  );

  const handleRestoreDeletedProperty = useCallback(
    async (lead: Lead) => {
      if (!lead?.id) return;
      await mutations.updateStatus(lead.id, "Disponibile");
      nav.setActivePropertyStageTab("Disponibile");
      toast.success(
        lead.propertyId
          ? `Proprietatea #${lead.propertyId} a fost restaurată în Disponibile.`
          : "Proprietatea a fost restaurată în Disponibile."
      );
    },
    [mutations.updateStatus, nav.setActivePropertyStageTab]
  );

  const handleContactPropertySelect = useCallback(
    (propId: string) => {
      const lead = data.leads.find((l) => l.propertyId === propId || l.id === propId);
      if (lead) {
        nav.handleLeadClick(lead);
        return;
      }
      void leadsService
        .getLead(propId)
        .then(async (found) => {
          if (found) {
            nav.handleLeadClick(found);
            return;
          }
          const searched = await leadsService.searchLeads(propId, { limit: 5 });
          const matched = searched.find(
            (item) => item.propertyId === propId || item.id === propId
          );
          if (matched) {
            nav.handleLeadClick(matched);
          }
        })
        .catch(() => {});
    },
    [data.leads, nav.handleLeadClick]
  );

  const handleMatchingAgentSelect = useCallback(
    (agentName: string, fallbackRecordId?: string, explicitAgentId?: string) => {
      const normalizeLookup = (raw?: string) =>
        String(raw || "")
          .trim()
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");

      const linkedLead = fallbackRecordId
        ? data.leads.find((l) => l.id === fallbackRecordId || l.propertyId === fallbackRecordId)
        : undefined;
      const rawLead = (linkedLead || {}) as Record<string, any>;
      const cf = (rawLead.criteriiFormular || {}) as Record<string, any>;

      const candidateIds = [
        explicitAgentId,
        cf.agentId,
        rawLead.agentId,
        linkedLead?.agentUid,
      ]
        .map((v) => String(v || "").trim().toLowerCase())
        .filter(Boolean);
      const candidateCode = normalizeLookup(
        String(cf.agentCode || rawLead.agentCode || "").replace(/^#/, "")
      );
      const candidateEmail = normalizeLookup(cf.agentEmail || rawLead.agentEmail);
      const normalized = normalizeLookup(agentName || cf.agentName || linkedLead?.agent);

      const matched = data.personal.find((member) => {
        const memberId = String(member.id || "").trim().toLowerCase();
        const memberUserId = String(member.userId || "").trim().toLowerCase();
        const staffId = normalizeLookup(member.staffId);
        const personalId = normalizeLookup(member.personalId);
        const fullName = normalizeLookup(`${member.firstName || ""} ${member.lastName || ""}`);
        const reversed = normalizeLookup(`${member.lastName || ""} ${member.firstName || ""}`);
        const memberName = normalizeLookup(member.name);
        const email = normalizeLookup(member.email);

        if (
          candidateIds.length > 0 &&
          candidateIds.some((id) => (memberId && memberId === id) || (memberUserId && memberUserId === id))
        ) {
          return true;
        }
        if (candidateCode && (staffId === candidateCode || personalId === candidateCode)) {
          return true;
        }
        if (candidateEmail && email && email === candidateEmail) {
          return true;
        }
        if (normalized) {
          return (
            (fullName && (fullName === normalized || normalized.includes(fullName))) ||
            (reversed && reversed === normalized) ||
            (memberName && (memberName === normalized || normalized.includes(memberName))) ||
            (email && email === normalized) ||
            (staffId && staffId === normalized) ||
            (personalId && personalId === normalized)
          );
        }
        return false;
      });

      if (matched) {
        nav.handleStaffClick(matched);
        return;
      }

      const displayName = String(agentName || cf.agentName || linkedLead?.agent || "").trim();
      if (displayName) {
        const nameParts = displayName.split(/\s+/).filter(Boolean);
        const fallbackStaff: StaffMember = {
          id: "",
          name: displayName,
          firstName: nameParts[0] || displayName,
          lastName: nameParts.slice(1).join(" "),
          role: "Agent Imobiliar",
          status: "Activ",
          phone: "",
          email: String(cf.agentEmail || rawLead.agentEmail || "").trim(),
        };
        nav.handleStaffClick(fallbackStaff);
      }
    },
    [data.leads, data.personal, nav.handleStaffClick]
  );

  const handleMatchingContactSelect = useCallback(
    (payload: {
      contactId?: string;
      name?: string;
      phone?: string;
      recordId: string;
      recordCode?: string;
      role: "cerere" | "property";
    }) => {
      const normalizeText = (raw?: string) =>
        String(raw || "")
          .trim()
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");

      const normalizePhoneTail = (raw?: string) => {
        const digits = String(raw || "").replace(/\D/g, "");
        return digits.length >= 9 ? digits.slice(-9) : "";
      };

      const collectContactHintsFromLead = (lead?: Lead | null) => {
        const ids = new Set<string>();
        const codes = new Set<string>();
        const phones = new Set<string>();
        const names = new Set<string>();

        if (payload.contactId) ids.add(String(payload.contactId).trim());
        const pPhone = normalizePhoneTail(payload.phone);
        if (pPhone) phones.add(pPhone);
        const pName = normalizeText(payload.name);
        if (pName && pName !== "proprietar" && pName !== "client nespecificat") {
          names.add(pName);
        }

        if (lead) {
          const raw = lead as unknown as Record<string, any>;
          const cf = (raw.criteriiFormular || {}) as Record<string, any>;
          const pushId = (v: unknown) => {
            const s = String(v || "").trim();
            if (s) ids.add(s);
          };
          pushId(cf.contactId);
          pushId(raw.contactId);
          if (Array.isArray(cf.contactIds)) cf.contactIds.forEach(pushId);
          if (Array.isArray(raw.contactIds)) raw.contactIds.forEach(pushId);

          if (Array.isArray(cf.selectedContacts)) {
            for (const entry of cf.selectedContacts) {
              if (!entry || typeof entry !== "object") continue;
              pushId(entry.id);
              const code = normalizeText(String(entry.code || "").replace(/^#/, ""));
              if (code) codes.add(code);
              const entryPhone = normalizePhoneTail(entry.phone);
              if (entryPhone) phones.add(entryPhone);
              const entryName = normalizeText(entry.name);
              if (entryName && entryName !== "proprietar" && entryName !== "client nespecificat") {
                names.add(entryName);
              }
            }
          }

          const leadOwnerPhone = normalizePhoneTail(cf.clientPhone || lead.ownerPhone);
          if (leadOwnerPhone) phones.add(leadOwnerPhone);
          const leadOwnerName = normalizeText(cf.clientName || lead.ownerName);
          if (
            leadOwnerName &&
            leadOwnerName !== "proprietar" &&
            leadOwnerName !== "client nespecificat"
          ) {
            names.add(leadOwnerName);
          }
        }

        return { ids, codes, phones, names };
      };

      const findContactInList = (
        list: Contact[],
        hints: ReturnType<typeof collectContactHintsFromLead>
      ): Contact | null => {
        if (hints.ids.size > 0) {
          const byId = list.find(
            (c) =>
              (c.id && hints.ids.has(c.id)) ||
              (c.contactId && hints.ids.has(c.contactId))
          );
          if (byId) return byId;
        }

        if (hints.codes.size > 0) {
          const byCode = list.find((c) => {
            const cCode = normalizeText(String(c.contactId || "").replace(/^#/, ""));
            return Boolean(cCode && hints.codes.has(cCode));
          });
          if (byCode) return byCode;
        }

        const linkedToRecord = list.filter(
          (c) =>
            c.propertyId &&
            (c.propertyId === payload.recordId ||
              (payload.recordCode && c.propertyId === payload.recordCode))
        );
        if (linkedToRecord.length > 0) {
          const rolePreferred = linkedToRecord.find((c) =>
            payload.role === "property"
              ? isOwnerContactType(c.type)
              : !isOwnerContactType(c.type)
          );
          return rolePreferred || linkedToRecord[0];
        }

        if (hints.phones.size > 0) {
          const byPhone = list.find((c) => {
            const candidatePhones = [
              normalizePhoneTail(c.phone),
              normalizePhoneTail(c.advancedContact?.telefon),
              normalizePhoneTail(c.companyDetails?.telefonCompanie),
              normalizePhoneTail(c.legalRepresentative?.telefon),
            ];
            return candidatePhones.some((p) => p && hints.phones.has(p));
          });
          if (byPhone) return byPhone;
        }

        if (hints.names.size > 0) {
          const byName = list.find((c) => {
            const full = normalizeText(`${c.firstName || ""} ${c.lastName || ""}`);
            const rev = normalizeText(`${c.lastName || ""} ${c.firstName || ""}`);
            const company = normalizeText(c.companyDetails?.denumireSocietate || c.company);
            return (
              (full && hints.names.has(full)) ||
              (rev && hints.names.has(rev)) ||
              (company && hints.names.has(company))
            );
          });
          if (byName) return byName;
        }

        return null;
      };

      const buildFallbackContact = (lead?: Lead | null): Contact => {
        const rawName = String(
          payload.name ||
            (lead as any)?.criteriiFormular?.clientName ||
            lead?.ownerName ||
            ""
        ).trim();
        const cleanName =
          rawName &&
          normalizeText(rawName) !== "client nespecificat" &&
          normalizeText(rawName) !== "nespecificat"
            ? rawName
            : payload.role === "property"
              ? "Proprietar"
              : "Client";
        const parts = cleanName.split(/\s+/).filter(Boolean);
        const firstName = parts[0] || cleanName;
        const lastName = parts.slice(1).join(" ");
        const cleanPhone = String(
          payload.phone ||
            (lead as any)?.criteriiFormular?.clientPhone ||
            lead?.ownerPhone ||
            ""
        ).trim();
        const isSale = nav.activeMatchingSection === "Vanzare";
        const fallbackType: ContactType =
          payload.role === "property"
            ? isSale
              ? "Seller"
              : "Landlord"
            : isSale
              ? "Buyer"
              : "Renter";

        return {
          id: "",
          firstName,
          lastName,
          phone: cleanPhone,
          email: "",
          type: fallbackType,
          status: "Nou",
          propertyId: payload.recordCode || payload.recordId,
          createdAt: lead?.createdAt || "",
          updatedAt: lead?.updatedAt || "",
        };
      };

      const linkedLead = data.leads.find(
        (l) =>
          l.id === payload.recordId ||
          (payload.recordCode && l.propertyId === payload.recordCode)
      );
      const initialHints = collectContactHintsFromLead(linkedLead);
      const directMatch = findContactInList(data.contacts, initialHints);
      if (directMatch) {
        nav.handleContactClick(directMatch);
        return;
      }

      // Async lookup if the Contact is not in the currently paginated slice
      void (async () => {
        let resolvedLead: Lead | null | undefined = linkedLead;
        try {
          let activeHints = initialHints;
          if (payload.recordId) {
            const fullLead = await leadsService.getLead(payload.recordId);
            if (fullLead) {
              resolvedLead = fullLead;
              activeHints = collectContactHintsFromLead(fullLead);
              const matchInLoaded = findContactInList(data.contacts, activeHints);
              if (matchInLoaded) {
                nav.handleContactClick(matchInLoaded);
                return;
              }
            }
          }

          for (const candidateId of activeHints.ids) {
            const fetched = await contactsService.getContact(candidateId);
            if (fetched) {
              nav.handleContactClick(fetched);
              return;
            }
          }

          const page = await contactsService.fetchContactsPage({ pageSize: 200 });
          const matchedFromPage = findContactInList(page.items || [], activeHints);
          if (matchedFromPage) {
            nav.handleContactClick(matchedFromPage);
            return;
          }
        } catch {
          // Ignore transient lookup errors and fall back cleanly to Contact details
        }
        nav.handleContactClick(buildFallbackContact(resolvedLead));
      })();
    },
    [data.contacts, data.leads, nav.activeMatchingSection, nav.handleContactClick]
  );

  const handleDashboardViewAllEntity = useCallback(
    (entity: CrmEntityNavItem) => {
      const targetTx: TransactionSection = hasModule("mod_rentals")
        ? "Inchiriere"
        : "Vanzare";
      nav.handleSelectSection(targetTx, entity);
    },
    [hasModule, nav.handleSelectSection]
  );

  const handleCalendarAddActivity = useCallback((defaultDate?: string, defaultHour?: string) => {
    setActivityDefaultDate(defaultDate || "");
    setActivityDefaultHour(defaultHour || "");
    setIsActivityModalOpen(true);
  }, []);

  const handleUseTemplate = useCallback(
    (tpl: ContractTemplate, draft: GeneratedContract | null) => {
      setActiveDraftContract(draft);
      setActiveUseTemplate(tpl);
    },
    []
  );

  const handleQuickViewClick = useCallback((lead: Lead) => {
    setSelectedQuickViewLead(lead);
    setIsQuickViewOpen(true);
  }, []);

  const handleSelectExistingLeadFromModal = useCallback(
    (existingLead: Lead, _targetTx: TransactionSection, _targetSection: CrmEntityNavItem) => {
      data.setLiveLeads((prev) =>
        prev.some((l) => l.id && existingLead.id && l.id === existingLead.id)
          ? prev
          : [existingLead, ...prev]
      );
      nav.handleLeadClick(existingLead);
    },
    [data.setLiveLeads, nav.handleLeadClick]
  );

  const handleCloseActivityModal = useCallback(() => {
    setIsActivityModalOpen(false);
    setIsTourModalOpen(false);
    setActivityDefaultDate("");
    setActivityDefaultHour("");
  }, []);

  const handleCloseUseTemplate = useCallback(() => {
    setActiveUseTemplate(null);
    setActiveDraftContract(null);
  }, []);

  const handleOpenAddContactFromQuickView = useCallback(() => {
    setIsQuickViewOpen(false);
    setIsContactModalOpen(true);
  }, []);

  const handleLoadMoreContactsClick = useCallback(() => {
    void data.handleLoadMoreContacts();
  }, [data.handleLoadMoreContacts]);

  if (authLoading || isTenantLoading) {
    return (
      <div className="min-h-screen bg-[#f9fafb] flex items-center justify-center p-6 select-none">
        <Loader2 size={20} className="animate-spin text-brand-gold" />
      </div>
    );
  }

  if (isAccessDenied) {
    return (
      <div className="min-h-screen bg-[#f9fafb] flex flex-col items-center justify-center p-6 text-center select-none">
        <div className="w-full max-w-sm bg-white border border-gray-200 rounded-lg p-8 shadow-sm flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center mb-5 text-red-600 shadow-2xs">
            <ShieldAlert size={28} />
          </div>
          <h2 className="font-title text-[21px] sm:text-xl font-semibold tracking-tight text-gray-900 mb-2">
            {user ? "Acces Restricționat" : "Subdomeniu Indisponibil"}
          </h2>
          <p className="text-[13px] sm:text-xs text-gray-600 leading-relaxed mb-6 font-normal">
            {accessDeniedReason || "Nu aveți calitatea de membru activ în această agenție."}
          </p>
          <div className="w-full space-y-2.5">
            {user ? (
              <>
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  onClick={() => navigate("/signup")}
                  className="w-full h-[48px] sm:h-10 bg-brand-navy hover:bg-brand-navy-hover text-white transition-colors rounded-md font-semibold text-[13px] sm:text-xs flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
                >
                  Înregistrează o agenție nouă / Status cerere
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    setActiveWorkspaceSubdomain(null);
                    window.location.href = "/";
                  }}
                  className="w-full h-[48px] sm:h-9 bg-white hover:bg-gray-50 text-brand-navy border border-gray-300 transition-colors rounded-md font-medium text-[13px] sm:text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  Înapoi la platforma principală
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  onClick={() => logout()}
                  className="w-full h-[48px] sm:h-9 bg-white hover:bg-gray-50 text-gray-700 border border-gray-300 transition-colors rounded-md font-medium text-[13px] sm:text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  Deconectare / Schimbă contul
                </motion.button>
              </>
            ) : (
              <motion.button
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  setActiveWorkspaceSubdomain(null);
                  window.location.href = "/";
                }}
                className="w-full h-[48px] sm:h-10 bg-brand-navy hover:bg-brand-navy-hover text-white transition-colors rounded-md font-semibold text-[13px] sm:text-xs flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
              >
                Înapoi la pagina principală
              </motion.button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#f9fafb] flex items-center justify-center p-6 select-none">
        <motion.button
          whileTap={{ scale: 0.98 }}
          onClick={handleLogin}
          className="h-[48px] sm:h-10 px-6 bg-brand-navy hover:bg-brand-navy-hover text-white transition-colors rounded-md font-semibold text-[13px] sm:text-xs flex items-center justify-center gap-3 shadow-2xs cursor-pointer"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
          </svg>
          <span>Autentificare cu Google</span>
        </motion.button>
      </div>
    );
  }

  const hasAnyModalOpen =
    isModalOpen ||
    isContactModalOpen ||
    isDocumentModalOpen ||
    isActivityModalOpen ||
    isTourModalOpen ||
    isViewingModalOpen ||
    isQuickViewOpen ||
    isViewingDetailsOpen ||
    isNotificationsOpen ||
    isExtractionRulesOpen;

  const hasActiveDetailView = Boolean(
    nav.selectedLead || nav.selectedContact || nav.selectedStaff || nav.selectedContract
  );

  return (
    <EntityNavigationProvider
      leads={data.leads}
      contacts={data.contacts}
      personal={data.personal}
      agencyMembers={data.agencyMembers}
      syncedCurrentUserProfile={data.syncedCurrentUserProfile}
      onSelectContact={nav.handleContactClick}
      onSelectStaff={nav.handleStaffClick}
    >
      <div className="h-full w-full flex flex-row overflow-hidden bg-gray-50">
      <Sidebar
        activeTransactionSection={nav.activeTransactionSection}
        activeMatchingSection={nav.activeMatchingSection}
        activeMarketRadarSection={nav.activeMarketRadarSection}
        activeCalendarViewMode={nav.activeCalendarViewMode}
        activeSubItem={nav.activeSidebarItem}
        activeContractSubTab={nav.activeContractSubTab}
        onSelectSection={nav.handleSelectSection}
        onSelectMatching={nav.handleSelectMatching}
        onSelectMarketRadar={nav.handleSelectMarketRadar}
        onSelectCalendarView={nav.handleSelectCalendarView}
        onSelectItem={nav.handleSelectSidebarItem}
        onSelectContractSubTab={nav.handleSelectContractSubTab}
        leads={data.leads}
        contacts={data.contacts}
        personal={data.personal}
        workspaceCounts={data.counts}
        matchingRentCount={data.matchingCounts.rent}
        matchingSaleCount={data.matchingCounts.sale}
        calendarCounts={data.calendarCounts}
        contractTemplatesCount={visibleContractTemplatesCount}
        generatedContractsCount={data.generatedContractsTotalCount}
        academyCount={data.academyCount}
        chatUnreadCount={chatUnreadCount}
        unseenIndicators={sidebarUnseenIndicators}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative">
        <Header
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onAddClick={handleOpenAddModal}
          onAddLeadClick={handleOpenAddLeadModal}
          onAddContactClick={handleOpenContactModal}
          onAddClientClick={handleOpenContactModal}
          onAddPersonalClick={handleOpenPersonalTab}
          onAddStaffClick={handleOpenPersonalTab}
          onAddDocumentClick={handleOpenDocumentModal}
          onAddActivityClick={handleOpenActivityModal}
          onAddTourClick={handleOpenActivityModal}
          onNotificationsClick={handleOpenNotificationsModal}
          onExtractionRulesClick={handleOpenExtractionRulesModal}
          onSelectLead={nav.handleLeadClick}
          onSelectContact={handleHeaderSelectContact}
          onSelectPersonal={nav.handleStaffClick}
          onSelectActivity={handleHeaderSelectActivity}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        <div className="flex-1 min-h-0 relative overflow-hidden">
          <motion.div
            initial={false}
            animate={{ x: hasActiveDetailView ? "-100%" : "0%" }}
            transition={pageSlideTransition}
            className={`absolute inset-0 w-full h-full flex flex-col bg-gray-50 overflow-hidden will-change-transform ${
              hasActiveDetailView ? "pointer-events-none" : ""
            }`}
          >
            {!hasCrmSectionModuleAccess(
              effectiveModules,
              nav.activeSidebarItem,
              nav.activeSidebarItem === "Matching"
                ? nav.activeMatchingSection
                : nav.activeSidebarItem === "Radar piata"
                  ? nav.activeMarketRadarSection
                  : nav.activeTransactionSection,
              agencyDisabledModules
            ) ? (
              <MolModuleLockedState
                moduleId={
                  getRequiredModuleForCrmSection(
                    nav.activeSidebarItem,
                    nav.activeSidebarItem === "Matching"
                      ? nav.activeMatchingSection
                      : nav.activeSidebarItem === "Radar piata"
                        ? nav.activeMarketRadarSection
                        : nav.activeTransactionSection
                  ) || "mod_rentals"
                }
                onBack={() =>
                  nav.handleSelectSidebarItem(hasModule("mod_contacts") ? "Contacte" : "Dashboard")
                }
                backLabel={hasModule("mod_contacts") ? "Mergi la Contacte" : "Mergi la Dashboard"}
              />
            ) : nav.activeSidebarItem === "Dashboard" ? (
              <Suspense fallback={null}>
                <OrgWorkspaceDashboardSection
                  tenantId={tenant?.id}
                  canManageAgencyNews={canManageAgencyMembersRole(tenantContext?.role)}
                  onOpenRecordById={handleContactPropertySelect}
                  onViewAllEntity={handleDashboardViewAllEntity}
                  onOpenCalendar={handleHeaderSelectActivity}
                  onOpenMatching={nav.handleSelectMatching}
                />
              </Suspense>
            ) : nav.activeSidebarItem === "Matching" ? (
              <OrgWorkspaceMatchingSection
                activeTransactionSection={nav.activeMatchingSection}
                activeTab={nav.activeMatchingTab}
                onSelectTab={nav.setActiveMatchingTab}
                tenantId={tenant?.id || tenantContext?.tenantId}
                leads={data.leads}
                personal={data.personal}
                leadAgentOptions={data.leadAgentOptions}
                extraAgentNames={data.extraAgentNames}
                detailsCerereId={nav.activeMatchingDetailsCerereId}
                onChangeDetailsCerereId={nav.setActiveMatchingDetailsCerereId}
                onSelectRecordById={handleContactPropertySelect}
                onSelectContact={handleMatchingContactSelect}
                onSelectAgentByName={handleMatchingAgentSelect}
              />
            ) : nav.activeSidebarItem === "Radar piata" ? (
              <div className="flex-1 flex flex-col min-h-0 bg-gray-50">
                <div className="h-[64px] sm:h-14 shrink-0 bg-white border-b border-gray-200 px-6 flex items-center justify-between">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Radar size={18} className="text-brand-gold shrink-0" />
                    <h1 className="text-[17px] sm:text-[15px] font-semibold text-brand-navy truncate">
                      Radar piata —{" "}
                      {nav.activeMarketRadarSection === "Vanzare" ? "Vânzări" : "Închirieri"}
                    </h1>
                  </div>
                </div>
                <div className="flex-1 flex items-center justify-center p-8">
                  <div className="max-w-md w-full bg-white border border-gray-200 rounded-xl p-8 text-center shadow-xs">
                    <div className="w-11 h-11 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center mx-auto mb-3">
                      <Radar size={22} className="text-brand-gold" />
                    </div>
                    <h2 className="text-[17px] sm:text-[15px] font-semibold text-brand-navy mb-1">
                      Radar piata ({nav.activeMarketRadarSection === "Vanzare" ? "Vânzări" : "Închirieri"})
                    </h2>
                    <p className="text-[15px] sm:text-[13px] text-gray-500">
                      Secțiunea pentru monitorizarea pieței pe segmentul{" "}
                      {nav.activeMarketRadarSection === "Vanzare" ? "Vânzări" : "Închirieri"} este pregătită pentru configurare.
                    </p>
                  </div>
                </div>
              </div>
            ) : nav.activeSidebarItem === "Clienți" || nav.activeSidebarItem === "Contacte" ? (
              <Suspense fallback={null}>
                <ContactsView
                  contacts={data.contacts}
                  leads={data.leads}
                  staffMembers={data.personal}
                  totalContactsCount={data.counts.clienti}
                  tabCounts={data.detailedCounts?.contactTabs}
                  onAddContactClick={handleOpenContactModal}
                  onContactClick={nav.handleContactClick}
                  onSelectProperty={handleContactPropertySelect}
                  hasMore={data.hasMoreContacts}
                  isLoadingMore={data.isLoadingMoreContacts}
                  onLoadMore={handleLoadMoreContactsClick}
                />
              </Suspense>
            ) : nav.activeSidebarItem === "Personal" ? (
              <Suspense fallback={null}>
                <StaffView
                  personal={data.personal}
                  onSelectMember={nav.handleStaffClick}
                />
              </Suspense>
            ) : nav.activeSidebarItem === "Calendar" ? (
              <Suspense fallback={null}>
                <CalendarView
                  leads={data.leads}
                  contacts={data.contacts}
                  staffMembers={data.personal}
                  activeViewMode={nav.activeCalendarViewMode}
                  onViewModeChange={nav.setActiveCalendarViewMode}
                  calendarResetSignal={nav.calendarResetSignal}
                  focusedTarget={focusedCalendarTarget}
                  onConsumeFocusedTarget={() => setFocusedCalendarTarget(null)}
                  onAddActivityClick={handleCalendarAddActivity}
                />
              </Suspense>
            ) : nav.activeSidebarItem === "Contracte" ? (
              <Suspense fallback={null}>
                <OrgWorkspaceContractsSection
                  activeContractSubTab={nav.activeContractSubTab}
                  contractTemplates={data.contractTemplates}
                  generatedContracts={data.generatedContracts}
                  totalTemplatesCount={data.contractTemplatesTotalCount}
                  totalGeneratedContractsCount={data.generatedContractsTotalCount}
                  generatedContractTabCounts={data.detailedCounts?.generatedContractTabs}
                  agencyName={tenant?.name || ""}
                  isAdmin={canManageAgencyMembersRole(tenantContext?.role)}
                  hasMoreTemplates={data.hasMoreTemplates}
                  isLoadingMoreTemplates={data.isLoadingMoreTemplates}
                  onLoadMoreTemplates={data.handleLoadMoreTemplates}
                  hasMoreGeneratedContracts={data.hasMoreGeneratedContracts}
                  isLoadingMoreGenerated={data.isLoadingMoreGenerated}
                  onLoadMoreGeneratedContracts={data.handleLoadMoreGeneratedContracts}
                  onSelectContractSubTab={nav.setActiveContractSubTab}
                  onUseTemplate={handleUseTemplate}
                />
              </Suspense>
            ) : nav.activeSidebarItem === "Chat" ? (
              <Suspense fallback={null}>
                <OrgWorkspaceWhatsAppChat
                  contacts={data.contacts}
                  leads={data.leads}
                  staffMembers={data.personal}
                  agencyName={tenant?.name || "brokr."}
                  pendingTarget={pendingWhatsAppTarget}
                  onConsumePendingTarget={() => setPendingWhatsAppTarget(null)}
                  onUnreadCountChange={setChatUnreadCount}
                  onSelectContact={nav.handleContactClick}
                  onSelectLead={nav.handleLeadClick}
                />
              </Suspense>
            ) : nav.activeSidebarItem === "Academie" ? (
              <Suspense fallback={null}>
                <OrgWorkspaceAcademySection
                  tenantId={tenant?.id || tenantContext?.tenantId}
                  staffMembers={data.personal}
                  focusedTarget={focusedAcademyTarget}
                  onConsumeFocusedTarget={() => setFocusedAcademyTarget(null)}
                />
              </Suspense>
            ) : (
              <OrgWorkspaceEntityList
                activeTransactionSection={nav.activeTransactionSection}
                activeSidebarItem={nav.activeSidebarItem}
                activeLeadStatusTab={nav.activeLeadStatusTab}
                onSelectLeadStatusTab={nav.setActiveLeadStatusTab}
                activeCerereStatusTab={nav.activeCerereStatusTab}
                onSelectCerereStatusTab={nav.setActiveCerereStatusTab}
                activePropertyStageTab={nav.activePropertyStageTab}
                onSelectPropertyStageTab={nav.setActivePropertyStageTab}
                hasActiveDetailView={hasActiveDetailView}
                leads={data.leads}
                remoteSearchLeads={data.remoteSearchLeads}
                contacts={data.contacts}
                personal={data.personal}
                counts={data.counts}
                detailedCounts={data.detailedCounts}
                searchQuery={searchQuery}
                lastVisitedTimes={nav.lastVisitedTimes}
                leadAgentOptions={data.leadAgentOptions}
                extraAgentNames={data.extraAgentNames}
                hasMoreLeads={data.hasMoreLeads}
                isLoadingMoreLeads={data.isLoadingMoreLeads}
                activeLeadsCursor={data.activeLeadsCursor}
                onLoadMoreLeads={data.handleLoadMoreLeads}
                onOpenAddModal={handleOpenAddModal}
                onLeadClick={nav.handleLeadClick}
                onContactClick={nav.handleContactClick}
                onAgentClick={nav.handleStaffClick}
                onQuickViewClick={handleQuickViewClick}
                onRestoreProperty={handleRestoreDeletedProperty}
              />
            )}
          </motion.div>

          <OrgWorkspaceDetailLayer
            selectedLead={nav.selectedLead}
            selectedContact={nav.selectedContact}
            selectedStaff={nav.selectedStaff}
            selectedContract={nav.selectedContract}
            isEditingDetails={nav.isEditingDetails}
            setIsEditingDetails={nav.setIsEditingDetails}
            hasAnyModalOpen={hasAnyModalOpen}
            leads={data.leads}
            contacts={data.contacts}
            personal={data.personal}
            generatedContracts={data.generatedContracts}
            agencyName={tenant?.name || ""}
            copiedShareId={mutations.copiedShareId}
            onCloseLeadDetails={nav.handleCloseDetails}
            onCloseContactDetails={nav.handleCloseContactDetails}
            onCloseStaffDetails={nav.handleCloseStaffDetails}
            onCloseContractDetails={nav.handleCloseContractDetails}
            onCopyShareLink={mutations.handleCopyShareLink}
            onSaveDetails={mutations.handleSaveDetails}
            onUpdateField={mutations.handleUpdate}
            onUpdateStatus={mutations.updateStatus}
            onOptimisticLeadPatch={mutations.handleOptimisticLeadPatch}
            canDeleteRecords={canDeleteCrmRecordsRole(tenantContext?.role)}
            onDeleteRecordById={mutations.handleDeleteRecordById}
            onSelectLead={nav.handleLeadClick}
            onSelectContact={nav.handleContactClick}
            onSelectStaff={nav.handleStaffClick}
            onSelectContract={nav.handleContractClick}
            onContactUpdated={nav.setSelectedContact}
            onStaffUpdated={nav.setSelectedStaff}
            onOpenAddContactModal={handleOpenContactModal}
            onOpenAddActivityModal={handleOpenActivityModal}
            onOpenWhatsAppChat={handleOpenWhatsAppChat}
          />
        </div>

        <OrgWorkspaceModals
          user={user}
          tenant={tenant}
          syncedCurrentUserProfile={data.syncedCurrentUserProfile}
          activeSidebarItem={nav.activeSidebarItem}
          activeTransactionSection={nav.activeTransactionSection}
          leads={data.leads}
          contacts={data.contacts}
          personal={data.personal}
          notifications={data.notifications}
          selectedLead={nav.selectedLead}
          selectedQuickViewLead={selectedQuickViewLead}
          selectedViewing={selectedViewing}
          activeUseTemplate={activeUseTemplate}
          activeDraftContract={activeDraftContract}
          isModalOpen={isModalOpen}
          isContactModalOpen={isContactModalOpen}
          isDocumentModalOpen={isDocumentModalOpen}
          isActivityModalOpen={isActivityModalOpen}
          isTourModalOpen={isTourModalOpen}
          activityDefaultDate={activityDefaultDate}
          activityDefaultHour={activityDefaultHour}
          isViewingModalOpen={isViewingModalOpen}
          isViewingDetailsOpen={isViewingDetailsOpen}
          isQuickViewOpen={isQuickViewOpen}
          isNotificationsOpen={isNotificationsOpen}
          isExtractionRulesOpen={isExtractionRulesOpen}
          onCloseModal={() => setIsModalOpen(false)}
          onCloseContactModal={() => setIsContactModalOpen(false)}
          onCloseDocumentModal={() => setIsDocumentModalOpen(false)}
          onCloseActivityModal={handleCloseActivityModal}
          onCloseViewingModal={() => setIsViewingModalOpen(false)}
          onCloseViewingDetails={() => setIsViewingDetailsOpen(false)}
          onCloseQuickView={() => setIsQuickViewOpen(false)}
          onCloseNotifications={() => setIsNotificationsOpen(false)}
          onCloseExtractionRules={() => setIsExtractionRulesOpen(false)}
          onCloseUseTemplate={handleCloseUseTemplate}
          onSelectSidebarItem={nav.handleSelectSidebarItem}
          onNavigateToLead={nav.navigateToLeadRecord}
          onSelectExistingLeadFromModal={handleSelectExistingLeadFromModal}
          onSelectContact={nav.handleContactClick}
          onOpenMatchingNotification={handleOpenMatchingNotification}
          onOpenCalendarNotification={handleOpenCalendarNotification}
          onOpenContractNotification={handleOpenContractNotification}
          onOpenAcademyNotification={handleOpenAcademyNotification}
          onOpenAddContactFromQuickView={handleOpenAddContactFromQuickView}
        />
      </div>
      </div>
    </EntityNavigationProvider>
  );
};
