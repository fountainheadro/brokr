import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  ExternalLink,
  Eye,
  MapPin,
  Phone,
  Share2,
  User,
  Users,
} from "lucide-react";
import toast from "react-hot-toast";
import { Lead, getLeadRole } from "../services/leadsService";
import { Contact } from "../services/contactsService";
import {
  LeadCard,
  WhatsAppBusinessIcon,
  buildTelHref,
  buildWhatsAppBusinessHref,
  resolveCardPhone,
} from "./LeadCard";
import { VirtualizedStack, VirtualizedTbody } from "./VirtualizedList";
import {
  AtmSortableTh,
  compareTableValues,
  toggleTableSort,
  type TableSortState,
} from "../ui/atoms/common/atm_sortable-th";
import type { ListViewMode } from "../ui/atoms/common/atm_view-mode-select";
import { getPublicShareUrl } from "../utils/shareUtils";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { getActiveCrmTenantId } from "../core/crm/svc_crm-client";
import { getThumbnailImageUrl } from "../utils/imageUtils";
import { resolveLeadDisplayArea } from "../utils/zoneResolutionUtils";

interface LeadListProps {
  groupedLeads: { [key: string]: Lead[] };
  contacts: Contact[];
  onLeadClick: (lead: Lead) => void;
  onContactClick: (contact: Contact) => void;
  onQuickViewClick: (lead: Lead) => void;
  quickViewLabel?: string;
  compactTypography?: boolean;
  viewMode?: ListViewMode;
  header?: React.ReactNode;
  footer?: React.ReactNode;
}

type LeadVirtualRow =
  | { type: "header"; key: string; groupTitle: string; count: number }
  | { type: "cards"; key: string; leads: Lead[] };

type LeadTableSortKey = "id" | "title" | "role" | "price" | "specs" | "zone" | "contact";

function getGridColumnCount(): number {
  if (typeof window === "undefined") return 3;
  if (window.innerWidth >= 1024) return 3;
  if (window.innerWidth >= 768) return 2;
  return 1;
}

function parseNumericPrice(priceStr?: string): number {
  if (!priceStr) return 0;
  const cleaned = String(priceStr).replace(/[^0-9]/g, "");
  return parseInt(cleaned, 10) || 0;
}

function extractLeadCardData(lead: Lead, matchedContacts: Contact[]) {
  const role = getLeadRole(lead);
  const roleLabel =
    role === "Chirias" ? "Chiriaș" : role === "Cumparator" ? "Cumpărător" : "Proprietar";
  const internalId = lead.propertyId || (lead.id ? lead.id.slice(0, 5) : "");

  const images = lead.extractedData?.crmData?.imagini;
  const categoria = String(
    lead.extractedData?.crmData?.detaliiGenerale?.categoria || ""
  ).toLowerCase();
  const isResidential =
    !categoria.includes("comercial") &&
    !categoria.includes("spatiu") &&
    !categoria.includes("depozit") &&
    !categoria.includes("hala") &&
    !categoria.includes("industrial") &&
    !categoria.includes("birou");

  const rawFirstImage =
    images && typeof images === "object"
      ? isResidential
        ? images?.living?.[0] ||
          images?.camera?.[0] ||
          images?.bucatarie?.[0] ||
          images?.baie?.[0] ||
          images?.alteSpatii?.[0]
        : images?.alteSpatii?.[0] ||
          images?.living?.[0] ||
          images?.camera?.[0] ||
          images?.bucatarie?.[0] ||
          images?.baie?.[0]
      : null;

  const firstImage =
    typeof rawFirstImage === "object" && rawFirstImage !== null
      ? rawFirstImage.original
      : typeof rawFirstImage === "string"
        ? rawFirstImage
        : lead.coverImage || null;

  const propertyType =
    lead.extractedData?.crmData?.detaliiGenerale?.categoria || lead.categoria || "";
  const rooms =
    lead.extractedData?.crmData?.caracteristici?.detalii?.camere ||
    (lead as any)?.rooms ||
    (lead as any)?.camere;
  const surfaceRaw =
    lead.extractedData?.crmData?.caracteristici?.suprafete?.utila ||
    (lead as any)?.suprafataUtila ||
    (lead as any)?.surface ||
    (lead as any)?.suprafata ||
    (lead as any)?.area;

  const roomsLabel =
    rooms !== undefined &&
    rooms !== null &&
    String(rooms).trim() !== "" &&
    String(rooms).trim() !== "-"
      ? String(rooms).toLowerCase().includes("camer")
        ? String(rooms).trim()
        : `${rooms} ${Number(rooms) === 1 ? "cameră" : "camere"}`
      : "";

  const surfaceLabel =
    surfaceRaw !== undefined &&
    surfaceRaw !== null &&
    String(surfaceRaw).trim() !== "" &&
    String(surfaceRaw).trim() !== "-"
      ? String(surfaceRaw).toLowerCase().includes("mp") ||
        String(surfaceRaw).toLowerCase().includes("m2")
        ? String(surfaceRaw).trim()
        : `${surfaceRaw} mp`
      : "";

  const specsLine = [propertyType, roomsLabel, surfaceLabel].filter(Boolean).join(", ");
  const displayZone = resolveLeadDisplayArea(lead);

  const ownerContacts = matchedContacts.filter((c) => c.type === "Owner");
  const interestedContacts = matchedContacts.filter(
    (c) => c.type === "Renter" || c.type === "Buyer"
  );
  const primaryOwnerContact = ownerContacts[0];
  const ownerDisplayName = primaryOwnerContact
    ? `${primaryOwnerContact.firstName || ""} ${primaryOwnerContact.lastName || ""}`.trim() ||
      (lead.ownerName && lead.ownerName !== "Nespecificat" ? lead.ownerName : "")
    : lead.ownerName && lead.ownerName !== "Nespecificat"
      ? lead.ownerName
      : "";

  const contactSortLabel = [
    ownerDisplayName,
    ...interestedContacts.map(
      (c) => `${c.firstName || ""} ${c.lastName || ""}`.trim() || c.phone || ""
    ),
  ]
    .filter(Boolean)
    .join(", ");

  const extractedPhone = resolveCardPhone(lead, matchedContacts);
  const telHref = extractedPhone ? buildTelHref(extractedPhone) : "";
  const whatsappBusinessHref = extractedPhone ? buildWhatsAppBusinessHref(extractedPhone) : "";
  const externalAdUrl =
    lead.url && lead.url.trim()
      ? lead.url.trim().startsWith("http")
        ? lead.url.trim()
        : `https://${lead.url.trim()}`
      : "";

  return {
    role,
    roleLabel,
    internalId,
    firstImage,
    specsLine,
    displayZone,
    primaryOwnerContact,
    ownerDisplayName,
    interestedContacts,
    contactSortLabel,
    extractedPhone,
    telHref,
    whatsappBusinessHref,
    externalAdUrl,
  };
}

