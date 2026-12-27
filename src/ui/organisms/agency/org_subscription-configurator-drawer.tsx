import React, { useEffect, useMemo, useState } from "react";
import { Check, Lock, Sparkles, Layers, CreditCard, Users, Minus, Plus } from "lucide-react";
import { OrgDrawerBase } from "../common/org_drawer-base";
import {
  BillingInterval,
  DEFAULT_VAT_RATE,
  ModuleDefinition,
  ModuleId,
  SubscriptionPlanRecord,
  TenantEffectiveEntitlements,
} from "../../../core/subscription/typ_subscription";
import {
  CORE_FREE_MODULES,
  PRIMARY_SELLABLE_MODULE_IDS,
  hasModuleAccess,
} from "../../../core/subscription/cfg_modules";

export interface SubscriptionCatalogPayload {
  plans: SubscriptionPlanRecord[];
  modules: ModuleDefinition[];
  providerStatus: {
    activeProvider: "mock" | "stripe" | "netopia";
    stripeConfigured: boolean;
    isDevelopmentMode: boolean;
  };
}

export interface CheckoutSubmissionPayload {
  selectionMode: "plan" | "custom";
  planId: string;
  customModules: ModuleId[];
  billingInterval: BillingInterval;
  seatCount: number;
}

interface OrgSubscriptionConfiguratorDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  entitlements: TenantEffectiveEntitlements | null;
  catalog: SubscriptionCatalogPayload | null;
  isSubmitting: boolean;
  onSubmitCheckout: (payload: CheckoutSubmissionPayload) => Promise<void>;
}

