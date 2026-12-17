import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type * as LeafletNS from "leaflet";
import {
  Crosshair,
  Layers,
  Loader2,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  Satellite,
} from "lucide-react";
import {
  buildExactPropertyAddressQuery,
  DEFAULT_ROMANIA_CENTER,
  haversineDistanceMeters,
  resolveCerereMapPosition,
  resolvePropertyMapPosition,
  type GeoPoint,
  type ResolvedPropertyMapPosition,
} from "../../../core/matching/cfg_matching-geo";
import { formatMatchingScorePercent } from "../../../core/matching/cfg_matching-score-colors";
import { resolveMatchingGroupCode } from "../../../core/matching/svc_matching-extractor";
import type {
  MatchingNearMissItem,
  MatchingScope,
  MatchingWorkflowStatus,
  MatchingWorkspaceCerereSummary,
  MatchingWorkspaceMatchItem,
  MatchingZoneOpportunityItem,
} from "../../../core/matching/typ_matching";
import { formatCardPriceWithEuro } from "../../../utils/leadPresentationUtils";
import { geocodeOsmAddress } from "../../../utils/osmMapsClient";
import {
  MolMatchingMapCerereCard,
  MolMatchingMapPropertyCard,
} from "../../molecules/matching/mol_matching-map-cards";
import { buildMatchingTeardropPinElement } from "../../molecules/matching/mol_matching-radar-pin-builders";

export interface OrgMatchingRadarMapProps {
  scope?: MatchingScope;
  visibleMatches: MatchingWorkspaceMatchItem[];
  nearMisses?: MatchingNearMissItem[];
  allCereri?: MatchingWorkspaceCerereSummary[];
  zoneSupplyDemand?: MatchingZoneOpportunityItem[];
  selectedCerereSummary?: MatchingWorkspaceCerereSummary | null;
  updatingMatchKey?: string | null;
  onChangeStatus?: (
    match: MatchingWorkspaceMatchItem,
    nextStatus: MatchingWorkflowStatus
  ) => void;
  onInspectEvaluation: (match: MatchingWorkspaceMatchItem) => void;
  onOpenRecord?: (recordId: string) => void;
  onOpenCerereDetails?: (cerereId: string) => void;
}

type MapBaseLayerMode = "clean" | "street" | "satellite";

interface MappedCererePin {
  cerereId: string;
  matchingCode: string;
  cerere: MatchingWorkspaceCerereSummary;
  matches: MatchingWorkspaceMatchItem[];
  bestScore: number | null;
  position: { lat: number; lng: number; zoneLabel: string };
}

interface MappedPropertyPin {
  match: MatchingWorkspaceMatchItem;
  position: ResolvedPropertyMapPosition;
  score: number | null;
}

// In-memory forward-geocode cache for exact street+number properties without saved GPS coordinates
const matchingGeocodedAddressCache = new Map<string, GeoPoint | null>();

function compareMatchesByScoreDesc(
  a: MatchingWorkspaceMatchItem,
  b: MatchingWorkspaceMatchItem
): number {
  const scoreA = a.evaluation.overallScore ?? -1;
  const scoreB = b.evaluation.overallScore ?? -1;
  if (scoreB !== scoreA) return scoreB - scoreA;
  if (b.evaluation.totalMatchedAttributes !== a.evaluation.totalMatchedAttributes) {
    return b.evaluation.totalMatchedAttributes - a.evaluation.totalMatchedAttributes;
  }
  return (a.property.code || a.propertyId).localeCompare(b.property.code || b.propertyId);
}

/**
 * Clean pins-only Leaflet Map View for Matching (Închirieri & Vânzări).
 * - Displays only Cerere pins initially, each colored by the best match score band from its current matches.
 * - Clicking a Cerere pin opens the compact Cerere card in the bottom-left corner and reveals the pins
 *   of all properties matched with that Cerere (colored by each property's match % band; "?" for zone-estimated).
 * - Clicking a matched Property pin opens a compact Property card in the bottom-right corner.
 */
