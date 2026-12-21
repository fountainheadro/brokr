import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { auth } from "../lib/firebase";
import {
  ADMIN_LAYER_META,
  CARTIER_CATEGORY_META,
  createEmptyCityH3Bundle,
  DEFAULT_ZONE_COLORS,
  getCityCenterCoords,
  isBucharestCity,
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
  type GeoTransportCategory,
  type GeoZoneDefinition,
  type H3PinResolutionResult,
  type H3TestPinAreaSummary,
} from "../core/geo/typ_h3-grid";
import {
  buildH3TestPinAreaSummary,
  computeBarrierAwareRingMap,
  latLngToBaseCell,
  resolveH3PinContext,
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
}

const MAX_UNDO_STEPS = 20;

export function getAdminLayerData(
  bundle: CityH3Bundle,
  layer: GeoAdminLayerType
): { zones: GeoZoneDefinition[]; cellZones: Record<string, string> } {
  if (layer === "cartier") {
    return { zones: bundle.grid.zones, cellZones: bundle.grid.cellZones };
  }
  const extra = bundle.adminLayers[layer];
  return {
    zones: extra?.zones || [],
    cellZones: extra?.cellZones || {},
  };
}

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
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  /** Horizontal parent group tabs above the map: Toate | Administrativ | Transport | Puncte de Interes */
  const [activeGroup, setActiveGroup] = useState<GeoParentGroup>("all");
  /** Active sub-layer inside Administrativ: Oraș | Sector | Cartier | Zonă */
  const [activeAdminLayer, setActiveAdminLayer] = useState<GeoAdminLayerType>("cartier");

  const [activeTool, setActiveToolState] = useState<GeoStudioTool>("pan");
  const [brushRadius, setBrushRadius] = useState<number>(1);
  const [activeZoneId, setActiveZoneId] = useState<string | null>(null);
  const [activePoiId, setActivePoiId] = useState<string | null>(null);

  const [layers, setLayers] = useState<GeoStudioLayerVisibility>({
    baseGrid: true,
    oras: true,
    sector: true,
    cartier: true,
    zona: true,
    transportPois: true,
    poiItems: true,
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

  const [testPin, setTestPin] = useState<{ lat: number; lng: number } | null>(null);
  const [selectedPoiPoint, setSelectedPoiPoint] = useState<{
    lat: number;
    lng: number;
    h3Index: string;
  } | null>(null);

  const [undoStack, setUndoStack] = useState<GridUndoSnapshot[]>([]);
  const bundleRef = useRef(bundle);
  bundleRef.current = bundle;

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

  const loadCity = useCallback(async (cityName: string, forceRefresh = false) => {
    setIsLoadingCity(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const { bundle: loaded } = await loadCityH3Bundle(cityName, { forceRefresh });
      setBundle(loaded);
      setActiveAdminLayer("cartier");
      setActiveZoneId(loaded.grid.zones[0]?.id || null);
      setActivePoiId(null);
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
  }, []);

  const openCity = useCallback(
    (cityName: string) => {
      setSelectedCity(cityName);
      setActiveGroup("all");
      loadCity(cityName);
    },
    [loadCity]
  );

  const closeCity = useCallback(() => {
    setSelectedCity(null);
    setActivePoiId(null);
    setStatusMessage(null);
    setErrorMessage(null);
    setTestPin(null);
    setSelectedPoiPoint(null);
    refreshConfiguredCities();
  }, [refreshConfiguredCities]);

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

  /** Guarded tool setter: Transport & Puncte de Interes only allow pan, add-point, or test-pin (no brush/polygon/eraser) */
  const setActiveTool = useCallback(
    (tool: GeoStudioTool) => {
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

  // Switch active parent group tab (Toate | Administrativ | Transport | Puncte de Interes)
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
      setActiveToolState((curr) => (curr === "add-point" ? "pan" : curr));
    } else if (group === "administrativ") {
      setActiveToolState((curr) => (curr === "add-point" ? "pan" : curr));
    } else if (group === "transport" || group === "poi") {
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

        const normalizePoiKey = (val: string) =>
          String(val || "")
            .trim()
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");

        const makeCompositeKey = (p: GeoPoiItem) =>
          `${p.kind}|${p.category}|${normalizePoiKey(p.name)}|${p.h3Index}`;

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
      setStatusMessage(
        `Salvat în Firestore pentru ${saved.grid.cityName}: ${adminTotal} Administrativ, ${savedTransport} Transport, ${savedPoi} Puncte de interes.`
      );
      refreshConfiguredCities();
    } catch (err: any) {
      setErrorMessage(err?.message || "Salvarea hărții H3 a eșuat.");
    } finally {
      setIsSaving(false);
    }
  }, [refreshConfiguredCities]);

  const testResult: H3PinResolutionResult | null = useMemo(() => {
    if (!testPin) return null;
    return resolveH3PinContext(testPin.lat, testPin.lng, bundle.grid, bundle.pois);
  }, [testPin, bundle]);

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
      totalElements: adminTotalCount + transportCount + poiCount,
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
    isDirty,
    statusMessage,
    errorMessage,
    clearMessages: () => {
      setStatusMessage(null);
      setErrorMessage(null);
    },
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
    layers,
    effectiveLayers,
    toggleLayer,
    visibleTransportCategories,
    visiblePoiCategories,
    selectTransportCategoryFilter,
    toggleTransportCategory,
    selectPoiCategoryFilter,
    togglePoiCategory,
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
    saveBundle,
    testPin,
    setTestPin,
    testResult,
    testRingMap,
    testAreaSummary,
    selectedPoiPoint,
    setSelectedPoiPoint,
    stats,
  };
}
