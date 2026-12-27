import React from "react";
import { Search, X } from "lucide-react";
import {
  useHeaderGlobalSearch,
  type UseHeaderGlobalSearchParams,
} from "../../../hooks/useHeaderGlobalSearch";
import { OrgHeaderSearchDropdown } from "./org_header-search-dropdown";

export type OrgHeaderGlobalSearchProps = UseHeaderGlobalSearchParams;

/**
 * Render-isolated global search bar organism.
 * Keeps keystroke state, debounce timers, and search results out of Header so typing
 * never triggers re-renders of the user profile controls, notifications, or overlay hosts.
 */
export const OrgHeaderGlobalSearch: React.FC<OrgHeaderGlobalSearchProps> = React.memo((props) => {
  const {
    localQuery,
    isSearchOpen,
    setIsSearchOpen,
    recentSearches,
    matchingRecentSearches,
    isSearchingLeads,
    searchContainerRef,
    matchedProperties,
    matchedLeads,
    matchedCereri,
    matchedContacts,
    matchedPersonal,
    matchedGeneratedContracts,
    matchedContractTemplates,
    matchedDocuments,
    matchedActivities,
    totalResults,
    executeGlobalSearchNow,
    handleQueryChange,
    handleFocusSearch,
    commitGlobalFreeText,
    handleClearRecentSearches,
    handleRemoveRecentSearch,
    handleSelectProperty,
    handleSelectContact,
    handleSelectPersonal,
    handleSelectGeneratedContract,
    handleSelectContractTemplate,
    handleSelectDocument,
    handleSelectActivity,
    handleSelectRecentGlobalEntry,
  } = useHeaderGlobalSearch(props);

  return (
    <div
      className="group flex-1 h-full min-w-0 static md:relative flex items-center bg-white hover:bg-gray-50/60 focus-within:bg-gray-50 transition-colors"
      ref={searchContainerRef}
    >
      <div className="relative flex-1 h-full min-w-0 flex items-center">
        <div className="absolute inset-y-0 left-4 flex items-center justify-center pointer-events-none text-gray-400 group-focus-within:text-gray-700 group-hover:text-gray-500 transition-colors">
          <Search size={16} className="shrink-0 block" />
        </div>
        <input
          type="text"
          data-tag-inline="true"
          value={localQuery}
          onChange={(e) => handleQueryChange(e.target.value)}
          onFocus={handleFocusSearch}
          onKeyDown={(e) => {
            if (e.key === "Enter" && localQuery.trim().length >= 2) {
              e.preventDefault();
              commitGlobalFreeText(localQuery);
              void executeGlobalSearchNow(localQuery);
            } else if (e.key === "Escape") {
              setIsSearchOpen(false);
            }
          }}
          placeholder="Cauta ID, nume, telefon, zonă, preț sau orice altceva.."
          className="w-full h-full pl-11 pr-10 py-0 text-[15px] sm:text-[13px] leading-normal text-gray-900 placeholder:text-[13px] placeholder:leading-normal placeholder:text-gray-400 bg-transparent border-0 rounded-none focus:outline-none focus:ring-0 font-sans cursor-text"
        />
        {localQuery && (
          <div className="absolute inset-y-0 right-3 flex items-center justify-center">
            <button
              type="button"
              onClick={() => handleQueryChange("")}
              className="w-6 h-6 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors focus:outline-none cursor-pointer flex items-center justify-center"
              title="Șterge căutarea"
            >
              <X size={14} className="shrink-0 block" />
            </button>
          </div>
        )}
      </div>

      {isSearchOpen && (localQuery.trim().length > 0 || recentSearches.length > 0) && (
        <OrgHeaderSearchDropdown
          localQuery={localQuery}
          isSearchingLeads={isSearchingLeads}
          totalResults={totalResults}
          matchingRecentSearches={matchingRecentSearches}
          matchedProperties={matchedProperties}
          matchedLeads={matchedLeads}
          matchedCereri={matchedCereri}
          matchedContacts={matchedContacts}
          matchedPersonal={matchedPersonal}
          matchedGeneratedContracts={matchedGeneratedContracts}
          matchedContractTemplates={matchedContractTemplates}
          matchedDocuments={matchedDocuments}
          matchedActivities={matchedActivities}
          onClose={() => setIsSearchOpen(false)}
          onCommitFreeText={commitGlobalFreeText}
          onClearRecents={handleClearRecentSearches}
          onRemoveRecent={handleRemoveRecentSearch}
          onSelectRecent={(entry) => void handleSelectRecentGlobalEntry(entry)}
          onSelectProperty={handleSelectProperty}
          onSelectContact={handleSelectContact}
          onSelectPersonal={handleSelectPersonal}
          onSelectGeneratedContract={handleSelectGeneratedContract}
          onSelectContractTemplate={handleSelectContractTemplate}
          onSelectDocument={handleSelectDocument}
          onSelectActivity={handleSelectActivity}
        />
      )}
    </div>
  );
});

OrgHeaderGlobalSearch.displayName = "OrgHeaderGlobalSearch";
