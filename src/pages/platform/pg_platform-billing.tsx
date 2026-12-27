import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Mail,
  Play,
  Receipt,
  RefreshCw,
  Rocket,
  TrendingUp,
  Users,
  Webhook,
} from "lucide-react";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { useAuth } from "../../core/auth/ctx_auth";
import { VirtualizedTbody } from "../../components/VirtualizedList";
import { OrgPlatformBillingInvoices } from "../../ui/organisms/platform/org_platform-billing-invoices";
import { OrgPlatformBillingEmails } from "../../ui/organisms/platform/org_platform-billing-emails";
import { OrgPlatformGoLiveReadiness } from "../../ui/organisms/platform/org_platform-go-live-readiness";

interface BillingStatusResponse {
  providerStatus: {
    activeProvider: "mock" | "stripe" | "netopia";
    stripeConfigured: boolean;
    isDevelopmentMode: boolean;
  };
  invoiceProviderStatus?: {
    activeProvider: string;
    smartBillConfigured: boolean;
    invoiceSeries: string;
    isDevelopmentMode: boolean;
  };
  emailProviderStatus?: {
    activeProvider: string;
    resendConfigured: boolean;
    fromAddress: string;
    isDevelopmentMode: boolean;
  };
  revenueMetrics?: {
    mrrEurNet: number;
    arrEurNet: number;
    mrrEurGross: number;
    activePaidAgencies: number;
    trialAgencies: number;
    pastDueAgencies: number;
    suspendedAgencies: number;
    totalLicensedSeats: number;
    totalInvoicedGrossEur: number;
    totalPaidGrossEur: number;
    unpaidInvoicesCount: number;
  };
  lastLifecycleSweep?: {
    evaluatedCount: number;
    trialWarningsSentCount: number;
    movedToPastDueCount: number;
    suspendedCount: number;
    executedAt: string;
  } | null;
  eventLogs: Array<{
    id: string;
    provider: string;
    eventType: string;
    tenantId?: string;
    status: string;
    details?: Record<string, any>;
    receivedAt: string;
  }>;
}

type BillingTab = "invoices" | "emails" | "webhooks" | "go_live";

