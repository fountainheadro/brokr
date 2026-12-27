import React, { useCallback, useEffect, useState } from "react";
import { Mail, RefreshCw } from "lucide-react";
import { useAuth } from "../../../core/auth/ctx_auth";
import type { TransactionalEmailRecord } from "../../../core/notifications/svc_transactional-email";

const CATEGORY_LABELS: Record<string, string> = {
  signup_submitted: "Cerere Primită",
  signup_approved: "Agenție Aprobată",
  signup_rejected: "Cerere Respinsă",
  trial_expiring_soon: "Expirare Trial (3z)",
  trial_expired_grace_started: "Start Grație (7z)",
  payment_succeeded: "Plată Confirmată",
  payment_failed: "Plată Eșuată",
  account_suspended: "Cont Suspendat",
  invoice_issued: "Factură Emisă",
};

interface OrgPlatformBillingEmailsProps {
  refreshTrigger?: number;
}

export const OrgPlatformBillingEmails: React.FC<OrgPlatformBillingEmailsProps> = React.memo(
  ({ refreshTrigger = 0 }) => {
    const { user } = useAuth();
    const [emails, setEmails] = useState<TransactionalEmailRecord[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const loadEmails = useCallback(async () => {
      setIsLoading(true);
      setError(null);
      try {
        const token = await user?.getIdToken();
        const res = await fetch("/api/platform/billing/emails?limit=80", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setEmails(json.data);
        } else {
          setError(json?.error?.message || "Eroare la încărcarea email-urilor.");
        }
      } catch (err: any) {
        setError(err?.message || "Eroare de conexiune.");
      } finally {
        setIsLoading(false);
      }
    }, [user]);

    useEffect(() => {
      loadEmails();
    }, [loadEmails, refreshTrigger]);

    return (
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Mail size={14} className="text-brand-gold" />
            <h3 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
              Jurnal Email-uri Tranzacționale (Onboarding, Facturare & Ciclu de Viață)
            </h3>
          </div>
          <button
            type="button"
            onClick={loadEmails}
            className="h-[40px] sm:h-7 px-2.5 bg-white hover:bg-gray-50 border border-gray-200 rounded text-[13px] sm:text-[11px] font-medium text-gray-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={12} className="text-brand-gold" />
            <span>Actualizează</span>
          </button>
        </div>

        {error && (
          <div className="p-3 bg-rose-50 border-b border-rose-200 text-rose-700 text-[13px] sm:text-xs">{error}</div>
        )}

        {isLoading ? (
          <div className="p-10 text-center text-[13px] sm:text-xs text-gray-400">Se încarcă jurnalul de email-uri...</div>
        ) : emails.length === 0 ? (
          <div className="p-10 text-center text-[13px] sm:text-xs text-gray-400">
            Nu s-au trimis încă notificări email tranzacționale.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px] sm:text-xs">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                  <th className="py-2.5 px-4">Eveniment</th>
                  <th className="py-2.5 px-4">Destinatar</th>
                  <th className="py-2.5 px-4">Subiect</th>
                  <th className="py-2.5 px-4">Furnizor</th>
                  <th className="py-2.5 px-4">Stare</th>
                  <th className="py-2.5 px-4">Data & Ora</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {emails.map((eml) => (
                  <tr key={eml.id} className="hover:bg-gray-50/70 transition-colors">
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded bg-brand-navy/5 text-brand-navy border border-brand-navy/10 text-[12px] sm:text-[10px] font-semibold whitespace-nowrap">
                        {CATEGORY_LABELS[eml.category] || eml.category}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-medium text-gray-800">{eml.to}</td>
                    <td className="py-2.5 px-4 max-w-md">
                      <div className="font-medium text-brand-navy truncate">{eml.subject}</div>
                      {eml.previewText && (
                        <div className="text-[12px] sm:text-[10px] text-gray-500 truncate">{eml.previewText}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 uppercase text-[12px] sm:text-[10px] text-gray-500">{eml.provider}</td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded text-[12px] sm:text-[10px] font-medium border ${
                          eml.status === "sent"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : eml.status === "simulated"
                              ? "bg-brand-gold/15 text-brand-navy border-brand-gold/30"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}
                      >
                        {eml.status === "sent"
                          ? "Trimis"
                          : eml.status === "simulated"
                            ? "Simulat (Mock)"
                            : "Eșuat"}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-gray-400 text-[13px] sm:text-[11px] tabular-nums whitespace-nowrap">
                      {new Date(eml.createdAt).toLocaleString("ro-RO")}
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

OrgPlatformBillingEmails.displayName = "OrgPlatformBillingEmails";
