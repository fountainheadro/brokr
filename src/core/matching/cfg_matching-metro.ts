import { haversineDistanceMeters, type GeoPoint } from "./cfg_matching-geo";

export type BucharestMetroLine = "M1" | "M2" | "M3" | "M4" | "M5";

export interface BucharestMetroStation {
  id: string;
  name: string;
  lat: number;
  lng: number;
  lines: BucharestMetroLine[];
}

export const METRO_LINE_COLORS: Record<BucharestMetroLine, string> = {
  M1: "#CA8A04",
  M2: "#2563EB",
  M3: "#DC2626",
  M4: "#16A34A",
  M5: "#EA580C",
};

/**
 * Curated Bucharest Metro network (M1–M5) coordinates for the Match Radar transit layer
 * and walking-time calculations (average 80m/min walking pace).
 */
export const BUCHAREST_METRO_STATIONS: readonly BucharestMetroStation[] = [
  // M2 (North–South business spine)
  { id: "m_pipera", name: "Pipera", lat: 44.4808, lng: 26.1165, lines: ["M2"] },
  { id: "m_aurel_vlaicu", name: "Aurel Vlaicu", lat: 44.4793, lng: 26.1011, lines: ["M2"] },
  { id: "m_aviatorilor", name: "Aviatorilor", lat: 44.4666, lng: 26.0869, lines: ["M2"] },
  { id: "m_victoriei", name: "Piața Victoriei", lat: 44.4522, lng: 26.0863, lines: ["M1", "M2"] },
  { id: "m_romana", name: "Piața Romană", lat: 44.4469, lng: 26.0972, lines: ["M2"] },
  { id: "m_universitate", name: "Universitate", lat: 44.4357, lng: 26.1025, lines: ["M2"] },
  { id: "m_unirii", name: "Piața Unirii", lat: 44.4271, lng: 26.1036, lines: ["M1", "M2", "M3"] },
  { id: "m_tineretului", name: "Tineretului", lat: 44.4152, lng: 26.1055, lines: ["M2"] },
  { id: "m_eroii_revolutiei", name: "Eroii Revoluției", lat: 44.4041, lng: 26.0968, lines: ["M2"] },
  { id: "m_brancoveanu", name: "C. Brâncoveanu", lat: 44.3987, lng: 26.1095, lines: ["M2"] },
  { id: "m_piata_sudului", name: "Piața Sudului", lat: 44.3926, lng: 26.1225, lines: ["M2"] },
  { id: "m_aparatorii_patriei", name: "Apărătorii Patriei", lat: 44.3797, lng: 26.135, lines: ["M2"] },
  { id: "m_dimitrie_leonida", name: "Dimitrie Leonida", lat: 44.369, lng: 26.1436, lines: ["M2"] },
  { id: "m_berceni", name: "Berceni", lat: 44.3612, lng: 26.1494, lines: ["M2"] },

  // M1 (Ring + East/North)
  { id: "m_dristor", name: "Dristor", lat: 44.4196, lng: 26.1404, lines: ["M1", "M3"] },
  { id: "m_mihai_bravu", name: "Mihai Bravu", lat: 44.4114, lng: 26.1258, lines: ["M1", "M3"] },
  { id: "m_timpuri_noi", name: "Timpuri Noi", lat: 44.4167, lng: 26.1135, lines: ["M1", "M3"] },
  { id: "m_izvor", name: "Izvor", lat: 44.4326, lng: 26.0894, lines: ["M1", "M3"] },
  { id: "m_eroilor", name: "Eroilor", lat: 44.4348, lng: 26.0757, lines: ["M1", "M3", "M5"] },
  { id: "m_grozavesti", name: "Grozăvești", lat: 44.4426, lng: 26.0605, lines: ["M1"] },
  { id: "m_petrache_poenaru", name: "Petrache Poenaru", lat: 44.4455, lng: 26.0472, lines: ["M1"] },
  { id: "m_crangasi", name: "Crângași", lat: 44.4519, lng: 26.0473, lines: ["M1"] },
  { id: "m_basarab", name: "Basarab", lat: 44.4501, lng: 26.0684, lines: ["M1", "M4"] },
  { id: "m_gara_de_nord", name: "Gara de Nord", lat: 44.4472, lng: 26.0754, lines: ["M1", "M4"] },
  { id: "m_stefan_cel_mare", name: "Ștefan cel Mare", lat: 44.4529, lng: 26.1048, lines: ["M1"] },
  { id: "m_obor", name: "Obor", lat: 44.4494, lng: 26.1246, lines: ["M1"] },
  { id: "m_iancului", name: "Piața Iancului", lat: 44.4417, lng: 26.1355, lines: ["M1"] },
  { id: "m_muncii", name: "Piața Muncii", lat: 44.4319, lng: 26.1387, lines: ["M1"] },
  { id: "m_titan", name: "Titan", lat: 44.4253, lng: 26.1628, lines: ["M1"] },
  { id: "m_costin_georgian", name: "Costin Georgian", lat: 44.4357, lng: 26.1684, lines: ["M1"] },
  { id: "m_republica", name: "Republica", lat: 44.4342, lng: 26.1852, lines: ["M1"] },
  { id: "m_pantelimon", name: "Pantelimon", lat: 44.4404, lng: 26.1928, lines: ["M1"] },

  // M3 (West–East)
  { id: "m_preciziei", name: "Preciziei", lat: 44.4307, lng: 25.9912, lines: ["M3"] },
  { id: "m_pacii", name: "Păcii", lat: 44.4337, lng: 26.0044, lines: ["M3"] },
  { id: "m_gorjului", name: "Gorjului", lat: 44.4342, lng: 26.0218, lines: ["M3"] },
  { id: "m_lujerului", name: "Lujerului", lat: 44.4344, lng: 26.0339, lines: ["M3"] },
  { id: "m_politehnica", name: "Politehnica", lat: 44.4357, lng: 26.0545, lines: ["M3"] },
  { id: "m_nicolae_grigorescu", name: "N. Grigorescu", lat: 44.4134, lng: 26.1592, lines: ["M1", "M3"] },
  { id: "m_1_decembrie", name: "1 Decembrie 1918", lat: 44.4112, lng: 26.1731, lines: ["M3"] },
  { id: "m_nicolae_teclu", name: "Nicolae Teclu", lat: 44.4083, lng: 26.1945, lines: ["M3"] },
  { id: "m_anghel_saligny", name: "Anghel Saligny", lat: 44.4057, lng: 26.2088, lines: ["M3"] },

  // M4 (North-West)
  { id: "m_grivita", name: "Grivița", lat: 44.4606, lng: 26.0574, lines: ["M4"] },
  { id: "m_1_mai", name: "1 Mai", lat: 44.4706, lng: 26.0508, lines: ["M4"] },
  { id: "m_jiului", name: "Jiului", lat: 44.481, lng: 26.0448, lines: ["M4"] },
  { id: "m_parc_bazilescu", name: "Parc Bazilescu", lat: 44.4882, lng: 26.0381, lines: ["M4"] },
  { id: "m_laminorului", name: "Laminorului", lat: 44.4961, lng: 26.0355, lines: ["M4"] },
  { id: "m_straulesti", name: "Străulești", lat: 44.5024, lng: 26.0321, lines: ["M4"] },

  // M5 (Drumul Taberei)
  { id: "m_academia_militara", name: "Academia Militară", lat: 44.4281, lng: 26.0631, lines: ["M5"] },
  { id: "m_orizont", name: "Orizont", lat: 44.4258, lng: 26.0512, lines: ["M5"] },
  { id: "m_favorit", name: "Favorit", lat: 44.4242, lng: 26.0419, lines: ["M5"] },
  { id: "m_tudor_vladimirescu", name: "Tudor Vladimirescu", lat: 44.4227, lng: 26.0342, lines: ["M5"] },
  { id: "m_parc_drumul_taberei", name: "Parc Drumul Taberei", lat: 44.4212, lng: 26.0268, lines: ["M5"] },
  { id: "m_romancierilor", name: "Romancierilor", lat: 44.4197, lng: 26.0195, lines: ["M5"] },
  { id: "m_raul_doamnei", name: "Râul Doamnei", lat: 44.4163, lng: 26.0131, lines: ["M5"] },
];

export interface NearestMetroResult {
  station: BucharestMetroStation;
  distanceMeters: number;
  walkMinutes: number;
}

/**
 * Finds the nearest Bucharest Metro station within 2.5 km and estimates walking minutes (~80 m/min).
 * Returns null for locations outside Bucharest/Ilfov metro reach.
 */
export function findNearestMetroStation(point: GeoPoint): NearestMetroResult | null {
  let closest: BucharestMetroStation | null = null;
  let minMeters = Infinity;

  for (const station of BUCHAREST_METRO_STATIONS) {
    const d = haversineDistanceMeters(point, station);
    if (d < minMeters) {
      minMeters = d;
      closest = station;
    }
  }

  if (!closest || minMeters > 2500) return null;
  return {
    station: closest,
    distanceMeters: minMeters,
    walkMinutes: Math.max(1, Math.round(minMeters / 80)),
  };
}
