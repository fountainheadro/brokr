import React, { useEffect, useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  FlaskConical,
  Search,
  PlayCircle,
  Crown,
  Briefcase,
  History,
  ArrowRight,
  AlertCircle,
  Loader2,
  Globe,
} from "lucide-react";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import { UserRole } from "../../core/tenancy/typ_tenant-context";
import { useAuth } from "../../core/auth/ctx_auth";
import { VirtualizedStack } from "../../components/VirtualizedList";
import { RESPONSIVE_CARD_GRID_COLS } from "../../utils/responsiveCardGrid";

interface AgencyTestingTarget {
  id: string;
  name: string;
  subdomain: string;
  status: string;
  planId: string;
  planDisplayName: string;
  membersCount: number;
  enabledModulesCount: number;
  branding: {
    primaryColor?: string;
    accentColor?: string;
  };
}

export const PgPlatformAgencyTesting: React.FC = () => {
  const navigate = useNavigate();
  const { startPreview } = useTenantContext();
  const { user } = useAuth();

  const [targets, setTargets] = useState<AgencyTestingTarget[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [startingTenantId, setStartingTenantId] = useState<string | null>(null);

  // Recently tested agencies stored in localStorage
  const [recentAgencies, setRecentAgencies] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem("brokr_recent_test_agencies");
      return stored ? JSON.parse(stored) : ["ten_brokr_default", "ten_agency_a"];
    } catch {
      return ["ten_brokr_default", "ten_agency_a"];
    }
  });

  useEffect(() => {
    async function loadTargets() {
      if (!user) return;
      setIsLoading(true);
      setError(null);
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/platform/preview/targets", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson?.error?.message || "Eroare la încărcarea listei de agenții pentru testare.");
        }
        const json = await res.json();
        if (json.success && json.data) {
          setTargets(json.data);
        }
      } catch (err: any) {
        setError(err?.message || "Eroare de conexiune la server.");
      } finally {
        setIsLoading(false);
      }
    }

    loadTargets();
  }, [user]);

  const handleStartTest = async (agency: AgencyTestingTarget, role: UserRole, dest: "crm" | "admin") => {
    try {
      setStartingTenantId(agency.id);
      await startPreview(agency.id, role);

      // Save to recent tested agencies
      const updatedRecents = [agency.id, ...recentAgencies.filter((id) => id !== agency.id)].slice(0, 5);
      setRecentAgencies(updatedRecents);
      localStorage.setItem("brokr_recent_test_agencies", JSON.stringify(updatedRecents));

      if (dest === "admin") {
        navigate("/agency/admin");
      } else {
        navigate("/");
      }
    } catch (err: any) {
      setError(`Eroare la pornirea testării: ${err?.message || String(err)}`);
    } finally {
      setStartingTenantId(null);
    }
  };

  const filteredTargets = useMemo(() => {
    if (!searchQuery.trim()) return targets;
    const q = searchQuery.toLowerCase().trim();
    return targets.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.subdomain.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        t.planDisplayName.toLowerCase().includes(q)
    );
  }, [targets, searchQuery]);

  const recentTargetObjects = useMemo(() => {
    return recentAgencies
      .map((id) => targets.find((t) => t.id === id))
      .filter((t): t is AgencyTestingTarget => Boolean(t));
  }, [recentAgencies, targets]);

  return (
    <CmpPlatformLayout title="Testare Agenții (Agency Preview Mode)">
      <div className="max-w-6xl mx-auto space-y-4 font-sans">
        {/* Header Notice Banner */}
        <div className="bg-white border border-gray-200 hover:border-brand-gold/50 rounded-xl overflow-hidden shadow-xs transition-all">
          <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-gold/15 border border-brand-gold/30 text-brand-gold flex items-center justify-center shrink-0">
                <FlaskConical size={14} />
              </div>
              <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                Mediu de Testare & Simulare Roluri Multi-Tenant
              </h2>
            </div>
            <span className="text-[13px] sm:text-[11px] font-sans px-2 py-0.5 leading-snug rounded bg-brand-gold/15 border border-brand-gold/30 text-brand-navy font-medium">
              Faza 7 SaaS
            </span>
          </div>
          <div className="p-4">
            <p className="text-[13px] sm:text-xs text-gray-600 leading-relaxed max-w-3xl">
              Testați aplicația din perspectiva oricărei agenții înregistrate și comutați instantaneu între rolurile de{" "}
              <strong className="text-brand-navy font-semibold">Administrator</strong> și{" "}
              <strong className="text-brand-navy font-semibold">Agent / Broker</strong>, fără a fi nevoie să vă
              deconectați sau să modificați conturile utilizatorilor. Sesiunile de simulare sunt validate pe server și
              complet izolate.
            </p>
          </div>
        </div>

        {/* Quick Access: Recently Tested Agencies */}
        {recentTargetObjects.length > 0 && (
          <div className="space-y-3">
            <h3 className="font-title flex items-center gap-2 text-[13px] sm:text-xs font-semibold text-brand-navy">
              <History size={14} className="text-brand-gold" />
              <span>Agenții Testate Recent (Acces Rapid)</span>
            </h3>

            <div className={`${RESPONSIVE_CARD_GRID_COLS} gap-4`}>
              {recentTargetObjects.map((agency) => (
                <div
                  key={`recent-${agency.id}`}
                  className="bg-white border border-gray-200 hover:border-brand-gold/50 hover:shadow-md rounded-xl overflow-hidden shadow-xs flex flex-col transition-all group"
                >
                  <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: agency.branding?.primaryColor || "#051D35" }}
                      />
                      <span className="font-title font-semibold text-[14px] sm:text-[12px] text-brand-navy truncate">{agency.name}</span>
                    </div>
                    <span className="px-2 py-0.5 leading-snug rounded text-[12px] sm:text-[10px] font-medium bg-brand-gold/15 text-brand-navy border border-brand-gold/30 shrink-0">
                      {agency.planDisplayName}
                    </span>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between gap-3 bg-white">
                    <div className="text-[13px] sm:text-[11px] text-gray-500 font-sans truncate">
                      {agency.subdomain}.ourcrm.com
                    </div>

                    <button
                      type="button"
                      onClick={() => handleStartTest(agency, "administrator", "crm")}
                      disabled={startingTenantId === agency.id}
                      className="h-[44px] sm:h-8 px-3 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md font-semibold text-[13px] sm:text-xs flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer shadow-xs"
                      title="Testează ca Administrator în CRM"
                    >
                      {startingTenantId === agency.id ? (
                        <Loader2 size={12} className="animate-spin text-brand-gold" />
                      ) : (
                        <PlayCircle size={12} className="text-brand-gold" />
                      )}
                      <span>Testează</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Main Agency Directory */}
        <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
          {/* Filter Bar */}
          <div className="px-4 py-3 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gray-50/70">
            <div className="relative flex-1 max-w-md">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Caută agenție după nume, ID, subdomeniu sau plan..."
                className="w-full h-[44px] sm:h-8 pl-8 pr-3 text-[13px] sm:text-xs font-normal bg-white border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold transition-colors"
              />
            </div>

            <div className="text-[13px] sm:text-xs text-gray-500 font-medium">
              Total disponibile: <span className="text-brand-navy font-semibold tabular-nums">{filteredTargets.length}</span> agenții
            </div>
          </div>

          {/* Table / Cards */}
          {isLoading ? (
            <div className="p-12 text-center text-[13px] sm:text-xs text-gray-500 flex flex-col items-center justify-center">
              <Loader2 size={24} className="animate-spin text-brand-gold mb-2" />
              <span>Se încarcă catalogul de agenții...</span>
            </div>
          ) : error ? (
            <div className="p-8 text-center text-[13px] sm:text-xs text-red-600 bg-red-50/50">
              <AlertCircle size={20} className="mx-auto mb-1" />
              <span>{error}</span>
            </div>
          ) : filteredTargets.length === 0 ? (
            <div className="p-12 text-center text-[13px] sm:text-xs text-gray-400">
              Nicio agenție nu corespunde criteriilor de căutare.
            </div>
          ) : (
            <VirtualizedStack
              items={filteredTargets}
              getItemKey={(agency) => agency.id}
              estimateItemHeight={78}
              overscanRatio={0.5}
              className="divide-y divide-gray-100"
              renderItem={(agency, _idx, itemRef) => (
                <div
                  ref={itemRef}
                  className="p-4 hover:bg-gray-50/70 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  {/* Agency Identification */}
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-md bg-brand-navy text-brand-gold flex items-center justify-center font-semibold text-[13px] sm:text-xs shrink-0"
                        style={{ backgroundColor: agency.branding?.primaryColor || "#051D35" }}
                      >
                        {agency.name.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="font-title font-semibold text-[13px] sm:text-xs text-brand-navy truncate">{agency.name}</h3>
                          <span
                            className={`px-2 py-0.5 leading-snug rounded text-[12px] sm:text-[10px] font-medium uppercase ${
                              agency.status === "active"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : agency.status === "trial"
                                ? "bg-brand-gold/15 text-brand-navy border border-brand-gold/30"
                                : "bg-gray-100 text-gray-600 border border-gray-200"
                            }`}
                          >
                            {agency.status}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 text-[13px] sm:text-[11px] text-gray-500 mt-1">
                          <span className="table-id-badge">{agency.id}</span>
                          <span>·</span>
                          <span className="flex items-center gap-1">
                            <Globe size={11} className="text-brand-gold" />
                            <span className="font-sans font-normal">{agency.subdomain}.ourcrm.com</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Metadata: Plan, Users, Modules */}
                  <div className="flex items-center gap-5 text-[13px] sm:text-xs shrink-0">
                    <div className="text-left">
                      <span className="text-[12px] sm:text-[10px] font-semibold text-gray-500 block">Plan tarifar</span>
                      <span className="font-medium text-brand-navy">{agency.planDisplayName}</span>
                    </div>

                    <div className="text-left">
                      <span className="text-[12px] sm:text-[10px] font-semibold text-gray-500 block">Echipă</span>
                      <span className="font-normal tabular-nums text-gray-800">{agency.membersCount} utilizatori</span>
                    </div>

                    <div className="text-left">
                      <span className="text-[12px] sm:text-[10px] font-semibold text-gray-500 block">Module active</span>
                      <span className="font-normal tabular-nums text-gray-800">{agency.enabledModulesCount}</span>
                    </div>
                  </div>

                  {/* Actions: Test as Administrator or Agent */}
                  <div className="flex items-center gap-2 shrink-0">
                    {/* Launch into CRM as Administrator */}
                    <button
                      type="button"
                      onClick={() => handleStartTest(agency, "administrator", "crm")}
                      disabled={startingTenantId === agency.id}
                      className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md font-semibold text-[13px] sm:text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                      title="Deschide CRM-ul agenției cu rol de Administrator"
                    >
                      {startingTenantId === agency.id ? (
                        <Loader2 size={13} className="animate-spin text-brand-gold" />
                      ) : (
                        <Crown size={13} className="text-brand-gold" />
                      )}
                      <span>Testează ca Admin</span>
                    </button>

                    {/* Launch into CRM as Agent */}
                    <button
                      type="button"
                      onClick={() => handleStartTest(agency, "agent", "crm")}
                      disabled={startingTenantId === agency.id}
                      className="h-[44px] sm:h-8 px-3 bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy border border-gray-200 rounded-md font-medium text-[13px] sm:text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="Deschide CRM-ul agenției cu rol de Agent"
                    >
                      <Briefcase size={13} className="text-brand-gold" />
                      <span>Testează ca Agent</span>
                    </button>

                    {/* Direct to Agency Admin */}
                    <button
                      type="button"
                      onClick={() => handleStartTest(agency, "administrator", "admin")}
                      disabled={startingTenantId === agency.id}
                      className="p-2 text-gray-400 hover:text-brand-gold hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                      title="Deschide direct Administrarea Agenției"
                    >
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
              )}
            />
          )}
        </div>
      </div>
    </CmpPlatformLayout>
  );
};
