import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Zap,
  Users,
  Home,
  FileText,
  Cpu,
  HardDrive,
  Globe,
  Image,
  FileCheck2,
  ShieldCheck,
  Lock,
  ExternalLink,
  Loader2,
} from "lucide-react";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import { useAuth } from "../../core/auth/ctx_auth";
import {
  TenantEffectiveEntitlements,
  resolveWorkloadLimits,
} from "../../core/subscription/typ_subscription";
import {
  DEFAULT_MODULE_DEFINITIONS,
  PRIMARY_SELLABLE_MODULE_IDS,
  hasModuleAccess,
} from "../../core/subscription/cfg_modules";
import { CmpAgencyAdminLayout } from "../../ui/agency/cmp_agency-admin-layout";
import { RESPONSIVE_CARD_GRID_COLS } from "../../utils/responsiveCardGrid";
import {
  CheckoutSubmissionPayload,
  OrgSubscriptionConfiguratorDrawer,
  SubscriptionCatalogPayload,
} from "../../ui/organisms/agency/org_subscription-configurator-drawer";
import { OrgAgencyBillingProfileCard } from "../../ui/organisms/agency/org_agency-billing-profile-card";
import { OrgAgencyInvoicesCard } from "../../ui/organisms/agency/org_agency-invoices-card";
import { OrgAgencySubscriptionControls } from "../../ui/organisms/agency/org_agency-subscription-controls";

