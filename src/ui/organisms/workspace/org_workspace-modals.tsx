import React, { Suspense, useEffect, useMemo, useCallback } from "react";
import { lazyWithRetry } from "../../../utils/lazyWithRetry";
import type { NavSubItem, CrmEntityNavItem } from "../../../components/Sidebar";
import {
  leadsService,
  type Lead,
  type TransactionSection,
  getRecordTransactionSection,
  isPropertyRecord,
  isClientLeadRecord,
  isCerereRecord,
} from "../../../services/leadsService";
import { contactsService, type Contact } from "../../../services/contactsService";
import type { StaffMember } from "../../../services/staffService";
import type { Viewing } from "../../../services/viewingsService";
import type { Notification as AppNotification } from "../../../services/notificationsService";
import type { ContractTemplate, GeneratedContract } from "../../../types/contracts";
import { resolveStaffDisplayCode } from "../../../utils/entityIdFormat";
import { findMatchingLeadForNotification } from "../../../utils/homeWorkspaceUtils";
import { useHasOpened } from "../../../hooks/usePaginatedSubscription";
import {
  resolveNotificationCategory,
  resolveNotificationSubtype,
} from "../../../core/notifications/cfg_notifications";
import { OPEN_NOTIFICATION_EVENT } from "../../../components/NotificationProvider";

const AddLeadModal = lazyWithRetry(() =>
  import("../../../components/AddLeadModal").then((m) => ({ default: m.AddLeadModal }))
);
const AddContactModal = lazyWithRetry(() =>
  import("../../../components/AddContactModal").then((m) => ({ default: m.AddContactModal }))
);
const AddViewingModal = lazyWithRetry(() =>
  import("../../../components/AddViewingModal").then((m) => ({ default: m.AddViewingModal }))
);
const AddDocumentModal = lazyWithRetry(() =>
  import("../../../components/AddDocumentModal").then((m) => ({ default: m.AddDocumentModal }))
);
const AddActivityModal = lazyWithRetry(() =>
  import("../../../components/AddActivityModal").then((m) => ({ default: m.AddActivityModal }))
);
const PropertyQuickViewModal = lazyWithRetry(() =>
  import("../../../components/PropertyQuickViewModal").then((m) => ({
    default: m.PropertyQuickViewModal,
  }))
);
const NotificationsModal = lazyWithRetry(() =>
  import("../../../components/NotificationsModal").then((m) => ({ default: m.NotificationsModal }))
);
const ExtractionRulesModal = lazyWithRetry(() =>
  import("../../../components/ExtractionRulesModal").then((m) => ({
    default: m.ExtractionRulesModal,
  }))
);
const ViewingDetailsModal = lazyWithRetry(() =>
  import("../../../components/ViewingDetailsModal").then((m) => ({
    default: m.ViewingDetailsModal,
  }))
);
const UseContractDrawer = lazyWithRetry(() =>
  import("../../../components/contracts/UseContractDrawer").then((m) => ({
    default: m.UseContractDrawer,
  }))
);

export interface OrgWorkspaceModalsProps {
  user: any;
  tenant: any;
  syncedCurrentUserProfile: {
    uid?: string;
    email?: string;
    fullName?: string;
    phone?: string;
    agencyName?: string;
  };
  activeSidebarItem: NavSubItem;
  activeTransactionSection: TransactionSection;
  leads: Lead[];
  contacts: Contact[];
  personal: StaffMember[];
  notifications: AppNotification[];
  selectedLead: Lead | null;
  selectedQuickViewLead: Lead | null;
  selectedViewing: Viewing | null;
  activeUseTemplate: ContractTemplate | null;
  activeDraftContract: GeneratedContract | null;
  isModalOpen: boolean;
  isContactModalOpen: boolean;
  isDocumentModalOpen: boolean;
  isActivityModalOpen: boolean;
  isTourModalOpen: boolean;
  activityDefaultDate: string;
  activityDefaultHour: string;
  isViewingModalOpen: boolean;
  isViewingDetailsOpen: boolean;
  isQuickViewOpen: boolean;
  isNotificationsOpen: boolean;
  isExtractionRulesOpen: boolean;
  onCloseModal: () => void;
  onCloseContactModal: () => void;
  onCloseDocumentModal: () => void;
  onCloseActivityModal: () => void;
  onCloseViewingModal: () => void;
  onCloseViewingDetails: () => void;
  onCloseQuickView: () => void;
  onCloseNotifications: () => void;
  onCloseExtractionRules: () => void;
  onCloseUseTemplate: () => void;
  onSelectSidebarItem: (subItem: NavSubItem) => void;
  onNavigateToLead: (lead: Lead) => void;
  onSelectExistingLeadFromModal: (
    existingLead: Lead,
    targetTx: TransactionSection,
    targetSection: CrmEntityNavItem
  ) => void;
  onSelectContact: (contact: Contact) => void;
  onOpenMatchingNotification?: (scope: "rent" | "sale", cerereId?: string) => void;
  onOpenCalendarNotification?: (target: { activityId?: string; date?: string; hour?: string }) => void;
  onOpenContractNotification?: (contractId?: string) => void;
  onOpenAcademyNotification?: (target: { guideId?: string; chapterId?: string }) => void;
  onOpenAddContactFromQuickView: () => void;
}