/**
 * Virtualized grouped grid (default) or Contact-styled sortable table of Leads/Properties
 * with O(1) contact lookup by property ID.
 */
export const LeadList: React.FC<LeadListProps> = React.memo(({
  groupedLeads,
  contacts,
  onLeadClick,
  onContactClick,
  onQuickViewClick,
  quickViewLabel = "Detalii",
  compactTypography = false,
  viewMode = "cards",
  header,
  footer,
}) => {
  const { tenant, platformRootDomain } = useTenantContext();
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [columns, setColumns] = useState<number>(getGridColumnCount);
  const [sortState, setSortState] = useState<TableSortState<LeadTableSortKey> | null>(null);

  useEffect(() => {
    const handleResize = () => {
      const next = getGridColumnCount();
      setColumns((prev) => (prev === next ? prev : next));
    };
    window.addEventListener("resize", handleResize, { passive: true });
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const contactsByPropertyId = useMemo(() => {
    const map = new Map<string, Contact[]>();
    for (const c of contacts) {
      if (!c.propertyId) continue;
      const list = map.get(c.propertyId);
      if (list) list.push(c);
      else map.set(c.propertyId, [c]);
    }
    return map;
  }, [contacts]);

  const groups = useMemo(() => Object.keys(groupedLeads), [groupedLeads]);

  const flatLeads = useMemo(() => {
    const items: Lead[] = [];
    for (const groupTitle of groups) {
      const list = groupedLeads[groupTitle] || [];
      for (const item of list) {
        items.push(item);
      }
    }
    return items;
  }, [groups, groupedLeads]);

  const sortedTableRows = useMemo(() => {
    const enriched = flatLeads.map((lead) => {
      const matchedContacts =
        (lead.id ? contactsByPropertyId.get(lead.id) : undefined) ||
        (lead.propertyId ? contactsByPropertyId.get(lead.propertyId) : undefined) ||
        [];
      return {
        lead,
        meta: extractLeadCardData(lead, matchedContacts),
      };
    });

    if (!sortState) return enriched;

    const { key, direction } = sortState;
    return [...enriched].sort((a, b) => {
      switch (key) {
        case "id":
          return compareTableValues(a.meta.internalId, b.meta.internalId, direction);
        case "title":
          return compareTableValues(a.lead.title, b.lead.title, direction);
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
          return compareTableValues(a.meta.displayZone, b.meta.displayZone, direction);
        case "contact":
          return compareTableValues(a.meta.contactSortLabel, b.meta.contactSortLabel, direction);
        default:
          return 0;
      }
    });
  }, [flatLeads, contactsByPropertyId, sortState]);

  const handleSort = (key: LeadTableSortKey) => {
    setSortState((prev) => toggleTableSort(prev, key));
  };

  const handleShareLead = (e: React.MouseEvent, lead: Lead) => {
    e.stopPropagation();
    if (!lead.propertyId && !lead.id) return;
    void publishPublicShareSnapshot(lead, {
      tenantId: (lead as any)?.tenantId || tenant?.id || getActiveCrmTenantId(),
    });
    const shareUrl = getPublicShareUrl(lead, {
      agencySubdomain: tenant?.subdomain,
      rootDomain: platformRootDomain,
    });
    try {
      navigator.clipboard.writeText(shareUrl);
      toast.success("Linkul public a fost copiat!");
    } catch {
      toast.success("Link: " + shareUrl);
    }
  };

  const virtualRows = useMemo<LeadVirtualRow[]>(() => {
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
  }, [groups, groupedLeads, columns]);

  if (groups.length === 0) {
    return (
      <div className="flex flex-col h-full p-4 overflow-y-auto custom-scrollbar">
        {header && <div className="mb-3 shrink-0">{header}</div>}
        <div className="flex-1 flex flex-col items-center justify-center text-center p-4">
          <div className="w-10 h-10 bg-gray-100 rounded-md flex items-center justify-center mb-3">
            <div className="w-5 h-5 border border-dashed border-gray-300 rounded" />
          </div>
          <p className="text-[12px] font-medium text-gray-500">Nicio Proprietate Găsită</p>
          {footer && <div className="mt-6 w-full flex justify-center">{footer}</div>}
        </div>
      </div>
    );
  }

  if (viewMode === "table") {
    return (
      <div ref={scrollContainerRef} className="p-6 overflow-y-auto h-full custom-scrollbar">
        {header && <div className="mb-3">{header}</div>}
        <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto shadow-xs">
          <table className="w-full table-auto text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-200 text-[11px] font-semibold text-gray-500">
                <AtmSortableTh label="ID" sortKey="id" activeSort={sortState} onSort={handleSort} compact />
                <AtmSortableTh label="Titlu" sortKey="title" activeSort={sortState} onSort={handleSort} />
                <AtmSortableTh label="Tip" sortKey="role" activeSort={sortState} onSort={handleSort} compact />
                <AtmSortableTh label="Preț" sortKey="price" activeSort={sortState} onSort={handleSort} compact />
                <AtmSortableTh label="Specificații" sortKey="specs" activeSort={sortState} onSort={handleSort} />
                <AtmSortableTh label="Zonă" sortKey="zone" activeSort={sortState} onSort={handleSort} />
                <AtmSortableTh label="Contact" sortKey="contact" activeSort={sortState} onSort={handleSort} />
                <th className="py-3 px-4 text-right whitespace-nowrap w-[1%]">Acțiuni</th>
              </tr>
            </thead>
            <VirtualizedTbody
              items={sortedTableRows}
              colSpan={8}
              scrollContainerRef={scrollContainerRef}
              estimateRowHeight={52}
              getItemKey={(row, idx) => row.lead.id || `lead-row-${idx}`}
              className="divide-y divide-gray-100"
              renderRow={({ lead, meta }, _idx, rowRef) => {
                const roleBadgeClass =
                  meta.role === "Proprietar"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : meta.role === "Chirias"
                      ? "bg-[#BE9662]/10 text-[#051D35] border-[#BE9662]/30"
                      : "bg-blue-50 text-blue-700 border-blue-200";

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

                return (
                  <tr
                    ref={rowRef}
                    onClick={() => onLeadClick(lead)}
                    className="hover:bg-gray-50/70 transition-colors group cursor-pointer"
                  >
                    {/* ID */}
                    <td className="py-3 px-4 font-normal text-gray-900 tabular-nums whitespace-nowrap w-[1%]">
                      {meta.internalId ? (
                        <span className="table-id-badge">
                          #{meta.internalId}
                        </span>
                      ) : (
                        <span className="text-gray-400 italic text-[11px]">-</span>
                      )}
                    </td>

                    {/* Titlu + Avatar/Thumbnail (matching Contacte Nume și Prenume style) */}
                    <td className="py-3 px-4 font-normal text-gray-900">
                      <div className="flex items-center gap-2 max-w-[260px]" title={lead.title}>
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
                        <span className="table-cell-clamp font-normal text-gray-900">
                          {lead.title}
                        </span>
                      </div>
                    </td>

                    {/* Tip */}
                    <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                      <span
                        className={`inline-flex items-center px-2 py-1 rounded text-[11px] font-normal border whitespace-nowrap ${roleBadgeClass}`}
                      >
                        {meta.roleLabel}
                      </span>
                    </td>

                    {/* Preț */}
                    <td className="py-3 px-4 font-normal text-gray-800 tabular-nums whitespace-nowrap w-[1%]">
                      {lead.price || "Preț la cerere"}
                    </td>

                    {/* Specificații */}
                    <td className="py-3 px-4 font-normal text-gray-700">
                      {meta.specsLine ? (
                        <div
                          className="table-cell-clamp max-w-[220px] font-normal text-gray-700"
                          title={meta.specsLine}
                        >
                          {meta.specsLine}
                        </div>
                      ) : (
                        <span className="text-gray-400 italic text-[11px]">-</span>
                      )}
                    </td>

                    {/* Zonă */}
                    <td className="py-3 px-4 font-normal text-gray-700">
                      {meta.displayZone ? (
                        <div
                          className="flex items-start gap-1.5 max-w-[200px] text-gray-700 font-normal"
                          title={meta.displayZone}
                        >
                          <MapPin size={12} className="text-gray-400 shrink-0 mt-0.5" />
                          <span className="table-cell-clamp">{meta.displayZone}</span>
                        </div>
                      ) : (
                        <span className="text-gray-400 italic text-[11px]">-</span>
                      )}
                    </td>

                    {/* Contact */}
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
                                } else {
                                  onLeadClick(lead);
                                }
                              }}
                              title={
                                item.contactId ? `${item.label} (${item.contactId})` : item.label
                              }
                              className="inline-flex items-center gap-1.5 text-gray-700 hover:text-[#BE9662] hover:underline font-normal text-left cursor-pointer min-w-0"
                            >
                              {item.isOwner ? (
                                <User size={12} className="text-gray-400 shrink-0" />
                              ) : (
                                <Users size={12} className="text-gray-400 shrink-0" />
                              )}
                              <span className="truncate">{item.label}</span>
                              {item.contactId && (
                                <span className="text-gray-400 tabular-nums text-[11px] shrink-0">
                                  ({item.contactId})
                                </span>
                              )}
                              {idx === 1 && contactItems.length > 2 && (
                                <span className="text-gray-400 text-[10px] shrink-0">
                                  +{contactItems.length - 2}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-gray-400 italic text-[11px]">-</span>
                      )}
                    </td>

                    {/* Acțiuni (all icons identical color matching Contacte) */}
                    <td
                      className="py-3 px-4 text-right whitespace-nowrap w-[1%] table-cell-actions"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-end gap-1">
                        {meta.telHref ? (
                          <a
                            href={meta.telHref}
                            className="p-2 text-gray-400 hover:text-[#051D35] hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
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
                            className="p-2 text-gray-400 hover:text-[#051D35] hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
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
                          onClick={(e) => handleShareLead(e, lead)}
                          className="p-2 text-gray-400 hover:text-[#051D35] hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                          title="Distribuie"
                          aria-label="Distribuie"
                        >
                          <Share2 size={13} />
                        </button>

                        {meta.externalAdUrl ? (
                          <a
                            href={meta.externalAdUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 text-gray-400 hover:text-[#051D35] hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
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

                        <button
                          type="button"
                          onClick={() => onQuickViewClick(lead)}
                          className="p-2 text-gray-400 hover:text-[#051D35] hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                          title={quickViewLabel}
                          aria-label={quickViewLabel}
                        >
                          <Eye size={13} />
                        </button>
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
                <h3 className="font-title text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                  {row.groupTitle}
                </h3>
                <span className="text-[10px] font-sans font-normal tabular-nums text-gray-400 bg-gray-100 px-2 py-1 rounded">
                  {row.count}
                </span>
              </div>
            );
          }

          return (
            <div ref={rowRef} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {row.leads.map((lead, idx) => {
                const matchedContacts =
                  (lead.id ? contactsByPropertyId.get(lead.id) : undefined) ||
                  (lead.propertyId ? contactsByPropertyId.get(lead.propertyId) : undefined) ||
                  [];
                return (
                  <div key={lead.id || `lead-${idx}-${lead.title}`} className="h-full">
                    <LeadCard
                      lead={lead}
                      contacts={matchedContacts}
                      onClick={() => onLeadClick(lead)}
                      onContactClick={onContactClick}
                      onQuickViewClick={() => onQuickViewClick(lead)}
                      quickViewLabel={quickViewLabel}
                      compactTypography={compactTypography}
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
