import React, { useEffect, useState } from "react";
import { Building2, Check, Loader2, Save } from "lucide-react";
import { useAuth } from "../../../core/auth/ctx_auth";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import type { TenantBillingProfile } from "../../../core/tenancy/typ_tenant-context";

async function buildAuthHeaders(user: any): Promise<Record<string, string>> {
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
}

export const OrgAgencyBillingProfileCard: React.FC = React.memo(() => {
  const { user } = useAuth();
  const { tenant, refreshTenant } = useTenantContext();

  const [form, setForm] = useState<TenantBillingProfile>({
    companyName: tenant?.billingProfile?.companyName || tenant?.name || "",
    cui: tenant?.billingProfile?.cui || "",
    regCom: tenant?.billingProfile?.regCom || "",
    address: tenant?.billingProfile?.address || "",
    city: tenant?.billingProfile?.city || "",
    county: tenant?.billingProfile?.county || "",
    country: tenant?.billingProfile?.country || "România",
    bankName: tenant?.billingProfile?.bankName || "",
    iban: tenant?.billingProfile?.iban || "",
    vatPayer: tenant?.billingProfile?.vatPayer ?? true,
    billingEmail: tenant?.billingProfile?.billingEmail || tenant?.branding?.contactEmail || "",
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadProfile() {
      setIsLoading(true);
      try {
        const headers = await buildAuthHeaders(user);
        const res = await fetch("/api/tenant/billing-profile", { headers });
        const json = await res.json();
        if (active && json.success && json.data) {
          setForm((prev) => ({ ...prev, ...json.data }));
        }
      } catch {
        // Keep initial defaults from tenant context
      } finally {
        if (active) setIsLoading(false);
      }
    }
    loadProfile();
    return () => {
      active = false;
    };
  }, [user, tenant?.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);
    setIsSaving(true);

    try {
      const headers = await buildAuthHeaders(user);
      const res = await fetch("/api/tenant/billing-profile", {
        method: "PUT",
        headers,
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Nu s-au putut salva datele fiscale.");
      }
      setForm((prev) => ({ ...prev, ...json.data }));
      setSavedNotice(true);
      await refreshTenant().catch(() => {});
      setTimeout(() => setSavedNotice(false), 3500);
    } catch (err: any) {
      setError(err?.message || "Eroare la salvarea datelor fiscale.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden"
    >
      <div className="px-5 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy text-brand-gold flex items-center justify-center shrink-0">
            <Building2 size={14} />
          </div>
          <div className="min-w-0">
            <h3 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
              Date de Facturare (Profil Fiscal România)
            </h3>
            <p className="text-[13px] sm:text-[11px] text-gray-500 truncate">
              Folosite automat pe facturile fiscale și proformele emise în format PDF pentru agenție.
            </p>
          </div>
        </div>
        {savedNotice && (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[13px] sm:text-[11px] shrink-0">
            <Check size={12} />
            <span>Date salvate</span>
          </span>
        )}
      </div>

      <div className="p-5 space-y-4 text-[13px] sm:text-xs">
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-[13px] sm:text-xs">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="py-6 text-center text-gray-400">Se încarcă profilul fiscal...</div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Denumire Firmă *</label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  placeholder="ex. BROKR IMOBILIARE S.R.L."
                  className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md focus:bg-white focus:outline-none focus:border-brand-gold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">CUI / CIF</label>
                  <input
                    type="text"
                    maxLength={32}
                    value={form.cui}
                    onChange={(e) => setForm({ ...form, cui: e.target.value.toUpperCase() })}
                    placeholder="RO12345678"
                    className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md focus:bg-white focus:outline-none focus:border-brand-gold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Nr. Reg. Com.</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={form.regCom || ""}
                    onChange={(e) => setForm({ ...form, regCom: e.target.value.toUpperCase() })}
                    placeholder="J40/1234/2025"
                    className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md focus:bg-white focus:outline-none focus:border-brand-gold tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Adresă Sediu Social</label>
                <input
                  type="text"
                  maxLength={240}
                  value={form.address || ""}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Str., nr., bloc, ap."
                  className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md focus:bg-white focus:outline-none focus:border-brand-gold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Localitate</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={form.city || ""}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    placeholder="București"
                    className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md focus:bg-white focus:outline-none focus:border-brand-gold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Județ / Sector</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={form.county || ""}
                    onChange={(e) => setForm({ ...form, county: e.target.value })}
                    placeholder="Sector 3 / Ilfov"
                    className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md focus:bg-white focus:outline-none focus:border-brand-gold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Bancă</label>
                <input
                  type="text"
                  maxLength={100}
                  value={form.bankName || ""}
                  onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                  placeholder="Banca Transilvania"
                  className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md focus:bg-white focus:outline-none focus:border-brand-gold"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Cont IBAN</label>
                <input
                  type="text"
                  maxLength={42}
                  value={form.iban || ""}
                  onChange={(e) => setForm({ ...form, iban: e.target.value.toUpperCase() })}
                  placeholder="RO49AAAA1B31007593840000"
                  className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md focus:bg-white focus:outline-none focus:border-brand-gold tabular-nums"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Email Facturare</label>
                <input
                  type="email"
                  maxLength={180}
                  value={form.billingEmail || ""}
                  onChange={(e) => setForm({ ...form, billingEmail: e.target.value })}
                  placeholder="contabilitate@agentie.ro"
                  className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md focus:bg-white focus:outline-none focus:border-brand-gold"
                />
              </div>

              <div className="flex items-end pb-1.5">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(form.vatPayer)}
                    onChange={(e) => setForm({ ...form, vatPayer: e.target.checked })}
                    className="w-4 h-4 rounded border-gray-300 text-brand-navy focus:ring-brand-gold"
                  />
                  <span className="font-medium text-gray-700">Firmă plătitoare de TVA (RO)</span>
                </label>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="px-5 py-3 bg-gray-50/70 border-t border-gray-100 flex justify-end">
        <button
          type="submit"
          disabled={isSaving || isLoading}
          className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-60 text-white rounded-md font-semibold text-[13px] sm:text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          {isSaving ? (
            <Loader2 size={13} className="animate-spin text-brand-gold" />
          ) : (
            <Save size={13} className="text-brand-gold" />
          )}
          <span>{isSaving ? "Se salvează..." : "Salvează Datele Fiscale"}</span>
        </button>
      </div>
    </form>
  );
});

OrgAgencyBillingProfileCard.displayName = "OrgAgencyBillingProfileCard";
