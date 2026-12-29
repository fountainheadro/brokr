import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Brush,
  Check,
  Eraser,
  Hand,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Map as MapIcon,
  MapPin,
  Pentagon,
  PlusCircle,
  Search,
  Undo2,
  X,
} from "lucide-react";
import {
  ADMIN_LAYER_META,
  CARTIER_CATEGORY_META,
  getAdminLayerData,
  H3_BASE_RESOLUTION,
  SEISMIC_RISK_COLOR_MAP,
  TRANSPORT_CATEGORY_META,
  type CityH3Bundle,
  type GeoAdminLayerType,
  type GeoCartierCategory,
  type GeoParentGroup,
  type GeoPoiItem,
  type GeoSeismicRiskCategory,
  type GeoTransportCategory,
} from "../../../../core/geo/typ_h3-grid";
import {
  getBaseCellBoundary,
  getBrushCells,
  getVisibleBaseCells,
  latLngToBaseCell,
  polygonToBaseCells,
} from "../../../../core/geo/utl_h3-engine";
import {
  formatHeightRegimeDisplay,
  getHeightBandForRegime,
  getHeightRegimeStories,
  HEIGHT_BAND_BY_ID,
  type GeoHeightBandId,
} from "../../../../core/geo/utl_height-regime";
import { searchOsmAddresses, type OsmGeocodeResult } from "../../../../utils/osmMapsClient";
import type {
  GeoStudioBounds,
  GeoStudioLayerVisibility,
  GeoStudioTool,
} from "../../../../hooks/useGeoGridStudio";
import {
  clampRefImageWidth,
  mountReferenceImageOverlay,
  normalizeRotationDeg,
  type GeoReferenceImageState,
  type ReferenceImageOverlayController,
} from "../../../../core/geo/utl_leaflet-reference-image-overlay";
import {
  MolGeoReferenceImagePanel,
  type GeoReferenceImageAlignFeedback,
} from "../../../molecules/platform/mol_geo-reference-image-panel";
import {
  MolGeoAdminOverlayPanel,
  type GeoAdminOverlayState,
} from "../../../molecules/platform/mol_geo-admin-overlay-panel";
import { auth } from "../../../../lib/firebase";

interface OrgGeoGridMapCanvasProps {
  cityKey: string;
  cityCenter: { lat: number; lng: number };
  bundle: CityH3Bundle;
  activeGroup: GeoParentGroup;
  activeAdminLayer: GeoAdminLayerType;
  activeZoneId?: string | null;
  activePoiId?: string | null;
  activeSeismicId?: string | null;
  activeTool: GeoStudioTool;
  brushRadius: number;
  layers: GeoStudioLayerVisibility;
  visibleTransportCategories: Record<GeoTransportCategory, boolean>;
  visiblePoiCategories: Record<GeoCartierCategory, boolean>;
  visibleSeismicCategories: Record<GeoSeismicRiskCategory, boolean>;
  visibleHeightBands: Record<GeoHeightBandId, boolean>;
  testPin: { lat: number; lng: number } | null;
  testRingMap: Map<string, number> | null;
  selectedPoiPoint: { lat: number; lng: number; h3Index: string } | null;
  canUndo: boolean;
  onToolChange: (tool: GeoStudioTool) => void;
  onBrushRadiusChange: (k: number) => void;
  onUndo: () => void;
  onPushUndo: () => void;
  onApplyCells: (cells: string[], mode: "paint" | "erase", recordUndo?: boolean) => void;
  onImportOverlayCellsAsUnnamed?: (cells: string[], sourceLabel: string) => void;
  onSetTestPin: (pt: { lat: number; lng: number }) => void;
  onSelectPoiPoint: (pt: { lat: number; lng: number; h3Index: string }) => void;
  onSelectPoiFromMap?: (poi: GeoPoiItem) => void;
  onSelectSeismicFromMap?: (id: string) => void;
  onSelectZoneFromCell?: (zoneId: string, layer: GeoAdminLayerType) => void;
  onBoundsChange: (bounds: GeoStudioBounds) => void;
}

const ADMIN_RENDER_ORDER: GeoAdminLayerType[] = ["oras", "sector", "cartier", "zona"];
const ADMIN_PICK_ORDER: GeoAdminLayerType[] = ["zona", "cartier", "sector", "oras"];
const ADMIN_LABEL_MAP: Record<GeoAdminLayerType, string> = Object.fromEntries(
  ADMIN_LAYER_META.map((m) => [m.id, m.label])
) as Record<GeoAdminLayerType, string>;

const POI_COLOR_MAP: Record<string, string> = Object.fromEntries([
  ...CARTIER_CATEGORY_META.map((c) => [c.id, c.color]),
  ...TRANSPORT_CATEGORY_META.map((t) => [t.id, t.color]),
]);

