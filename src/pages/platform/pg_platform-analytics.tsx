import React, { useEffect, useState } from "react";
import { TrendingUp, HardDrive, Cpu } from "lucide-react";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { AtmProgressBar } from "../../ui/atoms/common/atm_progress-bar";
import { useAuth } from "../../core/auth/ctx_auth";

export const PgPlatformAnalytics: React.FC = () => {
  const { user } = useAuth();
  const [metrics, setMetrics] = useState<any | null>(null);
  const [, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    async function loadAnalytics() {
      if (!user) return;
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/platform/analytics", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success) setMetrics(json.data);
        }
      } catch (err) {
        console.error("Failed to load platform analytics:", err);
      } finally {
        setIsLoading(false);
      }
    }

    loadAnalytics();
  }, [user]);

  return (
    <CmpPlatformLayout title="Analitice Globale Platformă">
      <div className="space-y-4">
        {/* Top Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-gray-200 hover:border-brand-gold/50 hover:shadow-md rounded-xl overflow-hidden shadow-xs flex flex-col transition-all">
            <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
              <span className="font-title text-[14px] sm:text-[12px] font-medium text-brand-navy">Creștere Agenții</span>
              <TrendingUp size={14} className="text-brand-gold" />
            </div>
            <div className="p-4 flex-1">
              <p className="text-[25px] sm:text-2xl font-semibold text-brand-navy font-sans tabular-nums">{metrics?.agenciesGrowthRate || "+18%"}</p>
            </div>
            <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[13px] sm:text-[11px] text-emerald-700 font-medium flex items-center gap-1">
              <TrendingUp size={12} />
              <span>Tendință pozitivă lună-la-lună</span>
            </div>
          </div>

          <div className="bg-white border border-gray-200 hover:border-brand-gold/50 hover:shadow-md rounded-xl overflow-hidden shadow-xs flex flex-col transition-all">
            <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100">
              <span className="font-title text-[14px] sm:text-[12px] font-medium text-brand-navy">Utilizatori Activi Lunari</span>
            </div>
            <div className="p-4 flex-1">
              <p className="text-[25px] sm:text-2xl font-semibold text-brand-navy font-sans tabular-nums">{metrics?.monthlyActiveAgents || 42}</p>
            </div>
            <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-500">
              Brokeri și asistenți activi în CRM
            </div>
          </div>

          <div className="bg-white border border-gray-200 hover:border-brand-gold/50 hover:shadow-md rounded-xl overflow-hidden shadow-xs flex flex-col transition-all">
            <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100">
              <span className="font-title text-[14px] sm:text-[12px] font-medium text-brand-navy">Total Agenții Înregistrate</span>
            </div>
            <div className="p-4 flex-1">
              <p className="text-[25px] sm:text-2xl font-semibold text-brand-navy font-sans tabular-nums">{metrics?.totalAgencies || 4}</p>
            </div>
            <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-500 font-normal tabular-nums">
              {metrics?.activeAgencies || 0} active • {metrics?.trialAgencies || 0} în trial
            </div>
          </div>
        </div>

        {/* Utilization Gauges */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white border border-gray-200 hover:border-brand-gold/50 hover:shadow-md rounded-xl overflow-hidden shadow-xs transition-all">
            <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
              <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy flex items-center gap-2">
                <HardDrive size={14} className="text-brand-gold" />
                <span>Utilizare Capacitate Stocare Platformă</span>
              </h3>
              <span className="px-2 py-0.5 leading-snug rounded text-[13px] sm:text-[11px] font-semibold tabular-nums bg-brand-gold/15 text-brand-navy border border-brand-gold/30">
                {metrics?.storageUtilizationPercent || 48}%
              </span>
            </div>
            <div className="p-4 space-y-3">
              <AtmProgressBar value={metrics?.storageUtilizationPercent || 48} max={100} size="md" variant="brand" />
              <p className="text-[13px] sm:text-[11px] text-gray-500 leading-relaxed">
                Consum stocare documente și imagini optimizate pe întreg clusterul de agenții.
              </p>
            </div>
          </div>

          <div className="bg-white border border-gray-200 hover:border-brand-gold/50 hover:shadow-md rounded-xl overflow-hidden shadow-xs transition-all">
            <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
              <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy flex items-center gap-2">
                <Cpu size={14} className="text-brand-gold" />
                <span>Utilizare Cotă Tokeni AI Platformă</span>
              </h3>
              <span className="px-2 py-0.5 leading-snug rounded text-[13px] sm:text-[11px] font-semibold tabular-nums bg-brand-gold/15 text-brand-navy border border-brand-gold/30">
                {metrics?.aiTokensMonthlyUtilizationPercent || 62}%
              </span>
            </div>
            <div className="p-4 space-y-3">
              <AtmProgressBar
                value={metrics?.aiTokensMonthlyUtilizationPercent || 62}
                max={100}
                size="md"
                variant="accent"
              />
              <p className="text-[13px] sm:text-[11px] text-gray-500 leading-relaxed">
                Consum global generare descrieri imobiliare și extragere date Gemini.
              </p>
            </div>
          </div>
        </div>
      </div>
    </CmpPlatformLayout>
  );
};
