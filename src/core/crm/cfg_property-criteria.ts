import type {
  SelectedContactItem,
  SelectedStaffItem,
  SelectedPropertyItem,
} from "../../components/EntityTagPickers";
import type { SelectedGeneratedContractItem } from "../../ui/molecules/common/mol_generated-contracts-picker";
import {
  DEFAULT_LOCATION_PUBLISH_MODE,
  LOCATION_PUBLISH_MODE_OPTIONS,
  type LocationPublishMode,
} from "../../utils/locationPrivacyUtils";
import type { PublicMapEditorOverlayData } from "../geo/typ_h3-grid";

export { DEFAULT_LOCATION_PUBLISH_MODE, LOCATION_PUBLISH_MODE_OPTIONS, type LocationPublishMode };

export type { SelectedGeneratedContractItem };
import {
  createInitialManualContactData,
  type ManualContactFormData,
} from "../../utils/manualContactTypes";

export const CETATENIE_OPTIONS = [
  "Orice",
  "Bangladesh", "Bulgaria", "Germania", "India", "Italia", "Marea Britanie", "Moldova", "Nepal", "Romania", "Serbia", "Spania", "Sri Lanka", "Turcia", "Ucraina", "Ungaria",
  "Afganistan", "Albania", "Algeria", "Andorra", "Angola", "Argentina", "Armenia", "Australia", "Austria", "Azerbaidjan", "Bahrain", "Belarus", "Belgia", "Benin", "Bolivia", "Bosnia și Herțegovina", "Botswana", "Brazilia", "Brunei", "Burkina Faso", "Burundi", "Cambodgia", "Camerun", "Canada", "Capul Verde", "Cehia", "Chile", "China", "Cipru", "Columbia", "Coreea de Sud", "Costa Rica", "Coasta de Fildeș", "Croația", "Cuba", "Danemarca", "Djibouti", "Dominica", "Ecuador", "Egipt", "El Salvador", "Elveția", "Emiratele Arabe Unite", "Eritrea", "Estonia", "Eswatini", "Etiopia", "Fiji", "Filipine", "Finlanda", "Franța", "Gabon", "Gambia", "Georgia", "Ghana", "Grecia", "Grenada", "Guatemala", "Guineea", "Guyana", "Haiti", "Honduras", "Islanda", "Indonezia", "Irak", "Iran", "Irlanda", "Israel", "Japonia", "Iordania", "Kazahstan", "Kenya", "Kârgâzstan", "Kuweit", "Laos", "Letonia", "Liban", "Liberia", "Libia", "Liechtenstein", "Lituania", "Luxemburg", "Macedonia de Nord", "Madagascar", "Malaezia", "Malawi", "Maldive", "Mali", "Malta", "Maroc", "Mauritania", "Mauritius", "Mexic", "Monaco", "Mongolia", "Muntenegru", "Mozambic", "Namibia", "Nauru", "Noua Zeelandă", "Nicaragua", "Niger", "Nigeria", "Norvegia", "Oman", "Pakistan", "Palau", "Panama", "Papua Noua Guinee", "Paraguay", "Peru", "Polonia", "Portugalia", "Qatar", "Republica Centrafricană", "Republica Democrată Congo", "Republica Congo", "Republica Dominicană", "Rwanda", "Samoa", "San Marino", "Sao Tome și Principe", "Senegal", "Seychelles", "Sierra Leone", "Singapore", "Slovacia", "Slovenia", "Somalia", "Suedia", "Suriname", "Syria", "Tadjikistan", "Tanzania", "Thailanda", "Timorul de Est", "Togo", "Tonga", "Trinidad-Tobago", "Tunisia", "Turkmenistan", "Tuvalu", "Uganda", "Uruguay", "Uzbekistan", "Vanuatu", "Vatican", "Venezuela", "Vietnam", "Yemen", "Zambia", "Zimbabwe",
];

export const ANIMALE_OPTIONS = ["Fără", "Câine", "Pisică", "Altceva"];

export const PROFIL_CHIRIAS_OPTIONS = [
  "Orice",
  "Cuplu",
  "Familie",
  "Persoană singură",
  "Studenți",
  "Angajați",
  "Pensionari",
  "Străini",
];

export const COPII_OPTIONS = ["Fără", "1", "2", "3", "4", "5"];

