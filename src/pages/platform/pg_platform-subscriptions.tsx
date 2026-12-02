import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  XCircle,
  CreditCard,
} from "lucide-react";
import toast from "react-hot-toast";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { OrgDrawerBase } from "../../ui/organisms/common/org_drawer-base";
import { MolSubmenuTabs, type SubmenuTabItem } from "../../ui/molecules/common/mol_submenu-tabs";
import { useAuth } from "../../core/auth/ctx_auth";
import { apiFetchJson } from "../../lib/apiAuth";
import { VirtualizedTbody } from "../../components/VirtualizedList";

type SubscriptionStatusFilter = "all" | "active" | "trialing" | "past_due" | "suspended" | "cancelled";

const SUB_STATUS_TABS: ReadonlyArray<SubmenuTabItem<SubscriptionStatusFilter>> = [
  { id: "all", label: "Toate" },
  { id: "active", label: "Active" },
  { id: "trialing", label: "Trial" },
  { id: "past_due", label: "Restante" },
  { id: "suspended", label: "Suspendate" },
  { id: "cancelled", label: "Anulate" },
];

interface SubscriptionRow {
  id: string;
  tenantId: string;
  agencyName: string;
  subdomain: string;
  planId: string;
  planDisplayName: string;
  status: string;
  billingInterval: string;
  currency: string;
  priceMonthly: number;
  currentPeriodEnd: string;
  trialEnd: string | null;
  activeAddons: Array<{ addonId: string; quantity: number }>;
  usage: {
    agents: number;
    properties: number;
    leads: number;
    aiTokens: number;
  };
}

