import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Plus,
  Edit2,
  Users,
  Home,
  FileText,
  Cpu,
  HardDrive,
  Layers,
  Shield,
  Globe,
  Image,
  FileCheck2,
  Clock,
  Boxes,
  Package,
} from "lucide-react";
import toast from "react-hot-toast";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { OrgDrawerBase } from "../../ui/organisms/common/org_drawer-base";
import { MolSubmenuTabs, type SubmenuTabItem } from "../../ui/molecules/common/mol_submenu-tabs";
import { PgPlatformModules } from "./pg_platform-modules";
import { RESPONSIVE_CARD_GRID_COLS } from "../../utils/responsiveCardGrid";
import {
  SubscriptionPlanRecord,
  ModuleId,
  resolveWorkloadLimits,
} from "../../core/subscription/typ_subscription";
import {
  CORE_FREE_MODULES,
  DEFAULT_MODULE_DEFINITIONS,
  PRIMARY_SELLABLE_MODULE_IDS,
  getModuleDisplayName,
} from "../../core/subscription/cfg_modules";
import { useAuth } from "../../core/auth/ctx_auth";
import { apiFetchJson, isAbortError } from "../../lib/apiAuth";

type PlanFilter = "all" | "active" | "inactive";
type PlanSection = "plans" | "modules";

const PLAN_TABS: ReadonlyArray<SubmenuTabItem<PlanFilter>> = [
  { id: "all", label: "Toate" },
  { id: "active", label: "Active" },
  { id: "inactive", label: "Inactive" },
];

