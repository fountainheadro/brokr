import React, { Suspense, useMemo, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Building2, Check, ClipboardList, Inbox, RotateCcw, Share2, X } from "lucide-react";
import { toast } from "react-hot-toast";
import { lazyWithRetry } from "../../../utils/lazyWithRetry";
import {
  type Lead,
  type LeadStatus,
  LEAD_PIPELINE_STATUSES,
  CERERE_PIPELINE_STATUSES,
  PROPRIETATI_STATUSES,
  getLeadRole,
  getRecordTransactionSection,
  isPropertyRecord,
  isClientLeadRecord,
  isCerereRecord,
  getPropertyStage,
  getLeadPipelineStatus,
  getCererePipelineStatus,
} from "../../../services/leadsService";
import type { Contact } from "../../../services/contactsService";
import type { StaffMember } from "../../../services/staffService";
import type { GeneratedContract } from "../../../types/contracts";
import type { SelectedGeneratedContractItem } from "../../molecules/common/mol_generated-contracts-picker";
import { pageSlideTransition } from "../../../utils/homeWorkspaceUtils";
import {
  extractLeadPresentation,
  getLeadRoleDisplayLabel,
} from "../../../utils/leadPresentationUtils";
import type { BasicDetailsDraft } from "../../../utils/homeLeadPatchUtils";
import { MolDetailHeaderBar } from "../../molecules/common/mol_detail-header-bar";
import { MolPageSubmenuBar } from "../../molecules/common/mol_page-submenu-bar";
import { MolStatusRadioGroup } from "../../molecules/common/mol_status-radio-group";
const OrgPropertyEditForm = lazyWithRetry(() =>
  import("./org_property-edit-form").then((m) => ({ default: m.OrgPropertyEditForm }))
);
const PropertyDetailView = lazyWithRetry(() =>
  import("../../../components/PropertyDetailView").then((m) => ({ default: m.PropertyDetailView }))
);
const LeadDetailPage = lazyWithRetry(() =>
  import("../../../components/LeadDetailPage").then((m) => ({ default: m.LeadDetailPage }))
);
const ContactDetailView = lazyWithRetry(() =>
  import("../../../components/ContactDetailView").then((m) => ({ default: m.ContactDetailView }))
);
const StaffDetailView = lazyWithRetry(() =>
  import("../../../components/StaffDetailView").then((m) => ({ default: m.StaffDetailView }))
);
const GeneratedContractDetailView = lazyWithRetry(() =>
  import("../../../components/contracts/GeneratedContractDetailView").then((m) => ({
    default: m.GeneratedContractDetailView,
  }))
);

export interface OrgWorkspaceDetailLayerProps {
  selectedLead: Lead | null;
  selectedContact: Contact | null;
  selectedStaff: StaffMember | null;
  selectedContract: SelectedGeneratedContractItem | null;
  isEditingDetails: boolean;
  setIsEditingDetails: React.Dispatch<React.SetStateAction<boolean>>;
  hasAnyModalOpen: boolean;
  leads: Lead[];
  contacts: Contact[];
  personal: StaffMember[];
  generatedContracts: GeneratedContract[];
  agencyName?: string;
  copiedShareId: string | null;
  onCloseLeadDetails: () => void;
  onCloseContactDetails: () => void;
  onCloseStaffDetails: () => void;
  onCloseContractDetails: () => void;
  onCopyShareLink: (lead: Lead) => Promise<void>;
  onSaveDetails: (draft: BasicDetailsDraft) => Promise<{ saved: boolean; finalTitle?: string }>;
  onUpdateField: (leadId: string, path: string, val: any) => Promise<void>;
  onUpdateStatus: (leadId: string, newStatus: LeadStatus) => Promise<void>;
  onOptimisticLeadPatch: (leadId: string, updatedData: Partial<Lead>) => void;
  canDeleteRecords?: boolean;
  onDeleteRecordById: (leadId: string) => Promise<void>;
  onSelectLead: (lead: Lead) => void;
  onSelectContact: (contact: Contact) => void;
  onSelectStaff?: (member: StaffMember) => void;
  onSelectContract?: (contract: SelectedGeneratedContractItem) => void;
  onContactUpdated: (contact: Contact) => void;
  onStaffUpdated: (member: StaffMember) => void;
  onOpenAddContactModal: () => void;
  onOpenAddActivityModal: () => void;
}

