import React, { useState, useRef, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  RotateCcw,
  SlidersHorizontal,
  Search,
  Clock,
  Users,
  CornerDownLeft,
  User,
  Building2,
} from "lucide-react";
import type {
  Contact,
  ContactCategory,
  ContactPersonType,
  ContactType,
} from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import {
  DEFAULT_CONTACT_FILTERS,
  type ContactFilters,
  type ContactBooleanFilter,
  CONTACT_TYPE_FILTER_OPTIONS,
  CONTACT_CATEGORY_FILTER_OPTIONS,
  CONTACT_STATUS_FILTER_OPTIONS,
  CONTACT_SOURCE_FILTER_OPTIONS,
  CONTACT_COMPANY_TYPE_FILTER_OPTIONS,
  CONTACT_LEGAL_REP_QUALITY_FILTER_OPTIONS,
  CONTACT_IDENTITY_DOC_FILTER_OPTIONS,
  buildContactSearchHaystack,
  countActiveContactFilters,
} from "../utils/contactFilterUtils";
import { normalizeRoText } from "../utils/olxFilterUtils";
import {
  getRecentSearches,
  saveRecentSearch,
  saveRecentFreeTextSearch,
  removeRecentSearch,
  clearRecentSearches,
  type RecentSearchEntry,
} from "../utils/recentSearchUtils";
import { StaffTagsPicker } from "./EntityTagPickers";
import { resolveContactDisplayCode } from "../utils/entityIdFormat";

interface ContactFilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  filters: ContactFilters;
  onChange: (next: ContactFilters) => void;
  onReset: () => void;
  contacts: Contact[];
  staffMembers?: StaffMember[];
  onSelectContact?: (contact: Contact) => void;
}

const CONTACT_TYPE_LABELS: Record<ContactType, string> = {
  Landlord: "Locator",
  Seller: "Vânzător",
  Owner: "Locator",
  Buyer: "Cumpărător",
  Renter: "Chiriaș",
  Agent: "Agent",
};

