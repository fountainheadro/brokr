import React, { useCallback, useEffect, useState } from "react";
import { Loader2, Share2 } from "lucide-react";
import toast from "react-hot-toast";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import {
  SOCIAL_MEDIA_PLATFORMS,
  type SocialMediaPlatformId,
} from "../../../core/agency/cfg_social-media-platforms";
import {
  fetchTenantSocialMediaSettings,
  saveTenantSocialMediaSettings,
} from "../../../core/agency/svc_social-media-config";

/**
 * Agency-level Social Media sources configurator rendered inside
 * `Administrativ -> Configurare -> Social media`.
 * Platforms are strictly ordered alphabetically: Facebook, Instagram, Threads, TikTok, X, YouTube.
 * Activated platforms automatically become available as Call Center sources and appear in reports.
 */
export const OrgAdministrativSocialMediaConfig: React.FC = React.memo(() => {
  const { tenant, tenantContext } = useTenantContext();
  const tenantId = tenantContext?.tenantId;

  const [enabledPlatforms, setEnabledPlatforms] = useState<SocialMediaPlatformId[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [savingId, setSavingId] = useState<SocialMediaPlatformId | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    let active = true;
    setIsLoading(true);

    void (async () => {
      try {
        const config = await fetchTenantSocialMediaSettings(tenantId);
        if (active) {
          setEnabledPlatforms(config.enabledPlatforms);
        }
      } catch {
        // Keep current list on transient fetch failure
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [tenantId]);

  const handleTogglePlatform = useCallback(
    async (platformId: SocialMediaPlatformId, label: string, nextEnabled: boolean) => {
      if (savingId) return;
      const previous = enabledPlatforms;
      const nextList = nextEnabled
        ? Array.from(new Set([...previous, platformId]))
        : previous.filter((id) => id !== platformId);

      setEnabledPlatforms(nextList);
      setSavingId(platformId);

      try {
        const saved = await saveTenantSocialMediaSettings(nextList, tenantId);
        setEnabledPlatforms(saved.enabledPlatforms);
        toast.success(
          nextEnabled
            ? `Platforma „${label}” a fost activată ca sursă Call Center.`
            : `Platforma „${label}” a fost dezactivată.`
        );
      } catch (err: any) {
        setEnabledPlatforms(previous);
        toast.error(err?.message || "Nu s-a putut actualiza starea platformei social media.");
      } finally {
        setSavingId(null);
      }
    },
    [enabledPlatforms, savingId, tenantId]
  );

  const activeCount = enabledPlatforms.length;
  const totalCount = SOCIAL_MEDIA_PLATFORMS.length;

  return (
    <main className="flex-1 overflow-y-auto p-6 custom-scrollbar bg-gray-50">
      <div className="max-w-4xl mx-auto space-y-4">
        {/* Header card matching Configurare -> Module / Publicare */}
        <div className="rounded-xl border border-gray-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-brand-navy/5 text-brand-navy flex items-center justify-center shrink-0">
              <Share2 size={18} />
            </div>
            <div className="space-y-1">
              <h1 className="font-title text-[18px] sm:text-[16px] font-semibold text-brand-navy tracking-tight">
                Social media
              </h1>
              <p className="text-[13px] sm:text-xs text-gray-500 leading-relaxed max-w-2xl">
                Activează platformele social media utilizate de agenția{" "}
                {tenant?.name || "curentă"}. Orice platformă activată aici devine automat
                disponibilă ca sursă pentru Call Center și apare în rapoartele dedicate.
              </p>
            </div>
          </div>

          <div className="text-right shrink-0 self-end sm:self-center">
            <p className="text-[13px] sm:text-[11px] text-gray-500">Active / Disponibile</p>
            <p className="text-[14px] sm:text-sm font-semibold text-brand-navy tabular-nums">
              {activeCount} / {totalCount}
            </p>
          </div>
        </div>

        {isLoading ? (
          <div className="bg-white border border-gray-200 rounded-lg p-6 flex items-center justify-center gap-2 text-[13px] sm:text-xs text-gray-500">
            <Loader2 size={14} className="animate-spin text-brand-gold" />
            <span>Se încarcă platformele social media...</span>
          </div>
        ) : (
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden divide-y divide-gray-100 shadow-2xs">
            {SOCIAL_MEDIA_PLATFORMS.map((platform) => {
              const isEnabled = enabledPlatforms.includes(platform.id);
              const isBusy = savingId === platform.id;

              return (
                <div
                  key={platform.id}
                  className="px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-gray-50/60 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: platform.color }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-[15px] sm:text-[13px] font-semibold text-brand-navy leading-tight truncate">
                        {platform.label}
                      </p>
                      <p className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5 truncate">
                        {platform.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-[13px] sm:text-[11px] font-medium ${
                        isEnabled ? "text-emerald-700" : "text-gray-400"
                      }`}
                    >
                      {isEnabled ? "Activ" : "Inactiv"}
                    </span>

                    <div className="flex items-center gap-2">
                      {isBusy && (
                        <Loader2 size={13} className="animate-spin text-brand-gold" />
                      )}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isEnabled}
                        aria-label={`Activează sau dezactivează platforma ${platform.label}`}
                        disabled={savingId !== null}
                        onClick={() =>
                          void handleTogglePlatform(platform.id, platform.label, !isEnabled)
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
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
});

OrgAdministrativSocialMediaConfig.displayName = "OrgAdministrativSocialMediaConfig";
