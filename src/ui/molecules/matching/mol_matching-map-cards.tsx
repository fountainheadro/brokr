import React, { useEffect, useState } from "react";
import {
  Briefcase,
  Building2,
  ClipboardList,
  ExternalLink,
  Eye,
  GitCompareArrows,
  MapPin,
  User,
  X,
} from "lucide-react";
import type { ResolvedPropertyMapPosition } from "../../../core/matching/cfg_matching-geo";
import {
  formatMatchingScorePercent,
  getMatchingScoreBand,
} from "../../../core/matching/cfg_matching-score-colors";
import {
  buildCererePriceRangeDisplay,
  sanitizeSafeMatchingMediaUrl,
} from "../../../core/matching/svc_matching-extractor";
import type {
  MatchingWorkspaceCerereSummary,
  MatchingWorkspaceMatchItem,
} from "../../../core/matching/typ_matching";
import { formatCardPriceWithEuro } from "../../../utils/leadPresentationUtils";
import { useEntityNavigation } from "../../../core/crm/ctx_entity-navigation";

export interface MolMatchingMapCerereCardProps {
  matchingCode: string;
  cerere: MatchingWorkspaceCerereSummary;
  bestScore: number | null;
  matchedPropertiesCount: number;
  onDismiss: () => void;
  onOpenRecord?: (recordId: string) => void;
  onOpenDetails?: (cerereId: string) => void;
}

/**
 * Compact bottom-left Cerere card shown on the Matching map when a Cerere pin is clicked.
 */
