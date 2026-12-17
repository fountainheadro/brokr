import React from "react";
import {
  Building2,
  CalendarCheck,
  ClipboardList,
  Compass,
  ExternalLink,
  Eye,
  Flame,
  MapPin,
  Navigation,
  Phone,
  RotateCcw,
  Route,
  Send,
  TrainFront,
  User,
  X,
  XCircle,
} from "lucide-react";
import {
  formatDistanceShort,
  type ResolvedPropertyMapPosition,
} from "../../../core/matching/cfg_matching-geo";
import { findNearestMetroStation } from "../../../core/matching/cfg_matching-metro";
import type {
  MatchingNearMissItem,
  MatchingWorkflowStatus,
  MatchingWorkspaceCerereSummary,
  MatchingWorkspaceMatchItem,
  MatchingWorkspacePropertySummary,
  MatchingZoneOpportunityItem,
} from "../../../core/matching/typ_matching";
import {
  buildTelHref,
  buildWhatsAppBusinessHref,
  formatCardPriceWithEuro,
} from "../../../utils/leadPresentationUtils";
import { formatNearMissDeltaText } from "./mol_matching-radar-pin-builders";

export interface RadarPropertyGroup {
  property: MatchingWorkspacePropertySummary;
  position: ResolvedPropertyMapPosition;
  matches: MatchingWorkspaceMatchItem[];
  bestScore: number | null;
}

export interface RouteLegSummary {
  fromCode: string;
  toCode: string;
  distanceMeters: number;
}

export interface MolMatchingRadarPanelProps {
  visibleMatches: MatchingWorkspaceMatchItem[];
  allCereri: MatchingWorkspaceCerereSummary[];
  selectedPropertyGroup: RadarPropertyGroup | null;
  selectedNearMiss: MatchingNearMissItem | null;
  selectedOpportunityZone: MatchingZoneOpportunityItem | null;
  opportunityZones: MatchingZoneOpportunityItem[];
  activeLens: "matches" | "opportunity";
  hoveredPropertyId: string | null;
  routePropertyIds: string[];
  routeLegs: RouteLegSummary[];
  routeTotalMeters: number;
  updatingMatchKey: string | null;
  onClearSelection: () => void;
  onSelectProperty: (propertyId: string) => void;
  onSelectOpportunityZone: (zoneKey: string) => void;
  onHoverProperty: (propertyId: string | null) => void;
  onToggleRouteProperty: (propertyId: string) => void;
  onClearRoute: () => void;
  onChangeStatus: (match: MatchingWorkspaceMatchItem, nextStatus: MatchingWorkflowStatus) => void;
  onInspectEvaluation: (match: MatchingWorkspaceMatchItem) => void;
  onOpenRecord?: (recordId: string) => void;
  onCloseDrawer?: () => void;
}

