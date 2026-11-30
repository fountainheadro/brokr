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
import type { Contact, ContactPersonType, ContactType } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import {
  type ContactFilters,
  type ContactBooleanFilter,
  CONTACT_TYPE_FILTER_OPTIONS,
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
  Owner: "Proprietar",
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
      <span className="text-[12px] font-semibold text-[#051D35]">{label}</span>
      {selected.length > 0 && (
        <span className="text-[11px] font-normal text-[#BE9662] tabular-nums">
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
            className={`h-7 px-2.5 text-[12px] font-normal rounded-md border transition-colors cursor-pointer ${
              isSelected
                ? "bg-[#051D35] text-white border-[#051D35] font-medium"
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
    <span className="block text-[12px] font-semibold text-[#051D35]">{label}</span>
    <div className="flex flex-wrap gap-1.5">
      {options.map((opt) => {
        const isActive = value === opt.value;
        return (
          <button
            key={opt.value || "__all__"}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`h-7 px-2.5 text-[12px] font-normal rounded-md border transition-colors cursor-pointer ${
              isActive
                ? "bg-[#051D35] text-white border-[#051D35] font-medium"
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

export const ContactFilterDrawer: React.FC<ContactFilterDrawerProps> = ({
  isOpen,
  onClose,
  filters,
  onChange,
  onReset,
  contacts,
  staffMembers = [],
  onSelectContact,
}) => {
  const activeCount = countActiveContactFilters(filters);
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);
  const [recentSearches, setRecentSearches] = useState<RecentSearchEntry[]>(() =>
    getRecentSearches("Contacte")
  );
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setRecentSearches(getRecentSearches("Contacte"));
    }
  }, [isOpen]);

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

  const normalizedQuery = normalizeRoText(filters.searchText);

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
    const displayId = contact.contactId || `C${idx + 1}`;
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
        badge: `#${displayId}`,
        queryText: displayName,
      })
    );
    setIsSearchDropdownOpen(false);
    if (onSelectContact) {
      onSelectContact(contact);
      onClose();
    } else {
      onChange({ ...filters, searchText: displayName });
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
    onChange({ ...filters, searchText: entry.queryText || entry.label });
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
    (matchingRecentSearches.length > 0 || filters.searchText.trim().length > 0);

  const toggleMulti = <K extends "contactTypes" | "statuses" | "sources" | "responsibles" | "companyTypes" | "legalRepQualities" | "identityDocs">(
    key: K,
    val: ContactFilters[K][number]
  ) => {
    const current = filters[key] as Array<ContactFilters[K][number]>;
    const next = current.includes(val)
      ? current.filter((v) => v !== val)
      : [...current, val];
    onChange({ ...filters, [key]: next });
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

          {/* Right Drawer (matching OlxLeadDrawer style) */}
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
            className="fixed inset-y-0 right-0 w-[calc(100vw-48px)] md:w-full md:max-w-[420px] bg-white shadow-2xl z-[301] flex flex-col border-l border-gray-200"
          >
            {/* Header */}
            <div className="h-12 px-5 border-b border-gray-100 flex items-center justify-between shrink-0 bg-white">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-md bg-[#051D35]/5 border border-[#051D35]/15 flex items-center justify-center text-[#051D35] shrink-0">
                  <SlidersHorizontal size={14} />
                </span>
                <h3 className="text-[13px] font-semibold text-[#051D35] truncate">
                  Filtrare Contacte
                </h3>
                {activeCount > 0 && (
                  <span className="text-[11px] font-normal px-2 py-0.5 rounded bg-[#051D35]/10 text-[#051D35] tabular-nums shrink-0">
                    {activeCount}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                title="Închide meniul"
              >
                <X size={16} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar">
              {/* 1. Text de căutat (with auto-suggest + recent searches) */}
              <div ref={searchContainerRef} className="space-y-1.5 relative">
                <label className="block text-[12px] font-semibold text-[#051D35]">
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
                    value={filters.searchText}
                    onChange={(e) => {
                      onChange({ ...filters, searchText: e.target.value });
                      setIsSearchDropdownOpen(true);
                    }}
                    onFocus={() => {
                      setRecentSearches(getRecentSearches("Contacte"));
                      setIsSearchDropdownOpen(true);
                    }}
                    onBlur={() => {
                      if (filters.searchText.trim().length >= 2) {
                        commitFreeTextSearch(filters.searchText);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitFreeTextSearch(filters.searchText);
                        setIsSearchDropdownOpen(false);
                      } else if (e.key === "Escape") {
                        setIsSearchDropdownOpen(false);
                      }
                    }}
                    placeholder="Caută contacte (nume, ID #C..., telefon, email, CUI, CNP, adresă)..."
                    className="w-full h-8 pl-8 pr-7 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors"
                  />
                  {filters.searchText && (
                    <button
                      type="button"
                      onClick={() => {
                        onChange({ ...filters, searchText: "" });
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
                        <div className="px-3 py-1.5 bg-gray-50/90 text-[10px] font-semibold uppercase tracking-wider text-gray-500 border-b border-gray-100 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <Clock size={11} className="text-gray-400" />
                            Căutate recent
                          </span>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={handleClearRecent}
                            className="text-[10px] font-medium normal-case tracking-normal text-gray-400 hover:text-gray-700 cursor-pointer"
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
                                  <div className="text-xs font-medium text-gray-800 truncate flex items-center gap-1.5">
                                    <span className="truncate">{entry.label}</span>
                                    {entry.badge && (
                                      <span className="text-[10px] font-normal px-1 py-0 rounded bg-gray-100 text-gray-600 border border-gray-200 tabular-nums shrink-0">
                                        {entry.badge}
                                      </span>
                                    )}
                                  </div>
                                  {entry.subtitle && (
                                    <div className="text-[10px] text-gray-400 truncate mt-0.5">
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

                    {filters.searchText.trim().length > 0 && (
                      <div>
                        <div className="px-3 py-1.5 bg-emerald-50/60 text-[10px] font-semibold uppercase tracking-wider text-gray-600 border-b border-gray-100 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <Users size={11} className="text-emerald-700" />
                            Contacte ({suggestedContacts.length})
                          </span>
                        </div>
                        {suggestedContacts.length === 0 ? (
                          <div className="px-3 py-3 text-center text-[11px] text-gray-400">
                            Niciun contact găsit pentru „{filters.searchText.trim()}”
                          </div>
                        ) : (
                          <div className="divide-y divide-gray-50">
                            {suggestedContacts.map((contact, idx) => {
                              const displayName =
                                `${contact.firstName || ""} ${contact.lastName || ""}`.trim() ||
                                contact.companyDetails?.denumireSocietate ||
                                "Contact";
                              const displayId = contact.contactId || `C${idx + 1}`;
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
                                      <div className="text-xs font-medium text-gray-900 truncate flex items-center gap-1.5">
                                        <span className="truncate">{displayName}</span>
                                        <span className="text-[10px] font-normal px-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 tabular-nums shrink-0">
                                          #{displayId}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-gray-500 truncate mt-0.5">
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
                value={filters.personType}
                onChange={(val) =>
                  onChange({ ...filters, personType: val as "" | ContactPersonType })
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
                selected={filters.contactTypes}
                onToggle={(v) => toggleMulti("contactTypes", v as ContactType)}
              />

              {/* 4. Status contact */}
              <MultiSelectChips
                label="Status contact"
                options={CONTACT_STATUS_FILTER_OPTIONS}
                selected={filters.statuses}
                onToggle={(v) => toggleMulti("statuses", v)}
              />

              {/* 5. Sursă contact */}
              <MultiSelectChips
                label="Sursă contact"
                options={CONTACT_SOURCE_FILTER_OPTIONS}
                selected={filters.sources}
                onToggle={(v) => toggleMulti("sources", v)}
              />

              {/* 6. Adăugat de (multiselect cu tag-uri ca la agenți în Lead-uri) */}
              <StaffTagsPicker
                label="Adăugat de"
                staffMembers={staffMembers}
                extraNames={extraResponsibleNames}
                selectedNames={filters.responsibles}
                onChange={(nextNames) =>
                  onChange({ ...filters, responsibles: nextNames })
                }
              />

              {/* 7. Data adăugării (interval) */}
              <div className="space-y-1.5">
                <span className="block text-[12px] font-semibold text-[#051D35]">
                  Data adăugării
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={filters.dateFrom}
                    onChange={(e) =>
                      onChange({ ...filters, dateFrom: e.target.value })
                    }
                    aria-label="Data adăugării de la"
                    className="w-1/2 h-8 px-2.5 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors"
                  />
                  <input
                    type="date"
                    value={filters.dateTo}
                    onChange={(e) =>
                      onChange({ ...filters, dateTo: e.target.value })
                    }
                    aria-label="Data adăugării până la"
                    className="w-1/2 h-8 px-2.5 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md text-gray-800 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors"
                  />
                </div>
              </div>

              {/* 8. Proprietate asociată & Comision */}
              <div className="grid grid-cols-1 gap-4">
                <SingleSelectChips
                  label="Proprietate asociată"
                  value={filters.hasProperty}
                  onChange={(val) =>
                    onChange({ ...filters, hasProperty: val as ContactBooleanFilter })
                  }
                  options={[
                    { value: "", label: "Toate" },
                    { value: "yes", label: "Cu proprietate" },
                    { value: "no", label: "Fără proprietate" },
                  ]}
                />

                <SingleSelectChips
                  label="Comision"
                  value={filters.hasCommission}
                  onChange={(val) =>
                    onChange({
                      ...filters,
                      hasCommission: val as ContactBooleanFilter,
                    })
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
                <span className="block text-[12px] font-semibold text-[#051D35]">
                  Domiciliu / Sediu social
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={filters.locality}
                    onChange={(e) =>
                      onChange({ ...filters, locality: e.target.value })
                    }
                    placeholder="Localitate"
                    className="h-8 px-2.5 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors"
                  />
                  <input
                    type="text"
                    value={filters.countySector}
                    onChange={(e) =>
                      onChange({ ...filters, countySector: e.target.value })
                    }
                    placeholder="Județ / Sector"
                    className="h-8 px-2.5 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors"
                  />
                  <input
                    type="text"
                    value={filters.country}
                    onChange={(e) =>
                      onChange({ ...filters, country: e.target.value })
                    }
                    placeholder="Țară"
                    className="h-8 px-2.5 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors"
                  />
                  <input
                    type="text"
                    value={filters.citizenship}
                    onChange={(e) =>
                      onChange({ ...filters, citizenship: e.target.value })
                    }
                    placeholder="Cetățenie"
                    className="h-8 px-2.5 text-[12px] font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[#051D35] transition-colors"
                  />
                </div>
              </div>

              {/* 10. Acte identitate (Persoană fizică / Reprezentant) */}
              <MultiSelectChips
                label="Date identitate completate"
                options={CONTACT_IDENTITY_DOC_FILTER_OPTIONS}
                selected={filters.identityDocs}
                onToggle={(v) =>
                  toggleMulti("identityDocs", v as "ci" | "passport" | "cnp")
                }
              />

              {/* 11. Parametri Persoană Juridică */}
              <MultiSelectChips
                label="Tip societate"
                options={CONTACT_COMPANY_TYPE_FILTER_OPTIONS}
                selected={filters.companyTypes}
                onToggle={(v) => toggleMulti("companyTypes", v)}
              />

              <SingleSelectChips
                label="Plătitor TVA"
                value={filters.vatPayer}
                onChange={(val) =>
                  onChange({ ...filters, vatPayer: val as "" | "Da" | "Nu" })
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
                selected={filters.legalRepQualities}
                onToggle={(v) => toggleMulti("legalRepQualities", v)}
              />

              <SingleSelectChips
                label="Documente atașate"
                value={filters.hasDocuments}
                onChange={(val) =>
                  onChange({
                    ...filters,
                    hasDocuments: val as ContactBooleanFilter,
                  })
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
                  onClick={onReset}
                  className="h-8 px-3 flex items-center gap-1.5 text-[12px] font-normal text-gray-600 hover:text-[#051D35] bg-white border border-gray-200 hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                >
                  <RotateCcw size={12} />
                  <span>Resetează</span>
                </button>
              ) : (
                <span className="text-[11px] text-gray-400">
                  Selectează filtrele dorite
                </span>
              )}

              <button
                type="button"
                onClick={onClose}
                className="h-8 px-4 text-[12px] font-semibold bg-[#051D35] hover:bg-[#0a2b4a] text-white rounded-md transition-colors cursor-pointer"
              >
                Închide
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
