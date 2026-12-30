import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bus, Compass, Loader2, Map as MapIcon, MapPin, Satellite, ShieldCheck } from "lucide-react";
import { getActiveBrandColors } from "../../../core/tenancy/svc_brand-theme";
import {
  MAP_CONTROL_ICON_SIZE,
  MolMapZoomControls,
  getMapControlResponsiveBtnClass,
} from "../../molecules/common/mol_map-overlay-controls";
import {
  CARTIER_CATEGORY_META,
  TRANSPORT_CATEGORY_META,
  getCityCenterCoords,
  type GeoPoiCategory,
  type PublicMapEditorOverlayData,
  type PublicMapPoiPoint,
} from "../../../core/geo/typ_h3-grid";
import {
  APPROXIMATE_LOCATION_RADIUS_METERS,
  clampApproximateRadius,
} from "../../../utils/locationPrivacyUtils";

export interface PublicShareLocationPayload {
  mode: "exact" | "approximate" | "none";
  lat?: number;
  lng?: number;
  radiusMeters?: number;
  h3CenterCell?: string;
  h3KRings?: number;
  strada?: string;
  numar?: string;
}

interface OrgPropertyPublicMapProps {
  publicLocation: PublicShareLocationPayload;
  zoneLabel?: string;
  cityLabel?: string;
  /** Present ONLY when the agent used Map Editor data (or exact mode) — never for manual-only entries */
  mapEditorData?: PublicMapEditorOverlayData | null;
}

const TRANSPORT_META_BY_ID = new Map(TRANSPORT_CATEGORY_META.map((m) => [m.id, m]));
const CARTIER_META_BY_ID = new Map(CARTIER_CATEGORY_META.map((m) => [m.id, m]));

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getCategoryStyle(poi: PublicMapPoiPoint): { label: string; color: string } {
  if (poi.kind === "transport") {
    const meta = TRANSPORT_META_BY_ID.get(poi.category as any);
    return { label: meta?.label || "Transport", color: meta?.color || "#1d4ed8" };
  }
  const meta = CARTIER_META_BY_ID.get(poi.category as any);
  return { label: meta?.label || "Punct de interes", color: meta?.color || "#2563eb" };
}

function formatRadiusLabel(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}

