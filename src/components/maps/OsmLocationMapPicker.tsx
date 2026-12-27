import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Crosshair,
  EyeOff,
  Globe,
  Hexagon,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  Satellite,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type * as LeafletNS from "leaflet";
import { DEFAULT_MAP_CENTER } from "../../utils/propertyFormHelpers";
import { getActiveBrandColors } from "../../core/tenancy/svc_brand-theme";
import {
  enrichLocationWithH3,
  geocodeOsmAddress,
  normalizeOsmAddressToCrm,
  reverseGeocodeOsmCoords,
  searchOsmAddresses,
  type OsmGeocodeResult,
  type OsmResolvedLocation,
} from "../../utils/osmMapsClient";
import type { H3PinResolutionResult } from "../../core/geo/typ_h3-grid";
import {
  APPROXIMATE_LOCATION_RADIUS_METERS,
  clampApproximateRadius,
  computeApproximateCoordinates,
  normalizeLocationPublishMode,
  type LocationPublishMode,
} from "../../utils/locationPrivacyUtils";

type MapBaseLayerMode = "street" | "satellite";

export interface ApproxAreaValue {
  lat: number;
  lng: number;
  radiusMeters: number;
}

export interface OsmAddressContext {
  city?: string;
  sector?: string;
  strada?: string;
  numar?: string;
  bloc?: string;
  scara?: string;
  zona?: string;
}

export interface OsmLocationMapPickerProps {
  lat: number | null;
  lng: number | null;
  approxLat?: number | null;
  approxLng?: number | null;
  approxRadius?: number | null;
  addressContext?: OsmAddressContext;
  publishMode?: LocationPublishMode;
  propertySeed?: string;
  readOnly?: boolean;
  compact?: boolean;
  heightClassName?: string;
  onPinResolved?: (resolved: OsmResolvedLocation) => void;
  onApplyH3Data?: (h3: H3PinResolutionResult) => void | Promise<void>;
  onApproxAreaChange?: (area: ApproxAreaValue) => void;
  onClearPin?: () => void;
}

function getEastRimLatLng(cLat: number, cLng: number, radiusMeters: number): [number, number] {
  const metersPerDegLng = Math.max(10_000, 111_320 * Math.cos((cLat * Math.PI) / 180));
  return [cLat, cLng + radiusMeters / metersPerDegLng];
}

function getEdgeResizeCursor(dx: number, dy: number): string {
  const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 180;
  if (deg < 22.5 || deg >= 157.5) return "ew-resize";
  if (deg < 67.5) return "nwse-resize";
  if (deg < 112.5) return "ns-resize";
  return "nesw-resize";
}

function formatRadiusLabel(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}

