import React, { useEffect, useMemo, useState } from "react";
import { Globe, Info, Loader2, RefreshCw, Settings2, X } from "lucide-react";
import { Link } from "react-router-dom";
import { listAllCatalogPortals } from "../../../core/portals/cfg_portal-catalog";
import type { PortalValidationIssue } from "../../../core/portals/typ_portal-provider";
import {
  useAgencyPortalIntegrations,
  usePropertyPortalPublishing,
  type PropertyPortalProviderState,
} from "../../../hooks/usePortalIntegrations";
import { MolPropertyPortalRow } from "../../molecules/portals/mol_property-portal-row";

export interface OrgPropertyPublishingSectionDraftProps {
  mode: "draft";
  selectedPortals: string[];
  portalOptions: Record<string, Record<string, boolean>>;
  onTogglePortal: (providerId: string, selected: boolean) => void;
  onChangePortalOption: (providerId: string, optionKey: string, value: boolean) => void;
}

export interface OrgPropertyPublishingSectionLiveProps {
  mode: "live";
  propertyId: string;
  isInPortfolioStage?: boolean;
  propertyDocVersion?: number | null;
  propertyUpdatedAt?: string | null;
  refreshKey?: number;
  onFixIssue?: (issue: PortalValidationIssue) => void;
  onValidationIssuesChange?: (issues: PortalValidationIssue[]) => void;
}

export type OrgPropertyPublishingSectionProps =
  | OrgPropertyPublishingSectionDraftProps
  | OrgPropertyPublishingSectionLiveProps;

const DraftPublishingContent: React.FC<OrgPropertyPublishingSectionDraftProps> = React.memo(
  ({ selectedPortals, portalOptions, onTogglePortal, onChangePortalOption }) => {
    const { loading, error, providers } = useAgencyPortalIntegrations();
    const catalog = useMemo(() => listAllCatalogPortals(), []);
    const stateById = useMemo(() => {
      const map = new Map<string, PropertyPortalProviderState>();
      for (const p of providers) map.set(p.providerId, p);
      return map;
    }, [providers]);

    const visiblePortals = useMemo(
      () =>
        catalog.filter((entry) => {
          if (entry.status !== "active") return false;
          const st = stateById.get(entry.providerId);
          return Boolean(st?.enabledForTenant && st?.hasCredentials);
        }),
      [catalog, stateById]
    );

    if (loading && providers.length === 0) {
      return (
        <div className="flex items-center gap-2 py-4 text-[13px] sm:text-xs text-gray-500">
          <Loader2 size={14} className="animate-spin text-brand-navy" />
          <span>Se verifică platformele active ale agenției...</span>
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] sm:text-xs text-red-700">
            {error}
          </div>
        )}

        {visiblePortals.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-200 bg-gray-50/70 px-3.5 py-4 flex flex-wrap items-center justify-between gap-2 text-[13px] sm:text-xs text-gray-500">
            <span>Nicio platformă de publicare activă pentru agenție.</span>
            <Link
              to="/agency/admin/configurare/publicare"
              className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-medium text-brand-navy hover:underline"
            >
              <Settings2 size={12} />
              <span>Configurează în Administrativ</span>
            </Link>
          </div>
        ) : (
          <div className="space-y-2.5">
            {visiblePortals.map((entry) => (
              <MolPropertyPortalRow
                key={entry.providerId}
                mode="draft"
                entry={entry}
                providerState={stateById.get(entry.providerId)}
                selectedInDraft={selectedPortals.includes(entry.providerId)}
                portalOptions={portalOptions[entry.providerId]}
                onToggleDraft={onTogglePortal}
                onChangeOption={onChangePortalOption}
              />
            ))}
          </div>
        )}
      </div>
    );
  }
);
DraftPublishingContent.displayName = "DraftPublishingContent";

