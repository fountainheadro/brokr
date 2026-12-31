import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Briefcase,
  Building2,
  ClipboardList,
  Eye,
  GitCompareArrows,
  Link2,
  MapPin,
  Phone,
  User,
} from "lucide-react";
import toast from "react-hot-toast";
import type { Lead } from "../../../services/leadsService";
import { WhatsAppBusinessIcon } from "../../../components/LeadCard";
import { VirtualizedStack, VirtualizedTbody } from "../../../components/VirtualizedList";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { useEntityNavigation } from "../../../core/crm/ctx_entity-navigation";
import {
  formatMatchingScorePercent,
  getMatchingScoreBand,
} from "../../../core/matching/cfg_matching-score-colors";
import {
  buildCererePriceRangeDisplay,
  resolveMatchingGroupCode,
} from "../../../core/matching/svc_matching-extractor";
import { getMatchingGroupPriceForSort } from "../../../core/matching/svc_matching-filters";
import {
  AtmSortableTh,
  compareTableValues,
  toggleTableSort,
  type TableSortState,
} from "../../atoms/common/atm_sortable-th";
import type { ListViewMode } from "../../atoms/common/atm_view-mode-select";
import {
  MolMatchingCerereCard,
  type ConsolidatedCerereMatchesGroup,
} from "../../molecules/matching/mol_matching-request-card";
import type { MatchingContactClickPayload } from "../../molecules/matching/mol_matching-result-card";
import {
  buildTelHref,
  buildWhatsAppBusinessHref,
} from "../../../utils/leadPresentationUtils";
import { copyTextToClipboard } from "../../../utils/clipboardUtils";
import { getInternalMatchingUrl } from "../../../utils/shareUtils";
import {
  RESPONSIVE_CARD_GRID_COLS,
  getResponsiveCardColumnCount,
} from "../../../utils/responsiveCardGrid";

export interface OrgMatchingListViewProps {
  groupedMatches: Record<string, ConsolidatedCerereMatchesGroup[]>;
  viewMode: ListViewMode;
  leadsById: Map<string, Lead>;
  onOpenDetails: (group: ConsolidatedCerereMatchesGroup) => void;
  onOpenRecord?: (recordId: string) => void;
  onSelectContact?: (payload: MatchingContactClickPayload) => void;
  onSelectAgentByName?: (agentName: string, fallbackRecordId?: string, agentId?: string) => void;
}

type MatchingVirtualRow =
  | { type: "header"; key: string; groupTitle: string; count: number }
  | { type: "cards"; key: string; groups: ConsolidatedCerereMatchesGroup[] };

type MatchingTableSortKey =
  | "id"
  | "cerere"
  | "score"
  | "title"
  | "price"
  | "contact"
  | "agent"
  | "zone"
  | "matched";

function cleanCallablePhone(raw?: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  const lower = trimmed.toLowerCase();
  if (lower === "nespecificat" || lower === "n/a" || lower === "-") return "";
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 9 ? trimmed : "";
}

/**
 * Matching workspace list organism supporting:
 * - "cards": virtualized responsive card grid grouped by day (or price bucket), matching Cereri layout.
 * - "table": virtualized sortable CRM table following the exact visual language and interactions of Cereri.
 */
