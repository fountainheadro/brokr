import React, { Suspense, useState, useMemo, useCallback, useEffect } from "react";
import { Inbox, ClipboardList, Building2, Trash2, LayoutGrid, Table2, Map as MapIcon } from "lucide-react";
import type { NavSubItem } from "../../../components/Sidebar";
import { LeadList } from "../../../components/LeadList";
import { OlxLeadDrawer } from "../../../components/OlxLeadDrawer";
import { ActiveFilterTagsBar } from "../../../components/ActiveFilterTagsBar";
import {
  leadsService,
  type Lead,
  type LeadPipelineStatus,
  type CererePipelineStatus,
  type PropertyStageTab,
  type TransactionSection,
  getRecordTransactionSection,
  isPropertyRecord,
  isClientLeadRecord,
  isCerereRecord,
} from "../../../services/leadsService";
import type { Contact } from "../../../services/contactsService";
import type { StaffMember } from "../../../services/staffService";
import {
  type OlxLeadFilters,
  DEFAULT_OLX_LEAD_FILTERS,
  countActiveOlxFilters,
  getActiveFilterTags,
} from "../../../utils/olxFilterUtils";
import type { LeadAgentOption } from "../../../utils/leadAgentFilterUtils";
import {
  type PropertyFilterSection,
  type SortOption,
  type WorkspaceCounts,
  computeLeadStatusTabItems,
  computeCerereStatusTabItems,
  computePropertyStageTabItems,
  groupAndSortWorkspaceLeads,
} from "../../../utils/homeWorkspaceUtils";
import {
  clientDataHub,
  type WorkspaceDetailedCountsSnapshot,
} from "../../../core/crm/svc_client-data-hub";
import { AtmPrimaryActionButton } from "../../atoms/common/atm_primary-action-button";
import { AtmViewModeSelect, type ListViewMode } from "../../atoms/common/atm_view-mode-select";
import { AtmLoadMoreButton } from "../../atoms/common/atm_load-more-button";
import { MolPageHeaderBar } from "../../molecules/common/mol_page-header-bar";
import { MolPageSubmenuBar } from "../../molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs } from "../../molecules/common/mol_submenu-tabs";
import { MolFilterTriggerButton } from "../../molecules/common/mol_filter-trigger-button";
import { MolEmptyState } from "../../molecules/common/mol_empty-state";
import { MolDeletedPropertiesBar } from "../../molecules/workspace/mol_deleted-properties-bar";

const LazyOrgPropertiesMapView = React.lazy(() =>
  import("../properties/org_properties-map-view").then((m) => ({
    default: m.OrgPropertiesMapView,
  }))
);

type WorkspaceEntityViewMode = ListViewMode | "map";

export interface OrgWorkspaceEntityListProps {
  activeTransactionSection: TransactionSection;
  activeSidebarItem: NavSubItem;
  activeLeadStatusTab: LeadPipelineStatus;
  onSelectLeadStatusTab: (status: LeadPipelineStatus) => void;
  activeCerereStatusTab: CererePipelineStatus;
  onSelectCerereStatusTab: (status: CererePipelineStatus) => void;
  activePropertyStageTab: PropertyStageTab;
  onSelectPropertyStageTab: (stage: PropertyStageTab) => void;
  hasActiveDetailView: boolean;
  leads: Lead[];
  remoteSearchLeads: Lead[];
  contacts: Contact[];
  personal: StaffMember[];
  counts: WorkspaceCounts;
  detailedCounts?: WorkspaceDetailedCountsSnapshot | null;
  searchQuery: string;
  lastVisitedTimes: Record<string, number>;
  leadAgentOptions: LeadAgentOption[];
  extraAgentNames: string[];
  hasMoreLeads: boolean;
  isLoadingMoreLeads: boolean;
  activeLeadsCursor: unknown | null;
  onLoadMoreLeads: () => Promise<void>;
  onOpenAddModal: () => void;
  onLeadClick: (lead: Lead) => void;
  onContactClick: (contact: Contact) => void;
  onAgentClick?: (agent: StaffMember) => void;
  onQuickViewClick: (lead: Lead) => void;
  onRestoreProperty?: (lead: Lead) => Promise<void>;
}