export type BuildingCategoryType = "Apartament" | "Casa/Vila" | "Teren" | "Spatiu Comercial";

export const BUILDING_CATEGORY_OPTIONS: Array<{ value: BuildingCategoryType; label: string }> = [
  { value: "Apartament", label: "Apartament" },
  { value: "Casa/Vila", label: "Casă / Vilă" },
  { value: "Teren", label: "Teren" },
  { value: "Spatiu Comercial", label: "Spațiu Comercial" },
];

export interface BuildingTypeFormLabels {
  propertySectionTitle: string;
  structureSectionTitle: string;
  roomsLabel: string;
  floorLabel: string;
  totalFloorsLabel: string;
  totalFloorsPlaceholder: string;
  usefulAreaPlaceholder: string;
  builtAreaPlaceholder: string;
  accessPlaceholder: string;
  titlePlaceholder: string;
  addressBlocLabel: string;
  addressBlocPlaceholder: string;
  addressScaraLabel: string;
  addressScaraPlaceholder: string;
  addressEtajLabel: string;
  addressEtajPlaceholder: string;
  addressUnitLabel: string;
  addressUnitPlaceholder: string;
}

const BUILDING_TYPE_FORM_LABELS: Record<BuildingCategoryType, BuildingTypeFormLabels> = {
  Apartament: {
    propertySectionTitle: "Apartament",
    structureSectionTitle: "Bloc",
    roomsLabel: "Camere",
    floorLabel: "Etaj",
    totalFloorsLabel: "Etaje bloc",
    totalFloorsPlaceholder: "ex. 10",
    usefulAreaPlaceholder: "ex. 55",
    builtAreaPlaceholder: "ex. 66",
    accessPlaceholder: "ex. Tag magnetic, interfon",
    titlePlaceholder: "ex. Apartament 2 camere, decomandat, metrou, parcare...",
    addressBlocLabel: "Bloc",
    addressBlocPlaceholder: "ex. B2",
    addressScaraLabel: "Scară",
    addressScaraPlaceholder: "ex. A",
    addressEtajLabel: "Etaj",
    addressEtajPlaceholder: "ex. 4",
    addressUnitLabel: "Apartament",
    addressUnitPlaceholder: "ex. 18",
  },
  "Casa/Vila": {
    propertySectionTitle: "Casă / Vilă",
    structureSectionTitle: "Casă",
    roomsLabel: "Camere",
    floorLabel: "Niveluri casă",
    totalFloorsLabel: "Etaje casă",
    totalFloorsPlaceholder: "ex. 2",
    usefulAreaPlaceholder: "ex. 140",
    builtAreaPlaceholder: "ex. 170",
    accessPlaceholder: "ex. Poartă automată, videointerfon",
    titlePlaceholder: "ex. Casă 4 camere, curte proprie, garaj...",
    addressBlocLabel: "Corp / Vilă",
    addressBlocPlaceholder: "ex. Vila 2",
    addressScaraLabel: "Intrare / Poartă",
    addressScaraPlaceholder: "ex. Intrare principală",
    addressEtajLabel: "Niveluri",
    addressEtajPlaceholder: "ex. P+1",
    addressUnitLabel: "Nr. casă",
    addressUnitPlaceholder: "ex. 12",
  },
  Teren: {
    propertySectionTitle: "Teren",
    structureSectionTitle: "Facilități teren",
    roomsLabel: "Camere",
    floorLabel: "Regim niveluri",
    totalFloorsLabel: "Etaje permise",
    totalFloorsPlaceholder: "ex. 2",
    usefulAreaPlaceholder: "ex. 500",
    builtAreaPlaceholder: "ex. 500",
    accessPlaceholder: "ex. Drum asfaltat, acces auto",
    titlePlaceholder: "ex. Teren intravilan 500 mp, toate utilitățile...",
    addressBlocLabel: "Tarla / Lot",
    addressBlocPlaceholder: "ex. Lot 3",
    addressScaraLabel: "Parcelă",
    addressScaraPlaceholder: "ex. P12",
    addressEtajLabel: "Zonă / Nivel",
    addressEtajPlaceholder: "ex. -",
    addressUnitLabel: "Nr. cadastral / Unitate",
    addressUnitPlaceholder: "ex. 18",
  },
  "Spatiu Comercial": {
    propertySectionTitle: "Spațiu Comercial",
    structureSectionTitle: "Clădire",
    roomsLabel: "Încăperi",
    floorLabel: "Etaj",
    totalFloorsLabel: "Etaje clădire",
    totalFloorsPlaceholder: "ex. 4",
    usefulAreaPlaceholder: "ex. 120",
    builtAreaPlaceholder: "ex. 135",
    accessPlaceholder: "ex. Acces stradal, control acces",
    titlePlaceholder: "ex. Spațiu comercial stradal 120 mp, vitrină...",
    addressBlocLabel: "Clădire / Corp",
    addressBlocPlaceholder: "ex. Corp B",
    addressScaraLabel: "Scară / Intrare",
    addressScaraPlaceholder: "ex. Intrare A",
    addressEtajLabel: "Etaj",
    addressEtajPlaceholder: "ex. Parter",
    addressUnitLabel: "Spațiu / Unitate",
    addressUnitPlaceholder: "ex. S14",
  },
};

