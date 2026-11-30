import { ZONA_OPTIONS, ILFOV_LOCALITIES } from "../constants";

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

const DEFAULT_BENZINARII = [
  "OMV",
  "Petrom",
  "MOL",
  "Rompetrol",
  "Lukoil",
  "SOCAR",
  "Gazprom",
];

const CITY_PROFILES: Record<string, Omit<CityGeoProfile, "city">> = {
  "București": {
    zones: ZONA_OPTIONS,
    transport: {
      tramvaie: [
        "1", "10", "11", "14", "19", "21", "23", "24", "25", "27", "32", "36", "40", "41", "44", "45", "47", "55",
      ],
      autobuze: [
        "100", "104", "105", "112", "116", "117", "122", "123", "131", "133", "135", "137", "138", "141", "168",
        "178", "182", "205", "226", "232", "253", "282", "301", "311", "312", "313", "330", "331", "335", "336",
        "368", "381", "385", "605",
      ],
      troleibuze: [
        "61", "62", "63", "66", "69", "70", "73", "76", "79", "85", "86", "90", "93", "96", "97",
      ],
      metrou: [
        "M1", "M2", "M3", "M4", "M5",
        "Piața Unirii", "Piața Universității", "Piața Romană", "Piața Victoriei", "Aviatorilor",
        "Aurel Vlaicu", "Pipera", "Tineretului", "Timpuri Noi", "Dristor", "Obor", "Ștefan cel Mare",
        "Crângași", "Politehnica", "Lujerului", "Gorjului", "Păcii", "Drumul Taberei", "Titan",
        "Nicolae Grigorescu", "1 Decembrie 1918", "Nicolae Teclu", "Berceni", "Brâncoveanu",
        "Eroii Revoluției", "Gara de Nord", "Eroilor", "Izvor", "Grozăvești", "Basarab", "Petrache Poenaru",
      ],
    },
    imprejurimi: {
      educatie: [
        "Universitatea din București",
        "ASE București",
        "Universitatea Politehnica București",
        "UMF Carol Davila",
        "Colegiul Național Sfântul Sava",
        "Colegiul Național Gheorghe Lazăr",
        "Colegiul Național Tudor Vianu",
        "Școala Britanică (BSB)",
        "AISB (American International School)",
        "Grădinițe de stat și private",
        "Școli gimnaziale și licee",
      ],
      comert: [
        "AFI Cotroceni",
        "Promenada Mall",
        "Băneasa Shopping City",
        "ParkLake Shopping Center",
        "Mega Mall",
        "Sun Plaza",
        "București Mall (Vitan)",
        "Plaza România",
        "Veranda Mall",
        "Piața Obor",
        "Piața Domenii",
        "Kaufland",
        "Lidl",
        "Carrefour",
        "Mega Image",
      ],
      benzinarii: [
        ...DEFAULT_BENZINARII,
        "OMV Barbu Văcărescu",
        "MOL Băneasa",
        "Petrom Militari",
        "Rompetrol Pipera",
      ],
      sanatate: [
        "Spitalul Universitar de Urgență",
        "Spitalul Clinic Floreasca",
        "Spitalul Clinic Fundeni",
        "Spitalul Sanador",
        "Regina Maria (Ponderas / Băneasa)",
        "MedLife Grivița / Titan",
        "Medicover Pipera",
        "Farmacia Tei",
        "Dr. Max / Catena / Help Net",
      ],
      relaxare: [
        "Parcul Regele Mihai I (Herăstrău)",
        "Parcul Alexandru Ioan Cuza (IOR)",
        "Parcul Tineretului",
        "Parcul Carol I",
        "Grădina Cișmigiu",
        "Parcul Drumul Taberei",
        "Parcul Kiseleff",
        "Parcul Circului",
        "Parcul Floreasca",
        "Lacul Morii",
        "World Class / Stay Fit Gym",
      ],
      divertisment: [
        "Centrul Vechi (Lipscani)",
        "Calea Victoriei",
        "Zona Floreasca / Dorobanți",
        "Cinema City AFI / Mega Mall / ParkLake",
        "Teatrul Național București (TNB)",
        "Opera Națională București",
        "Berăria H",
        "Therme București (Nord)",
      ],
      obiective: [
        "Palatul Parlamentului",
        "Arcul de Triumf",
        "Ateneul Român",
        "Piața Universității",
        "Piața Unirii",
        "Piața Victoriei",
        "Muzeul Național al Satului",
        "Muzeul Antipa",
        "Palatul Cotroceni",
      ],
    },
  },
  "Cluj-Napoca": {
    zones: [
      "Centru", "Mănăștur", "Mărăști", "Gheorgheni", "Zorilor", "Grigorescu", "Bună Ziua",
      "Andrei Mureșanu", "Gruia", "Europa", "Borhanci", "Între Lacuri", "Sopor", "Dâmbul Rotund",
      "Iris", "Bulgaria", "Plopilor", "Someșeni", "Făget", "Florești", "Baciu", "Apahida",
    ],
    transport: {
      tramvaie: ["100", "101", "102"],
      autobuze: [
        "9", "19", "20", "21", "24", "24B", "28", "28B", "30", "31", "32", "32B", "35", "36B", "40", "43", "43B", "46B", "50", "M26",
      ],
      troleibuze: ["1", "3", "4", "5", "6", "7", "25"],
      metrou: [],
    },
    imprejurimi: {
      educatie: [
        "Universitatea Babeș-Bolyai (UBB)",
        "UTCN (Universitatea Tehnică)",
        "UMF Iuliu Hațieganu",
        "USAMV Cluj-Napoca",
        "Colegiul Național Emil Racoviță",
        "Colegiul Național George Coșbuc",
        "Transylvania College",
        "Grădinițe și școli de cartier",
      ],
      comert: [
        "Iulius Mall Cluj",
        "VIVO! Cluj-Napoca",
        "Platinia Shopping Center",
        "Sigma Shopping Center",
        "Central Cluj",
        "Piața Mihai Viteazu",
        "Piața Mărăști",
        "Kaufland",
        "Lidl",
        "Carrefour",
        "Auchan",
      ],
      benzinarii: [...DEFAULT_BENZINARII],
      sanatate: [
        "Spitalul Clinic Județean de Urgență Cluj",
        "Spitalul Clinic de Recuperare",
        "Regina Maria Cluj",
        "MedLife Cluj",
        "Clinica Medstar",
        "Farmacii non-stop",
      ],
      relaxare: [
        "Parcul Central Simion Bărnuțiu",
        "Parcul Cetățuia",
        "Baza Sportivă Gheorgheni",
        "Parcul Iulius",
        "Parcul Rozelor",
        "Pădurea Făget",
        "Grădina Botanică Alexandru Borza",
        "Parcul Detunata",
      ],
      divertisment: [
        "Piața Muzeului",
        "Strada Piezișă",
        "Cinema City Iulius / VIVO!",
        "Teatrul Național Lucian Blaga",
        "Opera Națională Română Cluj",
        "BTarena / Cluj Arena",
      ],
      obiective: [
        "Piața Unirii & Biserica Sf. Mihail",
        "Cetățuia",
        "Bastionul Croitorilor",
        "Piața Avram Iancu",
        "Parcul Etnografic Romulus Vuia",
      ],
    },
  },
  "Timișoara": {
    zones: [
      "Cetate / Centru", "Iosefin", "Elisabetin", "Fabric", "Complex Studențesc", "Circumvalațiunii",
      "Aradului", "Torontalului", "Lipovei", "Girocului", "Soarelui", "Calea Șagului", "Dâmbovița",
      "Freidorf", "Mehala", "Ronaț", "Braytim", "Buziașului", "Dumbrăvița", "Giroc", "Moșnița Nouă",
    ],
    transport: {
      tramvaie: ["1", "2", "4", "5", "6", "7", "8", "9"],
      autobuze: ["32", "33", "40", "E1", "E2", "E3", "E4", "E6", "E7", "E8", "M11", "M35", "M45"],
      troleibuze: ["11", "14", "15", "16", "17", "18"],
      metrou: [],
    },
    imprejurimi: {
      educatie: [
        "Universitatea de Vest din Timișoara (UVT)",
        "Universitatea Politehnica Timișoara",
        "UMF Victor Babeș",
        "Colegiul Național C.D. Loga",
        "Liceul Grigore Moisil",
        "British International School of Timișoara",
        "Grădinițe și școli gimnaziale",
      ],
      comert: [
        "Iulius Town Timișoara",
        "Shopping City Timișoara",
        "Bega Shopping Center",
        "Piața 700",
        "Piața Iosefin",
        "Kaufland",
        "Lidl",
        "Auchan",
        "Selgros",
      ],
      benzinarii: [...DEFAULT_BENZINARII],
      sanatate: [
        "Spitalul Clinic Județean Timișoara",
        "Spitalul Municipal Timișoara",
        "Spitalul Premiere (Regina Maria)",
        "MedLife Medici's",
        "Farmacii și clinici private",
      ],
      relaxare: [
        "Parcul Rozelor",
        "Malul Begăi",
        "Parcul Botanic",
        "Parcul Central Anton Scudier",
        "Parcul Copiilor Ion Creangă",
        "Pădurea Verde",
      ],
      divertisment: [
        "Piața Unirii",
        "Piața Victoriei",
        "Complexul Studențesc",
        "Cinema City Iulius Town / Shopping City",
        "Opera Națională Timișoara",
      ],
      obiective: [
        "Catedrala Mitropolitană",
        "Piața Unirii",
        "Bastionul Maria Theresia",
        "Castelul Huniade",
        "Piața Libertății",
      ],
    },
  },
  "Iași": {
    zones: [
      "Centru", "Copou", "Tătărași", "Păcurari", "Nicolina", "Podu Roș", "Alexandru cel Bun",
      "Dacia", "CUG", "Bucium", "Galata", "Frumoasa", "Tudor Vladimirescu", "Mircea cel Bătrân",
      "Sărărie", "Moara de Vânt", "Miroslava", "Valea Lupului", "Lunca Cetățuii",
    ],
    transport: {
      tramvaie: ["1", "3", "6", "7", "8", "9", "11", "13"],
      autobuze: [
        "19", "20", "27", "28", "30", "30b", "36", "41", "42", "43", "44", "46", "47", "50", "52", "53",
      ],
      troleibuze: [],
      metrou: [],
    },
    imprejurimi: {
      educatie: [
        "Universitatea Alexandru Ioan Cuza (UAIC)",
        "Universitatea Tehnică Gheorghe Asachi",
        "UMF Grigore T. Popa",
        "Colegiul Național Iași",
        "Colegiul Național Costache Negruzzi",
        "Grădinițe și școli de cartier",
      ],
      comert: [
        "Palas Mall Iași",
        "Iulius Mall Iași",
        "Moldova Center",
        "Era Shopping Park",
        "Piața Nicolina",
        "Piața Alexandru cel Bun",
        "Kaufland",
        "Lidl",
        "Carrefour",
      ],
      benzinarii: [...DEFAULT_BENZINARII],
      sanatate: [
        "Spitalul Clinic Județean Sf. Spiridon",
        "Spitalul de Copii Sf. Maria",
        "Arcadia Medical",
        "Regina Maria Iași",
        "MedLife Iași",
        "Farmacii",
      ],
      relaxare: [
        "Parcul Copou",
        "Grădina Botanică Anastasie Fătu",
        "Grădina Palas",
        "Parcul Expoziției",
        "Lacul Ciric",
        "Pădurea Bârnova",
      ],
      divertisment: [
        "Ansamblul Palas",
        "Bulevardul Ștefan cel Mare",
        "Cinema City Iulius Mall",
        "Teatrul Național Vasile Alecsandri",
        "Opera Națională Iași",
      ],
      obiective: [
        "Palatul Culturii",
        "Catedrala Mitropolitană",
        "Mănăstirea Trei Ierarhi",
        "Teiul lui Eminescu",
        "Piața Unirii",
      ],
    },
  },
  "Brașov": {
    zones: [
      "Centrul Istoric", "Centrul Civic", "Tractorul", "Coresi", "Răcădău", "Astra", "Bartolomeu",
      "Avantgarden", "Schei", "Blumăna", "Florilor", "Scriitorilor", "Noua", "Craiter", "Stupini",
      "Triaj", "Sânpetru", "Ghimbav", "Cristian", "Poiana Brașov",
    ],
    transport: {
      tramvaie: [],
      autobuze: [
        "1", "2", "4", "5", "6", "9", "14", "15", "17", "20", "22", "23", "28", "31", "34", "36", "50", "51", "52", "A1",
      ],
      troleibuze: ["1", "2", "3", "6", "7", "8", "10", "31"],
      metrou: [],
    },
    imprejurimi: {
      educatie: [
        "Universitatea Transilvania din Brașov",
        "Colegiul Național Andrei Șaguna",
        "Colegiul Național Johannes Honterus",
        "Colegiul Național Dr. Ioan Meșotă",
        "Grădinițe și școli gimnaziale",
      ],
      comert: [
        "Coresi Shopping Resort",
        "AFI Brașov",
        "Eliana Mall",
        "Star Shopping Center",
        "Piața Dacia",
        "Piața Astra",
        "Kaufland",
        "Lidl",
        "Carrefour",
        "Auchan",
      ],
      benzinarii: [...DEFAULT_BENZINARII],
      sanatate: [
        "Spitalul Clinic Județean Brașov",
        "Spitalul Sf. Constantin",
        "Regina Maria Brașov",
        "MedLife Brașov",
        "Clinica Medo",
        "Farmacii",
      ],
      relaxare: [
        "Parcul Nicolae Titulescu",
        "Muntele Tâmpa & Aleea de sub Tâmpa",
        "Parcul Tractorul",
        "Lacul Noua & Zoo Brașov",
        "Poiana Brașov",
        "Paradisul Acvatic",
      ],
      divertisment: [
        "Strada Republicii",
        "Piața Sfatului",
        "Cinema One Coresi",
        "Cinema City AFI Brașov",
        "Teatrul Sică Alexandrescu",
      ],
      obiective: [
        "Piața Sfatului",
        "Biserica Neagră",
        "Strada Sforii",
        "Turnul Alb & Turnul Negru",
        "Cetățuia de pe Strajă",
      ],
    },
  },
  "Constanța": {
    zones: [
      "Centru", "Faleză Nord", "Tomis Nord", "Tomis Plus", "Tomis III", "Tomis II", "Mamaia",
      "Mamaia Nord", "Inel I", "Inel II", "Tăbăcărie", "Casa de Cultură", "ICIL", "Km 4-5",
      "Km 5", "Poarta 6", "Abator", "Gară", "Palazu Mare", "Peninsulă", "Năvodari", "Ovidiu",
    ],
    transport: {
      tramvaie: [],
      autobuze: [
        "1", "2-43", "3", "5-40", "42", "43C", "43M", "44", "48", "51", "100", "100C", "101", "102", "City Tour",
      ],
      troleibuze: [],
      metrou: [],
    },
    imprejurimi: {
      educatie: [
        "Universitatea Ovidius Constanța",
        "Universitatea Maritimă (UMC)",
        "Colegiul Național Mircea cel Bătrân",
        "Liceul Teoretic Ovidius",
        "Grădinițe și școli de cartier",
      ],
      comert: [
        "City Park Mall Constanța",
        "VIVO! Constanța",
        "Tom Shopping Mall",
        "Tomis Mall",
        "Piața Griviței",
        "Piața Tomis III",
        "Kaufland",
        "Lidl",
        "Carrefour",
        "Metro",
      ],
      benzinarii: [...DEFAULT_BENZINARII],
      sanatate: [
        "Spitalul Clinic Județean Constanța",
        "Spitalul Privat Isis / Armonia",
        "Regina Maria Constanța",
        "MedLife Constanța",
        "Ovidius Clinical Hospital",
      ],
      relaxare: [
        "Plaja Modern",
        "Plaja Reyna / Faleză Nord",
        "Stațiunea Mamaia",
        "Parcul Tăbăcărie",
        "Faleza Cazino",
        "Delfinariul Constanța",
      ],
      divertisment: [
        "Portul Turistic Tomis",
        "Piața Ovidiu",
        "Cinema City City Park / VIVO!",
        "Teatrul de Stat Constanța",
      ],
      obiective: [
        "Cazinoul din Constanța",
        "Piața Ovidiu",
        "Moscheea Carol I",
        "Muzeul de Istorie Națională și Arheologie",
        "Portul Tomis",
      ],
    },
  },
  "Oradea": {
    zones: [
      "Centru", "Rogerius", "Nufărul", "Ioșia", "Velența", "Cantemir", "Decebal",
      "Oncea", "Subcetate", "Calea Aradului", "Calea Clujului", "Sânmartin", "Băile Felix",
    ],
    transport: {
      tramvaie: ["1N", "1R", "2", "3N", "3R", "4", "5", "6", "7", "8"],
      autobuze: ["10", "11", "12", "13", "14", "15", "16", "17", "19", "20", "22", "23", "T1"],
      troleibuze: [],
      metrou: [],
    },
    imprejurimi: {
      educatie: [
        "Universitatea din Oradea",
        "Colegiul Național Emanuil Gojdu",
        "Colegiul Național Mihai Eminescu",
        "Școli și grădinițe",
      ],
      comert: [
        "Lotus Center",
        "Lotus Retail Park",
        "Oradea Shopping City",
        "Prima Shops",
        "Piața Rogerius",
        "Kaufland",
        "Lidl",
        "Auchan",
      ],
      benzinarii: [...DEFAULT_BENZINARII],
      sanatate: [
        "Spitalul Clinic Județean Bihor",
        "Spitalul Pelican",
        "Regina Maria Oradea",
        "MedLife Oradea",
      ],
      relaxare: [
        "Aquapark Nymphaea",
        "Parcul 1 Decembrie",
        "Parcul Brătianu",
        "Malul Crișului Repede",
        "Băile Felix",
      ],
      divertisment: [
        "Strada Vasile Alecsandri",
        "Piața Unirii",
        "Cinema Palace Lotus",
        "Teatrul Regina Maria",
      ],
      obiective: [
        "Cetatea Oradea",
        "Palatul Vulturul Negru",
        "Piața Unirii",
        "Sinagoga Neologă Sion",
      ],
    },
  },
  "Sibiu": {
    zones: [
      "Centrul Istoric", "Ștrand", "Hipodrom", "Terezian", "Turnișor", "Vasile Aaron",
      "Valea Aurie", "Lazaret", "Gușterița", "Calea Cisnădiei", "Tilișca", "Șelimbăr",
    ],
    transport: {
      tramvaie: [],
      autobuze: [
        "1", "2", "5", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "22", "111", "112", "114", "115",
      ],
      troleibuze: [],
      metrou: [],
    },
    imprejurimi: {
      educatie: [
        "Universitatea Lucian Blaga (ULBS)",
        "Colegiul Național Samuel von Brukenthal",
        "Colegiul Național Gheorghe Lazăr",
        "Școli și grădinițe",
      ],
      comert: [
        "Promenada Sibiu",
        "Shopping City Sibiu",
        "Piața Cibin",
        "Kaufland",
        "Lidl",
        "Carrefour",
        "Auchan",
      ],
      benzinarii: [...DEFAULT_BENZINARII],
      sanatate: [
        "Spitalul Clinic Județean Sibiu",
        "Spitalul European Polisano (MedLife)",
        "Regina Maria Sibiu",
        "Farmacii",
      ],
      relaxare: [
        "Parcul Sub Arini",
        "Pădurea Dumbrava",
        "Grădina Zoologică Sibiu",
        "Parcul Tineretului",
      ],
      divertisment: [
        "Piața Mare & Piața Mică",
        "Strada Nicolae Bălcescu",
        "CineGold Promenada",
        "Teatrul Național Radu Stanca",
      ],
      obiective: [
        "Piața Mare",
        "Podul Minciunilor",
        "Turnul Sfatului",
        "Muzeul ASTRA",
        "Muzeul Brukenthal",
      ],
    },
  },
  "Craiova": {
    zones: [
      "Centru", "Craiovița Nouă", "Brazda lui Novac", "Rovine", "Valea Roșie", "1 Mai",
      "Lăpuș", "Calea București", "Sărari", "George Enescu", "Bănie", "Făcăi",
    ],
    transport: {
      tramvaie: ["100", "101", "102"],
      autobuze: ["1", "2b", "3b", "4", "9", "10", "11", "20", "24", "25", "E1T", "E1R"],
      troleibuze: [],
      metrou: [],
    },
    imprejurimi: {
      educatie: [
        "Universitatea din Craiova",
        "UMF Craiova",
        "Colegiul Național Carol I",
        "Colegiul Național Frații Buzești",
        "Grădinițe și școli",
      ],
      comert: [
        "Promenada Craiova",
        "Electroputere Parc Mall",
        "Mercur Center",
        "Piața Centrală",
        "Kaufland",
        "Lidl",
        "Auchan",
      ],
      benzinarii: [...DEFAULT_BENZINARII],
      sanatate: [
        "Spitalul Clinic Județean Craiova",
        "Spitalul Filantropia",
        "Regina Maria Craiova",
        "MedLife Craiova",
      ],
      relaxare: [
        "Parcul Nicolae Romanescu",
        "Grădina Botanică",
        "Parcul Tineretului",
        "Water Park Craiova",
      ],
      divertisment: [
        "Centrul Vechi Craiova",
        "Cineplexx Promenada",
        "Inspire Cinema Electroputere",
        "Teatrul Național Marin Sorescu",
      ],
      obiective: [
        "Piața Mihai Viteazul",
        "Parcul Romanescu",
        "Muzeul de Artă (Palatul Jean Mihail)",
        "Stadionul Ion Oblemenco",
      ],
    },
  },
  "Ploiești": {
    zones: [
      "Centru", "Nord", "Vest", "Sud", "Malu Roșu", "Albert", "Republicii",
      "Bariera București", "Mihai Bravu", "9 Mai", "Bereasca", "Bărcănești",
    ],
    transport: {
      tramvaie: ["101", "102"],
      autobuze: ["1", "2", "5", "7", "22", "28", "30", "32", "35", "39", "104", "106"],
      troleibuze: ["44", "202"],
      metrou: [],
    },
    imprejurimi: {
      educatie: [
        "Universitatea Petrol-Gaze (UPG)",
        "Colegiul Național Mihai Viteazul",
        "Colegiul Național I.L. Caragiale",
        "Școli și grădinițe",
      ],
      comert: [
        "AFI Ploiești",
        "Ploiești Shopping City",
        "Prahova Value Centre",
        "Halele Centrale",
        "Kaufland",
        "Lidl",
        "Carrefour",
      ],
      benzinarii: [...DEFAULT_BENZINARII],
      sanatate: [
        "Spitalul Județean de Urgență Ploiești",
        "Regina Maria Ploiești",
        "MedLife Ploiești",
        "Farmacii",
      ],
      relaxare: [
        "Parcul Municipal Vest",
        "Parcul Tineretului (Sala Sporturilor)",
        "Parcul Mihai Viteazul",
        "Parcul Memorial Constantin Stere (Bucov)",
      ],
      divertisment: [
        "Cinema City AFI / Shopping City",
        "Teatrul Toma Caragiu",
        "Filarmonica Paul Constantinescu",
      ],
      obiective: [
        "Palatul Culturii Ploiești",
        "Muzeul Ceasului",
        "Bulevardul Castanilor",
      ],
    },
  },
  "Galați": {
    zones: [
      "Centru", "Faleză", "Mazepa I", "Mazepa II", "Țiglina I", "Țiglina II", "Țiglina III",
      "Micro 16", "Micro 17", "Micro 18", "Micro 19", "Micro 20", "Micro 21", "Micro 38", "Micro 39", "Micro 40", "Dunărea",
    ],
    transport: {
      tramvaie: ["7", "39"],
      autobuze: ["9", "10", "11", "15", "17", "18", "20", "22", "26", "28", "34", "102", "104", "105"],
      troleibuze: ["102", "104"],
      metrou: [],
    },
    imprejurimi: {
      educatie: [
        "Universitatea Dunărea de Jos",
        "Colegiul Național Vasile Alecsandri",
        "Colegiul Național Costache Negri",
        "Școli și grădinițe",
      ],
      comert: [
        "Shopping City Galați",
        "Winmarkt Modern",
        "Piața Centrală",
        "Kaufland",
        "Lidl",
        "Carrefour",
      ],
      benzinarii: [...DEFAULT_BENZINARII],
      sanatate: [
        "Spitalul Clinic Județean Sf. Apostol Andrei",
        "MedLife Galați",
        "Regina Maria Galați",
      ],
      relaxare: [
        "Faleza Dunării",
        "Grădina Publică",
        "Parcul Eminescu",
        "Parcul Viva",
        "Grădina Botanică",
      ],
      divertisment: [
        "Cinema City Shopping City Galați",
        "Teatrul Dramatic Fani Tardini",
        "Teatrul Național de Operă și Operetă",
      ],
      obiective: [
        "Turnul TV Galați",
        "Faleza Dunării",
        "Complexul Muzeal de Științele Naturii",
      ],
    },
  },
  "Arad": {
    zones: [
      "Centru", "Micalaca", "Aurel Vlaicu", "Alfa", "Confecții", "Subcetate",
      "Bujac", "Aradul Nou", "Grădiște", "Pârneava", "Drăgășani",
    ],
    transport: {
      tramvaie: ["1", "3", "6", "7", "9", "11", "15", "16", "18b"],
      autobuze: ["19", "20", "21", "23", "25", "31", "39"],
      troleibuze: [],
      metrou: [],
    },
    imprejurimi: {
      educatie: [
        "Universitatea Aurel Vlaicu",
        "Universitatea de Vest Vasile Goldiș",
        "Colegiul Național Moise Nicoară",
        "Școli și grădinițe",
      ],
      comert: [
        "Atrium Mall Arad",
        "Aushopping Arad",
        "Piața Mihai Viteazul",
        "Kaufland",
        "Lidl",
      ],
      benzinarii: [...DEFAULT_BENZINARII],
      sanatate: [
        "Spitalul Clinic Județean Arad",
        "MedLife Genesys",
        "Regina Maria Arad",
      ],
      relaxare: [
        "Malul Mureșului",
        "Parcul Eminescu",
        "Ștrandul Neptun",
        "Parcul Pădurice",
      ],
      divertisment: [
        "Cinema City Atrium Mall",
        "Teatrul Clasic Ioan Slavici",
        "Filarmonica Arad",
      ],
      obiective: [
        "Palatul Administrativ",
        "Cetatea Aradului",
        "Palatul Cultural",
      ],
    },
  },
};

