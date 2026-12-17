import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type * as LeafletNS from "leaflet";
import {
  Building2,
  Crosshair,
  ExternalLink,
  Eye,
  Layers,
  Loader2,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  Satellite,
  X,
} from "lucide-react";
import { leadsService, type Lead } from "../../../services/leadsService";
import {
  buildExactPropertyAddressQuery,
  DEFAULT_ROMANIA_CENTER,
  resolvePropertyMapPosition,
  type GeoPoint,
  type ResolvedPropertyMapPosition,
} from "../../../core/matching/cfg_matching-geo";
import {
  buildPropertySummary,
  sanitizeSafeMatchingMediaUrl,
} from "../../../core/matching/svc_matching-extractor";
import type { MatchingWorkspacePropertySummary } from "../../../core/matching/typ_matching";
import { formatCardPriceWithEuro } from "../../../utils/leadPresentationUtils";
import { geocodeOsmAddress } from "../../../utils/osmMapsClient";
import { AtmLoadMoreButton } from "../../atoms/common/atm_load-more-button";

export interface OrgPropertiesMapViewProps {
  properties: Lead[];
  onLeadClick: (lead: Lead) => void;
  onQuickViewClick?: (lead: Lead) => void;
  hasMoreLeads?: boolean;
  isLoadingMoreLeads?: boolean;
  canLoadMore?: boolean;
  onLoadMore?: () => void;
}

type MapBaseLayerMode = "clean" | "street" | "satellite";

interface MappedPropertyItem {
  lead: Lead;
  summary: MatchingWorkspacePropertySummary;
  position: ResolvedPropertyMapPosition;
}

// Module-level session caches (in-memory only, zero browser storage)
const hydratedLeadCache = new Map<string, Lead>();
const geocodedAddressCache = new Map<string, GeoPoint | null>();

function hasDirectLocationData(lead: Lead): boolean {
  const anyLead = lead as Record<string, any>;
  const cf = anyLead.criteriiFormular;
  const crmLoc = anyLead.extractedData?.crmData?.detaliiGenerale?.localizare;
  const hasCoord = (v: unknown) => {
    if (v === null || v === undefined || v === "") return false;
    const n = Number(v);
    return Number.isFinite(n) && n !== 0;
  };
  if (
    hasCoord(cf?.latitude) ||
    hasCoord(anyLead.latitude) ||
    hasCoord(anyLead.lat) ||
    hasCoord(crmLoc?.lat) ||
    hasCoord(crmLoc?.latitude)
  ) {
    return true;
  }
  if (
    hasCoord(cf?.approxLatitude) ||
    hasCoord(anyLead.approxLatitude) ||
    hasCoord(anyLead.approxLat) ||
    hasCoord(crmLoc?.approxLat)
  ) {
    return true;
  }
  if (
    String(cf?.strada || anyLead.strada || crmLoc?.strada || "").trim() !== ""
  ) {
    return true;
  }
  return false;
}

/**
 * Builds an XSS-safe classic map pin (strictly document.createElement / textContent):
 * - Exact location (`isZoneEstimated === false`): primary teardrop with white dot in center.
 * - Zone-only / no exact street & number (`isZoneEstimated === true`): primary teardrop with
 *   upright white "?" in the middle (dot removed).
 * - Selected state uses the primary color (default dark blue #051D35) with crisp halo ring.
 */
