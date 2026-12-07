import React, { useEffect, useRef, useState } from "react";
import { useMap, useMapsLibrary } from "@vis.gl/react-google-maps";
import {
  buildMapsAuthHeaders,
  calculateDistance,
  NEARBY_POI_PRIMARY_TYPES,
} from "../../../utils/propertyFormHelpers";

export interface OrgPfMapControllerProps {
  strada?: string;
  numar?: string;
  oras?: string;
  onLocationFound: (pos: { lat: number; lng: number }) => void;
  onUpdate?: (path: string, val: any) => void;
}

export const OrgPfMapController: React.FC<OrgPfMapControllerProps> = React.memo(
  ({ strada, numar, oras, onLocationFound, onUpdate }) => {
    const map = useMap();
    const placesLibrary = useMapsLibrary("places");

    const lastReverseGeocodedRef = useRef<{ strada: string; numar: string } | null>(null);
    const lastCenterRef = useRef<{ lat: number; lng: number } | null>(null);
    const lastFetchedPOICoordsRef = useRef<{ lat: number; lng: number } | null>(null);
    const [centerForPOI, setCenterForPOI] = useState<{ lat: number; lng: number } | null>(null);

    // Forward Geocoding via server-side Google Geocoding REST API proxy
    useEffect(() => {
      if (!map) return;

      const normStrada = (strada || "").trim();
      const normNumar = (numar || "").trim();
      if (!normStrada) return;

      if (
        lastReverseGeocodedRef.current &&
        lastReverseGeocodedRef.current.strada === normStrada &&
        lastReverseGeocodedRef.current.numar === normNumar
      ) {
        return;
      }

      const cityName = oras && oras.trim() !== "" ? oras.trim() : "Bucuresti";
      const queryParts = [normStrada];
      if (normNumar) queryParts.push(normNumar);
      queryParts.push(cityName, "Romania");
      const fullAddress = queryParts.join(", ");

      let cancelled = false;

      const delayDebounceFn = setTimeout(() => {
        const tryGoogleGeocoding = async (
          addressStr: string
        ): Promise<{ lat: number; lng: number } | null> => {
          try {
            const headers = await buildMapsAuthHeaders();
            const res = await fetch(`/api/maps/geocode?address=${encodeURIComponent(addressStr)}`, {
              headers,
            });
            if (!res.ok) return null;
            const payload = await res.json();
            const loc = payload?.data?.location;
            if (loc && typeof loc.lat === "number" && typeof loc.lng === "number") {
              return { lat: loc.lat, lng: loc.lng };
            }
          } catch (err) {
            console.error("Google Geocoding proxy error:", err);
          }
          return null;
        };

        const runGeocoding = async () => {
          let pos = await tryGoogleGeocoding(fullAddress);
          if (!pos && normNumar && !cancelled) {
            const fallbackAddress = [normStrada, cityName, "Romania"].join(", ");
            pos = await tryGoogleGeocoding(fallbackAddress);
          }
          if (cancelled) return;

          if (pos) {
            lastCenterRef.current = pos;
            onLocationFound(pos);
            setCenterForPOI(pos);
            map.panTo(pos);
            map.setZoom(16);
          } else {
            console.warn(`Google Geocoding was unable to find address: "${fullAddress}"`);
          }
        };

        void runGeocoding();
      }, 800);

      return () => {
        cancelled = true;
        clearTimeout(delayDebounceFn);
      };
    }, [strada, numar, oras, map]);

    // Reverse Geocoding via server-side Google Geocoding REST API proxy
    useEffect(() => {
      if (!map) return;

      const listener = map.addListener("idle", () => {
        const center = map.getCenter();
        if (!center) return;

        const lat = center.lat();
        const lng = center.lng();

        if (lastCenterRef.current) {
          const dLat = Math.abs(lastCenterRef.current.lat - lat);
          const dLng = Math.abs(lastCenterRef.current.lng - lng);
          if (dLat < 0.0001 && dLng < 0.0001) return;
        }

        const pos = { lat, lng };
        lastCenterRef.current = pos;
        onLocationFound(pos);
        setCenterForPOI(pos);

        const runReverseGeocoding = async () => {
          try {
            const headers = await buildMapsAuthHeaders();
            const res = await fetch(
              `/api/maps/reverse-geocode?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`,
              { headers }
            );
            if (!res.ok) return;
            const payload = await res.json();
            const foundStrada = String(payload?.data?.strada || "").trim();
            const foundNumar = String(payload?.data?.numar || "").trim();
            if (foundStrada) {
              lastReverseGeocodedRef.current = { strada: foundStrada, numar: foundNumar };
              onUpdate?.("crmData.detaliiGenerale.localizare.strada", foundStrada);
              onUpdate?.("crmData.detaliiGenerale.localizare.numar", foundNumar);
            }
          } catch (err) {
            console.error("Google Reverse Geocoding proxy error:", err);
          }
        };

        void runReverseGeocoding();
      });

      return () => {
        listener.remove();
      };
    }, [map, onUpdate, onLocationFound]);

    // Nearby Points of Interest via Google Places API (New)
    useEffect(() => {
      if (!centerForPOI || !placesLibrary) return;
      const { lat, lng } = centerForPOI;

      if (lastFetchedPOICoordsRef.current) {
        const d = calculateDistance(
          lastFetchedPOICoordsRef.current.lat,
          lastFetchedPOICoordsRef.current.lng,
          lat,
          lng
        );
        if (d < 50) return;
      }

      let cancelled = false;

      const delayTimer = setTimeout(async () => {
        lastFetchedPOICoordsRef.current = { lat, lng };
        try {
          const { places } = await placesLibrary.Place.searchNearby({
            fields: ["displayName", "location"],
            locationRestriction: {
              center: { lat, lng },
              radius: 1500,
            },
            includedPrimaryTypes: NEARBY_POI_PRIMARY_TYPES,
            maxResultCount: 10,
            rankPreference: placesLibrary.SearchNearbyRankPreference.DISTANCE,
          });

          if (cancelled || !Array.isArray(places) || places.length === 0) return;

          const seenNames = new Set<string>();
          const uniquePOIs: string[] = [];

          for (const place of places) {
            const name = String(place.displayName || "").trim();
            if (!name) continue;
            const norm = name.toLowerCase();
            if (seenNames.has(norm)) continue;
            seenNames.add(norm);
            uniquePOIs.push(name);
            if (uniquePOIs.length >= 5) break;
          }

          if (uniquePOIs.length > 0) {
            onUpdate?.("crmData.detaliiGenerale.localizare.puncteInteres", uniquePOIs);
          }
        } catch (err) {
          console.warn("Google Places Nearby Search error:", err);
        }
      }, 1200);

      return () => {
        cancelled = true;
        clearTimeout(delayTimer);
      };
    }, [centerForPOI, placesLibrary, onUpdate]);

    return null;
  }
);

OrgPfMapController.displayName = "OrgPfMapController";
