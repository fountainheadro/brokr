import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Briefcase,
  Building2,
  ChevronRight,
  CreditCard,
  FileSignature,
  Globe,
  GraduationCap,
  Headphones,
  Layers,
  LayoutDashboard,
  Loader2,
  MessageCircle,
  MessageSquare,
  Receipt,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Wallet,
} from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../../lib/firebase";
import { getApiAuthHeaders } from "../../lib/apiAuth";
import { lazyWithRetry } from "../../utils/lazyWithRetry";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import {
  ROLE_DISPLAY_LABELS,
  canAccessAnyAgencyAdminPage,
  normalizeUserRole,
} from "../../core/tenancy/svc_rbac";
import {
  ADMINISTRATIV_NAV_TREE,
  resolveAdministrativRoute,
  type ResolvedAdministrativRoute,
} from "../../core/agency/cfg_admin-workspace-nav";
import {
  resolveAdminTeamPathForRole,
  type AdminSearchIndexItem,
} from "../../core/agency/cfg_admin-search-index";
import {
  deleteAdminTeamMember,
  fetchAdminTeamMembers,
  resolveAdminTeamRoleFromRouteId,
  toggleSuspendAdminTeamMember,
  type AdminTeamMember,
} from "../../core/agency/svc_admin-workspace-team";
import type { ContractTemplate } from "../../types/contracts";
import type { AcademyGuide } from "../../core/academy/typ_academy";
import type { ModuleId } from "../../core/subscription/typ_subscription";
import { notificationsService, type Notification } from "../../services/notificationsService";
import { Header } from "../../components/Header";
import { OrgAdminHeaderSearch } from "../../ui/organisms/agency/org_admin-header-search";
import { OrgAdministrativSidebar } from "../../ui/organisms/agency/org_admin-workspace-sidebar";
import { OrgAdministrativTeamTable } from "../../ui/organisms/agency/org_admin-workspace-team-table";
import { OrgAdministrativMemberDetail } from "../../ui/organisms/agency/org_admin-workspace-member-detail";
import { OrgAdministrativModulesConfig } from "../../ui/organisms/agency/org_admin-workspace-modules-config";
import { OrgAdministrativAgentReports } from "../../ui/organisms/agency/org_admin-workspace-agent-reports";
import { OrgAdministrativCallCenterReports } from "../../ui/organisms/agency/org_admin-workspace-call-center-reports";
import { OrgAdministrativSocialMediaConfig } from "../../ui/organisms/agency/org_admin-workspace-social-media-config";
import { MolPageHeaderBar } from "../../ui/molecules/common/mol_page-header-bar";
import { MolPageSubmenuBar } from "../../ui/molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs } from "../../ui/molecules/common/mol_submenu-tabs";

const NotificationsModal = lazyWithRetry(() =>
  import("../../components/NotificationsModal").then((m) => ({ default: m.NotificationsModal }))
);
const PgAgencyAdminContracts = lazyWithRetry(() =>
  import("./pg_agency-admin-contracts").then((m) => ({ default: m.PgAgencyAdminContracts }))
);
const PgAgencyAdminAcademy = lazyWithRetry(() =>
  import("./pg_agency-admin-academy").then((m) => ({ default: m.PgAgencyAdminAcademy }))
);
const PgAgencyAdminSettings = lazyWithRetry(() =>
  import("./pg_agency-admin-settings").then((m) => ({ default: m.PgAgencyAdminSettings }))
);
const OrgAgencyPortalsManager = lazyWithRetry(() =>
  import("../../ui/organisms/portals/org_agency-portals-manager").then((m) => ({
    default: m.OrgAgencyPortalsManager,
  }))
);
const OrgAdministrativWhatsAppConfig = lazyWithRetry(() =>
  import("../../ui/organisms/agency/org_admin-workspace-whatsapp-config").then((m) => ({
    default: m.OrgAdministrativWhatsAppConfig,
  }))
);

