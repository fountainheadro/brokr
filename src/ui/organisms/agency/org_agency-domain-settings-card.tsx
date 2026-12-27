import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Globe,
  CheckCircle2,
  Clock,
  AlertCircle,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  Loader2,
  Save,
  ExternalLink,
} from "lucide-react";
import { useAuth } from "../../../core/auth/ctx_auth";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import type { AgencyDomainSummary } from "../../../core/tenancy/svc_domain-verification";
import {
  getWorkspaceSubdomainHeaders,
  setActiveWorkspaceSubdomain,
} from "../../../core/tenancy/svc_workspace-subdomain";

type SubdomainCheckState = "idle" | "checking" | "available" | "unavailable";

export const OrgAgencyDomainSettingsCard: React.FC = () => {
  const { user } = useAuth();
  const { tenant, refreshTenant } = useTenantContext();

  const [summary, setSummary] = useState<AgencyDomainSummary | null>(null);
  const [subdomainInput, setSubdomainInput] = useState<string>("");
  const [subdomainCheckState, setSubdomainCheckState] = useState<SubdomainCheckState>("idle");
  const [subdomainInlineError, setSubdomainInlineError] = useState<string | null>(null);
  const [isSavingSubdomain, setIsSavingSubdomain] = useState<boolean>(false);
  const [customDomainInput, setCustomDomainInput] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const checkSeqRef = useRef<number>(0);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const buildHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...getWorkspaceSubdomainHeaders(),
    };
    if (user) {
      const token = await user.getIdToken();
      headers.Authorization = `Bearer ${token}`;
    }
    const previewToken =
      typeof window !== "undefined" ? localStorage.getItem("brokr_preview_token") : null;
    if (previewToken) {
      headers["x-preview-token"] = previewToken;
    }
    return headers;
  }, [user]);

  const loadDomainSummary = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const headers = await buildHeaders();
      const res = await fetch("/api/tenant/domain", { headers });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setSummary(json.data);
        setSubdomainInput(json.data?.subdomain || "");
        setSubdomainInlineError(null);
        setSubdomainCheckState("idle");
        setCustomDomainInput(json.data?.customDomain || "");
      } else {
        setError(json?.error?.message || "Nu s-au putut încărca setările de domeniu.");
      }
    } catch (err: any) {
      setError(err?.message || "Eroare de conexiune la încărcarea setărilor de domeniu.");
    } finally {
      setIsLoading(false);
    }
  }, [buildHeaders]);

  useEffect(() => {
    if (!user) return;
    loadDomainSummary();
  }, [user, tenant?.id, loadDomainSummary]);

  // Live debounced uniqueness check across all agencies whenever admin edits the subdomain
  useEffect(() => {
    if (!user || !summary) return;
    const candidate = subdomainInput.trim().toLowerCase();
    const current = (summary.subdomain || "").trim().toLowerCase();

    if (!candidate) {
      setSubdomainCheckState("unavailable");
      setSubdomainInlineError("Introduceți un subdomeniu valid (3–32 caractere: litere mici, cifre și cratimă).");
      return;
    }

    if (candidate === current) {
      setSubdomainCheckState("idle");
      setSubdomainInlineError(null);
      return;
    }

    const seq = ++checkSeqRef.current;
    setSubdomainCheckState("checking");
    setSubdomainInlineError(null);

    const timer = setTimeout(async () => {
      try {
        const headers = await buildHeaders();
        const res = await fetch(
          `/api/tenant/domain/subdomain/check?subdomain=${encodeURIComponent(candidate)}`,
          { headers, cache: "no-store" }
        );
        if (seq !== checkSeqRef.current) return;
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.success && json.data) {
          if (json.data.available) {
            setSubdomainCheckState("available");
            setSubdomainInlineError(null);
          } else {
            setSubdomainCheckState("unavailable");
            setSubdomainInlineError(
              json.data.reason || "Acest subdomeniu este deja folosit de o altă agenție."
            );
          }
        } else {
          setSubdomainCheckState("unavailable");
          setSubdomainInlineError(
            json?.error?.message || "Nu s-a putut verifica disponibilitatea subdomeniului."
          );
        }
      } catch {
        if (seq !== checkSeqRef.current) return;
        setSubdomainCheckState("idle");
      }
    }, 320);

    return () => clearTimeout(timer);
  }, [subdomainInput, summary, user, buildHeaders]);

  async function handleCopy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(
        () => setCopiedKey((prev) => (prev === key ? null : prev)),
        2000
      );
    } catch {
      // Ignore clipboard failures in restricted iframes
    }
  }

  async function handleSaveSubdomain(e: React.FormEvent) {
    e.preventDefault();
    if (!summary) return;

    const candidate = subdomainInput.trim().toLowerCase();
    if (!candidate) {
      setSubdomainInlineError("Introduceți un subdomeniu valid.");
      setSubdomainCheckState("unavailable");
      return;
    }

    setIsSavingSubdomain(true);
    setError(null);
    setSuccessMsg(null);
    setSubdomainInlineError(null);

    try {
      const headers = await buildHeaders();
      const res = await fetch("/api/tenant/domain/subdomain", {
        method: "PUT",
        headers,
        body: JSON.stringify({ subdomain: candidate }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        const msg =
          json?.error?.message || "Acest subdomeniu este deja folosit de o altă agenție.";
        setSubdomainInlineError(msg);
        setSubdomainCheckState("unavailable");
        return;
      }

      const nextSummary: AgencyDomainSummary = json.data;
      setSummary(nextSummary);
      setSubdomainInput(nextSummary.subdomain);
      setSubdomainCheckState("idle");
      setSubdomainInlineError(null);
      setActiveWorkspaceSubdomain(nextSummary.subdomain);
      setSuccessMsg(
        `Subdomeniul platformei a fost actualizat la „${nextSummary.subdomain}”. Adresa activă a agenției este gata de utilizare.`
      );
      await refreshTenant();
    } catch (err: any) {
      setSubdomainInlineError(err?.message || "Eroare la salvarea subdomeniului.");
      setSubdomainCheckState("unavailable");
    } finally {
      setIsSavingSubdomain(false);
    }
  }

  async function handleSaveCustomDomain(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const headers = await buildHeaders();
      const res = await fetch("/api/tenant/domain/custom", {
        method: "PUT",
        headers,
        body: JSON.stringify({
          customDomain: customDomainInput.trim() || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Nu s-a putut salva domeniul personalizat.");
      }
      setSummary(json.data);
      setCustomDomainInput(json.data?.customDomain || "");
      setSuccessMsg(
        json.data?.customDomain
          ? "Domeniul personalizat a fost salvat. Adăugați înregistrările DNS de mai jos și apăsați Verifică DNS."
          : "Domeniul personalizat a fost eliminat."
      );
      await refreshTenant();
    } catch (err: any) {
      setError(err?.message || "Eroare la salvarea domeniului.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRemoveCustomDomain() {
    setIsSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const headers = await buildHeaders();
      const res = await fetch("/api/tenant/domain/custom", {
        method: "PUT",
        headers,
        body: JSON.stringify({ customDomain: null }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Nu s-a putut elimina domeniul personalizat.");
      }
      setSummary(json.data);
      setCustomDomainInput("");
      setSuccessMsg("Domeniul personalizat a fost eliminat.");
      await refreshTenant();
    } catch (err: any) {
      setError(err?.message || "Eroare la eliminarea domeniului.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleVerifyDns() {
    setIsVerifying(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const headers = await buildHeaders();
      const res = await fetch("/api/tenant/domain/verify", {
        method: "POST",
        headers,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Eroare la verificarea DNS.");
      }
      const nextSummary: AgencyDomainSummary = json.data?.summary;
      if (nextSummary) {
        setSummary(nextSummary);
      }
      if (json.data?.check?.verified) {
        setSuccessMsg("Domeniul a fost verificat cu succes prin DNS și este activ pentru rutare.");
        await refreshTenant();
      } else {
        setError(
          json.data?.check?.errorMessage ||
            "Înregistrările DNS nu au fost încă propagate. Reîncercați în câteva minute."
        );
      }
    } catch (err: any) {
      setError(err?.message || "Eroare la verificarea DNS.");
    } finally {
      setIsVerifying(false);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
      {/* Header */}
      <div className="px-5 py-3.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy text-brand-gold flex items-center justify-center shrink-0">
            <Globe size={14} />
          </div>
          <div className="min-w-0">
            <h2 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
              Domeniu & Subdomeniu Dedicat
            </h2>
            <p className="text-[13px] sm:text-[11px] text-gray-500 truncate">
              Adresa web dedicată a agenției și conectarea unui domeniu personalizat prin DNS.
            </p>
          </div>
        </div>
        {summary?.customDomain && (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 leading-snug rounded text-[13px] sm:text-[11px] font-medium border shrink-0 ${
              summary.customDomainStatus === "verified"
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : summary.customDomainStatus === "error"
                  ? "bg-rose-50 text-rose-700 border-rose-200"
                  : "bg-amber-50 text-amber-700 border-amber-200"
            }`}
          >
            {summary.customDomainStatus === "verified" ? (
              <CheckCircle2 size={11} />
            ) : summary.customDomainStatus === "error" ? (
              <AlertCircle size={11} />
            ) : (
              <Clock size={11} />
            )}
            <span>
              {summary.customDomainStatus === "verified"
                ? "Domeniu verificat"
                : summary.customDomainStatus === "error"
                  ? "DNS neverificat"
                  : "În așteptare DNS"}
            </span>
          </span>
        )}
      </div>

      <div className="p-5 space-y-5 text-[13px] sm:text-xs">
        {isLoading ? (
          <div className="py-6 text-center text-gray-400">Se încarcă configurația de domeniu...</div>
        ) : (
          <>
            {error && (
              <div className="flex items-start gap-2 text-[13px] sm:text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2.5">
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="flex items-start gap-2 text-[13px] sm:text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5">
                <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-emerald-600" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Editable Platform Subdomain + Guaranteed Working Active Link */}
            {summary && (() => {
              const normalizedDraft = subdomainInput.trim().toLowerCase();
              const isUnchanged = normalizedDraft === (summary.subdomain || "").trim().toLowerCase();
              const canSaveSubdomain =
                !isSavingSubdomain &&
                !isUnchanged &&
                Boolean(normalizedDraft) &&
                subdomainCheckState !== "checking" &&
                subdomainCheckState !== "unavailable" &&
                !subdomainInlineError;

              const workingUrl = summary.activeSubdomainUrl || summary.subdomainUrl;

              return (
                <form onSubmit={handleSaveSubdomain} className="space-y-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="agency-platform-subdomain-input"
                      className="font-semibold text-gray-700 block"
                    >
                      Subdomeniu Platformă (Activ Implicit)
                    </label>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <div
                        className={`flex-1 h-[48px] sm:h-9 bg-gray-50 border rounded-md flex items-center overflow-hidden transition-colors focus-within:bg-white ${
                          subdomainInlineError
                            ? "border-rose-400 focus-within:border-rose-500"
                            : subdomainCheckState === "available"
                              ? "border-emerald-400 focus-within:border-emerald-500"
                              : "border-gray-200 focus-within:border-brand-gold"
                        }`}
                      >
                        <input
                          id="agency-platform-subdomain-input"
                          type="text"
                          value={subdomainInput}
                          onChange={(e) => setSubdomainInput(e.target.value.toLowerCase())}
                          placeholder="agentia-ta"
                          autoComplete="off"
                          spellCheck={false}
                          aria-invalid={Boolean(subdomainInlineError)}
                          aria-describedby={
                            subdomainInlineError ? "agency-subdomain-inline-error" : undefined
                          }
                          className="flex-1 h-full px-3 bg-transparent text-[13px] sm:text-xs font-medium text-brand-navy focus:outline-none min-w-0"
                        />
                        <span className="h-full px-2.5 bg-gray-100/90 border-l border-gray-200 text-[13px] sm:text-[11px] font-medium text-gray-500 inline-flex items-center shrink-0 select-none">
                          .{summary.rootDomain}
                        </span>
                        {subdomainCheckState === "checking" && (
                          <span className="pr-2.5 pl-1.5 text-gray-400 inline-flex items-center shrink-0">
                            <Loader2 size={13} className="animate-spin" />
                          </span>
                        )}
                        {subdomainCheckState === "available" && !subdomainInlineError && (
                          <span
                            className="pr-2.5 pl-1.5 text-emerald-600 inline-flex items-center shrink-0"
                            title="Subdomeniu disponibil"
                          >
                            <CheckCircle2 size={13} />
                          </span>
                        )}
                        {subdomainInlineError && (
                          <span
                            className="pr-2.5 pl-1.5 text-rose-600 inline-flex items-center shrink-0"
                            title={subdomainInlineError}
                          >
                            <AlertCircle size={13} />
                          </span>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={!canSaveSubdomain}
                        className="h-[48px] sm:h-9 px-3.5 bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-md font-semibold text-[13px] sm:text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                      >
                        {isSavingSubdomain ? (
                          <Loader2 size={13} className="animate-spin text-brand-gold" />
                        ) : (
                          <Save size={13} className="text-brand-gold" />
                        )}
                        <span>Salvează Subdomeniu</span>
                      </button>
                    </div>

                    {/* Inline validation / uniqueness error directly after the subdomain field */}
                    {subdomainInlineError && (
                      <p
                        id="agency-subdomain-inline-error"
                        role="alert"
                        className="flex items-start gap-1.5 text-[13px] sm:text-[11px] font-medium text-rose-600 pt-0.5"
                      >
                        <AlertCircle size={13} className="shrink-0 mt-0.5" />
                        <span>{subdomainInlineError}</span>
                      </p>
                    )}

                    {!subdomainInlineError && subdomainCheckState === "available" && (
                      <p className="flex items-center gap-1.5 text-[13px] sm:text-[11px] font-medium text-emerald-700 pt-0.5">
                        <CheckCircle2 size={13} className="shrink-0" />
                        <span>
                          Subdomeniul „{normalizedDraft}” este disponibil și poate fi salvat.
                        </span>
                      </p>
                    )}
                  </div>

                  {/* Active Guaranteed-Working Agency URL */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md flex items-center justify-between gap-2 text-[13px] sm:text-xs text-brand-navy font-medium min-w-0">
                        <a
                          href={workingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate hover:underline"
                          title={workingUrl}
                        >
                          {workingUrl}
                        </a>
                        <span className="text-[12px] sm:text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">
                          Activ
                        </span>
                      </div>
                      <a
                        href={workingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-[48px] sm:h-9 px-3 bg-white hover:bg-gray-50 border border-gray-200 rounded-md text-gray-700 hover:text-brand-navy font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        title="Deschide adresa agenției"
                      >
                        <ExternalLink size={13} className="text-brand-gold" />
                        <span>Deschide</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopy("subdomain", workingUrl)}
                        className="h-[48px] sm:h-9 px-3 bg-white hover:bg-gray-50 border border-gray-200 rounded-md text-gray-700 hover:text-brand-navy font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        {copiedKey === "subdomain" ? (
                          <Check size={13} className="text-emerald-600" />
                        ) : (
                          <Copy size={13} className="text-brand-gold" />
                        )}
                        <span>{copiedKey === "subdomain" ? "Copiat" : "Copiază"}</span>
                      </button>
                    </div>
                    {!summary.isWildcardSubdomainHost && (
                      <p className="text-[13px] sm:text-[11px] text-gray-500">
                        Această adresă HTTPS funcționează imediat și se actualizează automat la fiecare modificare a subdomeniului. Accesul direct prin{" "}
                        <span className="font-mono text-gray-700">{summary.subdomainUrl}</span>{" "}
                        necesită rutare DNS wildcard (<span className="font-mono">*.{summary.rootDomain}</span>) cu SSL wildcard (Cloudflare / Load Balancer către Cloud Run), deoarece Firebase Hosting nu emite certificate wildcard.
                      </p>
                    )}
                  </div>
                </form>
              );
            })()}

            {/* Custom Domain Form */}
            <form onSubmit={handleSaveCustomDomain} className="space-y-2 pt-3 border-t border-gray-100">
              <label className="font-semibold text-gray-700 block">
                Domeniu Personalizat (Opțional — ex. crm.agentia-ta.ro)
              </label>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  value={customDomainInput}
                  onChange={(e) => setCustomDomainInput(e.target.value)}
                  placeholder="crm.agentia-ta.ro"
                  className="flex-1 h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:bg-white focus:outline-none focus:border-brand-gold transition-colors"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="h-[48px] sm:h-9 px-3.5 bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-60 text-white rounded-md font-semibold text-[13px] sm:text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {isSaving ? (
                      <Loader2 size={13} className="animate-spin text-brand-gold" />
                    ) : (
                      <Save size={13} className="text-brand-gold" />
                    )}
                    <span>Salvează Domeniu</span>
                  </button>
                  {summary?.customDomain && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={handleRemoveCustomDomain}
                      className="h-[48px] sm:h-9 px-2.5 bg-white hover:bg-rose-50 border border-gray-200 hover:border-rose-200 text-gray-500 hover:text-rose-700 rounded-md inline-flex items-center gap-1 cursor-pointer"
                      title="Elimină domeniul personalizat"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
              <p className="text-[13px] sm:text-[11px] text-gray-500">
                Domeniul personalizat devine activ în rutare doar după ce confirmăm înregistrările DNS de mai jos.
              </p>
            </form>

            {/* DNS Verification Instructions */}
            {summary?.customDomain && summary.dnsInstructions.length > 0 && (
              <div className="rounded-xl border border-gray-200 bg-gray-50/60 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-gray-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                      Configurare DNS necesară pentru {summary.customDomain}
                    </h3>
                    <p className="text-[13px] sm:text-[11px] text-gray-500">
                      Adăugați cel puțin una dintre înregistrările de mai jos la providerul DNS (Cloudflare, RoTLD, Namecheap etc.).
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isVerifying}
                    onClick={handleVerifyDns}
                    className="h-[44px] sm:h-8 px-3 bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-60 text-white text-[13px] sm:text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <RefreshCw
                      size={12}
                      className={`text-brand-gold ${isVerifying ? "animate-spin" : ""}`}
                    />
                    <span>{isVerifying ? "Se verifică DNS..." : "Verifică DNS acum"}</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px] sm:text-xs">
                    <thead className="bg-gray-50 text-gray-500 text-[13px] sm:text-[11px] border-b border-gray-200">
                      <tr>
                        <th className="py-2 px-3 font-semibold whitespace-nowrap w-[1%]">Tip</th>
                        <th className="py-2 px-3 font-semibold">Host / Nume</th>
                        <th className="py-2 px-3 font-semibold">Valoare / Țintă</th>
                        <th className="py-2 px-3 font-semibold whitespace-nowrap w-[1%] text-right">
                          Copiere
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 bg-white">
                      {summary.dnsInstructions.map((rec) => (
                        <tr key={rec.type}>
                          <td className="py-2.5 px-3 whitespace-nowrap w-[1%]">
                            <span className="px-2 py-0.5 rounded text-[13px] sm:text-[11px] font-semibold bg-brand-navy/5 text-brand-navy border border-gray-200">
                              {rec.type}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[13px] sm:text-[11px] text-gray-800 max-w-[220px]">
                            <div className="truncate" title={rec.host}>
                              {rec.host}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[13px] sm:text-[11px] text-brand-navy font-medium max-w-[220px]">
                            <div className="truncate" title={rec.value}>
                              {rec.value}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap w-[1%] text-right">
                            <button
                              type="button"
                              onClick={() => handleCopy(`${rec.type}-val`, rec.value)}
                              className="h-[40px] sm:h-7 px-2 bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded text-[13px] sm:text-[11px] text-gray-700 inline-flex items-center gap-1 cursor-pointer"
                            >
                              {copiedKey === `${rec.type}-val` ? (
                                <Check size={11} className="text-emerald-600" />
                              ) : (
                                <Copy size={11} className="text-brand-gold" />
                              )}
                              <span>{copiedKey === `${rec.type}-val` ? "Copiat" : "Copiază"}</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {summary.customDomainLastCheckedAt && (
                  <div className="px-4 py-2 bg-gray-50 border-t border-gray-200 text-[13px] sm:text-[11px] text-gray-500 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Ultima verificare:{" "}
                      {new Date(summary.customDomainLastCheckedAt).toLocaleString("ro-RO")}
                    </span>
                    {summary.customDomainVerifiedAt && summary.customDomainStatus === "verified" && (
                      <span className="text-emerald-700 font-medium">
                        Verificat la:{" "}
                        {new Date(summary.customDomainVerifiedAt).toLocaleString("ro-RO")}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
