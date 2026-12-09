import React, { useState, useMemo, useCallback, useEffect } from "react";
import { Inbox, ClipboardList, Building2 } from "lucide-react";
import type { NavSubItem } from "../../../components/Sidebar";
import { LeadList } from "../../../components/LeadList";
import { OlxLeadDrawer } from "../../../components/OlxLeadDrawer";
import { ActiveFilterTagsBar } from "../../../components/ActiveFilterTagsBar";
import {
  type Lead,
  type LeadPipelineStatus,
  type PropertyStage,
  type TransactionSection,
  getLeadRole,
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
import { AtmPrimaryActionButton } from "../../atoms/common/atm_primary-action-button";
import { AtmViewModeSelect, type ListViewMode } from "../../atoms/common/atm_view-mode-select";
import { AtmLoadMoreButton } from "../../atoms/common/atm_load-more-button";
import { MolPageHeaderBar } from "../../molecules/common/mol_page-header-bar";
import { MolPageSubmenuBar } from "../../molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs } from "../../molecules/common/mol_submenu-tabs";
import { MolFilterTriggerButton } from "../../molecules/common/mol_filter-trigger-button";

export interface OrgWorkspaceEntityListProps {
  activeTransactionSection: TransactionSection;
  activeSidebarItem: NavSubItem;
  activeLeadStatusTab: LeadPipelineStatus;
  onSelectLeadStatusTab: (status: LeadPipelineStatus) => void;
  activeCerereStatusTab: LeadPipelineStatus;
  onSelectCerereStatusTab: (status: LeadPipelineStatus) => void;
  activePropertyStageTab: PropertyStage;
  onSelectPropertyStageTab: (stage: PropertyStage) => void;
  hasActiveDetailView: boolean;
  leads: Lead[];
  remoteSearchLeads: Lead[];
  contacts: Contact[];
  personal: StaffMember[];
  counts: WorkspaceCounts;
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
  }) => {
    const [isOlxFilterOpen, setIsOlxFilterOpen] = useState(false);
    const [sortOption, setSortOption] = useState<SortOption>("newest");
    const [sectionViewModes, setSectionViewModes] = useState<
      Record<PropertyFilterSection, ListViewMode>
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

    const activeViewMode = sectionViewModes[currentFilterSection];
    const setActiveViewMode = useCallback(
      (mode: ListViewMode) => {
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
          return isCerereRecord(l) && getLeadRole(l) !== "Proprietar";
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
          icon: <Inbox size={16} className="text-[#BE9662]" />,
          actionLabel: isRent ? "Adaugă Lead Închiriere" : "Adaugă Lead Vânzare",
        };
      }
      if (activeSidebarItem === "Cereri") {
        return {
          title: `${txLabel} — Cereri`,
          count: isRent ? counts.inchirieriCereri : counts.vanzariCereri,
          icon: <ClipboardList size={16} className="text-[#BE9662]" />,
          actionLabel: isRent ? "Adaugă Cerere Închiriere" : "Adaugă Cerere Vânzare",
        };
      }
      return {
        title: `${txLabel} — Proprietăți`,
        count: isRent ? counts.inchirieriProprietati : counts.vanzariProprietati,
        icon: <Building2 size={16} className="text-[#BE9662]" />,
        actionLabel: isRent ? "Adaugă Proprietate Închiriere" : "Adaugă Proprietate Vânzare",
      };
    }, [activeSidebarItem, activeTransactionSection, counts]);

    const leadStatusTabItems = useMemo(
      () =>
        computeLeadStatusTabItems({
          leads,
          agentSelection: sectionFilters["Lead-uri"].agents,
          leadAgentOptions,
          activeTransactionSection,
          activeLeadStatusTab,
          lastVisitedTimes,
        }),
      [
        leads,
        sectionFilters,
        leadAgentOptions,
        activeTransactionSection,
        activeLeadStatusTab,
        lastVisitedTimes,
      ]
    );

    const cerereStatusTabItems = useMemo(
      () =>
        computeCerereStatusTabItems({
          leads,
          agentSelection: sectionFilters.Cereri.agents,
          leadAgentOptions,
          activeTransactionSection,
          activeCerereStatusTab,
          lastVisitedTimes,
        }),
      [
        leads,
        sectionFilters,
        leadAgentOptions,
        activeTransactionSection,
        activeCerereStatusTab,
        lastVisitedTimes,
      ]
    );

    const propertyStageTabItems = useMemo(
      () =>
        computePropertyStageTabItems({
          leads,
          agentSelection: sectionFilters.Proprietati.agents,
          leadAgentOptions,
          activeTransactionSection,
          activePropertyStageTab,
          lastVisitedTimes,
        }),
      [
        leads,
        sectionFilters,
        leadAgentOptions,
        activeTransactionSection,
        activePropertyStageTab,
        lastVisitedTimes,
      ]
    );

    const groupedLeads = useMemo(
      () =>
        groupAndSortWorkspaceLeads({
          leads,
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
            />
          ) : activeSidebarItem === "Cereri" ? (
            <MolSubmenuTabs<LeadPipelineStatus>
              activeId={activeCerereStatusTab}
              onSelect={onSelectCerereStatusTab}
              tabs={cerereStatusTabItems}
            />
          ) : (
            <MolSubmenuTabs<PropertyStage>
              activeId={activePropertyStageTab}
              onSelect={onSelectPropertyStageTab}
              tabs={propertyStageTabItems}
            />
          )}

          <div className="flex items-center justify-end gap-2 flex-1 min-w-0">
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

            <AtmViewModeSelect value={activeViewMode} onChange={setActiveViewMode} />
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

        <div className="flex-1 overflow-hidden relative">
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
            viewMode={activeViewMode}
            footer={
              leads.length > 0 || hasMoreLeads ? (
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
        </div>
      </>
    );
  }
);

OrgWorkspaceEntityList.displayName = "OrgWorkspaceEntityList";