export const OrgPropertyPublicMap: React.FC<OrgPropertyPublicMapProps> = React.memo(
  ({ publicLocation, zoneLabel, cityLabel, mapEditorData }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<any>(null);
    const streetLayerRef = useRef<any>(null);
    const satelliteLayerRef = useRef<any>(null);
    const satelliteLabelsLayerRef = useRef<any>(null);
    const overlayGroupRef = useRef<any>(null);
    const leafletRef = useRef<any>(null);
    const [mapReady, setMapReady] = useState(false);
    const [mapStyle, setMapStyle] = useState<"street" | "satellite">("street");

    const isNeighborhoodOnly = publicLocation.mode === "none";
    const resolvedCircleRadius = clampApproximateRadius(
      publicLocation.radiusMeters ?? APPROXIMATE_LOCATION_RADIUS_METERS
    );

    // Resolve safe map center coordinates:
    // - exact: exact property pin (area circle centered directly on this pin)
    // - approximate: anonymized approximate area center (NO exact pin)
    // - none: neighborhood centroid (from publicLocation / Map Editor centroid / city fallback — NO pin, NO circle)
    const { centerLat, centerLng, hasCoords } = useMemo(() => {
      const rawLat = Number(publicLocation.lat);
      const rawLng = Number(publicLocation.lng);
      if (Number.isFinite(rawLat) && Number.isFinite(rawLng) && (rawLat !== 0 || rawLng !== 0)) {
        return { centerLat: rawLat, centerLng: rawLng, hasCoords: true };
      }
      if (isNeighborhoodOnly) {
        const nb = mapEditorData?.neighborhoodCenter;
        if (nb && Number.isFinite(nb.lat) && Number.isFinite(nb.lng) && (nb.lat !== 0 || nb.lng !== 0)) {
          return { centerLat: nb.lat, centerLng: nb.lng, hasCoords: true };
        }
        const fallbackCity = cityLabel || mapEditorData?.cityName || "";
        if (fallbackCity || zoneLabel) {
          const fallbackCenter = getCityCenterCoords(fallbackCity || "București");
          return { centerLat: fallbackCenter.lat, centerLng: fallbackCenter.lng, hasCoords: true };
        }
      }
      return { centerLat: NaN, centerLng: NaN, hasCoords: false };
    }, [
      publicLocation.lat,
      publicLocation.lng,
      isNeighborhoodOnly,
      mapEditorData?.neighborhoodCenter,
      mapEditorData?.cityName,
      cityLabel,
      zoneLabel,
    ]);

    // Only activate Map Editor Transport & Cartier layers when Map Editor data was imported/resolved
    const importedTransport = useMemo<PublicMapPoiPoint[]>(
      () =>
        mapEditorData?.imported === true && Array.isArray(mapEditorData.transport)
          ? mapEditorData.transport
          : [],
      [mapEditorData]
    );
    const importedCartier = useMemo<PublicMapPoiPoint[]>(
      () =>
        mapEditorData?.imported === true && Array.isArray(mapEditorData.cartier)
          ? mapEditorData.cartier
          : [],
      [mapEditorData]
    );
    const hasMapEditorLayers =
      mapEditorData?.imported === true &&
      (importedTransport.length > 0 || importedCartier.length > 0);

    const transportCategoryCounts = useMemo(() => {
      const counts = new Map<string, number>();
      for (const pt of importedTransport) {
        counts.set(pt.category, (counts.get(pt.category) || 0) + 1);
      }
      return TRANSPORT_CATEGORY_META.filter((m) => (counts.get(m.id) || 0) > 0).map((m) => ({
        ...m,
        count: counts.get(m.id) || 0,
      }));
    }, [importedTransport]);

    const cartierCategoryCounts = useMemo(() => {
      const counts = new Map<string, number>();
      for (const pt of importedCartier) {
        counts.set(pt.category, (counts.get(pt.category) || 0) + 1);
      }
      return CARTIER_CATEGORY_META.filter((m) => (counts.get(m.id) || 0) > 0).map((m) => ({
        ...m,
        count: counts.get(m.id) || 0,
      }));
    }, [importedCartier]);

    const [activeCategories, setActiveCategories] = useState<Set<GeoPoiCategory>>(() => {
      const initial = new Set<GeoPoiCategory>();
      for (const pt of importedTransport) initial.add(pt.category);
      for (const pt of importedCartier) initial.add(pt.category);
      return initial;
    });

    // Keep active categories synced when mapEditorData changes (e.g. route change or server enrichment)
    useEffect(() => {
      const next = new Set<GeoPoiCategory>();
      for (const pt of importedTransport) next.add(pt.category);
      for (const pt of importedCartier) next.add(pt.category);
      setActiveCategories(next);
    }, [importedTransport, importedCartier]);

    const toggleCategory = (cat: GeoPoiCategory) => {
      setActiveCategories((prev) => {
        const next = new Set(prev);
        if (next.has(cat)) next.delete(cat);
        else next.add(cat);
        return next;
      });
    };

    const toggleGroup = (cats: GeoPoiCategory[]) => {
      if (cats.length === 0) return;
      setActiveCategories((prev) => {
        const allActive = cats.every((c) => prev.has(c));
        const next = new Set(prev);
        for (const c of cats) {
          if (allActive) next.delete(c);
          else next.add(c);
        }
        return next;
      });
    };

    useEffect(() => {
      if (!hasCoords) return;
      let cancelled = false;

      async function init() {
        const [LModule] = await Promise.all([
          import("leaflet"),
          import("leaflet/dist/leaflet.css"),
        ]);
        if (cancelled || !containerRef.current) return;
        const L = LModule.default || LModule;
        leafletRef.current = L;

        const initialZoom =
          publicLocation.mode === "exact"
            ? 16
            : publicLocation.mode === "approximate"
              ? 15
              : 14;

        const map = L.map(containerRef.current, {
          center: [centerLat, centerLng],
          zoom: initialZoom,
          scrollWheelZoom: false,
          attributionControl: false,
          zoomControl: false,
        });
        mapRef.current = map;

        const streetLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
        });
        const satelliteLayer = L.tileLayer(
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          { maxZoom: 19 }
        );
        const satelliteLabelsLayer = L.tileLayer(
          "https://{s}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png",
          { subdomains: "abcd", maxZoom: 19, opacity: 0.92 }
        );

        streetLayerRef.current = streetLayer;
        satelliteLayerRef.current = satelliteLayer;
        satelliteLabelsLayerRef.current = satelliteLabelsLayer;
        streetLayer.addTo(map);

        // Same metric scale bar as in agent property details (OsmLocationMapPicker)
        L.control.scale({ metric: true, imperial: false, position: "bottomleft", maxWidth: 120 }).addTo(map);

        const brand = getActiveBrandColors();

        // Render the exact same dashed circle graphic as in agent property details (NO hexagons).
        // - approximate: circle only at approximate area center (never shows exact pin)
        // - exact: circle centered directly on exact property location PLUS the exact pin marker
        // - none: centered on neighborhood with NO pin and NO circle
        if (publicLocation.mode === "exact" || publicLocation.mode === "approximate") {
          const areaCircle = L.circle([centerLat, centerLng], {
            radius: resolvedCircleRadius,
            color: brand.primary,
            weight: 1.5,
            dashArray: "5 5",
            fillColor: brand.accent,
            fillOpacity: 0.16,
            interactive: false,
          }).addTo(map);

          try {
            map.fitBounds(areaCircle.getBounds(), { padding: [28, 28], maxZoom: 16 });
          } catch {
            // Keep initial zoom fallback
          }
        }

        if (publicLocation.mode === "exact") {
          const pinIcon = L.divIcon({
            className: "brokr-osm-pin-wrapper",
            html: `<div style="position:relative;width:30px;height:38px;display:flex;align-items:center;justify-content:center;">
              <svg width="30" height="38" viewBox="0 0 30 38" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 5px rgba(var(--brand-primary-rgb, 5, 29, 53), 0.35));">
                <path d="M15 1C7.268 1 1 7.268 1 15C1 24.5 15 37 15 37C15 37 29 24.5 29 15C29 7.268 22.732 1 15 1Z" fill="var(--color-primary, ${brand.primary})" stroke="#FFFFFF" stroke-width="2"/>
                <circle cx="15" cy="14.5" r="5" fill="#FFFFFF"/>
              </svg>
            </div>`,
            iconSize: [30, 38],
            iconAnchor: [15, 37],
          });
          L.marker([centerLat, centerLng], {
            icon: pinIcon,
            interactive: false,
            zIndexOffset: 500,
          }).addTo(map);
        }

        overlayGroupRef.current = L.layerGroup().addTo(map);
        setMapReady(true);
      }

      void init();
      return () => {
        cancelled = true;
        setMapReady(false);
        overlayGroupRef.current = null;
        streetLayerRef.current = null;
        satelliteLayerRef.current = null;
        satelliteLabelsLayerRef.current = null;
        if (mapRef.current) {
          mapRef.current.remove();
          mapRef.current = null;
        }
      };
    }, [hasCoords, centerLat, centerLng, publicLocation.mode, resolvedCircleRadius]);

    // Toggle Street vs Hybrid Satellite (same layers as agent OsmLocationMapPicker)
    useEffect(() => {
      if (!mapReady || !mapRef.current) return;
      const map = mapRef.current;
      const street = streetLayerRef.current;
      const sat = satelliteLayerRef.current;
      const satLabels = satelliteLabelsLayerRef.current;
      if (!street || !sat || !satLabels) return;

      if (mapStyle === "satellite") {
        if (map.hasLayer(street)) map.removeLayer(street);
        if (!map.hasLayer(sat)) sat.addTo(map);
        if (!map.hasLayer(satLabels)) satLabels.addTo(map);
        sat.bringToBack?.();
      } else {
        if (map.hasLayer(sat)) map.removeLayer(sat);
        if (map.hasLayer(satLabels)) map.removeLayer(satLabels);
        if (!map.hasLayer(street)) street.addTo(map);
        street.bringToBack?.();
      }
    }, [mapStyle, mapReady]);

    // Sync Map Editor Transport & Cartier POI markers using the exact same L.circleMarker style as Map Editor
    useEffect(() => {
      if (!mapReady || !overlayGroupRef.current || !leafletRef.current) return;
      const L = leafletRef.current;
      const group = overlayGroupRef.current;
      group.clearLayers();

      if (!hasMapEditorLayers) return;

      const allPoints: PublicMapPoiPoint[] = [...importedCartier, ...importedTransport];
      for (const pt of allPoints) {
        if (!activeCategories.has(pt.category)) continue;
        const { label, color } = getCategoryStyle(pt);
        const isTransport = pt.kind === "transport";
        const markerRadius =
          pt.category === "metrou" || pt.category === "aeroport"
            ? 6
            : isTransport
              ? 4.5
              : 4;

        const linesHtml =
          isTransport && Array.isArray(pt.lines) && pt.lines.length > 0
            ? `<div style="margin-top:2px;font-size:10px;color:#475569;">Linii: <strong>${escapeHtml(pt.lines.join(", "))}</strong></div>`
            : "";

        const tooltipHtml = `<div style="font-family:Inter,sans-serif;min-width:116px;">
          <div style="font-size:10px;font-weight:700;color:${color};text-transform:uppercase;letter-spacing:0.02em;">${escapeHtml(label)}</div>
          <div style="font-size:12px;font-weight:600;color:#0f172a;margin-top:1px;">${escapeHtml(pt.name)}</div>
          ${linesHtml}
        </div>`;

        L.circleMarker([pt.lat, pt.lng], {
          radius: markerRadius,
          color: "#ffffff",
          weight: 1.4,
          fillColor: color,
          fillOpacity: 0.92,
          interactive: true,
        })
          .bindTooltip(tooltipHtml, { direction: "top", offset: [0, -6], opacity: 0.96 })
          .bindPopup(tooltipHtml)
          .addTo(group);
      }
    }, [mapReady, hasMapEditorLayers, importedTransport, importedCartier, activeCategories]);

    if (!hasCoords) return null;

    const exactAddressLine =
      publicLocation.mode === "exact"
        ? [publicLocation.strada, publicLocation.numar].filter(Boolean).join(" ")
        : "";
    const resolvedZoneText =
      zoneLabel || mapEditorData?.zoneName || cityLabel || mapEditorData?.cityName || "";

    const allTransportCats = transportCategoryCounts.map((c) => c.id);
    const allCartierCats = cartierCategoryCounts.map((c) => c.id);
    const allTransportActive =
      allTransportCats.length > 0 && allTransportCats.every((c) => activeCategories.has(c));
    const allCartierActive =
      allCartierCats.length > 0 && allCartierCats.every((c) => activeCategories.has(c));

    return (
      <div className="space-y-3">
        {hasMapEditorLayers && (
          <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-3 space-y-2.5">
            {transportCategoryCounts.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(allTransportCats)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 sm:px-2.5 sm:py-1 rounded-md text-[13px] sm:text-[11px] font-semibold border transition-colors cursor-pointer ${
                    allTransportActive
                      ? "bg-brand-navy text-white border-brand-navy"
                      : "bg-white text-gray-700 border-gray-200 hover:bg-gray-100"
                  }`}
                >
                  <Bus size={12} />
                  <span>Transport</span>
                </button>
                {transportCategoryCounts.map((cat) => {
                  const active = activeCategories.has(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => toggleCategory(cat.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-2 sm:px-2 sm:py-1 rounded-md text-[13px] sm:text-[11px] font-medium border transition-colors cursor-pointer ${
                        active
                          ? "bg-white text-gray-900 border-gray-300 shadow-2xs"
                          : "bg-gray-100/70 text-gray-400 border-gray-200 hover:text-gray-600"
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white shadow-2xs"
                        style={{ backgroundColor: active ? cat.color : "#cbd5e1" }}
                      />
                      <span>{cat.label}</span>
                      <span className="text-[12px] sm:text-[10px] text-gray-400">({cat.count})</span>
                    </button>
                  );
                })}
              </div>
            )}

            {cartierCategoryCounts.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(allCartierCats)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 sm:px-2.5 sm:py-1 rounded-md text-[13px] sm:text-[11px] font-semibold border transition-colors cursor-pointer ${
                    allCartierActive
                      ? "bg-brand-navy text-white border-brand-navy"
                      : "bg-white text-gray-700 border-gray-200 hover:bg-gray-100"
                  }`}
                >
                  <Compass size={12} />
                  <span>Cartier</span>
                </button>
                {cartierCategoryCounts.map((cat) => {
                  const active = activeCategories.has(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => toggleCategory(cat.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-2 sm:px-2 sm:py-1 rounded-md text-[13px] sm:text-[11px] font-medium border transition-colors cursor-pointer ${
                        active
                          ? "bg-white text-gray-900 border-gray-300 shadow-2xs"
                          : "bg-gray-100/70 text-gray-400 border-gray-200 hover:text-gray-600"
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white shadow-2xs"
                        style={{ backgroundColor: active ? cat.color : "#cbd5e1" }}
                      />
                      <span>{cat.label}</span>
                      <span className="text-[12px] sm:text-[10px] text-gray-400">({cat.count})</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="relative w-full h-[310px] sm:h-[360px] rounded-lg border border-gray-200 overflow-hidden bg-gray-50">
          <div ref={containerRef} className="w-full h-full z-0" />
          {!mapReady && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-[13px] sm:text-xs text-gray-500 bg-gray-50">
              <Loader2 size={14} className="animate-spin text-brand-gold" />
              <span>Se încarcă harta...</span>
            </div>
          )}
          {mapReady && (
            <MolMapZoomControls
              onZoomIn={() => mapRef.current?.zoomIn()}
              onZoomOut={() => mapRef.current?.zoomOut()}
              className="top-2.5 left-2.5 z-[400]"
            />
          )}
          {mapReady && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              className="absolute top-2.5 right-2.5 z-[400] flex items-center gap-1.5"
            >
              <button
                type="button"
                onClick={() => setMapStyle("street")}
                className={getMapControlResponsiveBtnClass(mapStyle === "street")}
                title="Vedere hartă rutieră"
                aria-label="Vedere hartă rutieră"
              >
                <MapIcon size={MAP_CONTROL_ICON_SIZE} />
                <span className="hidden sm:inline">Hartă</span>
              </button>
              <button
                type="button"
                onClick={() => setMapStyle("satellite")}
                className={getMapControlResponsiveBtnClass(mapStyle === "satellite")}
                title="Vedere satelit cu etichete străzi"
                aria-label="Vedere satelit cu etichete străzi"
              >
                <Satellite size={MAP_CONTROL_ICON_SIZE} />
                <span className="hidden sm:inline">Satelit</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] sm:text-[11px] text-gray-600">
          {publicLocation.mode === "exact" ? (
            <div className="inline-flex items-center gap-1.5">
              <MapPin size={13} className="text-brand-gold shrink-0" />
              <span>
                Localizare exactă (~{formatRadiusLabel(resolvedCircleRadius)})
                {exactAddressLine ? `: ${exactAddressLine}` : resolvedZoneText ? ` · ${resolvedZoneText}` : ""}
              </span>
            </div>
          ) : publicLocation.mode === "approximate" ? (
            <div className="inline-flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-brand-navy shrink-0" />
              <span>
                Zonă aproximativă (~{formatRadiusLabel(resolvedCircleRadius)})
                {resolvedZoneText ? ` · ${resolvedZoneText}` : ""} — adresa exactă este disponibilă la vizionare.
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5">
              <Compass size={13} className="text-brand-navy shrink-0" />
              <span>
                Cartier / Zonă{resolvedZoneText ? `: ${resolvedZoneText}` : ""} — localizarea exactă este disponibilă la vizionare.
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }
);

OrgPropertyPublicMap.displayName = "OrgPropertyPublicMap";
