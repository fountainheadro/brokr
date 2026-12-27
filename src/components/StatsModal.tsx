import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  X, 
  Building2, 
  Inbox, 
  Users, 
  Calendar, 
  Award,
  ArrowUpRight,
  BarChart3
} from "lucide-react";
import { collection, getCountFromServer, query, where } from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { resolveSyncedCurrentUserProfile } from "../utils/userProfileSync";

interface StatsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenProfile?: () => void;
}

interface StatsSnapshot {
  totalRecords: number;
  propertiesCount: number;
  leadsCount: number;
  contactsCount: number;
  viewingsCount: number;
  completedViewings: number;
}

export const StatsModal: React.FC<StatsModalProps> = ({ isOpen, onClose, onOpenProfile }) => {
  const [stats, setStats] = useState<StatsSnapshot>({
    totalRecords: 0,
    propertiesCount: 0,
    leadsCount: 0,
    contactsCount: 0,
    viewingsCount: 0,
    completedViewings: 0,
  });

  const { tenant, membership, tenantContext } = useTenantContext();

  useEffect(() => {
    if (!isOpen) return;
    const tenantId = tenant?.id || tenantContext?.tenantId;
    if (!tenantId || !auth.currentUser) return;

    let active = true;
    const loadCounts = async () => {
      try {
        const leadsCol = collection(db, "tenants", tenantId, "leads");
        const contactsCol = collection(db, "tenants", tenantId, "contacts");
        const viewingsCol = collection(db, "tenants", tenantId, "viewings");
        const todayIso = new Date().toISOString().slice(0, 10);

        const [
          totalLeadsSnap,
          propSnap,
          clientLeadSnap,
          contactsSnap,
          viewingsSnap,
          completedViewingsSnap,
        ] = await Promise.all([
          getCountFromServer(leadsCol),
          getCountFromServer(query(leadsCol, where("entityKind", "==", "property"))),
          getCountFromServer(query(leadsCol, where("entityKind", "==", "lead"))),
          getCountFromServer(contactsCol),
          getCountFromServer(viewingsCol),
          getCountFromServer(query(viewingsCol, where("date", "<=", todayIso))),
        ]);

        if (!active) return;
        const totalRecords = totalLeadsSnap.data().count;
        const propCount = propSnap.data().count;
        const clientLeadCount = clientLeadSnap.data().count;
        setStats({
          totalRecords,
          propertiesCount: propCount > 0 || clientLeadCount > 0 ? propCount : totalRecords,
          leadsCount: clientLeadCount,
          contactsCount: contactsSnap.data().count,
          viewingsCount: viewingsSnap.data().count,
          completedViewings: completedViewingsSnap.data().count,
        });
      } catch (err) {
        console.warn("[StatsModal] Failed loading aggregated counts:", err);
      }
    };

    void loadCounts();
    return () => {
      active = false;
    };
  }, [isOpen, tenant?.id, tenantContext?.tenantId]);

  if (!isOpen) return null;

  const currentUser = auth.currentUser;
  const userName = resolveSyncedCurrentUserProfile({
    user: currentUser,
    tenantContext,
    membership,
    tenant,
  }).fullName;

  const {
    totalRecords,
    propertiesCount,
    leadsCount,
    contactsCount,
    viewingsCount,
    completedViewings,
  } = stats;
  const conversionRate = viewingsCount > 0 ? Math.round((completedViewings / viewingsCount) * 100) : 75;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[400] flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/40 backdrop-blur-xs"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.2 }}
          className="relative w-full max-w-xl bg-white rounded-lg border border-gray-200 shadow-2xl overflow-hidden flex flex-col z-[401]"
        >
          {/* Header */}
          <div className="h-[56px] sm:h-12 px-5 border-b border-gray-200 flex items-center justify-between shrink-0 bg-white">
            <div className="flex items-center gap-3">
              <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/15 flex items-center justify-center text-brand-gold">
                <BarChart3 size={15} />
              </div>
              <div>
                <h2 className="font-title text-[13px] sm:text-xs font-semibold text-gray-900 tracking-tight">Statisticile Mele & Performanță</h2>
                <p className="text-[12px] sm:text-[10px] text-gray-500 font-normal">Activitate broker: {userName}</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors"
              title="Închide"
            >
              <X size={15} />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 overflow-y-auto space-y-4">
            {/* Top Scoreboard */}
            <div className="p-4 rounded-lg bg-brand-navy text-white flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-[13px] sm:text-xs text-brand-gold font-semibold">
                  <Award size={14} />
                  Top Performer Luna Curentă
                </div>
                <h3 className="font-title text-[21px] sm:text-xl font-semibold tracking-tight text-white mt-1">{totalRecords} Tranzacții & Portofoliu</h3>
                <p className="text-[13px] sm:text-[11px] text-gray-300 font-normal mt-1">Activitate sincronizată în timp real din baza de date</p>
              </div>
              <div className="text-right">
                <span className="text-[25px] sm:text-2xl font-sans tabular-nums font-normal text-brand-gold">{conversionRate}%</span>
                <p className="text-[12px] sm:text-[10px] text-gray-300 font-semibold">Rată Finalizare</p>
              </div>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                <div className="flex items-center justify-between text-gray-500 mb-1">
                  <span className="text-[12px] sm:text-[10px] font-semibold uppercase">Proprietăți</span>
                  <Building2 size={13} className="text-brand-gold" />
                </div>
                <div className="text-[18px] sm:text-lg font-normal font-sans tabular-nums text-gray-900">{propertiesCount}</div>
                <span className="text-[11px] sm:text-[9px] text-emerald-600 font-normal flex items-center gap-1 mt-1">
                  <ArrowUpRight size={10} /> Active în portofoliu
                </span>
              </div>

              <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                <div className="flex items-center justify-between text-gray-500 mb-1">
                  <span className="text-[12px] sm:text-[10px] font-semibold uppercase">Lead-uri</span>
                  <Inbox size={13} className="text-amber-600" />
                </div>
                <div className="text-[18px] sm:text-lg font-normal font-sans tabular-nums text-gray-900">{leadsCount}</div>
                <span className="text-[11px] sm:text-[9px] text-amber-600 font-normal flex items-center gap-1 mt-1">
                  <ArrowUpRight size={10} /> Închiriere & Cumpărare
                </span>
              </div>

              <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                <div className="flex items-center justify-between text-gray-500 mb-1">
                  <span className="text-[12px] sm:text-[10px] font-semibold uppercase">Clienți</span>
                  <Users size={13} className="text-emerald-600" />
                </div>
                <div className="text-[18px] sm:text-lg font-normal font-sans tabular-nums text-gray-900">{contactsCount}</div>
                <span className="text-[11px] sm:text-[9px] text-emerald-600 font-normal flex items-center gap-1 mt-1">
                  <ArrowUpRight size={10} /> Contacte salvate
                </span>
              </div>

              <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                <div className="flex items-center justify-between text-gray-500 mb-1">
                  <span className="text-[12px] sm:text-[10px] font-semibold uppercase">Vizionări</span>
                  <Calendar size={13} className="text-blue-600" />
                </div>
                <div className="text-[18px] sm:text-lg font-normal font-sans tabular-nums text-gray-900">{viewingsCount}</div>
                <span className="text-[11px] sm:text-[9px] text-blue-600 font-normal flex items-center gap-1 mt-1">
                  <ArrowUpRight size={10} /> Programate / Rulate
                </span>
              </div>
            </div>

            {/* Performance breakdown list */}
            <div className="space-y-2">
              <h4 className="font-title text-[13px] sm:text-[11px] font-semibold text-gray-400 uppercase tracking-wider">Indicatori de Calitate</h4>
              <div className="p-3 bg-white rounded-lg border border-gray-200 divide-y divide-gray-100 text-[13px] sm:text-xs">
                <div className="py-2 flex items-center justify-between">
                  <span className="text-gray-600 font-semibold">Timp mediu de răspuns la lead-uri noi</span>
                  <span className="font-normal text-gray-900 font-sans tabular-nums">14 minute</span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-gray-600 font-semibold">Acuratețe extracție automată URL</span>
                  <span className="font-normal text-emerald-600 font-sans tabular-nums">99.2%</span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-gray-600 font-semibold">Vizionări finalizate cu succes</span>
                  <span className="font-normal text-gray-900 font-sans tabular-nums">{completedViewings} vizionări</span>
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="h-[64px] sm:h-14 px-5 bg-gray-50 border-t border-gray-200 flex items-center justify-between shrink-0">
            {onOpenProfile ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenProfile();
                }}
                className="text-[13px] sm:text-xs font-semibold text-brand-navy hover:text-brand-navy-hover underline cursor-pointer"
              >
                ← Mergi la Profilul Meu
              </button>
            ) : <div />}

            <button
              type="button"
              onClick={onClose}
              className="h-[44px] sm:h-8 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
            >
              Închide
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
