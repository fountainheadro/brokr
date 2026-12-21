import React, { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Building2,
  Users,
  Globe,
  BarChart3,
  Cpu,
  ScrollText,
  Settings,
  ArrowLeft,
  ShieldAlert,
  Loader2,
  LogOut,
  UserCheck,
  CreditCard,
  Package,
  Boxes,
  Gauge,
  WalletCards,
  FlaskConical,
  Database,
  Workflow,
  Radar,
  Activity,
  ClipboardCheck,
  GitCompareArrows,
  Newspaper,
  Send,
  AlertTriangle,
  Hexagon,
} from "lucide-react";
import { TplPlatformDashboard } from "../templates/platform/tpl_platform-dashboard";
import { NavGroup } from "../organisms/common/org_navigation-sidebar";
import { useAuth } from "../../core/auth/ctx_auth";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import type { PlatformAiHealthSnapshot } from "../../core/telemetry/typ_ai-usage-events";

export interface PlatformLayoutProps {
  title?: string;
  subHeader?: React.ReactNode;
  metricsSlot?: React.ReactNode;
  children: React.ReactNode;
}

export const CmpPlatformLayout: React.FC<PlatformLayoutProps> = ({
  title = "Super Admin Platformă",
  subHeader,
  metricsSlot,
  children,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isLoading: isAuthLoading, loginWithGoogle, logout } = useAuth();
  const { isPlatformAdminHost } = useTenantContext();
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);

  const [isVerifying, setIsVerifying] = useState<boolean>(true);
  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [aiHealthAlert, setAiHealthAlert] = useState<PlatformAiHealthSnapshot | null>(null);

  const handleGoToAgencyCrm = () => {
    if (isPlatformAdminHost && typeof window !== "undefined") {
      const host = window.location.hostname.toLowerCase();
      const rootDomain = host.startsWith("admin.") ? host.slice("admin.".length) : "highline.ro";
      window.location.href = `${window.location.protocol}//agency.${rootDomain}/`;
      return;
    }
    navigate("/");
  };

  const handleAdminLogin = async () => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      await loginWithGoogle();
    } catch (err: any) {
      setAuthError(err?.message || "Autentificarea a eșuat. Încercați din nou.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  useEffect(() => {
    let isMounted = true;

    async function checkPlatformAccess() {
      if (isAuthLoading) return;

      if (!user) {
        if (isMounted) {
          setIsSuperAdmin(false);
          setIsVerifying(false);
        }
        return;
      }

      try {
        setIsVerifying(true);
        const token = await user.getIdToken();
        const res = await fetch("/api/platform/me", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!isMounted) return;

        if (res.ok) {
          setIsSuperAdmin(true);
          setAuthError(null);
        } else {
          setIsSuperAdmin(false);
          const errData = await res.json().catch(() => ({}));
          const backendMsg =
            errData?.error?.message ||
            errData?.details ||
            (typeof errData?.error === "string" ? errData.error : null);
          setAuthError(
            backendMsg ||
              `Acces refuzat (HTTP ${res.status}): Acest cont nu deține privilegii de Super Admin de platformă.`
          );
        }
      } catch (err: any) {
        if (!isMounted) return;
        setIsSuperAdmin(false);
        setAuthError(err?.message || "Eroare la verificarea permisiunilor de platformă.");
      } finally {
        if (isMounted) setIsVerifying(false);
      }
    }

    checkPlatformAccess();
    return () => {
      isMounted = false;
    };
  }, [user, isAuthLoading]);

  // Proactive CRM-level AI health check so Super Admin is alerted immediately if tokens/429 limits are hit
  useEffect(() => {
    if (!isSuperAdmin || !user) return;
    let active = true;
    async function loadAiHealthStatus() {
      try {
        const token = await user!.getIdToken();
        const res = await fetch("/api/platform/ai/health", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json().catch(() => null);
        if (active && res.ok && json?.success) {
          setAiHealthAlert(json.data as PlatformAiHealthSnapshot);
        }
      } catch {
        // Non-fatal
      }
    }
    loadAiHealthStatus();
    return () => {
      active = false;
    };
  }, [isSuperAdmin, user, location.pathname]);

  // Navigation definition for Super Admin
  const navGroups: NavGroup[] = [
    {
      id: "grp_overview",
      title: "Prezentare Generală",
      items: [
        {
          id: "dash",
          label: "Panou Control",
          onClick: () => navigate("/platform/dashboard"),
          icon: <LayoutDashboard size={17} />,
          active: location.pathname === "/platform" || location.pathname === "/platform/dashboard",
        },
        {
          id: "performance",
          label: "Performanță & Trafic",
          onClick: () => navigate("/platform/performance"),
          icon: <Activity size={17} />,
          active: location.pathname === "/platform/performance",
        },
        {
          id: "analytics",
          label: "Analitice Globale",
          onClick: () => navigate("/platform/analytics"),
          icon: <BarChart3 size={17} />,
          active: location.pathname === "/platform/analytics",
        },
        {
          id: "usage",
          label: "Monitorizare Cote & Resurse",
          onClick: () => navigate("/platform/usage"),
          icon: <Gauge size={17} />,
          active: location.pathname === "/platform/usage",
        },
      ],
    },
    {
      id: "grp_management",
      title: "Gestiune Platformă",
      items: [
        {
          id: "agencies",
          label: "Agenții Înregistrate",
          onClick: () => navigate("/platform/agencies"),
          icon: <Building2 size={17} />,
          active:
            location.pathname === "/platform/agencies" ||
            (location.pathname.startsWith("/platform/agencies/") &&
              !location.pathname.includes("testing")),
        },
        {
          id: "approvals",
          label: "Cereri Aprobare",
          onClick: () => navigate("/platform/approvals"),
          icon: <ClipboardCheck size={17} />,
          active: location.pathname === "/platform/approvals",
        },
        {
          id: "agency-testing",
          label: "Testare agenții",
          onClick: () => navigate("/platform/agency-testing"),
          icon: <FlaskConical size={17} />,
          active: location.pathname === "/platform/agency-testing",
        },
        {
          id: "subscriptions",
          label: "Abonamente Agenții",
          onClick: () => navigate("/platform/subscriptions"),
          icon: <CreditCard size={17} />,
          active: location.pathname === "/platform/subscriptions",
        },
        {
          id: "plans",
          label: "Planuri Tarifare",
          onClick: () => navigate("/platform/plans"),
          icon: <Package size={17} />,
          active: location.pathname === "/platform/plans",
        },
        {
          id: "modules",
          label: "Catalog Module & Add-on",
          onClick: () => navigate("/platform/modules"),
          icon: <Boxes size={17} />,
          active: location.pathname === "/platform/modules",
        },
        {
          id: "publicare",
          label: "Publicare",
          onClick: () => navigate("/platform/publicare"),
          icon: <Send size={17} />,
          active: location.pathname === "/platform/publicare",
        },
        {
          id: "users",
          label: "Administratori Platformă",
          onClick: () => navigate("/platform/users"),
          icon: <Users size={17} />,
          active: location.pathname === "/platform/users",
        },
        {
          id: "domains",
          label: "Domenii & Mapare",
          onClick: () => navigate("/platform/domains"),
          icon: <Globe size={17} />,
          active: location.pathname === "/platform/domains",
        },
        {
          id: "auto-crawl",
          label: "Auto Crawl",
          onClick: () => navigate("/platform/auto-crawl"),
          icon: <Radar size={17} />,
          active: location.pathname === "/platform/auto-crawl",
        },
      ],
    },
    {
      id: "grp_infra",
      title: "Infrastructură & Date",
      items: [
        {
          id: "migration",
          label: "Migrare Date CRM",
          onClick: () => navigate("/platform/migration"),
          icon: <Database size={17} />,
          active: location.pathname === "/platform/migration",
        },
        {
          id: "billing",
          label: "Facturare & Furnizori Plăți",
          onClick: () => navigate("/platform/billing"),
          icon: <WalletCards size={17} />,
          active: location.pathname === "/platform/billing",
        },
        {
          id: "ai",
          label: "AI",
          onClick: () => navigate("/platform/ai"),
          icon: <Cpu size={17} />,
          badge:
            aiHealthAlert && aiHealthAlert.status !== "healthy"
              ? aiHealthAlert.errors.rateLimitedLast24h > 0
                ? `${aiHealthAlert.errors.rateLimitedLast24h}!`
                : "!"
              : undefined,
          badgeVariant:
            aiHealthAlert && aiHealthAlert.status !== "healthy" ? "warning" : undefined,
          active:
            location.pathname === "/platform/ai" ||
            location.pathname === "/platform/ai-usage",
        },
        {
          id: "audit",
          label: "Jurnal Audit",
          onClick: () => navigate("/platform/audit-logs"),
          icon: <ScrollText size={17} />,
          active: location.pathname === "/platform/audit-logs",
        },
        {
          id: "automatizare",
          label: "Automatizare",
          onClick: () => navigate("/platform/automatizare"),
          icon: <Workflow size={17} />,
          active: location.pathname === "/platform/automatizare",
        },
        {
          id: "matching",
          label: "Matching",
          onClick: () => navigate("/platform/matching"),
          icon: <GitCompareArrows size={17} />,
          active: location.pathname === "/platform/matching",
        },
        {
          id: "geo-grid",
          label: "Hartă Zone & H3",
          onClick: () => navigate("/platform/harta-zone"),
          icon: <Hexagon size={17} />,
          active: location.pathname === "/platform/harta-zone",
        },
        {
          id: "news",
          label: "Știri Platformă",
          onClick: () => navigate("/platform/news"),
          icon: <Newspaper size={17} />,
          active: location.pathname === "/platform/news",
        },
        {
          id: "settings",
          label: "Setări Platformă",
          onClick: () => navigate("/platform/settings"),
          icon: <Settings size={17} />,
          active: location.pathname === "/platform/settings",
        },
      ],
    },
    {
      id: "grp_nav",
      title: "Navigare Aplicații",
      items: [
        {
          id: "back-crm",
          label: "Înapoi la CRM Agenție",
          onClick: handleGoToAgencyCrm,
          icon: <ArrowLeft size={17} />,
        },
      ],
    },
  ];

  React.useEffect(() => {
    if (!user) {
      document.title = "";
    }
  }, [user]);

  if (isAuthLoading || isVerifying) {
    return (
      <div className="w-screen h-screen flex flex-col items-center justify-center bg-gray-50 select-none font-sans">
        <div className="w-9 h-9 border-2 border-brand-navy/15 border-t-brand-gold rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="w-screen h-screen flex items-center justify-center bg-[#f9fafb] p-6 select-none">
        <button
          type="button"
          disabled={isLoggingIn}
          onClick={handleAdminLogin}
          className="h-10 px-6 bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-60 text-white transition-colors rounded-md font-semibold text-xs flex items-center justify-center gap-3 cursor-pointer shadow-2xs"
        >
          {isLoggingIn ? (
            <Loader2 size={14} className="animate-spin text-brand-gold" />
          ) : (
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
          )}
          <span>Autentificare cu Google</span>
        </button>
      </div>
    );
  }

  if (!isSuperAdmin) {
    return (
      <div className="w-screen h-screen flex flex-col items-center justify-center bg-gray-50 p-6 select-none font-sans">
        <div className="w-full max-w-md bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
            <span className="font-title text-xs font-semibold text-brand-navy">Acces Restricționat</span>
            <span className="text-[11px] font-normal px-2 py-0.5 rounded border bg-rose-50 text-rose-700 border-rose-200">
              Super Admin
            </span>
          </div>

          <div className="p-6 flex flex-col items-center text-center">
            <div className="w-12 h-12 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center mb-4 text-rose-600">
              <ShieldAlert size={22} />
            </div>

            <h2 className="font-title text-base font-semibold tracking-tight text-brand-navy mb-2">
              Autorizare Super Admin Necesară
            </h2>

            <p className="text-xs text-gray-600 leading-relaxed mb-4">
              {authError ||
                "Pentru a accesa interfața de administrare a platformei, este necesară autentificarea cu un cont de Platform Super Admin. Rolurile de agenție nu conferă acces."}
            </p>

            {user?.email && (
              <p className="text-[11px] text-gray-500 mb-5">
                Cont autentificat: <span className="font-semibold text-brand-navy">{user.email}</span>
              </p>
            )}

            <div className="w-full flex flex-col gap-2">
              {!user && (
                <button
                  type="button"
                  disabled={isLoggingIn}
                  onClick={handleAdminLogin}
                  className="w-full h-9 bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-60 text-white transition-colors rounded-md font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                >
                  {isLoggingIn ? (
                    <Loader2 size={14} className="animate-spin text-brand-gold" />
                  ) : (
                    <UserCheck size={14} className="text-brand-gold" />
                  )}
                  <span>{isLoggingIn ? "Se autentifică..." : "Autentificare cu Google (Super Admin)"}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleGoToAgencyCrm}
                className={`w-full h-9 transition-colors rounded-md font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer ${
                  !user
                    ? "bg-white hover:bg-gray-50 text-gray-700 border border-gray-200"
                    : "bg-brand-navy hover:bg-brand-navy-hover text-white shadow-xs"
                }`}
              >
                <ArrowLeft size={14} className={!user ? "text-gray-500" : "text-brand-gold"} />
                <span>Mergi la CRM Agenție</span>
              </button>

              {user && (
                <button
                  type="button"
                  onClick={() => logout()}
                  className="w-full h-9 bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 transition-colors rounded-md font-medium text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut size={13} />
                  <span>Deconectează contul curent</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // User menu block on top bar (matches CRM gold/navy style)
  const userMenu = (
    <div className="flex items-center gap-2 text-xs">
      <button
        type="button"
        onClick={handleGoToAgencyCrm}
        className="h-7 px-2.5 rounded-md border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-medium text-gray-600 hover:text-brand-navy flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
      >
        <ArrowLeft size={13} className="text-brand-gold" />
        <span>Înapoi la CRM</span>
      </button>
      <div className="flex items-center gap-1.5 px-2.5 py-1 bg-brand-gold/15 border border-brand-gold/30 text-brand-navy rounded-md font-medium text-[11px] whitespace-nowrap">
        <UserCheck size={13} className="text-brand-gold" />
        <span>Super Admin</span>
      </div>
      <button
        type="button"
        onClick={() => logout()}
        className="p-1.5 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
        title="Deconectare"
        aria-label="Deconectare"
      >
        <LogOut size={15} />
      </button>
    </div>
  );

  const isOnAiPage =
    location.pathname === "/platform/ai" || location.pathname === "/platform/ai-usage";
  const showGlobalAiBanner =
    !isOnAiPage && aiHealthAlert && aiHealthAlert.status !== "healthy";

  const wrappedContent = showGlobalAiBanner ? (
    <div className="space-y-4">
      <div
        className={`border rounded-xl px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs ${
          aiHealthAlert.status === "critical"
            ? "bg-red-50 border-red-200 text-red-900"
            : "bg-amber-50 border-amber-200 text-amber-950"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <AlertTriangle
            size={15}
            className={
              aiHealthAlert.status === "critical"
                ? "text-red-600 shrink-0"
                : "text-amber-600 shrink-0"
            }
          />
          <span className="font-semibold">{aiHealthAlert.headline}:</span>
          <span className="truncate">
            {aiHealthAlert.reasons[0] || "Verificați consumul și cotele AI CRM."}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {aiHealthAlert.errors.totalErrorsLast24h > 0 && (
            <button
              type="button"
              onClick={() => navigate("/platform/ai?tab=errors")}
              className="h-7 px-2.5 rounded-md bg-white hover:bg-gray-50 border border-gray-300 text-brand-navy text-[11px] font-semibold cursor-pointer"
            >
              Jurnal Erori ({aiHealthAlert.errors.totalErrorsLast24h})
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate("/platform/ai?tab=monitor")}
            className="h-7 px-2.5 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[11px] font-semibold cursor-pointer"
          >
            Monitorizare & Plăți AI →
          </button>
        </div>
      </div>
      {children}
    </div>
  ) : (
    children
  );

  return (
    <TplPlatformDashboard
      navGroups={navGroups}
      headerTitle={title}
      subHeader={subHeader}
      metricsSlot={metricsSlot}
      contentSlot={wrappedContent}
      userMenu={userMenu}
      onBrandClick={() => navigate("/platform/dashboard")}
    />
  );
};
