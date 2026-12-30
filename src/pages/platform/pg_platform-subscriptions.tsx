import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  XCircle,
  CreditCard,
  Sliders,
  Users,
  RefreshCw,
} from "lucide-react";
import toast from "react-hot-toast";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { OrgDrawerBase } from "../../ui/organisms/common/org_drawer-base";
import { MolSubmenuTabs, type SubmenuTabItem } from "../../ui/molecules/common/mol_submenu-tabs";
import { useAuth } from "../../core/auth/ctx_auth";
import { apiFetchJson, isAbortError } from "../../lib/apiAuth";
import { VirtualizedTbody } from "../../components/VirtualizedList";
import type { ModuleId, SubscriptionPlanRecord } from "../../core/subscription/typ_subscription";
import {
  CORE_FREE_MODULES,
  DEFAULT_MODULE_DEFINITIONS,
  PRIMARY_SELLABLE_MODULE_IDS,
  getModuleDisplayName,
} from "../../core/subscription/cfg_modules";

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
  seatCount?: number;
  pricingModel?: "per_seat" | "flat";
  currency: string;
  priceMonthly: number;
  estimatedPeriodNet?: number;
  estimatedPeriodGross?: number;
  daysRemainingInGrace?: number | null;
  currentPeriodEnd: string;
  trialEnd: string | null;
  activeAddons: Array<{ addonId: string; quantity: number }>;
  moduleOverrideMode?: "additive" | "exact";
  customModules?: ModuleId[];
  disabledModules?: ModuleId[];
  effectiveModules?: ModuleId[];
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
  const [availablePlans, setAvailablePlans] = useState<SubscriptionPlanRecord[]>([]);
  const [search, setSearch] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<SubscriptionStatusFilter>("all");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Administrative action drawer
  const [selectedSub, setSelectedSub] = useState<SubscriptionRow | null>(null);
  const [actionType, setActionType] = useState<
    "change_plan" | "change_seats" | "change_status" | "add_addon" | "custom_modules" | null
  >(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string>("plan_pro");
  const [selectedSeatCount, setSelectedSeatCount] = useState<number>(1);
  const [seatReason, setSeatReason] = useState<string>("");
  const [selectedStatus, setSelectedStatus] = useState<string>("active");
  const [statusReason, setStatusReason] = useState<string>("");
  const [selectedAddonId, setSelectedAddonId] = useState<string>("addon_agents_5");
  const [addonQuantity, setAddonQuantity] = useState<number>(1);
  const [overrideMode, setOverrideMode] = useState<"additive" | "exact">("exact");
  const [selectedCustomModules, setSelectedCustomModules] = useState<ModuleId[]>(["mod_contacts"]);
  const [selectedDisabledModules, setSelectedDisabledModules] = useState<ModuleId[]>([]);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isSweeping, setIsSweeping] = useState<boolean>(false);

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
        const [subsJson, plansJson] = await Promise.all([
          apiFetchJson<{
            success?: boolean;
            data?: SubscriptionRow[];
            error?: { message?: string };
          }>(url, { signal }),
          apiFetchJson<{
            success?: boolean;
            data?: SubscriptionPlanRecord[];
          }>("/api/platform/plans", { signal }).catch(() => ({ success: false, data: [] })),
        ]);

        if (signal?.aborted) return;
        if (subsJson.success && Array.isArray(subsJson.data)) {
          setSubscriptions(subsJson.data);
        } else {
          setError(subsJson.error?.message || "Eroare la încărcarea abonamentelor.");
        }
        if (plansJson.success && Array.isArray(plansJson.data)) {
          setAvailablePlans(plansJson.data);
        }
      } catch (err: unknown) {
        if (signal?.aborted || isAbortError(err)) return;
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

  const primaryDefinitions = useMemo(
    () => DEFAULT_MODULE_DEFINITIONS.filter((m) => PRIMARY_SELLABLE_MODULE_IDS.includes(m.id)),
    []
  );

  const selectedPlanIncludedPrimary = useMemo(() => {
    if (!selectedSub) return new Set<ModuleId>(["mod_contacts"]);
    const plan = availablePlans.find((p) => p.id === selectedSub.planId);
    const list = plan?.includedModules || selectedSub.effectiveModules || [];
    return new Set<ModuleId>(
      list.filter((m): m is ModuleId => PRIMARY_SELLABLE_MODULE_IDS.includes(m))
    );
  }, [selectedSub, availablePlans]);

  function openCustomModulesDrawer(sub: SubscriptionRow) {
    const initialMode: "additive" | "exact" =
      sub.moduleOverrideMode === "exact" ? "exact" : "additive";
    const effectivePrimary = (sub.effectiveModules || []).filter((m): m is ModuleId =>
      PRIMARY_SELLABLE_MODULE_IDS.includes(m)
    );
    setSelectedSub(sub);
    setOverrideMode(initialMode);
    if (initialMode === "exact") {
      setSelectedCustomModules(
        Array.from(new Set<ModuleId>([...CORE_FREE_MODULES, ...effectivePrimary]))
      );
      setSelectedDisabledModules([]);
    } else {
      setSelectedCustomModules(
        (sub.customModules || []).filter((m): m is ModuleId =>
          PRIMARY_SELLABLE_MODULE_IDS.includes(m)
        )
      );
      setSelectedDisabledModules(
        (sub.disabledModules || []).filter(
          (m): m is ModuleId =>
            PRIMARY_SELLABLE_MODULE_IDS.includes(m) && !CORE_FREE_MODULES.includes(m)
        )
      );
    }
    setActionType("custom_modules");
  }

  function handleModeSwitch(nextMode: "additive" | "exact") {
    setOverrideMode(nextMode);
    if (!selectedSub) return;
    if (nextMode === "exact") {
      const currentActive = (selectedSub.effectiveModules || []).filter((m): m is ModuleId =>
        PRIMARY_SELLABLE_MODULE_IDS.includes(m)
      );
      setSelectedCustomModules(
        Array.from(new Set<ModuleId>([...CORE_FREE_MODULES, ...currentActive]))
      );
      setSelectedDisabledModules([]);
    } else {
      setSelectedCustomModules(
        (selectedSub.customModules || []).filter((m): m is ModuleId =>
          PRIMARY_SELLABLE_MODULE_IDS.includes(m)
        )
      );
      setSelectedDisabledModules(
        (selectedSub.disabledModules || []).filter(
          (m): m is ModuleId =>
            PRIMARY_SELLABLE_MODULE_IDS.includes(m) && !CORE_FREE_MODULES.includes(m)
        )
      );
    }
  }

  function isModuleActiveInEditor(modId: ModuleId): boolean {
    if (CORE_FREE_MODULES.includes(modId)) return true;
    if (overrideMode === "exact") {
      return selectedCustomModules.includes(modId);
    }
    const inPlan = selectedPlanIncludedPrimary.has(modId);
    if (selectedDisabledModules.includes(modId)) return false;
    return inPlan || selectedCustomModules.includes(modId);
  }

  function toggleModuleInEditor(modId: ModuleId, nextChecked: boolean) {
    if (CORE_FREE_MODULES.includes(modId)) return;
    if (overrideMode === "exact") {
      setSelectedCustomModules((prev) => {
        const next = new Set<ModuleId>(prev);
        if (nextChecked) next.add(modId);
        else next.delete(modId);
        for (const core of CORE_FREE_MODULES) next.add(core);
        return Array.from(next);
      });
      return;
    }

    // Additive mode relative to base plan
    const inPlan = selectedPlanIncludedPrimary.has(modId);
    if (nextChecked) {
      setSelectedDisabledModules((prev) => prev.filter((m) => m !== modId));
      if (!inPlan) {
        setSelectedCustomModules((prev) => Array.from(new Set([...prev, modId])));
      }
    } else {
      setSelectedCustomModules((prev) => prev.filter((m) => m !== modId));
      if (inPlan) {
        setSelectedDisabledModules((prev) => Array.from(new Set([...prev, modId])));
      }
    }
  }

  async function handleRunLifecycleSweep() {
    setIsSweeping(true);
    try {
      const res = await apiFetchJson<{
        success?: boolean;
        data?: {
          evaluatedCount: number;
          movedToPastDueCount: number;
          suspendedCount: number;
        };
      }>("/api/platform/subscriptions/lifecycle-sweep", { method: "POST" });

      const data = res.data;
      if (data) {
        toast.success(
          `Verificare finalizată (${data.evaluatedCount} abonamente): ${data.movedToPastDueCount} trial-uri expirate → grație, ${data.suspendedCount} suspendate.`
        );
      } else {
        toast.success("Verificarea Trial & Grație a fost finalizată.");
      }
      void fetchSubscriptions();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Eroare la verificarea ciclului de viață.");
    } finally {
      setIsSweeping(false);
    }
  }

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
        body = {
          planId: selectedPlanId,
          billingInterval: selectedSub.billingInterval || "month",
          seatCount: selectedSeatCount,
        };
      } else if (actionType === "change_seats") {
        url = `/api/platform/subscriptions/${selectedSub.tenantId}/seats`;
        body = { seatCount: selectedSeatCount, reason: seatReason };
      } else if (actionType === "change_status") {
        url = `/api/platform/subscriptions/${selectedSub.tenantId}/status`;
        body = { status: selectedStatus, reason: statusReason };
      } else if (actionType === "add_addon") {
        url = `/api/platform/subscriptions/${selectedSub.tenantId}/addons`;
        method = "POST";
        body = { addonId: selectedAddonId, quantity: addonQuantity };
      } else if (actionType === "custom_modules") {
        url = `/api/platform/subscriptions/${selectedSub.tenantId}/modules`;
        body = {
          moduleOverrideMode: overrideMode,
          customModules: selectedCustomModules,
          disabledModules: overrideMode === "exact" ? [] : selectedDisabledModules,
        };
      }

      await apiFetchJson(url, { method, body });
      setActionType(null);
      setSelectedSub(null);
      toast.success("Modificarea abonamentului a fost aplicată.");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("brokr:subscription-updated"));
      }
      void fetchSubscriptions();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Eroare la executarea acțiunii.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const resultingPreviewModules = primaryDefinitions.filter((m) => isModuleActiveInEditor(m.id));
  const estimatedModularTotal = resultingPreviewModules.reduce(
    (sum, m) => sum + (m.isCoreFree ? 0 : m.addonPriceMonthly || 0),
    0
  );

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
              className="w-full h-[44px] sm:h-8 pl-8 pr-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <MolSubmenuTabs<SubscriptionStatusFilter>
              tabs={SUB_STATUS_TABS}
              activeId={statusFilter}
              onSelect={setStatusFilter}
              className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0"
              mobileDropdown
              mobileAriaLabel="Filtrează abonamentele după status"
            />
            <button
              type="button"
              disabled={isSweeping}
              onClick={handleRunLifecycleSweep}
              className="h-[44px] sm:h-8 px-3 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
              title="Verifică trial-urile și perioadele de grație expirate și actualizează statusurile"
            >
              <RefreshCw size={12} className={`text-brand-gold ${isSweeping ? "animate-spin" : ""}`} />
              <span>{isSweeping ? "Se verifică..." : "Verificare Trial & Grație"}</span>
            </button>
          </div>
        </div>

        {/* Subscriptions Table */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
          {isLoading ? (
            <div className="p-12 text-center text-[13px] sm:text-xs text-gray-400">Se încarcă abonamentele agențiilor...</div>
          ) : error ? (
            <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 text-[13px] sm:text-xs">{error}</div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-[13px] sm:text-xs text-gray-500">Nu au fost găsite abonamente conform filtrelor.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px] sm:text-xs">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                    <th className="py-3 px-4 font-semibold">Agenție / Tenant</th>
                    <th className="py-3 px-4 font-semibold">Plan & Module Active</th>
                    <th className="py-3 px-4 font-semibold">Status abonament</th>
                    <th className="py-3 px-4 font-semibold">Utilizare resurse</th>
                    <th className="py-3 px-4 font-semibold">Scadență / Reînnoire</th>
                    <th className="py-3 px-4 text-right font-semibold">Acțiuni Super Admin</th>
                  </tr>
                </thead>
                <VirtualizedTbody
                  items={filtered}
                  colSpan={6}
                  estimateRowHeight={72}
                  getItemKey={(sub) => sub.id}
                  className="divide-y divide-gray-100"
                  renderRow={(sub, _idx, rowRef) => {
                    const activePrimaryCount = (sub.effectiveModules || []).filter((m) =>
                      PRIMARY_SELLABLE_MODULE_IDS.includes(m)
                    ).length;
                    const isCustomBundle =
                      sub.moduleOverrideMode === "exact" ||
                      (sub.customModules && sub.customModules.length > 0) ||
                      (sub.disabledModules && sub.disabledModules.length > 0);

                    return (
                      <tr ref={rowRef} className="hover:bg-gray-50/70 transition-colors group">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-brand-navy">{sub.agencyName}</div>
                          <span className="table-id-badge mt-0.5 inline-block">{sub.tenantId}</span>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-medium text-brand-navy">{sub.planDisplayName}</span>
                            <span className="px-1.5 py-0.5 rounded text-[12px] sm:text-[10px] font-medium bg-brand-navy/5 text-brand-navy border border-brand-navy/15 tabular-nums">
                              {sub.seatCount ?? 1} {(sub.seatCount ?? 1) === 1 ? "loc" : "locuri"}
                            </span>
                            {isCustomBundle && (
                              <span className="px-1.5 py-0.5 rounded text-[12px] sm:text-[10px] font-semibold bg-brand-gold/15 text-brand-navy border border-brand-gold/30">
                                {sub.moduleOverrideMode === "exact" ? "Pachet Custom" : "Module Personalizate"}
                              </span>
                            )}
                          </div>
                          <div className="text-[13px] sm:text-[11px] font-normal tabular-nums text-gray-500 mt-0.5">
                            {(sub.estimatedPeriodNet ?? sub.priceMonthly * (sub.seatCount ?? 1)).toLocaleString("ro-RO", {
                              maximumFractionDigits: 2,
                            })}{" "}
                            {sub.currency || "EUR"} + TVA / {sub.billingInterval === "year" ? "an" : "lună"}{" "}
                            <span className="text-gray-400">
                              ({sub.priceMonthly} €/agent)
                            </span>{" "}
                            ·{" "}
                            <span className="text-[#8A6736] font-medium">{activePrimaryCount} module active</span>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 leading-snug rounded text-[13px] sm:text-[11px] font-medium ${
                              sub.status === "active"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : sub.status === "trialing"
                                ? "bg-brand-gold/15 text-brand-navy border border-brand-gold/30"
                                : sub.status === "past_due"
                                ? "bg-amber-50 text-amber-700 border border-amber-200"
                                : "bg-rose-50 text-rose-700 border border-rose-200"
                            }`}
                          >
                            {sub.status === "active" && <CheckCircle2 size={11} />}
                            {sub.status === "trialing" && <Clock size={11} className="text-brand-gold" />}
                            {sub.status === "past_due" && <AlertTriangle size={11} />}
                            {sub.status === "suspended" && <XCircle size={11} />}
                            <span className="capitalize">{sub.status}</span>
                          </span>
                          {sub.status === "past_due" && sub.daysRemainingInGrace !== null && sub.daysRemainingInGrace !== undefined && (
                            <div className="text-[12px] sm:text-[10px] text-amber-700 font-medium tabular-nums mt-1">
                              Grație: {sub.daysRemainingInGrace} zile rămase
                            </div>
                          )}
                          {sub.activeAddons.length > 0 && (
                            <div className="text-[12px] sm:text-[10px] text-[#8A6736] font-medium tabular-nums mt-1">
                              +{sub.activeAddons.length} pachete add-on
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 font-sans font-normal tabular-nums text-[13px] sm:text-[11px] text-gray-600 space-y-0.5">
                          <div>
                            Agenți:{" "}
                            <strong className="text-brand-navy">
                              {sub.usage?.agents ?? 0} / {sub.seatCount ?? 1}
                            </strong>
                          </div>
                          <div>Proprietăți: {sub.usage?.properties ?? 0}</div>
                          <div>Tokeni AI: {(sub.usage?.aiTokens ?? 0).toLocaleString()}</div>
                        </td>

                        <td className="py-3 px-4 text-gray-600 font-normal tabular-nums text-[13px] sm:text-[11px]">
                          <div>{new Date(sub.currentPeriodEnd).toLocaleDateString("ro-RO")}</div>
                          {sub.trialEnd && sub.status === "trialing" && (
                            <span className="text-[12px] sm:text-[10px] text-[#8A6736] font-medium block">
                              Trial până: {new Date(sub.trialEnd).toLocaleDateString("ro-RO")}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                            <button
                              type="button"
                              onClick={() => openCustomModulesDrawer(sub)}
                              className="h-[40px] sm:h-7 px-2.5 text-[13px] sm:text-[11px] font-semibold text-brand-navy bg-brand-navy/5 hover:bg-brand-navy/10 border border-brand-navy/20 rounded-md transition-colors cursor-pointer inline-flex items-center gap-1"
                            >
                              <Sliders size={11} className="text-brand-gold" />
                              <span>Module</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSub(sub);
                                setSelectedSeatCount(Math.max(1, sub.seatCount ?? 1, sub.usage?.agents ?? 1));
                                setSeatReason("");
                                setActionType("change_seats");
                              }}
                              className="h-[40px] sm:h-7 px-2.5 text-[13px] sm:text-[11px] font-medium text-gray-700 hover:text-brand-navy bg-white hover:bg-gray-50 border border-gray-200 rounded-md transition-colors cursor-pointer inline-flex items-center gap-1"
                            >
                              <Users size={11} className="text-brand-gold" />
                              <span>Locuri</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSub(sub);
                                setSelectedPlanId(sub.planId);
                                setSelectedSeatCount(Math.max(1, sub.seatCount ?? 1, sub.usage?.agents ?? 1));
                                setActionType("change_plan");
                              }}
                              className="h-[40px] sm:h-7 px-2.5 text-[13px] sm:text-[11px] font-medium text-gray-700 hover:text-brand-navy bg-white hover:bg-gray-50 border border-gray-200 rounded-md transition-colors cursor-pointer"
                            >
                              Plan
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSub(sub);
                                setSelectedStatus(sub.status);
                                setStatusReason("");
                                setActionType("change_status");
                              }}
                              className="h-[40px] sm:h-7 px-2.5 text-[13px] sm:text-[11px] font-medium text-gray-700 hover:text-brand-navy bg-white hover:bg-gray-50 border border-gray-200 rounded-md transition-colors cursor-pointer"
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
                              className="h-[40px] sm:h-7 px-2.5 text-[13px] sm:text-[11px] font-semibold text-brand-navy bg-brand-gold/15 hover:bg-brand-gold/25 border border-brand-gold/30 rounded-md transition-colors cursor-pointer"
                            >
                              + Add-on
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }}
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
                : actionType === "change_seats"
                ? "Modificare Număr Locuri (Agenți)"
                : actionType === "change_status"
                ? "Modificare Stare Abonament"
                : actionType === "custom_modules"
                ? "Configurare Module Agenție"
                : "Adăugare Pachet Add-on"
            }
            icon={
              actionType === "custom_modules" ? (
                <Sliders size={15} />
              ) : actionType === "change_seats" ? (
                <Users size={15} />
              ) : (
                <CreditCard size={15} />
              )
            }
            width={actionType === "custom_modules" ? "lg" : "md"}
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setActionType(null)}
                  className="h-[44px] sm:h-8 px-3 bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy border border-gray-200 rounded-md text-[13px] sm:text-xs font-medium transition-colors cursor-pointer"
                >
                  Anulează
                </button>
                <button
                  type="submit"
                  form="platform-subscription-action-form"
                  disabled={isSubmitting}
                  className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold rounded-md shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {isSubmitting ? "Se aplică..." : "Aplică Modificarea"}
                </button>
              </>
            }
          >
            <div className="space-y-4 text-[13px] sm:text-xs">
              <div className="bg-gray-50 p-3 rounded-lg border border-gray-200 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[13px] sm:text-[11px] text-gray-500 block">Agenție țintă</span>
                  <span className="font-semibold text-brand-navy">{selectedSub.agencyName}</span>
                </div>
                <span className="table-id-badge">{selectedSub.tenantId}</span>
              </div>

              <form id="platform-subscription-action-form" onSubmit={handleExecuteAction} className="space-y-4">
                {actionType === "custom_modules" && (
                  <div className="space-y-4">
                    {/* Mode Switch */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleModeSwitch("exact")}
                        className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                          overrideMode === "exact"
                            ? "bg-brand-navy text-white border-brand-navy"
                            : "bg-white text-gray-700 border-gray-200 hover:border-brand-gold/50"
                        }`}
                      >
                        <div className="font-semibold text-[13px] sm:text-xs">Combinație Custom (Exactă)</div>
                        <div
                          className={`text-[13px] sm:text-[11px] mt-0.5 ${
                            overrideMode === "exact" ? "text-gray-300" : "text-gray-500"
                          }`}
                        >
                          Agenția primește exclusiv modulele bifate (+ Contacte gratuit).
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleModeSwitch("additive")}
                        className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                          overrideMode === "additive"
                            ? "bg-brand-navy text-white border-brand-navy"
                            : "bg-white text-gray-700 border-gray-200 hover:border-brand-gold/50"
                        }`}
                      >
                        <div className="font-semibold text-[13px] sm:text-xs">Plan + Ajustări (Aditiv)</div>
                        <div
                          className={`text-[13px] sm:text-[11px] mt-0.5 ${
                            overrideMode === "additive" ? "text-gray-300" : "text-gray-500"
                          }`}
                        >
                          Pornește din planul „{selectedSub.planDisplayName}” cu extrase/excluderi.
                        </div>
                      </button>
                    </div>

                    {/* Modules Checklist */}
                    <div className="space-y-1.5">
                      {primaryDefinitions.map((modDef) => {
                        const isCore = CORE_FREE_MODULES.includes(modDef.id);
                        const isChecked = isModuleActiveInEditor(modDef.id);
                        const inBasePlan = selectedPlanIncludedPrimary.has(modDef.id);
                        return (
                          <label
                            key={modDef.id}
                            className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border transition-colors ${
                              isCore
                                ? "bg-emerald-50/50 border-emerald-200 cursor-not-allowed"
                                : isChecked
                                  ? "bg-brand-gold/10 border-brand-gold/40 cursor-pointer"
                                  : "bg-gray-50/70 border-gray-200 hover:bg-white cursor-pointer"
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                disabled={isCore}
                                onChange={(e) => toggleModuleInEditor(modDef.id, e.target.checked)}
                                className="mt-0.5 accent-brand-navy rounded cursor-pointer disabled:cursor-not-allowed"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-semibold text-brand-navy">{modDef.name}</span>
                                  {overrideMode === "additive" && inBasePlan && !isCore && (
                                    <span className="px-1.5 py-0.2 rounded text-[12px] sm:text-[10px] bg-gray-100 text-gray-600 border border-gray-200">
                                      În plan
                                    </span>
                                  )}
                                </div>
                                <p className="text-[13px] sm:text-[11px] text-gray-500 leading-snug mt-0.5">
                                  {modDef.description}
                                </p>
                              </div>
                            </div>
                            <span className="text-[13px] sm:text-[11px] font-semibold tabular-nums shrink-0 text-brand-navy">
                              {isCore ? "Gratuit" : `${modDef.addonPriceMonthly} ${modDef.currency}`}
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    {/* Live Preview Strip */}
                    <div className="p-3 rounded-lg bg-gray-50 border border-gray-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-brand-navy">
                          Rezultat activ ({resultingPreviewModules.length} module)
                        </span>
                        <span className="text-[13px] sm:text-[11px] font-semibold text-[#8A6736] tabular-nums">
                          Valoare modulară: {estimatedModularTotal} €/agent/lună + TVA
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {resultingPreviewModules.map((m) => (
                          <span
                            key={m.id}
                            className="px-2 py-0.5 rounded text-[12px] sm:text-[10px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200"
                          >
                            {getModuleDisplayName(m.id).split(" (")[0]}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {actionType === "change_seats" && (
                  <div className="space-y-4">
                    <div>
                      <label className="block font-semibold text-brand-navy mb-1.5">
                        Număr Locuri Agenți (Licențe)
                      </label>
                      <input
                        type="number"
                        required
                        min={Math.max(1, selectedSub.usage?.agents ?? 1)}
                        max={500}
                        value={selectedSeatCount}
                        onChange={(e) => setSelectedSeatCount(Number(e.target.value))}
                        className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-semibold tabular-nums focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                      />
                      <p className="text-[13px] sm:text-[11px] text-gray-500 mt-1.5 tabular-nums">
                        Agenți activi în prezent:{" "}
                        <strong className="text-brand-navy">{selectedSub.usage?.agents ?? 0}</strong>.
                        Nu se poate seta sub numărul de agenți activi. Tariful și cotele se recalculează
                        automat per agent (+ TVA 19%).
                      </p>
                    </div>
                    <div>
                      <label className="block font-semibold text-brand-navy mb-1.5">
                        Motiv Administrativ (opțional)
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: Extindere echipă agenție +3 brokeri..."
                        value={seatReason}
                        onChange={(e) => setSeatReason(e.target.value)}
                        className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                      />
                    </div>
                  </div>
                )}

                {actionType === "change_plan" && (
                  <div className="space-y-4">
                    <div>
                      <label className="block font-semibold text-brand-navy mb-1.5">Alege Noul Plan Tarifar</label>
                      <select
                        value={selectedPlanId}
                        onChange={(e) => setSelectedPlanId(e.target.value)}
                        className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                      >
                        {availablePlans.length > 0 ? (
                          availablePlans.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.displayName} ({p.priceMonthly} €/agent/lună + TVA)
                            </option>
                          ))
                        ) : (
                          <>
                            <option value="plan_start">START (5 €/agent/lună + TVA)</option>
                            <option value="plan_basic">BASIC (10 €/agent/lună + TVA)</option>
                            <option value="plan_pro">PRO (15 €/agent/lună + TVA)</option>
                            <option value="plan_expert">EXPERT (20 €/agent/lună + TVA)</option>
                          </>
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-brand-navy mb-1.5">
                        Locuri Agenți (minim {Math.max(1, selectedSub.usage?.agents ?? 1)})
                      </label>
                      <input
                        type="number"
                        min={Math.max(1, selectedSub.usage?.agents ?? 1)}
                        max={500}
                        value={selectedSeatCount}
                        onChange={(e) => setSelectedSeatCount(Number(e.target.value))}
                        className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-semibold tabular-nums focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                      />
                      <p className="text-[13px] sm:text-[11px] text-gray-400 mt-1.5">
                        Schimbarea planului aplică modulele planului ales și recalculează cotele per agent. Datele existente nu sunt șterse.
                      </p>
                    </div>
                  </div>
                )}

                {actionType === "change_status" && (
                  <div className="space-y-4">
                    <div>
                      <label className="block font-semibold text-brand-navy mb-1.5">Stare Abonament</label>
                      <select
                        value={selectedStatus}
                        onChange={(e) => setSelectedStatus(e.target.value)}
                        className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                      >
                        <option value="active">Active (Activ)</option>
                        <option value="past_due">Past Due (Plată Restantă - 7 zile grație)</option>
                        <option value="suspended">Suspended (Suspendat)</option>
                        <option value="cancelled">Cancelled (Anulat)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-brand-navy mb-1.5">Motiv Administrativ (Audit)</label>
                      <input
                        type="text"
                        required
                        placeholder="Ex: Cerere scrisă agenție / reactivare manuală..."
                        value={statusReason}
                        onChange={(e) => setStatusReason(e.target.value)}
                        className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                      />
                    </div>
                  </div>
                )}

                {actionType === "add_addon" && (
                  <div className="space-y-4">
                    <div>
                      <label className="block font-semibold text-brand-navy mb-1.5">Pachet Add-on</label>
                      <select
                        value={selectedAddonId}
                        onChange={(e) => setSelectedAddonId(e.target.value)}
                        className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                      >
                        <option value="addon_agents_5">+5 Brokeri / Agenți (149 RON/lună)</option>
                        <option value="addon_properties_250">+250 Proprietăți Active (199 RON/lună)</option>
                        <option value="addon_ai_tokens_500k">+500.000 Tokeni AI (99 RON/lună)</option>
                        <option value="addon_storage_50gb">+50 GB Stocare Cloud (79 RON/lună)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-brand-navy mb-1.5">Cantitate Pachete</label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={addonQuantity}
                        onChange={(e) => setAddonQuantity(Number(e.target.value))}
                        className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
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