const MultiSelectChips: React.FC<{
  label: string;
  options: Array<{ value: string; label: string }>;
  selected: string[];
  onToggle: (value: string) => void;
}> = ({ label, options, selected, onToggle }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2">
      <span className="text-[14px] sm:text-[12px] font-semibold text-brand-navy">{label}</span>
      {selected.length > 0 && (
        <span className="text-[13px] sm:text-[11px] font-normal text-brand-gold tabular-nums">
          {selected.length} selectate
        </span>
      )}
    </div>
    <div className="flex flex-wrap gap-1.5">
      {options.map((opt) => {
        const isSelected = selected.includes(opt.value);
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onToggle(opt.value)}
            className={`h-[40px] sm:h-7 px-2.5 text-[14px] sm:text-[12px] font-normal rounded-md border transition-colors cursor-pointer ${
              isSelected
                ? "bg-brand-navy text-white border-brand-navy font-medium"
                : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 hover:border-gray-300"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  </div>
);

const SingleSelectChips: React.FC<{
  label: string;
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (val: string) => void;
}> = ({ label, options, value, onChange }) => (
  <div className="space-y-1.5">
    <span className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">{label}</span>
    <div className="flex flex-wrap gap-1.5">
      {options.map((opt) => {
        const isActive = value === opt.value;
        return (
          <button
            key={opt.value || "__all__"}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`h-[40px] sm:h-7 px-2.5 text-[14px] sm:text-[12px] font-normal rounded-md border transition-colors cursor-pointer ${
              isActive
                ? "bg-brand-navy text-white border-brand-navy font-medium"
                : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 hover:border-gray-300"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  </div>
);

function cloneContactFilters(f: ContactFilters): ContactFilters {
  return {
    ...DEFAULT_CONTACT_FILTERS,
    ...f,
    contactTypes: [...(f.contactTypes || [])],
    categories: [...(f.categories || [])],
    statuses: [...(f.statuses || [])],
    sources: [...(f.sources || [])],
    responsibles: [...(f.responsibles || [])],
    companyTypes: [...(f.companyTypes || [])],
    legalRepQualities: [...(f.legalRepQualities || [])],
    identityDocs: [...(f.identityDocs || [])],
  };
}

export const ContactFilterDrawer: React.FC<ContactFilterDrawerProps> = ({
  isOpen,
  onClose,
  filters,
  onChange,
  onReset: _onReset,
  contacts,
  staffMembers = [],
  onSelectContact,
}) => {
  const [draftFilters, setDraftFilters] = useState<ContactFilters>(() =>
    cloneContactFilters(filters)
  );
  const activeCount = countActiveContactFilters(draftFilters);
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);
  const [recentSearches, setRecentSearches] = useState<RecentSearchEntry[]>(() =>
    getRecentSearches("Contacte")
  );
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setDraftFilters(cloneContactFilters(filters));
      setRecentSearches(getRecentSearches("Contacte"));
    }
  }, [isOpen, filters]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setIsSearchDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const extraResponsibleNames = useMemo(() => {
    const names = new Set<string>();
    contacts.forEach((c) => {
      if (c.responsible?.trim()) names.add(c.responsible.trim());
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b, "ro"));
  }, [contacts]);

  const normalizedQuery = normalizeRoText(draftFilters.searchText);

  const matchingRecentSearches = useMemo(() => {
    if (!normalizedQuery) return recentSearches;
    return recentSearches.filter((entry) => {
      const hay = normalizeRoText(
        `${entry.label} ${entry.subtitle || ""} ${entry.badge || ""}`
      );
      return hay.includes(normalizedQuery);
    });
  }, [recentSearches, normalizedQuery]);

  const suggestedContacts = useMemo(() => {
    if (!normalizedQuery) return [];
    const tokens = normalizedQuery.split(" ").filter(Boolean);
    return contacts
      .filter((contact, idx) => {
        const hay = buildContactSearchHaystack(contact, idx);
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 6);
  }, [contacts, normalizedQuery]);

  const commitFreeTextSearch = (rawText: string) => {
    const trimmed = rawText.trim();
    if (trimmed.length >= 2) {
      setRecentSearches(saveRecentFreeTextSearch("Contacte", trimmed));
    }
  };

  const handleSelectSuggestedContact = (contact: Contact, idx: number) => {
    const displayName =
      `${contact.firstName || ""} ${contact.lastName || ""}`.trim() ||
      contact.companyDetails?.denumireSocietate ||
      "Contact";
    const displayId = resolveContactDisplayCode(contact.contactId, idx);
    const subtitle = [
      CONTACT_TYPE_LABELS[contact.type] || contact.type,
      contact.phone || "",
    ]
      .filter(Boolean)
      .join(" • ");

    setRecentSearches(
      saveRecentSearch("Contacte", {
        id: `contact:${contact.id || displayId}`,
        kind: "contact",
        label: displayName,
        subtitle,
        entityId: contact.id,
        badge: displayId.replace(/^#+/, ""),
        queryText: displayName,
      })
    );
    setIsSearchDropdownOpen(false);
    if (onSelectContact) {
      onSelectContact(contact);
      onClose();
    } else {
      setDraftFilters((prev) => ({ ...prev, searchText: displayName }));
    }
  };

  const handleSelectRecentEntry = (entry: RecentSearchEntry) => {
    setIsSearchDropdownOpen(false);
    if (entry.kind === "contact" && entry.entityId && onSelectContact) {
      const match = contacts.find((c) => c.id === entry.entityId);
      if (match) {
        onSelectContact(match);
        onClose();
        return;
      }
    }
    setDraftFilters((prev) => ({ ...prev, searchText: entry.queryText || entry.label }));
  };

  const handleRemoveRecent = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setRecentSearches(removeRecentSearch("Contacte", id));
  };

  const handleClearRecent = (e: React.MouseEvent) => {
    e.stopPropagation();
    setRecentSearches(clearRecentSearches("Contacte"));
  };

  const showSearchDropdown =
    isSearchDropdownOpen &&
    (matchingRecentSearches.length > 0 || draftFilters.searchText.trim().length > 0);

  const toggleMulti = <
    K extends
      | "contactTypes"
      | "categories"
      | "statuses"
      | "sources"
      | "responsibles"
      | "companyTypes"
      | "legalRepQualities"
      | "identityDocs",
  >(
    key: K,
    val: ContactFilters[K][number]
  ) => {
    setDraftFilters((prev) => {
      const current = prev[key] as Array<ContactFilters[K][number]>;
      const next = current.includes(val)
        ? current.filter((v) => v !== val)
        : [...current, val];
      return { ...prev, [key]: next };
    });
  };

  const handleResetDraft = () => {
    setDraftFilters(cloneContactFilters(DEFAULT_CONTACT_FILTERS));
  };

  const handleApplyFilters = () => {
    onChange(cloneContactFilters(draftFilters));
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[300]">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/30 backdrop-blur-xs"
          />

          {/* Right Drawer (matching ProfileDrawer look & feel on mobile) */}
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
            className="fixed inset-y-0 right-0 w-[calc(100vw-3.5rem)] md:w-[30%] md:min-w-[320px] md:max-w-[30%] bg-white shadow-2xl z-[301] flex flex-col border-l border-gray-200 font-sans"
          >
            {/* Header */}
            <div className="h-[64px] sm:h-14 px-4 sm:px-5 border-b border-gray-200 flex items-center justify-between gap-2 shrink-0 bg-white select-none">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 sm:w-7 sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/15 flex items-center justify-center text-brand-navy shrink-0">
                  <SlidersHorizontal size={14} />
                </span>
                <h3 className="text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                  Filtrare Contacte
                </h3>
                {activeCount > 0 && (
                  <span className="text-[13px] sm:text-[11px] font-normal px-2 py-0.5 rounded bg-brand-navy/10 text-brand-navy tabular-nums shrink-0">
                    {activeCount}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer shrink-0 focus:outline-none"
                title="Închide meniul"
                aria-label="Închide meniul"
              >
                <X size={15} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar">
              {/* 1. Text de căutat (with auto-suggest + recent searches) */}
              <div ref={searchContainerRef} className="space-y-1.5 relative">
                <label className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  Text de căutat
                </label>
                <div className="relative">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={draftFilters.searchText}
                    onChange={(e) => {
                      setDraftFilters((prev) => ({ ...prev, searchText: e.target.value }));
                      setIsSearchDropdownOpen(true);
                    }}
                    onFocus={() => {
                      setRecentSearches(getRecentSearches("Contacte"));
                      setIsSearchDropdownOpen(true);
                    }}
                    onBlur={() => {
                      if (draftFilters.searchText.trim().length >= 2) {
                        commitFreeTextSearch(draftFilters.searchText);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitFreeTextSearch(draftFilters.searchText);
                        setIsSearchDropdownOpen(false);
                      } else if (e.key === "Escape") {
                        setIsSearchDropdownOpen(false);
                      }
                    }}
                    placeholder="Caută contacte (nume, ID #CO..., telefon, email, CUI, CNP, adresă)..."
                    className="w-full h-[44px] sm:h-8 pl-8 pr-7 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                  {draftFilters.searchText && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftFilters((prev) => ({ ...prev, searchText: "" }));
                        searchInputRef.current?.focus();
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                      title="Șterge căutarea"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                {/* Recent Searches & Live Suggestions Dropdown */}
                {showSearchDropdown && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-50 max-h-[300px] overflow-y-auto divide-y divide-gray-100">
                    {matchingRecentSearches.length > 0 && (
                      <div>
                        <div className="px-3 py-1.5 bg-gray-50/90 text-[12px] sm:text-[10px] font-semibold uppercase tracking-wider text-gray-500 border-b border-gray-100 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <Clock size={11} className="text-gray-400" />
                            Căutate recent
                          </span>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={handleClearRecent}
                            className="text-[12px] sm:text-[10px] font-medium normal-case tracking-normal text-gray-400 hover:text-gray-700 cursor-pointer"
                          >
                            Șterge
                          </button>
                        </div>
                        <div className="divide-y divide-gray-50">
                          {matchingRecentSearches.map((entry) => (
                            <div
                              key={entry.id}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => handleSelectRecentEntry(entry)}
                              className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-gray-50 transition-colors cursor-pointer group"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Clock size={12} className="text-gray-400 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-[13px] sm:text-xs font-medium text-gray-800 truncate flex items-center gap-1.5">
                                    <span className="truncate">{entry.label}</span>
                                    {entry.badge && (
                                      <span className="inline-flex items-center gap-1 text-[12px] sm:text-[10px] font-normal px-1 py-0 rounded bg-gray-100 text-gray-600 border border-gray-200 tabular-nums shrink-0">
                                        <Users size={10} className="text-gray-400 shrink-0" />
                                        <span>{entry.badge.replace(/^#+/, "")}</span>
                                      </span>
                                    )}
                                  </div>
                                  {entry.subtitle && (
                                    <div className="text-[12px] sm:text-[10px] text-gray-400 truncate mt-0.5">
                                      {entry.subtitle}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={(e) => handleRemoveRecent(e, entry.id)}
                                className="p-1 text-gray-300 hover:text-gray-600 rounded opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                                title="Elimină din căutări recente"
                              >
                                <X size={11} />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {draftFilters.searchText.trim().length > 0 && (
                      <div>
                        <div className="px-3 py-1.5 bg-emerald-50/60 text-[12px] sm:text-[10px] font-semibold uppercase tracking-wider text-gray-600 border-b border-gray-100 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <Users size={11} className="text-emerald-700" />
                            Contacte ({suggestedContacts.length})
                          </span>
                        </div>
                        {suggestedContacts.length === 0 ? (
                          <div className="px-3 py-3 text-center text-[13px] sm:text-[11px] text-gray-400">
                            Niciun contact găsit pentru „{draftFilters.searchText.trim()}”
                          </div>
                        ) : (
                          <div className="divide-y divide-gray-50">
                            {suggestedContacts.map((contact, idx) => {
                              const displayName =
                                `${contact.firstName || ""} ${contact.lastName || ""}`.trim() ||
                                contact.companyDetails?.denumireSocietate ||
                                "Contact";
                              const displayId = resolveContactDisplayCode(contact.contactId, idx);
                              const isCompany = contact.personType === "juridica";
                              return (
                                <button
                                  key={contact.id || displayId}
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() =>
                                    handleSelectSuggestedContact(contact, idx)
                                  }
                                  className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-gray-50 transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="w-6 h-6 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
                                      {isCompany ? (
                                        <Building2 size={12} />
                                      ) : (
                                        <User size={12} />
                                      )}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="text-[13px] sm:text-xs font-medium text-gray-900 truncate flex items-center gap-1.5">
                                        <span className="truncate">{displayName}</span>
                                        <span className="inline-flex items-center gap-1 text-[12px] sm:text-[10px] font-normal px-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 tabular-nums shrink-0">
                                          <Users size={10} className="text-emerald-600 shrink-0" />
                                          <span>{displayId.replace(/^#+/, "")}</span>
                                        </span>
                                      </div>
                                      <div className="text-[12px] sm:text-[10px] text-gray-500 truncate mt-0.5">
                                        {[
                                          CONTACT_TYPE_LABELS[contact.type] ||
                                            contact.type,
                                          contact.phone,
                                          contact.email,
                                        ]
                                          .filter(Boolean)
                                          .join(" • ")}
                                      </div>
                                    </div>
                                  </div>
                                  <CornerDownLeft
                                    size={11}
                                    className="text-gray-300 shrink-0"
                                  />
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 2. Tip persoană */}
              <SingleSelectChips
                label="Tip persoană"
                value={draftFilters.personType}
                onChange={(val) =>
                  setDraftFilters((prev) => ({ ...prev, personType: val as "" | ContactPersonType }))
                }
                options={[
                  { value: "", label: "Toate" },
                  { value: "fizica", label: "Persoană fizică" },
                  { value: "juridica", label: "Persoană juridică" },
                ]}
              />

              {/* 3. Tip contact */}
              <MultiSelectChips
                label="Tip contact"
                options={CONTACT_TYPE_FILTER_OPTIONS}
                selected={draftFilters.contactTypes}
                onToggle={(v) => toggleMulti("contactTypes", v as ContactType)}
              />

              {/* 3b. Categorie */}
              <MultiSelectChips
                label="Categorie"
                options={CONTACT_CATEGORY_FILTER_OPTIONS}
                selected={draftFilters.categories}
                onToggle={(v) => toggleMulti("categories", v as ContactCategory)}
              />

              {/* 4. Status contact */}
              <MultiSelectChips
                label="Status contact"
                options={CONTACT_STATUS_FILTER_OPTIONS}
                selected={draftFilters.statuses}
                onToggle={(v) => toggleMulti("statuses", v)}
              />

              {/* 5. Sursă contact */}
              <MultiSelectChips
                label="Sursă contact"
                options={CONTACT_SOURCE_FILTER_OPTIONS}
                selected={draftFilters.sources}
                onToggle={(v) => toggleMulti("sources", v)}
              />

              {/* 6. Adăugat de (multiselect cu tag-uri ca la agenți în Lead-uri) */}
              <StaffTagsPicker
                label="Adăugat de"
                staffMembers={staffMembers}
                extraNames={extraResponsibleNames}
                selectedNames={draftFilters.responsibles}
                onChange={(nextNames) =>
                  setDraftFilters((prev) => ({ ...prev, responsibles: nextNames }))
                }
              />

              {/* 7. Data adăugării (interval) */}
              <div className="space-y-1.5">
                <span className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  Data adăugării
                </span>
                <div className="grid grid-cols-1 gap-2">
                  <input
                    type="date"
                    value={draftFilters.dateFrom}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, dateFrom: e.target.value }))
                    }
                    aria-label="Data adăugării de la"
                    className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                  <input
                    type="date"
                    value={draftFilters.dateTo}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, dateTo: e.target.value }))
                    }
                    aria-label="Data adăugării până la"
                    className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                </div>
              </div>

              {/* 8. Proprietate asociată & Comision */}
              <div className="grid grid-cols-1 gap-4">
                <SingleSelectChips
                  label="Proprietate asociată"
                  value={draftFilters.hasProperty}
                  onChange={(val) =>
                    setDraftFilters((prev) => ({ ...prev, hasProperty: val as ContactBooleanFilter }))
                  }
                  options={[
                    { value: "", label: "Toate" },
                    { value: "yes", label: "Cu proprietate" },
                    { value: "no", label: "Fără proprietate" },
                  ]}
                />

                <SingleSelectChips
                  label="Comision"
                  value={draftFilters.hasCommission}
                  onChange={(val) =>
                    setDraftFilters((prev) => ({
                      ...prev,
                      hasCommission: val as ContactBooleanFilter,
                    }))
                  }
                  options={[
                    { value: "", label: "Toate" },
                    { value: "yes", label: "Cu comision" },
                    { value: "no", label: "Fără comision" },
                  ]}
                />
              </div>

              {/* 9. Localizare (Domiciliu / Sediu social / Țară / Cetățenie) */}
              <div className="space-y-1.5">
                <span className="block text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                  Domiciliu / Sediu social
                </span>
                <div className="grid grid-cols-1 gap-2">
                  <input
                    type="text"
                    value={draftFilters.locality}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, locality: e.target.value }))
                    }
                    placeholder="Localitate"
                    className="h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                  <input
                    type="text"
                    value={draftFilters.countySector}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, countySector: e.target.value }))
                    }
                    placeholder="Județ / Sector"
                    className="h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                  <input
                    type="text"
                    value={draftFilters.country}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, country: e.target.value }))
                    }
                    placeholder="Țară"
                    className="h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                  <input
                    type="text"
                    value={draftFilters.citizenship}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, citizenship: e.target.value }))
                    }
                    placeholder="Cetățenie"
                    className="h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy transition-colors"
                  />
                </div>
              </div>

              {/* 10. Acte identitate (Persoană fizică / Reprezentant) */}
              <MultiSelectChips
                label="Date identitate completate"
                options={CONTACT_IDENTITY_DOC_FILTER_OPTIONS}
                selected={draftFilters.identityDocs}
                onToggle={(v) =>
                  toggleMulti("identityDocs", v as "ci" | "passport" | "cnp")
                }
              />

              {/* 11. Parametri Persoană Juridică */}
              <MultiSelectChips
                label="Tip societate"
                options={CONTACT_COMPANY_TYPE_FILTER_OPTIONS}
                selected={draftFilters.companyTypes}
                onToggle={(v) => toggleMulti("companyTypes", v)}
              />

              <SingleSelectChips
                label="Plătitor TVA"
                value={draftFilters.vatPayer}
                onChange={(val) =>
                  setDraftFilters((prev) => ({ ...prev, vatPayer: val as "" | "Da" | "Nu" }))
                }
                options={[
                  { value: "", label: "Toate" },
                  { value: "Da", label: "Da" },
                  { value: "Nu", label: "Nu" },
                ]}
              />

              <MultiSelectChips
                label="Calitate reprezentant legal"
                options={CONTACT_LEGAL_REP_QUALITY_FILTER_OPTIONS}
                selected={draftFilters.legalRepQualities}
                onToggle={(v) => toggleMulti("legalRepQualities", v)}
              />

              <SingleSelectChips
                label="Documente atașate"
                value={draftFilters.hasDocuments}
                onChange={(val) =>
                  setDraftFilters((prev) => ({
                    ...prev,
                    hasDocuments: val as ContactBooleanFilter,
                  }))
                }
                options={[
                  { value: "", label: "Toate" },
                  { value: "yes", label: "Cu documente" },
                  { value: "no", label: "Fără documente" },
                ]}
              />
            </div>

            {/* Footer pinned at base */}
            <div className="p-4 border-t border-gray-200 bg-gray-50/80 shrink-0 flex items-center justify-between gap-2">
              {activeCount > 0 ? (
                <button
                  type="button"
                  onClick={handleResetDraft}
                  className="h-[44px] sm:h-8 px-3 flex items-center gap-1.5 text-[14px] sm:text-[12px] font-normal text-gray-600 hover:text-brand-navy bg-white border border-gray-200 hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                >
                  <RotateCcw size={12} />
                  <span>Resetează</span>
                </button>
              ) : (
                <span className="text-[13px] sm:text-[11px] text-gray-400">
                  Selectează filtrele dorite
                </span>
              )}

              <button
                type="button"
                onClick={handleApplyFilters}
                className="h-[44px] sm:h-8 px-4 text-[14px] sm:text-[12px] font-semibold bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md transition-colors cursor-pointer shadow-xs"
              >
                Aplică filtrare
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