function formatScore(score: number | null): string {
  if (score === null || Number.isNaN(score)) return "N/A";
  const rounded = Math.round(score * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

function getScoreToneClass(score: number | null): string {
  if (score === null) return "text-gray-400";
  if (score >= 85) return "text-emerald-700";
  if (score >= 65) return "text-[#051D35]";
  return "text-amber-700";
}

function getPrecisionLabel(precision: ResolvedPropertyMapPosition["precision"]): string {
  if (precision === "exact") return "Pin exact";
  if (precision === "approximate") return "Zonă aproximativă";
  return "Centru zonă";
}

function getNearMissHeading(reason?: MatchingNearMissItem["nearMissReason"]): string {
  if (reason === "budget") return "Aproape-potrivire (buget extins)";
  if (reason === "zone_and_budget") return "Aproape-potrivire (zonă + buget)";
  return "Aproape-potrivire (zonă adiacentă)";
}

function getNearMissExplanation(reason?: MatchingNearMissItem["nearMissReason"]): string {
  if (reason === "budget") {
    return "Respectă zona și toate celelalte criterii obligatorii, cu preț ușor peste bugetul cerut.";
  }
  if (reason === "zone_and_budget") {
    return "Respectă toate celelalte criterii obligatorii, dar necesită flexibilitate la zonă și buget.";
  }
  return "Respectă bugetul și toate celelalte criterii obligatorii, dar se află într-o zonă adiacentă.";
}

function cleanPhone(raw?: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 9 ? trimmed : "";
}

/**
 * Synchronized floating inspector drawer for Match Radar v2.
 * Modes:
 * - Opportunity Zone breakdown (in Cerere vs. Ofertă lens)
 * - Deal-Stretcher Near-Miss focus card (zone / budget / combined deltas)
 * - Property-first reverse perspective (all compatible Cereri + nearest metro walking time)
 * - Synchronized compact match list + Viewing Route summary strip
 */
export const MolMatchingRadarPanel: React.FC<MolMatchingRadarPanelProps> = React.memo(
  ({
    visibleMatches,
    allCereri,
    selectedPropertyGroup,
    selectedNearMiss,
    selectedOpportunityZone,
    opportunityZones,
    activeLens,
    hoveredPropertyId,
    routePropertyIds,
    routeLegs,
    routeTotalMeters,
    updatingMatchKey,
    onClearSelection,
    onSelectProperty,
    onSelectOpportunityZone,
    onHoverProperty,
    onToggleRouteProperty,
    onClearRoute,
    onChangeStatus,
    onInspectEvaluation,
    onOpenRecord,
    onCloseDrawer,
  }) => {
    const selectedPropMetro = selectedPropertyGroup
      ? findNearestMetroStation(selectedPropertyGroup.position)
      : null;

    const renderWorkflowActions = (match: MatchingWorkspaceMatchItem) => {
      const isUpdating = updatingMatchKey === match.matchKey;
      return (
        <div className="flex items-center gap-1 flex-nowrap">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onInspectEvaluation(match);
            }}
            className="h-6 px-1.5 rounded-md text-[10.5px] font-medium text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 transition-colors inline-flex items-center gap-1 cursor-pointer"
            title="Detalii complete evaluare"
          >
            <Eye size={11} />
            <span>Detalii</span>
          </button>

          {match.workflowStatus !== "Propuse" && (
            <button
              type="button"
              disabled={isUpdating}
              onClick={(e) => {
                e.stopPropagation();
                onChangeStatus(match, "Propuse");
              }}
              className="h-6 px-2 rounded-md bg-[#051D35] text-white text-[10.5px] font-medium hover:bg-[#0b2a4a] disabled:opacity-50 transition-colors inline-flex items-center gap-1 cursor-pointer"
              title="Mută în Propuse"
            >
              <Send size={10} />
              <span>Propune</span>
            </button>
          )}

          {match.workflowStatus !== "Vizionare" && (
            <button
              type="button"
              disabled={isUpdating}
              onClick={(e) => {
                e.stopPropagation();
                onChangeStatus(match, "Vizionare");
              }}
              className="h-6 w-6 rounded-md border border-emerald-200 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100/80 disabled:opacity-50 transition-colors inline-flex items-center justify-center cursor-pointer"
              title="Programează vizionare"
              aria-label="Vizionare"
            >
              <CalendarCheck size={11} />
            </button>
          )}

          {match.workflowStatus !== "Respinse" ? (
            <button
              type="button"
              disabled={isUpdating}
              onClick={(e) => {
                e.stopPropagation();
                onChangeStatus(match, "Respinse");
              }}
              className="h-6 w-6 rounded-md text-gray-500 hover:text-rose-700 hover:bg-rose-50/80 disabled:opacity-50 transition-colors inline-flex items-center justify-center cursor-pointer"
              title="Mută la Respinse"
              aria-label="Respinge"
            >
              <XCircle size={11} />
            </button>
          ) : (
            <button
              type="button"
              disabled={isUpdating}
              onClick={(e) => {
                e.stopPropagation();
                onChangeStatus(match, "Noi");
              }}
              className="h-6 px-1.5 rounded-md border border-gray-200 bg-white text-[#051D35] text-[10.5px] font-medium hover:bg-gray-50 disabled:opacity-50 transition-colors inline-flex items-center gap-1 cursor-pointer"
              title="Readuce în Noi"
            >
              <RotateCcw size={10} />
              <span>La Noi</span>
            </button>
          )}
        </div>
      );
    };

    const cereriInSelectedZone = selectedOpportunityZone
      ? allCereri.filter((c) => selectedOpportunityZone.cerereIds.includes(c.id))
      : [];

    return (
      <div className="flex flex-col h-full bg-white/97 backdrop-blur-sm rounded-xl border border-gray-200/90 overflow-hidden shadow-lg">
        {/* Viewing Route Summary Strip */}
        {routePropertyIds.length > 0 && activeLens === "matches" && (
          <div className="px-3 py-2 bg-[#051D35] text-white border-b border-gray-200 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Route size={13} className="text-[#BE9662] shrink-0" />
                <span className="text-[11px] font-semibold truncate">
                  Traseu vizionări ({routePropertyIds.length}{" "}
                  {routePropertyIds.length === 1 ? "oprire" : "opriri"})
                </span>
                {routePropertyIds.length >= 2 && (
                  <span className="text-[10px] text-[#BE9662] font-medium tabular-nums shrink-0">
                    · {formatDistanceShort(routeTotalMeters)}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onClearRoute}
                className="text-[10px] text-gray-300 hover:text-white inline-flex items-center gap-0.5 cursor-pointer shrink-0"
              >
                <X size={11} />
                <span>Resetează</span>
              </button>
            </div>
            {routeLegs.length > 0 ? (
              <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] text-gray-200">
                {routeLegs.map((leg, idx) => (
                  <span key={`${leg.fromCode}_${leg.toCode}_${idx}`} className="tabular-nums">
                    {idx === 0 ? `${leg.fromCode} → ${leg.toCode}` : `→ ${leg.toCode}`} (
                    {formatDistanceShort(leg.distanceMeters)})
                  </span>
                ))}
              </div>
            ) : (
              <div className="mt-0.5 text-[10px] text-gray-300">
                Mai adaugă o proprietate pentru calculul traseului.
              </div>
            )}
          </div>
        )}

        {/* Lens B: Opportunity Radar ("Cerere vs. Ofertă") */}
        {activeLens === "opportunity" ? (
          selectedOpportunityZone ? (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-3 py-2 bg-gray-50/90 border-b border-gray-100 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Flame
                    size={13}
                    className={
                      selectedOpportunityZone.gapScore > 0
                        ? "text-[#BE9662] shrink-0"
                        : "text-gray-400 shrink-0"
                    }
                  />
                  <span className="text-[11.5px] font-semibold text-[#051D35] truncate">
                    {selectedOpportunityZone.zoneLabel}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={onClearSelection}
                    className="h-6 px-1.5 rounded-md text-[10.5px] text-gray-600 hover:bg-gray-200/60 inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <span>Toate zonele</span>
                  </button>
                  {onCloseDrawer && (
                    <button
                      type="button"
                      onClick={onCloseDrawer}
                      className="h-6 w-6 rounded-md text-gray-500 hover:bg-gray-200/60 inline-flex items-center justify-center cursor-pointer"
                      aria-label="Ascunde panoul"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              <div className="px-3 py-2.5 border-b border-gray-100 bg-white space-y-1.5 shrink-0">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-gray-500">Cereri active în zonă</span>
                  <span className="font-semibold text-[#051D35] tabular-nums">
                    {selectedOpportunityZone.cereriCount}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-gray-500">Proprietăți disponibile</span>
                  <span className="font-semibold text-[#051D35] tabular-nums">
                    {selectedOpportunityZone.propertiesCount}
                  </span>
                </div>
                {selectedOpportunityZone.gapScore > 0 ? (
                  <div className="pt-1 text-[10.5px] text-[#8A6738] font-medium">
                    Zonă prioritară de prospectare: deficit de {selectedOpportunityZone.gapScore}{" "}
                    {selectedOpportunityZone.gapScore === 1 ? "ofertă" : "oferte"} față de cererea
                    activă.
                  </div>
                ) : (
                  <div className="pt-1 text-[10.5px] text-emerald-700 font-medium">
                    Ofertă echilibrată față de cererea curentă din această zonă.
                  </div>
                )}
              </div>

              <div className="px-3 py-1.5 bg-gray-50/50 border-b border-gray-100 text-[10px] font-semibold text-gray-500 shrink-0">
                Cereri care caută în {selectedOpportunityZone.zoneLabel} ({cereriInSelectedZone.length})
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
                {cereriInSelectedZone.length === 0 ? (
                  <div className="p-4 text-[11px] text-gray-400 text-center">
                    Nicio cerere activă nu vizează direct această zonă.
                  </div>
                ) : (
                  cereriInSelectedZone.map((c) => (
                    <div key={c.id} className="px-3 py-2.5 hover:bg-gray-50/70 transition-colors">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenRecord?.(c.id)}
                          className="table-id-badge-interactive cursor-pointer"
                        >
                          <ClipboardList size={10} className="text-gray-400" />
                          <span>{c.code}</span>
                        </button>
                        <span className="text-[10.5px] font-semibold text-[#051D35] tabular-nums">
                          {formatCardPriceWithEuro(c.price, "Buget nespecificat")}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenRecord?.(c.id)}
                        className="mt-1 block w-full text-left font-title text-[11.5px] font-semibold text-gray-900 hover:text-[#051D35] line-clamp-1 cursor-pointer"
                      >
                        {c.title}
                      </button>
                      <div className="mt-0.5 text-[10.5px] text-gray-500 flex items-center gap-2">
                        <span className="truncate">{c.clientName}</span>
                        <span>·</span>
                        <span className="tabular-nums shrink-0">{c.eligibleCount} potriviri</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-3 py-2 bg-gray-50/80 border-b border-gray-100 flex items-center justify-between gap-2 shrink-0">
                <span className="text-[11px] font-semibold text-[#051D35]">
                  Radar Cerere vs. Ofertă ({opportunityZones.length} zone)
                </span>
                {onCloseDrawer && (
                  <button
                    type="button"
                    onClick={onCloseDrawer}
                    className="h-6 w-6 rounded-md text-gray-500 hover:bg-gray-200/60 inline-flex items-center justify-center cursor-pointer"
                    aria-label="Ascunde panoul"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
                {opportunityZones.map((zone) => {
                  const isHotspot = zone.gapScore > 0;
                  return (
                    <button
                      key={zone.zoneKey}
                      type="button"
                      onClick={() => onSelectOpportunityZone(zone.zoneKey)}
                      className="w-full px-3 py-2.5 text-left hover:bg-gray-50/80 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-semibold text-[#051D35] truncate">
                          {zone.zoneLabel}
                        </div>
                        <div className="text-[10.5px] text-gray-500 tabular-nums">
                          {zone.cereriCount} cereri · {zone.propertiesCount} oferte
                        </div>
                      </div>
                      <span
                        className={`text-[10.5px] font-semibold tabular-nums shrink-0 ${
                          isHotspot ? "text-[#8A6738]" : "text-emerald-700"
                        }`}
                      >
                        {isHotspot ? `Deficit +${zone.gapScore}` : "Acoperit"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )
        ) : selectedNearMiss ? (
          /* Mode A: Deal-Stretcher Near-Miss Focus */
          <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
            <div className="px-3 py-2 bg-amber-50/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Compass size={13} className="text-amber-700 shrink-0" />
                <span className="text-[11px] font-semibold text-amber-900 truncate">
                  {getNearMissHeading(selectedNearMiss.nearMissReason)}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="h-6 px-1.5 rounded-md text-[10.5px] text-amber-900 hover:bg-amber-100/80 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Lista</span>
                </button>
                {onCloseDrawer && (
                  <button
                    type="button"
                    onClick={onCloseDrawer}
                    className="h-6 w-6 rounded-md text-amber-900 hover:bg-amber-100/80 inline-flex items-center justify-center cursor-pointer"
                    aria-label="Ascunde panoul"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>

            <div className="p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onOpenRecord?.(selectedNearMiss.property.id)}
                      className="table-id-badge-interactive cursor-pointer"
                    >
                      <Building2 size={10} className="text-gray-400" />
                      <span>{selectedNearMiss.property.code}</span>
                    </button>
                    <span className="text-[10.5px] font-semibold text-amber-800 tabular-nums">
                      {formatNearMissDeltaText({
                        distanceMeters: selectedNearMiss.distanceToTargetMeters,
                        budgetDeltaEur: selectedNearMiss.budgetDeltaEur,
                        budgetDeltaPercent: selectedNearMiss.budgetDeltaPercent,
                      })}
                    </span>
                  </div>
                  <div className="font-title text-[12px] font-semibold text-gray-900 leading-snug line-clamp-2">
                    {selectedNearMiss.property.title}
                  </div>
                  <div className="mt-1 text-[11px] text-gray-600 flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#051D35] tabular-nums">
                      {formatCardPriceWithEuro(selectedNearMiss.property.price, "La cerere")}
                    </span>
                    {selectedNearMiss.property.zone && (
                      <span className="inline-flex items-center gap-0.5 text-gray-500">
                        <MapPin size={10} className="text-[#BE9662]" />
                        {selectedNearMiss.property.zone}
                      </span>
                    )}
                  </div>
                </div>
                <span
                  className={`text-[12px] font-semibold tabular-nums shrink-0 ${getScoreToneClass(
                    selectedNearMiss.evaluation.overallScore
                  )}`}
                >
                  ~{formatScore(selectedNearMiss.evaluation.overallScore)}
                </span>
              </div>

              <div className="pt-2 border-t border-gray-100 space-y-1">
                <div className="text-[10.5px] font-semibold text-gray-500">Pentru cererea</div>
                <button
                  type="button"
                  onClick={() => onOpenRecord?.(selectedNearMiss.cerere.id)}
                  className="text-[11.5px] font-semibold text-[#051D35] hover:underline truncate block w-full text-left cursor-pointer"
                >
                  {selectedNearMiss.cerere.code} — {selectedNearMiss.cerere.title}
                </button>
                <div className="text-[10.5px] text-gray-500">
                  Zone cerute: <strong className="text-gray-700">{selectedNearMiss.cerere.zone || "—"}</strong>
                  {" · "}
                  Buget:{" "}
                  <strong className="text-gray-700 tabular-nums">
                    {formatCardPriceWithEuro(selectedNearMiss.cerere.price, "—")}
                  </strong>
                </div>
                <div className="text-[10.5px] text-amber-800 pt-0.5">
                  {getNearMissExplanation(selectedNearMiss.nearMissReason)}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenRecord?.(selectedNearMiss.cerere.id)}
                  className="h-7 px-2.5 rounded-lg border border-gray-200 bg-white text-[11px] font-medium text-[#051D35] hover:bg-gray-50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ClipboardList size={11} className="text-[#BE9662]" />
                  <span>Fișă cerere</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenRecord?.(selectedNearMiss.property.id)}
                  className="h-7 px-2.5 rounded-lg bg-[#051D35] text-white text-[11px] font-medium hover:bg-[#0b2a4a] inline-flex items-center gap-1 cursor-pointer"
                >
                  <ExternalLink size={11} />
                  <span>Deschide proprietatea</span>
                </button>
              </div>
            </div>
          </div>
        ) : selectedPropertyGroup ? (
          /* Mode B: Selected Property Pin -> Reverse Perspective */
          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-3 py-2 bg-gray-50/80 border-b border-gray-100 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => onOpenRecord?.(selectedPropertyGroup.property.id)}
                  className="table-id-badge-interactive cursor-pointer shrink-0"
                  title="Deschide fișa proprietății"
                >
                  <Building2 size={10} className="text-gray-400" />
                  <span>{selectedPropertyGroup.property.code}</span>
                </button>
                <span className="text-[10px] text-gray-500 truncate">
                  {getPrecisionLabel(selectedPropertyGroup.position.precision)}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleRouteProperty(selectedPropertyGroup.property.id)}
                  className={`h-6 px-2 rounded-md text-[10.5px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    routePropertyIds.includes(selectedPropertyGroup.property.id)
                      ? "bg-[#051D35] text-white"
                      : "border border-gray-200 bg-white text-[#051D35] hover:bg-gray-100"
                  }`}
                  title="Include proprietatea în traseul de vizionări"
                >
                  <Navigation size={10} className="text-[#BE9662]" />
                  <span>
                    {routePropertyIds.includes(selectedPropertyGroup.property.id)
                      ? `#${routePropertyIds.indexOf(selectedPropertyGroup.property.id) + 1}`
                      : "+ Traseu"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="h-6 px-1.5 rounded-md text-[10.5px] text-gray-600 hover:bg-gray-200/60 inline-flex items-center cursor-pointer"
                  title="Înapoi la lista completă"
                >
                  <span>Toate</span>
                </button>
                {onCloseDrawer && (
                  <button
                    type="button"
                    onClick={onCloseDrawer}
                    className="h-6 w-6 rounded-md text-gray-500 hover:bg-gray-200/60 inline-flex items-center justify-center cursor-pointer"
                    aria-label="Ascunde panoul"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>

            {/* Selected Property Header */}
            <div className="px-3 py-2.5 border-b border-gray-100 bg-white shrink-0">
              <button
                type="button"
                onClick={() => onOpenRecord?.(selectedPropertyGroup.property.id)}
                className="block w-full text-left font-title text-[12px] font-semibold text-gray-900 hover:text-[#051D35] leading-snug line-clamp-2 cursor-pointer"
              >
                {selectedPropertyGroup.property.title}
              </button>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-gray-600">
                <span className="font-semibold text-[#051D35] tabular-nums">
                  {formatCardPriceWithEuro(selectedPropertyGroup.property.price, "La cerere")}
                </span>
                {selectedPropertyGroup.property.zone && (
                  <span className="inline-flex items-center gap-0.5 text-gray-500">
                    <MapPin size={10} className="text-[#BE9662]" />
                    {selectedPropertyGroup.property.zone}
                  </span>
                )}
                {selectedPropertyGroup.property.rooms && (
                  <span>{selectedPropertyGroup.property.rooms}</span>
                )}
              </div>
              {selectedPropMetro && (
                <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] text-gray-600 tabular-nums">
                  <TrainFront size={11} className="text-[#BE9662]" />
                  <span>
                    Metrou {selectedPropMetro.station.name} ({selectedPropMetro.station.lines.join("/")}) ·{" "}
                    <strong className="text-[#051D35]">{selectedPropMetro.walkMinutes} min</strong> pe jos
                  </span>
                </div>
              )}
            </div>

            <div className="px-3 py-1.5 bg-gray-50/50 border-b border-gray-100 text-[10.5px] font-semibold text-gray-500 shrink-0">
              Cereri compatibile ({selectedPropertyGroup.matches.length})
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
              {selectedPropertyGroup.matches.map((match) => {
                const phone = cleanPhone(match.cerere.clientPhone);
                return (
                  <div
                    key={match.matchKey}
                    className="p-3 space-y-2 hover:bg-gray-50/50 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <button
                            type="button"
                            onClick={() => onOpenRecord?.(match.cerere.id)}
                            className="table-id-badge-interactive cursor-pointer"
                          >
                            <ClipboardList size={10} className="text-gray-400" />
                            <span>{match.cerere.code}</span>
                          </button>
                          <span className="text-[10px] text-gray-400 tabular-nums">
                            {match.evaluation.totalMatchedAttributes}/
                            {match.evaluation.totalFilledAttributes} atr.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenRecord?.(match.cerere.id)}
                          className="block w-full text-left font-title text-[11.5px] font-semibold text-gray-900 hover:text-[#051D35] leading-snug line-clamp-2 cursor-pointer"
                        >
                          {match.cerere.title}
                        </button>
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-gray-600">
                          <span className="inline-flex items-center gap-1 truncate">
                            <User size={10} className="text-[#BE9662] shrink-0" />
                            <span className="truncate">{match.cerere.clientName}</span>
                          </span>
                          {phone && (
                            <span className="inline-flex items-center gap-1 shrink-0">
                              <a
                                href={buildTelHref(phone)}
                                className="text-gray-500 hover:text-[#051D35]"
                                title={`Apelează ${phone}`}
                              >
                                <Phone size={11} />
                              </a>
                              <a
                                href={buildWhatsAppBusinessHref(phone)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[10px] font-medium text-emerald-700 hover:underline"
                                title={`WhatsApp ${phone}`}
                              >
                                WA
                              </a>
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        className={`text-[12px] font-semibold tabular-nums shrink-0 ${getScoreToneClass(
                          match.evaluation.overallScore
                        )}`}
                      >
                        {formatScore(match.evaluation.overallScore)}
                      </span>
                    </div>

                    <div className="flex items-center justify-end">
                      {renderWorkflowActions(match)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* Mode C: Synchronized Compact Match List */
          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-3 py-2 bg-gray-50/80 border-b border-gray-100 flex items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] font-semibold text-[#051D35] tabular-nums">
                Potriviri pe hartă ({visibleMatches.length})
              </span>
              {onCloseDrawer && (
                <button
                  type="button"
                  onClick={onCloseDrawer}
                  className="h-6 w-6 rounded-md text-gray-500 hover:bg-gray-200/60 inline-flex items-center justify-center cursor-pointer"
                  aria-label="Ascunde panoul"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
              {visibleMatches.length === 0 ? (
                <div className="p-4 text-[11px] text-gray-500 text-center">
                  Nicio potrivire exactă în filtrul curent. Folosește bara de extindere zonă/buget
                  de jos sau comută pe lens-ul Cerere vs. Ofertă.
                </div>
              ) : (
                visibleMatches.map((match) => {
                  const isHovered = hoveredPropertyId === match.propertyId;
                  const routeIndex = routePropertyIds.indexOf(match.propertyId);
                  return (
                    <div
                      key={match.matchKey}
                      onMouseEnter={() => onHoverProperty(match.propertyId)}
                      onMouseLeave={() => onHoverProperty(null)}
                      onClick={() => onSelectProperty(match.propertyId)}
                      className={`px-3 py-2.5 cursor-pointer transition-colors ${
                        isHovered ? "bg-gray-50" : "bg-white hover:bg-gray-50/70"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                            <span className="table-id-badge text-[10px]">{match.cerere.code}</span>
                            <span className="text-[10px] text-gray-300">↔</span>
                            <span className="table-id-badge text-[10px]">{match.property.code}</span>
                            {match.property.zone && (
                              <span className="text-[10px] text-gray-500 truncate max-w-[115px]">
                                {match.property.zone}
                              </span>
                            )}
                          </div>
                          <div className="font-title text-[11.5px] font-semibold text-gray-900 leading-snug line-clamp-1">
                            {match.property.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-[10.5px] text-gray-500 truncate">
                            <span className="inline-flex items-center gap-1 truncate">
                              <User size={10} className="text-[#BE9662] shrink-0" />
                              <span className="truncate">{match.cerere.clientName}</span>
                            </span>
                            <span className="font-semibold text-[#051D35] tabular-nums shrink-0">
                              {formatCardPriceWithEuro(match.property.price, "La cerere")}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span
                            className={`text-[12px] font-semibold tabular-nums leading-tight ${getScoreToneClass(
                              match.evaluation.overallScore
                            )}`}
                          >
                            {formatScore(match.evaluation.overallScore)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleRouteProperty(match.propertyId);
                            }}
                            className={`h-5 px-1.5 rounded text-[9.5px] font-medium inline-flex items-center gap-0.5 transition-colors cursor-pointer ${
                              routeIndex >= 0
                                ? "bg-[#051D35] text-white"
                                : "border border-gray-200 bg-white text-gray-600 hover:text-[#051D35]"
                            }`}
                            title="Adaugă în traseul de vizionări"
                          >
                            <Navigation size={9} className="text-[#BE9662]" />
                            <span>{routeIndex >= 0 ? `#${routeIndex + 1}` : "Traseu"}</span>
                          </button>
                        </div>
                      </div>

                      <div className="mt-2 flex items-center justify-end">
                        {renderWorkflowActions(match)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
);

MolMatchingRadarPanel.displayName = "MolMatchingRadarPanel";