export const OrgMatchingListView: React.FC<OrgMatchingListViewProps> = React.memo(
  ({
    groupedMatches,
    viewMode,
    leadsById,
    onOpenDetails,
    onOpenRecord,
    onSelectContact,
    onSelectAgentByName,
  }) => {
    const { tenant, platformRootDomain } = useTenantContext();
    const entityNav = useEntityNavigation();
    const scrollContainerRef = useRef<HTMLDivElement | null>(null);
    const [columns, setColumns] = useState<number>(getResponsiveCardColumnCount);
    const [sortState, setSortState] = useState<TableSortState<MatchingTableSortKey> | null>(null);

    useEffect(() => {
      const handleResize = () => {
        const next = getResponsiveCardColumnCount();
        setColumns((prev) => (prev === next ? prev : next));
      };
      window.addEventListener("resize", handleResize, { passive: true });
      return () => window.removeEventListener("resize", handleResize);
    }, []);

    const groupTitles = useMemo(() => Object.keys(groupedMatches), [groupedMatches]);

    const flatGroups = useMemo(() => {
      if (viewMode !== "table") return [];
      const items: ConsolidatedCerereMatchesGroup[] = [];
      for (const title of groupTitles) {
        const list = groupedMatches[title] || [];
        for (const item of list) {
          items.push(item);
        }
      }
      return items;
    }, [viewMode, groupTitles, groupedMatches]);

    const handleSort = useCallback((key: MatchingTableSortKey) => {
      setSortState((prev) => toggleTableSort(prev, key));
    }, []);

    const sortedTableGroups = useMemo(() => {
      if (viewMode !== "table") return [];
      if (!sortState) return flatGroups;

      const { key, direction } = sortState;
      return [...flatGroups].sort((a, b) => {
        switch (key) {
          case "id": {
            const aCode =
              a.matchingCode ||
              a.cerere.matchingCode ||
              resolveMatchingGroupCode(a.topMatch.scope, a.cerere.code);
            const bCode =
              b.matchingCode ||
              b.cerere.matchingCode ||
              resolveMatchingGroupCode(b.topMatch.scope, b.cerere.code);
            return compareTableValues(aCode, bCode, direction);
          }
          case "cerere":
            return compareTableValues(
              (a.cerere.code || "").replace(/^#+/, ""),
              (b.cerere.code || "").replace(/^#+/, ""),
              direction
            );
          case "score":
            return compareTableValues(
              a.topMatch.evaluation.overallScore,
              b.topMatch.evaluation.overallScore,
              direction
            );
          case "title":
            return compareTableValues(
              a.cerere.title || a.cerere.code,
              b.cerere.title || b.cerere.code,
              direction
            );
          case "price": {
            const aPrice = getMatchingGroupPriceForSort(a.cerere, a.topMatch, leadsById);
            const bPrice = getMatchingGroupPriceForSort(b.cerere, b.topMatch, leadsById);
            return compareTableValues(aPrice || null, bPrice || null, direction);
          }
          case "contact": {
            const aName =
              a.cerere.clientName && a.cerere.clientName !== "Client nespecificat"
                ? a.cerere.clientName
                : "";
            const bName =
              b.cerere.clientName && b.cerere.clientName !== "Client nespecificat"
                ? b.cerere.clientName
                : "";
            return compareTableValues(aName, bName, direction);
          }
          case "agent":
            return compareTableValues(a.cerere.agentName || "", b.cerere.agentName || "", direction);
          case "zone": {
            const aZone = a.cerere.zone || (a.cerere.zoneList || []).join(", ");
            const bZone = b.cerere.zone || (b.cerere.zoneList || []).join(", ");
            return compareTableValues(aZone, bZone, direction);
          }
          case "matched": {
            const aMatched = a.matches
              .map((m) => (m.property.code || "").replace(/^#+/, "") || m.property.title)
              .join(", ");
            const bMatched = b.matches
              .map((m) => (m.property.code || "").replace(/^#+/, "") || m.property.title)
              .join(", ");
            return compareTableValues(aMatched, bMatched, direction);
          }
          default:
            return 0;
        }
      });
    }, [viewMode, flatGroups, sortState, leadsById]);

    const handleCopyInternalLink = useCallback(
      async (e: React.MouseEvent, group: ConsolidatedCerereMatchesGroup) => {
        e.stopPropagation();
        if (!group.cerere.id) return;
        const internalUrl = getInternalMatchingUrl(group.cerere.id, group.topMatch.scope, {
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
      [tenant?.subdomain, platformRootDomain]
    );

    const virtualRows = useMemo<MatchingVirtualRow[]>(() => {
      if (viewMode === "table") return [];
      const rows: MatchingVirtualRow[] = [];
      for (const groupTitle of groupTitles) {
        const list = groupedMatches[groupTitle] || [];
        if (list.length === 0) continue;
        rows.push({
          type: "header",
          key: `hdr::${groupTitle}`,
          groupTitle,
          count: list.length,
        });
        for (let i = 0; i < list.length; i += columns) {
          const chunk = list.slice(i, i + columns);
          const chunkIds = chunk.map((g) => g.cerereId).join("|");
          rows.push({
            type: "cards",
            key: `row::${groupTitle}::${i}::${chunkIds}`,
            groups: chunk,
          });
        }
      }
      return rows;
    }, [viewMode, groupTitles, groupedMatches, columns]);

    if (viewMode === "table") {
      return (
        <div ref={scrollContainerRef} className="p-6 overflow-y-auto h-full custom-scrollbar">
          <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto shadow-xs">
            <table className="w-full table-auto text-left border-collapse text-[13px] sm:text-xs">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                  <AtmSortableTh label="ID" sortKey="id" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Cerere" sortKey="cerere" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Potrivire" sortKey="score" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Titlu" sortKey="title" activeSort={sortState} onSort={handleSort} />
                  <AtmSortableTh label="Preț maxim" sortKey="price" activeSort={sortState} onSort={handleSort} compact />
                  <AtmSortableTh label="Contact" sortKey="contact" activeSort={sortState} onSort={handleSort} />
                  <AtmSortableTh label="Agent" sortKey="agent" activeSort={sortState} onSort={handleSort} />
                  <AtmSortableTh label="Zone" sortKey="zone" activeSort={sortState} onSort={handleSort} />
                  <AtmSortableTh label="Potrivire cu" sortKey="matched" activeSort={sortState} onSort={handleSort} />
                  <th className="py-3 px-4 text-right whitespace-nowrap w-[1%]">Acțiuni</th>
                </tr>
              </thead>
              <VirtualizedTbody
                items={sortedTableGroups}
                colSpan={10}
                scrollContainerRef={scrollContainerRef}
                estimateRowHeight={52}
                getItemKey={(group) => group.cerereId}
                className="divide-y divide-gray-100"
                renderRow={(group, _idx, rowRef) => {
                  const { cerere, matches, topMatch } = group;
                  const matchingCode =
                    group.matchingCode ||
                    cerere.matchingCode ||
                    resolveMatchingGroupCode(topMatch.scope, cerere.code);
                  const cerereCodeClean = (cerere.code || "").replace(/^#+/, "");
                  const cerereTitle = cerere.title || `Cerere ${cerereCodeClean}`;
                  const topScore = topMatch.evaluation.overallScore;
                  const scoreBand = getMatchingScoreBand(topScore);
                  const scoreDisplay = formatMatchingScorePercent(topScore);
                  const rawPriceDisplay =
                    cerere.priceRange ||
                    buildCererePriceRangeDisplay({
                      priceMin: cerere.priceMin,
                      priceMax: cerere.priceMax,
                      directPrice: cerere.price,
                    });
                  const priceDisplay =
                    rawPriceDisplay === "Preț la cerere" ? "La cerere" : rawPriceDisplay;
                  const contactLabel =
                    cerere.clientName && cerere.clientName !== "Client nespecificat"
                      ? cerere.clientName
                      : "";
                  const callablePhone = cleanCallablePhone(cerere.clientPhone);
                  const telHref = callablePhone ? buildTelHref(callablePhone) : "";
                  const whatsappHref = callablePhone ? buildWhatsAppBusinessHref(callablePhone) : "";
                  const zoneDisplay = cerere.zone || (cerere.zoneList || []).join(", ");

                  return (
                    <tr
                      ref={rowRef}
                      onClick={() => onOpenDetails(group)}
                      className="hover:bg-gray-50/70 transition-colors group cursor-pointer"
                    >
                      {/* ID Matching */}
                      <td className="py-3 px-4 font-normal text-gray-900 tabular-nums whitespace-nowrap w-[1%]">
                        <span
                          className="table-id-badge group-hover:bg-gray-200/80 group-hover:border-gray-300 group-hover:text-brand-navy transition-colors"
                          title={`ID Matching ${matchingCode}`}
                        >
                          <GitCompareArrows size={11} className="text-gray-400 shrink-0" />
                          <span>{matchingCode}</span>
                        </span>
                      </td>

                      {/* Cerere ID */}
                      <td
                        className="py-3 px-4 whitespace-nowrap w-[1%]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {cerereCodeClean ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (onOpenRecord) {
                                onOpenRecord(cerere.id);
                              } else {
                                onOpenDetails(group);
                              }
                            }}
                            className="table-id-badge-interactive shrink-0 cursor-pointer"
                            title={`Deschide cererea ${cerereCodeClean}`}
                          >
                            <ClipboardList size={11} className="text-gray-400 shrink-0" />
                            <span>{cerereCodeClean}</span>
                          </button>
                        ) : (
                          <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                        )}
                      </td>

                      {/* Potrivire (%) */}
                      <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-[13px] sm:text-[11px] font-semibold tabular-nums whitespace-nowrap ${scoreBand.badgeClass}`}
                          title={`Potrivire maximă: ${scoreDisplay} (${scoreBand.label})`}
                        >
                          {scoreDisplay}
                        </span>
                      </td>

                      {/* Titlu */}
                      <td className="py-3 px-4 font-normal text-gray-900">
                        <div className="flex items-center gap-2 max-w-[240px]" title={cerereTitle}>
                          <span className="table-cell-clamp font-normal text-gray-900">
                            {cerereTitle}
                          </span>
                        </div>
                      </td>

                      {/* Preț maxim */}
                      <td className="py-3 px-4 font-normal text-gray-800 tabular-nums whitespace-nowrap w-[1%]">
                        {priceDisplay}
                      </td>

                      {/* Contact */}
                      <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                        {contactLabel ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (entityNav.isAvailable) {
                                entityNav.openContact({
                                  id: cerere.contactId,
                                  name: contactLabel,
                                  phone: cerere.clientPhone,
                                  recordId: cerere.id,
                                  recordCode: cerere.code,
                                  roleHint: "cerere",
                                  transactionHint:
                                    topMatch.scope === "sale" ? "Vanzare" : "Inchiriere",
                                });
                              } else if (onSelectContact) {
                                onSelectContact({
                                  contactId: cerere.contactId,
                                  name: contactLabel,
                                  phone: cerere.clientPhone,
                                  recordId: cerere.id,
                                  recordCode: cerere.code,
                                  role: "cerere",
                                });
                              }
                            }}
                            title={contactLabel}
                            className="inline-flex items-center gap-1.5 text-gray-700 hover:text-brand-gold hover:underline font-normal text-left cursor-pointer min-w-0 max-w-[180px] w-fit"
                          >
                            <User size={12} className="text-gray-400 shrink-0" />
                            <span className="truncate">{contactLabel}</span>
                          </button>
                        ) : (
                          <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                        )}
                      </td>

                      {/* Agent */}
                      <td
                        className="py-3 px-4 font-normal text-gray-700"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {cerere.agentName ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (entityNav.isAvailable) {
                                entityNav.openStaff({
                                  id: cerere.agentId,
                                  name: cerere.agentName,
                                  recordId: cerere.id,
                                });
                              } else if (onSelectAgentByName) {
                                onSelectAgentByName(cerere.agentName!, cerere.id, cerere.agentId);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 max-w-[180px] text-gray-700 hover:text-brand-gold hover:underline font-normal text-left cursor-pointer min-w-0"
                            title={cerere.agentName}
                          >
                            <Briefcase size={12} className="text-gray-400 shrink-0" />
                            <span className="truncate">{cerere.agentName}</span>
                          </button>
                        ) : (
                          <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                        )}
                      </td>

                      {/* Zone */}
                      <td className="py-3 px-4 font-normal text-gray-700">
                        {zoneDisplay ? (
                          <div
                            className="flex items-center gap-1.5 max-w-[180px] text-gray-700 font-normal"
                            title={zoneDisplay}
                          >
                            <MapPin size={12} className="text-gray-400 shrink-0" />
                            <span className="table-cell-clamp">{zoneDisplay}</span>
                          </div>
                        ) : (
                          <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                        )}
                      </td>

                      {/* Potrivire cu */}
                      <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                        {matches.length > 0 ? (
                          <div className="flex items-center gap-1 flex-nowrap max-w-[220px]">
                            {matches.slice(0, 2).map((match) => {
                              const propCode =
                                (match.property.code || "").replace(/^#+/, "") ||
                                match.property.title;
                              const propScore = formatMatchingScorePercent(
                                match.evaluation.overallScore
                              );
                              return (
                                <button
                                  key={match.matchKey}
                                  type="button"
                                  onClick={() => {
                                    if (match.property.id && onOpenRecord) {
                                      onOpenRecord(match.property.id);
                                    } else {
                                      onOpenDetails(group);
                                    }
                                  }}
                                  title={`${match.property.title} (${propScore})`}
                                  className="table-id-badge-interactive shrink-0 cursor-pointer"
                                >
                                  <Building2 size={11} className="text-gray-400 shrink-0" />
                                  <span className="truncate max-w-[90px]">{propCode}</span>
                                </button>
                              );
                            })}
                            {matches.length > 2 && (
                              <span
                                className="table-id-badge text-gray-500 shrink-0"
                                title={matches
                                  .slice(2)
                                  .map(
                                    (m) =>
                                      `${(m.property.code || "").replace(/^#+/, "") || m.property.title} (${formatMatchingScorePercent(m.evaluation.overallScore)})`
                                  )
                                  .join(", ")}
                              >
                                +{matches.length - 2}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                        )}
                      </td>

                      {/* Acțiuni */}
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap w-[1%] table-cell-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1">
                          {telHref ? (
                            <a
                              href={telHref}
                              className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                              title={`Apelează contact cerere (${callablePhone})`}
                              aria-label={`Apelează contact cerere (${callablePhone})`}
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

                          {whatsappHref ? (
                            <a
                              href={whatsappHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                              title={`Deschide în WhatsApp Business (${callablePhone})`}
                              aria-label={`Deschide în WhatsApp Business (${callablePhone})`}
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
                            onClick={(e) => void handleCopyInternalLink(e, group)}
                            disabled={!cerere.id}
                            className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 disabled:text-gray-300 disabled:cursor-not-allowed rounded-md transition-colors cursor-pointer"
                            title="Copiază link intern către acest matching (doar echipa agenției)"
                            aria-label="Copiază link intern"
                          >
                            <Link2 size={13} />
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenDetails(group)}
                            className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                            title="Detalii matching"
                            aria-label="Detalii matching"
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
        </div>
      );
    }

    return (
      <div ref={scrollContainerRef} className="p-4 overflow-y-auto h-full custom-scrollbar">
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
                {row.groups.map((group) => (
                  <div key={group.cerereId} className="h-full">
                    <MolMatchingCerereCard
                      group={group}
                      onOpenDetails={onOpenDetails}
                      onOpenRecord={onOpenRecord}
                    />
                  </div>
                ))}
              </div>
            );
          }}
        />
      </div>
    );
  }
);

OrgMatchingListView.displayName = "OrgMatchingListView";