export const MolMatchingMapCerereCard: React.FC<MolMatchingMapCerereCardProps> = React.memo(
  ({
    matchingCode,
    cerere,
    bestScore,
    matchedPropertiesCount,
    onDismiss,
    onOpenRecord,
    onOpenDetails,
  }) => {
    const entityNav = useEntityNavigation();
    const scoreBand = getMatchingScoreBand(bestScore);
    const cerereCodeClean = (cerere.code || "").replace(/^#+/, "");
    const priceDisplay =
      cerere.priceRange ||
      buildCererePriceRangeDisplay({
        priceMin: cerere.priceMin,
        priceMax: cerere.priceMax,
        directPrice: cerere.price,
      });
    const clientLabel =
      cerere.clientName && cerere.clientName !== "Client nespecificat" ? cerere.clientName : "";
    const zoneLabel =
      (Array.isArray(cerere.zoneList) && cerere.zoneList.length > 0
        ? cerere.zoneList.join(", ")
        : cerere.zone) || cerere.city;

    return (
      <div className="w-[calc(100%-24px)] sm:w-[320px] rounded-xl bg-white/97 backdrop-blur-sm border border-gray-200/90 shadow-lg overflow-hidden pointer-events-auto">
        {/* Top Meta Strip: RM/SM ID + Cerere ID + Best Score % + Close */}
        <div className="px-2.5 py-2 bg-gray-50/90 border-b border-gray-100 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="table-id-badge shrink-0" title={`ID Matching ${matchingCode}`}>
              <GitCompareArrows size={10} className="text-gray-400 shrink-0" />
              <span>{matchingCode}</span>
            </span>
            {cerereCodeClean && (
              <span className="table-id-badge shrink-0" title={`ID Cerere ${cerereCodeClean}`}>
                <ClipboardList size={10} className="text-gray-400 shrink-0" />
                <span>{cerereCodeClean}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[13px] sm:text-[10.5px] font-semibold tabular-nums leading-none ${scoreBand.badgeClass}`}
              title={`Cea mai bună potrivire: ${formatMatchingScorePercent(bestScore)}`}
            >
              {formatMatchingScorePercent(bestScore)}
            </span>
            <button
              type="button"
              onClick={onDismiss}
              className="w-5 h-5 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 inline-flex items-center justify-center cursor-pointer"
              aria-label="Închide cardul cererii"
            >
              <X size={11} />
            </button>
          </div>
        </div>

        {/* Cerere Body */}
        <div className="p-2.5 space-y-1.5">
          <button
            type="button"
            onClick={() => (onOpenDetails ? onOpenDetails(cerere.id) : onOpenRecord?.(cerere.id))}
            className="block w-full text-left font-title text-[14px] sm:text-[12px] font-semibold text-gray-900 hover:text-brand-navy leading-snug line-clamp-2 cursor-pointer"
            title={cerere.title}
          >
            {cerere.title}
          </button>

          <div className="text-[14px] sm:text-[12px] font-semibold text-brand-navy tabular-nums leading-snug">
            {priceDisplay}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] sm:text-[11px] text-gray-600">
            {clientLabel && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (entityNav.isAvailable) {
                    entityNav.openContact({
                      id: cerere.contactId,
                      name: clientLabel,
                      phone: cerere.clientPhone,
                      recordId: cerere.id,
                      recordCode: cerere.code,
                      roleHint: "cerere",
                    });
                  }
                }}
                title={`Contact: ${clientLabel}`}
                className="inline-flex items-center gap-1 min-w-0 max-w-[140px] hover:text-brand-navy hover:underline cursor-pointer text-left"
              >
                <User size={10} className="text-brand-gold shrink-0" />
                <span className="truncate">{clientLabel}</span>
              </button>
            )}
            {cerere.agentName && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (entityNav.isAvailable) {
                    entityNav.openStaff({
                      id: cerere.agentId,
                      name: cerere.agentName,
                      recordId: cerere.id,
                    });
                  }
                }}
                title={`Agent: ${cerere.agentName}`}
                className="inline-flex items-center gap-1 min-w-0 max-w-[140px] hover:text-brand-navy hover:underline cursor-pointer text-left"
              >
                <Briefcase size={10} className="text-brand-gold shrink-0" />
                <span className="truncate">{cerere.agentName}</span>
              </button>
            )}
          </div>

          {zoneLabel && (
            <div className="text-[13px] sm:text-[10.5px] text-gray-500 flex items-center gap-1 truncate">
              <MapPin size={10} className="text-brand-gold shrink-0" />
              <span className="truncate">{zoneLabel}</span>
            </div>
          )}

          <div className="text-[13px] sm:text-[10.5px] text-gray-500 tabular-nums pt-0.5">
            <span className="font-semibold text-brand-navy">{matchedPropertiesCount}</span>{" "}
            {matchedPropertiesCount === 1
              ? "proprietate potrivită pe hartă"
              : "proprietăți potrivite pe hartă"}
          </div>
        </div>

        {/* Compact Footer Actions */}
        <div className="px-2.5 py-1.5 bg-gray-50/90 border-t border-gray-100 flex items-center justify-end gap-1.5">
          {onOpenRecord && (
            <button
              type="button"
              onClick={() => onOpenRecord(cerere.id)}
              className="h-6 px-2 rounded-md border border-gray-200 bg-white text-brand-navy text-[13px] sm:text-[10.5px] font-medium hover:bg-gray-100 transition-colors inline-flex items-center gap-1 cursor-pointer"
            >
              <ClipboardList size={10} />
              <span>Fișă cerere</span>
            </button>
          )}
          {onOpenDetails && (
            <button
              type="button"
              onClick={() => onOpenDetails(cerere.id)}
              className="h-6 px-2.5 rounded-md bg-brand-navy text-white text-[13px] sm:text-[10.5px] font-medium hover:bg-brand-navy-hover transition-colors inline-flex items-center gap-1 cursor-pointer"
            >
              <Eye size={10} />
              <span>Detalii matching</span>
            </button>
          )}
        </div>
      </div>
    );
  }
);

MolMatchingMapCerereCard.displayName = "MolMatchingMapCerereCard";

export interface MolMatchingMapPropertyCardProps {
  match: MatchingWorkspaceMatchItem;
  position: ResolvedPropertyMapPosition;
  onDismiss: () => void;
  onOpenRecord?: (recordId: string) => void;
}

/**
 * Compact bottom-right Property card shown on the Matching map when a matched Property pin is clicked.
 */
export const MolMatchingMapPropertyCard: React.FC<MolMatchingMapPropertyCardProps> = React.memo(
  ({ match, position, onDismiss, onOpenRecord }) => {
    const [thumbFailed, setThumbFailed] = useState(false);
    const { property, evaluation } = match;
    const scoreBand = getMatchingScoreBand(evaluation.overallScore);
    const propCodeClean = (property.code || "").replace(/^#+/, "");
    const safeThumb = sanitizeSafeMatchingMediaUrl(property.coverThumbUrl);

    useEffect(() => {
      setThumbFailed(false);
    }, [property.id, safeThumb]);

    const specs = [
      property.rooms,
      property.usefulArea ? `${property.usefulArea} mp` : "",
      property.floor ? `Et. ${property.floor}` : "",
    ].filter(Boolean);

    const streetLine = [
      property.strada,
      property.numar ? `nr. ${property.numar}` : "",
      property.bloc ? `bl. ${property.bloc}` : "",
    ]
      .filter(Boolean)
      .join(" ");

    const locationText = streetLine
      ? `${streetLine}${property.zone ? `, ${property.zone}` : ""}`
      : property.zone || property.city || "";

    return (
      <div className="w-[calc(100%-24px)] sm:w-[320px] rounded-xl bg-white/97 backdrop-blur-sm border border-gray-200/90 shadow-lg overflow-hidden pointer-events-auto">
        {/* Top Meta Strip: Property ID + Match Score % + Close */}
        <div className="px-2.5 py-2 bg-gray-50/90 border-b border-gray-100 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="table-id-badge shrink-0" title={`ID Proprietate ${propCodeClean}`}>
              <Building2 size={10} className="text-gray-400 shrink-0" />
              <span>{propCodeClean || "Proprietate"}</span>
            </span>
            <span className="text-[12px] sm:text-[10px] text-gray-500 tabular-nums truncate">
              {evaluation.totalMatchedAttributes}/{evaluation.totalFilledAttributes} atr.
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[13px] sm:text-[10.5px] font-semibold tabular-nums leading-none ${scoreBand.badgeClass}`}
              title={`Potrivire cu cererea: ${formatMatchingScorePercent(evaluation.overallScore)}`}
            >
              {formatMatchingScorePercent(evaluation.overallScore)}
            </span>
            <button
              type="button"
              onClick={onDismiss}
              className="w-5 h-5 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 inline-flex items-center justify-center cursor-pointer"
              aria-label="Închide cardul proprietății"
            >
              <X size={11} />
            </button>
          </div>
        </div>

        {/* Property Body */}
        <div className="flex gap-2.5 p-2.5">
          <div className="hidden md:flex w-[72px] h-[72px] rounded-lg bg-brand-navy/5 border border-gray-100 shrink-0 overflow-hidden items-center justify-center">
            {safeThumb && !thumbFailed ? (
              <img
                src={safeThumb}
                alt={property.title}
                referrerPolicy="no-referrer"
                onError={() => setThumbFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Building2 size={20} className="text-brand-gold" />
            )}
          </div>

          <div className="min-w-0 flex-1 flex flex-col justify-between">
            <button
              type="button"
              onClick={() => onOpenRecord?.(property.id)}
              className="block w-full text-left font-title text-[14px] sm:text-[12px] font-semibold text-gray-900 hover:text-brand-navy leading-snug line-clamp-2 cursor-pointer"
              title={property.title}
            >
              {property.title}
            </button>

            <div className="mt-1 flex items-center gap-1.5 text-[13px] sm:text-[11px] text-gray-600 truncate">
              <span className="font-semibold text-brand-navy tabular-nums shrink-0">
                {formatCardPriceWithEuro(property.price, "La cerere")}
              </span>
              {specs.length > 0 && (
                <>
                  <span className="text-gray-300">·</span>
                  <span className="truncate text-[13px] sm:text-[10.5px] text-gray-500">{specs.join(" · ")}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {locationText && (
          <div className="px-2.5 pb-2 text-[13px] sm:text-[10.5px] text-gray-500 flex items-center gap-1 truncate">
            <MapPin size={10} className="text-brand-gold shrink-0" />
            <span className="truncate">{locationText}</span>
            {position.precision !== "exact" && (
              <span className="text-[12px] sm:text-[10px] text-amber-700 shrink-0">· zonă estimată</span>
            )}
          </div>
        )}

        {/* Compact Footer Actions */}
        {onOpenRecord && (
          <div className="px-2.5 py-1.5 bg-gray-50/90 border-t border-gray-100 flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => onOpenRecord(property.id)}
              className="h-6 px-2.5 rounded-md bg-brand-navy text-white text-[13px] sm:text-[10.5px] font-medium hover:bg-brand-navy-hover transition-colors inline-flex items-center gap-1 cursor-pointer"
            >
              <ExternalLink size={10} />
              <span>Deschide</span>
            </button>
          </div>
        )}
      </div>
    );
  }
);

MolMatchingMapPropertyCard.displayName = "MolMatchingMapPropertyCard";
