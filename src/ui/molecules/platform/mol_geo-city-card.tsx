import React from "react";
import { AlertTriangle, Building2, Bus, Database, Layers, MapPin, Sparkles } from "lucide-react";
import {
  formatGeoDataSize,
  type ConfiguredH3CitySummary,
} from "../../../core/geo/typ_h3-grid";

export interface MolGeoCityCardProps {
  city: ConfiguredH3CitySummary;
  onSelect: (cityName: string) => void;
}

/**
 * City Map Card rendered on the first screen of Super Admin > Hartă Zone & H3.
 * Matches the visual grammar of CRM Cereri cards (`LeadCard`):
 *  - Header: City ID badge only (no right-side tag)
 *  - Body: City title + Administrativ (N), Transport (N), Puncte de interes (N)
 *  - Footer: Total serialized data size (B / KB / MB)
 */
export const MolGeoCityCard: React.FC<MolGeoCityCardProps> = React.memo(
  ({ city, onSelect }) => {
    const formattedSize = formatGeoDataSize(city.dataSizeBytes);

    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(city.cityName)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(city.cityName);
          }
        }}
        className="bg-white rounded-xl border border-gray-200 hover:border-brand-gold/50 hover:shadow-md hover:-translate-y-[1px] transition-all duration-150 cursor-pointer group h-full flex flex-col overflow-hidden shadow-xs text-left focus:outline-none focus:ring-2 focus:ring-brand-gold/40"
      >
        {/* Header — City ID only (right-side tag removed per spec) */}
        <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
          <span className="table-id-badge-interactive">
            <MapPin size={11} className="text-gray-400 shrink-0" />
            <span>{city.cityId}</span>
          </span>
        </div>

        {/* Body — City Title & 3 Parent Group Element Counts */}
        <div className="p-4 flex-1 flex flex-col justify-start gap-2.5 bg-white group-hover:bg-gray-50/30 transition-colors">
          <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-gray-900 group-hover:text-brand-navy transition-colors leading-snug truncate">
            {city.cityName}
          </h3>

          <div className="space-y-1.5 text-[13px] sm:text-[11px] text-gray-700">
            <div className="flex items-center gap-2 min-w-0">
              <Layers size={12} className="text-brand-gold shrink-0" />
              <span className="truncate font-medium">
                Administrativ{" "}
                <span className="text-gray-500 font-semibold tabular-nums">
                  ({city.adminCount})
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2 min-w-0">
              <Bus size={12} className="text-brand-gold shrink-0" />
              <span className="truncate font-medium">
                Transport{" "}
                <span className="text-gray-500 font-semibold tabular-nums">
                  ({city.transportCount})
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2 min-w-0">
              <Sparkles size={12} className="text-brand-gold shrink-0" />
              <span className="truncate font-medium">
                Puncte de interes{" "}
                <span className="text-gray-500 font-semibold tabular-nums">
                  ({city.poiCount})
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle size={12} className="text-brand-gold shrink-0" />
              <span className="truncate font-medium">
                Risc seismic{" "}
                <span className="text-gray-500 font-semibold tabular-nums">
                  ({city.seismicRiskCount ?? 0})
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2 min-w-0">
              <Building2 size={12} className="text-brand-gold shrink-0" />
              <span className="truncate font-medium">
                Regim înălțime{" "}
                <span className="text-gray-500 font-semibold tabular-nums">
                  ({city.heightRegimeCount ?? 0})
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Footer — Serialized Data Size */}
        <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between gap-2 text-[13px] sm:text-[11px] text-gray-500 font-medium select-none">
          <span className="flex items-center gap-1.5">
            <Database size={11} className="text-gray-400 shrink-0" />
            <span>Dimensiune date</span>
          </span>
          <span className="text-gray-700 font-semibold tabular-nums">
            {formattedSize}
          </span>
        </div>
      </div>
    );
  }
);

MolGeoCityCard.displayName = "MolGeoCityCard";
