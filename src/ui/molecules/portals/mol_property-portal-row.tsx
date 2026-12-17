import React from "react";
import {
  ExternalLink,
  Loader2,
  PauseCircle,
  RefreshCw,
  Send,
  Trash2,
} from "lucide-react";
import type { PortalCatalogEntry } from "../../../core/portals/cfg_portal-catalog";
import type {
  PortalPublicationRecord,
  PortalValidationIssue,
  PortalValidationResult,
} from "../../../core/portals/typ_portal-provider";
import type { PropertyPortalProviderState } from "../../../hooks/usePortalIntegrations";
import { AtmPortalBrandBadge } from "../../atoms/portals/atm_portal-brand-badge";
import { AtmPortalToggle } from "../../atoms/portals/atm_portal-toggle";
import { MolPortalStatusBadge } from "../common/mol_portal-status-badge";
import { MolPortalValidationChecklist } from "../common/mol_portal-validation-checklist";

export interface MolPropertyPortalRowProps {
  mode: "draft" | "live";
  entry: PortalCatalogEntry;
  providerState?: PropertyPortalProviderState;
  publication?: PortalPublicationRecord | null;
  validation?: PortalValidationResult;
  selectedInDraft?: boolean;
  portalOptions?: Record<string, boolean>;
  busy?: boolean;
  onToggleDraft?: (providerId: string, selected: boolean) => void;
  onChangeOption?: (providerId: string, optionKey: string, value: boolean) => void;
  onRunAction?: (
    providerId: string,
    action: "publish" | "pause" | "withdraw" | "sync-status",
    options?: Record<string, boolean>
  ) => void;
  onFixIssue?: (issue: PortalValidationIssue) => void;
}

