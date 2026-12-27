import React from "react";
import { CopyPlus, Eye, EyeOff, Layers, Trash2, X } from "lucide-react";
import {
  ADMIN_LAYER_META,
  getAdminLayerData,
  type CityH3Bundle,
  type GeoAdminLayerType,
} from "../../../core/geo/typ_h3-grid";
import { REFERENCE_IMAGE_OPACITY_STEPS } from "../../../core/geo/utl_leaflet-reference-image-overlay";

export interface GeoAdminOverlayState {
  sourceLayer: GeoAdminLayerType | null;
  /** `null` = all cells from sourceLayer; string = cells belonging only to a specific zoneId */
  sourceZoneId: string | null;
  opacityPct: number;
  visible: boolean;
}

interface MolGeoAdminOverlayPanelProps {
  bundle: CityH3Bundle;
  activeAdminLayer: GeoAdminLayerType;
  overlayState: GeoAdminOverlayState;
  isBucharest: boolean;
  onPatch: (patch: Partial<GeoAdminOverlayState>) => void;
  onClear: () => void;
  onCopyCellsAsUnnamed: (cells: string[], sourceLabel: string) => void;
  onClose: () => void;
}

/**
 * Floating control panel for overlaying another Administrative layer (Oraș, Sector, Cartier, Zonă)
 * in solid black with configurable opacity over the active map view, and optionally copying all
 * overlaid cells into the active layer as a new „Nedenumit” item.
 */
