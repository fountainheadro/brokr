import { auth } from "../lib/firebase";

const BUILD_TIME_MAPS_API_KEY = (process.env.GOOGLE_MAPS_PLATFORM_KEY || "").trim();
let cachedRuntimeMapsApiKey: string | null =
  BUILD_TIME_MAPS_API_KEY && BUILD_TIME_MAPS_API_KEY !== "YOUR_API_KEY"
    ? BUILD_TIME_MAPS_API_KEY
    : null;
let runtimeMapsApiKeyPromise: Promise<string> | null = null;

export function getCachedRuntimeMapsApiKey(): string {
  return cachedRuntimeMapsApiKey || "";
}

export async function buildMapsAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const idToken = await currentUser.getIdToken();
      headers.Authorization = `Bearer ${idToken}`;
    } catch {
      // proceed without token if unavailable
    }
  }
  return headers;
}

export async function resolveRuntimeGoogleMapsApiKey(): Promise<string> {
  if (cachedRuntimeMapsApiKey) return cachedRuntimeMapsApiKey;
  if (!runtimeMapsApiKeyPromise) {
    runtimeMapsApiKeyPromise = (async () => {
      try {
        const headers = await buildMapsAuthHeaders();
        const res = await fetch("/api/maps/config", { headers });
        if (!res.ok) return "";
        const payload = await res.json();
        const key = String(payload?.data?.apiKey || "").trim();
        if (key && key !== "YOUR_API_KEY") {
          cachedRuntimeMapsApiKey = key;
          return key;
        }
      } catch (err) {
        console.warn("Unable to load Google Maps runtime configuration:", err);
      }
      return "";
    })().finally(() => {
      if (!cachedRuntimeMapsApiKey) {
        runtimeMapsApiKeyPromise = null;
      }
    });
  }
  return runtimeMapsApiKeyPromise;
}

export const DEFAULT_MAP_CENTER = {
  lat: 44.4268,
  lng: 26.1025,
};

export const EMPTY_STRING_ARRAY: string[] = [];

export const NEARBY_POI_PRIMARY_TYPES = [
  "subway_station",
  "transit_station",
  "park",
  "shopping_mall",
  "supermarket",
  "university",
  "school",
  "hospital",
  "museum",
  "tourist_attraction",
  "stadium",
  "restaurant",
];

export const normalizeForMatch = (val: unknown): string =>
  String(val || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

export const isChecked = (list: unknown[] | undefined, label: string): boolean => {
  if (!list || !Array.isArray(list)) return false;
  const normalizedLabel = normalizeForMatch(label);
  return list.some((item) => normalizeForMatch(String(item)) === normalizedLabel);
};

export const toggleInList = (
  list: unknown[] | undefined,
  label: string,
  checked: boolean
): unknown[] => {
  const currentList = Array.isArray(list) ? list : [];
  const normalizedLabel = normalizeForMatch(label);

  if (checked) {
    const exists = currentList.some((item) => normalizeForMatch(String(item)) === normalizedLabel);
    return exists ? currentList : [...currentList, label];
  }
  return currentList.filter((item) => normalizeForMatch(String(item)) !== normalizedLabel);
};

export const calculateDistance = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const R = 6371e3;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
};

export const isCommercialCategory = (categoria?: string, includeOffice = false): boolean => {
  const normalized = normalizeForMatch(categoria || "");
  return (
    normalized.includes("comercial") ||
    normalized.includes("industrial") ||
    normalized.includes("depozitare") ||
    normalized.includes("hale") ||
    (includeOffice && normalized.includes("birou"))
  );
};
