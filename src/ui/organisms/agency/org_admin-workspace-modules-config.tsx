import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { getApiAuthHeaders } from "../../../lib/apiAuth";
import {
  DEFAULT_MODULE_DEFINITIONS,
  PRIMARY_SELLABLE_MODULE_IDS,
} from "../../../core/subscription/cfg_modules";
import type { ModuleId } from "../../../core/subscription/typ_subscription";

const MODULE_BRIEF_DESCRIPTIONS: Partial<Record<ModuleId, string>> = {
  mod_contacts: "Agendă centralizată de contacte, proprietari, chiriași și cumpărători.",
  mod_rentals: "Lead-uri, cereri și proprietăți pentru tranzacțiile de închiriere.",
  mod_sales: "Lead-uri, cereri și proprietăți pentru tranzacțiile de vânzare.",
  mod_documents: "Șabloane, generare contracte, fișe de vizionare și semnare electronică.",
  mod_calendar: "Planificare activități, vizionări și programări în calendarul echipei.",
  mod_knowledge_base: "Academie internă cu proceduri, ghiduri și materiale de instruire.",
  mod_public_share: "Link-uri publice de prezentare a proprietăților cu branding-ul agenției.",
  mod_internal_chat: "Comunicare internă rapidă între membrii echipei agenției.",
  mod_matching: "Corelare automată între cererile clienților și proprietățile disponibile.",
  mod_agency_website: "Website public sincronizat automat cu portofoliul agenției.",
  mod_ai_extraction: "Extragere automată a datelor, descrierilor și fotografiilor cu AI.",
  mod_ai_voice: "Apeluri asistate AI, calificare automată și transcriere lead-uri.",
  mod_ai_assistant: "Asistență AI pentru titluri, descrieri, caracteristici (Map Editor) și foto.",
};

export interface OrgAdministrativModulesConfigProps {
  focusModuleRequest?: { moduleId: ModuleId; requestId: number } | null;
}

/**
 * Agency-level Operational module visibility configurator rendered inside
 * Administrativ -> Configurare -> Module. Only displays modules entitled by the
 * agency's platform subscription / Super Admin overrides.
 */