export function getBuildingTypeFormLabels(
  buildingType: BuildingCategoryType
): BuildingTypeFormLabels {
  return BUILDING_TYPE_FORM_LABELS[buildingType] || BUILDING_TYPE_FORM_LABELS.Apartament;
}

export const TEREN_CATEGORIE_OPTIONS = [
  "Construcții",
  "Agricol",
  "Pădure",
  "Livadă",
  "Fâneață",
  "Pășune",
  "Heleșteu",
];

export const TEREN_CLASIFICARE_OPTIONS = ["Intravilan", "Extravilan"];

export const COMERCIAL_CATEGORIE_OPTIONS = [
  "Birouri",
  "Comercial",
  "Industrial",
  "Teren investiții",
  "Hotel/Pensiune",
  "Proprietăți speciale",
];

export const TVA_OPTIONS = ["0%", "21%"] as const;

export const MODALITATE_ACHIZITIE_OPTIONS = ["Cash", "Credit", "Mixt"];

export const NUMAR_CAMERE_OPTIONS = [
  "1 cameră / Garsonieră",
  "2 camere",
  "3 camere",
  "4 camere",
  "5+ camere",
];

export const NUMAR_BAI_OPTIONS = ["1 baie", "2 băi", "3 băi", "4+ băi"];

export const MOBILARE_UTILARE_OPTIONS = ["Fără", "Parțială", "Completă"];

export const TIP_PARCARE_OPTIONS = [
  "Fără",
  "Stradală",
  "Subterană",
  "Supraterană",
  "Garaj",
  "Curte",
];

export const NUMAR_LOCURI_PARCARE_OPTIONS = [
  "Fără",
  "1 loc",
  "2 locuri",
  "3 locuri",
  "4 locuri",
  "5 locuri",
];

export const STARE_INTERIOR_OPTIONS = ["Necesită renovare", "Renovat", "Bună"];

export const SISTEM_INCALZIRE_OPTIONS = [
  "Centrală proprie",
  "Centrală imobil",
  "Termoficare",
  "Pompă căldură",
  "Convector",
  "Panouri infraroșu",
];

export const METODA_INCALZIRE_OPTIONS = ["Calorifere", "Pardoseală"];

export const SURSA_RACIRE_OPTIONS = [
  "Fără",
  "Aer condiționat",
  "Pompă căldură",
  "Chiller / Centralizat",
  "Ventilație cu recuperare",
];

export const METODA_RACIRE_OPTIONS = [
  "Split / Aparat perete",
  "Multisplit",
  "Tubulatură / Duct",
  "Ventiloconvectoare",
  "Pardoseală",
  "Tavan",
];

export const LIFT_OPTIONS = ["Da", "Nu"];
export const RAMPE_DIZABILITATI_OPTIONS = ["Da", "Nu"];

export const GRADINA_OPTIONS = ["Proprie", "Comună"];

export const BALCOANE_TERASE_LOGII_OPTIONS = ["1", "2", "3", "4", "5"];

export const UTILITATI_STANDARD_OPTIONS = ["Apă", "Canalizare", "Gaze"];
export const UTILITATI_TEREN_OPTIONS = ["Apă", "Canalizare", "Gaze", "Electricitate"];

