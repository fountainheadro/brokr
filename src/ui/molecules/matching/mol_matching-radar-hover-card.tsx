import React, { useState } from "react";
import { Building2, Eye, MapPin, Navigation, TrainFront, X } from "lucide-react";
import { findNearestMetroStation } from "../../../core/matching/cfg_matching-metro";
import { sanitizeSafeMatchingMediaUrl } from "../../../core/matching/svc_matching-extractor";
import { formatCardPriceWithEuro } from "../../../utils/leadPresentationUtils";
import type { RadarPropertyGroup } from "./mol_matching-radar-panel";

export interface MolMatchingRadarHoverCardProps {
  group: RadarPropertyGroup;
  routeStopIndex: number;
  onToggleRoute: (propertyId: string) => void;
  onOpenInspector: (propertyId: string) => void;
  onDismiss: () => void;
}

function formatScore(score: number | null): string {
  if (score === null || Number.isNaN(score)) return "N/A";
  const rounded = Math.round(score);
  return `${rounded}%`;
}

function getScoreTone(score: number | null): string {
  if (score === null) return "text-gray-500";
  if (score >= 85) return "text-emerald-700";
  if (score >= 65) return "text-brand-navy";
  return "text-amber-700";
}

/**
 * Compact floating micro-preview card shown directly on the Match Radar canvas
 * when hovering or focusing a property pin — eliminates eye-jumping to the side drawer.
 */
export const MolMatchingRadarHoverCard: React.FC<MolMatchingRadarHoverCardProps> = React.memo(
  ({ group, routeStopIndex, onToggleRoute, onOpenInspector, onDismiss }) => {
    const [imgFailed, setImgFailed] = useState(false);
    const primaryMatch = group.matches[0];
    const safeThumb = sanitizeSafeMatchingMediaUrl(group.property.coverThumbUrl);
    const nearestMetro = findNearestMetroStation(group.position);

    const topMismatch = primaryMatch?.evaluation.attributeDetails.find(
      (a) => a.outcome === "mismatched"
    );

    const specParts = [
      group.property.rooms,
      group.property.usefulArea ? `${group.property.usefulArea} mp` : "",
      group.property.floor ? `Et. ${group.property.floor}` : "",
    ].filter(Boolean);

    return (
      <div className="w-[292px] sm:w-[320px] rounded-xl bg-white/97 backdrop-blur-sm border border-gray-200/90 shadow-lg overflow-hidden pointer-events-auto">
        <div className="flex gap-2.5 p-2.5">
          {/* Thumbnail with clean architectural fallback */}
          <div className="w-[74px] h-[74px] rounded-lg bg-brand-navy/5 border border-gray-100 shrink-0 overflow-hidden flex items-center justify-center">
            {safeThumb && !imgFailed ? (
              <img
                src={safeThumb}
                alt={group.property.title}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Building2 size={20} className="text-brand-gold" />
            )}
          </div>

          {/* Core Property & Match Info */}
          <div className="min-w-0 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10.5px] font-semibold text-gray-500 tabular-nums truncate">
                  {group.property.code}
                  {group.matches.length > 1 ? ` · ${group.matches.length} cereri` : ""}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={`text-[12px] font-semibold tabular-nums ${getScoreTone(group.bestScore)}`}>
                    {formatScore(group.bestScore)}
                  </span>
                  <button
                    type="button"
                    onClick={onDismiss}
                    className="w-5 h-5 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 inline-flex items-center justify-center cursor-pointer"
                    aria-label="Închide previzualizarea"
                  >
                    <X size={11} />
                  </button>
                </div>
              </div>

              <div className="mt-0.5 font-title text-[12px] font-semibold text-gray-900 leading-snug line-clamp-2">
                {group.property.title}
              </div>
            </div>

            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-gray-600 truncate">
              <span className="font-semibold text-brand-navy tabular-nums shrink-0">
                {formatCardPriceWithEuro(group.property.price, "La cerere")}
              </span>
              {specParts.length > 0 && (
                <>
                  <span className="text-gray-300">·</span>
                  <span className="truncate text-[10.5px] text-gray-500">
                    {specParts.join(" · ")}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Spatial & Match Context Strip (unboxed clean metadata) */}
        <div className="px-2.5 pb-2 space-y-1 text-[10.5px] text-gray-500">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 truncate">
              <MapPin size={10} className="text-brand-gold shrink-0" />
              <span className="truncate">{group.property.zone || group.property.city || "—"}</span>
            </span>
            {nearestMetro && (
              <span className="inline-flex items-center gap-1 text-brand-navy font-medium tabular-nums shrink-0">
                <TrainFront size={10} className="text-brand-gold" />
                <span>
                  {nearestMetro.station.name} · {nearestMetro.walkMinutes} min
                </span>
              </span>
            )}
          </div>

          {topMismatch && (
            <div className="text-[10px] text-amber-800 truncate">
              Diferență principală: {topMismatch.attributeLabel}
            </div>
          )}
        </div>

        {/* Compact Footer Actions */}
        <div className="px-2.5 py-1.5 bg-gray-50/90 border-t border-gray-100 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onToggleRoute(group.property.id)}
            className={`h-6 px-2 rounded-md text-[10.5px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
              routeStopIndex >= 0
                ? "bg-brand-navy text-white"
                : "border border-gray-200 bg-white text-brand-navy hover:bg-gray-100"
            }`}
          >
            <Navigation size={10} className="text-brand-gold" />
            <span>{routeStopIndex >= 0 ? `Traseu #${routeStopIndex + 1}` : "+ Traseu"}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenInspector(group.property.id)}
            className="h-6 px-2.5 rounded-md bg-brand-navy text-white text-[10.5px] font-medium hover:bg-brand-navy-hover transition-colors inline-flex items-center gap-1 cursor-pointer"
          >
            <Eye size={10} />
            <span>
              {group.matches.length > 1
                ? `Vezi ${group.matches.length} cereri`
                : "Vezi potrivirea"}
            </span>
          </button>
        </div>
      </div>
    );
  }
);

MolMatchingRadarHoverCard.displayName = "MolMatchingRadarHoverCard";
