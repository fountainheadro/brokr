import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { auth } from "../lib/firebase";
import {
  ADMIN_LAYER_META,
  CARTIER_CATEGORY_META,
  createEmptyCityH3Bundle,
  DEFAULT_ZONE_COLORS,
  getAdminLayerData,
  getCityCenterCoords,
  isBucharestCity,
  SEISMIC_RISK_CATEGORY_META,
  TRANSPORT_CATEGORY_META,
  type CityH3Bundle,
  type ConfiguredH3CitySummary,
  type GeoAdminLayerType,
  type GeoCartierCategory,
  type GeoCellFeatureTag,
  type GeoExtraAdminLayerType,
  type GeoParentGroup,
  type GeoPoiCategory,
  type GeoPoiItem,
  type GeoPoiKind,
  type GeoSeismicBuildingItem,
  type GeoSeismicImportSourceType,
  type GeoSeismicRiskCategory,
  type GeoTransportCategory,
  type GeoZoneDefinition,
  type H3TestPinAreaSummary,
} from "../core/geo/typ_h3-grid";
import {
  applySeismicRiskDiff,
  computeSeismicRiskDiff,
  type ParsedSeismicBuildingCandidate,
  type SeismicRiskDiffResult,
} from "../core/geo/utl_seismic-risk-parser";
import {
  getHeightBandForRegime,
  HEIGHT_BAND_META,
  type GeoHeightBandId,
} from "../core/geo/utl_height-regime";
import {
  buildH3TestPinAreaSummary,
  computeBarrierAwareRingMap,
  latLngToBaseCell,
  normalizeGeoTextKey,
} from "../core/geo/utl_h3-engine";
import {
  createCityH3Entry,
  listConfiguredH3Cities,
  loadCityH3Bundle,
  saveCityH3Bundle,
} from "../core/geo/svc_geo-grid-store";

export type GeoStudioTool = "pan" | "brush" | "polygon" | "eraser" | "test-pin" | "add-point";

export interface GeoStudioLayerVisibility {
  baseGrid: boolean;
  oras: boolean;
  sector: boolean;
  cartier: boolean;
  zona: boolean;
  transportPois: boolean;
  poiItems: boolean;
  seismicRisk: boolean;
  heightRegime: boolean;
}

export interface SeismicImportRequest {
  mode: "url" | "file" | "text";
  url?: string;
  fileName?: string;
  mimeType?: string;
  fileBase64?: string;
  text?: string;
}

export interface PendingSeismicImportState {
  diff: SeismicRiskDiffResult;
  sourceType: GeoSeismicImportSourceType;
  importMethod: "url" | "file" | "text";
  sourceLabel: string;
  sourceUrl?: string;
  detectedFormat: "json" | "table" | "text";
  sourceKind: string;
  extractedChars: number;
  pagesParsed?: number;
  discoveredPdfUrls?: Array<{ url: string; label: string }>;
}

export interface SeismicGeocodeProgress {
  processed: number;
  total: number;
  resolved: number;
  failed: number;
}

export interface GeoStudioBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

interface GridUndoSnapshot {
  cartierCellZones: Record<string, string>;
  orasCellZones: Record<string, string>;
  sectorCellZones: Record<string, string>;
  zonaCellZones: Record<string, string>;
  cellFeatures: Record<string, GeoCellFeatureTag[]>;
  pois: GeoPoiItem[];
  seismicItems: GeoSeismicBuildingItem[];
}

const MAX_UNDO_STEPS = 20;

export { getAdminLayerData };

