import { useState, useEffect, useMemo, useRef } from "react";
import { toast } from "react-hot-toast";
import {
  leadsService,
  type Lead,
  type TransactionSection,
} from "../services/leadsService";
import type { NavSubItem } from "../components/Sidebar";
import { contactsService, type Contact } from "../services/contactsService";
import { staffService, type StaffMember } from "../services/staffService";
import { contractsService } from "../services/contractsService";
import type { ContractTemplate, GeneratedContract } from "../types/contracts";
import {
  notificationsService,
  type Notification as AppNotification,
} from "../services/notificationsService";
import { automationSettingsService } from "../services/automationSettingsService";
import {
  clientDataHub,
  type WorkspaceSectionCountsSnapshot,
} from "../core/crm/svc_client-data-hub";
import {
  type AgencyMemberSummary,
  buildLeadAgentFilterOptions,
} from "../utils/leadAgentFilterUtils";
import {
  isMemberEndDateExpired,
  resolveSyncedCurrentUserProfile,
} from "../utils/userProfileSync";
import {
  INITIAL_WORKSPACE_PAGE_SIZE,
  computeWorkspaceCounts,
  findAutoArchiveCandidates,
} from "../utils/homeWorkspaceUtils";
import { usePaginatedSubscription } from "./usePaginatedSubscription";

export interface UseHomeWorkspaceDataParams {
  user: any;
  tenant: any;
  membership: any;
  tenantContext: any;
  searchQuery: string;
  activeTransactionSection: TransactionSection;
  activeSidebarItem: NavSubItem;
  needsContactsSubscription: boolean;
  needsContractTemplatesSubscription: boolean;
  needsGeneratedContractsSubscription: boolean;
}

