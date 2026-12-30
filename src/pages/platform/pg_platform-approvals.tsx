import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Globe,
  Loader2,
  Search,
  Sliders,
  Sparkles,
  XCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { OrgDrawerBase } from "../../ui/organisms/common/org_drawer-base";
import { MolSubmenuTabs, type SubmenuTabItem } from "../../ui/molecules/common/mol_submenu-tabs";
import { useAuth } from "../../core/auth/ctx_auth";
import { apiFetchJson } from "../../lib/apiAuth";
import type {
  AgencySignupRequest,
  AgencySignupSelectionMode,
  AgencySignupStatus,
} from "../../core/onboarding/typ_agency-signup";
import type { ModuleId, SubscriptionPlanRecord } from "../../core/subscription/typ_subscription";
import {
  CORE_FREE_MODULES,
  DEFAULT_MODULE_DEFINITIONS,
  PRIMARY_SELLABLE_MODULE_IDS,
  getModuleDisplayName,
} from "../../core/subscription/cfg_modules";

type ApprovalFilter = "all" | AgencySignupStatus;

export const PgPlatformApprovals: React.FC = () => {
  const { user } = useAuth();
  const [items, setItems] = useState<AgencySignupRequest[]>([]);
  const [counts, setCounts] = useState({ all: 0, pending: 0, approved: 0, rejected: 0 });
  const [rootDomain, setRootDomain] = useState<string>("highline.ro");
  const [plans, setPlans] = useState<SubscriptionPlanRecord[]>([]);

  const [statusFilter, setStatusFilter] = useState<ApprovalFilter>("pending");
  const [search, setSearch] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Selected request review drawer state
  const [selected, setSelected] = useState<AgencySignupRequest | null>(null);
  const [reviewSubdomain, setReviewSubdomain] = useState<string>("");
  const [reviewSelectionMode, setReviewSelectionMode] =
    useState<AgencySignupSelectionMode>("plan");
  const [reviewPlanId, setReviewPlanId] = useState<string>("plan_professional");
  const [reviewModules, setReviewModules] = useState<ModuleId[]>(["mod_contacts"]);
  const [reviewTrialDays, setReviewTrialDays] = useState<number>(14);
  const [reviewStartAsActive, setReviewStartAsActive] = useState<boolean>(false);
  const [rejectReason, setRejectReason] = useState<string>("");
  const [isRejectExpanded, setIsRejectExpanded] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  const fetchApprovals = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    setError(null);
    try {
      const [approvalsRes, plansRes] = await Promise.all([
        apiFetchJson<any>("/api/platform/approvals?status=all"),
        apiFetchJson<any>("/api/platform/plans"),
      ]);

      const data = approvalsRes?.data || {};
      setItems(Array.isArray(data.items) ? data.items : []);
      if (data.counts) {
        setCounts(data.counts);
      }
      if (data.rootDomain) {
        setRootDomain(data.rootDomain);
      }

      const loadedPlans: SubscriptionPlanRecord[] = Array.isArray(plansRes?.data)
        ? plansRes.data
        : Array.isArray(plansRes?.data?.plans)
          ? plansRes.data.plans
          : [];
      setPlans(loadedPlans.filter((p) => p.status === "active"));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Nu s-au putut încărca cererile de aprobare.");
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void fetchApprovals();
  }, [fetchApprovals]);

  const sellableModules = useMemo(() => {
    const primarySet = new Set<string>(PRIMARY_SELLABLE_MODULE_IDS);
    return DEFAULT_MODULE_DEFINITIONS.filter((m) => primarySet.has(m.id)).sort(
      (a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99)
    );
  }, []);

  const tabs = useMemo<ReadonlyArray<SubmenuTabItem<ApprovalFilter>>>(
    () => [
      { id: "pending", label: `În așteptare (${counts.pending})` },
      { id: "approved", label: `Aprobate (${counts.approved})` },
      { id: "rejected", label: `Respinse (${counts.rejected})` },
      { id: "all", label: `Toate (${counts.all})` },
    ],
    [counts]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.agencyName.toLowerCase().includes(q) ||
        item.applicantEmail.toLowerCase().includes(q) ||
        item.applicantName.toLowerCase().includes(q) ||
        item.requestedSubdomain.toLowerCase().includes(q) ||
        (item.companyCui || "").toLowerCase().includes(q)
      );
    });
  }, [items, statusFilter, search]);

  const openReviewDrawer = (req: AgencySignupRequest) => {
    setSelected(req);
    setReviewSubdomain(req.provisionedSubdomain || req.requestedSubdomain);
    setReviewSelectionMode(req.selectionMode);
    setReviewPlanId(req.requestedPlanId || "plan_professional");
    setReviewModules(
      Array.from(new Set<ModuleId>([...CORE_FREE_MODULES, ...(req.requestedModules || [])]))
    );
    setReviewTrialDays(14);
    setReviewStartAsActive(false);
    setRejectReason(req.rejectionReason || "");
    setIsRejectExpanded(false);
  };

  const toggleReviewModule = (modId: ModuleId) => {
    if (CORE_FREE_MODULES.includes(modId)) return;
    setReviewModules((prev) =>
      prev.includes(modId) ? prev.filter((id) => id !== modId) : [...prev, modId]
    );
  };

  const handleApprove = async () => {
    if (!selected) return;
    setIsProcessing(true);
    try {
      const res = await apiFetchJson<any>(`/api/platform/approvals/${selected.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subdomain: reviewSubdomain.trim().toLowerCase(),
          selectionMode: reviewSelectionMode,
          planId: reviewPlanId,
          customModules: reviewSelectionMode === "custom" ? reviewModules : undefined,
          trialDays: reviewTrialDays,
          startAsActive: reviewStartAsActive,
        }),
      });
      const provisionedSub = res?.data?.tenant?.subdomain || reviewSubdomain;
      toast.success(`Agenția „${selected.agencyName}” a fost aprobată (${provisionedSub}.${rootDomain}).`);
      setSelected(null);
      await fetchApprovals();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Aprobarea a eșuat.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!selected) return;
    if (rejectReason.trim().length < 3) {
      toast.error("Introduceți un motiv clar pentru respingere (minim 3 caractere).");
      return;
    }
    setIsProcessing(true);
    try {
      await apiFetchJson<any>(`/api/platform/approvals/${selected.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      toast.success(`Cererea agenției „${selected.agencyName}” a fost respinsă.`);
      setSelected(null);
      await fetchApprovals();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Respingerea a eșuat.");
    } finally {
      setIsProcessing(false);
    }
  };

  const renderStatusBadge = (status: AgencySignupStatus) => {
    switch (status) {
      case "pending":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[13px] sm:text-[11px] font-medium rounded bg-amber-50 text-amber-800 border border-amber-200">
            <Clock size={11} />
            În așteptare
          </span>
        );
      case "approved":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[13px] sm:text-[11px] font-medium rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 size={11} />
            Aprobată
          </span>
        );
      case "rejected":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[13px] sm:text-[11px] font-medium rounded bg-red-50 text-red-700 border border-red-200">
            <XCircle size={11} />
            Respinsă
          </span>
        );
    }
  };

  const formatDate = (iso: string) => {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString("ro-RO", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  return (
    <CmpPlatformLayout
      title="Cereri Aprobare Agenții"
      subHeader={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <MolSubmenuTabs<ApprovalFilter>
            tabs={tabs}
            activeId={statusFilter}
            onSelect={setStatusFilter}
            mobileDropdown
            mobileAriaLabel="Filtrează cererile de aprobare după status"
          />
          <div className="relative w-full sm:w-64">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Caută agenție, subdomeniu, email..."
              className="w-full h-[44px] sm:h-8 pl-8 pr-3 text-[13px] sm:text-xs bg-white border border-gray-200 rounded-md focus:outline-none focus:border-brand-navy"
            />
          </div>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] sm:text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-2xs">
        {isLoading ? (
          <div className="py-16 flex items-center justify-center">
            <Loader2 size={20} className="animate-spin text-brand-gold" />
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <div className="w-10 h-10 mx-auto rounded-lg bg-gray-50 border border-gray-200 flex items-center justify-center text-gray-400 mb-3">
              <ClipboardCheck size={18} />
            </div>
            <p className="text-[13px] sm:text-xs font-medium text-gray-700">
              Nu există cereri de înregistrare în această categorie.
            </p>
            <p className="text-[13px] sm:text-[11px] text-gray-500 mt-1">
              Cererile noi trimise de agenții pe ruta /signup vor apărea automat aici pentru verificare.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse table-fixed">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50/80 text-[13px] sm:text-[11px] font-semibold text-gray-600 uppercase tracking-wider">
                  <th className="py-2.5 px-4 w-[20%]">Agenție</th>
                  <th className="py-2.5 px-4 w-[18%]">Subdomeniu</th>
                  <th className="py-2.5 px-4 w-[18%]">Solicitant</th>
                  <th className="py-2.5 px-4 w-[16%]">Pachet / Module</th>
                  <th className="py-2.5 px-4 w-[10%] text-right">Estimare</th>
                  <th className="py-2.5 px-4 w-[10%]">Status</th>
                  <th className="py-2.5 px-4 w-[8%] text-right">Acțiuni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-[13px] sm:text-xs">
                {filteredItems.map((req) => (
                  <tr
                    key={req.id}
                    className="hover:bg-gray-50/80 transition-colors cursor-pointer"
                    onClick={() => openReviewDrawer(req)}
                  >
                    <td className="py-3 px-4 truncate">
                      <div className="font-semibold text-brand-navy truncate" title={req.agencyName}>
                        {req.agencyName}
                      </div>
                      <div className="text-[13px] sm:text-[11px] text-gray-500 truncate">
                        {req.companyCui ? `CUI: ${req.companyCui}` : formatDate(req.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4 truncate">
                      <span
                        className="font-mono text-[13px] sm:text-[11px] text-brand-navy truncate block"
                        title={`${req.provisionedSubdomain || req.requestedSubdomain}.${rootDomain}`}
                      >
                        {req.provisionedSubdomain || req.requestedSubdomain}.{rootDomain}
                      </span>
                    </td>
                    <td className="py-3 px-4 truncate">
                      <div className="text-gray-900 font-medium truncate" title={req.applicantName}>
                        {req.applicantName}
                      </div>
                      <div className="text-[13px] sm:text-[11px] text-gray-500 truncate" title={req.applicantEmail}>
                        {req.applicantEmail}
                      </div>
                    </td>
                    <td className="py-3 px-4 truncate">
                      <div className="text-gray-900 font-medium truncate">
                        {req.selectionMode === "custom"
                          ? `Custom (${req.requestedModules.length} module)`
                          : plans.find((p) => p.id === req.requestedPlanId)?.displayName ||
                            req.requestedPlanId}
                      </div>
                      <div
                        className="text-[13px] sm:text-[11px] text-gray-500 truncate"
                        title={req.requestedModules.map((m) => getModuleDisplayName(m)).join(", ")}
                      >
                        {req.requestedModules.map((m) => getModuleDisplayName(m)).join(", ")}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-brand-navy tabular-nums truncate">
                      {req.estimatedMonthlyPrice} {req.currency}
                    </td>
                    <td className="py-3 px-4 truncate">{renderStatusBadge(req.status)}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openReviewDrawer(req);
                        }}
                        className="px-2.5 py-1 rounded border border-gray-300 bg-white hover:bg-gray-50 text-[13px] sm:text-[11px] font-medium text-brand-navy cursor-pointer"
                      >
                        {req.status === "pending" ? "Revizuiește" : "Detalii"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Super Admin Review & Provisioning Drawer */}
      <OrgDrawerBase
        isOpen={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Cerere: ${selected.agencyName}` : "Revizuire Cerere"}
        subtitle={
          selected
            ? `${selected.applicantName} (${selected.applicantEmail}) • ${formatDate(selected.createdAt)}`
            : undefined
        }
        width="lg"
      >
        {selected && (
          <div className="space-y-5 text-[13px] sm:text-xs">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-gray-100">
              {renderStatusBadge(selected.status)}
              {selected.phone && (
                <span className="text-gray-600 font-medium">Tel: {selected.phone}</span>
              )}
            </div>

            {selected.notes && (
              <div className="p-3 rounded-lg bg-gray-50 border border-gray-200">
                <div className="text-[13px] sm:text-[11px] font-semibold text-gray-600 mb-1">
                  Observații solicitant
                </div>
                <p className="text-gray-700 leading-relaxed whitespace-pre-wrap">
                  {selected.notes}
                </p>
              </div>
            )}

            {selected.status === "approved" && (
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1">
                <div className="font-semibold text-emerald-900">Agenție provizionată</div>
                <div className="text-emerald-800">
                  Tenant ID: <span className="font-mono">{selected.provisionedTenantId}</span>
                </div>
                <div className="text-emerald-800">
                  Subdomeniu:{" "}
                  <span className="font-mono">
                    {selected.provisionedSubdomain}.{rootDomain}
                  </span>
                </div>
                <div className="text-[13px] sm:text-[11px] text-emerald-700">
                  Aprobat de {selected.reviewedBy} la {formatDate(selected.reviewedAt)}
                </div>
              </div>
            )}

            {selected.status === "rejected" && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 space-y-1">
                <div className="font-semibold text-red-900">Cerere respinsă</div>
                <div className="text-red-800">Motiv: {selected.rejectionReason}</div>
                <div className="text-[13px] sm:text-[11px] text-red-700">
                  Respinsă de {selected.reviewedBy} la {formatDate(selected.reviewedAt)}
                </div>
              </div>
            )}

            {/* Editable Provisioning Configuration (for pending requests) */}
            {selected.status === "pending" && (
              <div className="space-y-4">
                <div>
                  <label className="block text-[13px] sm:text-xs font-medium text-gray-700 mb-1">
                    Subdomeniu de provizionat
                  </label>
                  <div className="flex items-stretch">
                    <div className="relative flex-1">
                      <Globe
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                      />
                      <input
                        type="text"
                        value={reviewSubdomain}
                        onChange={(e) =>
                          setReviewSubdomain(
                            e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")
                          )
                        }
                        className="w-full h-[48px] sm:h-9 pl-8 pr-3 text-[13px] sm:text-xs font-mono border border-gray-300 rounded-l-md focus:outline-none focus:border-brand-navy"
                      />
                    </div>
                    <span className="inline-flex items-center px-3 text-[13px] sm:text-xs font-mono text-gray-500 bg-gray-50 border border-l-0 border-gray-300 rounded-r-md">
                      .{rootDomain}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-[13px] sm:text-xs font-medium text-gray-700 mb-1.5">
                    Mod licențiere
                  </label>
                  <div className="inline-flex rounded-md border border-gray-200 bg-gray-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setReviewSelectionMode("plan")}
                      className={`px-3 py-1 text-[13px] sm:text-xs font-medium rounded cursor-pointer inline-flex items-center gap-1.5 ${
                        reviewSelectionMode === "plan"
                          ? "bg-white text-brand-navy shadow-2xs"
                          : "text-gray-600"
                      }`}
                    >
                      <Sparkles size={12} />
                      Plan Predefinit
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewSelectionMode("custom")}
                      className={`px-3 py-1 text-[13px] sm:text-xs font-medium rounded cursor-pointer inline-flex items-center gap-1.5 ${
                        reviewSelectionMode === "custom"
                          ? "bg-white text-brand-navy shadow-2xs"
                          : "text-gray-600"
                      }`}
                    >
                      <Sliders size={12} />
                      Combinație Custom
                    </button>
                  </div>
                </div>

                {reviewSelectionMode === "plan" ? (
                  <div>
                    <label className="block text-[13px] sm:text-xs font-medium text-gray-700 mb-1">
                      Plan tarifar
                    </label>
                    <select
                      value={reviewPlanId}
                      onChange={(e) => setReviewPlanId(e.target.value)}
                      className="w-full h-[48px] sm:h-9 px-3 text-[13px] sm:text-xs border border-gray-300 rounded-md bg-white focus:outline-none focus:border-brand-navy"
                    >
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.displayName} ({p.priceMonthly} {p.currency}/lună)
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <div className="text-[13px] sm:text-xs font-medium text-gray-700 mb-1.5">
                      Module active (exacte)
                    </div>
                    <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 max-h-56 overflow-y-auto">
                      {sellableModules.map((mod) => {
                        const isFree = Boolean(mod.isCoreFree);
                        const checked = isFree || reviewModules.includes(mod.id);
                        return (
                          <label
                            key={mod.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-gray-50 cursor-pointer"
                          >
                            <span className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={isFree}
                                onChange={() => toggleReviewModule(mod.id)}
                                className="rounded border-gray-300 text-brand-navy"
                              />
                              <span className="text-gray-800">{mod.name}</span>
                            </span>
                            <span className="text-[13px] sm:text-[11px] text-gray-500 tabular-nums">
                              {isFree ? "Gratuit" : `${mod.addonPriceMonthly || 0} RON`}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[13px] sm:text-xs font-medium text-gray-700 mb-1">
                      Zile Trial
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      disabled={reviewStartAsActive}
                      value={reviewTrialDays}
                      onChange={(e) => setReviewTrialDays(Number(e.target.value) || 14)}
                      className="w-full h-[48px] sm:h-9 px-3 text-[13px] sm:text-xs border border-gray-300 rounded-md disabled:bg-gray-100"
                    />
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={reviewStartAsActive}
                        onChange={(e) => setReviewStartAsActive(e.target.checked)}
                        className="rounded border-gray-300 text-brand-navy"
                      />
                      <span className="text-[13px] sm:text-xs text-gray-700">Activează direct (fără trial)</span>
                    </label>
                  </div>
                </div>

                {/* Approve / Reject Actions */}
                <div className="pt-4 border-t border-gray-200 space-y-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => void handleApprove()}
                      className="flex-1 h-[48px] sm:h-10 rounded-md bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 text-white text-[13px] sm:text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      {isProcessing ? (
                        <Loader2 size={14} className="animate-spin text-brand-gold" />
                      ) : (
                        <CheckCircle2 size={14} className="text-brand-gold" />
                      )}
                      <span>Aprobă & Creează Agenția</span>
                    </button>

                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => setIsRejectExpanded((prev) => !prev)}
                      className="h-[48px] sm:h-10 px-4 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[13px] sm:text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Respinge
                    </button>
                  </div>

                  {isRejectExpanded && (
                    <div className="p-3 rounded-lg bg-red-50/70 border border-red-200 space-y-2">
                      <label className="block text-[13px] sm:text-[11px] font-semibold text-red-900">
                        Motiv respingere *
                      </label>
                      <textarea
                        rows={2}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Ex: Date incomplete sau subdomeniu neconform..."
                        className="w-full p-2 text-[13px] sm:text-xs bg-white border border-red-200 rounded-md focus:outline-none focus:border-red-400"
                      />
                      <button
                        type="button"
                        disabled={isProcessing || rejectReason.trim().length < 3}
                        onClick={() => void handleReject()}
                        className="h-[44px] sm:h-8 px-3 rounded-md bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-[13px] sm:text-xs font-semibold cursor-pointer"
                      >
                        Confirmă respingerea
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </OrgDrawerBase>
    </CmpPlatformLayout>
  );
};
