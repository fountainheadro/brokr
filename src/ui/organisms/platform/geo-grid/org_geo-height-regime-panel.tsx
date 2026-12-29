import React, { useMemo, useState } from "react";
import { Building2, Loader2, MapPin, Search, Square, Upload } from "lucide-react";
import type { SeismicGeocodeProgress } from "../../../../hooks/useGeoGridStudio";
import {
  SEISMIC_RISK_CATEGORY_META,
  type GeoSeismicBuildingItem,
} from "../../../../core/geo/typ_h3-grid";
import {
  formatHeightRegimeDisplay,
  getHeightBandForRegime,
  getHeightRegimeStories,
  HEIGHT_BAND_BY_ID,
  HEIGHT_BAND_META,
  type GeoHeightBandId,
} from "../../../../core/geo/utl_height-regime";
import { AtmButton } from "../../../atoms/common";

interface OrgGeoHeightRegimePanelProps {
  items: GeoSeismicBuildingItem[];
  activeSeismicId: string | null;
  visibleHeightBands: Record<GeoHeightBandId, boolean>;
  isGeocodingSeismic?: boolean;
  seismicGeocodeProgress?: SeismicGeocodeProgress | null;
  onSelectBuilding: (id: string) => void;
  onSelectHeightBandFilter: (band: "all" | GeoHeightBandId) => void;
  onGeocodeMissingSeismic?: (options?: { forceRetry?: boolean }) => void;
  onStopSeismicGeocoding?: () => void;
  onOpenSeismicImport?: () => void;
}

const SEISMIC_META_BY_ID = Object.fromEntries(
  SEISMIC_RISK_CATEGORY_META.map((m) => [m.id, m])
);