function buildPropertyPinMarkerElement(params: {
  titleText: string;
  isSelected: boolean;
  isHovered: boolean;
  isZoneEstimated: boolean;
}): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.title = params.titleText;
  wrapper.style.position = "relative";
  wrapper.style.width = "26px";
  wrapper.style.height = "34px";
  wrapper.style.display = "flex";
  wrapper.style.alignItems = "flex-start";
  wrapper.style.justifyContent = "center";
  wrapper.style.transform = params.isSelected
    ? "translate(-50%, -100%) scale(1.22)"
    : params.isHovered
      ? "translate(-50%, -100%) scale(1.14)"
      : "translate(-50%, -100%)";
  wrapper.style.transition = "transform 140ms cubic-bezier(0.16, 1, 0.3, 1)";
  wrapper.style.cursor = "pointer";
  wrapper.style.userSelect = "none";

  // Teardrop head (rotated -45deg)
  const head = document.createElement("div");
  head.style.width = "24px";
  head.style.height = "24px";
  head.style.borderRadius = "50% 50% 50% 0";
  head.style.transform = "rotate(-45deg)";
  head.style.backgroundColor = "var(--color-primary, #051D35)";
  head.style.border = "2px solid #FFFFFF";
  head.style.boxShadow = params.isSelected
    ? "0 0 0 3px rgba(5,29,53,0.28), 0 6px 14px rgba(5,29,53,0.42)"
    : params.isHovered
      ? "0 6px 14px rgba(5,29,53,0.42)"
      : "0 2px 7px rgba(5,29,53,0.32)";
  head.style.display = "flex";
  head.style.alignItems = "center";
  head.style.justifyContent = "center";

  if (params.isZoneEstimated) {
    // Question mark right in the middle of the pin (dot removed), counter-rotated upright
    const questionEl = document.createElement("span");
    questionEl.textContent = "?";
    questionEl.style.transform = "rotate(45deg)";
    questionEl.style.color = "#FFFFFF";
    questionEl.style.fontSize = "12px";
    questionEl.style.fontWeight = "800";
    questionEl.style.lineHeight = "1";
    questionEl.style.display = "block";
    head.appendChild(questionEl);
  } else {
    // Exact location dot (always white)
    const innerDot = document.createElement("div");
    innerDot.style.width = "8px";
    innerDot.style.height = "8px";
    innerDot.style.borderRadius = "9999px";
    innerDot.style.backgroundColor = "#FFFFFF";
    head.appendChild(innerDot);
  }

  wrapper.appendChild(head);
  return wrapper;
}

/**
 * Clean pins-only Leaflet Map View for Închirieri > Proprietăți and Vânzări > Proprietăți.
 * - Always reflects the exact location configured in Details > Location (hydrating legacy
 *   summaries and geocoding exact street+number entries automatically).
 * - Displays a "?" inside the pin (without dot) for properties using zone-only fallback.
 * - Live CRM filtering (stage tabs, search, OLX filter drawer, agents) updates pins automatically.
 */