function escapeTooltipHtml(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const OrgGeoGridMapCanvas: React.FC<OrgGeoGridMapCanvasProps> = React.memo(
  ({
    cityKey,
    cityCenter,
    bundle,
    activeGroup,
    activeAdminLayer,
    activeZoneId = null,
    activePoiId = null,
    activeSeismicId = null,
    activeTool,
    brushRadius,
    layers,
    visibleTransportCategories,
    visiblePoiCategories,
    visibleSeismicCategories,
    visibleHeightBands,
    testPin,
    testRingMap,
    selectedPoiPoint,
    canUndo,
    onToolChange,
    onBrushRadiusChange,
    onUndo,
    onPushUndo,
    onApplyCells,
    onImportOverlayCellsAsUnnamed,
    onSetTestPin,
    onSelectPoiPoint,
    onSelectPoiFromMap,
    onSelectSeismicFromMap,
    onSelectZoneFromCell,
    onBoundsChange,
  }) => {
    const mapContainerRef = useRef<HTMLDivElement | null>(null);
    const leafletRef = useRef<any>(null);
    const mapRef = useRef<any>(null);
    const rendererRef = useRef<any>(null);
    const dotsRendererRef = useRef<any>(null);
    const tileLayerRef = useRef<any>(null);

    const baseGridLayerRef = useRef<any>(null);
    const zonesLayerRef = useRef<any>(null);
    const adminOverlayLayerRef = useRef<any>(null);
    const featuresLayerRef = useRef<any>(null);
    const poisLayerRef = useRef<any>(null);
    const seismicLayerRef = useRef<any>(null);
    const heightRegimeLayerRef = useRef<any>(null);
    const overlayLayerRef = useRef<any>(null);
    const polygonLayerRef = useRef<any>(null);
    const refImageCtrlRef = useRef<ReferenceImageOverlayController | null>(null);

    const [mapReady, setMapReady] = useState(false);
    const [mapStyle, setMapStyle] = useState<"street" | "satellite">("street");
    const [zoomLevel, setZoomLevel] = useState<number>(13);
    const [viewportBounds, setViewportBounds] = useState<GeoStudioBounds | null>(null);
    const [polygonVertices, setPolygonVertices] = useState<Array<[number, number]>>([]);
    const [refImage, setRefImage] = useState<GeoReferenceImageState | null>(null);
    const [showRefImagePanel, setShowRefImagePanel] = useState(false);
    const [showAdminOverlayPanel, setShowAdminOverlayPanel] = useState(false);
    const [adminOverlay, setAdminOverlay] = useState<GeoAdminOverlayState>({
      sourceLayer: null,
      sourceZoneId: null,
      opacityPct: 50,
      visible: true,
    });
    const [isAiAligning, setIsAiAligning] = useState(false);
    const [aiAlignFeedback, setAiAlignFeedback] = useState<GeoReferenceImageAlignFeedback | null>(null);

    const [searchText, setSearchText] = useState("");
    const [searchResults, setSearchResults] = useState<OsmGeocodeResult[]>([]);
    const [isSearching, setIsSearching] = useState(false);

    // Refs to keep Leaflet event listeners fresh without re-binding map
    const stateRef = useRef({
      activeGroup,
      activeAdminLayer,
      activeTool,
      brushRadius,
      bundle,
      layers,
      onApplyCells,
      onPushUndo,
      onSetTestPin,
      onSelectPoiPoint,
      onSelectPoiFromMap,
      onSelectSeismicFromMap,
      onSelectZoneFromCell,
      onBoundsChange,
    });
    stateRef.current = {
      activeGroup,
      activeAdminLayer,
      activeTool,
      brushRadius,
      bundle,
      layers,
      onApplyCells,
      onPushUndo,
      onSetTestPin,
      onSelectPoiPoint,
      onSelectPoiFromMap,
      onSelectSeismicFromMap,
      onSelectZoneFromCell,
      onBoundsChange,
    };

    const isDraggingPaintRef = useRef(false);
    const strokeSeenCellsRef = useRef<Set<string>>(new Set());

    const adminLookups = useMemo(() => {
      const makeMap = (layer: GeoAdminLayerType) => {
        const m = new Map<string, { name: string; color: string; sector?: string }>();
        for (const z of getAdminLayerData(bundle, layer).zones) {
          m.set(z.id, { name: z.name, color: z.color, sector: z.sector });
        }
        return m;
      };
      return {
        oras: makeMap("oras"),
        sector: makeMap("sector"),
        cartier: makeMap("cartier"),
        zona: makeMap("zona"),
      };
    }, [bundle]);

    // 1. Initialize Leaflet lazily
    useEffect(() => {
      let cancelled = false;
      let resizeObserver: ResizeObserver | null = null;
      let invalidateTimerId: number | null = null;
      const endStroke = () => {
        isDraggingPaintRef.current = false;
        strokeSeenCellsRef.current = new Set();
      };
      async function initMap() {
        const [LModule] = await Promise.all([
          import("leaflet"),
          import("leaflet/dist/leaflet.css"),
        ]);
        if (cancelled || !mapContainerRef.current) return;

        const L = (LModule.default || LModule) as any;
        leafletRef.current = L;
        const renderer = L.canvas({ padding: 0.5 });
        rendererRef.current = renderer;

        const map = L.map(mapContainerRef.current, {
          center: [cityCenter.lat, cityCenter.lng],
          zoom: 13,
          preferCanvas: true,
          zoomControl: true,
        });
        mapRef.current = map;

        // Dedicated top pane for Risc seismic & Regim înălțime dots so they always stay above H3 admin polygons
        const dotsPane = map.createPane("seismicDotsPane");
        if (dotsPane) {
          dotsPane.style.zIndex = "425";
        }
        dotsRendererRef.current = L.canvas({ padding: 0.5, pane: "seismicDotsPane" });

        tileLayerRef.current = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "&copy; OpenStreetMap",
          maxZoom: 19,
        }).addTo(map);

        baseGridLayerRef.current = L.layerGroup().addTo(map);
        zonesLayerRef.current = L.layerGroup().addTo(map);
        adminOverlayLayerRef.current = L.layerGroup().addTo(map);
        featuresLayerRef.current = L.layerGroup().addTo(map);
        poisLayerRef.current = L.layerGroup().addTo(map);
        seismicLayerRef.current = L.layerGroup().addTo(map);
        heightRegimeLayerRef.current = L.layerGroup().addTo(map);
        overlayLayerRef.current = L.layerGroup().addTo(map);
        polygonLayerRef.current = L.layerGroup().addTo(map);

        const syncViewport = () => {
          const b = map.getBounds();
          const nextBounds: GeoStudioBounds = {
            south: b.getSouth(),
            west: b.getWest(),
            north: b.getNorth(),
            east: b.getEast(),
          };
          setZoomLevel(map.getZoom());
          setViewportBounds(nextBounds);
          stateRef.current.onBoundsChange(nextBounds);
        };

        map.on("moveend zoomend", syncViewport);

        const paintAtLatLng = (lat: number, lng: number, isFirstInStroke: boolean) => {
          const st = stateRef.current;
          const centerCell = latLngToBaseCell(lat, lng);
          const brushCells = getBrushCells(centerCell, st.brushRadius);
          const fresh = brushCells.filter((c) => !strokeSeenCellsRef.current.has(c));
          if (fresh.length === 0) return;
          for (const c of fresh) strokeSeenCellsRef.current.add(c);
          if (isFirstInStroke) st.onPushUndo();
          st.onApplyCells(fresh, st.activeTool === "eraser" ? "erase" : "paint", false);
        };

        map.on("mousedown", (e: any) => {
          if (e.originalEvent?.button !== 0) return;
          const st = stateRef.current;
          if (
            st.activeGroup === "transport" ||
            st.activeGroup === "poi" ||
            st.activeGroup === "risc_seismic" ||
            st.activeGroup === "regim_inaltime"
          ) {
            return;
          }
          if (st.activeTool === "brush" || st.activeTool === "eraser") {
            isDraggingPaintRef.current = true;
            strokeSeenCellsRef.current = new Set();
            paintAtLatLng(e.latlng.lat, e.latlng.lng, true);
          }
        });

        map.on("mousemove", (e: any) => {
          if (!isDraggingPaintRef.current) return;
          const st = stateRef.current;
          if (
            st.activeGroup === "transport" ||
            st.activeGroup === "poi" ||
            st.activeGroup === "risc_seismic" ||
            st.activeGroup === "regim_inaltime"
          ) {
            return;
          }
          if (st.activeTool === "brush" || st.activeTool === "eraser") {
            paintAtLatLng(e.latlng.lat, e.latlng.lng, false);
          }
        });

        map.on("mouseup", endStroke);
        window.addEventListener("mouseup", endStroke);

        map.on("click", (e: any) => {
          const st = stateRef.current;
          const lat = Number(e.latlng.lat.toFixed(6));
          const lng = Number(e.latlng.lng.toFixed(6));

          if (st.activeTool === "add-point" && (st.activeGroup === "transport" || st.activeGroup === "poi")) {
            const h3Index = latLngToBaseCell(lat, lng);
            st.onSelectPoiPoint({ lat, lng, h3Index });
            return;
          }
          if (
            st.activeTool === "polygon" &&
            st.activeGroup !== "transport" &&
            st.activeGroup !== "poi" &&
            st.activeGroup !== "risc_seismic" &&
            st.activeGroup !== "regim_inaltime"
          ) {
            setPolygonVertices((prev) => [...prev, [lat, lng]]);
            return;
          }
          if (st.activeTool === "test-pin") {
            st.onSetTestPin({ lat, lng });
            return;
          }
          if (
            (st.activeGroup === "all" || st.activeGroup === "administrativ") &&
            st.activeTool === "pan" &&
            st.onSelectZoneFromCell
          ) {
            const cellId = latLngToBaseCell(lat, lng);
            // Prefer the currently active admin layer if visible, then fall back by specificity
            const checkOrder: GeoAdminLayerType[] = [
              st.activeAdminLayer,
              ...ADMIN_PICK_ORDER.filter((l) => l !== st.activeAdminLayer),
            ];
            for (const layerKey of checkOrder) {
              if (!st.layers[layerKey]) continue;
              const matchedZoneId = getAdminLayerData(st.bundle, layerKey).cellZones[cellId];
              if (matchedZoneId) {
                st.onSelectZoneFromCell(matchedZoneId, layerKey);
                break;
              }
            }
          }
        });

        refImageCtrlRef.current = mountReferenceImageOverlay(map, L, (patch) => {
          setRefImage((prev) => (prev ? { ...prev, ...patch } : prev));
        });

        syncViewport();

        if (typeof ResizeObserver !== "undefined" && mapContainerRef.current) {
          resizeObserver = new ResizeObserver(() => {
            map.invalidateSize({ animate: false });
            syncViewport();
          });
          resizeObserver.observe(mapContainerRef.current);
        }
        invalidateTimerId = window.setTimeout(() => {
          if (!cancelled && mapRef.current) {
            mapRef.current.invalidateSize({ animate: false });
            syncViewport();
          }
        }, 120);

        setMapReady(true);
      }

      initMap();
      return () => {
        cancelled = true;
        window.removeEventListener("mouseup", endStroke);
        if (invalidateTimerId !== null) {
          window.clearTimeout(invalidateTimerId);
          invalidateTimerId = null;
        }
        if (resizeObserver) {
          resizeObserver.disconnect();
          resizeObserver = null;
        }
        if (refImageCtrlRef.current) {
          refImageCtrlRef.current.destroy();
          refImageCtrlRef.current = null;
        }
        if (mapRef.current) {
          mapRef.current.remove();
          mapRef.current = null;
        }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Re-center when city changes
    useEffect(() => {
      if (!mapReady || !mapRef.current) return;
      mapRef.current.setView([cityCenter.lat, cityCenter.lng], 13, { animate: true });
      setPolygonVertices([]);
      setAdminOverlay((prev) => ({ ...prev, sourceLayer: null, sourceZoneId: null }));
      setShowAdminOverlayPanel(false);
    }, [cityKey, cityCenter.lat, cityCenter.lng, mapReady]);

    // Prevent overlaying the active admin layer onto itself when switching admin tabs
    useEffect(() => {
      setAdminOverlay((prev) =>
        prev.sourceLayer === activeAdminLayer
          ? { ...prev, sourceLayer: null, sourceZoneId: null }
          : prev
      );
    }, [activeAdminLayer]);

    // Switch street / satellite tile layer only when mapStyle actually changes
    const prevMapStyleRef = useRef<"street" | "satellite">("street");
    useEffect(() => {
      if (!mapReady || !mapRef.current || !leafletRef.current) return;
      if (prevMapStyleRef.current === mapStyle && tileLayerRef.current) return;
      prevMapStyleRef.current = mapStyle;
      const L = leafletRef.current;
      if (tileLayerRef.current) {
        mapRef.current.removeLayer(tileLayerRef.current);
      }
      const url =
        mapStyle === "satellite"
          ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
          : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
      tileLayerRef.current = L.tileLayer(url, {
        attribution: mapStyle === "satellite" ? "&copy; Esri" : "&copy; OpenStreetMap",
        maxZoom: 19,
      }).addTo(mapRef.current);
    }, [mapStyle, mapReady]);

    // Sync reference image overlay (z-index 300: between tiles and H3 Res 10 cells)
    useEffect(() => {
      if (!mapReady || !refImageCtrlRef.current) return;
      refImageCtrlRef.current.update(refImage);
    }, [mapReady, refImage]);

    // Revoke blob ObjectURL on unmount or replacement
    const refImageUrlRef = useRef<string | null>(null);
    useEffect(() => {
      const prevUrl = refImageUrlRef.current;
      const nextUrl = refImage?.url || null;
      if (prevUrl && prevUrl !== nextUrl && prevUrl.startsWith("blob:")) {
        URL.revokeObjectURL(prevUrl);
      }
      refImageUrlRef.current = nextUrl;
    }, [refImage?.url]);

    useEffect(() => {
      return () => {
        if (refImageUrlRef.current && refImageUrlRef.current.startsWith("blob:")) {
          URL.revokeObjectURL(refImageUrlRef.current);
        }
      };
    }, []);

    // Toggle map dragging & cursor imperatively (NEVER change mapContainerRef className or React strips leaflet-container!)
    const isAdjustingRefImage = Boolean(refImage && refImage.visible && !refImage.locked);
    useEffect(() => {
      if (!mapReady || !mapRef.current) return;
      if ((activeTool === "brush" || activeTool === "eraser") && !isAdjustingRefImage) {
        mapRef.current.dragging.disable();
      } else {
        mapRef.current.dragging.enable();
      }
      if (mapContainerRef.current) {
        mapContainerRef.current.style.cursor =
          activeTool === "brush" ||
          activeTool === "eraser" ||
          activeTool === "polygon" ||
          activeTool === "add-point"
            ? "crosshair"
            : activeTool === "test-pin"
              ? "pointer"
              : "";
      }
      if (activeTool !== "polygon") {
        setPolygonVertices([]);
      }
    }, [activeTool, mapReady, isAdjustingRefImage]);

    // 2. Render Unified Base H3 Res 10 Honeycomb Grid (zoom >= 14)
    useEffect(() => {
      if (!mapReady || !baseGridLayerRef.current || !leafletRef.current) return;
      const L = leafletRef.current;
      const group = baseGridLayerRef.current;
      group.clearLayers();

      if (!layers.baseGrid || !viewportBounds || zoomLevel < 14) return;
      const visibleCells = getVisibleBaseCells(viewportBounds, 1800);
      for (const cellId of visibleCells) {
        const boundary = getBaseCellBoundary(cellId);
        L.polygon(boundary, {
          renderer: rendererRef.current,
          color: mapStyle === "satellite" ? "rgba(255,255,255,0.28)" : "rgba(15,23,42,0.16)",
          weight: 0.75,
          fill: false,
          interactive: false,
        }).addTo(group);
      }
    }, [mapReady, layers.baseGrid, viewportBounds, zoomLevel, mapStyle]);

    // 3. Render Administrativ Layers (Oraș -> Sector -> Cartier -> Zonă on unified H3 Res 10)
    useEffect(() => {
      if (!mapReady || !zonesLayerRef.current || !leafletRef.current) return;
      const L = leafletRef.current;
      const group = zonesLayerRef.current;
      group.clearLayers();

      for (const layerKey of ADMIN_RENDER_ORDER) {
        if (!layers[layerKey]) continue;
        const { cellZones } = getAdminLayerData(bundle, layerKey);
        const lookup = adminLookups[layerKey];
        const isCurrentLayer = layerKey === activeAdminLayer;

        for (const [cellId, zoneId] of Object.entries(cellZones)) {
          const z = lookup.get(zoneId);
          if (!z) continue;
          const isActiveZone = isCurrentLayer && activeZoneId === zoneId;
          const boundary = getBaseCellBoundary(cellId);

          const baseFillOpacity =
            layerKey === "oras"
              ? 0.14
              : layerKey === "sector"
                ? 0.18
                : layerKey === "zona"
                  ? 0.38
                  : 0.32;

          const poly = L.polygon(boundary, {
            renderer: rendererRef.current,
            color: isActiveZone ? "#1a2b42" : z.color,
            weight: isActiveZone ? 2 : zoomLevel >= 14 ? 1.1 : 0.65,
            dashArray: layerKey === "sector" ? "4 3" : layerKey === "oras" ? "6 4" : undefined,
            fillColor: z.color,
            fillOpacity: isActiveZone ? Math.min(0.52, baseFillOpacity + 0.16) : baseFillOpacity,
            interactive: activeTool === "pan",
          });
          if (activeTool === "pan") {
            const safeName = escapeTooltipHtml(z.name);
            const safeSector = z.sector ? ` · ${escapeTooltipHtml(z.sector)}` : "";
            const safeLayer = escapeTooltipHtml(ADMIN_LABEL_MAP[layerKey]);
            poly.bindTooltip(
              `<div class="text-[13px] sm:text-[11px] font-semibold">${safeName}${safeSector}</div><div class="text-[12px] sm:text-[10px] opacity-80">${safeLayer} · Click pt. selectare · ${escapeTooltipHtml(cellId)}</div>`,
              { sticky: true }
            );
          }
          poly.addTo(group);
        }
      }
    }, [
      mapReady,
      layers.oras,
      layers.sector,
      layers.cartier,
      layers.zona,
      bundle,
      adminLookups,
      zoomLevel,
      activeTool,
      activeAdminLayer,
      activeZoneId,
    ]);

    // 3B. Render Overlapped Administrative Layer in Solid Black with Configurable Opacity
    useEffect(() => {
      if (!mapReady || !adminOverlayLayerRef.current || !leafletRef.current) return;
      const L = leafletRef.current;
      const group = adminOverlayLayerRef.current;
      group.clearLayers();

      const isAdminView = activeGroup === "administrativ" || activeGroup === "all";
      if (
        !isAdminView ||
        !adminOverlay.sourceLayer ||
        !adminOverlay.visible ||
        adminOverlay.sourceLayer === activeAdminLayer
      ) {
        return;
      }

      const { cellZones } = getAdminLayerData(bundle, adminOverlay.sourceLayer);
      const opacity = Math.max(0.05, Math.min(1, adminOverlay.opacityPct / 100));
      const strokeOpacity = Math.min(1, opacity + 0.15);

      for (const [cellId, zoneId] of Object.entries(cellZones)) {
        if (adminOverlay.sourceZoneId && zoneId !== adminOverlay.sourceZoneId) continue;
        const boundary = getBaseCellBoundary(cellId);
        L.polygon(boundary, {
          renderer: rendererRef.current,
          color: "#000000",
          opacity: strokeOpacity,
          weight: zoomLevel >= 14 ? 1 : 0.6,
          fillColor: "#000000",
          fillOpacity: opacity,
          interactive: false,
        }).addTo(group);
      }
    }, [
      mapReady,
      activeGroup,
      activeAdminLayer,
      adminOverlay.sourceLayer,
      adminOverlay.sourceZoneId,
      adminOverlay.opacityPct,
      adminOverlay.visible,
      bundle,
      zoomLevel,
    ]);

    // 4. Clear legacy features layer (kept empty in the new 3-group model)
    useEffect(() => {
      if (!mapReady || !featuresLayerRef.current) return;
      featuresLayerRef.current.clearLayers();
    }, [mapReady]);

    // 5. Render Transport & Puncte de interes Markers
    useEffect(() => {
      if (!mapReady || !poisLayerRef.current || !leafletRef.current) return;
      const L = leafletRef.current;
      const group = poisLayerRef.current;
      group.clearLayers();

      if (!layers.poiItems && !layers.transportPois) return;
      let selectedMarkerRef: any = null;
      for (const poi of bundle.pois.pois) {
        const isTransport = poi.kind === "transport";
        if (isTransport) {
          if (!layers.transportPois) continue;
          if (!visibleTransportCategories[poi.category as GeoTransportCategory]) continue;
        } else {
          if (!layers.poiItems) continue;
          if (!visiblePoiCategories[poi.category as GeoCartierCategory]) continue;
        }
        const isSelected = activePoiId === poi.id;
        const color = POI_COLOR_MAP[poi.category] || "#2563eb";
        const baseRadius =
          poi.category === "metrou" || poi.category === "aeroport"
            ? 6
            : isTransport
              ? 4.5
              : 4;
        const marker = L.circleMarker([poi.lat, poi.lng], {
          renderer: rendererRef.current,
          radius: isSelected ? baseRadius + 3.5 : baseRadius,
          color: isSelected ? "#1a2b42" : "#ffffff",
          weight: isSelected ? 3 : 1.4,
          fillColor: color,
          fillOpacity: isSelected ? 1 : 0.92,
          interactive: activeTool === "pan",
        });
        if (activeTool === "pan") {
          const linesBadge = poi.lines?.length
            ? ` · Linii: ${escapeTooltipHtml(poi.lines.join(", "))}`
            : "";
          marker.bindTooltip(
            `<div class="text-[13px] sm:text-[11px] font-semibold">${escapeTooltipHtml(poi.name)}</div><div class="text-[12px] sm:text-[10px] opacity-80">${escapeTooltipHtml(poi.category)}${linesBadge} · Click pt. selectare & editare</div>`
          );
          marker.on("click", (ev: any) => {
            if (ev?.originalEvent) {
              L.DomEvent.stopPropagation(ev);
            }
            stateRef.current.onSelectPoiFromMap?.(poi);
          });
        }
        marker.addTo(group);
        if (isSelected) {
          selectedMarkerRef = marker;
        }
      }
      if (selectedMarkerRef && typeof selectedMarkerRef.bringToFront === "function") {
        selectedMarkerRef.bringToFront();
      }
    }, [
      mapReady,
      layers.poiItems,
      layers.transportPois,
      visibleTransportCategories,
      visiblePoiCategories,
      bundle.pois.pois,
      activePoiId,
      activeTool,
    ]);

    // 5B. Render Risc seismic Markers (for buildings with coordinates)
    useEffect(() => {
      if (!mapReady || !seismicLayerRef.current || !leafletRef.current) return;
      const L = leafletRef.current;
      const group = seismicLayerRef.current;
      group.clearLayers();

      if (!layers.seismicRisk) return;
      let selectedMarkerRef: any = null;
      const markerRenderer = dotsRendererRef.current || rendererRef.current;
      for (const item of bundle.seismicRisk.items) {
        if (
          typeof item.lat !== "number" ||
          typeof item.lng !== "number" ||
          !Number.isFinite(item.lat) ||
          !Number.isFinite(item.lng)
        ) {
          continue;
        }
        if (visibleSeismicCategories[item.category] === false) continue;

        const isSelected = activeSeismicId === item.id;
        const color = SEISMIC_RISK_COLOR_MAP[item.category] || "#dc2626";
        const marker = L.circleMarker([item.lat, item.lng], {
          pane: "seismicDotsPane",
          renderer: markerRenderer,
          radius: isSelected ? 9 : 6,
          color: isSelected ? "#1a2b42" : "#ffffff",
          weight: isSelected ? 3 : 1.8,
          fillColor: color,
          fillOpacity: isSelected ? 1 : 0.95,
          interactive: activeTool === "pan",
        });
        if (activeTool === "pan") {
          const metaParts = [
            item.category,
            item.sector,
            item.yearBuilt ? `An ${item.yearBuilt}` : "",
            item.heightRegime,
          ]
            .filter(Boolean)
            .map((p) => escapeTooltipHtml(String(p)))
            .join(" · ");
          marker.bindTooltip(
            `<div class="text-[13px] sm:text-[11px] font-semibold">${escapeTooltipHtml(item.address)}</div><div class="text-[12px] sm:text-[10px] opacity-80">${metaParts}</div>`
          );
          marker.on("click", (ev: any) => {
            if (ev?.originalEvent) {
              L.DomEvent.stopPropagation(ev);
            }
            stateRef.current.onSelectSeismicFromMap?.(item.id);
          });
        }
        marker.addTo(group);
        if (isSelected) selectedMarkerRef = marker;
      }
      if (selectedMarkerRef && typeof selectedMarkerRef.bringToFront === "function") {
        selectedMarkerRef.bringToFront();
      }
    }, [
      mapReady,
      layers.seismicRisk,
      visibleSeismicCategories,
      bundle.seismicRisk.items,
      activeSeismicId,
      activeTool,
    ]);

    // 5C. Render Regim înălțime color-coded dots (11+ red #ff0000, 8-10 orange, 6-8 yellow, 4-6 light green, 0-4 dark green)
    useEffect(() => {
      if (!mapReady || !heightRegimeLayerRef.current || !leafletRef.current) return;
      const L = leafletRef.current;
      const group = heightRegimeLayerRef.current;
      group.clearLayers();

      if (!layers.heightRegime) return;
      let selectedMarkerRef: any = null;
      const markerRenderer = dotsRendererRef.current || rendererRef.current;
      for (const item of bundle.seismicRisk.items) {
        if (
          typeof item.lat !== "number" ||
          typeof item.lng !== "number" ||
          !Number.isFinite(item.lat) ||
          !Number.isFinite(item.lng)
        ) {
          continue;
        }
        if (!item.heightRegime) continue;
        const band = getHeightBandForRegime(item.heightRegime);
        if (!band || !visibleHeightBands[band]) continue;

        const bandMeta = HEIGHT_BAND_BY_ID[band];
        const stories = getHeightRegimeStories(item.heightRegime);
        const formattedRegime = formatHeightRegimeDisplay(item.heightRegime) || item.heightRegime;
        const isSelected = activeSeismicId === item.id;

        const marker = L.circleMarker([item.lat, item.lng], {
          pane: "seismicDotsPane",
          renderer: markerRenderer,
          radius: isSelected ? 9 : 6,
          color: isSelected ? "#1a2b42" : "#ffffff",
          weight: isSelected ? 3 : 1.8,
          fillColor: bandMeta.color,
          fillOpacity: isSelected ? 1 : 0.95,
          interactive: activeTool === "pan",
        });

        if (activeTool === "pan") {
          const metaParts = [
            formattedRegime,
            stories !== null ? `${stories} et.` : "",
            item.yearBuilt ? `An ${item.yearBuilt}` : "",
            item.sector,
            item.category !== "Necategorizat" ? item.category : "",
          ]
            .filter(Boolean)
            .map((p) => escapeTooltipHtml(String(p)))
            .join(" · ");
          marker.bindTooltip(
            `<div class="text-[13px] sm:text-[11px] font-semibold">${escapeTooltipHtml(item.address)}</div><div class="text-[12px] sm:text-[10px] opacity-80">${metaParts}</div>`
          );
          marker.on("click", (ev: any) => {
            if (ev?.originalEvent) {
              L.DomEvent.stopPropagation(ev);
            }
            stateRef.current.onSelectSeismicFromMap?.(item.id);
          });
        }
        marker.addTo(group);
        if (isSelected) selectedMarkerRef = marker;
      }
      if (selectedMarkerRef && typeof selectedMarkerRef.bringToFront === "function") {
        selectedMarkerRef.bringToFront();
      }
    }, [
      mapReady,
      layers.heightRegime,
      visibleHeightBands,
      bundle.seismicRisk.items,
      activeSeismicId,
      activeTool,
    ]);

    // 5D. Pan smoothly to the selected seismic / height-regime building if it has coordinates
    useEffect(() => {
      if (!mapReady || !mapRef.current || !activeSeismicId) return;
      const selected = bundle.seismicRisk.items.find((it) => it.id === activeSeismicId);
      if (
        !selected ||
        typeof selected.lat !== "number" ||
        typeof selected.lng !== "number" ||
        !Number.isFinite(selected.lat) ||
        !Number.isFinite(selected.lng)
      ) {
        return;
      }
      const map = mapRef.current;
      const targetZoom = Math.max(map.getZoom(), 15);
      map.setView([selected.lat, selected.lng], targetZoom, { animate: true });
    }, [mapReady, activeSeismicId, bundle.seismicRisk.items]);

    // 6. Render Test Pin + Barrier-Aware Ring Highlight + Selected POI Cell
    useEffect(() => {
      if (!mapReady || !overlayLayerRef.current || !leafletRef.current) return;
      const L = leafletRef.current;
      const group = overlayLayerRef.current;
      group.clearLayers();

      if (selectedPoiPoint) {
        const bnd = getBaseCellBoundary(selectedPoiPoint.h3Index);
        L.polygon(bnd, {
          renderer: rendererRef.current,
          color: "#f59e0b",
          weight: 2.2,
          fillColor: "#f59e0b",
          fillOpacity: 0.25,
          interactive: false,
        }).addTo(group);
        L.circleMarker([selectedPoiPoint.lat, selectedPoiPoint.lng], {
          radius: 6,
          color: "#ffffff",
          weight: 2,
          fillColor: "#f59e0b",
          fillOpacity: 1,
        }).addTo(group);
      }

      if (testPin && testRingMap) {
        for (const [cellId, depth] of testRingMap.entries()) {
          const bnd = getBaseCellBoundary(cellId);
          L.polygon(bnd, {
            renderer: rendererRef.current,
            color: depth === 0 ? "#1e3a8a" : "#2563eb",
            weight: depth === 0 ? 2.4 : 0.7,
            fillColor: "#3b82f6",
            fillOpacity: depth === 0 ? 0.35 : Math.max(0.05, 0.19 - depth * 0.025),
            interactive: false,
          }).addTo(group);
        }
        L.circleMarker([testPin.lat, testPin.lng], {
          radius: 7,
          color: "#ffffff",
          weight: 2.5,
          fillColor: "#1d4ed8",
          fillOpacity: 1,
        })
          .bindTooltip("Pin Test H3 Res 10")
          .addTo(group);
      }
    }, [mapReady, testPin, testRingMap, selectedPoiPoint]);

    // 7. Render Polygon Fill Tool Draft
    useEffect(() => {
      if (!mapReady || !polygonLayerRef.current || !leafletRef.current) return;
      const L = leafletRef.current;
      const group = polygonLayerRef.current;
      group.clearLayers();

      if (polygonVertices.length === 0) return;
      if (polygonVertices.length >= 3) {
        L.polygon(polygonVertices, {
          color: "#c8a96e",
          weight: 2,
          dashArray: "5 4",
          fillColor: "#c8a96e",
          fillOpacity: 0.2,
          interactive: false,
        }).addTo(group);
      } else if (polygonVertices.length === 2) {
        L.polyline(polygonVertices, {
          color: "#c8a96e",
          weight: 2,
          dashArray: "5 4",
          interactive: false,
        }).addTo(group);
      }
      for (const [lat, lng] of polygonVertices) {
        L.circleMarker([lat, lng], {
          radius: 5,
          color: "#1a2b42",
          weight: 2,
          fillColor: "#ffffff",
          fillOpacity: 1,
          interactive: false,
        }).addTo(group);
      }
    }, [mapReady, polygonVertices]);

    const handleCommitPolygon = useCallback(() => {
      if (polygonVertices.length < 3) return;
      const cells = polygonToBaseCells(polygonVertices);
      if (cells.length > 0) {
        onApplyCells(cells, "paint", true);
      }
      setPolygonVertices([]);
    }, [polygonVertices, onApplyCells]);

    const handleSearch = useCallback(async () => {
      if (!searchText.trim()) return;
      setIsSearching(true);
      try {
        const list = await searchOsmAddresses(searchText.trim(), bundle.grid.cityName);
        setSearchResults(list.slice(0, 5));
      } finally {
        setIsSearching(false);
      }
    }, [searchText, bundle.grid.cityName]);

    const handleJumpToSuggestion = (s: OsmGeocodeResult) => {
      if (mapRef.current) {
        mapRef.current.setView([s.lat, s.lng], 15, { animate: true });
      }
      setSearchResults([]);
      setSearchText(s.label);
    };

    const handleUploadReferenceImage = useCallback(
      (file: File) => {
        const objectUrl = URL.createObjectURL(file);
        const probe = new window.Image();
        probe.onload = () => {
          const ratio =
            probe.naturalWidth > 0 && probe.naturalHeight > 0
              ? probe.naturalWidth / probe.naturalHeight
              : 1.4;
          const map = mapRef.current;
          const center = map ? map.getCenter() : { lat: cityCenter.lat, lng: cityCenter.lng };
          let initialWidthMeters = 3200;
          if (map) {
            const b = map.getBounds();
            const eastWestDist = map.distance([center.lat, b.getWest()], [center.lat, b.getEast()]);
            if (Number.isFinite(eastWestDist) && eastWestDist > 200) {
              initialWidthMeters = clampRefImageWidth(eastWestDist * 0.55);
            }
          }
          setRefImage({
            url: objectUrl,
            fileName: file.name,
            centerLat: Number(center.lat.toFixed(6)),
            centerLng: Number(center.lng.toFixed(6)),
            widthMeters: initialWidthMeters,
            aspectRatio: ratio,
            rotationDeg: 0,
            opacityPct: 50,
            locked: false,
            visible: true,
          });
          setAiAlignFeedback(null);
          onToolChange("pan");
          setShowRefImagePanel(true);
        };
        probe.onerror = () => {
          URL.revokeObjectURL(objectUrl);
        };
        probe.src = objectUrl;
      },
      [cityCenter.lat, cityCenter.lng, onToolChange]
    );

    const handlePatchReferenceImage = useCallback(
      (patch: Partial<GeoReferenceImageState>) => {
        setRefImage((prev) => {
          if (!prev) return prev;
          const next = { ...prev, ...patch };
          if (patch.locked === false) {
            onToolChange("pan");
          }
          return next;
        });
      },
      [onToolChange]
    );

    const handleRemoveReferenceImage = useCallback(() => {
      setRefImage(null);
      setAiAlignFeedback(null);
    }, []);

    const handleAutoAlignReferenceImage = useCallback(async () => {
      if (!refImage || !mapRef.current || isAiAligning) return;
      if (!auth.currentUser) {
        setAiAlignFeedback({
          status: "error",
          message: "Sesiune expirată. Autentifică-te din nou ca Super Admin.",
        });
        return;
      }

      setIsAiAligning(true);
      setAiAlignFeedback(null);
      try {
        // Resize and encode uploaded reference image to a crisp JPEG base64 payload
        const encoded = await new Promise<{ base64: string; aspectRatio: number }>((resolve, reject) => {
          const img = new window.Image();
          img.onload = () => {
            const natW = img.naturalWidth || 1000;
            const natH = img.naturalHeight || 1000;
            const maxDim = 1280;
            const scale = Math.min(1, maxDim / Math.max(natW, natH));
            const outW = Math.max(64, Math.round(natW * scale));
            const outH = Math.max(64, Math.round(natH * scale));
            const canvas = document.createElement("canvas");
            canvas.width = outW;
            canvas.height = outH;
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              reject(new Error("Canvas indisponibil în browser."));
              return;
            }
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, outW, outH);
            ctx.drawImage(img, 0, 0, outW, outH);
            const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
            resolve({
              base64: dataUrl.replace(/^data:image\/jpeg;base64,/, ""),
              aspectRatio: natW / Math.max(1, natH),
            });
          };
          img.onerror = () => reject(new Error("Nu s-a putut citi imaginea încărcată."));
          img.src = refImage.url;
        });

        const map = mapRef.current;
        const b = map.getBounds();
        const token = await auth.currentUser.getIdToken();

        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 45_000);
        let resp: Response;
        try {
          resp = await fetch("/api/platform/geo-grid/align-reference-image", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            signal: controller.signal,
            body: JSON.stringify({
              imageBase64: encoded.base64,
              mimeType: "image/jpeg",
              aspectRatio: encoded.aspectRatio,
              cityName: bundle.grid.cityName,
              zoom: map.getZoom(),
              bounds: {
                south: b.getSouth(),
                west: b.getWest(),
                north: b.getNorth(),
                east: b.getEast(),
              },
            }),
          });
        } finally {
          window.clearTimeout(timeoutId);
        }

        const json = await resp.json().catch(() => ({}));
        if (!resp.ok || !json?.success || !json?.data) {
          const fallbackMsg =
            resp.status === 504
              ? "Serverul a depășit timpul maxim de răspuns (504). Încearcă din nou cu un zoom mai apropiat pe zona din imagine."
              : `Alinierea AI a eșuat (HTTP ${resp.status}).`;
          throw new Error(json?.error?.message || fallbackMsg);
        }

        const aligned = json.data as {
          centerLat: number;
          centerLng: number;
          widthMeters: number;
          rotationDeg: number;
          residualMeters: number;
          inlierCount: number;
          passCount: number;
          matchedLandmarks?: Array<{ name: string }>;
        };

        setRefImage((prev) =>
          prev
            ? {
                ...prev,
                centerLat: Number(aligned.centerLat.toFixed(6)),
                centerLng: Number(aligned.centerLng.toFixed(6)),
                widthMeters: clampRefImageWidth(aligned.widthMeters),
                rotationDeg: normalizeRotationDeg(aligned.rotationDeg),
                visible: true,
                locked: false,
              }
            : prev
        );
        onToolChange("pan");

        // Gently pan if the aligned center moved outside the visible map area
        if (!b.contains([aligned.centerLat, aligned.centerLng])) {
          map.panTo([aligned.centerLat, aligned.centerLng], { animate: true });
        }

        const names = (aligned.matchedLandmarks || [])
          .map((l) => l.name)
          .filter(Boolean)
          .slice(0, 5);
        const passTxt = aligned.passCount > 1 ? ` (${aligned.passCount} treceri)` : "";
        setAiAlignFeedback({
          status: "success",
          message: `Aliniat pe ${aligned.inlierCount} repere${passTxt} · eroare ~${aligned.residualMeters} m · rotație ${aligned.rotationDeg}°`,
          landmarks: names,
        });
      } catch (err: any) {
        const isAbort = err?.name === "AbortError";
        setAiAlignFeedback({
          status: "error",
          message: isAbort
            ? "Cererea de aliniere AI a expirat. Încearcă din nou pe o zonă mai apropiată."
            : err?.message || "Alinierea automată cu AI a eșuat.",
        });
      } finally {
        setIsAiAligning(false);
      }
    }, [refImage, isAiAligning, bundle.grid.cityName, onToolChange]);

    return (
      <div className="relative w-full h-full min-h-[580px] rounded-xl overflow-hidden border border-gray-200 bg-gray-100">
        {/* Top Floating Toolbar */}
        <div className="absolute top-3 left-3 right-3 z-[450] flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          {/* Tools — Transport & POI allow pan/add-point/test-pin; Risc seismic allows pan/test-pin */}
          <div className="pointer-events-auto flex items-center gap-1 bg-white/95 backdrop-blur-xs border border-gray-200 rounded-lg p-1 shadow-sm">
            {(activeGroup === "risc_seismic" || activeGroup === "regim_inaltime"
              ? [
                  { id: "pan" as const, icon: <Hand size={14} />, label: "Navigare" },
                  { id: "test-pin" as const, icon: <MapPin size={14} />, label: "Test Pin" },
                ]
              : activeGroup === "transport" || activeGroup === "poi"
                ? [
                    { id: "pan" as const, icon: <Hand size={14} />, label: "Navigare" },
                    { id: "add-point" as const, icon: <PlusCircle size={14} />, label: "Adaugă punct" },
                    { id: "test-pin" as const, icon: <MapPin size={14} />, label: "Test Pin" },
                  ]
                : [
                    { id: "pan" as const, icon: <Hand size={14} />, label: "Navigare" },
                    { id: "brush" as const, icon: <Brush size={14} />, label: "Pensulă" },
                    { id: "polygon" as const, icon: <Pentagon size={14} />, label: "Poligon" },
                    { id: "eraser" as const, icon: <Eraser size={14} />, label: "Radieră" },
                    { id: "test-pin" as const, icon: <MapPin size={14} />, label: "Test Pin" },
                  ]
            ).map((tool) => (
              <button
                key={tool.id}
                type="button"
                aria-label={tool.label}
                aria-pressed={activeTool === tool.id}
                onClick={() => onToolChange(tool.id)}
                className={`h-[40px] sm:h-7 px-2.5 rounded-md text-[13px] sm:text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  activeTool === tool.id
                    ? "bg-brand-navy text-white shadow-2xs"
                    : "text-gray-700 hover:bg-gray-100"
                }`}
              >
                {tool.icon}
                <span className="hidden sm:inline">{tool.label}</span>
              </button>
            ))}

            {activeGroup !== "transport" &&
              activeGroup !== "poi" &&
              activeGroup !== "risc_seismic" &&
              activeGroup !== "regim_inaltime" &&
              (activeTool === "brush" || activeTool === "eraser") && (
                <div className="flex items-center gap-0.5 pl-1.5 ml-1 border-l border-gray-200">
                  {(activeTool === "eraser" ? [0, 1, 2, 3, 9, 18] : [0, 1, 2, 3]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={brushRadius === k}
                      onClick={() => onBrushRadiusChange(k)}
                      title={`Rază ${activeTool === "eraser" ? "radieră" : "pensulă"} k=${k}`}
                      className={`h-6 px-1.5 rounded text-[12px] sm:text-[10px] font-semibold cursor-pointer ${
                        brushRadius === k
                          ? "bg-brand-gold text-brand-navy"
                          : "text-gray-600 hover:bg-gray-100"
                      }`}
                    >
                      k={k}
                    </button>
                  ))}
                </div>
              )}

            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title="Anulează ultima acțiune (Undo)"
              aria-label="Anulează ultima acțiune"
              className="h-[40px] sm:h-7 px-2 ml-1 border-l border-gray-200 text-gray-600 hover:text-brand-navy disabled:opacity-35 cursor-pointer"
            >
              <Undo2 size={14} />
            </button>
          </div>

          {/* Search & Satellite Toggle */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            <div className="relative">
              <div className="flex items-center bg-white/95 backdrop-blur-xs border border-gray-200 rounded-lg shadow-sm overflow-hidden">
                <input
                  type="text"
                  aria-label="Caută stradă sau cartier pe hartă"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                  placeholder="Caută stradă / cartier..."
                  className="h-[44px] sm:h-8 w-44 sm:w-52 px-2.5 text-[13px] sm:text-xs text-gray-800 bg-transparent focus:outline-none"
                />
                <button
                  type="button"
                  aria-label="Caută pe hartă"
                  onClick={handleSearch}
                  className="h-[44px] sm:h-8 px-2.5 text-gray-500 hover:text-brand-navy cursor-pointer"
                >
                  {isSearching ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
                </button>
              </div>
              {searchResults.length > 0 && (
                <div className="absolute right-0 mt-1 w-72 bg-white border border-gray-200 rounded-lg shadow-lg overflow-hidden z-50">
                  {searchResults.map((s, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleJumpToSuggestion(s)}
                      className="w-full text-left px-3 py-2 text-[13px] sm:text-[11px] text-gray-700 hover:bg-gray-50 border-b border-gray-100 last:border-b-0 cursor-pointer"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowRefImagePanel((v) => !v);
                  setShowAdminOverlayPanel(false);
                }}
                className={`h-[44px] sm:h-8 px-2.5 border rounded-lg shadow-sm text-[13px] sm:text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  refImage
                    ? refImage.locked
                      ? "bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100"
                      : "bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100"
                    : showRefImagePanel
                      ? "bg-brand-navy text-white border-brand-navy"
                      : "bg-white/95 backdrop-blur-xs border-gray-200 text-gray-700 hover:text-brand-navy"
                }`}
                title="Suprapune o imagine de referință între hartă și celulele H3 Res 10"
              >
                {refImage?.locked ? <Lock size={12} /> : <ImageIcon size={13} />}
                <span className="hidden sm:inline">
                  {refImage ? `Imagine (${refImage.opacityPct}%)` : "Imagine"}
                </span>
              </button>

              {showRefImagePanel && (
                <div className="absolute right-0 mt-1.5 z-[470]">
                  <MolGeoReferenceImagePanel
                    imageState={refImage}
                    isAiAligning={isAiAligning}
                    aiAlignFeedback={aiAlignFeedback}
                    onUploadFile={handleUploadReferenceImage}
                    onPatch={handlePatchReferenceImage}
                    onAutoAlignAi={handleAutoAlignReferenceImage}
                    onRemove={handleRemoveReferenceImage}
                    onClose={() => setShowRefImagePanel(false)}
                  />
                </div>
              )}
            </div>

            {(activeGroup === "administrativ" || activeGroup === "all") && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdminOverlayPanel((v) => !v);
                    setShowRefImagePanel(false);
                  }}
                  className={`h-[44px] sm:h-8 px-2.5 border rounded-lg shadow-sm text-[13px] sm:text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    adminOverlay.sourceLayer
                      ? adminOverlay.visible
                        ? "bg-gray-900 border-gray-900 text-white hover:bg-gray-800"
                        : "bg-gray-100 border-gray-300 text-gray-700 hover:bg-gray-200"
                      : showAdminOverlayPanel
                        ? "bg-brand-navy text-white border-brand-navy"
                        : "bg-white/95 backdrop-blur-xs border-gray-200 text-gray-700 hover:text-brand-navy"
                  }`}
                  title="Suprapune un alt strat administrativ (Oraș, Sector, Cartier, Zonă) în negru peste harta activă"
                >
                  <MapIcon size={13} />
                  <span className="hidden sm:inline">
                    {adminOverlay.sourceLayer
                      ? `${ADMIN_LABEL_MAP[adminOverlay.sourceLayer]} (${adminOverlay.opacityPct}%)`
                      : "Suprapunere"}
                  </span>
                </button>

                {showAdminOverlayPanel && (
                  <div className="absolute right-0 mt-1.5 z-[470]">
                    <MolGeoAdminOverlayPanel
                      bundle={bundle}
                      activeAdminLayer={activeAdminLayer}
                      overlayState={adminOverlay}
                      isBucharest={bundle.grid.citySlug === "bucuresti"}
                      onPatch={(patch) =>
                        setAdminOverlay((prev) => ({ ...prev, ...patch }))
                      }
                      onClear={() =>
                        setAdminOverlay((prev) => ({
                          ...prev,
                          sourceLayer: null,
                          sourceZoneId: null,
                          visible: true,
                        }))
                      }
                      onCopyCellsAsUnnamed={(cells, sourceLabel) => {
                        onImportOverlayCellsAsUnnamed?.(cells, sourceLabel);
                        setShowAdminOverlayPanel(false);
                      }}
                      onClose={() => setShowAdminOverlayPanel(false)}
                    />
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              aria-label={mapStyle === "street" ? "Comută la vedere satelit" : "Comută la vedere hartă"}
              onClick={() => setMapStyle((s) => (s === "street" ? "satellite" : "street"))}
              className="h-[44px] sm:h-8 px-2.5 bg-white/95 backdrop-blur-xs border border-gray-200 rounded-lg shadow-sm text-[13px] sm:text-[11px] font-semibold text-gray-700 hover:text-brand-navy flex items-center gap-1.5 cursor-pointer"
            >
              <Layers size={13} />
              <span>{mapStyle === "street" ? "Satelit" : "Hartă"}</span>
            </button>
          </div>
        </div>

        {/* Polygon Confirmation Bar */}
        {activeTool === "polygon" && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[450] bg-brand-navy text-white px-3.5 py-2 rounded-lg shadow-lg flex items-center gap-3 text-[13px] sm:text-xs">
            <span>
              Poligon Res 10: <strong>{polygonVertices.length}</strong> puncte (click pe hartă)
            </span>
            {polygonVertices.length >= 3 && (
              <button
                type="button"
                onClick={handleCommitPolygon}
                className="h-6 px-2.5 rounded bg-brand-gold text-brand-navy font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Check size={12} /> Umple celule
              </button>
            )}
            {polygonVertices.length > 0 && (
              <button
                type="button"
                onClick={() => setPolygonVertices([])}
                className="h-6 px-2 rounded bg-white/15 hover:bg-white/25 text-white flex items-center gap-1 cursor-pointer"
              >
                <X size={12} /> Reset
              </button>
            )}
          </div>
        )}

        {/* Bottom-left Grid Status Pill */}
        <div className="absolute bottom-3 left-3 z-[440] bg-white/90 backdrop-blur-xs border border-gray-200 rounded-md px-2.5 py-1 text-[12px] sm:text-[10px] font-medium text-gray-700 shadow-xs pointer-events-none">
          Grid fix: <strong>H3 Res {H3_BASE_RESOLUTION}</strong> (~66m latură) · Zoom {zoomLevel}
          {zoomLevel < 14 && layers.baseGrid ? " · Mărește (z≥14) pt. grila completă" : ""}
        </div>

        {/* Static className so React never overwrites Leaflet's leaflet-container class */}
        <div ref={mapContainerRef} className="w-full h-full" />
      </div>
    );
  }
);

OrgGeoGridMapCanvas.displayName = "OrgGeoGridMapCanvas";
