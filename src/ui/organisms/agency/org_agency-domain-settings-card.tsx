import React, { useCallback, useEffect, useState } from "react";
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
} from "lucide-react";
import { useAuth } from "../../../core/auth/ctx_auth";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import type { AgencyDomainSummary } from "../../../core/tenancy/svc_domain-verification";

export const OrgAgencyDomainSettingsCard: React.FC = () => {
  const { user } = useAuth();
  const { tenant, refreshTenant } = useTenantContext();

  const [summary, setSummary] = useState<AgencyDomainSummary | null>(null);
  const [customDomainInput, setCustomDomainInput] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const buildHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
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

  async function handleCopy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures in restricted iframes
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
          <div className="w-7 h-7 rounded-md bg-[#051D35] text-[#BE9662] flex items-center justify-center shrink-0">
            <Globe size={14} />
          </div>
          <div className="min-w-0">
            <h2 className="font-title text-[13px] font-semibold text-[#051D35] truncate">
              Domeniu & Subdomeniu Dedicat
            </h2>
            <p className="text-[11px] text-gray-500 truncate">
              Adresa web dedicată a agenției și conectarea unui domeniu personalizat prin DNS.
            </p>
          </div>
        </div>
        {summary?.customDomain && (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 leading-snug rounded text-[11px] font-medium border shrink-0 ${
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

      <div className="p-5 space-y-5 text-xs">
        {isLoading ? (
          <div className="py-6 text-center text-gray-400">Se încarcă configurația de domeniu...</div>
        ) : (
          <>
            {error && (
              <div className="flex items-start gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2.5">
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="flex items-start gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5">
                <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-emerald-600" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Subdomain Read-only Display */}
            {summary && (
              <div className="space-y-1.5">
                <label className="font-semibold text-gray-700 block">
                  Subdomeniu Platformă (Activ Implicit)
                </label>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-9 px-3 bg-gray-50 border border-gray-200 rounded-md flex items-center justify-between gap-2 text-xs text-[#051D35] font-medium min-w-0">
                    <span className="truncate">{summary.subdomainUrl}</span>
                    <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">
                      Activ
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy("subdomain", summary.subdomainUrl)}
                    className="h-9 px-3 bg-white hover:bg-gray-50 border border-gray-200 rounded-md text-gray-700 hover:text-[#051D35] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedKey === "subdomain" ? (
                      <Check size={13} className="text-emerald-600" />
                    ) : (
                      <Copy size={13} className="text-[#BE9662]" />
                    )}
                    <span>{copiedKey === "subdomain" ? "Copiat" : "Copiază"}</span>
                  </button>
                </div>
              </div>
            )}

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
                  className="flex-1 h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-xs font-normal focus:bg-white focus:outline-none focus:border-[#BE9662] transition-colors"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="h-9 px-3.5 bg-[#051D35] hover:bg-[#0a2b4a] disabled:opacity-60 text-white rounded-md font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {isSaving ? (
                      <Loader2 size={13} className="animate-spin text-[#BE9662]" />
                    ) : (
                      <Save size={13} className="text-[#BE9662]" />
                    )}
                    <span>Salvează Domeniu</span>
                  </button>
                  {summary?.customDomain && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={handleRemoveCustomDomain}
                      className="h-9 px-2.5 bg-white hover:bg-rose-50 border border-gray-200 hover:border-rose-200 text-gray-500 hover:text-rose-700 rounded-md inline-flex items-center gap-1 cursor-pointer"
                      title="Elimină domeniul personalizat"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-gray-500">
                Domeniul personalizat devine activ în rutare doar după ce confirmăm înregistrările DNS de mai jos.
              </p>
            </form>

            {/* DNS Verification Instructions */}
            {summary?.customDomain && summary.dnsInstructions.length > 0 && (
              <div className="rounded-xl border border-gray-200 bg-gray-50/60 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-gray-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-title text-xs font-semibold text-[#051D35]">
                      Configurare DNS necesară pentru {summary.customDomain}
                    </h3>
                    <p className="text-[11px] text-gray-500">
                      Adăugați cel puțin una dintre înregistrările de mai jos la providerul DNS (Cloudflare, RoTLD, Namecheap etc.).
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isVerifying}
                    onClick={handleVerifyDns}
                    className="h-8 px-3 bg-[#051D35] hover:bg-[#0a2b4a] disabled:opacity-60 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <RefreshCw
                      size={12}
                      className={`text-[#BE9662] ${isVerifying ? "animate-spin" : ""}`}
                    />
                    <span>{isVerifying ? "Se verifică DNS..." : "Verifică DNS acum"}</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 text-gray-500 text-[11px] border-b border-gray-200">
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
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#051D35]/5 text-[#051D35] border border-gray-200">
                              {rec.type}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-gray-800 max-w-[220px]">
                            <div className="truncate" title={rec.host}>
                              {rec.host}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-[#051D35] font-medium max-w-[220px]">
                            <div className="truncate" title={rec.value}>
                              {rec.value}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap w-[1%] text-right">
                            <button
                              type="button"
                              onClick={() => handleCopy(`${rec.type}-val`, rec.value)}
                              className="h-7 px-2 bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded text-[11px] text-gray-700 inline-flex items-center gap-1 cursor-pointer"
                            >
                              {copiedKey === `${rec.type}-val` ? (
                                <Check size={11} className="text-emerald-600" />
                              ) : (
                                <Copy size={11} className="text-[#BE9662]" />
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
                  <div className="px-4 py-2 bg-gray-50 border-t border-gray-200 text-[11px] text-gray-500 flex flex-wrap items-center justify-between gap-2">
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
