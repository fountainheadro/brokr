import React, { useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { 
  FlaskConical, 
  Crown, 
  Briefcase, 
  LogOut, 
  Building2, 
  Loader2,
  Check
} from "lucide-react";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { UserRole } from "../../../core/tenancy/typ_tenant-context";
import {
  ALL_USER_ROLES,
  ROLE_DISPLAY_LABELS,
  normalizeUserRole,
  canAccessAgencyAdminPath,
  canAccessAnyAgencyAdminPage,
} from "../../../core/tenancy/svc_rbac";

export const MolPreviewBanner: React.FC = () => {
  const { previewSession, switchSimulatedRole, exitPreview } = useTenantContext();
  const navigate = useNavigate();
  const location = useLocation();

  const [isSwitching, setIsSwitching] = useState<boolean>(false);
  const [isExiting, setIsExiting] = useState<boolean>(false);

  if (!previewSession) {
    return null;
  }

  const currentRole = normalizeUserRole(previewSession.simulatedRole, "administrator");

  const handleRoleChange = async (newRole: UserRole) => {
    if (newRole === currentRole || isSwitching) return;
    try {
      setIsSwitching(true);
      await switchSimulatedRole(newRole);

      if (location.pathname.startsWith("/agency/admin") && !canAccessAgencyAdminPath(newRole, location.pathname)) {
        navigate(canAccessAnyAgencyAdminPage(newRole) ? "/agency/admin" : "/");
      }
    } catch (err: any) {
      console.error("Eroare la schimbarea rolului de testare:", err);
    } finally {
      setIsSwitching(false);
    }
  };

  const handleExit = async () => {
    if (isExiting) return;
    try {
      setIsExiting(true);
      await exitPreview();
      navigate("/platform/agency-testing");
    } catch (err: any) {
      console.error("Eroare la ieșirea din testare:", err);
      navigate("/platform/dashboard");
    } finally {
      setIsExiting(false);
    }
  };

  return (
    <div className="sticky top-0 z-[9999] w-full bg-brand-gold text-white border-b border-brand-gold-hover shadow-md select-none font-sans text-[13px] sm:text-xs">
      <div className="max-w-7xl mx-auto px-4 py-2 flex flex-wrap items-center justify-between gap-4">
        {/* Left: Agency Identifier & Banner Notice */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-2 py-1 leading-none rounded bg-brand-navy text-white font-semibold text-[13px] sm:text-[11px] tracking-wide uppercase shadow-2xs">
            <FlaskConical size={13} className="text-brand-gold" />
            <span>MOD TESTARE</span>
          </div>

          <div className="flex items-center gap-1 text-[15px] sm:text-[13px] font-semibold text-brand-navy">
            <span>Agenție:</span>
            <span className="font-normal underline decoration-brand-navy/30 underline-offset-2">
              {previewSession.tenantName}
            </span>
            <span className="text-[13px] sm:text-[11px] font-sans text-brand-navy/75 font-normal ml-1">
              ({previewSession.tenantId})
            </span>
          </div>
        </div>

        {/* Center: Interactive Role Switcher (all 5 agency roles) */}
        <div className="flex flex-wrap items-center gap-1 bg-brand-navy/15 p-1 rounded-lg border border-brand-navy/20">
          <span className="text-[13px] sm:text-[11px] font-semibold text-brand-navy px-2">Rol Simulat:</span>

          {ALL_USER_ROLES.map((roleOpt) => {
            const isSelected = currentRole === roleOpt;
            return (
              <button
                key={roleOpt}
                type="button"
                onClick={() => handleRoleChange(roleOpt)}
                disabled={isSwitching}
                className={`px-2.5 py-1 rounded-md text-[13px] sm:text-[11px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                  isSelected
                    ? "bg-brand-navy text-white shadow-2xs"
                    : "text-brand-navy hover:bg-brand-navy/15"
                }`}
              >
                {roleOpt === "administrator" ? (
                  <Crown size={12} className={isSelected ? "text-brand-gold" : "text-brand-navy"} />
                ) : (
                  <Briefcase size={12} className={isSelected ? "text-brand-gold" : "text-brand-navy"} />
                )}
                <span>{ROLE_DISPLAY_LABELS[roleOpt]}</span>
                {isSelected && <Check size={11} className="text-brand-gold" />}
              </button>
            );
          })}

          {isSwitching && <Loader2 size={13} className="animate-spin text-brand-navy ml-1" />}
        </div>

        {/* Right: Quick Target Navigation & Exit Button */}
        <div className="flex items-center gap-2">
          {/* Quick return to CRM when inside Agency Admin */}
          {location.pathname.startsWith("/agency/admin") && (
            <Link
              to="/"
              className="px-3 py-1 rounded bg-white/20 hover:bg-white/30 text-brand-navy font-semibold text-[13px] sm:text-[11px] flex items-center gap-1 transition-colors"
            >
              <Building2 size={12} />
              <span>Deschide CRM</span>
            </Link>
          )}

          {/* Exit Preview Button */}
          <button
            type="button"
            onClick={handleExit}
            disabled={isExiting}
            className="px-3 py-1 bg-red-700 hover:bg-red-800 text-white rounded font-semibold text-[13px] sm:text-[11px] flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
            title="Încheie sesiunea de testare și revino la Super Admin"
          >
            {isExiting ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <LogOut size={12} />
            )}
            <span>IEȘIRE DIN TESTARE</span>
          </button>
        </div>
      </div>
    </div>
  );
};