export function useGeoGridStudio() {
  /** `null` = City Cards overview; non-null = City Map Studio detail view */
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [bundle, setBundle] = useState<CityH3Bundle>(() => createEmptyCityH3Bundle("București"));
  const [configuredCities, setConfiguredCities] = useState<ConfiguredH3CitySummary[]>([]);
  const [isLoadingCities, setIsLoadingCities] = useState<boolean>(true);
  const [isLoadingCity, setIsLoadingCity] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isCreatingCity, setIsCreatingCity] = useState<boolean>(false);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [isImportingSeismic, setIsImportingSeismic] = useState<boolean>(false);
  const [isGeocodingSeismic, setIsGeocodingSeismic] = useState<boolean>(false);
  const [seismicGeocodeProgress, setSeismicGeocodeProgress] =
    useState<SeismicGeocodeProgress | null>(null);
  const [pendingSeismicImport, setPendingSeismicImport] =
    useState<PendingSeismicImportState | null>(null);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  /** Horizontal parent group tabs above the map: Toate | Administrativ | Transport | Puncte de Interes | Risc seismic */
  const [activeGroup, setActiveGroup] = useState<GeoParentGroup>("all");
  /** Active sub-layer inside Administrativ: Oraș | Sector | Cartier | Zonă */
  const [activeAdminLayer, setActiveAdminLayer] = useState<GeoAdminLayerType>("cartier");

  const [activeTool, setActiveToolState] = useState<GeoStudioTool>("pan");
  const [brushRadius, setBrushRadius] = useState<number>(1);
  const [activeZoneId, setActiveZoneId] = useState<string | null>(null);
  const [activePoiId, setActivePoiId] = useState<string | null>(null);
  const [activeSeismicId, setActiveSeismicId] = useState<string | null>(null);

  const [layers, setLayers] = useState<GeoStudioLayerVisibility>({
    baseGrid: true,
    oras: true,
    sector: true,
    cartier: true,
    zona: true,
    transportPois: true,
    poiItems: true,
    seismicRisk: true,
    heightRegime: false,
  });

  const [visibleTransportCategories, setVisibleTransportCategories] = useState<
    Record<GeoTransportCategory, boolean>
  >(() =>
    Object.fromEntries(
      TRANSPORT_CATEGORY_META.map((m) => [m.id, true])
    ) as Record<GeoTransportCategory, boolean>
  );

  const [visiblePoiCategories, setVisiblePoiCategories] = useState<
    Record<GeoCartierCategory, boolean>
  >(() =>
    Object.fromEntries(
      CARTIER_CATEGORY_META.map((m) => [m.id, true])
    ) as Record<GeoCartierCategory, boolean>
  );

  const [visibleSeismicCategories, setVisibleSeismicCategories] = useState<
    Record<GeoSeismicRiskCategory, boolean>
  >(() =>
    Object.fromEntries(
      SEISMIC_RISK_CATEGORY_META.map((m) => [m.id, true])
    ) as Record<GeoSeismicRiskCategory, boolean>
  );

  const [visibleHeightBands, setVisibleHeightBands] = useState<
    Record<GeoHeightBandId, boolean>
  >(() =>
    Object.fromEntries(
      HEIGHT_BAND_META.map((m) => [m.id, true])
    ) as Record<GeoHeightBandId, boolean>
  );

  const [testPin, setTestPin] = useState<{ lat: number; lng: number } | null>(null);
  const [selectedPoiPoint, setSelectedPoiPoint] = useState<{
    lat: number;
    lng: number;
    h3Index: string;
  } | null>(null);

  const [undoStack, setUndoStack] = useState<GridUndoSnapshot[]>([]);
  const bundleRef = useRef(bundle);
  bundleRef.current = bundle;
  const geocodeAbortRef = useRef<AbortController | null>(null);
  const isGeocodingRef = useRef<boolean>(false);
  const attemptedGeocodeIdsRef = useRef<Set<string>>(new Set());
  const userPausedGeocodeRef = useRef<boolean>(false);

  const refreshConfiguredCities = useCallback(async () => {
    setIsLoadingCities(true);
    try {
      const list = await listConfiguredH3Cities();
      setConfiguredCities(list);
    } finally {
      setIsLoadingCities(false);
    }
  }, []);

  // Load city cards on initial mount
  useEffect(() => {
    refreshConfiguredCities();
  }, [refreshConfiguredCities]);

  const stopSeismicGeocoding = useCallback((pauseAuto = true) => {
    if (pauseAuto) {
      userPausedGeocodeRef.current = true;
    }
    if (geocodeAbortRef.current) {
      geocodeAbortRef.current.abort();
      geocodeAbortRef.current = null;
    }
    isGeocodingRef.current = false;
    setIsGeocodingSeismic(false);
  }, []);

  const loadCity = useCallback(async (cityName: string, forceRefresh = false) => {
    stopSeismicGeocoding(false);
    attemptedGeocodeIdsRef.current = new Set();
    userPausedGeocodeRef.current = false;
    setSeismicGeocodeProgress(null);
    setIsLoadingCity(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const { bundle: loaded } = await loadCityH3Bundle(cityName, { forceRefresh });
      setBundle(loaded);
      setActiveAdminLayer("cartier");
      setActiveZoneId(loaded.grid.zones[0]?.id || null);
      setActivePoiId(null);
      setActiveSeismicId(null);
      setPendingSeismicImport(null);
      setActiveToolState("pan");
      setUndoStack([]);
      setIsDirty(false);
      setTestPin(null);
      setSelectedPoiPoint(null);
    } catch (err: any) {
      setErrorMessage(err?.message || "Nu s-a putut încărca harta H3 pentru orașul selectat.");
    } finally {
      setIsLoadingCity(false);
    }
  }, [stopSeismicGeocoding]);

  const openCity = useCallback(
    (cityName: string) => {
      setSelectedCity(cityName);
      setActiveGroup("all");
      loadCity(cityName);
    },
    [loadCity]
  );

  const closeCity = useCallback(() => {
    stopSeismicGeocoding(false);
    attemptedGeocodeIdsRef.current = new Set();
    userPausedGeocodeRef.current = false;
    setSeismicGeocodeProgress(null);
    setSelectedCity(null);
    setActivePoiId(null);
    setActiveSeismicId(null);
    setPendingSeismicImport(null);
    setStatusMessage(null);
    setErrorMessage(null);
    setTestPin(null);
    setSelectedPoiPoint(null);
    refreshConfiguredCities();
  }, [refreshConfiguredCities, stopSeismicGeocoding]);

  useEffect(() => {
    return () => {
      if (geocodeAbortRef.current) {
        geocodeAbortRef.current.abort();
        geocodeAbortRef.current = null;
      }
      isGeocodingRef.current = false;
    };
  }, []);

  const createCity = useCallback(
    async (cityName: string): Promise<boolean> => {
      const trimmed = cityName.trim();
      if (!trimmed) return false;
      setIsCreatingCity(true);
      setErrorMessage(null);
      setStatusMessage(null);
      try {
        const created = await createCityH3Entry(trimmed);
        await refreshConfiguredCities();
        setSelectedCity(created.grid.cityName);
        setBundle(created);
        setActiveGroup("all");
        setActiveAdminLayer("cartier");
        setActiveZoneId(null);
        setActivePoiId(null);
        setActiveSeismicId(null);
        setPendingSeismicImport(null);
        setActiveToolState("pan");
        setUndoStack([]);
        setIsDirty(false);
        setStatusMessage(`Orașul „${created.grid.cityName}” a fost adăugat în Map Studio.`);
        return true;
      } catch (err: any) {
        setErrorMessage(err?.message || "Nu s-a putut crea orașul selectat.");
        return false;
      } finally {
        setIsCreatingCity(false);
      }
    },
    [refreshConfiguredCities]
  );

  /** Guarded tool setter: Transport & POI allow pan/add-point/test-pin; Risc seismic & Regim înălțime allow pan/test-pin */
  const setActiveTool = useCallback(
    (tool: GeoStudioTool) => {
      if (
        (activeGroup === "risc_seismic" || activeGroup === "regim_inaltime") &&
        tool !== "pan" &&
        tool !== "test-pin"
      ) {
        setActiveToolState("pan");
        return;
      }
      if (
        (activeGroup === "transport" || activeGroup === "poi") &&
        tool !== "pan" &&
        tool !== "add-point" &&
        tool !== "test-pin"
      ) {
        setActiveToolState("pan");
        return;
      }
      if (
        activeGroup !== "transport" &&
        activeGroup !== "poi" &&
        tool === "add-point"
      ) {
        setActiveToolState("pan");
        return;
      }
      if (tool === "brush") {
        setBrushRadius((prev) => (prev > 3 ? 3 : prev));
      }
      setActiveToolState(tool);
    },
    [activeGroup]
  );

  // Switch active parent group tab (Toate | Administrativ | Transport | Puncte de Interes | Risc seismic | Regim înălțime)
  const selectGroup = useCallback((group: GeoParentGroup) => {
    setActiveGroup(group);
    setSelectedPoiPoint(null);
    if (group === "all") {
      setLayers((prev) => ({
        ...prev,
        oras: true,
        sector: true,
        cartier: true,
        zona: true,
        transportPois: true,
        poiItems: true,
        seismicRisk: true,
      }));
      setVisibleTransportCategories(
        Object.fromEntries(
          TRANSPORT_CATEGORY_META.map((m) => [m.id, true])
        ) as Record<GeoTransportCategory, boolean>
      );
      setVisiblePoiCategories(
        Object.fromEntries(
          CARTIER_CATEGORY_META.map((m) => [m.id, true])
        ) as Record<GeoCartierCategory, boolean>
      );
      setVisibleSeismicCategories(
        Object.fromEntries(
          SEISMIC_RISK_CATEGORY_META.map((m) => [m.id, true])
        ) as Record<GeoSeismicRiskCategory, boolean>
      );
      setVisibleHeightBands(
        Object.fromEntries(
          HEIGHT_BAND_META.map((m) => [m.id, true])
        ) as Record<GeoHeightBandId, boolean>
      );
      setActiveToolState((curr) => (curr === "add-point" ? "pan" : curr));
    } else if (group === "administrativ") {
      setActiveToolState((curr) => (curr === "add-point" ? "pan" : curr));
    } else if (
      group === "transport" ||
      group === "poi" ||
      group === "risc_seismic" ||
      group === "regim_inaltime"
    ) {
      setActiveToolState((curr) => (curr === "test-pin" ? "test-pin" : "pan"));
    }
  }, []);

  // Switch administrative sub-layer (Oraș | Sector | Cartier | Zonă) and solo it on the map when requested
  const selectAdminLayer = useCallback(
    (layer: GeoAdminLayerType, options?: { soloOnMap?: boolean }) => {
      const targetLayer =
        layer === "sector" && selectedCity && !isBucharestCity(selectedCity) ? "cartier" : layer;
      setActiveAdminLayer(targetLayer);
      const data = getAdminLayerData(bundleRef.current, targetLayer);
      setActiveZoneId(data.zones[0]?.id || null);

      const shouldSolo = options?.soloOnMap ?? true;
      if (shouldSolo) {
        setLayers((prev) => ({
          ...prev,
          oras: targetLayer === "oras",
          sector: targetLayer === "sector",
          cartier: targetLayer === "cartier",
          zona: targetLayer === "zona",
        }));
      }
    },
    [selectedCity]
  );

  const selectTransportCategoryFilter = useCallback((cat: "all" | GeoTransportCategory) => {
    setVisibleTransportCategories(
      Object.fromEntries(
        TRANSPORT_CATEGORY_META.map((m) => [m.id, cat === "all" ? true : m.id === cat])
      ) as Record<GeoTransportCategory, boolean>
    );
  }, []);

  const toggleTransportCategory = useCallback((cat: GeoTransportCategory) => {
    setVisibleTransportCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  }, []);

  const selectPoiCategoryFilter = useCallback((cat: "all" | GeoCartierCategory) => {
    setVisiblePoiCategories(
      Object.fromEntries(
        CARTIER_CATEGORY_META.map((m) => [m.id, cat === "all" ? true : m.id === cat])
      ) as Record<GeoCartierCategory, boolean>
    );
  }, []);

  const togglePoiCategory = useCallback((cat: GeoCartierCategory) => {
    setVisiblePoiCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  }, []);

  const selectSeismicCategoryFilter = useCallback((cat: "all" | GeoSeismicRiskCategory) => {
    setVisibleSeismicCategories(
      Object.fromEntries(
        SEISMIC_RISK_CATEGORY_META.map((m) => [m.id, cat === "all" ? true : m.id === cat])
      ) as Record<GeoSeismicRiskCategory, boolean>
    );
  }, []);

  const toggleSeismicCategory = useCallback((cat: GeoSeismicRiskCategory) => {
    setVisibleSeismicCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  }, []);

  const selectHeightBandFilter = useCallback((band: "all" | GeoHeightBandId) => {
    setVisibleHeightBands(
      Object.fromEntries(
        HEIGHT_BAND_META.map((m) => [m.id, band === "all" ? true : m.id === band])
      ) as Record<GeoHeightBandId, boolean>
    );
  }, []);

  const toggleHeightBand = useCallback((band: GeoHeightBandId) => {
    setVisibleHeightBands((prev) => ({ ...prev, [band]: !prev[band] }));
  }, []);

  const pushUndoSnapshot = useCallback(() => {
    const current = bundleRef.current;
    const snap: GridUndoSnapshot = {
      cartierCellZones: { ...current.grid.cellZones },
      orasCellZones: { ...current.adminLayers.oras.cellZones },
      sectorCellZones: { ...current.adminLayers.sector.cellZones },
      zonaCellZones: { ...current.adminLayers.zona.cellZones },
      cellFeatures: Object.fromEntries(
        Object.entries(current.grid.cellFeatures).map(([k, v]) => [k, [...v]])
      ),
      pois: [...current.pois.pois],
      seismicItems: [...current.seismicRisk.items],
    };
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), snap]);
  }, []);

  const undo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setBundle((curr) => ({
        ...curr,
        grid: {
          ...curr.grid,
          cellZones: last.cartierCellZones,
          cellFeatures: last.cellFeatures,
        },
        adminLayers: {
          ...curr.adminLayers,
          oras: { ...curr.adminLayers.oras, cellZones: last.orasCellZones },
          sector: { ...curr.adminLayers.sector, cellZones: last.sectorCellZones },
          zona: { ...curr.adminLayers.zona, cellZones: last.zonaCellZones },
        },
        pois: {
          ...curr.pois,
          pois: last.pois,
        },
        seismicRisk: {
          ...curr.seismicRisk,
          items: last.seismicItems,
        },
      }));
      setIsDirty(true);
      return prev.slice(0, -1);
    });
  }, []);

  const toggleLayer = useCallback((key: keyof GeoStudioLayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  /** Mutates the active administrative layer (`cartier` or `oras`/`sector`/`zona`) */
  const mutateAdminLayer = useCallback(
    (
      layer: GeoAdminLayerType,
      updater: (prev: { zones: GeoZoneDefinition[]; cellZones: Record<string, string> }) => {
        zones: GeoZoneDefinition[];
        cellZones: Record<string, string>;
      }
    ) => {
      setBundle((curr) => {
        if (layer === "cartier") {
          const next = updater({ zones: curr.grid.zones, cellZones: curr.grid.cellZones });
          return {
            ...curr,
            grid: {
              ...curr.grid,
              zones: next.zones,
              cellZones: next.cellZones,
            },
          };
        }
        const extraKey: GeoExtraAdminLayerType = layer;
        const existingLayer = curr.adminLayers[extraKey];
        const next = updater({
          zones: existingLayer.zones,
          cellZones: existingLayer.cellZones,
        });
        return {
          ...curr,
          adminLayers: {
            ...curr.adminLayers,
            [extraKey]: {
              ...existingLayer,
              zones: next.zones,
              cellZones: next.cellZones,
            },
          },
        };
      });
    },
    []
  );

  const createZone = useCallback(
    (input: { name: string; color?: string; sector?: string; microZonesText?: string }) => {
      const cleanName = input.name.trim();
      if (!cleanName) return null;
      const microZones = (input.microZonesText || "")
        .split(",")
        .map((m) => m.trim())
        .filter(Boolean);
      const id = `${activeAdminLayer.slice(0, 2)}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const existingData = getAdminLayerData(bundleRef.current, activeAdminLayer);
      const color =
        input.color ||
        DEFAULT_ZONE_COLORS[existingData.zones.length % DEFAULT_ZONE_COLORS.length];

      const nextZone: GeoZoneDefinition = {
        id,
        name: cleanName,
        color,
        ...(input.sector?.trim() ? { sector: input.sector.trim() } : {}),
        microZones,
      };

      mutateAdminLayer(activeAdminLayer, (prev) => ({
        ...prev,
        zones: [...prev.zones, nextZone],
      }));
      setActiveZoneId(id);
      setIsDirty(true);
      const layerLabel =
        ADMIN_LAYER_META.find((m) => m.id === activeAdminLayer)?.singularLabel || "Element";
      setStatusMessage(
        `${layerLabel} „${cleanName}” a fost adăugat. Selectează Pensula sau Poligonul pentru a desena celulele Res 10.`
      );
      return nextZone;
    },
    [activeAdminLayer, mutateAdminLayer]
  );

  const updateZone = useCallback(
    (
      zoneId: string,
      patch: { name?: string; color?: string; sector?: string; microZones?: string[] }
    ) => {
      let updatedLabel = "";
      mutateAdminLayer(activeAdminLayer, (prev) => ({
        ...prev,
        zones: prev.zones.map((z) => {
          if (z.id !== zoneId) return z;
          const nextName = patch.name !== undefined ? patch.name.trim() || z.name : z.name;
          updatedLabel = nextName;
          const nextSector =
            patch.sector !== undefined ? patch.sector.trim() || undefined : z.sector;
          const nextMicros =
            patch.microZones !== undefined
              ? patch.microZones.map((m) => m.trim()).filter(Boolean)
              : z.microZones;
          return {
            id: z.id,
            name: nextName,
            color: patch.color !== undefined ? patch.color : z.color,
            ...(nextSector ? { sector: nextSector } : {}),
            microZones: nextMicros,
          };
        }),
      }));
      setIsDirty(true);
      if (updatedLabel) {
        setStatusMessage(
          `„${updatedLabel}” a fost actualizat. Apasă „Salvează harta” pentru a persista modificările.`
        );
      }
    },
    [activeAdminLayer, mutateAdminLayer]
  );

  const deleteZone = useCallback(
    (zoneId: string) => {
      pushUndoSnapshot();
      mutateAdminLayer(activeAdminLayer, (prev) => {
        const nextZones = prev.zones.filter((z) => z.id !== zoneId);
        const nextCellZones: Record<string, string> = {};
        for (const [cellId, zId] of Object.entries(prev.cellZones)) {
          if (zId !== zoneId) nextCellZones[cellId] = zId;
        }
        return { zones: nextZones, cellZones: nextCellZones };
      });
      setActiveZoneId((curr) => {
        if (curr !== zoneId) return curr;
        const remaining = getAdminLayerData(bundleRef.current, activeAdminLayer).zones.filter(
          (z) => z.id !== zoneId
        );
        return remaining[0]?.id || null;
      });
      setIsDirty(true);
    },
    [activeAdminLayer, mutateAdminLayer, pushUndoSnapshot]
  );

  const applyCellsAction = useCallback(
    (cells: string[], mode: "paint" | "erase", recordUndo = true) => {
      if (!cells.length) return;
      // Transport & Puncte de Interes use individual point placement/editing only (no brush/polygon/eraser)
      if (activeGroup !== "administrativ" && activeGroup !== "all") return;

      if (mode === "paint" && !activeZoneId) {
        setErrorMessage(
          "Selectează sau creează mai întâi un element în panoul din dreapta înainte de a picta."
        );
        return;
      }
      if (recordUndo) pushUndoSnapshot();
      setErrorMessage(null);
      let didChange = false;

      mutateAdminLayer(activeAdminLayer, (prev) => {
        const nextCellZones = { ...prev.cellZones };
        for (const cellId of cells) {
          if (mode === "paint" && activeZoneId) {
            if (nextCellZones[cellId] !== activeZoneId) {
              nextCellZones[cellId] = activeZoneId;
              didChange = true;
            }
          } else if (cellId in nextCellZones) {
            delete nextCellZones[cellId];
            didChange = true;
          }
        }
        return didChange ? { ...prev, cellZones: nextCellZones } : prev;
      });
      setIsDirty(true);
    },
    [activeGroup, activeAdminLayer, activeZoneId, mutateAdminLayer, pushUndoSnapshot]
  );

  const importCellsAsUnnamedZone = useCallback(
    (cells: string[], sourceLabel: string) => {
      const uniqueCells = Array.from(new Set(cells.filter(Boolean)));
      if (uniqueCells.length === 0) return null;
      if (activeGroup !== "administrativ" && activeGroup !== "all") return null;

      pushUndoSnapshot();
      setErrorMessage(null);

      const existingData = getAdminLayerData(bundleRef.current, activeAdminLayer);
      const existingNames = new Set(
        existingData.zones.map((z) => z.name.trim().toLowerCase())
      );
      let zoneName = "Nedenumit";
      if (existingNames.has(zoneName.toLowerCase())) {
        let suffix = 2;
        while (existingNames.has(`nedenumit ${suffix}`)) {
          suffix++;
        }
        zoneName = `Nedenumit ${suffix}`;
      }

      const id = `${activeAdminLayer.slice(0, 2)}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const color =
        DEFAULT_ZONE_COLORS[existingData.zones.length % DEFAULT_ZONE_COLORS.length];

      const nextZone: GeoZoneDefinition = {
        id,
        name: zoneName,
        color,
        microZones: [],
      };

      mutateAdminLayer(activeAdminLayer, (prev) => {
        const nextCellZones = { ...prev.cellZones };
        for (const cellId of uniqueCells) {
          nextCellZones[cellId] = id;
        }
        return {
          zones: [...prev.zones, nextZone],
          cellZones: nextCellZones,
        };
      });

      setLayers((prev) => ({ ...prev, [activeAdminLayer]: true }));
      setActiveZoneId(id);
      setIsDirty(true);
      const targetLabel =
        ADMIN_LAYER_META.find((m) => m.id === activeAdminLayer)?.label || "Administrativ";
      setStatusMessage(
        `Au fost importate ${uniqueCells.length.toLocaleString("ro-RO")} celule din ${sourceLabel} ca „${zoneName}” în ${targetLabel}. Apasă „Salvează harta” pentru a persista.`
      );
      return nextZone;
    },
    [activeGroup, activeAdminLayer, mutateAdminLayer, pushUndoSnapshot]
  );

  const addManualPoi = useCallback(
    (input: {
      name: string;
      kind: GeoPoiKind;
      category: GeoPoiCategory;
      lat: number;
      lng: number;
      linesText?: string;
    }) => {
      const cleanName = input.name.trim();
      if (!cleanName || !Number.isFinite(input.lat) || !Number.isFinite(input.lng)) return;
      const h3Index = latLngToBaseCell(input.lat, input.lng);
      const lines =
        input.kind === "transport" && input.linesText
          ? input.linesText
              .split(/[,;/]+/)
              .map((l) => l.trim())
              .filter(Boolean)
          : undefined;

      const newPoi: GeoPoiItem = {
        id: `man_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        h3Index,
        kind: input.kind,
        category: input.category,
        name: cleanName,
        lat: Number(input.lat.toFixed(6)),
        lng: Number(input.lng.toFixed(6)),
        ...(lines && lines.length > 0 ? { lines } : {}),
        source: "manual",
        manualLocked: true,
      };

      pushUndoSnapshot();
      setBundle((prev) => ({
        ...prev,
        pois: {
          ...prev.pois,
          pois: [newPoi, ...prev.pois.pois],
        },
      }));
      setActivePoiId(newPoi.id);
      setSelectedPoiPoint(null);
      setIsDirty(true);
      setStatusMessage(
        `Punctul „${cleanName}” a fost adăugat pe hartă (${newPoi.lat}, ${newPoi.lng}).`
      );
    },
    [pushUndoSnapshot]
  );

  const updatePoi = useCallback(
    (
      poiId: string,
      patch: { name?: string; category?: GeoPoiCategory; linesText?: string }
    ) => {
      let updatedName = "";
      pushUndoSnapshot();
      setBundle((prev) => ({
        ...prev,
        pois: {
          ...prev.pois,
          pois: prev.pois.pois.map((p) => {
            if (p.id !== poiId) return p;
            const nextName = patch.name !== undefined ? patch.name.trim() || p.name : p.name;
            updatedName = nextName;
            const nextCategory = patch.category !== undefined ? patch.category : p.category;
            let nextLines = p.lines;
            if (p.kind === "transport" && patch.linesText !== undefined) {
              const parsed = patch.linesText
                .split(/[,;/]+/)
                .map((l) => l.trim())
                .filter(Boolean);
              nextLines = parsed.length > 0 ? parsed : undefined;
            }
            const next: GeoPoiItem = {
              ...p,
              name: nextName,
              category: nextCategory,
              manualLocked: true,
            };
            if (nextLines && nextLines.length > 0) {
              next.lines = nextLines;
            } else {
              delete next.lines;
            }
            return next;
          }),
        },
      }));
      setIsDirty(true);
      if (updatedName) {
        setStatusMessage(
          `Punctul „${updatedName}” a fost actualizat. Apasă „Salvează harta” pentru a persista.`
        );
      }
    },
    [pushUndoSnapshot]
  );

  const togglePoiLock = useCallback((poiId: string) => {
    setBundle((prev) => ({
      ...prev,
      pois: {
        ...prev.pois,
        pois: prev.pois.pois.map((p) =>
          p.id === poiId ? { ...p, manualLocked: !p.manualLocked } : p
        ),
      },
    }));
    setIsDirty(true);
  }, []);

  const deletePoi = useCallback(
    (poiId: string) => {
      pushUndoSnapshot();
      setBundle((prev) => ({
        ...prev,
        pois: {
          ...prev.pois,
          pois: prev.pois.pois.filter((p) => p.id !== poiId),
        },
      }));
      setActivePoiId((curr) => (curr === poiId ? null : curr));
      setIsDirty(true);
    },
    [pushUndoSnapshot]
  );

  const importFromOverpass = useCallback(
    async (
      bbox: GeoStudioBounds,
      options: { includeEnvironment: boolean; includePois: boolean; includeTransport: boolean }
    ) => {
      if (!auth.currentUser) {
        setErrorMessage("Sesiune expirată. Autentifică-te din nou ca Super Admin.");
        return;
      }
      setIsImporting(true);
      setErrorMessage(null);
      setStatusMessage(null);
      try {
        const token = await auth.currentUser.getIdToken();
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 45_000);
        let res: Response;
        const currentCityName = bundleRef.current.grid.cityName;
        try {
          res = await fetch("/api/platform/geo-grid/overpass-import", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            signal: controller.signal,
            body: JSON.stringify({ bbox, cityName: currentCityName, ...options }),
          });
        } finally {
          window.clearTimeout(timeoutId);
        }
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message || `Importul OSM a eșuat (HTTP ${res.status}).`);
        }

        const importedFeatures: Record<string, GeoCellFeatureTag[]> = json.data?.cellFeatures || {};
        const importedPois: GeoPoiItem[] = Array.isArray(json.data?.pois) ? json.data.pois : [];
        const stats = json.data?.stats || {};

        const makeCompositeKey = (p: GeoPoiItem) =>
          `${p.kind}|${p.category}|${normalizeGeoTextKey(p.name)}|${p.h3Index}`;

        const currentBundle = bundleRef.current;
        const nextFeatures: Record<string, GeoCellFeatureTag[]> = {
          ...currentBundle.grid.cellFeatures,
        };
        let addedFeatureCells = 0;
        for (const [cellId, tags] of Object.entries(importedFeatures)) {
          const existing = nextFeatures[cellId] || [];
          const merged = Array.from(new Set([...existing, ...tags]));
          if (merged.length > existing.length) {
            nextFeatures[cellId] = merged;
            addedFeatureCells++;
          }
        }

        // Strictly cumulative merge: preserve EVERY existing POI in place, only add net-new finds (no duplicates)
        const mergedPois: GeoPoiItem[] = currentBundle.pois.pois.map((p) => ({ ...p }));
        const indexById = new Map<string, number>();
        const indexByOsmCat = new Map<string, number>();
        const indexByOsmCartier = new Map<string, number>();
        const indexByComposite = new Map<string, number>();

        mergedPois.forEach((p, idx) => {
          indexById.set(p.id, idx);
          if (p.osmId) {
            indexByOsmCat.set(`${p.osmId}|${p.category}`, idx);
            if (p.kind !== "transport") indexByOsmCartier.set(p.osmId, idx);
          }
          indexByComposite.set(makeCompositeKey(p), idx);
        });

        let addedCount = 0;
        let enrichedLinesCount = 0;
        let enrichedMetaCount = 0;
        let skippedExistingCount = 0;

        for (const fresh of importedPois) {
          const compKey = makeCompositeKey(fresh);
          const osmCatKey = fresh.osmId ? `${fresh.osmId}|${fresh.category}` : null;
          let existingIdx =
            indexById.get(fresh.id) ??
            (osmCatKey ? indexByOsmCat.get(osmCatKey) : undefined) ??
            indexByComposite.get(compKey);

          // Fix previously misclassified unlocked OSM POIs (e.g. gas stations with shop=convenience saved under comert)
          if (
            existingIdx === undefined &&
            fresh.kind !== "transport" &&
            fresh.osmId &&
            (fresh.category === "benzinarii" ||
              fresh.category === "sanatate" ||
              fresh.category === "lacasuri_cult")
          ) {
            const sameOsmIdx = indexByOsmCartier.get(fresh.osmId);
            if (sameOsmIdx !== undefined) {
              const cand = mergedPois[sameOsmIdx];
              if (
                !cand.manualLocked &&
                cand.source !== "manual" &&
                cand.category === "comert"
              ) {
                mergedPois[sameOsmIdx] = {
                  ...cand,
                  category: fresh.category,
                  ...(fresh.perimeterPoints?.length
                    ? { perimeterPoints: fresh.perimeterPoints }
                    : {}),
                };
                if (osmCatKey) indexByOsmCat.set(osmCatKey, sameOsmIdx);
                indexByComposite.set(compKey, sameOsmIdx);
                enrichedMetaCount++;
                continue;
              }
            }
          }

          if (existingIdx !== undefined) {
            skippedExistingCount++;
            const existing = mergedPois[existingIdx];
            // Cumulatively enrich missing transit lines or perimeter anchors on unlocked OSM entries
            if (!existing.manualLocked && existing.source !== "manual") {
              if (
                fresh.kind === "transport" &&
                Array.isArray(fresh.lines) &&
                fresh.lines.length > 0
              ) {
                const existingLines = existing.lines || [];
                const lineMap = new Map<string, string>();
                for (const l of [...existingLines, ...fresh.lines]) {
                  const clean = String(l || "").trim();
                  if (clean && !lineMap.has(clean.toLowerCase())) {
                    lineMap.set(clean.toLowerCase(), clean);
                  }
                }
                if (lineMap.size > existingLines.length) {
                  mergedPois[existingIdx] = {
                    ...existing,
                    lines: Array.from(lineMap.values()).sort((a, b) =>
                      a.localeCompare(b, "ro", { numeric: true })
                    ),
                  };
                  enrichedLinesCount++;
                }
              } else if (
                Array.isArray(fresh.perimeterPoints) &&
                fresh.perimeterPoints.length > (existing.perimeterPoints?.length || 0)
              ) {
                mergedPois[existingIdx] = {
                  ...existing,
                  perimeterPoints: fresh.perimeterPoints,
                };
                enrichedMetaCount++;
              }
            }
            continue;
          }

          const newIdx = mergedPois.length;
          mergedPois.push(fresh);
          indexById.set(fresh.id, newIdx);
          if (osmCatKey) indexByOsmCat.set(osmCatKey, newIdx);
          if (fresh.osmId && fresh.kind !== "transport") {
            indexByOsmCartier.set(fresh.osmId, newIdx);
          }
          indexByComposite.set(compKey, newIdx);
          addedCount++;
        }

        if (addedCount > 0 || enrichedLinesCount > 0 || enrichedMetaCount > 0 || addedFeatureCells > 0) {
          pushUndoSnapshot();
          setBundle((prev) => ({
            ...prev,
            grid: {
              ...prev.grid,
              cellFeatures: nextFeatures,
            },
            pois: {
              ...prev.pois,
              pois: mergedPois,
            },
          }));
          setIsDirty(true);
        }

        const cityScopeNote = stats.cityBoundaryApplied
          ? ` (strict în limitele ${currentCityName})`
          : "";
        const itemLabel =
          options.includeTransport && !options.includePois
            ? "stații de transport"
            : options.includePois && !options.includeTransport
              ? "puncte de interes"
              : "elemente Transport & POI";

        if (addedCount > 0) {
          const keptNote =
            skippedExistingCount > 0 ? ` (${skippedExistingCount} deja existente păstrate)` : "";
          setStatusMessage(
            `Import OSM cumulativ${cityScopeNote}: +${addedCount} ${itemLabel} noi adăugate${keptNote}. Apasă „Salvează harta” pentru a persista.`
          );
        } else if (enrichedLinesCount > 0 || enrichedMetaCount > 0) {
          setStatusMessage(
            `Import OSM cumulativ${cityScopeNote}: ${enrichedLinesCount + enrichedMetaCount} elemente existente actualizate cu linii/perimetre (0 duplicate adăugate). Apasă „Salvează harta” pentru a persista.`
          );
        } else {
          setStatusMessage(
            `Import OSM cumulativ${cityScopeNote}: toate cele ${skippedExistingCount} ${itemLabel} găsite în zona vizibilă existau deja (0 duplicate adăugate).`
          );
        }
      } catch (err: any) {
        const isAbort = err?.name === "AbortError";
        setErrorMessage(
          isAbort
            ? "Importul OSM a depășit timpul limită. Fă zoom mai aproape și încearcă din nou."
            : err?.message || "Eroare la importul datelor OpenStreetMap."
        );
      } finally {
        setIsImporting(false);
      }
    },
    [pushUndoSnapshot]
  );

  const parseSeismicSource = useCallback(async (payload: SeismicImportRequest) => {
    if (!auth.currentUser) {
      setErrorMessage("Sesiune expirată. Autentifică-te din nou ca Super Admin.");
      return;
    }
    setIsImportingSeismic(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const token = await auth.currentUser.getIdToken();
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 45_000);
      let res: Response;
      try {
        res = await fetch("/api/platform/geo-grid/seismic-risk/parse", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            ...payload,
            cityName: bundleRef.current.grid.cityName,
          }),
        });
      } finally {
        window.clearTimeout(timeoutId);
      }

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success || !json?.data) {
        throw new Error(
          json?.error?.message || `Procesarea datelor de risc seismic a eșuat (HTTP ${res.status}).`
        );
      }

      const parsedItems: ParsedSeismicBuildingCandidate[] = Array.isArray(json.data.items)
        ? json.data.items
        : [];
      const sourceLabel = String(json.data.sourceLabel || "Import Risc seismic");
      const sourceUrl =
        typeof json.data.sourceUrl === "string" ? json.data.sourceUrl : payload.url;
      const discoveredPdfUrls = Array.isArray(json.data.discoveredPdfUrls)
        ? json.data.discoveredPdfUrls
        : undefined;

      const diff = computeSeismicRiskDiff(bundleRef.current.seismicRisk.items, parsedItems, {
        sourceType: payload.mode,
        sourceLabel,
        computeH3Index: latLngToBaseCell,
      });

      setPendingSeismicImport({
        diff,
        sourceType: payload.mode,
        importMethod: payload.mode,
        sourceLabel,
        ...(sourceUrl ? { sourceUrl } : {}),
        detectedFormat: json.data.detectedFormat || "text",
        sourceKind: String(json.data.sourceKind || payload.mode),
        extractedChars: Number(json.data.extractedChars) || 0,
        ...(typeof json.data.pagesParsed === "number"
          ? { pagesParsed: json.data.pagesParsed }
          : {}),
        ...(discoveredPdfUrls?.length ? { discoveredPdfUrls } : {}),
      });

      if (parsedItems.length === 0) {
        if (discoveredPdfUrls?.length) {
          setStatusMessage(
            `Pagina nu conține direct un tabel de imobile, dar am găsit ${discoveredPdfUrls.length} fișiere PDF oficiale pe pagină. Selectează unul mai jos pentru import direct.`
          );
        } else {
          setErrorMessage(
            "Nu au fost identificate imobile cu risc seismic în sursa furnizată. Verifică dacă conținutul include adrese și clase de risc (ex: RsI, RsII, RsIII, U1-U3)."
          );
        }
      } else if (diff.isInitialImport) {
        setStatusMessage(
          `Import inițial pregătit: ${diff.added.length} imobile identificate. Verifică sumarul și apasă „Aplică în stratul Risc seismic”.`
        );
      } else {
        setStatusMessage(
          `Diferențe detectate față de datele existente: +${diff.added.length} noi, ~${diff.updated.length} modificate, ${diff.unchangedCount} neschimbate${
            diff.removed.length > 0 ? `, ${diff.removed.length} absente din noua sursă` : ""
          }.`
        );
      }
    } catch (err: any) {
      const isAbort = err?.name === "AbortError";
      setErrorMessage(
        isAbort
          ? "Procesarea sursei a depășit timpul limită. Încearcă cu un fișier mai mic sau lipește textul direct."
          : err?.message || "Eroare la importul datelor pentru Risc seismic."
      );
    } finally {
      setIsImportingSeismic(false);
    }
  }, []);

  const applyPendingSeismicImport = useCallback(
    (options?: { removeMissing?: boolean }) => {
      if (!pendingSeismicImport) return;
      const { diff, importMethod, sourceUrl } = pendingSeismicImport;
      const removeMissing = Boolean(options?.removeMissing);

      pushUndoSnapshot();
      const nextItems = applySeismicRiskDiff(bundleRef.current.seismicRisk.items, diff, {
        removeMissing,
      });

      const removedApplied = removeMissing ? diff.removed.length : 0;
      const summaryText = diff.isInitialImport
        ? `Import inițial: +${diff.added.length} imobile adăugate`
        : `Actualizare diferențe: +${diff.added.length} adăugate, ~${diff.updated.length} actualizate${
            removedApplied > 0 ? `, -${removedApplied} eliminate` : ""
          }, ${diff.unchangedCount} neschimbate`;

      setBundle((prev) => ({
        ...prev,
        seismicRisk: {
          ...prev.seismicRisk,
          items: nextItems,
          ...(sourceUrl ? { lastSourceUrl: sourceUrl } : {}),
          lastImportMethod: importMethod,
          lastImportSummary: summaryText,
          updatedAt: new Date().toISOString(),
        },
      }));
      userPausedGeocodeRef.current = false;
      setPendingSeismicImport(null);
      setIsDirty(true);
      setErrorMessage(null);
      setStatusMessage(
        `${summaryText}. Total în stratul Risc seismic: ${nextItems.length}. Se localizează automat coordonatele pe hartă...`
      );
    },
    [pendingSeismicImport, pushUndoSnapshot]
  );

  const geocodeMissingSeismicItems = useCallback(
    async (options?: { forceRetry?: boolean }) => {
      if (isGeocodingRef.current) return;
      if (!auth.currentUser) return;

      const forceRetry = Boolean(options?.forceRetry);
      if (forceRetry) {
        attemptedGeocodeIdsRef.current = new Set();
        userPausedGeocodeRef.current = false;
      }

      const currentBundle = bundleRef.current;
      const missing = currentBundle.seismicRisk.items.filter((it) => {
        const hasCoords =
          typeof it.lat === "number" &&
          typeof it.lng === "number" &&
          Number.isFinite(it.lat) &&
          Number.isFinite(it.lng);
        if (hasCoords) return false;
        if (!forceRetry && attemptedGeocodeIdsRef.current.has(it.id)) return false;
        return Boolean(it.address && it.address.trim());
      });

      if (missing.length === 0) return;

      const cityName = currentBundle.grid.cityName || "București";
      const citySlugTarget = currentBundle.grid.citySlug;
      const fallbackCenter = getCityCenterCoords(cityName);
      const centerLat = Number.isFinite(currentBundle.grid.centerLat)
        ? currentBundle.grid.centerLat
        : fallbackCenter.lat;
      const centerLng = Number.isFinite(currentBundle.grid.centerLng)
        ? currentBundle.grid.centerLng
        : fallbackCenter.lng;

      const controller = new AbortController();
      geocodeAbortRef.current = controller;
      isGeocodingRef.current = true;
      setIsGeocodingSeismic(true);

      const BATCH_SIZE = 35;
      let processed = 0;
      let resolvedTotal = 0;
      let failedTotal = 0;

      setSeismicGeocodeProgress({
        processed: 0,
        total: missing.length,
        resolved: 0,
        failed: 0,
      });

      try {
        for (let i = 0; i < missing.length; i += BATCH_SIZE) {
          if (controller.signal.aborted) break;
          if (bundleRef.current.grid.citySlug !== citySlugTarget) break;

          const chunk = missing.slice(i, i + BATCH_SIZE);
          for (const it of chunk) {
            attemptedGeocodeIdsRef.current.add(it.id);
          }

          const token = await auth.currentUser?.getIdToken();
          if (!token || controller.signal.aborted) break;

          const res = await fetch("/api/platform/geo-grid/seismic-risk/geocode", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            signal: controller.signal,
            body: JSON.stringify({
              cityName,
              centerLat,
              centerLng,
              items: chunk.map((it) => ({
                id: it.id,
                address: it.address,
                ...(it.street ? { street: it.street } : {}),
                ...(it.number ? { number: it.number } : {}),
                ...(it.bloc ? { bloc: it.bloc } : {}),
                ...(it.sector ? { sector: it.sector } : {}),
              })),
            }),
          });

          const json = await res.json().catch(() => ({}));
          if (!res.ok || !json?.success) {
            failedTotal += chunk.length;
            processed += chunk.length;
            setSeismicGeocodeProgress({
              processed,
              total: missing.length,
              resolved: resolvedTotal,
              failed: failedTotal,
            });
            continue;
          }

          const resolvedList: Array<{ id: string; lat: number; lng: number }> = Array.isArray(
            json.data?.resolved
          )
            ? json.data.resolved
            : [];
          const resolvedMap = new Map<string, { lat: number; lng: number }>();
          for (const r of resolvedList) {
            if (r?.id && Number.isFinite(r.lat) && Number.isFinite(r.lng)) {
              resolvedMap.set(r.id, { lat: r.lat, lng: r.lng });
            }
          }

          if (resolvedMap.size > 0 && !controller.signal.aborted) {
            const now = new Date().toISOString();
            setBundle((prev) => {
              if (prev.grid.citySlug !== citySlugTarget) return prev;
              return {
                ...prev,
                seismicRisk: {
                  ...prev.seismicRisk,
                  items: prev.seismicRisk.items.map((it) => {
                    const hit = resolvedMap.get(it.id);
                    if (!hit) return it;
                    return {
                      ...it,
                      lat: Number(hit.lat.toFixed(6)),
                      lng: Number(hit.lng.toFixed(6)),
                      h3Index: latLngToBaseCell(hit.lat, hit.lng),
                      updatedAt: now,
                    };
                  }),
                },
              };
            });
            setIsDirty(true);
          }

          resolvedTotal += resolvedMap.size;
          failedTotal += Math.max(0, chunk.length - resolvedMap.size);
          processed += chunk.length;
          setSeismicGeocodeProgress({
            processed,
            total: missing.length,
            resolved: resolvedTotal,
            failed: failedTotal,
          });
        }

        if (!controller.signal.aborted && resolvedTotal > 0) {
          setStatusMessage(
            `Au fost localizate pe hartă ${resolvedTotal} din ${processed} imobile Risc seismic. Apasă „Salvează harta” pentru a persista coordonatele.`
          );
        }
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          setErrorMessage(
            err?.message || "Eroare la localizarea coordonatelor pentru stratul Risc seismic."
          );
        }
      } finally {
        if (geocodeAbortRef.current === controller) {
          geocodeAbortRef.current = null;
        }
        isGeocodingRef.current = false;
        setIsGeocodingSeismic(false);
      }
    },
    []
  );

  // Automatically geocode any seismic buildings missing coordinates when viewing Risc seismic, Regim înălțime, or Toate
  useEffect(() => {
    if (!selectedCity || isLoadingCity || isGeocodingSeismic) return;
    if (userPausedGeocodeRef.current) return;
    const isSeismicVisibleTab =
      activeGroup === "risc_seismic" ||
      activeGroup === "regim_inaltime" ||
      (activeGroup === "all" && layers.seismicRisk);
    if (!isSeismicVisibleTab) return;

    const hasUnattemptedMissing = bundle.seismicRisk.items.some((it) => {
      const hasCoords =
        typeof it.lat === "number" &&
        typeof it.lng === "number" &&
        Number.isFinite(it.lat) &&
        Number.isFinite(it.lng);
      return !hasCoords && !attemptedGeocodeIdsRef.current.has(it.id) && Boolean(it.address?.trim());
    });
    if (!hasUnattemptedMissing) return;

    void geocodeMissingSeismicItems();
  }, [
    selectedCity,
    isLoadingCity,
    isGeocodingSeismic,
    activeGroup,
    layers.seismicRisk,
    bundle.seismicRisk.items,
    geocodeMissingSeismicItems,
  ]);

  const cancelPendingSeismicImport = useCallback(() => {
    setPendingSeismicImport(null);
  }, []);

  const toggleSeismicLock = useCallback((itemId: string) => {
    setBundle((prev) => ({
      ...prev,
      seismicRisk: {
        ...prev.seismicRisk,
        items: prev.seismicRisk.items.map((it) =>
          it.id === itemId ? { ...it, manualLocked: !it.manualLocked } : it
        ),
      },
    }));
    setIsDirty(true);
  }, []);

  const updateSeismicItemCategory = useCallback(
    (itemId: string, category: GeoSeismicRiskCategory) => {
      pushUndoSnapshot();
      const now = new Date().toISOString();
      setBundle((prev) => ({
        ...prev,
        seismicRisk: {
          ...prev.seismicRisk,
          items: prev.seismicRisk.items.map((it) =>
            it.id === itemId
              ? { ...it, category, manualLocked: true, updatedAt: now }
              : it
          ),
        },
      }));
      setIsDirty(true);
    },
    [pushUndoSnapshot]
  );

  const deleteSeismicItem = useCallback(
    (itemId: string) => {
      pushUndoSnapshot();
      setBundle((prev) => ({
        ...prev,
        seismicRisk: {
          ...prev.seismicRisk,
          items: prev.seismicRisk.items.filter((it) => it.id !== itemId),
        },
      }));
      setActiveSeismicId((curr) => (curr === itemId ? null : curr));
      setIsDirty(true);
    },
    [pushUndoSnapshot]
  );

  const saveBundle = useCallback(async () => {
    setIsSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const saved = await saveCityH3Bundle(bundleRef.current);
      setBundle(saved);
      setIsDirty(false);
      const adminTotal =
        saved.grid.zones.length +
        saved.adminLayers.oras.zones.length +
        saved.adminLayers.sector.zones.length +
        saved.adminLayers.zona.zones.length;
      const savedTransport = saved.pois.pois.filter((p) => p.kind === "transport").length;
      const savedPoi = saved.pois.pois.length - savedTransport;
      const savedSeismic = saved.seismicRisk.items.length;
      setStatusMessage(
        `Salvat în Firestore pentru ${saved.grid.cityName}: ${adminTotal} Administrativ, ${savedTransport} Transport, ${savedPoi} Puncte de interes, ${savedSeismic} Risc seismic.`
      );
      refreshConfiguredCities();
    } catch (err: any) {
      setErrorMessage(err?.message || "Salvarea hărții H3 a eșuat.");
    } finally {
      setIsSaving(false);
    }
  }, [refreshConfiguredCities]);

  const clearMessages = useCallback(() => {
    setStatusMessage(null);
    setErrorMessage(null);
  }, []);

  const testRingMap: Map<string, number> | null = useMemo(() => {
    if (!testPin) return null;
    const centerCell = latLngToBaseCell(testPin.lat, testPin.lng);
    // Use unobstructed k=6 H3 ring so invisible legacy cellFeatures never carve out parks/lakes/gas stations
    return computeBarrierAwareRingMap(centerCell, 6, {});
  }, [testPin]);

  const testAreaSummary: H3TestPinAreaSummary | null = useMemo(() => {
    if (!testPin || !testRingMap) return null;
    return buildH3TestPinAreaSummary(testPin.lat, testPin.lng, bundle, testRingMap);
  }, [testPin, testRingMap, bundle]);

  const cityCenter = useMemo(
    () => ({
      lat: bundle.grid.centerLat || getCityCenterCoords(selectedCity || "București").lat,
      lng: bundle.grid.centerLng || getCityCenterCoords(selectedCity || "București").lng,
    }),
    [bundle.grid.centerLat, bundle.grid.centerLng, selectedCity]
  );

  /** Effective visibility filtered strictly by the active horizontal group tab */
  const effectiveLayers = useMemo<GeoStudioLayerVisibility>(() => {
    if (activeGroup === "administrativ") {
      return {
        ...layers,
        transportPois: false,
        poiItems: false,
        seismicRisk: false,
        heightRegime: false,
      };
    }
    if (activeGroup === "transport") {
      return {
        ...layers,
        oras: false,
        sector: false,
        cartier: false,
        zona: false,
        transportPois: true,
        poiItems: false,
        seismicRisk: false,
        heightRegime: false,
      };
    }
    if (activeGroup === "poi") {
      return {
        ...layers,
        oras: false,
        sector: false,
        cartier: false,
        zona: false,
        transportPois: false,
        poiItems: true,
        seismicRisk: false,
        heightRegime: false,
      };
    }
    if (activeGroup === "risc_seismic") {
      return {
        ...layers,
        oras: false,
        sector: false,
        cartier: false,
        zona: false,
        transportPois: false,
        poiItems: false,
        seismicRisk: true,
        heightRegime: false,
      };
    }
    if (activeGroup === "regim_inaltime") {
      return {
        ...layers,
        oras: false,
        sector: false,
        cartier: false,
        zona: false,
        transportPois: false,
        poiItems: false,
        seismicRisk: false,
        heightRegime: true,
      };
    }
    return layers;
  }, [activeGroup, layers]);

  const stats = useMemo(() => {
    const countCellsByZone = (cellZones: Record<string, string>) => {
      const counts: Record<string, number> = {};
      for (const zId of Object.values(cellZones)) {
        counts[zId] = (counts[zId] || 0) + 1;
      }
      return counts;
    };

    const adminLayerCounts: Record<GeoAdminLayerType, number> = {
      oras: bundle.adminLayers.oras.zones.length,
      sector: bundle.adminLayers.sector.zones.length,
      cartier: bundle.grid.zones.length,
      zona: bundle.adminLayers.zona.zones.length,
    };

    const activeData = getAdminLayerData(bundle, activeAdminLayer);
    const zoneCellCounts = countCellsByZone(activeData.cellZones);

    const transportCount = bundle.pois.pois.filter((p) => p.kind === "transport").length;
    const poiCount = bundle.pois.pois.filter((p) => p.kind !== "transport").length;
    const seismicRiskCount = bundle.seismicRisk.items.length;
    const heightRegimeCount = bundle.seismicRisk.items.filter(
      (item) => Boolean(item.heightRegime && getHeightBandForRegime(item.heightRegime))
    ).length;
    const adminTotalCount =
      adminLayerCounts.oras +
      adminLayerCounts.sector +
      adminLayerCounts.cartier +
      adminLayerCounts.zona;

    return {
      adminTotalCount,
      adminLayerCounts,
      transportCount,
      poiCount,
      seismicRiskCount,
      heightRegimeCount,
      totalElements: adminTotalCount + transportCount + poiCount + seismicRiskCount,
      zoneCellCounts,
    };
  }, [bundle, activeAdminLayer]);

  return {
    selectedCity,
    openCity,
    closeCity,
    createCity,
    bundle,
    cityCenter,
    configuredCities,
    isLoadingCities,
    isLoadingCity,
    isCreatingCity,
    isSaving,
    isImporting,
    isImportingSeismic,
    isGeocodingSeismic,
    seismicGeocodeProgress,
    pendingSeismicImport,
    isDirty,
    statusMessage,
    errorMessage,
    clearMessages,
    activeGroup,
    selectGroup,
    activeAdminLayer,
    selectAdminLayer,
    activeTool,
    setActiveTool,
    brushRadius,
    setBrushRadius,
    activeZoneId,
    setActiveZoneId,
    activePoiId,
    setActivePoiId,
    activeSeismicId,
    setActiveSeismicId,
    layers,
    effectiveLayers,
    toggleLayer,
    visibleTransportCategories,
    visiblePoiCategories,
    visibleSeismicCategories,
    visibleHeightBands,
    selectTransportCategoryFilter,
    toggleTransportCategory,
    selectPoiCategoryFilter,
    togglePoiCategory,
    selectSeismicCategoryFilter,
    toggleSeismicCategory,
    selectHeightBandFilter,
    toggleHeightBand,
    canUndo: undoStack.length > 0,
    undo,
    pushUndoSnapshot,
    createZone,
    updateZone,
    deleteZone,
    applyCellsAction,
    importCellsAsUnnamedZone,
    addManualPoi,
    updatePoi,
    togglePoiLock,
    deletePoi,
    importFromOverpass,
    parseSeismicSource,
    applyPendingSeismicImport,
    cancelPendingSeismicImport,
    geocodeMissingSeismicItems,
    stopSeismicGeocoding,
    toggleSeismicLock,
    updateSeismicItemCategory,
    deleteSeismicItem,
    saveBundle,
    testPin,
    setTestPin,
    testRingMap,
    testAreaSummary,
    selectedPoiPoint,
    setSelectedPoiPoint,
    stats,
  };
}
