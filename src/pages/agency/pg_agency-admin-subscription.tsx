import React, { useEffect, useState } from "react";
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
} from "lucide-react";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import { useAuth } from "../../core/auth/ctx_auth";
import {
  TenantEffectiveEntitlements,
  resolveWorkloadLimits,
} from "../../core/subscription/typ_subscription";
import { CmpAgencyAdminLayout } from "../../ui/agency/cmp_agency-admin-layout";
import { OrgDrawerBase } from "../../ui/organisms/common/org_drawer-base";

export const PgAgencyAdminSubscription: React.FC = () => {
  const { tenant } = useTenantContext();
  const { user } = useAuth();

  const [entitlements, setEntitlements] = useState<TenantEffectiveEntitlements | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Upgrade modal / state
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState<boolean>(false);
  const [selectedPlanToUpgrade, setSelectedPlanToUpgrade] = useState<string>("plan_professional");
  const [isCheckingOut, setIsCheckingOut] = useState<boolean>(false);

  async function fetchSubscription() {
    setIsLoading(true);
    setError(null);
    try {
      const token = await user?.getIdToken();
      const previewToken = localStorage.getItem("brokr_preview_token") || "";
      const res = await fetch("/api/tenant/subscription", {
        headers: {
          Authorization: `Bearer ${token}`,
          ...(previewToken ? { "x-preview-token": previewToken } : {}),
        },
      });

      const json = await res.json();
      if (json.success) {
        setEntitlements(json.data);
      } else {
        setError(json.error?.message || "Eroare la încărcarea detaliilor abonamentului.");
      }
    } catch (err: any) {
      setError(err?.message || "Eroare de conexiune.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    fetchSubscription();
  }, [tenant, user]);

  async function handleInitiateCheckout() {
    setIsCheckingOut(true);
    try {
      const token = await user?.getIdToken();
      const previewToken = localStorage.getItem("brokr_preview_token") || "";
      const res = await fetch("/api/tenant/subscription/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(previewToken ? { "x-preview-token": previewToken } : {}),
        },
        body: JSON.stringify({
          planId: selectedPlanToUpgrade,
          billingInterval: "month",
        }),
      });

      const json = await res.json();
      if (json.success && json.data?.checkoutUrl) {
        // In simulation/mock mode or Stripe mode, redirect to checkout session URL
        window.location.href = json.data.checkoutUrl;
      } else {
        setIsUpgradeModalOpen(false);
        setError(json.error?.message || "Eroare la inițierea procesului de facturare.");
      }
    } catch (err: any) {
      setIsUpgradeModalOpen(false);
      setError(err?.message || "Eroare de conexiune la checkout.");
    } finally {
      setIsCheckingOut(false);
    }
  }

  function renderProgressBar(current: number, max: number | null, unit = "") {
    if (max === null || max === -1) {
      return (
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="font-normal text-gray-900">{current.toLocaleString()} {unit}</span>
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
        <div className="flex justify-between text-xs">
          <span className="font-normal text-gray-900">
            {current.toLocaleString()} / {max.toLocaleString()} {unit}
          </span>
          <span className={`font-normal ${isCritical ? "text-rose-600" : isWarning ? "text-amber-600" : "text-gray-500"}`}>
            {percent}%
          </span>
        </div>
        <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              isCritical ? "bg-rose-500" : isWarning ? "bg-amber-500" : "bg-[#051D35]"
            }`}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <CmpAgencyAdminLayout title="Abonament & Cote Agenție">
      <div className="max-w-5xl w-full mx-auto space-y-4">
        {/* Loading / Error states */}
        {isLoading ? (
          <div className="p-16 text-center text-xs text-gray-400">Se încarcă detaliile abonamentului...</div>
        ) : error ? (
          <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg">{error}</div>
        ) : entitlements ? (
          <>
            {/* Top Warnings if any */}
            {entitlements.warnings.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2 text-amber-900 font-semibold text-xs">
                  <AlertTriangle size={15} className="text-amber-600" />
                  <span>Atenție: Una sau mai multe cote de utilizare sunt aproape de limită</span>
                </div>
                <ul className="list-disc list-inside text-xs text-amber-800 space-y-1 pl-1">
                  {entitlements.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Plan Overview Card (LeadCard container) */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
              <div className="px-5 py-4 bg-gray-50/70 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-title text-[12px] font-normal text-gray-500">
                      Plan activ
                    </span>
                    <span
                      className={`font-title px-2 py-0.5 leading-snug rounded text-[11px] font-normal border ${
                        entitlements.subscriptionStatus === "active"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : entitlements.subscriptionStatus === "trialing"
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : "bg-amber-50 text-amber-700 border-amber-200"
                      }`}
                    >
                      {entitlements.subscriptionStatus === "active" && "Activ"}
                      {entitlements.subscriptionStatus === "trialing" && `Perioadă de probă (${entitlements.daysRemainingInTrial} zile rămase)`}
                      {entitlements.subscriptionStatus === "past_due" && "Plată restantă (În perioadă de grație)"}
                      {entitlements.subscriptionStatus === "suspended" && "Suspendat"}
                    </span>
                  </div>
                  <h2 className="font-title text-lg font-semibold text-[#051D35]">{entitlements.planDisplayName}</h2>
                  <p className="text-[11px] text-gray-500 mt-0.5 font-normal">
                    Scadență următoare: {new Date(entitlements.currentPeriodEnd).toLocaleDateString("ro-RO")} (facturare lunară)
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsUpgradeModalOpen(true)}
                    className="h-8 px-3.5 inline-flex items-center gap-2 bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold rounded-md shadow-xs transition-colors cursor-pointer"
                  >
                    <Sparkles size={13} className="text-[#BE9662]" />
                    <span>Schimbă sau Extinde Planul</span>
                  </button>
                </div>
              </div>

              {/* Resource Quotas Grid (LeadCard items) */}
              <div className="p-5">
                <h3 className="font-title text-[13px] font-semibold text-[#051D35] mb-3.5">
                  Cote și Utilizare Resurse
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    {
                      label: "Conturi Brokeri / Agenți",
                      icon: <Users size={13} className="text-[#BE9662]" />,
                      current: entitlements.currentUsage.agents,
                      max: entitlements.effectiveQuotas.maxAgents,
                      unit: "utilizatori",
                    },
                    {
                      label: "Proprietăți Active Portofoliu",
                      icon: <Home size={13} className="text-[#BE9662]" />,
                      current: entitlements.currentUsage.properties,
                      max: entitlements.effectiveQuotas.maxProperties,
                      unit: "imobile",
                    },
                    {
                      label: "Lead-uri & Cereri",
                      icon: <FileText size={13} className="text-[#BE9662]" />,
                      current: entitlements.currentUsage.leads,
                      max: entitlements.effectiveQuotas.maxLeads,
                      unit: "contacte",
                    },
                    {
                      label: "Tokeni AI Consumați Lunar",
                      icon: <Cpu size={13} className="text-[#BE9662]" />,
                      current: entitlements.currentUsage.aiTokens,
                      max: entitlements.effectiveQuotas.monthlyAiTokens,
                      unit: "tokeni",
                    },
                    {
                      label: "Apeluri AI / Extracții",
                      icon: <Zap size={13} className="text-[#BE9662]" />,
                      current: entitlements.currentUsage.aiRequests,
                      max: entitlements.effectiveQuotas.monthlyAiRequests,
                      unit: "operațiuni",
                    },
                    {
                      label: "Stocare Documente & Foto",
                      icon: <HardDrive size={13} className="text-[#BE9662]" />,
                      current: entitlements.currentUsage.storageMb,
                      max: entitlements.effectiveQuotas.storageMb,
                      unit: "MB",
                    },
                    ...(() => {
                      const wl = resolveWorkloadLimits(entitlements.effectiveQuotas, entitlements.planId);
                      return [
                        {
                          label: "Scraping & Extracții URL",
                          icon: <Globe size={13} className="text-[#BE9662]" />,
                          current: entitlements.currentUsage.scrapeJobs ?? 0,
                          max: wl.monthlyScrapes,
                          unit: "extracții",
                        },
                        {
                          label: "Procesare Imagini (Sharp)",
                          icon: <Image size={13} className="text-[#BE9662]" />,
                          current: entitlements.currentUsage.imageJobs ?? 0,
                          max: wl.monthlyImageJobs,
                          unit: "imagini",
                        },
                        {
                          label: "Generare Contracte PDF",
                          icon: <FileCheck2 size={13} className="text-[#BE9662]" />,
                          current: entitlements.currentUsage.pdfJobs ?? 0,
                          max: wl.monthlyPdfJobs,
                          unit: "PDF-uri",
                        },
                      ];
                    })(),
                  ].map((quota) => (
                    <div
                      key={quota.label}
                      className="bg-white rounded-xl border border-gray-200 hover:border-[#BE9662]/50 hover:shadow-md transition-all overflow-hidden shadow-xs flex flex-col"
                    >
                      <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
                        <span className="font-title text-[12px] font-normal text-gray-900 truncate">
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
                  const wl = resolveWorkloadLimits(entitlements.effectiveQuotas, entitlements.planId);
                  return (
                    <div className="mt-4 px-4 py-3 bg-gray-50/80 border border-gray-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2 text-[#051D35]">
                        <ShieldCheck size={15} className="text-[#BE9662] shrink-0" />
                        <span className="font-semibold">Capacitate Workeri Izolată per Agenție</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-600 tabular-nums">
                        <span>
                          Job-uri simultane: <strong className="text-[#051D35]">{wl.maxConcurrentJobs}</strong>
                        </span>
                        <span>
                          Scraping browser simultan: <strong className="text-[#051D35]">{wl.maxConcurrentScrapes}</strong>
                        </span>
                        <span>
                          Timeout execuție / job: <strong className="text-[#051D35]">{wl.jobTimeoutSec}s</strong>
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Included Modules Grid */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
                <h3 className="font-title text-[13px] font-semibold text-[#051D35]">
                  Module Funcționale Incluse în Abonament
                </h3>
                <span className="text-[11px] text-gray-500 tabular-nums">
                  {entitlements.effectiveModules.length} module
                </span>
              </div>

              <div className="p-5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 text-xs">
                {entitlements.effectiveModules.map((m) => (
                  <div
                    key={m}
                    className="p-3 bg-emerald-50/50 border border-emerald-200 rounded-lg flex items-center gap-2 text-emerald-950 font-normal"
                  >
                    <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                    <span className="font-sans text-[11px] truncate">{m}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : null}

        {/* Upgrade Drawer (CRM OrgDrawerBase) */}
        <OrgDrawerBase
          isOpen={isUpgradeModalOpen}
          onClose={() => !isCheckingOut && setIsUpgradeModalOpen(false)}
          title="Actualizare Plan Tarifar Agenție"
          subtitle="Sesiune securizată de checkout"
          icon={<Sparkles size={14} />}
          width="md"
          footer={
            <>
              <button
                type="button"
                onClick={() => setIsUpgradeModalOpen(false)}
                disabled={isCheckingOut}
                className="h-8 px-3 bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 hover:text-[#051D35] text-xs font-medium rounded-md transition-colors cursor-pointer"
              >
                Anulează
              </button>
              <button
                type="button"
                disabled={isCheckingOut}
                onClick={handleInitiateCheckout}
                className="h-8 px-3.5 bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold rounded-md shadow-xs transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-2"
              >
                <Sparkles size={13} className="text-[#BE9662]" />
                <span>{isCheckingOut ? "Se inițiază..." : "Continuă către Checkout"}</span>
              </button>
            </>
          }
        >
          <p className="text-xs text-gray-500">
            Alegeți planul dorit. Veți fi redirecționat către sesiunea securizată de checkout.
          </p>

          <div className="space-y-3">
            <label
              className={`block p-4 rounded-xl border cursor-pointer transition-all ${
                selectedPlanToUpgrade === "plan_professional"
                  ? "border-[#BE9662] bg-[#BE9662]/5 shadow-xs"
                  : "border-gray-200 hover:border-[#BE9662]/50 bg-white"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="plan"
                    value="plan_professional"
                    checked={selectedPlanToUpgrade === "plan_professional"}
                    onChange={() => setSelectedPlanToUpgrade("plan_professional")}
                    className="accent-[#051D35]"
                  />
                  <span className="font-title text-[13px] font-semibold text-[#051D35]">Professional Agency</span>
                </div>
                <span className="text-xs font-semibold text-[#051D35] tabular-nums">499 RON / lună</span>
              </div>
              <span className="text-[11px] text-gray-500 font-normal block ml-5 mt-1">
                10 brokeri, 800 proprietăți, 1M tokeni AI, modul matching și documente incluse.
              </span>
            </label>

            <label
              className={`block p-4 rounded-xl border cursor-pointer transition-all ${
                selectedPlanToUpgrade === "plan_enterprise"
                  ? "border-[#BE9662] bg-[#BE9662]/5 shadow-xs"
                  : "border-gray-200 hover:border-[#BE9662]/50 bg-white"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="plan"
                    value="plan_enterprise"
                    checked={selectedPlanToUpgrade === "plan_enterprise"}
                    onChange={() => setSelectedPlanToUpgrade("plan_enterprise")}
                    className="accent-[#051D35]"
                  />
                  <span className="font-title text-[13px] font-semibold text-[#051D35]">Enterprise Cloud</span>
                </div>
                <span className="text-xs font-semibold text-[#051D35] tabular-nums">999 RON / lună</span>
              </div>
              <span className="text-[11px] text-gray-500 font-normal block ml-5 mt-1">
                Brokeri nelimitați, portofoliu nelimitat, 5M tokeni AI, modul asistent vocal AI.
              </span>
            </label>
          </div>
        </OrgDrawerBase>
      </div>
    </CmpAgencyAdminLayout>
  );
};
