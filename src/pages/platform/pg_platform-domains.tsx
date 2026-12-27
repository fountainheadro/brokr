import React, { useCallback, useEffect, useState } from "react";
import {
  Globe,
  CheckCircle2,
  Clock,
  Info,
  RefreshCw,
  Settings2,
  ShieldCheck,
  AlertCircle,
  Loader2,
  Save,
} from "lucide-react";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { useAuth } from "../../core/auth/ctx_auth";
import { VirtualizedTbody } from "../../components/VirtualizedList";
import { OrgDrawerBase } from "../../ui/organisms/common/org_drawer-base";

interface PlatformDomainRow {
  tenantId?: string;
  subdomain?: string;
  customDomain?: string | null;
  domain: string;
  type: string;
  status: string;
  customDomainStatus?: "unverified" | "verified" | "error";
  verificationToken?: string | null;
  lastCheckedAt?: string | null;
  verifiedAt?: string | null;
  lastError?: string | null;
  dnsInstructions?: Array<{ type: "CNAME" | "TXT"; host: string; value: string; purpose: string }>;
  target: string;
  isCustom: boolean;
}

export interface PgPlatformDomainsProps {
  embedded?: boolean;
}

export const PgPlatformDomains: React.FC<PgPlatformDomainsProps> = ({ embedded = false }) => {
  const { user } = useAuth();
  const [domains, setDomains] = useState<PlatformDomainRow[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [verifyingTenantId, setVerifyingTenantId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Super Admin Domain Edit Drawer
  const [editingRow, setEditingRow] = useState<PlatformDomainRow | null>(null);
  const [subdomainInput, setSubdomainInput] = useState<string>("");
  const [customDomainInput, setCustomDomainInput] = useState<string>("");
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);

  const loadDomains = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/platform/domains", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) setDomains(json.data);
      }
    } catch (err) {
      console.error("Failed to load domains:", err);
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadDomains();
  }, [loadDomains]);

  function openEditDrawer(row: PlatformDomainRow) {
    setEditingRow(row);
    setSubdomainInput(row.subdomain || "");
    setCustomDomainInput(row.customDomain || "");
    setFeedback(null);
  }

  async function handleSaveDomainEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !editingRow?.tenantId) return;
    setIsSavingEdit(true);
    setFeedback(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/platform/domains/${encodeURIComponent(editingRow.tenantId)}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          subdomain: subdomainInput.trim(),
          customDomain: customDomainInput.trim() || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Eroare la actualizarea mapării de domeniu.");
      }
      setFeedback({
        type: "success",
        text: `Configurația de domeniu pentru ${editingRow.target} a fost actualizată.`,
      });
      setEditingRow(null);
      await loadDomains();
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Eroare la salvare." });
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function handleVerifyDomain(tenantId: string, forceVerify = false) {
    if (!user) return;
    setVerifyingTenantId(tenantId);
    setFeedback(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/platform/domains/${encodeURIComponent(tenantId)}/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ forceVerify }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Eroare la verificarea DNS.");
      }
      const verified = forceVerify || json.data?.check?.verified;
      setFeedback({
        type: verified ? "success" : "error",
        text: verified
          ? forceVerify
            ? "Domeniul personalizat a fost marcat manual ca verificat și activat în rutare."
            : "Verificare DNS reușită! Domeniul personalizat este activ."
          : json.data?.check?.errorMessage ||
            "Înregistrările DNS nu au fost încă detectate. Verificați CNAME/TXT.",
      });
      setEditingRow(null);
      await loadDomains();
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Eroare la verificarea DNS." });
    } finally {
      setVerifyingTenantId(null);
    }
  }

  const content = (
    <>
      <div className="space-y-4">
        {/* Domain Independence Notice */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs text-[13px] sm:text-xs text-gray-700 flex items-start gap-3">
          <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-gold/15 border border-brand-gold/30 text-brand-gold flex items-center justify-center shrink-0 mt-0.5">
            <Info size={14} />
          </div>
          <div className="leading-relaxed">
            <span className="font-semibold text-brand-navy">Notă Arhitecturală privind Domeniul Rădăcină:</span>{" "}
            Platforma suportă subdomenii automate per agenție și domenii personalizate cu verificare DNS live (CNAME / TXT).
            Configurația domeniului de bază se setează opțional prin{" "}
            <code className="table-id-badge">PLATFORM_ROOT_DOMAIN</code>.
          </div>
        </div>

        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-[13px] sm:text-xs flex items-center justify-between gap-3 ${
              feedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-700"
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === "success" ? (
                <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle size={14} className="text-rose-600 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-[13px] sm:text-[11px] font-semibold hover:underline cursor-pointer shrink-0"
            >
              Închide
            </button>
          </div>
        )}

        {/* Domains Table */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-x-auto shadow-xs">
          <table className="w-full table-auto text-left text-[13px] sm:text-xs">
            <thead className="bg-gray-50/80 border-b border-gray-200 text-gray-500 font-semibold text-[13px] sm:text-[11px]">
              <tr>
                <th className="py-3 px-4 font-semibold">Domeniu / Hostname</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap w-[1%]">Tip domeniu</th>
                <th className="py-3 px-4 font-semibold">Destinație / Agenție</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap w-[1%]">Status mapare</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap w-[1%] text-right">
                  Acțiuni
                </th>
              </tr>
            </thead>
            {isLoading ? (
              <tbody className="divide-y divide-gray-100 text-gray-700">
                <tr>
                  <td colSpan={5} className="py-8 text-center text-gray-400">
                    Se încarcă lista domeniilor...
                  </td>
                </tr>
              </tbody>
            ) : domains.length === 0 ? (
              <tbody className="divide-y divide-gray-100 text-gray-700">
                <tr>
                  <td colSpan={5} className="py-8 text-center text-gray-400">
                    Niciun domeniu mapat.
                  </td>
                </tr>
              </tbody>
            ) : (
              <VirtualizedTbody
                items={domains}
                colSpan={5}
                estimateRowHeight={48}
                getItemKey={(d, idx) => `${d.domain}-${d.type}-${idx}`}
                className="divide-y divide-gray-100 text-gray-700"
                renderRow={(d, _idx, rowRef) => {
                  const isBusy = Boolean(d.tenantId && verifyingTenantId === d.tenantId);
                  return (
                    <tr ref={rowRef} className="hover:bg-gray-50/70 transition-colors group">
                      <td className="py-3 px-4 font-sans font-semibold text-brand-navy">
                        <div className="flex items-center gap-2 max-w-[260px]" title={d.domain}>
                          <Globe size={14} className="text-brand-gold shrink-0" />
                          <span className="table-cell-clamp">{d.domain}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                        <span className="px-2 py-0.5 leading-snug rounded text-[13px] sm:text-[11px] font-medium bg-brand-gold/15 text-brand-navy border border-brand-gold/30 capitalize">
                          {d.type.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-normal text-gray-800">
                        <div className="table-cell-clamp max-w-[220px]" title={d.target}>
                          {d.target}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 leading-snug rounded text-[13px] sm:text-[11px] font-medium ${
                            d.status === "active" || d.status === "verified"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : d.status === "pending_configuration" ||
                                  d.status === "unverified" ||
                                  d.status === "trial"
                                ? "bg-amber-50 text-amber-700 border border-amber-200"
                                : "bg-red-50 text-red-700 border border-red-200"
                          }`}
                        >
                          {d.status === "active" || d.status === "verified" ? (
                            <CheckCircle2 size={11} />
                          ) : (
                            <Clock size={11} />
                          )}
                          <span className="capitalize">{d.status.replace(/_/g, " ")}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap w-[1%] text-right">
                        {d.tenantId ? (
                          <div className="inline-flex items-center gap-1.5">
                            {d.isCustom && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleVerifyDomain(d.tenantId!, false)}
                                className="h-[40px] sm:h-7 px-2.5 bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 hover:text-brand-navy rounded text-[13px] sm:text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                title="Rulează verificare DNS live (CNAME/TXT)"
                              >
                                <RefreshCw
                                  size={11}
                                  className={`text-brand-gold ${isBusy ? "animate-spin" : ""}`}
                                />
                                <span>Verifică DNS</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditDrawer(d)}
                              className="h-[40px] sm:h-7 px-2.5 bg-brand-navy hover:bg-brand-navy-hover text-white rounded text-[13px] sm:text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Settings2 size={11} className="text-brand-gold" />
                              <span>Configurează</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-[13px] sm:text-[11px] text-gray-400">Sistem</span>
                        )}
                      </td>
                    </tr>
                  );
                }}
              />
            )}
          </table>
        </div>
      </div>

      {/* Super Admin Domain Edit & Verification Drawer */}
      <OrgDrawerBase
        isOpen={Boolean(editingRow)}
        onClose={() => !isSavingEdit && setEditingRow(null)}
        title={`Configurare Domeniu — ${editingRow?.target || ""}`}
        subtitle={editingRow?.tenantId || ""}
        icon={<Globe size={14} />}
        width="md"
        footer={
          <div className="w-full flex items-center justify-between gap-2">
            {editingRow?.tenantId && editingRow.customDomain ? (
              <button
                type="button"
                disabled={verifyingTenantId === editingRow.tenantId}
                onClick={() => handleVerifyDomain(editingRow.tenantId!, true)}
                className="h-[44px] sm:h-8 px-3 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[13px] sm:text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck size={13} />
                <span>Verifică Manual</span>
              </button>
            ) : (
              <div />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                disabled={isSavingEdit}
                className="h-[44px] sm:h-8 px-3 bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 text-[13px] sm:text-xs font-medium rounded-md cursor-pointer"
              >
                Anulează
              </button>
              <button
                type="submit"
                form="platform-domain-edit-form"
                disabled={isSavingEdit}
                className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSavingEdit ? (
                  <Loader2 size={13} className="animate-spin text-brand-gold" />
                ) : (
                  <Save size={13} className="text-brand-gold" />
                )}
                <span>Salvează Maparea</span>
              </button>
            </div>
          </div>
        }
      >
        <form id="platform-domain-edit-form" onSubmit={handleSaveDomainEdit} className="space-y-4 text-[13px] sm:text-xs">
          <div className="space-y-1.5">
            <label className="font-semibold text-gray-700 block">Subdomeniu Agenție (slug)</label>
            <input
              type="text"
              required
              value={subdomainInput}
              onChange={(e) => setSubdomainInput(e.target.value)}
              placeholder="ex: agentia-mea"
              className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs focus:bg-white focus:outline-none focus:border-brand-gold"
            />
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-gray-700 block">
              Domeniu Personalizat (lăsați gol pentru eliminare)
            </label>
            <input
              type="text"
              value={customDomainInput}
              onChange={(e) => setCustomDomainInput(e.target.value)}
              placeholder="ex: crm.agentia-mea.ro"
              className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs focus:bg-white focus:outline-none focus:border-brand-gold"
            />
          </div>

          {editingRow?.verificationToken && (
            <div className="p-3 rounded-lg bg-gray-50 border border-gray-200 space-y-1.5">
              <div className="font-semibold text-brand-navy">Token TXT Verificare</div>
              <div className="font-mono text-[13px] sm:text-[11px] text-gray-700 break-all">
                {editingRow.verificationToken}
              </div>
              {editingRow.lastError && (
                <p className="text-[13px] sm:text-[11px] text-rose-700 pt-1">{editingRow.lastError}</p>
              )}
            </div>
          )}
        </form>
      </OrgDrawerBase>
    </>
  );

  if (embedded) return content;

  return <CmpPlatformLayout title="Domenii & Mapare Infrastructură">{content}</CmpPlatformLayout>;
};