export const SERVICII_IMOBIL_OPTIONS = [
  "Administrare",
  "Menaj",
  "Pază",
  "Supraveghere video",
];

export const BLOC_SPATII_OPTIONS = [
  "Boxă",
  "Beci",
  "Pod",
  "Spălătorie",
  "Uscătorie",
  "Cameră biciclete / cărucioare",
  "Curte interioară",
  "Terasă comună",
  "Spațiu depozitare",
];

export const BLOC_DOTARI_OPTIONS = [
  "Interfon",
  "Videointerfon",
  "Supraveghere video",
  "Generator curent",
  "Adăpost ALA",
  "Barieră acces auto",
  "Panouri solare",
  "Stație încărcare EV",
  "Acoperiș terasă",
];

export const BLOC_SERVICII_OPTIONS = [
  "Administrație",
  "Curățenie spații comune",
  "Pază 24/7",
  "Recepție / Concierge",
  "Mentenanță tehnică",
  "Întreținere spații verzi",
  "Deszăpezire",
];

export const TRANSPORT_TRAMVAIE_OPTIONS = [
  "1", "10", "11", "14", "19", "21", "23", "24", "25", "27", "32", "36", "40", "41", "44", "45", "47", "55",
];

export const TRANSPORT_AUTOBUZE_OPTIONS = [
  "100", "104", "105", "112", "116", "117", "122", "123", "131", "133", "135", "137", "138", "141", "168",
  "178", "182", "205", "226", "232", "253", "282", "301", "311", "312", "313", "330", "331", "335", "336",
  "368", "381", "385", "605",
];

export const TRANSPORT_TROLEIBUZE_OPTIONS = [
  "61", "62", "63", "66", "69", "70", "73", "76", "79", "85", "86", "90", "93", "96", "97",
];

export const TRANSPORT_METROU_OPTIONS = [
  "M1", "M2", "M3", "M4", "M5",
  "Piața Unirii", "Piața Universității", "Piața Romană", "Piața Victoriei", "Aviatorilor",
  "Aurel Vlaicu", "Pipera", "Tineretului", "Timpuri Noi", "Dristor", "Obor", "Ștefan cel Mare",
  "Crângași", "Politehnica", "Lujerului", "Gorjului", "Păcii", "Drumul Taberei", "Titan",
  "Nicolae Grigorescu", "1 Decembrie 1918", "Nicolae Teclu", "Berceni", "Brâncoveanu",
  "Eroii Revoluției", "Gara de Nord",
];

export const ETAJE_PESTE_PARTER_OPTIONS = Array.from({ length: 10 }, (_, i) => String(i + 1));

export const CONTRACT_DURATA_OPTIONS = [
  "6 luni",
  "12 luni",
  "24 luni",
  "36 luni",
  "48 luni",
  "60 luni",
];

export const AVANS_GARANTIE_OPTIONS = [
  "1 luna",
  "2 luni",
  "3 luni",
  "4 luni",
  "5 luni",
  "6 luni",
];

export const SECTOR_OPTIONS = [
  "Sector 1",
  "Sector 2",
  "Sector 3",
  "Sector 4",
  "Sector 5",
  "Sector 6",
];

