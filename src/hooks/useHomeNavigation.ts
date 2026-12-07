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
import {
  canAccessCrmSection,
  getDefaultAllowedCrmSection,
} from "../core/tenancy/svc_rbac";

export interface UseHomeNavigationParams {
  user: any;
  tenantRole?: string;
}

export function useHomeNavigation(params: UseHomeNavigationParams) {
  const { user, tenantRole } = params;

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
  const closingDetailRouteRef = useRef(false);
  const skipRouteClearRef = useRef(false);
  const selectedLeadRef = useRef<Lead | null>(selectedLead);
  selectedLeadRef.current = selectedLead;
  const selectedContactRef = useRef<Contact | null>(selectedContact);
  selectedContactRef.current = selectedContact;

  const clearDetailViewForNavigation = useCallback(() => {
    if (selectedLeadRef.current || location.pathname !== "/") {
      if (location.pathname !== "/") {
        closingDetailRouteRef.current = true;
      }
      setSelectedLead(null);
      setIsEditingDetails(false);
      if (location.pathname !== "/") {
        navigate("/");
      }
    }
    if (selectedContactRef.current) {
      setSelectedContact(null);
    }
  }, [location.pathname, navigate]);

  const handleSelectSection = useCallback(
    (tx: TransactionSection, subItem: CrmEntityNavItem) => {
      if (!canAccessCrmSection(tenantRole, subItem)) {
        toast.error("Rolul dumneavoastră nu are acces la această secțiune.");
        return;
      }
      clearDetailViewForNavigation();
      setActiveTransactionSection(tx);
      setActiveSidebarItem(subItem);
    },
    [tenantRole, clearDetailViewForNavigation]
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
      clearDetailViewForNavigation();
      setActiveSidebarItem(normalized);
      if (normalized === "Contracte") {
        setActiveContractSubTab("Toate");
      }
    },
    [tenantRole, clearDetailViewForNavigation]
  );

  const handleSelectContractSubTab = useCallback(
    (subTab: ContractSubTab) => {
      if (!canAccessCrmSection(tenantRole, "Contracte")) {
        toast.error("Rolul dumneavoastră nu are acces la secțiunea Documente.");
        return;
      }
      clearDetailViewForNavigation();
      setActiveSidebarItem("Contracte");
      setActiveContractSubTab(subTab);
    },
    [tenantRole, clearDetailViewForNavigation]
  );

  const handleLeadClick = useCallback(
    (lead: Lead) => {
      closingDetailRouteRef.current = false;
      const recordTx = getRecordTransactionSection(lead);

      if (isCerereRecord(lead)) {
        if (!canAccessCrmSection(tenantRole, "Cereri")) {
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
        if (!canAccessCrmSection(tenantRole, "Lead-uri")) {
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

      if (!canAccessCrmSection(tenantRole, "Proprietati")) {
        toast.error("Rolul dumneavoastră nu are acces la secțiunea Proprietăți.");
        return;
      }

      setActiveTransactionSection(recordTx);
      setActiveSidebarItem("Proprietati");
      setSelectedLead(lead);
      setIsEditingDetails(false);
      if (lead.id) {
        navigate(`/proprietati/${lead.id}`);
      } else if (location.pathname !== "/") {
        skipRouteClearRef.current = true;
        navigate("/");
      }
    },
    [location.pathname, navigate, tenantRole]
  );

  const handleCloseDetails = useCallback(() => {
    if (location.pathname !== "/") {
      closingDetailRouteRef.current = true;
    }
    setIsEditingDetails(false);
    setSelectedLead(null);
    if (location.pathname !== "/") {
      navigate("/");
    }
  }, [location.pathname, navigate]);

  const navigateToLeadRecord = useCallback(
    (targetLead: Lead) => {
      closingDetailRouteRef.current = false;
      const targetTx = getRecordTransactionSection(targetLead);
      if (isCerereRecord(targetLead)) {
        handleSelectSection(targetTx, "Cereri");
        if (targetLead.id) navigate(`/cereri/${targetLead.id}`);
      } else if (isClientLeadRecord(targetLead)) {
        handleSelectSection(targetTx, "Lead-uri");
        if (targetLead.id) navigate(`/leads/${targetLead.id}`);
      } else {
        handleSelectSection(targetTx, "Proprietati");
        if (targetLead.id) navigate(`/proprietati/${targetLead.id}`);
      }
      setSelectedLead(targetLead);
    },
    [handleSelectSection, navigate]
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

  // Enforce RBAC whenever role or active section changes
  useEffect(() => {
    if (!tenantRole) return;
    if (!canAccessCrmSection(tenantRole, activeSidebarItem)) {
      const fallbackSection = getDefaultAllowedCrmSection(tenantRole);
      setActiveSidebarItem(fallbackSection);
      setSelectedLead(null);
      setSelectedContact(null);
      setIsEditingDetails(false);
      if (location.pathname !== "/") {
        navigate("/", { replace: true });
      }
    }
  }, [tenantRole, activeSidebarItem, location.pathname, navigate]);

  // Redirect ?calendar=true query param into Calendar section
  useEffect(() => {
    if (location.search.includes("calendar=true")) {
      if (canAccessCrmSection(tenantRole, "Calendar")) {
        handleSelectSidebarItem("Calendar");
      }
      navigate("/", { replace: true });
    }
  }, [location.search, navigate, tenantRole, handleSelectSidebarItem]);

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
    isEditingDetails,
    setIsEditingDetails,
    lastVisitedTimes,
    setLastVisitedTimes,
    activeSubTabKey,
    prevPathnameRef,
    closingDetailRouteRef,
    skipRouteClearRef,
    selectedLeadRef,
    handleSelectSection,
    handleSelectSidebarItem,
    handleSelectContractSubTab,
    handleLeadClick,
    handleCloseDetails,
    navigateToLeadRecord,
  };
}

export interface UseHomeLeadRouteSyncParams {
  leads: Lead[];
  user: any;
  tenantRole?: string;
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

  // Deep-link URL routing (/leads/:id, /cereri/:id, /proprietati/:id)
  useEffect(() => {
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
        setActiveTransactionSection(getRecordTransactionSection(found));
        if (selectedLeadRef.current?.id !== found.id) {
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
  }, [
    location.pathname,
    leads,
    user,
    tenantRole,
    navigate,
    closingDetailRouteRef,
    prevPathnameRef,
    skipRouteClearRef,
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
