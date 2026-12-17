import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type * as LeafletNS from "leaflet";
import {
  Crosshair,
  Flame,
  GitCompareArrows,
  Layers,
  Loader2,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  Route,
  Satellite,
  TrainFront,
} from "lucide-react";
import {
  DEFAULT_ROMANIA_CENTER,
  formatDistanceShort,
  generateBezierArcPoints,
  haversineDistanceMeters,
  resolveCerereTargetHalos,
  resolvePropertyMapPosition,
  type CerereTargetHalo,
  type GeoPoint,
} from "../../../core/matching/cfg_matching-geo";
import { BUCHAREST_METRO_STATIONS } from "../../../core/matching/cfg_matching-metro";
import type {
  MatchingNearMissItem,
  MatchingWorkflowStatus,
  MatchingWorkspaceCerereSummary,
  MatchingWorkspaceMatchItem,
  MatchingZoneOpportunityItem,
} from "../../../core/matching/typ_matching";
import { formatCardPriceWithEuro } from "../../../utils/leadPresentationUtils";
import { MolMatchingRadarHoverCard } from "../../molecules/matching/mol_matching-radar-hover-card";
import {
  MolMatchingRadarPanel,
  type RadarPropertyGroup,
  type RouteLegSummary,
} from "../../molecules/matching/mol_matching-radar-panel";
import {
  buildBeamDeltaLabelElement,
  buildClusterPinElement,
  buildHaloLabelElement,
  buildMetroDotElement,
  buildNearMissPinElement,
  buildOpportunityBubbleElement,
  buildPropertyPinElement,
  buildRouteLegLabelElement,
  formatNearMissDeltaText,
  getRadarScoreColor,
} from "../../molecules/matching/mol_matching-radar-pin-builders";
import {
  MolMatchingRadarStretcher,
  type BudgetStretchPercent,
  type ZoneStretchMeters,
} from "../../molecules/matching/mol_matching-radar-stretcher";

export interface OrgMatchingRadarMapProps {
  visibleMatches: MatchingWorkspaceMatchItem[];
  nearMisses: MatchingNearMissItem[];
  allCereri: MatchingWorkspaceCerereSummary[];
  zoneSupplyDemand: MatchingZoneOpportunityItem[];
  selectedCerereSummary: MatchingWorkspaceCerereSummary | null;
  updatingMatchKey: string | null;
  onChangeStatus: (match: MatchingWorkspaceMatchItem, nextStatus: MatchingWorkflowStatus) => void;
  onInspectEvaluation: (match: MatchingWorkspaceMatchItem) => void;
  onOpenRecord?: (recordId: string) => void;
}

type MapBaseLayerMode = "clean" | "street" | "satellite";
type RadarLensMode = "matches" | "opportunity";

interface SpatialCluster {
  id: string;
  lat: number;
  lng: number;
  groups: RadarPropertyGroup[];
}

function formatCompactPinPrice(rawPrice?: string): string {
  const formatted = formatCardPriceWithEuro(rawPrice, "");
  if (!formatted || formatted === "Preț la cerere") return "";
  return formatted;
}

/**
 * Simple zoom-aware spatial clustering (in meters based on zoom level) so overlapping pins
 * condense cleanly into multi-offer cluster pills and fan out on click/zoom.
 */
function clusterPropertyGroups(
  groups: readonly RadarPropertyGroup[],
  zoom: number
): SpatialCluster[] {
  if (zoom >= 15 || groups.length <= 1) {
    return groups.map((g) => ({
      id: g.property.id,
      lat: g.position.lat,
      lng: g.position.lng,
      groups: [g],
    }));
  }

  // Approximate cluster merge radius in meters scaled by zoom level
  const thresholdMeters =
    zoom <= 11 ? 1400 : zoom === 12 ? 750 : zoom === 13 ? 380 : 180;

  const visited = new Set<string>();
  const clusters: SpatialCluster[] = [];

  for (const seed of groups) {
    if (visited.has(seed.property.id)) continue;
    visited.add(seed.property.id);
    const members: RadarPropertyGroup[] = [seed];

    for (const other of groups) {
      if (visited.has(other.property.id)) continue;
      const dist = haversineDistanceMeters(seed.position, other.position);
      if (dist <= thresholdMeters) {
        visited.add(other.property.id);
        members.push(other);
      }
    }

    const avgLat = members.reduce((acc, m) => acc + m.position.lat, 0) / members.length;
    const avgLng = members.reduce((acc, m) => acc + m.position.lng, 0) / members.length;
    clusters.push({
      id: members.map((m) => m.property.id).sort().join("|"),
      lat: avgLat,
      lng: avgLng,
      groups: members,
    });
  }

  return clusters;
}

/**
 * Match Radar v2 — Full-Bleed Spatial Intelligence Map for CRM Matching (Închirieri & Vânzări).
 * - Architectural monochrome default basemap (CartoDB Positron) + Street + Satellite
 * - Full-bleed 100% width canvas + collapsible floating inspector drawer
 * - Curved Bezier Match Beams connecting target zones to matched & stretched properties
 * - Smart zoom-aware clustering + floating on-map property hover micro-card
 * - Bucharest Metro (M1–M5) overlay + 5-min / 10-min walking rings around focused anchors
 * - Live "Deal-Stretcher" spatial what-if bar (zone radius + budget flexibility)
 * - Dual strategic lens: "Potriviri" vs. "Cerere vs. Ofertă" Opportunity Radar
 */
