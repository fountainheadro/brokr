import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Users,
  XCircle,
} from "lucide-react";
import type { TenantEffectiveEntitlements } from "../../../core/subscription/typ_subscription";

interface OrgAgencySubscriptionControlsProps {
  entitlements: TenantEffectiveEntitlements;
  buildAuthHeaders: () => Promise<Record<string, string>>;
  onEntitlementsUpdated: (updated: TenantEffectiveEntitlements, noticeMessage: string) => void;
  onError: (message: string) => void;
}

export const OrgAgencySubscriptionControls: React.FC<OrgAgencySubscriptionControlsProps> =
  React.memo(({ entitlements, buildAuthHeaders, onEntitlementsUpdated, onError }) => {
    const activeAgents = Math.max(1, entitlements.currentUsage.agents || 0);
    const currentSeats = Math.max(1, entitlements.seatCount || 1);
    const [targetSeats, setTargetSeats] = useState<number>(currentSeats);
    const [isSavingSeats, setIsSavingSeats] = useState(false);

    const [showCancelForm, setShowCancelForm] = useState(false);
    const [cancelReason, setCancelReason] = useState("");
    const [isMutatingRenewal, setIsMutatingRenewal] = useState(false);

    useEffect(() => {
      setTargetSeats(Math.max(1, entitlements.seatCount || 1));
    }, [entitlements.seatCount]);

    const unitPriceForInterval =
      entitlements.billingInterval === "year"
        ? entitlements.unitPriceAnnual
        : entitlements.unitPriceMonthly;
    const vatRate = entitlements.vatRate ?? 0.19;
    const projectedNet = Math.round(unitPriceForInterval * targetSeats * 100) / 100;
    const projectedGross = Math.round(projectedNet * (1 + vatRate) * 100) / 100;
    const seatsChanged = targetSeats !== currentSeats;

    const handleSaveSeats = async () => {
      setIsSavingSeats(true);
      try {
        const headers = await buildAuthHeaders();
        const res = await fetch("/api/tenant/subscription/seats", {
          method: "PATCH",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ seatCount: targetSeats }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json?.error?.message || "Actualizarea locurilor a eșuat.");
        }
        onEntitlementsUpdated(
          json.data.entitlements,
          `Numărul de locuri licențiate a fost actualizat la ${targetSeats} ${targetSeats === 1 ? "agent" : "agenți"}.`
        );
      } catch (err: any) {
        onError(err?.message || "Eroare la actualizarea locurilor.");
      } finally {
        setIsSavingSeats(false);
      }
    };

    const handleScheduleCancel = async () => {
      setIsMutatingRenewal(true);
      try {
        const headers = await buildAuthHeaders();
        const res = await fetch("/api/tenant/subscription/cancel", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ reason: cancelReason.trim() || undefined }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json?.error?.message || "Programarea anulării a eșuat.");
        }
        setShowCancelForm(false);
        setCancelReason("");
        onEntitlementsUpdated(
          json.data.entitlements,
          `Reînnoirea automată a fost oprită. Accesul rămâne activ până la ${new Date(
            json.data.entitlements.currentPeriodEnd
          ).toLocaleDateString("ro-RO")}.`
        );
      } catch (err: any) {
        onError(err?.message || "Eroare la programarea anulării.");
      } finally {
        setIsMutatingRenewal(false);
      }
    };

    const handleReactivate = async () => {
      setIsMutatingRenewal(true);
      try {
        const headers = await buildAuthHeaders();
        const res = await fetch("/api/tenant/subscription/reactivate", {
          method: "POST",
          headers,
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json?.error?.message || "Reactivarea reînnoirii a eșuat.");
        }
        onEntitlementsUpdated(
          json.data.entitlements,
          "Reînnoirea automată a abonamentului a fost reactivată cu succes."
        );
      } catch (err: any) {
        onError(err?.message || "Eroare la reactivarea abonamentului.");
      } finally {
        setIsMutatingRenewal(false);
      }
    };

    const isClosedPermanently =
      entitlements.subscriptionStatus === "cancelled" ||
      entitlements.subscriptionStatus === "expired";

    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left: Quick Per-Seat Scaling */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-xs p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <h3 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy inline-flex items-center gap-1.5">
                <Users size={14} className="text-brand-gold" />
                <span>Scalare Rapidă Locuri (Agenți)</span>
              </h3>
              <span className="text-[13px] sm:text-[11px] text-gray-500 tabular-nums">
                Activi: <strong className="text-brand-navy">{entitlements.currentUsage.agents}</strong> /{" "}
                {currentSeats}
              </span>
            </div>
            <p className="text-[13px] sm:text-[11px] text-gray-500">
              Ajustați instant numărul de licențe per agent. Nu puteți scădea sub numărul de agenți activi din echipă.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 bg-gray-50 border border-gray-200 rounded-lg p-3">
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                disabled={isSavingSeats || targetSeats <= activeAgents}
                onClick={() => setTargetSeats((prev) => Math.max(activeAgents, prev - 1))}
                aria-label="Scade un loc agent"
                className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md border border-gray-300 bg-white hover:bg-gray-100 text-brand-navy inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <Minus size={13} />
              </button>
              <input
                type="number"
                min={activeAgents}
                max={500}
                value={targetSeats}
                onChange={(e) => {
                  const val = Math.round(Number(e.target.value) || activeAgents);
                  setTargetSeats(Math.min(500, Math.max(activeAgents, val)));
                }}
                className="w-16 h-[40px] sm:h-7 text-center text-[13px] sm:text-xs font-semibold text-brand-navy bg-white border border-gray-300 rounded-md tabular-nums"
              />
              <button
                type="button"
                disabled={isSavingSeats || targetSeats >= 500}
                onClick={() => setTargetSeats((prev) => Math.min(500, prev + 1))}
                aria-label="Adaugă un loc agent"
                className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md border border-gray-300 bg-white hover:bg-gray-100 text-brand-navy inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <Plus size={13} />
              </button>
            </div>

            <div className="text-right tabular-nums">
              <div className="text-[13px] sm:text-xs font-semibold text-brand-navy">
                {projectedNet.toLocaleString("ro-RO", { maximumFractionDigits: 2 })}{" "}
                {entitlements.currency} + TVA /{" "}
                {entitlements.billingInterval === "year" ? "an" : "lună"}
              </div>
              <div className="text-[12px] sm:text-[10px] text-gray-500">
                Total cu TVA ({Math.round(vatRate * 100)}%):{" "}
                {projectedGross.toLocaleString("ro-RO", { maximumFractionDigits: 2 })}{" "}
                {entitlements.currency}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="button"
              disabled={!seatsChanged || isSavingSeats}
              onClick={handleSaveSeats}
              className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md text-[13px] sm:text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors"
            >
              {isSavingSeats ? (
                <Loader2 size={13} className="animate-spin text-brand-gold" />
              ) : (
                <CheckCircle2 size={13} className="text-brand-gold" />
              )}
              <span>Salvează Locurile</span>
            </button>
          </div>
        </div>

        {/* Right: Renewal & Self-Service Cancellation Control */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-xs p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <h3 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy">
                Reînnoire Automată & Anulare
              </h3>
              <span
                className={`px-2 py-0.5 rounded text-[12px] sm:text-[10px] font-medium border ${
                  entitlements.cancelAtPeriodEnd
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : isClosedPermanently
                      ? "bg-gray-100 text-gray-600 border-gray-200"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200"
                }`}
              >
                {entitlements.cancelAtPeriodEnd
                  ? "Anulare programată"
                  : isClosedPermanently
                    ? "Închis"
                    : "Reînnoire activă"}
              </span>
            </div>

            {entitlements.cancelAtPeriodEnd ? (
              <div className="mt-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[13px] sm:text-[11px] flex items-start gap-2">
                <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  Abonamentul se va opri automat pe{" "}
                  <strong>
                    {new Date(entitlements.currentPeriodEnd).toLocaleDateString("ro-RO")}
                  </strong>
                  . Până atunci păstrați acces complet la toate modulele active.
                </div>
              </div>
            ) : (
              <p className="text-[13px] sm:text-[11px] text-gray-500 mt-1">
                {isClosedPermanently
                  ? "Abonamentul este închis. Selectați un nou plan din configurator pentru reactivare."
                  : `Abonamentul se reînnoiește automat la scadența din ${new Date(
                      entitlements.currentPeriodEnd
                    ).toLocaleDateString("ro-RO")}. Puteți programa anularea oricând, fără pierderea datelor.`}
              </p>
            )}
          </div>

          {!isClosedPermanently && (
            <div>
              {entitlements.cancelAtPeriodEnd ? (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={isMutatingRenewal}
                    onClick={handleReactivate}
                    className="h-[44px] sm:h-8 px-3.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md text-[13px] sm:text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isMutatingRenewal ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <RefreshCw size={13} />
                    )}
                    <span>Reactivează Reînnoirea Automată</span>
                  </button>
                </div>
              ) : showCancelForm ? (
                <div className="space-y-2.5 bg-rose-50/60 border border-rose-200 rounded-lg p-3">
                  <input
                    type="text"
                    maxLength={250}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Motiv opțional (ne ajută să îmbunătățim brokr.)..."
                    className="w-full h-[44px] sm:h-8 px-2.5 text-[13px] sm:text-xs bg-white border border-rose-200 rounded-md"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={isMutatingRenewal}
                      onClick={() => {
                        setShowCancelForm(false);
                        setCancelReason("");
                      }}
                      className="h-[40px] sm:h-7 px-3 bg-white hover:bg-gray-50 border border-gray-200 text-gray-600 rounded-md text-[13px] sm:text-[11px] font-medium cursor-pointer"
                    >
                      Renunță
                    </button>
                    <button
                      type="button"
                      disabled={isMutatingRenewal}
                      onClick={handleScheduleCancel}
                      className="h-[40px] sm:h-7 px-3 bg-rose-700 hover:bg-rose-800 text-white rounded-md text-[13px] sm:text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {isMutatingRenewal ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <XCircle size={12} />
                      )}
                      <span>Confirmă Anularea la Scadență</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowCancelForm(true)}
                    className="h-[44px] sm:h-8 px-3 bg-white hover:bg-rose-50 border border-gray-200 hover:border-rose-200 text-gray-600 hover:text-rose-700 rounded-md text-[13px] sm:text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <XCircle size={13} />
                    <span>Programează Anulare</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  });

OrgAgencySubscriptionControls.displayName = "OrgAgencySubscriptionControls";