export const OrgGeoHeightRegimePanel: React.FC<OrgGeoHeightRegimePanelProps> = ({
  items,
  activeSeismicId,
  visibleHeightBands,
  isGeocodingSeismic = false,
  seismicGeocodeProgress = null,
  onSelectBuilding,
  onSelectHeightBandFilter,
  onGeocodeMissingSeismic,
  onStopSeismicGeocoding,
  onOpenSeismicImport,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedBandFilter, setSelectedBandFilter] = useState<"all" | GeoHeightBandId>("all");

  const buildingsWithHeight = useMemo(() => {
    const out: Array<{
      item: GeoSeismicBuildingItem;
      band: GeoHeightBandId;
      stories: number;
      formattedRegime: string;
    }> = [];
    for (const item of items) {
      if (!item.heightRegime) continue;
      const band = getHeightBandForRegime(item.heightRegime);
      const stories = getHeightRegimeStories(item.heightRegime);
      if (!band || stories === null) continue;
      out.push({
        item,
        band,
        stories,
        formattedRegime: formatHeightRegimeDisplay(item.heightRegime) || item.heightRegime,
      });
    }
    return out;
  }, [items]);

  const bandCounts = useMemo(() => {
    const counts: Record<GeoHeightBandId, number> = {
      h_11_plus: 0,
      h_8_10: 0,
      h_6_8: 0,
      h_4_6: 0,
      h_0_4: 0,
    };
    for (const row of buildingsWithHeight) {
      counts[row.band]++;
    }
    return counts;
  }, [buildingsWithHeight]);

  const geocodedCount = useMemo(
    () =>
      buildingsWithHeight.filter(
        ({ item }) => typeof item.lat === "number" && typeof item.lng === "number"
      ).length,
    [buildingsWithHeight]
  );

  const filteredBuildings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return buildingsWithHeight.filter(({ item, band, formattedRegime }) => {
      if (!visibleHeightBands[band]) return false;
      if (selectedBandFilter !== "all" && band !== selectedBandFilter) return false;
      if (!q) return true;
      const hay = [
        item.address,
        item.street,
        item.number,
        item.bloc,
        item.corp,
        item.sector,
        formattedRegime,
        item.yearBuilt,
        item.category,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [buildingsWithHeight, visibleHeightBands, selectedBandFilter, searchQuery]);

  const handleBandPillClick = (band: "all" | GeoHeightBandId) => {
    setSelectedBandFilter(band);
    onSelectHeightBandFilter(band);
  };

  return (
    <div className="space-y-3">
      {/* Legend & Summary */}
      <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Building2 size={13} className="text-brand-navy shrink-0" />
            <span className="text-[12px] sm:text-[11px] font-semibold text-gray-800 truncate">
              Regim înălțime clădiri
            </span>
          </div>
          <span className="text-[11px] sm:text-[10px] font-medium text-gray-500 tabular-nums shrink-0">
            {buildingsWithHeight.length} imobile
            {geocodedCount > 0 ? ` · ${geocodedCount} pe hartă` : ""}
          </span>
        </div>

        <p className="text-[11px] sm:text-[10px] text-gray-600 leading-relaxed">
          Punctele colorate pe hartă sunt generate automat din câmpul{" "}
          <span className="font-semibold text-gray-800">Regim de înălțime</span> al imobilelor
          importate în stratul <span className="font-semibold text-gray-800">Risc seismic</span>.
        </p>

        {/* 5 Color Tiers Filter Bar */}
        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          <button
            type="button"
            onClick={() => handleBandPillClick("all")}
            className={`px-2 py-1 rounded-md text-[11px] sm:text-[10px] font-medium border transition-colors cursor-pointer ${
              selectedBandFilter === "all"
                ? "bg-brand-navy text-white border-brand-navy"
                : "bg-white text-gray-700 border-gray-200 hover:bg-gray-100"
            }`}
          >
            Toate ({buildingsWithHeight.length})
          </button>

          {HEIGHT_BAND_META.map((band) => {
            const isSelected = selectedBandFilter === band.id;
            const isVisible = visibleHeightBands[band.id];
            return (
              <button
                key={band.id}
                type="button"
                onClick={() => handleBandPillClick(isSelected ? "all" : band.id)}
                title={band.description}
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] sm:text-[10px] font-medium border transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-gray-900 text-white border-gray-900"
                    : isVisible
                      ? "bg-white text-gray-700 border-gray-200 hover:bg-gray-100"
                      : "bg-gray-100 text-gray-400 border-gray-200 opacity-60"
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                  style={{ backgroundColor: band.color }}
                />
                <span>{band.shortLabel}</span>
                <span className="tabular-nums opacity-75">({bandCounts[band.id]})</span>
              </button>
            );
          })}
        </div>

        {buildingsWithHeight.length === 0 && onOpenSeismicImport && (
          <div className="pt-1">
            <AtmButton
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Upload size={12} />}
              onClick={onOpenSeismicImport}
              className="w-full justify-center"
            >
              Importă date imobile din stratul Risc seismic
            </AtmButton>
          </div>
        )}

        {buildingsWithHeight.length > 0 &&
          (isGeocodingSeismic || geocodedCount < buildingsWithHeight.length) && (
            <div className="pt-1.5 border-t border-gray-200/80 space-y-1.5">
              {isGeocodingSeismic && seismicGeocodeProgress ? (
                <>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-brand-navy flex items-center gap-1.5 min-w-0">
                      <Loader2 size={11} className="animate-spin text-brand-gold shrink-0" />
                      <span className="truncate">
                        Localizare pe hartă: {seismicGeocodeProgress.processed} /{" "}
                        {seismicGeocodeProgress.total}
                      </span>
                    </span>
                    {onStopSeismicGeocoding && (
                      <button
                        type="button"
                        onClick={onStopSeismicGeocoding}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-gray-200 hover:bg-gray-100 text-gray-700 text-[10px] font-semibold shrink-0 cursor-pointer"
                      >
                        <Square size={8} />
                        Oprește
                      </button>
                    )}
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-gray-200/70 overflow-hidden">
                    <div
                      className="h-full bg-brand-navy transition-all duration-300"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (seismicGeocodeProgress.processed /
                              Math.max(1, seismicGeocodeProgress.total)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </>
              ) : (
                onGeocodeMissingSeismic && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-gray-600">
                      {buildingsWithHeight.length - geocodedCount} fără coordonate pe hartă
                    </span>
                    <AtmButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      leftIcon={<MapPin size={11} />}
                      onClick={() => onGeocodeMissingSeismic({ forceRetry: true })}
                    >
                      Localizează pe hartă
                    </AtmButton>
                  </div>
                )
              )}
            </div>
          )}
      </div>

      {/* Search */}
      {buildingsWithHeight.length > 0 && (
        <div className="relative">
          <Search
            size={13}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Caută adresă, regim (ex. P+10E), bloc, sector..."
            className="w-full h-8 pl-8 pr-3 rounded-lg border border-gray-200 bg-white text-[12px] sm:text-[11px] text-gray-800 placeholder:text-gray-400 focus:outline-none focus:border-brand-navy"
          />
        </div>
      )}

      {/* Building Rows */}
      <div className="space-y-1.5">
        {filteredBuildings.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-200 bg-gray-50/40 px-3 py-6 text-center text-[12px] sm:text-[11px] text-gray-500">
            {buildingsWithHeight.length === 0
              ? "Nu există încă imobile cu regim de înălțime importat pentru acest oraș."
              : "Niciun imobil nu corespunde filtrului selectat."}
          </div>
        ) : (
          filteredBuildings.slice(0, 150).map(({ item, band, stories, formattedRegime }) => {
            const bandMeta = HEIGHT_BAND_BY_ID[band];
            const seismicMeta = SEISMIC_META_BY_ID[item.category];
            const isActive = activeSeismicId === item.id;
            const hasCoords = typeof item.lat === "number" && typeof item.lng === "number";
            return (
              <div
                key={item.id}
                onClick={() => onSelectBuilding(item.id)}
                className={`rounded-lg border px-2.5 py-2 transition-colors cursor-pointer ${
                  isActive
                    ? "border-brand-navy bg-blue-50/40"
                    : "border-gray-200 bg-white hover:bg-gray-50"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <span
                      className="mt-1 w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                      style={{ backgroundColor: bandMeta.color }}
                      title={bandMeta.label}
                    />
                    <div className="min-w-0">
                      <p className="text-[12px] sm:text-[11px] font-semibold text-gray-900 truncate">
                        {item.address}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-[10px] text-gray-500">
                        {item.bloc && <span>Bl. {item.bloc}</span>}
                        {item.corp && <span>Corp {item.corp}</span>}
                        {item.sector && <span>{item.sector}</span>}
                        {item.yearBuilt && <span>An {item.yearBuilt}</span>}
                        {item.apartments && <span>{item.apartments} ap.</span>}
                        {hasCoords && (
                          <span className="inline-flex items-center gap-0.5 text-emerald-700">
                            <MapPin size={9} />
                            Pin
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold tabular-nums ${bandMeta.badgeBgClass} ${bandMeta.badgeTextClass} ${bandMeta.badgeBorderClass}`}
                    >
                      {formattedRegime}
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] text-gray-400 tabular-nums">
                        {stories} et.
                      </span>
                      {seismicMeta && item.category !== "Necategorizat" && (
                        <span
                          className={`px-1 py-0.2 rounded border text-[9px] font-semibold ${seismicMeta.badgeBgClass} ${seismicMeta.badgeTextClass} ${seismicMeta.badgeBorderClass}`}
                        >
                          {seismicMeta.shortLabel}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}

        {filteredBuildings.length > 150 && (
          <p className="text-center text-[11px] sm:text-[10px] text-gray-400 pt-1">
            Se afișează primele 150 din {filteredBuildings.length} imobile. Folosește căutarea
            pentru a filtra lista.
          </p>
        )}
      </div>
    </div>
  );
};
