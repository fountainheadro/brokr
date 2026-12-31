import React, { useRef, useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import {
  Store,
  Globe,
  Gauge,
  Settings,
  Users,
  CreditCard,
  Workflow,
  FileSignature,
  GraduationCap,
  ArrowLeft,
  ShieldCheck,
  X,
  Loader2,
} from "lucide-react";
import { toast, Toaster, ToastBar } from "react-hot-toast";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import { OrgNavigationSidebar, NavGroup } from "../organisms/common/org_navigation-sidebar";
import {
  ROLE_DISPLAY_LABELS,
  normalizeUserRole,
  canAccessAgencyAdminPage,
  canAccessAgencyAdminPath,
  canAccessAnyAgencyAdminPage,
  type AgencyAdminPageKey,
} from "../../core/tenancy/svc_rbac";
import { getRequiredModuleForAgencyAdminPath } from "../../core/subscription/cfg_modules";
import type { ModuleId } from "../../core/subscription/typ_subscription";
import { MolModuleLockedState } from "../molecules/common/mol_module-locked-state";
import { useScrollDirectionHeader } from "../../hooks/useScrollDirectionHeader";

export interface AgencyAdminLayoutProps {
  title?: string;
  subHeader?: React.ReactNode;
  rightActions?: React.ReactNode;
  fullBleed?: boolean;
  children: React.ReactNode;
}

export const CmpAgencyAdminLayout: React.FC<AgencyAdminLayoutProps> = ({
  title = "Administrare Agenție",
  subHeader,
  rightActions,
  fullBleed = false,
  children,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { tenant, tenantContext, isLoading: isTenantLoading, hasModule } = useTenantContext();
  const headerRef = useRef<HTMLElement | null>(null);
  const isHeaderVisible = useScrollDirectionHeader({ headerRef });

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("brokr_agency_admin_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("brokr_agency_admin_sidebar_collapsed", String(next));
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };

  const roleKey = normalizeUserRole(tenantContext?.role);
  const roleLabel = ROLE_DISPLAY_LABELS[roleKey] || roleKey;
  const hasAnyAdminAccess = canAccessAnyAgencyAdminPage(roleKey);
  const hasCurrentRouteAccess = canAccessAgencyAdminPath(roleKey, location.pathname);

  const allAdminItems: Array<NavGroup["items"][number] & { id: AgencyAdminPageKey }> = [
    {
      id: "overview",
      label: "Panou General",
      onClick: () => navigate("/agency/admin"),
      icon: <Gauge size={17} />,
      active: location.pathname === "/agency/admin",
    },
    {
      id: "piata-imobiliara",
      label: "Piața Imobiliară",
      onClick: () => navigate("/agency/admin/piata-imobiliara"),
      icon: <Store size={17} />,
      active: location.pathname === "/agency/admin/piata-imobiliara",
    },
    {
      id: "publicare",
      label: "Publicare",
      onClick: () => navigate("/agency/admin/publicare"),
      icon: <Globe size={17} />,
      active: location.pathname === "/agency/admin/publicare",
    },
    {
      id: "settings",
      label: "Preferințe",
      onClick: () => navigate("/agency/admin/settings"),
      icon: <Settings size={17} />,
      active: location.pathname === "/agency/admin/settings",
    },
    {
      id: "members",
      label: "Echipă",
      onClick: () => navigate("/agency/admin/members"),
      icon: <Users size={17} />,
      active:
        location.pathname === "/agency/admin/members" ||
        location.pathname.startsWith("/agency/admin/members/"),
    },
    {
      id: "subscription",
      label: "Abonament",
      onClick: () => navigate("/agency/admin/subscription"),
      icon: <CreditCard size={17} />,
      active: location.pathname === "/agency/admin/subscription",
    },
    {
      id: "automatizare",
      label: "Automatizare",
      onClick: () => navigate("/agency/admin/automatizare"),
      icon: <Workflow size={17} />,
      active: location.pathname === "/agency/admin/automatizare",
    },
    {
      id: "contracte-electronice",
      label: "Documente",
      onClick: () => navigate("/agency/admin/contracte-electronice"),
      icon: <FileSignature size={17} />,
      active: location.pathname === "/agency/admin/contracte-electronice",
    },
    {
      id: "academie",
      label: "Academie",
      onClick: () => navigate("/agency/admin/academie"),
      icon: <GraduationCap size={17} />,
      active: location.pathname === "/agency/admin/academie",
    },
  ];

  const adminPageRequiredModule: Partial<Record<AgencyAdminPageKey, ModuleId>> = {
    automatizare: "mod_ai_extraction",
    "contracte-electronice": "mod_documents",
  };
  const requiredRouteModule = getRequiredModuleForAgencyAdminPath(location.pathname);
  const isCurrentRouteModuleLocked = Boolean(
    requiredRouteModule && !hasModule(requiredRouteModule)
  );

  // Navigation definition for Agency Administration filtered by role permissions and active modules
  const navGroups: NavGroup[] = [
    {
      id: "grp_admin_core",
      items: allAdminItems.filter((item) => {
        if (!canAccessAgencyAdminPage(roleKey, item.id)) return false;
        const reqMod = adminPageRequiredModule[item.id];
        if (reqMod && !hasModule(reqMod)) return false;
        return true;
      }),
    },
    {
      id: "grp_crm_return",
      title: "Spațiu de Lucru",
      items: [
        {
          id: "to-crm",
          label: "Mergi la CRM Agenție",
          onClick: () => navigate("/"),
          icon: <ArrowLeft size={17} />,
        },
      ],
    },
  ];

  if (isTenantLoading && !tenantContext) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6 font-sans">
        <div className="inline-flex items-center gap-2 text-[13px] sm:text-xs text-gray-500">
          <Loader2 size={15} className="animate-spin text-brand-gold" />
          <span>Se încarcă datele agenției...</span>
        </div>
      </div>
    );
  }

  // Block unauthorized roles from viewing restricted Agency Admin pages
  if (!hasCurrentRouteAccess) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
            <span className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">Acces Restricționat</span>
            <span className="text-[13px] sm:text-[11px] font-normal px-2 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-200">
              {hasAnyAdminAccess ? "Doar Administrator" : "Administrare Agenție"}
            </span>
          </div>
          <div className="p-6 text-center space-y-4">
            <div className="w-11 h-11 rounded-lg bg-brand-gold/15 border border-brand-gold/30 text-brand-gold flex items-center justify-center mx-auto">
              <ShieldCheck size={20} />
            </div>
            <p className="text-[13px] sm:text-xs text-gray-600 leading-relaxed">
              Rolul curent (<strong className="font-semibold text-brand-navy">{roleLabel}</strong>) nu deține permisiuni
              pentru accesarea acestei pagini din zona de administrare a agenției.
            </p>
            <button
              type="button"
              onClick={() => navigate(hasAnyAdminAccess ? "/agency/admin" : "/")}
              className="w-full h-[48px] sm:h-9 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md font-semibold text-[13px] sm:text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
            >
              <ArrowLeft size={14} className="text-brand-gold" />
              <span>{hasAnyAdminAccess ? "Înapoi la Panou General" : "Înapoi la CRM"}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-gray-50 font-sans">
      {/* Agency Admin Left Sidebar */}
      <OrgNavigationSidebar
        agencyName={tenant?.name || "brokr."}
        agencyLogo={tenant?.branding?.logoUrl}
        groups={navGroups}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
        onBrandClick={() => navigate("/agency/admin")}
      />

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Header (Matches CRM h-14 / 56px white header bar) */}
        <header
          ref={headerRef}
          className={`h-[64px] sm:h-14 shrink-0 bg-white border-b border-gray-200 px-6 flex items-center justify-between gap-4 relative z-20 select-none transition-[margin-top,opacity] duration-200 ease-out will-change-[margin-top] ${
            isHeaderVisible
              ? "mt-0 opacity-100"
              : "-mt-[64px] sm:-mt-14 opacity-0 pointer-events-none"
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/"
              className="h-[40px] sm:h-7 px-2.5 rounded-md border border-gray-200 bg-gray-50 hover:bg-gray-100 text-[13px] sm:text-xs font-medium text-gray-600 hover:text-brand-navy flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft size={13} className="text-brand-gold" />
              <span>Înapoi la CRM</span>
            </Link>
            <span className="h-4 w-px bg-gray-200 shrink-0" aria-hidden="true" />
            <h1 className="font-title text-[17px] sm:text-[15px] font-semibold text-brand-navy tracking-tight truncate">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {rightActions}
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-brand-gold/15 border border-brand-gold/30 text-brand-navy text-[13px] sm:text-[11px] font-medium whitespace-nowrap shrink-0">
              <ShieldCheck size={13} className="text-brand-gold shrink-0" />
              <span>{roleLabel}</span>
            </div>
          </div>
        </header>

        {subHeader}

        {/* Scrollable Main Area */}
        <main
          className={
            fullBleed || isCurrentRouteModuleLocked
              ? "flex-1 flex flex-col min-h-0 overflow-hidden bg-gray-50"
              : "flex-1 overflow-y-auto p-6 custom-scrollbar bg-gray-50"
          }
        >
          {isCurrentRouteModuleLocked && requiredRouteModule ? (
            <MolModuleLockedState
              moduleId={requiredRouteModule}
              onBack={() => navigate("/agency/admin")}
              backLabel="Înapoi la Panou General"
            />
          ) : (
            children
          )}
        </main>
      </div>

      <Toaster
        position="bottom-right"
        toastOptions={{
          className: "font-sans",
          style: {
            padding: "10px 14px",
            borderRadius: "8px",
            fontSize: "12px",
            fontWeight: "600",
            boxShadow:
              "0 4px 16px -2px rgba(var(--brand-primary-rgb, 5, 29, 53), 0.12), 0 2px 6px -1px rgba(var(--brand-primary-rgb, 5, 29, 53), 0.08)",
            border: "1px solid #e5e7eb",
            maxWidth: "420px",
            background: "#ffffff",
            color: "var(--color-brand-navy, #051D35)",
          },
          duration: 4000,
          success: {
            style: {
              border: "1px solid rgba(16, 185, 129, 0.3)",
              background: "#ffffff",
              color: "var(--color-brand-navy, #051D35)",
            },
            iconTheme: {
              primary: "#10b981",
              secondary: "#ffffff",
            },
          },
          error: {
            style: {
              border: "1px solid rgba(239, 68, 68, 0.3)",
              background: "#ffffff",
              color: "var(--color-brand-navy, #051D35)",
            },
            iconTheme: {
              primary: "#ef4444",
              secondary: "#ffffff",
            },
          },
        }}
      >
        {(t) => (
          <ToastBar toast={t}>
            {({ icon, message }) => (
              <div className="flex items-center gap-3 w-full">
                {icon}
                <div className="flex-1 text-[13px] sm:text-xs font-normal text-gray-800 leading-snug">
                  {message}
                </div>
                {t.type !== "loading" && (
                  <button
                    type="button"
                    onClick={() => toast.dismiss(t.id)}
                    className="w-6 h-6 rounded-md hover:bg-gray-100 flex items-center justify-center transition-colors text-gray-400 hover:text-gray-900 shrink-0 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            )}
          </ToastBar>
        )}
      </Toaster>
    </div>
  );
};