export const OrgMatchingRadarMap: React.FC<OrgMatchingRadarMapProps> = React.memo(
  ({
    visibleMatches,
    nearMisses,
    allCereri,
    zoneSupplyDemand,
    selectedCerereSummary,
    updatingMatchKey,
    onChangeStatus,
    onInspectEvaluation,
    onOpenRecord,
  }) => {
    const mapContainerRef = useRef<HTMLDivElement | null>(null);
    const mapInstanceRef = useRef<LeafletNS.Map | null>(null);
    const leafletRef = useRef<typeof LeafletNS | null>(null);
    const cleanLayerRef = useRef<LeafletNS.TileLayer | null>(null);
    const streetLayerRef = useRef<LeafletNS.TileLayer | null>(null);
    const satelliteLayerRef = useRef<LeafletNS.TileLayer | null>(null);
    const satelliteLabelsLayerRef = useRef<LeafletNS.TileLayer | null>(null);
    const overlaysLayerRef = useRef<LeafletNS.LayerGroup | null>(null);

    const [mapReady, setMapReady] = useState(false);
    const [mapZoom, setMapZoom] = useState(12);
    const [baseLayer, setBaseLayer] = useState<MapBaseLayerMode>("clean");
    const [activeLens, setActiveLens] = useState<RadarLensMode>("matches");
    const [showMetroLayer, setShowMetroLayer] = useState(false);
    const [isDrawerOpen, setIsDrawerOpen] = useState(true);
    const [isFullscreen, setIsFullscreen] = useState(false);

    // Live Deal-Stretcher sliders (zero mutation of saved Cerere or Super Admin rules)
    const [zoneStretchMeters, setZoneStretchMeters] = useState<ZoneStretchMeters>(0);
    const [budgetStretchPercent, setBudgetStretchPercent] = useState<BudgetStretchPercent>(0);

    const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
    const [selectedNearMissKey, setSelectedNearMissKey] = useState<string | null>(null);
    const [selectedOpportunityZoneKey, setSelectedOpportunityZoneKey] = useState<string | null>(
      null
    );
    const [hoveredPropertyId, setHoveredPropertyId] = useState<string | null>(null);
    const [previewPropertyId, setPreviewPropertyId] = useState<string | null>(null);
    const [routePropertyIds, setRoutePropertyIds] = useState<string[]>([]);

    // Group visible matches by unique propertyId
    const propertyGroups = useMemo<RadarPropertyGroup[]>(() => {
      const map = new Map<string, RadarPropertyGroup>();
      for (const match of visibleMatches) {
        const existing = map.get(match.propertyId);
        if (existing) {
          existing.matches.push(match);
          const sc = match.evaluation.overallScore;
          if (sc !== null && (existing.bestScore === null || sc > existing.bestScore)) {
            existing.bestScore = sc;
          }
        } else {
          const position = resolvePropertyMapPosition(match.property);
          if (!position) continue;
          map.set(match.propertyId, {
            property: match.property,
            position,
            matches: [match],
            bestScore: match.evaluation.overallScore,
          });
        }
      }
      return Array.from(map.values());
    }, [visibleMatches]);

    const propertyGroupById = useMemo(() => {
      const m = new Map<string, RadarPropertyGroup>();
      for (const g of propertyGroups) m.set(g.property.id, g);
      return m;
    }, [propertyGroups]);

    useEffect(() => {
      if (selectedPropertyId && !propertyGroupById.has(selectedPropertyId)) {
        setSelectedPropertyId(null);
      }
      if (previewPropertyId && !propertyGroupById.has(previewPropertyId)) {
        setPreviewPropertyId(null);
      }
      setRoutePropertyIds((prev) => prev.filter((id) => propertyGroupById.has(id)));
    }, [propertyGroupById, selectedPropertyId, previewPropertyId]);

    // Filter Deal-Stretcher unlocked near-misses based on current Zone & Budget sliders
    const unlockedNearMisses = useMemo<MatchingNearMissItem[]>(() => {
      if (zoneStretchMeters === 0 && budgetStretchPercent === 0) return [];
      const eligiblePropIds = new Set(propertyGroups.map((g) => g.property.id));
      const byProp = new Map<string, MatchingNearMissItem>();

      for (const nm of nearMisses) {
        if (eligiblePropIds.has(nm.propertyId)) continue;
        const reason = nm.nearMissReason || "zone";
        const needsZone = reason === "zone" || reason === "zone_and_budget";
        const needsBudget = reason === "budget" || reason === "zone_and_budget";

        if (needsZone) {
          if (zoneStretchMeters === 0) continue;
          if (
            nm.distanceToTargetMeters !== null &&
            nm.distanceToTargetMeters !== undefined &&
            nm.distanceToTargetMeters > zoneStretchMeters
          ) {
            continue;
          }
        }
        if (needsBudget) {
          if (budgetStretchPercent === 0) continue;
          if (
            nm.budgetDeltaPercent === null ||
            nm.budgetDeltaPercent === undefined ||
            nm.budgetDeltaPercent > budgetStretchPercent
          ) {
            continue;
          }
        }

        const existing = byProp.get(nm.propertyId);
        if (!existing) {
          byProp.set(nm.propertyId, nm);
        } else {
          const curScore = nm.evaluation.overallScore ?? 0;
          const prevScore = existing.evaluation.overallScore ?? 0;
          if (curScore > prevScore) byProp.set(nm.propertyId, nm);
        }
      }

      return Array.from(byProp.values()).slice(0, 24);
    }, [nearMisses, propertyGroups, zoneStretchMeters, budgetStretchPercent]);

    useEffect(() => {
      if (
        selectedNearMissKey &&
        !unlockedNearMisses.some((nm) => nm.matchKey === selectedNearMissKey)
      ) {
        setSelectedNearMissKey(null);
      }
    }, [selectedNearMissKey, unlockedNearMisses]);

    // Target demand halos for selected Cerere (or Cereri matching focused property)
    const demandHalos = useMemo<CerereTargetHalo[]>(() => {
      const halos: CerereTargetHalo[] = [];
      const seen = new Set<string>();
      const addCerere = (cerere: MatchingWorkspaceCerereSummary) => {
        for (const h of resolveCerereTargetHalos(cerere)) {
          const dedupeKey = `${h.lat.toFixed(4)}:${h.lng.toFixed(4)}`;
          if (seen.has(dedupeKey)) continue;
          seen.add(dedupeKey);
          halos.push(h);
        }
      };

      if (selectedCerereSummary) {
        addCerere(selectedCerereSummary);
      } else if (selectedPropertyId && propertyGroupById.has(selectedPropertyId)) {
        for (const m of propertyGroupById.get(selectedPropertyId)!.matches) {
          addCerere(m.cerere);
        }
      } else if (hoveredPropertyId && propertyGroupById.has(hoveredPropertyId)) {
        for (const m of propertyGroupById.get(hoveredPropertyId)!.matches) {
          addCerere(m.cerere);
        }
      } else {
        for (const m of visibleMatches.slice(0, 8)) {
          addCerere(m.cerere);
        }
      }
      return halos;
    }, [
      selectedCerereSummary,
      selectedPropertyId,
      hoveredPropertyId,
      propertyGroupById,
      visibleMatches,
    ]);

    // Viewing route points & legs
    const { routeLegs, routeTotalMeters, routePoints } = useMemo(() => {
      const points: Array<{ id: string; code: string; lat: number; lng: number }> = [];
      for (const pid of routePropertyIds) {
        const g = propertyGroupById.get(pid);
        if (g) {
          points.push({
            id: pid,
            code: g.property.code,
            lat: g.position.lat,
            lng: g.position.lng,
          });
        }
      }
      const legs: RouteLegSummary[] = [];
      let total = 0;
      for (let i = 0; i < points.length - 1; i++) {
        const dist = haversineDistanceMeters(points[i], points[i + 1]);
        total += dist;
        legs.push({
          fromCode: points[i].code,
          toCode: points[i + 1].code,
          distanceMeters: dist,
        });
      }
      return { routeLegs: legs, routeTotalMeters: total, routePoints: points };
    }, [routePropertyIds, propertyGroupById]);

    const selectedPropertyGroup = selectedPropertyId
      ? propertyGroupById.get(selectedPropertyId) || null
      : null;

    const previewPropertyGroup = useMemo(() => {
      const id = previewPropertyId || hoveredPropertyId;
      if (!id) return null;
      return propertyGroupById.get(id) || null;
    }, [previewPropertyId, hoveredPropertyId, propertyGroupById]);

    const selectedNearMiss = selectedNearMissKey
      ? unlockedNearMisses.find((nm) => nm.matchKey === selectedNearMissKey) || null
      : null;

    const selectedOpportunityZone = selectedOpportunityZoneKey
      ? zoneSupplyDemand.find((z) => z.zoneKey === selectedOpportunityZoneKey) || null
      : null;

    const handleToggleRouteProperty = useCallback((propertyId: string) => {
      setRoutePropertyIds((prev) =>
        prev.includes(propertyId) ? prev.filter((id) => id !== propertyId) : [...prev, propertyId]
      );
    }, []);

    const handleSelectProperty = useCallback((propertyId: string) => {
      setSelectedNearMissKey(null);
      setSelectedOpportunityZoneKey(null);
      setSelectedPropertyId(propertyId);
      setPreviewPropertyId(propertyId);
      setIsDrawerOpen(true);
    }, []);

    const handleSelectOpportunityZone = useCallback((zoneKey: string) => {
      setSelectedPropertyId(null);
      setSelectedNearMissKey(null);
      setPreviewPropertyId(null);
      setSelectedOpportunityZoneKey(zoneKey);
      setIsDrawerOpen(true);
    }, []);

    const handleClearSelection = useCallback(() => {
      setSelectedPropertyId(null);
      setSelectedNearMissKey(null);
      setSelectedOpportunityZoneKey(null);
      setPreviewPropertyId(null);
    }, []);

    // Lazy-load Leaflet once on mount
    useEffect(() => {
      let mounted = true;
      let resizeObserver: ResizeObserver | null = null;

      const init = async () => {
        const [LModule] = await Promise.all([
          import("leaflet"),
          import("leaflet/dist/leaflet.css"),
        ]);
        if (!mounted || !mapContainerRef.current) return;

        const L = (LModule.default || LModule) as typeof LeafletNS;
        leafletRef.current = L;

        const map = L.map(mapContainerRef.current, {
          center: [DEFAULT_ROMANIA_CENTER.lat, DEFAULT_ROMANIA_CENTER.lng],
          zoom: 12,
          zoomControl: true,
          attributionControl: false,
          scrollWheelZoom: true,
        });

        // Default: CartoDB Positron architectural light monochrome basemap
        const cleanLayer = L.tileLayer(
          "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
          { maxZoom: 19, subdomains: "abcd" }
        );
        const streetLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
        });
        const satelliteLayer = L.tileLayer(
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          { maxZoom: 19 }
        );
        const satelliteLabelsLayer = L.tileLayer(
          "https://{s}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png",
          { maxZoom: 19, subdomains: "abcd" }
        );

        cleanLayerRef.current = cleanLayer;
        streetLayerRef.current = streetLayer;
        satelliteLayerRef.current = satelliteLayer;
        satelliteLabelsLayerRef.current = satelliteLabelsLayer;
        cleanLayer.addTo(map);

        L.control
          .scale({
            metric: true,
            imperial: false,
            position: "bottomleft",
            maxWidth: 110,
          })
          .addTo(map);

        map.on("zoomend", () => {
          setMapZoom(map.getZoom());
        });

        const overlaysLayer = L.layerGroup().addTo(map);
        overlaysLayerRef.current = overlaysLayer;
        mapInstanceRef.current = map;

        if (typeof ResizeObserver !== "undefined" && mapContainerRef.current) {
          resizeObserver = new ResizeObserver(() => {
            map.invalidateSize({ animate: false });
          });
          resizeObserver.observe(mapContainerRef.current);
        }

        setTimeout(() => {
          if (mounted) map.invalidateSize({ animate: false });
        }, 120);

        setMapReady(true);
      };

      void init();

      return () => {
        mounted = false;
        if (resizeObserver) resizeObserver.disconnect();
        if (mapInstanceRef.current) {
          mapInstanceRef.current.remove();
          mapInstanceRef.current = null;
        }
        overlaysLayerRef.current = null;
      };
    }, []);

    // Switch base map tiles (Curat / Stradal / Satelit)
    useEffect(() => {
      const map = mapInstanceRef.current;
      const clean = cleanLayerRef.current;
      const street = streetLayerRef.current;
      const sat = satelliteLayerRef.current;
      const satLabels = satelliteLabelsLayerRef.current;
      if (!mapReady || !map || !clean || !street || !sat || !satLabels) return;

      for (const layer of [clean, street, sat, satLabels]) {
        if (map.hasLayer(layer)) map.removeLayer(layer);
      }

      if (baseLayer === "satellite") {
        sat.addTo(map);
        satLabels.addTo(map);
      } else if (baseLayer === "street") {
        street.addTo(map);
      } else {
        clean.addTo(map);
      }
    }, [baseLayer, mapReady]);

    const fitAllBounds = useCallback(() => {
      const map = mapInstanceRef.current;
      const L = leafletRef.current;
      if (!map || !L) return;

      const coords: Array<[number, number]> = [];
      if (activeLens === "opportunity") {
        for (const z of zoneSupplyDemand) {
          coords.push([z.lat, z.lng]);
        }
      } else {
        for (const g of propertyGroups) {
          coords.push([g.position.lat, g.position.lng]);
        }
        for (const h of demandHalos) {
          coords.push([h.lat, h.lng]);
        }
        for (const nm of unlockedNearMisses) {
          const pos = resolvePropertyMapPosition(nm.property);
          if (pos) coords.push([pos.lat, pos.lng]);
        }
      }

      if (coords.length === 0) {
        map.setView([DEFAULT_ROMANIA_CENTER.lat, DEFAULT_ROMANIA_CENTER.lng], 12);
        return;
      }
      if (coords.length === 1) {
        map.setView(coords[0], 14, { animate: true });
        return;
      }
      const bounds = L.latLngBounds(coords);
      map.fitBounds(bounds, {
        paddingTopLeft: [48, 64],
        paddingBottomRight: [isDrawerOpen ? 390 : 48, 76],
        maxZoom: 15,
        animate: true,
      });
    }, [activeLens, zoneSupplyDemand, propertyGroups, demandHalos, unlockedNearMisses, isDrawerOpen]);

    const boundsSignature = useMemo(() => {
      if (activeLens === "opportunity") {
        return `opp:${zoneSupplyDemand.map((z) => z.zoneKey).join(",")}`;
      }
      return `m:${propertyGroups.map((g) => g.property.id).join(",")}|h:${demandHalos
        .map((h) => h.key)
        .join(",")}|s:${zoneStretchMeters}:${budgetStretchPercent}`;
    }, [
      activeLens,
      zoneSupplyDemand,
      propertyGroups,
      demandHalos,
      zoneStretchMeters,
      budgetStretchPercent,
    ]);

    useEffect(() => {
      if (!mapReady) return;
      fitAllBounds();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapReady, boundsSignature]);

    useEffect(() => {
      const map = mapInstanceRef.current;
      if (!mapReady || !map || !selectedPropertyGroup) return;
      map.panTo([selectedPropertyGroup.position.lat, selectedPropertyGroup.position.lng], {
        animate: true,
      });
    }, [mapReady, selectedPropertyGroup]);

    useEffect(() => {
      const map = mapInstanceRef.current;
      if (!mapReady || !map || !selectedOpportunityZone) return;
      map.panTo([selectedOpportunityZone.lat, selectedOpportunityZone.lng], {
        animate: true,
      });
    }, [mapReady, selectedOpportunityZone]);

    // Render all spatial intelligence layers
    useEffect(() => {
      const map = mapInstanceRef.current;
      const L = leafletRef.current;
      const layerGroup = overlaysLayerRef.current;
      if (!mapReady || !map || !L || !layerGroup) return;

      layerGroup.clearLayers();

      // A. Optional Bucharest Metro Overlay (M1–M5) + 5/10 min Walking Rings around focused anchor
      if (showMetroLayer) {
        const showStationNames = mapZoom >= 14;
        for (const st of BUCHAREST_METRO_STATIONS) {
          L.marker([st.lat, st.lng], {
            icon: L.divIcon({
              className: "brokr-radar-metro-dot",
              html: buildMetroDotElement(st, showStationNames),
              iconSize: [0, 0],
              iconAnchor: [0, 0],
            }),
            zIndexOffset: -100,
          }).addTo(layerGroup);
        }

        const walkOrigin: GeoPoint | null =
          selectedPropertyGroup?.position ||
          (demandHalos.length === 1 ? demandHalos[0] : null);
        if (walkOrigin) {
          // 5-min walking ring (400m) & 10-min walking ring (800m)
          L.circle([walkOrigin.lat, walkOrigin.lng], {
            radius: 400,
            color: "#051D35",
            weight: 1,
            dashArray: "3 4",
            fillColor: "#051D35",
            fillOpacity: 0.04,
            interactive: false,
          }).addTo(layerGroup);
          L.circle([walkOrigin.lat, walkOrigin.lng], {
            radius: 800,
            color: "#051D35",
            weight: 1,
            dashArray: "5 5",
            fillOpacity: 0,
            interactive: false,
          }).addTo(layerGroup);
        }
      }

      // B. LENS 2: "Cerere vs. Ofertă" Opportunity Radar
      if (activeLens === "opportunity") {
        for (const item of zoneSupplyDemand) {
          const isHotspot = item.gapScore > 0;
          const isSelected = selectedOpportunityZoneKey === item.zoneKey;
          const totalActivity = Math.max(1, item.cereriCount + item.propertiesCount);
          const radiusMeters = Math.min(1250, 420 + totalActivity * 120);

          L.circle([item.lat, item.lng], {
            radius: radiusMeters,
            color: isHotspot ? "#BE9662" : "#047857",
            weight: isSelected ? 2.5 : 1.5,
            fillColor: isHotspot ? "#BE9662" : "#047857",
            fillOpacity: isHotspot ? (isSelected ? 0.28 : 0.18) : 0.1,
            interactive: false,
          }).addTo(layerGroup);

          const marker = L.marker([item.lat, item.lng], {
            icon: L.divIcon({
              className: "brokr-radar-opportunity-bubble",
              html: buildOpportunityBubbleElement(item, isSelected),
              iconSize: [0, 0],
              iconAnchor: [0, 0],
            }),
            zIndexOffset: isSelected ? 600 : isHotspot ? 300 : 150,
          });
          marker.on("click", () => handleSelectOpportunityZone(item.zoneKey));
          marker.addTo(layerGroup);
        }
        return;
      }

      // C. LENS 1: "Potriviri" — Demand Halos + Expanding Deal-Stretcher Radar Ring
      for (const halo of demandHalos) {
        // Base requested zone halo
        L.circle([halo.lat, halo.lng], {
          radius: halo.radiusMeters,
          color: "#BE9662",
          weight: 1.5,
          dashArray: "6 6",
          fillColor: "#BE9662",
          fillOpacity: 0.08,
          interactive: false,
        }).addTo(layerGroup);

        // Live expanded radar ring when Zone Deal-Stretcher is pulled
        if (zoneStretchMeters > 0) {
          L.circle([halo.lat, halo.lng], {
            radius: halo.radiusMeters + zoneStretchMeters,
            color: "#D97706",
            weight: 1.5,
            dashArray: "3 6",
            fillColor: "#F59E0B",
            fillOpacity: 0.04,
            interactive: false,
          }).addTo(layerGroup);
        }

        L.marker([halo.lat, halo.lng], {
          icon: L.divIcon({
            className: "brokr-radar-halo-label",
            html: buildHaloLabelElement(halo.label),
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
          interactive: false,
          zIndexOffset: -200,
        }).addTo(layerGroup);
      }

      // D. Curved Bezier "Match Beams" (Demand Zone Anchor -> Matched/Stretched Property)
      const activeFocusId = selectedPropertyId || hoveredPropertyId;
      const shouldDrawBeams = Boolean(selectedCerereSummary || activeFocusId);

      if (shouldDrawBeams) {
        const beamTargets = activeFocusId
          ? propertyGroups.filter((g) => g.property.id === activeFocusId)
          : propertyGroups.slice(0, 12);

        for (const group of beamTargets) {
          const anchorCerere = selectedCerereSummary || group.matches[0]?.cerere;
          if (!anchorCerere) continue;
          const cerereHalos = resolveCerereTargetHalos(anchorCerere);
          if (cerereHalos.length === 0) continue;

          // Pick nearest target zone halo for clean arc geometry
          let nearestHalo = cerereHalos[0];
          let minD = haversineDistanceMeters(nearestHalo, group.position);
          for (const h of cerereHalos.slice(1)) {
            const d = haversineDistanceMeters(h, group.position);
            if (d < minD) {
              minD = d;
              nearestHalo = h;
            }
          }
          if (minD < 120) continue;

          const { points } = generateBezierArcPoints(nearestHalo, group.position, 24, 0.18);
          const beamColor =
            group.bestScore !== null && group.bestScore >= 85 ? "#047857" : "#BE9662";

          L.polyline(
            points.map((p) => [p.lat, p.lng]),
            {
              color: beamColor,
              weight: activeFocusId === group.property.id ? 2.5 : 1.75,
              opacity: activeFocusId === group.property.id ? 0.9 : 0.65,
              interactive: false,
            }
          ).addTo(layerGroup);
        }

        // Dashed amber Bezier beams for Deal-Stretcher unlocked near-misses
        for (const nm of unlockedNearMisses) {
          const pos = resolvePropertyMapPosition(nm.property);
          if (!pos) continue;
          const nmHalos = resolveCerereTargetHalos(nm.cerere);
          if (nmHalos.length === 0) continue;

          let nearestHalo = nmHalos[0];
          let minD = haversineDistanceMeters(nearestHalo, pos);
          for (const h of nmHalos.slice(1)) {
            const d = haversineDistanceMeters(h, pos);
            if (d < minD) {
              minD = d;
              nearestHalo = h;
            }
          }
          if (minD < 100) continue;

          const { points, midPoint } = generateBezierArcPoints(nearestHalo, pos, 22, 0.2);
          L.polyline(
            points.map((p) => [p.lat, p.lng]),
            {
              color: "#D97706",
              weight: selectedNearMissKey === nm.matchKey ? 2.2 : 1.4,
              dashArray: "5 5",
              opacity: selectedNearMissKey === nm.matchKey ? 0.9 : 0.6,
              interactive: false,
            }
          ).addTo(layerGroup);

          const deltaText = formatNearMissDeltaText({
            distanceMeters: nm.distanceToTargetMeters,
            budgetDeltaEur: nm.budgetDeltaEur,
            budgetDeltaPercent: nm.budgetDeltaPercent,
          });
          if (deltaText) {
            L.marker([midPoint.lat, midPoint.lng], {
              icon: L.divIcon({
                className: "brokr-radar-beam-delta",
                html: buildBeamDeltaLabelElement(deltaText, "nearmiss"),
                iconSize: [0, 0],
                iconAnchor: [0, 0],
              }),
              interactive: false,
              zIndexOffset: 120,
            }).addTo(layerGroup);
          }
        }
      }

      // E. Viewing Route dashed polyline + leg distance badges
      if (routePoints.length >= 2) {
        L.polyline(
          routePoints.map((pt) => [pt.lat, pt.lng]),
          {
            color: "#051D35",
            weight: 2.8,
            dashArray: "6 6",
            opacity: 0.9,
          }
        ).addTo(layerGroup);

        for (let i = 0; i < routePoints.length - 1; i++) {
          const a = routePoints[i];
          const b = routePoints[i + 1];
          const distLabel = formatDistanceShort(haversineDistanceMeters(a, b));
          if (distLabel) {
            L.marker([(a.lat + b.lat) / 2, (a.lng + b.lng) / 2], {
              icon: L.divIcon({
                className: "brokr-radar-route-leg",
                html: buildRouteLegLabelElement(distLabel),
                iconSize: [0, 0],
                iconAnchor: [0, 0],
              }),
              interactive: false,
              zIndexOffset: 280,
            }).addTo(layerGroup);
          }
        }
      }

      // F. Deal-Stretcher Unlocked Near-Miss Pins
      for (const nm of unlockedNearMisses) {
        const pos = resolvePropertyMapPosition(nm.property);
        if (!pos) continue;
        const isSelected = selectedNearMissKey === nm.matchKey;
        const deltaText = formatNearMissDeltaText({
          distanceMeters: nm.distanceToTargetMeters,
          budgetDeltaEur: nm.budgetDeltaEur,
          budgetDeltaPercent: nm.budgetDeltaPercent,
        });
        const marker = L.marker([pos.lat, pos.lng], {
          icon: L.divIcon({
            className: "brokr-radar-nearmiss-pin",
            html: buildNearMissPinElement({
              score: nm.evaluation.overallScore,
              deltaText,
              isSelected,
            }),
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
          zIndexOffset: isSelected ? 520 : 90,
        });
        marker.on("click", () => {
          setSelectedPropertyId(null);
          setPreviewPropertyId(null);
          setSelectedNearMissKey(nm.matchKey);
          setIsDrawerOpen(true);
        });
        marker.addTo(layerGroup);
      }

      // G. Smart Clustered or Individual Matched Property Pins + Privacy Circles
      const clusters = clusterPropertyGroups(propertyGroups, mapZoom);
      for (const cluster of clusters) {
        if (cluster.groups.length > 1) {
          const scores = cluster.groups
            .map((g) => g.bestScore)
            .filter((s): s is number => s !== null);
          const minScore = scores.length > 0 ? Math.min(...scores) : null;
          const maxScore = scores.length > 0 ? Math.max(...scores) : null;
          const hasSelected = cluster.groups.some((g) => g.property.id === selectedPropertyId);

          const clusterMarker = L.marker([cluster.lat, cluster.lng], {
            icon: L.divIcon({
              className: "brokr-radar-cluster-pin",
              html: buildClusterPinElement({
                count: cluster.groups.length,
                minScore,
                maxScore,
                hasSelected,
              }),
              iconSize: [0, 0],
              iconAnchor: [0, 0],
            }),
            zIndexOffset: hasSelected ? 550 : 300,
          });
          clusterMarker.on("click", () => {
            const bounds = L.latLngBounds(
              cluster.groups.map((g) => [g.position.lat, g.position.lng])
            );
            map.fitBounds(bounds, { padding: [70, 70], maxZoom: 16, animate: true });
          });
          clusterMarker.addTo(layerGroup);
          continue;
        }

        const group = cluster.groups[0];
        const isSelected = selectedPropertyId === group.property.id;
        const isHovered = hoveredPropertyId === group.property.id;
        const routeIdx = routePropertyIds.indexOf(group.property.id);
        const routeStopNumber = routeIdx >= 0 ? routeIdx + 1 : null;
        const toneColor = getRadarScoreColor(group.bestScore);

        if (group.position.precision !== "exact" && group.position.radiusMeters) {
          L.circle([group.position.lat, group.position.lng], {
            radius: group.position.radiusMeters,
            color: toneColor,
            weight: isSelected || isHovered ? 2 : 1,
            dashArray: group.position.precision === "zone_estimated" ? "4 4" : undefined,
            fillColor: toneColor,
            fillOpacity: isSelected || isHovered ? 0.14 : 0.06,
            interactive: false,
          }).addTo(layerGroup);
        }

        const marker = L.marker([group.position.lat, group.position.lng], {
          icon: L.divIcon({
            className: "brokr-radar-property-pin",
            html: buildPropertyPinElement({
              score: group.bestScore,
              priceLabel: formatCompactPinPrice(group.property.price),
              matchCount: group.matches.length,
              isSelected,
              isHovered,
              routeStopNumber,
            }),
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
          zIndexOffset: isSelected ? 650 : isHovered ? 520 : 220,
        });

        marker.on("click", () => handleSelectProperty(group.property.id));
        marker.on("mouseover", () => {
          setHoveredPropertyId(group.property.id);
          setPreviewPropertyId(group.property.id);
        });
        marker.on("mouseout", () =>
          setHoveredPropertyId((prev) => (prev === group.property.id ? null : prev))
        );

        marker.addTo(layerGroup);
      }
    }, [
      mapReady,
      mapZoom,
      activeLens,
      showMetroLayer,
      zoneSupplyDemand,
      selectedOpportunityZoneKey,
      demandHalos,
      zoneStretchMeters,
      propertyGroups,
      unlockedNearMisses,
      selectedCerereSummary,
      selectedPropertyId,
      selectedPropertyGroup,
      selectedNearMissKey,
      hoveredPropertyId,
      routePropertyIds,
      routePoints,
      handleSelectProperty,
      handleSelectOpportunityZone,
    ]);

    const toggleFullscreen = useCallback(() => {
      setIsFullscreen((prev) => !prev);
      setTimeout(() => {
        mapInstanceRef.current?.invalidateSize({ animate: false });
      }, 80);
    }, []);

    return (
      <div
        className={
          isFullscreen
            ? "fixed inset-3 z-50 rounded-xl shadow-2xl border border-gray-200 bg-gray-100 overflow-hidden"
            : "relative h-full min-h-[580px] w-full rounded-xl border border-gray-200 bg-gray-100 overflow-hidden shadow-xs"
        }
      >
        {/* Full-Bleed 100% Width Map Canvas */}
        <div ref={mapContainerRef} className="w-full h-full z-0" />

        {!mapReady && (
          <div className="absolute inset-0 z-10 bg-gray-50/90 flex items-center justify-center gap-2 text-[12px] text-gray-500">
            <Loader2 size={15} className="animate-spin text-[#BE9662]" />
            <span>Se încarcă harta Match Radar...</span>
          </div>
        )}

        {/* Top-Left Controls: Lens Switch (Potriviri / Cerere vs. Ofertă) + Metro Layer Toggle */}
        <div className="absolute top-2.5 left-12 z-[400] flex flex-wrap items-center gap-1.5 pointer-events-auto">
          <div className="inline-flex rounded-lg bg-white/95 backdrop-blur-sm border border-gray-200 shadow-sm p-0.5">
            <button
              type="button"
              onClick={() => {
                setActiveLens("matches");
                setSelectedOpportunityZoneKey(null);
              }}
              className={`h-6 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeLens === "matches"
                  ? "bg-[#051D35] text-white"
                  : "text-gray-600 hover:text-[#051D35]"
              }`}
            >
              <GitCompareArrows
                size={11}
                className={activeLens === "matches" ? "text-[#BE9662]" : ""}
              />
              <span>Potriviri</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveLens("opportunity");
                setSelectedPropertyId(null);
                setSelectedNearMissKey(null);
                setPreviewPropertyId(null);
              }}
              className={`h-6 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeLens === "opportunity"
                  ? "bg-[#051D35] text-white"
                  : "text-gray-600 hover:text-[#051D35]"
              }`}
              title="Arată raportul Cerere vs. Ofertă pe cartiere pentru a identifica zonele deficitare"
            >
              <Flame
                size={11}
                className={activeLens === "opportunity" ? "text-[#BE9662]" : ""}
              />
              <span>Cerere vs. Ofertă</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowMetroLayer((prev) => !prev)}
            className={`h-7 px-2.5 rounded-lg text-[11px] font-medium shadow-sm border backdrop-blur-sm transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              showMetroLayer
                ? "bg-[#051D35] border-[#051D35] text-white"
                : "bg-white/95 border-gray-200 text-[#051D35] hover:bg-white"
            }`}
            title="Afișează stațiile de metrou București și cercurile de mers pe jos (5 / 10 min)"
          >
            <TrainFront size={12} className={showMetroLayer ? "text-[#BE9662]" : "text-gray-500"} />
            <span>Metrou 5/10m</span>
          </button>

          {routePropertyIds.length > 0 && activeLens === "matches" && (
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              className="h-7 px-2.5 rounded-lg bg-[#051D35]/95 text-white text-[11px] font-medium shadow-sm inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Route size={12} className="text-[#BE9662]" />
              <span className="tabular-nums">
                Traseu: {routePropertyIds.length}
                {routePropertyIds.length >= 2 ? ` · ${formatDistanceShort(routeTotalMeters)}` : ""}
              </span>
            </button>
          )}
        </div>

        {/* Top-Right Controls: Basemap (Curat/Stradal/Satelit) + Fit Bounds + Fullscreen + Drawer Toggle */}
        <div
          className={`absolute top-2.5 z-[400] flex items-center gap-1.5 pointer-events-auto transition-all ${
            isDrawerOpen ? "right-2.5 lg:right-[368px]" : "right-2.5"
          }`}
        >
          <div className="inline-flex rounded-lg bg-white/95 backdrop-blur-sm border border-gray-200 shadow-sm p-0.5">
            <button
              type="button"
              onClick={() => setBaseLayer("clean")}
              className={`h-6 px-2 rounded-md text-[10.5px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                baseLayer === "clean"
                  ? "bg-[#051D35] text-white"
                  : "text-gray-600 hover:text-[#051D35]"
              }`}
              title="Hartă curată (contrast maxim pentru pini și arce)"
            >
              <Layers size={11} />
              <span className="hidden sm:inline">Curat</span>
            </button>
            <button
              type="button"
              onClick={() => setBaseLayer("street")}
              className={`h-6 px-2 rounded-md text-[10.5px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                baseLayer === "street"
                  ? "bg-[#051D35] text-white"
                  : "text-gray-600 hover:text-[#051D35]"
              }`}
              title="Hartă stradală detaliată"
            >
              <MapIcon size={11} />
              <span className="hidden md:inline">Stradal</span>
            </button>
            <button
              type="button"
              onClick={() => setBaseLayer("satellite")}
              className={`h-6 px-2 rounded-md text-[10.5px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                baseLayer === "satellite"
                  ? "bg-[#051D35] text-white"
                  : "text-gray-600 hover:text-[#051D35]"
              }`}
              title="Vedere satelit"
            >
              <Satellite size={11} />
              <span className="hidden sm:inline">Satelit</span>
            </button>
          </div>

          <button
            type="button"
            onClick={fitAllBounds}
            className="h-7 w-7 rounded-lg bg-white/95 border border-gray-200 shadow-sm flex items-center justify-center text-[#051D35] hover:bg-white transition-colors cursor-pointer"
            title="Încadrează toate elementele pe hartă"
            aria-label="Încadrează harta"
          >
            <Crosshair size={13} />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="h-7 w-7 rounded-lg bg-white/95 border border-gray-200 shadow-sm flex items-center justify-center text-[#051D35] hover:bg-white transition-colors cursor-pointer"
            title={isFullscreen ? "Ieși din ecran complet" : "Ecran complet"}
            aria-label={isFullscreen ? "Ieși din ecran complet" : "Ecran complet"}
          >
            {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>

          <button
            type="button"
            onClick={() => setIsDrawerOpen((prev) => !prev)}
            className={`h-7 px-2 rounded-lg border shadow-sm inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              isDrawerOpen
                ? "bg-[#051D35] border-[#051D35] text-white"
                : "bg-white/95 border-gray-200 text-[#051D35] hover:bg-white"
            }`}
            title={isDrawerOpen ? "Ascunde panoul lateral" : "Deschide panoul lateral"}
          >
            {isDrawerOpen ? <PanelRightClose size={13} /> : <PanelRightOpen size={13} />}
            <span className="hidden sm:inline tabular-nums">
              {activeLens === "opportunity"
                ? `Zone (${zoneSupplyDemand.length})`
                : `Panou (${visibleMatches.length})`}
            </span>
          </button>
        </div>

        {/* Floating On-Map Hover/Focus Micro-Preview Card (Bottom-Left above Scale) */}
        {activeLens === "matches" && previewPropertyGroup && (
          <div className="absolute bottom-14 left-3 z-[410] hidden sm:block">
            <MolMatchingRadarHoverCard
              group={previewPropertyGroup}
              routeStopIndex={routePropertyIds.indexOf(previewPropertyGroup.property.id)}
              onToggleRoute={handleToggleRouteProperty}
              onOpenInspector={handleSelectProperty}
              onDismiss={() => setPreviewPropertyId(null)}
            />
          </div>
        )}

        {/* Floating Bottom-Center Live "Deal-Stretcher" Radar Bar */}
        {activeLens === "matches" && (
          <div
            className={`absolute bottom-2.5 left-3 z-[405] flex justify-center pointer-events-none transition-all ${
              isDrawerOpen ? "right-3 lg:right-[372px]" : "right-3"
            }`}
          >
            <MolMatchingRadarStretcher
              zoneStretchMeters={zoneStretchMeters}
              budgetStretchPercent={budgetStretchPercent}
              unlockedCount={unlockedNearMisses.length}
              totalCandidateNearMisses={nearMisses.length}
              onChangeZoneStretch={setZoneStretchMeters}
              onChangeBudgetStretch={setBudgetStretchPercent}
              onReset={() => {
                setZoneStretchMeters(0);
                setBudgetStretchPercent(0);
              }}
            />
          </div>
        )}

        {/* Collapsible Floating Right Inspector Drawer */}
        {isDrawerOpen && (
          <div className="absolute top-12 lg:top-2.5 right-2.5 bottom-14 lg:bottom-2.5 w-[calc(100%-20px)] sm:w-[350px] z-[420]">
            <MolMatchingRadarPanel
              visibleMatches={visibleMatches}
              allCereri={allCereri}
              selectedPropertyGroup={selectedPropertyGroup}
              selectedNearMiss={selectedNearMiss}
              selectedOpportunityZone={selectedOpportunityZone}
              opportunityZones={zoneSupplyDemand}
              activeLens={activeLens}
              hoveredPropertyId={hoveredPropertyId}
              routePropertyIds={routePropertyIds}
              routeLegs={routeLegs}
              routeTotalMeters={routeTotalMeters}
              updatingMatchKey={updatingMatchKey}
              onClearSelection={handleClearSelection}
              onSelectProperty={handleSelectProperty}
              onSelectOpportunityZone={handleSelectOpportunityZone}
              onHoverProperty={setHoveredPropertyId}
              onToggleRouteProperty={handleToggleRouteProperty}
              onClearRoute={() => setRoutePropertyIds([])}
              onChangeStatus={onChangeStatus}
              onInspectEvaluation={onInspectEvaluation}
              onOpenRecord={onOpenRecord}
              onCloseDrawer={() => setIsDrawerOpen(false)}
            />
          </div>
        )}
      </div>
    );
  }
);

OrgMatchingRadarMap.displayName = "OrgMatchingRadarMap";
