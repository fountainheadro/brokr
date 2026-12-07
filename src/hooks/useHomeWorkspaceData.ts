import { useState, useEffect, useMemo, useRef } from "react";
import { toast } from "react-hot-toast";
import { leadsService, type Lead } from "../services/leadsService";
import { contactsService, type Contact } from "../services/contactsService";
import { staffService, type StaffMember } from "../services/staffService";
import { contractsService } from "../services/contractsService";
import type { ContractTemplate, GeneratedContract } from "../types/contracts";
import {
  notificationsService,
  type Notification as AppNotification,
} from "../services/notificationsService";
import { automationSettingsService } from "../services/automationSettingsService";
import { clientDataHub } from "../core/crm/svc_client-data-hub";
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
    needsContactsSubscription,
    needsContractTemplatesSubscription,
    needsGeneratedContractsSubscription,
  } = params;

  const tenantResetKey = `${user?.uid || ""}:${tenantContext?.tenantId || ""}`;

  const leadsCollection = usePaginatedSubscription<Lead>({
    enabled: Boolean(user),
    resetKey: tenantResetKey,
    clearLiveWhenDisabled: true,
    pageSize: INITIAL_WORKSPACE_PAGE_SIZE,
    subscribe: (onData, opts) => leadsService.subscribeToLeads(onData, opts),
    fetchPage: (opts) => leadsService.fetchLeadsPage(opts),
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
  const homeSearchSeqRef = useRef(0);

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

  const counts = useMemo(
    () =>
      computeWorkspaceCounts(
        leadsCollection.items,
        contactsCollection.items.length,
        personal.length
      ),
    [leadsCollection.items, contactsCollection.items.length, personal.length]
  );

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
