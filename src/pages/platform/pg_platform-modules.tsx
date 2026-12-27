import React, { useEffect, useState } from "react";
import { Check, Lock, Save } from "lucide-react";
import toast from "react-hot-toast";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { useAuth } from "../../core/auth/ctx_auth";
import { PRIMARY_SELLABLE_MODULE_IDS } from "../../core/subscription/cfg_modules";
import { RESPONSIVE_CARD_GRID_COLS } from "../../utils/responsiveCardGrid";

interface ModuleRow {
  id: string;
  name: string;
  description: string;
  category: string;
  isActive: boolean;
  isCoreFree?: boolean;
  canBePurchasedAsAddon: boolean;
  addonPriceMonthly?: number;
  currency?: string;
  dependencies?: string[];
  includedInPlans: Array<{ id: string; displayName: string }>;
}

interface AddonRow {
  id: string;
  name: string;
  description: string;
  priceMonthly: number;
  currency: string;
  isActive: boolean;
  quotaGrant: Record<string, any>;
}

export interface PgPlatformModulesProps {
  embedded?: boolean;
}

export const PgPlatformModules: React.FC<PgPlatformModulesProps> = ({ embedded = false }) => {
  const { user } = useAuth();
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [addons, setAddons] = useState<AddonRow[]>([]);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  async function fetchModules() {
    setIsLoading(true);
    setError(null);
    try {
      const token = await user?.getIdToken();
      const res = await fetch("/api/platform/modules", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (json.success) {
        const list: ModuleRow[] = json.data.modules || [];
        setModules(list);
        setAddons(json.data.addons || []);
        const nextDrafts: Record<string, string> = {};
        for (const m of list) {
          nextDrafts[m.id] = String(m.addonPriceMonthly ?? 0);
        }
        setPriceDrafts(nextDrafts);
      } else {
        setError(json.error?.message || "Eroare la încărcarea modulelor.");
      }
    } catch (err: any) {
      setError(err?.message || "Eroare de conexiune.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    fetchModules();
  }, [user]);

  async function handleToggleModule(mod: ModuleRow) {
    if (mod.isCoreFree) {
      toast.error("Modulul de bază gratuit nu poate fi dezactivat.");
      return;
    }
    try {
      setSavingId(mod.id);
      const token = await user?.getIdToken();
      const res = await fetch(`/api/platform/modules/${mod.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ isActive: !mod.isActive }),
      });
      if (res.ok) {
        toast.success(
          !mod.isActive ? `Modulul „${mod.name}” a fost activat.` : `Modulul „${mod.name}” a fost dezactivat.`
        );
        await fetchModules();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err?.error?.message || "Nu s-a putut actualiza starea modulului.");
      }
    } catch (err) {
      console.error("Eroare la comutarea modulului:", err);
      toast.error("Eroare de conexiune la actualizarea modulului.");
    } finally {
      setSavingId(null);
    }
  }

  async function handleSaveModulePrice(mod: ModuleRow) {
    const parsed = Number(priceDrafts[mod.id]);
    if (!Number.isFinite(parsed) || parsed < 0) {
      toast.error("Introduceți un preț lunar valid (≥ 0).");
      return;
    }
    try {
      setSavingId(mod.id);
      const token = await user?.getIdToken();
      const res = await fetch(`/api/platform/modules/${mod.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ addonPriceMonthly: Math.round(parsed) }),
      });
      if (res.ok) {
        toast.success(`Prețul lunar pentru „${mod.name}” a fost salvat.`);
        await fetchModules();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err?.error?.message || "Nu s-a putut salva prețul modulului.");
      }
    } catch (err) {
      console.error("Eroare la salvarea prețului modulului:", err);
      toast.error("Eroare de conexiune la salvarea prețului.");
    } finally {
      setSavingId(null);
    }
  }

  const primarySet = new Set<string>(PRIMARY_SELLABLE_MODULE_IDS);
  const primaryModules = modules.filter((m) => primarySet.has(m.id));

  const content = (
    <div className="space-y-6">
        {/* Modules Section */}
        <div className="space-y-4">
          <div className="bg-white p-4 border border-gray-200 rounded-xl shadow-xs">
            <h2 className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy">Catalog Module Funcționale CRM</h2>
            <p className="text-[13px] sm:text-xs text-gray-500 mt-0.5">
              Configurează disponibilitatea și tarifele lunare per modul. Contactele sunt incluse gratuit în toate planurile și pachetele personalizate.
            </p>
          </div>

          {isLoading ? (
            <div className="p-12 text-center text-[13px] sm:text-xs text-gray-400">Se încarcă catalogul...</div>
          ) : error ? (
            <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 text-[13px] sm:text-xs rounded-xl">{error}</div>
          ) : (
            <div className={`${RESPONSIVE_CARD_GRID_COLS} gap-4`}>
              {primaryModules.map((m) => {
                const currentPrice = m.addonPriceMonthly ?? 0;
                const draftVal = priceDrafts[m.id] ?? String(currentPrice);
                const priceChanged = Number(draftVal) !== currentPrice;

                return (
                  <div
                    key={m.id}
                    className={`bg-white border border-gray-200 hover:border-brand-gold/50 hover:shadow-md rounded-xl overflow-hidden flex flex-col shadow-xs transition-all group ${
                      m.isActive ? "" : "opacity-70"
                    }`}
                  >
                    {/* Header Bar */}
                    <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
                      <span className="table-id-badge truncate max-w-[160px]">{m.id}</span>
                      <div className="flex items-center gap-1.5">
                        {m.isCoreFree && (
                          <span className="font-title text-[12px] sm:text-[10px] px-2 py-0.5 leading-snug rounded border bg-brand-gold/15 text-brand-navy border-brand-gold/30">
                            Core • Gratuit
                          </span>
                        )}
                        <span
                          className={`font-title text-[13px] sm:text-[11px] px-2 py-0.5 leading-snug rounded border ${
                            m.isActive
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-gray-100 text-gray-600 border-gray-200"
                          }`}
                        >
                          {m.isActive ? "Disponibil" : "Dezactivat"}
                        </span>
                      </div>
                    </div>

                    {/* Body */}
                    <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                      <div>
                        <h3 className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy mb-1">{m.name}</h3>
                        <p className="text-[13px] sm:text-xs text-gray-500 leading-relaxed">{m.description}</p>
                      </div>

                      <div className="space-y-3 text-[13px] sm:text-xs">
                        {/* Per-module monthly price editor */}
                        {!m.isCoreFree ? (
                          <div className="p-2.5 rounded-lg bg-gray-50/80 border border-gray-100 flex items-center justify-between gap-2">
                            <span className="text-[13px] sm:text-[11px] font-medium text-gray-600">Preț modular / lună</span>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                value={draftVal}
                                onChange={(e) =>
                                  setPriceDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))
                                }
                                className="w-20 h-[40px] sm:h-7 px-2 bg-white border border-gray-200 rounded text-[13px] sm:text-xs text-right tabular-nums focus:outline-none focus:border-brand-gold"
                              />
                              <span className="text-[13px] sm:text-[11px] text-gray-500">{m.currency || "RON"}</span>
                              {priceChanged && (
                                <button
                                  type="button"
                                  disabled={savingId === m.id}
                                  onClick={() => handleSaveModulePrice(m)}
                                  className="h-[40px] sm:h-7 px-2 bg-brand-navy hover:bg-brand-navy-hover text-white rounded text-[13px] sm:text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  title="Salvează prețul lunar"
                                >
                                  <Save size={11} />
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-200/70 flex items-center justify-between gap-2 text-emerald-800">
                            <span className="text-[13px] sm:text-[11px] font-medium flex items-center gap-1.5">
                              <Check size={12} />
                              Inclus gratuit pentru orice agenție
                            </span>
                            <span className="text-[13px] sm:text-[11px] font-semibold tabular-nums">0 RON</span>
                          </div>
                        )}

                        {/* Included in Plans */}
                        <div className="text-[13px] sm:text-[11px]">
                          <span className="font-semibold text-brand-navy block mb-1.5">Inclus în planurile:</span>
                          <div className="flex flex-wrap gap-1.5">
                            {m.includedInPlans.length > 0 ? (
                              m.includedInPlans.map((p) => (
                                <span
                                  key={p.id}
                                  className="px-2 py-0.5 leading-snug rounded text-[12px] sm:text-[10px] font-medium bg-brand-gold/15 border border-brand-gold/30 text-brand-navy"
                                >
                                  {p.displayName}
                                </span>
                              ))
                            ) : (
                              <span className="text-gray-400 italic">Doar ca modul custom / add-on</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Footer Bar */}
                    <div className="px-4 py-2.5 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between gap-2 text-[13px] sm:text-xs">
                      <span className="text-[13px] sm:text-[11px] text-gray-500">
                        {m.isCoreFree
                          ? "Obligatoriu • Core gratuit"
                          : m.canBePurchasedAsAddon
                            ? "Eligibil în pachete custom"
                            : "Inclus exclusiv în plan"}
                      </span>
                      {m.isCoreFree ? (
                        <span className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] text-gray-400">
                          <Lock size={11} />
                          Activ permanent
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={savingId === m.id}
                          onClick={() => handleToggleModule(m)}
                          className={`text-[13px] sm:text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50 ${
                            m.isActive ? "text-rose-600 hover:text-rose-800" : "text-emerald-600 hover:text-emerald-800"
                          }`}
                        >
                          {m.isActive ? "Dezactivează" : "Activează"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Addons Section */}
        <div className="space-y-4">
          <div className="bg-white p-4 border border-gray-200 rounded-xl shadow-xs">
            <h2 className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy">Pachete Add-on Resurse pentru Agenții</h2>
            <p className="text-[13px] sm:text-xs text-gray-500 mt-0.5">
              Extensii de capacitate (brokeri suplimentari, proprietăți, tokeni AI, stocare cloud) ce pot fi adăugate independent de planul de bază.
            </p>
          </div>

          <div className={`${RESPONSIVE_CARD_GRID_COLS} gap-4`}>
            {addons.map((a) => (
              <div
                key={a.id}
                className="bg-white border border-gray-200 hover:border-brand-gold/50 hover:shadow-md rounded-xl overflow-hidden shadow-xs flex flex-col transition-all group"
              >
                <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
                  <span className="table-id-badge truncate max-w-[140px]">{a.id}</span>
                  <span className="font-title text-[13px] sm:text-[11px] px-2 py-0.5 leading-snug rounded border bg-emerald-50 text-emerald-700 border-emerald-200">
                    Disponibil
                  </span>
                </div>

                <div className="p-4 flex-1">
                  <h4 className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy mb-1">{a.name}</h4>
                  <p className="text-[13px] sm:text-xs text-gray-500 leading-relaxed">{a.description}</p>
                </div>

                <div className="px-4 py-2.5 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between">
                  <span className="text-[14px] sm:text-sm font-semibold tabular-nums text-brand-navy">
                    {a.priceMonthly} {a.currency} <span className="text-[13px] sm:text-xs font-normal text-gray-500">/ lună</span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
  );

  if (embedded) return content;

  return <CmpPlatformLayout title="Catalog Module & Add-on">{content}</CmpPlatformLayout>;
};
