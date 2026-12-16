import React, { useState, useEffect, useRef, useCallback, Suspense } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { Loader2, ShieldAlert } from "lucide-react";
import { toast } from "react-hot-toast";
import { lazyWithRetry } from "../utils/lazyWithRetry";
import { Header } from "../components/Header";
import { Sidebar, type CrmEntityNavItem } from "../components/Sidebar";
import { leadsService, type Lead, type TransactionSection } from "../services/leadsService";
import type { Contact } from "../services/contactsService";
import type { Viewing } from "../services/viewingsService";
import type { ContractTemplate, GeneratedContract } from "../types/contracts";
import { useAuth } from "../core/auth/ctx_auth";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { canAccessCrmSection, canManageAgencyMembersRole } from "../core/tenancy/svc_rbac";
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

export const Home: React.FC = () => {
  const navigate = useNavigate();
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
  const [isExtractionRulesOpen, setIsExtractionRulesOpen] = useState(false);
  const [activeUseTemplate, setActiveUseTemplate] = useState<ContractTemplate | null>(null);
  const [activeDraftContract, setActiveDraftContract] = useState<GeneratedContract | null>(null);

  const lastOptimisticUpdateRef = useRef<{ id: string; time: number } | null>(null);

  const nav = useHomeNavigation({
    user,
    tenantRole: tenantContext?.role,
    effectiveModules,
  });

  const needsContactsSubscription = Boolean(
    user &&
      (nav.activeSidebarItem === "Contacte" ||
        nav.activeSidebarItem === "Clienți" ||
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

  const sidebarUnseenIndicators = useSidebarUnseenIndicators({
    uid: user?.uid,
    tenantId: tenant?.id || tenantContext?.tenantId,
    activeSidebarItem: nav.activeSidebarItem,
    activeMatchingSection: nav.activeMatchingSection,
    activeContractSubTab: nav.activeContractSubTab,
    matchingCounts: data.matchingCounts,
    contractTemplates: data.contractTemplates,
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
        <Loader2 size={20} className="animate-spin text-[#BE9662]" />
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
          <div className="w-full space-y-2.5">
            <motion.button
              whileTap={{ scale: 0.98 }}
              onClick={() => navigate("/signup")}
              className="w-full h-10 bg-[#051D35] hover:bg-[#0a2b4a] text-white transition-colors rounded-md font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
            >
              Înregistrează o agenție nouă / Status cerere
            </motion.button>
            <motion.button
              whileTap={{ scale: 0.98 }}
              onClick={() => logout()}
              className="w-full h-9 bg-white hover:bg-gray-50 text-gray-700 border border-gray-300 transition-colors rounded-md font-medium text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              Deconectare / Schimbă contul
            </motion.button>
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
          className="h-10 px-6 bg-[#051D35] hover:bg-[#0a2b4a] text-white transition-colors rounded-md font-semibold text-xs flex items-center justify-center gap-3 shadow-2xs cursor-pointer"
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
    <div className="h-full w-full flex flex-row overflow-hidden bg-gray-50">
      <Sidebar
        activeTransactionSection={nav.activeTransactionSection}
        activeMatchingSection={nav.activeMatchingSection}
        activeCalendarViewMode={nav.activeCalendarViewMode}
        activeSubItem={nav.activeSidebarItem}
        activeContractSubTab={nav.activeContractSubTab}
        onSelectSection={nav.handleSelectSection}
        onSelectMatching={nav.handleSelectMatching}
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
        contractTemplatesCount={data.contractTemplates.length}
        generatedContractsCount={data.generatedContracts.length}
        academyCount={data.academyCount}
        unseenIndicators={sidebarUnseenIndicators}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative">
        <Header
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
          onSelectPersonal={handleOpenPersonalTab}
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
                : nav.activeTransactionSection
            ) ? (
              <MolModuleLockedState
                moduleId={
                  getRequiredModuleForCrmSection(
                    nav.activeSidebarItem,
                    nav.activeSidebarItem === "Matching"
                      ? nav.activeMatchingSection
                      : nav.activeTransactionSection
                  ) || "mod_rentals"
                }
                onBack={() => nav.handleSelectSidebarItem("Contacte")}
                backLabel="Mergi la Contacte"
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
                tenantId={tenant?.id}
                onSelectRecordById={handleContactPropertySelect}
              />
            ) : nav.activeSidebarItem === "Clienți" || nav.activeSidebarItem === "Contacte" ? (
              <Suspense fallback={null}>
                <ContactsView
                  contacts={data.contacts}
                  leads={data.leads}
                  staffMembers={data.personal}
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
                <StaffView personal={data.personal} />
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
                  onAddActivityClick={handleCalendarAddActivity}
                />
              </Suspense>
            ) : nav.activeSidebarItem === "Contracte" ? (
              <Suspense fallback={null}>
                <OrgWorkspaceContractsSection
                  activeContractSubTab={nav.activeContractSubTab}
                  contractTemplates={data.contractTemplates}
                  generatedContracts={data.generatedContracts}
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
            ) : nav.activeSidebarItem === "Academie" ? (
              <Suspense fallback={null}>
                <OrgWorkspaceAcademySection
                  tenantId={tenant?.id || tenantContext?.tenantId}
                  staffMembers={data.personal}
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
            onDeleteRecordById={mutations.handleDeleteRecordById}
            onSelectLead={nav.handleLeadClick}
            onSelectContact={nav.handleContactClick}
            onSelectStaff={nav.handleStaffClick}
            onSelectContract={nav.handleContractClick}
            onContactUpdated={nav.setSelectedContact}
            onStaffUpdated={nav.setSelectedStaff}
            onOpenAddContactModal={handleOpenContactModal}
            onOpenAddActivityModal={handleOpenActivityModal}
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
          onOpenAddContactFromQuickView={handleOpenAddContactFromQuickView}
        />
      </div>
    </div>
  );
};
