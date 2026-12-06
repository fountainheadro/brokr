import React, { useState, useEffect, useRef, useMemo, Suspense } from "react";
import { lazyWithRetry } from "../utils/lazyWithRetry";
import { useLocation, useNavigate, matchPath } from "react-router-dom";
import { Header } from "../components/Header";
import { Sidebar, NavSubItem, CrmEntityNavItem, ContractSubTab } from "../components/Sidebar";
import { contractsService } from "../services/contractsService";
import type { ContractTemplate, GeneratedContract } from "../types/contracts";
import { LeadList } from "../components/LeadList";
import {
  leadsService,
  Lead,
  LeadStatus,
  LeadPipelineStatus,
  LEAD_PIPELINE_STATUSES,
  PropertyStage,
  PROPRIETATI_STATUSES,
  TransactionSection,
  getLeadRole,
  getRecordTransactionSection,
  isPropertyRecord,
  isClientLeadRecord,
  isCerereRecord,
  getPropertyStage,
  getLeadPipelineStatus,
  buildCererePayloadFromLead,
} from "../services/leadsService";
import { isSummaryLeadRecord } from "../core/crm/svc_lead-projection";
import { contactsService, Contact } from "../services/contactsService";
import { staffService, StaffMember } from "../services/staffService";
import type { Viewing } from "../services/viewingsService";
import { notificationsService, Notification as AppNotification } from "../services/notificationsService";
import { motion, AnimatePresence, Transition } from "motion/react";
import { toast } from "react-hot-toast";
import { automationSettingsService } from "../services/automationSettingsService";
import { buildSyncedTitleAndDescription } from "../utils/titleAutomationEngine";
import { getThumbnailImageUrl } from "../utils/imageUtils";
import { copyTextToClipboard } from "../utils/clipboardUtils";
import { 
  DetaliiGeneraleSection, 
  CaracteristiciSection, 
  UtilitatiSection, 
  PretSection, 
  DescriereSection, 
  ImaginiSection
} from "../components/PropertyForm";
import { FormInput, FormSelect } from "../components/FormElements";
import { AtmPrimaryActionButton } from "../ui/atoms/common/atm_primary-action-button";
import { AtmViewModeSelect, type ListViewMode } from "../ui/atoms/common/atm_view-mode-select";
import { MolPageHeaderBar } from "../ui/molecules/common/mol_page-header-bar";
import { MolDetailHeaderBar } from "../ui/molecules/common/mol_detail-header-bar";
import { MolPageSubmenuBar } from "../ui/molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs } from "../ui/molecules/common/mol_submenu-tabs";
import { MolStatusRadioGroup } from "../ui/molecules/common/mol_status-radio-group";

// Lazy-loaded secondary CRM views and modals with automatic retry for transient module fetch errors
const ContactsView = lazyWithRetry(() => import("../components/ContactsView").then((m) => ({ default: m.ContactsView })));
const ContactDetailView = lazyWithRetry(() => import("../components/ContactDetailView").then((m) => ({ default: m.ContactDetailView })));
const StaffView = lazyWithRetry(() => import("../components/StaffView").then((m) => ({ default: m.StaffView })));
const CalendarView = lazyWithRetry(() => import("../components/CalendarView").then((m) => ({ default: m.CalendarView })));
const PropertyDetailView = lazyWithRetry(() => import("../components/PropertyDetailView").then((m) => ({ default: m.PropertyDetailView })));
const LeadDetailPage = lazyWithRetry(() => import("../components/LeadDetailPage").then((m) => ({ default: m.LeadDetailPage })));
const AddLeadModal = lazyWithRetry(() => import("../components/AddLeadModal").then((m) => ({ default: m.AddLeadModal })));
const AddContactModal = lazyWithRetry(() => import("../components/AddContactModal").then((m) => ({ default: m.AddContactModal })));
const AddViewingModal = lazyWithRetry(() => import("../components/AddViewingModal").then((m) => ({ default: m.AddViewingModal })));
const AddDocumentModal = lazyWithRetry(() => import("../components/AddDocumentModal").then((m) => ({ default: m.AddDocumentModal })));
const AddActivityModal = lazyWithRetry(() => import("../components/AddActivityModal").then((m) => ({ default: m.AddActivityModal })));
const PropertyQuickViewModal = lazyWithRetry(() => import("../components/PropertyQuickViewModal").then((m) => ({ default: m.PropertyQuickViewModal })));
const NotificationsModal = lazyWithRetry(() => import("../components/NotificationsModal").then((m) => ({ default: m.NotificationsModal })));
const ExtractionRulesModal = lazyWithRetry(() => import("../components/ExtractionRulesModal").then((m) => ({ default: m.ExtractionRulesModal })));
const ViewingDetailsModal = lazyWithRetry(() => import("../components/ViewingDetailsModal").then((m) => ({ default: m.ViewingDetailsModal })));
const DocumentsOverviewView = lazyWithRetry(() => import("../components/contracts/DocumentsOverviewView").then((m) => ({ default: m.DocumentsOverviewView })));
const ContractTemplatesView = lazyWithRetry(() => import("../components/contracts/ContractTemplatesView").then((m) => ({ default: m.ContractTemplatesView })));
const GeneratedContractsView = lazyWithRetry(() => import("../components/contracts/GeneratedContractsView").then((m) => ({ default: m.GeneratedContractsView })));
const UseContractDrawer = lazyWithRetry(() => import("../components/contracts/UseContractDrawer").then((m) => ({ default: m.UseContractDrawer })));
import { 
  ChevronDown, 
  Zap, 
  Database, 
  Copy, 
  Check, 
  X, 
  Loader2,
  Users,
  Share2,
  Inbox,
  ClipboardList,
  Building2,
  SlidersHorizontal,
  ShieldAlert
} from "lucide-react";
import { getPublicShareUrl } from "../utils/shareUtils";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import { useAuth } from "../core/auth/ctx_auth";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import {
  canAccessCrmSection,
  getDefaultAllowedCrmSection,
  canManageAgencyMembersRole,
} from "../core/tenancy/svc_rbac";
import { clientDataHub } from "../core/crm/svc_client-data-hub";
import { getActiveCrmTenantId } from "../core/crm/svc_crm-client";
import { CATEGORIA_OPTIONS, TRANZACTIE_OPTIONS } from "../constants";

import { OlxLeadDrawer } from "../components/OlxLeadDrawer";
import { ActiveFilterTagsBar } from "../components/ActiveFilterTagsBar";
import {
  OlxLeadFilters,
  DEFAULT_OLX_LEAD_FILTERS,
  countActiveOlxFilters,
  hasActiveOlxFilters,
  matchesOlxLeadFilter,
  getActiveFilterTags,
} from "../utils/olxFilterUtils";
import {
  AgencyMemberSummary,
  buildLeadAgentFilterOptions,
  matchesLeadAgentFilter,
} from "../utils/leadAgentFilterUtils";
import {
  isMemberEndDateExpired,
  resolveSyncedCurrentUserProfile,
} from "../utils/userProfileSync";

const PROPERTY_STAGE_TABS: Array<{ id: PropertyStage; label: string }> = [
  { id: "Disponibile", label: "Disponibile" },
  { id: "Prospectare", label: "Prospectare" },
  { id: "Portofoliu", label: "Portofoliu" },
  { id: "Convertite", label: "Convertite" },
  { id: "Pierdute", label: "Pierdute" },
  { id: "Arhivate", label: "Arhivate" },
];

const pageSlideTransition: Transition = {
  type: "tween",
  duration: 0.34,
  ease: [0.32, 0.72, 0, 1],
};

type SortOption = 'newest' | 'oldest' | 'expensive' | 'cheap';
type PropertyFilterSection = 'Lead-uri' | 'Cereri' | 'Proprietati';

const parsePrice = (priceStr: string): number => {
  if (!priceStr) return 0;
  const cleaned = priceStr.replace(/[^0-9]/g, '');
  return parseInt(cleaned, 10) || 0;
};

const getTimestampMs = (val: any): number => {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (val && val.seconds !== undefined) return val.seconds * 1000 + Math.floor((val.nanoseconds || 0) / 1000000);
  if (val instanceof Date) return val.getTime();
  const dateObj = new Date(val);
  if (!isNaN(dateObj.getTime())) return dateObj.getTime();
  return 0;
};

const formatDateGroup = (timestamp: any): string => {
  if (!timestamp) return "Fără dată";
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  const formatted = date.toLocaleDateString('ro-RO', { day: 'numeric', month: 'long' });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
};

const getPriceRange = (price: number): string => {
  if (price === 0) return "Fără preț";
  if (price <= 500) return "1-500€";
  if (price <= 1000) return "501-1000€";
  if (price <= 2000) return "1001-2000€";
  return "2000+";
};

/**
 * Lazily enables mounting a modal on its first open while preserving
 * subsequent exit animations cleanly.
 */
function useHasOpened(isOpen: boolean): boolean {
  const [hasOpened, setHasOpened] = useState(isOpen);
  useEffect(() => {
    if (isOpen) setHasOpened(true);
  }, [isOpen]);
  return hasOpened;
}

