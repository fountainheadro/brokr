import { useCallback, useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { getApiAuthHeaders, safeParseJsonResponse } from "../lib/apiAuth";
import type {
  PortalConnectionStatus,
  PortalProviderDescriptor,
  PortalPublicationRecord,
  PortalValidationResult,
} from "../core/portals/typ_portal-provider";

export interface AgencyPortalProviderState extends PortalProviderDescriptor {
  enabledByPlatform?: boolean;
  enabledForTenant: boolean;
  hasCredentials: boolean;
  connectionStatus: PortalConnectionStatus;
  accountLabel: string | null;
  lastTestedAt: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  settings?: Record<string, string | number | boolean>;
}

export interface PropertyPortalProviderState extends PortalProviderDescriptor {
  enabledByPlatform?: boolean;
  enabledForTenant: boolean;
  hasCredentials: boolean;
  connectionStatus: PortalConnectionStatus;
  accountLabel: string | null;
}

export function useAgencyPortalIntegrations() {
  const [loading, setLoading] = useState(true);
  const [busyProviderId, setBusyProviderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<AgencyPortalProviderState[]>([]);
  const [enabledProviders, setEnabledProviders] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = await getApiAuthHeaders();
      const res = await fetch("/api/portals/providers", { headers });
      const json = await safeParseJsonResponse<any>(
        res,
        "Nu s-au putut încărca platformele de publicare."
      );
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || "Nu s-au putut încărca platformele de publicare.");
      }
      const list = (json.data?.providers || []) as AgencyPortalProviderState[];
      setProviders(list.filter((p) => p.integrationMode !== "mock"));
      setEnabledProviders(Array.isArray(json.data?.enabledProviders) ? json.data.enabledProviders : []);
    } catch (err: any) {
      setError(err?.message || "Eroare la încărcarea platformelor de publicare.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveCredentials = useCallback(
    async (
      providerId: string,
      credentials: Record<string, string>,
      accountLabel?: string
    ): Promise<boolean> => {
      setBusyProviderId(providerId);
      try {
        const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
        const res = await fetch(`/api/portals/connections/${encodeURIComponent(providerId)}`, {
          method: "PUT",
          headers,
          body: JSON.stringify({ credentials, ...(accountLabel ? { accountLabel } : {}) }),
        });
        const json = await safeParseJsonResponse<any>(
          res,
          "Salvarea datelor de conectare a eșuat."
        );
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message || "Salvarea datelor de conectare a eșuat.");
        }
        toast.success("Datele de conectare au fost salvate criptat.");
        await load();
        return true;
      } catch (err: any) {
        toast.error(err?.message || "Nu s-au putut salva datele de conectare.");
        return false;
      } finally {
        setBusyProviderId(null);
      }
    },
    [load]
  );

  const testConnection = useCallback(
    async (
      providerId: string,
      overrideCredentials?: Record<string, string>
    ): Promise<{ ok: boolean; message?: string; saved?: boolean }> => {
      setBusyProviderId(providerId);
      try {
        const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
        const cleanedOverrides: Record<string, string> = {};
        if (overrideCredentials) {
          for (const [key, val] of Object.entries(overrideCredentials)) {
            const trimmed = String(val || "").trim();
            if (trimmed.length > 0) cleanedOverrides[key] = trimmed;
          }
        }
        const hasOverrides = Object.keys(cleanedOverrides).length > 0;
        const res = await fetch(`/api/portals/connections/${encodeURIComponent(providerId)}/test`, {
          method: "POST",
          headers,
          body: JSON.stringify(hasOverrides ? { credentials: cleanedOverrides } : {}),
        });
        const json = await safeParseJsonResponse<any>(res, "Testul de conexiune a eșuat.");
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message || "Testul de conexiune a eșuat.");
        }
        const ok = Boolean(json.data?.ok);
        const saved = Boolean(json.data?.saved);
        const message = String(json.data?.message || (ok ? "Conexiune validată." : "Conexiune eșuată."));
        if (ok) toast.success(message);
        else toast.error(message);
        await load();
        return { ok, message, saved };
      } catch (err: any) {
        const msg = err?.message || "Nu s-a putut testa conexiunea.";
        toast.error(msg);
        return { ok: false, message: msg, saved: false };
      } finally {
        setBusyProviderId(null);
      }
    },
    [load]
  );

  const toggleEnabled = useCallback(
    async (providerId: string, nextEnabled: boolean): Promise<boolean> => {
      setBusyProviderId(providerId);
      try {
        const realEnabled = enabledProviders.filter((id) => id !== "mock_portal");
        const nextList = nextEnabled
          ? Array.from(new Set([...realEnabled, providerId]))
          : realEnabled.filter((id) => id !== providerId);
        const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
        const res = await fetch("/api/portals/settings", {
          method: "PUT",
          headers,
          body: JSON.stringify({ enabledProviders: nextList }),
        });
        const json = await safeParseJsonResponse<any>(
          res,
          "Nu s-a putut actualiza starea platformei."
        );
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message || "Nu s-a putut actualiza starea platformei.");
        }
        toast.success(nextEnabled ? "Platforma a fost activată." : "Platforma a fost dezactivată.");
        await load();
        return true;
      } catch (err: any) {
        toast.error(err?.message || "Nu s-a putut schimba starea platformei.");
        return false;
      } finally {
        setBusyProviderId(null);
      }
    },
    [enabledProviders, load]
  );

  const disconnect = useCallback(
    async (providerId: string): Promise<boolean> => {
      setBusyProviderId(providerId);
      try {
        const headers = await getApiAuthHeaders();
        const res = await fetch(`/api/portals/connections/${encodeURIComponent(providerId)}`, {
          method: "DELETE",
          headers,
        });
        const json = await safeParseJsonResponse<any>(res, "Deconectarea platformei a eșuat.");
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message || "Deconectarea platformei a eșuat.");
        }
        toast.success("Contul a fost deconectat și platforma a fost dezactivată.");
        await load();
        return true;
      } catch (err: any) {
        toast.error(err?.message || "Nu s-a putut deconecta platforma.");
        return false;
      } finally {
        setBusyProviderId(null);
      }
    },
    [load]
  );

  return {
    loading,
    busyProviderId,
    error,
    providers,
    enabledProviders,
    reload: load,
    saveCredentials,
    testConnection,
    toggleEnabled,
    disconnect,
  };
}

