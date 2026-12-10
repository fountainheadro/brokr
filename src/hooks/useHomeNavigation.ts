import React, { useState, useEffect, useRef, useCallback } from "react";
import { useLocation, useNavigate, matchPath } from "react-router-dom";
import { toast } from "react-hot-toast";
import type { NavSubItem, CrmEntityNavItem, ContractSubTab } from "../components/Sidebar";
import {
  leadsService,
  type Lead,
  type LeadPipelineStatus,
  type PropertyStage,
  type TransactionSection,
  getRecordTransactionSection,
  isClientLeadRecord,
  isCerereRecord,
} from "../services/leadsService";
import {
  isSummaryLeadRecord,
  needsCanonicalHydration,
} from "../core/crm/svc_lead-projection";
import type { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import {
  canAccessCrmSection,
  getDefaultAllowedCrmSection,
} from "../core/tenancy/svc_rbac";
import {
  hasModuleAccess,
  hasTransactionVerticalAccess,
  hasCrmSectionModuleAccess,
  getRequiredModuleForCrmSection,
  getModuleDisplayName,
} from "../core/subscription/cfg_modules";

export interface UseHomeNavigationParams {
  user: any;
  tenantRole?: string;
  effectiveModules?: readonly string[];
}

function resolveAllowedFallbackTarget(
  tenantRole: string | undefined,
  effectiveModules: readonly string[] | undefined
): { sidebarItem: NavSubItem; tx?: TransactionSection } {
  const entityCandidates: CrmEntityNavItem[] = ["Lead-uri", "Cereri", "Proprietati"];
  const allowedEntity = entityCandidates.find((item) => canAccessCrmSection(tenantRole, item));

  if (allowedEntity) {
    if (hasTransactionVerticalAccess(effectiveModules, "Inchiriere")) {
      return { sidebarItem: allowedEntity, tx: "Inchiriere" };
    }
    if (hasTransactionVerticalAccess(effectiveModules, "Vanzare")) {
      return { sidebarItem: allowedEntity, tx: "Vanzare" };
    }
  }
  if (
    canAccessCrmSection(tenantRole, "Calendar") &&
    hasModuleAccess(effectiveModules, "mod_calendar")
  ) {
    return { sidebarItem: "Calendar" };
  }
  if (
    canAccessCrmSection(tenantRole, "Contracte") &&
    hasModuleAccess(effectiveModules, "mod_documents")
  ) {
    return { sidebarItem: "Contracte" };
  }
  if (canAccessCrmSection(tenantRole, "Contacte")) {
    return { sidebarItem: "Contacte" };
  }
  return { sidebarItem: getDefaultAllowedCrmSection(tenantRole) };
}

export interface WorkspaceNavigationSnapshot {
  activeTransactionSection: TransactionSection;
  activeSidebarItem: NavSubItem;
  activeLeadStatusTab: LeadPipelineStatus;
  activeCerereStatusTab: LeadPipelineStatus;
  activePropertyStageTab: PropertyStage;
  activeContractSubTab: ContractSubTab;
  selectedLead: Lead | null;
  selectedContact: Contact | null;
  selectedStaff: StaffMember | null;
  pathname: string;
}

const MAX_NAVIGATION_STACK_DEPTH = 50;

export function useHomeNavigation(params: UseHomeNavigationParams) {
  const { user, tenantRole, effectiveModules } = params;

  const [activeTransactionSection, setActiveTransactionSection] =
    useState<TransactionSection>("Inchiriere");
  const [activeLeadStatusTab, setActiveLeadStatusTab] = useState<LeadPipelineStatus>("Nou");
  const [activeCerereStatusTab, setActiveCerereStatusTab] = useState<LeadPipelineStatus>("Nou");
  const [activePropertyStageTab, setActivePropertyStageTab] =
    useState<PropertyStage>("Disponibile");
  const [activeContractSubTab, setActiveContractSubTab] = useState<ContractSubTab>("Toate");
  const [activeSidebarItem, setActiveSidebarItem] = useState<NavSubItem>("Lead-uri");

  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [selectedStaff, setSelectedStaff] = useState<StaffMember | null>(null);
  const [isEditingDetails, setIsEditingDetails] = useState(false);

  const [lastVisitedTimes, setLastVisitedTimes] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem("lastVisited_tabs");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const location = useLocation();
  const navigate = useNavigate();
  const prevPathnameRef = useRef(location.pathname);
  const locationPathnameRef = useRef(location.pathname);
  locationPathnameRef.current = location.pathname;
  const closingDetailRouteRef = useRef(false);
  const skipRouteClearRef = useRef(false);
  const pendingTargetPathRef = useRef<string | null>(null);
  const navigationStackRef = useRef<WorkspaceNavigationSnapshot[]>([]);

  const activeTransactionSectionRef = useRef(activeTransactionSection);
  activeTransactionSectionRef.current = activeTransactionSection;
  const activeSidebarItemRef = useRef(activeSidebarItem);
  activeSidebarItemRef.current = activeSidebarItem;
  const activeLeadStatusTabRef = useRef(activeLeadStatusTab);
  activeLeadStatusTabRef.current = activeLeadStatusTab;
  const activeCerereStatusTabRef = useRef(activeCerereStatusTab);
  activeCerereStatusTabRef.current = activeCerereStatusTab;
  const activePropertyStageTabRef = useRef(activePropertyStageTab);
  activePropertyStageTabRef.current = activePropertyStageTab;
  const activeContractSubTabRef = useRef(activeContractSubTab);
  activeContractSubTabRef.current = activeContractSubTab;
  const selectedLeadRef = useRef<Lead | null>(selectedLead);
  selectedLeadRef.current = selectedLead;
  const selectedContactRef = useRef<Contact | null>(selectedContact);
  selectedContactRef.current = selectedContact;
  const selectedStaffRef = useRef<StaffMember | null>(selectedStaff);
  selectedStaffRef.current = selectedStaff;

  const captureCurrentSnapshot = useCallback((): WorkspaceNavigationSnapshot => {
    return {
      activeTransactionSection: activeTransactionSectionRef.current,
      activeSidebarItem: activeSidebarItemRef.current,
      activeLeadStatusTab: activeLeadStatusTabRef.current,
      activeCerereStatusTab: activeCerereStatusTabRef.current,
      activePropertyStageTab: activePropertyStageTabRef.current,
      activeContractSubTab: activeContractSubTabRef.current,
      selectedLead: selectedLeadRef.current,
      selectedContact: selectedContactRef.current,
      selectedStaff: selectedStaffRef.current,
      pathname: locationPathnameRef.current,
    };
  }, []);

  const pushOriginSnapshot = useCallback(() => {
    const snapshot = captureCurrentSnapshot();
    const stack = navigationStackRef.current;
    stack.push(snapshot);
    if (stack.length > MAX_NAVIGATION_STACK_DEPTH) {
      stack.splice(0, stack.length - MAX_NAVIGATION_STACK_DEPTH);
    }
  }, [captureCurrentSnapshot]);

  const restoreSnapshot = useCallback(
    (snapshot: WorkspaceNavigationSnapshot, options?: { skipNavigate?: boolean }) => {
      setIsEditingDetails(false);
      setActiveTransactionSection(snapshot.activeTransactionSection);
      setActiveSidebarItem(snapshot.activeSidebarItem);
      setActiveLeadStatusTab(snapshot.activeLeadStatusTab);
      setActiveCerereStatusTab(snapshot.activeCerereStatusTab);
      setActivePropertyStageTab(snapshot.activePropertyStageTab);
      setActiveContractSubTab(snapshot.activeContractSubTab);
      setSelectedLead(snapshot.selectedLead);
      setSelectedContact(snapshot.selectedContact);
      setSelectedStaff(snapshot.selectedStaff);

      const targetPath = snapshot.pathname || "/";
      if (!options?.skipNavigate && locationPathnameRef.current !== targetPath) {
        pendingTargetPathRef.current = targetPath;
        closingDetailRouteRef.current = targetPath === "/";
        navigate(targetPath);
      } else {
        pendingTargetPathRef.current = null;
        closingDetailRouteRef.current = false;
      }
    },
    [navigate]
  );

  const clearDetailViewForNavigation = useCallback(() => {
    navigationStackRef.current = [];
    if (selectedLeadRef.current || locationPathnameRef.current !== "/") {
      if (locationPathnameRef.current !== "/") {
        pendingTargetPathRef.current = "/";
        closingDetailRouteRef.current = true;
      }
      setSelectedLead(null);
      setIsEditingDetails(false);
      if (locationPathnameRef.current !== "/") {
        navigate("/");
      }
    } else {
      pendingTargetPathRef.current = null;
    }
    if (selectedContactRef.current) {
      setSelectedContact(null);
    }
    if (selectedStaffRef.current) {
      setSelectedStaff(null);
    }
  }, [navigate]);

  const handleSelectSection = useCallback(
    (tx: TransactionSection, subItem: CrmEntityNavItem) => {
      if (!canAccessCrmSection(tenantRole, subItem)) {
        toast.error("Rolul dumneavoastră nu are acces la această secțiune.");
        return;
      }
      if (!hasTransactionVerticalAccess(effectiveModules, tx)) {
        const modName = getModuleDisplayName(tx === "Vanzare" ? "mod_sales" : "mod_rentals");
        toast.error(`Modulul „${modName}” nu este activat în abonamentul agenției.`);
        return;
      }
      clearDetailViewForNavigation();
      setActiveTransactionSection(tx);
      setActiveSidebarItem(subItem);
    },
    [tenantRole, effectiveModules, clearDetailViewForNavigation]
  );

  const handleSelectSidebarItem = useCallback(
    (subItem: NavSubItem) => {
      const normalized =
        subItem === "Imobile" || subItem === "Proprietăți"
          ? "Proprietati"
          : subItem === "Clienți"
            ? "Contacte"
            : subItem;
      if (!canAccessCrmSection(tenantRole, normalized)) {
        toast.error("Rolul dumneavoastră nu are acces la această secțiune.");
        return;
      }
      const isEntity =
        normalized === "Lead-uri" || normalized === "Cereri" || normalized === "Proprietati";
      if (isEntity) {
        let targetTx = activeTransactionSectionRef.current;
        if (!hasTransactionVerticalAccess(effectiveModules, targetTx)) {
          const altTx: TransactionSection = targetTx === "Inchiriere" ? "Vanzare" : "Inchiriere";
          if (hasTransactionVerticalAccess(effectiveModules, altTx)) {
            targetTx = altTx;
            setActiveTransactionSection(altTx);
          } else {
            toast.error("Niciun modul de tranzacții (Închirieri / Vânzări) nu este activ în abonament.");
            return;
          }
        }
      } else if (!hasCrmSectionModuleAccess(effectiveModules, normalized)) {
        const reqMod = getRequiredModuleForCrmSection(normalized);
        const modName = reqMod ? getModuleDisplayName(reqMod) : normalized;
        toast.error(`Modulul „${modName}” nu este activat în abonamentul agenției.`);
        return;
      }
      clearDetailViewForNavigation();
      setActiveSidebarItem(normalized);
      if (normalized === "Contracte") {
        setActiveContractSubTab("Toate");
      }
    },
    [tenantRole, effectiveModules, clearDetailViewForNavigation]
  );

  const handleSelectContractSubTab = useCallback(
    (subTab: ContractSubTab) => {
      if (!canAccessCrmSection(tenantRole, "Contracte")) {
        toast.error("Rolul dumneavoastră nu are acces la secțiunea Documente.");
        return;
      }
      if (!hasModuleAccess(effectiveModules, "mod_documents")) {
        toast.error(`Modulul „${getModuleDisplayName("mod_documents")}” nu este activat în abonament.`);
        return;
      }
      clearDetailViewForNavigation();
      setActiveSidebarItem("Contracte");
      setActiveContractSubTab(subTab);
    },
    [tenantRole, effectiveModules, clearDetailViewForNavigation]
  );

  const handleLeadClick = useCallback(
    (lead: Lead) => {
      const recordTx = getRecordTransactionSection(lead);
      if (!hasTransactionVerticalAccess(effectiveModules, recordTx)) {
        const modName = getModuleDisplayName(recordTx === "Vanzare" ? "mod_sales" : "mod_rentals");
        toast.error(`Modulul „${modName}” nu este activat în abonamentul agenției.`);
        return;
      }
      let targetSidebar: NavSubItem;
      let targetPath: string;

      if (isCerereRecord(lead)) {
        if (!canAccessCrmSection(tenantRole, "Cereri")) {
          toast.error("Rolul dumneavoastră nu are acces la secțiunea Cereri.");
          return;
        }
        targetSidebar = "Cereri";
        targetPath = lead.id ? `/cereri/${lead.id}` : "/";
      } else if (isClientLeadRecord(lead)) {
        if (!canAccessCrmSection(tenantRole, "Lead-uri")) {
          toast.error("Rolul dumneavoastră nu are acces la secțiunea Lead-uri.");
          return;
        }
        targetSidebar = "Lead-uri";
        targetPath = lead.id ? `/leads/${lead.id}` : "/";
      } else {
        if (!canAccessCrmSection(tenantRole, "Proprietati")) {
          toast.error("Rolul dumneavoastră nu are acces la secțiunea Proprietăți.");
          return;
        }
        targetSidebar = "Proprietati";
        targetPath = lead.id ? `/proprietati/${lead.id}` : "/";
      }

      if (
        selectedLeadRef.current?.id &&
        lead.id &&
        selectedLeadRef.current.id === lead.id &&
        !selectedContactRef.current &&
        !selectedStaffRef.current
      ) {
        return;
      }

      pushOriginSnapshot();
      closingDetailRouteRef.current = false;
      setSelectedContact(null);
      setSelectedStaff(null);
      setActiveTransactionSection(recordTx);
      setActiveSidebarItem(targetSidebar);
      setSelectedLead(lead);
      setIsEditingDetails(false);

      if (locationPathnameRef.current !== targetPath) {
        if (targetPath === "/") {
          skipRouteClearRef.current = true;
          pendingTargetPathRef.current = null;
        } else {
          pendingTargetPathRef.current = targetPath;
        }
        navigate(targetPath);
      }
    },
    [navigate, tenantRole, effectiveModules, pushOriginSnapshot]
  );

  const handleContactClick = useCallback(
    (contact: Contact) => {
      if (
        selectedContactRef.current?.id &&
        contact.id &&
        selectedContactRef.current.id === contact.id &&
        !selectedStaffRef.current
      ) {
        setSelectedContact(contact);
        return;
      }
      pushOriginSnapshot();
      setSelectedStaff(null);
      setSelectedContact(contact);
    },
    [pushOriginSnapshot]
  );

  const handleStaffClick = useCallback(
    (member: StaffMember) => {
      if (
        selectedStaffRef.current?.id &&
        member.id &&
        selectedStaffRef.current.id === member.id &&
        !selectedContactRef.current
      ) {
        setSelectedStaff(member);
        return;
      }
      pushOriginSnapshot();
      setSelectedContact(null);
      setSelectedStaff(member);
    },
    [pushOriginSnapshot]
  );

  const handleCloseDetails = useCallback(() => {
    const previous = navigationStackRef.current.pop();
    if (previous) {
      restoreSnapshot(previous);
      return;
    }
    if (locationPathnameRef.current !== "/") {
      pendingTargetPathRef.current = "/";
      closingDetailRouteRef.current = true;
    }
    setIsEditingDetails(false);
    setSelectedLead(null);
    setSelectedContact(null);
    setSelectedStaff(null);
    if (locationPathnameRef.current !== "/") {
      navigate("/");
    }
  }, [navigate, restoreSnapshot]);

  const handleCloseContactDetails = useCallback(() => {
    const previous = navigationStackRef.current.pop();
    if (previous) {
      restoreSnapshot(previous);
      return;
    }
    setSelectedContact(null);
  }, [restoreSnapshot]);

  const handleCloseStaffDetails = useCallback(() => {
    const previous = navigationStackRef.current.pop();
    if (previous) {
      restoreSnapshot(previous);
      return;
    }
    setSelectedStaff(null);
  }, [restoreSnapshot]);

  const navigateToLeadRecord = useCallback(
    (targetLead: Lead) => {
      handleLeadClick(targetLead);
    },
    [handleLeadClick]
  );

  // Sync sidebar navigation requests passed via react-router location.state
  useEffect(() => {
    if (location.state && (location.state as any).sidebarNav) {
      const { transactionSection, subItem, contractSubTab } = (location.state as any).sidebarNav;
      if (
        transactionSection &&
        (subItem === "Lead-uri" || subItem === "Cereri" || subItem === "Proprietati")
      ) {
        handleSelectSection(transactionSection, subItem);
      } else if (contractSubTab) {
        handleSelectContractSubTab(contractSubTab);
      } else if (subItem) {
        handleSelectSidebarItem(subItem);
      }
      window.history.replaceState({}, document.title);
    }
  }, [location.state, handleSelectSection, handleSelectContractSubTab, handleSelectSidebarItem]);

  // Enforce RBAC and subscription module entitlements whenever role, modules, or active section change
  useEffect(() => {
    const rbacBlocked = Boolean(tenantRole) && !canAccessCrmSection(tenantRole, activeSidebarItem);
    const moduleBlocked =
      Array.isArray(effectiveModules) &&
      !hasCrmSectionModuleAccess(effectiveModules, activeSidebarItem, activeTransactionSection);

    if (rbacBlocked || moduleBlocked) {
      const fallback = resolveAllowedFallbackTarget(tenantRole, effectiveModules);
      navigationStackRef.current = [];
      pendingTargetPathRef.current = null;
      if (fallback.tx) {
        setActiveTransactionSection(fallback.tx);
      }
      setActiveSidebarItem(fallback.sidebarItem);
      setSelectedLead(null);
      setSelectedContact(null);
      setSelectedStaff(null);
      setIsEditingDetails(false);
      if (location.pathname !== "/") {
        navigate("/", { replace: true });
      }
    }
  }, [
    tenantRole,
    effectiveModules,
    activeSidebarItem,
    activeTransactionSection,
    location.pathname,
    navigate,
  ]);

  // Redirect ?calendar=true query param into Calendar section
  useEffect(() => {
    if (location.search.includes("calendar=true")) {
      if (
        canAccessCrmSection(tenantRole, "Calendar") &&
        hasModuleAccess(effectiveModules, "mod_calendar")
      ) {
        handleSelectSidebarItem("Calendar");
      }
      navigate("/", { replace: true });
    }
  }, [location.search, navigate, tenantRole, effectiveModules, handleSelectSidebarItem]);

  const activeSubTabKey =
    activeSidebarItem === "Lead-uri"
      ? `${activeTransactionSection}:lead:${activeLeadStatusTab}`
      : activeSidebarItem === "Cereri"
        ? `${activeTransactionSection}:cerere:${activeCerereStatusTab}`
        : `${activeTransactionSection}:prop:${activePropertyStageTab}`;

  return {
    activeTransactionSection,
    setActiveTransactionSection,
    activeLeadStatusTab,
    setActiveLeadStatusTab,
    activeCerereStatusTab,
    setActiveCerereStatusTab,
    activePropertyStageTab,
    setActivePropertyStageTab,
    activeContractSubTab,
    setActiveContractSubTab,
    activeSidebarItem,
    setActiveSidebarItem,
    selectedLead,
    setSelectedLead,
    selectedContact,
    setSelectedContact,
    selectedStaff,
    setSelectedStaff,
    isEditingDetails,
    setIsEditingDetails,
    lastVisitedTimes,
    setLastVisitedTimes,
    activeSubTabKey,
    prevPathnameRef,
    closingDetailRouteRef,
    skipRouteClearRef,
    pendingTargetPathRef,
    navigationStackRef,
    selectedLeadRef,
    restoreSnapshot,
    handleSelectSection,
    handleSelectSidebarItem,
    handleSelectContractSubTab,
    handleLeadClick,
    handleContactClick,
    handleStaffClick,
    handleCloseDetails,
    handleCloseContactDetails,
    handleCloseStaffDetails,
    navigateToLeadRecord,
  };
}

export interface UseHomeLeadRouteSyncParams {
  leads: Lead[];
  user: any;
  tenantRole?: string;
  effectiveModules?: readonly string[];
  activeSubTabKey: string;
  selectedLead: Lead | null;
  selectedLeadRef: React.MutableRefObject<Lead | null>;
  setSelectedLead: React.Dispatch<React.SetStateAction<Lead | null>>;
  setIsEditingDetails: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveSidebarItem: React.Dispatch<React.SetStateAction<NavSubItem>>;
  setActiveTransactionSection: React.Dispatch<React.SetStateAction<TransactionSection>>;
  setLastVisitedTimes: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  prevPathnameRef: React.MutableRefObject<string>;
  closingDetailRouteRef: React.MutableRefObject<boolean>;
  skipRouteClearRef: React.MutableRefObject<boolean>;
  pendingTargetPathRef: React.MutableRefObject<string | null>;
  navigationStackRef: React.MutableRefObject<WorkspaceNavigationSnapshot[]>;
  restoreSnapshot: (
    snapshot: WorkspaceNavigationSnapshot,
    options?: { skipNavigate?: boolean }
  ) => void;
  lastOptimisticUpdateRef: React.MutableRefObject<{ id: string; time: number } | null>;
  selectedQuickViewLead: Lead | null;
  isQuickViewOpen: boolean;
  setSelectedQuickViewLead: React.Dispatch<React.SetStateAction<Lead | null>>;
}

export function useHomeLeadRouteSync(params: UseHomeLeadRouteSyncParams) {
  const {
    leads,
    user,
    tenantRole,
    effectiveModules,
    activeSubTabKey,
    selectedLead,
    selectedLeadRef,
    setSelectedLead,
    setIsEditingDetails,
    setActiveSidebarItem,
    setActiveTransactionSection,
    setLastVisitedTimes,
    prevPathnameRef,
    closingDetailRouteRef,
    skipRouteClearRef,
    pendingTargetPathRef,
    navigationStackRef,
    restoreSnapshot,
    lastOptimisticUpdateRef,
    selectedQuickViewLead,
    isQuickViewOpen,
    setSelectedQuickViewLead,
  } = params;

  const location = useLocation();
  const navigate = useNavigate();

  // Mark active sub-tab visited
  useEffect(() => {
    setLastVisitedTimes((prev) => {
      const updated = { ...prev, [activeSubTabKey]: Date.now() };
      try {
        localStorage.setItem("lastVisited_tabs", JSON.stringify(updated));
      } catch {
        // ignore storage errors
      }
      return updated;
    });
  }, [activeSubTabKey, leads, setLastVisitedTimes]);

  // Deep-link URL routing (/leads/:id, /cereri/:id, /proprietati/:id) + browser Back origin restoration
  useEffect(() => {
    if (pendingTargetPathRef.current) {
      if (location.pathname !== pendingTargetPathRef.current) {
        return;
      }
      pendingTargetPathRef.current = null;
      closingDetailRouteRef.current = false;
      prevPathnameRef.current = location.pathname;
      return;
    }

    if (
      location.pathname !== prevPathnameRef.current &&
      !closingDetailRouteRef.current &&
      navigationStackRef.current.length > 0
    ) {
      const topSnapshot = navigationStackRef.current[navigationStackRef.current.length - 1];
      if (topSnapshot && (topSnapshot.pathname || "/") === location.pathname) {
        navigationStackRef.current.pop();
        restoreSnapshot(topSnapshot, { skipNavigate: true });
        prevPathnameRef.current = location.pathname;
        return;
      }
    }

    const leadMatch = matchPath("/leads/:id", location.pathname);
    const cerereMatch = matchPath("/cereri/:id", location.pathname);
    const propertyMatch = matchPath("/proprietati/:id", location.pathname);
    const targetId =
      leadMatch?.params?.id || cerereMatch?.params?.id || propertyMatch?.params?.id;

    if (targetId) {
      if (closingDetailRouteRef.current) {
        prevPathnameRef.current = location.pathname;
        return;
      }

      if (leadMatch) {
        if (!canAccessCrmSection(tenantRole, "Lead-uri")) {
          setSelectedLead(null);
          setActiveSidebarItem(getDefaultAllowedCrmSection(tenantRole));
          navigate("/", { replace: true });
          return;
        }
        setActiveSidebarItem("Lead-uri");
      } else if (cerereMatch) {
        if (!canAccessCrmSection(tenantRole, "Cereri")) {
          setSelectedLead(null);
          setActiveSidebarItem(getDefaultAllowedCrmSection(tenantRole));
          navigate("/", { replace: true });
          return;
        }
        setActiveSidebarItem("Cereri");
      } else if (propertyMatch) {
        if (!canAccessCrmSection(tenantRole, "Proprietati")) {
          setSelectedLead(null);
          setActiveSidebarItem(getDefaultAllowedCrmSection(tenantRole));
          navigate("/", { replace: true });
          return;
        }
        setActiveSidebarItem("Proprietati");
      }

      const found = leads.find((l) => l.id === targetId);
      if (found) {
        const foundTx = getRecordTransactionSection(found);
        if (!hasTransactionVerticalAccess(effectiveModules, foundTx)) {
          const fallback = resolveAllowedFallbackTarget(tenantRole, effectiveModules);
          setSelectedLead(null);
          if (fallback.tx) setActiveTransactionSection(fallback.tx);
          setActiveSidebarItem(fallback.sidebarItem);
          navigate("/", { replace: true });
          return;
        }
        setActiveTransactionSection(foundTx);
        if (selectedLeadRef.current?.id !== found.id) {
          setSelectedLead(found);
          setIsEditingDetails(false);
        }
      } else if (user) {
        let cancelled = false;
        void leadsService.getLead(targetId).then((fetched) => {
          if (!cancelled && fetched && !closingDetailRouteRef.current) {
            const fetchedTx = getRecordTransactionSection(fetched);
            if (!hasTransactionVerticalAccess(effectiveModules, fetchedTx)) {
              const fallback = resolveAllowedFallbackTarget(tenantRole, effectiveModules);
              setSelectedLead(null);
              if (fallback.tx) setActiveTransactionSection(fallback.tx);
              setActiveSidebarItem(fallback.sidebarItem);
              navigate("/", { replace: true });
              return;
            }
            setActiveTransactionSection(fetchedTx);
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
  }, [
    location.pathname,
    leads,
    user,
    tenantRole,
    effectiveModules,
    navigate,
    closingDetailRouteRef,
    prevPathnameRef,
    skipRouteClearRef,
    pendingTargetPathRef,
    navigationStackRef,
    restoreSnapshot,
    selectedLeadRef,
    setSelectedLead,
    setIsEditingDetails,
    setActiveSidebarItem,
    setActiveTransactionSection,
  ]);

  // Lazy canonical/global hydration for selectedLead
  useEffect(() => {
    if (!selectedLead?.id || !needsCanonicalHydration(selectedLead)) return;
    let cancelled = false;
    const targetId = selectedLead.id;
    void leadsService.getLead(targetId).then((canonical) => {
      if (cancelled || !canonical) return;
      setSelectedLead((prev) =>
        prev && prev.id === targetId ? { ...prev, ...canonical, isSummary: false } : prev
      );
    });
    return () => {
      cancelled = true;
    };
  }, [
    selectedLead?.id,
    selectedLead?.isSummary,
    selectedLead?.isDetached,
    selectedLead?._globalHydrated,
    setSelectedLead,
  ]);

  // Lazy canonical/global hydration for Quick View modal
  useEffect(() => {
    if (
      !isQuickViewOpen ||
      !selectedQuickViewLead?.id ||
      !needsCanonicalHydration(selectedQuickViewLead)
    ) {
      return;
    }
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
  }, [
    isQuickViewOpen,
    selectedQuickViewLead?.id,
    selectedQuickViewLead?.isSummary,
    selectedQuickViewLead?.isDetached,
    selectedQuickViewLead?._globalHydrated,
    setSelectedQuickViewLead,
  ]);

  // Summary-safe live sync for selectedLead with 10s optimistic protection
  useEffect(() => {
    const currentSelected = selectedLeadRef.current;
    if (!currentSelected || leads.length === 0) return;

    const currentLead = leads.find((l) => l.id === currentSelected.id);
    if (!currentLead) return;

    if (
      lastOptimisticUpdateRef.current?.id === currentSelected.id &&
      Date.now() - lastOptimisticUpdateRef.current.time < 10000
    ) {
      return;
    }

    if (isSummaryLeadRecord(currentLead) && !isSummaryLeadRecord(currentSelected)) {
      const summaryChanged =
        currentLead.status !== currentSelected.status ||
        currentLead.price !== currentSelected.price ||
        currentLead.title !== currentSelected.title ||
        currentLead.zone !== currentSelected.zone ||
        currentLead.ownerName !== currentSelected.ownerName ||
        currentLead.ownerPhone !== currentSelected.ownerPhone ||
        currentLead.propertyId !== currentSelected.propertyId ||
        Number(currentLead.docVersion || 0) > Number(currentSelected.docVersion || 0);

      if (summaryChanged) {
        const versionAdvanced =
          Number(currentLead.docVersion || 0) > Number(currentSelected.docVersion || 0);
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

    const leadCompare = {
      ...currentLead,
      createdAt: null,
      updatedAt: null,
      lastMovedAt: null,
    };
    const selectedCompare = {
      ...currentSelected,
      createdAt: null,
      updatedAt: null,
      lastMovedAt: null,
    };

    if (JSON.stringify(leadCompare) !== JSON.stringify(selectedCompare)) {
      setSelectedLead(currentLead);
    }
  }, [leads, selectedLead?.id, selectedLeadRef, lastOptimisticUpdateRef, setSelectedLead]);
}