export const MolGeoAdminOverlayPanel: React.FC<MolGeoAdminOverlayPanelProps> = React.memo(
  ({
    bundle,
    activeAdminLayer,
    overlayState,
    isBucharest,
    onPatch,
    onClear,
    onCopyCellsAsUnnamed,
    onClose,
  }) => {
    const candidateLayers = ADMIN_LAYER_META.filter(
      (meta) => meta.id !== activeAdminLayer && (!meta.bucharestOnly || isBucharest)
    );

    const activeLayerLabel =
      ADMIN_LAYER_META.find((m) => m.id === activeAdminLayer)?.label || "Administrativ";

    const selectedLayerMeta = overlayState.sourceLayer
      ? ADMIN_LAYER_META.find((m) => m.id === overlayState.sourceLayer) || null
      : null;

    const selectedLayerData = overlayState.sourceLayer
      ? getAdminLayerData(bundle, overlayState.sourceLayer)
      : null;

    const allSourceCells = selectedLayerData ? Object.keys(selectedLayerData.cellZones) : [];

    const filteredCells = selectedLayerData
      ? overlayState.sourceZoneId
        ? Object.entries(selectedLayerData.cellZones)
            .filter(([, zId]) => zId === overlayState.sourceZoneId)
            .map(([cellId]) => cellId)
        : allSourceCells
      : [];

    const selectedZoneDef =
      selectedLayerData && overlayState.sourceZoneId
        ? selectedLayerData.zones.find((z) => z.id === overlayState.sourceZoneId) || null
        : null;

    const cellCountByZoneId = React.useMemo(() => {
      const map = new Map<string, number>();
      if (!selectedLayerData) return map;
      for (const zId of Object.values(selectedLayerData.cellZones)) {
        map.set(zId, (map.get(zId) || 0) + 1);
      }
      return map;
    }, [selectedLayerData]);

    const handleCopyClick = () => {
      if (filteredCells.length === 0 || !selectedLayerMeta) return;
      const sourceLabel = selectedZoneDef
        ? `${selectedLayerMeta.label} (${selectedZoneDef.name})`
        : selectedLayerMeta.label;
      onCopyCellsAsUnnamed(filteredCells, sourceLabel);
    };

    return (
      <div className="w-72 sm:w-80 bg-white/98 backdrop-blur-xs border border-gray-200 rounded-xl shadow-lg p-3 space-y-2.5 text-[13px] sm:text-xs">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-gray-100">
          <div className="font-semibold text-brand-navy flex items-center gap-1.5">
            <Layers size={13} />
            <span>Suprapunere regiuni (negru)</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-700 rounded cursor-pointer"
            title="Închide panoul"
            aria-label="Închide panoul suprapunere regiuni"
          >
            <X size={13} />
          </button>
        </div>

        {/* Source Administrative Layer selector */}
        <div className="space-y-1.5">
          <div className="text-[13px] sm:text-[11px] font-semibold text-gray-700">
            Selectează stratul administrativ de suprapus
          </div>
          <div className="grid grid-cols-3 gap-1">
            {candidateLayers.map((meta) => {
              const data = getAdminLayerData(bundle, meta.id);
              const count = Object.keys(data.cellZones).length;
              const isSelected = overlayState.sourceLayer === meta.id;
              return (
                <button
                  key={meta.id}
                  type="button"
                  onClick={() =>
                    onPatch({
                      sourceLayer: isSelected ? null : meta.id,
                      sourceZoneId: null,
                      visible: true,
                    })
                  }
                  className={`px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-gray-900 text-white border-gray-900 shadow-2xs"
                      : "bg-white hover:bg-gray-50 text-gray-700 border-gray-200"
                  }`}
                >
                  <div className="text-[13px] sm:text-[11px] font-semibold truncate">{meta.label}</div>
                  <div
                    className={`text-[12px] sm:text-[10px] tabular-nums ${
                      isSelected ? "text-gray-300" : "text-gray-400"
                    }`}
                  >
                    {count.toLocaleString("ro-RO")} cel.
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {!overlayState.sourceLayer ? (
          <p className="text-[13px] sm:text-[11px] text-gray-500 leading-snug">
            Alege un alt strat administrativ (Oraș, Sector, Cartier sau Zonă) pentru a-l afișa cu celule negre peste stratul activ ({activeLayerLabel}).
          </p>
        ) : (
          <div className="space-y-2.5">
            {/* Active overlay summary + visibility/clear controls */}
            <div className="flex items-center justify-between gap-1.5 bg-gray-50 border border-gray-200 rounded-lg px-2 py-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-2.5 h-2.5 rounded-xs bg-black shrink-0" />
                <span className="text-[13px] sm:text-[11px] font-semibold text-gray-800 truncate">
                  {selectedLayerMeta?.label} ({filteredCells.length.toLocaleString("ro-RO")} cel.)
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onPatch({ visible: !overlayState.visible })}
                  title={overlayState.visible ? "Ascunde temporar suprapunerea" : "Afișează suprapunerea"}
                  aria-label={overlayState.visible ? "Ascunde temporar suprapunerea" : "Afișează suprapunerea"}
                  className="p-1 rounded text-gray-600 hover:bg-gray-200 cursor-pointer"
                >
                  {overlayState.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>
                <button
                  type="button"
                  onClick={onClear}
                  title="Elimină suprapunerea"
                  aria-label="Elimină suprapunerea"
                  className="p-1 rounded text-gray-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            {/* Optional zone filter inside the chosen administrative layer */}
            {selectedLayerData && selectedLayerData.zones.length > 1 && (
              <div className="space-y-1">
                <label className="block text-[12px] sm:text-[10px] font-semibold text-gray-600">
                  Regiune din {selectedLayerMeta?.label}
                </label>
                <select
                  aria-label={`Regiune din ${selectedLayerMeta?.label || "strat"}`}
                  value={overlayState.sourceZoneId || "__ALL__"}
                  onChange={(e) =>
                    onPatch({
                      sourceZoneId: e.target.value === "__ALL__" ? null : e.target.value,
                    })
                  }
                  className="w-full h-[44px] sm:h-8 px-2 rounded-lg border border-gray-300 bg-white text-[13px] sm:text-[11px] font-medium text-gray-800 focus:outline-none focus:border-brand-navy cursor-pointer"
                >
                  <option value="__ALL__">
                    Toate din {selectedLayerMeta?.label} ({allSourceCells.length.toLocaleString("ro-RO")} celule)
                  </option>
                  {selectedLayerData.zones.map((z) => {
                    const cnt = cellCountByZoneId.get(z.id) || 0;
                    return (
                      <option key={z.id} value={z.id}>
                        {z.name} ({cnt.toLocaleString("ro-RO")} celule)
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {/* Opacity dropdown (10% steps — identical to Imagine overlay) */}
            <div className="flex items-center gap-2 bg-white border border-gray-300 rounded-lg px-2.5 h-[44px] sm:h-8">
              <span className="text-[13px] sm:text-[11px] font-semibold text-gray-600 shrink-0">Opacitate</span>
              <select
                aria-label="Opacitate suprapunere regiuni"
                value={overlayState.opacityPct}
                onChange={(e) => onPatch({ opacityPct: Number(e.target.value) })}
                className="flex-1 bg-transparent text-[13px] sm:text-[11px] font-semibold text-brand-navy focus:outline-none cursor-pointer text-right"
              >
                {REFERENCE_IMAGE_OPACITY_STEPS.map((pct) => (
                  <option key={pct} value={pct}>
                    {pct}%
                  </option>
                ))}
              </select>
            </div>

            {/* Copy all overlaid cells into the current view as a new "Nedenumit" item */}
            <button
              type="button"
              disabled={filteredCells.length === 0}
              onClick={handleCopyClick}
              className="w-full h-[44px] sm:h-8 px-3 rounded-lg bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-45 text-white text-[13px] sm:text-[11px] font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
            >
              <CopyPlus size={13} className="text-brand-gold shrink-0" />
              <span className="truncate">
                Importă {filteredCells.length.toLocaleString("ro-RO")} celule ca „Nedenumit”
              </span>
            </button>

            <p className="text-[12px] sm:text-[10px] text-gray-500 leading-snug">
              Celulele stratului suprapus apar în <strong>negru</strong> la opacitatea aleasă. Importul creează un element nou numit <strong>„Nedenumit”</strong> în stratul activ ({activeLayerLabel}).
            </p>
          </div>
        )}
      </div>
    );
  }
);

MolGeoAdminOverlayPanel.displayName = "MolGeoAdminOverlayPanel";
