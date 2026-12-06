import React, { useState, useEffect, useRef } from "react";
import {
  Users,
  UserPlus,
  ChevronDown,
  Check,
  X,
  Plus,
  Lock,
  MapPin,
  Trash2,
  Upload,
  Image as ImageIcon,
  Link as LinkIcon,
} from "lucide-react";
import { ZONA_OPTIONS, COMPARTIMENTARE_OPTIONS, ETAJ_OPTIONS } from "../constants";
import type { Lead, LeadStatus } from "../services/leadsService";
import type { Contact, ContactPersonType } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import { automationSettingsService } from "../services/automationSettingsService";
import { buildTitleFromAutomationRule } from "../utils/titleAutomationEngine";
import {
  ContactTagsPicker,
  StaffSingleSelectPicker,
  PropertyTagsPicker,
  DashedAccordionDivider,
  DuplicateContactPhoneWarning,
  findExistingContactByPhone,
  type MatchedExistingContact,
  type SelectedContactItem,
  type SelectedStaffItem,
  type SelectedPropertyItem,
} from "./EntityTagPickers";
import {
  PersonTypeSelectField,
  ManualContactBasicFields,
  ManualContactAdvancedFields,
  ManualContactPJAdvancedFields,
  ManualContactRepresentativesFields,
  createInitialManualContactData,
  splitFullNameToLastAndFirst,
  formatManualContactFullName,
  MAX_MANUAL_OWNERS,
  type ManualContactFormData,
} from "./ManualContactFields";
import {
  ROMANIAN_CITIES,
  detectSelectedCity,
  getCityGeoProfile,
} from "../data/geoData";
import {
  IntermediereFormFields,
  ChiriasDoritFormFields,
  CumparatorDoritFormFields,
  SituatieActeFormFields,
  CHIRIAS_DORIT_DURATA_OPTIONS,
} from "./DomainExtraSections";
import { TagMultiSelect, type TagMultiSelectProps } from "./TagMultiSelect";
import { AutoResizeTextarea } from "./AutoResizeTextarea";

export { TagMultiSelect, type TagMultiSelectProps };
export type { SelectedContactItem, SelectedStaffItem, SelectedPropertyItem, ManualContactFormData };

const FORM_FIELD_LABEL_CLASS =
  "block text-[11px] leading-4 font-semibold text-gray-700 mb-1 select-none";

export const CETATENIE_OPTIONS = [
  "Orice",
  "Bangladesh", "Bulgaria", "Germania", "India", "Italia", "Marea Britanie", "Moldova", "Nepal", "Romania", "Serbia", "Spania", "Sri Lanka", "Turcia", "Ucraina", "Ungaria",
  "Afganistan", "Albania", "Algeria", "Andorra", "Angola", "Argentina", "Armenia", "Australia", "Austria", "Azerbaidjan", "Bahrain", "Belarus", "Belgia", "Benin", "Bolivia", "Bosnia și Herțegovina", "Botswana", "Brazilia", "Brunei", "Burkina Faso", "Burundi", "Cambodgia", "Camerun", "Canada", "Capul Verde", "Cehia", "Chile", "China", "Cipru", "Columbia", "Coreea de Sud", "Costa Rica", "Coasta de Fildeș", "Croația", "Cuba", "Danemarca", "Djibouti", "Dominica", "Ecuador", "Egipt", "El Salvador", "Elveția", "Emiratele Arabe Unite", "Eritrea", "Estonia", "Eswatini", "Etiopia", "Fiji", "Filipine", "Finlanda", "Franța", "Gabon", "Gambia", "Georgia", "Ghana", "Grecia", "Grenada", "Guatemala", "Guineea", "Guyana", "Haiti", "Honduras", "Islanda", "Indonezia", "Irak", "Iran", "Irlanda", "Israel", "Japonia", "Iordania", "Kazahstan", "Kenya", "Kârgâzstan", "Kuweit", "Laos", "Letonia", "Liban", "Liberia", "Libia", "Liechtenstein", "Lituania", "Luxemburg", "Macedonia de Nord", "Madagascar", "Malaezia", "Malawi", "Maldive", "Mali", "Malta", "Maroc", "Mauritania", "Mauritius", "Mexic", "Monaco", "Mongolia", "Muntenegru", "Mozambic", "Namibia", "Nauru", "Noua Zeelandă", "Nicaragua", "Niger", "Nigeria", "Norvegia", "Oman", "Pakistan", "Palau", "Panama", "Papua Noua Guinee", "Paraguay", "Peru", "Polonia", "Portugalia", "Qatar", "Republica Centrafricană", "Republica Democrată Congo", "Republica Congo", "Republica Dominicană", "Rwanda", "Samoa", "San Marino", "Sao Tome și Principe", "Senegal", "Seychelles", "Sierra Leone", "Singapore", "Slovacia", "Slovenia", "Somalia", "Suedia", "Suriname", "Syria", "Tadjikistan", "Tanzania", "Thailanda", "Timorul de Est", "Togo", "Tonga", "Trinidad-Tobago", "Tunisia", "Turkmenistan", "Tuvalu", "Uganda", "Uruguay", "Uzbekistan", "Vanuatu", "Vatican", "Venezuela", "Vietnam", "Yemen", "Zambia", "Zimbabwe"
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
  "Lift",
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
  // Agent (single select staff)
  selectedAgent: SelectedStaffItem | null;
  // Interesați / Interesat de & Propuse
  interesatiContacts: SelectedContactItem[];
  propuseContacts: SelectedContactItem[];
  interesatDeProperties: SelectedPropertyItem[];
  propuseProperties: SelectedPropertyItem[];
  // Legacy / compatibility fields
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
  // Informații Apartament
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
  propertyTitle: string;
  requirements: string;
  notes: string;
  anulConstructiei: string;
  anulUltimeiRenovari: string;
  anConstructieMin: string;
  anConstructieMax: string;
  suprafataUtila: string;
  suprafataConstruita: string;
  suprafataUtilaMin: string;
  suprafataUtilaMax: string;
  suprafataConstruitaMin: string;
  suprafataConstruitaMax: string;
  suprafataCurteMin: string;
  suprafataCurteMax: string;
  suprafataTerenMin: string;
  suprafataTerenMax: string;
  frontStradal: string;
  // Legacy interior & HVAC fields
  stareInterior: string;
  sistemIncalzire: string;
  metodaIncalzire: string;
  sursaRacire: string;
  metodaRacire: string;
  // Informații Bloc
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
  // Informații Împrejurimi
  imprejurimiEducatie: string;
  imprejurimiComert: string;
  imprejurimiBenzinarii: string;
  imprejurimiSanatate: string;
  imprejurimiRelaxare: string;
  imprejurimiDivertisment: string;
  imprejurimiObiective: string;
  // Informații Transport
  transportTramvaie: string[];
  transportAutobuze: string[];
  transportTroleibuze: string[];
  transportMetrou: string[];
  // Informații intermediere (Vânzări)
  intermediereTip: string;
  intermediereComision: string;
  intermediereContract: string;
  intermediereObservatii: string;
  // Profil chiriaș (Închirieri -> Proprietăți / Intern)
  chiriasDoritProfil: string[];
  chiriasDoritCategoriiEvitat: string[];
  chiriasDoritAnimale: string;
  chiriasDoritFumatori: string;
  chiriasDoritDurataMinima: string;
  chiriasDoritObservatii: string;
  // Profil cumpărător (Vânzări -> Proprietăți / Intern)
  cumparatorDoritTipFinantare: string;
  cumparatorDoritSumaCash: string;
  cumparatorDoritSumaCredit: string;
  cumparatorDoritStadiuFinantare: string;
  cumparatorDoritPlata: string[];
  cumparatorDoritTip: string;
  cumparatorDoritTermenEliberare: string;
  cumparatorDoritObservatii: string;
  // Situație acte (Vânzări -> Proprietăți / Intern)
  acteTipProprietate: string;
  acteCadastruIntabulare: string;
  acteCertificatEnergetic: string;
  acteSarciniIpoteci: string;
  acteObservatii: string;
  // Galerie media (Add new property manual)
  manualPhotos: string[];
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
    propertyTitle: "",
    requirements: "",
    notes: "",
    anulConstructiei: "",
    anulUltimeiRenovari: "",
    anConstructieMin: "",
    anConstructieMax: "",
    suprafataUtila: "",
    suprafataConstruita: "",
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
    intermediereObservatii: "",
    chiriasDoritProfil: [],
    chiriasDoritCategoriiEvitat: [],
    chiriasDoritAnimale: "",
    chiriasDoritFumatori: "",
    chiriasDoritDurataMinima: "",
    chiriasDoritObservatii: "",
    cumparatorDoritTipFinantare: "",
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
  };
}

export interface MultiSelectDropdownProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  disabled?: boolean;
  placeholder?: string;
  size?: "sm" | "md";
  labelClassName?: string;
}