export const OrgPropertiesMapView: React.FC<OrgPropertiesMapViewProps> = React.memo(
  ({
    properties,
    onLeadClick,
    onQuickViewClick,
    hasMoreLeads = false,
    isLoadingMoreLeads = false,
    canLoadMore = false,
    onLoadMore,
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
    const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
    const [hoveredPropertyId, setHoveredPropertyId] = useState<string | null>(null);
    const [thumbFailed, setThumbFailed] = useState(false);
    const [hydrationTick, setHydrationTick] = useState(0);
    const [geocodeTick, setGeocodeTick] = useState(0);

    // 1. Lazily hydrate legacy slim `leads_summary` docs that predate location projection
    useEffect(() => {
      let cancelled = false;
      const toHydrate = properties.filter((lead) => {
        if (!lead.id) return false;
        const isSummary = Boolean((lead as any).isSummary);
        if (!isSummary || hasDirectLocationData(lead)) return false;
        const cacheKey = `${lead.id}:${lead.updatedAt || ""}`;
        return !hydratedLeadCache.has(cacheKey);
      });

      if (toHydrate.length === 0) return;

      const run = async () => {
        const CONCURRENCY = 4;
        let updatedAny = false;
        for (let i = 0; i < toHydrate.length; i += CONCURRENCY) {
          if (cancelled) return;
          const chunk = toHydrate.slice(i, i + CONCURRENCY);
          await Promise.all(
            chunk.map(async (lead) => {
              const cacheKey = `${lead.id}:${lead.updatedAt || ""}`;
              try {
                const full = await leadsService.getLead(lead.id!);
                if (full) {
                  hydratedLeadCache.set(cacheKey, full);
                  updatedAny = true;
                } else {
                  hydratedLeadCache.set(cacheKey, lead);
                }
              } catch {
                hydratedLeadCache.set(cacheKey, lead);
              }
            })
          );
          if (!cancelled && updatedAny) {
            setHydrationTick((t) => t + 1);
            updatedAny = false;
          }
        }
      };

      void run();
      return () => {
        cancelled = true;
      };
    }, [properties]);

    // Merge canonical hydrated leads with incoming live filtered properties
    const resolvedSummaries = useMemo(() => {
      return properties.map((lead) => {
        const cacheKey = lead.id ? `${lead.id}:${lead.updatedAt || ""}` : "";
        const effectiveLead =
          cacheKey && !hasDirectLocationData(lead) && hydratedLeadCache.has(cacheKey)
            ? hydratedLeadCache.get(cacheKey)!
            : lead;
        const summary = buildPropertySummary(effectiveLead);
        return { lead: effectiveLead, originalLead: lead, summary };
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [properties, hydrationTick]);

    // 2. Forward-geocode properties that have exact street + number/bloc in Details > Location without saved GPS coords
    useEffect(() => {
      let cancelled = false;
      const controller = new AbortController();
      const queriesToFetch: string[] = [];
      const seen = new Set<string>();

      for (const item of resolvedSummaries) {
        const hasSavedCoords =
          typeof item.summary.latitude === "number" &&
          typeof item.summary.longitude === "number" &&
          Number.isFinite(item.summary.latitude) &&
          Number.isFinite(item.summary.longitude) &&
          item.summary.latitude !== 0 &&
          item.summary.longitude !== 0;
        if (hasSavedCoords) continue;

        const q = buildExactPropertyAddressQuery(item.summary);
        if (!q || seen.has(q) || geocodedAddressCache.has(q)) continue;
        seen.add(q);
        queriesToFetch.push(q);
      }

      if (queriesToFetch.length === 0) return;

      const run = async () => {
        for (const q of queriesToFetch.slice(0, 15)) {
          if (cancelled) return;
          try {
            const found = await geocodeOsmAddress(q, controller.signal);
            geocodedAddressCache.set(
              q,
              found ? { lat: found.lat, lng: found.lng } : null
            );
            if (!cancelled && found) {
              setGeocodeTick((t) => t + 1);
            }
          } catch {
            if (cancelled) return;
            geocodedAddressCache.set(q, null);
          }
        }
      };

      void run();
      return () => {
        cancelled = true;
        controller.abort();
      };
    }, [resolvedSummaries]);

    const mappedProperties = useMemo<MappedPropertyItem[]>(() => {
      const items: MappedPropertyItem[] = [];
      for (const { lead, summary } of resolvedSummaries) {
        const addrQuery = buildExactPropertyAddressQuery(summary);
        const geocoded = addrQuery ? geocodedAddressCache.get(addrQuery) ?? null : null;
        const position = resolvePropertyMapPosition(summary, geocoded);
        if (!position) continue;
        items.push({ lead, summary, position });
      }
      return items;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [resolvedSummaries, geocodeTick]);

    const mappedById = useMemo(() => {
      const map = new Map<string, MappedPropertyItem>();
      for (const item of mappedProperties) {
        map.set(item.summary.id, item);
      }
      return map;
    }, [mappedProperties]);

    useEffect(() => {
      if (selectedPropertyId && !mappedById.has(selectedPropertyId)) {
        setSelectedPropertyId(null);
      }
    }, [mappedById, selectedPropertyId]);

    useEffect(() => {
      setThumbFailed(false);
    }, [selectedPropertyId]);

    const selectedItem = selectedPropertyId ? mappedById.get(selectedPropertyId) || null : null;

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
          setSelectedPropertyId(null);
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

    // Switch basemap tiles (Curat / Stradal / Satelit)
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

    const fitAllPins = useCallback(() => {
      const map = mapInstanceRef.current;
      const L = leafletRef.current;
      if (!map || !L) return;

      if (mappedProperties.length === 0) {
        map.setView([DEFAULT_ROMANIA_CENTER.lat, DEFAULT_ROMANIA_CENTER.lng], 12);
        return;
      }
      if (mappedProperties.length === 1) {
        map.setView(
          [mappedProperties[0].position.lat, mappedProperties[0].position.lng],
          15,
          { animate: true }
        );
        return;
      }

      const bounds = L.latLngBounds(
        mappedProperties.map((item) => [item.position.lat, item.position.lng])
      );
      map.fitBounds(bounds, { padding: [52, 52], maxZoom: 15, animate: true });
    }, [mappedProperties]);

    // Auto-fit map whenever filtered properties or resolved coordinates change
    const pinsSignature = useMemo(
      () =>
        mappedProperties
          .map(
            (item) =>
              `${item.summary.id}:${item.position.lat.toFixed(4)},${item.position.lng.toFixed(4)}`
          )
          .join("|"),
      [mappedProperties]
    );

    useEffect(() => {
      if (!mapReady) return;
      fitAllPins();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapReady, pinsSignature]);

    // Render ONLY property pins (dot for exact location, "?" for zone-estimated fallback)
    useEffect(() => {
      const map = mapInstanceRef.current;
      const L = leafletRef.current;
      const layerGroup = pinsLayerRef.current;
      if (!mapReady || !map || !L || !layerGroup) return;

      layerGroup.clearLayers();

      for (const item of mappedProperties) {
        const isSelected = selectedPropertyId === item.summary.id;
        const isHovered = hoveredPropertyId === item.summary.id;
        const isZoneEstimated = item.position.precision !== "exact";
        const priceLabel = formatCardPriceWithEuro(item.summary.price, "");
        const streetLabel = [item.summary.strada, item.summary.numar].filter(Boolean).join(" ");
        const locationHint = isZoneEstimated
          ? `${item.summary.zone || item.summary.city} (zonă estimată)`
          : streetLabel || item.summary.zone || item.summary.city;
        const titleParts = [item.summary.code, priceLabel, locationHint].filter(Boolean);

        const pinEl = buildPropertyPinMarkerElement({
          titleText: titleParts.join(" · "),
          isSelected,
          isHovered,
          isZoneEstimated,
        });

        const marker = L.marker([item.position.lat, item.position.lng], {
          icon: L.divIcon({
            className: "brokr-properties-pin",
            html: pinEl,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
          zIndexOffset: isSelected ? 600 : isHovered ? 450 : 100,
        });

        marker.on("click", (e) => {
          L.DomEvent.stopPropagation(e);
          setSelectedPropertyId(item.summary.id);
        });
        marker.on("mouseover", () => setHoveredPropertyId(item.summary.id));
        marker.on("mouseout", () =>
          setHoveredPropertyId((prev) => (prev === item.summary.id ? null : prev))
        );

        marker.addTo(layerGroup);
      }
    }, [mapReady, mappedProperties, selectedPropertyId, hoveredPropertyId]);

    const toggleFullscreen = useCallback(() => {
      setIsFullscreen((prev) => !prev);
      setTimeout(() => {
        mapInstanceRef.current?.invalidateSize({ animate: false });
      }, 80);
    }, []);

    const safeSelectedThumb = selectedItem
      ? sanitizeSafeMatchingMediaUrl(selectedItem.summary.coverThumbUrl)
      : "";

    const selectedSpecs = selectedItem
      ? [
          selectedItem.summary.rooms,
          selectedItem.summary.usefulArea,
          selectedItem.summary.floor ? `Et. ${selectedItem.summary.floor}` : "",
        ].filter(Boolean)
      : [];

    const selectedStreetLine = selectedItem
      ? [
          selectedItem.summary.strada,
          selectedItem.summary.numar ? `nr. ${selectedItem.summary.numar}` : "",
          selectedItem.summary.bloc ? `bl. ${selectedItem.summary.bloc}` : "",
        ]
          .filter(Boolean)
          .join(" ")
      : "";

    const unmappedCount = properties.length - mappedProperties.length;

    return (
      <div className="h-full w-full px-4 sm:px-6 py-4 flex flex-col">
        <div
          className={
            isFullscreen
              ? "fixed inset-3 z-50 rounded-xl shadow-2xl border border-gray-200 bg-gray-100 overflow-hidden"
              : "relative flex-1 min-h-[520px] w-full rounded-xl border border-gray-200 bg-gray-100 overflow-hidden shadow-xs"
          }
        >
          <div ref={mapContainerRef} className="w-full h-full z-0" />

          {!mapReady && (
            <div className="absolute inset-0 z-10 bg-gray-50/90 flex items-center justify-center gap-2 text-[12px] text-gray-500">
              <Loader2 size={15} className="animate-spin text-[#BE9662]" />
              <span>Se încarcă harta proprietăților...</span>
            </div>
          )}

          {/* Top-Left Subtle Counter */}
          <div className="absolute top-2.5 left-12 z-[400] pointer-events-none">
            <div className="h-7 px-2.5 rounded-lg bg-white/95 backdrop-blur-sm border border-gray-200 shadow-sm inline-flex items-center gap-1.5 text-[11px] font-medium text-[#051D35] tabular-nums">
              <MapPin size={12} className="text-[#BE9662]" />
              <span>
                {mappedProperties.length}{" "}
                {mappedProperties.length === 1 ? "proprietate" : "proprietăți"}
              </span>
              {unmappedCount > 0 && (
                <span className="text-[10px] text-gray-400">
                  · {unmappedCount} fără zonă/coordonate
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
              onClick={fitAllPins}
              className="h-7 w-7 rounded-lg bg-white/95 border border-gray-200 shadow-sm flex items-center justify-center text-[#051D35] hover:bg-white transition-colors cursor-pointer"
              title="Încadrează toți pinii pe hartă"
              aria-label="Încadrează toți pinii"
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

          {/* Click-to-Inspect Compact Property Preview Card */}
          {selectedItem && (
            <div className="absolute bottom-11 left-3 z-[410] w-[calc(100%-24px)] sm:w-[320px] rounded-xl bg-white/97 backdrop-blur-sm border border-gray-200/90 shadow-lg overflow-hidden pointer-events-auto">
              <div className="flex gap-2.5 p-2.5">
                <div className="w-[72px] h-[72px] rounded-lg bg-[#051D35]/5 border border-gray-100 shrink-0 overflow-hidden flex items-center justify-center">
                  {safeSelectedThumb && !thumbFailed ? (
                    <img
                      src={safeSelectedThumb}
                      alt={selectedItem.summary.title}
                      referrerPolicy="no-referrer"
                      onError={() => setThumbFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Building2 size={20} className="text-[#BE9662]" />
                  )}
                </div>

                <div className="min-w-0 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10.5px] font-semibold text-gray-500 tabular-nums truncate">
                        {selectedItem.summary.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedPropertyId(null)}
                        className="w-5 h-5 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 inline-flex items-center justify-center cursor-pointer"
                        aria-label="Închide previzualizarea"
                      >
                        <X size={11} />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onLeadClick(selectedItem.lead)}
                      className="mt-0.5 block w-full text-left font-title text-[12px] font-semibold text-gray-900 hover:text-[#051D35] leading-snug line-clamp-2 cursor-pointer"
                    >
                      {selectedItem.summary.title}
                    </button>
                  </div>

                  <div className="mt-1 flex items-center gap-1.5 text-[11px] text-gray-600 truncate">
                    <span className="font-semibold text-[#051D35] tabular-nums shrink-0">
                      {formatCardPriceWithEuro(selectedItem.summary.price, "La cerere")}
                    </span>
                    {selectedSpecs.length > 0 && (
                      <>
                        <span className="text-gray-300">·</span>
                        <span className="truncate text-[10.5px] text-gray-500">
                          {selectedSpecs.join(" · ")}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {(selectedStreetLine || selectedItem.summary.zone || selectedItem.summary.city) && (
                <div className="px-2.5 pb-2 text-[10.5px] text-gray-500 flex items-center gap-1 truncate">
                  <MapPin size={10} className="text-[#BE9662] shrink-0" />
                  <span className="truncate">
                    {selectedStreetLine
                      ? `${selectedStreetLine}${selectedItem.summary.zone ? `, ${selectedItem.summary.zone}` : ""}`
                      : selectedItem.summary.zone || selectedItem.summary.city}
                  </span>
                  {selectedItem.position.precision !== "exact" && (
                    <span className="text-[10px] text-amber-700 shrink-0">· zonă estimată</span>
                  )}
                </div>
              )}

              <div className="px-2.5 py-1.5 bg-gray-50/90 border-t border-gray-100 flex items-center justify-end gap-1.5">
                {onQuickViewClick && (
                  <button
                    type="button"
                    onClick={() => onQuickViewClick(selectedItem.lead)}
                    className="h-6 px-2 rounded-md border border-gray-200 bg-white text-[#051D35] text-[10.5px] font-medium hover:bg-gray-100 transition-colors inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Eye size={10} />
                    <span>Detalii</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onLeadClick(selectedItem.lead)}
                  className="h-6 px-2.5 rounded-md bg-[#051D35] text-white text-[10.5px] font-medium hover:bg-[#0b2a4a] transition-colors inline-flex items-center gap-1 cursor-pointer"
                >
                  <ExternalLink size={10} />
                  <span>Deschide</span>
                </button>
              </div>
            </div>
          )}

          {/* Optional Load More Floating Action when paginated */}
          {hasMoreLeads && onLoadMore && (
            <div className="absolute bottom-2.5 right-2.5 z-[400] pointer-events-auto">
              <AtmLoadMoreButton
                hasMore={hasMoreLeads}
                isLoading={isLoadingMoreLeads}
                disabled={!canLoadMore}
                inline
                onLoadMore={onLoadMore}
              />
            </div>
          )}
        </div>
      </div>
    );
  }
);

OrgPropertiesMapView.displayName = "OrgPropertiesMapView";