export function useHomeWorkspaceData(params: UseHomeWorkspaceDataParams) {
  const {
    user,
    tenant,
    membership,
    tenantContext,
    searchQuery,
    activeTransactionSection,
    activeSidebarItem,
    needsContactsSubscription,
    needsContractTemplatesSubscription,
    needsGeneratedContractsSubscription,
  } = params;

  const tenantResetKey = `${user?.uid || ""}:${tenantContext?.tenantId || ""}`;

  const activeEntityKind: "lead" | "cerere" | "property" | undefined =
    activeSidebarItem === "Lead-uri"
      ? "lead"
      : activeSidebarItem === "Cereri"
        ? "cerere"
        : activeSidebarItem === "Proprietati" ||
            activeSidebarItem === "Imobile" ||
            activeSidebarItem === "Proprietăți"
          ? "property"
          : undefined;

  const activeTxFilter: "Închiriere" | "Vânzare" | undefined = activeEntityKind
    ? activeTransactionSection === "Inchiriere"
      ? "Închiriere"
      : "Vânzare"
    : undefined;

  const sectionScopeKey = activeEntityKind
    ? `${activeEntityKind}:${activeTxFilter}`
    : "global";

  const leadsCollection = usePaginatedSubscription<Lead>({
    enabled: Boolean(user),
    resetKey: `${tenantResetKey}:${sectionScopeKey}`,
    clearLiveWhenDisabled: true,
    pageSize: INITIAL_WORKSPACE_PAGE_SIZE,
    subscribe: (onData, opts) =>
      leadsService.subscribeToLeads(onData, {
        ...opts,
        entityKind: activeEntityKind,
        transactionType: activeTxFilter,
        excludeDeleted: true,
      }),
    fetchPage: (opts) =>
      leadsService.fetchLeadsPage({
        ...opts,
        entityKind: activeEntityKind,
        transactionType: activeTxFilter,
        excludeDeleted: true,
      }),
    loadMoreErrorMessage: "Nu s-au putut încărca următoarele înregistrări.",
    logLabel: "leads",
  });

  const contactsCollection = usePaginatedSubscription<Contact>({
    enabled: Boolean(user && needsContactsSubscription),
    resetKey: tenantResetKey,
    clearLiveWhenDisabled: !user,
    pageSize: INITIAL_WORKSPACE_PAGE_SIZE,
    subscribe: (onData, opts) => contactsService.subscribeToContacts(onData, opts),
    fetchPage: (opts) => contactsService.fetchContactsPage(opts),
    loadMoreErrorMessage: "Nu s-au putut încărca următoarele contacte.",
    logLabel: "contacts",
  });

  const templatesCollection = usePaginatedSubscription<ContractTemplate>({
    enabled: Boolean(user && needsContractTemplatesSubscription),
    resetKey: tenantResetKey,
    clearLiveWhenDisabled: !user,
    pageSize: INITIAL_WORKSPACE_PAGE_SIZE,
    subscribe: (onData, opts) => contractsService.subscribeTemplates(onData, opts),
    fetchPage: (opts) => contractsService.fetchTemplatesPage(opts),
    loadMoreErrorMessage: "Nu s-au putut încărca următoarele șabloane.",
    logLabel: "contract templates",
  });

  const generatedContractsCollection = usePaginatedSubscription<GeneratedContract>({
    enabled: Boolean(user && needsGeneratedContractsSubscription),
    resetKey: tenantResetKey,
    clearLiveWhenDisabled: !user,
    pageSize: INITIAL_WORKSPACE_PAGE_SIZE,
    subscribe: (onData, opts) => contractsService.subscribeGeneratedContracts(onData, opts),
    fetchPage: (opts) => contractsService.fetchGeneratedContractsPage(opts),
    loadMoreErrorMessage: "Nu s-au putut încărca următoarele documente generate.",
    logLabel: "generated contracts",
  });

  const [personal, setPersonal] = useState<StaffMember[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [agencyMembers, setAgencyMembers] = useState<AgencyMemberSummary[]>([]);
  const [remoteSearchLeads, setRemoteSearchLeads] = useState<Lead[]>([]);
  const [remoteSectionCounts, setRemoteSectionCounts] =
    useState<WorkspaceSectionCountsSnapshot | null>(null);
  const homeSearchSeqRef = useRef(0);

  // Lightweight server-side section counts so Sidebar badges & headers stay accurate
  // even though each visited section only loads 9 items at a time.
  useEffect(() => {
    if (!user || !tenantContext?.tenantId) {
      setRemoteSectionCounts(null);
      return;
    }

    let cancelled = false;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const refreshCounts = (force = false) => {
      void clientDataHub
        .fetchWorkspaceSectionCounts({ force })
        .then((snapshot) => {
          if (!cancelled && snapshot) {
            setRemoteSectionCounts(snapshot);
          }
        })
        .catch(() => {});
    };

    refreshCounts(false);

    const unsubscribeInvalidation = clientDataHub.subscribeCountsInvalidation(() => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        refreshCounts(true);
      }, 250);
    });

    return () => {
      cancelled = true;
      if (refreshTimer) clearTimeout(refreshTimer);
      unsubscribeInvalidation();
    };
  }, [user, tenantContext?.tenantId, sectionScopeKey]);

  // Lightweight bounded staff directory & recent notifications
  useEffect(() => {
    if (!user) {
      setPersonal([]);
      setNotifications([]);
      return;
    }
    const unsubPersonal = staffService.subscribeToStaff(
      (updatedPersonal) => setPersonal(updatedPersonal),
      { limit: 50 }
    );
    const unsubNotifications = notificationsService.getNotifications((updatedNotifications) => {
      setNotifications(updatedNotifications);
    });
    return () => {
      unsubPersonal();
      unsubNotifications();
    };
  }, [user, tenantContext?.tenantId]);

  // Active agency members for agent filter options
  useEffect(() => {
    if (!user || !tenantContext?.tenantId) {
      setAgencyMembers([]);
      return;
    }

    const unsubscribe = clientDataHub.subscribeCollection<
      AgencyMemberSummary & { status?: string; endDate?: string }
    >(
      "users",
      (members) => {
        const activeMembers: AgencyMemberSummary[] = members
          .filter(
            (m) =>
              (!m.status || m.status === "active") && !isMemberEndDateExpired(m.endDate)
          )
          .map((m) => ({
            id: m.id,
            userId: m.userId || m.id,
            name: m.name,
            email: m.email,
            role: m.role,
            status: m.status || "active",
          }));
        setAgencyMembers(activeMembers);
      },
      { limit: 300 }
    );

    return () => unsubscribe();
  }, [user, tenantContext?.tenantId]);

  // Prefetch title automation rules once authenticated
  useEffect(() => {
    if (user) {
      void automationSettingsService.fetchTitleRule().catch(() => {});
    }
  }, [user]);

  // Debounced remote search (400ms, sequence-guarded against stale out-of-order responses)
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      homeSearchSeqRef.current += 1;
      setRemoteSearchLeads([]);
      return;
    }

    const seq = ++homeSearchSeqRef.current;
    const timer = setTimeout(() => {
      void leadsService
        .searchLeads(trimmed, { limit: 20 })
        .then((results) => {
          if (homeSearchSeqRef.current === seq) {
            setRemoteSearchLeads(results);
          }
        })
        .catch(() => {
          if (homeSearchSeqRef.current === seq) {
            setRemoteSearchLeads([]);
          }
        });
    }, 400);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Auto-archive active properties older than 31 days
  useEffect(() => {
    if (leadsCollection.items.length === 0) return;

    const toArchive = findAutoArchiveCandidates(leadsCollection.items);
    if (toArchive.length === 0) return;

    void (async () => {
      for (const lead of toArchive) {
        try {
          await leadsService.updateLeadStatus(lead.id!, "Arhivate");
          toast.success(
            `Proprietatea "${lead.title}" a fost mutată automat în Arhivate după 31 de zile.`
          );
        } catch (e) {
          console.error("Auto-archive failed for", lead.id, e);
        }
      }
    })();
  }, [leadsCollection.items]);

  const syncedCurrentUserProfile = useMemo(
    () =>
      resolveSyncedCurrentUserProfile({
        user,
        tenantContext,
        membership,
        tenant,
      }),
    [user, tenantContext, membership, tenant]
  );

  const leadAgentOptions = useMemo(
    () =>
      buildLeadAgentFilterOptions({
        user,
        tenantContext,
        agencyMembers,
        personal,
        leads: leadsCollection.items,
      }),
    [user, tenantContext, agencyMembers, personal, leadsCollection.items]
  );

  const extraAgentNames = useMemo(
    () => leadAgentOptions.filter((opt) => opt.id !== "all").map((opt) => opt.label),
    [leadAgentOptions]
  );

  const counts = useMemo(() => {
    const localCounts = computeWorkspaceCounts(
      leadsCollection.items,
      contactsCollection.items.length,
      personal.length
    );
    if (!remoteSectionCounts) {
      return localCounts;
    }
    return {
      inchirieriLeads:
        activeEntityKind === "lead" && activeTxFilter === "Închiriere"
          ? Math.max(remoteSectionCounts.inchirieriLeads, localCounts.inchirieriLeads)
          : remoteSectionCounts.inchirieriLeads,
      inchirieriCereri:
        activeEntityKind === "cerere" && activeTxFilter === "Închiriere"
          ? Math.max(remoteSectionCounts.inchirieriCereri, localCounts.inchirieriCereri)
          : remoteSectionCounts.inchirieriCereri,
      inchirieriProprietati:
        activeEntityKind === "property" && activeTxFilter === "Închiriere"
          ? Math.max(remoteSectionCounts.inchirieriProprietati, localCounts.inchirieriProprietati)
          : remoteSectionCounts.inchirieriProprietati,
      vanzariLeads:
        activeEntityKind === "lead" && activeTxFilter === "Vânzare"
          ? Math.max(remoteSectionCounts.vanzariLeads, localCounts.vanzariLeads)
          : remoteSectionCounts.vanzariLeads,
      vanzariCereri:
        activeEntityKind === "cerere" && activeTxFilter === "Vânzare"
          ? Math.max(remoteSectionCounts.vanzariCereri, localCounts.vanzariCereri)
          : remoteSectionCounts.vanzariCereri,
      vanzariProprietati:
        activeEntityKind === "property" && activeTxFilter === "Vânzare"
          ? Math.max(remoteSectionCounts.vanzariProprietati, localCounts.vanzariProprietati)
          : remoteSectionCounts.vanzariProprietati,
      clienti: Math.max(remoteSectionCounts.contacts, localCounts.clienti),
      personal: personal.length,
    };
  }, [
    leadsCollection.items,
    contactsCollection.items.length,
    personal.length,
    remoteSectionCounts,
    activeEntityKind,
    activeTxFilter,
  ]);

  return {
    leads: leadsCollection.items,
    setLeads: leadsCollection.setItems,
    setLiveLeads: leadsCollection.setLiveItems,
    hasMoreLeads: leadsCollection.hasMore,
    isLoadingMoreLeads: leadsCollection.isLoadingMore,
    activeLeadsCursor: leadsCollection.activeCursor,
    handleLoadMoreLeads: leadsCollection.loadMore,

    contacts: contactsCollection.items,
    hasMoreContacts: contactsCollection.hasMore,
    isLoadingMoreContacts: contactsCollection.isLoadingMore,
    handleLoadMoreContacts: contactsCollection.loadMore,

    contractTemplates: templatesCollection.items,
    hasMoreTemplates: templatesCollection.hasMore,
    isLoadingMoreTemplates: templatesCollection.isLoadingMore,
    handleLoadMoreTemplates: templatesCollection.loadMore,

    generatedContracts: generatedContractsCollection.items,
    hasMoreGeneratedContracts: generatedContractsCollection.hasMore,
    isLoadingMoreGenerated: generatedContractsCollection.isLoadingMore,
    handleLoadMoreGeneratedContracts: generatedContractsCollection.loadMore,

    personal,
    notifications,
    remoteSearchLeads,
    syncedCurrentUserProfile,
    leadAgentOptions,
    extraAgentNames,
    counts,
  };
}
