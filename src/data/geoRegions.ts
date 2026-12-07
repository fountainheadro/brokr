import { ZONA_OPTIONS } from "../constants";

/** Complete list of sovereign countries in Romanian (România first, then alphabetical) */
export const ALL_COUNTRIES_RO: string[] = [
  "România",
  "Afganistan",
  "Africa de Sud",
  "Albania",
  "Algeria",
  "Andorra",
  "Angola",
  "Antigua și Barbuda",
  "Arabia Saudită",
  "Argentina",
  "Armenia",
  "Australia",
  "Austria",
  "Azerbaidjan",
  "Bahamas",
  "Bahrain",
  "Bangladesh",
  "Barbados",
  "Belarus",
  "Belgia",
  "Belize",
  "Benin",
  "Bhutan",
  "Bolivia",
  "Bosnia și Herțegovina",
  "Botswana",
  "Brazilia",
  "Brunei",
  "Bulgaria",
  "Burkina Faso",
  "Burundi",
  "Cambodgia",
  "Camerun",
  "Canada",
  "Capul Verde",
  "Cehia",
  "Chile",
  "China",
  "Ciad",
  "Cipru",
  "Coasta de Fildeș",
  "Columbia",
  "Comore",
  "Congo",
  "Coreea de Nord",
  "Coreea de Sud",
  "Costa Rica",
  "Croația",
  "Cuba",
  "Danemarca",
  "Djibouti",
  "Dominica",
  "Ecuador",
  "Egipt",
  "El Salvador",
  "Elveția",
  "Emiratele Arabe Unite",
  "Eritreea",
  "Estonia",
  "Eswatini",
  "Etiopia",
  "Fiji",
  "Filipine",
  "Finlanda",
  "Franța",
  "Gabon",
  "Gambia",
  "Georgia",
  "Germania",
  "Ghana",
  "Grecia",
  "Grenada",
  "Guatemala",
  "Guineea",
  "Guineea Ecuatorială",
  "Guineea-Bissau",
  "Guyana",
  "Haiti",
  "Honduras",
  "India",
  "Indonezia",
  "Iordania",
  "Irak",
  "Iran",
  "Irlanda",
  "Islanda",
  "Israel",
  "Italia",
  "Jamaica",
  "Japonia",
  "Kazahstan",
  "Kârgâzstan",
  "Kenya",
  "Kiribati",
  "Kuweit",
  "Laos",
  "Lesotho",
  "Letonia",
  "Liban",
  "Liberia",
  "Libia",
  "Liechtenstein",
  "Lituania",
  "Luxemburg",
  "Macedonia de Nord",
  "Madagascar",
  "Malawi",
  "Malaezia",
  "Maldive",
  "Mali",
  "Malta",
  "Marea Britanie",
  "Maroc",
  "Mauritania",
  "Mauritius",
  "Mexic",
  "Micronezia",
  "Moldova",
  "Monaco",
  "Mongolia",
  "Mozambic",
  "Muntenegru",
  "Myanmar",
  "Namibia",
  "Nauru",
  "Nepal",
  "Nicaragua",
  "Niger",
  "Nigeria",
  "Norvegia",
  "Noua Zeelandă",
  "Oman",
  "Olanda (Țările de Jos)",
  "Pakistan",
  "Palau",
  "Palestina",
  "Panama",
  "Papua Noua Guinee",
  "Paraguay",
  "Peru",
  "Polonia",
  "Portugalia",
  "Qatar",
  "Republica Centrafricană",
  "Republica Democrată Congo",
  "Republica Dominicană",
  "Rusia",
  "Rwanda",
  "Samoa",
  "San Marino",
  "São Tomé și Príncipe",
  "Senegal",
  "Serbia",
  "Seychelles",
  "Sfânta Lucia",
  "Sfântul Kitts și Nevis",
  "Sfântul Vincențiu și Grenadinele",
  "Sierra Leone",
  "Singapore",
  "Siria",
  "Slovacia",
  "Slovenia",
  "Insulele Marshall",
  "Insulele Solomon",
  "Somalia",
  "Spania",
  "Sri Lanka",
  "Statele Unite ale Americii",
  "Sudan",
  "Sudanul de Sud",
  "Suedia",
  "Surinam",
  "Tadjikistan",
  "Tanzania",
  "Thailanda",
  "Timorul de Est",
  "Togo",
  "Tonga",
  "Trinidad și Tobago",
  "Tunisia",
  "Turcia",
  "Turkmenistan",
  "Tuvalu",
  "Ucraina",
  "Uganda",
  "Ungaria",
  "Uruguay",
  "Uzbekistan",
  "Vanuatu",
  "Vatican",
  "Venezuela",
  "Vietnam",
  "Yemen",
  "Zambia",
  "Zimbabwe",
];