/**
 * Render-isolated workspace organism for Lead-uri, Cereri, and Proprietăți lists.
 * Owns ephemeral UI state (filter drawer open/closed, per-section OLX filters, view mode, sort order)
 * so interacting with filters or view toggles never re-renders Home, Sidebar, Header, or detail layers.
 */
export const OrgWorkspaceEntityList: React.FC<OrgWorkspaceEntityListProps> = React.memo(
  ({
    activeTransactionSection,
    activeSidebarItem,
    activeLeadStatusTab,
    onSelectLeadStatusTab,
    activeCerereStatusTab,
    onSelectCerereStatusTab,
    activePropertyStageTab,
    onSelectPropertyStageTab,
    hasActiveDetailView,
    leads,
    remoteSearchLeads,
    contacts,
    personal,
    counts,
    detailedCounts,
    searchQuery,
    lastVisitedTimes,
    leadAgentOptions,
    extraAgentNames,
    hasMoreLeads,
    isLoadingMoreLeads,
    activeLeadsCursor,
    onLoadMoreLeads,
    onOpenAddModal,
    onLeadClick,
    onContactClick,
    onAgentClick,
    onQuickViewClick,
    onRestoreProperty,
  }) => {
    const [isOlxFilterOpen, setIsOlxFilterOpen] = useState(false);
    const [sortOption, setSortOption] = useState<SortOption>("newest");
    const [deletedRecords, setDeletedRecords] = useState<Lead[]>([]);
    const [agentFilteredCounts, setAgentFilteredCounts] =
      useState<WorkspaceDetailedCountsSnapshot | null>(null);
    const [isLoadingDeletedRecords, setIsLoadingDeletedRecords] = useState(false);
    const [isRestoringDeleted, setIsRestoringDeleted] = useState(false);
    const [sectionViewModes, setSectionViewModes] = useState<
      Record<PropertyFilterSection, WorkspaceEntityViewMode>
    >({
      "Lead-uri": "cards",
      Cereri: "cards",
      Proprietati: "cards",
    });
    const [sectionFilters, setSectionFilters] = useState<
      Record<PropertyFilterSection, OlxLeadFilters>
    >({
      "Lead-uri": { ...DEFAULT_OLX_LEAD_FILTERS },
      Cereri: { ...DEFAULT_OLX_LEAD_FILTERS },
      Proprietati: { ...DEFAULT_OLX_LEAD_FILTERS },
    });

    // Close filter drawer cleanly whenever navigating between sections or into a detail view
    useEffect(() => {
      setIsOlxFilterOpen(false);
    }, [activeSidebarItem, activeTransactionSection, hasActiveDetailView]);

    const currentFilterSection: PropertyFilterSection =
      activeSidebarItem === "Lead-uri"
        ? "Lead-uri"
        : activeSidebarItem === "Cereri"
          ? "Cereri"
          : "Proprietati";

    // Load soft-deleted ("Șterse") records for the active section (Lead-uri, Cereri, or Proprietăți)
    useEffect(() => {
      let cancelled = false;
      const loadDeleted = async () => {
        setIsLoadingDeletedRecords(true);
        try {
          const items = await leadsService.fetchDeletedRecords(
            currentFilterSection,
            activeTransactionSection
          );
          if (!cancelled) {
            setDeletedRecords(items);
          }
        } catch {
          if (!cancelled) {
            setDeletedRecords([]);
          }
        } finally {
          if (!cancelled) {
            setIsLoadingDeletedRecords(false);
          }
        }
      };

      void loadDeleted();

      const handleCollectionUpdated = (ev: Event) => {
        const col = (ev as CustomEvent<{ collection?: string }>).detail?.collection;
        if (!col || col === "leads" || col === "leads_summary") {
          void loadDeleted();
        }
      };
      window.addEventListener("brokr:crm-collection-updated", handleCollectionUpdated);
      return () => {
        cancelled = true;
        window.removeEventListener("brokr:crm-collection-updated", handleCollectionUpdated);
      };
    }, [currentFilterSection, activeTransactionSection]);

    const activeViewMode = sectionViewModes[currentFilterSection];
    const setActiveViewMode = useCallback(
      (mode: WorkspaceEntityViewMode) => {
        setSectionViewModes((prev) => ({
          ...prev,
          [currentFilterSection]: mode,
        }));
      },
      [currentFilterSection]
    );

    const activeFilters = sectionFilters[currentFilterSection];
    const setActiveFilters = useCallback(
      (updater: OlxLeadFilters | ((prev: OlxLeadFilters) => OlxLeadFilters)) => {
        setSectionFilters((prev) => ({
          ...prev,
          [currentFilterSection]:
            typeof updater === "function" ? updater(prev[currentFilterSection]) : updater,
        }));
      },
      [currentFilterSection]
    );

    const activeFilterTags = useMemo(
      () => getActiveFilterTags(activeFilters, activeTransactionSection),
      [activeFilters, activeTransactionSection]
    );
    const activeFilterCount = useMemo(() => countActiveOlxFilters(activeFilters), [activeFilters]);

    const drawerSearchableItems = useMemo(() => {
      return leads.filter((l) => {
        if (getRecordTransactionSection(l) !== activeTransactionSection) return false;
        if (currentFilterSection === "Lead-uri") return isClientLeadRecord(l);
        if (currentFilterSection === "Cereri") {
          return isCerereRecord(l);
        }
        return isPropertyRecord(l);
      });
    }, [leads, currentFilterSection, activeTransactionSection]);

    const sectionHeaderInfo = useMemo(() => {
      const isRent = activeTransactionSection === "Inchiriere";
      const txLabel = isRent ? "Închirieri" : "Vânzări";

      if (activeSidebarItem === "Lead-uri") {
        return {
          title: `${txLabel} — Lead-uri`,
          count: isRent ? counts.inchirieriLeads : counts.vanzariLeads,
          icon: <Inbox size={16} className="text-brand-gold" />,
          actionLabel: isRent ? "Adaugă Lead Închiriere" : "Adaugă Lead Vânzare",
        };
      }
      if (activeSidebarItem === "Cereri") {
        return {
          title: `${txLabel} — Cereri`,
          count: isRent ? counts.inchirieriCereri : counts.vanzariCereri,
          icon: <ClipboardList size={16} className="text-brand-gold" />,
          actionLabel: isRent ? "Adaugă Cerere Închiriere" : "Adaugă Cerere Vânzare",
        };
      }
      return {
        title: `${txLabel} — Proprietăți`,
        count: isRent ? counts.inchirieriProprietati : counts.vanzariProprietati,
        icon: <Building2 size={16} className="text-brand-gold" />,
        actionLabel: isRent ? "Adaugă Proprietate Închiriere" : "Adaugă Proprietate Vânzare",
      };
    }, [activeSidebarItem, activeTransactionSection, counts]);

    const emptyStateMeta = useMemo(() => {
      const isRent = activeTransactionSection === "Inchiriere";
      const txContext = isRent ? "de închiriere" : "de vânzare";
      const hasSearchOrFilter = activeFilterCount > 0 || Boolean(searchQuery.trim());

      if (activeSidebarItem === "Lead-uri") {
        if (hasSearchOrFilter) {
          return {
            icon: <Inbox size={20} />,
            title: "Niciun lead găsit",
            description: "Nu există niciun lead care să corespundă filtrelor sau căutării active.",
          };
        }
        const leadMeta: Record<LeadPipelineStatus, { title: string; description: string }> = {
          Nou: {
            title: "Niciun lead nou momentan",
            description: `Lead-urile noi ${txContext} primite în agenție vor apărea aici.`,
          },
          InLucru: {
            title: "Niciun lead în lucru momentan",
            description: `Lead-urile ${txContext} preluate și aflate în curs de procesare vor apărea aici.`,
          },
          Calificat: {
            title: "Niciun lead calificat momentan",
            description: `Lead-urile ${txContext} calificate de echipă vor fi afișate în această secțiune.`,
          },
          Convertit: {
            title: "Niciun lead convertit momentan",
            description: `Lead-urile ${txContext} convertite în cereri sau proprietăți vor apărea aici.`,
          },
          Pierdut: {
            title: "Niciun lead pierdut momentan",
            description: `Lead-urile ${txContext} marcate ca pierdute vor fi arhivate în această secțiune.`,
          },
          Sterse: {
            title: "Niciun lead șters",
            description: `Lead-urile ${txContext} mutate în Șterse vor apărea aici și pot fi restaurate sau șterse definitiv din pagina de detalii.`,
          },
        };
        return {
          icon: activeLeadStatusTab === "Sterse" ? <Trash2 size={20} /> : <Inbox size={20} />,
          ...leadMeta[activeLeadStatusTab],
        };
      }

      if (activeSidebarItem === "Cereri") {
        if (hasSearchOrFilter) {
          return {
            icon: <ClipboardList size={20} />,
            title: "Nicio cerere găsită",
            description: "Nu există nicio cerere care să corespundă filtrelor sau căutării active.",
          };
        }
        const cerereMeta: Record<CererePipelineStatus, { title: string; description: string }> = {
          Nou: {
            title: "Nicio cerere nouă",
            description: `Cererile noi ${txContext} înregistrate în CRM vor apărea aici.`,
          },
          InLucru: {
            title: "Nicio cerere în lucru",
            description: `Cererile ${txContext} aflate în curs de procesare și ofertare vor apărea aici.`,
          },
          Calificat: {
            title: "Nicio cerere calificată",
            description: `Cererile ${txContext} calificate și pregătite pentru oferte vor apărea aici.`,
          },
          Vizionare: {
            title: "Nicio cerere în vizionări",
            description: `Cererile ${txContext} care au vizionări programate sau în desfășurare vor apărea aici.`,
          },
          Convertit: {
            title: "Nicio cerere convertită",
            description: `Cererile ${txContext} finalizate și convertite în tranzacții vor apărea aici.`,
          },
          Pierdut: {
            title: "Nicio cerere pierdută",
            description: `Cererile ${txContext} marcate ca pierdute vor fi păstrate în această secțiune.`,
          },
          Sterse: {
            title: "Nicio cerere ștearsă",
            description: `Cererile ${txContext} mutate în Șterse vor apărea aici și pot fi restaurate sau șterse definitiv din pagina de detalii.`,
          },
        };
        return {
          icon:
            activeCerereStatusTab === "Sterse" ? <Trash2 size={20} /> : <ClipboardList size={20} />,
          ...cerereMeta[activeCerereStatusTab],
        };
      }

      if (hasSearchOrFilter) {
        return {
          icon: <Building2 size={20} />,
          title: "Nicio proprietate găsită",
          description: "Nu există nicio proprietate care să corespundă filtrelor sau căutării active.",
        };
      }
      const propMeta: Record<PropertyStageTab, { title: string; description: string }> = {
        Disponibile: {
          title: "Nicio proprietate disponibilă",
          description: `Proprietățile disponibile ${txContext} vor apărea în această secțiune.`,
        },
        Prospectare: {
          title: "Nicio proprietate în prospectare",
          description: `Proprietățile ${txContext} aflate în etapa de prospectare și verificare vor apărea aici.`,
        },
        Portofoliu: {
          title: "Nicio proprietate în portofoliu",
          description: `Proprietățile ${txContext} preluate activ în portofoliul agenției vor apărea aici.`,
        },
        Antecontract: {
          title: "Nicio proprietate în antecontract",
          description: `Proprietățile ${txContext} ajunse în etapa de antecontract vor apărea în această secțiune.`,
        },
        Convertite: {
          title: "Nicio proprietate convertită",
          description: `Proprietățile ${txContext} tranzacționate și finalizate vor apărea aici.`,
        },
        Pierdute: {
          title: "Nicio proprietate pierdută",
          description: `Proprietățile ${txContext} retrase sau pierdute vor fi păstrate în această secțiune.`,
        },
        Sterse: {
          title: "Nicio proprietate ștearsă",
          description: `Proprietățile ${txContext} mutate în Șterse vor apărea aici și pot fi restaurate sau șterse definitiv din pagina de detalii.`,
        },
      };
      return {
        icon: activePropertyStageTab === "Sterse" ? <Trash2 size={20} /> : <Building2 size={20} />,
        ...propMeta[activePropertyStageTab],
      };
    }, [
      activeSidebarItem,
      activeTransactionSection,
      activeLeadStatusTab,
      activeCerereStatusTab,
      activePropertyStageTab,
      activeFilterCount,
      searchQuery,
    ]);

    const activeAgentTokens = useMemo(() => {
      const selectedIds = activeFilters.agents || [];
      if (selectedIds.length === 0) return [];
      const tokens = new Set<string>();
      for (const id of selectedIds) {
        if (!id || id === "all") continue;
        if (id === "__unassigned__" || id === "unassigned") {
          tokens.add("__unassigned__");
          continue;
        }
        const opt = leadAgentOptions.find((o) => o.id === id);
        if (opt) {
          opt.uids.forEach((u) => tokens.add(u));
          opt.normalizedNames.forEach((n) => tokens.add(n));
          if (opt.label) tokens.add(opt.label);
        } else {
          tokens.add(id);
        }
      }
      return Array.from(tokens);
    }, [activeFilters.agents, leadAgentOptions]);

    useEffect(() => {
      if (activeAgentTokens.length === 0) {
        setAgentFilteredCounts(null);
        return;
      }
      let cancelled = false;
      void clientDataHub
        .fetchWorkspaceDetailedCounts({ agentTokens: activeAgentTokens })
        .then((snapshot) => {
          if (!cancelled && snapshot) {
            setAgentFilteredCounts(snapshot);
          }
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }, [activeAgentTokens, detailedCounts]);

    const effectiveDetailedCounts =
      activeAgentTokens.length > 0 ? agentFilteredCounts : detailedCounts ?? null;

    const leadStatusTabItems = useMemo(
      () =>
        computeLeadStatusTabItems({
          leads,
          deletedRecords: currentFilterSection === "Lead-uri" ? deletedRecords : [],
          agentSelection: sectionFilters["Lead-uri"].agents,
          leadAgentOptions,
          activeTransactionSection,
          activeLeadStatusTab,
          lastVisitedTimes,
          serverCounts:
            currentFilterSection === "Lead-uri"
              ? effectiveDetailedCounts?.leadStatuses?.[activeTransactionSection] ?? null
              : detailedCounts?.leadStatuses?.[activeTransactionSection] ?? null,
        }),
      [
        leads,
        deletedRecords,
        sectionFilters,
        leadAgentOptions,
        activeTransactionSection,
        activeLeadStatusTab,
        lastVisitedTimes,
        currentFilterSection,
        effectiveDetailedCounts,
        detailedCounts,
      ]
    );

    const cerereStatusTabItems = useMemo(
      () =>
        computeCerereStatusTabItems({
          leads,
          deletedRecords: currentFilterSection === "Cereri" ? deletedRecords : [],
          agentSelection: sectionFilters.Cereri.agents,
          leadAgentOptions,
          activeTransactionSection,
          activeCerereStatusTab,
          lastVisitedTimes,
          serverCounts:
            currentFilterSection === "Cereri"
              ? effectiveDetailedCounts?.cerereStatuses?.[activeTransactionSection] ?? null
              : detailedCounts?.cerereStatuses?.[activeTransactionSection] ?? null,
        }),
      [
        leads,
        deletedRecords,
        sectionFilters,
        leadAgentOptions,
        activeTransactionSection,
        activeCerereStatusTab,
        lastVisitedTimes,
        currentFilterSection,
        effectiveDetailedCounts,
        detailedCounts,
      ]
    );

    const propertyStageTabItems = useMemo(
      () =>
        computePropertyStageTabItems({
          leads,
          deletedProperties: currentFilterSection === "Proprietati" ? deletedRecords : [],
          agentSelection: sectionFilters.Proprietati.agents,
          leadAgentOptions,
          activeTransactionSection,
          activePropertyStageTab,
          lastVisitedTimes,
          serverCounts:
            currentFilterSection === "Proprietati"
              ? effectiveDetailedCounts?.propertyStages?.[activeTransactionSection] ?? null
              : detailedCounts?.propertyStages?.[activeTransactionSection] ?? null,
        }),
      [
        leads,
        deletedRecords,
        sectionFilters,
        leadAgentOptions,
        activeTransactionSection,
        activePropertyStageTab,
        lastVisitedTimes,
        currentFilterSection,
        effectiveDetailedCounts,
        detailedCounts,
      ]
    );

    const groupedLeads = useMemo(
      () =>
        groupAndSortWorkspaceLeads({
          leads,
          deletedRecords,
          remoteSearchLeads,
          section: currentFilterSection,
          activeTransactionSection,
          activeLeadStatusTab,
          activeCerereStatusTab,
          activePropertyStageTab,
          sortOption,
          searchQuery,
          activeFilters,
          leadAgentOptions,
        }),
      [
        leads,
        deletedRecords,
        remoteSearchLeads,
        currentFilterSection,
        activeTransactionSection,
        activeLeadStatusTab,
        activeCerereStatusTab,
        activePropertyStageTab,
        sortOption,
        searchQuery,
        activeFilters,
        leadAgentOptions,
      ]
    );

    const filteredFlatLeads = useMemo(
      () => Object.values(groupedLeads).flat(),
      [groupedLeads]
    );

    const isPropertyMapMode =
      currentFilterSection === "Proprietati" && activeViewMode === "map";

    const isDeletedPropertiesTab =
      currentFilterSection === "Proprietati" && activePropertyStageTab === "Sterse";

    const isDeletedTab =
      isDeletedPropertiesTab ||
      (currentFilterSection === "Lead-uri" && activeLeadStatusTab === "Sterse") ||
      (currentFilterSection === "Cereri" && activeCerereStatusTab === "Sterse");

    const latestDeletedProperty = useMemo(
      () => (isDeletedPropertiesTab && deletedRecords.length > 0 ? deletedRecords[0] : null),
      [isDeletedPropertiesTab, deletedRecords]
    );

    const handleRestoreLatestDeleted = useCallback(
      async (lead: Lead) => {
        if (!lead?.id || !onRestoreProperty || isRestoringDeleted) return;
        setIsRestoringDeleted(true);
        try {
          await onRestoreProperty(lead);
          setDeletedRecords((prev) => prev.filter((item) => item.id !== lead.id));
        } finally {
          setIsRestoringDeleted(false);
        }
      },
      [onRestoreProperty, isRestoringDeleted]
    );

    const handleToggleFilter = useCallback(() => {
      setIsOlxFilterOpen((prev) => !prev);
    }, []);

    const handleCloseFilter = useCallback(() => {
      setIsOlxFilterOpen(false);
    }, []);

    const handleResetFilter = useCallback(() => {
      setActiveFilters({ ...DEFAULT_OLX_LEAD_FILTERS });
      setSortOption("newest");
    }, [setActiveFilters]);

    const handleSelectDrawerItem = useCallback(
      (item: Lead) => {
        setIsOlxFilterOpen(false);
        onLeadClick(item);
      },
      [onLeadClick]
    );

    const handleLoadMoreClick = useCallback(() => {
      void onLoadMoreLeads();
    }, [onLoadMoreLeads]);

    const filterTitle =
      currentFilterSection === "Proprietati"
        ? "Filtrare proprietăți"
        : currentFilterSection === "Cereri"
          ? "Filtrare cereri"
          : "Filtrare lead-uri";

    return (
      <>
        <MolPageHeaderBar
          icon={
            <span className="flex items-center justify-center shrink-0">
              {sectionHeaderInfo.icon}
            </span>
          }
          title={sectionHeaderInfo.title}
          totalCount={sectionHeaderInfo.count}
          rightSlot={
            <div className="flex items-center gap-3">
              <AtmPrimaryActionButton
                label={sectionHeaderInfo.actionLabel}
                onClick={onOpenAddModal}
              />
            </div>
          }
        />

        <MolPageSubmenuBar surface="transparent">
          {activeSidebarItem === "Lead-uri" ? (
            <MolSubmenuTabs<LeadPipelineStatus>
              activeId={activeLeadStatusTab}
              onSelect={onSelectLeadStatusTab}
              tabs={leadStatusTabItems}
              mobileDropdown
              mobileLabel="Status:"
              mobileAriaLabel="Filtrează lead-urile după status"
            />
          ) : activeSidebarItem === "Cereri" ? (
            <MolSubmenuTabs<CererePipelineStatus>
              activeId={activeCerereStatusTab}
              onSelect={onSelectCerereStatusTab}
              tabs={cerereStatusTabItems}
              mobileDropdown
              mobileLabel="Status:"
              mobileAriaLabel="Filtrează cererile după status"
            />
          ) : (
            <MolSubmenuTabs<PropertyStageTab>
              activeId={activePropertyStageTab}
              onSelect={onSelectPropertyStageTab}
              tabs={propertyStageTabItems}
              mobileDropdown
              mobileLabel="Status:"
              mobileAriaLabel="Filtrează proprietățile după status"
            />
          )}

          <div
            className={`flex items-center justify-end gap-2 ${
              activeFilterTags.length > 0 ? "flex-1 min-w-0" : "shrink-0"
            }`}
          >
            <ActiveFilterTagsBar
              tags={activeFilterTags}
              onRemoveTag={(tag) => setActiveFilters((prev) => tag.remove(prev))}
              onOpenDrawer={() => setIsOlxFilterOpen(true)}
            />

            <MolFilterTriggerButton
              isOpen={isOlxFilterOpen}
              activeCount={activeFilterCount}
              title={filterTitle}
              onClick={handleToggleFilter}
            />

            {currentFilterSection === "Proprietati" ? (
              <div
                className="inline-flex items-center h-[32px] sm:h-7 p-0.5 rounded-md border border-gray-200 bg-gray-50 shrink-0"
                role="group"
                aria-label="Mod vizualizare proprietăți"
              >
                <button
                  type="button"
                  onClick={() => setActiveViewMode("cards")}
                  title="Vizualizare Carduri"
                  aria-label="Vizualizare Carduri"
                  className={`h-6 w-6 inline-flex items-center justify-center rounded transition-colors cursor-pointer ${
                    activeViewMode === "cards"
                      ? "bg-brand-navy text-white"
                      : "text-gray-600 hover:text-brand-navy"
                  }`}
                >
                  <LayoutGrid size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveViewMode("table")}
                  title="Vizualizare Tabel"
                  aria-label="Vizualizare Tabel"
                  className={`h-6 w-6 inline-flex items-center justify-center rounded transition-colors cursor-pointer ${
                    activeViewMode === "table"
                      ? "bg-brand-navy text-white"
                      : "text-gray-600 hover:text-brand-navy"
                  }`}
                >
                  <Table2 size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveViewMode("map")}
                  title="Vizualizare Hartă"
                  aria-label="Vizualizare Hartă"
                  className={`h-6 w-6 inline-flex items-center justify-center rounded transition-colors cursor-pointer ${
                    activeViewMode === "map"
                      ? "bg-brand-navy text-white"
                      : "text-gray-600 hover:text-brand-navy"
                  }`}
                >
                  <MapIcon
                    size={13}
                    className={activeViewMode === "map" ? "text-brand-gold" : ""}
                  />
                </button>
              </div>
            ) : (
              <AtmViewModeSelect
                value={activeViewMode === "table" ? "table" : "cards"}
                onChange={setActiveViewMode}
              />
            )}
          </div>
        </MolPageSubmenuBar>

        <OlxLeadDrawer
          isOpen={isOlxFilterOpen}
          mode="filter"
          pageContext={currentFilterSection}
          onClose={handleCloseFilter}
          filters={activeFilters}
          onChange={setActiveFilters}
          onReset={handleResetFilter}
          searchableItems={drawerSearchableItems}
          onSelectSearchItem={handleSelectDrawerItem}
          staffMembers={personal}
          extraAgentNames={extraAgentNames}
          sortOption={sortOption}
          onSortChange={setSortOption}
          transactionSection={activeTransactionSection}
        />

        <div className="flex-1 overflow-hidden relative flex flex-col">
          {isDeletedPropertiesTab && (
            <MolDeletedPropertiesBar
              latestDeleted={latestDeletedProperty}
              totalCount={deletedRecords.length}
              isLoading={isLoadingDeletedRecords}
              isRestoring={isRestoringDeleted}
              onRestoreLatest={handleRestoreLatestDeleted}
              onInspectLatest={onLeadClick}
            />
          )}
          <div className="flex-1 overflow-hidden relative">
            {isPropertyMapMode ? (
              filteredFlatLeads.length === 0 ? (
                <div className="h-full flex items-center justify-center px-4">
                  <MolEmptyState
                    icon={emptyStateMeta.icon}
                    title={emptyStateMeta.title}
                    description={emptyStateMeta.description}
                  />
                </div>
              ) : (
                <Suspense
                  fallback={
                    <div className="h-full w-full p-4 sm:p-6">
                      <div className="h-full min-h-[520px] rounded-xl bg-white border border-gray-200 animate-pulse" />
                    </div>
                  }
                >
                  <LazyOrgPropertiesMapView
                    properties={filteredFlatLeads}
                    onLeadClick={onLeadClick}
                    onQuickViewClick={onQuickViewClick}
                    hasMoreLeads={!isDeletedTab && hasMoreLeads}
                    isLoadingMoreLeads={isLoadingMoreLeads}
                    canLoadMore={Boolean(activeLeadsCursor)}
                    onLoadMore={handleLoadMoreClick}
                  />
                </Suspense>
              )
            ) : (
              <LeadList
                groupedLeads={groupedLeads}
                contacts={contacts}
                staffMembers={personal}
                cardContext={
                  activeSidebarItem === "Lead-uri"
                    ? "lead"
                    : activeSidebarItem === "Cereri"
                      ? "cerere"
                      : "property"
                }
                onLeadClick={onLeadClick}
                onContactClick={onContactClick}
                onAgentClick={onAgentClick}
                onQuickViewClick={onQuickViewClick}
                quickViewLabel={
                  activeSidebarItem === "Lead-uri" || activeSidebarItem === "Cereri"
                    ? "Vezi rapid"
                    : "Detalii"
                }
                compactTypography={
                  activeSidebarItem === "Lead-uri" || activeSidebarItem === "Cereri"
                }
                viewMode={activeViewMode === "table" ? "table" : "cards"}
                emptyIcon={emptyStateMeta.icon}
                emptyTitle={emptyStateMeta.title}
                emptyDescription={emptyStateMeta.description}
                footer={
                  !isDeletedTab && (leads.length > 0 || hasMoreLeads) ? (
                    <AtmLoadMoreButton
                      hasMore={hasMoreLeads}
                      isLoading={isLoadingMoreLeads}
                      disabled={!activeLeadsCursor}
                      showWhenDisabled
                      inline
                      onLoadMore={handleLoadMoreClick}
                    />
                  ) : undefined
                }
              />
            )}
          </div>
        </div>
      </>
    );
  }
);

OrgWorkspaceEntityList.displayName = "OrgWorkspaceEntityList";