export interface PropertyCriteriaFormState {
  clientName: string;
  clientPhone: string;
  selectedContactId: string;
  selectedContactCode: string;
  selectedContactName: string;
  selectedContacts: SelectedContactItem[];
  manualContactMode: boolean;
  manualContact: ManualContactFormData;
  manualContacts: ManualContactFormData[];
  selectedAgent: SelectedStaffItem | null;
  interesatiContacts: SelectedContactItem[];
  propuseContacts: SelectedContactItem[];
  interesatDeProperties: SelectedPropertyItem[];
  propuseProperties: SelectedPropertyItem[];
  cetatenie: string[];
  animal: string[];
  profil: string[];
  copii: string;
  pret: string;
  minBudget: string;
  maxBudget: string;
  tva: string;
  comision: string;
  contractDurata: string;
  avans: string;
  garantie: string;
  situatieJuridica: string;
  disponibilitate: string;
  modalitateAchizitie: string;
  tipAchizitieAcceptat: string[];
  buildingType: BuildingCategoryType;
  terenCategorie: string;
  terenClasificare: string;
  comercialCategorie: string;
  compartimentare: string;
  selectedRooms: string[];
  selectedBaths: string[];
  selectedFloors: string[];
  totalFloors: string;
  casaSubsol: boolean;
  casaDemisol: boolean;
  casaEtajePesteParter: string;
  mobilare: string;
  utilare: string;
  tipParcare: string;
  numarLocuriParcare: string;
  propertyCountry: string;
  propertyCity: string;
  sector: string;
  strada: string;
  numar: string;
  bloc: string;
  scara: string;
  adresaEtaj: string;
  apartament: string;
  zona: string;
  zoneList: string[];
  latitude: string;
  longitude: string;
  approxLatitude: string;
  approxLongitude: string;
  approxRadius: string;
  locationPublishMode: LocationPublishMode;
  propertyTitle: string;
  requirements: string;
  notes: string;
  anulConstructiei: string;
  anulUltimeiRenovari: string;
  anConstructieMin: string;
  anConstructieMax: string;
  suprafataUtila: string;
  suprafataConstruita: string;
  suprafataTeren: string;
  suprafataUtilaMin: string;
  suprafataUtilaMax: string;
  suprafataConstruitaMin: string;
  suprafataConstruitaMax: string;
  suprafataCurteMin: string;
  suprafataCurteMax: string;
  suprafataTerenMin: string;
  suprafataTerenMax: string;
  frontStradal: string;
  stareInterior: string;
  sistemIncalzire: string;
  metodaIncalzire: string;
  sursaRacire: string;
  metodaRacire: string;
  lift: string;
  rampeDizabilitati: string;
  gradina: string;
  balcoaneTeraseLogii: string[];
  utilitati: string[];
  serviciiImobil: string[];
  blocAcces: string;
  blocSpatii: string;
  blocSpatiiList: string[];
  blocDotari: string;
  blocDotariList: string[];
  blocServicii: string;
  blocServiciiList: string[];
  imprejurimiEducatie: string;
  imprejurimiComert: string;
  imprejurimiBenzinarii: string;
  imprejurimiSanatate: string;
  imprejurimiRelaxare: string;
  imprejurimiDivertisment: string;
  imprejurimiObiective: string;
  transportTramvaie: string[];
  transportAutobuze: string[];
  transportTroleibuze: string[];
  transportMetrou: string[];
  intermediereTip: string;
  intermediereComision: string;
  intermediereContract: string;
  intermediereContractFileUrl: string;
  intermediereContractFileKey: string;
  intermediereContractFileName: string;
  intermediereContractIds: SelectedGeneratedContractItem[];
  intermediereObservatii: string;
  chiriasDoritProfil: string[];
  chiriasDoritCategoriiEvitat: string[];
  chiriasDoritAnimale: string;
  chiriasDoritFumatori: string;
  chiriasDoritDurataMinima: string;
  chiriasDoritObservatii: string;
  locatorProfilCategorie: string;
  locatorProfilImplicare: string;
  locatorProfilFlexibilitateNegociere: string;
  locatorProfilObservatii: string;
  cumparatorDoritTipFinantare: string[];
  cumparatorDoritSumaCash: string;
  cumparatorDoritSumaCredit: string;
  cumparatorDoritStadiuFinantare: string;
  cumparatorDoritPlata: string[];
  cumparatorDoritTip: string;
  cumparatorDoritTermenEliberare: string;
  cumparatorDoritObservatii: string;
  acteTipProprietate: string;
  acteCadastruIntabulare: string;
  acteCertificatEnergetic: string;
  acteSarciniIpoteci: string;
  acteObservatii: string;
  manualPhotos: string[];
  selectedPublishingPortals: string[];
  publishingPortalOptions: Record<string, Record<string, boolean>>;
  /** Present only when agent explicitly imported location/transport/cartier data from Map Editor */
  mapEditorPublicData?: PublicMapEditorOverlayData | null;
}