export const Home: React.FC = () => {
  const [activeTransactionSection, setActiveTransactionSection] = useState<TransactionSection>("Inchiriere");
  const [activeLeadStatusTab, setActiveLeadStatusTab] = useState<LeadPipelineStatus>("Nou");
  const [activeCerereStatusTab, setActiveCerereStatusTab] = useState<LeadPipelineStatus>("Nou");
  const [activePropertyStageTab, setActivePropertyStageTab] = useState<PropertyStage>("Disponibile");
  const [activeContractSubTab, setActiveContractSubTab] = useState<ContractSubTab>("Toate");
  const [contractTemplates, setContractTemplates] = useState<ContractTemplate[]>([]);
  const [generatedContracts, setGeneratedContracts] = useState<GeneratedContract[]>([]);
  const [activeUseTemplate, setActiveUseTemplate] = useState<ContractTemplate | null>(null);
  const [activeDraftContract, setActiveDraftContract] = useState<GeneratedContract | null>(null);
  const [lastVisitedTimes, setLastVisitedTimes] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('lastVisited_tabs');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });
  const [sortOption, setSortOption] = useState<SortOption>('newest');
  const [activeSidebarItem, setActiveSidebarItem] = useState<NavSubItem>('Lead-uri');
  const location = useLocation();
  const navigate = useNavigate();
  const prevPathnameRef = useRef(location.pathname);
  const closingDetailRouteRef = useRef(false);
  const skipRouteClearRef = useRef(false);
  const convertingLeadIdsRef = useRef<Set<string>>(new Set());

  const clearDetailViewForNavigation = () => {
    if (selectedLead || location.pathname !== "/") {
      if (location.pathname !== "/") {
        closingDetailRouteRef.current = true;
      }
      setSelectedLead(null);
      setIsEditingDetails(false);
      if (location.pathname !== "/") {
        navigate("/");
      }
    }
    if (selectedContact) {
      setSelectedContact(null);
    }
    setIsOlxFilterOpen(false);
  };

  const handleSelectSection = (tx: TransactionSection, subItem: CrmEntityNavItem) => {
    if (!canAccessCrmSection(tenantContext?.role, subItem)) {
      toast.error("Rolul dumneavoastră nu are acces la această secțiune.");
      return;
    }
    clearDetailViewForNavigation();
    setActiveTransactionSection(tx);
    setActiveSidebarItem(subItem);
  };

  const handleSelectSidebarItem = (subItem: NavSubItem) => {
    const normalized =
      subItem === 'Imobile' || subItem === 'Proprietăți'
        ? 'Proprietati'
        : subItem === 'Clienți'
          ? 'Contacte'
          : subItem;
    if (!canAccessCrmSection(tenantContext?.role, normalized)) {
      toast.error("Rolul dumneavoastră nu are acces la această secțiune.");
      return;
    }
    clearDetailViewForNavigation();
    setActiveSidebarItem(normalized);
    if (normalized === 'Contracte') {
      setActiveContractSubTab('Toate');
    }
  };

  const handleSelectContractSubTab = (subTab: ContractSubTab) => {
    if (!canAccessCrmSection(tenantContext?.role, 'Contracte')) {
      toast.error("Rolul dumneavoastră nu are acces la secțiunea Documente.");
      return;
    }
    clearDetailViewForNavigation();
    setActiveSidebarItem('Contracte');
    setActiveContractSubTab(subTab);
  };

  useEffect(() => {
    if (location.state && (location.state as any).sidebarNav) {
      const { transactionSection, subItem, contractSubTab } = (location.state as any).sidebarNav;
      if (transactionSection && (subItem === 'Lead-uri' || subItem === 'Cereri' || subItem === 'Proprietati')) {
        handleSelectSection(transactionSection, subItem);
      } else if (contractSubTab) {
        handleSelectContractSubTab(contractSubTab);
      } else if (subItem) {
        handleSelectSidebarItem(subItem);
      }
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  const [isOlxFilterOpen, setIsOlxFilterOpen] = useState<boolean>(false);
  const [sectionViewModes, setSectionViewModes] = useState<Record<PropertyFilterSection, ListViewMode>>({
    "Lead-uri": "cards",
    "Cereri": "cards",
    "Proprietati": "cards",
  });
  const [sectionFilters, setSectionFilters] = useState<Record<PropertyFilterSection, OlxLeadFilters>>({
    "Lead-uri": { ...DEFAULT_OLX_LEAD_FILTERS },
    "Cereri": { ...DEFAULT_OLX_LEAD_FILTERS },
    "Proprietati": { ...DEFAULT_OLX_LEAD_FILTERS },
  });
  const currentFilterSection: PropertyFilterSection =
    activeSidebarItem === "Lead-uri"
      ? "Lead-uri"
      : activeSidebarItem === "Cereri"
        ? "Cereri"
        : "Proprietati";
  const activeViewMode = sectionViewModes[currentFilterSection];
  const setActiveViewMode = React.useCallback(
    (mode: ListViewMode) => {
      setSectionViewModes((prev) => ({
        ...prev,
        [currentFilterSection]: mode,
      }));
    },
    [currentFilterSection]
  );
  const activeFilters = sectionFilters[currentFilterSection];
  const setActiveFilters = React.useCallback(
    (updater: OlxLeadFilters | ((prev: OlxLeadFilters) => OlxLeadFilters)) => {
      setSectionFilters((prev) => ({
        ...prev,
        [currentFilterSection]:
          typeof updater === "function" ? updater(prev[currentFilterSection]) : updater,
      }));
    },
    [currentFilterSection]
  );
  const activeFilterTags = useMemo(() => getActiveFilterTags(activeFilters), [activeFilters]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [personal, setPersonal] = useState<StaffMember[]>([]);

  // Compute live counts matching the Închirieri / Vânzări sidebar structure
  const counts = useMemo(() => {
    let inchirieriLeads = 0;
    let inchirieriCereri = 0;
    let inchirieriProprietati = 0;
    let vanzariLeads = 0;
    let vanzariCereri = 0;
    let vanzariProprietati = 0;

    for (const record of leads) {
      const tx = getRecordTransactionSection(record);
      if (isClientLeadRecord(record)) {
        if (tx === 'Inchiriere') inchirieriLeads++;
        else vanzariLeads++;
      } else if (isCerereRecord(record) && getLeadRole(record) !== 'Proprietar') {
        if (tx === 'Inchiriere') inchirieriCereri++;
        else vanzariCereri++;
      } else if (isPropertyRecord(record)) {
        if (tx === 'Inchiriere') inchirieriProprietati++;
        else vanzariProprietati++;
      }
    }

    return {
      inchirieriLeads,
      inchirieriCereri,
      inchirieriProprietati,
      vanzariLeads,
      vanzariCereri,
      vanzariProprietati,
      clienti: contacts.length,
      personal: personal.length
    };
  }, [leads, contacts, personal]);

  // Page-scoped items for the drawer search auto-suggest (strictly limited to current page items)
  const drawerSearchableItems = useMemo(() => {
    return leads.filter((l) => {
      if (getRecordTransactionSection(l) !== activeTransactionSection) return false;
      if (currentFilterSection === 'Lead-uri') return isClientLeadRecord(l);
      if (currentFilterSection === 'Cereri') {
        return isCerereRecord(l) && getLeadRole(l) !== 'Proprietar';
      }
      return isPropertyRecord(l);
    });
  }, [leads, currentFilterSection, activeTransactionSection]);

  // Section title, description and icon metadata
  const sectionHeaderInfo = useMemo(() => {
    const isRent = activeTransactionSection === 'Inchiriere';
    const txLabel = isRent ? 'Închirieri' : 'Vânzări';

    if (activeSidebarItem === 'Lead-uri') {
      return {
        title: `${txLabel} — Lead-uri`,
        count: isRent ? counts.inchirieriLeads : counts.vanzariLeads,
        description: `Lead-uri de ${isRent ? 'închiriere (RL)' : 'vânzare (SL)'}`,
        searchPlaceholder: `Caută în lead-uri (${isRent ? '#RL...' : '#SL...'}, client, telefon, zonă, buget)...`,
        icon: <Inbox size={16} className="text-[#BE9662]" />
      };
    }
    if (activeSidebarItem === 'Cereri') {
      return {
        title: `${txLabel} — Cereri`,
        count: isRent ? counts.inchirieriCereri : counts.vanzariCereri,
        description: `Cereri de ${isRent ? 'închiriere (RR)' : 'vânzare (SR)'}`,
        searchPlaceholder: `Caută în cereri (${isRent ? '#RR...' : '#SR...'}, client, telefon, zonă, buget)...`,
        icon: <ClipboardList size={16} className="text-[#BE9662]" />
      };
    }
    return {
      title: `${txLabel} — Proprietăți`,
      count: isRent ? counts.inchirieriProprietati : counts.vanzariProprietati,
      description: `Proprietăți de ${isRent ? 'închiriere (RP)' : 'vânzare (SP)'}`,
      searchPlaceholder: `Caută proprietăți după titlu, zonă, ID (${isRent ? '#RP...' : '#SP...'}), preț...`,
      icon: <Building2 size={16} className="text-[#BE9662]" />
    };
  }, [activeSidebarItem, activeTransactionSection, counts]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const [isDocumentModalOpen, setIsDocumentModalOpen] = useState(false);
  const [isActivityModalOpen, setIsActivityModalOpen] = useState(false);
  const [isTourModalOpen, setIsTourModalOpen] = useState(false);
  const [activityDefaultDate, setActivityDefaultDate] = useState("");
  const [activityDefaultHour, setActivityDefaultHour] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [isViewingModalOpen, setIsViewingModalOpen] = useState(false);
  const [isQuickViewOpen, setIsQuickViewOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [selectedQuickViewLead, setSelectedQuickViewLead] = useState<Lead | null>(null);
  const [selectedViewing] = useState<Viewing | null>(null);
  const [isViewingDetailsOpen, setIsViewingDetailsOpen] = useState(false);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [editedName, setEditedName] = useState("");
  const [editedPhone, setEditedPhone] = useState("");
  const [editedPropertyId, setEditedPropertyId] = useState("");
  const [editedTitle, setEditedTitle] = useState("");
  const [editedZone, setEditedZone] = useState("");
  const [editedPrice, setEditedPrice] = useState("");
  const [editedTransactionType, setEditedTransactionType] = useState<"Vânzare" | "Închiriere">("Vânzare");
  const [editedCategoria, setEditedCategoria] = useState("");
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isExtractionRulesOpen, setIsExtractionRulesOpen] = useState(false);
  const notificationsModalReady = useHasOpened(isNotificationsOpen);
  const addLeadModalReady = useHasOpened(isModalOpen);
  const addContactModalReady = useHasOpened(isContactModalOpen);
  const extractionRulesModalReady = useHasOpened(isExtractionRulesOpen);
  const addViewingModalReady = useHasOpened(isViewingModalOpen);
  const viewingDetailsModalReady = useHasOpened(isViewingDetailsOpen);
  const quickViewModalReady = useHasOpened(isQuickViewOpen);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const { user, isLoading: authLoading, loginWithGoogle, logout } = useAuth();
  const { tenant, membership, tenantContext, platformRootDomain, isAccessDenied, accessDeniedReason, isLoading: isTenantLoading } = useTenantContext();
  const syncedCurrentUserProfile = useMemo(
    () =>
      resolveSyncedCurrentUserProfile({
        user,
        tenantContext,
        membership,
        tenant,
      }),
    [user, tenantContext, membership, tenant]
  );
  const [loginError, setLoginError] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState<string | null>(null);
  const [agencyMembers, setAgencyMembers] = useState<AgencyMemberSummary[]>([]);
  const [selectedLeadAgent, setSelectedLeadAgent] = useState<string>("all");
  const [selectedCerereAgent, setSelectedCerereAgent] = useState<string>("all");

  useEffect(() => {
    if (!isEditingDetails) return;
    if (
      isModalOpen ||
      isContactModalOpen ||
      isDocumentModalOpen ||
      isActivityModalOpen ||
      isTourModalOpen ||
      isViewingModalOpen ||
      isQuickViewOpen ||
      isViewingDetailsOpen ||
      isNotificationsOpen ||
      isExtractionRulesOpen
    ) {
      return;
    }
    const handleEscapeCancelDetails = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setIsEditingDetails(false);
    };
    window.addEventListener("keydown", handleEscapeCancelDetails);
    return () => window.removeEventListener("keydown", handleEscapeCancelDetails);
  }, [
    isEditingDetails,
    isModalOpen,
    isContactModalOpen,
    isDocumentModalOpen,
    isActivityModalOpen,
    isTourModalOpen,
    isViewingModalOpen,
    isQuickViewOpen,
    isViewingDetailsOpen,
    isNotificationsOpen,
    isExtractionRulesOpen,
  ]);

  useEffect(() => {
    if (!user || !tenantContext?.tenantId) {
      setAgencyMembers([]);
      return;
    }

    const unsubscribe = clientDataHub.subscribeCollection<
      AgencyMemberSummary & { status?: string; endDate?: string }
    >(
      "users",
      (members) => {
        const activeMembers: AgencyMemberSummary[] = members
          .filter(
            (m) =>
              (!m.status || m.status === "active") && !isMemberEndDateExpired(m.endDate)
          )
          .map((m) => ({
            id: m.id,
            userId: m.userId || m.id,
            name: m.name,
            email: m.email,
            role: m.role,
            status: m.status || "active",
          }));
        setAgencyMembers(activeMembers);
      },
      { limit: 300 }
    );

    return () => {
      unsubscribe();
    };
  }, [user, tenantContext?.tenantId]);

  const leadAgentOptions = useMemo(
    () =>
      buildLeadAgentFilterOptions({
        user,
        tenantContext,
        agencyMembers,
        personal,
        leads,
      }),
    [user, tenantContext, agencyMembers, personal, leads]
  );

  const selectedLeadAgentOption = useMemo(
    () => leadAgentOptions.find((opt) => opt.id === selectedLeadAgent) || leadAgentOptions[0],
    [leadAgentOptions, selectedLeadAgent]
  );

  const selectedCerereAgentOption = useMemo(
    () => leadAgentOptions.find((opt) => opt.id === selectedCerereAgent) || leadAgentOptions[0],
    [leadAgentOptions, selectedCerereAgent]
  );

  useEffect(() => {
    if (selectedLeadAgent !== "all" && !leadAgentOptions.some((opt) => opt.id === selectedLeadAgent)) {
      setSelectedLeadAgent("all");
    }
    if (selectedCerereAgent !== "all" && !leadAgentOptions.some((opt) => opt.id === selectedCerereAgent)) {
      setSelectedCerereAgent("all");
    }
  }, [leadAgentOptions, selectedLeadAgent, selectedCerereAgent]);

  // Enforce role-based CRM section access whenever role or active section changes
  useEffect(() => {
    if (!tenantContext?.role) return;
    if (!canAccessCrmSection(tenantContext.role, activeSidebarItem)) {
      const fallbackSection = getDefaultAllowedCrmSection(tenantContext.role);
      setActiveSidebarItem(fallbackSection);
      setSelectedLead(null);
      setSelectedContact(null);
      setIsEditingDetails(false);
      if (location.pathname !== "/") {
        navigate("/", { replace: true });
      }
    }
  }, [tenantContext?.role, activeSidebarItem, location.pathname, navigate]);

  useEffect(() => {
    if (location.search.includes('calendar=true')) {
      if (canAccessCrmSection(tenantContext?.role, 'Calendar')) {
        handleSelectSidebarItem('Calendar');
      }
      navigate('/', { replace: true });
    }
  }, [location.search, navigate, tenantContext?.role]);

  const handleCopyDomain = async (domain: string) => {
    const copiedOk = await copyTextToClipboard(domain);
    if (copiedOk) {
      setCopiedDomain(domain);
      setTimeout(() => setCopiedDomain(null), 3000);
      toast.success("Domeniul a fost copiat în clipboard!");
    } else {
      toast.error("Vă rugăm să selectați și să copiați textul manual.");
    }
  };

  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);

  const handleCopyShareLink = async (leadOrId: Lead | string) => {
    if (typeof leadOrId !== "string") {
      void publishPublicShareSnapshot(leadOrId, {
        tenantId: (leadOrId as any)?.tenantId || tenant?.id || getActiveCrmTenantId(),
      });
    }
    const targetId = typeof leadOrId === "string" ? leadOrId : (leadOrId.id || leadOrId.propertyId || "");
    const url = getPublicShareUrl(leadOrId, {
      agencySubdomain: tenant?.subdomain,
      rootDomain: platformRootDomain,
    });
    const copiedOk = await copyTextToClipboard(url);
    if (copiedOk) {
      setCopiedShareId(targetId);
      setTimeout(() => setCopiedShareId(null), 3000);
      toast.success("Linkul public fără autentificare a fost copiat!");
    } else {
      toast.error("Vă rugăm să copiați linkul manual.");
    }
  };

  const lastOptimisticUpdate = useRef<{ id: string, time: number } | null>(null);

  const [activeSection, setActiveSection] = useState<string>("basicale");

  const activeSectionsList = React.useMemo(() => {
    const hasExtractionData = Boolean(selectedLead?.extractedData);
    if (hasExtractionData) {
      return [
        { id: "basicale", label: "Informații de Bază" },
        { id: "detaliigenerale", label: "Detalii Generale" },
        { id: "caracteristici", label: "Caracteristici" },
        { id: "utilitati", label: "Utilități" },
        { id: "pret", label: "Preț" },
        { id: "descriere", label: "Descriere" },
        { id: "imagini", label: "Imagini" },
        { id: "identificare", label: "Identificare" },
        { id: "contactealocate", label: "Contacte Alocate" },
        { id: "vizionaridb", label: "Vizionări" }
      ];
    } else {
      return [
        { id: "basicale", label: "Informații de Bază" },
        { id: "identificare", label: "Identificare" },
        { id: "contactealocate", label: "Contacte Alocate" },
        { id: "vizionaridb", label: "Vizionări" }
      ];
    }
  }, [selectedLead]);

  const handleDetailsScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const isDesktop = window.innerWidth >= 1024;
    
    // On desktop, Column 1 sections (identificare, contactealocate, vizionaridb) are in a sticky sidebar.
    // They are relatively static on the viewport and don't scroll past the header, so we exclude them
    // from scroll tracking to allow Column 2's scrolling cards to highlight properly.
    const scrollSections = isDesktop 
      ? activeSectionsList.filter(s => !["identificare", "contactealocate", "vizionaridb"].includes(s.id))
      : activeSectionsList;

    let closestSection = activeSection;
    let minDistance = Infinity;
    const headerOffset = 130; // 96px header + extra margin for focus threshold

    for (const sect of scrollSections) {
      const el = document.getElementById(sect.id);
      if (el) {
        const rect = el.getBoundingClientRect();
        
        // Exact overlap detection: if the section top has scrolled past the header, 
        // and its bottom hasn't cleared the header yet, it's the active view!
        if (rect.top <= headerOffset + 24 && rect.bottom > headerOffset) {
          closestSection = sect.id;
          break;
        }
        
        const distance = Math.abs(rect.top - headerOffset);
        if (distance < minDistance) {
          minDistance = distance;
          closestSection = sect.id;
        }
      }
    }

    // Auto-select the last section if scrolled fully to the bottom
    const target = e.currentTarget;
    const isAtBottom = Math.abs(target.scrollHeight - target.clientHeight - target.scrollTop) < 20;
    if (isAtBottom && scrollSections.length > 0) {
      closestSection = scrollSections[scrollSections.length - 1].id;
    }
    
    if (closestSection && closestSection !== activeSection) {
      setActiveSection(closestSection);
    }
  };

  const handleUpdate = React.useCallback(async (leadId: string, path: string, val: any) => {
    const now = Date.now();
    lastOptimisticUpdate.current = { id: leadId, time: now };

    const isDirectTitleEdit = path === 'crmData.descriere.titlu';
    const isDirectDescEdit = path === 'crmData.descriere.continut';
    const baseLeadSnapshot =
      (selectedLead?.id === leadId ? selectedLead : leads.find((l) => l.id === leadId)) || null;

    let syncedTitleResult: string | null = null;
    let syncedDescResult: string | null = null;
    let syncedAutoSource: any = null;

    const applyCrmPathToLead = (prev: any) => {
      if (!prev) return prev;
      const next = { ...prev };
      const nextExtracted = next.extractedData ? { ...next.extractedData } : {};

      let current = nextExtracted;
      const parts = path.split('.');
      for (let i = 0; i < parts.length - 1; i++) {
        const key = parts[i];
        current[key] = current[key] ? { ...current[key] } : {};
        current = current[key];
      }
      current[parts[parts.length - 1]] = val;
      next.extractedData = nextExtracted;

      if (path === 'crmData.detaliiGenerale.categoria') {
        next.categoria = val;
      } else if (path === 'crmData.detaliiGenerale.tranzactie') {
        next.transactionType = val;
      } else if (path === 'crmData.caracteristici.detalii.etaj') {
        next.floor = String(val ?? '');
      } else if (path === 'crmData.caracteristici.detalii.totalEtaje') {
        next.totalFloors = String(val ?? '');
      } else if (path === 'crmData.caracteristici.detalii.camere') {
        next.rooms = String(val ?? '');
      } else if (path === 'crmData.caracteristici.detalii.bai') {
        next.baths = String(val ?? '');
      } else if (path === 'crmData.caracteristici.detalii.compartimentare') {
        next.compartimentare = String(val ?? '');
      } else if (path === 'crmData.caracteristici.suprafete.utila') {
        const num = parseFloat(String(val ?? '').replace(',', '.'));
        if (Number.isFinite(num) && num > 0) next.usefulArea = num;
      } else if (path === 'crmData.pret.detalii.pret') {
        next.price = String(val ?? '');
      } else if (path === 'crmData.dotari.mobilat' || path === 'crmData.utilitati.dotari.mobilat') {
        const mobVal = Array.isArray(val) ? String(val[0] ?? '') : String(val ?? '');
        next.mobilare = mobVal;
        if (next.criteriiFormular && typeof next.criteriiFormular === 'object') {
          next.criteriiFormular = { ...next.criteriiFormular, mobilare: mobVal };
        }
      } else if (path === 'crmData.dotari.utilare' || path === 'crmData.utilitati.dotari.utilare') {
        const utilVal = String(val ?? '');
        next.utilare = utilVal;
        if (next.criteriiFormular && typeof next.criteriiFormular === 'object') {
          next.criteriiFormular = { ...next.criteriiFormular, utilare: utilVal };
        }
      } else if (
        path === 'crmData.dotari.parcare' ||
        path === 'crmData.dotari.tipParcare' ||
        path === 'crmData.utilitati.dotari.parcare' ||
        path === 'crmData.caracteristici.detalii.parcari'
      ) {
        const parcVal = String(val ?? '');
        next.parcare = parcVal;
        next.tipParcare = parcVal;
        if (next.criteriiFormular && typeof next.criteriiFormular === 'object') {
          next.criteriiFormular = { ...next.criteriiFormular, tipParcare: parcVal };
        }
      }

      if (isDirectTitleEdit) {
        next.title = val;
        nextExtracted.originalTitle = val;
        nextExtracted.titleManuallyEdited = true;
        if (nextExtracted.olxMeta && typeof nextExtracted.olxMeta === 'object') {
          nextExtracted.olxMeta = { ...nextExtracted.olxMeta, originalTitle: val };
        }
        if (nextExtracted.presentationSections && typeof nextExtracted.presentationSections === 'object') {
          nextExtracted.presentationSections = {
            ...nextExtracted.presentationSections,
            introducere: {
              ...(nextExtracted.presentationSections.introducere || {}),
              titlu: val,
            },
          };
        }
        if (next.criteriiFormular && typeof next.criteriiFormular === 'object') {
          next.criteriiFormular = { ...next.criteriiFormular, propertyTitle: val };
        }
      }

      if (isDirectDescEdit) {
        nextExtracted.originalDescription = val;
        nextExtracted.markdownMarketing = val;
        nextExtracted.descriptionManuallyEdited = true;
        next.requirements = val;
        if (nextExtracted.presentationSections && typeof nextExtracted.presentationSections === 'object') {
          nextExtracted.presentationSections = {
            ...nextExtracted.presentationSections,
            introducere: {
              ...(nextExtracted.presentationSections.introducere || {}),
              summary: val,
            },
          };
        }
        if (next.criteriiFormular && typeof next.criteriiFormular === 'object') {
          next.criteriiFormular = { ...next.criteriiFormular, requirements: val };
        }
      }

      return next;
    };

    if (
      path.startsWith('crmData.') &&
      !isDirectTitleEdit &&
      !isDirectDescEdit &&
      baseLeadSnapshot &&
      isPropertyRecord(baseLeadSnapshot)
    ) {
      const simulatedNext = applyCrmPathToLead(baseLeadSnapshot);
      const cachedRule = automationSettingsService.getCachedTitleRule(tenant?.id);
      const synced = buildSyncedTitleAndDescription({
        prevLead: baseLeadSnapshot,
        nextLead: simulatedNext,
        titleRule: cachedRule,
      });
      syncedAutoSource = synced.updatedAutomationSource;
      if (synced.titleChanged && synced.title) {
        syncedTitleResult = synced.title;
      }
      if (synced.descriptionChanged) {
        syncedDescResult = synced.description;
      }
    }

    // Optimistic update for immediate visual feedback
    if (path.startsWith('crmData.')) {
      const updateFn = (prev: any) => {
        const next = applyCrmPathToLead(prev);
        if (!next) return prev;
        const nextExtracted = next.extractedData ? { ...next.extractedData } : {};
        if (syncedAutoSource) {
          nextExtracted.automationSource = syncedAutoSource;
        }
        if (syncedTitleResult) {
          next.title = syncedTitleResult;
          nextExtracted.originalTitle = syncedTitleResult;
          nextExtracted.crmData = {
            ...(nextExtracted.crmData || {}),
            descriere: {
              ...(nextExtracted.crmData?.descriere || {}),
              titlu: syncedTitleResult,
            },
          };
          if (nextExtracted.presentationSections && typeof nextExtracted.presentationSections === 'object') {
            nextExtracted.presentationSections = {
              ...nextExtracted.presentationSections,
              introducere: {
                ...(nextExtracted.presentationSections.introducere || {}),
                titlu: syncedTitleResult,
              },
            };
          }
          if (next.criteriiFormular && typeof next.criteriiFormular === 'object') {
            next.criteriiFormular = { ...next.criteriiFormular, propertyTitle: syncedTitleResult };
          }
        }
        if (syncedDescResult !== null) {
          next.requirements = syncedDescResult;
          nextExtracted.originalDescription = syncedDescResult;
          nextExtracted.markdownMarketing = syncedDescResult;
          nextExtracted.summary = syncedDescResult.slice(0, 300);
          nextExtracted.crmData = {
            ...(nextExtracted.crmData || {}),
            descriere: {
              ...(nextExtracted.crmData?.descriere || {}),
              continut: syncedDescResult,
            },
          };
          if (nextExtracted.presentationSections && typeof nextExtracted.presentationSections === 'object') {
            nextExtracted.presentationSections = {
              ...nextExtracted.presentationSections,
              introducere: {
                ...(nextExtracted.presentationSections.introducere || {}),
                summary: syncedDescResult,
              },
            };
          }
          if (next.criteriiFormular && typeof next.criteriiFormular === 'object') {
            next.criteriiFormular = { ...next.criteriiFormular, requirements: syncedDescResult };
          }
        }
        next.extractedData = nextExtracted;
        return next;
      };

      setSelectedLead(prev => prev?.id === leadId ? updateFn(prev) : prev);
      setLeads(prev => prev.map(l => l.id === leadId ? updateFn(l) : l));
      if (syncedTitleResult) {
        setEditedTitle(syncedTitleResult);
      }
    }

    try {
      const atomicPatch: Record<string, any> = {
        [`extractedData.${path}`]: val,
      };
      if (path === 'crmData.detaliiGenerale.categoria') {
        atomicPatch.categoria = val;
      } else if (path === 'crmData.detaliiGenerale.tranzactie') {
        atomicPatch.transactionType = val;
      } else if (path === 'crmData.caracteristici.detalii.etaj') {
        atomicPatch.floor = String(val ?? '');
      } else if (path === 'crmData.caracteristici.detalii.totalEtaje') {
        atomicPatch.totalFloors = String(val ?? '');
      } else if (path === 'crmData.caracteristici.detalii.camere') {
        atomicPatch.rooms = String(val ?? '');
      } else if (path === 'crmData.caracteristici.detalii.bai') {
        atomicPatch.baths = String(val ?? '');
      } else if (path === 'crmData.caracteristici.detalii.compartimentare') {
        atomicPatch.compartimentare = String(val ?? '');
      } else if (path === 'crmData.caracteristici.suprafete.utila') {
        const num = parseFloat(String(val ?? '').replace(',', '.'));
        if (Number.isFinite(num) && num > 0) atomicPatch.usefulArea = num;
      } else if (path === 'crmData.pret.detalii.pret') {
        atomicPatch.price = String(val ?? '');
      }
      if (isDirectTitleEdit) {
        atomicPatch.title = val;
        atomicPatch['extractedData.originalTitle'] = val;
        atomicPatch['extractedData.titleManuallyEdited'] = true;
        atomicPatch['extractedData.presentationSections.introducere.titlu'] = val;
      }
      if (isDirectDescEdit) {
        atomicPatch['extractedData.originalDescription'] = val;
        atomicPatch['extractedData.markdownMarketing'] = val;
        atomicPatch['extractedData.descriptionManuallyEdited'] = true;
        atomicPatch['extractedData.presentationSections.introducere.summary'] = val;
        atomicPatch.requirements = val;
      }
      if (syncedAutoSource) {
        atomicPatch['extractedData.automationSource'] = syncedAutoSource;
        atomicPatch['extractedData.titleManuallyEdited'] = Boolean(baseLeadSnapshot?.extractedData?.titleManuallyEdited);
        atomicPatch['extractedData.descriptionManuallyEdited'] = Boolean(baseLeadSnapshot?.extractedData?.descriptionManuallyEdited);
      }
      if (syncedTitleResult) {
        atomicPatch.title = syncedTitleResult;
        atomicPatch['extractedData.originalTitle'] = syncedTitleResult;
        atomicPatch['extractedData.crmData.descriere.titlu'] = syncedTitleResult;
        atomicPatch['extractedData.presentationSections.introducere.titlu'] = syncedTitleResult;
        if (baseLeadSnapshot?.criteriiFormular && typeof baseLeadSnapshot.criteriiFormular === 'object') {
          atomicPatch['criteriiFormular.propertyTitle'] = syncedTitleResult;
        }
      }
      if (syncedDescResult !== null) {
        atomicPatch['extractedData.crmData.descriere.continut'] = syncedDescResult;
        atomicPatch['extractedData.originalDescription'] = syncedDescResult;
        atomicPatch['extractedData.markdownMarketing'] = syncedDescResult;
        atomicPatch['extractedData.summary'] = syncedDescResult.slice(0, 300);
        atomicPatch['extractedData.presentationSections.introducere.summary'] = syncedDescResult;
        atomicPatch.requirements = syncedDescResult;
        if (baseLeadSnapshot?.criteriiFormular && typeof baseLeadSnapshot.criteriiFormular === 'object') {
          atomicPatch['criteriiFormular.requirements'] = syncedDescResult;
        }
      }
      const persisted = await leadsService.updateLeadData(leadId, atomicPatch as Partial<Lead>);
      if (persisted) {
        await publishPublicShareSnapshot(
          { ...persisted, isSummary: false },
          { tenantId: (persisted as any)?.tenantId || tenant?.id, force: true }
        );
      }
    } catch (e) {
      console.error('[Home] Firestore write failed:', e);
      // Optional: Rollback if needed, but usually next Firestore sync handles it
    }
  }, [tenant?.id, selectedLead, leads]);

  useEffect(() => {
    if (user) {
      void automationSettingsService.fetchTitleRule().catch(() => {});
    }
  }, [user]);

  // Single-pass O(N) submenu tab counts & new-item indicators for Lead-uri
  const leadStatusTabItems = useMemo(() => {
    const countsByStatus: Record<string, number> = {};
    const hasNewByStatus: Record<string, boolean> = {};

    for (const lead of leads) {
      if (!isClientLeadRecord(lead)) continue;
      if (!matchesLeadAgentFilter(lead, selectedLeadAgentOption)) continue;
      if (getRecordTransactionSection(lead) !== activeTransactionSection) continue;

      const statusId = getLeadPipelineStatus(lead);
      countsByStatus[statusId] = (countsByStatus[statusId] || 0) + 1;

      if (statusId !== activeLeadStatusTab && !hasNewByStatus[statusId]) {
        const visitKey = `${activeTransactionSection}:lead:${statusId}`;
        const itemTime =
          getTimestampMs(lead.lastMovedAt) ||
          getTimestampMs(lead.updatedAt) ||
          getTimestampMs(lead.createdAt);
        if (itemTime > (lastVisitedTimes[visitKey] || 0)) {
          hasNewByStatus[statusId] = true;
        }
      }
    }

    return LEAD_PIPELINE_STATUSES.map((tab) => ({
      id: tab.id,
      label: tab.label,
      count: countsByStatus[tab.id] || 0,
      hasIndicator: Boolean(hasNewByStatus[tab.id]),
    }));
  }, [leads, selectedLeadAgentOption, activeTransactionSection, activeLeadStatusTab, lastVisitedTimes]);

  // Single-pass O(N) submenu tab counts & new-item indicators for Cereri
  const cerereStatusTabItems = useMemo(() => {
    const countsByStatus: Record<string, number> = {};
    const hasNewByStatus: Record<string, boolean> = {};

    for (const lead of leads) {
      if (!isCerereRecord(lead) || getLeadRole(lead) === 'Proprietar') continue;
      if (!matchesLeadAgentFilter(lead, selectedCerereAgentOption)) continue;
      if (getRecordTransactionSection(lead) !== activeTransactionSection) continue;

      const statusId = getLeadPipelineStatus(lead);
      countsByStatus[statusId] = (countsByStatus[statusId] || 0) + 1;

      if (statusId !== activeCerereStatusTab && !hasNewByStatus[statusId]) {
        const visitKey = `${activeTransactionSection}:cerere:${statusId}`;
        const itemTime =
          getTimestampMs(lead.lastMovedAt) ||
          getTimestampMs(lead.updatedAt) ||
          getTimestampMs(lead.createdAt);
        if (itemTime > (lastVisitedTimes[visitKey] || 0)) {
          hasNewByStatus[statusId] = true;
        }
      }
    }

    return LEAD_PIPELINE_STATUSES.map((tab) => ({
      id: tab.id,
      label: tab.label,
      count: countsByStatus[tab.id] || 0,
      hasIndicator: Boolean(hasNewByStatus[tab.id]),
    }));
  }, [leads, selectedCerereAgentOption, activeTransactionSection, activeCerereStatusTab, lastVisitedTimes]);

  // Single-pass O(N) submenu tab counts & new-item indicators for Proprietăți
  const propertyStageTabItems = useMemo(() => {
    const countsByStage: Record<string, number> = {};
    const hasNewByStage: Record<string, boolean> = {};

    for (const lead of leads) {
      if (!isPropertyRecord(lead)) continue;
      if (getRecordTransactionSection(lead) !== activeTransactionSection) continue;

      const stageId = getPropertyStage(lead);
      countsByStage[stageId] = (countsByStage[stageId] || 0) + 1;

      if (stageId !== activePropertyStageTab && !hasNewByStage[stageId]) {
        const visitKey = `${activeTransactionSection}:prop:${stageId}`;
        const itemTime =
          getTimestampMs(lead.lastMovedAt) ||
          getTimestampMs(lead.updatedAt) ||
          getTimestampMs(lead.createdAt);
        if (itemTime > (lastVisitedTimes[visitKey] || 0)) {
          hasNewByStage[stageId] = true;
        }
      }
    }

    return PROPERTY_STAGE_TABS.map((tab) => ({
      id: tab.id,
      label: tab.label,
      count: countsByStage[tab.id] || 0,
      hasIndicator: Boolean(hasNewByStage[tab.id]),
    }));
  }, [leads, activeTransactionSection, activePropertyStageTab, lastVisitedTimes]);

  const groupedLeads = React.useMemo(() => {
    const filtered = leads
      .filter(lead => {
        if (getRecordTransactionSection(lead) !== activeTransactionSection) return false;
        if (activeSidebarItem === 'Lead-uri') {
          if (!isClientLeadRecord(lead)) return false;
          if (!matchesLeadAgentFilter(lead, selectedLeadAgentOption)) return false;
          return getLeadPipelineStatus(lead) === activeLeadStatusTab;
        }
        if (activeSidebarItem === 'Cereri') {
          if (!isCerereRecord(lead) || getLeadRole(lead) === 'Proprietar') return false;
          if (!matchesLeadAgentFilter(lead, selectedCerereAgentOption)) return false;
          return getLeadPipelineStatus(lead) === activeCerereStatusTab;
        }
        if (!isPropertyRecord(lead)) return false;
        return getPropertyStage(lead) === activePropertyStageTab;
      })
      .filter(lead => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase().trim();
        const titleMatch = (lead.title || "").toLowerCase().includes(q);
        const zoneMatch = (lead.zone || "").toLowerCase().includes(q);
        const priceMatch = (lead.price || "").toLowerCase().includes(q);
        const nameMatch = (lead.ownerName || "").toLowerCase().includes(q);
        const phoneMatch = (lead.ownerPhone || "").toLowerCase().includes(q);
        const idMatch = (lead.propertyId || lead.id || "").toLowerCase().includes(q);
        const catMatch = (lead.categoria || "").toLowerCase().includes(q);
        const notesMatch = (lead.notes || "").toLowerCase().includes(q);
        const urlMatch = (lead.url || "").toLowerCase().includes(q);
        return titleMatch || zoneMatch || priceMatch || nameMatch || phoneMatch || idMatch || catMatch || notesMatch || urlMatch;
      })
      .filter(lead => {
        if (hasActiveOlxFilters(activeFilters)) {
          return matchesOlxLeadFilter(lead, activeFilters);
        }
        return true;
      });

    const sorted = [...filtered].sort((a, b) => {
      if (sortOption === 'newest') {
        const timeA = a.updatedAt?.toMillis?.() || 0;
        const timeB = b.updatedAt?.toMillis?.() || 0;
        return timeB - timeA;
      }
      if (sortOption === 'oldest') {
        const timeA = a.updatedAt?.toMillis?.() || 0;
        const timeB = b.updatedAt?.toMillis?.() || 0;
        return timeA - timeB;
      }
      if (sortOption === 'expensive') {
        return parsePrice(b.price) - parsePrice(a.price);
      }
      if (sortOption === 'cheap') {
        return parsePrice(a.price) - parsePrice(b.price);
      }
      return 0;
    });

    const groups: { [key: string]: Lead[] } = {};
    
    sorted.forEach(lead => {
      let groupKey = "";
      if (sortOption === 'newest' || sortOption === 'oldest') {
        groupKey = formatDateGroup(lead.updatedAt);
      } else {
        groupKey = getPriceRange(parsePrice(lead.price));
      }

      if (!groups[groupKey]) {
        groups[groupKey] = [];
      }
      groups[groupKey].push(lead);
    });

    return groups;
  }, [leads, activeSidebarItem, activeTransactionSection, activeLeadStatusTab, activeCerereStatusTab, activePropertyStageTab, sortOption, searchQuery, activeFilters, selectedLeadAgentOption, selectedCerereAgentOption]);

  const handleLeadClick = React.useCallback((lead: Lead) => {
    closingDetailRouteRef.current = false;
    const recordTx = getRecordTransactionSection(lead);

    if (isCerereRecord(lead)) {
      if (!canAccessCrmSection(tenantContext?.role, "Cereri")) {
        toast.error("Rolul dumneavoastră nu are acces la secțiunea Cereri.");
        return;
      }
      setActiveTransactionSection(recordTx);
      setActiveSidebarItem("Cereri");
      setSelectedLead(lead);
      setIsEditingDetails(false);
      if (lead.id) {
        navigate(`/cereri/${lead.id}`);
      }
      return;
    }

    if (isClientLeadRecord(lead)) {
      if (!canAccessCrmSection(tenantContext?.role, "Lead-uri")) {
        toast.error("Rolul dumneavoastră nu are acces la secțiunea Lead-uri.");
        return;
      }
      setActiveTransactionSection(recordTx);
      setActiveSidebarItem("Lead-uri");
      setSelectedLead(lead);
      setIsEditingDetails(false);
      if (lead.id) {
        navigate(`/leads/${lead.id}`);
      }
      return;
    }

    if (!canAccessCrmSection(tenantContext?.role, "Proprietati")) {
      toast.error("Rolul dumneavoastră nu are acces la secțiunea Proprietăți.");
      return;
    }

    setActiveTransactionSection(recordTx);
    setActiveSidebarItem("Proprietati");
    setSelectedLead(lead);
    setEditedName(lead.ownerName || "");
    setEditedPhone(lead.ownerPhone || "");
    setEditedPropertyId(lead.propertyId || "");
    setEditedTitle(lead.title || "");
    setEditedZone(lead.zone || "");
    setEditedPrice(lead.price || "");
    setEditedTransactionType(lead.transactionType || "Vânzare");
    setEditedCategoria(lead.categoria || "");
    setIsEditingDetails(false);
    if (lead.id) {
      navigate(`/proprietati/${lead.id}`);
    } else if (location.pathname !== "/") {
      skipRouteClearRef.current = true;
      navigate("/");
    }
  }, [location.pathname, navigate, tenantContext?.role]);

  const activeSubTabKey =
    activeSidebarItem === "Lead-uri"
      ? `${activeTransactionSection}:lead:${activeLeadStatusTab}`
      : activeSidebarItem === "Cereri"
        ? `${activeTransactionSection}:cerere:${activeCerereStatusTab}`
        : `${activeTransactionSection}:prop:${activePropertyStageTab}`;

  useEffect(() => {
    setLastVisitedTimes(prev => {
      const updated = { ...prev, [activeSubTabKey]: Date.now() };
      localStorage.setItem('lastVisited_tabs', JSON.stringify(updated));
      return updated;
    });
  }, [activeSubTabKey, leads]);

  useEffect(() => {
    const checkAutoArchive = async () => {
      const thirtyOneDaysAgo = new Date();
      thirtyOneDaysAgo.setDate(thirtyOneDaysAgo.getDate() - 31);

      const toArchive = leads.filter(lead => {
        if (!isPropertyRecord(lead)) return false;
        if (
          lead.status === 'Arhiva' ||
          lead.status === 'Arhivate' ||
          lead.status === 'Convertite' ||
          lead.status === 'Pierdute' ||
          lead.status === 'Sterse'
        ) return false;
        
        // Ensure we have valid timestamps before checking age
        // serverTimestamp() returns null or a FieldValue proxy initially in local state
        if (!lead.createdAt && !lead.updatedAt) return false;

        // Use createdAt as requested by user. Fallback to updatedAt if missing.
        let effectiveDate: Date | null = null;
        
        if (lead.createdAt) {
          if (lead.createdAt.toDate) effectiveDate = lead.createdAt.toDate();
          else if (typeof lead.createdAt.toMillis === 'function') effectiveDate = new Date(lead.createdAt.toMillis());
          else if (lead.createdAt instanceof Date) effectiveDate = lead.createdAt;
          else if (typeof lead.createdAt === 'string' || typeof lead.createdAt === 'number') effectiveDate = new Date(lead.createdAt);
        }
        
        if (!effectiveDate && lead.updatedAt) {
          if (lead.updatedAt.toDate) effectiveDate = lead.updatedAt.toDate();
          else if (typeof lead.updatedAt.toMillis === 'function') effectiveDate = new Date(lead.updatedAt.toMillis());
          else if (lead.updatedAt instanceof Date) effectiveDate = lead.updatedAt;
          else if (typeof lead.updatedAt === 'string' || typeof lead.updatedAt === 'number') effectiveDate = new Date(lead.updatedAt);
        }

        // If date is still invalid or null, skip (it's likely a pending server timestamp)
        if (!effectiveDate || isNaN(effectiveDate.getTime())) return false;

        return effectiveDate < thirtyOneDaysAgo;
      });

      for (const lead of toArchive) {
        try {
          await leadsService.updateLeadStatus(lead.id!, 'Arhivate');
          toast.success(`Proprietatea "${lead.title}" a fost mutată automat în Arhivate după 31 de zile.`);
        } catch (e) {
          console.error("Auto-archive failed for", lead.id, e);
        }
      }
    };

    if (leads.length > 0) {
      checkAutoArchive();
    }
  }, [leads]);

  useEffect(() => {
    if (user) {
      const unsubLeads = leadsService.subscribeToLeads((updatedLeads) => {
        setLeads(updatedLeads);
      });
      const unsubContacts = contactsService.subscribeToContacts((updatedContacts) => {
        setContacts(updatedContacts);
      });
      const unsubPersonal = staffService.subscribeToStaff((updatedPersonal) => {
        setPersonal(updatedPersonal);
      });
      const unsubNotifications = notificationsService.getNotifications((updatedNotifications) => {
        setNotifications(updatedNotifications);
      });
      const unsubContractTemplates = contractsService.subscribeTemplates((updatedTemplates) => {
        setContractTemplates(updatedTemplates);
      });
      const unsubGeneratedContracts = contractsService.subscribeGeneratedContracts((updatedContracts) => {
        setGeneratedContracts(updatedContracts);
      });
      return () => {
        unsubLeads();
        unsubContacts();
        unsubPersonal();
        unsubNotifications();
        unsubContractTemplates();
        unsubGeneratedContracts();
      };
    } else {
      setLeads([]);
      setContacts([]);
      setPersonal([]);
      setContractTemplates([]);
      setGeneratedContracts([]);
    }
  }, [user]);

  // Phase 6: Background agency market auto-matching is executed exclusively by the backend
  // Cloud Scheduler worker (/internal/workers/agency-market-auto-import) with fenced leases.

  const selectedLeadIdRef = useRef<string | undefined>(selectedLead?.id);
  selectedLeadIdRef.current = selectedLead?.id;

  useEffect(() => {
    const leadMatch = matchPath("/leads/:id", location.pathname);
    const cerereMatch = matchPath("/cereri/:id", location.pathname);
    const propertyMatch = matchPath("/proprietati/:id", location.pathname);
    const targetId = leadMatch?.params?.id || cerereMatch?.params?.id || propertyMatch?.params?.id;

    if (targetId) {
      if (closingDetailRouteRef.current) {
        prevPathnameRef.current = location.pathname;
        return;
      }

      if (leadMatch) {
        if (!canAccessCrmSection(tenantContext?.role, "Lead-uri")) {
          setSelectedLead(null);
          setActiveSidebarItem(getDefaultAllowedCrmSection(tenantContext?.role));
          navigate("/", { replace: true });
          return;
        }
        setActiveSidebarItem("Lead-uri");
      } else if (cerereMatch) {
        if (!canAccessCrmSection(tenantContext?.role, "Cereri")) {
          setSelectedLead(null);
          setActiveSidebarItem(getDefaultAllowedCrmSection(tenantContext?.role));
          navigate("/", { replace: true });
          return;
        }
        setActiveSidebarItem("Cereri");
      } else if (propertyMatch) {
        if (!canAccessCrmSection(tenantContext?.role, "Proprietati")) {
          setSelectedLead(null);
          setActiveSidebarItem(getDefaultAllowedCrmSection(tenantContext?.role));
          navigate("/", { replace: true });
          return;
        }
        setActiveSidebarItem("Proprietati");
      }

      const found = leads.find((l) => l.id === targetId);
      if (found) {
        setActiveTransactionSection(getRecordTransactionSection(found));
        if (selectedLeadIdRef.current !== found.id) {
          setSelectedLead(found);
          setIsEditingDetails(false);
        }
      } else if (user) {
        let cancelled = false;
        void leadsService.getLead(targetId).then((fetched) => {
          if (!cancelled && fetched && !closingDetailRouteRef.current) {
            setActiveTransactionSection(getRecordTransactionSection(fetched));
            setSelectedLead(fetched);
            setIsEditingDetails(false);
          }
        });
        return () => {
          cancelled = true;
        };
      }
    } else {
      closingDetailRouteRef.current = false;
      if (skipRouteClearRef.current) {
        skipRouteClearRef.current = false;
      } else if (
        location.pathname === "/" &&
        (prevPathnameRef.current.startsWith("/leads/") ||
          prevPathnameRef.current.startsWith("/cereri/") ||
          prevPathnameRef.current.startsWith("/proprietati/"))
      ) {
        setSelectedLead(null);
        setIsEditingDetails(false);
      }
    }

    prevPathnameRef.current = location.pathname;
  }, [location.pathname, leads, user, tenantContext?.role, navigate]);

  // Phase 2: Lazy canonical full-document hydration when opening a slim summary lead in detail view
  useEffect(() => {
    if (!selectedLead?.id || !isSummaryLeadRecord(selectedLead)) return;
    let cancelled = false;
    const targetId = selectedLead.id;
    void leadsService.getLead(targetId).then((canonical) => {
      if (cancelled || !canonical) return;
      setSelectedLead((prev) => (prev && prev.id === targetId ? { ...prev, ...canonical, isSummary: false } : prev));
    });
    return () => {
      cancelled = true;
    };
  }, [selectedLead?.id, selectedLead?.isSummary]);

  // Phase 2: Lazy canonical hydration when opening Quick View modal on a slim summary lead
  useEffect(() => {
    if (!isQuickViewOpen || !selectedQuickViewLead?.id || !isSummaryLeadRecord(selectedQuickViewLead)) return;
    let cancelled = false;
    const targetId = selectedQuickViewLead.id;
    void leadsService.getLead(targetId).then((canonical) => {
      if (cancelled || !canonical) return;
      setSelectedQuickViewLead((prev) =>
        prev && prev.id === targetId ? { ...prev, ...canonical, isSummary: false } : prev
      );
    });
    return () => {
      cancelled = true;
    };
  }, [isQuickViewOpen, selectedQuickViewLead?.id, selectedQuickViewLead?.isSummary]);

  useEffect(() => {
    if (selectedLead && leads.length > 0) {
      const currentLead = leads.find(l => l.id === selectedLead.id);
      if (currentLead) {
        // Skip sync if we just did an optimistic update on this lead in the last 10 seconds
        // Increased from 5s to 10s to be very safe against slow Firestore propagation
        if (lastOptimisticUpdate.current?.id === selectedLead.id && (Date.now() - lastOptimisticUpdate.current.time < 10000)) {
          // Still check if it's the SAME lead ID, if not, we should probably allow sync
          return;
        }

        // Phase 2 guard: never clobber a hydrated canonical selectedLead with a slim summary projection.
        // Merge updated summary metadata cleanly and re-hydrate canonical doc if docVersion advanced.
        if (isSummaryLeadRecord(currentLead) && !isSummaryLeadRecord(selectedLead)) {
          const summaryChanged =
            currentLead.status !== selectedLead.status ||
            currentLead.price !== selectedLead.price ||
            currentLead.title !== selectedLead.title ||
            currentLead.zone !== selectedLead.zone ||
            currentLead.ownerName !== selectedLead.ownerName ||
            currentLead.ownerPhone !== selectedLead.ownerPhone ||
            currentLead.propertyId !== selectedLead.propertyId ||
            (Number(currentLead.docVersion || 0) > Number(selectedLead.docVersion || 0));

          if (summaryChanged) {
            const versionAdvanced =
              Number(currentLead.docVersion || 0) > Number(selectedLead.docVersion || 0);
            setSelectedLead((prev) =>
              prev && prev.id === currentLead.id
                ? {
                    ...prev,
                    status: currentLead.status,
                    price: currentLead.price,
                    title: currentLead.title,
                    zone: currentLead.zone,
                    ownerName: currentLead.ownerName,
                    ownerPhone: currentLead.ownerPhone,
                    propertyId: currentLead.propertyId || prev.propertyId,
                    docVersion: currentLead.docVersion ?? prev.docVersion,
                    updatedAt: currentLead.updatedAt ?? prev.updatedAt,
                    lastMovedAt: currentLead.lastMovedAt ?? prev.lastMovedAt,
                  }
                : prev
            );
            if (versionAdvanced && currentLead.id) {
              const targetId = currentLead.id;
              void leadsService.getLead(targetId).then((canonical) => {
                if (canonical) {
                  setSelectedLead((prev) =>
                    prev && prev.id === targetId ? { ...prev, ...canonical, isSummary: false } : prev
                  );
                }
              });
            }
          }
          return;
        }

        // Simple comparison of stable fields to avoid Timestamp serialization mismatches
        const leadCompare = { ...currentLead, createdAt: null, updatedAt: null, lastMovedAt: null };
        const selectedCompare = { ...selectedLead, createdAt: null, updatedAt: null, lastMovedAt: null };
        
        if (JSON.stringify(leadCompare) !== JSON.stringify(selectedCompare)) {
          setSelectedLead(currentLead);
          if (!isEditingDetails) {
            setEditedName(currentLead.ownerName || "");
            setEditedPhone(currentLead.ownerPhone || "");
            setEditedPropertyId(currentLead.propertyId || "");
            setEditedTitle(currentLead.title || "");
            setEditedZone(currentLead.zone || "");
            setEditedPrice(currentLead.price || "");
            setEditedTransactionType(currentLead.transactionType || "Vânzare");
            setEditedCategoria(currentLead.categoria || "");
          }
        }
      }
    }
  }, [leads, selectedLead?.id]);

  const handleLogin = async () => {
    try {
      setLoginError(null);
      await loginWithGoogle();
    } catch (error: any) {
      console.error("Login failed:", error);
      setLoginError(error?.message || String(error));
    }
  };

  if (authLoading || isTenantLoading) {
    return (
      <div className="min-h-screen bg-[#f9fafb] flex flex-col items-center justify-center p-6 select-none">
        <div className="flex flex-col items-center">
          <div className="w-12 h-12 rounded-lg bg-white border border-gray-200 flex items-center justify-center mb-4 shadow-2xs">
            <span className="font-title text-2xl font-semibold tracking-tight text-[#051D35]">
              b<span className="text-[#BE9662]">.</span>
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-700 mb-1">
            <Loader2 size={15} className="animate-spin text-[#BE9662]" />
            <span>Se inițializează brokr...</span>
          </div>
          <p className="text-[11px] text-gray-400 font-medium">Sistem CRM & Extracție Date Imobiliare</p>
        </div>
      </div>
    );
  }

  if (isAccessDenied && user) {
    return (
      <div className="min-h-screen bg-[#f9fafb] flex flex-col items-center justify-center p-6 text-center select-none">
        <div className="w-full max-w-sm bg-white border border-gray-200 rounded-lg p-8 shadow-sm flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center mb-5 text-red-600 shadow-2xs">
            <ShieldAlert size={28} />
          </div>
          <h2 className="font-title text-xl font-semibold tracking-tight text-gray-900 mb-2">
            Acces Restricționat
          </h2>
          <p className="text-xs text-gray-600 leading-relaxed mb-6 font-normal">
            {accessDeniedReason || "Nu aveți calitatea de membru activ în această agenție."}
          </p>
          <motion.button
            whileTap={{ scale: 0.98 }}
            onClick={() => logout()}
            className="w-full h-10 bg-[#051D35] hover:bg-[#0a2b4a] text-white transition-colors rounded-md font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
          >
            Deconectare / Schimbă contul
          </motion.button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#f9fafb] flex flex-col items-center justify-center p-6 text-center select-none">
        <div className="w-full max-w-sm bg-white border border-gray-200 rounded-lg p-8 shadow-sm flex flex-col items-center text-center">
          {/* Logo Badge */}
          <div className="w-14 h-14 rounded-lg bg-[#051D35]/5 border border-[#051D35]/15 flex items-center justify-center mb-5 text-[#BE9662] shadow-2xs">
            <Zap size={28} fill="currentColor" />
          </div>

          {/* Heading */}
          <div className="mb-6">
            <h1 className="font-title text-3xl font-semibold tracking-tight text-gray-900">
              brokr<span className="ml-[-1px] text-[#BE9662]">.</span>
            </h1>
            <p className="mt-2 text-xs text-gray-500 font-normal max-w-xs mx-auto leading-relaxed">
              Extracție de date imobiliare asistată de AI și gestiune de portofoliu.
            </p>
          </div>

          {/* Login Button */}
          <motion.button
            whileTap={{ scale: 0.98 }}
            onClick={handleLogin}
            className="w-full h-10 bg-[#051D35] hover:bg-[#0a2b4a] text-white transition-colors rounded-md font-semibold text-xs flex items-center justify-center gap-3 shadow-2xs cursor-pointer"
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

          {/* Login Error / Configuration Assistant */}
          {loginError && (
            <div className="mt-6 p-4 bg-red-50/70 border border-red-200 rounded-lg text-left w-full text-xs text-red-800">
              {loginError.includes("auth/configuration-not-found") ? (
                <>
                  <h3 className="font-title font-semibold text-red-900 mb-2 text-xs">Eroare de configurare Firebase</h3>
                  <p className="mb-2 text-red-700 leading-relaxed text-[11px]">
                    Furnizorul <strong>Google Sign-In</strong> nu este activat în proiectul Firebase <strong>brokr-42038</strong>.
                  </p>
                  <ol className="list-decimal pl-4 space-y-1 text-red-700 text-[11px]">
                    <li>
                      Accesați:{" "}
                      <a
                        href="https://console.firebase.google.com/project/brokr-42038/authentication"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline font-semibold text-red-600 hover:text-red-950"
                      >
                        Consola Firebase Auth
                      </a>
                    </li>
                    <li>Activați furnizorul <strong>Google</strong> în tab-ul Sign-in method.</li>
                    <li>Reveniți și reîncercați autentificarea.</li>
                  </ol>
                </>
              ) : loginError.includes("auth/unauthorized-domain") ? (
                <>
                  <h3 className="font-title font-semibold text-red-900 mb-1 text-xs">Domeniu neautorizat (Unauthorized Domain)</h3>
                  <p className="mb-2 text-red-700 text-[11px] leading-relaxed">
                    Adăugați domeniul curent în lista <strong>Authorized domains</strong> din Firebase:
                  </p>
                  <div className="space-y-2 text-[11px] text-red-900 mb-2 tabular-nums">
                    <div className="flex justify-between items-center bg-white px-2 py-2 rounded-md border border-gray-200">
                      <span className="font-normal truncate">{window.location.hostname}</span>
                      <button
                        onClick={() => handleCopyDomain(window.location.hostname)}
                        className="p-1 hover:bg-gray-100 rounded text-gray-500 hover:text-gray-900"
                        title="Copiază"
                      >
                        {copiedDomain === window.location.hostname ? (
                          <Check size={13} className="text-emerald-600 font-semibold" />
                        ) : (
                          <Copy size={13} />
                        )}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <h3 className="font-title font-semibold text-red-900 mb-1 text-xs">Eroare la autentificare</h3>
                  <p className="text-red-700 text-[11px]">{loginError}</p>
                </>
              )}
            </div>
          )}

          {/* Card footer */}
          <div className="mt-6 pt-5 border-t border-gray-100 w-full flex items-center justify-between text-[11px] text-gray-400">
            <span>Securizat prin Google Identity</span>
            <span className="text-[10px] tabular-nums">v2.4</span>
          </div>
        </div>
      </div>
    );
  }

  const updateDescriptionId = (text: string, newId: string): string => {
    if (!text) return "";
    const lines = text.split("\n");
    const updatedLines = lines.map(line => {
      const trimmed = line.trim();
      if (trimmed.startsWith("📌 ID Proprietate:")) {
        return `📌 ID Proprietate: ${newId}`;
      }
      if (trimmed.startsWith("📌 ID")) {
        return `📌 ID ${newId}`;
      }
      return line;
    });
    return updatedLines.join("\n");
  };

  const handleSaveDetails = async () => {
    if (!selectedLead?.id) return;
    try {
      const trimmedEditedTitle = (editedTitle || "").trim();
      const titleChanged = Boolean(
        trimmedEditedTitle && trimmedEditedTitle !== String(selectedLead.title || "").trim()
      );
      let updatedExtractedData: any = undefined;
      let resolvedFinalTitle = editedTitle;
      let resolvedFinalDescription: string | null = null;
      if (selectedLead.extractedData || titleChanged || isPropertyRecord(selectedLead)) {
        updatedExtractedData = selectedLead.extractedData
          ? JSON.parse(JSON.stringify(selectedLead.extractedData))
          : {};
        if (updatedExtractedData.crmData) {
          updatedExtractedData.crmData.detaliiGenerale = {
            ...(updatedExtractedData.crmData.detaliiGenerale || {}),
            tranzactie: editedTransactionType,
            categoria: editedCategoria,
            localizare: {
              ...(updatedExtractedData.crmData.detaliiGenerale?.localizare || {}),
              zona: editedZone,
            },
          };
          updatedExtractedData.crmData.pret = {
            ...(updatedExtractedData.crmData.pret || {}),
            detalii: {
              ...(updatedExtractedData.crmData.pret?.detalii || {}),
              pret: editedPrice,
            },
          };
        }
        if (updatedExtractedData.presentationSections?.tranzactie) {
          updatedExtractedData.presentationSections = {
            ...updatedExtractedData.presentationSections,
            tranzactie: {
              ...updatedExtractedData.presentationSections.tranzactie,
              "Preț": editedPrice,
            },
          };
        }

        if (isPropertyRecord(selectedLead)) {
          const cachedRule = automationSettingsService.getCachedTitleRule(tenant?.id);
          const simulatedNext = {
            ...selectedLead,
            propertyId: editedPropertyId,
            title: trimmedEditedTitle || selectedLead.title,
            zone: editedZone,
            zoneList: editedZone ? [editedZone] : [],
            price: editedPrice,
            transactionType: editedTransactionType,
            categoria: editedCategoria,
            extractedData: updatedExtractedData,
          };
          const synced = buildSyncedTitleAndDescription({
            prevLead: selectedLead,
            nextLead: simulatedNext,
            titleRule: cachedRule,
            userEditedTitleDirectly: titleChanged,
          });
          updatedExtractedData.automationSource = synced.updatedAutomationSource;
          updatedExtractedData.titleManuallyEdited = titleChanged
            ? true
            : Boolean(selectedLead.extractedData?.titleManuallyEdited);
          updatedExtractedData.descriptionManuallyEdited = Boolean(
            selectedLead.extractedData?.descriptionManuallyEdited
          );
          if (!titleChanged && synced.titleChanged && synced.title) {
            resolvedFinalTitle = synced.title;
          }
          if (synced.descriptionChanged) {
            resolvedFinalDescription = synced.description;
          }
        }

        const effectiveTitle = (resolvedFinalTitle || "").trim();
        if (effectiveTitle) {
          updatedExtractedData.originalTitle = effectiveTitle;
          if (titleChanged) {
            updatedExtractedData.titleManuallyEdited = true;
          }
          if (updatedExtractedData.olxMeta && typeof updatedExtractedData.olxMeta === "object") {
            updatedExtractedData.olxMeta = {
              ...updatedExtractedData.olxMeta,
              originalTitle: effectiveTitle,
            };
          }
          if (updatedExtractedData.presentationSections && typeof updatedExtractedData.presentationSections === "object") {
            updatedExtractedData.presentationSections = {
              ...updatedExtractedData.presentationSections,
              introducere: {
                ...(updatedExtractedData.presentationSections.introducere || {}),
                titlu: effectiveTitle,
                ...(resolvedFinalDescription !== null ? { summary: resolvedFinalDescription } : {}),
              },
            };
          }
          if (typeof updatedExtractedData.summary === "string" && updatedExtractedData.summary.trim()) {
            updatedExtractedData.summary =
              resolvedFinalDescription !== null
                ? resolvedFinalDescription.slice(0, 300)
                : updatedExtractedData.summary.replace(
                    /^((?:📌[^\n]*\n)?(?:🏡|🏢)\s*).+$/m,
                    `$1${effectiveTitle}`
                  );
          }
        }
        if (updatedExtractedData.crmData?.descriere) {
          updatedExtractedData.crmData.descriere = {
            ...updatedExtractedData.crmData.descriere,
            ...(effectiveTitle ? { titlu: effectiveTitle } : {}),
            continut: updateDescriptionId(
              resolvedFinalDescription !== null
                ? resolvedFinalDescription
                : updatedExtractedData.crmData.descriere.continut || "",
              editedPropertyId
            ),
          };
        }
        if (resolvedFinalDescription !== null) {
          updatedExtractedData.originalDescription = updateDescriptionId(resolvedFinalDescription, editedPropertyId);
          updatedExtractedData.markdownMarketing = updateDescriptionId(resolvedFinalDescription, editedPropertyId);
        } else if (updatedExtractedData.markdownMarketing) {
          updatedExtractedData.markdownMarketing = updateDescriptionId(updatedExtractedData.markdownMarketing, editedPropertyId);
        }
      }

      const effectiveFinalTitle = (resolvedFinalTitle || editedTitle || "").trim();
      const updatePayload: any = {
        ownerName: editedName,
        ownerPhone: editedPhone,
        propertyId: editedPropertyId,
        title: effectiveFinalTitle || editedTitle,
        zone: editedZone,
        price: editedPrice,
        transactionType: editedTransactionType,
        categoria: editedCategoria,
        ...(resolvedFinalDescription !== null ? { requirements: resolvedFinalDescription } : {}),
      };

      if ((effectiveFinalTitle || resolvedFinalDescription !== null) && selectedLead.criteriiFormular && typeof selectedLead.criteriiFormular === "object") {
        updatePayload.criteriiFormular = {
          ...selectedLead.criteriiFormular,
          ...(effectiveFinalTitle ? { propertyTitle: effectiveFinalTitle } : {}),
          ...(resolvedFinalDescription !== null ? { requirements: resolvedFinalDescription } : {}),
        };
      }

      if (updatedExtractedData) {
        updatePayload.extractedData = updatedExtractedData;
      }

      const persisted = await leadsService.updateLeadData(selectedLead.id, updatePayload);
      const mergedLead = {
        ...selectedLead,
        ...updatePayload,
        ...(persisted || {}),
        ...(persisted?.propertyId ? { propertyId: persisted.propertyId } : {}),
        ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
        isSummary: false,
      };

      await publishPublicShareSnapshot(mergedLead, {
        tenantId: (persisted as any)?.tenantId || tenant?.id,
        force: true,
      });

      if (effectiveFinalTitle) {
        setEditedTitle(effectiveFinalTitle);
      }

      setSelectedLead(prev => {
        if (!prev) return null;
        return { 
          ...prev, 
          ownerName: editedName, 
          ownerPhone: editedPhone,
          propertyId: persisted?.propertyId || editedPropertyId,
          title: persisted?.title || effectiveFinalTitle || editedTitle,
          zone: editedZone,
          price: editedPrice,
          transactionType: editedTransactionType,
          categoria: editedCategoria,
          ...(resolvedFinalDescription !== null ? { requirements: resolvedFinalDescription } : {}),
          ...(updatePayload.criteriiFormular ? { criteriiFormular: updatePayload.criteriiFormular } : {}),
          ...(persisted?.extractedData
            ? { extractedData: persisted.extractedData }
            : updatedExtractedData
              ? { extractedData: updatedExtractedData }
              : {})
        };
      });

      setLeads(prev => prev.map(l => {
        if (l.id === selectedLead.id) {
          return {
            ...l,
            ownerName: editedName, 
            ownerPhone: editedPhone,
            propertyId: persisted?.propertyId || editedPropertyId,
            title: persisted?.title || effectiveFinalTitle || editedTitle,
            zone: editedZone,
            price: editedPrice,
            transactionType: editedTransactionType,
            categoria: editedCategoria,
            ...(resolvedFinalDescription !== null ? { requirements: resolvedFinalDescription } : {}),
            ...(updatedExtractedData ? { extractedData: updatedExtractedData } : {})
          };
        }
        return l;
      }));

      setIsEditingDetails(false);
    } catch (error) {
      console.error("Failed to save lead details:", error);
    }
  };

  const handleCloseDetails = () => {
    if (location.pathname !== "/") {
      closingDetailRouteRef.current = true;
    }
    setIsEditingDetails(false);
    setSelectedLead(null);
    if (location.pathname !== "/") {
      navigate("/");
    }
  };

  const updateStatus = async (leadId: string, newStatus: LeadStatus) => {
    try {
      // Snapshot pre-update record so we can detect Lead -> Convertit transitions reliably
      const prevRecord =
        (selectedLead?.id === leadId ? selectedLead : undefined) ||
        leads.find((l) => l.id === leadId);
      const prevPipelineStatus = prevRecord ? getLeadPipelineStatus(prevRecord) : undefined;
      const shouldConvertLeadToCerere =
        Boolean(prevRecord) &&
        isClientLeadRecord(prevRecord) &&
        getLeadRole(prevRecord) !== 'Proprietar' &&
        newStatus === 'Convertit' &&
        prevPipelineStatus !== 'Convertit';

      // Set optimistic guard — NEVER mutate or overwrite propertyId when changing stage/status
      lastOptimisticUpdate.current = { id: leadId, time: Date.now() };

      setSelectedLead(prev => prev && prev.id === leadId ? { ...prev, status: newStatus } : prev);
      setLeads(prev => prev.map(l => l.id === leadId ? { ...l, status: newStatus } : l));
      await leadsService.updateLeadStatus(leadId, newStatus);

      if (prevRecord && isPropertyRecord({ ...prevRecord, status: newStatus })) {
        void publishPublicShareSnapshot(
          { ...prevRecord, status: newStatus, isSummary: false },
          { tenantId: (prevRecord as any)?.tenantId || tenant?.id || getActiveCrmTenantId(), force: true }
        );
      }

      // Automatically create a matching Cerere with status 'Nou' when a Lead moves to 'Convertit'
      if (shouldConvertLeadToCerere && prevRecord) {
        const alreadyHasActiveCerere = leads.some(
          (item) =>
            isCerereRecord(item) &&
            (item.sourceLeadId === leadId ||
              (prevRecord.convertedCerereId && item.id === prevRecord.convertedCerereId))
        );

        if (!alreadyHasActiveCerere && !convertingLeadIdsRef.current.has(leadId)) {
          convertingLeadIdsRef.current.add(leadId);
          try {
            const canonicalLead = isSummaryLeadRecord(prevRecord)
              ? (await leadsService.getLead(leadId)) || prevRecord
              : prevRecord;
            const cererePayload = buildCererePayloadFromLead(canonicalLead);
            const createdCerere = await leadsService.addLead(cererePayload);

            if (createdCerere) {
              setLeads((prev) =>
                prev.some((item) => item.id === createdCerere.id)
                  ? prev
                  : [createdCerere, ...prev]
              );
              if (createdCerere.id) {
                try {
                  await leadsService.updateLeadData(leadId, {
                    convertedCerereId: createdCerere.id,
                  });
                  setSelectedLead((prev) =>
                    prev && prev.id === leadId
                      ? { ...prev, convertedCerereId: createdCerere.id }
                      : prev
                  );
                  setLeads((prev) =>
                    prev.map((l) =>
                      l.id === leadId ? { ...l, convertedCerereId: createdCerere.id } : l
                    )
                  );
                } catch {
                  // Best-effort back-reference on source lead
                }
              }
              toast.success(
                createdCerere.propertyId
                  ? `Lead convertit! Cererea #${createdCerere.propertyId} a fost creată cu status Noi.`
                  : "Lead convertit! Cererea a fost creată cu status Noi."
              );
            }
          } catch (convertErr) {
            console.error("Failed to create Cerere from converted lead:", convertErr);
            toast.error("Lead-ul a fost convertit, dar crearea cererii a eșuat.");
          } finally {
            convertingLeadIdsRef.current.delete(leadId);
          }
        }
      }
    } catch (error) {
      console.error("Failed to update status:", error);
      toast.error("Eroare la actualizarea etapei.");
    }
  };

  const handleDeleteRecordById = async (leadId: string) => {
    try {
      await leadsService.deleteLead(leadId);
      setLeads(prev => prev.filter(l => l.id !== leadId));
    } catch (e) {
      console.error("Failed to delete lead:", e);
      throw e;
    }
  };

  return (
    <div className="h-full w-full flex flex-row overflow-hidden bg-gray-50">
      <Sidebar 
        activeTransactionSection={activeTransactionSection}
        activeSubItem={activeSidebarItem}
        activeContractSubTab={activeContractSubTab}
        onSelectSection={handleSelectSection}
        onSelectItem={handleSelectSidebarItem}
        onSelectContractSubTab={handleSelectContractSubTab}
        leads={leads}
        contacts={contacts}
        personal={personal}
        contractTemplatesCount={contractTemplates.length}
        generatedContractsCount={generatedContracts.length}
      />
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative">
        <Header 
          onAddClick={() => setIsModalOpen(true)} 
          onAddLeadClick={() => {
            setActiveSidebarItem('Lead-uri');
            setIsModalOpen(true);
          }}
          onAddContactClick={() => setIsContactModalOpen(true)}
          onAddClientClick={() => setIsContactModalOpen(true)}
          onAddPersonalClick={() => setActiveSidebarItem('Personal')}
          onAddStaffClick={() => setActiveSidebarItem('Personal')}
          onAddDocumentClick={() => setIsDocumentModalOpen(true)}
          onAddActivityClick={() => setIsActivityModalOpen(true)}
          onAddTourClick={() => setIsActivityModalOpen(true)}
          onNotificationsClick={() => setIsNotificationsOpen(true)} 
          onExtractionRulesClick={() => setIsExtractionRulesOpen(true)}
          onSelectLead={handleLeadClick}
          onSelectContact={(c) => {
            setSelectedContact(c);
            setActiveSidebarItem('Contacte');
          }}
          onSelectPersonal={(_p) => {
            setActiveSidebarItem('Personal');
          }}
          onSelectActivity={() => handleSelectSidebarItem('Calendar')}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        <div className="flex-1 min-h-0 relative overflow-hidden">
          {/* Layer 1: Always-mounted List View (slides left -100% when covered, pushes details right when returning) */}
          <motion.div
            initial={false}
            animate={{ x: (selectedLead || selectedContact) ? "-100%" : "0%" }}
            transition={pageSlideTransition}
            className={`absolute inset-0 w-full h-full flex flex-col bg-gray-50 overflow-hidden will-change-transform ${
              (selectedLead || selectedContact) ? "pointer-events-none" : ""
            }`}
          >
            {activeSidebarItem === 'Clienți' || activeSidebarItem === 'Contacte' ? (
              <Suspense fallback={null}>
                <ContactsView 
                  contacts={contacts}
                  staffMembers={personal}
                  onAddContactClick={() => setIsContactModalOpen(true)}
                  onContactClick={(contact) => setSelectedContact(contact)}
                  onSelectProperty={(propId) => {
                    const lead = leads.find(l => l.propertyId === propId || l.id === propId);
                    if (lead) {
                      handleLeadClick(lead);
                    }
                  }}
                />
              </Suspense>
            ) : activeSidebarItem === 'Personal' ? (
              <Suspense fallback={null}>
                <StaffView 
                  personal={personal}
                />
              </Suspense>
            ) : activeSidebarItem === 'Calendar' ? (
              <Suspense fallback={null}>
                <CalendarView
                  leads={leads}
                  contacts={contacts}
                  staffMembers={personal}
                  onAddActivityClick={(defaultDate, defaultHour) => {
                    setActivityDefaultDate(defaultDate || "");
                    setActivityDefaultHour(defaultHour || "");
                    setIsActivityModalOpen(true);
                  }}
                />
              </Suspense>
            ) : activeSidebarItem === 'Contracte' ? (
              <Suspense fallback={null}>
                {activeContractSubTab === 'Toate' ? (
                  <DocumentsOverviewView
                    templates={contractTemplates}
                    contracts={generatedContracts}
                    agencyName={tenant?.name || ""}
                    onUseContract={(tpl) => {
                      setActiveDraftContract(null);
                      setActiveUseTemplate(tpl);
                    }}
                    onGoToTemplates={() => setActiveContractSubTab('Modele')}
                    onGoToGenerated={() => setActiveContractSubTab('Documente generate')}
                    onResumeDraft={(draft) => {
                      const matchedTpl =
                        contractTemplates.find(
                          (t) => t.id === draft.templateId || t.templateCode === draft.templateCode
                        ) || {
                          id: draft.templateId,
                          templateCode: draft.templateCode,
                          name: draft.templateName,
                          documentType: draft.documentType,
                          fileName: `${draft.templateName}.docx`,
                          blocks: draft.renderedBlocks || [],
                          detectedVariables: [],
                          signatureFields: draft.signatureFields || [],
                          pageCount: draft.pageCount || 1,
                        };
                      setActiveDraftContract(draft);
                      setActiveUseTemplate(matchedTpl);
                    }}
                  />
                ) : activeContractSubTab === 'Documente generate' ? (
                  <GeneratedContractsView
                    contracts={generatedContracts}
                    agencyName={tenant?.name || ""}
                    onGoToTemplates={() => setActiveContractSubTab('Modele')}
                    onResumeDraft={(draft) => {
                      const matchedTpl =
                        contractTemplates.find(
                          (t) => t.id === draft.templateId || t.templateCode === draft.templateCode
                        ) || {
                          id: draft.templateId,
                          templateCode: draft.templateCode,
                          name: draft.templateName,
                          documentType: draft.documentType,
                          fileName: `${draft.templateName}.docx`,
                          blocks: draft.renderedBlocks || [],
                          detectedVariables: [],
                          signatureFields: draft.signatureFields || [],
                          pageCount: draft.pageCount || 1,
                        };
                      setActiveDraftContract(draft);
                      setActiveUseTemplate(matchedTpl);
                    }}
                  />
                ) : (
                  <ContractTemplatesView
                    templates={contractTemplates}
                    agencyName={tenant?.name || ""}
                    isAdmin={canManageAgencyMembersRole(tenantContext?.role)}
                    onUseContract={(tpl) => {
                      setActiveDraftContract(null);
                      setActiveUseTemplate(tpl);
                    }}
                  />
                )}
              </Suspense>
            ) : (
              <>
                {/* Top Header / Action Bar (matching Clienți style) */}
                <MolPageHeaderBar
                  icon={
                    <span className="flex items-center justify-center shrink-0">
                      {sectionHeaderInfo.icon}
                    </span>
                  }
                  title={sectionHeaderInfo.title}
                  totalCount={sectionHeaderInfo.count}
                  rightSlot={
                    <div className="flex items-center gap-3">
                      {activeSidebarItem === 'Lead-uri' && (
                        <AtmPrimaryActionButton
                          label={
                            activeTransactionSection === 'Inchiriere'
                              ? 'Adaugă Lead Închiriere'
                              : 'Adaugă Lead Vânzare'
                          }
                          onClick={() => setIsModalOpen(true)}
                        />
                      )}

                      {activeSidebarItem === 'Cereri' && (
                        <AtmPrimaryActionButton
                          label={
                            activeTransactionSection === 'Inchiriere'
                              ? 'Adaugă Cerere Închiriere'
                              : 'Adaugă Cerere Vânzare'
                          }
                          onClick={() => setIsModalOpen(true)}
                        />
                      )}

                      {(activeSidebarItem === 'Proprietati' || activeSidebarItem === 'Imobile' || activeSidebarItem === 'Proprietăți') && (
                        <AtmPrimaryActionButton
                          label={
                            activeTransactionSection === 'Inchiriere'
                              ? 'Adaugă Proprietate Închiriere'
                              : 'Adaugă Proprietate Vânzare'
                          }
                          onClick={() => setIsModalOpen(true)}
                        />
                      )}
                    </div>
                  }
                />

                {/* Sub-header Filter Tabs / Menu (same style as Clienți) */}
                <MolPageSubmenuBar surface="transparent">
                  {/* Left: Filter Tabs with counts */}
                  {activeSidebarItem === 'Lead-uri' ? (
                    <MolSubmenuTabs<LeadPipelineStatus>
                      activeId={activeLeadStatusTab}
                      onSelect={setActiveLeadStatusTab}
                      tabs={leadStatusTabItems}
                    />
                  ) : activeSidebarItem === 'Cereri' ? (
                    <MolSubmenuTabs<LeadPipelineStatus>
                      activeId={activeCerereStatusTab}
                      onSelect={setActiveCerereStatusTab}
                      tabs={cerereStatusTabItems}
                    />
                  ) : (
                    <MolSubmenuTabs<PropertyStage>
                      activeId={activePropertyStageTab}
                      onSelect={setActivePropertyStageTab}
                      tabs={propertyStageTabItems}
                    />
                  )}

                  {/* Right: Active Filter Tags (left of Filter button, with ellipsis overflow), Filter button, and Sort dropdown */}
                  <div className="flex items-center justify-end gap-2 flex-1 min-w-0">
                    <ActiveFilterTagsBar
                      tags={activeFilterTags}
                      onRemoveTag={(tag) => setActiveFilters((prev) => tag.remove(prev))}
                      onOpenDrawer={() => setIsOlxFilterOpen(true)}
                    />

                    <button
                      type="button"
                      onClick={() => setIsOlxFilterOpen((prev) => !prev)}
                      title={
                        currentFilterSection === "Proprietati"
                          ? "Filtrare proprietăți"
                          : currentFilterSection === "Cereri"
                            ? "Filtrare cereri"
                            : "Filtrare lead-uri"
                      }
                      className={`h-7 px-2.5 flex items-center justify-center gap-1.5 rounded-md border text-xs transition-colors cursor-pointer shrink-0 ${
                        isOlxFilterOpen || hasActiveOlxFilters(activeFilters)
                          ? "bg-[#051D35] text-white border-[#051D35]"
                          : "bg-gray-50 text-gray-600 border-gray-200 hover:text-[#051D35] hover:bg-gray-100"
                      }`}
                    >
                      <SlidersHorizontal size={13} />
                      <span>Filtre</span>
                      {countActiveOlxFilters(activeFilters) > 0 && (
                        <span className="text-[10px] font-semibold px-1 rounded bg-[#BE9662] text-white tabular-nums">
                          {countActiveOlxFilters(activeFilters)}
                        </span>
                      )}
                    </button>

                    <AtmViewModeSelect
                      value={activeViewMode}
                      onChange={setActiveViewMode}
                    />

                    {(activeSidebarItem === 'Lead-uri' || activeSidebarItem === 'Cereri') && (
                      <div className="relative shrink-0">
                        <Users size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                        <select
                          aria-label="Filtrează după agent"
                          title={
                            activeSidebarItem === 'Cereri'
                              ? "Filtrează cererile după agent"
                              : "Filtrează lead-urile după agent"
                          }
                          value={activeSidebarItem === 'Cereri' ? selectedCerereAgent : selectedLeadAgent}
                          onChange={(e) => {
                            if (activeSidebarItem === 'Cereri') {
                              setSelectedCerereAgent(e.target.value);
                            } else {
                              setSelectedLeadAgent(e.target.value);
                            }
                          }}
                          className={`h-7 max-w-[180px] border rounded-md pl-7 pr-6 text-xs font-normal appearance-none focus:outline-none transition-colors cursor-pointer truncate ${
                            (activeSidebarItem === 'Cereri' ? selectedCerereAgent : selectedLeadAgent) !== "all"
                              ? "bg-[#051D35]/8 border-[#051D35]/30 text-[#051D35] font-medium focus:bg-white focus:border-[#051D35]"
                              : "bg-gray-50 border-gray-200 text-gray-700 focus:bg-white focus:border-gray-400"
                          }`}
                        >
                          {leadAgentOptions.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                      </div>
                    )}

                    <div className="relative shrink-0">
                      <select
                        value={sortOption}
                        onChange={(e) => setSortOption(e.target.value as SortOption)}
                        className="h-7 bg-gray-50 border border-gray-200 rounded-md pl-3 pr-6 text-xs font-normal text-gray-700 appearance-none focus:outline-none focus:bg-white focus:border-gray-400 transition-colors cursor-pointer"
                      >
                        <option value="newest">Cele mai noi</option>
                        <option value="oldest">Cele mai vechi</option>
                        <option value="expensive">Cele mai scumpe</option>
                        <option value="cheap">Cele mai ieftine</option>
                      </select>
                      <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                    </div>
                  </div>
                </MolPageSubmenuBar>

                <OlxLeadDrawer
                  isOpen={isOlxFilterOpen}
                  mode="filter"
                  pageContext={currentFilterSection}
                  onClose={() => setIsOlxFilterOpen(false)}
                  filters={activeFilters}
                  onChange={setActiveFilters}
                  onReset={() => setActiveFilters({ ...DEFAULT_OLX_LEAD_FILTERS })}
                  searchableItems={drawerSearchableItems}
                  onSelectSearchItem={(item) => {
                    setIsOlxFilterOpen(false);
                    handleLeadClick(item);
                  }}
                />

            {/* Content */}
            <div className="flex-1 overflow-hidden relative">
              <LeadList 
                groupedLeads={groupedLeads} 
                contacts={contacts}
                onLeadClick={handleLeadClick} 
                onContactClick={(contact) => setSelectedContact(contact)}
                onQuickViewClick={(lead) => {
                  setSelectedQuickViewLead(lead);
                  setIsQuickViewOpen(true);
                }}
                quickViewLabel={activeSidebarItem === 'Lead-uri' || activeSidebarItem === 'Cereri' ? 'Vezi rapid' : 'Detalii'}
                compactTypography={activeSidebarItem === 'Lead-uri' || activeSidebarItem === 'Cereri'}
                viewMode={activeViewMode}
              />
            </div>
          </>
        )}
          </motion.div>

          {/* Layer 2: Lead / Cerere / Property Detail View */}
          <AnimatePresence initial={false}>
            {selectedLead && (
              <motion.div
                key="detail-view"
                initial={{ x: "100%" }}
                animate={{ x: selectedContact ? "-100%" : "0%" }}
                exit={{ x: "100%" }}
                transition={pageSlideTransition}
                className={`absolute inset-0 w-full h-full bg-gray-50 overflow-hidden flex flex-col z-20 will-change-transform ${
                  selectedContact ? "pointer-events-none" : ""
                }`}
              >
                {/* Top Fixed Header Bar (Permanently fixed at top, never scrolls away) */}
                {(() => {
                  const isClientLead = isClientLeadRecord(selectedLead);
                  const isCerere = isCerereRecord(selectedLead);
                  const isLeadOrCerere = isClientLead || isCerere;
                  const internalId = selectedLead.propertyId || (selectedLead.id ? selectedLead.id.slice(0, 5) : "");
                  const leadRole = getLeadRole(selectedLead);

                  return (
                    <MolDetailHeaderBar
                      sticky={false}
                      zClass="z-30"
                      onBack={() => {
                        if (isEditingDetails) {
                          setIsEditingDetails(false);
                        } else {
                          handleCloseDetails();
                        }
                      }}
                      backTitle={isEditingDetails ? "Înapoi la prezentare" : "Înapoi la listă"}
                      entityId={internalId}
                      centerSlot={
                        <div className="flex items-center gap-3 min-w-0 flex-1 px-4">
                          {(!isLeadOrCerere || isEditingDetails) && (
                            <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 border border-[#051D35]/15 text-[#051D35] flex items-center justify-center shrink-0">
                              <Building2 size={16} />
                            </div>
                          )}

                          <div className="flex-1 min-w-0 flex items-center gap-2">
                            <h2 className="font-title text-[13px] font-semibold text-gray-900 truncate tracking-tight leading-tight">
                              {isEditingDetails ? `Modificare: ${selectedLead.title}` : selectedLead.title}
                            </h2>
                            {isLeadOrCerere && !isEditingDetails && (
                              <span
                                className={`text-[10px] font-normal px-2 py-0.5 rounded border tracking-wide uppercase shrink-0 leading-none ${
                                  leadRole === "Proprietar"
                                    ? "bg-amber-50 text-amber-800 border-amber-200"
                                    : getRecordTransactionSection(selectedLead) === "Inchiriere"
                                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                      : "bg-blue-50 text-blue-800 border-blue-200"
                                }`}
                              >
                                {getRecordTransactionSection(selectedLead) === "Inchiriere"
                                  ? "Închirieri"
                                  : "Vânzări"}
                                {leadRole === "Proprietar"
                                  ? " · Proprietar"
                                  : leadRole === "Chirias"
                                    ? " · Chiriaș"
                                    : " · Cumpărător"}
                              </span>
                            )}
                            {isEditingDetails && (
                              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-50 text-[#BE9662] border border-[#BE9662]/30 shrink-0 leading-none">
                                Mod editare
                              </span>
                            )}
                          </div>
                        </div>
                      }
                      rightSlot={
                        !isEditingDetails && selectedLead.id && !isLeadOrCerere ? (
                          <div className="flex items-center px-3 h-full shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleCopyShareLink(selectedLead)}
                              className="h-8 w-8 rounded-md border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-600 hover:text-[#051D35] flex items-center justify-center transition-colors shadow-2xs cursor-pointer"
                              title="Copiază link public de prezentare (fără date proprietar)"
                              aria-label="Distribuie"
                            >
                              {copiedShareId === selectedLead.id ? (
                                <Check size={14} className="text-emerald-600" />
                              ) : (
                                <Share2 size={14} />
                              )}
                            </button>
                          </div>
                        ) : undefined
                      }
                      trailingSlot={
                        isEditingDetails ? (
                          <div className="flex items-stretch h-full shrink-0 border-l border-gray-200">
                            <button
                              type="button"
                              onClick={() => setIsEditingDetails(false)}
                              className="h-full px-4 flex items-center gap-2 bg-white hover:bg-gray-50 text-gray-600 hover:text-gray-900 text-xs font-semibold border-r border-gray-200 transition-colors cursor-pointer"
                            >
                              <X size={14} className="text-gray-400" />
                              <span>Cancel</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await handleSaveDetails();
                                toast.success("Modificările au fost salvate cu succes!");
                                setIsEditingDetails(false);
                              }}
                              className="h-full px-4 bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                              title="Salvează modificările și revino la prezentare"
                            >
                              <Check size={14} className="text-[#BE9662]" />
                              <span>Salvează</span>
                            </button>
                          </div>
                        ) : undefined
                      }
                    />
                  );
                })()}

            {/* Content view: Edit form or Presentation layout */}
            {isEditingDetails ? (
              <div className="flex-1 overflow-y-auto bg-gray-50 flex flex-col font-sans" onScroll={handleDetailsScroll}>
                {/* Sticky Jump-links bar in Edit Mode */}
                <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-md border-b border-gray-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shadow-xs">
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
                    {[
                      { id: "basicale", label: "Informații de Bază" },
                      { id: "detaliigenerale", label: "Detalii Generale" },
                      { id: "caracteristici", label: "Caracteristici" },
                      { id: "utilitati", label: "Utilități" },
                      { id: "pret", label: "Preț" },
                      { id: "descriere", label: "Descriere" },
                      { id: "imagini", label: "Imagini" }
                    ].map(sect => (
                      <button
                        key={sect.id}
                        type="button"
                        onClick={() => {
                          const el = document.getElementById(sect.id);
                          el?.scrollIntoView({ behavior: "smooth", block: "start" });
                        }}
                        className="px-3 py-1 rounded-md text-[11px] font-semibold text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-colors shrink-0 uppercase tracking-wider"
                      >
                        {sect.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsEditingDetails(false)}
                      className="h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Anulează
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await handleSaveDetails();
                        toast.success("Modificările au fost salvate cu succes!");
                        setIsEditingDetails(false);
                      }}
                      className="h-8 px-4 rounded-md bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                    >
                      <Check size={13} className="text-[#BE9662]" />
                      <span>Salvează</span>
                    </button>
                  </div>
                </div>

                {/* Edit Form Content with text fields and many checkboxes */}
                <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 w-full space-y-4">
                  <SectionCard id="basicale" title="Informații de Bază">
                    <BasicInfoSection 
                      editedTitle={editedTitle}
                      setEditedTitle={setEditedTitle}
                      editedName={editedName}
                      setEditedName={setEditedName}
                      editedPhone={editedPhone}
                      setEditedPhone={setEditedPhone}
                      editedZone={editedZone}
                      setEditedZone={setEditedZone}
                      editedPrice={editedPrice}
                      setEditedPrice={setEditedPrice}
                      editedTransactionType={editedTransactionType}
                      setEditedTransactionType={setEditedTransactionType}
                      editedCategoria={editedCategoria}
                      setEditedCategoria={setEditedCategoria}
                      url={selectedLead.url}
                      coverImage={selectedLead.coverImage}
                      handleSaveDetails={handleSaveDetails}
                      extractedData={selectedLead.extractedData}
                    />
                  </SectionCard>

                  <ExtractionViewer 
                    data={selectedLead?.extractedData}
                    leadId={selectedLead.id!}
                    propertyId={selectedLead.propertyId}
                    onUpdate={handleUpdate}
                    basicInfoProps={{}}
                    status={selectedLead.status}
                  />

                  {/* Bottom Save Bar */}
                  <div className="pt-4 pb-12 flex items-center justify-end gap-4 border-t border-gray-200">
                    <button
                      type="button"
                      onClick={() => setIsEditingDetails(false)}
                      className="h-9 px-4 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Înapoi la Prezentare
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await handleSaveDetails();
                        toast.success("Modificările au fost salvate cu succes!");
                        setIsEditingDetails(false);
                      }}
                      className="h-9 px-5 rounded-lg bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                    >
                      <Check size={14} className="text-[#BE9662]" />
                      <span>Salvează Modificările</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : isClientLeadRecord(selectedLead) || isCerereRecord(selectedLead) ? (
              <>
                {/* Page Submenu Bar (same design as list pages with cards) */}
                <MolPageSubmenuBar surface="transparent" className="select-none">
                  <MolStatusRadioGroup
                    ariaLabel={isCerereRecord(selectedLead) ? "Status cerere" : "Status lead"}
                    value={getLeadPipelineStatus(selectedLead)}
                    options={LEAD_PIPELINE_STATUSES.map((st) => ({
                      value: st.id,
                      label: st.label,
                      title: isCerereRecord(selectedLead)
                        ? `Setează statusul cererii la ${st.label}`
                        : `Setează statusul lead-ului la ${st.label}`,
                    }))}
                    onChange={(nextStatus, option) => {
                      if (selectedLead.id) {
                        const isConvertingLead =
                          isClientLeadRecord(selectedLead) &&
                          getLeadRole(selectedLead) !== 'Proprietar' &&
                          nextStatus === 'Convertit' &&
                          getLeadPipelineStatus(selectedLead) !== 'Convertit';
                        void updateStatus(selectedLead.id, nextStatus);
                        if (!isConvertingLead) {
                          toast.success(
                            isCerereRecord(selectedLead)
                              ? `Statusul cererii a fost actualizat în ${option.label}`
                              : `Statusul lead-ului a fost actualizat în ${option.label}`
                          );
                        }
                      }
                    }}
                  />
                </MolPageSubmenuBar>
                <Suspense fallback={null}>
                  <LeadDetailPage
                    lead={selectedLead}
                    contacts={contacts.filter(c => c.propertyId === selectedLead.propertyId || c.propertyId === selectedLead.id)}
                    allContacts={contacts}
                    staffMembers={personal}
                    allProperties={leads.filter(isPropertyRecord)}
                    onBack={() => {
                      void handleCloseDetails();
                    }}
                    onUpdateLead={(updatedData) => {
                      if (selectedLead.id) {
                        lastOptimisticUpdate.current = { id: selectedLead.id, time: Date.now() };
                      }
                      if (typeof updatedData.title === "string") {
                        setEditedTitle(updatedData.title);
                      }
                      setSelectedLead(prev => prev ? { ...prev, ...updatedData } : null);
                      setLeads(prev => prev.map(l => l.id === selectedLead.id ? { ...l, ...updatedData } : l));
                    }}
                    onContactClick={(contact) => setSelectedContact(contact)}
                    onSelectProperty={handleLeadClick}
                    onAddContactClick={() => setIsContactModalOpen(true)}
                    onDeleteLead={handleDeleteRecordById}
                  />
                </Suspense>
              </>
            ) : (
              <Suspense fallback={null}>
                <PropertyDetailView 
                  lead={selectedLead}
                  isPublicShared={false}
                  contacts={contacts.filter(c => c.propertyId === selectedLead.propertyId || c.propertyId === selectedLead.id)}
                  allContacts={contacts}
                  staffMembers={personal}
                  allProperties={leads.filter(isPropertyRecord)}
                  submenuLeftContent={
                    <MolStatusRadioGroup
                      ariaLabel="Status proprietate"
                      className="flex items-center gap-5 shrink-0"
                      value={getPropertyStage(selectedLead)}
                      options={PROPRIETATI_STATUSES.map((stage) => ({
                        value: stage,
                        label: stage,
                        title: `Setează statusul proprietății la ${stage}`,
                      }))}
                      onChange={(nextStage) => {
                        if (selectedLead.id) {
                          void updateStatus(selectedLead.id, nextStage);
                          toast.success(`Etapa proprietății a fost actualizată în ${nextStage}`);
                        }
                      }}
                    />
                  }
                  onUpdateLead={(updatedData) => {
                    if (selectedLead.id) {
                      lastOptimisticUpdate.current = { id: selectedLead.id, time: Date.now() };
                    }
                    if (typeof updatedData.title === "string") {
                      setEditedTitle(updatedData.title);
                    }
                    setSelectedLead(prev => prev ? { ...prev, ...updatedData } : null);
                    setLeads(prev => prev.map(l => l.id === selectedLead.id ? { ...l, ...updatedData } : l));
                  }}
                  onOpenEditForm={() => {
                    setEditedName(selectedLead.ownerName || "");
                    setEditedPhone(selectedLead.ownerPhone || "");
                    setEditedPropertyId(selectedLead.propertyId || "");
                    setEditedTitle(selectedLead.title || "");
                    setEditedZone(selectedLead.zone || "");
                    setEditedPrice(selectedLead.price || "");
                    setEditedTransactionType(selectedLead.transactionType || "Vânzare");
                    setEditedCategoria(selectedLead.categoria || "");
                    setIsEditingDetails(true);
                  }}
                  onDelete={async () => {
                    if (selectedLead.status === 'Sterse') {
                      document.getElementById('delete-section')?.scrollIntoView({ behavior: 'smooth' });
                    } else {
                      await updateStatus(selectedLead.id!, 'Sterse');
                      toast.success('Proprietate mutată în Șterse');
                    }
                  }}
                  onAddActivity={() => setIsActivityModalOpen(true)}
                />
              </Suspense>
            )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Layer 3: Contact Detail View */}
          <AnimatePresence initial={false}>
            {selectedContact && (
              <motion.div
                key="contact-detail"
                initial={{ x: "100%" }}
                animate={{ x: "0%" }}
                exit={{ x: "100%" }}
                transition={pageSlideTransition}
                className="absolute inset-0 w-full h-full bg-gray-50 overflow-hidden flex flex-col z-30 will-change-transform"
              >
                <Suspense fallback={null}>
                  <ContactDetailView
                    contact={selectedContact}
                    leads={leads}
                    contacts={contacts}
                    onBack={() => setSelectedContact(null)}
                    onContactUpdated={(updated) => setSelectedContact(updated)}
                    onSelectLead={(lead) => {
                      handleLeadClick(lead);
                      setSelectedContact(null);
                    }}
                  />
                </Suspense>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

      <Suspense fallback={null}>
        {notificationsModalReady && (
          <NotificationsModal 
            isOpen={isNotificationsOpen} 
            onClose={() => setIsNotificationsOpen(false)} 
            notifications={notifications}
            onSelectNotification={(notification) => {
              if (notification.type === 'viewing' || notification.message?.toLowerCase().includes('vizionare programată')) {
                handleSelectSidebarItem('Calendar');
                return;
              }

              let targetLead = leads.find(l => 
                (notification.entityId && l.id === notification.entityId) ||
                (notification.propertyId && l.propertyId === notification.propertyId)
              );

              if (!targetLead) {
                const idMatch = `${notification.title} ${notification.message}`.match(/#((?:RL|RR|RP|SL|SR|SP|LR|LB|RB|PR|PS|[PRL])[0-9]+)/i);
                if (idMatch && idMatch[1]) {
                  const extractedId = idMatch[1].toUpperCase();
                  targetLead = leads.find(l => l.propertyId?.toUpperCase() === extractedId);
                }
              }

              if (!targetLead && notification.title) {
                targetLead = leads.find(l => l.title && (notification.title.includes(l.title) || notification.message?.includes(l.title)));
              }

              if (targetLead) {
                closingDetailRouteRef.current = false;
                const targetTx = getRecordTransactionSection(targetLead);
                if (isCerereRecord(targetLead)) {
                  handleSelectSection(targetTx, 'Cereri');
                  if (targetLead.id) navigate(`/cereri/${targetLead.id}`);
                } else if (isClientLeadRecord(targetLead)) {
                  handleSelectSection(targetTx, 'Lead-uri');
                  if (targetLead.id) navigate(`/leads/${targetLead.id}`);
                } else {
                  handleSelectSection(targetTx, 'Proprietati');
                  if (targetLead.id) navigate(`/proprietati/${targetLead.id}`);
                }
                setSelectedLead(targetLead);
                return;
              }

              if (notification.type === 'lead') {
                handleSelectSidebarItem('Lead-uri');
              } else {
                handleSelectSidebarItem('Proprietati');
              }
            }}
          />
        )}

        {addLeadModalReady && (
          <AddLeadModal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            contacts={contacts}
            staffMembers={personal}
            properties={leads.filter(isPropertyRecord)}
            currentUser={
              user
                ? {
                    uid: syncedCurrentUserProfile.uid || user.uid,
                    email: syncedCurrentUserProfile.email || user.email || "",
                    displayName: syncedCurrentUserProfile.fullName || user.displayName || "",
                  }
                : null
            }
            entityKind={activeSidebarItem === "Cereri" ? "cerere" : "lead"}
            defaultLeadRole={
              activeSidebarItem === "Cereri"
                ? activeTransactionSection === "Inchiriere"
                  ? "Chirias"
                  : "Cumparator"
                : "Proprietar"
            }
            defaultPropertyTx={activeTransactionSection === "Inchiriere" ? "Închiriere" : "Vânzare"}
            showTypeTabs={
              !(
                activeSidebarItem === "Proprietati" ||
                activeSidebarItem === "Imobile" ||
                activeSidebarItem === "Proprietăți"
              )
            }
            actionLabel={
              activeSidebarItem === "Proprietati" ||
              activeSidebarItem === "Imobile" ||
              activeSidebarItem === "Proprietăți"
                ? activeTransactionSection === "Inchiriere"
                  ? "Adaugă Proprietate Închiriere"
                  : "Adaugă Proprietate Vânzare"
                : activeSidebarItem === "Cereri"
                  ? activeTransactionSection === "Inchiriere"
                    ? "Adaugă Cerere Închiriere"
                    : "Adaugă Cerere Vânzare"
                  : activeTransactionSection === "Inchiriere"
                    ? "Adaugă Lead Închiriere"
                    : "Adaugă Lead Vânzare"
            }
            propertyOnly={
              activeSidebarItem === "Proprietati" ||
              activeSidebarItem === "Imobile" ||
              activeSidebarItem === "Proprietăți"
            }
          />
        )}
        {extractionRulesModalReady && (
          <ExtractionRulesModal isOpen={isExtractionRulesOpen} onClose={() => setIsExtractionRulesOpen(false)} />
        )}
        {addContactModalReady && (
          <AddContactModal 
            isOpen={isContactModalOpen} 
            onClose={() => setIsContactModalOpen(false)} 
            defaultPropertyId={selectedLead?.id}
            staffMembers={personal}
            defaultResponsible={syncedCurrentUserProfile.fullName || user?.email || ""}
          />
        )}
        {isDocumentModalOpen && (
          <AddDocumentModal 
            isOpen={isDocumentModalOpen} 
            onClose={() => setIsDocumentModalOpen(false)} 
            defaultPropertyId={selectedLead?.propertyId || selectedLead?.id} 
          />
        )}
        {activeUseTemplate && (() => {
          const syncedEmailLower = (syncedCurrentUserProfile.email || "").toLowerCase();
          const syncedNameLower = (syncedCurrentUserProfile.fullName || "").toLowerCase();
          const matchedStaffIndex = personal.findIndex(
            (p) =>
              (p.userId && syncedCurrentUserProfile.uid && p.userId === syncedCurrentUserProfile.uid) ||
              (p.email && syncedEmailLower && p.email.toLowerCase() === syncedEmailLower) ||
              (p.name && syncedNameLower && p.name.toLowerCase() === syncedNameLower)
          );
          const matchedStaff = matchedStaffIndex >= 0 ? personal[matchedStaffIndex] : undefined;
          const STAFF_ID_RE = /^S\d+$/i;
          const rawStaffId = String(matchedStaff?.staffId || "").trim();
          const rawPersonalId = String(matchedStaff?.personalId || "").trim();
          const resolvedAgentDisplayId = STAFF_ID_RE.test(rawStaffId)
            ? rawStaffId.toUpperCase()
            : STAFF_ID_RE.test(rawPersonalId)
            ? rawPersonalId.toUpperCase()
            : matchedStaffIndex >= 0
            ? `S${matchedStaffIndex + 1}`
            : "";
          return (
            <UseContractDrawer
              isOpen={Boolean(activeUseTemplate)}
              template={activeUseTemplate}
              initialDraft={activeDraftContract}
              contacts={contacts}
              leads={leads}
              agentName={syncedCurrentUserProfile.fullName || matchedStaff?.name || user?.email || ""}
              agentPhone={syncedCurrentUserProfile.phone || matchedStaff?.phone || ""}
              agentEmail={syncedCurrentUserProfile.email || matchedStaff?.email || user?.email || ""}
              agentUid={user?.uid || ""}
              agentDisplayId={resolvedAgentDisplayId}
              agencyName={syncedCurrentUserProfile.agencyName || tenant?.name || ""}
              onClose={() => {
                setActiveUseTemplate(null);
                setActiveDraftContract(null);
              }}
            />
          );
        })()}
        {(isActivityModalOpen || isTourModalOpen) && (
          <AddActivityModal 
            isOpen={isActivityModalOpen || isTourModalOpen} 
            onClose={() => {
              setIsActivityModalOpen(false);
              setIsTourModalOpen(false);
              setActivityDefaultDate("");
              setActivityDefaultHour("");
            }} 
            defaultPropertyId={selectedLead?.propertyId || selectedLead?.id} 
            defaultClientName={selectedLead?.ownerName !== "Nespecificat" ? selectedLead?.ownerName : ""} 
            defaultDate={activityDefaultDate}
            defaultHour={activityDefaultHour}
          />
        )}
        {addViewingModalReady && (
          <AddViewingModal 
            isOpen={isViewingModalOpen} 
            onClose={() => setIsViewingModalOpen(false)} 
            propertyId={selectedLead?.id || ""} 
            contacts={contacts.filter(c => c.propertyId === selectedLead?.id)}
          />
        )}
        {viewingDetailsModalReady && (
          <ViewingDetailsModal 
            isOpen={isViewingDetailsOpen}
            onClose={() => setIsViewingDetailsOpen(false)}
            viewing={selectedViewing}
          />
        )}
        {quickViewModalReady && (
          <PropertyQuickViewModal 
            isOpen={isQuickViewOpen} 
            onClose={() => setIsQuickViewOpen(false)} 
            lead={selectedQuickViewLead}
            contacts={contacts.filter(c => c.propertyId === selectedQuickViewLead?.id)}
            onContactClick={(contact) => setSelectedContact(contact)}
            onAddContactClick={() => {
              setIsQuickViewOpen(false);
              setIsContactModalOpen(true);
            }}
          />
        )}
      </Suspense>
      </div>
    </div>
  );
};

const BasicInfoSection = ({ 
  editedTitle, setEditedTitle, 
  editedName, setEditedName, 
  editedPhone, setEditedPhone, 
  editedZone, setEditedZone, 
  editedPrice, setEditedPrice, 
  editedTransactionType, setEditedTransactionType,
  editedCategoria, setEditedCategoria,
  url, coverImage, handleSaveDetails, extractedData
}: any) => (
  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
    {/* Column 1: Info Fields */}
    <div className="space-y-[16px]">
      <div className="flex flex-col gap-1">
        <span className="text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider">Titlu Proprietate</span>
        <FormInput 
          value={editedTitle}
          onChange={setEditedTitle}
          onBlur={handleSaveDetails}
          placeholder="Introduceți titlul..."
        />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-[16px]">
        <div className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider">Nume Contact</span>
          <FormInput 
            value={editedName}
            onChange={setEditedName}
            onBlur={handleSaveDetails}
            placeholder="Nume..."
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider">Telefon</span>
          <FormInput 
            value={editedPhone}
            onChange={setEditedPhone}
            onBlur={handleSaveDetails}
            placeholder="Telefon..."
          />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-[16px]">
        <div className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider">Zonă</span>
          <FormInput 
            value={editedZone}
            onChange={setEditedZone}
            onBlur={handleSaveDetails}
            placeholder="Zonă..."
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider">Preț</span>
          <FormInput 
            value={editedPrice}
            onChange={setEditedPrice}
            onBlur={handleSaveDetails}
            placeholder="Preț..."
          />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-[16px]">
        <div className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider">Tranzacție</span>
          <FormSelect 
            value={editedTransactionType}
            onChange={setEditedTransactionType}
            onBlur={handleSaveDetails}
            options={TRANZACTIE_OPTIONS}
            showEmpty={false}
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider">Categorie</span>
          <FormSelect 
            value={editedCategoria}
            onChange={setEditedCategoria}
            onBlur={handleSaveDetails}
            options={CATEGORIA_OPTIONS}
            showEmpty={false}
          />
        </div>
      </div>
      <InfoRow label="URL Sursă" value={url} isLink />

      {/* Collapsible Accordion for Original Description Text from Original URL */}
      <div className="border border-gray-200 rounded-lg overflow-hidden bg-white shadow-xs mt-4">
        <details className="group">
          <summary className="flex items-center justify-between p-3 bg-gray-50 hover:bg-gray-100 cursor-pointer text-xs font-semibold text-gray-800 transition-colors select-none">
            <span className="flex items-center gap-2">
              <svg className="w-4 h-4 text-[#BE9662]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
              </svg>
              <span>Descriere Originală din Anunțul Sursă</span>
            </span>
            <span className="text-[10px] text-gray-500 font-normal group-open:hidden">Afișează textul original</span>
            <span className="text-[10px] text-gray-500 font-normal hidden group-open:inline">Ascunde</span>
          </summary>
          <div className="p-4 text-xs font-normal text-gray-700 bg-white border-t border-gray-200 max-h-60 overflow-y-auto whitespace-pre-wrap leading-relaxed">
            {extractedData?.originalDescription || extractedData?.text || extractedData?.crmData?.descriere?.continut || extractedData?.markdownMarketing || "Niciun text de descriere original preluat din URL-ul sursă."}
          </div>
        </details>
      </div>
    </div>

    {/* Column 2: Property Image */}
    <div>
      <div className="flex flex-col gap-1 h-full">
        <span className="text-[12px] font-semibold text-[--color-text-placeholder] tracking-wider mb-2">Imagine Principală</span>
        <div className="relative aspect-square md:aspect-auto md:flex-1 w-full bg-gray-50 rounded-[16px] overflow-hidden border border-gray-100 group/img">
          {(() => {
            const images = extractedData?.crmData?.imagini;
            const categoriaLower = editedCategoria.toLowerCase();
            const isResidential = !categoriaLower.includes('comercial') && 
                                   !categoriaLower.includes('spatiu') && 
                                   !categoriaLower.includes('depozit') && 
                                   !categoriaLower.includes('hala') && 
                                   !categoriaLower.includes('industrial') && 
                                   !categoriaLower.includes('birou');

            const rawFirstImage = (images && typeof images === 'object') ? (
              isResidential ? (
                (images?.living?.[0]) || 
                (images?.camera?.[0]) || 
                (images?.bucatarie?.[0]) || 
                (images?.baie?.[0]) || 
                (images?.alteSpatii?.[0])
              ) : (
                (images?.alteSpatii?.[0]) || 
                (images?.living?.[0]) || 
                (images?.camera?.[0]) || 
                (images?.bucatarie?.[0]) || 
                (images?.baie?.[0])
              )
            ) : null;

            const displayImage = typeof rawFirstImage === 'object' && rawFirstImage !== null
              ? rawFirstImage.original
              : (typeof rawFirstImage === 'string' ? rawFirstImage : (coverImage || null));

            return displayImage ? (
              <img 
                src={getThumbnailImageUrl(displayImage, 800)} 
                alt="Property"
                decoding="async"
                className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover/img:scale-110"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-200">
                <Database size={40} className="mb-2" />
                <span className="text-[10px] font-semibold uppercase tracking-widest">Nicio imagine</span>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  </div>
);

const InfoRow = ({ label, value, isLink }: { label: string, value: string, isLink?: boolean }) => (
  <div className="flex flex-col gap-1 py-2 border-b border-gray-100 last:border-0">
    <span className="text-[12px] font-semibold text-[#051D35]">{label}</span>
    {isLink ? (
      <a href={value} target="_blank" rel="noreferrer" className="text-[12px] text-[#BE9662] font-normal truncate hover:underline">
        Deschide URL
      </a>
    ) : (
      <span className="text-[12px] text-gray-800 font-normal">{value}</span>
    )}
  </div>
);

const SectionCard = ({ id, title, children }: { id: string, title: string, children: React.ReactNode }) => (
  <div 
    id={id} 
    className="bg-white rounded-md border border-gray-200 shadow-none overflow-hidden scroll-mt-16"
  >
    <div className="h-9 flex items-center px-4 bg-gray-50/80 border-b border-gray-200">
      <span className="font-title text-[12px] font-semibold text-[#051D35]">{title}</span>
    </div>
    <div className="p-4">{children}</div>
  </div>
);

const ExtractionViewer = ({ data, leadId, propertyId, onUpdate }: { data: any, leadId: string, propertyId?: string, onUpdate: (id: string, path: string, val: any) => void, basicInfoProps: any, status?: LeadStatus }) => {
  const wrapUpdate = (path: string, val: any) => {
    onUpdate(leadId, path, val);
  };

  return (
    <div className="space-y-4">
      <SectionCard id="detaliigenerale" title="Detalii Generale">
        <DetaliiGeneraleSection 
          data={data?.crmData?.detaliiGenerale} 
          onUpdate={wrapUpdate} 
          categoria={data?.crmData?.detaliiGenerale?.categoria}
        />
      </SectionCard>
      <SectionCard id="caracteristici" title="Caracteristici">
        <CaracteristiciSection 
          data={data?.crmData?.caracteristici} 
          onUpdate={wrapUpdate} 
          categoria={data?.crmData?.detaliiGenerale?.categoria}
        />
      </SectionCard>
      <SectionCard id="utilitati" title="Utilități">
        <UtilitatiSection 
          data={data?.crmData?.utilitati} 
          onUpdate={wrapUpdate} 
          categoria={data?.crmData?.detaliiGenerale?.categoria}
        />
      </SectionCard>
      <SectionCard id="pret" title="Preț">
        <PretSection 
          data={data?.crmData?.pret} 
          tranzactie={data?.crmData?.detaliiGenerale?.tranzactie} 
          onUpdate={wrapUpdate}
        />
      </SectionCard>
      <SectionCard id="descriere" title="Descriere">
        <DescriereSection data={data?.crmData?.descriere} onUpdate={wrapUpdate} fullCRMData={data?.crmData} propertyId={propertyId} />
      </SectionCard>
      <SectionCard id="imagini" title="Imagini">
        <ImaginiSection data={data?.crmData?.imagini} onUpdate={wrapUpdate} fullCRMData={data?.crmData} propertyId={propertyId} />
      </SectionCard>
    </div>
  );
};