/** All 42 Romanian counties (București + 41 județe) */
export const ROMANIAN_COUNTIES: string[] = [
  "București",
  "Alba",
  "Arad",
  "Argeș",
  "Bacău",
  "Bihor",
  "Bistrița-Năsăud",
  "Botoșani",
  "Brașov",
  "Brăila",
  "Buzău",
  "Caraș-Severin",
  "Călărași",
  "Cluj",
  "Constanța",
  "Covasna",
  "Dâmbovița",
  "Dolj",
  "Galați",
  "Giurgiu",
  "Gorj",
  "Harghita",
  "Hunedoara",
  "Ialomița",
  "Iași",
  "Ilfov",
  "Maramureș",
  "Mehedinți",
  "Mureș",
  "Neamț",
  "Olt",
  "Prahova",
  "Satu Mare",
  "Sălaj",
  "Sibiu",
  "Suceava",
  "Teleorman",
  "Timiș",
  "Tulcea",
  "Vaslui",
  "Vâlcea",
  "Vrancea",
];

/** Romanian cities supported for property location, surroundings & transit */
export const ROMANIAN_CITIES: string[] = [
  "București",
  "Cluj-Napoca",
  "Timișoara",
  "Iași",
  "Brașov",
  "Constanța",
  "Craiova",
  "Galați",
  "Oradea",
  "Ploiești",
  "Sibiu",
  "Arad",
  "Pitești",
  "Bacău",
  "Târgu Mureș",
  "Baia Mare",
  "Buzău",
  "Botoșani",
  "Satu Mare",
  "Râmnicu Vâlcea",
  "Suceava",
  "Piatra Neamț",
  "Drobeta-Turnu Severin",
  "Târgu Jiu",
  "Focșani",
  "Bistrița",
  "Reșița",
  "Tulcea",
  "Alba Iulia",
  "Slatina",
  "Călărași",
  "Giurgiu",
  "Deva",
  "Zalău",
  "Sfântu Gheorghe",
  "Vaslui",
  "Slobozia",
  "Alexandria",
  "Miercurea Ciuc",
  "Brăila",
  "Târgoviște",
  "Otopeni",
  "Voluntari",
  "Popești-Leordeni",
  "Chiajna",
  "Bragadiru",
  "Pantelimon",
  "Corbeanca",
  "Mogoșoaia",
  "Buftea",
];

export interface CityTransportProfile {
  tramvaie: string[];
  autobuze: string[];
  troleibuze: string[];
  metrou: string[];
}

export interface CityImprejurimiProfile {
  educatie: string[];
  comert: string[];
  benzinarii: string[];
  sanatate: string[];
  relaxare: string[];
  divertisment: string[];
  obiective: string[];
}

export interface CityGeoProfile {
  city: string;
  zones: string[];
  transport: CityTransportProfile;
  imprejurimi: CityImprejurimiProfile;
}

export function normalizeGeoStr(val: string): string {
  return String(val || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function matchRomanianCity(raw?: string | null): string {
  const norm = normalizeGeoStr(raw || "");
  if (!norm) return "";
  const exact = ROMANIAN_CITIES.find((c) => normalizeGeoStr(c) === norm);
  if (exact) return exact;
  if (norm.includes("bucurest") || norm.includes("sector ")) return "București";
  if (norm.includes("cluj")) return "Cluj-Napoca";
  if (norm.includes("timisoar")) return "Timișoara";
  if (norm.includes("iasi")) return "Iași";
  if (norm.includes("brasov")) return "Brașov";
  if (norm.includes("constant") || norm.includes("mamaia")) return "Constanța";
  if (norm.includes("oradea")) return "Oradea";
  if (norm.includes("sibiu")) return "Sibiu";
  if (norm.includes("craiova")) return "Craiova";
  if (norm.includes("ploiest")) return "Ploiești";
  if (norm.includes("galati")) return "Galați";
  if (norm.includes("arad")) return "Arad";
  const partial = ROMANIAN_CITIES.find(
    (c) => norm.includes(normalizeGeoStr(c)) || normalizeGeoStr(c).includes(norm)
  );
  return partial || "";
}

/**
 * Always detects the city from explicit propertyCity first,
 * then falls back to known Bucharest/city zones if already saved on a legacy record.
 */
export function detectSelectedCity(params: {
  propertyCity?: string | null;
  localizareOras?: string | null;
  zoneList?: string[];
  fallbackZone?: string | null;
}): string {
  const fromExplicit = matchRomanianCity(params.propertyCity);
  if (fromExplicit) return fromExplicit;

  const fromLocalizare = matchRomanianCity(params.localizareOras);
  if (fromLocalizare) return fromLocalizare;

  const zoneCandidates = [
    ...(Array.isArray(params.zoneList) ? params.zoneList : []),
    ...(params.fallbackZone ? params.fallbackZone.split(",") : []),
  ]
    .map((z) => String(z || "").trim())
    .filter(Boolean);

  for (const z of zoneCandidates) {
    const matchedCity = matchRomanianCity(z);
    if (matchedCity) return matchedCity;
  }

  const bucharestNormSet = new Set(ZONA_OPTIONS.map(normalizeGeoStr));
  for (const z of zoneCandidates) {
    if (bucharestNormSet.has(normalizeGeoStr(z))) {
      return "București";
    }
  }

  return "";
}