function getAdminRouteIcon(route: ResolvedAdministrativRoute): React.ReactNode {
  const props = { size: 16, className: "text-brand-gold shrink-0" };
  switch (route.id) {
    case "dashboard":
      return <LayoutDashboard {...props} />;
    case "rapoarte-call-center":
    case "echipa-call-center":
      return <Headphones {...props} />;
    case "rapoarte-agenti":
    case "echipa-agenti":
      return <UserCheck {...props} />;
    case "echipa-back-office":
      return <Briefcase {...props} />;
    case "echipa-management":
      return <SlidersHorizontal {...props} />;
    case "echipa-administratori":
      return <ShieldCheck {...props} />;
    case "comunicare-chat":
      return <MessageSquare {...props} />;
    case "comunicare-academie":
      return <GraduationCap {...props} />;
    case "documente":
      return <FileSignature {...props} />;
    case "configurare-identitate-date-generale":
    case "configurare-identitate-branding":
      return <Building2 {...props} />;
    case "configurare-module":
      return <Layers {...props} />;
    case "configurare-publicare":
      return <Globe {...props} />;
    case "configurare-social-media":
      return <Share2 {...props} />;
    case "configurare-whatsapp":
      return <MessageCircle {...props} />;
    case "abonament-configurare":
      return <CreditCard {...props} />;
    case "abonament-metode-de-plata":
      return <Wallet {...props} />;
    case "abonament-facturi":
      return <Receipt {...props} />;
    default:
      return <LayoutDashboard {...props} />;
  }
}

