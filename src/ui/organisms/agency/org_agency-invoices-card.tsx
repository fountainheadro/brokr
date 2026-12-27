import React, { useEffect, useState, useCallback } from "react";
import { Download, FileText, Loader2, RefreshCw } from "lucide-react";
import { useAuth } from "../../../core/auth/ctx_auth";
import type { AgencyInvoiceRecord } from "../../../core/subscription/typ_invoice";

interface OrgAgencyInvoicesCardProps {
  refreshTrigger?: number;
}

async function buildAuthHeaders(user: any): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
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

export const OrgAgencyInvoicesCard: React.FC<OrgAgencyInvoicesCardProps> = React.memo(
  ({ refreshTrigger = 0 }) => {
    const { user } = useAuth();
    const [invoices, setInvoices] = useState<AgencyInvoiceRecord[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [downloadingId, setDownloadingId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const loadInvoices = useCallback(async () => {
      setIsLoading(true);
      setError(null);
      try {
        const headers = await buildAuthHeaders(user);
        const res = await fetch("/api/tenant/invoices", { headers });
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setInvoices(json.data);
        } else {
          setError(json?.error?.message || "Nu s-au putut încărca facturile.");
        }
      } catch (err: any) {
        setError(err?.message || "Eroare de conexiune la încărcarea facturilor.");
      } finally {
        setIsLoading(false);
      }
    }, [user]);

    useEffect(() => {
      loadInvoices();
    }, [loadInvoices, refreshTrigger]);

    const handleDownloadPdf = async (inv: AgencyInvoiceRecord) => {
      setDownloadingId(inv.id);
      setError(null);
      try {
        const headers = await buildAuthHeaders(user);
        const res = await fetch(`/api/tenant/invoices/${encodeURIComponent(inv.id)}/pdf`, {
          headers,
        });
        if (!res.ok) {
          throw new Error("Nu s-a putut genera PDF-ul facturii.");
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `Factura_${inv.invoiceNumber}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } catch (err: any) {
        setError(err?.message || "Eroare la descărcarea PDF-ului.");
      } finally {
        setDownloadingId(null);
      }
    };

    const renderStatusBadge = (status: AgencyInvoiceRecord["status"]) => {
      const map: Record<AgencyInvoiceRecord["status"], { label: string; cls: string }> = {
        paid: { label: "Plătită", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
        issued: { label: "Emisă", cls: "bg-blue-50 text-blue-700 border-blue-200" },
        overdue: { label: "Restantă", cls: "bg-rose-50 text-rose-700 border-rose-200" },
        void: { label: "Anulată", cls: "bg-gray-100 text-gray-500 border-gray-200" },
        draft: { label: "Ciornă", cls: "bg-amber-50 text-amber-700 border-amber-200" },
      };
      const cfg = map[status] || map.issued;
      return (
        <span className={`px-2 py-0.5 rounded text-[12px] sm:text-[10px] font-medium border ${cfg.cls}`}>
          {cfg.label}
        </span>
      );
    };

    return (
      <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FileText size={15} className="text-brand-gold shrink-0" />
            <div className="min-w-0">
              <h3 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                Istoric Facturi & Proforme
              </h3>
              <p className="text-[13px] sm:text-[11px] text-gray-500 truncate">
                Facturile emise automat la activarea sau reînnoirea abonamentului, gata pentru descărcare PDF.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadInvoices}
            className="h-[40px] sm:h-7 px-2.5 bg-white hover:bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-[11px] font-medium text-gray-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <RefreshCw size={12} className="text-brand-gold" />
            <span>Actualizează</span>
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-[13px] sm:text-xs rounded-lg">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="p-8 text-center text-[13px] sm:text-xs text-gray-400">Se încarcă facturile...</div>
        ) : invoices.length === 0 ? (
          <div className="p-8 text-center text-[13px] sm:text-xs text-gray-400">
            Nu există încă facturi emise pentru această agenție. Facturile sunt generate automat la activarea unui pachet plătit.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px] sm:text-xs">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                  <th className="py-2.5 px-4">Serie / Număr</th>
                  <th className="py-2.5 px-4">Tip</th>
                  <th className="py-2.5 px-4">Plan & Locuri</th>
                  <th className="py-2.5 px-4">Data Emiterii</th>
                  <th className="py-2.5 px-4">Valoare Totală (cu TVA)</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-gray-50/60 transition-colors">
                    <td className="py-2.5 px-4 font-semibold text-brand-navy tabular-nums">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-2.5 px-4 text-gray-600">
                      {inv.type === "proforma" ? "Proformă" : "Fiscală"}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-gray-800">{inv.planDisplayName}</div>
                      <div className="text-[12px] sm:text-[10px] text-gray-500 tabular-nums">
                        {inv.seatCount} {inv.seatCount === 1 ? "agent" : "agenți"} •{" "}
                        {inv.billingInterval === "year" ? "Anual" : "Lunar"}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-gray-500 tabular-nums">
                      {new Date(inv.issuedAt).toLocaleDateString("ro-RO")}
                    </td>
                    <td className="py-2.5 px-4 tabular-nums">
                      <div className="font-semibold text-brand-navy">
                        {inv.totalGross.toFixed(2)} {inv.currency}
                      </div>
                      <div className="text-[12px] sm:text-[10px] text-gray-400">
                        Net: {inv.subtotalNet.toFixed(2)} + TVA {inv.vatAmount.toFixed(2)}
                      </div>
                    </td>
                    <td className="py-2.5 px-4">{renderStatusBadge(inv.status)}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        disabled={downloadingId === inv.id}
                        onClick={() => handleDownloadPdf(inv)}
                        className="h-[40px] sm:h-7 px-2.5 bg-white hover:bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-[11px] font-medium text-brand-navy inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {downloadingId === inv.id ? (
                          <Loader2 size={12} className="animate-spin text-brand-gold" />
                        ) : (
                          <Download size={12} className="text-brand-gold" />
                        )}
                        <span>PDF</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }
);

OrgAgencyInvoicesCard.displayName = "OrgAgencyInvoicesCard";
