import React, { useCallback, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, MapPin, RefreshCw, Save, X } from "lucide-react";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import {
  formatGeoCityId,
  type GeoAdminLayerType,
  type GeoCartierCategory,
  type GeoParentGroup,
  type GeoPoiItem,
  type GeoTransportCategory,
} from "../../core/geo/typ_h3-grid";
import {
  useGeoGridStudio,
  type GeoStudioBounds,
} from "../../hooks/useGeoGridStudio";
import { AtmBadge, AtmButton } from "../../ui/atoms/common";
import { OrgGeoCityCardsView } from "../../ui/organisms/platform/geo-grid/org_geo-city-cards-view";
import { OrgGeoGridMapCanvas } from "../../ui/organisms/platform/geo-grid/org_geo-grid-map-canvas";
import { OrgGeoGridSidebar } from "../../ui/organisms/platform/geo-grid/org_geo-grid-sidebar";

interface HorizontalGroupTab {
  id: GeoParentGroup;
  label: string;
  count: number;
}

export const PgPlatformGeoGrid: React.FC = () => {
  const studio = useGeoGridStudio();
  const boundsRef = useRef<GeoStudioBounds | null>(null);
  const [scrollToZoneNonce, setScrollToZoneNonce] = useState(0);
  const [scrollToPoiNonce, setScrollToPoiNonce] = useState(0);

  const handleImportForCurrentView = useCallback(
    (opts: { includeEnvironment: boolean; includePois: boolean; includeTransport: boolean }) => {
      const b = boundsRef.current;
      const hasValidBounds =
        b &&
        Number.isFinite(b.south) &&
        Number.isFinite(b.north) &&
        Number.isFinite(b.west) &&
        Number.isFinite(b.east) &&
        b.north - b.south > 0.002 &&
        b.east - b.west > 0.002;

      const targetBounds: GeoStudioBounds = hasValidBounds
        ? b
        : {
            south: Number((studio.cityCenter.lat - 0.045).toFixed(6)),
            north: Number((studio.cityCenter.lat + 0.045).toFixed(6)),
            west: Number((studio.cityCenter.lng - 0.075).toFixed(6)),
            east: Number((studio.cityCenter.lng + 0.075).toFixed(6)),
          };
      studio.importFromOverpass(targetBounds, opts);
    },
    [studio.importFromOverpass, studio.cityCenter.lat, studio.cityCenter.lng]
  );

  const handleSelectZoneFromCell = useCallback(
    (zoneId: string, layer: GeoAdminLayerType) => {
      if (studio.activeGroup !== "all" && studio.activeGroup !== "administrativ") {
        studio.selectGroup("administrativ");
      }
      if (studio.activeAdminLayer !== layer) {
        studio.selectAdminLayer(layer, { soloOnMap: false });
      }
      studio.setActiveZoneId(zoneId);
      setScrollToZoneNonce((n) => n + 1);
    },
    [
      studio.activeGroup,
      studio.activeAdminLayer,
      studio.selectGroup,
      studio.selectAdminLayer,
      studio.setActiveZoneId,
    ]
  );

  const handleSelectPoiFromMap = useCallback(
    (poi: GeoPoiItem) => {
      const targetGroup: GeoParentGroup = poi.kind === "transport" ? "transport" : "poi";
      if (studio.activeGroup !== targetGroup) {
        studio.selectGroup(targetGroup);
      }
      if (
        poi.kind === "transport" &&
        !studio.visibleTransportCategories[poi.category as GeoTransportCategory]
      ) {
        studio.toggleTransportCategory(poi.category as GeoTransportCategory);
      } else if (
        poi.kind !== "transport" &&
        !studio.visiblePoiCategories[poi.category as GeoCartierCategory]
      ) {
        studio.togglePoiCategory(poi.category as GeoCartierCategory);
      }
      studio.setActivePoiId(poi.id);
      setScrollToPoiNonce((n) => n + 1);
    },
    [
      studio.activeGroup,
      studio.selectGroup,
      studio.visibleTransportCategories,
      studio.visiblePoiCategories,
      studio.toggleTransportCategory,
      studio.togglePoiCategory,
      studio.setActivePoiId,
    ]
  );

  const handleImportOverlayCellsAsUnnamed = useCallback(
    (cells: string[], sourceLabel: string) => {
      const created = studio.importCellsAsUnnamedZone(cells, sourceLabel);
      if (created) {
        setScrollToZoneNonce((n) => n + 1);
      }
    },
    [studio.importCellsAsUnnamedZone]
  );

  const handleBoundsChange = useCallback((b: GeoStudioBounds) => {
    boundsRef.current = b;
  }, []);

  const groupTabs: HorizontalGroupTab[] = [
    { id: "all", label: "Toate", count: studio.stats.totalElements },
    { id: "administrativ", label: "Administrativ", count: studio.stats.adminTotalCount },
    { id: "transport", label: "Transport", count: studio.stats.transportCount },
    { id: "poi", label: "Puncte de Interes", count: studio.stats.poiCount },
    { id: "risc_seismic", label: "Risc seismic", count: studio.stats.seismicRiskCount },
    { id: "regim_inaltime", label: "Regim înălțime", count: studio.stats.heightRegimeCount },
  ];

  // Sub-header shown only when a city map is open
  const mapViewSubHeader = studio.selectedCity ? (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <AtmButton
          type="button"
          variant="secondary"
          size="sm"
          leftIcon={<ArrowLeft size={13} />}
          onClick={studio.closeCity}
        >
          Înapoi la orașe
        </AtmButton>

        <span className="table-id-badge-interactive">
          <MapPin size={11} className="text-gray-400 shrink-0" />
          <span>{formatGeoCityId(studio.bundle.grid.citySlug)}</span>
        </span>

        <span className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy">
          {studio.selectedCity}
        </span>

        {studio.isDirty && (
          <AtmBadge
            variant="warning"
            size="md"
            className="!normal-case !tracking-normal"
          >
            Modificări nesalvate
          </AtmBadge>
        )}
      </div>

      <div className="flex items-center gap-2">
        <AtmButton
          type="button"
          variant="primary"
          size="md"
          disabled={studio.isLoadingCity}
          isLoading={studio.isSaving}
          leftIcon={<Save size={13} />}
          onClick={() => studio.saveBundle()}
        >
          Salvează harta {studio.selectedCity}
        </AtmButton>
      </div>
    </div>
  ) : undefined;

  return (
    <CmpPlatformLayout
      title="Hartă Zone & H3 Res 10"
      subHeader={mapViewSubHeader}
    >
      <div className="space-y-3">
        {studio.errorMessage && (
          <div className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[13px] sm:text-xs flex items-center justify-between gap-2">
            <span>{studio.errorMessage}</span>
            <AtmButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={studio.clearMessages}
              leftIcon={<X size={12} />}
              className="!text-rose-700 hover:!bg-rose-100"
            >
              Închide
            </AtmButton>
          </div>
        )}

        {studio.statusMessage && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] sm:text-xs flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 size={14} className="shrink-0" />
              <span>{studio.statusMessage}</span>
            </div>
            <AtmButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={studio.clearMessages}
              leftIcon={<X size={12} />}
              className="!text-emerald-700 hover:!bg-emerald-100"
            >
              Închide
            </AtmButton>
          </div>
        )}

        {/* SCREEN 1: City Cards Overview (Cereri style + Add City) */}
        {studio.selectedCity === null ? (
          <OrgGeoCityCardsView
            cities={studio.configuredCities}
            isLoading={studio.isLoadingCities}
            isCreating={studio.isCreatingCity}
            onSelectCity={studio.openCity}
            onCreateCity={studio.createCity}
          />
        ) : (
          /* SCREEN 2: Selected City Map Studio with Horizontal Group Tabs above the map */
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
            {/* Horizontal Group Tabs — identical visual grammar to AddLeadModal ("modala adaugare cerere") */}
            <div className="h-[48px] sm:h-10 border-b border-gray-200 bg-white flex items-stretch shrink-0 overflow-x-auto no-scrollbar">
              <div className="flex items-stretch h-full divide-x divide-gray-100 border-r border-gray-100 font-sans">
                {groupTabs.map((tab) => {
                  const isActive = studio.activeGroup === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => studio.selectGroup(tab.id)}
                      className={`h-full px-4 rounded-none bg-transparent flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer select-none font-sans text-[15px] sm:text-[13px] border-b-4 ${
                        isActive
                          ? "text-gray-900 font-semibold border-b-brand-gold"
                          : "text-gray-600 font-medium hover:text-gray-900 border-b-transparent"
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`text-[13px] sm:text-[11px] tabular-nums ${
                          isActive ? "text-brand-navy font-semibold" : "text-gray-400 font-medium"
                        }`}
                      >
                        ({tab.count})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Map & Sidebar Content */}
            <div className="p-3 bg-gray-50/40">
              {studio.isLoadingCity ? (
                <div className="h-[580px] rounded-xl border border-gray-200 bg-white flex flex-col items-center justify-center gap-2 text-[13px] sm:text-xs text-gray-500">
                  <RefreshCw size={18} className="animate-spin text-brand-navy" />
                  <span>Se încarcă harta H3 Res 10 pentru {studio.selectedCity}...</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-[600px]">
                  <div className="lg:col-span-8 h-[620px]">
                    <OrgGeoGridMapCanvas
                      cityKey={studio.bundle.grid.citySlug}
                      cityCenter={studio.cityCenter}
                      bundle={studio.bundle}
                      activeGroup={studio.activeGroup}
                      activeAdminLayer={studio.activeAdminLayer}
                      activeZoneId={studio.activeZoneId}
                      activePoiId={studio.activePoiId}
                      activeSeismicId={studio.activeSeismicId}
                      activeTool={studio.activeTool}
                      brushRadius={studio.brushRadius}
                      layers={studio.effectiveLayers}
                      visibleTransportCategories={studio.visibleTransportCategories}
                      visiblePoiCategories={studio.visiblePoiCategories}
                      visibleSeismicCategories={studio.visibleSeismicCategories}
                      visibleHeightBands={studio.visibleHeightBands}
                      testPin={studio.testPin}
                      testRingMap={studio.testRingMap}
                      selectedPoiPoint={studio.selectedPoiPoint}
                      canUndo={studio.canUndo}
                      onToolChange={studio.setActiveTool}
                      onBrushRadiusChange={studio.setBrushRadius}
                      onUndo={studio.undo}
                      onPushUndo={studio.pushUndoSnapshot}
                      onApplyCells={studio.applyCellsAction}
                      onImportOverlayCellsAsUnnamed={handleImportOverlayCellsAsUnnamed}
                      onSetTestPin={studio.setTestPin}
                      onSelectPoiPoint={studio.setSelectedPoiPoint}
                      onSelectPoiFromMap={handleSelectPoiFromMap}
                      onSelectSeismicFromMap={(id) => {
                        if (
                          studio.activeGroup !== "risc_seismic" &&
                          studio.activeGroup !== "regim_inaltime"
                        ) {
                          studio.selectGroup("risc_seismic");
                        }
                        studio.setActiveSeismicId(id);
                      }}
                      onSelectZoneFromCell={handleSelectZoneFromCell}
                      onBoundsChange={handleBoundsChange}
                    />
                  </div>

                  <div className="lg:col-span-4 h-[620px]">
                    <OrgGeoGridSidebar
                      cityName={studio.selectedCity}
                      bundle={studio.bundle}
                      activeGroup={studio.activeGroup}
                      activeAdminLayer={studio.activeAdminLayer}
                      activeZoneId={studio.activeZoneId}
                      activePoiId={studio.activePoiId}
                      activeSeismicId={studio.activeSeismicId}
                      activeTool={studio.activeTool}
                      scrollToZoneNonce={scrollToZoneNonce}
                      scrollToPoiNonce={scrollToPoiNonce}
                      layers={studio.layers}
                      visibleTransportCategories={studio.visibleTransportCategories}
                      visiblePoiCategories={studio.visiblePoiCategories}
                      visibleSeismicCategories={studio.visibleSeismicCategories}
                      visibleHeightBands={studio.visibleHeightBands}
                      isImporting={studio.isImporting}
                      isImportingSeismic={studio.isImportingSeismic}
                      isGeocodingSeismic={studio.isGeocodingSeismic}
                      seismicGeocodeProgress={studio.seismicGeocodeProgress}
                      pendingSeismicImport={studio.pendingSeismicImport}
                      stats={studio.stats}
                      testPin={studio.testPin}
                      testAreaSummary={studio.testAreaSummary}
                      selectedPoiPoint={studio.selectedPoiPoint}
                      statusMessage={studio.statusMessage}
                      errorMessage={studio.errorMessage}
                      onSelectGroup={studio.selectGroup}
                      onSelectAdminLayer={studio.selectAdminLayer}
                      onToolChange={studio.setActiveTool}
                      onSelectZone={studio.setActiveZoneId}
                      onSelectPoi={studio.setActivePoiId}
                      onSelectSeismic={studio.setActiveSeismicId}
                      onCreateZone={studio.createZone}
                      onUpdateZone={studio.updateZone}
                      onDeleteZone={studio.deleteZone}
                      onToggleLayer={studio.toggleLayer}
                      onSelectTransportCategoryFilter={studio.selectTransportCategoryFilter}
                      onToggleTransportCategory={studio.toggleTransportCategory}
                      onSelectPoiCategoryFilter={studio.selectPoiCategoryFilter}
                      onTogglePoiCategory={studio.togglePoiCategory}
                      onSelectSeismicCategoryFilter={studio.selectSeismicCategoryFilter}
                      onToggleSeismicCategory={studio.toggleSeismicCategory}
                      onSelectHeightBandFilter={studio.selectHeightBandFilter}
                      onToggleHeightBand={studio.toggleHeightBand}
                      onImportOverpass={handleImportForCurrentView}
                      onAddManualPoi={studio.addManualPoi}
                      onUpdatePoi={studio.updatePoi}
                      onTogglePoiLock={studio.togglePoiLock}
                      onDeletePoi={studio.deletePoi}
                      onParseSeismicSource={studio.parseSeismicSource}
                      onApplyPendingSeismicImport={studio.applyPendingSeismicImport}
                      onCancelPendingSeismicImport={studio.cancelPendingSeismicImport}
                      onGeocodeMissingSeismic={studio.geocodeMissingSeismicItems}
                      onStopSeismicGeocoding={() => studio.stopSeismicGeocoding(true)}
                      onToggleSeismicLock={studio.toggleSeismicLock}
                      onUpdateSeismicCategory={studio.updateSeismicItemCategory}
                      onDeleteSeismicItem={studio.deleteSeismicItem}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </CmpPlatformLayout>
  );
};
