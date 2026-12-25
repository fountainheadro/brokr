import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bus, Compass, Layers, Loader2, MapPin, ShieldCheck } from "lucide-react";
import { getActiveBrandColors } from "../../../core/tenancy/svc_brand-theme";
import {
  buildPublicH3PrivacyCluster,
  getBaseCellBoundary,
  isValidBaseCell,
} from "../../../core/geo/utl_h3-engine";
import {
  CARTIER_CATEGORY_META,
  TRANSPORT_CATEGORY_META,
  getCityCenterCoords,
  type GeoPoiCategory,
  type PublicMapEditorOverlayData,
  type PublicMapPoiPoint,
} from "../../../core/geo/typ_h3-grid";
import { gridDisk } from "h3-js";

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
  /** Present ONLY when the agent imported data from Map Editor (never for manual-only entries) */
  mapEditorData?: PublicMapEditorOverlayData | null;
}

const TRANSPORT_META_BY_ID = new Map(TRANSPORT_CATEGORY_META.map((m) => [m.id, m]));
const CARTIER_META_BY_ID = new Map(CARTIER_CATEGORY_META.map((m) => [m.id, m]));

const TRANSPORT_SHORT_CODE: Record<string, string> = {
  metrou: "M",
  tramvaie: "T",
  autobuze: "A",
  troleibuze: "Tr",
  tren: "G",
  aeroport: "✈",
};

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