export function usePropertyPortalPublishing(propertyId?: string, refreshKey?: number) {
  const [loading, setLoading] = useState(false);
  const [busyProviderId, setBusyProviderId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [providers, setProviders] = useState<PropertyPortalProviderState[]>([]);
  const [publications, setPublications] = useState<PortalPublicationRecord[]>([]);
  const [validations, setValidations] = useState<Record<string, PortalValidationResult>>({});

  const load = useCallback(
    async (opts?: { clearActionError?: boolean }) => {
      if (!propertyId) return;
      setLoading(true);
      setLoadError(null);
      if (opts?.clearActionError) {
        setActionError(null);
      }
      try {
        const headers = await getApiAuthHeaders();
        const res = await fetch(
          `/api/portals/properties/${encodeURIComponent(propertyId)}/publications`,
          { headers }
        );
        const json = await safeParseJsonResponse<any>(
          res,
          "Nu s-au putut încărca statusurile de publicare."
        );
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message || "Nu s-au putut încărca statusurile de publicare.");
        }
        const all = (json.data?.allProviders || json.data?.providers || []) as PropertyPortalProviderState[];
        setProviders(all.filter((p) => p.integrationMode !== "mock"));
        setPublications(Array.isArray(json.data?.publications) ? json.data.publications : []);
        setValidations(json.data?.validations || {});
      } catch (err: any) {
        setLoadError(err?.message || "Eroare la încărcarea statusului portalurilor.");
      } finally {
        setLoading(false);
      }
    },
    [propertyId]
  );

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const clearError = useCallback(() => {
    setActionError(null);
    setLoadError(null);
  }, []);

  const runAction = useCallback(
    async (
      providerId: string,
      action: "publish" | "pause" | "withdraw" | "sync-status",
      options?: Record<string, boolean>
    ) => {
      if (!propertyId) return;
      setBusyProviderId(providerId);
      setActionError(null);
      try {
        const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
        const res = await fetch(
          `/api/portals/properties/${encodeURIComponent(propertyId)}/${action}`,
          {
            method: "POST",
            headers,
            body: JSON.stringify({ providerId, ...(options ? { options } : {}) }),
          }
        );
        const json = await safeParseJsonResponse<any>(res, "Acțiunea pe portal a eșuat.");
        if (!res.ok && res.status !== 422) {
          throw new Error(json?.error?.message || "Acțiunea pe portal a eșuat.");
        }
        const pub = json?.data?.publication as PortalPublicationRecord | undefined;
        if (res.status === 422 || pub?.status === "rejected") {
          const msg = pub?.lastError || "Verificați câmpurile obligatorii înainte de publicare.";
          setActionError(msg);
          toast.error(msg, { duration: 8000 });
        } else if (pub?.status === "sync_error") {
          const msg = pub?.lastError || "Eroare la sincronizarea cu portalul.";
          setActionError(msg);
          toast.error(msg, { duration: 8000 });
        } else if (action === "publish") {
          toast.success(
            pub?.status === "published"
              ? "Anunțul a fost publicat / actualizat cu succes."
              : "Cererea de publicare a fost trimisă."
          );
        } else if (action === "pause") {
          toast.success("Anunțul a fost pus pe pauză.");
        } else if (action === "withdraw") {
          toast.success("Anunțul a fost retras de pe portal.");
        } else {
          toast.success("Statusul a fost sincronizat.");
        }
        await load();
      } catch (err: any) {
        const msg = err?.message || "Nu s-a putut executa acțiunea pe portal.";
        setActionError(msg);
        toast.error(msg, { duration: 8000 });
        await load();
      } finally {
        setBusyProviderId(null);
      }
    },
    [propertyId, load]
  );

  return {
    loading,
    busyProviderId,
    error: actionError || loadError,
    clearError,
    providers,
    publications,
    validations,
    reload: () => load({ clearActionError: true }),
    runAction,
  };
}
