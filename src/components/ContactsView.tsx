import React, { useState, useMemo, useRef, useCallback, useEffect } from "react";
import { 
  Users, 
  Plus,
  Phone,
  Mail,
  Download, 
  Trash2, 
  Copy, 
  Check, 
  Building2, 
  Percent,
  RotateCcw,
} from "lucide-react";
import {
  Contact,
  contactsService,
  normalizeContactCategory,
} from "../services/contactsService";
import type { Lead } from "../services/leadsService";
import type { StaffMember } from "../services/staffService";
import { downloadVCard } from "../lib/vcard";
import { VirtualizedTbody } from "./VirtualizedList";
import { AtmPrimaryActionButton } from "../ui/atoms/common/atm_primary-action-button";
import { AtmLoadMoreButton } from "../ui/atoms/common/atm_load-more-button";
import {
  AtmSortableTh,
  compareTableValues,
  toggleTableSort,
  type TableSortState,
} from "../ui/atoms/common/atm_sortable-th";
import { MolPageHeaderBar } from "../ui/molecules/common/mol_page-header-bar";
import { MolPageSubmenuBar } from "../ui/molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs } from "../ui/molecules/common/mol_submenu-tabs";
import { MolFilterTriggerButton } from "../ui/molecules/common/mol_filter-trigger-button";
import { MolEmptyState } from "../ui/molecules/common/mol_empty-state";
import { ActiveFilterTagsBar } from "./ActiveFilterTagsBar";
import { ContactFilterDrawer } from "./ContactFilterDrawer";
import {
  DEFAULT_CONTACT_FILTERS,
  type ContactFilters,
  matchesContactFilters,
  getActiveContactFilterTags,
  countActiveContactFilters,
} from "../utils/contactFilterUtils";
import toast from "react-hot-toast";
import { copyTextToClipboard } from "../utils/clipboardUtils";
import { buildSafeTelHref } from "../utils/urlUtils";
import { resolveContactDisplayCode } from "../utils/entityIdFormat";
import {
  buildLeadTransactionLookup,
  getContactTypeDisplayLabel,
  resolveEffectiveContactType,
} from "../utils/leadPresentationUtils";

interface ContactsViewProps {
  contacts: Contact[];
  leads?: Lead[];
  staffMembers?: StaffMember[];
  totalContactsCount?: number;
  tabCounts?: Record<string, number> | null;
  onAddContactClick: () => void;
  onSelectProperty?: (propertyId: string) => void;
  onContactClick?: (contact: Contact) => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
}

const CONTACT_FILTERS = [
  { id: "Toate", label: "Toate" },
  { id: "Locatori", label: "Locatori", effectiveType: "Landlord" as const },
  { id: "Vanzatori", label: "Vânzători", effectiveType: "Seller" as const },
  { id: "Cumparatori", label: "Cumpărători", effectiveType: "Buyer" as const },
  { id: "Chiriasi", label: "Chiriași", effectiveType: "Renter" as const },
];

/**
 * Virtualized, sortable Contacts table view with category tabs and slide-over filter drawer.
 */
