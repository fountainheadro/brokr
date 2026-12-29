import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  DownloadCloud,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  PlusCircle,
  Search,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import {
  CARTIER_CATEGORY_META,
  getAdminLayerData,
  isBucharestCity,
  SEISMIC_RISK_CATEGORY_META,
  TRANSPORT_CATEGORY_META,
  type CityH3Bundle,
  type GeoAdminLayerType,
  type GeoCartierCategory,
  type GeoParentGroup,
  type GeoPoiCategory,
  type GeoPoiItem,
  type GeoPoiKind,
  type GeoSeismicRiskCategory,
  type GeoTransportCategory,
  type H3TestPinAreaSummary,
} from "../../../../core/geo/typ_h3-grid";
import type {
  GeoStudioLayerVisibility,
  GeoStudioTool,
  PendingSeismicImportState,
  SeismicGeocodeProgress,
  SeismicImportRequest,
} from "../../../../hooks/useGeoGridStudio";
import {
  AtmButton,
  AtmInputText,
  AtmSelect,
  AtmSubmenuTab,
  type AtmSelectOption,
} from "../../../atoms/common";
import { MolFormField } from "../../../molecules/common/mol_form-field";
import {
  HEIGHT_BAND_META,
  type GeoHeightBandId,
} from "../../../../core/geo/utl_height-regime";
import { OrgGeoTestPinPanel } from "./org_geo-test-pin-panel";
import { OrgGeoZonesTab } from "./org_geo-zones-tab";
import { OrgGeoSeismicRiskPanel } from "./org_geo-seismic-risk-panel";
import { OrgGeoHeightRegimePanel } from "./org_geo-height-regime-panel";

export interface OrgGeoGridSidebarProps {
  cityName: string;
  bundle: CityH3Bundle;
  activeGroup: GeoParentGroup;
  activeAdminLayer: GeoAdminLayerType;
  activeZoneId: string | null;
  activePoiId: string | null;
  activeSeismicId: string | null;
  activeTool: GeoStudioTool;
  scrollToZoneNonce: number;
  scrollToPoiNonce: number;
  layers: GeoStudioLayerVisibility;
  visibleTransportCategories: Record<GeoTransportCategory, boolean>;
  visiblePoiCategories: Record<GeoCartierCategory, boolean>;
  visibleSeismicCategories: Record<GeoSeismicRiskCategory, boolean>;
  visibleHeightBands: Record<GeoHeightBandId, boolean>;
  isImporting: boolean;
  isImportingSeismic: boolean;
  isGeocodingSeismic?: boolean;
  seismicGeocodeProgress?: SeismicGeocodeProgress | null;
  pendingSeismicImport: PendingSeismicImportState | null;
  stats: {
    adminTotalCount: number;
    adminLayerCounts: Record<GeoAdminLayerType, number>;
    transportCount: number;
    poiCount: number;
    seismicRiskCount: number;
    heightRegimeCount: number;
    zoneCellCounts: Record<string, number>;
  };
  testPin: { lat: number; lng: number } | null;
  testAreaSummary: H3TestPinAreaSummary | null;
  selectedPoiPoint: { lat: number; lng: number; h3Index: string } | null;
  statusMessage?: string | null;
  errorMessage?: string | null;
  onSelectGroup?: (group: GeoParentGroup) => void;
  onSelectAdminLayer: (layer: GeoAdminLayerType) => void;
  onToolChange: (tool: GeoStudioTool) => void;
  onSelectZone: (id: string) => void;
  onSelectPoi: (id: string) => void;
  onSelectSeismic: (id: string) => void;
  onCreateZone: (input: {
    name: string;
    color: string;
    sector?: string;
    microZonesText?: string;
  }) => void;
  onUpdateZone: (
    zoneId: string,
    patch: { name?: string; color?: string; sector?: string; microZones?: string[] }
  ) => void;
  onDeleteZone: (id: string) => void;
  onToggleLayer: (key: keyof GeoStudioLayerVisibility) => void;
  onSelectTransportCategoryFilter: (cat: "all" | GeoTransportCategory) => void;
  onToggleTransportCategory: (cat: GeoTransportCategory) => void;
  onSelectPoiCategoryFilter: (cat: "all" | GeoCartierCategory) => void;
  onTogglePoiCategory: (cat: GeoCartierCategory) => void;
  onSelectSeismicCategoryFilter: (cat: "all" | GeoSeismicRiskCategory) => void;
  onToggleSeismicCategory: (cat: GeoSeismicRiskCategory) => void;
  onSelectHeightBandFilter: (band: "all" | GeoHeightBandId) => void;
  onToggleHeightBand: (band: GeoHeightBandId) => void;
  onImportOverpass: (opts: {
    includeEnvironment: boolean;
    includePois: boolean;
    includeTransport: boolean;
  }) => void;
  onAddManualPoi: (input: {
    name: string;
    kind: GeoPoiKind;
    category: GeoPoiCategory;
    lat: number;
    lng: number;
    linesText?: string;
  }) => void;
  onUpdatePoi: (
    poiId: string,
    patch: { name?: string; category?: GeoPoiCategory; linesText?: string }
  ) => void;
  onTogglePoiLock: (id: string) => void;
  onDeletePoi: (id: string) => void;
  onParseSeismicSource: (payload: SeismicImportRequest) => void;
  onApplyPendingSeismicImport: (options?: { removeMissing?: boolean }) => void;
  onCancelPendingSeismicImport: () => void;
  onGeocodeMissingSeismic?: (options?: { forceRetry?: boolean }) => void;
  onStopSeismicGeocoding?: () => void;
  onToggleSeismicLock: (id: string) => void;
  onUpdateSeismicCategory: (id: string, category: GeoSeismicRiskCategory) => void;
  onDeleteSeismicItem: (id: string) => void;
}