export const MultiSelectDropdown: React.FC<MultiSelectDropdownProps> = ({
  label,
  options,
  selected,
  onChange,
  isOpen,
  onToggleOpen,
  onClose,
  disabled = false,
  placeholder = "Selectează...",
  size = "md",
  labelClassName = "block text-[12px] leading-4 mb-1 font-semibold text-[#051D35] select-none",
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  const toggleOption = (option: string) => {
    if (selected.includes(option)) {
      onChange(selected.filter((item) => item !== option));
    } else {
      onChange([...selected, option]);
    }
  };

  const displayText =
    selected.length === 0
      ? placeholder
      : selected.length === 1
        ? selected[0]
        : `${selected.length} selectate`;

  const isSm = size === "sm";

  return (
    <div ref={containerRef} className="relative">
      <label className={labelClassName}>
        {label}
      </label>
      <button
        type="button"
        disabled={disabled}
        onClick={onToggleOpen}
        title={selected.length > 0 ? selected.join(", ") : placeholder}
        className={`w-full ${isSm ? "h-8 px-2.5 text-xs" : "h-9 px-3 text-[12px]"} font-normal border rounded-md flex items-center justify-between gap-1.5 transition-colors outline-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
          isOpen
            ? isSm
              ? "border-[#BE9662] bg-white"
              : "border-[#BE9662] bg-amber-50/35"
            : isSm
              ? "border-gray-200 bg-white hover:border-gray-300"
              : "border-gray-200 bg-gray-50/90 hover:bg-gray-100/70"
        }`}
      >
        <span className={`truncate ${selected.length === 0 ? "text-gray-400" : "text-gray-800"}`}>
          {displayText}
        </span>
        <ChevronDown
          size={13}
          className={`text-gray-400 shrink-0 transition-transform ${isOpen ? "rotate-180 text-[#BE9662]" : ""}`}
        />
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-md shadow-lg z-50 overflow-hidden">
          <div className="max-h-44 overflow-y-auto py-1 custom-scrollbar">
            {options.map((option) => {
              const isChecked = selected.includes(option);
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => toggleOption(option)}
                  className={`w-full px-2.5 py-1.5 text-left text-xs flex items-center gap-2 transition-colors cursor-pointer ${
                    isChecked
                      ? "bg-[#051D35]/5 text-[#051D35] font-medium"
                      : "text-gray-700 hover:bg-gray-50 font-normal"
                  }`}
                >
                  <span
                    className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                      isChecked
                        ? "bg-[#051D35] border-[#051D35] text-white"
                        : "border-gray-300 bg-white"
                    }`}
                  >
                    {isChecked && <Check size={10} strokeWidth={3} />}
                  </span>
                  <span className="truncate">{option}</span>
                </button>
              );
            })}
          </div>
          {selected.length > 0 && (
            <div className="border-t border-gray-100 px-2.5 py-1.5 bg-gray-50/80 flex items-center justify-between">
              <span className="text-[10px] text-gray-500 truncate">
                {selected.join(", ")}
              </span>
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-[10px] font-semibold text-[#051D35] hover:text-[#BE9662] ml-2 shrink-0 cursor-pointer"
              >
                Resetează
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface AccordionSectionProps {
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

const AccordionSection: React.FC<AccordionSectionProps> = ({
  title,
  isOpen,
  onToggle,
  children,
}) => (
  <div className="border border-gray-200 rounded-lg bg-white">
    <button
      type="button"
      onClick={onToggle}
      className={`w-full h-9 px-3.5 flex items-center justify-between text-left bg-gray-50/80 hover:bg-gray-100/80 transition-[background-color] cursor-pointer outline-none focus:outline-none focus-visible:outline-none border-b ${
        isOpen ? "rounded-t-lg border-gray-200" : "rounded-lg border-transparent"
      }`}
    >
      <span className="text-[12px] font-semibold text-[#051D35]">
        {title}
      </span>
      <ChevronDown
        size={14}
        className={`text-gray-500 transition-transform duration-150 ${isOpen ? "rotate-180 text-[#BE9662]" : ""}`}
      />
    </button>
    {isOpen && <div className="p-3.5 space-y-3">{children}</div>}
  </div>
);

export type FormLayoutVariant = "client" | "ownerLead" | "propertyInternal";

interface PropertyCriteriaAccordionFormProps {
  role: "Chirias" | "Cumparator";
  mode?: "lead" | "property";
  formVariant?: FormLayoutVariant;
  state: PropertyCriteriaFormState;
  onChange: React.Dispatch<React.SetStateAction<PropertyCriteriaFormState>>;
  contacts?: Contact[];
  staffMembers?: StaffMember[];
  properties?: Lead[];
  disabled?: boolean;
  firstInputRef?: React.RefObject<HTMLInputElement | null>;
  hideInteresati?: boolean;
  hidePropuse?: boolean;
  hidePersonAdvanced?: boolean;
  showAdditionalSections?: boolean;
}

type AccordionKey =
  | "persoana"
  | "persoanaAvansat"
  | "pjAvansat"
  | "reprezentant"
  | "agent"
  | "intermediere"
  | "situatieActe"
  | "chiriasDorit"
  | "cumparatorDorit"
  | "pretConditii"
  | "introducere"
  | "interesati"
  | "propuse"
  | "alteInformatii"
  | "imobil"
  | "imobilAvansat"
  | "bloc"
  | "imprejurimi"
  | "transport"
  | "galerieMedia";

export const PropertyCriteriaAccordionForm: React.FC<PropertyCriteriaAccordionFormProps> = ({
  role,
  mode = "lead",
  formVariant,
  state,
  onChange,
  contacts = [],
  staffMembers = [],
  properties = [],
  disabled = false,
  firstInputRef,
  hidePersonAdvanced = false,
}) => {
  const resolvedVariant: FormLayoutVariant =
    formVariant || (mode === "property" ? "propertyInternal" : "client");
  const [openAccordion, setOpenAccordion] = useState<AccordionKey>("persoana");
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    persoana: true,
    agent: true,
    pretConditii: true,
  });
  const [photoUrlDraft, setPhotoUrlDraft] = useState("");
  const mediaFileInputRef = useRef<HTMLInputElement | null>(null);

  const isSectionOpen = (key: AccordionKey): boolean => Boolean(openSections[key]);
  const toggleSection = (key: AccordionKey) => {
    setOpenAccordion(key);
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };
  const [openMultiDropdown, setOpenMultiDropdown] = useState<
    "rooms" | "baths" | "floors" | null
  >(null);
  const [pendingAutoEditKey, setPendingAutoEditKey] = useState<string | null>(null);

  const syncPrimaryContactFields = (
    nextList: SelectedContactItem[],
    prev: PropertyCriteriaFormState
  ): PropertyCriteriaFormState => {
    const primary = nextList[0];
    return {
      ...prev,
      selectedContacts: nextList,
      selectedContactId: primary?.id || "",
      selectedContactCode: primary?.code || "",
      selectedContactName: primary?.name || "",
      clientName: nextList.map((c) => c.name).join(", "),
      clientPhone:
        nextList
          .map((c) => c.phone)
          .filter(Boolean)
          .join(", ") || "",
      manualContactMode: false,
    };
  };

  const handleEnableManualContactMode = (pendingName = "") => {
    onChange((prev) => {
      const currentList =
        prev.manualContacts && prev.manualContacts.length > 0
          ? [...prev.manualContacts]
          : [prev.manualContact];
      const firstManual = currentList[0];
      const hasExistingManualName = Boolean(
        firstManual.personType === "juridica"
          ? firstManual.denumire.trim()
          : firstManual.lastName.trim() || firstManual.firstName.trim()
      );
      const split = pendingName.trim()
        ? splitFullNameToLastAndFirst(pendingName)
        : !hasExistingManualName && prev.clientName.trim()
          ? splitFullNameToLastAndFirst(prev.clientName)
          : null;
      const nextManualContact: ManualContactFormData = {
        ...firstManual,
        ...(split
          ? firstManual.personType === "juridica"
            ? { denumire: pendingName.trim() || prev.clientName.trim() }
            : { lastName: split.lastName, firstName: split.firstName }
          : {}),
        phone: firstManual.phone || prev.clientPhone || "",
      };
      currentList[0] = nextManualContact;
      return {
        ...prev,
        manualContact: nextManualContact,
        manualContacts: currentList,
        clientName:
          currentList.map(formatManualContactFullName).filter(Boolean).join(", ") ||
          pendingName ||
          prev.clientName,
        clientPhone: currentList.map((c) => c.phone.trim()).filter(Boolean).join(", "),
        selectedContacts: [],
        selectedContactId: "",
        selectedContactCode: "",
        selectedContactName: "",
        manualContactMode: true,
      };
    });
    setTimeout(() => {
      firstInputRef?.current?.focus();
    }, 0);
  };

  const handleManualContactChange = (
    updater: (prev: ManualContactFormData) => ManualContactFormData
  ) => {
    onChange((prev) => {
      const nextManual = updater(prev.manualContact);
      const existingList =
        prev.manualContacts && prev.manualContacts.length > 0
          ? [...prev.manualContacts]
          : [prev.manualContact];
      const nextList =
        nextManual.personType === "juridica"
          ? [nextManual]
          : [nextManual, ...existingList.slice(1)];
      return {
        ...prev,
        manualContact: nextManual,
        manualContacts: nextList,
        clientName: nextList.map(formatManualContactFullName).filter(Boolean).join(", "),
        clientPhone: nextList.map((c) => c.phone.trim()).filter(Boolean).join(", "),
      };
    });
  };

  const handleManualOwnerChangeAt = (
    index: number,
    updater: (prev: ManualContactFormData) => ManualContactFormData
  ) => {
    onChange((prev) => {
      const currentList =
        prev.manualContacts && prev.manualContacts.length > 0
          ? [...prev.manualContacts]
          : [prev.manualContact];
      if (!currentList[index]) return prev;
      const updated = updater(currentList[index]);
      currentList[index] = updated;
      return {
        ...prev,
        manualContact: currentList[0],
        manualContacts: currentList,
        clientName: currentList.map(formatManualContactFullName).filter(Boolean).join(", "),
        clientPhone: currentList.map((c) => c.phone.trim()).filter(Boolean).join(", "),
      };
    });
  };

  const handleManualPersonTypeChange = (nextType: ContactPersonType) => {
    onChange((prev) => {
      const primary = { ...prev.manualContact, personType: nextType };
      const existingList =
        prev.manualContacts && prev.manualContacts.length > 0
          ? prev.manualContacts.map((item) => ({ ...item, personType: nextType }))
          : [primary];
      const nextList = nextType === "juridica" ? [primary] : [primary, ...existingList.slice(1)];
      return {
        ...prev,
        manualContact: primary,
        manualContacts: nextList,
        clientName: nextList.map(formatManualContactFullName).filter(Boolean).join(", "),
        clientPhone: nextList.map((c) => c.phone.trim()).filter(Boolean).join(", "),
      };
    });
  };

  const handleAddManualOwner = () => {
    onChange((prev) => {
      const currentList =
        prev.manualContacts && prev.manualContacts.length > 0
          ? [...prev.manualContacts]
          : [prev.manualContact];
      if (currentList.length >= MAX_MANUAL_OWNERS) return prev;
      const nextList = [
        ...currentList,
        createInitialManualContactData({ personType: "fizica" }),
      ];
      return {
        ...prev,
        manualContact: nextList[0],
        manualContacts: nextList,
      };
    });
  };

  const handleRemoveManualOwner = (index: number) => {
    onChange((prev) => {
      const currentList =
        prev.manualContacts && prev.manualContacts.length > 0
          ? [...prev.manualContacts]
          : [prev.manualContact];
      if (currentList.length <= 1) return prev;
      const nextList = currentList.filter((_, idx) => idx !== index);
      return {
        ...prev,
        manualContact: nextList[0],
        manualContacts: nextList,
        clientName: nextList.map(formatManualContactFullName).filter(Boolean).join(", "),
        clientPhone: nextList.map((c) => c.phone.trim()).filter(Boolean).join(", "),
      };
    });
  };

  const handleBackToContactSearch = () => {
    setPendingAutoEditKey(null);
    onChange((prev) => ({
      ...prev,
      manualContactMode: false,
    }));
    if (
      openAccordion === "persoanaAvansat" ||
      openAccordion === "pjAvansat" ||
      openAccordion === "reprezentant"
    ) {
      setOpenAccordion("persoana");
    }
    setTimeout(() => {
      firstInputRef?.current?.focus();
    }, 0);
  };

  const handleResolveDuplicateContact = (
    matched: MatchedExistingContact,
    openEdit: boolean
  ) => {
    onChange((prev) => syncPrimaryContactFields([matched.item], prev));
    if (
      openAccordion === "persoanaAvansat" ||
      openAccordion === "pjAvansat" ||
      openAccordion === "reprezentant"
    ) {
      setOpenAccordion("persoana");
    }
    setPendingAutoEditKey(openEdit ? matched.item.id || matched.item.code : null);
  };

  const renderManualPhoneWarning = (phoneValue: string) => {
    const matched = findExistingContactByPhone(contacts, phoneValue);
    if (!matched) return null;
    return (
      <DuplicateContactPhoneWarning
        matched={matched}
        disabled={disabled}
        onUse={(m) => handleResolveDuplicateContact(m, false)}
        onEdit={(m) => handleResolveDuplicateContact(m, true)}
      />
    );
  };

  const setField = <K extends keyof PropertyCriteriaFormState>(
    key: K,
    value: PropertyCriteriaFormState[K]
  ) => {
    onChange((prev) => ({ ...prev, [key]: value }));
  };

  const isChirias = role === "Chirias";
  const isCumparator = role === "Cumparator";
  const isOwnerVariant = resolvedVariant === "ownerLead" || resolvedVariant === "propertyInternal";
  const isPropertyInternal = resolvedVariant === "propertyInternal";
  const isPropertyMode = isOwnerVariant;
  const isApartament = state.buildingType === "Apartament";
  const isCasaVila = state.buildingType === "Casa/Vila";
  const isTeren = state.buildingType === "Teren";

  const personAccordionTitle = isOwnerVariant
    ? "Proprietar"
    : isChirias
      ? "Chiriaș"
      : "Cumpărător";

  const personAdvancedAccordionTitle = `${personAccordionTitle} avansat`;

  const propertyAccordionTitle = isApartament
    ? "Informații Apartament"
    : isCasaVila
      ? "Informații Casă / Vilă"
      : isTeren
        ? "Informații Teren"
        : "Informații Spațiu Comercial";

  const selectClass =
    "w-full h-8 px-2.5 text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-[#BE9662] focus:ring-1 focus:ring-[#BE9662] bg-white cursor-pointer disabled:opacity-60";
  const inputClass =
    "w-full h-8 px-2.5 text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-[#BE9662] focus:ring-1 focus:ring-[#BE9662] disabled:opacity-60";

  const handleBuildingTypeChange = (nextType: BuildingCategoryType) => {
    setOpenMultiDropdown(null);
    onChange((prev) => ({
      ...prev,
      buildingType: nextType,
    }));
  };

  const handlePropertyCityChange = (nextCity: string) => {
    onChange((prev) => {
      const cityChanged = prev.propertyCity !== nextCity;
      return {
        ...prev,
        propertyCountry: "România",
        propertyCity: nextCity,
        ...(cityChanged
          ? {
              sector: "",
              zona: "",
              zoneList: [],
              transportTramvaie: [],
              transportAutobuze: [],
              transportTroleibuze: [],
              transportMetrou: [],
            }
          : {}),
      };
    });
  };

  const detectedCity = detectSelectedCity({
    propertyCity: state.propertyCity,
    zoneList: state.zoneList,
  });
  const cityProfile = getCityGeoProfile(detectedCity);

  const splitCsvValues = (raw: string): string[] =>
    String(raw || "")
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const renderPersonCardContent = () => (
    <>
        <div className="grid grid-cols-2 gap-1 bg-gray-100 p-1 rounded-lg">
          <button
            type="button"
            disabled={disabled}
            onClick={handleBackToContactSearch}
            className={`h-7 px-2 text-[11px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${
              !state.manualContactMode
                ? "bg-white text-[#051D35] shadow-xs"
                : "text-gray-600 hover:text-[#051D35]"
            }`}
          >
            <Users size={12} />
            <span>Contact existent</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleEnableManualContactMode()}
            className={`h-7 px-2 text-[11px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${
              state.manualContactMode
                ? "bg-white text-[#051D35] shadow-xs"
                : "text-gray-600 hover:text-[#051D35]"
            }`}
          >
            <UserPlus size={12} />
            <span>Introducere manuală</span>
          </button>
        </div>

        {!state.manualContactMode ? (
          <ContactTagsPicker
            label="Contact"
            contacts={contacts}
            selected={state.selectedContacts}
            onChange={(nextList) =>
              onChange((prev) => syncPrimaryContactFields(nextList, prev))
            }
            disabled={disabled}
            allowInlineEdit
            autoEditContactKey={pendingAutoEditKey}
            onAutoEditHandled={() => setPendingAutoEditKey(null)}
            onSwitchToManual={(pending) => handleEnableManualContactMode(pending)}
            firstInputRef={firstInputRef}
          />
        ) : isPropertyMode && state.manualContact.personType === "fizica" ? (
          (() => {
            const manualOwners =
              state.manualContacts && state.manualContacts.length > 0
                ? state.manualContacts
                : [state.manualContact];
            const ownerSingular = isCumparator ? "Vânzător" : "Proprietar";
            const ownerSingularLower = isCumparator ? "vânzător" : "proprietar";
            return (
              <div className="space-y-3">
                <PersonTypeSelectField
                  value={state.manualContact.personType}
                  onChange={handleManualPersonTypeChange}
                  disabled={disabled}
                />

                {manualOwners.length === 1 ? (
                  <ManualContactBasicFields
                    data={manualOwners[0]}
                    onChange={(updater) => handleManualOwnerChangeAt(0, updater)}
                    disabled={disabled}
                    firstInputRef={firstInputRef}
                    hidePersonType
                    phoneWarning={renderManualPhoneWarning(manualOwners[0].phone)}
                  />
                ) : (
                  <div className="space-y-3">
                    {manualOwners.map((owner, idx) => {
                      const namePreview = formatManualContactFullName(owner);
                      return (
                        <div
                          key={`manual-owner-basic-${idx}`}
                          className="rounded-lg border border-gray-200 bg-gray-50/40 p-3 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-gray-200/80">
                            <span className="text-[11px] font-semibold text-[#051D35] truncate">
                              {ownerSingular} {idx + 1}
                              {namePreview ? ` — ${namePreview}` : ""}
                            </span>
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => handleRemoveManualOwner(idx)}
                              title={`Șterge ${ownerSingularLower}`}
                              aria-label={`Șterge ${ownerSingularLower} ${idx + 1}`}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-gray-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 size={12} />
                              <span>Șterge</span>
                            </button>
                          </div>
                          <ManualContactBasicFields
                            data={owner}
                            onChange={(updater) => handleManualOwnerChangeAt(idx, updater)}
                            disabled={disabled}
                            firstInputRef={idx === 0 ? firstInputRef : undefined}
                            hidePersonType
                            phoneWarning={renderManualPhoneWarning(owner.phone)}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  disabled={disabled || manualOwners.length >= MAX_MANUAL_OWNERS}
                  onClick={handleAddManualOwner}
                  className="w-full h-8 px-3 rounded-md border border-dashed border-gray-300 hover:border-[#BE9662] bg-gray-50/60 hover:bg-[#BE9662]/5 text-[11px] font-semibold text-[#051D35] flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-300 disabled:hover:bg-gray-50/60"
                >
                  <Plus size={13} className="text-[#BE9662]" />
                  <span>
                    Adaugă {ownerSingularLower} ({manualOwners.length}/{MAX_MANUAL_OWNERS})
                  </span>
                </button>
              </div>
            );
          })()
        ) : (
          <ManualContactBasicFields
            data={state.manualContact}
            onChange={handleManualContactChange}
            disabled={disabled}
            firstInputRef={firstInputRef}
            phoneWarning={renderManualPhoneWarning(state.manualContact.phone)}
          />
        )}
    </>
  );

  const handleManualPhotoFiles = (files: FileList | File[]) => {
    const valid = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (valid.length === 0) return;
    valid.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        if (typeof ev.target?.result === "string") {
          const dataUrl = ev.target.result;
          onChange((prev) => ({
            ...prev,
            manualPhotos: [...(prev.manualPhotos || []), dataUrl],
          }));
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleAddManualPhotoUrl = () => {
    const trimmed = photoUrlDraft.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith("/api/") && !trimmed.startsWith("data:image/")) {
      return;
    }
    onChange((prev) => ({
      ...prev,
      manualPhotos: [...(prev.manualPhotos || []), trimmed],
    }));
    setPhotoUrlDraft("");
  };

  return (
    <div className="space-y-3">
      {/* ROW 1: Chiriaș / Cumpărător / Proprietar (left) | Agent (right) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
        <AccordionSection
          title={personAccordionTitle}
          isOpen={isSectionOpen("persoana")}
          onToggle={() => toggleSection("persoana")}
        >
          {renderPersonCardContent()}
        </AccordionSection>

        <AccordionSection
          title="Agent"
          isOpen={isSectionOpen("agent")}
          onToggle={() => toggleSection("agent")}
        >
          <StaffSingleSelectPicker
            label="ID și nume agent"
            staffMembers={staffMembers}
            value={state.selectedAgent}
            onChange={(next) => setField("selectedAgent", next)}
            disabled={disabled}
          />
        </AccordionSection>
      </div>

      {/* 1b. Acordeoane PJ (Informații PJ avansate + Informații reprezentant) */}
      {!hidePersonAdvanced && state.manualContactMode && state.manualContact.personType === "juridica" && (
        <>
          <AccordionSection
            title="Informații PJ avansate"
            isOpen={isSectionOpen("pjAvansat")}
            onToggle={() => toggleSection("pjAvansat")}
          >
            <ManualContactPJAdvancedFields
              data={state.manualContact}
              onChange={handleManualContactChange}
              disabled={disabled}
            />
          </AccordionSection>

          <AccordionSection
            title="Informații reprezentant"
            isOpen={isSectionOpen("reprezentant")}
            onToggle={() => toggleSection("reprezentant")}
          >
            <ManualContactRepresentativesFields
              data={state.manualContact}
              onChange={handleManualContactChange}
              disabled={disabled}
            />
          </AccordionSection>
        </>
      )}

      {/* 1c. Informații Proprietar avansate (PF) */}
      {!hidePersonAdvanced &&
        state.manualContactMode &&
        isPropertyMode &&
        state.manualContact.personType === "fizica" && (
          <AccordionSection
            title={personAdvancedAccordionTitle}
            isOpen={isSectionOpen("persoanaAvansat")}
            onToggle={() => toggleSection("persoanaAvansat")}
          >
            {(() => {
              const manualOwners =
                state.manualContacts && state.manualContacts.length > 0
                  ? state.manualContacts
                  : [state.manualContact];
              const ownerSingular = "Proprietar";
              if (manualOwners.length === 1) {
                return (
                  <ManualContactAdvancedFields
                    data={manualOwners[0]}
                    onChange={(updater) => handleManualOwnerChangeAt(0, updater)}
                    disabled={disabled}
                  />
                );
              }
              return (
                <div className="space-y-3">
                  {manualOwners.map((owner, idx) => {
                    const namePreview = formatManualContactFullName(owner);
                    return (
                      <div
                        key={`manual-owner-adv-${idx}`}
                        className="rounded-lg border border-gray-200 bg-gray-50/40 p-3 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-gray-200/80">
                          <span className="text-[11px] font-semibold text-[#051D35] truncate">
                            {ownerSingular} {idx + 1}
                            {namePreview ? ` — ${namePreview}` : ""}
                          </span>
                        </div>
                        <ManualContactAdvancedFields
                          data={owner}
                          onChange={(updater) => handleManualOwnerChangeAt(idx, updater)}
                          disabled={disabled}
                        />
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </AccordionSection>
        )}

      {/* VANZARI: Informații intermediere (applies to ALL Vânzări forms) */}
      {isCumparator && (
        <AccordionSection
          title="Informații intermediere"
          isOpen={isSectionOpen("intermediere")}
          onToggle={() => toggleSection("intermediere")}
        >
          <IntermediereFormFields
            values={{
              intermediereTip: state.intermediereTip,
              intermediereComision: state.intermediereComision,
              intermediereContract: state.intermediereContract,
              intermediereObservatii: state.intermediereObservatii,
            }}
            onChange={(key, val) => setField(key, val)}
            disabled={disabled}
          />
        </AccordionSection>
      )}

      {/* VANZARI -> Proprietăți & Property Internal: Situație acte -> Cumpărător dorit */}
      {isCumparator && isOwnerVariant && (
        <>
          <AccordionSection
            title="Situație acte"
            isOpen={isSectionOpen("situatieActe")}
            onToggle={() => toggleSection("situatieActe")}
          >
            <SituatieActeFormFields
              values={{
                acteTipProprietate: state.acteTipProprietate,
                acteCadastruIntabulare: state.acteCadastruIntabulare,
                acteCertificatEnergetic: state.acteCertificatEnergetic,
                acteSarciniIpoteci: state.acteSarciniIpoteci,
                acteObservatii: state.acteObservatii,
              }}
              onChange={(key, val) => setField(key, val)}
              disabled={disabled}
            />
          </AccordionSection>

          <AccordionSection
            title="Profil cumpărător"
            isOpen={isSectionOpen("cumparatorDorit")}
            onToggle={() => toggleSection("cumparatorDorit")}
          >
            <CumparatorDoritFormFields
              values={{
                cumparatorDoritTipFinantare: state.cumparatorDoritTipFinantare,
                cumparatorDoritSumaCash: state.cumparatorDoritSumaCash,
                cumparatorDoritSumaCredit: state.cumparatorDoritSumaCredit,
                cumparatorDoritStadiuFinantare: state.cumparatorDoritStadiuFinantare,
              }}
              onChange={(key, val) =>
                setField(key, val as PropertyCriteriaFormState[typeof key])
              }
              disabled={disabled}
            />
          </AccordionSection>
        </>
      )}

      {/* INCHIRIERI -> Proprietăți & Property Internal: Profil chiriaș */}
      {isChirias && isOwnerVariant && (
        <AccordionSection
          title="Profil chiriaș"
          isOpen={isSectionOpen("chiriasDorit")}
          onToggle={() => toggleSection("chiriasDorit")}
        >
          <ChiriasDoritFormFields
            values={{
              chiriasDoritProfil: state.chiriasDoritProfil,
              chiriasDoritCategoriiEvitat: state.chiriasDoritCategoriiEvitat,
              chiriasDoritAnimale: state.chiriasDoritAnimale,
              chiriasDoritFumatori: state.chiriasDoritFumatori,
              chiriasDoritObservatii: state.chiriasDoritObservatii,
            }}
            onChange={(key, val) =>
              setField(key, val as PropertyCriteriaFormState[typeof key])
            }
            disabled={disabled}
          />
        </AccordionSection>
      )}

      {/* Preț și condiții (ALL forms) */}
      <AccordionSection
        title="Preț și condiții"
        isOpen={isSectionOpen("pretConditii")}
        onToggle={() => toggleSection("pretConditii")}
      >
        {/* Row 1: Preț | Disponibilitate */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Preț
            </label>
            <input
              type="text"
              value={state.pret}
              onChange={(e) => setField("pret", e.target.value)}
              placeholder={isChirias ? "ex. 600 € / lună" : "ex. 120.000 €"}
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Disponibilitate
            </label>
            <input
              type="text"
              value={state.disponibilitate}
              onChange={(e) => setField("disponibilitate", e.target.value)}
              placeholder="ex. Imediată"
              className={inputClass}
            />
          </div>
        </div>

        {isChirias ? (
          <>
            {/* Row 2: Avans | Garanție */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Avans
                </label>
                <input
                  type="text"
                  value={state.avans}
                  onChange={(e) => setField("avans", e.target.value)}
                  placeholder="ex. 1 lună"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Garanție
                </label>
                <input
                  type="text"
                  value={state.garantie}
                  onChange={(e) => setField("garantie", e.target.value)}
                  placeholder="ex. 1 lună"
                  className={inputClass}
                />
              </div>
            </div>

            {/* Row 3: Durată minimă contract | Comision */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Durată minimă contract
                </label>
                <select
                  value={state.chiriasDoritDurataMinima}
                  onChange={(e) => setField("chiriasDoritDurataMinima", e.target.value)}
                  className={selectClass}
                >
                  <option value="">Selectează...</option>
                  {CHIRIAS_DORIT_DURATA_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Comision
                </label>
                <input
                  type="text"
                  value={state.comision}
                  onChange={(e) => setField("comision", e.target.value)}
                  placeholder="ex. 50% + TVA"
                  className={inputClass}
                />
              </div>
            </div>
          </>
        ) : isOwnerVariant ? (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                TVA
              </label>
              <input
                type="text"
                value={state.tva}
                onChange={(e) => setField("tva", e.target.value)}
                placeholder="ex. Scutit de TVA / + TVA"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                Comision
              </label>
              <input
                type="text"
                value={state.comision}
                onChange={(e) => setField("comision", e.target.value)}
                placeholder="ex. 2% + TVA"
                className={inputClass}
              />
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  TVA
                </label>
                <input
                  type="text"
                  value={state.tva}
                  onChange={(e) => setField("tva", e.target.value)}
                  placeholder="ex. Scutit de TVA / + TVA"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Finanțare
                </label>
                <input
                  type="text"
                  value={state.modalitateAchizitie}
                  onChange={(e) => setField("modalitateAchizitie", e.target.value)}
                  placeholder="ex. Credit bancar / fonduri proprii"
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                Comision
              </label>
              <input
                type="text"
                value={state.comision}
                onChange={(e) => setField("comision", e.target.value)}
                placeholder="ex. 2% + TVA"
                className={inputClass}
              />
            </div>
          </>
        )}
      </AccordionSection>

      {/* Introducere (Proprietăți -> Add new property internal variant ONLY) */}
      {isPropertyInternal && (
        <AccordionSection
          title="Introducere"
          isOpen={isSectionOpen("introducere")}
          onToggle={() => toggleSection("introducere")}
        >
          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Titlu proprietate
            </label>
            <input
              type="text"
              value={state.propertyTitle}
              onChange={(e) => setField("propertyTitle", e.target.value)}
              placeholder="ex. Apartament 2 camere, decomandat, metrou, parcare..."
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Descriere
            </label>
            <AutoResizeTextarea
              sizeVariant="sm"
              value={state.requirements}
              onChange={(e) => setField("requirements", e.target.value)}
              placeholder="Descrierea proprietății..."
              disabled={disabled}
            />
          </div>
        </AccordionSection>
      )}

      {/* Informații Apartament */}
      <AccordionSection
        title={propertyAccordionTitle}
        isOpen={isSectionOpen("imobil")}
        onToggle={() => toggleSection("imobil")}
      >
        {/* Row 1: Categorie | Compartimentare */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Categorie
            </label>
            <select
              value={state.buildingType}
              onChange={(e) => handleBuildingTypeChange(e.target.value as BuildingCategoryType)}
              className={selectClass}
            >
              {BUILDING_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Compartimentare
            </label>
            <select
              value={state.compartimentare}
              onChange={(e) => setField("compartimentare", e.target.value)}
              className={selectClass}
            >
              <option value="">Selectează...</option>
              {COMPARTIMENTARE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Camere | Băi */}
        <div className="grid grid-cols-2 gap-3">
          <MultiSelectDropdown
            label="Camere"
            options={NUMAR_CAMERE_OPTIONS}
            selected={state.selectedRooms}
            onChange={(next) => setField("selectedRooms", next)}
            isOpen={openMultiDropdown === "rooms"}
            onToggleOpen={() =>
              setOpenMultiDropdown((prev) => (prev === "rooms" ? null : "rooms"))
            }
            onClose={() =>
              setOpenMultiDropdown((prev) => (prev === "rooms" ? null : prev))
            }
            disabled={disabled}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <MultiSelectDropdown
            label="Băi"
            options={NUMAR_BAI_OPTIONS}
            selected={state.selectedBaths}
            onChange={(next) => setField("selectedBaths", next)}
            isOpen={openMultiDropdown === "baths"}
            onToggleOpen={() =>
              setOpenMultiDropdown((prev) => (prev === "baths" ? null : "baths"))
            }
            onClose={() =>
              setOpenMultiDropdown((prev) => (prev === "baths" ? null : prev))
            }
            disabled={disabled}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>

        {/* Row 3: Etaj | Etaje bloc */}
        <div className="grid grid-cols-2 gap-3">
          <MultiSelectDropdown
            label="Etaj"
            options={ETAJ_OPTIONS}
            selected={state.selectedFloors}
            onChange={(next) => setField("selectedFloors", next)}
            isOpen={openMultiDropdown === "floors"}
            onToggleOpen={() =>
              setOpenMultiDropdown((prev) => (prev === "floors" ? null : "floors"))
            }
            onClose={() =>
              setOpenMultiDropdown((prev) => (prev === "floors" ? null : prev))
            }
            disabled={disabled}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Etaje bloc
            </label>
            <input
              type="number"
              min={1}
              max={60}
              value={state.totalFloors}
              onChange={(e) => setField("totalFloors", e.target.value)}
              placeholder="ex. 10"
              className={inputClass}
            />
          </div>
        </div>

        {/* Row 4: Mobilare | Utilare */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Mobilare
            </label>
            <select
              value={state.mobilare}
              onChange={(e) => setField("mobilare", e.target.value)}
              className={selectClass}
            >
              <option value="">Selectează...</option>
              {MOBILARE_UTILARE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Utilare
            </label>
            <select
              value={state.utilare}
              onChange={(e) => setField("utilare", e.target.value)}
              className={selectClass}
            >
              <option value="">Selectează...</option>
              {MOBILARE_UTILARE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 5: Tip parcare | Locuri parcare */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Tip parcare
            </label>
            <select
              value={state.tipParcare}
              onChange={(e) => setField("tipParcare", e.target.value)}
              className={selectClass}
            >
              <option value="">Selectează...</option>
              {TIP_PARCARE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Locuri parcare
            </label>
            <select
              value={state.numarLocuriParcare}
              onChange={(e) => setField("numarLocuriParcare", e.target.value)}
              className={selectClass}
            >
              <option value="">Selectează...</option>
              {NUMAR_LOCURI_PARCARE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          </div>
        </div>

        {isPropertyMode ? (
          <>
            {/* Row 6: Oraș | Sector */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Oraș
                </label>
                <select
                  value={state.propertyCity}
                  onChange={(e) => handlePropertyCityChange(e.target.value)}
                  disabled={disabled}
                  className={selectClass}
                >
                  <option value="">Selectează orașul...</option>
                  {ROMANIAN_CITIES.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Sector
                </label>
                {!state.propertyCity || detectedCity === "București" ? (
                  <select
                    value={state.sector}
                    onChange={(e) => setField("sector", e.target.value)}
                    disabled={disabled}
                    className={selectClass}
                  >
                    <option value="">Selectează sectorul...</option>
                    {SECTOR_OPTIONS.map((sec) => (
                      <option key={sec} value={sec}>
                        {sec}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={state.sector}
                    onChange={(e) => setField("sector", e.target.value)}
                    disabled={disabled}
                    placeholder="ex. Sector / Cartier"
                    className={inputClass}
                  />
                )}
              </div>
            </div>

            {/* Row 7: Strada | Numărul */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Strada
                </label>
                <input
                  type="text"
                  value={state.strada}
                  onChange={(e) => setField("strada", e.target.value)}
                  disabled={disabled}
                  placeholder="ex. Bd. Aviatorilor"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Numărul
                </label>
                <input
                  type="text"
                  value={state.numar}
                  onChange={(e) => setField("numar", e.target.value)}
                  disabled={disabled}
                  placeholder="ex. 12A"
                  className={inputClass}
                />
              </div>
            </div>

            {/* Row 8: Bloc | Scară */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Bloc
                </label>
                <input
                  type="text"
                  value={state.bloc}
                  onChange={(e) => setField("bloc", e.target.value)}
                  disabled={disabled}
                  placeholder="ex. B2"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Scară
                </label>
                <input
                  type="text"
                  value={state.scara}
                  onChange={(e) => setField("scara", e.target.value)}
                  disabled={disabled}
                  placeholder="ex. A"
                  className={inputClass}
                />
              </div>
            </div>

            {/* Row 9: Etaj | Apartament */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Etaj
                </label>
                <input
                  type="text"
                  value={state.adresaEtaj}
                  onChange={(e) => setField("adresaEtaj", e.target.value)}
                  disabled={disabled}
                  placeholder="ex. 4"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Apartament
                </label>
                <input
                  type="text"
                  value={state.apartament}
                  onChange={(e) => setField("apartament", e.target.value)}
                  disabled={disabled}
                  placeholder="ex. 18"
                  className={inputClass}
                />
              </div>
            </div>

            {/* Row 10: Zonă */}
            <TagMultiSelect
              label="Zonă"
              options={cityProfile?.zones || ZONA_OPTIONS}
              selected={state.zoneList}
              onChange={(next) =>
                onChange((prev) => ({
                  ...prev,
                  zoneList: next,
                  zona: next.join(", "),
                }))
              }
              placeholder={
                detectedCity
                  ? `Caută zonă în ${detectedCity}...`
                  : "Caută zonă..."
              }
              requireQueryToOpen={!cityProfile}
              maxVisibleOptions={10}
              allowCustom
              disabled={disabled}
              size="sm"
              labelClassName={FORM_FIELD_LABEL_CLASS}
            />

            {/* Horizontal dashed divider */}
            <DashedAccordionDivider className="-mx-3.5 w-[calc(100%+1.75rem)] my-1" />

            {/* Row 11: Anul construcției | Anul ultimei renovări */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Anul construcției
                </label>
                <input
                  type="number"
                  min={1900}
                  max={2035}
                  value={state.anulConstructiei}
                  onChange={(e) => setField("anulConstructiei", e.target.value)}
                  placeholder="ex. 2018"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Anul ultimei renovări
                </label>
                <input
                  type="number"
                  min={1900}
                  max={2035}
                  value={state.anulUltimeiRenovari}
                  onChange={(e) => setField("anulUltimeiRenovari", e.target.value)}
                  placeholder="ex. 2024"
                  className={inputClass}
                />
              </div>
            </div>

            {/* Row 12: Suprafață utilă (mp) | Suprafață construită (mp) */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Suprafață utilă (mp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={state.suprafataUtila}
                  onChange={(e) => setField("suprafataUtila", e.target.value)}
                  placeholder="ex. 55"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Suprafață construită (mp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={state.suprafataConstruita}
                  onChange={(e) => setField("suprafataConstruita", e.target.value)}
                  placeholder="ex. 66"
                  className={inputClass}
                />
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Row 6: Țară (blocat România) | Oraș */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Țară
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value="România"
                    disabled
                    readOnly
                    className="w-full h-8 pl-2.5 pr-7 text-xs font-normal border border-gray-200 rounded-md bg-gray-100 text-gray-500 cursor-not-allowed"
                  />
                  <Lock
                    size={12}
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Oraș
                </label>
                <select
                  value={state.propertyCity}
                  onChange={(e) => handlePropertyCityChange(e.target.value)}
                  disabled={disabled}
                  className={selectClass}
                >
                  <option value="">Selectează orașul...</option>
                  {ROMANIAN_CITIES.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Row 7: Zone preferate (multiselect as tags) */}
            <TagMultiSelect
              label="Zone preferate"
              options={cityProfile?.zones || ZONA_OPTIONS}
              selected={state.zoneList}
              onChange={(next) => setField("zoneList", next)}
              placeholder={
                detectedCity
                  ? `Caută zonă în ${detectedCity}...`
                  : "Caută zonă..."
              }
              requireQueryToOpen={!cityProfile}
              maxVisibleOptions={10}
              allowCustom
              disabled={disabled}
              size="sm"
              labelClassName={FORM_FIELD_LABEL_CLASS}
            />
          </>
        )}
      </AccordionSection>

      {/* Informații Apartament Avansate (client mode) */}
      {!isPropertyMode && (
        <AccordionSection
          title="Informații Apartament Avansate"
          isOpen={isSectionOpen("imobilAvansat")}
          onToggle={() => toggleSection("imobilAvansat")}
        >
          {/* Row 1: Suprafață utilă minimă (mp) | Suprafață utilă maximă (mp) */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                Suprafață utilă minimă (mp)
              </label>
              <input
                type="number"
                min={0}
                value={state.suprafataUtilaMin}
                onChange={(e) => setField("suprafataUtilaMin", e.target.value)}
                placeholder="ex. 50"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                Suprafață utilă maximă (mp)
              </label>
              <input
                type="number"
                min={0}
                value={state.suprafataUtilaMax}
                onChange={(e) => setField("suprafataUtilaMax", e.target.value)}
                placeholder="ex. 90"
                className={inputClass}
              />
            </div>
          </div>

          {/* Row 2: Suprafață construită minimă (mp) | Suprafață construită maximă (mp) */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                Suprafață construită minimă (mp)
              </label>
              <input
                type="number"
                min={0}
                value={state.suprafataConstruitaMin}
                onChange={(e) => setField("suprafataConstruitaMin", e.target.value)}
                placeholder="ex. 60"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                Suprafață construită maximă (mp)
              </label>
              <input
                type="number"
                min={0}
                value={state.suprafataConstruitaMax}
                onChange={(e) => setField("suprafataConstruitaMax", e.target.value)}
                placeholder="ex. 110"
                className={inputClass}
              />
            </div>
          </div>

          {/* Row 3: Sursă încălzire | Metodă încălzire */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                Sursă încălzire
              </label>
              <select
                value={state.sistemIncalzire}
                onChange={(e) => setField("sistemIncalzire", e.target.value)}
                className={selectClass}
              >
                <option value="">Selectează...</option>
                {SISTEM_INCALZIRE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                Metodă încălzire
              </label>
              <select
                value={state.metodaIncalzire}
                onChange={(e) => setField("metodaIncalzire", e.target.value)}
                className={selectClass}
              >
                <option value="">Selectează...</option>
                {METODA_INCALZIRE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 4: Sursă răcire | Metodă răcire */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                Sursă răcire
              </label>
              <select
                value={state.sursaRacire}
                onChange={(e) => setField("sursaRacire", e.target.value)}
                className={selectClass}
              >
                <option value="">Selectează...</option>
                {SURSA_RACIRE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                Metodă răcire
              </label>
              <select
                value={state.metodaRacire}
                onChange={(e) => setField("metodaRacire", e.target.value)}
                className={selectClass}
              >
                <option value="">Selectează...</option>
                {METODA_RACIRE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>
          </div>
        </AccordionSection>
      )}

      {/* Informații Bloc */}
      <AccordionSection
        title="Informații bloc"
        isOpen={isSectionOpen("bloc")}
        onToggle={() => toggleSection("bloc")}
      >
        {/* Row 0 (Lead / Cerere): Anul construcției minim | Anul construcției maxim */}
        {!isPropertyMode && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                Anul construcției minim
              </label>
              <input
                type="number"
                min={1900}
                max={2035}
                value={state.anConstructieMin}
                onChange={(e) => setField("anConstructieMin", e.target.value)}
                placeholder="ex. 2005"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                Anul construcției maxim
              </label>
              <input
                type="number"
                min={1900}
                max={2035}
                value={state.anConstructieMax}
                onChange={(e) => setField("anConstructieMax", e.target.value)}
                placeholder="ex. 2025"
                className={inputClass}
              />
            </div>
          </div>
        )}

        {/* Row 1: Lift | Rampe persoane dizabilități */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Lift
            </label>
            <select
              value={state.lift}
              onChange={(e) => setField("lift", e.target.value)}
              className={selectClass}
            >
              <option value="">Selectează...</option>
              {LIFT_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Rampe persoane dizabilități
            </label>
            <select
              value={state.rampeDizabilitati}
              onChange={(e) => setField("rampeDizabilitati", e.target.value)}
              className={selectClass}
            >
              <option value="">Selectează...</option>
              {RAMPE_DIZABILITATI_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Acces | Spații (multiselect as tags) */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
              Acces
            </label>
            <input
              type="text"
              value={state.blocAcces}
              onChange={(e) => setField("blocAcces", e.target.value)}
              placeholder="ex. Tag magnetic, interfon"
              className={inputClass}
            />
          </div>

          <TagMultiSelect
            label="Spații"
            options={BLOC_SPATII_OPTIONS}
            selected={state.blocSpatiiList}
            onChange={(next) =>
              onChange((prev) => ({
                ...prev,
                blocSpatiiList: next,
                blocSpatii: next.join(", "),
              }))
            }
            placeholder="Selectează spații..."
            allowCustom
            disabled={disabled}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>

        {/* Row 3: Dotări (multiselect as tags) | Servicii (multiselect as tags) */}
        <div className="grid grid-cols-2 gap-3">
          <TagMultiSelect
            label="Dotări"
            options={BLOC_DOTARI_OPTIONS}
            selected={state.blocDotariList}
            onChange={(next) =>
              onChange((prev) => ({
                ...prev,
                blocDotariList: next,
                blocDotari: next.join(", "),
              }))
            }
            placeholder="Selectează dotări..."
            allowCustom
            disabled={disabled}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <TagMultiSelect
            label="Servicii"
            options={BLOC_SERVICII_OPTIONS}
            selected={state.blocServiciiList}
            onChange={(next) =>
              onChange((prev) => ({
                ...prev,
                blocServiciiList: next,
                blocServicii: next.join(", "),
              }))
            }
            placeholder="Selectează servicii..."
            allowCustom
            disabled={disabled}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>
      </AccordionSection>

      {/* Informații cartier */}
      <AccordionSection
        title="Informații cartier"
        isOpen={isSectionOpen("imprejurimi")}
        onToggle={() => toggleSection("imprejurimi")}
      >
        {!cityProfile ? (
          <div className="flex items-center gap-2 px-2.5 py-2 rounded-md bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
            <MapPin size={13} className="shrink-0 text-amber-600" />
            <span>
              Selectează mai întâi <strong>Orașul</strong> în {propertyAccordionTitle} pentru a încărca datele specifice orașului.
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
            <MapPin size={12} className="text-[#BE9662] shrink-0" />
            <span>
              Date încărcate pentru <strong className="text-[#051D35]">{cityProfile.city}</strong>
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <TagMultiSelect
            label="Educație"
            options={cityProfile?.imprejurimi.educatie || []}
            selected={splitCsvValues(state.imprejurimiEducatie)}
            onChange={(next) => setField("imprejurimiEducatie", next.join(", "))}
            placeholder={
              cityProfile ? `Educație în ${cityProfile.city}...` : "Selectează orașul mai întâi"
            }
            allowCustom
            disabled={disabled || !cityProfile}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <TagMultiSelect
            label="Comerț"
            options={cityProfile?.imprejurimi.comert || []}
            selected={splitCsvValues(state.imprejurimiComert)}
            onChange={(next) => setField("imprejurimiComert", next.join(", "))}
            placeholder={
              cityProfile ? `Comerț în ${cityProfile.city}...` : "Selectează orașul mai întâi"
            }
            allowCustom
            disabled={disabled || !cityProfile}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <TagMultiSelect
            label="Benzinării"
            options={cityProfile?.imprejurimi.benzinarii || []}
            selected={splitCsvValues(state.imprejurimiBenzinarii)}
            onChange={(next) => setField("imprejurimiBenzinarii", next.join(", "))}
            placeholder={
              cityProfile ? `Benzinării în ${cityProfile.city}...` : "Selectează orașul mai întâi"
            }
            allowCustom
            disabled={disabled || !cityProfile}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <TagMultiSelect
            label="Sănătate"
            options={cityProfile?.imprejurimi.sanatate || []}
            selected={splitCsvValues(state.imprejurimiSanatate)}
            onChange={(next) => setField("imprejurimiSanatate", next.join(", "))}
            placeholder={
              cityProfile ? `Sănătate în ${cityProfile.city}...` : "Selectează orașul mai întâi"
            }
            allowCustom
            disabled={disabled || !cityProfile}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <TagMultiSelect
            label="Relaxare"
            options={cityProfile?.imprejurimi.relaxare || []}
            selected={splitCsvValues(state.imprejurimiRelaxare)}
            onChange={(next) => setField("imprejurimiRelaxare", next.join(", "))}
            placeholder={
              cityProfile ? `Relaxare în ${cityProfile.city}...` : "Selectează orașul mai întâi"
            }
            allowCustom
            disabled={disabled || !cityProfile}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <TagMultiSelect
            label="Divertisment"
            options={cityProfile?.imprejurimi.divertisment || []}
            selected={splitCsvValues(state.imprejurimiDivertisment)}
            onChange={(next) => setField("imprejurimiDivertisment", next.join(", "))}
            placeholder={
              cityProfile ? `Divertisment în ${cityProfile.city}...` : "Selectează orașul mai întâi"
            }
            allowCustom
            disabled={disabled || !cityProfile}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>

        <TagMultiSelect
          label="Obiective"
          options={cityProfile?.imprejurimi.obiective || []}
          selected={splitCsvValues(state.imprejurimiObiective)}
          onChange={(next) => setField("imprejurimiObiective", next.join(", "))}
          placeholder={
            cityProfile ? `Obiective în ${cityProfile.city}...` : "Selectează orașul mai întâi"
          }
          allowCustom
          disabled={disabled || !cityProfile}
          size="sm"
          labelClassName={FORM_FIELD_LABEL_CLASS}
        />
      </AccordionSection>

      {/* Informații transport */}
      <AccordionSection
        title="Informații transport"
        isOpen={isSectionOpen("transport")}
        onToggle={() => toggleSection("transport")}
      >
        {!cityProfile ? (
          <div className="flex items-center gap-2 px-2.5 py-2 rounded-md bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
            <MapPin size={13} className="shrink-0 text-amber-600" />
            <span>
              Selectează mai întâi <strong>Orașul</strong> în {propertyAccordionTitle} pentru a încărca liniile de transport specifice.
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
            <MapPin size={12} className="text-[#BE9662] shrink-0" />
            <span>
              Transport public încărcat pentru <strong className="text-[#051D35]">{cityProfile.city}</strong>
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <TagMultiSelect
            label="Tramvaie"
            options={cityProfile?.transport.tramvaie || []}
            selected={state.transportTramvaie}
            onChange={(next) => setField("transportTramvaie", next)}
            placeholder={
              !cityProfile
                ? "Selectează orașul mai întâi"
                : cityProfile.transport.tramvaie.length === 0
                  ? `Indisponibil în ${cityProfile.city}`
                  : `Linii tramvai ${cityProfile.city}...`
            }
            allowCustom={Boolean(cityProfile && cityProfile.transport.tramvaie.length > 0)}
            disabled={disabled || !cityProfile || cityProfile.transport.tramvaie.length === 0}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <TagMultiSelect
            label="Autobuze"
            options={cityProfile?.transport.autobuze || []}
            selected={state.transportAutobuze}
            onChange={(next) => setField("transportAutobuze", next)}
            placeholder={
              !cityProfile
                ? "Selectează orașul mai întâi"
                : `Linii autobuz ${cityProfile.city}...`
            }
            allowCustom={Boolean(cityProfile)}
            disabled={disabled || !cityProfile}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <TagMultiSelect
            label="Troleibuze"
            options={cityProfile?.transport.troleibuze || []}
            selected={state.transportTroleibuze}
            onChange={(next) => setField("transportTroleibuze", next)}
            placeholder={
              !cityProfile
                ? "Selectează orașul mai întâi"
                : cityProfile.transport.troleibuze.length === 0
                  ? `Indisponibil în ${cityProfile.city}`
                  : `Linii troleibuz ${cityProfile.city}...`
            }
            allowCustom={Boolean(cityProfile && cityProfile.transport.troleibuze.length > 0)}
            disabled={disabled || !cityProfile || cityProfile.transport.troleibuze.length === 0}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />

          <TagMultiSelect
            label="Metrou"
            options={cityProfile?.transport.metrou || []}
            selected={state.transportMetrou}
            onChange={(next) => setField("transportMetrou", next)}
            placeholder={
              !cityProfile
                ? "Selectează orașul mai întâi"
                : cityProfile.transport.metrou.length === 0
                  ? `Indisponibil în ${cityProfile.city}`
                  : `Linii / stații metrou ${cityProfile.city}...`
            }
            allowCustom={Boolean(cityProfile && cityProfile.transport.metrou.length > 0)}
            disabled={disabled || !cityProfile || cityProfile.transport.metrou.length === 0}
            size="sm"
            labelClassName={FORM_FIELD_LABEL_CLASS}
          />
        </div>
      </AccordionSection>

      {/* Alte informații (ALL forms — positioned after Informații transport) */}
      <AccordionSection
        title="Alte informații"
        isOpen={isSectionOpen("alteInformatii")}
        onToggle={() => toggleSection("alteInformatii")}
      >
        <div>
          <label className="block text-[11px] font-semibold text-gray-700 mb-1">
            Note și observații
          </label>
          <AutoResizeTextarea
            sizeVariant="sm"
            value={state.notes}
            onChange={(e) => setField("notes", e.target.value)}
            placeholder="Note și observații suplimentare..."
            disabled={disabled}
          />
        </div>
      </AccordionSection>

      {/* Galerie media (Proprietăți -> Add new property internal variant ONLY) */}
      {isPropertyInternal && (
        <AccordionSection
          title={`Galerie media (${state.manualPhotos.length})`}
          isOpen={isSectionOpen("galerieMedia")}
          onToggle={() => toggleSection("galerieMedia")}
        >
          <div className="space-y-3">
            <div
              onClick={() => mediaFileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  handleManualPhotoFiles(e.dataTransfer.files);
                }
              }}
              className="p-3 rounded-lg border border-dashed border-gray-300 bg-gray-50/70 hover:border-[#BE9662] hover:bg-amber-50/20 transition-colors cursor-pointer flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 text-[11px] text-gray-600">
                <Upload size={13} className="text-[#BE9662] shrink-0" />
                <span>Încarcă sau trage fotografii (JPG, PNG, WEBP)</span>
              </div>
              <span className="h-7 px-2.5 rounded-md bg-white border border-gray-200 text-[11px] font-semibold text-[#051D35] flex items-center gap-1 shrink-0">
                <Plus size={11} className="text-[#BE9662]" />
                <span>Adaugă</span>
              </span>
              <input
                ref={mediaFileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    handleManualPhotoFiles(e.target.files);
                    e.target.value = "";
                  }
                }}
              />
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <LinkIcon
                  size={12}
                  className="text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  value={photoUrlDraft}
                  onChange={(e) => setPhotoUrlDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddManualPhotoUrl();
                    }
                  }}
                  placeholder="Sau lipește URL imagine (https://...)"
                  className="w-full h-8 pl-7 pr-2.5 text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-[#BE9662] focus:ring-1 focus:ring-[#BE9662]"
                />
              </div>
              <button
                type="button"
                onClick={handleAddManualPhotoUrl}
                className="h-8 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[11px] font-semibold text-[#051D35] cursor-pointer shrink-0"
              >
                Adaugă URL
              </button>
            </div>

            {state.manualPhotos.length > 0 ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {state.manualPhotos.map((src, idx) => (
                  <div
                    key={`manual-photo-${idx}`}
                    className="relative aspect-[4/3] rounded-md overflow-hidden border border-gray-200 bg-gray-100 group"
                  >
                    <img
                      src={src}
                      alt={`Foto ${idx + 1}`}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                    <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[9px] tabular-nums">
                      {idx === 0 ? "Copertă" : `#${idx + 1}`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          manualPhotos: prev.manualPhotos.filter((_, i) => i !== idx),
                        }))
                      }
                      className="absolute top-1 right-1 h-5 w-5 rounded bg-white/90 hover:bg-red-600 text-gray-700 hover:text-white flex items-center justify-center cursor-pointer"
                      title="Șterge"
                    >
                      <X size={10} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-4 text-center rounded-md border border-dashed border-gray-200 bg-gray-50/50 text-[11px] text-gray-400 flex flex-col items-center gap-1">
                <ImageIcon size={16} className="text-gray-300" />
                <span>Nicio fotografie atașată</span>
              </div>
            )}
          </div>
        </AccordionSection>
      )}
    </div>
  );
};

