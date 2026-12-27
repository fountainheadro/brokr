import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Download, FilePlus2, FileSpreadsheet, Loader2, XCircle } from "lucide-react";
import { useAuth } from "../../../core/auth/ctx_auth";
import type { AgencyInvoiceRecord, InvoiceStatus } from "../../../core/subscription/typ_invoice";

interface AgencyOption {
  id: string;
  name: string;
  subdomain: string;
}

interface OrgPlatformBillingInvoicesProps {
  onInvoiceMutated?: () => void;
}

export const OrgPlatformBillingInvoices: React.FC<OrgPlatformBillingInvoicesProps> = React.memo(
  ({ onInvoiceMutated }) => {
    const { user } = useAuth();
    const [invoices, setInvoices] = useState<AgencyInvoiceRecord[]>([]);
    const [agencies, setAgencies] = useState<AgencyOption[]>([]);
    const [statusFilter, setStatusFilter] = useState<string>("all");
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);

    // Manual / Proforma issuance form
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [tenantId, setTenantId] = useState("");
    const [invoiceType, setInvoiceType] = useState<"fiscal" | "proforma">("proforma");
    const [billingInterval, setBillingInterval] = useState<"month" | "year">("month");
    const [seatCount, setSeatCount] = useState(1);
    const [subtotalNet, setSubtotalNet] = useState("");
    const [notes, setNotes] = useState("");
    const [isIssuing, setIsIssuing] = useState(false);

    const loadData = useCallback(async () => {
      setIsLoading(true);
      setError(null);
      try {
        const token = await user?.getIdToken();
        const headers = { Authorization: `Bearer ${token}` };
        const [invRes, agRes] = await Promise.all([
          fetch(`/api/platform/invoices?status=${encodeURIComponent(statusFilter)}`, { headers }),
          fetch("/api/platform/agencies", { headers }),
        ]);
        const [invJson, agJson] = await Promise.all([invRes.json(), agRes.json()]);
        if (invJson.success && Array.isArray(invJson.data)) {
          setInvoices(invJson.data);
        }
        if (agJson.success && Array.isArray(agJson.data)) {
          setAgencies(agJson.data);
          if (!tenantId && agJson.data.length > 0) {
            setTenantId(agJson.data[0].id);
          }
        }
      } catch (err: any) {
        setError(err?.message || "Nu s-au putut încărca facturile.");
      } finally {
        setIsLoading(false);
      }
    }, [user, statusFilter]);

    useEffect(() => {
      loadData();
    }, [loadData]);

    const handleDownloadPdf = async (inv: AgencyInvoiceRecord) => {
      setBusyId(inv.id);
      try {
        const token = await user?.getIdToken();
        const res = await fetch(`/api/platform/invoices/${encodeURIComponent(inv.id)}/pdf`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error("Generarea PDF a eșuat.");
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
        setError(err?.message || "Eroare la descărcare PDF.");
      } finally {
        setBusyId(null);
      }
    };

    const handleExportCsv = async () => {
      setBusyId("export_csv");
      setError(null);
      try {
        const token = await user?.getIdToken();
        const res = await fetch(
          `/api/platform/invoices/export.csv?status=${encodeURIComponent(statusFilter)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!res.ok) throw new Error("Exportul CSV al facturilor a eșuat.");
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `Facturi_Brokr_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } catch (err: any) {
        setError(err?.message || "Eroare la exportul CSV.");
      } finally {
        setBusyId(null);
      }
    };

    const handleUpdateStatus = async (inv: AgencyInvoiceRecord, newStatus: InvoiceStatus) => {
      setBusyId(inv.id);
      setError(null);
      try {
        const token = await user?.getIdToken();
        const res = await fetch(`/api/platform/invoices/${encodeURIComponent(inv.id)}/status`, {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status: newStatus }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json?.error?.message || "Actualizarea statusului a eșuat.");
        }
        await loadData();
        onInvoiceMutated?.();
      } catch (err: any) {
        setError(err?.message || "Eroare la actualizarea statusului.");
      } finally {
        setBusyId(null);
      }
    };

    const handleIssueManual = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!tenantId) return;
      setIsIssuing(true);
      setError(null);
      try {
        const token = await user?.getIdToken();
        const res = await fetch("/api/platform/invoices", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            tenantId,
            type: invoiceType,
            billingInterval,
            seatCount,
            ...(subtotalNet ? { subtotalNet: Number(subtotalNet) } : {}),
            notes,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json?.error?.message || "Emiterea facturii a eșuat.");
        }
        setIsFormOpen(false);
        setSubtotalNet("");
        setNotes("");
        await loadData();
        onInvoiceMutated?.();
      } catch (err: any) {
        setError(err?.message || "Eroare la emiterea facturii.");
      } finally {
        setIsIssuing(false);
      }
    };

    return (
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
              Facturi Emise — Toate Agențiile
            </h3>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-[40px] sm:h-7 px-2 bg-white border border-gray-200 rounded text-[13px] sm:text-[11px] text-gray-700"
            >
              <option value="all">Toate statusurile</option>
              <option value="paid">Plătite</option>
              <option value="issued">Emise (neachitate)</option>
              <option value="overdue">Restante</option>
              <option value="void">Anulate</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busyId === "export_csv"}
              onClick={handleExportCsv}
              className="h-[40px] sm:h-7 px-2.5 bg-white hover:bg-gray-50 border border-gray-200 text-brand-navy rounded-md text-[13px] sm:text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {busyId === "export_csv" ? (
                <Loader2 size={12} className="animate-spin text-brand-gold" />
              ) : (
                <FileSpreadsheet size={12} className="text-brand-gold" />
              )}
              <span>Export CSV Contabilitate</span>
            </button>
            <button
              type="button"
              onClick={() => setIsFormOpen((v) => !v)}
              className="h-[40px] sm:h-7 px-3 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md text-[13px] sm:text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FilePlus2 size={13} className="text-brand-gold" />
              <span>{isFormOpen ? "Închide Formular" : "Emite Factură / Proformă"}</span>
            </button>
          </div>
        </div>

        {isFormOpen && (
          <form
            onSubmit={handleIssueManual}
            className="p-4 bg-gray-50/80 border-b border-gray-200 grid grid-cols-1 md:grid-cols-6 gap-3 text-[13px] sm:text-xs"
          >
            <div className="md:col-span-2">
              <label className="block font-semibold text-gray-700 mb-1">Agenție *</label>
              <select
                required
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
                className="w-full h-[44px] sm:h-8 px-2.5 bg-white border border-gray-200 rounded-md"
              >
                {agencies.map((ag) => (
                  <option key={ag.id} value={ag.id}>
                    {ag.name} ({ag.subdomain})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Tip Document</label>
              <select
                value={invoiceType}
                onChange={(e) => setInvoiceType(e.target.value as "fiscal" | "proforma")}
                className="w-full h-[44px] sm:h-8 px-2.5 bg-white border border-gray-200 rounded-md"
              >
                <option value="proforma">Proformă</option>
                <option value="fiscal">Factură Fiscală</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Facturare</label>
              <select
                value={billingInterval}
                onChange={(e) => setBillingInterval(e.target.value as "month" | "year")}
                className="w-full h-[44px] sm:h-8 px-2.5 bg-white border border-gray-200 rounded-md"
              >
                <option value="month">Lunară</option>
                <option value="year">Anuală</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Locuri (Agenți)</label>
              <input
                type="number"
                min={1}
                max={500}
                value={seatCount}
                onChange={(e) => setSeatCount(Math.max(1, Number(e.target.value) || 1))}
                className="w-full h-[44px] sm:h-8 px-2.5 bg-white border border-gray-200 rounded-md tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Net EUR (opțional)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={subtotalNet}
                onChange={(e) => setSubtotalNet(e.target.value)}
                placeholder="Auto din plan"
                className="w-full h-[44px] sm:h-8 px-2.5 bg-white border border-gray-200 rounded-md tabular-nums"
              />
            </div>
            <div className="md:col-span-4">
              <input
                type="text"
                maxLength={300}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Observații opționale pe factură..."
                className="w-full h-[44px] sm:h-8 px-2.5 bg-white border border-gray-200 rounded-md"
              />
            </div>
            <div className="md:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={isIssuing}
                className="h-[44px] sm:h-8 px-4 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isIssuing && <Loader2 size={13} className="animate-spin text-brand-gold" />}
                <span>Emite și Trimite Email</span>
              </button>
            </div>
          </form>
        )}

        {error && (
          <div className="p-3 bg-rose-50 border-b border-rose-200 text-rose-700 text-[13px] sm:text-xs">{error}</div>
        )}

        {isLoading ? (
          <div className="p-10 text-center text-[13px] sm:text-xs text-gray-400">Se încarcă facturile...</div>
        ) : invoices.length === 0 ? (
          <div className="p-10 text-center text-[13px] sm:text-xs text-gray-400">
            Nu există încă facturi emise în sistem.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px] sm:text-xs">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                  <th className="py-2.5 px-4">Număr</th>
                  <th className="py-2.5 px-4">Agenție / CUI</th>
                  <th className="py-2.5 px-4">Plan & Locuri</th>
                  <th className="py-2.5 px-4">Total (cu TVA)</th>
                  <th className="py-2.5 px-4">Emisă</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Acțiuni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-gray-50/70 transition-colors">
                    <td className="py-2.5 px-4">
                      <span className="table-id-badge">{inv.invoiceNumber}</span>
                      <div className="text-[12px] sm:text-[10px] text-gray-400 mt-0.5 uppercase">{inv.type}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-brand-navy">{inv.agencyName}</div>
                      <div className="text-[12px] sm:text-[10px] text-gray-500 tabular-nums">
                        {inv.customer?.cui || "Fără CUI"}
                      </div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="text-gray-800">{inv.planDisplayName}</div>
                      <div className="text-[12px] sm:text-[10px] text-gray-500 tabular-nums">
                        {inv.seatCount} {inv.seatCount === 1 ? "agent" : "agenți"} •{" "}
                        {inv.billingInterval === "year" ? "Anual" : "Lunar"}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 tabular-nums">
                      <div className="font-semibold text-brand-navy">
                        {inv.totalGross.toFixed(2)} {inv.currency}
                      </div>
                      <div className="text-[12px] sm:text-[10px] text-gray-400">
                        Net {inv.subtotalNet.toFixed(2)} + TVA {inv.vatAmount.toFixed(2)}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-gray-500 tabular-nums">
                      {new Date(inv.issuedAt).toLocaleDateString("ro-RO")}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded text-[12px] sm:text-[10px] font-medium border ${
                          inv.status === "paid"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : inv.status === "void"
                              ? "bg-gray-100 text-gray-500 border-gray-200"
                              : inv.status === "overdue"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : "bg-blue-50 text-blue-700 border-blue-200"
                        }`}
                      >
                        {inv.status === "paid"
                          ? "Plătită"
                          : inv.status === "issued"
                            ? "Emisă"
                            : inv.status === "overdue"
                              ? "Restantă"
                              : inv.status === "void"
                                ? "Anulată"
                                : "Ciornă"}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {inv.status !== "paid" && inv.status !== "void" && (
                          <button
                            type="button"
                            disabled={busyId === inv.id}
                            onClick={() => handleUpdateStatus(inv, "paid")}
                            title="Marchează Plătită"
                            className="h-[40px] sm:h-7 px-2 rounded border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[12px] sm:text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 size={11} />
                            <span>Încasată</span>
                          </button>
                        )}
                        {inv.status !== "void" && (
                          <button
                            type="button"
                            disabled={busyId === inv.id}
                            onClick={() => handleUpdateStatus(inv, "void")}
                            title="Anulează Factura"
                            className="h-[40px] sm:h-7 px-2 rounded border border-gray-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-gray-600 hover:text-rose-700 text-[12px] sm:text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle size={11} />
                            <span>Anulează</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => handleDownloadPdf(inv)}
                          className="h-[40px] sm:h-7 px-2.5 rounded border border-gray-200 bg-white hover:bg-gray-50 text-brand-navy text-[12px] sm:text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {busyId === inv.id ? (
                            <Loader2 size={11} className="animate-spin text-brand-gold" />
                          ) : (
                            <Download size={11} className="text-brand-gold" />
                          )}
                          <span>PDF</span>
                        </button>
                      </div>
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

OrgPlatformBillingInvoices.displayName = "OrgPlatformBillingInvoices";