export function createInitialPropertyCriteriaState(): PropertyCriteriaFormState {
  return {
    clientName: "",
    clientPhone: "",
    selectedContactId: "",
    selectedContactCode: "",
    selectedContactName: "",
    selectedContacts: [],
    manualContactMode: false,
    manualContact: createInitialManualContactData(),
    manualContacts: [createInitialManualContactData()],
    selectedAgent: null,
    interesatiContacts: [],
    propuseContacts: [],
    interesatDeProperties: [],
    propuseProperties: [],
    cetatenie: [],
    animal: [],
    profil: [],
    copii: "",
    pret: "",
    minBudget: "",
    maxBudget: "",
    tva: "",
    comision: "",
    contractDurata: "12 luni",
    avans: "",
    garantie: "",
    situatieJuridica: "Fara probleme",
    disponibilitate: "",
    modalitateAchizitie: "",
    tipAchizitieAcceptat: [],
    buildingType: "Apartament",
    terenCategorie: "Construcții",
    terenClasificare: "Intravilan",
    comercialCategorie: "Comercial",
    compartimentare: "",
    selectedRooms: [],
    selectedBaths: [],
    selectedFloors: [],
    totalFloors: "",
    casaSubsol: false,
    casaDemisol: false,
    casaEtajePesteParter: "",
    mobilare: "",
    utilare: "",
    tipParcare: "",
    numarLocuriParcare: "",
    propertyCountry: "România",
    propertyCity: "",
    sector: "",
    strada: "",
    numar: "",
    bloc: "",
    scara: "",
    adresaEtaj: "",
    apartament: "",
    zona: "",
    zoneList: [],
    latitude: "",
    longitude: "",
    approxLatitude: "",
    approxLongitude: "",
    approxRadius: "",
    locationPublishMode: DEFAULT_LOCATION_PUBLISH_MODE,
    propertyTitle: "",
    requirements: "",
    notes: "",
    anulConstructiei: "",
    anulUltimeiRenovari: "",
    anConstructieMin: "",
    anConstructieMax: "",
    suprafataUtila: "",
    suprafataConstruita: "",
    suprafataTeren: "",
    suprafataUtilaMin: "",
    suprafataUtilaMax: "",
    suprafataConstruitaMin: "",
    suprafataConstruitaMax: "",
    suprafataCurteMin: "",
    suprafataCurteMax: "",
    suprafataTerenMin: "",
    suprafataTerenMax: "",
    frontStradal: "",
    stareInterior: "",
    sistemIncalzire: "",
    metodaIncalzire: "",
    sursaRacire: "",
    metodaRacire: "",
    lift: "",
    rampeDizabilitati: "",
    gradina: "",
    balcoaneTeraseLogii: [],
    utilitati: [],
    serviciiImobil: [],
    blocAcces: "",
    blocSpatii: "",
    blocSpatiiList: [],
    blocDotari: "",
    blocDotariList: [],
    blocServicii: "",
    blocServiciiList: [],
    imprejurimiEducatie: "",
    imprejurimiComert: "",
    imprejurimiBenzinarii: "",
    imprejurimiSanatate: "",
    imprejurimiRelaxare: "",
    imprejurimiDivertisment: "",
    imprejurimiObiective: "",
    transportTramvaie: [],
    transportAutobuze: [],
    transportTroleibuze: [],
    transportMetrou: [],
    intermediereTip: "",
    intermediereComision: "",
    intermediereContract: "",
    intermediereContractFileUrl: "",
    intermediereContractFileKey: "",
    intermediereContractFileName: "",
    intermediereContractIds: [],
    intermediereObservatii: "",
    chiriasDoritProfil: [],
    chiriasDoritCategoriiEvitat: [],
    chiriasDoritAnimale: "",
    chiriasDoritFumatori: "",
    chiriasDoritDurataMinima: "",
    chiriasDoritObservatii: "",
    locatorProfilCategorie: "",
    locatorProfilImplicare: "",
    locatorProfilFlexibilitateNegociere: "",
    locatorProfilObservatii: "",
    cumparatorDoritTipFinantare: [],
    cumparatorDoritSumaCash: "",
    cumparatorDoritSumaCredit: "",
    cumparatorDoritStadiuFinantare: "",
    cumparatorDoritPlata: [],
    cumparatorDoritTip: "",
    cumparatorDoritTermenEliberare: "",
    cumparatorDoritObservatii: "",
    acteTipProprietate: "",
    acteCadastruIntabulare: "",
    acteCertificatEnergetic: "",
    acteSarciniIpoteci: "",
    acteObservatii: "",
    manualPhotos: [],
    selectedPublishingPortals: [],
    publishingPortalOptions: {},
  };
}
