import React, { useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  PauseCircle,
  Pencil,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { copyTextToClipboard } from "../../../utils/clipboardUtils";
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
  propertyDocVersion?: number | null;
  propertyUpdatedAt?: string | null;
  busy?: boolean;
  onToggleDraft?: (providerId: string, selected: boolean) => void;
  onChangeOption?: (providerId: string, optionKey: string, value: boolean) => void;
  onRunAction?: (
    providerId: string,
    action: "publish" | "pause" | "withdraw" | "sync-status",
    options?: Record<string, boolean>
  ) => void;
  onSaveExternalUrl?: (providerId: string, externalUrl: string | null) => Promise<boolean> | void;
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
    propertyDocVersion = null,
    propertyUpdatedAt = null,
    busy = false,
    onToggleDraft,
    onChangeOption,
    onRunAction,
    onSaveExternalUrl,
    onFixIssue,
  }) => {
    const [isEditingUrl, setIsEditingUrl] = useState(false);
    const [draftUrl, setDraftUrl] = useState("");
    const [copiedUrl, setCopiedUrl] = useState(false);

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

    const isUpdateAction = Boolean(publication?.externalListingId && status !== "withdrawn");
    const hasValidExternalUrl = Boolean(
      publication?.externalUrl && /^https?:\/\//i.test(publication.externalUrl)
    );
    const showPublishedUrlRow =
      mode === "live" && isReadyForAgency && (isUpdateAction || hasValidExternalUrl);

    const hasOptionChanges = (entry.publishOptions || []).some((opt) => {
      if (typeof publication?.providerMeta?.[opt.key] !== "boolean") return false;
      return Boolean(effectiveOptions[opt.key]) !== Boolean(publication.providerMeta[opt.key]);
    });

    const syncedVersion = Number(publication?.syncedVersion || 0);
    const currentVersion = Number(propertyDocVersion || 0);
    const hasPropertyChangesSincePublish =
      currentVersion > 0 && syncedVersion > 0
        ? currentVersion > syncedVersion
        : Boolean(
            propertyUpdatedAt &&
              publication?.lastSyncedAt &&
              Date.parse(propertyUpdatedAt) > Date.parse(publication.lastSyncedAt) + 1500
          );

    const needsResyncBecauseOfStatus =
      status === "paused" || status === "sync_error" || status === "rejected";
    const isUpdateDisabledNoChanges =
      isUpdateAction &&
      !needsResyncBecauseOfStatus &&
      !hasPropertyChangesSincePublish &&
      !hasOptionChanges;

    const handleCopyPublishedUrl = async () => {
      if (!publication?.externalUrl) return;
      const ok = await copyTextToClipboard(publication.externalUrl);
      if (!ok) {
        toast.error("Nu s-a putut copia linkul anunțului.");
        return;
      }
      setCopiedUrl(true);
      toast.success("Linkul anunțului a fost copiat.");
      window.setTimeout(() => setCopiedUrl(false), 1800);
    };

    const handleStartEditUrl = () => {
      setDraftUrl(publication?.externalUrl || "");
      setIsEditingUrl(true);
    };

    const handleSaveUrl = async () => {
      if (!onSaveExternalUrl) return;
      const trimmed = draftUrl.trim();
      const ok = await onSaveExternalUrl(entry.providerId, trimmed || null);
      if (ok !== false) {
        setIsEditingUrl(false);
      }
    };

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
                <span className="text-[13px] sm:text-xs font-semibold text-brand-navy">{entry.displayName}</span>
                {isComingSoon ? (
                  <span className="inline-flex items-center rounded-md border border-gray-200 bg-gray-100 px-2 py-0.5 text-[12px] sm:text-[10px] font-medium text-gray-500">
                    În curând
                  </span>
                ) : !isReadyForAgency ? (
                  <span className="inline-flex items-center rounded-md border border-gray-200 bg-gray-100 px-2 py-0.5 text-[12px] sm:text-[10px] font-medium text-gray-600">
                    {hasCredentials ? "Dezactivat în Admin" : "Neconfigurat în Admin"}
                  </span>
                ) : mode === "live" ? (
                  <MolPortalStatusBadge
                    status={status}
                    syncedVersion={publication?.syncedVersion}
                    submittedVersion={publication?.submittedVersion}
                  />
                ) : (
                  <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[12px] sm:text-[10px] font-medium text-emerald-700">
                    Conectat
                  </span>
                )}
              </div>
              <p className="text-[13px] sm:text-[11px] text-gray-500 truncate">
                {entry.partnerNetworkNote || entry.tagline}
              </p>
              {mode === "live" && publication?.externalListingId && (
                <p className="text-[12px] sm:text-[10px] text-gray-500 mt-0.5">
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
                      : "Activați și configurați platforma din Administrativ → Configurare → Publicare"
                  }
                />
              )
            ) : (
              isReadyForAgency && (
                <>
                  {hasValidExternalUrl && publication?.externalUrl && (
                    <a
                      href={publication.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-[40px] sm:h-7 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-[11px] text-brand-navy inline-flex items-center gap-1"
                      title={`Deschide anunțul publicat pe ${entry.displayName}`}
                    >
                      <ExternalLink size={12} />
                      <span>Vezi</span>
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={busy || isUpdateDisabledNoChanges}
                    onClick={() => onRunAction?.(entry.providerId, "publish", effectiveOptions)}
                    title={
                      isUpdateDisabledNoChanges
                        ? "Nu există modificări ale proprietății de la ultima publicare"
                        : undefined
                    }
                    className="h-[40px] sm:h-7 px-2.5 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {busy ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                    <span>{isUpdateAction ? "Actualizează" : "Publică"}</span>
                  </button>
                  {publication?.externalListingId && status === "published" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRunAction?.(entry.providerId, "pause")}
                      className="h-[40px] sm:h-7 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-[11px] text-gray-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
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
                        className="h-[40px] sm:h-7 px-2 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-[11px] text-gray-700 inline-flex items-center cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRunAction?.(entry.providerId, "withdraw")}
                        className="h-[40px] sm:h-7 px-2.5 rounded-md border border-red-200 bg-white hover:bg-red-50 text-[13px] sm:text-[11px] text-red-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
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

        {showPublishedUrlRow && (
          <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-[13px] sm:text-[11px]">
            {isEditingUrl ? (
              <div className="flex flex-1 flex-wrap items-center gap-1.5 min-w-0">
                <input
                  type="url"
                  value={draftUrl}
                  onChange={(e) => setDraftUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleSaveUrl();
                    } else if (e.key === "Escape") {
                      setIsEditingUrl(false);
                    }
                  }}
                  placeholder={`https://... (linkul anunțului pe ${entry.displayName})`}
                  className="flex-1 min-w-[200px] h-[40px] sm:h-7 px-2 rounded-md border border-gray-300 bg-white text-[13px] sm:text-[11px] text-gray-800 focus:outline-none focus:border-brand-navy"
                  autoFocus
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveUrl()}
                  className="h-[40px] sm:h-7 px-2.5 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Check size={11} />
                  <span>Salvează</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setIsEditingUrl(false)}
                  className="h-[40px] sm:h-7 px-2 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[13px] sm:text-[11px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <X size={11} />
                  <span>Anulează</span>
                </button>
              </div>
            ) : hasValidExternalUrl && publication?.externalUrl ? (
              <div className="flex flex-1 items-center gap-2 min-w-0">
                <span className="text-gray-500 shrink-0 font-medium">Link publicat:</span>
                <a
                  href={publication.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={publication.externalUrl}
                  className="inline-flex items-center gap-1 text-brand-navy hover:underline truncate min-w-0 font-mono text-[13px] sm:text-[11px]"
                >
                  <ExternalLink size={12} className="shrink-0 text-brand-navy" />
                  <span className="truncate">{publication.externalUrl}</span>
                </a>
                <div className="flex items-center gap-1 shrink-0 ml-auto">
                  <button
                    type="button"
                    onClick={() => void handleCopyPublishedUrl()}
                    title="Copiază linkul anunțului"
                    className="h-6 w-6 rounded border border-gray-200 bg-white hover:bg-gray-50 text-gray-500 hover:text-brand-navy inline-flex items-center justify-center cursor-pointer"
                  >
                    {copiedUrl ? (
                      <Check size={11} className="text-emerald-600" />
                    ) : (
                      <Copy size={11} />
                    )}
                  </button>
                  {onSaveExternalUrl && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleStartEditUrl}
                      title="Editează linkul anunțului"
                      className="h-6 w-6 rounded border border-gray-200 bg-white hover:bg-gray-50 text-gray-500 hover:text-brand-navy inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                    >
                      <Pencil size={11} />
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-between gap-2 min-w-0">
                <span className="text-gray-400 inline-flex items-center gap-1.5">
                  <Link2 size={12} className="shrink-0" />
                  <span>Link publicat indisponibil automat pe {entry.displayName}</span>
                </span>
                {onSaveExternalUrl && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleStartEditUrl}
                    className="h-6 px-2 rounded border border-gray-200 bg-white hover:bg-gray-50 text-brand-navy text-[13px] sm:text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <Pencil size={10} />
                    <span>Adaugă URL</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {showOptions && (
          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-gray-100">
            {(entry.publishOptions || []).map((opt) => (
              <label key={opt.key} className="inline-flex items-center gap-2 text-[13px] sm:text-xs text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(effectiveOptions[opt.key])}
                  onChange={(e) => onChangeOption?.(entry.providerId, opt.key, e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-gray-300 text-brand-navy focus:ring-brand-navy"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        )}

        {mode === "live" && publication?.lastError && !isStaleRejected && (
          <p className="text-[13px] sm:text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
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
