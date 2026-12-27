import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Briefcase,
  Building2,
  ClipboardList,
  ExternalLink,
  Eye,
  Inbox,
  Link2,
  MapPin,
  Phone,
  Share2,
  User,
  Users,
  Check,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { Lead, getRecordTransactionSection, leadsService } from "../services/leadsService";
import { needsCanonicalHydration } from "../core/crm/svc_lead-projection";
import { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import { LeadCard, WhatsAppBusinessIcon, type LeadCardContext } from "./LeadCard";
import { VirtualizedStack, VirtualizedTbody } from "./VirtualizedList";
import {
  AtmSortableTh,
  compareTableValues,
  toggleTableSort,
  type TableSortState,
} from "../ui/atoms/common/atm_sortable-th";
import type { ListViewMode } from "../ui/atoms/common/atm_view-mode-select";
import { MolEmptyState } from "../ui/molecules/common/mol_empty-state";
import { getInternalEntityUrl, getPublicShareUrl } from "../utils/shareUtils";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { useEntityNavigation } from "../core/crm/ctx_entity-navigation";
import { getActiveCrmTenantId } from "../core/crm/svc_crm-client";
import { getThumbnailImageUrl } from "../utils/imageUtils";
import { copyTextToClipboard } from "../utils/clipboardUtils";
import {
  EMPTY_CONTACTS,
  EMPTY_STAFF,
  extractLeadPresentation,
  formatCardPriceWithEuro,
  parseNumericPrice,
  type InterestedPropertySummary,
} from "../utils/leadPresentationUtils";
import { resolvePropertyRecordForNavigation } from "../hooks/useSelectableProperties";
import {
  RESPONSIVE_CARD_GRID_COLS,
  getResponsiveCardColumnCount,
} from "../utils/responsiveCardGrid";

interface LeadListProps {
  groupedLeads: { [key: string]: Lead[] };
  contacts: Contact[];
  staffMembers?: StaffMember[];
  cardContext?: LeadCardContext;
  onLeadClick: (lead: Lead) => void;
  onContactClick: (contact: Contact) => void;
  onAgentClick?: (agent: StaffMember) => void;
  onQuickViewClick: (lead: Lead) => void;
  quickViewLabel?: string;
  compactTypography?: boolean;
  viewMode?: ListViewMode;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  emptyIcon?: React.ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  getMarketReviewStatus?: (lead: Lead) => "approved" | "rejected" | null;
  onApproveMarketLead?: (lead: Lead) => void;
  onRejectMarketLead?: (lead: Lead) => void;
}

type LeadVirtualRow =
  | { type: "header"; key: string; groupTitle: string; count: number }
  | { type: "cards"; key: string; leads: Lead[] };

type LeadTableSortKey =
  | "id"
  | "title"
  | "role"
  | "price"
  | "specs"
  | "zone"
  | "contact"
  | "agent"
  | "interested";

function getGridColumnCount(): number {
  return getResponsiveCardColumnCount();
}

/**
 * Virtualized grouped grid (default) or Contact-styled sortable table of Leads/Properties
 * with O(1) contact lookup by property ID.
 */
export const LeadList: React.FC<LeadListProps> = React.memo(({
  groupedLeads,
  contacts,
  staffMembers = EMPTY_STAFF,
  cardContext = "property",
  onLeadClick,
  onContactClick,
  onAgentClick,
  onQuickViewClick,
  quickViewLabel = "Detalii",
  compactTypography = false,
  viewMode = "cards",
  header,
  footer,
  emptyIcon,
  emptyTitle,
  emptyDescription,
  getMarketReviewStatus,
  onApproveMarketLead,
  onRejectMarketLead,
}) => {
  const { tenant, platformRootDomain } = useTenantContext();
  const entityNav = useEntityNavigation();
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [columns, setColumns] = useState<number>(getGridColumnCount);
  const [sortState, setSortState] = useState<TableSortState<LeadTableSortKey> | null>(null);

  const handleInterestedPropertyClick = useCallback(
    async (item: InterestedPropertySummary) => {
      const found = await resolvePropertyRecordForNavigation(item, []);
      if (found) {
        onLeadClick(found);
      } else {
        toast.error("Proprietatea nu a fost găsită în portofoliu.");
      }
    },
    [onLeadClick]
  );

  useEffect(() => {
    const handleResize = () => {
      const next = getGridColumnCount();
      setColumns((prev) => (prev === next ? prev : next));
    };
    window.addEventListener("resize", handleResize, { passive: true });
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const contactLookups = useMemo(() => {
    const byPropertyId = new Map<string, Contact[]>();
    const byIdOrCode = new Map<string, Contact>();
    for (const c of contacts) {
      if (c.id) byIdOrCode.set(c.id, c);
      if (c.contactId) byIdOrCode.set(c.contactId.replace(/^#/, "").toUpperCase(), c);
      if (!c.propertyId) continue;
      const list = byPropertyId.get(c.propertyId);
      if (list) list.push(c);
      else byPropertyId.set(c.propertyId, [c]);
    }
    return { byPropertyId, byIdOrCode };
  }, [contacts]);

  const resolveMatchedContacts = useCallback(
    (lead: Lead): Contact[] => {
      const fromProperty =
        (lead.id ? contactLookups.byPropertyId.get(lead.id) : undefined) ||
        (lead.propertyId ? contactLookups.byPropertyId.get(lead.propertyId) : undefined) ||
        EMPTY_CONTACTS;

      const rawLead = lead as unknown as Record<string, unknown>;
      const refIds: string[] = [];
      if (typeof rawLead.contactId === "string" && rawLead.contactId.trim()) {
        refIds.push(rawLead.contactId.trim());
      }
      if (Array.isArray(rawLead.contactIds)) {
        for (const id of rawLead.contactIds) {
          if (typeof id === "string" && id.trim()) refIds.push(id.trim());
        }
      }
      if (Array.isArray(lead.criteriiFormular?.selectedContacts)) {
        for (const sc of lead.criteriiFormular!.selectedContacts) {
          if (sc?.id) refIds.push(sc.id);
          if (sc?.code) refIds.push(sc.code);
        }
      }

      if (refIds.length === 0) return fromProperty;

      const merged = [...fromProperty];
      const seen = new Set(merged.map((c) => c.id || c.contactId));
      for (const ref of refIds) {
        const found =
          contactLookups.byIdOrCode.get(ref) ||
          contactLookups.byIdOrCode.get(ref.replace(/^#/, "").toUpperCase());
        if (found) {
          const key = found.id || found.contactId;
          if (!seen.has(key)) {
            seen.add(key);
            merged.push(found);
          }
        }
      }
      return merged.length > 0 ? merged : EMPTY_CONTACTS;
    },
    [contactLookups]
  );

  const groups = useMemo(() => Object.keys(groupedLeads), [groupedLeads]);

  const flatLeads = useMemo(() => {
    if (viewMode !== "table") return [];
    const items: Lead[] = [];
    for (const groupTitle of groups) {
      const list = groupedLeads[groupTitle] || [];
      for (const item of list) {
        items.push(item);
      }
    }
    return items;
  }, [viewMode, groups, groupedLeads]);

  const sortedTableRows = useMemo(() => {
    if (viewMode !== "table") return [];
    const enriched = flatLeads.map((lead) => {
      const matchedContacts = resolveMatchedContacts(lead);
      return {
        lead,
        meta: extractLeadPresentation(lead, matchedContacts, staffMembers),
      };
    });

    if (!sortState) return enriched;

    const { key, direction } = sortState;
    return [...enriched].sort((a, b) => {
      switch (key) {
        case "id":
          return compareTableValues(a.meta.internalId, b.meta.internalId, direction);
        case "title": {
          const isLeadOrCerere = cardContext === "lead" || cardContext === "cerere";
          const aTitle = isLeadOrCerere ? a.meta.typeAndRoomsTitle || a.lead.title : a.lead.title;
          const bTitle = isLeadOrCerere ? b.meta.typeAndRoomsTitle || b.lead.title : b.lead.title;
          return compareTableValues(aTitle, bTitle, direction);
        }
        case "role":
          return compareTableValues(a.meta.roleLabel, b.meta.roleLabel, direction);
        case "price": {
          const aPrice = parseNumericPrice(a.lead.price);
          const bPrice = parseNumericPrice(b.lead.price);
          return compareTableValues(aPrice || null, bPrice || null, direction);
        }
        case "specs":
          return compareTableValues(a.meta.specsLine, b.meta.specsLine, direction);
        case "zone":
          return compareTableValues(
            a.meta.zonesLine || a.meta.displayZone,
            b.meta.zonesLine || b.meta.displayZone,
            direction
          );
        case "contact":
          return compareTableValues(a.meta.contactSortLabel, b.meta.contactSortLabel, direction);
        case "agent":
          return compareTableValues(a.meta.agentDisplayName, b.meta.agentDisplayName, direction);
        case "interested": {
          const aInt = a.meta.interestedProperties.map((p) => p.code || p.title).join(", ");
          const bInt = b.meta.interestedProperties.map((p) => p.code || p.title).join(", ");
          return compareTableValues(aInt, bInt, direction);
        }
        default:
          return 0;
      }
    });
  }, [viewMode, flatLeads, resolveMatchedContacts, staffMembers, sortState, cardContext]);

  const handleSort = useCallback((key: LeadTableSortKey) => {
    setSortState((prev) => toggleTableSort(prev, key));
  }, []);

  const handleShareLead = useCallback(
    async (e: React.MouseEvent, lead: Lead) => {
      e.stopPropagation();
      if (!lead.propertyId && !lead.id) return;
      const targetTenantId =
        (lead as { tenantId?: string })?.tenantId || tenant?.id || getActiveCrmTenantId();
      if (needsCanonicalHydration(lead) && lead.id) {
        void leadsService.getLead(lead.id).then((canonical) => {
          if (canonical) {
            void publishPublicShareSnapshot(canonical, { tenantId: targetTenantId, force: true });
          }
        });
      } else {
        void publishPublicShareSnapshot(lead, { tenantId: targetTenantId, force: true });
      }
      const shareUrl = getPublicShareUrl(lead, {
        agencySubdomain: tenant?.subdomain,
        rootDomain: platformRootDomain,
      });
      const copied = await copyTextToClipboard(shareUrl);
      toast.success(copied ? "Linkul public a fost copiat!" : `Link: ${shareUrl}`);
    },
    [tenant?.id, tenant?.subdomain, platformRootDomain]
  );

  const handleCopyInternalLink = useCallback(
    async (e: React.MouseEvent, lead: Lead) => {
      e.stopPropagation();
      if (!lead.id && !lead.propertyId) return;
      const internalUrl = getInternalEntityUrl(lead, cardContext, {
        agencySubdomain: tenant?.subdomain,
        rootDomain: platformRootDomain,
      });
      const copied = await copyTextToClipboard(internalUrl);
      toast.success(
        copied
          ? "Linkul intern a fost copiat! (doar echipa agenției)"
          : `Link intern: ${internalUrl}`
      );
    },
    [cardContext, tenant?.subdomain, platformRootDomain]
  );

  const virtualRows = useMemo<LeadVirtualRow[]>(() => {
    if (viewMode === "table") return [];
    const rows: LeadVirtualRow[] = [];
    for (const groupTitle of groups) {
      const list = groupedLeads[groupTitle] || [];
      if (list.length === 0) continue;
      rows.push({
        type: "header",
        key: `hdr::${groupTitle}`,
        groupTitle,
        count: list.length,
      });
      for (let i = 0; i < list.length; i += columns) {
        const chunk = list.slice(i, i + columns);
        const chunkIds = chunk.map((l, idx) => l.id || `${i + idx}-${l.title}`).join("|");
        rows.push({
          type: "cards",
          key: `row::${groupTitle}::${i}::${chunkIds}`,
          leads: chunk,
        });
      }
    }
    return rows;
  }, [viewMode, groups, groupedLeads, columns]);

  if (groups.length === 0) {
    const fallbackIcon =
      emptyIcon ??
      (cardContext === "lead" ? (
        <Inbox size={20} />
      ) : cardContext === "cerere" ? (
        <ClipboardList size={20} />
      ) : (
        <Building2 size={20} />
      ));
    const fallbackTitle =
      emptyTitle ??
      (cardContext === "lead"
        ? "Niciun lead momentan"
        : cardContext === "cerere"
          ? "Nicio cerere momentan"
          : "Nicio proprietate momentan");
    const fallbackDescription =
      emptyDescription ??
      (cardContext === "lead"
        ? "Lead-urile înregistrate în această secțiune vor apărea aici."
        : cardContext === "cerere"
          ? "Cererile înregistrate în această secțiune vor apărea aici."
          : "Proprietățile din această secțiune vor apărea aici.");

    return (
      <div className="flex flex-col h-full overflow-y-auto custom-scrollbar">
        {header && <div className="p-4 pb-0 shrink-0">{header}</div>}
        <div className="flex-1 flex flex-col items-center justify-center">
          <MolEmptyState
            icon={fallbackIcon}
            title={fallbackTitle}
            description={fallbackDescription}
          />
          {footer && <div className="mt-2 pb-6 w-full flex justify-center">{footer}</div>}
        </div>
      </div>
    );
  }

  if (viewMode === "table") {
    const isLeadOrCerereTable = cardContext === "lead" || cardContext === "cerere";
    return (
      <div ref={scrollContainerRef} className="p-6 overflow-y-auto h-full custom-scrollbar">
        {header && <div className="mb-3">{header}</div>}
        <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto shadow-xs">
          <table className="w-full table-auto text-left border-collapse text-[13px] sm:text-xs">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                <AtmSortableTh label="ID" sortKey="id" activeSort={sortState} onSort={handleSort} compact />
                <AtmSortableTh label="Titlu" sortKey="title" activeSort={sortState} onSort={handleSort} />
                <AtmSortableTh label="Tip" sortKey="role" activeSort={sortState} onSort={handleSort} compact />
                <AtmSortableTh
                  label={isLeadOrCerereTable ? "Preț maxim" : "Preț"}
                  sortKey="price"
                  activeSort={sortState}
                  onSort={handleSort}
                  compact
                />
                {isLeadOrCerereTable ? (
                  <>
                    <AtmSortableTh label="Contact" sortKey="contact" activeSort={sortState} onSort={handleSort} />
                    <AtmSortableTh label="Agent" sortKey="agent" activeSort={sortState} onSort={handleSort} />
                    <AtmSortableTh label="Zone" sortKey="zone" activeSort={sortState} onSort={handleSort} />
                    <AtmSortableTh label="Interesat de" sortKey="interested" activeSort={sortState} onSort={handleSort} />
                  </>
                ) : (
                  <>
                    <AtmSortableTh label="Specificații" sortKey="specs" activeSort={sortState} onSort={handleSort} />
                    <AtmSortableTh label="Contact" sortKey="contact" activeSort={sortState} onSort={handleSort} />
                    <AtmSortableTh label="Agent" sortKey="agent" activeSort={sortState} onSort={handleSort} />
                    <AtmSortableTh label="Zonă" sortKey="zone" activeSort={sortState} onSort={handleSort} />
                  </>
                )}
                <th className="py-3 px-4 text-right whitespace-nowrap w-[1%]">Acțiuni</th>
              </tr>
            </thead>
            <VirtualizedTbody
              items={sortedTableRows}
              colSpan={9}
              scrollContainerRef={scrollContainerRef}
              estimateRowHeight={52}
              getItemKey={(row, idx) => row.lead.id || `lead-row-${idx}`}
              className="divide-y divide-gray-100"
              renderRow={({ lead, meta }, _idx, rowRef) => {
                const contactItems: Array<{
                  key: string;
                  label: string;
                  contactId?: string;
                  isOwner: boolean;
                  contactObj?: Contact;
                }> = [];

                if (meta.ownerDisplayName) {
                  contactItems.push({
                    key: "owner",
                    label: meta.ownerDisplayName,
                    contactId: meta.primaryOwnerContact?.contactId,
                    isOwner: true,
                    contactObj: meta.primaryOwnerContact,
                  });
                }

                for (let cIdx = 0; cIdx < meta.interestedContacts.length; cIdx++) {
                  const contact = meta.interestedContacts[cIdx];
                  const contactName =
                    `${contact.firstName || ""} ${contact.lastName || ""}`.trim() ||
                    contact.phone ||
                    "Contact interesat";
                  contactItems.push({
                    key: contact.id || `interested-${cIdx}`,
                    label: contactName,
                    contactId: contact.contactId,
                    isOwner: false,
                    contactObj: contact,
                  });
                }

                if (contactItems.length === 0 && meta.primaryContactDisplayName) {
                  contactItems.push({
                    key: "primary-contact",
                    label: meta.primaryContactDisplayName,
                    contactId: meta.primaryContactCode || undefined,
                    isOwner: true,
                    contactObj: meta.primaryContact,
                  });
                }

                const contactCell = (
                  <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                    {contactItems.length > 0 ? (
                      <div className="flex flex-col gap-0.5 max-w-[200px]">
                        {contactItems.slice(0, 2).map((item, idx) => (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => {
                              if (item.contactObj) {
                                onContactClick(item.contactObj);
                              } else if (entityNav.isAvailable) {
                                entityNav.openContact({
                                  code: item.contactId,
                                  name: item.label,
                                  phone: meta.extractedPhone,
                                  recordId: lead.id,
                                  recordCode: meta.internalId,
                                  roleHint: item.isOwner ? "owner" : "client",
                                  transactionHint: getRecordTransactionSection(lead),
                                });
                              }
                            }}
                            title={item.label}
                            className="inline-flex items-center gap-1.5 text-gray-700 hover:text-brand-gold hover:underline font-normal text-left cursor-pointer min-w-0 max-w-full w-fit"
                          >
                            {item.isOwner ? (
                              <User size={12} className="text-gray-400 shrink-0" />
                            ) : (
                              <Users size={12} className="text-gray-400 shrink-0" />
                            )}
                            <span className="truncate">{item.label}</span>
                            {idx === 1 && contactItems.length > 2 && (
                              <span className="text-gray-400 text-[12px] sm:text-[10px] shrink-0">
                                +{contactItems.length - 2}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                    )}
                  </td>
                );

                const agentCell = (
                  <td
                    className="py-3 px-4 font-normal text-gray-700"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {meta.agentDisplayName ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (meta.agentMember && onAgentClick) {
                            onAgentClick(meta.agentMember);
                          } else if (entityNav.isAvailable) {
                            entityNav.openStaff({
                              member: meta.agentMember,
                              id: String(lead.criteriiFormular?.agentId || lead.agentUid || ""),
                              userId: lead.agentUid,
                              code: meta.agentDisplayCode,
                              name: meta.agentDisplayName,
                              email: lead.criteriiFormular?.agentEmail,
                              recordId: lead.id,
                            });
                          }
                        }}
                        className="inline-flex items-center gap-1.5 max-w-[180px] text-gray-700 hover:text-brand-gold hover:underline font-normal text-left cursor-pointer min-w-0"
                        title={meta.agentDisplayName}
                      >
                        <Briefcase size={12} className="text-gray-400 shrink-0" />
                        <span className="truncate">{meta.agentDisplayName}</span>
                      </button>
                    ) : (
                      <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                    )}
                  </td>
                );

                const zoneDisplay = isLeadOrCerereTable ? meta.zonesLine : meta.displayZone;
                const zoneCell = (
                  <td className="py-3 px-4 font-normal text-gray-700">
                    {zoneDisplay ? (
                      <div
                        className="flex items-center gap-1.5 max-w-[200px] text-gray-700 font-normal"
                        title={zoneDisplay}
                      >
                        <MapPin size={12} className="text-gray-400 shrink-0" />
                        <span className="table-cell-clamp">{zoneDisplay}</span>
                      </div>
                    ) : (
                      <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                    )}
                  </td>
                );

                const priceDisplay = isLeadOrCerereTable
                  ? meta.budgetPriceDisplay === "Preț la cerere"
                    ? "La cerere"
                    : meta.budgetPriceDisplay
                  : formatCardPriceWithEuro(lead.price, "Preț la cerere");

                return (
                  <tr
                    ref={rowRef}
                    onClick={() => onLeadClick(lead)}
                    className="hover:bg-gray-50/70 transition-colors group cursor-pointer"
                  >
                    {/* ID */}
                    <td className="py-3 px-4 font-normal text-gray-900 tabular-nums whitespace-nowrap w-[1%]">
                      {meta.internalId ? (
                        <span className="table-id-badge group-hover:bg-gray-200/80 group-hover:border-gray-300 group-hover:text-brand-navy transition-colors">
                          {cardContext === "lead" ? (
                            <Inbox size={11} className="text-gray-400 shrink-0" />
                          ) : cardContext === "cerere" ? (
                            <ClipboardList size={11} className="text-gray-400 shrink-0" />
                          ) : (
                            <Building2 size={11} className="text-gray-400 shrink-0" />
                          )}
                          <span>{meta.internalId.replace(/^#+/, "")}</span>
                        </span>
                      ) : (
                        <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                      )}
                    </td>

                    {/* Titlu + Avatar/Thumbnail (Properties only) */}
                    <td className="py-3 px-4 font-normal text-gray-900">
                      {(() => {
                        const rowTitleDisplay = isLeadOrCerereTable
                          ? meta.typeAndRoomsTitle || lead.title
                          : lead.title;
                        return (
                          <div className="flex items-center gap-2 max-w-[260px]" title={rowTitleDisplay}>
                            {cardContext === "property" && (
                              <div className="w-6 h-6 rounded-full overflow-hidden bg-gray-100 text-gray-500 flex items-center justify-center shrink-0">
                                {meta.firstImage ? (
                                  <img
                                    src={getThumbnailImageUrl(meta.firstImage, 96)}
                                    alt={lead.title}
                                    loading="lazy"
                                    decoding="async"
                                    className="w-full h-full object-cover"
                                    referrerPolicy="no-referrer"
                                  />
                                ) : (
                                  <Building2 size={12} className="text-gray-400" />
                                )}
                              </div>
                            )}
                            <span className="table-cell-clamp font-normal text-gray-900">
                              {rowTitleDisplay}
                            </span>
                          </div>
                        );
                      })()}
                    </td>

                    {/* Tip */}
                    <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                      <span className="table-id-badge">
                        {meta.roleLabel}
                      </span>
                    </td>

                    {/* Preț / Preț maxim */}
                    <td className="py-3 px-4 font-normal text-gray-800 tabular-nums whitespace-nowrap w-[1%]">
                      {priceDisplay}
                    </td>

                    {isLeadOrCerereTable ? (
                      <>
                        {/* Contact */}
                        {contactCell}

                        {/* Agent (same hover state as Contact) */}
                        {agentCell}

                        {/* Zone (after Agent) */}
                        {zoneCell}

                        {/* Interesat de */}
                        <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                          {meta.interestedProperties.length > 0 ? (
                            <div className="flex items-center gap-1 flex-nowrap max-w-[220px]">
                              {meta.interestedProperties.slice(0, 2).map((prop, pIdx) => {
                                const displayTag =
                                  (prop.code || "").replace(/^#+/, "") || prop.title;
                                return (
                                  <button
                                    key={prop.id || prop.code || `prop-${pIdx}`}
                                    type="button"
                                    onClick={() => void handleInterestedPropertyClick(prop)}
                                    title={prop.title || displayTag}
                                    className="table-id-badge-interactive shrink-0"
                                  >
                                    <Building2 size={11} className="text-gray-400 shrink-0" />
                                    <span className="truncate max-w-[90px]">{displayTag}</span>
                                  </button>
                                );
                              })}
                              {meta.interestedProperties.length > 2 && (
                                <span
                                  className="table-id-badge text-gray-500 shrink-0"
                                  title={meta.interestedProperties
                                    .slice(2)
                                    .map((p) => (p.code || "").replace(/^#+/, "") || p.title)
                                    .join(", ")}
                                >
                                  +{meta.interestedProperties.length - 2}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                          )}
                        </td>
                      </>
                    ) : (
                      <>
                        {/* Specificații (Properties only) */}
                        <td className="py-3 px-4 font-normal text-gray-700">
                          {meta.specsLine ? (
                            <div
                              className="table-cell-clamp max-w-[220px] font-normal text-gray-700"
                              title={meta.specsLine}
                            >
                              {meta.specsLine}
                            </div>
                          ) : (
                            <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                          )}
                        </td>

                        {/* Contact */}
                        {contactCell}

                        {/* Agent (same hover state as Contact) */}
                        {agentCell}

                        {/* Zonă (after Agent) */}
                        {zoneCell}
                      </>
                    )}

                    {/* Acțiuni (all icons identical color matching Contacte) */}
                    <td
                      className="py-3 px-4 text-right whitespace-nowrap w-[1%] table-cell-actions"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-end gap-1">
                        {meta.telHref ? (
                          <a
                            href={meta.telHref}
                            className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                            title={`Apelează ${meta.extractedPhone}`}
                            aria-label={`Apelează ${meta.extractedPhone}`}
                          >
                            <Phone size={13} />
                          </a>
                        ) : (
                          <button
                            type="button"
                            disabled
                            className="p-2 text-gray-300 cursor-not-allowed rounded-md"
                            title="Fără număr de telefon disponibil"
                            aria-label="Fără număr de telefon disponibil"
                          >
                            <Phone size={13} />
                          </button>
                        )}

                        {meta.whatsappBusinessHref ? (
                          <a
                            href={meta.whatsappBusinessHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                            title={`Deschide în WhatsApp Business (${meta.extractedPhone})`}
                            aria-label={`Deschide în WhatsApp Business (${meta.extractedPhone})`}
                          >
                            <WhatsAppBusinessIcon size={13} />
                          </a>
                        ) : (
                          <button
                            type="button"
                            disabled
                            className="p-2 text-gray-300 cursor-not-allowed rounded-md"
                            title="Fără număr pentru WhatsApp Business"
                            aria-label="Fără număr pentru WhatsApp Business"
                          >
                            <WhatsAppBusinessIcon size={13} />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => handleCopyInternalLink(e, lead)}
                          disabled={!lead.id && !lead.propertyId}
                          className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 disabled:text-gray-300 disabled:cursor-not-allowed rounded-md transition-colors cursor-pointer"
                          title={
                            cardContext === "cerere"
                              ? "Copiază link intern către această cerere (doar echipa agenției)"
                              : cardContext === "lead"
                                ? "Copiază link intern către acest lead (doar echipa agenției)"
                                : "Copiază link intern către această proprietate (doar echipa agenției)"
                          }
                          aria-label="Copiază link intern"
                        >
                          <Link2 size={13} />
                        </button>

                        {!isLeadOrCerereTable && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => handleShareLead(e, lead)}
                              className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                              title="Distribuie link public extern"
                              aria-label="Distribuie link public extern"
                            >
                              <Share2 size={13} />
                            </button>

                            {meta.externalAdUrl ? (
                              <a
                                href={meta.externalAdUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                                title="Deschide anunțul original pe platforma externă"
                                aria-label="Deschide anunțul original pe platforma externă"
                              >
                                <ExternalLink size={13} />
                              </a>
                            ) : (
                              <button
                                type="button"
                                disabled
                                className="p-2 text-gray-300 cursor-not-allowed rounded-md"
                                title="Fără link sursă extern"
                                aria-label="Fără link sursă extern"
                              >
                                <ExternalLink size={13} />
                              </button>
                            )}
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => onQuickViewClick(lead)}
                          className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                          title={quickViewLabel}
                          aria-label={quickViewLabel}
                        >
                          <Eye size={13} />
                        </button>

                        {onApproveMarketLead && (
                          <button
                            type="button"
                            onClick={() => onApproveMarketLead(lead)}
                            className={`p-2 rounded-md transition-colors cursor-pointer ${
                              getMarketReviewStatus?.(lead) === "approved"
                                ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200/80"
                                : "text-gray-400 hover:text-emerald-700 hover:bg-emerald-50"
                            }`}
                            title="Aprobă proprietatea"
                            aria-label="Aprobă proprietatea"
                          >
                            <Check size={13} />
                          </button>
                        )}

                        {onRejectMarketLead && (
                          <button
                            type="button"
                            onClick={() => onRejectMarketLead(lead)}
                            className={`p-2 rounded-md transition-colors cursor-pointer ${
                              getMarketReviewStatus?.(lead) === "rejected"
                                ? "bg-red-100 text-red-700 hover:bg-red-200/80"
                                : "text-gray-400 hover:text-red-700 hover:bg-red-50"
                            }`}
                            title="Refuză proprietatea"
                            aria-label="Refuză proprietatea"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              }}
            />
          </table>
        </div>
        {footer && <div className="pt-4 pb-4 flex justify-center">{footer}</div>}
      </div>
    );
  }

  return (
    <div ref={scrollContainerRef} className="p-4 overflow-y-auto max-h-full custom-scrollbar">
      {header && <div className="mb-3">{header}</div>}
      <VirtualizedStack
        items={virtualRows}
        scrollContainerRef={scrollContainerRef}
        getItemKey={(row) => row.key}
        estimateItemHeight={(row) => (row.type === "header" ? 28 : 230)}
        gap={14}
        overscanRatio={0.5}
        renderItem={(row, _index, rowRef) => {
          if (row.type === "header") {
            return (
              <div ref={rowRef} className="flex items-center gap-2 px-1">
                <h3 className="font-title text-[13px] sm:text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                  {row.groupTitle}
                </h3>
                <span className="text-[12px] sm:text-[10px] font-sans font-normal tabular-nums text-gray-400 bg-gray-100 px-2 py-1 rounded">
                  {row.count}
                </span>
              </div>
            );
          }

          return (
            <div ref={rowRef} className={`${RESPONSIVE_CARD_GRID_COLS} gap-4`}>
              {row.leads.map((lead, idx) => {
                const matchedContacts = resolveMatchedContacts(lead);
                return (
                  <div key={lead.id || `lead-${idx}-${lead.title}`} className="h-full">
                    <LeadCard
                      lead={lead}
                      contacts={matchedContacts}
                      staffMembers={staffMembers}
                      cardContext={cardContext}
                      onClick={() => onLeadClick(lead)}
                      onContactClick={onContactClick}
                      onAgentClick={onAgentClick}
                      onInterestedPropertyClick={
                        cardContext === "lead" || cardContext === "cerere"
                          ? handleInterestedPropertyClick
                          : undefined
                      }
                      onQuickViewClick={() => onQuickViewClick(lead)}
                      quickViewLabel={quickViewLabel}
                      compactTypography={compactTypography}
                      marketReviewStatus={getMarketReviewStatus ? getMarketReviewStatus(lead) : null}
                      onApproveMarketLead={
                        onApproveMarketLead ? () => onApproveMarketLead(lead) : undefined
                      }
                      onRejectMarketLead={
                        onRejectMarketLead ? () => onRejectMarketLead(lead) : undefined
                      }
                    />
                  </div>
                );
              })}
            </div>
          );
        }}
      />
      {footer && (
        <div className="pt-4 pb-4 flex justify-center">
          {footer}
        </div>
      )}
    </div>
  );
});

LeadList.displayName = "LeadList";
