import React from "react";
import { useNavigate } from "react-router-dom";
import { Lock, CreditCard, ArrowLeft } from "lucide-react";
import type { ModuleId } from "../../../core/subscription/typ_subscription";
import { getDefaultModuleDefinition, getModuleDisplayName } from "../../../core/subscription/cfg_modules";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { canAccessAgencyAdminPage, normalizeUserRole } from "../../../core/tenancy/svc_rbac";

export interface MolModuleLockedStateProps {
  moduleId: ModuleId;
  title?: string;
  description?: string;
  onBack?: () => void;
  backLabel?: string;
}

export const MolModuleLockedState: React.FC<MolModuleLockedStateProps> = ({
  moduleId,
  title,
  description,
  onBack,
  backLabel = "Înapoi",
}) => {
  const navigate = useNavigate();
  const { tenantContext } = useTenantContext();
  const roleKey = normalizeUserRole(tenantContext?.role);
  const canManageSubscription = canAccessAgencyAdminPage(roleKey, "subscription");
  const modDef = getDefaultModuleDefinition(moduleId);
  const displayName = title || getModuleDisplayName(moduleId);

  return (
    <div className="flex-1 h-full w-full flex items-center justify-center p-6 bg-gray-50 font-sans">
      <div className="max-w-md w-full bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
          <span className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy truncate">
            Modul neinclus în abonament
          </span>
          <span className="text-[13px] sm:text-[11px] font-medium px-2 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-200 shrink-0">
            Blocat
          </span>
        </div>

        <div className="p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-lg bg-brand-navy/5 border border-brand-navy/15 text-brand-navy flex items-center justify-center mx-auto">
            <Lock size={20} className="text-brand-gold" />
          </div>

          <div className="space-y-1.5">
            <h2 className="font-title text-[16px] sm:text-base font-semibold text-brand-navy tracking-tight">
              {displayName}
            </h2>
            <p className="text-[13px] sm:text-xs text-gray-600 leading-relaxed">
              {description ||
                modDef?.description ||
                "Acest modul nu este activat în pachetul curent al agenției."}
            </p>
          </div>

          {modDef && !modDef.isCoreFree && modDef.addonPriceMonthly > 0 && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-gray-50 border border-gray-200 text-[13px] sm:text-[11px] text-gray-700">
              <span>Disponibil ca add-on:</span>
              <strong className="font-semibold text-brand-navy">
                {modDef.addonPriceMonthly} {modDef.currency} / lună
              </strong>
            </div>
          )}

          <div className="pt-2 flex flex-col gap-2">
            {canManageSubscription ? (
              <button
                type="button"
                onClick={() => navigate("/agency/admin/subscription")}
                className="w-full h-[48px] sm:h-9 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md font-semibold text-[13px] sm:text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
              >
                <CreditCard size={14} className="text-brand-gold" />
                <span>Gestionează Abonament & Module</span>
              </button>
            ) : (
              <p className="text-[13px] sm:text-[11px] text-gray-500 bg-gray-50 border border-gray-100 rounded-md px-3 py-2">
                Contactează administratorul agenției pentru a activa acest modul în abonament.
              </p>
            )}

            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="w-full h-[44px] sm:h-8 bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 rounded-md font-medium text-[13px] sm:text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowLeft size={13} />
                <span>{backLabel}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