export const ContactsView: React.FC<ContactsViewProps> = React.memo(({
  contacts,
  leads = [],
  staffMembers = [],
  totalContactsCount,
  tabCounts,
  onAddContactClick,
  onSelectProperty,
  onContactClick,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
}) => {
  const leadTransactionByKey = useMemo(() => buildLeadTransactionLookup(leads), [leads]);
  const [filters, setFilters] = useState<ContactFilters>(() => ({
    ...DEFAULT_CONTACT_FILTERS,
  }));
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [selectedType, setSelectedType] = useState<string>("Toate");
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sortState, setSortState] = useState<
    TableSortState<
      | "id"
      | "name"
      | "contactType"
      | "category"
      | "personType"
      | "phone"
      | "email"
      | "propertyId"
      | "commission"
    > | null
  >(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyPhone = useCallback(async (phone: string, id: string) => {
    const copied = await copyTextToClipboard(phone);
    if (copied) {
      setCopiedPhone(id);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedPhone(null);
      }, 2000);
      toast.success("Numărul de telefon a fost copiat!");
    } else {
      toast.error("Nu s-a putut copia numărul.");
    }
  }, []);

  const handleDelete = useCallback(async (contactId: string) => {
    try {
      await contactsService.deleteContact(contactId);
      setConfirmDeleteId(null);
      toast.success("Contactul a fost șters!");
    } catch (e) {
      console.error(e);
      toast.error("Eroare la ștergerea contactului.");
    }
  }, []);

  const activeFilterTags = useMemo(
    () => getActiveContactFilterTags(filters),
    [filters]
  );
  const activeFilterCount = useMemo(
    () => countActiveContactFilters(filters),
    [filters]
  );

  const filteredContacts = useMemo(() => {
    const activeTabEffectiveType =
      selectedType !== "Toate"
        ? CONTACT_FILTERS.find((f) => f.id === selectedType)?.effectiveType || null
        : null;

    if (!sortState) {
      const result: Contact[] = [];
      for (let idx = 0; idx < contacts.length; idx++) {
        const c = contacts[idx];
        if (
          activeTabEffectiveType &&
          resolveEffectiveContactType(c, leadTransactionByKey) !== activeTabEffectiveType
        ) {
          continue;
        }
        if (matchesContactFilters(c, filters, idx, leadTransactionByKey)) {
          result.push(c);
        }
      }
      return result;
    }

    const filtered: Array<{ contact: Contact; originalIdx: number }> = [];
    for (let idx = 0; idx < contacts.length; idx++) {
      const c = contacts[idx];
      if (
        activeTabEffectiveType &&
        resolveEffectiveContactType(c, leadTransactionByKey) !== activeTabEffectiveType
      ) {
        continue;
      }
      if (matchesContactFilters(c, filters, idx, leadTransactionByKey)) {
        filtered.push({ contact: c, originalIdx: idx });
      }
    }

    const { key, direction } = sortState;
    const getDisplayName = (c: Contact) =>
      c.personType === "juridica" && c.companyDetails?.denumireSocietate?.trim()
        ? c.companyDetails.denumireSocietate.trim()
        : `${c.firstName || ""} ${c.lastName || ""}`.trim();
    const getDisplayEmail = (c: Contact) =>
      c.email?.trim() || c.companyDetails?.emailCompanie?.trim() || "";

    filtered.sort((a, b) => {
      switch (key) {
        case "id":
          return compareTableValues(
            resolveContactDisplayCode(a.contact.contactId, a.originalIdx),
            resolveContactDisplayCode(b.contact.contactId, b.originalIdx),
            direction
          );
        case "name":
          return compareTableValues(getDisplayName(a.contact), getDisplayName(b.contact), direction);
        case "contactType":
          return compareTableValues(
            getContactTypeDisplayLabel(a.contact, leadTransactionByKey),
            getContactTypeDisplayLabel(b.contact, leadTransactionByKey),
            direction
          );
        case "category":
          return compareTableValues(
            normalizeContactCategory(a.contact.category),
            normalizeContactCategory(b.contact.category),
            direction
          );
        case "personType":
          return compareTableValues(
            a.contact.personType === "juridica" ? "Juridică" : "Fizică",
            b.contact.personType === "juridica" ? "Juridică" : "Fizică",
            direction
          );
        case "phone":
          return compareTableValues(a.contact.phone, b.contact.phone, direction);
        case "email":
          return compareTableValues(getDisplayEmail(a.contact), getDisplayEmail(b.contact), direction);
        case "propertyId":
          return compareTableValues(a.contact.propertyId, b.contact.propertyId, direction);
        case "commission": {
          const aNum = a.contact.commissionValue
            ? Number(String(a.contact.commissionValue).replace(/[^0-9.-]/g, ""))
            : NaN;
          const bNum = b.contact.commissionValue
            ? Number(String(b.contact.commissionValue).replace(/[^0-9.-]/g, ""))
            : NaN;
          if (!Number.isNaN(aNum) && !Number.isNaN(bNum)) {
            return compareTableValues(aNum, bNum, direction);
          }
          return compareTableValues(a.contact.commissionValue, b.contact.commissionValue, direction);
        }
        default:
          return 0;
      }
    });

    return filtered.map((item) => item.contact);
  }, [contacts, filters, selectedType, sortState, leadTransactionByKey]);

  const handleSort = useCallback(
    (
      key:
        | "id"
        | "name"
        | "contactType"
        | "category"
        | "personType"
        | "phone"
        | "email"
        | "propertyId"
        | "commission"
    ) => {
      setSortState((prev) => toggleTableSort(prev, key));
    },
    []
  );

  const filterTabItems = useMemo(() => {
    if (tabCounts) {
      return CONTACT_FILTERS.map((f) => ({
        id: f.id,
        label: f.label,
        count: tabCounts[f.id] ?? 0,
      }));
    }
    const counts: Record<string, number> = {
      Toate: totalContactsCount ?? contacts.length,
      Locatori: 0,
      Vanzatori: 0,
      Cumparatori: 0,
      Chiriasi: 0,
    };
    for (const c of contacts) {
      const effective = resolveEffectiveContactType(c, leadTransactionByKey);
      if (effective === "Landlord") counts.Locatori++;
      else if (effective === "Seller") counts.Vanzatori++;
      else if (effective === "Buyer") counts.Cumparatori++;
      else if (effective === "Renter") counts.Chiriasi++;
    }
    return CONTACT_FILTERS.map((f) => ({
      id: f.id,
      label: f.label,
      count: counts[f.id] ?? 0,
    }));
  }, [contacts, leadTransactionByKey, tabCounts, totalContactsCount]);

  return (
    <div className="flex-1 flex flex-col h-full bg-gray-50 overflow-hidden">
      {/* Top Header / Action Bar */}
      <MolPageHeaderBar
        icon={<Users size={16} className="text-brand-gold shrink-0" />}
        title="Contacte"
        titleClassName="text-gray-900"
        totalCount={totalContactsCount ?? contacts.length}
        rightSlot={
          <div className="flex items-center gap-3">
            <AtmPrimaryActionButton
              label="Adaugă Contact"
              weight="medium"
              onClick={onAddContactClick}
            />
          </div>
        }
      />

      {/* Sub-header Filter Tabs + Filter Button & Active Tags (matching Lead-uri / Proprietăți) */}
      <MolPageSubmenuBar surface="transparent">
        <MolSubmenuTabs
          tabs={filterTabItems}
          activeId={selectedType}
          onSelect={setSelectedType}
          weight="medium"
          className="flex items-center gap-2"
        />

        <div className="flex items-center justify-end gap-2 flex-1 min-w-0">
          <ActiveFilterTagsBar
            tags={activeFilterTags}
            onRemoveTag={(tag) => setFilters((prev) => tag.remove(prev))}
            onOpenDrawer={() => setIsFilterOpen(true)}
          />

          <MolFilterTriggerButton
            isOpen={isFilterOpen}
            activeCount={activeFilterCount}
            title="Filtrare contacte"
            onClick={() => setIsFilterOpen((prev) => !prev)}
          />
        </div>
      </MolPageSubmenuBar>

      {/* Contact Filter Drawer */}
      <ContactFilterDrawer
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters({ ...DEFAULT_CONTACT_FILTERS })}
        contacts={contacts}
        staffMembers={staffMembers}
        onSelectContact={onContactClick}
      />

      {/* Table Container */}
      <div
        ref={scrollContainerRef}
        className={`flex-1 overflow-y-auto ${filteredContacts.length === 0 ? "flex items-center justify-center" : "p-6"}`}
      >
        {filteredContacts.length === 0 ? (() => {
          const contactEmptyByTab: Record<string, { title: string; description: string }> = {
            Toate: {
              title: "Niciun contact momentan",
              description: "Contactele înregistrate în agenda agenției vor apărea aici.",
            },
            Locatori: {
              title: "Niciun locator momentan",
              description: "Proprietarii care oferă imobile spre închiriere vor apărea în această secțiune.",
            },
            Vanzatori: {
              title: "Niciun vânzător momentan",
              description: "Proprietarii care oferă imobile spre vânzare vor apărea în această secțiune.",
            },
            Cumparatori: {
              title: "Niciun cumpărător momentan",
              description: "Clienții interesați să cumpere proprietăți vor apărea în această secțiune.",
            },
            Chiriasi: {
              title: "Niciun chiriaș momentan",
              description: "Clienții interesați să închirieze proprietăți vor apărea în această secțiune.",
            },
          };
          const meta =
            activeFilterCount > 0
              ? {
                  title: "Niciun contact găsit",
                  description: "Nu există niciun contact care să corespundă filtrelor selectate.",
                }
              : contactEmptyByTab[selectedType] || contactEmptyByTab.Toate;

          return (
            <MolEmptyState
              icon={<Users size={20} />}
              title={meta.title}
              description={meta.description}
              actions={
                <>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setFilters({ ...DEFAULT_CONTACT_FILTERS })}
                      className="h-[44px] sm:h-8 px-3.5 flex items-center gap-1.5 text-[13px] sm:text-xs font-medium bg-white border border-gray-200 text-gray-700 rounded-md hover:bg-gray-50 transition-colors cursor-pointer"
                    >
                      <RotateCcw size={13} />
                      <span>Resetează filtrele</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onAddContactClick}
                    className="h-[44px] sm:h-8 px-4 flex items-center gap-2 text-[13px] sm:text-xs font-medium bg-brand-navy text-white rounded-md hover:bg-brand-navy-hover transition-colors cursor-pointer"
                  >
                    <Plus size={14} className="text-brand-gold" />
                    <span>Adaugă primul contact</span>
                  </button>
                </>
              }
            />
          );
        })() : (
          <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto shadow-xs">
            <table className="w-full table-auto text-left border-collapse text-[13px] sm:text-xs">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                  <AtmSortableTh label="ID" sortKey="id" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Nume și Prenume" sortKey="name" activeSort={sortState} onSort={handleSort} />
                  <AtmSortableTh label="Tip Contact" sortKey="contactType" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Categorie" sortKey="category" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Tip Persoană" sortKey="personType" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Telefon" sortKey="phone" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Email" sortKey="email" activeSort={sortState} onSort={handleSort} />
                  <AtmSortableTh label="Proprietate Asociată" sortKey="propertyId" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Comision" sortKey="commission" activeSort={sortState} onSort={handleSort} compact />
                  <th className="py-3 px-4 text-right whitespace-nowrap w-[1%]">Acțiuni</th>
                </tr>
              </thead>
              <VirtualizedTbody
                items={filteredContacts}
                colSpan={10}
                scrollContainerRef={scrollContainerRef}
                estimateRowHeight={52}
                getItemKey={(contact, idx) => contact.id || `contact-${idx}`}
                className="divide-y divide-gray-100"
                renderRow={(contact, idx, rowRef) => {
                  const displayId = resolveContactDisplayCode(contact.contactId, idx);
                  const isConfirmingDelete = confirmDeleteId === contact.id;
                  const isJuridica = contact.personType === "juridica";
                  const displayName =
                    isJuridica && contact.companyDetails?.denumireSocietate?.trim()
                      ? contact.companyDetails.denumireSocietate.trim()
                      : `${contact.firstName || ""} ${contact.lastName || ""}`.trim();
                  const initials = isJuridica
                    ? (displayName.slice(0, 2) || "PJ")
                    : ((contact.firstName?.[0] || "") + (contact.lastName?.[0] || "")) || "?";
                  const displayEmail =
                    contact.email?.trim() || contact.companyDetails?.emailCompanie?.trim() || "";

                  return (
                    <tr
                      ref={rowRef}
                      onClick={() => onContactClick?.(contact)}
                      className={`hover:bg-gray-50/70 transition-colors group ${onContactClick ? "cursor-pointer" : ""}`}
                    >
                      {/* ID Client */}
                      <td className="py-3 px-4 font-normal text-gray-900 tabular-nums whitespace-nowrap w-[1%]">
                        <span
                          className={
                            onContactClick
                              ? "table-id-badge group-hover:bg-gray-200/80 group-hover:border-gray-300 group-hover:text-brand-navy transition-colors"
                              : "table-id-badge"
                          }
                        >
                          <Users size={11} className="text-gray-400 shrink-0" />
                          <span>{displayId.replace(/^#+/, "")}</span>
                        </span>
                      </td>

                      {/* Name */}
                      <td className="py-3 px-4 font-normal text-gray-900">
                        <div className="flex items-center gap-2 max-w-[240px]" title={displayName}>
                          <div className="w-6 h-6 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center text-[12px] sm:text-[10px] font-semibold uppercase shrink-0">
                            {initials}
                          </div>
                          <span
                            className={`table-cell-clamp ${
                              onContactClick ? "hover:text-brand-gold hover:underline" : ""
                            }`}
                          >
                            {displayName}
                          </span>
                        </div>
                      </td>

                      {/* Tip Contact */}
                      <td className="py-3 px-4 font-normal text-gray-700 whitespace-nowrap w-[1%]">
                        {getContactTypeDisplayLabel(contact, leadTransactionByKey)}
                      </td>

                      {/* Categorie */}
                      <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                        {(() => {
                          const categoryLabel = normalizeContactCategory(contact.category);
                          return (
                            <span
                              className={
                                categoryLabel === "Normal"
                                  ? "font-normal text-gray-600"
                                  : "font-medium text-brand-navy"
                              }
                            >
                              {categoryLabel}
                            </span>
                          );
                        })()}
                      </td>

                      {/* Tip Persoană */}
                      <td className="py-3 px-4 font-normal text-gray-700 whitespace-nowrap w-[1%]">
                        {isJuridica ? "Juridică" : "Fizică"}
                      </td>

                      {/* Phone */}
                      <td className="py-3 px-4 whitespace-nowrap w-[1%]" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-2">
                          <a 
                            href={buildSafeTelHref(contact.phone) || undefined}
                            className="text-gray-700 hover:text-brand-gold hover:underline flex items-center gap-1 tabular-nums font-normal"
                          >
                            <Phone size={12} className="text-gray-400" />
                            {contact.phone}
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyPhone(contact.phone, contact.id || displayId)}
                            className="p-1 text-gray-400 hover:text-brand-navy rounded transition-colors"
                            title="Copiază numărul"
                          >
                            {copiedPhone === (contact.id || displayId) ? (
                              <Check size={12} className="text-brand-gold" />
                            ) : (
                              <Copy size={12} />
                            )}
                          </button>
                        </div>
                      </td>

                      {/* Email */}
                      <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                        {displayEmail ? (
                          <a
                            href={`mailto:${displayEmail}`}
                            title={displayEmail}
                            className="text-gray-700 hover:text-brand-gold hover:underline flex items-center gap-1.5 font-normal max-w-[220px]"
                          >
                            <Mail size={12} className="text-gray-400 shrink-0" />
                            <span className="table-cell-clamp">{displayEmail}</span>
                          </a>
                        ) : (
                          <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                        )}
                      </td>

                      {/* Associated Property */}
                      <td className="py-3 px-4 whitespace-nowrap w-[1%]" onClick={(e) => e.stopPropagation()}>
                        {contact.propertyId ? (
                          <div 
                            onClick={() => onSelectProperty?.(contact.propertyId)}
                            className="inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <span className="table-id-badge-interactive">
                              <Building2 size={11} className="text-gray-400 shrink-0" />
                              <span>{contact.propertyId.replace(/^#+/, "")}</span>
                            </span>
                          </div>
                        ) : (
                          <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                        )}
                      </td>

                      {/* Commission */}
                      <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                        {contact.commissionValue ? (
                          <div className="flex items-center gap-1 text-gray-800 font-normal tabular-nums">
                            <Percent size={11} className="text-gray-400" />
                            <span>{contact.commissionValue}</span>
                          </div>
                        ) : (
                          <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] table-cell-actions" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          {/* vCard download */}
                          <button
                            type="button"
                            onClick={() => downloadVCard(contact, contact.propertyId)}
                            className="p-2 text-gray-400 hover:text-brand-gold hover:bg-gray-100 rounded-md transition-colors"
                            title="Descarcă vCard"
                          >
                            <Download size={13} />
                          </button>

                          {/* Delete Contact */}
                          {contact.id && (
                            isConfirmingDelete ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDelete(contact.id!)}
                                  className="px-2 py-1 bg-red-600 text-white text-[12px] sm:text-[10px] font-semibold rounded hover:bg-red-700 transition-colors"
                                >
                                  Șterge
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 bg-gray-200 text-gray-700 text-[12px] sm:text-[10px] rounded hover:bg-gray-300 transition-colors"
                                >
                                  Anulează
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(contact.id!)}
                                className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                                title="Șterge clientul"
                              >
                                <Trash2 size={13} />
                              </button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                }}
              />
            </table>
            {onLoadMore && (
              <AtmLoadMoreButton
                hasMore={hasMore}
                isLoading={isLoadingMore}
                onLoadMore={onLoadMore}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
});

ContactsView.displayName = "ContactsView";