export const PgAgencyAdminSubscription: React.FC = () => {
  const { tenant, refreshTenant } = useTenantContext();
  const { user } = useAuth();

  const [entitlements, setEntitlements] = useState<TenantEffectiveEntitlements | null>(null);
  const [catalog, setCatalog] = useState<SubscriptionCatalogPayload | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Configurator drawer & billing actions state
  const [isConfiguratorOpen, setIsConfiguratorOpen] = useState<boolean>(false);
  const [isCheckingOut, setIsCheckingOut] = useState<boolean>(false);
  const [isOpeningPortal, setIsOpeningPortal] = useState<boolean>(false);
  const [invoiceRefreshKey, setInvoiceRefreshKey] = useState<number>(0);
  const handledReturnRef = useRef<boolean>(false);

  const buildAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = await user?.getIdToken();
    const previewToken = localStorage.getItem("brokr_preview_token") || "";
    return {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(previewToken ? { "x-preview-token": previewToken } : {}),
    };
  }, [user]);

  const fetchSubscriptionAndCatalog = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const headers = await buildAuthHeaders();
      const [subRes, catRes] = await Promise.all([
        fetch("/api/tenant/subscription", { headers }),
        fetch("/api/tenant/subscription/catalog", { headers }),
      ]);

      const subJson = await subRes.json();
      if (subJson.success) {
        setEntitlements(subJson.data);
      } else {
        setError(subJson.error?.message || "Eroare la încărcarea detaliilor abonamentului.");
      }

      if (catRes.ok) {
        const catJson = await catRes.json();
        if (catJson.success) {
          setCatalog(catJson.data);
        }
      }
    } catch (err: any) {
      setError(err?.message || "Eroare de conexiune.");
    } finally {
      setIsLoading(false);
    }
  }, [buildAuthHeaders]);

  // Handle checkout return params (Stripe success/cancel OR dev simulated checkout auto-completion)
  useEffect(() => {
    if (!user || handledReturnRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const sessionState = params.get("session");
    const isSimulated = params.get("simulated") === "true";
    const isPortalSimulated = params.get("portal_simulated") === "true";

    if (!sessionState && !isPortalSimulated) return;
    handledReturnRef.current = true;

    async function finalizeReturn() {
      try {
        if (isPortalSimulated) {
          setNotice("Portalul de facturare rulează în mod simulator dev. Configurați STRIPE_SECRET_KEY pentru portalul Stripe live.");
          window.history.replaceState({}, "", "/agency/admin/subscription");
          return;
        }

        if (sessionState === "cancelled") {
          setNotice("Sesiunea de checkout a fost anulată. Abonamentul curent nu a fost modificat.");
          window.history.replaceState({}, "", "/agency/admin/subscription");
          return;
        }

        if (sessionState === "success" && isSimulated) {
          const headers = {
            "Content-Type": "application/json",
            ...(await buildAuthHeaders()),
          };
          const modulesParam = params.get("modules") || "";
          const customModules = modulesParam
            .split(",")
            .map((m) => m.trim())
            .filter(Boolean);

          const seatCountParam = parseInt(params.get("seat_count") || "", 10);
          const res = await fetch("/api/tenant/subscription/checkout/complete", {
            method: "POST",
            headers,
            body: JSON.stringify({
              sessionId: params.get("session_id") || `sim_${Date.now()}`,
              selectionMode: params.get("selection_mode") === "custom" ? "custom" : "plan",
              planId: params.get("plan_id") || "plan_pro",
              billingInterval: params.get("billing_interval") === "year" ? "year" : "month",
              customModules,
              ...(Number.isFinite(seatCountParam) && seatCountParam >= 1
                ? { seatCount: seatCountParam }
                : {}),
            }),
          });
          const json = await res.json();
          if (json.success) {
            if (json.data?.entitlements) {
              setEntitlements(json.data.entitlements);
            }
            setNotice(json.data?.actionTaken || "Abonamentul a fost actualizat cu succes.");
            await refreshTenant();
          } else {
            setError(json.error?.message || "Nu s-a putut finaliza actualizarea abonamentului.");
          }
          window.history.replaceState({}, "", "/agency/admin/subscription");
          return;
        }

        if (sessionState === "success") {
          setNotice("Plata a fost înregistrată. Modulele și cotele abonamentului au fost sincronizate.");
          window.history.replaceState({}, "", "/agency/admin/subscription");
          await refreshTenant();
          await fetchSubscriptionAndCatalog();
        }
      } catch (err: any) {
        setError(err?.message || "Eroare la procesarea confirmării de plată.");
      }
    }

    finalizeReturn();
  }, [user, buildAuthHeaders, refreshTenant, fetchSubscriptionAndCatalog]);

  useEffect(() => {
    fetchSubscriptionAndCatalog();
  }, [tenant?.id, user, fetchSubscriptionAndCatalog]);

  async function handleInitiateCheckout(payload: CheckoutSubmissionPayload) {
    setIsCheckingOut(true);
    setError(null);
    try {
      const headers = {
        "Content-Type": "application/json",
        ...(await buildAuthHeaders()),
      };
      const res = await fetch("/api/tenant/subscription/checkout", {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (json.success && json.data?.checkoutUrl) {
        window.location.href = json.data.checkoutUrl;
      } else {
        setIsConfiguratorOpen(false);
        setError(json.error?.message || "Eroare la inițierea procesului de facturare.");
      }
    } catch (err: any) {
      setIsConfiguratorOpen(false);
      setError(err?.message || "Eroare de conexiune la checkout.");
    } finally {
      setIsCheckingOut(false);
    }
  }

  async function handleOpenBillingPortal() {
    setIsOpeningPortal(true);
    setError(null);
    try {
      const headers = {
        "Content-Type": "application/json",
        ...(await buildAuthHeaders()),
      };
      const res = await fetch("/api/tenant/subscription/portal", {
        method: "POST",
        headers,
      });
      const json = await res.json();
      if (json.success && json.data?.portalUrl) {
        window.location.href = json.data.portalUrl;
      } else {
        setError(json.error?.message || "Nu s-a putut deschide portalul de facturare.");
      }
    } catch (err: any) {
      setError(err?.message || "Eroare de conexiune la portalul de facturare.");
    } finally {
      setIsOpeningPortal(false);
    }
  }

  function renderProgressBar(current: number, max: number | null, unit = "") {
    if (max === null || max === -1) {
      return (
        <div className="space-y-1">
          <div className="flex justify-between text-[13px] sm:text-xs">
            <span className="font-normal text-gray-900">
              {current.toLocaleString()} {unit}
            </span>
            <span className="text-gray-400 font-normal">Nelimitat</span>
          </div>
          <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
            <div className="bg-emerald-500 h-full rounded-full" style={{ width: "15%" }} />
          </div>
        </div>
      );
    }

    const percent = Math.min(100, Math.round((current / max) * 100));
    const isCritical = percent >= 95;
    const isWarning = percent >= 85;

    return (
      <div className="space-y-1">
        <div className="flex justify-between text-[13px] sm:text-xs">
          <span className="font-normal text-gray-900">
            {current.toLocaleString()} / {max.toLocaleString()} {unit}
          </span>
          <span
            className={`font-normal ${
              isCritical ? "text-rose-600" : isWarning ? "text-amber-600" : "text-gray-500"
            }`}
          >
            {percent}%
          </span>
        </div>
        <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              isCritical ? "bg-rose-500" : isWarning ? "bg-amber-500" : "bg-brand-navy"
            }`}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    );
  }

  const displayCatalogModules =
    catalog?.modules && catalog.modules.length > 0
      ? catalog.modules
      : DEFAULT_MODULE_DEFINITIONS.filter((m) => PRIMARY_SELLABLE_MODULE_IDS.includes(m.id));

  return (
    <CmpAgencyAdminLayout title="Abonament">
      <div className="max-w-5xl w-full mx-auto space-y-4">
        {notice && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] sm:text-xs rounded-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
              <span>{notice}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-[13px] sm:text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer shrink-0"
            >
              Închide
            </button>
          </div>
        )}

        {error && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-700 text-[13px] sm:text-xs rounded-xl flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-[13px] sm:text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer shrink-0"
            >
              Închide
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="p-16 text-center text-[13px] sm:text-xs text-gray-400">
            Se încarcă detaliile abonamentului...
          </div>
        ) : entitlements ? (
          <>
            {/* Top Warnings if any */}
            {entitlements.warnings.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2 text-amber-900 font-semibold text-[13px] sm:text-xs">
                  <AlertTriangle size={15} className="text-amber-600" />
                  <span>Atenție: Una sau mai multe cote de utilizare sunt aproape de limită</span>
                </div>
                <ul className="list-disc list-inside text-[13px] sm:text-xs text-amber-800 space-y-1 pl-1">
                  {entitlements.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Grace Period / Suspended Lifecycle Alert */}
            {(entitlements.isInGracePeriod ||
              entitlements.subscriptionStatus === "past_due" ||
              entitlements.subscriptionStatus === "suspended") && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-rose-900 text-[13px] sm:text-xs">
                  <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">
                      {entitlements.subscriptionStatus === "suspended"
                        ? "Abonamentul agenției este suspendat"
                        : `Abonament în perioadă de grație (${entitlements.daysRemainingInGrace ?? 0} zile rămase)`}
                    </div>
                    <p className="text-rose-800 mt-0.5">
                      {entitlements.subscriptionStatus === "suspended"
                        ? "Reactivați un plan plătit din configurator pentru a reda accesul complet echipei."
                        : "Finalizați plata sau alegeți un pachet activ înainte de expirarea perioadei de grație pentru a evita suspendarea contului."}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsConfiguratorOpen(true)}
                  className="h-[44px] sm:h-8 px-3.5 bg-rose-700 hover:bg-rose-800 text-white text-[13px] sm:text-xs font-semibold rounded-md shrink-0 cursor-pointer transition-colors"
                >
                  Activează Abonamentul
                </button>
              </div>
            )}

            {/* Plan Overview Card */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
              <div className="px-5 py-4 bg-gray-50/70 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="font-title text-[14px] sm:text-[12px] font-normal text-gray-500">
                      Plan activ
                    </span>
                    <span
                      className={`font-title px-2 py-0.5 leading-snug rounded text-[13px] sm:text-[11px] font-normal border ${
                        entitlements.subscriptionStatus === "active"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : entitlements.subscriptionStatus === "trialing"
                            ? "bg-blue-50 text-blue-700 border-blue-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                      }`}
                    >
                      {entitlements.subscriptionStatus === "active" && "Activ"}
                      {entitlements.subscriptionStatus === "trialing" &&
                        `Perioadă de probă (${entitlements.daysRemainingInTrial} zile rămase)`}
                      {entitlements.subscriptionStatus === "past_due" &&
                        `Plată restantă (${entitlements.daysRemainingInGrace ?? 0} zile grație)`}
                      {entitlements.subscriptionStatus === "suspended" && "Suspendat"}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[13px] sm:text-[11px] font-medium bg-brand-navy/5 text-brand-navy border border-brand-navy/15 tabular-nums">
                      {entitlements.seatCount || 1}{" "}
                      {(entitlements.seatCount || 1) === 1 ? "loc agent" : "locuri agenți"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-title text-[18px] sm:text-lg font-semibold text-brand-navy">
                      {entitlements.planDisplayName}
                    </h2>
                    {entitlements.moduleOverrideMode === "exact" && (
                      <span className="px-2 py-0.5 rounded text-[13px] sm:text-[11px] font-medium bg-brand-gold/15 text-brand-navy border border-brand-gold/30">
                        Combinație Personalizată de Module
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] sm:text-[11px] text-gray-500 mt-1 tabular-nums">
                    <span>
                      Tarif:{" "}
                      <strong className="text-brand-navy">
                        {(entitlements.estimatedPeriodNet ?? 0).toLocaleString("ro-RO", {
                          maximumFractionDigits: 2,
                        })}{" "}
                        € + TVA
                      </strong>{" "}
                      / {entitlements.billingInterval === "year" ? "an" : "lună"}{" "}
                      <span className="text-gray-400">
                        (total cu TVA:{" "}
                        {(entitlements.estimatedPeriodGross ?? 0).toLocaleString("ro-RO", {
                          maximumFractionDigits: 2,
                        })}{" "}
                        €)
                      </span>
                    </span>
                    <span>•</span>
                    <span>
                      Scadență următoare:{" "}
                      {new Date(entitlements.currentPeriodEnd).toLocaleDateString("ro-RO")}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isOpeningPortal}
                    onClick={handleOpenBillingPortal}
                    className="h-[44px] sm:h-8 px-3 inline-flex items-center gap-1.5 bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 hover:text-brand-navy text-[13px] sm:text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isOpeningPortal ? (
                      <Loader2 size={13} className="animate-spin text-brand-gold" />
                    ) : (
                      <ExternalLink size={13} className="text-brand-gold" />
                    )}
                    <span>Portal Facturare</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsConfiguratorOpen(true)}
                    className="h-[44px] sm:h-8 px-3.5 inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold rounded-md shadow-xs transition-colors cursor-pointer"
                  >
                    <Sparkles size={13} className="text-brand-gold" />
                    <span>Configurează Plan sau Module</span>
                  </button>
                </div>
              </div>

              {/* Resource Quotas Grid */}
              <div className="p-5">
                <h3 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy mb-3.5">
                  Cote și Utilizare Resurse
                </h3>

                <div className={`${RESPONSIVE_CARD_GRID_COLS} gap-4`}>
                  {[
                    {
                      label: "Conturi Brokeri / Agenți",
                      icon: <Users size={13} className="text-brand-gold" />,
                      current: entitlements.currentUsage.agents,
                      max: entitlements.effectiveQuotas.maxAgents,
                      unit: "utilizatori",
                    },
                    {
                      label: "Proprietăți Active Portofoliu",
                      icon: <Home size={13} className="text-brand-gold" />,
                      current: entitlements.currentUsage.properties,
                      max: entitlements.effectiveQuotas.maxProperties,
                      unit: "imobile",
                    },
                    {
                      label: "Lead-uri & Cereri",
                      icon: <FileText size={13} className="text-brand-gold" />,
                      current: entitlements.currentUsage.leads,
                      max: entitlements.effectiveQuotas.maxLeads,
                      unit: "contacte",
                    },
                    {
                      label: "Tokeni AI Consumați Lunar",
                      icon: <Cpu size={13} className="text-brand-gold" />,
                      current: entitlements.currentUsage.aiTokens,
                      max: entitlements.effectiveQuotas.monthlyAiTokens,
                      unit: "tokeni",
                    },
                    {
                      label: "Apeluri AI / Extracții",
                      icon: <Zap size={13} className="text-brand-gold" />,
                      current: entitlements.currentUsage.aiRequests,
                      max: entitlements.effectiveQuotas.monthlyAiRequests,
                      unit: "operațiuni",
                    },
                    {
                      label: "Stocare Documente & Foto",
                      icon: <HardDrive size={13} className="text-brand-gold" />,
                      current: entitlements.currentUsage.storageMb,
                      max: entitlements.effectiveQuotas.storageMb,
                      unit: "MB",
                    },
                    ...(() => {
                      const wl = resolveWorkloadLimits(
                        entitlements.effectiveQuotas,
                        entitlements.planId
                      );
                      return [
                        {
                          label: "Scraping & Extracții URL",
                          icon: <Globe size={13} className="text-brand-gold" />,
                          current: entitlements.currentUsage.scrapeJobs ?? 0,
                          max: wl.monthlyScrapes,
                          unit: "extracții",
                        },
                        {
                          label: "Procesare Imagini (Sharp)",
                          icon: <Image size={13} className="text-brand-gold" />,
                          current: entitlements.currentUsage.imageJobs ?? 0,
                          max: wl.monthlyImageJobs,
                          unit: "imagini",
                        },
                        {
                          label: "Generare Contracte PDF",
                          icon: <FileCheck2 size={13} className="text-brand-gold" />,
                          current: entitlements.currentUsage.pdfJobs ?? 0,
                          max: wl.monthlyPdfJobs,
                          unit: "PDF-uri",
                        },
                      ];
                    })(),
                  ].map((quota) => (
                    <div
                      key={quota.label}
                      className="bg-white rounded-xl border border-gray-200 hover:border-brand-gold/50 hover:shadow-md transition-all overflow-hidden shadow-xs flex flex-col"
                    >
                      <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
                        <span className="font-title text-[14px] sm:text-[12px] font-normal text-gray-900 truncate">
                          {quota.label}
                        </span>
                        {quota.icon}
                      </div>
                      <div className="p-4 bg-white flex-1">
                        {renderProgressBar(quota.current, quota.max, quota.unit)}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Agency Worker Isolation Guarantees Strip */}
                {(() => {
                  const wl = resolveWorkloadLimits(
                    entitlements.effectiveQuotas,
                    entitlements.planId
                  );
                  return (
                    <div className="mt-4 px-4 py-3 bg-gray-50/80 border border-gray-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13px] sm:text-xs">
                      <div className="flex items-center gap-2 text-brand-navy">
                        <ShieldCheck size={15} className="text-brand-gold shrink-0" />
                        <span className="font-semibold">Capacitate Workeri Izolată per Agenție</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] sm:text-[11px] text-gray-600 tabular-nums">
                        <span>
                          Job-uri simultane:{" "}
                          <strong className="text-brand-navy">{wl.maxConcurrentJobs}</strong>
                        </span>
                        <span>
                          Scraping browser simultan:{" "}
                          <strong className="text-brand-navy">{wl.maxConcurrentScrapes}</strong>
                        </span>
                        <span>
                          Timeout execuție / job:{" "}
                          <strong className="text-brand-navy">{wl.jobTimeoutSec}s</strong>
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Included & Available Modules Grid */}
            {(() => {
              const activeCount = displayCatalogModules.filter((m) =>
                hasModuleAccess(entitlements.effectiveModules, m.id)
              ).length;
              return (
                <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
                  <div className="px-5 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy">
                        Module Funcționale CRM
                      </h3>
                      <p className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
                        Contactele sunt incluse gratuit. Puteți combina module individuale sau alege un plan predefinit din configurator.
                      </p>
                    </div>
                    <span className="text-[13px] sm:text-[11px] font-medium text-brand-navy tabular-nums shrink-0">
                      {activeCount} / {displayCatalogModules.length} active
                    </span>
                  </div>

                  <div className={`p-5 ${RESPONSIVE_CARD_GRID_COLS} gap-3 text-[13px] sm:text-xs`}>
                    {displayCatalogModules.map((mod) => {
                      const isActive = hasModuleAccess(entitlements.effectiveModules, mod.id);
                      return (
                        <div
                          key={mod.id}
                          className={`p-3.5 rounded-lg border flex flex-col justify-between gap-2 transition-colors ${
                            isActive
                              ? "bg-emerald-50/40 border-emerald-200 text-brand-navy"
                              : "bg-gray-50/70 border-gray-200 text-gray-500"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2 min-w-0">
                              {isActive ? (
                                <CheckCircle2
                                  size={15}
                                  className="text-emerald-600 shrink-0 mt-0.5"
                                />
                              ) : (
                                <Lock size={14} className="text-gray-400 shrink-0 mt-0.5" />
                              )}
                              <div className="min-w-0">
                                <div
                                  className={`font-semibold text-[13px] sm:text-xs leading-snug ${
                                    isActive ? "text-brand-navy" : "text-gray-700"
                                  }`}
                                >
                                  {mod.name}
                                </div>
                                <p className="text-[13px] sm:text-[11px] text-gray-500 leading-relaxed mt-0.5 line-clamp-2">
                                  {mod.description}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-1.5 border-t border-black/5 text-[12px] sm:text-[10px]">
                            {mod.isCoreFree ? (
                              <span className="font-semibold text-emerald-700">Inclus gratuit</span>
                            ) : isActive ? (
                              <span className="font-semibold text-emerald-700">
                                Activ în abonament
                              </span>
                            ) : (
                              <span className="font-medium text-gray-500">Neactivat</span>
                            )}
                            {!mod.isCoreFree && !isActive && (
                              mod.id === "mod_ai_extraction" ||
                              mod.id === "mod_ai_voice" ||
                              mod.id === "mod_ai_assistant" ? (
                                <span className="font-semibold text-brand-navy bg-brand-gold/15 px-1.5 py-0.5 rounded">
                                  Inclus în EXPERT
                                </span>
                              ) : mod.addonPriceMonthly > 0 ? (
                                <span className="font-semibold text-[#8A6736] tabular-nums">
                                  +{mod.addonPriceMonthly} €/agent/lună + TVA
                                </span>
                              ) : null
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Self-Service Seat Scaling & Renewal/Cancellation Controls */}
            <OrgAgencySubscriptionControls
              entitlements={entitlements}
              buildAuthHeaders={buildAuthHeaders}
              onEntitlementsUpdated={(updated, msg) => {
                setEntitlements(updated);
                setNotice(msg);
                setError(null);
                refreshTenant();
              }}
              onError={(msg) => setError(msg)}
            />

            {/* Invoices & Romanian Fiscal Billing Profile */}
            <OrgAgencyInvoicesCard refreshTrigger={invoiceRefreshKey} />
            <OrgAgencyBillingProfileCard />
          </>
        ) : null}

        {/* Modular Self-Service Configurator Drawer */}
        <OrgSubscriptionConfiguratorDrawer
          isOpen={isConfiguratorOpen}
          onClose={() => setIsConfiguratorOpen(false)}
          entitlements={entitlements}
          catalog={catalog}
          isSubmitting={isCheckingOut}
          onSubmitCheckout={async (payload) => {
            await handleInitiateCheckout(payload);
            setInvoiceRefreshKey((k) => k + 1);
          }}
        />
      </div>
    </CmpAgencyAdminLayout>
  );
};
