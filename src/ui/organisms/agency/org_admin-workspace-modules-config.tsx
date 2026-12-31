import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Boxes, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { getApiAuthHeaders } from "../../../lib/apiAuth";
import {
  DEFAULT_MODULE_DEFINITIONS,
  PRIMARY_SELLABLE_MODULE_IDS,
} from "../../../core/subscription/cfg_modules";
import type { ModuleId } from "../../../core/subscription/typ_subscription";
import type {
  AgencyModuleConfigsMap,
  ModuleEntityStatusLimits,
  UserRole,
} from "../../../core/tenancy/typ_tenant-context";
import { MolPageHeaderBar } from "../../molecules/common/mol_page-header-bar";
import { RESPONSIVE_CARD_GRID_COLS } from "../../../utils/responsiveCardGrid";
import {
  MODULE_BRIEF_DESCRIPTIONS,
  formatModuleRolesList,
  getModuleCode,
  getModuleOriginPackage,
  resolveModuleAllowedRoles,
} from "./cfg_admin-modules-meta";
import { OrgAdministrativModuleDetail } from "./org_admin-module-detail";

export interface OrgAdministrativModulesConfigProps {
  icon?: React.ReactNode;
  focusModuleRequest?: { moduleId: ModuleId; requestId: number } | null;
}

/**
 * Agency-level Operational module configurator rendered inside
 * Administrativ -> Configurare -> Module. Displays Operational Cereri-style cards
 * and opens a Cereri-style details page on click.
 */
