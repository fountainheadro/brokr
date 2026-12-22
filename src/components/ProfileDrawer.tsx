import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  BarChart3,
  LogOut,
  Building2,
  ShieldCheck,
} from "lucide-react";
import { auth } from "../lib/firebase";
import { useLocation, useNavigate } from "react-router-dom";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { getApiAuthHeaders } from "../lib/apiAuth";
import { resolveSyncedCurrentUserProfile } from "../utils/userProfileSync";
import { canAccessAnyAgencyAdminPage } from "../core/tenancy/svc_rbac";

interface ProfileDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenStats: () => void;
}

export const ProfileDrawer: React.FC<ProfileDrawerProps> = ({
  isOpen,
  onClose,
  onOpenStats,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const currentUser = auth.currentUser;
  const { tenant, membership, tenantContext } = useTenantContext();
  const [isPlatformSuperAdmin, setIsPlatformSuperAdmin] = useState(false);

  const canOpenAgencyAdmin = canAccessAnyAgencyAdminPage(tenantContext?.role);

  useEffect(() => {
    let active = true;
    async function verifySuperAdmin() {
      if (!isOpen || !currentUser) {
        if (active) setIsPlatformSuperAdmin(false);
        return;
      }
      try {
        const headers = await getApiAuthHeaders();
        const res = await fetch("/api/platform/me", { headers });
        if (active) {
          setIsPlatformSuperAdmin(res.ok);
        }
      } catch {
        if (active) setIsPlatformSuperAdmin(false);
      }
    }
    verifySuperAdmin();
    return () => {
      active = false;
    };
  }, [isOpen, currentUser]);

  const syncedProfile = resolveSyncedCurrentUserProfile({
    user: currentUser,
    tenantContext,
    membership,
    tenant,
  });
  const userName = syncedProfile.fullName;
  const userEmail = syncedProfile.email;
  const userPhone = syncedProfile.phone;
  const userPhoto = syncedProfile.photoURL;
  const userRole = syncedProfile.roleLabel;
  const agencyName = syncedProfile.agencyName;

  const isAgencyAdminActive = location.pathname.startsWith("/agency/admin");
  const isPlatformAdminActive = location.pathname.startsWith("/platform");

  const handleLogout = async () => {
    try {
      await auth.signOut();
      onClose();
    } catch (err) {
      console.error("Eroare la deconectare:", err);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[300]">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/30 backdrop-blur-xs"
          />

          {/* Right Profile Menu (matching Sidebar main menu look & feel) */}
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
            className="fixed inset-y-0 right-0 w-[calc(100vw-3.5rem)] md:w-[260px] md:max-w-[85vw] bg-white border-l border-gray-200 shadow-2xl z-[301] flex flex-col select-none font-sans"
          >
          {/* Top Header Box (matches main header & sidebar top bar: h-14 / 56px) */}
          <div className="h-14 shrink-0 border-b border-gray-200 bg-white flex items-center justify-between px-4">
            <h3 className="text-[13px] font-semibold text-brand-navy truncate">
              Contul Meu
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer shrink-0 focus:outline-none"
              title="Închide meniul"
              aria-label="Închide meniul"
            >
              <X size={15} />
            </button>
          </div>

          {/* Current User Profile & Data Area (divided from menu below like Sidebar versioning area) */}
          <div className="shrink-0 p-4 border-b border-gray-200 bg-gray-50/80">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-md bg-brand-navy/5 border border-brand-navy/15 flex items-center justify-center overflow-hidden shrink-0">
                {userPhoto ? (
                  <img src={userPhoto} alt={userName} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-sm font-semibold text-brand-navy">
                    {userName.charAt(0).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h4 className="text-[13px] font-semibold text-brand-navy leading-tight truncate">
                    {userName}
                  </h4>
                  <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" title="Online" />
                </div>
                {userEmail && (
                  <p className="text-[11px] text-gray-500 truncate mt-0.5">{userEmail}</p>
                )}
                {userPhone && (
                  <p className="text-[11px] text-gray-500 truncate tabular-nums">{userPhone}</p>
                )}
                <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                  <span className="text-[10px] font-semibold text-brand-navy bg-brand-gold/15 px-1.5 py-0.5 rounded border border-brand-gold/30">
                    {userRole}
                  </span>
                  {agencyName && (
                    <span className="text-[10px] text-gray-500 truncate">{agencyName}</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Menu Items (exact Sidebar look & feel: icons + section names only, no descriptions) */}
          <div className="flex-1 overflow-y-auto no-scrollbar p-0 divide-y divide-gray-100 font-sans">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenStats();
              }}
              className="w-full h-12 pl-5 pr-5 rounded-none flex items-center gap-3 transition-colors cursor-pointer select-none text-left font-sans focus:outline-none text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
            >
              <BarChart3 size={18} className="text-gray-500 shrink-0" />
              <span className="text-[13px] font-sans font-medium truncate">
                Statisticile Mele
              </span>
            </button>

            {canOpenAgencyAdmin && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate("/agency/admin");
                }}
                className={`w-full h-12 pl-5 pr-5 rounded-none flex items-center gap-3 transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                  isAgencyAdminActive
                    ? "bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-brand-gold"
                    : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                }`}
              >
                <Building2
                  size={18}
                  className={isAgencyAdminActive ? "text-brand-gold shrink-0" : "text-gray-500 shrink-0"}
                />
                <span className="text-[13px] font-sans font-medium truncate">
                  Administrare Agenție
                </span>
              </button>
            )}

            {isPlatformSuperAdmin && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate("/platform/dashboard");
                }}
                className={`w-full h-12 pl-5 pr-5 rounded-none flex items-center gap-3 transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                  isPlatformAdminActive
                    ? "bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-brand-gold"
                    : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                }`}
              >
                <ShieldCheck
                  size={18}
                  className={isPlatformAdminActive ? "text-brand-gold shrink-0" : "text-gray-500 shrink-0"}
                />
                <span className="text-[13px] font-sans font-medium truncate">
                  Super Admin Platformă
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="w-full h-12 pl-5 pr-5 rounded-none flex items-center gap-3 transition-colors cursor-pointer select-none text-left font-sans focus:outline-none text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
            >
              <LogOut size={18} className="text-gray-500 shrink-0" />
              <span className="text-[13px] font-sans font-medium truncate">
                Deconectare
              </span>
            </button>
          </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