/**
 * Isolated lazy modal & drawer host for the CRM workspace.
 * Uses `useHasOpened` + `lazyWithRetry` so secondary modals never inflate initial load
 * or re-render while closed.
 */
export const OrgWorkspaceModals: React.FC<OrgWorkspaceModalsProps> = React.memo(
  ({
    user,
    tenant,
    syncedCurrentUserProfile,
    activeSidebarItem,
    activeTransactionSection,
    leads,
    contacts,
    personal,
    notifications,
    selectedLead,
    selectedQuickViewLead,
    selectedViewing,
    activeUseTemplate,
    activeDraftContract,
    isModalOpen,
    isContactModalOpen,
    isDocumentModalOpen,
    isActivityModalOpen,
    isTourModalOpen,
    activityDefaultDate,
    activityDefaultHour,
    isViewingModalOpen,
    isViewingDetailsOpen,
    isQuickViewOpen,
    isNotificationsOpen,
    isExtractionRulesOpen,
    onCloseModal,
    onCloseContactModal,
    onCloseDocumentModal,
    onCloseActivityModal,
    onCloseViewingModal,
    onCloseViewingDetails,
    onCloseQuickView,
    onCloseNotifications,
    onCloseExtractionRules,
    onCloseUseTemplate,
    onSelectSidebarItem,
    onNavigateToLead,
    onSelectExistingLeadFromModal,
    onSelectContact,
    onOpenMatchingNotification,
    onOpenCalendarNotification,
    onOpenContractNotification,
    onOpenAcademyNotification,
    onOpenAddContactFromQuickView,
  }) => {
    const notificationsModalReady = useHasOpened(isNotificationsOpen);
    const addLeadModalReady = useHasOpened(isModalOpen);
    const addContactModalReady = useHasOpened(isContactModalOpen);
    const extractionRulesModalReady = useHasOpened(isExtractionRulesOpen);
    const addViewingModalReady = useHasOpened(isViewingModalOpen);
    const viewingDetailsModalReady = useHasOpened(isViewingDetailsOpen);
    const quickViewModalReady = useHasOpened(isQuickViewOpen);

    const allProperties = useMemo(() => leads.filter(isPropertyRecord), [leads]);

    const viewingContacts = useMemo(
      () => contacts.filter((c) => c.propertyId === selectedLead?.id),
      [contacts, selectedLead?.id]
    );

    const quickViewContacts = useMemo(() => {
      if (!selectedQuickViewLead) return [];
      const refIds = new Set<string>();
      const rawLead = selectedQuickViewLead as unknown as Record<string, unknown>;
      if (typeof rawLead.contactId === "string" && rawLead.contactId.trim()) {
        refIds.add(rawLead.contactId.trim().toUpperCase());
      }
      if (Array.isArray(rawLead.contactIds)) {
        for (const id of rawLead.contactIds) {
          if (typeof id === "string" && id.trim()) refIds.add(id.trim().toUpperCase());
        }
      }
      if (Array.isArray(selectedQuickViewLead.criteriiFormular?.selectedContacts)) {
        for (const sc of selectedQuickViewLead.criteriiFormular!.selectedContacts) {
          if (sc?.id) refIds.add(sc.id.trim().toUpperCase());
          if (sc?.code) refIds.add(sc.code.trim().replace(/^#/, "").toUpperCase());
        }
      }
      return contacts.filter((c) => {
        if (c.propertyId && selectedQuickViewLead.id && c.propertyId === selectedQuickViewLead.id) {
          return true;
        }
        if (
          c.propertyId &&
          selectedQuickViewLead.propertyId &&
          c.propertyId === selectedQuickViewLead.propertyId
        ) {
          return true;
        }
        if (c.id && refIds.has(c.id.trim().toUpperCase())) return true;
        if (c.contactId && refIds.has(c.contactId.trim().replace(/^#/, "").toUpperCase())) {
          return true;
        }
        return false;
      });
    }, [contacts, selectedQuickViewLead]);

    const handleSelectNotification = useCallback(
      (notification: AppNotification) => {
        const category = resolveNotificationCategory(notification);
        const subtype = resolveNotificationSubtype(notification);

        if (category === "sistem") {
          return;
        }

        if (category === "calendar") {
          if (onOpenCalendarNotification) {
            onOpenCalendarNotification({
              activityId: notification.activityId || notification.entityId,
              date: notification.activityDate,
              hour: notification.activityHour,
            });
          } else {
            onSelectSidebarItem("Calendar");
          }
          return;
        }

        if (category === "documente") {
          const contractId = notification.contractId || notification.entityId;
          if (onOpenContractNotification) {
            onOpenContractNotification(contractId);
          } else {
            onSelectSidebarItem("Contracte");
          }
          return;
        }

        if (category === "matching") {
          const scope: "rent" | "sale" =
            notification.matchingScope === "sale" || subtype === "matching_vanzari"
              ? "sale"
              : "rent";
          const cerereId = notification.cerereId || notification.entityId;
          if (onOpenMatchingNotification) {
            onOpenMatchingNotification(scope, cerereId);
          } else {
            onSelectSidebarItem("Matching");
          }
          return;
        }

        if (category === "contacte") {
          const targetContactId = (notification.contactId || notification.entityId || "").trim();
          const localMatch = targetContactId
            ? contacts.find((c) => c.id === targetContactId || c.contactId === targetContactId)
            : undefined;
          if (localMatch) {
            onSelectContact(localMatch);
            return;
          }
          if (targetContactId) {
            void contactsService
              .getContact(targetContactId)
              .then((fetched) => {
                if (fetched) {
                  onSelectContact(fetched);
                } else {
                  onSelectSidebarItem("Contacte");
                }
              })
              .catch(() => onSelectSidebarItem("Contacte"));
            return;
          }
          onSelectSidebarItem("Contacte");
          return;
        }

        if (category === "academie") {
          if (onOpenAcademyNotification) {
            onOpenAcademyNotification({
              guideId: notification.guideId || notification.entityId,
              chapterId: notification.chapterId,
            });
          } else {
            onSelectSidebarItem("Academie");
          }
          return;
        }

        // Închirieri / Vânzări -> Lead, Cerere, Proprietate
        const targetLead = findMatchingLeadForNotification(notification, leads);
        if (targetLead) {
          onNavigateToLead(targetLead);
          return;
        }

        const fallbackToSection = () => {
          if (notification.targetType === "cerere") {
            onSelectSidebarItem("Cereri");
          } else if (notification.targetType === "proprietate") {
            onSelectSidebarItem("Proprietati");
          } else {
            onSelectSidebarItem("Lead-uri");
          }
        };

        if (notification.entityId) {
          void leadsService
            .getLead(notification.entityId)
            .then((fetched) => {
              if (fetched) {
                onNavigateToLead(fetched);
              } else {
                fallbackToSection();
              }
            })
            .catch(() => fallbackToSection());
          return;
        }

        fallbackToSection();
      },
      [
        leads,
        contacts,
        onSelectSidebarItem,
        onNavigateToLead,
        onSelectContact,
        onOpenMatchingNotification,
        onOpenCalendarNotification,
        onOpenContractNotification,
        onOpenAcademyNotification,
      ]
    );

    // Also route clicks from floating in-app toast notifications directly to the exact record
    useEffect(() => {
      const onOpenNotification = (ev: Event) => {
        const detail = (ev as CustomEvent<AppNotification>).detail;
        if (detail) {
          handleSelectNotification(detail);
        }
      };
      window.addEventListener(OPEN_NOTIFICATION_EVENT, onOpenNotification);
      return () => window.removeEventListener(OPEN_NOTIFICATION_EVENT, onOpenNotification);
    }, [handleSelectNotification]);

    const handleSelectExistingLead = useCallback(
      (existingLead: Lead) => {
        const targetTx = getRecordTransactionSection(existingLead);
        const targetSection: CrmEntityNavItem = isClientLeadRecord(existingLead)
          ? "Lead-uri"
          : isCerereRecord(existingLead)
            ? "Cereri"
            : "Proprietati";
        onSelectExistingLeadFromModal(existingLead, targetTx, targetSection);
      },
      [onSelectExistingLeadFromModal]
    );

    const isPropertySidebar =
      activeSidebarItem === "Proprietati" ||
      activeSidebarItem === "Imobile" ||
      activeSidebarItem === "Proprietăți";

    const addLeadActionLabel = isPropertySidebar
      ? activeTransactionSection === "Inchiriere"
        ? "Adaugă Proprietate Închiriere"
        : "Adaugă Proprietate Vânzare"
      : activeSidebarItem === "Cereri"
        ? activeTransactionSection === "Inchiriere"
          ? "Adaugă Cerere Închiriere"
          : "Adaugă Cerere Vânzare"
        : activeTransactionSection === "Inchiriere"
          ? "Adaugă Lead Închiriere"
          : "Adaugă Lead Vânzare";

    const contractDrawerAgentInfo = useMemo(() => {
      if (!activeUseTemplate) return null;
      const syncedEmailLower = (syncedCurrentUserProfile.email || "").toLowerCase();
      const syncedNameLower = (syncedCurrentUserProfile.fullName || "").toLowerCase();
      const matchedStaffIndex = personal.findIndex(
        (p) =>
          (p.userId && syncedCurrentUserProfile.uid && p.userId === syncedCurrentUserProfile.uid) ||
          (p.email && syncedEmailLower && p.email.toLowerCase() === syncedEmailLower) ||
          (p.name && syncedNameLower && p.name.toLowerCase() === syncedNameLower)
      );
      const matchedStaff = matchedStaffIndex >= 0 ? personal[matchedStaffIndex] : undefined;
      const resolvedAgentDisplayId = matchedStaff
        ? resolveStaffDisplayCode(matchedStaff.staffId, matchedStaff.personalId, matchedStaffIndex)
        : "";
      return {
        agentName: syncedCurrentUserProfile.fullName || matchedStaff?.name || user?.email || "",
        agentFirstName: matchedStaff?.firstName || "",
        agentLastName: matchedStaff?.lastName || "",
        agentPhone: syncedCurrentUserProfile.phone || matchedStaff?.phone || "",
        agentEmail: syncedCurrentUserProfile.email || matchedStaff?.email || user?.email || "",
        agentUid: user?.uid || "",
        agentDisplayId: resolvedAgentDisplayId,
        agencyName: syncedCurrentUserProfile.agencyName || tenant?.name || "",
      };
    }, [activeUseTemplate, personal, syncedCurrentUserProfile, user, tenant?.name]);

    return (
      <Suspense fallback={null}>
        {notificationsModalReady && (
          <NotificationsModal
            isOpen={isNotificationsOpen}
            onClose={onCloseNotifications}
            notifications={notifications}
            onSelectNotification={handleSelectNotification}
          />
        )}

        {addLeadModalReady && (
          <AddLeadModal
            isOpen={isModalOpen}
            onClose={onCloseModal}
            tenantId={tenant?.id}
            onSelectExistingLead={handleSelectExistingLead}
            contacts={contacts}
            staffMembers={personal}
            properties={allProperties}
            currentUser={
              user
                ? {
                    uid: syncedCurrentUserProfile.uid || user.uid,
                    email: syncedCurrentUserProfile.email || user.email || "",
                    displayName: syncedCurrentUserProfile.fullName || user.displayName || "",
                  }
                : null
            }
            entityKind={activeSidebarItem === "Cereri" ? "cerere" : "lead"}
            defaultLeadRole={
              activeSidebarItem === "Cereri"
                ? activeTransactionSection === "Inchiriere"
                  ? "Chirias"
                  : "Cumparator"
                : "Proprietar"
            }
            defaultPropertyTx={
              activeTransactionSection === "Inchiriere" ? "Închiriere" : "Vânzare"
            }
            showTypeTabs={!isPropertySidebar}
            actionLabel={addLeadActionLabel}
            propertyOnly={isPropertySidebar}
          />
        )}

        {extractionRulesModalReady && (
          <ExtractionRulesModal
            isOpen={isExtractionRulesOpen}
            onClose={onCloseExtractionRules}
          />
        )}

        {addContactModalReady && (
          <AddContactModal
            isOpen={isContactModalOpen}
            onClose={onCloseContactModal}
            defaultPropertyId={selectedLead?.id || selectedQuickViewLead?.id}
            staffMembers={personal}
            defaultResponsible={syncedCurrentUserProfile.fullName || user?.email || ""}
          />
        )}

        {isDocumentModalOpen && (
          <AddDocumentModal
            isOpen={isDocumentModalOpen}
            onClose={onCloseDocumentModal}
            defaultPropertyId={selectedLead?.propertyId || selectedLead?.id}
          />
        )}

        {activeUseTemplate && contractDrawerAgentInfo && (
          <UseContractDrawer
            isOpen={Boolean(activeUseTemplate)}
            template={activeUseTemplate}
            initialDraft={activeDraftContract}
            contacts={contacts}
            leads={leads}
            agentName={contractDrawerAgentInfo.agentName}
            agentFirstName={contractDrawerAgentInfo.agentFirstName}
            agentLastName={contractDrawerAgentInfo.agentLastName}
            agentPhone={contractDrawerAgentInfo.agentPhone}
            agentEmail={contractDrawerAgentInfo.agentEmail}
            agentUid={contractDrawerAgentInfo.agentUid}
            agentDisplayId={contractDrawerAgentInfo.agentDisplayId}
            agencyName={contractDrawerAgentInfo.agencyName}
            onClose={onCloseUseTemplate}
          />
        )}

        {(isActivityModalOpen || isTourModalOpen) && (
          <AddActivityModal
            isOpen={isActivityModalOpen || isTourModalOpen}
            onClose={onCloseActivityModal}
            defaultPropertyId={selectedLead?.propertyId || selectedLead?.id}
            defaultClientName={
              selectedLead?.ownerName !== "Nespecificat" ? selectedLead?.ownerName : ""
            }
            defaultDate={activityDefaultDate}
            defaultHour={activityDefaultHour}
            contacts={contacts}
            properties={allProperties}
            staffMembers={personal}
            currentUser={
              user
                ? {
                    uid: syncedCurrentUserProfile.uid || user.uid,
                    email: syncedCurrentUserProfile.email || user.email || "",
                    displayName: syncedCurrentUserProfile.fullName || user.displayName || "",
                  }
                : null
            }
          />
        )}

        {addViewingModalReady && (
          <AddViewingModal
            isOpen={isViewingModalOpen}
            onClose={onCloseViewingModal}
            propertyId={selectedLead?.id || ""}
            contacts={viewingContacts}
            currentUser={
              user
                ? {
                    uid: syncedCurrentUserProfile.uid || user.uid,
                    email: syncedCurrentUserProfile.email || user.email || "",
                    displayName: syncedCurrentUserProfile.fullName || user.displayName || "",
                  }
                : null
            }
          />
        )}

        {viewingDetailsModalReady && (
          <ViewingDetailsModal
            isOpen={isViewingDetailsOpen}
            onClose={onCloseViewingDetails}
            viewing={selectedViewing}
          />
        )}

        {quickViewModalReady && (
          <PropertyQuickViewModal
            isOpen={isQuickViewOpen}
            onClose={onCloseQuickView}
            lead={selectedQuickViewLead}
            contacts={quickViewContacts}
            onContactClick={onSelectContact}
            onAddContactClick={onOpenAddContactFromQuickView}
            onOpenDetails={onNavigateToLead}
          />
        )}
      </Suspense>
    );
  }
);

OrgWorkspaceModals.displayName = "OrgWorkspaceModals";
