import React, { useCallback, useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import {
  ArrowLeft,
  Users,
  ScrollText,
  Shield,
  Lock,
  Unlock,
  Plus,
} from "lucide-react";
import toast from "react-hot-toast";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { AtmPlatformBadge } from "../../ui/atoms/platform/atm_platform-badge";
import { OrgDrawerBase } from "../../ui/organisms/common/org_drawer-base";
import { MolPageSubmenuBar } from "../../ui/molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs, type SubmenuTabItem } from "../../ui/molecules/common/mol_submenu-tabs";
import { useAuth } from "../../core/auth/ctx_auth";
import { apiFetchJson, isAbortError } from "../../lib/apiAuth";
import { VirtualizedStack, VirtualizedTbody } from "../../components/VirtualizedList";

type AgencyDetailTab = "general" | "members" | "notes";

export const PgPlatformAgencyDetail: React.FC = () => {
  const { tenant_id } = useParams<{ tenant_id: string }>();
  const { user } = useAuth();

  const [agencyData, setAgencyData] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<AgencyDetailTab>("general");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [newNoteContent, setNewNoteContent] = useState<string>("");
  const [isAddingNote, setIsAddingNote] = useState<boolean>(false);

  // Status update confirmation drawer state (replaces native window.prompt)
  const [isStatusDrawerOpen, setIsStatusDrawerOpen] = useState<boolean>(false);
  const [statusReason, setStatusReason] = useState<string>("Decizie administrativă Super Admin");
  const [isUpdatingStatus, setIsUpdatingStatus] = useState<boolean>(false);

  const loadAgencyDetails = useCallback(
    async (signal?: AbortSignal) => {
      if (!user || !tenant_id) return;
      try {
        const json = await apiFetchJson<{ success?: boolean; data?: any }>(
          `/api/platform/agencies/${tenant_id}`,
          { signal }
        );
        if (signal?.aborted) return;
        if (json.success) setAgencyData(json.data);
      } catch (err: unknown) {
        if (signal?.aborted || isAbortError(err)) return;
        console.error("Failed to load agency details:", err);
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [user, tenant_id]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadAgencyDetails(controller.signal);
    return () => controller.abort();
  }, [loadAgencyDetails]);

  const handleOpenStatusDrawer = () => {
    setStatusReason("Decizie administrativă Super Admin");
    setIsStatusDrawerOpen(true);
  };

  const handleConfirmToggleStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agencyData || !user || !tenant_id) return;
    const isCurrentlySuspended = agencyData.agency.status === "suspended";
    const targetStatus = isCurrentlySuspended ? "active" : "suspended";

    setIsUpdatingStatus(true);
    try {
      await apiFetchJson(`/api/platform/agencies/${tenant_id}/status`, {
        method: "POST",
        body: {
          status: targetStatus,
          reason: statusReason.trim() || "Decizie administrativă Super Admin",
        },
      });
      setIsStatusDrawerOpen(false);
      toast.success(
        isCurrentlySuspended ? "Agenția a fost reactivată." : "Agenția a fost suspendată."
      );
      await loadAgencyDetails();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Eroare la modificarea statusului.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteContent.trim() || !user || !tenant_id) return;
    setIsAddingNote(true);

    try {
      await apiFetchJson(`/api/platform/agencies/${tenant_id}/notes`, {
        method: "POST",
        body: { content: newNoteContent.trim() },
      });
      setNewNoteContent("");
      toast.success("Nota administrativă a fost adăugată.");
      await loadAgencyDetails();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Eroare la adăugarea notei.");
    } finally {
      setIsAddingNote(false);
    }
  };

  if (isLoading) {
    return (
      <CmpPlatformLayout title="Detalii Agenție">
        <div className="py-12 text-center text-[13px] sm:text-xs text-gray-400">
          Se încarcă profilul agenției...
        </div>
      </CmpPlatformLayout>
    );
  }

  if (!agencyData || !agencyData.agency) {
    return (
      <CmpPlatformLayout title="Agenție Negăsită">
        <div className="bg-white p-8 rounded-xl border border-gray-200 shadow-xs text-center text-[13px] sm:text-xs space-y-4">
          <p className="text-gray-600 font-normal">Agenția specificată nu există sau a fost eliminată.</p>
          <Link
            to="/platform/agencies"
            className="inline-flex items-center gap-2 text-brand-navy hover:text-brand-gold font-semibold transition-colors"
          >
            <ArrowLeft size={13} className="text-brand-gold" />
            <span>Înapoi la lista agențiilor</span>
          </Link>
        </div>
      </CmpPlatformLayout>
    );
  }

  const agency = agencyData.agency;
  const members = agencyData.members || [];
  const notes = agencyData.notes || [];

  const detailTabs: ReadonlyArray<SubmenuTabItem<AgencyDetailTab>> = [
    { id: "general", label: "Date Generale & Configurație", icon: <Shield size={13} /> },
    { id: "members", label: "Membri & Roluri", icon: <Users size={13} />, count: members.length },
    { id: "notes", label: "Note Administrative", icon: <ScrollText size={13} />, count: notes.length },
  ];

  const subHeader = (
    <MolPageSubmenuBar
      variant="detail"
      surface="white"
      leftSlot={
        <MolSubmenuTabs<AgencyDetailTab>
          size="detail"
          tabs={detailTabs}
          activeId={activeTab}
          onSelect={setActiveTab}
          className="flex items-center gap-1.5"
        />
      }
      rightSlot={
        <Link
          to="/platform/agencies"
          title="Înapoi la Agenții"
          aria-label="Înapoi la Agenții"
          className="h-[32px] sm:h-7 aspect-square md:aspect-auto md:w-auto px-0 md:px-2.5 bg-white hover:bg-gray-50 text-gray-600 hover:text-brand-navy border border-gray-200 rounded-md text-[13px] sm:text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors shrink-0"
        >
          <ArrowLeft size={12} className="text-brand-gold" />
          <span className="hidden md:inline">Înapoi la Agenții</span>
        </Link>
      }
    />
  );

  return (
    <CmpPlatformLayout title={`Agenție: ${agency.name}`} subHeader={subHeader}>
      <div className="space-y-4">
        {/* Agency Hero Header Card */}
        <div className="bg-white border border-gray-200 hover:border-brand-gold/50 rounded-xl overflow-hidden shadow-xs transition-all">
          <div className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-lg bg-brand-navy text-brand-gold flex items-center justify-center font-semibold text-[16px] sm:text-base shadow-xs shrink-0">
                {agency.name.charAt(0)}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-title text-[16px] sm:text-base font-semibold text-brand-navy">{agency.name}</h2>
                  <AtmPlatformBadge status={agency.status} />
                </div>
                <div className="flex items-center gap-2 flex-wrap text-[13px] sm:text-xs text-gray-500 font-sans mt-1">
                  <span className="table-id-badge">{agency.id}</span>
                  <span>•</span>
                  <span className="font-medium text-gray-500">Subdomeniu:</span>
                  <span className="text-[#8A6736] font-medium">{agency.subdomain}.[subdomeniu]</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleOpenStatusDrawer}
                className={`h-[44px] sm:h-8 px-3.5 rounded-md font-semibold text-[13px] sm:text-xs flex items-center gap-2 transition-colors cursor-pointer shadow-xs ${
                  agency.status === "suspended"
                    ? "bg-brand-navy hover:bg-brand-navy-hover text-white"
                    : "bg-red-600 hover:bg-red-700 text-white"
                }`}
              >
                {agency.status === "suspended" ? (
                  <>
                    <Unlock size={13} className="text-brand-gold" />
                    <span>Reactivează Agenția</span>
                  </>
                ) : (
                  <>
                    <Lock size={13} />
                    <span>Suspendă Agenția</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Tab 1: General Info */}
        {activeTab === "general" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white border border-gray-200 hover:border-brand-gold/50 rounded-xl overflow-hidden shadow-xs transition-all text-[13px] sm:text-xs">
              <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100">
                <h3 className="font-title font-semibold text-brand-navy text-[14px] sm:text-[12px]">
                  Abonament & Identitate
                </h3>
              </div>

              <div className="p-4 divide-y divide-gray-100">
                <div className="flex justify-between py-2.5 first:pt-0">
                  <span className="font-medium text-gray-500">Plan tarifar</span>
                  <span className="px-2 py-0.5 leading-snug rounded text-[13px] sm:text-[11px] font-medium bg-brand-gold/15 text-brand-navy border border-brand-gold/30 capitalize">
                    {agency.planId.replace("plan_", "")}
                  </span>
                </div>

                <div className="flex justify-between py-2.5">
                  <span className="font-medium text-gray-500">Email contact</span>
                  <span className="font-normal text-brand-navy">{agency.branding?.contactEmail || "Nespecificat"}</span>
                </div>

                <div className="flex justify-between py-2.5">
                  <span className="font-medium text-gray-500">Domeniu personalizat</span>
                  <span className="font-medium text-[#8A6736] font-sans">
                    {agency.customDomain ? agency.customDomain : "Neconfigurat (folosește subdomeniu)"}
                  </span>
                </div>

                <div className="flex justify-between py-2.5 last:pb-0">
                  <span className="font-medium text-gray-500">Dată înregistrare</span>
                  <span className="font-sans font-normal tabular-nums text-gray-700">{new Date(agency.createdAt).toLocaleDateString()}</span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-gray-200 hover:border-brand-gold/50 rounded-xl overflow-hidden shadow-xs transition-all text-[13px] sm:text-xs">
              <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
                <h3 className="font-title font-semibold text-brand-navy text-[14px] sm:text-[12px]">
                  Module Active în Agenție
                </h3>
                <span className="text-[13px] sm:text-[11px] text-gray-500 tabular-nums">
                  {(agency.enabledModules || []).length} active
                </span>
              </div>
              <div className="p-4 flex flex-wrap gap-2">
                {(agency.enabledModules || []).map((mod: string) => (
                  <span
                    key={mod}
                    className="px-2.5 py-1 bg-brand-gold/15 border border-brand-gold/30 text-brand-navy rounded-md font-sans font-medium text-[13px] sm:text-[11px]"
                  >
                    {mod}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Members */}
        {activeTab === "members" && (
          <div className="bg-white border border-gray-200 rounded-xl overflow-x-auto shadow-xs">
            <table className="w-full text-left text-[13px] sm:text-xs">
              <thead className="bg-gray-50/80 border-b border-gray-200 text-gray-500 font-semibold text-[13px] sm:text-[11px]">
                <tr>
                  <th className="py-3 px-4">Utilizator</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Rol în agenție</th>
                  <th className="py-3 px-4">Status membru</th>
                  <th className="py-3 px-4">Membru din</th>
                </tr>
              </thead>
              {members.length === 0 ? (
                <tbody className="divide-y divide-gray-100 text-gray-700 font-normal">
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-gray-400">
                      Nu există membri înregistrați pentru această agenție.
                    </td>
                  </tr>
                </tbody>
              ) : (
                <VirtualizedTbody
                  items={members}
                  colSpan={5}
                  estimateRowHeight={44}
                  getItemKey={(m: any) => m.id}
                  className="divide-y divide-gray-100 text-gray-700 font-normal"
                  renderRow={(m: any, _idx, rowRef) => (
                    <tr ref={rowRef} className="hover:bg-gray-50/70 transition-colors group">
                      <td className="py-3 px-4 font-semibold text-brand-navy">{m.name}</td>
                      <td className="py-3 px-4 text-gray-600 font-sans font-normal text-[13px] sm:text-[11px]">{m.email}</td>
                      <td className="py-3 px-4">
                        <span className="inline-block px-2 py-0.5 leading-snug rounded text-[13px] sm:text-[11px] font-medium bg-brand-gold/15 text-brand-navy border border-brand-gold/30 capitalize">
                          {m.role.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 leading-snug rounded text-[13px] sm:text-[11px] font-medium ${
                            m.status === "active"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-red-50 text-red-700 border border-red-200"
                          }`}
                        >
                          {m.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-sans tabular-nums font-normal text-[13px] sm:text-[11px] text-gray-500">
                        {new Date(m.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  )}
                />
              )}
            </table>
          </div>
        )}

        {/* Tab 3: Administrative Notes */}
        {activeTab === "notes" && (
          <div className="space-y-4">
            {/* Add note form */}
            <form onSubmit={handleAddNote} className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
              <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100">
                <label className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  Adaugă Notă Administrativă (Vizibilă exclusiv pentru Super Admin)
                </label>
              </div>
              <div className="p-4 space-y-3">
                <textarea
                  rows={2}
                  placeholder="Scrie o notă internă despre această agenție..."
                  value={newNoteContent}
                  onChange={(e) => setNewNoteContent(e.target.value)}
                  className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-md focus:outline-none focus:bg-white focus:border-brand-gold font-sans font-normal text-[13px] sm:text-xs transition-colors"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isAddingNote || !newNoteContent.trim()}
                    className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md text-[13px] sm:text-xs font-semibold flex items-center gap-2 disabled:opacity-50 cursor-pointer shadow-xs transition-colors"
                  >
                    <Plus size={13} className="text-brand-gold" />
                    <span>{isAddingNote ? "Se salvează..." : "Adaugă Notă"}</span>
                  </button>
                </div>
              </div>
            </form>

            {/* Existing notes list */}
            {notes.length === 0 ? (
              <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-xs text-center text-[13px] sm:text-xs text-gray-400">
                Nu există note administrative pentru această agenție.
              </div>
            ) : (
              <VirtualizedStack
                items={notes}
                getItemKey={(note: any) => note.id}
                estimateItemHeight={84}
                gap={12}
                overscanRatio={0.5}
                renderItem={(note: any, _idx, itemRef) => (
                  <div ref={itemRef} className="bg-white rounded-xl border border-gray-200 hover:border-brand-gold/50 shadow-xs overflow-hidden text-[13px] sm:text-xs transition-all">
                    <div className="px-4 py-2 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between text-[13px] sm:text-[11px] text-gray-500">
                      <span className="font-semibold text-brand-navy">{note.author}</span>
                      <span className="font-sans font-normal tabular-nums">{new Date(note.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="p-4 text-gray-700 font-normal leading-relaxed">{note.content}</p>
                  </div>
                )}
              />
            )}
          </div>
        )}
      </div>

      {/* Confirmation Drawer for Agency Status Change */}
      {isStatusDrawerOpen && (
        <OrgDrawerBase
          isOpen={true}
          onClose={() => !isUpdatingStatus && setIsStatusDrawerOpen(false)}
          title={agency.status === "suspended" ? "Reactivare Agenție" : "Suspendare Agenție"}
          icon={agency.status === "suspended" ? <Unlock size={15} /> : <Lock size={15} />}
          width="md"
          footer={
            <>
              <button
                type="button"
                onClick={() => setIsStatusDrawerOpen(false)}
                disabled={isUpdatingStatus}
                className="h-[44px] sm:h-8 px-3 bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy border border-gray-200 rounded-md text-[13px] sm:text-xs font-medium transition-colors cursor-pointer"
              >
                Anulează
              </button>
              <button
                type="submit"
                form="platform-agency-detail-status-form"
                disabled={isUpdatingStatus || !statusReason.trim()}
                className={`h-[44px] sm:h-8 px-3.5 text-[13px] sm:text-xs font-semibold text-white rounded-md transition-colors shadow-xs cursor-pointer disabled:opacity-50 ${
                  agency.status === "suspended"
                    ? "bg-brand-navy hover:bg-brand-navy-hover"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {isUpdatingStatus
                  ? "Se procesează..."
                  : agency.status === "suspended"
                  ? "Confirmă Reactivarea"
                  : "Confirmă Suspendarea"}
              </button>
            </>
          }
        >
          <form
            id="platform-agency-detail-status-form"
            onSubmit={handleConfirmToggleStatus}
            className="space-y-4 text-[13px] sm:text-xs"
          >
            <p className="text-gray-600 leading-relaxed">
              Sunteți pe cale să {agency.status === "suspended" ? "reactivați" : "suspendați"} agenția{" "}
              <strong className="font-semibold text-brand-navy">{agency.name}</strong>{" "}
              <span className="table-id-badge">{agency.id}</span>.
            </p>

            {agency.status !== "suspended" && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-[13px] sm:text-[11px] leading-relaxed">
                Suspendarea va bloca imediat accesul la CRM pentru toți membrii acestei agenții.
                Datele operaționale nu vor fi șterse.
              </div>
            )}

            <div>
              <label className="block font-semibold text-brand-navy mb-1.5">
                {agency.status === "suspended"
                  ? "Motiv reactivare (jurnal audit):"
                  : "Motiv suspendare (obligatoriu pentru audit):"}
              </label>
              <textarea
                rows={4}
                required
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder="Specificați motivul administrativ..."
                className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-md focus:outline-none focus:bg-white focus:border-brand-gold font-sans font-normal text-[13px] sm:text-xs transition-colors"
              />
            </div>
          </form>
        </OrgDrawerBase>
      )}
    </CmpPlatformLayout>
  );
};