function formatRange(minVal: string, maxVal: string, suffix = ""): string {
  const a = minVal.trim();
  const b = maxVal.trim();
  if (a && b) return `${a} - ${b}${suffix}`;
  if (a) return `${a}${suffix}`;
  if (b) return `${b}${suffix}`;
  return "";
}

function mapComercialSubcategoryToCanonical(sub: string): string {
  if (sub === "Birouri") return "Spatiu Birou";
  if (sub === "Industrial") return "Spatiu Industrial";
  if (sub === "Hotel/Pensiune") return "Hotel/Pensiune";
  if (sub === "Proprietăți speciale") return "Proprietati Speciale";
  if (sub === "Teren investiții") return "Teren";
  return "Spatiu Comercial";
}

export function buildLeadPayloadFromCriteria(params: {
  state: PropertyCriteriaFormState;
  role: "Chirias" | "Cumparator";
  mode: "lead" | "property";
  status: LeadStatus;
}): Omit<Lead, "id" | "createdAt" | "updatedAt" | "lastMovedAt"> {
  const { state, role, mode, status } = params;
  const isProperty = mode === "property";
  const transactionType: "Vânzare" | "Închiriere" =
    role === "Chirias" ? "Închiriere" : "Vânzare";

  const isComercial = state.buildingType === "Spatiu Comercial";
  const canonicalCategory = isComercial
    ? mapComercialSubcategoryToCanonical(state.comercialCategorie)
    : state.buildingType;

  const rawPret = state.pret.trim();
  const rawMinB = state.minBudget.trim();
  const rawMaxB = state.maxBudget.trim();
  const displayBudget =
    rawPret
      ? rawPret
      : rawMinB && rawMaxB
        ? `${rawMinB} - ${rawMaxB} €`
        : rawMaxB
          ? `${rawMaxB} €`
          : rawMinB
            ? `${rawMinB} €`
            : "La cerere";

  const numericPrice = parseFloat((rawPret || rawMaxB || rawMinB).replace(/[^\d.]/g, ""));
  const realZoneStr = (state.zona || "").trim() || state.zoneList.join(", ");
  const zoneStr = realZoneStr || "Nespecificat";
  const roomsStr = state.selectedRooms.join(", ");
  const bathsStr = state.selectedBaths.join(", ");
  const floorStr = state.selectedFloors.join(", ");
  const parcareSummary = [state.tipParcare, state.numarLocuriParcare].filter(Boolean).join(" • ");

  const roleLabel = role === "Chirias" ? "Chiriaș" : "Cumpărător";
  const categoryDisplay =
    state.buildingType === "Casa/Vila"
      ? "Casă / Vilă"
      : state.buildingType === "Spatiu Comercial"
        ? state.comercialCategorie || "Spațiu Comercial"
        : state.buildingType;

  const titleZoneSuffix = realZoneStr ? ` - ${realZoneStr}` : "";

  const anulConstructiei = state.anulConstructiei.trim();
  const anulUltimeiRenovari = state.anulUltimeiRenovari.trim();
  const suprafataUtilaVal = state.suprafataUtila.trim();
  const suprafataConstruitaVal = state.suprafataConstruita.trim();
  const sectorVal = state.sector.trim();
  const stradaVal = state.strada.trim();
  const numarVal = state.numar.trim();
  const blocVal = state.bloc.trim();
  const scaraVal = state.scara.trim();
  const adresaEtajVal = state.adresaEtaj.trim();
  const apartamentVal = state.apartament.trim();

  let automatedPropertyTitle = "";
  if (isProperty && !state.propertyTitle.trim()) {
    const cachedRule = automationSettingsService.getCachedTitleRule();
    if (cachedRule?.enabled) {
      automatedPropertyTitle = buildTitleFromAutomationRule(cachedRule, {
        transactionType,
        categoria: canonicalCategory,
        camere: roomsStr,
        suprafataUtila: suprafataUtilaVal,
        suprafataConstruita: suprafataConstruitaVal,
        etaj: floorStr,
        etajeTotal: state.totalFloors.trim(),
        zona: realZoneStr,
        oras: state.propertyCity || "București",
        mobilat: state.mobilare,
        utilare: state.utilare,
        parcare: parcareSummary,
        petFriendly: "",
        rawTitle: "",
        rawText: state.requirements.trim(),
      });
    }
  }

  const title =
    isProperty
      ? state.propertyTitle.trim() ||
        automatedPropertyTitle ||
        `${categoryDisplay}${roomsStr ? ` ${roomsStr}` : ""} de ${transactionType === "Vânzare" ? "vânzare" : "închiriat"}${titleZoneSuffix}`
      : `${roleLabel}: ${categoryDisplay} ${transactionType === "Vânzare" ? "Cumpărare" : "Închiriere"}${titleZoneSuffix}`;

  const anMin = isProperty ? "" : state.anConstructieMin.trim();
  const anMax = isProperty ? "" : state.anConstructieMax.trim();
  const utilaMin = isProperty ? "" : state.suprafataUtilaMin.trim();
  const utilaMax = isProperty ? "" : state.suprafataUtilaMax.trim();
  const constrMin = isProperty ? "" : state.suprafataConstruitaMin.trim();
  const constrMax = isProperty ? "" : state.suprafataConstruitaMax.trim();

  const anConstructieValue = isProperty ? anulConstructiei : formatRange(anMin, anMax);
  const parsedUsefulArea = parseFloat(isProperty ? suprafataUtilaVal : utilaMin || utilaMax);

  const blocSpatiiStr = state.blocSpatiiList.join(", ") || state.blocSpatii.trim();
  const blocDotariStr = state.blocDotariList.join(", ") || state.blocDotari.trim();
  const blocServiciiStr = state.blocServiciiList.join(", ") || state.blocServicii.trim();

  const agentDisplay = state.selectedAgent
    ? [state.selectedAgent.code ? `#${state.selectedAgent.code}` : "", state.selectedAgent.name]
        .filter(Boolean)
        .join(" ")
    : "";

  const utilaDisplay = isProperty
    ? suprafataUtilaVal
      ? `${suprafataUtilaVal} mp`
      : ""
    : formatRange(utilaMin, utilaMax, " mp");
  const constrDisplay = isProperty
    ? suprafataConstruitaVal
      ? `${suprafataConstruitaVal} mp`
      : ""
    : formatRange(constrMin, constrMax, " mp");

  const criteriiFormular = {
    buildingType: state.buildingType,
    pret: rawPret,
    minBudget: rawMinB,
    maxBudget: rawMaxB,
    disponibilitate: state.disponibilitate.trim(),
    avans: state.avans.trim(),
    garantie: state.garantie.trim(),
    comision: state.comision.trim(),
    modalitateAchizitie: state.modalitateAchizitie,
    cetatenie: state.cetatenie.join(", "),
    animal: state.animal.join(", "),
    terenCategorie: state.terenCategorie,
    terenClasificare: state.terenClasificare,
    comercialCategorie: state.comercialCategorie,
    compartimentare: state.compartimentare,
    selectedRooms: [...state.selectedRooms],
    selectedBaths: [...state.selectedBaths],
    selectedFloors: [...state.selectedFloors],
    totalFloors: state.totalFloors.trim(),
    casaSubsol: Boolean(state.casaSubsol),
    casaDemisol: Boolean(state.casaDemisol),
    casaParter: true,
    casaEtajePesteParter: state.casaEtajePesteParter,
    mobilare: state.mobilare,
    utilare: state.utilare,
    tipParcare: state.tipParcare,
    numarLocuriParcare: state.numarLocuriParcare,
    zoneList: [...state.zoneList],
    zona: realZoneStr,
    sector: sectorVal,
    strada: stradaVal,
    numar: numarVal,
    bloc: blocVal,
    scara: scaraVal,
    adresaEtaj: adresaEtajVal,
    apartament: apartamentVal,
    propertyTitle: state.propertyTitle.trim(),
    requirements: state.requirements.trim(),
    notes: state.notes.trim(),
    anulConstructiei,
    anulUltimeiRenovari,
    anConstructieMin: anMin,
    anConstructieMax: anMax,
    suprafataUtila: suprafataUtilaVal,
    suprafataConstruita: suprafataConstruitaVal,
    suprafataUtilaMin: utilaMin,
    suprafataUtilaMax: utilaMax,
    suprafataConstruitaMin: constrMin,
    suprafataConstruitaMax: constrMax,
    suprafataCurteMin: state.suprafataCurteMin.trim(),
    suprafataCurteMax: state.suprafataCurteMax.trim(),
    suprafataTerenMin: state.suprafataTerenMin.trim(),
    suprafataTerenMax: state.suprafataTerenMax.trim(),
    frontStradal: state.frontStradal.trim(),
    stareInterior: state.stareInterior,
    sistemIncalzire: state.sistemIncalzire,
    metodaIncalzire: state.metodaIncalzire,
    sursaRacire: state.sursaRacire,
    metodaRacire: state.metodaRacire,
    lift: state.lift,
    rampeDizabilitati: state.rampeDizabilitati,
    gradina: state.gradina,
    balcoaneTeraseLogii: [...state.balcoaneTeraseLogii],
    utilitati: [...state.utilitati],
    serviciiImobil: [...state.serviciiImobil],
    selectedContacts: [...state.selectedContacts],
    agentId: state.selectedAgent?.id || "",
    agentCode: state.selectedAgent?.code || "",
    agentName: state.selectedAgent?.name || "",
    agentRole: state.selectedAgent?.role || "",
    agentPhone: state.selectedAgent?.phone || "",
    agentEmail: state.selectedAgent?.email || "",
    interesatiContacts: [...state.interesatiContacts],
    propuseContacts: [...state.propuseContacts],
    interesatDeProperties: [...state.interesatDeProperties],
    propuseProperties: [...state.propuseProperties],
    blocAcces: state.blocAcces.trim(),
    blocSpatii: blocSpatiiStr,
    blocSpatiiList: [...state.blocSpatiiList],
    blocDotari: blocDotariStr,
    blocDotariList: [...state.blocDotariList],
    blocServicii: blocServiciiStr,
    blocServiciiList: [...state.blocServiciiList],
    imprejurimiEducatie: state.imprejurimiEducatie.trim(),
    imprejurimiComert: state.imprejurimiComert.trim(),
    imprejurimiBenzinarii: state.imprejurimiBenzinarii.trim(),
    imprejurimiSanatate: state.imprejurimiSanatate.trim(),
    imprejurimiRelaxare: state.imprejurimiRelaxare.trim(),
    imprejurimiDivertisment: state.imprejurimiDivertisment.trim(),
    imprejurimiObiective: state.imprejurimiObiective.trim(),
    propertyCountry: "România",
    propertyCity: state.propertyCity,
    transportTramvaie: [...state.transportTramvaie],
    transportAutobuze: [...state.transportAutobuze],
    transportTroleibuze: [...state.transportTroleibuze],
    transportMetrou: [...state.transportMetrou],
    tva: state.tva.trim(),
    intermediereTip: state.intermediereTip,
    intermediereComision: state.intermediereComision.trim(),
    intermediereContract: state.intermediereContract,
    intermediereObservatii: state.intermediereObservatii.trim(),
    chiriasDoritProfil: [...state.chiriasDoritProfil],
    chiriasDoritCategoriiEvitat: [...state.chiriasDoritCategoriiEvitat],
    chiriasDoritAnimale: state.chiriasDoritAnimale,
    chiriasDoritFumatori: state.chiriasDoritFumatori,
    chiriasDoritDurataMinima: state.chiriasDoritDurataMinima.trim(),
    contractDurata: state.chiriasDoritDurataMinima.trim() || state.contractDurata.trim(),
    chiriasDoritObservatii: state.chiriasDoritObservatii.trim(),
    cumparatorDoritTipFinantare: state.cumparatorDoritTipFinantare,
    cumparatorDoritSumaCash: state.cumparatorDoritSumaCash.trim(),
    cumparatorDoritSumaCredit: state.cumparatorDoritSumaCredit.trim(),
    cumparatorDoritStadiuFinantare: state.cumparatorDoritStadiuFinantare,
    cumparatorDoritPlata: state.cumparatorDoritTipFinantare
      ? [state.cumparatorDoritTipFinantare]
      : [...state.cumparatorDoritPlata],
    cumparatorDoritTip: state.cumparatorDoritTip,
    cumparatorDoritTermenEliberare: state.cumparatorDoritTermenEliberare.trim(),
    cumparatorDoritObservatii: state.cumparatorDoritObservatii.trim(),
    acteTipProprietate: state.acteTipProprietate,
    acteCadastruIntabulare: state.acteCadastruIntabulare,
    acteCertificatEnergetic: state.acteCertificatEnergetic,
    acteSarciniIpoteci: state.acteSarciniIpoteci,
    acteObservatii: state.acteObservatii.trim(),
  };

  const presentationSections = {
    introducere: {
      titlu: title,
      summary: state.requirements.trim(),
    },
    pret_conditii:
      role === "Chirias"
        ? {
            "Preț": displayBudget,
            "Disponibilitate": state.disponibilitate.trim() || "",
            "Avans": state.avans.trim() || "",
            "Garanție": state.garantie.trim() || "",
            "Durată minimă contract": state.chiriasDoritDurataMinima.trim() || "",
            "Comision": state.comision.trim() || "",
          }
        : {
            "Preț": displayBudget,
            "TVA": state.tva.trim() || "",
            "Situație juridică": state.situatieJuridica.trim() || "",
            "Disponibilitate": state.disponibilitate.trim() || "",
            "Finanțare": state.modalitateAchizitie.trim() || "",
            "Comision": state.comision.trim() || "",
          },
    intermediere: {
      "Tip intermediere": state.intermediereTip || "",
      "Comision intermediere": state.intermediereComision.trim() || "",
      "Contract reprezentare": state.intermediereContract || "",
      "Observații intermediere": state.intermediereObservatii.trim() || "",
    },
    agent: {
      "ID și nume agent": agentDisplay,
    },
    configuratie: {
      "Categorie": categoryDisplay,
      "Compartimentare": state.compartimentare || "",
      "Camere": roomsStr || "",
      "Număr camere": roomsStr || "",
      "Băi": bathsStr || "",
      "Număr băi": bathsStr || "",
      "Etaj": floorStr || "",
      "Etaj apartament": floorStr || "",
      "Etaje bloc": state.totalFloors.trim() || "",
      "Etaje total bloc": state.totalFloors.trim() || "",
      "Mobilare": state.mobilare || "",
      "Utilare": state.utilare || "",
      "Tip parcare": state.tipParcare || "",
      "Locuri parcare": state.numarLocuriParcare || "",
      "Număr locuri parcare": state.numarLocuriParcare || "",
      "Oraș": state.propertyCity || "",
      "Sector": sectorVal || "",
      "Zonă": realZoneStr || "",
      ...(isProperty
        ? {
            "Anul construcției": anulConstructiei || "",
            "Anul ultimei renovări": anulUltimeiRenovari || "",
            "An construcție": anulConstructiei || "",
            "Suprafață utilă": utilaDisplay || "",
            "Suprafață construită": constrDisplay || "",
          }
        : {
            "Țară": "România",
            "Zone preferate": realZoneStr || "",
            "Anul construcției minim": anMin || "",
            "Anul construcției maxim": anMax || "",
            "Anul construcției": anConstructieValue || "",
            "An construcție": anConstructieValue || "",
            "Suprafață utilă minimă (mp)": utilaMin ? `${utilaMin} mp` : "",
            "Suprafață utilă maximă (mp)": utilaMax ? `${utilaMax} mp` : "",
            "Suprafață utilă": utilaDisplay || "",
            "Suprafață construită minimă (mp)": constrMin ? `${constrMin} mp` : "",
            "Suprafață construită maximă (mp)": constrMax ? `${constrMax} mp` : "",
            "Suprafață construită": constrDisplay || "",
          }),
    },
    bloc: {
      "Lift": state.lift || "",
      "Rampe persoane dizabilități": state.rampeDizabilitati || "",
      "Acces": state.blocAcces.trim() || "",
      "Spații": blocSpatiiStr || "",
      "Dotări": blocDotariStr || "",
      "Servicii": blocServiciiStr || "",
    },
    imprejurimi: {
      "Educație": state.imprejurimiEducatie.trim() || "",
      "Comerț": state.imprejurimiComert.trim() || "",
      "Benzinării": state.imprejurimiBenzinarii.trim() || "",
      "Sănătate": state.imprejurimiSanatate.trim() || "",
      "Relaxare": state.imprejurimiRelaxare.trim() || "",
      "Divertisment": state.imprejurimiDivertisment.trim() || "",
      "Obiective": state.imprejurimiObiective.trim() || "",
    },
    transport: {
      "Tramvaie": state.transportTramvaie.join(", "),
      "Tramvai": state.transportTramvaie.join(", "),
      "Autobuze": state.transportAutobuze.join(", "),
      "Autobuz": state.transportAutobuze.join(", "),
      "Troleibuze": state.transportTroleibuze.join(", "),
      "Troleibuz": state.transportTroleibuze.join(", "),
      "Metrou": state.transportMetrou.join(", "),
    },
  };

  return {
    url: "",
    title,
    zone: zoneStr,
    zona: realZoneStr,
    zoneList: [...state.zoneList],
    ...(sectorVal ? { sector: sectorVal } : {}),
    ...(stradaVal ? { strada: stradaVal } : {}),
    ...(numarVal ? { numar: numarVal } : {}),
    ...(blocVal ? { bloc: blocVal } : {}),
    ...(scaraVal ? { scara: scaraVal } : {}),
    ...(adresaEtajVal ? { adresaEtaj: adresaEtajVal } : {}),
    ...(apartamentVal ? { apartament: apartamentVal } : {}),
    price: displayBudget,
    ...(Number.isFinite(numericPrice) && numericPrice > 0 ? { priceNumeric: numericPrice } : {}),
    ownerName:
      state.selectedContacts.length > 0
        ? state.selectedContacts.map((c) => c.name).join(", ")
        : state.clientName.trim(),
    ownerPhone:
      state.selectedContacts.length > 0
        ? state.selectedContacts
            .map((c) => c.phone)
            .filter(Boolean)
            .join(", ") || state.clientPhone.trim()
        : state.clientPhone.trim(),
    ...(state.selectedContacts.length > 0
      ? {
          contactId: state.selectedContacts[0].code || state.selectedContacts[0].id,
          contactIds: state.selectedContacts.map((c) => c.code || c.id).filter(Boolean),
        }
      : state.selectedContactCode || state.selectedContactId
        ? { contactId: state.selectedContactCode || state.selectedContactId }
        : {}),
    ...(state.selectedAgent
      ? {
          agent: state.selectedAgent.name,
          agentId: state.selectedAgent.id || undefined,
          agentCode: state.selectedAgent.code || undefined,
          agentEmail: state.selectedAgent.email || undefined,
        }
      : {}),
    ...(state.interesatiContacts.length > 0
      ? { interesatiContactIds: state.interesatiContacts.map((c) => c.code || c.id).filter(Boolean) }
      : {}),
    ...(state.propuseContacts.length > 0
      ? { propuseContactIds: state.propuseContacts.map((c) => c.code || c.id).filter(Boolean) }
      : {}),
    ...(state.interesatDeProperties.length > 0
      ? { interesatDePropertyIds: state.interesatDeProperties.map((p) => p.code || p.id).filter(Boolean) }
      : {}),
    ...(state.propuseProperties.length > 0
      ? { propusePropertyIds: state.propuseProperties.map((p) => p.code || p.id).filter(Boolean) }
      : {}),
    transactionType,
    categoria: canonicalCategory,
    buildingType: state.buildingType,
    status,
    leadType: isProperty ? "Proprietar" : role,
    ...(roomsStr ? { rooms: roomsStr } : {}),
    ...(bathsStr ? { baths: bathsStr } : {}),
    ...(state.selectedRooms.length > 0 ? { selectedRooms: [...state.selectedRooms] } : {}),
    ...(state.selectedBaths.length > 0 ? { selectedBaths: [...state.selectedBaths] } : {}),
    ...(floorStr ? { floor: floorStr } : {}),
    ...(state.selectedFloors.length > 0 ? { selectedFloors: [...state.selectedFloors] } : {}),
    ...(state.totalFloors.trim() ? { totalFloors: state.totalFloors.trim() } : {}),
    ...(state.compartimentare ? { compartimentare: state.compartimentare } : {}),
    ...(Number.isFinite(parsedUsefulArea) && parsedUsefulArea > 0 ? { usefulArea: parsedUsefulArea } : {}),
    ...(state.mobilare ? { mobilare: state.mobilare } : {}),
    ...(state.utilare ? { utilare: state.utilare } : {}),
    ...(parcareSummary ? { parcare: parcareSummary } : {}),
    ...(state.tipParcare ? { tipParcare: state.tipParcare } : {}),
    ...(state.numarLocuriParcare ? { numarLocuriParcare: state.numarLocuriParcare } : {}),
    ...(anulConstructiei ? { anulConstructiei } : {}),
    ...(anulUltimeiRenovari ? { anulUltimeiRenovari } : {}),
    ...(anMin ? { anConstructieMin: anMin } : {}),
    ...(anMax ? { anConstructieMax: anMax } : {}),
    ...(anConstructieValue ? { constructionYear: anConstructieValue } : {}),
    ...(suprafataUtilaVal ? { suprafataUtila: suprafataUtilaVal } : {}),
    ...(suprafataConstruitaVal ? { suprafataConstruita: suprafataConstruitaVal } : {}),
    ...(utilaMin ? { suprafataUtilaMin: utilaMin } : {}),
    ...(utilaMax ? { suprafataUtilaMax: utilaMax } : {}),
    ...(constrMin ? { suprafataConstruitaMin: constrMin } : {}),
    ...(constrMax ? { suprafataConstruitaMax: constrMax } : {}),
    ...(state.sistemIncalzire ? { sursaIncalzire: state.sistemIncalzire } : {}),
    ...(state.metodaIncalzire ? { modIncalzire: state.metodaIncalzire } : {}),
    ...(state.lift ? { lift: state.lift } : {}),
    ...(state.rampeDizabilitati ? { rampeDizabilitati: state.rampeDizabilitati } : {}),
    criteriiFormular,
    notes: state.notes.trim(),
    extractedData: {
      originalTitle: title,
      originalDescription: state.requirements.trim(),
      crmData: {
        detaliiGenerale: {
          tranzactie: transactionType,
          categoria: canonicalCategory,
          localizare: {
            tara: "România",
            ...(state.propertyCity ? { oras: state.propertyCity } : {}),
            ...(sectorVal ? { sector: sectorVal } : {}),
            ...(stradaVal ? { strada: stradaVal } : {}),
            ...(numarVal ? { numar: numarVal } : {}),
            ...(blocVal ? { bloc: blocVal } : {}),
            ...(scaraVal ? { scara: scaraVal } : {}),
            ...(adresaEtajVal ? { etaj: adresaEtajVal } : {}),
            ...(apartamentVal ? { apartament: apartamentVal } : {}),
            zona: [...state.zoneList],
          },
        },
        descriere: {
          titlu: title,
          continut: state.requirements.trim(),
        },
        caracteristici: {
          detalii: {
            ...(roomsStr ? { camere: roomsStr } : {}),
            ...(bathsStr ? { bai: bathsStr } : {}),
            ...(floorStr ? { etaj: floorStr } : {}),
            ...(state.totalFloors.trim() ? { totalEtaje: state.totalFloors.trim() } : {}),
            ...(state.compartimentare ? { compartimentare: state.compartimentare } : {}),
            ...(anConstructieValue ? { anConstructie: anConstructieValue } : {}),
            ...(anulUltimeiRenovari ? { anRenovare: anulUltimeiRenovari } : {}),
          },
          suprafete: {
            utila: isProperty ? suprafataUtilaVal : formatRange(utilaMin, utilaMax),
            construita: isProperty ? suprafataConstruitaVal : formatRange(constrMin, constrMax),
          },
          alteDetalii: {
            ...(anConstructieValue ? { anConstructie: anConstructieValue } : {}),
            ...(anulUltimeiRenovari ? { anRenovare: anulUltimeiRenovari } : {}),
            ...(state.lift ? { lift: state.lift } : {}),
            ...(state.rampeDizabilitati ? { rampeDizabilitati: state.rampeDizabilitati } : {}),
          },
        },
        dotari: {
          mobilat: state.mobilare ? [state.mobilare] : [],
          utilare: state.utilare || "",
          parcare: parcareSummary,
          tipParcare: state.tipParcare || "",
          numarLocuriParcare: state.numarLocuriParcare || "",
        },
        criteriiFormular: { ...criteriiFormular },
      },
      presentationSections,
    } as any,
  };
}