export const OrgPropertyPublicMap: React.FC<OrgPropertyPublicMapProps> = React.memo(
  ({ publicLocation, zoneLabel, cityLabel, mapEditorData }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<any>(null);
    const tileLayerRef = useRef<any>(null);
    const overlayGroupRef = useRef<any>(null);
    const leafletRef = useRef<any>(null);
    const [mapReady, setMapReady] = useState(false);
    const [mapStyle, setMapStyle] = useState<"street" | "satellite">("street");

    const isNeighborhoodOnly = publicLocation.mode === "none";

    // Resolve safe map center coordinates:
    // - exact: exact property pin
    // - approximate: anonymized approximate area center
    // - none: neighborhood centroid (from publicLocation / Map Editor centroid / city fallback — NEVER exact property coords)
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

    // Only activate Map Editor Transport & Cartier layers if the agent explicitly imported Map Editor data
    const importedTransport = useMemo<PublicMapPoiPoint[]>(
      () => (mapEditorData?.imported === true && Array.isArray(mapEditorData.transport) ? mapEditorData.transport : []),
      [mapEditorData]
    );
    const importedCartier = useMemo<PublicMapPoiPoint[]>(
      () => (mapEditorData?.imported === true && Array.isArray(mapEditorData.cartier) ? mapEditorData.cartier : []),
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

    // Keep default active categories synced if mapEditorData changes (e.g. route change between properties)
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
          zoomControl: true,
        });
        mapRef.current = map;

        tileLayerRef.current = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
        }).addTo(map);

        const brand = getActiveBrandColors();

        if (publicLocation.mode === "exact") {
          const pinIcon = L.divIcon({
            className: "brokr-public-exact-pin",
            html: `<div style="width:28px;height:36px;display:flex;align-items:center;justify-content:center;">
              <svg width="28" height="36" viewBox="0 0 30 38" fill="none">
                <path d="M15 1C7.268 1 1 7.268 1 15C1 24.5 15 37 15 37C15 37 29 24.5 29 15C29 7.268 22.732 1 15 1Z" fill="${brand.primary}" stroke="#FFFFFF" stroke-width="2"/>
                <circle cx="15" cy="14.5" r="5" fill="#FFFFFF"/>
              </svg>
            </div>`,
            iconSize: [28, 36],
            iconAnchor: [14, 35],
          });
          L.marker([centerLat, centerLng], { icon: pinIcon, interactive: false, zIndexOffset: 500 }).addTo(map);
        } else if (publicLocation.mode === "approximate") {
          // Render anonymized H3 Res 10 hexagonal privacy cluster on the exact same fixed base grid
          const clusterCells =
            publicLocation.h3CenterCell && isValidBaseCell(publicLocation.h3CenterCell)
              ? gridDisk(
                  publicLocation.h3CenterCell,
                  Math.max(1, Math.min(6, Math.round(Number(publicLocation.h3KRings ?? 2))))
                )
              : buildPublicH3PrivacyCluster(centerLat, centerLng, publicLocation.radiusMeters ?? 260).cells;

          const boundsCoords: Array<[number, number]> = [];
          for (const cellId of clusterCells) {
            const boundary = getBaseCellBoundary(cellId);
            boundsCoords.push(...boundary);
            L.polygon(boundary, {
              color: brand.primary,
              weight: 1,
              opacity: 0.45,
              fillColor: brand.accent,
              fillOpacity: 0.24,
              interactive: false,
            }).addTo(map);
          }
          if (boundsCoords.length > 0) {
            map.fitBounds(L.latLngBounds(boundsCoords), { padding: [26, 26], maxZoom: 16 });
          }
        }
        // mode === "none": intentionally centered on neighborhood with NO pin and NO exact area circle

        overlayGroupRef.current = L.layerGroup().addTo(map);
        setMapReady(true);
      }

      void init();
      return () => {
        cancelled = true;
        setMapReady(false);
        overlayGroupRef.current = null;
        if (mapRef.current) {
          mapRef.current.remove();
          mapRef.current = null;
        }
      };
    }, [
      hasCoords,
      centerLat,
      centerLng,
      publicLocation.mode,
      publicLocation.radiusMeters,
      publicLocation.h3CenterCell,
      publicLocation.h3KRings,
    ]);

    useEffect(() => {
      if (!mapReady || !mapRef.current || !leafletRef.current) return;
      const L = leafletRef.current;
      if (tileLayerRef.current) mapRef.current.removeLayer(tileLayerRef.current);
      const url =
        mapStyle === "satellite"
          ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
          : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
      tileLayerRef.current = L.tileLayer(url, { maxZoom: 19 }).addTo(mapRef.current);
      if (tileLayerRef.current.bringToBack) {
        tileLayerRef.current.bringToBack();
      }
    }, [mapStyle, mapReady]);

    // Sync Map Editor Transport & Cartier POI layers onto the Leaflet overlay group
    useEffect(() => {
      if (!mapReady || !overlayGroupRef.current || !leafletRef.current) return;
      const L = leafletRef.current;
      const group = overlayGroupRef.current;
      group.clearLayers();

      if (!hasMapEditorLayers) return;

      const allPoints: PublicMapPoiPoint[] = [...importedTransport, ...importedCartier];
      for (const pt of allPoints) {
        if (!activeCategories.has(pt.category)) continue;
        const { label, color } = getCategoryStyle(pt);
        const isTransport = pt.kind === "transport";
        const shortCode = isTransport ? TRANSPORT_SHORT_CODE[pt.category] || "T" : "";

        const icon = isTransport
          ? L.divIcon({
              className: "brokr-public-transport-marker",
              html: `<div style="width:22px;height:22px;border-radius:6px;background:${color};border:2px solid #ffffff;box-shadow:0 1px 4px rgba(15,23,42,0.35);color:#ffffff;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;line-height:1;">${escapeHtml(shortCode)}</div>`,
              iconSize: [22, 22],
              iconAnchor: [11, 11],
            })
          : L.divIcon({
              className: "brokr-public-poi-marker",
              html: `<div style="width:14px;height:14px;border-radius:9999px;background:${color};border:2px solid #ffffff;box-shadow:0 1px 3px rgba(15,23,42,0.35);"></div>`,
              iconSize: [14, 14],
              iconAnchor: [7, 7],
            });

        const linesHtml =
          isTransport && Array.isArray(pt.lines) && pt.lines.length > 0
            ? `<div style="margin-top:2px;font-size:10px;color:#475569;">Linii: <strong>${escapeHtml(pt.lines.join(", "))}</strong></div>`
            : "";

        const popupHtml = `<div style="font-family:Inter,sans-serif;min-width:120px;">
          <div style="font-size:10px;font-weight:700;color:${color};text-transform:uppercase;letter-spacing:0.02em;">${escapeHtml(label)}</div>
          <div style="font-size:12px;font-weight:600;color:#0f172a;margin-top:1px;">${escapeHtml(pt.name)}</div>
          ${linesHtml}
        </div>`;

        L.marker([pt.lat, pt.lng], { icon })
          .bindTooltip(popupHtml, { direction: "top", offset: [0, -8], opacity: 0.96 })
          .bindPopup(popupHtml)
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
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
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
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                        active
                          ? "bg-white text-gray-900 border-gray-300 shadow-2xs"
                          : "bg-gray-100/70 text-gray-400 border-gray-200 hover:text-gray-600"
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                        style={{ backgroundColor: active ? cat.color : "#cbd5e1" }}
                      />
                      <span>{cat.label}</span>
                      <span className="text-[10px] text-gray-400">({cat.count})</span>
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
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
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
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                        active
                          ? "bg-white text-gray-900 border-gray-300 shadow-2xs"
                          : "bg-gray-100/70 text-gray-400 border-gray-200 hover:text-gray-600"
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: active ? cat.color : "#cbd5e1" }}
                      />
                      <span>{cat.label}</span>
                      <span className="text-[10px] text-gray-400">({cat.count})</span>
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
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-xs text-gray-500 bg-gray-50">
              <Loader2 size={14} className="animate-spin text-brand-gold" />
              <span>Se încarcă harta...</span>
            </div>
          )}
          {mapReady && (
            <button
              type="button"
              onClick={() => setMapStyle((s) => (s === "street" ? "satellite" : "street"))}
              className="absolute top-2.5 right-2.5 z-[400] h-7 px-2.5 rounded-md bg-white/95 border border-gray-200 shadow-sm text-[11px] font-semibold text-brand-navy hover:bg-gray-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Layers size={12} />
              <span>{mapStyle === "street" ? "Satelit" : "Hartă"}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-600">
          {publicLocation.mode === "exact" ? (
            <div className="inline-flex items-center gap-1.5">
              <MapPin size={13} className="text-brand-gold shrink-0" />
              <span>
                Localizare exactă
                {exactAddressLine ? `: ${exactAddressLine}` : resolvedZoneText ? ` · ${resolvedZoneText}` : ""}
              </span>
            </div>
          ) : publicLocation.mode === "approximate" ? (
            <div className="inline-flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-brand-navy shrink-0" />
              <span>
                Zonă aproximativă (~{Math.round(publicLocation.radiusMeters || 260)} m)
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
