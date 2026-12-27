import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AlertTriangle, Clock, CreditCard } from "lucide-react";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { isFullAgencyAdminRole } from "../../../core/tenancy/svc_rbac";

/**
 * Unobtrusive global subscription lifecycle banner for Agency CRM workspaces.
 * Surfaces proactive countdowns for expiring trials (<= 7 days), urgent 7-day grace periods
 * (`past_due`), and suspended/cancelled states with a direct CTA to `/agency/admin/subscription`.
 */
export const MolSubscriptionStatusBanner: React.FC = React.memo(() => {
  const { subscriptionSummary, tenantContext, isPlatformAdminHost } = useTenantContext();
  const location = useLocation();
  const navigate = useNavigate();

  if (
    isPlatformAdminHost ||
    !subscriptionSummary ||
    !tenantContext ||
    location.pathname.startsWith("/platform") ||
    location.pathname.startsWith("/signup") ||
    location.pathname.startsWith("/agency/admin/subscription")
  ) {
    return null;
  }

  const { status, isTrial, isInGracePeriod, daysRemainingInTrial, daysRemainingInGrace, planDisplayName } =
    subscriptionSummary;

  const isAdmin = isFullAgencyAdminRole(tenantContext.role);

  const showTrialBanner =
    (status === "trialing" || isTrial) &&
    typeof daysRemainingInTrial === "number" &&
    daysRemainingInTrial <= 7;
  const showGraceBanner = status === "past_due" || isInGracePeriod;
  const showSuspendedBanner = status === "suspended" || status === "cancelled";

  if (!showTrialBanner && !showGraceBanner && !showSuspendedBanner) {
    return null;
  }

  if (showSuspendedBanner) {
    return (
      <div className="w-full bg-rose-700 text-white px-4 py-2 text-[13px] sm:text-xs flex flex-wrap items-center justify-between gap-2 shadow-xs z-40">
        <div className="flex items-center gap-2 min-w-0">
          <AlertTriangle size={14} className="shrink-0 text-rose-200" />
          <span className="font-medium truncate">
            Abonamentul agenției ({planDisplayName}) este {status === "cancelled" ? "anulat" : "suspendat"}.
            {isAdmin
              ? " Reactivați planul pentru a reda accesul complet echipei."
              : " Contactați administratorul agenției pentru reactivare."}
          </span>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => navigate("/agency/admin/subscription")}
            className="h-[40px] sm:h-7 px-3 rounded bg-white text-rose-800 hover:bg-rose-50 font-semibold text-[13px] sm:text-[11px] inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
          >
            <CreditCard size={12} />
            <span>Reactivează Abonamentul</span>
          </button>
        )}
      </div>
    );
  }

  if (showGraceBanner) {
    const graceDays = Math.max(0, Number(daysRemainingInGrace ?? 0));
    return (
      <div className="w-full bg-amber-50 border-b border-amber-200 text-amber-950 px-4 py-2 text-[13px] sm:text-xs flex flex-wrap items-center justify-between gap-2 z-40">
        <div className="flex items-center gap-2 min-w-0">
          <AlertTriangle size={14} className="shrink-0 text-amber-600" />
          <span className="truncate">
            <strong>Perioadă de grație activă:</strong> mai aveți{" "}
            <strong>
              {graceDays} {graceDays === 1 ? "zi" : "zile"}
            </strong>{" "}
            pentru a confirma plata abonamentului {planDisplayName} și a evita suspendarea automată.
          </span>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => navigate("/agency/admin/subscription")}
            className="h-[40px] sm:h-7 px-3 rounded bg-brand-navy hover:bg-brand-navy-hover text-white font-semibold text-[13px] sm:text-[11px] inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
          >
            <CreditCard size={12} className="text-brand-gold" />
            <span>Confirmă Plata</span>
          </button>
        )}
      </div>
    );
  }

  const trialDays = Math.max(0, Number(daysRemainingInTrial ?? 0));
  return (
    <div className="w-full bg-brand-navy text-white px-4 py-1.5 text-[13px] sm:text-xs flex flex-wrap items-center justify-between gap-2 z-40">
      <div className="flex items-center gap-2 min-w-0">
        <Clock size={13} className="shrink-0 text-brand-gold" />
        <span className="truncate text-white/90">
          Perioada gratuită de probă ({planDisplayName}) se încheie în{" "}
          <strong className="text-brand-gold">
            {trialDays} {trialDays === 1 ? "zi" : "zile"}
          </strong>
          .
        </span>
      </div>
      {isAdmin && (
        <button
          type="button"
          onClick={() => navigate("/agency/admin/subscription")}
          className="h-6 px-2.5 rounded bg-brand-gold hover:bg-[#a98352] text-brand-navy font-semibold text-[13px] sm:text-[11px] cursor-pointer shrink-0 transition-colors"
        >
          Alege Pachetul
        </button>
      )}
    </div>
  );
});

MolSubscriptionStatusBanner.displayName = "MolSubscriptionStatusBanner";