const LivePublishingContent: React.FC<OrgPropertyPublishingSectionLiveProps> = React.memo(
  ({
    propertyId,
    isInPortfolioStage = true,
    propertyDocVersion,
    propertyUpdatedAt,
    refreshKey,
    onFixIssue,
    onValidationIssuesChange,
  }) => {
    const {
      loading,
      busyProviderId,
      error,
      clearError,
      providers,
      publications,
      validations,
      propertyDocVersion: serverPropertyDocVersion,
      propertyUpdatedAt: serverPropertyUpdatedAt,
      reload,
      runAction,
      saveExternalUrl,
    } = usePropertyPortalPublishing(propertyId, refreshKey, isInPortfolioStage);
    const [optionOverrides, setOptionOverrides] = useState<
      Record<string, Record<string, boolean>>
    >({});

    const effectiveDocVersion = useMemo(() => {
      const serverVer = typeof serverPropertyDocVersion === "number" ? serverPropertyDocVersion : 0;
      const clientVer = typeof propertyDocVersion === "number" ? propertyDocVersion : 0;
      const maxVer = Math.max(serverVer, clientVer);
      return maxVer > 0 ? maxVer : null;
    }, [serverPropertyDocVersion, propertyDocVersion]);

    const effectiveUpdatedAt = serverPropertyUpdatedAt || propertyUpdatedAt || null;

    const catalog = useMemo(() => listAllCatalogPortals(), []);
    const stateById = useMemo(() => {
      const map = new Map<string, PropertyPortalProviderState>();
      for (const p of providers) map.set(p.providerId, p);
      return map;
    }, [providers]);

    const visiblePortals = useMemo(
      () =>
        catalog.filter((entry) => {
          if (entry.status !== "active") return false;
          const st = stateById.get(entry.providerId);
          return Boolean(st?.enabledForTenant && st?.hasCredentials);
        }),
      [catalog, stateById]
    );

    const activeValidationIssues = useMemo(() => {
      if (!isInPortfolioStage) return [];
      const collected: PortalValidationIssue[] = [];
      for (const entry of visiblePortals) {
        const val = validations[entry.providerId];
        const pub = publications.find((p) => p.providerId === entry.providerId);
        const list = val ? val.issues : pub?.validationErrors || [];
        for (const item of list) collected.push(item);
      }
      return collected;
    }, [isInPortfolioStage, visiblePortals, validations, publications]);

    useEffect(() => {
      onValidationIssuesChange?.(activeValidationIssues);
    }, [activeValidationIssues, onValidationIssuesChange]);

    const publishedCount = useMemo(
      () =>
        isInPortfolioStage
          ? publications.filter(
              (p) =>
                p.status === "published" &&
                visiblePortals.some((entry) => entry.providerId === p.providerId)
            ).length
          : 0,
      [isInPortfolioStage, publications, visiblePortals]
    );

    const handleOptionChange = (providerId: string, optionKey: string, value: boolean) => {
      setOptionOverrides((prev) => ({
        ...prev,
        [providerId]: {
          ...(prev[providerId] || {}),
          [optionKey]: value,
        },
      }));
    };

    return (
      <section
        id="sec-publicare"
        className="bg-white rounded-xl border border-gray-200 overflow-hidden font-sans scroll-mt-24"
      >
        <div className="px-5 py-3.5 bg-gray-50/80 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center">
              <Globe size={16} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy">
                  Publicare
                </h3>
                {publishedCount > 0 && (
                  <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[12px] sm:text-[10px] font-medium text-emerald-800">
                    {publishedCount} {publishedCount === 1 ? "activă" : "active"}
                  </span>
                )}
              </div>
              <p className="text-[13px] sm:text-[11px] text-gray-500">
                Publicare și sincronizare pe portaluri imobiliare partenere
              </p>
            </div>
          </div>

          {isInPortfolioStage && (
            <div className="flex items-center gap-2">
              <Link
                to="/agency/admin/configurare/publicare"
                className="h-[44px] sm:h-8 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-xs text-gray-700 inline-flex items-center gap-1.5"
              >
                <Settings2 size={13} />
                <span>Setări platforme</span>
              </Link>
              <button
                type="button"
                onClick={() => void reload()}
                disabled={loading}
                className="h-[44px] sm:h-8 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-xs text-gray-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
                <span>Reîmprospătează</span>
              </button>
            </div>
          )}
        </div>

        <div className="p-5 space-y-3">
          {!isInPortfolioStage ? (
            <div className="rounded-lg border border-amber-200/80 bg-amber-50/70 px-4 py-3.5 flex items-start gap-2.5 text-[13px] sm:text-xs text-amber-900">
              <Info size={15} className="text-amber-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Pentru a putea publica proprietatea pe portalurile imobiliare, trebuie mai întâi să
                fie mutată în statusul <strong className="font-semibold">Portofoliu</strong>.
              </p>
            </div>
          ) : (
            <>
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] sm:text-xs text-red-700 flex items-start justify-between gap-2 select-text">
                  <span className="break-words">{error}</span>
                  <button
                    type="button"
                    onClick={clearError}
                    className="p-0.5 rounded hover:bg-red-100 text-red-500 hover:text-red-700 shrink-0 cursor-pointer"
                    title="Închide mesajul de eroare"
                    aria-label="Închide mesajul de eroare"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              {loading && providers.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-6 text-[13px] sm:text-xs text-gray-500">
                  <Loader2 size={15} className="animate-spin text-brand-navy" />
                  <span>Se încarcă platformele de publicare...</span>
                </div>
              ) : visiblePortals.length === 0 ? (
                <div className="rounded-lg border border-dashed border-gray-200 bg-gray-50/70 px-4 py-5 flex flex-wrap items-center justify-between gap-2 text-[13px] sm:text-xs text-gray-500">
                  <span>Nicio platformă de publicare activă pentru agenție.</span>
                  <Link
                    to="/agency/admin/configurare/publicare"
                    className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-medium text-brand-navy hover:underline"
                  >
                    <Settings2 size={12} />
                    <span>Configurează platforme în Administrativ</span>
                  </Link>
                </div>
              ) : (
                visiblePortals.map((entry) => (
                  <MolPropertyPortalRow
                    key={entry.providerId}
                    mode="live"
                    entry={entry}
                    providerState={stateById.get(entry.providerId)}
                    publication={publications.find((p) => p.providerId === entry.providerId) || null}
                    validation={validations[entry.providerId]}
                    portalOptions={optionOverrides[entry.providerId]}
                    propertyDocVersion={effectiveDocVersion}
                    propertyUpdatedAt={effectiveUpdatedAt}
                    busy={busyProviderId === entry.providerId}
                    onChangeOption={handleOptionChange}
                    onRunAction={(providerId, action, opts) => void runAction(providerId, action, opts)}
                    onSaveExternalUrl={saveExternalUrl}
                    onFixIssue={onFixIssue}
                  />
                ))
              )}
            </>
          )}
        </div>
      </section>
    );
  }
);
LivePublishingContent.displayName = "LivePublishingContent";

export const OrgPropertyPublishingSection: React.FC<OrgPropertyPublishingSectionProps> = React.memo(
  (props) => {
    if (props.mode === "draft") {
      return <DraftPublishingContent {...props} />;
    }
    return <LivePublishingContent {...props} />;
  }
);

OrgPropertyPublishingSection.displayName = "OrgPropertyPublishingSection";
