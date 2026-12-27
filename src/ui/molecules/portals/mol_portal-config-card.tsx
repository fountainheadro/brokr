import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Loader2,
  PlugZap,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type { PortalCatalogEntry } from "../../../core/portals/cfg_portal-catalog";
import type { AgencyPortalProviderState } from "../../../hooks/usePortalIntegrations";
import { AtmPortalBrandBadge } from "../../atoms/portals/atm_portal-brand-badge";
import { AtmPortalToggle } from "../../atoms/portals/atm_portal-toggle";

export interface MolPortalConfigCardProps {
  entry: PortalCatalogEntry;
  state?: AgencyPortalProviderState;
  busy?: boolean;
  onSaveCredentials: (providerId: string, credentials: Record<string, string>) => Promise<boolean>;
  onTestConnection: (
    providerId: string,
    overrideCredentials?: Record<string, string>
  ) => Promise<{ ok: boolean; message?: string; saved?: boolean }>;
  onToggleEnabled: (providerId: string, nextEnabled: boolean) => Promise<boolean>;
  onDisconnect: (providerId: string) => Promise<boolean>;
}

function buildInitialFormValues(
  entry: PortalCatalogEntry,
  state?: AgencyPortalProviderState
): Record<string, string> {
  const init: Record<string, string> = {};
  const savedSettings = state?.settings || {};
  for (const f of entry.credentialFields) {
    if (f.secret) {
      init[f.key] = "";
    } else if (savedSettings[f.key] !== undefined && savedSettings[f.key] !== null) {
      init[f.key] = String(savedSettings[f.key]);
    } else if (
      f.key === "username" &&
      savedSettings.accountEmail !== undefined &&
      savedSettings.accountEmail !== null
    ) {
      init[f.key] = String(savedSettings.accountEmail);
    } else if (
      f.key === "username" &&
      state?.accountLabel &&
      state.accountLabel !== entry.displayName
    ) {
      init[f.key] = state.accountLabel;
    } else if (f.key === "accountEmail" && state?.accountLabel?.includes("@")) {
      init[f.key] = state.accountLabel;
    } else if (f.type === "select" && f.options?.[0]?.value) {
      init[f.key] = f.options[0].value;
    } else {
      init[f.key] = "";
    }
  }
  return init;
}