export const OrgAdministrativModulesConfig: React.FC<OrgAdministrativModulesConfigProps> = React.memo(
  ({ focusModuleRequest = null }) => {
  const {
    tenant,
    subscriptionModules,
    agencyDisabledModules,
    isLoading,
    refreshTenant,
  } = useTenantContext();

  const [localDisabled, setLocalDisabled] = useState<ModuleId[]>(agencyDisabledModules);
  const [savingModuleId, setSavingModuleId] = useState<ModuleId | null>(null);
  const [openAccordions, setOpenAccordions] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!focusModuleRequest?.moduleId) return;
    const modId = focusModuleRequest.moduleId;
    setOpenAccordions((prev) => ({ ...prev, [modId]: true }));
    window.setTimeout(() => {
      const el = document.getElementById(`module-accordion-trigger-${modId}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
  }, [focusModuleRequest]);

  // Sync local disabled state whenever TenantContext updates (including live Firestore updates)
  useEffect(() => {
    setLocalDisabled(agencyDisabledModules);
  }, [agencyDisabledModules]);

  // Refresh tenant entitlements silently on mount so Super Admin changes appear immediately without flicker
  useEffect(() => {
    void refreshTenant({ silent: true });
  }, [refreshTenant]);

  // Only list modules enabled by Super Admin / subscription for this agency
  const entitledModules = useMemo(() => {
    const allowedSet = new Set<string>(subscriptionModules);
    return DEFAULT_MODULE_DEFINITIONS.filter(
      (mod) => PRIMARY_SELLABLE_MODULE_IDS.includes(mod.id) && allowedSet.has(mod.id)
    ).sort((a, b) => a.displayOrder - b.displayOrder);
  }, [subscriptionModules]);

  const toggleAccordion = useCallback((moduleId: ModuleId) => {
    setOpenAccordions((prev) => ({
      ...prev,
      [moduleId]: !prev[moduleId],
    }));
  }, []);

  const handleToggleModuleVisibility = useCallback(
    async (moduleId: ModuleId, moduleName: string, nextEnabled: boolean) => {
      if (savingModuleId) return;
      const previousDisabled = localDisabled;
      const optimisticDisabled = nextEnabled
        ? previousDisabled.filter((id) => id !== moduleId)
        : Array.from(new Set([...previousDisabled, moduleId]));

      setLocalDisabled(optimisticDisabled);
      setSavingModuleId(moduleId);

      try {
        const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
        const res = await fetch("/api/tenant/modules/visibility", {
          method: "PUT",
          headers,
          body: JSON.stringify({
            moduleId,
            enabled: nextEnabled,
          }),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) {
          throw new Error(
            json?.error?.message || "Nu s-a putut actualiza starea modulului."
          );
        }

        if (Array.isArray(json.data?.agencyDisabledModules)) {
          setLocalDisabled(json.data.agencyDisabledModules as ModuleId[]);
        }

        await refreshTenant({ silent: true });
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("brokr:subscription-updated"));
        }

        toast.success(
          nextEnabled
            ? `Modulul „${moduleName}” a fost activat în zona Operațional.`
            : `Modulul „${moduleName}” a fost dezactivat în zona Operațional.`
        );
      } catch (err: any) {
        setLocalDisabled(previousDisabled);
        toast.error(err?.message || "Eroare la actualizarea modulului.");
      } finally {
        setSavingModuleId(null);
      }
    },
    [localDisabled, refreshTenant, savingModuleId]
  );

  return (
    <main className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar bg-gray-50">
      <div className="max-w-4xl mx-auto space-y-4">
        <p className="text-[13px] sm:text-xs text-gray-500 leading-relaxed">
          Activează sau dezactivează vizibilitatea modulelor din zona Operațional pentru toți
          utilizatorii agenției {tenant?.name || "curente"}. Sunt afișate exclusiv modulele
          activate la nivel de platformă pentru agenție.
        </p>

        {isLoading && entitledModules.length === 0 ? (
          <div className="bg-white border border-gray-200 rounded-lg p-6 flex items-center justify-center gap-2 text-[13px] sm:text-xs text-gray-500">
            <Loader2 size={14} className="animate-spin text-brand-gold" />
            <span>Se încarcă modulele agenției...</span>
          </div>
        ) : entitledModules.length === 0 ? (
          <div className="bg-white border border-gray-200 rounded-lg p-6 text-center text-[13px] sm:text-xs text-gray-500">
            Nu există module activate pentru această agenție în configurarea platformei.
          </div>
        ) : (
          <div className="space-y-2.5">
            {entitledModules.map((mod) => {
              const isOpen = Boolean(openAccordions[mod.id]);
              const isEnabled = !localDisabled.includes(mod.id);
              const isBusy = savingModuleId === mod.id;
              const briefDescription =
                MODULE_BRIEF_DESCRIPTIONS[mod.id] || mod.description;

              return (
                <div
                  key={mod.id}
                  className="border border-gray-200 rounded-lg bg-white"
                >
                  <button
                    id={`module-accordion-trigger-${mod.id}`}
                    type="button"
                    onClick={() => toggleAccordion(mod.id)}
                    aria-expanded={isOpen}
                    aria-controls={`module-accordion-panel-${mod.id}`}
                    className={`w-full h-[48px] sm:h-9 px-3.5 flex items-center justify-between text-left bg-gray-50/80 hover:bg-gray-100/80 transition-[background-color] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-gold/50 border-b ${
                      isOpen
                        ? "rounded-t-lg border-gray-200"
                        : "rounded-lg border-transparent"
                    }`}
                  >
                    <span className="text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate pr-3">
                      {mod.name}
                    </span>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className={`text-[13px] sm:text-[11px] font-medium ${
                          isEnabled ? "text-emerald-700" : "text-gray-400"
                        }`}
                      >
                        {isEnabled ? "Activ" : "Inactiv"}
                      </span>
                      <ChevronDown
                        size={14}
                        className={`text-gray-500 transition-transform duration-150 ${
                          isOpen ? "rotate-180 text-brand-gold" : ""
                        }`}
                      />
                    </div>
                  </button>

                  {isOpen && (
                    <div
                      id={`module-accordion-panel-${mod.id}`}
                      role="region"
                      aria-labelledby={`module-accordion-trigger-${mod.id}`}
                      className="p-3.5 space-y-3"
                    >
                      <p className="text-[14px] sm:text-[12px] text-gray-600 leading-relaxed">
                        {briefDescription}
                      </p>

                      <div className="pt-2.5 border-t border-gray-100 flex items-center justify-between gap-4">
                        <span className="text-[14px] sm:text-[12px] font-medium text-brand-navy">
                          {isEnabled
                            ? "Activ în Operațional pentru toți utilizatorii"
                            : "Dezactivat în Operațional pentru toți utilizatorii"}
                        </span>

                        <div className="flex items-center gap-2 shrink-0">
                          {isBusy && (
                            <Loader2
                              size={13}
                              className="animate-spin text-brand-gold"
                            />
                          )}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isEnabled}
                            aria-label={`Activează sau dezactivează modulul ${mod.name}`}
                            disabled={savingModuleId !== null}
                            onClick={() =>
                              void handleToggleModuleVisibility(
                                mod.id,
                                mod.name,
                                !isEnabled
                              )
                            }
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-brand-gold ${
                              isEnabled ? "bg-brand-navy" : "bg-gray-300"
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                                isEnabled ? "translate-x-[18px]" : "translate-x-[2px]"
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
});

OrgAdministrativModulesConfig.displayName = "OrgAdministrativModulesConfig";