/**
 * Renders Layer 2 (Lead / Cerere / Property detail & edit form) and Layer 3 (Contact detail).
 * Memoized to isolate detail views and keep filtered contact/property slices stable.
 */
export const OrgWorkspaceDetailLayer: React.FC<OrgWorkspaceDetailLayerProps> = React.memo(
  ({
    selectedLead,
    selectedContact,
    selectedStaff,
    selectedContract,
    isEditingDetails,
    setIsEditingDetails,
    hasAnyModalOpen,
    leads,
    contacts,
    personal,
    generatedContracts,
    agencyName = "",
    copiedShareId,
    onCloseLeadDetails,
    onCloseContactDetails,
    onCloseStaffDetails,
    onCloseContractDetails,
    onCopyShareLink,
    onSaveDetails,
    onUpdateField,
    onUpdateStatus,
    onOptimisticLeadPatch,
    canDeleteRecords = false,
    onDeleteRecordById,
    onSelectLead,
    onSelectContact,
    onSelectStaff,
    onSelectContract,
    onContactUpdated,
    onStaffUpdated,
    onOpenAddContactModal,
    onOpenAddActivityModal,
  }) => {
    const editFormSaveRef = useRef<(() => Promise<void>) | null>(null);

    const selectedLeadContacts = useMemo(() => {
      if (!selectedLead) return [];
      return contacts.filter(
        (c) => c.propertyId === selectedLead.propertyId || c.propertyId === selectedLead.id
      );
    }, [contacts, selectedLead]);

    const allPropertyRecords = useMemo(() => leads.filter(isPropertyRecord), [leads]);

    const handleBackFromHeader = useCallback(() => {
      if (isEditingDetails) {
        setIsEditingDetails(false);
      } else {
        onCloseLeadDetails();
      }
    }, [isEditingDetails, setIsEditingDetails, onCloseLeadDetails]);

    const handleCancelEdit = useCallback(() => {
      setIsEditingDetails(false);
    }, [setIsEditingDetails]);

    const handleOpenEditForm = useCallback(() => {
      setIsEditingDetails(true);
    }, [setIsEditingDetails]);

    const handleUpdateSelectedLead = useCallback(
      (updatedData: Partial<Lead>) => {
        if (selectedLead?.id) {
          onOptimisticLeadPatch(selectedLead.id, updatedData);
        }
      },
      [selectedLead?.id, onOptimisticLeadPatch]
    );

    const handleDeleteCurrentProperty = useCallback(async () => {
      if (!selectedLead?.id) return;
      if (selectedLead.status === "Sterse") {
        try {
          await onDeleteRecordById(selectedLead.id);
          toast.success("Proprietatea a fost ștearsă definitiv.");
          onCloseLeadDetails();
        } catch {
          toast.error("Eroare la ștergerea definitivă a proprietății.");
        }
      } else {
        await onUpdateStatus(selectedLead.id, "Sterse");
        toast.success("Proprietate mutată în Șterse");
      }
    }, [
      selectedLead?.id,
      selectedLead?.status,
      onDeleteRecordById,
      onCloseLeadDetails,
      onUpdateStatus,
    ]);

    const handleContactSelectLead = useCallback(
      (lead: Lead) => {
        onSelectLead(lead);
      },
      [onSelectLead]
    );

    const isClientLead = selectedLead ? isClientLeadRecord(selectedLead) : false;
    const isCerere = selectedLead ? isCerereRecord(selectedLead) : false;
    const isLeadOrCerere = isClientLead || isCerere;
    const internalId = selectedLead
      ? selectedLead.propertyId || (selectedLead.id ? selectedLead.id.slice(0, 5) : "")
      : "";
    const leadRole = selectedLead ? getLeadRole(selectedLead) : "";
    const detailRoleLabel = selectedLead
      ? getLeadRoleDisplayLabel(leadRole, getRecordTransactionSection(selectedLead))
      : "";

    const selectedLeadPresentation = useMemo(
      () =>
        selectedLead
          ? extractLeadPresentation(selectedLead, selectedLeadContacts, personal)
          : null,
      [selectedLead, selectedLeadContacts, personal]
    );

    const detailHeaderTitle = useMemo(() => {
      if (!selectedLead) return "";
      if (isEditingDetails) return `Modificare: ${selectedLead.title}`;
      if (isLeadOrCerere) {
        return selectedLeadPresentation?.compactTypeRoomsZoneLine || selectedLead.title;
      }
      return selectedLead.title;
    }, [selectedLead, isEditingDetails, isLeadOrCerere, selectedLeadPresentation]);

    const hasLayer3Overlay = Boolean(selectedContact || selectedStaff || selectedContract);

    return (
      <>
        {/* Layer 2: Lead / Cerere / Property Detail View */}
        <AnimatePresence initial={false}>
          {selectedLead && (
            <motion.div
              key="detail-view"
              initial={{ x: "100%" }}
              animate={{ x: hasLayer3Overlay ? "-100%" : "0%" }}
              exit={{ x: "100%" }}
              transition={pageSlideTransition}
              className={`absolute inset-0 w-full h-full bg-gray-50 overflow-hidden flex flex-col z-20 will-change-transform ${
                hasLayer3Overlay ? "pointer-events-none" : ""
              }`}
            >
              <MolDetailHeaderBar
                sticky={false}
                zClass="z-30"
                onBack={handleBackFromHeader}
                backTitle={isEditingDetails ? "Înapoi la prezentare" : "Înapoi"}
                centerSlot={
                  <div className="flex items-center gap-2.5 min-w-0 flex-1 px-4">
                    {internalId && (
                      <span className="table-id-badge shrink-0 select-text">
                        {isCerere ? (
                          <ClipboardList size={11} className="text-gray-400 shrink-0" />
                        ) : isClientLead ? (
                          <Inbox size={11} className="text-gray-400 shrink-0" />
                        ) : (
                          <Building2 size={11} className="text-gray-400 shrink-0" />
                        )}
                        <span>{internalId.replace(/^#+/, "")}</span>
                      </span>
                    )}

                    <div className="flex-1 min-w-0 flex items-center gap-2">
                      <h2
                        className="font-title text-[13px] font-semibold text-gray-900 truncate tracking-tight leading-tight"
                        title={detailHeaderTitle}
                      >
                        {detailHeaderTitle}
                      </h2>
                    </div>
                  </div>
                }
                rightSlot={
                  isEditingDetails ? (
                    <div className="flex items-center px-4 h-full shrink-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-50 text-brand-gold border border-brand-gold/30 shrink-0 leading-none">
                        Mod editare
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2.5 px-4 h-full shrink-0">
                      {selectedLead.id && !isLeadOrCerere && (
                        <button
                          type="button"
                          onClick={() => void onCopyShareLink(selectedLead)}
                          className="h-8 w-8 rounded-md border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-600 hover:text-brand-navy flex items-center justify-center transition-colors shadow-2xs cursor-pointer"
                          title={
                            getRecordTransactionSection(selectedLead) === "Inchiriere"
                              ? "Copiază link public de prezentare (fără date locator)"
                              : "Copiază link public de prezentare (fără date proprietar)"
                          }
                          aria-label="Distribuie"
                        >
                          {copiedShareId === selectedLead.id ? (
                            <Check size={14} className="text-emerald-600" />
                          ) : (
                            <Share2 size={14} />
                          )}
                        </button>
                      )}
                      {detailRoleLabel && (
                        <span className="table-id-badge shrink-0">
                          {detailRoleLabel}
                        </span>
                      )}
                    </div>
                  )
                }
                trailingSlot={
                  isEditingDetails ? (
                    <div className="flex items-stretch h-full shrink-0 border-l border-gray-200">
                      <button
                        type="button"
                        onClick={handleCancelEdit}
                        className="h-full px-4 flex items-center gap-2 bg-white hover:bg-gray-50 text-gray-600 hover:text-gray-900 text-xs font-semibold border-r border-gray-200 transition-colors cursor-pointer"
                      >
                        <X size={14} className="text-gray-400" />
                        <span>Cancel</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void editFormSaveRef.current?.()}
                        className="h-full px-4 bg-brand-navy hover:bg-brand-navy-hover text-white text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                        title="Salvează modificările și revino la prezentare"
                      >
                        <Check size={14} className="text-brand-gold" />
                        <span>Salvează</span>
                      </button>
                    </div>
                  ) : undefined
                }
              />

              {isEditingDetails ? (
                <Suspense fallback={null}>
                  <OrgPropertyEditForm
                    lead={selectedLead}
                    hasAnyModalOpen={hasAnyModalOpen}
                    saveActionRef={editFormSaveRef}
                    onSaveDetails={onSaveDetails}
                    onUpdateField={onUpdateField}
                    onCancel={handleCancelEdit}
                  />
                </Suspense>
              ) : isLeadOrCerere ? (
                <>
                  <MolPageSubmenuBar surface="transparent" className="select-none">
                    <MolStatusRadioGroup
                      ariaLabel={isCerere ? "Status cerere" : "Status lead"}
                      value={
                        isCerere
                          ? getCererePipelineStatus(selectedLead)
                          : getLeadPipelineStatus(selectedLead)
                      }
                      options={(isCerere ? CERERE_PIPELINE_STATUSES : LEAD_PIPELINE_STATUSES).map(
                        (st) => ({
                          value: st.id,
                          label: st.label,
                          title: isCerere
                            ? `Setează statusul cererii la ${st.label}`
                            : `Setează statusul lead-ului la ${st.label}`,
                        })
                      )}
                      onChange={(nextStatus, option) => {
                        if (selectedLead.id) {
                          const isConvertingLead =
                            isClientLead &&
                            leadRole !== "Proprietar" &&
                            nextStatus === "Convertit" &&
                            getLeadPipelineStatus(selectedLead) !== "Convertit";
                          void onUpdateStatus(selectedLead.id, nextStatus);
                          if (!isConvertingLead) {
                            toast.success(
                              isCerere
                                ? `Statusul cererii a fost actualizat în ${option.label}`
                                : `Statusul lead-ului a fost actualizat în ${option.label}`
                            );
                          }
                        }
                      }}
                    />
                  </MolPageSubmenuBar>
                  <Suspense fallback={null}>
                    <LeadDetailPage
                      key={selectedLead.id || "lead-detail"}
                      lead={selectedLead}
                      contacts={selectedLeadContacts}
                      allContacts={contacts}
                      staffMembers={personal}
                      allProperties={allPropertyRecords}
                      allLeads={leads}
                      onBack={onCloseLeadDetails}
                      onUpdateLead={handleUpdateSelectedLead}
                      onContactClick={onSelectContact}
                      onAgentClick={onSelectStaff}
                      onSelectProperty={onSelectLead}
                      onContractClick={onSelectContract}
                      onAddContactClick={onOpenAddContactModal}
                      onDeleteLead={canDeleteRecords ? onDeleteRecordById : undefined}
                    />
                  </Suspense>
                </>
              ) : (
                <Suspense fallback={null}>
                  <PropertyDetailView
                    key={selectedLead.id || "property-detail"}
                    lead={selectedLead}
                    isPublicShared={false}
                    contacts={selectedLeadContacts}
                    allContacts={contacts}
                    staffMembers={personal}
                    allProperties={allPropertyRecords}
                    allLeads={leads}
                    submenuLeftContent={
                      <div className="flex items-center gap-4 shrink-0">
                        {selectedLead.status === "Sterse" && (
                          <button
                            type="button"
                            onClick={() => {
                              if (selectedLead.id) {
                                void onUpdateStatus(selectedLead.id, "Disponibile");
                                toast.success("Proprietatea a fost restaurată în Disponibile");
                              }
                            }}
                            className="h-8 px-3 rounded-lg bg-brand-navy hover:bg-[#0B2D4F] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                            title="Restaurează proprietatea din Șterse în Disponibile"
                          >
                            <RotateCcw size={13} />
                            <span>Restaurează în Disponibile</span>
                          </button>
                        )}
                        <MolStatusRadioGroup
                          ariaLabel="Status proprietate"
                          className="flex items-center gap-5 shrink-0"
                          value={
                            selectedLead.status === "Sterse"
                              ? null
                              : getPropertyStage(selectedLead)
                          }
                          options={PROPRIETATI_STATUSES.map((stage) => ({
                            value: stage,
                            label: stage,
                            title: `Setează statusul proprietății la ${stage}`,
                          }))}
                          onChange={(nextStage) => {
                            if (selectedLead.id) {
                              const wasDeleted = selectedLead.status === "Sterse";
                              void onUpdateStatus(selectedLead.id, nextStage);
                              toast.success(
                                wasDeleted
                                  ? `Proprietatea a fost restaurată în ${nextStage}`
                                  : `Etapa proprietății a fost actualizată în ${nextStage}`
                              );
                            }
                          }}
                        />
                      </div>
                    }
                    onUpdateLead={handleUpdateSelectedLead}
                    onOpenEditForm={handleOpenEditForm}
                    onDelete={canDeleteRecords ? handleDeleteCurrentProperty : undefined}
                    onAddActivity={onOpenAddActivityModal}
                    onContactClick={onSelectContact}
                    onAgentClick={onSelectStaff}
                    onSelectProperty={onSelectLead}
                    onContractClick={onSelectContract}
                  />
                </Suspense>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Layer 3: Contact Detail View */}
        <AnimatePresence initial={false}>
          {selectedContact && (
            <motion.div
              key="contact-detail"
              initial={{ x: "100%" }}
              animate={{ x: "0%" }}
              exit={{ x: "100%" }}
              transition={pageSlideTransition}
              className="absolute inset-0 w-full h-full bg-gray-50 overflow-hidden flex flex-col z-30 will-change-transform"
            >
              <Suspense fallback={null}>
                <ContactDetailView
                  contact={
                    (selectedContact.id &&
                      contacts.find((c) => c.id === selectedContact.id)) ||
                    selectedContact
                  }
                  leads={leads}
                  contacts={contacts}
                  staffMembers={personal}
                  onBack={onCloseContactDetails}
                  onContactUpdated={onContactUpdated}
                  onSelectLead={handleContactSelectLead}
                  onContactClick={onSelectContact}
                  onAgentClick={onSelectStaff}
                />
              </Suspense>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Layer 3: Staff / Agent Detail View */}
        <AnimatePresence initial={false}>
          {selectedStaff && (
            <motion.div
              key="staff-detail"
              initial={{ x: "100%" }}
              animate={{ x: "0%" }}
              exit={{ x: "100%" }}
              transition={pageSlideTransition}
              className="absolute inset-0 w-full h-full bg-gray-50 overflow-hidden flex flex-col z-30 will-change-transform"
            >
              <Suspense fallback={null}>
                <StaffDetailView
                  member={
                    (selectedStaff.id &&
                      personal.find((m) => m.id === selectedStaff.id)) ||
                    selectedStaff
                  }
                  onBack={onCloseStaffDetails}
                  onMemberUpdated={onStaffUpdated}
                />
              </Suspense>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Layer 3: Generated Contract Detail View */}
        <AnimatePresence initial={false}>
          {selectedContract && (
            <motion.div
              key="contract-detail"
              initial={{ x: "100%" }}
              animate={{ x: "0%" }}
              exit={{ x: "100%" }}
              transition={pageSlideTransition}
              className="absolute inset-0 w-full h-full bg-gray-50 overflow-hidden flex flex-col z-30 will-change-transform"
            >
              <Suspense fallback={null}>
                <GeneratedContractDetailView
                  contractRef={selectedContract}
                  knownContracts={generatedContracts}
                  agencyName={agencyName}
                  onBack={onCloseContractDetails}
                />
              </Suspense>
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  }
);

OrgWorkspaceDetailLayer.displayName = "OrgWorkspaceDetailLayer";
