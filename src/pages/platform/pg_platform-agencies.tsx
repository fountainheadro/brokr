import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Search,
  Eye,
  Lock,
  Unlock,
  Crown,
  Briefcase,
  Loader2,
} from "lucide-react";
import toast from "react-hot-toast";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { AtmPlatformBadge, PlatformTenantStatus } from "../../ui/atoms/platform/atm_platform-badge";
import { OrgDrawerBase } from "../../ui/organisms/common/org_drawer-base";
import { MolSubmenuTabs, type SubmenuTabItem } from "../../ui/molecules/common/mol_submenu-tabs";
import { useAuth } from "../../core/auth/ctx_auth";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import type { UserRole } from "../../core/tenancy/typ_tenant-context";
import { apiFetchJson, isAbortError } from "../../lib/apiAuth";
import { VirtualizedTbody } from "../../components/VirtualizedList";

type AgencyStatusFilter = "all" | "active" | "trial" | "suspended";

const STATUS_TABS: ReadonlyArray<SubmenuTabItem<AgencyStatusFilter>> = [
  { id: "all", label: "Toate" },
  { id: "active", label: "Active" },
  { id: "trial", label: "Trial" },
  { id: "suspended", label: "Suspendate" },
];

export const PgPlatformAgencies: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { startPreview } = useTenantContext();
  const [agencies, setAgencies] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<AgencyStatusFilter>("all");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [previewingId, setPreviewingId] = useState<string | null>(null);

  // Status mutation drawer state
  const [selectedAgency, setSelectedAgency] = useState<any | null>(null);
  const [statusAction, setStatusAction] = useState<"suspend" | "activate" | null>(null);
  const [statusReason, setStatusReason] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const handleStartPreview = async (agencyId: string, role: UserRole) => {
    try {
      setPreviewingId(`${agencyId}:${role}`);
      await startPreview(agencyId, role);
      navigate("/");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Eroare la pornirea modului de testare.");
    } finally {
      setPreviewingId(null);
    }
  };

  const loadAgencies = useCallback(
    async (signal?: AbortSignal) => {
      if (!user) return;
      try {
        const params = new URLSearchParams();
        if (searchQuery.trim()) params.set("q", searchQuery.trim());
        if (statusFilter !== "all") params.set("status", statusFilter);
        const queryString = params.toString();
        const url = queryString ? `/api/platform/agencies?${queryString}` : "/api/platform/agencies";

        const json = await apiFetchJson<{ success?: boolean; data?: any[] }>(url, { signal });
        if (signal?.aborted) return;
        if (json.success && Array.isArray(json.data)) {
          setAgencies(json.data);
        }
      } catch (err: unknown) {
        if (signal?.aborted || isAbortError(err)) return;
        console.error("Error loading agencies:", err);
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [user, searchQuery, statusFilter]
  );

  // Debounce search input slightly to avoid firing a network request on every keystroke
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void loadAgencies(controller.signal);
    }, searchQuery ? 200 : 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadAgencies, searchQuery]);

  const handleUpdateStatus = async () => {
    if (!selectedAgency || !statusAction || !user) return;
    setIsSubmitting(true);
    try {
      const targetStatus: PlatformTenantStatus = statusAction === "suspend" ? "suspended" : "active";

      await apiFetchJson(`/api/platform/agencies/${selectedAgency.id}/status`, {
        method: "POST",
        body: {
          status: targetStatus,
          reason: statusReason || `Acțiune executată din panoul Super Admin de ${user.email}`,
        },
      });

      toast.success(
        statusAction === "suspend" ? "Agenția a fost suspendată." : "Agenția a fost reactivată."
      );
      await loadAgencies();
      setSelectedAgency(null);
      setStatusAction(null);
      setStatusReason("");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Eroare la modificarea statusului agenției.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <CmpPlatformLayout title="Gestiune Agenții Platformă">
      <div className="space-y-4">
        {/* Filters and Search Bar */}
        <div className="bg-white border border-gray-200 rounded-xl px-4 py-3 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3 text-[13px] sm:text-xs">
          <div className="relative w-full sm:w-80">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Caută după nume, subdomeniu sau ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-[44px] sm:h-8 pl-8 pr-3 bg-gray-50 border border-gray-200 rounded-md focus:outline-none focus:bg-white focus:border-brand-gold font-sans font-normal text-[13px] sm:text-xs transition-colors"
            />
          </div>

          <MolSubmenuTabs<AgencyStatusFilter>
            tabs={STATUS_TABS}
            activeId={statusFilter}
            onSelect={setStatusFilter}
            className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0"
            mobileDropdown
            mobileAriaLabel="Filtrează agențiile după status"
          />
        </div>

        {/* Agencies Table */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full table-auto text-left text-[13px] sm:text-xs">
              <thead className="bg-gray-50/80 border-b border-gray-200 text-gray-500 font-semibold text-[13px] sm:text-[11px] select-none">
                <tr>
                  <th className="py-3 px-4 font-semibold">Agenție</th>
                  <th className="py-3 px-4 font-semibold">Subdomeniu / Domeniu</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap w-[1%]">Status</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap w-[1%]">Plan tarifar</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap w-[1%]">Utilizatori</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap w-[1%]">Note</th>
                  <th className="py-3 px-4 text-right font-semibold whitespace-nowrap w-[1%]">Acțiuni</th>
                </tr>
              </thead>
              {isLoading ? (
                <tbody className="divide-y divide-gray-100 text-gray-700">
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-gray-400">
                      Se încarcă lista agențiilor...
                    </td>
                  </tr>
                </tbody>
              ) : agencies.length === 0 ? (
                <tbody className="divide-y divide-gray-100 text-gray-700">
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-gray-400">
                      Nicio agenție găsită conform filtrelor selectate.
                    </td>
                  </tr>
                </tbody>
              ) : (
                <VirtualizedTbody
                  items={agencies}
                  colSpan={7}
                  estimateRowHeight={56}
                  getItemKey={(agency) => agency.id}
                  className="divide-y divide-gray-100 text-gray-700"
                  renderRow={(agency, _idx, rowRef) => (
                    <tr ref={rowRef} className="hover:bg-gray-50/70 transition-colors group">
                      <td className="py-3 px-4 font-normal text-gray-900">
                        <div className="flex items-center gap-2.5 max-w-[260px]">
                          <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy text-brand-gold flex items-center justify-center font-semibold text-[13px] sm:text-xs shrink-0">
                            {agency.name.charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-brand-navy" title={agency.name}>{agency.name}</p>
                            <span className="table-id-badge mt-0.5 inline-block truncate max-w-[180px]">{agency.id}</span>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 font-sans font-normal text-[13px] sm:text-[11px] text-gray-600">
                        <div className="max-w-[220px]">
                          <span className="block truncate">{agency.subdomain}.[subdomeniu]</span>
                          {agency.customDomain && (
                            <span className="block text-[12px] sm:text-[10px] text-[#8A6736] truncate">{agency.customDomain}</span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                        <AtmPlatformBadge status={agency.status} />
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                        <span className="inline-block px-2 py-0.5 leading-snug rounded text-[13px] sm:text-[11px] font-medium bg-brand-gold/15 text-brand-navy border border-brand-gold/30">
                          {agency.planId === "plan_enterprise"
                            ? "Enterprise"
                            : agency.planId === "plan_professional"
                            ? "Professional"
                            : "Starter"}
                        </span>
                      </td>

                      <td className="py-3 px-4 font-normal tabular-nums whitespace-nowrap w-[1%]">
                        {agency.activeMembersCount || 0} activi / {agency.membersCount || 0} total
                      </td>

                      <td className="py-3 px-4 text-gray-500 font-normal tabular-nums whitespace-nowrap w-[1%]">
                        {agency.notesCount > 0 ? (
                          <span className="text-[#8A6736] font-medium">{agency.notesCount} note</span>
                        ) : (
                          "—"
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] table-cell-actions">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={Boolean(previewingId)}
                            onClick={() => void handleStartPreview(agency.id, "administrator")}
                            className="h-[40px] sm:h-7 px-2 bg-brand-navy hover:bg-brand-navy-hover text-white rounded text-[13px] sm:text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                            title="Testează CRM-ul agenției ca Administrator"
                          >
                            {previewingId === `${agency.id}:administrator` ? (
                              <Loader2 size={11} className="animate-spin text-brand-gold" />
                            ) : (
                              <Crown size={11} className="text-brand-gold" />
                            )}
                            <span>Admin</span>
                          </button>

                          <button
                            type="button"
                            disabled={Boolean(previewingId)}
                            onClick={() => void handleStartPreview(agency.id, "agent")}
                            className="h-[40px] sm:h-7 px-2 bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy border border-gray-200 rounded text-[13px] sm:text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                            title="Testează CRM-ul agenției ca Agent"
                          >
                            {previewingId === `${agency.id}:agent` ? (
                              <Loader2 size={11} className="animate-spin text-brand-gold" />
                            ) : (
                              <Briefcase size={11} className="text-brand-gold" />
                            )}
                            <span>Agent</span>
                          </button>

                          <Link
                            to={`/platform/agencies/${agency.id}`}
                            className="p-2 text-gray-400 hover:text-brand-gold hover:bg-gray-100 rounded-md transition-colors"
                            title="Inspectează detalii"
                          >
                            <Eye size={15} />
                          </Link>

                          {agency.status === "suspended" ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAgency(agency);
                                setStatusAction("activate");
                              }}
                              className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
                              title="Reactivează agenția"
                            >
                              <Unlock size={15} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAgency(agency);
                                setStatusAction("suspend");
                              }}
                              className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                              title="Suspendă agenția"
                            >
                              <Lock size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                />
              )}
            </table>
          </div>
        </div>
      </div>

      {/* Confirmation Drawer for Status Updates */}
      {selectedAgency && statusAction && (
        <OrgDrawerBase
          isOpen={true}
          onClose={() => {
            setSelectedAgency(null);
            setStatusAction(null);
          }}
          title={statusAction === "suspend" ? "Suspendare Agenție" : "Reactivare Agenție"}
          icon={statusAction === "suspend" ? <Lock size={15} /> : <Unlock size={15} />}
          width="md"
          footer={
            <>
              <button
                type="button"
                onClick={() => {
                  setSelectedAgency(null);
                  setStatusAction(null);
                }}
                disabled={isSubmitting}
                className="h-[44px] sm:h-8 px-3 bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy border border-gray-200 rounded-md text-[13px] sm:text-xs font-medium transition-colors cursor-pointer"
              >
                Anulează
              </button>
              <button
                type="button"
                onClick={handleUpdateStatus}
                disabled={isSubmitting}
                className={`h-[44px] sm:h-8 px-3.5 text-[13px] sm:text-xs font-semibold text-white rounded-md transition-colors shadow-xs cursor-pointer disabled:opacity-50 ${
                  statusAction === "suspend"
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-brand-navy hover:bg-brand-navy-hover"
                }`}
              >
                {isSubmitting
                  ? "Se procesează..."
                  : statusAction === "suspend"
                  ? "Confirmă Suspendarea"
                  : "Confirmă Reactivarea"}
              </button>
            </>
          }
        >
          <div className="space-y-4 text-[13px] sm:text-xs">
            <p className="text-gray-600 leading-relaxed">
              Sunteți pe cale să {statusAction === "suspend" ? "suspendați" : "reactivați"} agenția{" "}
              <strong className="font-semibold text-brand-navy">{selectedAgency.name}</strong>{" "}
              <span className="table-id-badge">{selectedAgency.id}</span>.
            </p>

            {statusAction === "suspend" && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-[13px] sm:text-[11px] leading-relaxed">
                Suspendarea va bloca accesul imediat la CRM pentru toți membrii acestei agenții. Datele
                operaționale ale agenției <strong className="font-semibold">nu vor fi șterse</strong>.
              </div>
            )}

            <div>
              <label className="block font-semibold text-brand-navy mb-1.5">
                Motivul modificării (obligatoriu pentru jurnalul de audit):
              </label>
              <textarea
                rows={4}
                placeholder="Specificați motivul administrativ..."
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-md focus:outline-none focus:bg-white focus:border-brand-gold font-sans font-normal text-[13px] sm:text-xs transition-colors"
              />
            </div>
          </div>
        </OrgDrawerBase>
      )}
    </CmpPlatformLayout>
  );
};
