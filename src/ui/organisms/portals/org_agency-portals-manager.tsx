import React, { useMemo } from "react";
import { Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { listAllCatalogPortals } from "../../../core/portals/cfg_portal-catalog";
import {
  useAgencyPortalIntegrations,
  type AgencyPortalProviderState,
} from "../../../hooks/usePortalIntegrations";
import { MolPortalConfigCard } from "../../molecules/portals/mol_portal-config-card";

export const OrgAgencyPortalsManager: React.FC = React.memo(() => {
  const {
    loading,
    busyProviderId,
    error,
    providers,
    reload,
    saveCredentials,
    testConnection,
    toggleEnabled,
    disconnect,
  } = useAgencyPortalIntegrations();

  const catalog = useMemo(() => listAllCatalogPortals(), []);
  const stateById = useMemo(() => {
    const map = new Map<string, AgencyPortalProviderState>();
    for (const p of providers) map.set(p.providerId, p);
    return map;
  }, [providers]);

  const visibleCatalog = useMemo(
    () =>
      catalog.filter((entry) => {
        if (entry.status !== "active") return false;
        const st = stateById.get(entry.providerId);
        return Boolean(st && st.enabledByPlatform !== false);
      }),
    [catalog, stateById]
  );

  const activeCount = useMemo(
    () =>
      visibleCatalog.filter((entry) => {
        const st = stateById.get(entry.providerId);
        return Boolean(st?.enabledForTenant && st?.hasCredentials);
      }).length,
    [visibleCatalog, stateById]
  );
  const configuredCount = useMemo(
    () =>
      visibleCatalog.filter((entry) => Boolean(stateById.get(entry.providerId)?.hasCredentials))
        .length,
    [visibleCatalog, stateById]
  );

  return (
    <div className="space-y-4 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-[13px] sm:text-xs text-gray-500 max-w-2xl leading-relaxed">
          Configurați conturile agenției pentru portalurile imobiliare și controlați ce platforme sunt
          active. Toate platformele sunt dezactivate implicit până când salvați datele de conectare și
          le activați manual.
        </p>

        <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-center">
          <div className="inline-flex items-center gap-1.5 text-[13px] sm:text-xs text-gray-500 bg-white border border-gray-200 rounded-md px-2.5 py-1">
            <span>Active / Configurate:</span>
            <span className="font-semibold text-brand-navy tabular-nums">
              {activeCount} / {configuredCount}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void reload()}
            disabled={loading}
            className="h-[40px] sm:h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-xs font-medium text-gray-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            <span>Reîmprospătează</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-4 py-3 flex items-start gap-2.5 text-[13px] sm:text-xs text-emerald-900">
        <ShieldCheck size={15} className="text-emerald-700 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Cheile API și credențialele fiecărei agenții sunt criptate separat pe server (izolare per agenție)
          și nu sunt expuse niciodată în browser. Agenții pot publica proprietăți doar pe platformele
          activate aici.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] sm:text-xs text-red-700">
          {error}
        </div>
      )}

      {loading && providers.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-10 flex items-center justify-center gap-2 text-[13px] sm:text-xs text-gray-500">
          <Loader2 size={16} className="animate-spin text-brand-navy" />
          <span>Se încarcă platformele de publicare...</span>
        </div>
      ) : visibleCatalog.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-200 bg-white p-10 text-center space-y-1.5">
          <p className="text-[14px] sm:text-sm font-medium text-brand-navy">
            Nicio platformă de publicare activată momentan
          </p>
          <p className="text-[13px] sm:text-xs text-gray-500">
            Platformele externe devin disponibile aici imediat ce sunt activate de administratorul
            platformei.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleCatalog.map((entry) => (
            <MolPortalConfigCard
              key={entry.providerId}
              entry={entry}
              state={stateById.get(entry.providerId)}
              busy={busyProviderId === entry.providerId}
              onSaveCredentials={saveCredentials}
              onTestConnection={testConnection}
              onToggleEnabled={toggleEnabled}
              onDisconnect={disconnect}
            />
          ))}
        </div>
      )}
    </div>
  );
});

OrgAgencyPortalsManager.displayName = "OrgAgencyPortalsManager";
