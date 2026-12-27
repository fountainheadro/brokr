import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronDown, ChevronRight, Loader2, ShieldCheck } from "lucide-react";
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
import { resolveSyncedCurrentUserProfile } from "../../utils/userProfileSync";
import {
  ADMINISTRATIV_NAV_TREE,
  resolveAdministrativRoute,
} from "../../core/agency/cfg_admin-workspace-nav";
import {
  deleteAdminTeamMember,
  fetchAdminTeamMembers,
  resolveAdminTeamRoleFromRouteId,
  toggleSuspendAdminTeamMember,
  type AdminTeamMember,
} from "../../core/agency/svc_admin-workspace-team";
import { OrgAdministrativSidebar } from "../../ui/organisms/agency/org_admin-workspace-sidebar";
import { OrgAdministrativTeamTable } from "../../ui/organisms/agency/org_admin-workspace-team-table";
import { OrgAdministrativMemberDetail } from "../../ui/organisms/agency/org_admin-workspace-member-detail";
import { OrgAdministrativModulesConfig } from "../../ui/organisms/agency/org_admin-workspace-modules-config";
import { OrgAdministrativAgentReports } from "../../ui/organisms/agency/org_admin-workspace-agent-reports";
import { OrgAdministrativCallCenterReports } from "../../ui/organisms/agency/org_admin-workspace-call-center-reports";
import { OrgAdministrativSocialMediaConfig } from "../../ui/organisms/agency/org_admin-workspace-social-media-config";
import { MolPageSubmenuBar } from "../../ui/molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs } from "../../ui/molecules/common/mol_submenu-tabs";

