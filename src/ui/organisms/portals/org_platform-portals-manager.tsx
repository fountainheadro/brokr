import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Globe, Loader2, RefreshCw } from "lucide-react";
import { toast } from "react-hot-toast";
import { getApiAuthHeaders, safeParseJsonResponse } from "../../../lib/apiAuth";
import { listAllCatalogPortals } from "../../../core/portals/cfg_portal-catalog";
import { AtmPortalBrandBadge } from "../../atoms/portals/atm_portal-brand-badge";
import { AtmPortalToggle } from "../../atoms/portals/atm_portal-toggle";

export const OrgPlatformPortalsManager: React.FC = React.memo(() => {
  const [loading, setLoading] = useState(true);
  const [busyProviderId, setBusyProviderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enabledPlatforms, setEnabledPlatforms] = useState<string[]>([]);

  const catalog = useMemo(() => listAllCatalogPortals(), []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = await getApiAuthHeaders();
      const res = await fetch("/api/platform/portals", { headers });
      const json = await safeParseJsonResponse<any>(
        res,
        "Nu s-au putut încărca platformele de publicare."
      );
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || "Nu s-au putut încărca platformele de publicare.");
      }
      setEnabledPlatforms(
        Array.isArray(json.data?.enabledPlatforms) ? json.data.enabledPlatforms : []
      );
    } catch (err: any) {
      setError(err?.message || "Eroare la încărcarea platformelor de publicare.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggle = useCallback(
    async (providerId: string, nextEnabled: boolean) => {
      setBusyProviderId(providerId);
      try {
        const nextList = nextEnabled
          ? Array.from(new Set([...enabledPlatforms, providerId]))
          : enabledPlatforms.filter((id) => id !== providerId);
        const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
        const res = await fetch("/api/platform/portals", {
          method: "PUT",
          headers,
          body: JSON.stringify({ enabledPlatforms: nextList }),
        });
        const json = await safeParseJsonResponse<any>(
          res,
          "Nu s-a putut actualiza starea platformei."
        );
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message || "Nu s-a putut actualiza starea platformei.");
        }
        setEnabledPlatforms(json.data?.availability?.enabledPlatforms || nextList);
        toast.success(
          nextEnabled
            ? "Platforma a fost activată și este acum vizibilă pentru agenții."
            : "Platforma a fost dezactivată și ascunsă din panourile agențiilor."
        );
      } catch (err: any) {
        toast.error(err?.message || "Nu s-a putut actualiza starea platformei.");
      } finally {
        setBusyProviderId(null);
      }
    },
    [enabledPlatforms]
  );

  const activeCatalogCount = useMemo(
    () => catalog.filter((entry) => entry.status === "active").length,
    [catalog]
  );

  return (
    <div className="space-y-5 font-sans">
      <div className="rounded-xl border border-gray-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-brand-navy/5 text-brand-navy flex items-center justify-center shrink-0">
            <Globe size={18} />
          </div>
          <div className="space-y-1">
            <h2 className="font-title text-[17px] sm:text-[16px] font-semibold text-brand-navy">
              Control Global Platforme de Publicare
            </h2>
            <p className="text-[12px] sm:text-xs text-gray-600 max-w-2xl leading-relaxed">
              Activați sau dezactivați portalurile imobiliare disponibile la nivel de platformă.
              Toate platformele sunt dezactivate implicit; o platformă oprită aici nu va fi vizibilă
              pentru administratorii de agenții în secțiunea lor de Publicare.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
          <div className="text-right">
            <p className="text-[12px] sm:text-[11px] text-gray-500">Active / Integrate</p>
            <p className="text-[13px] sm:text-sm font-semibold text-brand-navy tabular-nums">
              {enabledPlatforms.length} / {activeCatalogCount}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="h-[48px] sm:h-9 px-3 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-[12px] sm:text-xs font-medium text-gray-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            <span>Reîmprospătează</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] sm:text-xs text-red-700">
          {error}
        </div>
      )}

      {loading && enabledPlatforms.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-10 flex items-center justify-center gap-2 text-[12px] sm:text-xs text-gray-500">
          <Loader2 size={16} className="animate-spin text-brand-navy" />
          <span>Se încarcă lista platformelor...</span>
        </div>
      ) : (
        <div className="space-y-3">
          {catalog.map((entry) => {
            const isComingSoon = entry.status === "coming_soon";
            const isEnabled = !isComingSoon && enabledPlatforms.includes(entry.providerId);
            const isBusy = busyProviderId === entry.providerId;

            return (
              <div
                key={entry.providerId}
                className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <AtmPortalBrandBadge entry={entry} />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-title text-[15px] sm:text-[14px] font-semibold text-brand-navy">
                        {entry.displayName}
                      </h3>
                      {isComingSoon ? (
                        <span className="inline-flex items-center rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-[12px] sm:text-[11px] font-medium text-gray-500">
                          În curând
                        </span>
                      ) : isEnabled ? (
                        <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[12px] sm:text-[11px] font-medium text-emerald-800">
                          Activă pentru agenții
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md border border-gray-200 bg-gray-100 px-2 py-0.5 text-[12px] sm:text-[11px] font-medium text-gray-600">
                          Oprită (ascunsă)
                        </span>
                      )}
                    </div>
                    <p className="text-[12px] sm:text-xs text-gray-600 leading-relaxed">{entry.tagline}</p>
                    <p className="text-[12px] sm:text-[11px] text-gray-500 leading-relaxed">{entry.description}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-center">
                  {!isComingSoon && (
                    <>
                      <span className="text-[12px] sm:text-[11px] font-medium text-gray-500">
                        {isEnabled ? "ON" : "OFF"}
                      </span>
                      <AtmPortalToggle
                        checked={isEnabled}
                        loading={isBusy}
                        onChange={(next) => void handleToggle(entry.providerId, next)}
                        ariaLabel={`Activează sau dezactivează global ${entry.displayName}`}
                        title={
                          isEnabled
                            ? "Oprește platforma pentru toate agențiile"
                            : "Activează platforma pentru a fi disponibilă agențiilor"
                        }
                      />
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});

OrgPlatformPortalsManager.displayName = "OrgPlatformPortalsManager";