function createGenericRomanianCityProfile(city: string): CityGeoProfile {
  const isIlfov = ILFOV_LOCALITIES.some(
    (loc) => normalizeGeoStr(loc) === normalizeGeoStr(city)
  );
  if (isIlfov) {
    return {
      city,
      zones: [city, "Centru", "Zona rezidențială", "DN1 / Centură", "Zona nouă"],
      transport: {
        tramvaie: [],
        autobuze: ["403", "409", "416", "422", "425", "433", "441", "442", "443", "444", "447", "448", "450", "451", "460", "473", "477", "478", "100"],
        troleibuze: [],
        metrou: [],
      },
      imprejurimi: {
        educatie: [
          `Grădinițe și școli în ${city}`,
          "Școli internaționale Nord / Ilfov",
          "Licee în proximitate",
        ],
        comert: [
          `Supermarketuri ${city} (Mega Image, Lidl, Profi)`,
          "Kaufland / Penny",
          "DN1 Value Centre",
          "Băneasa Shopping City (acces rapid)",
        ],
        benzinarii: [...DEFAULT_BENZINARII],
        sanatate: [
          `Clinici și farmacii în ${city}`,
          "Centre medicale private în apropiere",
        ],
        relaxare: [
          `Parcuri și zone verzi ${city}`,
          "Pădure / lac în apropiere",
          "Centre sport și wellness",
        ],
        divertisment: [
          `Restaurante și cafenele ${city}`,
          "Zone agrement Ilfov / București",
        ],
        obiective: [
          `Centrul localității ${city}`,
          "Acces rapid către București și Aeroportul Otopeni",
        ],
      },
    };
  }

  // Cities with known trolleybus networks
  const hasTrolley = ["Baia Mare", "Târgu Jiu", "Mediaș", "Piatra Neamț"].some(
    (c) => normalizeGeoStr(c) === normalizeGeoStr(city)
  );
  const hasTram = ["Brăila", "Botoșani", "Reșița"].some(
    (c) => normalizeGeoStr(c) === normalizeGeoStr(city)
  );

  return {
    city,
    zones: ["Centru", "Nord", "Sud", "Est", "Vest", "Zona rezidențială"],
    transport: {
      tramvaie: hasTram ? ["1", "2", "10", "21", "22"] : [],
      autobuze: ["1", "2", "3", "4", "5", "6", "7", "8", "10", "12", "14", "15", "20"],
      troleibuze: hasTrolley ? ["1", "2", "50", "54"] : [],
      metrou: [],
    },
    imprejurimi: {
      educatie: [
        `Grădinițe și școli gimnaziale ${city}`,
        `Licee și colegii naționale ${city}`,
      ],
      comert: [
        `Shopping City / Mall ${city}`,
        `Piața Centrală ${city}`,
        "Kaufland",
        "Lidl",
        "Carrefour",
        "Penny / Profi",
      ],
      benzinarii: [...DEFAULT_BENZINARII],
      sanatate: [
        `Spitalul Județean ${city}`,
        `Clinici medicale private ${city}`,
        "Farmacii non-stop",
      ],
      relaxare: [
        `Parcul Central ${city}`,
        "Zone verzi și promenade",
        "Săli fitness & baze sportive",
      ],
      divertisment: [
        `Centrul orașului ${city}`,
        "Restaurante, cafenele și cinema",
        "Teatru / Casa de Cultură",
      ],
      obiective: [
        `Centrul istoric ${city}`,
        `Piața Centrală ${city}`,
        "Obiective culturale locale",
      ],
    },
  };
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

  // Check if any zone directly matches a known city name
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

  // Check if any zone belongs to Bucharest's ZONA_OPTIONS
  const bucharestNormSet = new Set(ZONA_OPTIONS.map(normalizeGeoStr));
  for (const z of zoneCandidates) {
    if (bucharestNormSet.has(normalizeGeoStr(z))) {
      return "București";
    }
  }

  return "";
}

export function getCityGeoProfile(city?: string | null): CityGeoProfile | null {
  const matched = matchRomanianCity(city);
  if (!matched) return null;
  const known = CITY_PROFILES[matched];
  if (known) {
    return { city: matched, ...known };
  }
  return createGenericRomanianCityProfile(matched);
}