export const PgAgencyAdministrativ: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { tenantContext, isLoading: isTenantLoading } = useTenantContext();

  const [currentUser, setCurrentUser] = useState<any>(auth.currentUser);
  const [isPlatformSuperAdmin, setIsPlatformSuperAdmin] = useState(false);
  const [isVerifyingSuperAdmin, setIsVerifyingSuperAdmin] = useState(false);

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("brokr_agency_admin_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notificationsReady, setNotificationsReady] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);

  // Administrativ > Echipă state
  const [teamMembers, setTeamMembers] = useState<AdminTeamMember[]>([]);
  const [isTeamLoading, setIsTeamLoading] = useState(false);
  const [teamLoadError, setTeamLoadError] = useState<string | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [selectedTeamMember, setSelectedTeamMember] = useState<AdminTeamMember | null>(null);
  const [openDetailInEditMode, setOpenDetailInEditMode] = useState(false);

  // Deep-link requests triggered from Administrativ top search bar
  const searchReqSeqRef = useRef(0);
  const pendingSearchMemberRef = useRef<AdminTeamMember | null>(null);
  const [pendingTemplateToEdit, setPendingTemplateToEdit] = useState<{
    template: ContractTemplate;
    requestId: number;
  } | null>(null);
  const [pendingDocumentStep, setPendingDocumentStep] = useState<{
    step: 1 | 2 | 3 | 4;
    requestId: number;
  } | null>(null);
  const [pendingGuideToEdit, setPendingGuideToEdit] = useState<{
    guide: AcademyGuide;
    chapterId?: string;
    requestId: number;
  } | null>(null);
  const [pendingSectionFocus, setPendingSectionFocus] = useState<{
    anchorId: string;
    requestId: number;
  } | null>(null);
  const [pendingModuleFocus, setPendingModuleFocus] = useState<{
    moduleId: ModuleId;
    requestId: number;
  } | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setCurrentUser(u));
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!notificationsReady || !currentUser) return;
    const unsub = notificationsService.getNotifications((items) => {
      setNotifications(items);
    });
    return () => unsub();
  }, [notificationsReady, currentUser]);

  const roleKey = normalizeUserRole(tenantContext?.role);
  const roleLabel = ROLE_DISPLAY_LABELS[roleKey] || roleKey;
  const hasAgencyAdminRole = canAccessAnyAgencyAdminPage(roleKey);

  useEffect(() => {
    if (hasAgencyAdminRole || !currentUser) {
      setIsVerifyingSuperAdmin(false);
      return;
    }
    let active = true;
    setIsVerifyingSuperAdmin(true);
    void (async () => {
      try {
        const headers = await getApiAuthHeaders();
        const res = await fetch("/api/platform/me", { headers });
        if (active) setIsPlatformSuperAdmin(res.ok);
      } catch {
        if (active) setIsPlatformSuperAdmin(false);
      } finally {
        if (active) setIsVerifyingSuperAdmin(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [hasAgencyAdminRole, currentUser]);

  const activeRoute = useMemo(
    () => resolveAdministrativRoute(location.pathname),
    [location.pathname]
  );

  const activeTeamRole = useMemo(
    () => (activeRoute.topGroupId === "echipa" ? resolveAdminTeamRoleFromRouteId(activeRoute.id) : null),
    [activeRoute.topGroupId, activeRoute.id]
  );

  // Close open member detail and clear stale deep-link requests when navigating between sections
  useEffect(() => {
    if (activeRoute.id !== "documente") {
      setPendingTemplateToEdit(null);
      setPendingDocumentStep(null);
    }
    if (activeRoute.id !== "comunicare-academie") {
      setPendingGuideToEdit(null);
    }
    if (activeRoute.id !== "configurare-module") {
      setPendingModuleFocus(null);
    }
    if (
      activeRoute.id !== "configurare-identitate-date-generale" &&
      activeRoute.id !== "configurare-identitate-branding" &&
      activeRoute.id !== "configurare-whatsapp"
    ) {
      setPendingSectionFocus(null);
    }

    if (pendingSearchMemberRef.current) {
      const target = pendingSearchMemberRef.current;
      pendingSearchMemberRef.current = null;
      setSelectedTeamMember(target);
      setOpenDetailInEditMode(false);
      return;
    }
    setSelectedTeamMember(null);
    setOpenDetailInEditMode(false);
  }, [activeRoute.id]);

  const loadTeamMembers = useCallback(async () => {
    if (!tenantContext?.tenantId) return;
    setIsTeamLoading(true);
    setTeamLoadError(null);
    try {
      const list = await fetchAdminTeamMembers();
      setTeamMembers(list);
    } catch (err: any) {
      setTeamLoadError(err?.message || "Eroare la încărcarea membrilor echipei.");
    } finally {
      setIsTeamLoading(false);
    }
  }, [tenantContext?.tenantId]);

  useEffect(() => {
    if (activeTeamRole && tenantContext?.tenantId) {
      void loadTeamMembers();
    }
  }, [activeTeamRole, tenantContext?.tenantId, loadTeamMembers]);

  const filteredRoleMembers = useMemo(() => {
    if (!activeTeamRole) return [];
    return teamMembers.filter((m) => normalizeUserRole(m.role) === activeTeamRole);
  }, [teamMembers, activeTeamRole]);

  const handleToggleSidebar = useCallback(() => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("brokr_agency_admin_sidebar_collapsed", String(next));
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  }, []);

  const handleOpenNotifications = useCallback(() => {
    setNotificationsReady(true);
    setIsNotificationsOpen(true);
  }, []);

  const handleSelectNotification = useCallback(
    (notification: Notification) => {
      setIsNotificationsOpen(false);
      if (notification.url) {
        navigate(notification.url);
        return;
      }
      navigate("/");
    },
    [navigate]
  );

  const handleSelectTeamMember = useCallback((member: AdminTeamMember) => {
    setOpenDetailInEditMode(false);
    setSelectedTeamMember(member);
  }, []);

  const handleSearchSelectPageOrSection = useCallback(
    (item: AdminSearchIndexItem) => {
      pendingSearchMemberRef.current = null;
      setSelectedTeamMember(null);
      setOpenDetailInEditMode(false);
      const reqId = ++searchReqSeqRef.current;

      if (item.documentStep) {
        setPendingDocumentStep({ step: item.documentStep, requestId: reqId });
      }
      if (item.sectionAnchorId) {
        setPendingSectionFocus({ anchorId: item.sectionAnchorId, requestId: reqId });
      }
      if (item.moduleId) {
        setPendingModuleFocus({ moduleId: item.moduleId, requestId: reqId });
      }
      if (location.pathname !== item.path) {
        navigate(item.path);
      }
    },
    [location.pathname, navigate]
  );

  const handleSearchSelectMember = useCallback(
    (member: AdminTeamMember) => {
      const targetPath = resolveAdminTeamPathForRole(member.role);
      setOpenDetailInEditMode(false);
      if (location.pathname !== targetPath) {
        pendingSearchMemberRef.current = member;
        navigate(targetPath);
      } else {
        setSelectedTeamMember(member);
      }
    },
    [location.pathname, navigate]
  );

  const handleSearchSelectDocumentTemplate = useCallback(
    (template: ContractTemplate) => {
      pendingSearchMemberRef.current = null;
      setSelectedTeamMember(null);
      setOpenDetailInEditMode(false);
      const reqId = ++searchReqSeqRef.current;
      setPendingTemplateToEdit({ template, requestId: reqId });
      if (location.pathname !== "/agency/admin/documente") {
        navigate("/agency/admin/documente");
      }
    },
    [location.pathname, navigate]
  );

  const handleSearchSelectAcademyGuide = useCallback(
    (guide: AcademyGuide, chapterId?: string) => {
      pendingSearchMemberRef.current = null;
      setSelectedTeamMember(null);
      setOpenDetailInEditMode(false);
      const reqId = ++searchReqSeqRef.current;
      setPendingGuideToEdit({ guide, chapterId, requestId: reqId });
      if (location.pathname !== "/agency/admin/comunicare/academie") {
        navigate("/agency/admin/comunicare/academie");
      }
    },
    [location.pathname, navigate]
  );

  const handleEditTeamMember = useCallback((member: AdminTeamMember) => {
    setOpenDetailInEditMode(true);
    setSelectedTeamMember(member);
  }, []);

  const handleMemberUpdated = useCallback((updated: AdminTeamMember) => {
    setTeamMembers((prev) =>
      prev.map((m) =>
        m.userId === updated.userId ||
        m.id === updated.id ||
        m.email.toLowerCase() === updated.email.toLowerCase()
          ? { ...m, ...updated }
          : m
      )
    );
    setSelectedTeamMember(updated);
  }, []);

  const handleToggleSuspendMember = useCallback(async (member: AdminTeamMember) => {
    const key = member.id || member.userId || member.email;
    setBusyMemberId(key);
    try {
      const updated = await toggleSuspendAdminTeamMember(member);
      setTeamMembers((prev) =>
        prev.map((m) =>
          m.userId === member.userId || m.id === member.id ? { ...m, status: updated.status } : m
        )
      );
      toast.success(
        updated.status === "suspended"
          ? `Contul ${member.name} a fost suspendat.`
          : `Contul ${member.name} a fost reactivat.`
      );
    } catch (err: any) {
      toast.error(err?.message || "Eroare la actualizarea stării contului.");
    } finally {
      setBusyMemberId(null);
    }
  }, []);

  const handleDeleteMember = useCallback(async (member: AdminTeamMember) => {
    const key = member.id || member.userId || member.email;
    setBusyMemberId(key);
    try {
      await deleteAdminTeamMember(member);
      setTeamMembers((prev) =>
        prev.filter((m) => m.userId !== member.userId && m.id !== member.id)
      );
      toast.success(`Membrul ${member.name} a fost șters din echipă.`);
    } catch (err: any) {
      toast.error(err?.message || "Eroare la ștergerea membrului.");
    } finally {
      setBusyMemberId(null);
    }
  }, []);

  const handleCloseMobileMenu = useCallback(() => {
    setIsMobileMenuOpen(false);
  }, []);

  const handleCloseMemberDetail = useCallback(() => {
    setSelectedTeamMember(null);
    setOpenDetailInEditMode(false);
  }, []);

  const handleRetryTeamMembers = useCallback(() => {
    void loadTeamMembers();
  }, [loadTeamMembers]);

  const handleToggleSuspendMemberAction = useCallback(
    (member: AdminTeamMember) => {
      void handleToggleSuspendMember(member);
    },
    [handleToggleSuspendMember]
  );

  const handleDeleteMemberAction = useCallback(
    (member: AdminTeamMember) => {
      void handleDeleteMember(member);
    },
    [handleDeleteMember]
  );

  if ((isTenantLoading && !tenantContext) || isVerifyingSuperAdmin) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6 font-sans">
        <div className="inline-flex items-center gap-2 text-[13px] sm:text-xs text-gray-500">
          <Loader2 size={15} className="animate-spin text-brand-gold" />
          <span>Se încarcă zona Administrativ...</span>
        </div>
      </div>
    );
  }

  if (!hasAgencyAdminRole && !isPlatformSuperAdmin) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
            <span className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
              Acces restricționat
            </span>
            <span className="text-[13px] sm:text-[11px] font-medium text-gray-500">Administrativ</span>
          </div>
          <div className="p-6 text-center space-y-4">
            <div className="w-11 h-11 rounded-lg bg-brand-gold/15 border border-brand-gold/30 text-brand-gold flex items-center justify-center mx-auto">
              <ShieldCheck size={20} />
            </div>
            <p className="text-[13px] sm:text-xs text-gray-600 leading-relaxed">
              Rolul curent (<strong className="font-semibold text-brand-navy">{roleLabel}</strong>) nu
              are permisiuni pentru accesarea zonei Administrativ a agenției.
            </p>
            <button
              type="button"
              onClick={() => navigate("/")}
              className="w-full h-[48px] sm:h-9 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md font-semibold text-[13px] sm:text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
            >
              <ArrowLeft size={14} className="text-brand-gold" />
              <span>Înapoi la Operațional</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isDashboard = activeRoute.id === "dashboard";
  const currentUserId = tenantContext?.userId || auth.currentUser?.uid || "";
  const currentUserEmail = tenantContext?.userEmail || auth.currentUser?.email || "";
  const activeRouteIcon = getAdminRouteIcon(activeRoute);

  // Views that render their own MolPageHeaderBar (with dynamic counts or contextual main action buttons)
  const hasSelfPageHeaderBar =
    Boolean(activeTeamRole) ||
    activeRoute.id === "rapoarte-agenti" ||
    activeRoute.id === "rapoarte-call-center" ||
    activeRoute.id === "comunicare-academie" ||
    activeRoute.id === "documente" ||
    activeRoute.id === "configurare-module";

  const shellHeaderTitle =
    activeRoute.tabs && activeRoute.tabs.length > 0
      ? activeRoute.breadcrumbs[activeRoute.breadcrumbs.length - 2] || activeRoute.label
      : activeRoute.label;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-gray-50 font-sans">
      <Toaster
        position="bottom-right"
        toastOptions={{
          duration: 3200,
          style: {
            fontSize: "12px",
            borderRadius: "10px",
          },
        }}
      />

      <OrgAdministrativSidebar
        activeRoute={activeRoute}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={handleCloseMobileMenu}
      />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {(activeTeamRole ||
          activeRoute.id === "rapoarte-agenti" ||
          activeRoute.id === "rapoarte-call-center") &&
        selectedTeamMember ? (
          <OrgAdministrativMemberDetail
            key={selectedTeamMember.userId || selectedTeamMember.id || selectedTeamMember.email}
            member={selectedTeamMember}
            actorRole={roleKey}
            currentUserId={currentUserId}
            currentUserEmail={currentUserEmail}
            initialEditGeneral={openDetailInEditMode}
            onBack={handleCloseMemberDetail}
            onMemberUpdated={handleMemberUpdated}
          />
        ) : (
          <>
            {/* Row 1: Exact Operational Top Header with Administrativ Contextual Search */}
            <Header
              onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
              onNotificationsClick={handleOpenNotifications}
              customSearchSlot={
                <OrgAdminHeaderSearch
                  tenantId={tenantContext?.tenantId}
                  onSelectPageOrSection={handleSearchSelectPageOrSection}
                  onSelectMember={handleSearchSelectMember}
                  onSelectDocumentTemplate={handleSearchSelectDocumentTemplate}
                  onSelectAcademyGuide={handleSearchSelectAcademyGuide}
                />
              }
            />

            {/* Row 2: Exact Operational 42px Page Header Bar (Icon + Title + Main Actions) */}
            {!hasSelfPageHeaderBar && (
              <MolPageHeaderBar
                icon={activeRouteIcon}
                title={shellHeaderTitle}
                titleClassName="text-gray-900"
              />
            )}

            {/* Row 3: Exact Operational Submenu / Tabs Bar (when route defines tabs) */}
            {activeRoute.tabs && activeRoute.tabs.length > 0 && (
              <MolPageSubmenuBar surface="transparent">
                <MolSubmenuTabs
                  activeId={activeRoute.id}
                  onSelect={(tabId) => {
                    const target = activeRoute.tabs?.find((t) => t.id === tabId);
                    if (target) navigate(target.path);
                  }}
                  tabs={activeRoute.tabs.map((tab) => ({
                    id: tab.id,
                    label: tab.label,
                  }))}
                />
              </MolPageSubmenuBar>
            )}

            {activeTeamRole ? (
              <div className="flex-1 min-h-0 overflow-hidden">
                <OrgAdministrativTeamTable
                  icon={activeRouteIcon}
                  roleLabel={activeRoute.label}
                  members={filteredRoleMembers}
                  isLoading={isTeamLoading}
                  loadError={teamLoadError}
                  actorRole={roleKey}
                  currentUserId={currentUserId}
                  currentUserEmail={currentUserEmail}
                  busyMemberId={busyMemberId}
                  onRetry={handleRetryTeamMembers}
                  onSelectMember={handleSelectTeamMember}
                  onEditMember={handleEditTeamMember}
                  onToggleSuspendMember={handleToggleSuspendMemberAction}
                  onDeleteMember={handleDeleteMemberAction}
                />
              </div>
            ) : activeRoute.id === "rapoarte-call-center" ? (
              <div className="flex-1 min-h-0 overflow-hidden">
                <OrgAdministrativCallCenterReports
                  tenantId={tenantContext?.tenantId}
                  onSelectMember={handleSelectTeamMember}
                />
              </div>
            ) : activeRoute.id === "rapoarte-agenti" ? (
              <div className="flex-1 min-h-0 overflow-hidden">
                <OrgAdministrativAgentReports
                  tenantId={tenantContext?.tenantId}
                  onSelectMember={handleSelectTeamMember}
                />
              </div>
            ) : activeRoute.id === "comunicare-academie" ? (
              <Suspense
                fallback={
                  <div className="flex-1 flex items-center justify-center bg-gray-50">
                    <div className="inline-flex items-center gap-2 text-[13px] sm:text-xs text-gray-500">
                      <Loader2 size={14} className="animate-spin text-brand-gold" />
                      <span>Se încarcă editorul Academie...</span>
                    </div>
                  </div>
                }
              >
                <PgAgencyAdminAcademy embedded initialGuideToEdit={pendingGuideToEdit} />
              </Suspense>
            ) : activeRoute.id === "documente" ? (
              <Suspense
                fallback={
                  <div className="flex-1 flex items-center justify-center bg-gray-50">
                    <div className="inline-flex items-center gap-2 text-[13px] sm:text-xs text-gray-500">
                      <Loader2 size={14} className="animate-spin text-brand-gold" />
                      <span>Se încarcă Documente...</span>
                    </div>
                  </div>
                }
              >
                <PgAgencyAdminContracts
                  embedded
                  initialTemplateToEdit={pendingTemplateToEdit}
                  initialStepRequest={pendingDocumentStep}
                />
              </Suspense>
            ) : activeRoute.id === "configurare-identitate-date-generale" ||
              activeRoute.id === "configurare-identitate-branding" ? (
              <Suspense
                fallback={
                  <div className="flex-1 flex items-center justify-center bg-gray-50">
                    <div className="inline-flex items-center gap-2 text-[13px] sm:text-xs text-gray-500">
                      <Loader2 size={14} className="animate-spin text-brand-gold" />
                      <span>Se încarcă setările de identitate...</span>
                    </div>
                  </div>
                }
              >
                <PgAgencyAdminSettings
                  embedded
                  section={
                    activeRoute.id === "configurare-identitate-branding" ? "branding" : "general"
                  }
                  focusSectionRequest={pendingSectionFocus}
                />
              </Suspense>
            ) : activeRoute.id === "configurare-module" ? (
              <OrgAdministrativModulesConfig
                icon={activeRouteIcon}
                focusModuleRequest={pendingModuleFocus}
              />
            ) : activeRoute.id === "configurare-publicare" ? (
              <main className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar bg-gray-50">
                <div className="max-w-5xl mx-auto">
                  <Suspense
                    fallback={
                      <div className="bg-white border border-gray-200 rounded-xl p-8 flex items-center justify-center gap-2 text-[13px] sm:text-xs text-gray-500">
                        <Loader2 size={14} className="animate-spin text-brand-gold" />
                        <span>Se încarcă platformele de publicare...</span>
                      </div>
                    }
                  >
                    <OrgAgencyPortalsManager />
                  </Suspense>
                </div>
              </main>
            ) : activeRoute.id === "comunicare-chat" ? (
              <main className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar bg-gray-50">
                <div className="max-w-3xl mx-auto">
                  <section className="bg-white border border-gray-200 rounded-xl p-5 sm:p-6 space-y-4">
                    <p className="text-[14px] sm:text-xs text-gray-600 leading-relaxed">
                      Conversațiile active cu clienții se desfășoară în zona Operațional →
                      Comunicare → Chat, iar configurarea numărului și șabloanelor aprobate se
                      administrează din Configurare → WhatsApp.
                    </p>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => navigate("/", { state: { openSidebarItem: "Chat" } })}
                        className="h-[44px] sm:h-8 px-3.5 rounded-md bg-brand-navy text-white text-[13px] sm:text-xs font-semibold hover:bg-brand-navy-hover transition-colors cursor-pointer shadow-xs"
                      >
                        Deschide Chat WhatsApp (Operațional)
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("/agency/admin/configurare/whatsapp")}
                        className="h-[44px] sm:h-8 px-3.5 rounded-md border border-gray-200 bg-white text-brand-navy hover:bg-gray-50 text-[13px] sm:text-xs font-medium transition-colors cursor-pointer"
                      >
                        Mergi la Configurare → WhatsApp
                      </button>
                    </div>
                  </section>
                </div>
              </main>
            ) : activeRoute.id === "configurare-social-media" ? (
              <OrgAdministrativSocialMediaConfig />
            ) : activeRoute.id === "configurare-whatsapp" ? (
              <Suspense
                fallback={
                  <div className="flex-1 flex items-center justify-center bg-gray-50">
                    <div className="inline-flex items-center gap-2 text-[13px] sm:text-xs text-gray-500">
                      <Loader2 size={14} className="animate-spin text-brand-gold" />
                      <span>Se încarcă configurarea WhatsApp...</span>
                    </div>
                  </div>
                }
              >
                <OrgAdministrativWhatsAppConfig focusSectionRequest={pendingSectionFocus} />
              </Suspense>
            ) : (
              /* Simplified Administrativ Content Canvas */
              <main className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar bg-gray-50">
                <div className="max-w-5xl mx-auto space-y-5">
                  {activeRoute.description && (
                    <p className="text-[13px] sm:text-xs text-gray-500 leading-relaxed">
                      {activeRoute.description}
                    </p>
                  )}

                  {isDashboard && (
                    <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {ADMINISTRATIV_NAV_TREE.filter((g) => g.id !== "dashboard").map((group) => (
                        <button
                          key={group.id}
                          type="button"
                          onClick={() => navigate(group.path)}
                          className="bg-white border border-gray-200 hover:border-brand-navy/30 rounded-xl p-5 text-left transition-colors cursor-pointer group flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <h2 className="font-title text-[16px] sm:text-[14px] font-semibold text-brand-navy group-hover:text-brand-navy">
                                {group.label}
                              </h2>
                              <ChevronRight
                                size={15}
                                className="text-gray-400 group-hover:text-brand-gold transition-colors shrink-0"
                              />
                            </div>
                            <p className="text-[13px] sm:text-xs text-gray-500 leading-relaxed">
                              {group.description}
                            </p>
                          </div>
                          {group.children && group.children.length > 0 && (
                            <div className="pt-2 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-500 truncate">
                              {group.children.map((c) => c.label).join(" · ")}
                            </div>
                          )}
                        </button>
                      ))}
                    </section>
                  )}
                </div>
              </main>
            )}
          </>
        )}
      </div>

      {notificationsReady && (
        <Suspense fallback={null}>
          <NotificationsModal
            isOpen={isNotificationsOpen}
            onClose={() => setIsNotificationsOpen(false)}
            notifications={notifications}
            onSelectNotification={handleSelectNotification}
          />
        </Suspense>
      )}
    </div>
  );
};