const TRANSPORT_LABEL_MAP: Record<string, string> = Object.fromEntries(
  TRANSPORT_CATEGORY_META.map((m) => [m.id, m.label])
);
const POI_LABEL_MAP: Record<string, string> = Object.fromEntries(
  CARTIER_CATEGORY_META.map((m) => [m.id, m.label])
);

export const OrgGeoGridSidebar: React.FC<OrgGeoGridSidebarProps> = React.memo(
  ({
    cityName,
    bundle,
    activeGroup,
    activeAdminLayer,
    activeZoneId,
    activePoiId,
    activeSeismicId,
    activeTool,
    scrollToZoneNonce,
    scrollToPoiNonce,
    layers,
    visibleTransportCategories,
    visiblePoiCategories,
    visibleSeismicCategories,
    visibleHeightBands,
    isImporting,
    isImportingSeismic,
    isGeocodingSeismic = false,
    seismicGeocodeProgress = null,
    pendingSeismicImport,
    stats,
    testPin,
    testAreaSummary,
    selectedPoiPoint,
    statusMessage,
    errorMessage,
    onSelectGroup,
    onSelectAdminLayer,
    onToolChange,
    onSelectZone,
    onSelectPoi,
    onSelectSeismic,
    onCreateZone,
    onUpdateZone,
    onDeleteZone,
    onToggleLayer,
    onSelectTransportCategoryFilter,
    onToggleTransportCategory,
    onSelectPoiCategoryFilter,
    onTogglePoiCategory,
    onSelectSeismicCategoryFilter,
    onToggleSeismicCategory,
    onSelectHeightBandFilter,
    onToggleHeightBand,
    onImportOverpass,
    onAddManualPoi,
    onUpdatePoi,
    onTogglePoiLock,
    onDeletePoi,
    onParseSeismicSource,
    onApplyPendingSeismicImport,
    onCancelPendingSeismicImport,
    onGeocodeMissingSeismic,
    onStopSeismicGeocoding,
    onToggleSeismicLock,
    onUpdateSeismicCategory,
    onDeleteSeismicItem,
  }) => {
    const isBucharest = isBucharestCity(cityName);

    // Transport / POI search
    const [searchText, setSearchText] = useState("");

    // Manual POI / Transport form
    const [manualName, setManualName] = useState("");
    const [manualTransportCat, setManualTransportCat] = useState<GeoTransportCategory>("metrou");
    const [manualPoiCat, setManualPoiCat] = useState<GeoCartierCategory>("educatie");
    const [manualLines, setManualLines] = useState("");

    // Inline edit state for selected Transport / POI item
    const [editingPoiId, setEditingPoiId] = useState<string | null>(null);
    const [editPoiName, setEditPoiName] = useState("");
    const [editPoiCat, setEditPoiCat] = useState<GeoPoiCategory>("metrou");
    const [editPoiLines, setEditPoiLines] = useState("");

    const poiRowRefs = useRef<Record<string, HTMLDivElement | null>>({});

    // Reset search & manual inputs when switching parent tab
    useEffect(() => {
      setSearchText("");
      setManualName("");
      setManualLines("");
      setEditingPoiId(null);
    }, [activeGroup]);

    // When a station/POI is clicked on the map, clear conflicting search and scroll directly to it
    useEffect(() => {
      if (!activePoiId || scrollToPoiNonce === 0) return;
      setSearchText("");
      setEditingPoiId(null);
      const timer = window.setTimeout(() => {
        const el = poiRowRefs.current[activePoiId];
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      }, 40);
      return () => window.clearTimeout(timer);
    }, [activePoiId, scrollToPoiNonce]);

    const activeAdminData = useMemo(
      () => getAdminLayerData(bundle, activeAdminLayer),
      [bundle, activeAdminLayer]
    );

    // Visibility toggles relevant to the active horizontal tab
    const visibleLayerControls = useMemo(() => {
      const adminItems: Array<{ key: keyof GeoStudioLayerVisibility; label: string }> = [
        { key: "baseGrid", label: "Grilă Res 10" },
        { key: "oras", label: "Oraș" },
        ...(isBucharest ? [{ key: "sector" as const, label: "Sector" }] : []),
        { key: "cartier", label: "Cartier" },
        { key: "zona", label: "Zonă" },
      ];
      if (activeGroup === "all") {
        return [
          ...adminItems,
          { key: "transportPois" as const, label: "Transport" },
          { key: "poiItems" as const, label: "Puncte de interes" },
          { key: "seismicRisk" as const, label: "Risc seismic" },
          { key: "heightRegime" as const, label: "Regim înălțime" },
        ];
      }
      if (activeGroup === "administrativ") {
        return adminItems;
      }
      return [{ key: "baseGrid" as const, label: "Grilă Res 10" }];
    }, [activeGroup, isBucharest]);

    // Transport items + counts by category
    const transportItems = useMemo(
      () => bundle.pois.pois.filter((p) => p.kind === "transport"),
      [bundle.pois.pois]
    );
    const transportCountsByCat = useMemo(() => {
      const counts: Record<string, number> = {};
      for (const item of transportItems) {
        counts[item.category] = (counts[item.category] || 0) + 1;
      }
      return counts;
    }, [transportItems]);

    // Puncte de interes items + counts by category
    const poiItems = useMemo(
      () => bundle.pois.pois.filter((p) => p.kind !== "transport"),
      [bundle.pois.pois]
    );
    const poiCountsByCat = useMemo(() => {
      const counts: Record<string, number> = {};
      for (const item of poiItems) {
        counts[item.category] = (counts[item.category] || 0) + 1;
      }
      return counts;
    }, [poiItems]);

    const isTransportGroup = activeGroup === "transport";
    const activePointList = isTransportGroup ? transportItems : poiItems;
    const activeCategoryMeta = isTransportGroup ? TRANSPORT_CATEGORY_META : CARTIER_CATEGORY_META;
    const activeCountsByCat = isTransportGroup ? transportCountsByCat : poiCountsByCat;
    const activeVisibleMap: Record<string, boolean> = isTransportGroup
      ? visibleTransportCategories
      : visiblePoiCategories;

    // Derive single-select dropdown/pill state from the map visibility record
    const enabledCategoryIds = useMemo(
      () => activeCategoryMeta.filter((m) => activeVisibleMap[m.id]).map((m) => m.id),
      [activeCategoryMeta, activeVisibleMap]
    );
    const activeSelectValue =
      enabledCategoryIds.length === activeCategoryMeta.length
        ? "all"
        : enabledCategoryIds.length === 1
          ? enabledCategoryIds[0]
          : "custom";

    const handleSelectCategory = (val: string) => {
      if (val === "custom") return;
      if (isTransportGroup) {
        onSelectTransportCategoryFilter(val as "all" | GeoTransportCategory);
      } else {
        onSelectPoiCategoryFilter(val as "all" | GeoCartierCategory);
      }
    };

    const filteredPoints = useMemo(() => {
      const q = searchText.trim().toLowerCase();
      const matched = activePointList
        .filter((p) => Boolean(activeVisibleMap[p.category]))
        .filter(
          (p) =>
            !q ||
            p.name.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q) ||
            (p.lines || []).some((l) => l.toLowerCase().includes(q))
        );
      const sliced = matched.slice(0, 80);
      // Guarantee the currently selected map dot is always present in the visible list
      if (activePoiId && !sliced.some((p) => p.id === activePoiId)) {
        const selected = activePointList.find((p) => p.id === activePoiId);
        if (selected) {
          return [selected, ...sliced];
        }
      }
      return sliced;
    }, [activePointList, activeVisibleMap, searchText, activePoiId]);

    const startEditingPoi = (poi: GeoPoiItem) => {
      setEditingPoiId(poi.id);
      setEditPoiName(poi.name);
      setEditPoiCat(poi.category);
      setEditPoiLines((poi.lines || []).join(", "));
    };

    const handleSavePoiEdit = (e: React.FormEvent, poiId: string) => {
      e.preventDefault();
      if (!editPoiName.trim()) return;
      onUpdatePoi(poiId, {
        name: editPoiName,
        category: editPoiCat,
        linesText: isTransportGroup ? editPoiLines : undefined,
      });
      setEditingPoiId(null);
    };

    const filterSelectOptions = useMemo<AtmSelectOption[]>(() => {
      return [
        { value: "all", label: `Toate (${activePointList.length})` },
        ...(activeSelectValue === "custom"
          ? [{ value: "custom", label: `Selectate (${enabledCategoryIds.length} tipuri)` }]
          : []),
        ...activeCategoryMeta.map((m) => ({
          value: m.id,
          label: `${m.label} (${activeCountsByCat[m.id] || 0})`,
        })),
      ];
    }, [
      activePointList.length,
      activeSelectValue,
      enabledCategoryIds.length,
      activeCategoryMeta,
      activeCountsByCat,
    ]);

    const manualCategoryOptions = useMemo<AtmSelectOption[]>(
      () => activeCategoryMeta.map((m) => ({ value: m.id, label: m.label })),
      [activeCategoryMeta]
    );

    const handleAddManualPoint = (e: React.FormEvent) => {
      e.preventDefault();
      if (!manualName.trim() || !selectedPoiPoint) return;
      onAddManualPoi({
        name: manualName,
        kind: isTransportGroup ? "transport" : "cartier",
        category: isTransportGroup ? manualTransportCat : manualPoiCat,
        lat: selectedPoiPoint.lat,
        lng: selectedPoiPoint.lng,
        linesText: isTransportGroup ? manualLines : undefined,
      });
      setManualName("");
      setManualLines("");
    };

    // When Test Pin tool is selected, dedicate the entire right-side sidebar to the highlighted-area readout
    if (activeTool === "test-pin") {
      return (
        <div className="bg-white border border-gray-200 rounded-xl flex flex-col h-full min-h-[580px] overflow-hidden shadow-xs">
          <OrgGeoTestPinPanel
            cityName={cityName}
            testPin={testPin}
            summary={testAreaSummary}
            onExitTestPin={() => onToolChange("pan")}
          />
        </div>
      );
    }

    return (
      <div className="bg-white border border-gray-200 rounded-xl flex flex-col h-full min-h-[580px] overflow-hidden shadow-xs">
        {/* Layer Visibility Strip */}
        <div className="px-3 py-2.5 bg-gray-50/80 border-b border-gray-200">
          <div className="text-[12px] sm:text-[10px] font-semibold uppercase tracking-wider text-gray-500 mb-1.5">
            Straturi vizibile pe gridul H3 Res 10
          </div>
          <div className="flex flex-wrap gap-1">
            {visibleLayerControls.map((item) => (
              <AtmButton
                key={item.key}
                type="button"
                variant={layers[item.key] ? "primary" : "secondary"}
                size="sm"
                onClick={() => onToggleLayer(item.key)}
                leftIcon={layers[item.key] ? <Eye size={10} /> : <EyeOff size={10} />}
                className="!h-6 !px-2 !text-[12px] sm:text-[10px] !gap-1"
              >
                {item.label}
              </AtmButton>
            ))}

            {(activeGroup === "transport" || activeGroup === "poi") &&
              activeCategoryMeta.map((cat) => {
                const isOn = Boolean(activeVisibleMap[cat.id]);
                return (
                  <AtmButton
                    key={cat.id}
                    type="button"
                    variant={isOn ? "primary" : "secondary"}
                    size="sm"
                    onClick={() =>
                      isTransportGroup
                        ? onToggleTransportCategory(cat.id as GeoTransportCategory)
                        : onTogglePoiCategory(cat.id as GeoCartierCategory)
                    }
                    leftIcon={isOn ? <Eye size={10} /> : <EyeOff size={10} />}
                    className="!h-6 !px-2 !text-[12px] sm:text-[10px] !gap-1"
                  >
                    {cat.label}
                  </AtmButton>
                );
              })}

            {activeGroup === "risc_seismic" &&
              SEISMIC_RISK_CATEGORY_META.map((cat) => {
                const isOn = Boolean(visibleSeismicCategories[cat.id]);
                return (
                  <AtmButton
                    key={cat.id}
                    type="button"
                    variant={isOn ? "primary" : "secondary"}
                    size="sm"
                    onClick={() => onToggleSeismicCategory(cat.id)}
                    leftIcon={isOn ? <Eye size={10} /> : <EyeOff size={10} />}
                    className="!h-6 !px-2 !text-[12px] sm:text-[10px] !gap-1"
                  >
                    {cat.shortLabel}
                  </AtmButton>
                );
              })}

            {activeGroup === "regim_inaltime" &&
              HEIGHT_BAND_META.map((band) => {
                const isOn = Boolean(visibleHeightBands[band.id]);
                return (
                  <AtmButton
                    key={band.id}
                    type="button"
                    variant={isOn ? "primary" : "secondary"}
                    size="sm"
                    onClick={() => onToggleHeightBand(band.id)}
                    leftIcon={isOn ? <Eye size={10} /> : <EyeOff size={10} />}
                    className="!h-6 !px-2 !text-[12px] sm:text-[10px] !gap-1"
                  >
                    <span
                      className="inline-block w-2 h-2 rounded-full border border-black/15"
                      style={{ backgroundColor: band.color }}
                    />
                    {band.shortLabel}
                  </AtmButton>
                );
              })}
          </div>
        </div>

        {/* Sub-mode switcher inside "Toate" */}
        {activeGroup === "all" && (
          <div className="px-2.5 py-2 border-b border-gray-200 bg-white flex items-center gap-1">
            <AtmSubmenuTab
              label="Administrativ"
              count={stats.adminTotalCount}
              active
              onClick={() => onToolChange("pan")}
            />
            <AtmSubmenuTab
              label="Test Pin"
              active={false}
              onClick={() => onToolChange("test-pin")}
            />
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3 text-[13px] sm:text-xs">
          {/* ADMINISTRATIV (both in "Administrativ" tab and in "Toate" tab) */}
          {(activeGroup === "administrativ" || activeGroup === "all") && (
            <OrgGeoZonesTab
              cityName={cityName}
              activeAdminLayer={activeAdminLayer}
              adminLayerCounts={stats.adminLayerCounts}
              zones={activeAdminData.zones}
              activeZoneId={activeZoneId}
              scrollToZoneNonce={scrollToZoneNonce}
              zoneCellCounts={stats.zoneCellCounts}
              onSelectAdminLayer={onSelectAdminLayer}
              onSelectZone={onSelectZone}
              onToolChange={onToolChange}
              onCreateZone={onCreateZone}
              onUpdateZone={onUpdateZone}
              onDeleteZone={onDeleteZone}
            />
          )}

          {/* TRANSPORT (6 types) & PUNCTE DE INTERES (9 types) */}
          {(activeGroup === "transport" || activeGroup === "poi") && (
            <>
              {/* Category breakdown pills (clickable quick filter) */}
              <div className="flex flex-wrap gap-1 pb-2 border-b border-gray-100">
                <AtmSubmenuTab
                  label="Toate"
                  count={activePointList.length}
                  active={activeSelectValue === "all"}
                  onClick={() => handleSelectCategory("all")}
                />
                {activeCategoryMeta.map((cat) => (
                  <AtmSubmenuTab
                    key={cat.id}
                    label={cat.label}
                    count={activeCountsByCat[cat.id] || 0}
                    active={activeSelectValue === cat.id}
                    onClick={() => handleSelectCategory(cat.id)}
                  />
                ))}
              </div>

              <AtmButton
                type="button"
                variant="primary"
                size="md"
                isLoading={isImporting}
                leftIcon={<DownloadCloud size={14} />}
                onClick={() =>
                  onImportOverpass({
                    includeEnvironment: false,
                    includePois: !isTransportGroup,
                    includeTransport: isTransportGroup,
                  })
                }
                className="w-full"
              >
                {isImporting
                  ? "Se importă din OpenStreetMap..."
                  : isTransportGroup
                    ? "Auto-import OSM (Transport)"
                    : "Auto-import OSM (Puncte de interes)"}
              </AtmButton>

              {errorMessage && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[13px] sm:text-[11px] leading-snug">
                  {errorMessage}
                </div>
              )}

              {statusMessage && !errorMessage && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] sm:text-[11px] leading-snug">
                  {statusMessage}
                </div>
              )}

              {/* Manual Point Form */}
              <form
                onSubmit={handleAddManualPoint}
                className="p-3 rounded-xl bg-gray-50/80 border border-gray-200 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[13px] sm:text-xs font-semibold text-brand-navy">
                    {isTransportGroup
                      ? "Adaugă stație / nod transport"
                      : "Adaugă punct de interes"}
                  </div>
                  <AtmButton
                    type="button"
                    variant={activeTool === "add-point" ? "primary" : "secondary"}
                    size="sm"
                    leftIcon={<PlusCircle size={11} />}
                    onClick={() =>
                      onToolChange(activeTool === "add-point" ? "pan" : "add-point")
                    }
                    className="!h-6 !px-2 !text-[12px] sm:text-[10px]"
                  >
                    {activeTool === "add-point" ? "Click pe hartă..." : "Pune punct"}
                  </AtmButton>
                </div>
                <div className="text-[12px] sm:text-[10px] text-gray-500">
                  {selectedPoiPoint ? (
                    <span className="text-emerald-700 font-medium">
                      Poziție aleasă: {selectedPoiPoint.lat}, {selectedPoiPoint.lng}
                    </span>
                  ) : (
                    "Apasă «Pune punct» (sau «Adaugă punct» pe hartă) și fă click pe locația dorită."
                  )}
                </div>

                <MolFormField label="Denumire" required>
                  <AtmInputText
                    sizeVariant="sm"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder={
                      isTransportGroup
                        ? "ex: Stație Metrou Pipera / Gara de Nord"
                        : "ex: Școala 195 / Parcul Herăstrău"
                    }
                  />
                </MolFormField>

                <MolFormField label={isTransportGroup ? "Tip transport" : "Categorie"}>
                  <AtmSelect
                    sizeVariant="sm"
                    value={isTransportGroup ? manualTransportCat : manualPoiCat}
                    onChange={(e) => {
                      if (isTransportGroup) {
                        setManualTransportCat(e.target.value as GeoTransportCategory);
                      } else {
                        setManualPoiCat(e.target.value as GeoCartierCategory);
                      }
                    }}
                    options={manualCategoryOptions}
                  />
                </MolFormField>

                {isTransportGroup && (
                  <MolFormField label="Linii (opțional)">
                    <AtmInputText
                      sizeVariant="sm"
                      value={manualLines}
                      onChange={(e) => setManualLines(e.target.value)}
                      placeholder="ex: M2 sau 131, 335, 361"
                    />
                  </MolFormField>
                )}

                <AtmButton
                  type="submit"
                  variant="accent"
                  size="sm"
                  disabled={!selectedPoiPoint || !manualName.trim()}
                  className="w-full"
                >
                  Salvează punctul pe celulă
                </AtmButton>
              </form>

              {/* Filter & Search */}
              <div className="grid grid-cols-12 gap-1.5 items-center">
                <div className="col-span-7">
                  <AtmInputText
                    sizeVariant="sm"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    onClear={() => setSearchText("")}
                    leftIcon={<Search size={12} />}
                    placeholder={isTransportGroup ? "Caută stație / linie..." : "Caută punct..."}
                  />
                </div>
                <div className="col-span-5">
                  <AtmSelect
                    sizeVariant="sm"
                    value={activeSelectValue}
                    onChange={(e) => handleSelectCategory(e.target.value)}
                    options={filterSelectOptions}
                  />
                </div>
              </div>

              {/* Points List */}
              <div className="space-y-1.5">
                <div className="text-[13px] sm:text-[11px] font-semibold text-gray-700 flex items-center justify-between gap-2">
                  <span>
                    {isTransportGroup ? "Stații transport" : "Puncte de interes"} ({activePointList.length})
                  </span>
                  <span className="text-[12px] sm:text-[10px] font-normal text-gray-400">
                    Click pe punct sau listă
                  </span>
                </div>

                {filteredPoints.length === 0 ? (
                  <div className="text-[13px] sm:text-[11px] text-gray-500 p-4 rounded-xl border border-dashed border-gray-300 bg-gray-50/40 text-center">
                    {activePointList.length === 0
                      ? isTransportGroup
                        ? "Nicio stație de transport adăugată încă. Folosește Auto-import OSM sau adaugă un punct manual."
                        : "Niciun punct de interes adăugat încă. Folosește Auto-import OSM sau adaugă un punct manual."
                      : "Niciun rezultat pentru filtrul selectat."}
                  </div>
                ) : (
                  filteredPoints.map((poi) => {
                    const catLabel = isTransportGroup
                      ? TRANSPORT_LABEL_MAP[poi.category] || poi.category
                      : POI_LABEL_MAP[poi.category] || poi.category;
                    const isSelected = activePoiId === poi.id;
                    const isEditing = editingPoiId === poi.id;

                    if (isEditing) {
                      return (
                        <div
                          key={poi.id}
                          ref={(el) => {
                            poiRowRefs.current[poi.id] = el;
                          }}
                          className="p-3 rounded-xl border border-brand-gold bg-brand-gold/5 space-y-2 shadow-2xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] sm:text-[11px] font-semibold text-brand-navy">
                              {isTransportGroup ? "Editează stație" : "Editează punct"}
                            </span>
                            <AtmButton
                              type="button"
                              variant="icon"
                              size="sm"
                              onClick={() => setEditingPoiId(null)}
                              title="Anulează editarea"
                            >
                              <X size={13} />
                            </AtmButton>
                          </div>

                          <form
                            onSubmit={(e) => handleSavePoiEdit(e, poi.id)}
                            className="space-y-2"
                          >
                            <MolFormField label="Denumire" required>
                              <AtmInputText
                                sizeVariant="sm"
                                value={editPoiName}
                                onChange={(e) => setEditPoiName(e.target.value)}
                                placeholder="Denumire"
                              />
                            </MolFormField>

                            <MolFormField label={isTransportGroup ? "Tip transport" : "Categorie"}>
                              <AtmSelect
                                sizeVariant="sm"
                                value={editPoiCat}
                                onChange={(e) => setEditPoiCat(e.target.value as GeoPoiCategory)}
                                options={manualCategoryOptions}
                              />
                            </MolFormField>

                            {isTransportGroup && (
                              <MolFormField label="Linii (cu virgulă)">
                                <AtmInputText
                                  sizeVariant="sm"
                                  value={editPoiLines}
                                  onChange={(e) => setEditPoiLines(e.target.value)}
                                  placeholder="ex: M2 sau 131, 335"
                                />
                              </MolFormField>
                            )}

                            <div className="flex items-center gap-1.5 pt-1">
                              <AtmButton
                                type="submit"
                                variant="primary"
                                size="sm"
                                disabled={!editPoiName.trim()}
                                leftIcon={<Check size={12} />}
                                className="flex-1"
                              >
                                Salvează
                              </AtmButton>
                              <AtmButton
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setEditingPoiId(null)}
                              >
                                Anulează
                              </AtmButton>
                            </div>
                          </form>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={poi.id}
                        ref={(el) => {
                          poiRowRefs.current[poi.id] = el;
                        }}
                        onClick={() => onSelectPoi(poi.id)}
                        className={`p-2 rounded-xl border flex items-center justify-between gap-2 text-[13px] sm:text-[11px] cursor-pointer transition-all ${
                          isSelected
                            ? "border-brand-navy bg-brand-navy/5 ring-1 ring-brand-navy/25 shadow-2xs"
                            : "border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-brand-navy truncate">{poi.name}</div>
                          <div className="text-[12px] sm:text-[10px] text-gray-500 truncate">
                            {catLabel}
                            {poi.lines?.length ? ` · ${poi.lines.join(", ")}` : ""}
                            {poi.source === "manual" ? " · manual" : " · OSM"}
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <AtmButton
                            type="button"
                            variant="icon"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectPoi(poi.id);
                              startEditingPoi(poi);
                            }}
                            title="Editează punctul"
                          >
                            <Pencil size={12} />
                          </AtmButton>
                          <AtmButton
                            type="button"
                            variant="icon"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              onTogglePoiLock(poi.id);
                            }}
                            title={
                              poi.manualLocked
                                ? "Protejat la suprascriere OSM"
                                : "Blochează editarea manuală"
                            }
                            className={poi.manualLocked ? "!text-amber-600 !bg-amber-50" : ""}
                          >
                            {poi.manualLocked ? <Lock size={12} /> : <Unlock size={12} />}
                          </AtmButton>
                          <AtmButton
                            type="button"
                            variant="icon"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeletePoi(poi.id);
                            }}
                            title="Șterge punctul"
                            className="hover:!text-rose-600"
                          >
                            <Trash2 size={12} />
                          </AtmButton>
                        </div>
                      </div>
                    );
                  })
                )}
                {activePointList.length > 80 && (
                  <div className="text-[12px] sm:text-[10px] text-gray-400 text-center py-1">
                    Se afișează primele 80 rezultate. Fă click pe un punct de pe hartă sau folosește
                    căutarea pentru selecție directă.
                  </div>
                )}
              </div>
            </>
          )}

          {/* RISC SEISMIC (URL / PDF / File / Paste Text Import with Diff Detection) */}
          {activeGroup === "risc_seismic" && (
            <OrgGeoSeismicRiskPanel
              seismicRisk={bundle.seismicRisk}
              activeSeismicId={activeSeismicId}
              visibleSeismicCategories={visibleSeismicCategories}
              isImportingSeismic={isImportingSeismic}
              isGeocodingSeismic={isGeocodingSeismic}
              seismicGeocodeProgress={seismicGeocodeProgress}
              pendingSeismicImport={pendingSeismicImport}
              statusMessage={statusMessage}
              errorMessage={errorMessage}
              onSelectSeismic={onSelectSeismic}
              onSelectCategoryFilter={onSelectSeismicCategoryFilter}
              onParseSource={onParseSeismicSource}
              onApplyPendingImport={onApplyPendingSeismicImport}
              onCancelPendingImport={onCancelPendingSeismicImport}
              onGeocodeMissingSeismic={onGeocodeMissingSeismic}
              onStopSeismicGeocoding={onStopSeismicGeocoding}
              onToggleLock={onToggleSeismicLock}
              onUpdateCategory={onUpdateSeismicCategory}
              onDeleteItem={onDeleteSeismicItem}
            />
          )}

          {/* REGIM ÎNĂLȚIME (Color-coded building height tiers derived from imported building dataset) */}
          {activeGroup === "regim_inaltime" && (
            <OrgGeoHeightRegimePanel
              items={bundle.seismicRisk.items}
              activeSeismicId={activeSeismicId}
              visibleHeightBands={visibleHeightBands}
              isGeocodingSeismic={isGeocodingSeismic}
              seismicGeocodeProgress={seismicGeocodeProgress}
              onSelectBuilding={onSelectSeismic}
              onSelectHeightBandFilter={onSelectHeightBandFilter}
              onGeocodeMissingSeismic={onGeocodeMissingSeismic}
              onStopSeismicGeocoding={onStopSeismicGeocoding}
              onOpenSeismicImport={onSelectGroup ? () => onSelectGroup("risc_seismic") : undefined}
            />
          )}
        </div>
      </div>
    );
  }
);

OrgGeoGridSidebar.displayName = "OrgGeoGridSidebar";