export const MolPortalConfigCard: React.FC<MolPortalConfigCardProps> = React.memo(
  ({ entry, state, busy = false, onSaveCredentials, onTestConnection, onToggleEnabled, onDisconnect }) => {
    const isComingSoon = entry.status === "coming_soon";
    const hasCredentials = Boolean(state?.hasCredentials);
    const isEnabled = Boolean(state?.enabledForTenant);
    const [expanded, setExpanded] = useState(!hasCredentials && entry.providerId === "publi24_romimo");
    const [formValues, setFormValues] = useState<Record<string, string>>(() =>
      buildInitialFormValues(entry, state)
    );
    const lastHydratedKeyRef = useRef<string>("");

    useEffect(() => {
      const savedSettings = state?.settings || {};
      const hydrationKey = JSON.stringify({
        hasCredentials: Boolean(state?.hasCredentials),
        accountLabel: state?.accountLabel || "",
        settings: savedSettings,
      });
      if (hydrationKey === lastHydratedKeyRef.current) return;
      lastHydratedKeyRef.current = hydrationKey;

      setFormValues((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const f of entry.credentialFields) {
          if (f.secret) continue;
          const savedVal =
            savedSettings[f.key] !== undefined && savedSettings[f.key] !== null
              ? String(savedSettings[f.key])
              : f.key === "username" &&
                  savedSettings.accountEmail !== undefined &&
                  savedSettings.accountEmail !== null
                ? String(savedSettings.accountEmail)
                : f.key === "username" &&
                    state?.accountLabel &&
                    state.accountLabel !== entry.displayName
                  ? state.accountLabel
                  : f.key === "accountEmail" && state?.accountLabel?.includes("@")
                    ? state.accountLabel
                    : f.type === "select" && f.options?.[0]?.value
                      ? f.options[0].value
                      : "";
          if (next[f.key] !== savedVal) {
            next[f.key] = savedVal;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, [entry.credentialFields, state?.accountLabel, state?.hasCredentials, state?.settings]);

    const canSubmitCredentials = useMemo(() => {
      if (hasCredentials) {
        return Object.values(formValues).some((v) => String(v || "").trim().length > 0);
      }
      const requiredFields = entry.credentialFields.filter((f) => f.required);
      if (requiredFields.length > 0) {
        return requiredFields.every((f) => String(formValues[f.key] || "").trim().length > 0);
      }
      return Object.values(formValues).some((v) => String(v || "").trim().length > 0);
    }, [entry.credentialFields, formValues, hasCredentials]);

    const statusBadge = useMemo(() => {
      if (isComingSoon) return { label: "În curând", cls: "border-gray-200 bg-gray-50 text-gray-500" };
      if (!hasCredentials) return { label: "Neconfigurat", cls: "border-gray-200 bg-gray-50 text-gray-600" };
      if (state?.connectionStatus === "error" || state?.connectionStatus === "expired") {
        return { label: "Necesită verificare", cls: "border-red-200 bg-red-50 text-red-700" };
      }
      if (isEnabled) return { label: "Activ", cls: "border-emerald-200 bg-emerald-50 text-emerald-800" };
      return { label: "Configurat (Oprit)", cls: "border-amber-200 bg-amber-50 text-amber-800" };
    }, [hasCredentials, isComingSoon, isEnabled, state?.connectionStatus]);

    const handleSave = async (e: React.FormEvent) => {
      e.preventDefault();
      const secretKeys = new Set(
        entry.credentialFields.filter((f) => f.secret).map((f) => f.key)
      );
      const cleaned: Record<string, string> = {};
      for (const [k, v] of Object.entries(formValues)) {
        const trimmed = v.trim();
        if (secretKeys.has(k)) {
          if (trimmed) cleaned[k] = trimmed;
        } else {
          cleaned[k] = trimmed;
        }
      }
      const ok = await onSaveCredentials(entry.providerId, cleaned);
      if (ok) {
        setFormValues((prev) => {
          const next = { ...prev };
          for (const f of entry.credentialFields) {
            if (f.secret) next[f.key] = "";
          }
          return next;
        });
      }
    };

    return (
      <div className="rounded-xl border border-gray-200 bg-white overflow-hidden transition-shadow hover:shadow-sm">
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <AtmPortalBrandBadge entry={entry} />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-title text-[16px] sm:text-[14px] font-semibold text-brand-navy">
                  {entry.displayName}
                </h3>
                <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[13px] sm:text-[11px] font-medium ${statusBadge.cls}`}>
                  {statusBadge.label}
                </span>
              </div>
              <p className="text-[13px] sm:text-xs text-gray-600 leading-relaxed">{entry.tagline}</p>
              {state?.accountLabel && hasCredentials && (
                <p className="text-[13px] sm:text-[11px] text-gray-500 flex items-center gap-1.5">
                  <ShieldCheck size={12} className="text-emerald-600 shrink-0" />
                  <span>Cont conectat: <strong className="font-medium text-gray-700">{state.accountLabel}</strong></span>
                </p>
              )}
              {state?.lastError && (
                <p className="text-[13px] sm:text-[11px] text-red-700">{state.lastError}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
            {!isComingSoon && (
              <>
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  aria-expanded={expanded}
                  className="h-[44px] sm:h-8 px-3 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-xs font-medium text-brand-navy inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <KeyRound size={13} />
                  <span>{hasCredentials ? "Setări cont" : "Configurează"}</span>
                  {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>

                <div className="flex items-center gap-2 pl-2 border-l border-gray-200">
                  <span className="text-[13px] sm:text-[11px] font-medium text-gray-500">
                    {isEnabled ? "ON" : "OFF"}
                  </span>
                  <AtmPortalToggle
                    checked={isEnabled}
                    disabled={!isEnabled && !hasCredentials}
                    loading={busy}
                    onChange={(next) => void onToggleEnabled(entry.providerId, next)}
                    ariaLabel={`Activează sau dezactivează ${entry.displayName}`}
                    title={
                      hasCredentials || isEnabled
                        ? isEnabled
                          ? "Dezactivează platforma pentru agenție"
                          : "Activează platforma pentru agenție"
                        : "Salvați datele de conectare înainte de a activa platforma"
                    }
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {!isComingSoon && expanded && (
          <form onSubmit={handleSave} className="border-t border-gray-100 bg-gray-50/70 px-4 sm:px-5 py-4 space-y-4">
            {entry.partnerNetworkNote && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-[13px] sm:text-xs text-amber-900">
                {entry.partnerNetworkNote}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {entry.credentialFields.map((field) => {
                const hasExplicitSecretFlag =
                  state?.settings && `__has_${field.key}` in state.settings;
                const isSecretSaved =
                  Boolean(field.secret) &&
                  hasCredentials &&
                  (hasExplicitSecretFlag ? Boolean(state?.settings?.[`__has_${field.key}`]) : true);
                return (
                  <div key={field.key} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-[13px] sm:text-xs font-medium text-gray-700">
                        {field.label}
                        {field.required && <span className="text-red-500 ml-0.5">*</span>}
                      </label>
                      {isSecretSaved && (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[12px] sm:text-[10px] font-medium text-emerald-700">
                          <ShieldCheck size={10} />
                          <span>Salvat criptat</span>
                        </span>
                      )}
                    </div>
                    {field.type === "select" ? (
                      <select
                        value={formValues[field.key] || ""}
                        onChange={(e) => setFormValues((p) => ({ ...p, [field.key]: e.target.value }))}
                        className="w-full h-[48px] sm:h-9 rounded-lg border border-gray-300 bg-white px-3 text-[13px] sm:text-xs text-gray-800 focus:border-brand-navy focus:outline-none"
                      >
                        {(field.options || []).map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={field.type}
                        autoComplete="off"
                        value={formValues[field.key] || ""}
                        onChange={(e) => setFormValues((p) => ({ ...p, [field.key]: e.target.value }))}
                        placeholder={
                          isSecretSaved
                            ? "•••••••••••••••• (salvat criptat — lăsați gol pentru a păstra)"
                            : field.placeholder
                        }
                        className="w-full h-[48px] sm:h-9 rounded-lg border border-gray-300 bg-white px-3 text-[13px] sm:text-xs text-gray-800 focus:border-brand-navy focus:outline-none"
                      />
                    )}
                    {field.helperText && (
                      <p className="text-[13px] sm:text-[11px] text-gray-500">{field.helperText}</p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-200/70">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={busy || !canSubmitCredentials}
                  className="h-[44px] sm:h-8 px-3.5 rounded-lg bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {busy ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                  <span>{hasCredentials ? "Actualizează datele" : "Salvează datele contului"}</span>
                </button>

                <button
                  type="button"
                  disabled={busy || (!hasCredentials && !canSubmitCredentials)}
                  onClick={async () => {
                    const res = await onTestConnection(entry.providerId, formValues);
                    if (res.ok && res.saved) {
                      setFormValues((prev) => {
                        const next = { ...prev };
                        for (const f of entry.credentialFields) {
                          if (f.secret) next[f.key] = "";
                        }
                        return next;
                      });
                    }
                  }}
                  className="h-[44px] sm:h-8 px-3 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-[13px] sm:text-xs font-medium text-brand-navy inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <PlugZap size={13} />
                  <span>Testează conexiunea</span>
                </button>
              </div>

              {hasCredentials && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const ok = await onDisconnect(entry.providerId);
                    if (ok) setFormValues(buildInitialFormValues(entry, undefined));
                  }}
                  className="h-[44px] sm:h-8 px-3 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-[13px] sm:text-xs font-medium text-red-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 size={13} />
                  <span>Deconectează contul</span>
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    );
  }
);

MolPortalConfigCard.displayName = "MolPortalConfigCard";