export const PgPlatformPlans: React.FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeSection: PlanSection = searchParams.get("section") === "modules" ? "modules" : "plans";

  const handleSelectSection = (section: PlanSection) => {
    const next = new URLSearchParams(searchParams);
    if (section === "modules") next.set("section", "modules");
    else next.delete("section");
    setSearchParams(next, { replace: true });
  };

  const [plans, setPlans] = useState<SubscriptionPlanRecord[]>([]);
  const [filter, setFilter] = useState<PlanFilter>("all");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Edit / Create Drawer State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingPlan, setEditingPlan] = useState<Partial<SubscriptionPlanRecord> | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const fetchPlans = useCallback(
    async (signal?: AbortSignal) => {
      if (!user) return;
      setIsLoading(true);
      setError(null);
      try {
        const url = filter === "all" ? "/api/platform/plans" : `/api/platform/plans?status=${filter}`;
        const json = await apiFetchJson<{
          success?: boolean;
          data?: SubscriptionPlanRecord[];
          error?: { message?: string };
        }>(url, { signal });

        if (signal?.aborted) return;
        if (json.success && Array.isArray(json.data)) {
          setPlans(json.data);
        } else {
          setError(json.error?.message || "Eroare la încărcarea planurilor tarifare.");
        }
      } catch (err: unknown) {
        if (signal?.aborted || isAbortError(err)) return;
        setError(err instanceof Error ? err.message : "Eroare la conectarea cu serverul.");
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [filter, user]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchPlans(controller.signal);
    return () => controller.abort();
  }, [fetchPlans]);

  async function handleToggleStatus(planId: string, currentStatus: string) {
    const nextStatus = currentStatus === "active" ? "inactive" : "active";
    try {
      await apiFetchJson(`/api/platform/plans/${planId}/status`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      toast.success(nextStatus === "active" ? "Planul a fost activat." : "Planul a fost dezactivat.");
      void fetchPlans();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Eroare la comutarea stării planului.");
    }
  }

  async function handleSavePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPlan?.id || !editingPlan?.displayName) return;

    setIsSaving(true);
    try {
      const isNew = !plans.some((p) => p.id === editingPlan.id);
      const url = isNew ? "/api/platform/plans" : `/api/platform/plans/${editingPlan.id}`;
      const method = isNew ? "POST" : "PUT";

      await apiFetchJson(url, { method, body: editingPlan });
      setIsModalOpen(false);
      setEditingPlan(null);
      toast.success(isNew ? "Planul tarifar a fost creat." : "Planul tarifar a fost actualizat.");
      void fetchPlans();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Eroare la salvarea planului.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <CmpPlatformLayout title="Planuri & Module">
      <div className="space-y-4">
        {/* Unified Section Switch: Planuri Tarifare vs Catalog Module & Add-on */}
        <div className="inline-flex items-center gap-1 p-1 bg-white border border-gray-200 rounded-lg shadow-2xs">
          <button
            type="button"
            onClick={() => handleSelectSection("plans")}
            className={`h-[40px] sm:h-7 px-3 rounded-md text-[13px] sm:text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeSection === "plans"
                ? "bg-brand-navy text-white shadow-2xs"
                : "text-gray-600 hover:text-brand-navy hover:bg-gray-50"
            }`}
          >
            <Package size={13} className={activeSection === "plans" ? "text-brand-gold" : "text-gray-400"} />
            <span>Planuri Tarifare</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectSection("modules")}
            className={`h-[40px] sm:h-7 px-3 rounded-md text-[13px] sm:text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeSection === "modules"
                ? "bg-brand-navy text-white shadow-2xs"
                : "text-gray-600 hover:text-brand-navy hover:bg-gray-50"
            }`}
          >
            <Boxes size={13} className={activeSection === "modules" ? "text-brand-gold" : "text-gray-400"} />
            <span>Catalog Module & Add-on</span>
          </button>
        </div>

        {activeSection === "modules" ? (
          <PgPlatformModules embedded />
        ) : (
        <>
        {/* Header & Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 border border-gray-200 rounded-xl shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy">Catalog Planuri Tarifare</h2>
              <span className="px-2 py-0.5 leading-snug rounded text-[12px] sm:text-[10px] font-medium bg-brand-gold/15 text-brand-navy border border-brand-gold/30">
                Date de testare provizorii
              </span>
            </div>
            <p className="text-[13px] sm:text-xs text-gray-500 mt-0.5">
              Configurarea pachetelor, a limitelor de brokeri, proprietăți, tokeni AI și a modulelor incluse.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <MolSubmenuTabs<PlanFilter>
              tabs={PLAN_TABS}
              activeId={filter}
              onSelect={setFilter}
              className="flex items-center gap-1"
              mobileDropdown
              mobileAriaLabel="Filtrează planurile după status"
            />

            <button
              type="button"
              onClick={() => {
                setEditingPlan({
                  id: `plan_custom_${Date.now()}`,
                  name: "Plan Nou Personalizat",
                  displayName: "Plan Nou Personalizat",
                  description: "Descriere pachet comercial",
                  priceMonthly: 299,
                  priceAnnual: 2990,
                  currency: "RON",
                  billingInterval: "month",
                  status: "active",
                  trialAvailable: true,
                  trialDays: 14,
                  includedModules: [
                    "mod_contacts",
                    "mod_rentals",
                    "mod_calendar",
                    "mod_public_share",
                  ],
                  quotas: {
                    maxAgents: 5,
                    maxProperties: 250,
                    maxLeads: 500,
                    monthlyAiTokens: 500000,
                    monthlyAiRequests: 500,
                    storageMb: 10240,
                    maxConcurrentJobs: 3,
                    maxConcurrentScrapes: 1,
                    monthlyScrapes: 500,
                    monthlyImageJobs: 1500,
                    monthlyPdfJobs: 400,
                    jobTimeoutSec: 60,
                  },
                  features: ["5 Brokeri", "250 Proprietăți", "500k Tokeni AI"],
                  displayOrder: plans.length + 1,
                });
                setIsModalOpen(true);
              }}
              title="Adaugă Plan"
              aria-label="Adaugă Plan"
              className="h-[44px] sm:h-8 w-[44px] sm:w-auto px-0 sm:px-3.5 inline-flex items-center justify-center sm:gap-2 bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold rounded-md shadow-xs transition-colors cursor-pointer shrink-0"
            >
              <Plus size={14} className="text-brand-gold" />
              <span className="hidden sm:inline">Adaugă Plan</span>
            </button>
          </div>
        </div>

        {/* Plans Grid */}
        {isLoading ? (
          <div className="p-12 text-center text-[13px] sm:text-xs text-gray-400">Se încarcă catalogul de planuri...</div>
        ) : error ? (
          <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 text-[13px] sm:text-xs rounded-xl">{error}</div>
        ) : plans.length === 0 ? (
          <div className="p-8 text-center bg-white border border-gray-200 rounded-xl shadow-xs text-[13px] sm:text-xs text-gray-500">
            Nu s-au găsit planuri tarifare conform filtrului selectat.
          </div>
        ) : (
          <div className={`${RESPONSIVE_CARD_GRID_COLS} gap-4`}>
            {plans.map((plan) => (
              <div
                key={plan.id}
                className={`bg-white border border-gray-200 hover:border-brand-gold/50 hover:shadow-md rounded-xl overflow-hidden flex flex-col shadow-xs transition-all group ${
                  plan.status === "active" ? "" : "opacity-70"
                }`}
              >
                {/* LeadCard Header Bar */}
                <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
                  <span className="table-id-badge truncate max-w-[160px]">{plan.id}</span>
                  <span
                    className={`font-title text-[13px] sm:text-[11px] px-2 py-0.5 leading-snug rounded border ${
                      plan.status === "active"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-gray-100 text-gray-600 border-gray-200"
                    }`}
                  >
                    {plan.status === "active" ? "Activ" : "Inactiv"}
                  </span>
                </div>

                {/* Body */}
                <div className="p-4 flex-1 flex flex-col">
                  <h3 className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy">{plan.displayName}</h3>
                  <p className="text-[13px] sm:text-xs text-gray-500 min-h-[32px] line-clamp-2 mt-1 mb-3 leading-relaxed">
                    {plan.description}
                  </p>

                  {/* Price */}
                  <div className="pb-3 mb-3 border-b border-gray-100">
                    <div className="flex items-baseline gap-1">
                      <span className="text-[25px] sm:text-2xl font-semibold tabular-nums text-brand-navy">{plan.priceMonthly}</span>
                      <span className="text-[13px] sm:text-xs font-normal text-gray-600">{plan.currency} / lună</span>
                    </div>
                    <span className="text-[13px] sm:text-[11px] font-normal tabular-nums text-gray-400 block mt-0.5">
                      {plan.priceAnnual} {plan.currency} / an (facturare anuală)
                    </span>
                  </div>

                  {/* Resource Quotas Breakdown */}
                  <div className="space-y-2 text-[13px] sm:text-xs flex-1">
                    <div className="flex items-center justify-between text-gray-600">
                      <span className="flex items-center gap-2 font-medium text-gray-600">
                        <Users size={13} className="text-brand-gold" />
                        Brokeri / Agenți
                      </span>
                      <span className="font-semibold tabular-nums text-brand-navy">
                        {plan.quotas.maxAgents === -1 ? "Nelimitați" : plan.quotas.maxAgents}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-gray-600">
                      <span className="flex items-center gap-2 font-medium text-gray-600">
                        <Home size={13} className="text-brand-gold" />
                        Proprietăți portofoliu
                      </span>
                      <span className="font-semibold tabular-nums text-brand-navy">
                        {plan.quotas.maxProperties === -1 ? "Nelimitate" : plan.quotas.maxProperties}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-gray-600">
                      <span className="flex items-center gap-2 font-medium text-gray-600">
                        <FileText size={13} className="text-brand-gold" />
                        Lead-uri & Cereri
                      </span>
                      <span className="font-semibold tabular-nums text-brand-navy">
                        {plan.quotas.maxLeads === -1 ? "Nelimitate" : plan.quotas.maxLeads}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-gray-600">
                      <span className="flex items-center gap-2 font-medium text-gray-600">
                        <Cpu size={13} className="text-brand-gold" />
                        Alocare tokeni AI
                      </span>
                      <span className="font-semibold tabular-nums text-brand-navy">
                        {plan.quotas.monthlyAiTokens.toLocaleString()} / lună
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-gray-600">
                      <span className="flex items-center gap-2 font-medium text-gray-600">
                        <HardDrive size={13} className="text-brand-gold" />
                        Stocare documente
                      </span>
                      <span className="font-semibold tabular-nums text-brand-navy">
                        {plan.quotas.storageMb >= 1024
                          ? `${(plan.quotas.storageMb / 1024).toFixed(0)} GB`
                          : `${plan.quotas.storageMb} MB`}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-gray-100 space-y-1.5">
                      <div className="flex items-center justify-between text-gray-600">
                        <span className="flex items-center gap-2 font-medium text-gray-600">
                          <Layers size={13} className="text-brand-gold" />
                          Module incluse
                        </span>
                        <span className="font-semibold text-[#8A6736] font-sans tabular-nums text-[13px] sm:text-[11px]">
                          {
                            plan.includedModules.filter((m) =>
                              PRIMARY_SELLABLE_MODULE_IDS.includes(m)
                            ).length
                          }{" "}
                          module
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {PRIMARY_SELLABLE_MODULE_IDS.filter((m) =>
                          plan.includedModules.includes(m)
                        ).map((modId) => (
                          <span
                            key={modId}
                            className="px-1.5 py-0.5 rounded text-[12px] sm:text-[10px] font-medium bg-gray-100 text-brand-navy border border-gray-200"
                          >
                            {getModuleDisplayName(modId).split(" (")[0]}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Per-Agency Worker Isolation & Heavy Job Limits */}
                    {(() => {
                      const wl = resolveWorkloadLimits(plan.quotas, plan.id);
                      return (
                        <div className="mt-3 pt-2.5 border-t border-gray-100 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-[12px] sm:text-[10px] font-semibold uppercase tracking-wide text-[#8A6736]">
                            <Shield size={11} className="text-brand-gold" />
                            <span>Izolare Workeri per Agenție</span>
                          </div>
                          <div className="flex items-center justify-between text-gray-600">
                            <span className="flex items-center gap-1.5 text-[13px] sm:text-[11px]">
                              <Clock size={12} className="text-brand-gold" />
                              Concurență / Timeout
                            </span>
                            <span className="font-semibold tabular-nums text-[13px] sm:text-[11px] text-brand-navy">
                              {wl.maxConcurrentJobs} job · {wl.maxConcurrentScrapes} scrape · {wl.jobTimeoutSec}s
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-gray-600">
                            <span className="flex items-center gap-1.5 text-[13px] sm:text-[11px]">
                              <Globe size={12} className="text-brand-gold" />
                              Scraping / lună
                            </span>
                            <span className="font-semibold tabular-nums text-[13px] sm:text-[11px] text-brand-navy">
                              {wl.monthlyScrapes === -1 ? "Nelimitat" : wl.monthlyScrapes.toLocaleString()}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-gray-600">
                            <span className="flex items-center gap-1.5 text-[13px] sm:text-[11px]">
                              <Image size={12} className="text-brand-gold" />
                              Procesare imagini / lună
                            </span>
                            <span className="font-semibold tabular-nums text-[13px] sm:text-[11px] text-brand-navy">
                              {wl.monthlyImageJobs === -1 ? "Nelimitat" : wl.monthlyImageJobs.toLocaleString()}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-gray-600">
                            <span className="flex items-center gap-1.5 text-[13px] sm:text-[11px]">
                              <FileCheck2 size={12} className="text-brand-gold" />
                              Generare PDF / lună
                            </span>
                            <span className="font-semibold tabular-nums text-[13px] sm:text-[11px] text-brand-navy">
                              {wl.monthlyPdfJobs === -1 ? "Nelimitat" : wl.monthlyPdfJobs.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* LeadCard Footer Bar */}
                <div className="px-4 py-2.5 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between text-[13px] sm:text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      const wl = resolveWorkloadLimits(plan.quotas, plan.id);
                      setEditingPlan({
                        ...plan,
                        quotas: {
                          ...plan.quotas,
                          ...wl,
                        },
                      });
                      setIsModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 font-semibold text-brand-navy hover:text-brand-gold transition-colors cursor-pointer"
                  >
                    <Edit2 size={12} className="text-brand-gold" />
                    <span>Editează</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleStatus(plan.id, plan.status)}
                    className={`font-semibold cursor-pointer transition-colors ${
                      plan.status === "active"
                        ? "text-rose-600 hover:text-rose-800"
                        : "text-emerald-600 hover:text-emerald-800"
                    }`}
                  >
                    {plan.status === "active" ? "Dezactivează" : "Activează"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Edit / Create Drawer */}
        {isModalOpen && editingPlan && (
          <OrgDrawerBase
            isOpen={true}
            onClose={() => setIsModalOpen(false)}
            title={plans.some((p) => p.id === editingPlan.id) ? "Editare Plan Tarifar" : "Creare Plan Nou"}
            icon={<Layers size={15} />}
            width="lg"
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="h-[44px] sm:h-8 px-3 bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy border border-gray-200 rounded-md text-[13px] sm:text-xs font-medium transition-colors cursor-pointer"
                >
                  Anulează
                </button>
                <button
                  type="submit"
                  form="platform-plan-editor-form"
                  disabled={isSaving}
                  className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold rounded-md shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {isSaving ? "Se salvează..." : "Salvează Plan"}
                </button>
              </>
            }
          >
            <form id="platform-plan-editor-form" onSubmit={handleSavePlan} className="space-y-4 text-[13px] sm:text-xs font-sans">
              <div>
                <label className="block font-semibold text-brand-navy mb-1.5">Identificator Plan (ID)</label>
                <input
                  type="text"
                  disabled={plans.some((p) => p.id === editingPlan.id)}
                  value={editingPlan.id || ""}
                  onChange={(e) => setEditingPlan({ ...editingPlan, id: e.target.value })}
                  className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md font-sans font-normal text-[13px] sm:text-xs focus:outline-none focus:bg-white focus:border-brand-gold disabled:opacity-60 transition-colors"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-brand-navy mb-1.5">Denumire Publică</label>
                <input
                  type="text"
                  value={editingPlan.displayName || ""}
                  onChange={(e) => setEditingPlan({ ...editingPlan, displayName: e.target.value })}
                  className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-brand-navy mb-1.5">Descriere Pachet</label>
                <textarea
                  rows={2}
                  value={editingPlan.description || ""}
                  onChange={(e) => setEditingPlan({ ...editingPlan, description: e.target.value })}
                  className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                />
              </div>

              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="block font-semibold text-brand-navy mb-1.5">Preț Lunar (RON)</label>
                  <input
                    type="number"
                    min={0}
                    value={editingPlan.priceMonthly ?? 0}
                    onChange={(e) => setEditingPlan({ ...editingPlan, priceMonthly: Number(e.target.value) })}
                    className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-brand-navy mb-1.5">Preț Anual (RON)</label>
                  <input
                    type="number"
                    min={0}
                    value={editingPlan.priceAnnual ?? 0}
                    onChange={(e) => setEditingPlan({ ...editingPlan, priceAnnual: Number(e.target.value) })}
                    className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="block font-semibold text-brand-navy mb-1.5">Max Brokeri (-1)</label>
                  <input
                    type="number"
                    value={editingPlan.quotas?.maxAgents ?? 5}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        quotas: { ...editingPlan.quotas!, maxAgents: Number(e.target.value) },
                      })
                    }
                    className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-brand-navy mb-1.5">Max Proprietăți (-1)</label>
                  <input
                    type="number"
                    value={editingPlan.quotas?.maxProperties ?? 200}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        quotas: { ...editingPlan.quotas!, maxProperties: Number(e.target.value) },
                      })
                    }
                    className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-brand-navy mb-1.5">Tokeni AI Lunar</label>
                  <input
                    type="number"
                    value={editingPlan.quotas?.monthlyAiTokens ?? 500000}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        quotas: { ...editingPlan.quotas!, monthlyAiTokens: Number(e.target.value) },
                      })
                    }
                    className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                  />
                </div>
              </div>

              {/* Module Incluse în Plan */}
              <div className="pt-3 border-t border-gray-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Layers size={13} className="text-brand-gold" />
                    <h4 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                      Module Incluse în Plan
                    </h4>
                  </div>
                  <span className="text-[13px] sm:text-[11px] text-gray-500 tabular-nums">
                    {
                      (editingPlan.includedModules || []).filter((m) =>
                        PRIMARY_SELLABLE_MODULE_IDS.includes(m)
                      ).length
                    }{" "}
                    / {PRIMARY_SELLABLE_MODULE_IDS.length} selectate
                  </span>
                </div>
                <p className="text-[13px] sm:text-[11px] text-gray-500 -mt-1">
                  Selectează exact verticalele și modulele incluse implicit în acest plan tarifar. Contactele rămân gratuite în toate planurile.
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {DEFAULT_MODULE_DEFINITIONS.filter((m) =>
                    PRIMARY_SELLABLE_MODULE_IDS.includes(m.id)
                  ).map((modDef) => {
                    const isCore = CORE_FREE_MODULES.includes(modDef.id);
                    const currentMods = new Set<ModuleId>(editingPlan.includedModules || []);
                    const isChecked = isCore || currentMods.has(modDef.id);
                    return (
                      <label
                        key={modDef.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border transition-colors ${
                          isCore
                            ? "bg-emerald-50/40 border-emerald-200/80 cursor-not-allowed"
                            : isChecked
                              ? "bg-brand-gold/10 border-brand-gold/40 cursor-pointer"
                              : "bg-gray-50/70 border-gray-200 hover:bg-white cursor-pointer"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={isCore}
                            onChange={(e) => {
                              const next = new Set<ModuleId>(editingPlan.includedModules || []);
                              if (e.target.checked) {
                                next.add(modDef.id);
                              } else {
                                next.delete(modDef.id);
                              }
                              for (const c of CORE_FREE_MODULES) next.add(c);
                              setEditingPlan({
                                ...editingPlan,
                                includedModules: Array.from(next),
                              });
                            }}
                            className="accent-brand-navy rounded cursor-pointer disabled:cursor-not-allowed"
                          />
                          <div className="min-w-0">
                            <span className="font-medium text-brand-navy block truncate">
                              {modDef.name}
                            </span>
                          </div>
                        </div>
                        <span className="text-[12px] sm:text-[10px] font-medium shrink-0 text-gray-500 tabular-nums">
                          {isCore ? "Core gratuit" : `${modDef.addonPriceMonthly} ${modDef.currency}/lună`}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Per-Agency Worker Isolation & Heavy Jobs Limits */}
              <div className="pt-3 border-t border-gray-200 space-y-3">
                <div className="flex items-center gap-1.5">
                  <Shield size={13} className="text-brand-gold" />
                  <h4 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                    Izolare & Limite Workeri per Agenție
                  </h4>
                </div>
                <p className="text-[13px] sm:text-[11px] text-gray-500 -mt-1">
                  Limitează concurența și consumul lunar de job-uri grele (Puppeteer, Sharp/Jimp, PDF) astfel încât o agenție să nu poată afecta alte agenții. Folosește -1 pentru cotă lunară nelimitată.
                </p>

                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label className="block font-semibold text-brand-navy mb-1.5">Job-uri simultane</label>
                    <input
                      type="number"
                      min={1}
                      max={32}
                      value={editingPlan.quotas?.maxConcurrentJobs ?? 2}
                      onChange={(e) =>
                        setEditingPlan({
                          ...editingPlan,
                          quotas: { ...editingPlan.quotas!, maxConcurrentJobs: Math.max(1, Number(e.target.value)) },
                        })
                      }
                      className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-brand-navy mb-1.5">Scraping simultan</label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={editingPlan.quotas?.maxConcurrentScrapes ?? 1}
                      onChange={(e) =>
                        setEditingPlan({
                          ...editingPlan,
                          quotas: { ...editingPlan.quotas!, maxConcurrentScrapes: Math.max(1, Number(e.target.value)) },
                        })
                      }
                      className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-brand-navy mb-1.5">Timeout / job (sec)</label>
                    <input
                      type="number"
                      min={10}
                      max={300}
                      value={editingPlan.quotas?.jobTimeoutSec ?? 45}
                      onChange={(e) =>
                        setEditingPlan({
                          ...editingPlan,
                          quotas: { ...editingPlan.quotas!, jobTimeoutSec: Math.max(10, Number(e.target.value)) },
                        })
                      }
                      className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label className="block font-semibold text-brand-navy mb-1.5">Scraping / lună (-1)</label>
                    <input
                      type="number"
                      min={-1}
                      value={editingPlan.quotas?.monthlyScrapes ?? 200}
                      onChange={(e) =>
                        setEditingPlan({
                          ...editingPlan,
                          quotas: { ...editingPlan.quotas!, monthlyScrapes: Number(e.target.value) },
                        })
                      }
                      className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-brand-navy mb-1.5">Imagini / lună (-1)</label>
                    <input
                      type="number"
                      min={-1}
                      value={editingPlan.quotas?.monthlyImageJobs ?? 600}
                      onChange={(e) =>
                        setEditingPlan({
                          ...editingPlan,
                          quotas: { ...editingPlan.quotas!, monthlyImageJobs: Number(e.target.value) },
                        })
                      }
                      className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-brand-navy mb-1.5">PDF / lună (-1)</label>
                    <input
                      type="number"
                      min={-1}
                      value={editingPlan.quotas?.monthlyPdfJobs ?? 150}
                      onChange={(e) =>
                        setEditingPlan({
                          ...editingPlan,
                          quotas: { ...editingPlan.quotas!, monthlyPdfJobs: Number(e.target.value) },
                        })
                      }
                      className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal tabular-nums focus:outline-none focus:bg-white focus:border-brand-gold transition-colors"
                    />
                  </div>
                </div>
              </div>
            </form>
          </OrgDrawerBase>
        )}
        </>
        )}
      </div>
    </CmpPlatformLayout>
  );
};