export const MolPropertyPortalRow: React.FC<MolPropertyPortalRowProps> = React.memo(
  ({
    mode,
    entry,
    providerState,
    publication,
    validation,
    selectedInDraft = false,
    portalOptions = {},
    busy = false,
    onToggleDraft,
    onChangeOption,
    onRunAction,
    onFixIssue,
  }) => {
    const isComingSoon = entry.status === "coming_soon";
    const isEnabled = Boolean(providerState?.enabledForTenant);
    const hasCredentials = Boolean(providerState?.hasCredentials);
    const isReadyForAgency = !isComingSoon && isEnabled && hasCredentials;
    const isStaleRejected =
      publication?.status === "rejected" &&
      publication?.lastErrorCode === "PREFLIGHT_VALIDATION_FAILED" &&
      Boolean(validation?.valid);
    const status = isStaleRejected
      ? "ready"
      : publication?.status || (validation?.valid ? "ready" : "not_published");
    const serverPublishIssues = (publication?.validationErrors || []).filter((i) => {
      if (i.code === "PICTURES_PARTIALLY_SKIPPED" || i.code === "PICTURES_UNREACHABLE") {
        return true;
      }
      return publication?.status === "rejected" && !isStaleRejected;
    });
    const baseIssues = validation ? validation.issues : publication?.validationErrors || [];
    const issues = [
      ...baseIssues,
      ...serverPublishIssues.filter(
        (sw) => !baseIssues.some((bi) => bi.code === sw.code && bi.message === sw.message)
      ),
    ];

    const effectiveOptions = React.useMemo(() => {
      const out: Record<string, boolean> = {};
      for (const opt of entry.publishOptions || []) {
        out[opt.key] =
          typeof portalOptions[opt.key] === "boolean"
            ? portalOptions[opt.key]
            : typeof publication?.providerMeta?.[opt.key] === "boolean"
              ? Boolean(publication.providerMeta[opt.key])
              : opt.defaultValue;
      }
      return out;
    }, [entry.publishOptions, portalOptions, publication?.providerMeta]);

    const showOptions =
      isReadyForAgency &&
      (entry.publishOptions?.length || 0) > 0 &&
      (mode === "live" || selectedInDraft);

    return (
      <div
        className={`rounded-lg border p-3.5 space-y-2.5 transition-colors ${
          isReadyForAgency
            ? "border-gray-200 bg-white"
            : "border-gray-200/80 bg-gray-50/70"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AtmPortalBrandBadge entry={entry} size="sm" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#051D35]">{entry.displayName}</span>
                {isComingSoon ? (
                  <span className="inline-flex items-center rounded-md border border-gray-200 bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-500">
                    În curând
                  </span>
                ) : !isReadyForAgency ? (
                  <span className="inline-flex items-center rounded-md border border-gray-200 bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600">
                    {hasCredentials ? "Dezactivat în Admin" : "Neconfigurat în Admin"}
                  </span>
                ) : mode === "live" ? (
                  <MolPortalStatusBadge
                    status={status}
                    syncedVersion={publication?.syncedVersion}
                    submittedVersion={publication?.submittedVersion}
                  />
                ) : (
                  <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                    Conectat
                  </span>
                )}
              </div>
              <p className="text-[11px] text-gray-500 truncate">
                {entry.partnerNetworkNote || entry.tagline}
              </p>
              {mode === "live" && publication?.externalListingId && (
                <p className="text-[10px] text-gray-500 mt-0.5">
                  ID extern: <span className="font-mono">{publication.externalListingId}</span>
                  {typeof publication.providerMeta?.picturesSentCount === "number"
                    ? ` · ${publication.providerMeta.picturesSentCount} poze`
                    : ""}
                  {publication.lastSyncedAt
                    ? ` · Sincronizat ${new Date(publication.lastSyncedAt).toLocaleString("ro-RO")}`
                    : ""}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {mode === "draft" ? (
              !isComingSoon && (
                <AtmPortalToggle
                  checked={selectedInDraft && isReadyForAgency}
                  disabled={!isReadyForAgency}
                  onChange={(next) => onToggleDraft?.(entry.providerId, next)}
                  ariaLabel={`Publică automat pe ${entry.displayName}`}
                  title={
                    isReadyForAgency
                      ? "Publică automat pe această platformă la salvarea proprietății"
                      : "Activați și configurați platforma din Administrare → Publicare"
                  }
                />
              )
            ) : (
              isReadyForAgency && (
                <>
                  {publication?.externalUrl && /^https?:\/\//i.test(publication.externalUrl) && (
                    <a
                      href={publication.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-7 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[11px] text-[#051D35] inline-flex items-center gap-1"
                    >
                      <ExternalLink size={12} />
                      <span>Vezi</span>
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRunAction?.(entry.providerId, "publish", effectiveOptions)}
                    className="h-7 px-2.5 rounded-md bg-[#051D35] hover:bg-[#0a2b4a] text-white text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {busy ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                    <span>{publication?.externalListingId && status !== "withdrawn" ? "Actualizează" : "Publică"}</span>
                  </button>
                  {publication?.externalListingId && status === "published" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRunAction?.(entry.providerId, "pause")}
                      className="h-7 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[11px] text-gray-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <PauseCircle size={12} />
                      <span>Pauză</span>
                    </button>
                  )}
                  {publication?.externalListingId && status !== "withdrawn" && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRunAction?.(entry.providerId, "sync-status")}
                        title="Sincronizează statusul din portal"
                        className="h-7 px-2 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[11px] text-gray-700 inline-flex items-center cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRunAction?.(entry.providerId, "withdraw")}
                        className="h-7 px-2.5 rounded-md border border-red-200 bg-white hover:bg-red-50 text-[11px] text-red-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 size={12} />
                        <span>Retrage</span>
                      </button>
                    </>
                  )}
                </>
              )
            )}
          </div>
        </div>

        {showOptions && (
          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-gray-100">
            {(entry.publishOptions || []).map((opt) => (
              <label key={opt.key} className="inline-flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(effectiveOptions[opt.key])}
                  onChange={(e) => onChangeOption?.(entry.providerId, opt.key, e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-gray-300 text-[#051D35] focus:ring-[#051D35]"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        )}

        {mode === "live" && publication?.lastError && !isStaleRejected && (
          <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
            {publication.lastError}
          </p>
        )}

        {mode === "live" && isReadyForAgency && (validation || issues.length > 0) && (
          <MolPortalValidationChecklist
            issues={issues}
            providerName={entry.displayName}
            onFixIssue={onFixIssue}
            compact
          />
        )}
      </div>
    );
  }
);

MolPropertyPortalRow.displayName = "MolPropertyPortalRow";