const createApproxResizeHandleIcon = (L: typeof LeafletNS, radiusMeters: number) =>
  L.divIcon({
    className: "brokr-approx-resize-handle",
    html: `<div style="display:inline-flex;align-items:center;gap:3px;padding:2px 7px;border-radius:9999px;background:var(--color-brand-navy, #051D35);color:#FFFFFF;border:1.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(var(--brand-primary-rgb, 5, 29, 53), 0.35);font-size:10px;font-weight:600;white-space:nowrap;cursor:ew-resize;transform:translate(-50%,-50%);user-select:none;touch-action:none;">
      <span style="color:var(--color-brand-gold, #BE9662);font-size:11px;line-height:1;">↔</span>
      <span data-approx-radius-label="true">${formatRadiusLabel(radiusMeters)}</span>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });

const createCustomPinIcon = (L: typeof LeafletNS) =>
  L.divIcon({
    className: "brokr-osm-pin-wrapper",
    html: `<div style="position:relative;width:30px;height:38px;display:flex;align-items:center;justify-content:center;cursor:grab;">
      <svg width="30" height="38" viewBox="0 0 30 38" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 5px rgba(var(--brand-primary-rgb, 5, 29, 53), 0.35));">
        <path d="M15 1C7.268 1 1 7.268 1 15C1 24.5 15 37 15 37C15 37 29 24.5 29 15C29 7.268 22.732 1 15 1Z" fill="var(--color-primary, #051D35)" stroke="#FFFFFF" stroke-width="2"/>
        <circle cx="15" cy="14.5" r="5" fill="#FFFFFF"/>
      </svg>
    </div>`,
    iconSize: [30, 38],
    iconAnchor: [15, 37],
  });

function buildAddressQuery(ctx?: OsmAddressContext): string {
  if (!ctx) return "";
  const streetLine = [ctx.strada?.trim(), ctx.numar?.trim()].filter(Boolean).join(" ");
  const blocPart = ctx.bloc?.trim()
    ? /^bloc|^bl\./i.test(ctx.bloc.trim())
      ? ctx.bloc.trim()
      : `Bloc ${ctx.bloc.trim()}`
    : "";
  const parts = [streetLine, blocPart, ctx.zona?.trim(), ctx.sector?.trim(), ctx.city?.trim()].filter(
    Boolean
  );
  if (parts.length === 0) return "";
  return `${parts.join(", ")}, România`;
}

export const OsmLocationMapPicker: React.FC<OsmLocationMapPickerProps> = React.memo(
  ({
    lat,
    lng,
    approxLat,
    approxLng,
    approxRadius,
    addressContext,
    publishMode,
    propertySeed,
    readOnly = false,
    compact = false,
    heightClassName,
    onPinResolved,
    onApplyH3Data,
    onApproxAreaChange,
    onClearPin,
  }) => {
    const mapContainerRef = useRef<HTMLDivElement | null>(null);
    const mapInstanceRef = useRef<LeafletNS.Map | null>(null);
    const markerRef = useRef<LeafletNS.Marker | null>(null);
    const approxCircleRef = useRef<LeafletNS.Circle | null>(null);
    const approxResizeHandleRef = useRef<LeafletNS.Marker | null>(null);
    const approxStateRef = useRef<{ lat: number; lng: number; radius: number } | null>(null);
    const isInteractingCircleRef = useRef(false);
    const suppressMapClickUntilRef = useRef(0);
    const streetLayerRef = useRef<LeafletNS.TileLayer | null>(null);
    const satelliteLayerRef = useRef<LeafletNS.TileLayer | null>(null);
    const satelliteLabelsLayerRef = useRef<LeafletNS.TileLayer | null>(null);
    const leafletRef = useRef<typeof LeafletNS | null>(null);
    const onPinResolvedRef = useRef(onPinResolved);
    const onApproxAreaChangeRef = useRef(onApproxAreaChange);
    const readOnlyRef = useRef(readOnly);
    const publishModeRef = useRef<LocationPublishMode>(normalizeLocationPublishMode(publishMode));
    const lastReverseAddressSigRef = useRef<string>("");
    const lastForwardQueryRef = useRef<string>("");
    const reverseAbortRef = useRef<AbortController | null>(null);

    const [mapReady, setMapReady] = useState(false);
    const [baseLayer, setBaseLayer] = useState<MapBaseLayerMode>("street");
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [isLocatingGps, setIsLocatingGps] = useState(false);
    const [liveApproxRadius, setLiveApproxRadius] = useState<number>(() =>
      clampApproximateRadius(approxRadius)
    );
    const [searchQuery, setSearchQuery] = useState("");
    const [suggestions, setSuggestions] = useState<OsmGeocodeResult[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [isResolvingPin, setIsResolvingPin] = useState(false);
    const [statusNote, setStatusNote] = useState<string>("");
    const [lastH3Resolution, setLastH3Resolution] = useState<H3PinResolutionResult | null>(null);
    const [isApplyingH3, setIsApplyingH3] = useState(false);
    const [appliedH3Index, setAppliedH3Index] = useState<string | null>(null);
    const autoEnrichedCoordsRef = useRef<string>("");

    useEffect(() => {
      onPinResolvedRef.current = onPinResolved;
    }, [onPinResolved]);

    useEffect(() => {
      onApproxAreaChangeRef.current = onApproxAreaChange;
    }, [onApproxAreaChange]);

    useEffect(() => {
      readOnlyRef.current = readOnly;
    }, [readOnly]);

    useEffect(() => {
      publishModeRef.current = normalizeLocationPublishMode(publishMode);
    }, [publishMode]);

    const hasExactPin =
      typeof lat === "number" &&
      typeof lng === "number" &&
      Number.isFinite(lat) &&
      Number.isFinite(lng);

    // When entering edit mode on a property that already has coordinates, automatically
    // inspect H3 Res 10 data for the existing pin so the user can apply detected POIs/Transport.
    useEffect(() => {
      if (readOnly || !hasExactPin) return;
      const coordKey = `${(lat as number).toFixed(5)},${(lng as number).toFixed(5)}|${addressContext?.city || ""}`;
      if (autoEnrichedCoordsRef.current === coordKey && lastH3Resolution) return;
      autoEnrichedCoordsRef.current = coordKey;

      let active = true;
      enrichLocationWithH3({
        lat: lat as number,
        lng: lng as number,
        city: addressContext?.city,
        sector: addressContext?.sector,
        zona: addressContext?.zona,
      })
        .then((enriched) => {
          if (!active) return;
          if (enriched.h3Resolution) {
            setLastH3Resolution(enriched.h3Resolution);
          }
        })
        .catch(() => {
          // Non-fatal; H3 grid may not exist for this city
        });

      return () => {
        active = false;
      };
    }, [readOnly, hasExactPin, lat, lng, addressContext?.city, addressContext?.sector, addressContext?.zona]);

    useEffect(() => {
      if (!lastH3Resolution) {
        setAppliedH3Index(null);
      } else if (appliedH3Index && appliedH3Index !== lastH3Resolution.h3Index) {
        setAppliedH3Index(null);
      }
    }, [lastH3Resolution, appliedH3Index]);

    const handleApplyH3Click = useCallback(async () => {
      if (!lastH3Resolution || !onApplyH3Data || isApplyingH3) return;
      setIsApplyingH3(true);
      try {
        await onApplyH3Data(lastH3Resolution);
        setAppliedH3Index(lastH3Resolution.h3Index);
      } finally {
        setIsApplyingH3(false);
      }
    }, [isApplyingH3, lastH3Resolution, onApplyH3Data]);

    const addressQuery = useMemo(
      () => buildAddressQuery(addressContext),
      [
        addressContext?.city,
        addressContext?.sector,
        addressContext?.strada,
        addressContext?.numar,
        addressContext?.bloc,
        addressContext?.zona,
      ]
    );

    const placeOrMoveMarker = useCallback(
      (
        nextLat: number,
        nextLng: number,
        options?: { pan?: boolean; zoom?: number; triggerReverse?: boolean }
      ) => {
        const L = leafletRef.current;
        const map = mapInstanceRef.current;
        if (!L || !map) return;

        if (!markerRef.current) {
          const marker = L.marker([nextLat, nextLng], {
            draggable: !readOnlyRef.current,
            icon: createCustomPinIcon(L),
          }).addTo(map);

          marker.on("dragend", () => {
            if (readOnlyRef.current) return;
            const pos = marker.getLatLng();
            if (approxStateRef.current) {
              if (publishModeRef.current === "exact") {
                const nextLat = Number(pos.lat.toFixed(6));
                const nextLng = Number(pos.lng.toFixed(6));
                const nextRadius = approxStateRef.current.radius;
                approxStateRef.current = { lat: nextLat, lng: nextLng, radius: nextRadius };
                approxCircleRef.current?.setLatLng([nextLat, nextLng]);
                approxResizeHandleRef.current?.setLatLng(
                  getEastRimLatLng(nextLat, nextLng, nextRadius)
                );
                onApproxAreaChangeRef.current?.({
                  lat: nextLat,
                  lng: nextLng,
                  radiusMeters: nextRadius,
                });
              } else {
                const distToCircle = map.distance(
                  [approxStateRef.current.lat, approxStateRef.current.lng],
                  [pos.lat, pos.lng]
                );
                if (distToCircle <= 2500) {
                  onApproxAreaChangeRef.current?.({
                    lat: approxStateRef.current.lat,
                    lng: approxStateRef.current.lng,
                    radiusMeters: approxStateRef.current.radius,
                  });
                }
              }
            }
            void resolvePinAndNotify(pos.lat, pos.lng);
          });
          markerRef.current = marker;
        } else {
          markerRef.current.setLatLng([nextLat, nextLng]);
          if (markerRef.current.dragging) {
            if (readOnlyRef.current) {
              markerRef.current.dragging.disable();
            } else {
              markerRef.current.dragging.enable();
            }
          }
        }

        if (options?.pan !== false) {
          const targetZoom = options?.zoom ?? Math.max(map.getZoom(), 16);
          map.setView([nextLat, nextLng], targetZoom, { animate: true });
        }

        if (options?.triggerReverse) {
          void resolvePinAndNotify(nextLat, nextLng);
        }
      },
      []
    );

    const resolvePinAndNotify = useCallback(async (pinLat: number, pinLng: number) => {
      if (reverseAbortRef.current) {
        reverseAbortRef.current.abort();
      }
      const controller = new AbortController();
      reverseAbortRef.current = controller;

      setIsResolvingPin(true);
      setStatusNote("Se identifică adresa pinului...");
      try {
        const resolved = await reverseGeocodeOsmCoords(pinLat, pinLng, controller.signal);
        if (controller.signal.aborted) return;

        const payload: OsmResolvedLocation = resolved || {
          lat: Number(pinLat.toFixed(6)),
          lng: Number(pinLng.toFixed(6)),
        };

        lastReverseAddressSigRef.current = buildAddressQuery({
          city: payload.city,
          sector: payload.sector,
          strada: payload.strada,
          numar: payload.numar,
          bloc: payload.bloc,
          zona: payload.zona,
        });

        setLastH3Resolution(payload.h3Resolution || null);
        onPinResolvedRef.current?.(payload);
        setStatusNote(
          payload.formattedAddress
            ? `Adresă detectată: ${payload.formattedAddress}`
            : "Pin poziționat pe hartă."
        );
      } catch (err: any) {
        if (err?.name === "AbortError") return;
        const fallback: OsmResolvedLocation = {
          lat: Number(pinLat.toFixed(6)),
          lng: Number(pinLng.toFixed(6)),
        };
        onPinResolvedRef.current?.(fallback);
        setStatusNote("Pin poziționat pe hartă.");
      } finally {
        if (!controller.signal.aborted) {
          setIsResolvingPin(false);
        }
      }
    }, []);

    // Lazy-load Leaflet + CSS and initialize map
    useEffect(() => {
      let mounted = true;
      let resizeObserver: ResizeObserver | null = null;

      const initMap = async () => {
        const [LModule] = await Promise.all([
          import("leaflet"),
          import("leaflet/dist/leaflet.css"),
        ]);
        if (!mounted || !mapContainerRef.current) return;

        const L = (LModule.default || LModule) as typeof LeafletNS;
        leafletRef.current = L;

        const initialLat = hasExactPin ? (lat as number) : DEFAULT_MAP_CENTER.lat;
        const initialLng = hasExactPin ? (lng as number) : DEFAULT_MAP_CENTER.lng;
        const initialZoom = hasExactPin ? 16 : 12;

        const map = L.map(mapContainerRef.current, {
          center: [initialLat, initialLng],
          zoom: initialZoom,
          zoomControl: true,
          attributionControl: false,
          scrollWheelZoom: false,
        });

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

        streetLayerRef.current = streetLayer;
        satelliteLayerRef.current = satelliteLayer;
        satelliteLabelsLayerRef.current = satelliteLabelsLayer;
        streetLayer.addTo(map);

        // Dynamic metric distance scale segment (e.g. 50 m, 100 m, 500 m)
        L.control
          .scale({
            metric: true,
            imperial: false,
            position: "bottomleft",
            maxWidth: 120,
          })
          .addTo(map);

        map.on("click", (e: LeafletNS.LeafletMouseEvent) => {
          if (readOnlyRef.current) return;
          if (Date.now() < suppressMapClickUntilRef.current) return;
          setShowSuggestions(false);
          placeOrMoveMarker(e.latlng.lat, e.latlng.lng, {
            pan: true,
            zoom: Math.max(map.getZoom(), 16),
            triggerReverse: true,
          });
        });

        mapInstanceRef.current = map;

        if (hasExactPin) {
          placeOrMoveMarker(lat as number, lng as number, {
            pan: false,
            triggerReverse: false,
          });
        }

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

      void initMap();

      return () => {
        mounted = false;
        if (reverseAbortRef.current) {
          reverseAbortRef.current.abort();
        }
        if (resizeObserver) {
          resizeObserver.disconnect();
        }
        if (approxResizeHandleRef.current) {
          approxResizeHandleRef.current.remove();
          approxResizeHandleRef.current = null;
        }
        if (approxCircleRef.current) {
          approxCircleRef.current.remove();
          approxCircleRef.current = null;
        }
        approxStateRef.current = null;
        if (mapInstanceRef.current) {
          mapInstanceRef.current.remove();
          mapInstanceRef.current = null;
        }
        streetLayerRef.current = null;
        satelliteLayerRef.current = null;
        satelliteLabelsLayerRef.current = null;
        markerRef.current = null;
      };
    }, []);

    // Switch between Street and Satellite (hybrid with road/place labels) base layers
    useEffect(() => {
      const map = mapInstanceRef.current;
      const street = streetLayerRef.current;
      const sat = satelliteLayerRef.current;
      const satLabels = satelliteLabelsLayerRef.current;
      if (!mapReady || !map || !street || !sat || !satLabels) return;

      if (baseLayer === "satellite") {
        if (map.hasLayer(street)) map.removeLayer(street);
        if (!map.hasLayer(sat)) sat.addTo(map);
        if (!map.hasLayer(satLabels)) satLabels.addTo(map);
      } else {
        if (map.hasLayer(sat)) map.removeLayer(sat);
        if (map.hasLayer(satLabels)) map.removeLayer(satLabels);
        if (!map.hasLayer(street)) street.addTo(map);
      }
    }, [mapReady, baseLayer]);

    // Handle fullscreen toggle resize, Escape key, and wheel zoom
    useEffect(() => {
      const map = mapInstanceRef.current;
      if (map) {
        if (isFullscreen) {
          map.scrollWheelZoom.enable();
        } else {
          map.scrollWheelZoom.disable();
        }
        const timer = setTimeout(() => {
          map.invalidateSize({ animate: false });
        }, 80);
        return () => clearTimeout(timer);
      }
    }, [isFullscreen]);

    useEffect(() => {
      if (!isFullscreen) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          setIsFullscreen(false);
        }
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, [isFullscreen]);

    // Keep marker synced with external lat/lng and readOnly transitions
    useEffect(() => {
      if (!mapReady || !mapInstanceRef.current) return;

      if (hasExactPin) {
        const currentPos = markerRef.current?.getLatLng();
        const moved =
          !currentPos ||
          Math.abs(currentPos.lat - (lat as number)) > 0.00001 ||
          Math.abs(currentPos.lng - (lng as number)) > 0.00001;

        if (moved || !markerRef.current) {
          placeOrMoveMarker(lat as number, lng as number, {
            pan: true,
            zoom: Math.max(mapInstanceRef.current.getZoom(), 15),
            triggerReverse: false,
          });
        } else if (markerRef.current.dragging) {
          if (readOnly) {
            markerRef.current.dragging.disable();
          } else {
            markerRef.current.dragging.enable();
          }
        }
      } else if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
    }, [mapReady, lat, lng, hasExactPin, readOnly, placeOrMoveMarker]);

    const resolvedPublishMode = normalizeLocationPublishMode(publishMode);
    const hasCustomApproxCenter =
      typeof approxLat === "number" &&
      typeof approxLng === "number" &&
      Number.isFinite(approxLat) &&
      Number.isFinite(approxLng) &&
      approxLat !== 0 &&
      approxLng !== 0;

    // Render approximate-area circle (using custom center/radius or deterministic default)
    // plus interactive east-edge radius pill in edit mode
    useEffect(() => {
      if (!mapReady || !mapInstanceRef.current || !leafletRef.current) return;
      if (isInteractingCircleRef.current) return;

      const clearApproxOverlays = () => {
        if (approxResizeHandleRef.current) {
          approxResizeHandleRef.current.remove();
          approxResizeHandleRef.current = null;
        }
        if (approxCircleRef.current) {
          approxCircleRef.current.remove();
          approxCircleRef.current = null;
        }
        approxStateRef.current = null;
      };

      const isExactCircleMode = resolvedPublishMode === "exact";
      const isApproxCircleMode = resolvedPublishMode === "approximate";
      if (!hasExactPin || (!isApproxCircleMode && !isExactCircleMode)) {
        clearApproxOverlays();
        setLiveApproxRadius(clampApproximateRadius(approxRadius));
        return;
      }

      const L = leafletRef.current;
      const map = mapInstanceRef.current;
      let cLat: number;
      let cLng: number;
      let radius: number;

      if (isExactCircleMode) {
        // In exact publish mode, always center the area circle directly on the exact property pin
        cLat = lat as number;
        cLng = lng as number;
        radius = clampApproximateRadius(approxRadius ?? APPROXIMATE_LOCATION_RADIUS_METERS);
      } else {
        const fallback = computeApproximateCoordinates(
          lat as number,
          lng as number,
          propertySeed || addressQuery
        );
        cLat = hasCustomApproxCenter ? (approxLat as number) : fallback.lat;
        cLng = hasCustomApproxCenter ? (approxLng as number) : fallback.lng;
        radius = clampApproximateRadius(approxRadius ?? fallback.radiusMeters);
      }

      approxStateRef.current = { lat: cLat, lng: cLng, radius };
      setLiveApproxRadius(radius);

      const activeBrand = getActiveBrandColors();
      if (!approxCircleRef.current) {
        approxCircleRef.current = L.circle([cLat, cLng], {
          radius,
          color: activeBrand.primary,
          weight: readOnly ? 1.5 : 2,
          dashArray: "5 5",
          fillColor: activeBrand.accent,
          fillOpacity: readOnly ? 0.16 : 0.19,
          interactive: false,
        }).addTo(map);
      } else {
        approxCircleRef.current.setLatLng([cLat, cLng]);
        approxCircleRef.current.setRadius(radius);
        approxCircleRef.current.setStyle({
          color: activeBrand.primary,
          fillColor: activeBrand.accent,
          weight: readOnly ? 1.5 : 2,
          fillOpacity: readOnly ? 0.16 : 0.19,
        });
      }

      if (!readOnly) {
        const rimPos = getEastRimLatLng(cLat, cLng, radius);
        if (approxResizeHandleRef.current) {
          approxResizeHandleRef.current.setLatLng(rimPos);
          approxResizeHandleRef.current.setIcon(createApproxResizeHandleIcon(L, radius));
        } else {
          approxResizeHandleRef.current = L.marker(rimPos, {
            interactive: true,
            draggable: false,
            zIndexOffset: 250,
            icon: createApproxResizeHandleIcon(L, radius),
          }).addTo(map);
        }
      } else if (approxResizeHandleRef.current) {
        approxResizeHandleRef.current.remove();
        approxResizeHandleRef.current = null;
      }
    }, [
      mapReady,
      hasExactPin,
      lat,
      lng,
      approxLat,
      approxLng,
      approxRadius,
      hasCustomApproxCenter,
      resolvedPublishMode,
      propertySeed,
      addressQuery,
      readOnly,
    ]);

    // Capture-phase Pointer Events for dragging the approximate area (interior, approximate mode only)
    // and resizing its radius from any point along the 360° rim (both approximate and exact modes)
    useEffect(() => {
      const canInteractCircle =
        resolvedPublishMode === "approximate" || resolvedPublishMode === "exact";
      if (!mapReady || readOnly || !hasExactPin || !canInteractCircle) return;
      const container = mapContainerRef.current;
      const map = mapInstanceRef.current;
      if (!container || !map) return;

      const updateHandleLabel = (radiusMeters: number) => {
        const el = approxResizeHandleRef.current?.getElement();
        const labelEl = el?.querySelector("[data-approx-radius-label='true']");
        if (labelEl) {
          labelEl.textContent = formatRadiusLabel(radiusMeters);
        }
      };

      const hitTestCircle = (clientX: number, clientY: number, pointerType: string, target: HTMLElement | null) => {
        const current = approxStateRef.current;
        if (!current) return null;
        if (
          target?.closest(".brokr-osm-pin-wrapper") ||
          target?.closest(".leaflet-control") ||
          target?.closest("[data-map-ui='true']")
        ) {
          return null;
        }

        const rect = container.getBoundingClientRect();
        const px = clientX - rect.left;
        const py = clientY - rect.top;
        const cPt = map.latLngToContainerPoint([current.lat, current.lng]);
        const rimPt = map.latLngToContainerPoint(
          getEastRimLatLng(current.lat, current.lng, current.radius)
        );
        const radiusPx = Math.hypot(rimPt.x - cPt.x, rimPt.y - cPt.y);
        const dx = px - cPt.x;
        const dy = py - cPt.y;
        const distPx = Math.hypot(dx, dy);

        const edgeTolerance = pointerType === "touch" ? 22 : 14;
        if (target?.closest(".brokr-approx-resize-handle") || Math.abs(distPx - radiusPx) <= edgeTolerance) {
          return { mode: "resize" as const, px, py, dx, dy };
        }
        // Only allow moving the circle independently in approximate mode; in exact mode center stays locked on pin
        if (resolvedPublishMode === "approximate" && distPx < Math.max(0, radiusPx - edgeTolerance)) {
          return { mode: "move" as const, px, py, dx, dy };
        }
        return null;
      };

      const onPointerMoveHover = (e: PointerEvent) => {
        if (isInteractingCircleRef.current || e.pointerType === "touch") return;
        const target = e.target as HTMLElement | null;
        const hit = hitTestCircle(e.clientX, e.clientY, e.pointerType, target);
        if (!hit) {
          container.style.cursor = "";
          return;
        }
        if (hit.mode === "resize") {
          container.style.cursor = target?.closest(".brokr-approx-resize-handle")
            ? "ew-resize"
            : getEdgeResizeCursor(hit.dx, hit.dy);
        } else {
          container.style.cursor = "grab";
        }
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        const target = e.target as HTMLElement | null;
        const hit = hitTestCircle(e.clientX, e.clientY, e.pointerType, target);
        if (!hit || !approxStateRef.current) return;

        e.stopPropagation();
        e.preventDefault();

        const startState = { ...approxStateRef.current };
        const startLatLng = map.containerPointToLatLng([hit.px, hit.py]);
        const grabOffsetLat = startLatLng.lat - startState.lat;
        const grabOffsetLng = startLatLng.lng - startState.lng;

        isInteractingCircleRef.current = true;
        map.dragging.disable();
        container.style.cursor =
          hit.mode === "move" ? "grabbing" : getEdgeResizeCursor(hit.dx, hit.dy);

        const onWindowMove = (ev: PointerEvent) => {
          ev.preventDefault();
          const rect = container.getBoundingClientRect();
          const mx = ev.clientX - rect.left;
          const my = ev.clientY - rect.top;
          const ptLatLng = map.containerPointToLatLng([mx, my]);

          if (hit.mode === "resize") {
            const distMeters = map.distance([startState.lat, startState.lng], ptLatLng);
            const nextRadius = clampApproximateRadius(distMeters);
            approxStateRef.current = {
              lat: startState.lat,
              lng: startState.lng,
              radius: nextRadius,
            };
            approxCircleRef.current?.setRadius(nextRadius);
            approxResizeHandleRef.current?.setLatLng(
              getEastRimLatLng(startState.lat, startState.lng, nextRadius)
            );
            updateHandleLabel(nextRadius);
            setLiveApproxRadius(nextRadius);
          } else {
            const nextLat = Number((ptLatLng.lat - grabOffsetLat).toFixed(6));
            const nextLng = Number((ptLatLng.lng - grabOffsetLng).toFixed(6));
            approxStateRef.current = {
              lat: nextLat,
              lng: nextLng,
              radius: startState.radius,
            };
            approxCircleRef.current?.setLatLng([nextLat, nextLng]);
            approxResizeHandleRef.current?.setLatLng(
              getEastRimLatLng(nextLat, nextLng, startState.radius)
            );
          }
        };

        const finishInteraction = () => {
          window.removeEventListener("pointermove", onWindowMove);
          window.removeEventListener("pointerup", finishInteraction);
          window.removeEventListener("pointercancel", finishInteraction);
          isInteractingCircleRef.current = false;
          map.dragging.enable();
          container.style.cursor = "";
          suppressMapClickUntilRef.current = Date.now() + 200;

          if (approxStateRef.current) {
            onApproxAreaChangeRef.current?.({
              lat: approxStateRef.current.lat,
              lng: approxStateRef.current.lng,
              radiusMeters: approxStateRef.current.radius,
            });
          }
        };

        window.addEventListener("pointermove", onWindowMove, { passive: false });
        window.addEventListener("pointerup", finishInteraction);
        window.addEventListener("pointercancel", finishInteraction);
      };

      container.addEventListener("pointerdown", onPointerDown, { capture: true });
      container.addEventListener("pointermove", onPointerMoveHover);

      return () => {
        container.removeEventListener("pointerdown", onPointerDown, { capture: true });
        container.removeEventListener("pointermove", onPointerMoveHover);
        container.style.cursor = "";
      };
    }, [mapReady, readOnly, hasExactPin, resolvedPublishMode]);

    // When read-only and no exact pin saved yet, gently center map on the property's text address/city
    useEffect(() => {
      if (!mapReady || hasExactPin || !addressQuery) return;
      if (lastForwardQueryRef.current === addressQuery) return;

      // In edit mode, only auto-center if user typed a street or zone/city manually (and not right after reverse-geocoding)
      if (!readOnly && addressQuery === lastReverseAddressSigRef.current) {
        return;
      }

      const hasStreetOrZone = Boolean(
        addressContext?.strada?.trim() ||
          addressContext?.zona?.trim() ||
          addressContext?.city?.trim()
      );
      if (!hasStreetOrZone) return;

      const controller = new AbortController();
      const timer = setTimeout(async () => {
        try {
          const found = await geocodeOsmAddress(addressQuery, controller.signal);
          if (controller.signal.aborted || !found || !mapInstanceRef.current) return;
          lastForwardQueryRef.current = addressQuery;

          const zoomLevel = addressContext?.strada?.trim()
            ? 16
            : addressContext?.zona?.trim()
              ? 14
              : 12;

          mapInstanceRef.current.setView([found.lat, found.lng], zoomLevel, { animate: true });
        } catch {
          // ignore abort / transient lookup errors
        }
      }, readOnly ? 250 : 900);

      return () => {
        controller.abort();
        clearTimeout(timer);
      };
    }, [
      mapReady,
      hasExactPin,
      readOnly,
      addressQuery,
      addressContext?.strada,
      addressContext?.zona,
      addressContext?.city,
    ]);

    // Debounced address search suggestions (Photon / Nominatim)
    useEffect(() => {
      if (readOnly) return;
      const trimmed = searchQuery.trim();
      if (trimmed.length < 2) {
        setSuggestions([]);
        setIsSearching(false);
        return;
      }

      const controller = new AbortController();
      setIsSearching(true);
      const timer = setTimeout(async () => {
        try {
          const items = await searchOsmAddresses(trimmed, addressContext?.city, controller.signal);
          if (!controller.signal.aborted) {
            setSuggestions(items);
            setShowSuggestions(true);
          }
        } catch {
          if (!controller.signal.aborted) {
            setSuggestions([]);
          }
        } finally {
          if (!controller.signal.aborted) {
            setIsSearching(false);
          }
        }
      }, 350);

      return () => {
        controller.abort();
        clearTimeout(timer);
      };
    }, [searchQuery, addressContext?.city, readOnly]);

    const handleSelectSuggestion = async (item: OsmGeocodeResult) => {
      setShowSuggestions(false);
      setSearchQuery(item.label);
      const baseNormalized = normalizeOsmAddressToCrm(item);
      const normalized = await enrichLocationWithH3(baseNormalized);
      lastReverseAddressSigRef.current = buildAddressQuery({
        city: normalized.city,
        sector: normalized.sector,
        strada: normalized.strada,
        numar: normalized.numar,
        bloc: normalized.bloc,
        zona: normalized.zona,
      });
      placeOrMoveMarker(normalized.lat, normalized.lng, {
        pan: true,
        zoom: item.strada || item.bloc ? 17 : 15,
        triggerReverse: !normalized.bloc && !normalized.scara,
      });
      setLastH3Resolution(normalized.h3Resolution || null);
      onPinResolvedRef.current?.(normalized);
      setStatusNote(`Adresă selectată: ${item.label}`);
    };

    const handleLocateFromManualFields = async () => {
      if (!addressQuery || readOnly) return;
      setIsResolvingPin(true);
      setStatusNote("Se caută adresa introdusă pe hartă...");
      try {
        const rawFound = await geocodeOsmAddress(addressQuery);
        if (rawFound) {
          const found = await enrichLocationWithH3(rawFound);
          lastReverseAddressSigRef.current = addressQuery;
          placeOrMoveMarker(found.lat, found.lng, {
            pan: true,
            zoom: addressContext?.strada?.trim() || addressContext?.bloc?.trim() ? 17 : 15,
            triggerReverse: false,
          });
          setLastH3Resolution(found.h3Resolution || null);
          // Only save coordinates + fill missing fields without wiping user's manual entries
          onPinResolvedRef.current?.({
            lat: found.lat,
            lng: found.lng,
            ...(!addressContext?.city?.trim() && found.city ? { city: found.city } : {}),
            ...(!addressContext?.sector?.trim() && found.sector ? { sector: found.sector } : {}),
            ...(!addressContext?.strada?.trim() && found.strada ? { strada: found.strada } : {}),
            ...(!addressContext?.numar?.trim() && found.numar ? { numar: found.numar } : {}),
            ...(!addressContext?.bloc?.trim() && found.bloc ? { bloc: found.bloc } : {}),
            ...(!addressContext?.scara?.trim() && found.scara ? { scara: found.scara } : {}),
            ...((!addressContext?.zona?.trim() || found.h3Resolution?.zoneName) && found.zona
              ? { zona: found.zona }
              : {}),
            formattedAddress: found.formattedAddress,
            ...(found.h3Resolution ? { h3Resolution: found.h3Resolution } : {}),
          });
          setStatusNote("Pin poziționat pe baza adresei introduse.");
        } else {
          setStatusNote("Adresa nu a fost găsită exact. Poți plasa pinul manual pe hartă.");
        }
      } catch {
        setStatusNote("Nu s-a putut căuta adresa. Poți plasa pinul direct pe hartă.");
      } finally {
        setIsResolvingPin(false);
      }
    };

    const handleClearPin = () => {
      if (approxResizeHandleRef.current) {
        approxResizeHandleRef.current.remove();
        approxResizeHandleRef.current = null;
      }
      if (approxCircleRef.current) {
        approxCircleRef.current.remove();
        approxCircleRef.current = null;
      }
      approxStateRef.current = null;
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      setLiveApproxRadius(APPROXIMATE_LOCATION_RADIUS_METERS);
      setStatusNote("");
      setLastH3Resolution(null);
      onClearPin?.();
    };

    const handleCenterOnPin = () => {
      if (!hasExactPin || !mapInstanceRef.current) return;
      mapInstanceRef.current.setView([lat as number, lng as number], 17, { animate: true });
    };

    const handleLocateCurrentGps = () => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        setStatusNote("Localizarea GPS nu este disponibilă în acest browser.");
        return;
      }
      setIsLocatingGps(true);
      setStatusNote("Se determină locația GPS exactă...");
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setIsLocatingGps(false);
          const gpsLat = pos.coords.latitude;
          const gpsLng = pos.coords.longitude;
          if (!readOnlyRef.current) {
            placeOrMoveMarker(gpsLat, gpsLng, {
              pan: true,
              zoom: 17,
              triggerReverse: true,
            });
          } else if (mapInstanceRef.current) {
            mapInstanceRef.current.setView([gpsLat, gpsLng], 17, { animate: true });
          }
        },
        () => {
          setIsLocatingGps(false);
          setStatusNote("Accesul la locația GPS a fost refuzat sau indisponibil.");
        },
        { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 }
      );
    };

    const mapHeight = isFullscreen
      ? "flex-1 min-h-[300px]"
      : heightClassName || (compact ? "h-[240px]" : "h-[300px]");

    const showFooterRow =
      Boolean(statusNote) ||
      (!readOnly && Boolean(!hasExactPin || (hasExactPin && onClearPin)));

    return (
      <div
        className={
          isFullscreen
            ? "fixed inset-0 z-[1200] bg-white p-3 sm:p-4 flex flex-col gap-2.5"
            : "space-y-2"
        }
      >
        {!readOnly && (
          <div className="flex flex-col sm:flex-row gap-2 shrink-0">
            <div className="relative flex-1">
              <Search
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setShowSuggestions(true);
                }}
                onFocus={() => {
                  if (suggestions.length > 0) setShowSuggestions(true);
                }}
                onBlur={() => {
                  setTimeout(() => setShowSuggestions(false), 180);
                }}
                placeholder="Caută adresă, stradă sau zonă pe hartă..."
                className="w-full h-[44px] sm:h-8 pl-8 pr-7 text-[13px] sm:text-xs font-normal border border-gray-200 rounded-md bg-white text-brand-navy placeholder:text-gray-400 focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold"
              />
              {isSearching ? (
                <Loader2
                  size={13}
                  className="animate-spin absolute right-2.5 top-1/2 -translate-y-1/2 text-brand-gold"
                />
              ) : searchQuery ? (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setSearchQuery("");
                    setSuggestions([]);
                    setShowSuggestions(false);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  title="Golește căutarea"
                >
                  <X size={13} />
                </button>
              ) : null}

              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-[500] bg-white border border-gray-200 rounded-lg shadow-lg overflow-hidden max-h-56 overflow-y-auto">
                  {suggestions.map((item, idx) => (
                    <button
                      key={`${item.lat}-${item.lng}-${idx}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectSuggestion(item);
                      }}
                      className="w-full text-left px-3 py-2 text-[13px] sm:text-xs text-brand-navy hover:bg-amber-50/60 border-b border-gray-100 last:border-b-0 flex items-start gap-2 transition-colors"
                    >
                      <MapPin size={13} className="text-brand-gold shrink-0 mt-0.5" />
                      <span className="leading-snug">{item.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {addressQuery && (
              <button
                type="button"
                onClick={handleLocateFromManualFields}
                disabled={isResolvingPin}
                className="h-[44px] sm:h-8 px-2.5 inline-flex items-center justify-center gap-1.5 rounded-md border border-gray-200 bg-gray-50 hover:bg-gray-100 text-[13px] sm:text-[11px] font-semibold text-brand-navy transition-colors shrink-0 disabled:opacity-60 cursor-pointer"
                title="Poziționează pinul pe baza câmpurilor de adresă completate mai sus"
              >
                {isResolvingPin ? (
                  <Loader2 size={12} className="animate-spin text-brand-gold" />
                ) : (
                  <Crosshair size={12} className="text-brand-gold" />
                )}
                <span>Găsește adresa</span>
              </button>
            )}
          </div>
        )}

        <div
          className={`relative w-full ${mapHeight} rounded-lg border border-gray-200 overflow-hidden bg-gray-50 z-0`}
        >
          <div ref={mapContainerRef} className="w-full h-full z-0" />

          {!mapReady && (
            <div className="absolute inset-0 bg-gray-50 flex items-center justify-center gap-2 text-[13px] sm:text-xs text-gray-500 z-10">
              <Loader2 size={15} className="animate-spin text-brand-gold" />
              <span>Se încarcă harta...</span>
            </div>
          )}

          {/* Top-right floating map controls: Street/Satellite toggle, Center Pin, GPS Locate, Fullscreen */}
          {mapReady && (
            <div
              data-map-ui="true"
              className="absolute top-2.5 right-2.5 z-[450] flex items-center gap-1.5"
            >
              <div className="inline-flex items-center rounded-md bg-white/95 border border-gray-200/90 shadow-sm p-0.5">
                <button
                  type="button"
                  onClick={() => setBaseLayer("street")}
                  className={`h-6 px-2 rounded text-[13px] sm:text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    baseLayer === "street"
                      ? "bg-brand-navy text-white"
                      : "text-brand-navy hover:bg-gray-100"
                  }`}
                  title="Vedere hartă rutieră"
                >
                  <MapIcon size={11} />
                  <span>Hartă</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBaseLayer("satellite")}
                  className={`h-6 px-2 rounded text-[13px] sm:text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    baseLayer === "satellite"
                      ? "bg-brand-navy text-white"
                      : "text-brand-navy hover:bg-gray-100"
                  }`}
                  title="Vedere satelit cu etichete străzi"
                >
                  <Satellite size={11} />
                  <span>Satelit</span>
                </button>
              </div>

              {hasExactPin && (
                <button
                  type="button"
                  onClick={handleCenterOnPin}
                  className="h-[40px] sm:h-7 w-[40px] sm:w-7 rounded-md bg-white/95 border border-gray-200/90 shadow-sm text-brand-navy hover:bg-gray-50 hover:text-brand-gold inline-flex items-center justify-center transition-colors cursor-pointer"
                  title="Centrează pe pinul proprietății"
                  aria-label="Centrează pe pinul proprietății"
                >
                  <Crosshair size={13} />
                </button>
              )}

              <button
                type="button"
                onClick={handleLocateCurrentGps}
                disabled={isLocatingGps}
                className="h-[40px] sm:h-7 w-[40px] sm:w-7 rounded-md bg-white/95 border border-gray-200/90 shadow-sm text-brand-navy hover:bg-gray-50 hover:text-brand-gold inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60"
                title={
                  readOnly
                    ? "Localizare exactă GPS (poziția mea)"
                    : "Poziționează pinul la locația mea exactă GPS"
                }
                aria-label="Localizare exactă GPS"
              >
                {isLocatingGps ? (
                  <Loader2 size={13} className="animate-spin text-brand-gold" />
                ) : (
                  <LocateFixed size={13} />
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsFullscreen((prev) => !prev)}
                className="h-[40px] sm:h-7 w-[40px] sm:w-7 rounded-md bg-white/95 border border-gray-200/90 shadow-sm text-brand-navy hover:bg-gray-50 hover:text-brand-gold inline-flex items-center justify-center transition-colors cursor-pointer"
                title={isFullscreen ? "Ieșire ecran complet (Esc)" : "Vizualizare ecran complet"}
                aria-label={isFullscreen ? "Ieșire ecran complet" : "Vizualizare ecran complet"}
              >
                {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              </button>
            </div>
          )}

          {mapReady && readOnly && !hasExactPin && (
            <div className="pointer-events-none absolute bottom-2.5 right-2.5 z-[400]">
              <div className="px-2.5 py-1 rounded-md bg-white/95 border border-gray-200 shadow-xs text-[13px] sm:text-[11px] font-medium text-gray-600">
                Pin nepoziționat exact
              </div>
            </div>
          )}

          {mapReady && !readOnly && isResolvingPin && (
            <div className="pointer-events-none absolute bottom-2.5 right-2.5 z-[400] px-2.5 py-1 rounded-md bg-white/95 border border-gray-200 shadow-xs flex items-center gap-1.5 text-[13px] sm:text-[11px] font-medium text-brand-navy">
              <Loader2 size={12} className="animate-spin text-brand-gold" />
              <span>Se preia adresa...</span>
            </div>
          )}
        </div>

        {showFooterRow && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] sm:text-[11px] text-gray-500 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              {statusNote ? (
                <span className="text-[13px] sm:text-[11px] text-gray-600 truncate max-w-[360px]" title={statusNote}>
                  {statusNote}
                </span>
              ) : !readOnly && !hasExactPin ? (
                <span>
                  Click pe hartă sau caută o adresă pentru a poziționa pinul (mutabil prin drag &amp; drop).
                </span>
              ) : null}
            </div>

            {!readOnly && hasExactPin && onClearPin && (
              <button
                type="button"
                onClick={handleClearPin}
                className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-semibold text-gray-500 hover:text-red-600 transition-colors cursor-pointer shrink-0"
              >
                <Trash2 size={11} />
                <span>Șterge pin</span>
              </button>
            )}
          </div>
        )}

        {!readOnly && lastH3Resolution && (
          <div className="space-y-1.5 shrink-0">
            {lastH3Resolution.pinWarning && (
              <div className="flex items-start gap-2 rounded-md bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[13px] sm:text-[11px] text-amber-900">
                <AlertTriangle size={13} className="text-amber-600 shrink-0 mt-0.5" />
                <span>{lastH3Resolution.pinWarning}</span>
              </div>
            )}
            {(lastH3Resolution.zoneName ||
              lastH3Resolution.totalMatchedPois > 0 ||
              lastH3Resolution.suggestedViews.length > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-brand-navy/5 border border-brand-navy/15 px-2.5 py-1.5 text-[13px] sm:text-[11px] text-brand-navy">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <Hexagon size={12} className="text-brand-gold" />
                    H3 Res 10:
                  </span>
                  {lastH3Resolution.zoneName && (
                    <span>
                      Cartier <strong>{lastH3Resolution.zoneName}</strong>
                      {lastH3Resolution.microZones.length > 0
                        ? ` (${lastH3Resolution.microZones.slice(0, 2).join(", ")})`
                        : ""}
                    </span>
                  )}
                  {lastH3Resolution.totalMatchedPois > 0 && (
                    <span className="text-emerald-700 font-medium">
                      +{lastH3Resolution.totalMatchedPois} repere Cartier &amp; Transport detectate
                    </span>
                  )}
                  {lastH3Resolution.suggestedViews.length > 0 && (
                    <span className="text-sky-700 font-medium">
                      Priveliște sugerată: {lastH3Resolution.suggestedViews.join(", ")}
                    </span>
                  )}
                </div>

                {onApplyH3Data && (
                  <button
                    type="button"
                    disabled={isApplyingH3}
                    onClick={() => void handleApplyH3Click()}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[13px] sm:text-[11px] font-semibold transition-colors cursor-pointer shrink-0 shadow-2xs disabled:opacity-60 disabled:cursor-not-allowed ${
                      appliedH3Index === lastH3Resolution.h3Index
                        ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                        : "bg-brand-navy hover:bg-[#0b2b4d] text-white"
                    }`}
                    title="Aplică datele detectate (cartier, transport, puncte de interes și priveliște) în anunț"
                  >
                    {isApplyingH3 ? (
                      <>
                        <Loader2 size={11} className="animate-spin text-brand-gold" />
                        <span>Se aplică...</span>
                      </>
                    ) : appliedH3Index === lastH3Resolution.h3Index ? (
                      <>
                        <Check size={11} />
                        <span>Aplicat în anunț</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={11} className="text-brand-gold" />
                        <span>Aplică în anunț</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {publishMode !== undefined && (
          <div className="flex items-center gap-1.5 text-[13px] sm:text-[11px] text-gray-600 bg-gray-50 border border-gray-200/80 rounded-md px-2.5 py-1.5 shrink-0">
            {resolvedPublishMode === "none" ? (
              <>
                <EyeOff size={12} className="text-gray-500 shrink-0" />
                <span>
                  Pin salvat doar intern — localizarea nu va fi publicată pe portaluri sau în link-ul public.
                </span>
              </>
            ) : resolvedPublishMode === "exact" ? (
              <>
                <MapPin size={12} className="text-brand-gold shrink-0" />
                <span>
                  {readOnly
                    ? `Pe pagina publică se afișează poziția exactă, zona centrată pe locație (~${formatRadiusLabel(liveApproxRadius)}) și datele Map Editor din jurul acesteia.`
                    : `Localizare exactă (~${formatRadiusLabel(liveApproxRadius)}): zona este centrată automat pe pin (poți ajusta raza din margine) și se folosesc automat datele din Map Editor din jurul locației.`}
                </span>
              </>
            ) : (
              <>
                <Globe size={12} className="text-brand-navy shrink-0" />
                <span>
                  {readOnly
                    ? `Pe portaluri se va publica zona aproximativă (~${formatRadiusLabel(liveApproxRadius)}), fără număr de stradă/bloc.`
                    : `Zonă aproximativă (~${formatRadiusLabel(liveApproxRadius)}): poți muta pinul și cercul separat (trage de interior) sau poți redimensiona raza trăgând de marginea cercului.`}
                </span>
              </>
            )}
          </div>
        )}
      </div>
    );
  }
);
OsmLocationMapPicker.displayName = "OsmLocationMapPicker";
