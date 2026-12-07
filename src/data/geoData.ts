/**
 * Compatibility facade for geographic data.
 * Lightweight callers (country/county/city lists, city detection, types) should import directly
 * from `./geoRegions` so they do not pull the heavy transit/surroundings city profiles dictionary.
 * Heavy profile lookups (`getCityGeoProfile`) live in `./geoCityProfiles` (split into `data-geo`).
 */
export {
  ALL_COUNTRIES_RO,
  ROMANIAN_COUNTIES,
  ROMANIAN_CITIES,
  normalizeGeoStr,
  matchRomanianCity,
  detectSelectedCity,
  type CityTransportProfile,
  type CityImprejurimiProfile,
  type CityGeoProfile,
} from "./geoRegions";

export { getCityGeoProfile } from "./geoCityProfiles";