export const PgPlatformSubscriptions: React.FC = () => {
  const { user } = useAuth();
  const [subscriptions, setSubscriptions] = useState<SubscriptionRow[]>([]);
  const [search, setSearch] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<SubscriptionStatusFilter>("all");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Administrative action drawer
  const [selectedSub, setSelectedSub] = useState<SubscriptionRow | null>(null);
  const [actionType, setActionType] = useState<"change_plan" | "change_status" | "add_addon" | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string>("plan_professional");
  const [selectedStatus, setSelectedStatus] = useState<string>("active");
  const [statusReason, setStatusReason] = useState<string>("");
  const [selectedAddonId, setSelectedAddonId] = useState<string>("addon_agents_5");
  const [addonQuantity, setAddonQuantity] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const fetchSubscriptions = useCallback(
    async (signal?: AbortSignal) => {
      if (!user) return;
      setIsLoading(true);
      setError(null);
      try {
        const url =
          statusFilter !== "all"
            ? `/api/platform/subscriptions?status=${encodeURIComponent(statusFilter)}`
            : "/api/platform/subscriptions";
        const json = await apiFetchJson<{
          success?: boolean;
          data?: SubscriptionRow[];
          error?: { message?: string };
        }>(url, { signal });

        if (signal?.aborted) return;
        if (json.success && Array.isArray(json.data)) {
          setSubscriptions(json.data);
        } else {
          setError(json.error?.message || "Eroare la încărcarea abonamentelor.");
        }
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
        setError(err instanceof Error ? err.message : "Eroare la conectare.");
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [statusFilter, user]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchSubscriptions(controller.signal);
    return () => controller.abort();
  }, [fetchSubscriptions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return subscriptions;
    return subscriptions.filter(
      (sub) =>
        sub.agencyName.toLowerCase().includes(q) ||
        sub.tenantId.toLowerCase().includes(q) ||
        sub.subdomain.toLowerCase().includes(q) ||
        sub.planDisplayName.toLowerCase().includes(q)
    );
  }, [subscriptions, search]);

  async function handleExecuteAction(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSub || !actionType) return;

    setIsSubmitting(true);
    try {
      let url = "";
      let method: "PATCH" | "POST" = "PATCH";
      let body: Record<string, unknown> = {};

      if (actionType === "change_plan") {
        url = `/api/platform/subscriptions/${selectedSub.tenantId}/plan`;
        body = { planId: selectedPlanId, billingInterval: "month" };
      } else if (actionType === "change_status") {
        url = `/api/platform/subscriptions/${selectedSub.tenantId}/status`;
        body = { status: selectedStatus, reason: statusReason };
      } else if (actionType === "add_addon") {
        url = `/api/platform/subscriptions/${selectedSub.tenantId}/addons`;
        method = "POST";
        body = { addonId: selectedAddonId, quantity: addonQuantity };
      }

      await apiFetchJson(url, { method, body });
      setActionType(null);
      setSelectedSub(null);
      toast.success("Modificarea abonamentului a fost aplicată.");
      void fetchSubscriptions();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Eroare la executarea acțiunii.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <CmpPlatformLayout title="Abonamente Agenții">
      <div className="space-y-4">
        {/* Controls Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white px-4 py-3 border border-gray-200 rounded-xl shadow-xs">
          <div className="w-full lg:w-80 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
            <input
              type="text"
              placeholder="Caută după nume agenție, tenant ID sau plan..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-8 pl-8 pr-3 bg-gray-50 border border-gray-200 rounded-md text-xs font-normal placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[#BE9662] transition-colors"
            />
          </div>

          <MolSubmenuTabs<SubscriptionStatusFilter>
            tabs={SUB_STATUS_TABS}
            activeId={statusFilter}
            onSelect={setStatusFilter}
            className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0"
          />
        </div>

        {/* Subscriptions Table */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
          {isLoading ? (
            <div className="p-12 text-center text-xs text-gray-400">Se încarcă abonamentele agențiilor...</div>
          ) : error ? (
            <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-gray-500">Nu au fost găsite abonamente conform filtrelor.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-200 text-[11px] font-semibold text-gray-500">
                    <th className="py-3 px-4 font-semibold">Agenție / Tenant</th>
                    <th className="py-3 px-4 font-semibold">Plan curent</th>
                    <th className="py-3 px-4 font-semibold">Status abonament</th>
                    <th className="py-3 px-4 font-semibold">Utilizare resurse</th>
                    <th className="py-3 px-4 font-semibold">Scadență / Reînnoire</th>
                    <th className="py-3 px-4 text-right font-semibold">Acțiuni Super Admin</th>
                  </tr>
                </thead>
                <VirtualizedTbody
                  items={filtered}
                  colSpan={6}
                  estimateRowHeight={68}
                  getItemKey={(sub) => sub.id}
                  className="divide-y divide-gray-100"
                  renderRow={(sub, _idx, rowRef) => (
                    <tr ref={rowRef} className="hover:bg-gray-50/70 transition-colors group">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#051D35]">{sub.agencyName}</div>
                        <span className="table-id-badge mt-0.5 inline-block">{sub.tenantId}</span>
                      </td>

                      <td className="py-3 px-4">
                        <span className="font-medium text-[#051D35] block">{sub.planDisplayName}</span>
                        <span className="text-[11px] font-normal tabular-nums text-gray-500">
                          {sub.priceMonthly} {sub.currency} / {sub.billingInterval === "year" ? "an" : "lună"}
                        </span>
                      </td>

                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 leading-snug rounded text-[11px] font-medium ${
                            sub.status === "active"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : sub.status === "trialing"
                              ? "bg-[#BE9662]/15 text-[#051D35] border border-[#BE9662]/30"
                              : sub.status === "past_due"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-rose-50 text-rose-700 border border-rose-200"
                          }`}
                        >
                          {sub.status === "active" && <CheckCircle2 size={11} />}
                          {sub.status === "trialing" && <Clock size={11} className="text-[#BE9662]" />}
                          {sub.status === "past_due" && <AlertTriangle size={11} />}
                          {sub.status === "suspended" && <XCircle size={11} />}
                          <span className="capitalize">{sub.status}</span>
                        </span>
                        {sub.activeAddons.length > 0 && (
                          <div className="text-[10px] text-[#8A6736] font-medium tabular-nums mt-1">
                            +{sub.activeAddons.length} pachete add-on
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 font-sans font-normal tabular-nums text-[11px] text-gray-600 space-y-0.5">
                        <div>Brokeri: {sub.usage?.agents ?? 0}</div>
                        <div>Proprietăți: {sub.usage?.properties ?? 0}</div>
                        <div>Tokeni AI: {(sub.usage?.aiTokens ?? 0).toLocaleString()}</div>
                      </td>

                      <td className="py-3 px-4 text-gray-600 font-normal tabular-nums text-[11px]">
                        <div>{new Date(sub.currentPeriodEnd).toLocaleDateString("ro-RO")}</div>
                        {sub.trialEnd && sub.status === "trialing" && (
                          <span className="text-[10px] text-[#8A6736] font-medium block">
                            Trial până: {new Date(sub.trialEnd).toLocaleDateString("ro-RO")}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSub(sub);
                              setSelectedPlanId(sub.planId);
                              setActionType("change_plan");
                            }}
                            className="h-7 px-2.5 text-[11px] font-medium text-gray-700 hover:text-[#051D35] bg-white hover:bg-gray-50 border border-gray-200 rounded-md transition-colors cursor-pointer"
                          >
                            Schimbă Plan
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSub(sub);
                              setSelectedStatus(sub.status);
                              setStatusReason("");
                              setActionType("change_status");
                            }}
                            className="h-7 px-2.5 text-[11px] font-medium text-gray-700 hover:text-[#051D35] bg-white hover:bg-gray-50 border border-gray-200 rounded-md transition-colors cursor-pointer"
                          >
                            Stare
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSub(sub);
                              setSelectedAddonId("addon_agents_5");
                              setAddonQuantity(1);
                              setActionType("add_addon");
                            }}
                            className="h-7 px-2.5 text-[11px] font-semibold text-[#051D35] bg-[#BE9662]/15 hover:bg-[#BE9662]/25 border border-[#BE9662]/30 rounded-md transition-colors cursor-pointer"
                          >
                            + Add-on
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                />
              </table>
            </div>
          )}
        </div>

        {/* Drawer for Super Admin Actions */}
        {actionType && selectedSub && (
          <OrgDrawerBase
            isOpen={true}
            onClose={() => setActionType(null)}
            title={
              actionType === "change_plan"
                ? "Modificare Plan Abonament"
                : actionType === "change_status"
                ? "Modificare Stare Abonament"
                : "Adăugare Pachet Add-on"
            }
            icon={<CreditCard size={15} />}
            width="md"
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setActionType(null)}
                  className="h-8 px-3 bg-white hover:bg-gray-50 text-gray-700 hover:text-[#051D35] border border-gray-200 rounded-md text-xs font-medium transition-colors cursor-pointer"
                >
                  Anulează
                </button>
                <button
                  type="submit"
                  form="platform-subscription-action-form"
                  disabled={isSubmitting}
                  className="h-8 px-3.5 bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold rounded-md shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {isSubmitting ? "Se execută..." : "Aplică Modificarea"}
                </button>
              </>
            }
          >
            <div className="space-y-4 text-xs">
              <div className="bg-gray-50 p-3 rounded-lg border border-gray-200 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] text-gray-500 block">Agenție țintă</span>
                  <span className="font-semibold text-[#051D35]">{selectedSub.agencyName}</span>
                </div>
                <span className="table-id-badge">{selectedSub.tenantId}</span>
              </div>

              <form id="platform-subscription-action-form" onSubmit={handleExecuteAction} className="space-y-4">
                {actionType === "change_plan" && (
                  <div>
                    <label className="block font-semibold text-[#051D35] mb-1.5">Alege Noul Plan Tarifar</label>
                    <select
                      value={selectedPlanId}
                      onChange={(e) => setSelectedPlanId(e.target.value)}
                      className="w-full h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-xs font-normal focus:outline-none focus:bg-white focus:border-[#BE9662] transition-colors"
                    >
                      <option value="plan_starter">Starter Agency (199 RON/lună)</option>
                      <option value="plan_professional">Professional Agency (499 RON/lună)</option>
                      <option value="plan_enterprise">Enterprise Cloud (999 RON/lună)</option>
                    </select>
                    <p className="text-[11px] text-gray-400 mt-1.5">
                      Datele existente sunt protejate și nu vor fi șterse nici în caz de downgrade.
                    </p>
                  </div>
                )}

                {actionType === "change_status" && (
                  <div className="space-y-4">
                    <div>
                      <label className="block font-semibold text-[#051D35] mb-1.5">Stare Abonament</label>
                      <select
                        value={selectedStatus}
                        onChange={(e) => setSelectedStatus(e.target.value)}
                        className="w-full h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-xs font-normal focus:outline-none focus:bg-white focus:border-[#BE9662] transition-colors"
                      >
                        <option value="active">Active (Activ)</option>
                        <option value="past_due">Past Due (Plată Restantă - 7 zile grație)</option>
                        <option value="suspended">Suspended (Suspendat)</option>
                        <option value="cancelled">Cancelled (Anulat)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#051D35] mb-1.5">Motiv Administrativ (Audit)</label>
                      <input
                        type="text"
                        required
                        placeholder="Ex: Cerere scrisă agenție / reactivare manuală..."
                        value={statusReason}
                        onChange={(e) => setStatusReason(e.target.value)}
                        className="w-full h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-xs font-normal focus:outline-none focus:bg-white focus:border-[#BE9662] transition-colors"
                      />
                    </div>
                  </div>
                )}

                {actionType === "add_addon" && (
                  <div className="space-y-4">
                    <div>
                      <label className="block font-semibold text-[#051D35] mb-1.5">Pachet Add-on</label>
                      <select
                        value={selectedAddonId}
                        onChange={(e) => setSelectedAddonId(e.target.value)}
                        className="w-full h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-xs font-normal focus:outline-none focus:bg-white focus:border-[#BE9662] transition-colors"
                      >
                        <option value="addon_agents_5">+5 Brokeri / Agenți (149 RON/lună)</option>
                        <option value="addon_properties_250">+250 Proprietăți Active (199 RON/lună)</option>
                        <option value="addon_ai_tokens_500k">+500.000 Tokeni AI (99 RON/lună)</option>
                        <option value="addon_storage_50gb">+50 GB Stocare Cloud (79 RON/lună)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#051D35] mb-1.5">Cantitate Pachete</label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={addonQuantity}
                        onChange={(e) => setAddonQuantity(Number(e.target.value))}
                        className="w-full h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-xs font-normal tabular-nums focus:outline-none focus:bg-white focus:border-[#BE9662] transition-colors"
                      />
                    </div>
                  </div>
                )}
              </form>
            </div>
          </OrgDrawerBase>
        )}
      </div>
    </CmpPlatformLayout>
  );
};