export const OrgMatchingRadarMap: React.FC<OrgMatchingRadarMapProps> = React.memo(
  ({
    scope = "rent",
    visibleMatches,
    onInspectEvaluation,
    onOpenRecord,
    onOpenCerereDetails,
  }) => {
    const mapContainerRef = useRef<HTMLDivElement | null>(null);
    const mapInstanceRef = useRef<LeafletNS.Map | null>(null);
    const leafletRef = useRef<typeof LeafletNS | null>(null);
    const cleanLayerRef = useRef<LeafletNS.TileLayer | null>(null);
    const streetLayerRef = useRef<LeafletNS.TileLayer | null>(null);
    const satelliteLayerRef = useRef<LeafletNS.TileLayer | null>(null);
    const satelliteLabelsLayerRef = useRef<LeafletNS.TileLayer | null>(null);
    const pinsLayerRef = useRef<LeafletNS.LayerGroup | null>(null);

    const [mapReady, setMapReady] = useState(false);
    const [baseLayer, setBaseLayer] = useState<MapBaseLayerMode>("clean");
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [selectedCerereId, setSelectedCerereId] = useState<string | null>(null);
    const [hoveredCerereId, setHoveredCerereId] = useState<string | null>(null);
    const [selectedMatchKey, setSelectedMatchKey] = useState<string | null>(null);
    const [hoveredMatchKey, setHoveredMatchKey] = useState<string | null>(null);
    const [mapZoom, setMapZoom] = useState<number>(12);
    const [geocodeTick, setGeocodeTick] = useState(0);

    // Forward-geocode properties that have exact street+number in Details > Location without saved GPS coords
    useEffect(() => {
      let cancelled = false;
      const controller = new AbortController();
      const queries: string[] = [];
      const seen = new Set<string>();

      for (const m of visibleMatches) {
        const p = m.property;
        const hasCoords =
          typeof p.latitude === "number" &&
          typeof p.longitude === "number" &&
          Number.isFinite(p.latitude) &&
          Number.isFinite(p.longitude) &&
          p.latitude !== 0 &&
          p.longitude !== 0;
        if (hasCoords) continue;
        const q = buildExactPropertyAddressQuery(p);
        if (!q || seen.has(q) || matchingGeocodedAddressCache.has(q)) continue;
        seen.add(q);
        queries.push(q);
      }

      if (queries.length === 0) return;

      const run = async () => {
        for (const q of queries.slice(0, 15)) {
          if (cancelled) return;
          try {
            const found = await geocodeOsmAddress(q, controller.signal);
            matchingGeocodedAddressCache.set(q, found ? { lat: found.lat, lng: found.lng } : null);
            if (!cancelled && found) setGeocodeTick((t) => t + 1);
          } catch {
            if (cancelled) return;
            matchingGeocodedAddressCache.set(q, null);
          }
        }
      };

      void run();
      return () => {
        cancelled = true;
        controller.abort();
      };
    }, [visibleMatches]);

    // Consolidate visible matches into one pin per Cerere colored by its highest match score
    const cererePins = useMemo<MappedCererePin[]>(() => {
      const byCerere = new Map<
        string,
        {
          cerere: MatchingWorkspaceCerereSummary;
          matches: MatchingWorkspaceMatchItem[];
          fallbackPropPoints: GeoPoint[];
        }
      >();

      for (const match of visibleMatches) {
        const addrQuery = buildExactPropertyAddressQuery(match.property);
        const geocoded = addrQuery ? matchingGeocodedAddressCache.get(addrQuery) ?? null : null;
        const propPos = resolvePropertyMapPosition(match.property, geocoded);

        const existing = byCerere.get(match.cerereId);
        if (existing) {
          existing.matches.push(match);
          if (propPos) existing.fallbackPropPoints.push({ lat: propPos.lat, lng: propPos.lng });
        } else {
          byCerere.set(match.cerereId, {
            cerere: match.cerere,
            matches: [match],
            fallbackPropPoints: propPos ? [{ lat: propPos.lat, lng: propPos.lng }] : [],
          });
        }
      }

      const result: MappedCererePin[] = [];
      let seq = 1;
      for (const [cerereId, entry] of byCerere.entries()) {
        const sortedMatches = entry.matches.slice().sort(compareMatchesByScoreDesc);
        const bestScore = sortedMatches[0]?.evaluation.overallScore ?? null;
        const matchingCode =
          entry.cerere.matchingCode || resolveMatchingGroupCode(scope, entry.cerere.code, seq);
        const position = resolveCerereMapPosition(entry.cerere, entry.fallbackPropPoints);
        result.push({
          cerereId,
          matchingCode,
          cerere: entry.cerere,
          matches: sortedMatches,
          bestScore,
          position,
        });
        seq += 1;
      }

      return result.sort((a, b) => (b.bestScore ?? -1) - (a.bestScore ?? -1));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visibleMatches, scope, geocodeTick]);

    const cererePinById = useMemo(() => {
      const map = new Map<string, MappedCererePin>();
      for (const pin of cererePins) map.set(pin.cerereId, pin);
      return map;
    }, [cererePins]);

    const selectedCererePin = selectedCerereId ? cererePinById.get(selectedCerereId) || null : null;

    // Matched property pins revealed ONLY for the currently clicked Cerere pin
    const activePropertyPins = useMemo<MappedPropertyPin[]>(() => {
      if (!selectedCererePin) return [];
      const pins: MappedPropertyPin[] = [];
      for (const match of selectedCererePin.matches) {
        const addrQuery = buildExactPropertyAddressQuery(match.property);
        const geocoded = addrQuery ? matchingGeocodedAddressCache.get(addrQuery) ?? null : null;
        const position = resolvePropertyMapPosition(match.property, geocoded);
        if (!position) continue;
        pins.push({
          match,
          position,
          score: match.evaluation.overallScore,
        });
      }
      return pins;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedCererePin, geocodeTick]);

    const selectedPropertyPin = useMemo(() => {
      if (!selectedMatchKey) return null;
      return activePropertyPins.find((p) => p.match.matchKey === selectedMatchKey) || null;
    }, [activePropertyPins, selectedMatchKey]);

    // Clear stale selections if filters/tabs change
    useEffect(() => {
      if (selectedCerereId && !cererePinById.has(selectedCerereId)) {
        setSelectedCerereId(null);
        setSelectedMatchKey(null);
      }
    }, [cererePinById, selectedCerereId]);

    useEffect(() => {
      if (
        selectedMatchKey &&
        !activePropertyPins.some((p) => p.match.matchKey === selectedMatchKey)
      ) {
        setSelectedMatchKey(null);
      }
    }, [activePropertyPins, selectedMatchKey]);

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

        map.on("click", () => {
          setSelectedMatchKey(null);
          setSelectedCerereId(null);
        });

        setMapZoom(map.getZoom());
        map.on("zoomend", () => {
          setMapZoom(map.getZoom());
        });

        const pinsLayer = L.layerGroup().addTo(map);
        pinsLayerRef.current = pinsLayer;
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
        pinsLayerRef.current = null;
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

    const fitAllVisiblePins = useCallback(() => {
      const map = mapInstanceRef.current;
      const L = leafletRef.current;
      if (!map || !L) return;

      const coords: Array<[number, number]> = [];
      if (selectedCererePin) {
        coords.push([selectedCererePin.position.lat, selectedCererePin.position.lng]);
        for (const p of activePropertyPins) {
          coords.push([p.position.lat, p.position.lng]);
        }
      } else {
        for (const c of cererePins) {
          coords.push([c.position.lat, c.position.lng]);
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
        paddingTopLeft: [56, 60],
        paddingBottomRight: [56, selectedCererePin ? 160 : 60],
        maxZoom: 15,
        animate: true,
      });
    }, [cererePins, selectedCererePin, activePropertyPins]);

    const cererePinsSignature = useMemo(
      () =>
        cererePins
          .map((c) => `${c.cerereId}:${c.position.lat.toFixed(4)},${c.position.lng.toFixed(4)}`)
          .join("|"),
      [cererePins]
    );

    // Auto-fit when the set of Cerere pins changes
    useEffect(() => {
      if (!mapReady || selectedCerereId) return;
      fitAllVisiblePins();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapReady, cererePinsSignature]);

    // When a Cerere pin is clicked, smoothly frame the Cerere pin + its matched Property pins
    useEffect(() => {
      if (!mapReady || !selectedCererePin) return;
      fitAllVisiblePins();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapReady, selectedCerereId]);

    // Render pins + dotted black (25% opacity) connectors & anti-overlap push-out for matched properties
    useEffect(() => {
      const map = mapInstanceRef.current;
      const L = leafletRef.current;
      const layerGroup = pinsLayerRef.current;
      if (!mapReady || !map || !L || !layerGroup) return;

      layerGroup.clearLayers();

      // Compute zoom-aware display positions for matched properties so none sit hidden under the Cerere pin
      const positionedPropertyPins: Array<{
        propPin: MappedPropertyPin;
        displayLat: number;
        displayLng: number;
      }> = [];

      if (selectedCererePin && activePropertyPins.length > 0) {
        const cerereLat = selectedCererePin.position.lat;
        const cerereLng = selectedCererePin.position.lng;
        const cosLat = Math.max(0.2, Math.cos((cerereLat * Math.PI) / 180));
        const metersPerPixel = (156543.03392 * cosLat) / Math.pow(2, mapZoom);
        const minSeparationMeters = Math.max(40, 42 * metersPerPixel);
        const pushRadiusMeters = Math.max(58, 50 * metersPerPixel);

        const overlappingIndices: number[] = [];
        for (let i = 0; i < activePropertyPins.length; i += 1) {
          const propPos = activePropertyPins[i].position;
          const distMeters = haversineDistanceMeters(
            { lat: cerereLat, lng: cerereLng },
            { lat: propPos.lat, lng: propPos.lng }
          );
          if (distMeters < minSeparationMeters) {
            overlappingIndices.push(i);
          }
        }

        const overlapRankByIdx = new Map<number, number>();
        overlappingIndices.forEach((idx, rank) => overlapRankByIdx.set(idx, rank));
        const overlapCount = overlappingIndices.length;

        for (let i = 0; i < activePropertyPins.length; i += 1) {
          const propPin = activePropertyPins[i];
          const overlapRank = overlapRankByIdx.get(i);
          if (overlapRank !== undefined) {
            const angle =
              overlapCount === 1
                ? -Math.PI / 4
                : -Math.PI / 4 + (overlapRank * 2 * Math.PI) / overlapCount;
            const dLat = (pushRadiusMeters * Math.sin(angle)) / 111320;
            const dLng = (pushRadiusMeters * Math.cos(angle)) / (111320 * cosLat);
            positionedPropertyPins.push({
              propPin,
              displayLat: cerereLat + dLat,
              displayLng: cerereLng + dLng,
            });
          } else {
            positionedPropertyPins.push({
              propPin,
              displayLat: propPin.position.lat,
              displayLng: propPin.position.lng,
            });
          }
        }

        // Draw dotted black (25% opacity) connector lines from selected Cerere pin to each matched Property pin
        for (const item of positionedPropertyPins) {
          L.polyline(
            [
              [cerereLat, cerereLng],
              [item.displayLat, item.displayLng],
            ],
            {
              color: "#000000",
              weight: 2,
              opacity: 0.25,
              dashArray: "2 6",
              lineCap: "round",
              interactive: false,
            }
          ).addTo(layerGroup);
        }
      }

      // 1. Cerere pins (colored by best match score; primary dark blue when selected)
      for (const pin of cererePins) {
        const isSelected = selectedCerereId === pin.cerereId;
        const isHovered = hoveredCerereId === pin.cerereId;
        const isDimmed = Boolean(selectedCerereId && !isSelected);
        const titleParts = [
          pin.matchingCode,
          pin.cerere.code,
          formatMatchingScorePercent(pin.bestScore),
          `${pin.matches.length} ${pin.matches.length === 1 ? "proprietate" : "proprietăți"}`,
          pin.position.zoneLabel,
        ].filter(Boolean);

        const pinEl = buildMatchingTeardropPinElement({
          score: pin.bestScore,
          titleText: titleParts.join(" · "),
          isSelected,
          isHovered,
          isDimmed,
          kind: "cerere",
        });

        const marker = L.marker([pin.position.lat, pin.position.lng], {
          icon: L.divIcon({
            className: "brokr-matching-cerere-pin",
            html: pinEl,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
          zIndexOffset: isSelected ? 700 : isHovered ? 500 : isDimmed ? 50 : 200,
        });

        marker.on("click", (e) => {
          L.DomEvent.stopPropagation(e);
          setSelectedCerereId(pin.cerereId);
          setSelectedMatchKey(null);
        });
        marker.on("mouseover", () => setHoveredCerereId(pin.cerereId));
        marker.on("mouseout", () =>
          setHoveredCerereId((prev) => (prev === pin.cerereId ? null : prev))
        );

        marker.addTo(layerGroup);
      }

      // 2. Matched Property pins for the clicked Cerere (colored by exact match %; primary dark blue when selected)
      for (const item of positionedPropertyPins) {
        const { match, position, score } = item.propPin;
        const isSelected = selectedMatchKey === match.matchKey;
        const isHovered = hoveredMatchKey === match.matchKey;
        const isZoneEstimated = position.precision !== "exact";
        const priceLabel = formatCardPriceWithEuro(match.property.price, "");
        const streetLabel = [match.property.strada, match.property.numar]
          .filter(Boolean)
          .join(" ");
        const locationHint = isZoneEstimated
          ? `${match.property.zone || match.property.city} (zonă estimată)`
          : streetLabel || match.property.zone || match.property.city;
        const titleParts = [
          match.property.code,
          formatMatchingScorePercent(score),
          priceLabel,
          locationHint,
        ].filter(Boolean);

        const pinEl = buildMatchingTeardropPinElement({
          score,
          titleText: titleParts.join(" · "),
          isSelected,
          isHovered,
          isZoneEstimated,
          kind: "property",
        });

        const marker = L.marker([item.displayLat, item.displayLng], {
          icon: L.divIcon({
            className: "brokr-matching-property-pin",
            html: pinEl,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
          zIndexOffset: isSelected ? 800 : isHovered ? 620 : 420,
        });

        marker.on("click", (e) => {
          L.DomEvent.stopPropagation(e);
          setSelectedMatchKey(match.matchKey);
        });
        marker.on("mouseover", () => setHoveredMatchKey(match.matchKey));
        marker.on("mouseout", () =>
          setHoveredMatchKey((prev) => (prev === match.matchKey ? null : prev))
        );

        marker.addTo(layerGroup);
      }
    }, [
      mapReady,
      mapZoom,
      cererePins,
      selectedCererePin,
      activePropertyPins,
      selectedCerereId,
      hoveredCerereId,
      selectedMatchKey,
      hoveredMatchKey,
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
        {/* Full-Bleed Map Canvas */}
        <div ref={mapContainerRef} className="w-full h-full z-0" />

        {!mapReady && (
          <div className="absolute inset-0 z-10 bg-gray-50/90 flex items-center justify-center gap-2 text-[12px] text-gray-500">
            <Loader2 size={15} className="animate-spin text-[#BE9662]" />
            <span>Se încarcă harta de matching...</span>
          </div>
        )}

        {/* Top-Left Subtle Counter (mirrors Properties Map View) */}
        <div className="absolute top-2.5 left-12 z-[400] pointer-events-none">
          <div className="h-7 px-2.5 rounded-lg bg-white/95 backdrop-blur-sm border border-gray-200 shadow-sm inline-flex items-center gap-1.5 text-[11px] font-medium text-[#051D35] tabular-nums">
            <MapPin size={12} className="text-[#BE9662]" />
            <span>
              {cererePins.length} {cererePins.length === 1 ? "cerere" : "cereri"}
            </span>
            {selectedCererePin && (
              <span className="text-[10.5px] text-gray-500">
                · {activePropertyPins.length}{" "}
                {activePropertyPins.length === 1 ? "proprietate" : "proprietăți"}
              </span>
            )}
          </div>
        </div>

        {/* Top-Right Controls: Curat / Stradal / Satelit, Fit Bounds, Fullscreen */}
        <div className="absolute top-2.5 right-2.5 z-[400] flex items-center gap-1.5 pointer-events-auto">
          <div className="inline-flex rounded-lg bg-white/95 backdrop-blur-sm border border-gray-200 shadow-sm p-0.5">
            <button
              type="button"
              onClick={() => setBaseLayer("clean")}
              className={`h-6 px-2 rounded-md text-[10.5px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                baseLayer === "clean"
                  ? "bg-[#051D35] text-white"
                  : "text-gray-600 hover:text-[#051D35]"
              }`}
              title="Hartă curată"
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
              title="Hartă stradală"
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
            onClick={fitAllVisiblePins}
            className="h-7 w-7 rounded-lg bg-white/95 border border-gray-200 shadow-sm flex items-center justify-center text-[#051D35] hover:bg-white transition-colors cursor-pointer"
            title="Încadrează pinii pe hartă"
            aria-label="Încadrează pinii"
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
        </div>

        {/* Bottom-Left Corner: Clicked Cerere Card */}
        {selectedCererePin && (
          <div
            className={`absolute bottom-11 left-3 z-[410] ${
              selectedPropertyPin ? "hidden sm:block" : "block"
            }`}
          >
            <MolMatchingMapCerereCard
              matchingCode={selectedCererePin.matchingCode}
              cerere={selectedCererePin.cerere}
              bestScore={selectedCererePin.bestScore}
              matchedPropertiesCount={activePropertyPins.length}
              onDismiss={() => {
                setSelectedCerereId(null);
                setSelectedMatchKey(null);
              }}
              onOpenRecord={onOpenRecord}
              onOpenDetails={onOpenCerereDetails}
            />
          </div>
        )}

        {/* Bottom-Right Corner: Clicked Matched Property Card */}
        {selectedPropertyPin && (
          <div className="absolute bottom-11 right-3 z-[415]">
            <MolMatchingMapPropertyCard
              match={selectedPropertyPin.match}
              position={selectedPropertyPin.position}
              onDismiss={() => setSelectedMatchKey(null)}
              onInspectEvaluation={onInspectEvaluation}
              onOpenRecord={onOpenRecord}
            />
          </div>
        )}
      </div>
    );
  }
);

OrgMatchingRadarMap.displayName = "OrgMatchingRadarMap";