const ProfileDrawer = lazyWithRetry(() =>
  import("../../components/ProfileDrawer").then((m) => ({ default: m.ProfileDrawer }))
);
const StatsModal = lazyWithRetry(() =>
  import("../../components/StatsModal").then((m) => ({ default: m.StatsModal }))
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

export const PgAgencyAdministrativ: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { tenant, membership, tenantContext, isLoading: isTenantLoading } = useTenantContext();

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
  const [isProfileDrawerOpen, setIsProfileDrawerOpen] = useState(false);
  const [profileDrawerReady, setProfileDrawerReady] = useState(false);
  const [isStatsModalOpen, setIsStatsModalOpen] = useState(false);
  const [statsModalReady, setStatsModalReady] = useState(false);

  // Administrativ > Echipă state
  const [teamMembers, setTeamMembers] = useState<AdminTeamMember[]>([]);
  const [isTeamLoading, setIsTeamLoading] = useState(false);
  const [teamLoadError, setTeamLoadError] = useState<string | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [selectedTeamMember, setSelectedTeamMember] = useState<AdminTeamMember | null>(null);
  const [openDetailInEditMode, setOpenDetailInEditMode] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setCurrentUser(u));
    return () => unsub();
  }, []);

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

  // Close open member detail when navigating between sections/roles
  useEffect(() => {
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

  const openProfileDrawer = useCallback(() => {
    setProfileDrawerReady(true);
    setIsProfileDrawerOpen(true);
  }, []);

  const openStatsModal = useCallback(() => {
    setStatsModalReady(true);
    setIsStatsModalOpen(true);
  }, []);

  const handleSelectTeamMember = useCallback((member: AdminTeamMember) => {
    setOpenDetailInEditMode(false);
    setSelectedTeamMember(member);
  }, []);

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

  const syncedProfile = resolveSyncedCurrentUserProfile({
    user: currentUser,
    tenantContext,
    membership,
    tenant,
  });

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
            {/* Top Header matching Operational h-14 bar */}
            <header className="h-[64px] sm:h-14 shrink-0 bg-white border-b border-gray-200 flex items-center justify-between z-20 select-none">
              <div className="flex items-center h-full min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(true)}
                  className="flex md:hidden h-full aspect-square items-center justify-center border-r border-gray-200 bg-white hover:bg-gray-50 transition-colors cursor-pointer select-none shrink-0 focus:outline-none"
                  title="Deschide meniul principal"
                  aria-label="Deschide meniul principal"
                >
                  <span className="font-title text-[26px] sm:text-[22px] font-extrabold tracking-tight text-brand-navy leading-none inline-flex items-baseline">
                    b<span className="text-brand-gold">.</span>
                  </span>
                </button>

                <nav
                  aria-label="Navigare Administrativ"
                  className="flex items-center gap-1.5 px-4 sm:px-6 min-w-0 overflow-hidden"
                >
                  {activeRoute.breadcrumbs.map((crumb, idx) => {
                    const isLast = idx === activeRoute.breadcrumbs.length - 1;
                    return (
                      <React.Fragment key={`${crumb}-${idx}`}>
                        {idx > 0 && (
                          <ChevronRight
                            size={13}
                            className="text-gray-300 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={
                            isLast
                              ? "font-title text-[16px] sm:text-[14px] font-semibold text-brand-navy truncate"
                              : "text-[14px] sm:text-[12px] font-medium text-gray-500 whitespace-nowrap shrink-0 hidden sm:inline"
                          }
                        >
                          {crumb}
                        </span>
                      </React.Fragment>
                    );
                  })}
                </nav>
              </div>

              <div className="flex items-center h-full shrink-0">
                <button
                  type="button"
                  onClick={openProfileDrawer}
                  className="h-full aspect-square md:aspect-auto md:w-auto md:min-w-[192px] flex items-center border-l border-gray-200 pr-0 md:pr-3 hover:bg-gray-50 transition-colors text-left focus:outline-none cursor-pointer select-none shrink-0 group"
                  title="Deschide meniul de profil"
                  aria-label={`${syncedProfile.fullName} - ${syncedProfile.roleLabel}`}
                >
                  <div className="h-full aspect-square bg-brand-navy/5 flex items-center justify-center overflow-hidden shrink-0">
                    {syncedProfile.photoURL ? (
                      <img
                        src={syncedProfile.photoURL}
                        alt={syncedProfile.fullName}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span className="text-[14px] sm:text-sm font-semibold text-brand-navy">
                        {syncedProfile.fullName.charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="hidden md:flex flex-col min-w-0 flex-1 pl-3 pr-2">
                    <span className="text-[13px] sm:text-xs font-semibold text-brand-navy truncate leading-tight">
                      {syncedProfile.fullName}
                    </span>
                    <span className="text-[13px] sm:text-[11px] text-gray-500 truncate leading-tight mt-0.5">
                      {syncedProfile.roleLabel}
                    </span>
                  </div>
                  <ChevronDown
                    size={14}
                    className="hidden md:block text-gray-400 group-hover:text-brand-navy shrink-0"
                  />
                </button>
              </div>
            </header>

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
                <PgAgencyAdminAcademy embedded />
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
                <PgAgencyAdminContracts embedded />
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
                />
              </Suspense>
            ) : activeRoute.id === "configurare-module" ? (
              <OrgAdministrativModulesConfig />
            ) : activeRoute.id === "configurare-publicare" ? (
              <main className="flex-1 overflow-y-auto p-6 custom-scrollbar bg-gray-50">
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
              <main className="flex-1 overflow-y-auto p-6 custom-scrollbar bg-gray-50">
                <div className="max-w-3xl mx-auto">
                  <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-4">
                    <div>
                      <h1 className="font-title text-[18px] sm:text-lg font-semibold text-brand-navy">
                        Chat WhatsApp Business CRM
                      </h1>
                      <p className="text-[15px] sm:text-[13px] text-gray-600 mt-1">
                        Conversațiile active cu clienții se desfășoară în zona Operațional →
                        Comunicare → Chat, iar configurarea numărului și șabloanelor aprobate se
                        administrează din Configurare → WhatsApp.
                      </p>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap pt-1">
                      <button
                        type="button"
                        onClick={() => navigate("/", { state: { openSidebarItem: "Chat" } })}
                        className="h-[48px] sm:h-9 px-4 rounded-lg bg-brand-navy text-white text-[13px] sm:text-xs font-medium hover:bg-brand-navy/90 transition-colors cursor-pointer"
                      >
                        Deschide Chat WhatsApp (Operațional)
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("/agency/admin/configurare/whatsapp")}
                        className="h-[48px] sm:h-9 px-4 rounded-lg border border-gray-200 bg-white text-brand-navy hover:bg-gray-50 text-[13px] sm:text-xs font-medium transition-colors cursor-pointer"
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
                <OrgAdministrativWhatsAppConfig />
              </Suspense>
            ) : (
              /* Clean new Administrativ Content Canvas */
              <main className="flex-1 overflow-y-auto p-6 custom-scrollbar bg-gray-50">
                <div className="max-w-5xl mx-auto space-y-6">
                  <section className="bg-white border border-gray-200 rounded-xl p-6">
                    <div className="flex flex-col gap-1.5">
                      <p className="text-[13px] sm:text-xs text-gray-500">
                        {activeRoute.breadcrumbs.join(" · ")}
                      </p>
                      <h1 className="font-title text-[21px] sm:text-xl font-semibold text-brand-navy tracking-tight">
                        {activeRoute.label}
                      </h1>
                      <p className="text-[15px] sm:text-[13px] text-gray-600 leading-relaxed max-w-2xl">
                        {activeRoute.description}
                      </p>
                    </div>
                  </section>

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

      {profileDrawerReady && (
        <Suspense fallback={null}>
          <ProfileDrawer
            isOpen={isProfileDrawerOpen}
            onClose={() => setIsProfileDrawerOpen(false)}
            onOpenStats={openStatsModal}
          />
        </Suspense>
      )}

      {statsModalReady && (
        <Suspense fallback={null}>
          <StatsModal isOpen={isStatsModalOpen} onClose={() => setIsStatsModalOpen(false)} />
        </Suspense>
      )}
    </div>
  );
};
