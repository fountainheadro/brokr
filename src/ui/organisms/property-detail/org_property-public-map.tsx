import React, { useEffect, useRef, useState } from "react";
import { Layers, Loader2, MapPin, ShieldCheck } from "lucide-react";
import { getActiveBrandColors } from "../../../core/tenancy/svc_brand-theme";
import {
  buildPublicH3PrivacyCluster,
  getBaseCellBoundary,
  isValidBaseCell,
} from "../../../core/geo/utl_h3-engine";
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
}

export const OrgPropertyPublicMap: React.FC<OrgPropertyPublicMapProps> = React.memo(
  ({ publicLocation, zoneLabel }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<any>(null);
    const tileLayerRef = useRef<any>(null);
    const leafletRef = useRef<any>(null);
    const [mapReady, setMapReady] = useState(false);
    const [mapStyle, setMapStyle] = useState<"street" | "satellite">("street");

    const lat = Number(publicLocation.lat);
    const lng = Number(publicLocation.lng);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);

    useEffect(() => {
      if (!hasCoords || publicLocation.mode === "none") return;
      let cancelled = false;

      async function init() {
        const [LModule] = await Promise.all([
          import("leaflet"),
          import("leaflet/dist/leaflet.css"),
        ]);
        if (cancelled || !containerRef.current) return;
        const L = LModule.default || LModule;
        leafletRef.current = L;

        const map = L.map(containerRef.current, {
          center: [lat, lng],
          zoom: publicLocation.mode === "exact" ? 16 : 15,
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
          L.marker([lat, lng], { icon: pinIcon, interactive: false }).addTo(map);
        } else {
          // Render anonymized H3 Res 10 hexagonal privacy cluster on the exact same fixed base grid
          const clusterCells =
            publicLocation.h3CenterCell && isValidBaseCell(publicLocation.h3CenterCell)
              ? gridDisk(
                  publicLocation.h3CenterCell,
                  Math.max(1, Math.min(6, Math.round(Number(publicLocation.h3KRings ?? 2))))
                )
              : buildPublicH3PrivacyCluster(lat, lng, publicLocation.radiusMeters ?? 260).cells;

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

        setMapReady(true);
      }

      void init();
      return () => {
        cancelled = true;
        if (mapRef.current) {
          mapRef.current.remove();
          mapRef.current = null;
        }
      };
    }, [
      hasCoords,
      lat,
      lng,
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
    }, [mapStyle, mapReady]);

    if (!hasCoords || publicLocation.mode === "none") return null;

    const exactAddressLine =
      publicLocation.mode === "exact"
        ? [publicLocation.strada, publicLocation.numar].filter(Boolean).join(" ")
        : "";

    return (
      <div className="space-y-2.5">
        <div className="relative w-full h-[290px] sm:h-[330px] rounded-lg border border-gray-200 overflow-hidden bg-gray-50">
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
                {exactAddressLine ? `: ${exactAddressLine}` : zoneLabel ? ` · ${zoneLabel}` : ""}
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-brand-navy shrink-0" />
              <span>
                Zonă aproximativă (~{Math.round(publicLocation.radiusMeters || 260)} m)
                {zoneLabel ? ` · ${zoneLabel}` : ""} — adresa exactă este disponibilă la vizionare.
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }
);

OrgPropertyPublicMap.displayName = "OrgPropertyPublicMap";