export const OrgAdministrativModulesConfig: React.FC<OrgAdministrativModulesConfigProps> = React.memo(
  ({ icon, focusModuleRequest = null }) => {
    const {
      tenant,
      subscriptionModules,
      agencyDisabledModules,
      isLoading,
      refreshTenant,
    } = useTenantContext();

    const [localDisabled, setLocalDisabled] = useState<ModuleId[]>(agencyDisabledModules);
    const [localModuleConfigs, setLocalModuleConfigs] = useState<AgencyModuleConfigsMap>(
      () => tenant?.agencyModuleConfigs || {}
    );
    const [savingModuleId, setSavingModuleId] = useState<ModuleId | null>(null);
    const [selectedModuleId, setSelectedModuleId] = useState<ModuleId | null>(null);

    // Sync local disabled state whenever TenantContext updates (including live Firestore updates)
    useEffect(() => {
      setLocalDisabled(agencyDisabledModules);
    }, [agencyDisabledModules]);

    useEffect(() => {
      if (tenant?.agencyModuleConfigs) {
        setLocalModuleConfigs(tenant.agencyModuleConfigs);
      }
    }, [tenant?.agencyModuleConfigs]);

    // Refresh tenant entitlements silently on mount so Super Admin changes appear immediately
    useEffect(() => {
      void refreshTenant({ silent: true });
    }, [refreshTenant]);

    // Only list modules enabled by Super Admin / subscription for this agency
    const entitledModules = useMemo(() => {
      const allowedSet = new Set<string>(subscriptionModules);
      return DEFAULT_MODULE_DEFINITIONS.filter(
        (mod) => PRIMARY_SELLABLE_MODULE_IDS.includes(mod.id) && allowedSet.has(mod.id)
      ).sort((a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99));
    }, [subscriptionModules]);

    // Open module detail directly when selected from Administrativ global search
    useEffect(() => {
      if (!focusModuleRequest?.moduleId) return;
      if (entitledModules.some((m) => m.id === focusModuleRequest.moduleId)) {
        setSelectedModuleId(focusModuleRequest.moduleId);
      }
    }, [focusModuleRequest, entitledModules]);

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
              ? `Modulul „${moduleName}” a fost activat.`
              : `Modulul „${moduleName}” a fost dezactivat.`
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

    const handleSaveModuleConfig = useCallback(
      async (
        moduleId: ModuleId,
        patch: { allowedRoles?: UserRole[]; limits?: ModuleEntityStatusLimits }
      ): Promise<boolean> => {
        const previousConfigs = localModuleConfigs;
        const existingEntry = previousConfigs[moduleId] || {};
        const optimisticEntry = {
          ...existingEntry,
          ...(patch.allowedRoles !== undefined ? { allowedRoles: patch.allowedRoles } : {}),
          ...(patch.limits !== undefined
            ? {
                limits: {
                  ...(existingEntry.limits || {}),
                  ...patch.limits,
                },
              }
            : {}),
        };
        setLocalModuleConfigs({
          ...previousConfigs,
          [moduleId]: optimisticEntry,
        });

        try {
          const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
          const res = await fetch("/api/tenant/modules/config", {
            method: "PUT",
            headers,
            body: JSON.stringify({
              moduleId,
              ...patch,
            }),
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok || !json.success) {
            throw new Error(
              json?.error?.message || "Nu s-a putut salva configurarea modulului."
            );
          }

          if (json.data?.agencyModuleConfigs && typeof json.data.agencyModuleConfigs === "object") {
            setLocalModuleConfigs(json.data.agencyModuleConfigs as AgencyModuleConfigsMap);
          }

          await refreshTenant({ silent: true });
          toast.success("Configurarea modulului a fost salvată.");
          return true;
        } catch (err: any) {
          setLocalModuleConfigs(previousConfigs);
          toast.error(err?.message || "Eroare la salvarea configurării modulului.");
          return false;
        }
      },
      [localModuleConfigs, refreshTenant]
    );

    const selectedModuleIndex = selectedModuleId
      ? entitledModules.findIndex((m) => m.id === selectedModuleId)
      : -1;
    const selectedModule =
      selectedModuleIndex >= 0 ? entitledModules[selectedModuleIndex] : null;

    if (selectedModule) {
      return (
        <OrgAdministrativModuleDetail
          moduleDef={selectedModule}
          moduleIndex={selectedModuleIndex}
          isEnabled={!localDisabled.includes(selectedModule.id)}
          isTogglingStatus={savingModuleId === selectedModule.id}
          moduleConfig={localModuleConfigs[selectedModule.id]}
          onBack={() => setSelectedModuleId(null)}
          onToggleStatus={handleToggleModuleVisibility}
          onSaveModuleConfig={handleSaveModuleConfig}
        />
      );
    }

    return (
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-gray-50">
        <MolPageHeaderBar
          icon={icon}
          title="Module"
          titleClassName="text-gray-900"
        />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar bg-gray-50">
          {isLoading && entitledModules.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-xl p-6 flex items-center justify-center gap-2 text-[13px] sm:text-xs text-gray-500">
              <Loader2 size={14} className="animate-spin text-brand-gold" />
              <span>Se încarcă modulele agenției...</span>
            </div>
          ) : entitledModules.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-xl p-6 text-center text-[13px] sm:text-xs text-gray-500">
              Nu există module activate pentru această agenție în configurarea platformei.
            </div>
          ) : (
            <div className={`${RESPONSIVE_CARD_GRID_COLS} gap-4`}>
              {entitledModules.map((mod, idx) => {
                const moduleCode = getModuleCode(mod.id, idx);
                const originPackage = getModuleOriginPackage(mod.id);
                const isEnabled = !localDisabled.includes(mod.id);
                const briefDescription =
                  MODULE_BRIEF_DESCRIPTIONS[mod.id] || mod.description;
                const allowedRoles = resolveModuleAllowedRoles(localModuleConfigs[mod.id]);
                const rolesSummary = formatModuleRolesList(allowedRoles);

                return (
                  <div
                    key={mod.id}
                    id={`module-card-${mod.id}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`Deschide configurarea modulului ${mod.name} (${moduleCode})`}
                    onClick={() => setSelectedModuleId(mod.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedModuleId(mod.id);
                      }
                    }}
                    className="bg-white rounded-xl border border-gray-200 hover:border-brand-gold/50 hover:shadow-md hover:-translate-y-[1px] transition-all duration-150 cursor-pointer group h-full flex flex-col overflow-hidden shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-brand-gold/60"
                  >
                    {/* Header: Per-Package Module ID (MB1, MP1, ME1...) and Origin Agency Package (Basic / Pro / Expert) */}
                    <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
                      <span className="table-id-badge-interactive">
                        <Boxes size={11} className="text-gray-400 shrink-0" />
                        <span>{moduleCode}</span>
                      </span>
                      <span className="table-id-badge shrink-0 ml-auto">
                        {originPackage}
                      </span>
                    </div>

                    {/* Body: 2 Columns (exact Operational Cereri card structure) */}
                    <div className="p-4 flex-1 flex items-stretch justify-between gap-3 bg-white hover:bg-gray-50/30 transition-colors">
                      {/* Column 1: Module Name (bold) + Short Description */}
                      <div className="flex-1 min-w-0 flex flex-col justify-start gap-1.5">
                        <h3
                          className="font-title text-[14px] sm:text-[12px] font-semibold text-gray-900 group-hover:text-brand-navy transition-colors leading-snug line-clamp-2"
                          title={mod.name}
                        >
                          {mod.name}
                        </h3>
                        <p
                          className="text-[13px] sm:text-[11px] text-gray-600 font-normal leading-snug line-clamp-2"
                          title={briefDescription}
                        >
                          {briefDescription}
                        </p>
                      </div>

                      {/* Column 2: Status label + current status value (where Preț maxim was) */}
                      <div className="shrink-0 flex flex-col items-end justify-start">
                        <div
                          className="text-right leading-tight"
                          title={`Status: ${isEnabled ? "Activ" : "Inactiv"}`}
                        >
                          <div className="text-[12px] sm:text-[10px] font-medium text-gray-500 leading-tight">
                            Status
                          </div>
                          <div
                            className={`text-[14px] sm:text-[12px] font-semibold font-sans tracking-normal leading-snug whitespace-nowrap ${
                              isEnabled ? "text-emerald-700" : "text-gray-400"
                            }`}
                          >
                            {isEnabled ? "Activ" : "Inactiv"}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Roluri section after body with 4px dashed divider (where Asocieri was) */}
                    <div
                      className="h-px w-full bg-[repeating-linear-gradient(to_right,#e5e7eb_0px,#e5e7eb_4px,transparent_4px,transparent_8px)]"
                      aria-hidden="true"
                    />
                    <div className="px-4 py-2.5 bg-white hover:bg-gray-50/30 transition-colors">
                      <div className="flex items-baseline gap-1.5 min-w-0 text-[13px] sm:text-[11px] leading-snug">
                        <span className="font-semibold text-gray-500 shrink-0">Roluri:</span>
                        <span
                          className="text-gray-700 font-normal truncate"
                          title={rolesSummary}
                        >
                          {rolesSummary}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>
      </div>
    );
  }
);

OrgAdministrativModulesConfig.displayName = "OrgAdministrativModulesConfig";
