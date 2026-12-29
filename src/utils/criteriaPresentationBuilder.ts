import type { PropertyCriteriaFormState } from "../core/crm/cfg_property-criteria";
import { formatHeightRegimeDisplay } from "../core/geo/utl_height-regime";

export interface CriteriaPresentationInput {
  state: PropertyCriteriaFormState;
  role: "Chirias" | "Cumparator";
  isProperty: boolean;
  title: string;
  displayBudget: string;
  categoryDisplay: string;
  roomsStr: string;
  bathsStr: string;
  floorStr: string;
  realZoneStr: string;
  sectorVal: string;
  anulConstructiei: string;
  anulUltimeiRenovari: string;
  anMin: string;
  anMax: string;
  anConstructieValue: string;
  utilaMin: string;
  utilaMax: string;
  utilaDisplay: string;
  constrMin: string;
  constrMax: string;
  constrDisplay: string;
  terenDisplay?: string;
  agentDisplay: string;
  blocSpatiiStr: string;
  blocDotariStr: string;
  blocServiciiStr: string;
}

export function buildPresentationSectionsFromCriteria(input: CriteriaPresentationInput) {
  const {
    state,
    role,
    isProperty,
    title,
    displayBudget,
    categoryDisplay,
    roomsStr,
    bathsStr,
    floorStr,
    realZoneStr,
    sectorVal,
    anulConstructiei,
    anulUltimeiRenovari,
    anMin,
    anMax,
    anConstructieValue,
    utilaMin,
    utilaMax,
    utilaDisplay,
    constrMin,
    constrMax,
    constrDisplay,
    terenDisplay,
    agentDisplay,
    blocSpatiiStr,
    blocDotariStr,
    blocServiciiStr,
  } = input;

  return {
    introducere: { titlu: title, summary: state.requirements.trim() },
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
    agent: { "ID și nume agent": agentDisplay },
    configuratie: {
      "Categorie": categoryDisplay,
      "Compartimentare": state.compartimentare || "",
      "Camere": roomsStr || "",
      "Număr camere": roomsStr || "",
      "Băi": bathsStr || "",
      "Număr băi": bathsStr || "",
      "Etaj": floorStr || "",
      "Etaj apartament": floorStr || "",
      "Etaje bloc": formatHeightRegimeDisplay(state.totalFloors) || "",
      "Etaje total bloc": formatHeightRegimeDisplay(state.totalFloors) || "",
      "Mobilare": state.mobilare || "",
      "Utilare": state.utilare || "",
      "Tip parcare": state.tipParcare || "",
      "Locuri parcare": state.numarLocuriParcare || "",
      "Număr locuri parcare": state.numarLocuriParcare || "",
      "Oraș": state.propertyCity || "",
      "Sector": sectorVal || "",
      "Zonă": realZoneStr || "",
      "Sursă încălzire": state.sistemIncalzire || "",
      "Sistem încălzire": state.sistemIncalzire || "",
      "Metodă încălzire": state.metodaIncalzire || "",
      "Sursă răcire": state.sursaRacire || "",
      "Metodă răcire": state.metodaRacire || "",
      ...(isProperty
        ? {
            "Anul construcției": anulConstructiei || "",
            "Anul ultimei renovări": anulUltimeiRenovari || "",
            "An construcție": anulConstructiei || "",
            "Suprafață utilă": utilaDisplay || "",
            "Suprafață construită": constrDisplay || "",
            ...(state.buildingType === "Casa/Vila"
              ? { "Suprafață teren": terenDisplay || "" }
              : {}),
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
}