export const PgPlatformBilling: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<BillingStatusResponse | null>(null);
  const [activeTab, setActiveTab] = useState<BillingTab>("invoices");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSweeping, setIsSweeping] = useState<boolean>(false);
  const [sweepNotice, setSweepNotice] = useState<string | null>(null);
  const [refreshCounter, setRefreshCounter] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const fetchBillingStatus = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const token = await user?.getIdToken();
      const res = await fetch("/api/platform/billing/status", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      } else {
        setError(json.error?.message || "Eroare la încărcarea stării de facturare.");
      }
    } catch (err: any) {
      setError(err?.message || "Eroare de conexiune.");
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchBillingStatus();
  }, [fetchBillingStatus]);

  const handleRunLifecycleSweep = async () => {
    setIsSweeping(true);
    setSweepNotice(null);
    setError(null);
    try {
      const token = await user?.getIdToken();
      const res = await fetch("/api/platform/subscriptions/lifecycle-sweep", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Verificarea ciclului de viață a eșuat.");
      }
      const r = json.data;
      setSweepNotice(
        `Verificare finalizată (${r.evaluatedCount} abonamente): ${r.trialWarningsSentCount || 0} alerte trial, ${r.movedToPastDueCount} trecute în grație, ${r.suspendedCount} suspendate.`
      );
      await fetchBillingStatus();
      setRefreshCounter((c) => c + 1);
    } catch (err: any) {
      setError(err?.message || "Eroare la rularea verificării.");
    } finally {
      setIsSweeping(false);
    }
  };

  const rm = data?.revenueMetrics;

  return (
    <CmpPlatformLayout title="Facturare, Venituri & Automatizare">
      <div className="space-y-4">
        {sweepNotice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] sm:text-xs rounded-xl flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
              <span>{sweepNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setSweepNotice(null)}
              className="text-[13px] sm:text-[11px] font-semibold hover:underline cursor-pointer"
            >
              Închide
            </button>
          </div>
        )}

        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-[13px] sm:text-xs rounded-xl">
            {error}
          </div>
        )}

        {/* Revenue & Subscriptions KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-xs">
            <div className="flex items-center justify-between text-[13px] sm:text-[11px] font-semibold text-gray-500">
              <span>MRR Net (Recurent Lunar)</span>
              <TrendingUp size={14} className="text-brand-gold" />
            </div>
            <div className="mt-2 font-title text-[21px] sm:text-xl font-semibold text-brand-navy tabular-nums">
              {(rm?.mrrEurNet ?? 0).toLocaleString("ro-RO", { minimumFractionDigits: 2 })} €
            </div>
            <div className="text-[13px] sm:text-[11px] text-gray-400 mt-0.5 tabular-nums">
              ARR: {(rm?.arrEurNet ?? 0).toLocaleString("ro-RO", { minimumFractionDigits: 2 })} € + TVA
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-xs">
            <div className="flex items-center justify-between text-[13px] sm:text-[11px] font-semibold text-gray-500">
              <span>Încasat Facturi (cu TVA)</span>
              <Receipt size={14} className="text-emerald-600" />
            </div>
            <div className="mt-2 font-title text-[21px] sm:text-xl font-semibold text-brand-navy tabular-nums">
              {(rm?.totalPaidGrossEur ?? 0).toLocaleString("ro-RO", { minimumFractionDigits: 2 })} €
            </div>
            <div className="text-[13px] sm:text-[11px] text-gray-400 mt-0.5 tabular-nums">
              Neîncasate: {rm?.unpaidInvoicesCount ?? 0} facturi
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-xs">
            <div className="flex items-center justify-between text-[13px] sm:text-[11px] font-semibold text-gray-500">
              <span>Locuri Licențiate (Agenți)</span>
              <Users size={14} className="text-brand-gold" />
            </div>
            <div className="mt-2 font-title text-[21px] sm:text-xl font-semibold text-brand-navy tabular-nums">
              {rm?.totalLicensedSeats ?? 0}
            </div>
            <div className="text-[13px] sm:text-[11px] text-gray-400 mt-0.5 tabular-nums">
              {rm?.activePaidAgencies ?? 0} active • {rm?.trialAgencies ?? 0} trial •{" "}
              {rm?.pastDueAgencies ?? 0} grație
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between text-[13px] sm:text-[11px] font-semibold text-gray-500">
              <span>Automatizare Ciclu Viață</span>
              <button
                type="button"
                disabled={isSweeping}
                onClick={handleRunLifecycleSweep}
                className="h-6 px-2 bg-brand-navy hover:bg-brand-navy-hover text-white rounded text-[12px] sm:text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {isSweeping ? <Loader2 size={10} className="animate-spin" /> : <Play size={10} className="text-brand-gold" />}
                <span>Rulează Acum</span>
              </button>
            </div>
            <div className="mt-2 text-[13px] sm:text-[11px] text-gray-600">
              {data?.lastLifecycleSweep ? (
                <>
                  Ultima rulare:{" "}
                  <strong className="text-brand-navy tabular-nums">
                    {new Date(data.lastLifecycleSweep.executedAt).toLocaleString("ro-RO")}
                  </strong>
                </>
              ) : (
                "Scheduler automat configurat (/internal/workers/subscription-lifecycle)."
              )}
            </div>
          </div>
        </div>

        {/* Provider Readiness Strip */}
        {data && (
          <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
            <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
              <h2 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                Stare Conectori Externi (Mod Sigur Mock / Producție via Env)
              </h2>
              <button
                type="button"
                onClick={() => {
                  fetchBillingStatus();
                  setRefreshCounter((c) => c + 1);
                }}
                className="h-[40px] sm:h-7 px-2.5 bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 rounded-md text-[13px] sm:text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={12} className="text-brand-gold" />
                <span>Actualizează</span>
              </button>
            </div>
            <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-[13px] sm:text-xs">
              <div className="p-3 rounded-lg bg-gray-50/70 border border-gray-200 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-brand-navy">Plăți Recurente</div>
                  <div className="text-[13px] sm:text-[11px] text-gray-500">
                    {data.providerStatus.stripeConfigured ? "Stripe Live" : "Mock Checkout (Dev)"}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[12px] sm:text-[10px] font-medium border ${
                    data.providerStatus.stripeConfigured
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-brand-gold/15 text-brand-navy border-brand-gold/30"
                  }`}
                >
                  {data.providerStatus.stripeConfigured ? "Producție" : "Mock"}
                </span>
              </div>

              <div className="p-3 rounded-lg bg-gray-50/70 border border-gray-200 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-brand-navy">Facturare Fiscală</div>
                  <div className="text-[13px] sm:text-[11px] text-gray-500">
                    {data.invoiceProviderStatus?.smartBillConfigured
                      ? `SmartBill (${data.invoiceProviderStatus.invoiceSeries})`
                      : `PDF Intern (${data.invoiceProviderStatus?.invoiceSeries || "BRK"})`}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[12px] sm:text-[10px] font-medium border ${
                    data.invoiceProviderStatus?.smartBillConfigured
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-brand-gold/15 text-brand-navy border-brand-gold/30"
                  }`}
                >
                  {data.invoiceProviderStatus?.smartBillConfigured ? "SmartBill" : "PDF Intern"}
                </span>
              </div>

              <div className="p-3 rounded-lg bg-gray-50/70 border border-gray-200 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-brand-navy">Email-uri Tranzacționale</div>
                  <div className="text-[13px] sm:text-[11px] text-gray-500">
                    {data.emailProviderStatus?.resendConfigured
                      ? "Resend API Live"
                      : "Simulare & Jurnal Local"}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[12px] sm:text-[10px] font-medium border ${
                    data.emailProviderStatus?.resendConfigured
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-brand-gold/15 text-brand-navy border-brand-gold/30"
                  }`}
                >
                  {data.emailProviderStatus?.resendConfigured ? "Resend" : "Mock"}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 border-b border-gray-200">
          {[
            { id: "invoices" as const, label: "Facturi & Proforme", icon: <Receipt size={13} /> },
            { id: "emails" as const, label: "Email-uri Tranzacționale", icon: <Mail size={13} /> },
            {
              id: "webhooks" as const,
              label: `Jurnal Webhook-uri (${data?.eventLogs?.length ?? 0})`,
              icon: <Webhook size={13} />,
            },
            {
              id: "go_live" as const,
              label: "Lansare Producție (Go-Live)",
              icon: <Rocket size={13} />,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 text-[13px] sm:text-xs font-semibold inline-flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? "border-brand-navy text-brand-navy"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Active Tab Content */}
        {activeTab === "invoices" && (
          <OrgPlatformBillingInvoices
            onInvoiceMutated={() => {
              fetchBillingStatus();
              setRefreshCounter((c) => c + 1);
            }}
          />
        )}

        {activeTab === "emails" && <OrgPlatformBillingEmails refreshTrigger={refreshCounter} />}

        {activeTab === "webhooks" && (
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
            <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
              <h3 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                Jurnal Evenimente Facturare & Webhook-uri
              </h3>
              <span className="text-[13px] sm:text-[11px] text-gray-500 tabular-nums">
                Total: <strong className="text-brand-navy">{data?.eventLogs?.length ?? 0}</strong>
              </span>
            </div>

            {isLoading ? (
              <div className="p-10 text-center text-[13px] sm:text-xs text-gray-400">Se încarcă istoricul...</div>
            ) : !data || data.eventLogs.length === 0 ? (
              <div className="p-10 text-center text-[13px] sm:text-xs text-gray-400">
                Nu s-au înregistrat încă evenimente de facturare sau webhook-uri primite.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px] sm:text-xs">
                  <thead>
                    <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                      <th className="py-3 px-4">ID Eveniment</th>
                      <th className="py-3 px-4">Tip Eveniment</th>
                      <th className="py-3 px-4">Furnizor</th>
                      <th className="py-3 px-4">Agenție / Tenant</th>
                      <th className="py-3 px-4">Stare Procesare</th>
                      <th className="py-3 px-4">Data & Ora</th>
                    </tr>
                  </thead>
                  <VirtualizedTbody
                    items={data.eventLogs}
                    colSpan={6}
                    estimateRowHeight={44}
                    getItemKey={(evt, idx) => `${evt.id}_${idx}`}
                    className="divide-y divide-gray-100 font-sans font-normal"
                    renderRow={(evt, _idx, rowRef) => (
                      <tr ref={rowRef} className="hover:bg-gray-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <span className="table-id-badge">{evt.id}</span>
                        </td>
                        <td className="py-3 px-4 font-semibold text-brand-navy">{evt.eventType}</td>
                        <td className="py-3 px-4 uppercase text-[12px] sm:text-[10px] text-gray-500">{evt.provider}</td>
                        <td className="py-3 px-4 text-[13px] sm:text-[11px] text-gray-700">{evt.tenantId || "—"}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 leading-none rounded text-[12px] sm:text-[10px] font-medium border ${
                              evt.status === "processed"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : evt.status === "duplicate"
                                  ? "bg-amber-50 text-amber-700 border-amber-200"
                                  : "bg-rose-50 text-rose-700 border-rose-200"
                            }`}
                          >
                            {evt.status === "processed" && "Procesat"}
                            {evt.status === "duplicate" && "Duplicat"}
                            {evt.status === "failed" && "Eșuat"}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-gray-400 text-[13px] sm:text-[11px] tabular-nums">
                          {new Date(evt.receivedAt).toLocaleString("ro-RO")}
                        </td>
                      </tr>
                    )}
                  />
                </table>
              </div>
            )}
          </div>
        )}
        {activeTab === "go_live" && <OrgPlatformGoLiveReadiness />}
      </div>
    </CmpPlatformLayout>
  );
};
