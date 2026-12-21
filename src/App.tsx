import React, { Component, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from "react-router-dom";
import { NotificationManager } from "./components/NotificationManager";
import { NotificationProvider } from "./components/NotificationProvider";
import { AuthProvider } from "./core/auth/ctx_auth";
import { PublicShareTenantProvider, TenantProvider, useTenantContext } from "./core/tenancy/ctx_tenant";
import { MolPreviewBanner } from "./ui/molecules/platform/mol_preview-banner";
import { MolSubscriptionStatusBanner } from "./ui/molecules/agency/mol_subscription-status-banner";
import { MolErrorRecoveryBanner } from "./ui/molecules/common/mol_error-recovery-banner";
import { MolLoadingScreen } from "./ui/molecules/common/mol_loading-screen";
import { useDataHubSyncState } from "./core/crm/hooks_crm-hub";
import { clientDataHub } from "./core/crm/svc_client-data-hub";
import { isDynamicImportError, lazyWithRetry } from "./utils/lazyWithRetry";
import { reportClientError } from "./core/observability/svc_client-error-tracker";
import { OrgAppPinGate } from "./ui/organisms/auth/org_app-pin-gate";

// Route-level lazy loading with automatic retry for transient chunk/module fetch errors
const Home = lazyWithRetry(() => import("./pages/Home").then((m) => ({ default: m.Home })));
const SharedProperty = lazyWithRetry(() => import("./pages/SharedProperty").then((m) => ({ default: m.SharedProperty })));
const PgDesignSystemShowcase = lazyWithRetry(() => import("./pages/pg_design-system-showcase").then((m) => ({ default: m.PgDesignSystemShowcase })));
const PgAgencySignup = lazyWithRetry(() => import("./pages/onboarding/pg_agency-signup").then((m) => ({ default: m.PgAgencySignup })));

// Platform Super Admin routes (lazy loaded)
const PgPlatformDashboard = lazyWithRetry(() => import("./pages/platform/pg_platform-dashboard").then((m) => ({ default: m.PgPlatformDashboard })));
const PgPlatformAgencies = lazyWithRetry(() => import("./pages/platform/pg_platform-agencies").then((m) => ({ default: m.PgPlatformAgencies })));
const PgPlatformApprovals = lazyWithRetry(() => import("./pages/platform/pg_platform-approvals").then((m) => ({ default: m.PgPlatformApprovals })));
const PgPlatformAgencyDetail = lazyWithRetry(() => import("./pages/platform/pg_platform-agency-detail").then((m) => ({ default: m.PgPlatformAgencyDetail })));
const PgPlatformAgencyTesting = lazyWithRetry(() => import("./pages/platform/pg_platform-agency-testing").then((m) => ({ default: m.PgPlatformAgencyTesting })));
const PgPlatformUsers = lazyWithRetry(() => import("./pages/platform/pg_platform-users").then((m) => ({ default: m.PgPlatformUsers })));
const PgPlatformDomains = lazyWithRetry(() => import("./pages/platform/pg_platform-domains").then((m) => ({ default: m.PgPlatformDomains })));
const PgPlatformAnalytics = lazyWithRetry(() => import("./pages/platform/pg_platform-analytics").then((m) => ({ default: m.PgPlatformAnalytics })));
const PgPlatformPerformance = lazyWithRetry(() => import("./pages/platform/pg_platform-performance").then((m) => ({ default: m.PgPlatformPerformance })));
const PgPlatformAiUsage = lazyWithRetry(() => import("./pages/platform/pg_platform-ai-usage").then((m) => ({ default: m.PgPlatformAiUsage })));
const PgPlatformAuditLogs = lazyWithRetry(() => import("./pages/platform/pg_platform-audit-logs").then((m) => ({ default: m.PgPlatformAuditLogs })));
const PgPlatformSettings = lazyWithRetry(() => import("./pages/platform/pg_platform-settings").then((m) => ({ default: m.PgPlatformSettings })));
const PgPlatformPlans = lazyWithRetry(() => import("./pages/platform/pg_platform-plans").then((m) => ({ default: m.PgPlatformPlans })));
const PgPlatformSubscriptions = lazyWithRetry(() => import("./pages/platform/pg_platform-subscriptions").then((m) => ({ default: m.PgPlatformSubscriptions })));
const PgPlatformModules = lazyWithRetry(() => import("./pages/platform/pg_platform-modules").then((m) => ({ default: m.PgPlatformModules })));
const PgPlatformUsage = lazyWithRetry(() => import("./pages/platform/pg_platform-usage").then((m) => ({ default: m.PgPlatformUsage })));
const PgPlatformBilling = lazyWithRetry(() => import("./pages/platform/pg_platform-billing").then((m) => ({ default: m.PgPlatformBilling })));
const PgPlatformMigration = lazyWithRetry(() => import("./pages/platform/pg_platform-migration").then((m) => ({ default: m.PgPlatformMigration })));
const PgPlatformAutomation = lazyWithRetry(() => import("./pages/platform/pg_platform-automation").then((m) => ({ default: m.PgPlatformAutomation })));
const PgPlatformMatching = lazyWithRetry(() => import("./pages/platform/pg_platform-matching").then((m) => ({ default: m.PgPlatformMatching })));
const PgPlatformAutoCrawl = lazyWithRetry(() => import("./pages/platform/pg_platform-auto-crawl").then((m) => ({ default: m.PgPlatformAutoCrawl })));
const PgPlatformPublishing = lazyWithRetry(() => import("./pages/platform/pg_platform-publishing").then((m) => ({ default: m.PgPlatformPublishing })));
const PgPlatformGeoGrid = lazyWithRetry(() => import("./pages/platform/pg_platform-geo-grid").then((m) => ({ default: m.PgPlatformGeoGrid })));
const PgPlatformNews = lazyWithRetry(() => import("./pages/platform/pg_platform-news").then((m) => ({ default: m.PgPlatformNews })));
const PgPlatformNewsArticle = lazyWithRetry(() => import("./pages/pg_platform-news-article").then((m) => ({ default: m.PgPlatformNewsArticle })));
const PgAgencyAdminBoundary = lazyWithRetry(() => import("./pages/platform/pg_agency-admin-boundary").then((m) => ({ default: m.PgAgencyAdminBoundary })));
const PgAgencyAdminPropertyMarket = lazyWithRetry(() => import("./pages/agency/pg_agency-admin-property-market").then((m) => ({ default: m.PgAgencyAdminPropertyMarket })));
const PgAgencyAdminPublishing = lazyWithRetry(() => import("./pages/agency/pg_agency-admin-publishing").then((m) => ({ default: m.PgAgencyAdminPublishing })));
const PgAgencyAdminSettings = lazyWithRetry(() => import("./pages/agency/pg_agency-admin-settings").then((m) => ({ default: m.PgAgencyAdminSettings })));
const PgAgencyAdminMembers = lazyWithRetry(() => import("./pages/agency/pg_agency-admin-members").then((m) => ({ default: m.PgAgencyAdminMembers })));
const PgAgencyAdminMemberEdit = lazyWithRetry(() => import("./pages/agency/pg_agency-admin-member-edit").then((m) => ({ default: m.PgAgencyAdminMemberEdit })));
const PgAgencyAdminSubscription = lazyWithRetry(() => import("./pages/agency/pg_agency-admin-subscription").then((m) => ({ default: m.PgAgencyAdminSubscription })));
const PgAgencyAdminAutomation = lazyWithRetry(() => import("./pages/agency/pg_agency-admin-automation").then((m) => ({ default: m.PgAgencyAdminAutomation })));
const PgAgencyAdminContracts = lazyWithRetry(() => import("./pages/agency/pg_agency-admin-contracts").then((m) => ({ default: m.PgAgencyAdminContracts })));
const PgAgencyAdminAcademy = lazyWithRetry(() => import("./pages/agency/pg_agency-admin-academy").then((m) => ({ default: m.PgAgencyAdminAcademy })));
const PublicContractSignPage = lazyWithRetry(() => import("./pages/PublicContractSignPage").then((m) => ({ default: m.PublicContractSignPage })));

interface RouteErrorBoundaryState {
  hasError: boolean;
}

const STALE_BUNDLE_RELOAD_KEY = "brokr_stale_bundle_reload_ts";

function isStaleReactBundleError(error: Error): boolean {
  if (isDynamicImportError(error)) return true;
  const msg = String(error?.message || "");
  const stack = String(error?.stack || "");
  const isNullDispatcherHookError =
    /Cannot read properties of null \(reading '(?:useState|useEffect|useContext|useRef|useMemo|useCallback|useReducer|useLayoutEffect)'\)/.test(
      msg
    ) || msg.includes("Invalid hook call");
  return isNullDispatcherHookError && (stack.includes(".vite/deps/") || import.meta.env.DEV);
}

class RouteErrorBoundary extends Component<{ children: React.ReactNode }, RouteErrorBoundaryState> {
  state: RouteErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    if (typeof window !== "undefined" && isStaleReactBundleError(error)) {
      try {
        const lastReload = Number(window.sessionStorage.getItem(STALE_BUNDLE_RELOAD_KEY) || "0");
        const now = Date.now();
        if (!lastReload || now - lastReload > 15_000) {
          window.sessionStorage.setItem(STALE_BUNDLE_RELOAD_KEY, String(now));
          window.location.reload();
          return;
        }
      } catch {
        // Ignore sessionStorage restrictions
      }
    }

    console.error("[App] Route rendering / module load error:", error);
    reportClientError({
      name: error?.name || "ReactBoundaryError",
      message: error?.message || "Route rendering error",
      stack: error?.stack || info?.componentStack || undefined,
      component: "RouteErrorBoundary",
      kind: "react_boundary",
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-screen h-screen flex flex-col items-center justify-center bg-gray-50 p-6 text-center select-none">
          <h2 className="text-sm font-semibold text-brand-navy mb-1.5">
            Pagina nu a putut fi încărcată
          </h2>
          <p className="text-xs text-gray-500 max-w-sm mb-4">
            A apărut o întrerupere temporară la încărcarea aplicației. Reîncărcați pagina pentru a continua.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg bg-brand-navy text-white text-xs font-semibold hover:bg-brand-navy-hover transition-colors cursor-pointer"
          >
            Reîncarcă pagina
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const RouteLoadingFallback = () => (
  <MolLoadingScreen message="" backgroundClassName="bg-gray-50" />
);

const HomeRouteShell = () => {
  const { isPlatformAdminHost } = useTenantContext();
  const location = useLocation();
  if (isPlatformAdminHost && location.pathname === "/") {
    return <Navigate to="/platform/dashboard" replace />;
  }
  return (
    <>
      <NotificationManager />
      <Home />
      <Outlet />
    </>
  );
};

const DataHubStatusBanner: React.FC = () => {
  const sync = useDataHubSyncState();

  if (!sync.isOnline) {
    return (
      <MolErrorRecoveryBanner
        variant="offline"
        message="Vizualizați datele salvate local în browser. Modificările vor fi reluate automat la revenirea conexiunii."
      />
    );
  }

  if (sync.lastError) {
    return (
      <MolErrorRecoveryBanner
        variant="error"
        message={sync.lastError}
        onRetry={() => clientDataHub.retryFailedSlices()}
      />
    );
  }

  return null;
};

const PublicShareLoadingFallback = () => (
  <MolLoadingScreen message="Se încarcă proprietatea..." backgroundClassName="bg-[#F8FAFC]" />
);

const AppShellRouter: React.FC = () => {
  const location = useLocation();
  const isPublicShareRoute =
    location.pathname.startsWith("/share/") || location.pathname.startsWith("/p/");
  const isPublicContractSignRoute = location.pathname.startsWith("/semnare/");
  const isPlatformNewsArticleRoute = location.pathname.startsWith("/stiri/");

  // Fast path: platform news article pages support both public (unauthenticated) and authenticated readers
  if (isPlatformNewsArticleRoute) {
    return (
      <AuthProvider>
        <RouteErrorBoundary>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/stiri/:id" element={<PgPlatformNewsArticle />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </AuthProvider>
    );
  }

  // Fast path: public unauthenticated electronic contract signing route (/semnare/:token)
  if (isPublicContractSignRoute) {
    return (
      <RouteErrorBoundary>
        <Suspense
          fallback={
            <MolLoadingScreen
              message="Se încarcă contractul pentru semnare..."
              backgroundClassName="bg-gray-50"
            />
          }
        >
          <Routes>
            <Route path="/semnare/:token" element={<PublicContractSignPage />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    );
  }

  // Fast path: external shared property links bypass AuthProvider, TenantProvider (/api/tenant/resolve),
  // NotificationProvider, and CRM sync banners so SSR-hydrated data and prefetched mosaic images paint immediately.
  if (isPublicShareRoute) {
    return (
      <PublicShareTenantProvider>
        <RouteErrorBoundary>
          <Suspense fallback={<PublicShareLoadingFallback />}>
            <Routes>
              <Route path="/share/:id" element={<SharedProperty />} />
              <Route path="/p/:id" element={<SharedProperty />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </PublicShareTenantProvider>
    );
  }

  return (
    <AuthProvider>
      <OrgAppPinGate>
        <TenantProvider>
          <NotificationProvider>
            <MolPreviewBanner />
            <MolSubscriptionStatusBanner />
            <DataHubStatusBanner />
            <RouteErrorBoundary>
              <Suspense fallback={<RouteLoadingFallback />}>
                <Routes>
                  <Route element={<HomeRouteShell />}>
                    <Route path="/" element={null} />
                    <Route path="/a/:subdomain" element={null} />
                    <Route path="/a/:subdomain/*" element={null} />
                    <Route path="/leads/:id" element={null} />
                    <Route path="/cereri/:id" element={null} />
                    <Route path="/proprietati/:id" element={null} />
                    <Route path="/matching/:scope/:id" element={null} />
                  </Route>
                  <Route path="/signup" element={<PgAgencySignup />} />
                  <Route path="/calendar" element={<Navigate to="/?calendar=true" replace />} />
                  <Route path="/share/:id" element={<SharedProperty />} />
                  <Route path="/p/:id" element={<SharedProperty />} />
                  <Route path="/showcase" element={<PgDesignSystemShowcase />} />
                  <Route path="/design-system" element={<PgDesignSystemShowcase />} />

                  {/* Super Admin Platform Routes */}
                  <Route path="/platform" element={<Navigate to="/platform/dashboard" replace />} />
                  <Route path="/platform/dashboard" element={<PgPlatformDashboard />} />
                  <Route path="/platform/agencies" element={<PgPlatformAgencies />} />
                  <Route path="/platform/approvals" element={<PgPlatformApprovals />} />
                  <Route path="/platform/agencies/:tenant_id" element={<PgPlatformAgencyDetail />} />
                  <Route path="/platform/agency-testing" element={<PgPlatformAgencyTesting />} />
                  <Route path="/platform/users" element={<PgPlatformUsers />} />
                  <Route path="/platform/domains" element={<PgPlatformDomains />} />
                  <Route path="/platform/analytics" element={<PgPlatformAnalytics />} />
                  <Route path="/platform/performance" element={<PgPlatformPerformance />} />
                  <Route path="/platform/ai" element={<PgPlatformAiUsage />} />
                  <Route path="/platform/ai-usage" element={<PgPlatformAiUsage />} />
                  <Route path="/platform/audit-logs" element={<PgPlatformAuditLogs />} />
                  <Route path="/platform/settings" element={<PgPlatformSettings />} />
                  <Route path="/platform/plans" element={<PgPlatformPlans />} />
                  <Route path="/platform/subscriptions" element={<PgPlatformSubscriptions />} />
                  <Route path="/platform/modules" element={<PgPlatformModules />} />
                  <Route path="/platform/usage" element={<PgPlatformUsage />} />
                  <Route path="/platform/billing" element={<PgPlatformBilling />} />
                  <Route path="/platform/migration" element={<PgPlatformMigration />} />
                  <Route path="/platform/automatizare" element={<PgPlatformAutomation />} />
                  <Route path="/platform/matching" element={<PgPlatformMatching />} />
                  <Route path="/platform/auto-crawl" element={<PgPlatformAutoCrawl />} />
                  <Route path="/platform/publicare" element={<PgPlatformPublishing />} />
                  <Route path="/platform/news" element={<PgPlatformNews />} />
                  <Route path="/platform/harta-zone" element={<PgPlatformGeoGrid />} />

                  {/* Agency Administration Boundaries */}
                  <Route path="/agency/admin" element={<PgAgencyAdminBoundary />} />
                  <Route path="/agency/admin/piata-imobiliara" element={<PgAgencyAdminPropertyMarket />} />
                  <Route path="/agency/admin/publicare" element={<PgAgencyAdminPublishing />} />
                  <Route path="/agency/admin/settings" element={<PgAgencyAdminSettings />} />
                  <Route path="/agency/admin/members" element={<PgAgencyAdminMembers />} />
                  <Route path="/agency/admin/members/:memberId" element={<PgAgencyAdminMemberEdit />} />
                  <Route path="/agency/admin/subscription" element={<PgAgencyAdminSubscription />} />
                  <Route path="/agency/admin/automatizare" element={<PgAgencyAdminAutomation />} />
                  <Route path="/agency/admin/contracte-electronice" element={<PgAgencyAdminContracts />} />
                  <Route path="/agency/admin/academie" element={<PgAgencyAdminAcademy />} />
                </Routes>
              </Suspense>
            </RouteErrorBoundary>
          </NotificationProvider>
        </TenantProvider>
      </OrgAppPinGate>
    </AuthProvider>
  );
};

export default function App() {
  return (
    <BrowserRouter>
      <AppShellRouter />
    </BrowserRouter>
  );
}