function formatEur(value: number): string {
  return value.toLocaleString("ro-RO", {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

export const OrgSubscriptionConfiguratorDrawer: React.FC<OrgSubscriptionConfiguratorDrawerProps> = ({
  isOpen,
  onClose,
  entitlements,
  catalog,
  isSubmitting,
  onSubmitCheckout,
}) => {
  const [selectionMode, setSelectionMode] = useState<"plan" | "custom">("plan");
  const [billingInterval, setBillingInterval] = useState<BillingInterval>("month");
  const [selectedPlanId, setSelectedPlanId] = useState<string>("plan_pro");
  const [selectedModules, setSelectedModules] = useState<ModuleId[]>([
    "mod_contacts",
    "mod_rentals",
    "mod_sales",
  ]);
  const [seatCount, setSeatCount] = useState<number>(1);

  const activeAgentFloor = Math.max(1, entitlements?.currentUsage?.agents || 1);

  useEffect(() => {
    if (!isOpen) return;
    if (entitlements) {
      setSelectionMode(entitlements.moduleOverrideMode === "exact" ? "custom" : "plan");
      setBillingInterval(entitlements.billingInterval || "month");
      setSelectedPlanId(entitlements.planId || catalog?.plans?.[0]?.id || "plan_pro");
      setSeatCount(Math.max(activeAgentFloor, entitlements.seatCount || 1));

      const currentPrimary = PRIMARY_SELLABLE_MODULE_IDS.filter((id) =>
        hasModuleAccess(entitlements.effectiveModules, id)
      );
      setSelectedModules(
        currentPrimary.length > 1
          ? currentPrimary
          : ["mod_contacts", "mod_rentals", "mod_sales"]
      );
    } else if (catalog?.plans?.length) {
      setSelectedPlanId(catalog.plans.find((p) => p.id === "plan_pro")?.id || catalog.plans[0].id);
      setSeatCount(1);
    }
  }, [isOpen, entitlements, catalog, activeAgentFloor]);

  const activePlans = catalog?.plans || [];
  const sellableModules = catalog?.modules || [];
  const paidSelectedModules = useMemo(
    () => selectedModules.filter((id) => !CORE_FREE_MODULES.includes(id)),
    [selectedModules]
  );

  const selectedPlan = useMemo(
    () => activePlans.find((p) => p.id === selectedPlanId) || activePlans[0] || null,
    [activePlans, selectedPlanId]
  );

  const customUnitPeriodPrice = useMemo(() => {
    const multiplier = billingInterval === "year" ? 10 : 1;
    return sellableModules.reduce((sum, mod) => {
      if (mod.isCoreFree || !selectedModules.includes(mod.id)) return sum;
      return sum + Math.round(mod.addonPriceMonthly * multiplier * 100) / 100;
    }, 0);
  }, [sellableModules, selectedModules, billingInterval]);

  const unitPeriodNet =
    selectionMode === "custom"
      ? customUnitPeriodPrice
      : selectedPlan
        ? billingInterval === "year"
          ? selectedPlan.priceAnnual
          : selectedPlan.priceMonthly
        : 0;

  const vatRate = selectedPlan?.vatRate ?? entitlements?.vatRate ?? DEFAULT_VAT_RATE;
  const subtotalNet = Math.round(unitPeriodNet * seatCount * 100) / 100;
  const vatAmount = Math.round(subtotalNet * vatRate * 100) / 100;
  const totalGross = Math.round((subtotalNet + vatAmount) * 100) / 100;

  const canSubmit =
    !isSubmitting &&
    seatCount >= activeAgentFloor &&
    seatCount <= 500 &&
    (selectionMode === "plan" ? Boolean(selectedPlan) : paidSelectedModules.length > 0);

  function toggleModule(modId: ModuleId, isFree: boolean) {
    if (isFree) return;
    setSelectedModules((prev) =>
      prev.includes(modId) ? prev.filter((id) => id !== modId) : [...prev, modId]
    );
  }

  function handleSeatDelta(delta: number) {
    setSeatCount((prev) => Math.max(activeAgentFloor, Math.min(500, prev + delta)));
  }

  async function handleConfirm() {
    if (!canSubmit) return;
    await onSubmitCheckout({
      selectionMode,
      planId: selectedPlan?.id || entitlements?.planId || "plan_start",
      customModules: Array.from(new Set<ModuleId>([...CORE_FREE_MODULES, ...paidSelectedModules])),
      billingInterval,
      seatCount,
    });
  }

  return (
    <OrgDrawerBase
      isOpen={isOpen}
      onClose={() => !isSubmitting && onClose()}
      title="Configurare Abonament, Locuri & Module"
      subtitle={
        catalog?.providerStatus?.stripeConfigured
          ? "Checkout securizat Stripe (preț per agent + TVA 19%)"
          : "Mod simulator dev — modificările se aplică imediat după confirmare"
      }
      icon={<Sparkles size={14} />}
      width="lg"
      footer={
        <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-left min-w-0">
            <div className="text-[13px] sm:text-[11px] text-gray-500 tabular-nums">
              Net ({seatCount} {seatCount === 1 ? "agent" : "agenți"}):{" "}
              <strong className="text-brand-navy">{formatEur(subtotalNet)} €</strong> + TVA{" "}
              {Math.round(vatRate * 100)}% ({formatEur(vatAmount)} €)
            </div>
            <div className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy tabular-nums">
              {formatEur(totalGross)} €{" "}
              <span className="text-[13px] sm:text-[11px] font-normal text-gray-500">
                / {billingInterval === "year" ? "an (TVA inclus, -2 luni)" : "lună (TVA inclus)"}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="h-[44px] sm:h-8 px-3 bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 hover:text-brand-navy text-[13px] sm:text-xs font-medium rounded-md transition-colors cursor-pointer"
            >
              Anulează
            </button>
            <button
              type="button"
              disabled={!canSubmit}
              onClick={handleConfirm}
              className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold rounded-md shadow-xs transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-2"
            >
              <CreditCard size={13} className="text-brand-gold" />
              <span>{isSubmitting ? "Se inițiază..." : "Continuă către Checkout"}</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Top Controls: Mode Switcher + Billing Interval */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
          <div className="inline-flex p-1 bg-gray-100 rounded-lg border border-gray-200 text-[13px] sm:text-xs">
            <button
              type="button"
              onClick={() => setSelectionMode("plan")}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                selectionMode === "plan"
                  ? "bg-brand-navy text-white shadow-xs"
                  : "text-gray-600 hover:text-brand-navy"
              }`}
            >
              <Sparkles size={12} className={selectionMode === "plan" ? "text-brand-gold" : ""} />
              <span>Pachete Predefinite</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectionMode("custom")}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                selectionMode === "custom"
                  ? "bg-brand-navy text-white shadow-xs"
                  : "text-gray-600 hover:text-brand-navy"
              }`}
            >
              <Layers size={12} className={selectionMode === "custom" ? "text-brand-gold" : ""} />
              <span>Pachet Custom</span>
            </button>
          </div>

          <div className="inline-flex p-1 bg-gray-100 rounded-lg border border-gray-200 text-[13px] sm:text-xs">
            <button
              type="button"
              onClick={() => setBillingInterval("month")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                billingInterval === "month"
                  ? "bg-white text-brand-navy shadow-xs font-semibold"
                  : "text-gray-600 hover:text-brand-navy"
              }`}
            >
              Lunar
            </button>
            <button
              type="button"
              onClick={() => setBillingInterval("year")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer flex items-center gap-1 ${
                billingInterval === "year"
                  ? "bg-white text-brand-navy shadow-xs font-semibold"
                  : "text-gray-600 hover:text-brand-navy"
              }`}
            >
              <span>Anual</span>
              <span className="text-[12px] sm:text-[10px] font-semibold text-emerald-700">-2 luni</span>
            </button>
          </div>
        </div>

        {/* Per-Seat Selector Strip */}
        <div className="p-3.5 rounded-xl bg-gray-50/80 border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-navy text-brand-gold flex items-center justify-center shrink-0 mt-0.5">
              <Users size={15} />
            </div>
            <div>
              <div className="text-[13px] sm:text-xs font-semibold text-brand-navy">
                Număr locuri agenți (licențe)
              </div>
              <p className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
                Facturare per agent. Aveți{" "}
                <strong className="text-brand-navy">{activeAgentFloor}</strong>{" "}
                {activeAgentFloor === 1 ? "agent activ" : "agenți activi"} (minim permis:{" "}
                {activeAgentFloor}).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={seatCount <= activeAgentFloor}
              onClick={() => handleSeatDelta(-1)}
              className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-md bg-white border border-gray-200 hover:border-brand-navy text-brand-navy flex items-center justify-center disabled:opacity-40 cursor-pointer transition-colors"
              aria-label="Scade un loc agent"
            >
              <Minus size={13} />
            </button>
            <input
              type="number"
              min={activeAgentFloor}
              max={500}
              value={seatCount}
              onChange={(e) => {
                const parsed = parseInt(e.target.value, 10);
                if (!Number.isNaN(parsed)) {
                  setSeatCount(Math.max(activeAgentFloor, Math.min(500, parsed)));
                }
              }}
              className="w-16 h-[44px] sm:h-8 text-center text-[13px] sm:text-xs font-semibold text-brand-navy bg-white border border-gray-200 rounded-md tabular-nums focus:outline-none focus:border-brand-navy"
            />
            <button
              type="button"
              disabled={seatCount >= 500}
              onClick={() => handleSeatDelta(1)}
              className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-md bg-white border border-gray-200 hover:border-brand-navy text-brand-navy flex items-center justify-center disabled:opacity-40 cursor-pointer transition-colors"
              aria-label="Adaugă un loc agent"
            >
              <Plus size={13} />
            </button>
          </div>
        </div>

        {/* Mode 1: Predefined Plans */}
        {selectionMode === "plan" ? (
          <div className="space-y-2.5">
            <p className="text-[13px] sm:text-xs text-gray-500">
              Toate prețurile sunt exprimate în EUR per agent + TVA 19%. Funcțiile AI sunt incluse
              în pachetul <strong className="text-brand-navy">EXPERT</strong>.
            </p>
            {activePlans.map((plan) => {
              const isSelected = selectedPlan?.id === plan.id;
              const monthlyEquivalent =
                billingInterval === "year"
                  ? plan.priceAnnualMonthlyEquivalent ??
                    Math.round((plan.priceAnnual / 12) * 100) / 100
                  : plan.priceMonthly;
              const isCurrent =
                entitlements?.planId === plan.id && entitlements?.moduleOverrideMode !== "exact";
              const includesAi = plan.includedModules.includes("mod_ai_extraction");
              const scaledProps =
                plan.quotas.maxProperties !== null
                  ? plan.quotas.maxProperties * seatCount
                  : null;

              return (
                <label
                  key={plan.id}
                  className={`block p-4 rounded-xl border cursor-pointer transition-all ${
                    isSelected
                      ? "border-brand-gold bg-brand-gold/5 shadow-xs"
                      : "border-gray-200 hover:border-brand-gold/50 bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="radio"
                        name="subscription-plan"
                        value={plan.id}
                        checked={isSelected}
                        onChange={() => setSelectedPlanId(plan.id)}
                        className="mt-1 accent-brand-navy"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy">
                            {plan.displayName}
                          </span>
                          {isCurrent && (
                            <span className="px-1.5 py-0.5 rounded text-[12px] sm:text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Plan curent
                            </span>
                          )}
                          {includesAi && (
                            <span className="px-1.5 py-0.5 rounded text-[12px] sm:text-[10px] font-semibold bg-brand-navy text-brand-gold">
                              Include AI
                            </span>
                          )}
                        </div>
                        <p className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5 leading-relaxed">
                          {plan.description}
                        </p>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-[13px] sm:text-[11px] text-gray-600 tabular-nums">
                          <span>
                            Locuri: <strong className="text-brand-navy">{seatCount}</strong>
                          </span>
                          <span>
                            Proprietăți:{" "}
                            <strong className="text-brand-navy">
                              {scaledProps === null
                                ? "Nelimitat"
                                : scaledProps.toLocaleString("ro-RO")}
                            </strong>
                          </span>
                          <span>
                            Module incluse:{" "}
                            <strong className="text-brand-navy">
                              {
                                plan.includedModules.filter((m) =>
                                  PRIMARY_SELLABLE_MODULE_IDS.includes(m)
                                ).length
                              }
                            </strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-[14px] sm:text-sm font-semibold text-brand-navy tabular-nums">
                        {formatEur(monthlyEquivalent)} €
                      </div>
                      <div className="text-[12px] sm:text-[10px] text-gray-500">/ agent / lună + TVA</div>
                      {billingInterval === "year" && (
                        <div className="text-[12px] sm:text-[10px] text-emerald-700 font-medium mt-0.5 tabular-nums">
                          {formatEur(plan.priceAnnual)} €/agent/an
                        </div>
                      )}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        ) : (
          /* Mode 2: Modular Custom Builder */
          <div className="space-y-3">
            <p className="text-[13px] sm:text-xs text-gray-500">
              Selectați exact modulele necesare. Prețurile sunt per agent + TVA 19%.{" "}
              <strong className="text-brand-navy">Contacte</strong> este inclus gratuit.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {sellableModules.map((mod) => {
                const isFree = Boolean(mod.isCoreFree);
                const isChecked = isFree || selectedModules.includes(mod.id);
                const unitPrice =
                  billingInterval === "year"
                    ? Math.round((mod.addonPriceMonthly * 10) / 12 * 100) / 100
                    : mod.addonPriceMonthly;

                return (
                  <button
                    key={mod.id}
                    type="button"
                    disabled={isFree}
                    onClick={() => toggleModule(mod.id, isFree)}
                    className={`text-left p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2 ${
                      isFree
                        ? "bg-emerald-50/40 border-emerald-200 cursor-default"
                        : isChecked
                          ? "bg-brand-gold/5 border-brand-gold shadow-xs cursor-pointer"
                          : "bg-white border-gray-200 hover:border-brand-gold/50 cursor-pointer"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                            isFree
                              ? "bg-emerald-600 border-emerald-600 text-white"
                              : isChecked
                                ? "bg-brand-navy border-brand-navy text-brand-gold"
                                : "bg-white border-gray-300"
                          }`}
                        >
                          {isFree ? <Lock size={10} /> : isChecked ? <Check size={11} /> : null}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-[13px] sm:text-xs text-brand-navy leading-snug">
                            {mod.name}
                          </div>
                          <p className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5 leading-relaxed line-clamp-2">
                            {mod.description}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-black/5 text-[13px] sm:text-[11px]">
                      {isFree ? (
                        <span className="font-semibold text-emerald-700">Inclus gratuit</span>
                      ) : (
                        <span className="text-gray-500">
                          {isChecked ? "Selectat" : "Opțional"}
                        </span>
                      )}
                      <span className="font-semibold text-brand-navy tabular-nums">
                        {isFree
                          ? "0 €"
                          : `${formatEur(unitPrice)} €/agent/lună + TVA`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {paidSelectedModules.length === 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 text-[13px] sm:text-xs rounded-lg">
                Selectați cel puțin un modul plătit pentru a continua configurarea pachetului personalizat.
              </div>
            )}
          </div>
        )}
      </div>
    </OrgDrawerBase>
  );
};
