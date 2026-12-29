import { COMPARTIMENTARE_OPTIONS } from "../constants";
import type { Lead } from "../services/leadsService";
import type { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import { detectSelectedCity } from "../data/geoRegions";
import { normalizeLocationPublishMode } from "./locationPrivacyUtils";
import {
  MOBILARE_UTILARE_OPTIONS,
  TIP_PARCARE_OPTIONS,
  NUMAR_LOCURI_PARCARE_OPTIONS,
  SISTEM_INCALZIRE_OPTIONS,
  METODA_INCALZIRE_OPTIONS,
  SURSA_RACIRE_OPTIONS,
  METODA_RACIRE_OPTIONS,
  LIFT_OPTIONS,
  RAMPE_DIZABILITATI_OPTIONS,
  createInitialPropertyCriteriaState,
  type BuildingCategoryType,
  type PropertyCriteriaFormState,
} from "../core/crm/cfg_property-criteria";
import {
  normalizeBuildingType,
  isPlaceholderText,
  splitCleanTagList,
  parseRangePair,
  parseRoomsToOptions,
  parseBathsToOptions,
  parseFloorsToOptions,
  matchOptionInsensitive,
} from "./criteriaValueParsers";
import {
  resolveSelectedEntities,
  deriveDomainExtraCriteriaFields,
} from "./criteriaEntityResolver";

const cleanVal = (val: unknown) => (isPlaceholderText(val) ? "" : String(val).trim());
const stripMp = (v: unknown) => (isPlaceholderText(v) ? "" : String(v).replace(/\s*mp$/i, "").trim());
const singleYearCandidate = (val: unknown): string => {
  const s = cleanVal(val);
  return !s || /[-–]/.test(s) ? "" : s;
};
const singleMpCandidate = (v: unknown): string => {
  const cleaned = stripMp(v);
  return !cleaned || /[-–]/.test(cleaned) ? "" : cleaned;
};

export function derivePropertyCriteriaStateFromLead(
  lead: Lead,
  lookups?: {
    contacts?: Contact[];
    staffMembers?: StaffMember[];
    properties?: Lead[];
  }
): PropertyCriteriaFormState {
  const base = createInitialPropertyCriteriaState();
  const crm = lead.extractedData?.crmData;
  const cf = lead.criteriiFormular || ((crm as any)?.criteriiFormular as Lead["criteriiFormular"]);
  const detalii = crm?.caracteristici?.detalii as any;
  const suprafete = crm?.caracteristici?.suprafete as any;
  const alteDetalii = crm?.caracteristici?.alteDetalii as any;
  const dotariCrm = (crm as any)?.dotari || (crm?.utilitati as any)?.dotari || {};
  const savedPresentation = ((lead.extractedData as any)?.presentationSections || {}) as Record<
    string,
    Record<string, string> | undefined
  >;

  const buildingType: BuildingCategoryType = normalizeBuildingType(
    cf?.buildingType || lead.buildingType || crm?.detaliiGenerale?.categoria || lead.categoria
  );

  const entities = resolveSelectedEntities(
    lead,
    savedPresentation,
    lookups?.contacts || [],
    lookups?.staffMembers || [],
    lookups?.properties || []
  );

  const crmZona: unknown = crm?.detaliiGenerale?.localizare?.zona;
  const rawZoneList: string[] =
    Array.isArray(cf?.zoneList) && cf.zoneList.length > 0
      ? cf.zoneList
      : Array.isArray(lead.zoneList) && lead.zoneList.length > 0
        ? lead.zoneList
        : Array.isArray(crmZona)
          ? crmZona.map((z) => String(z).trim()).filter((z) => !isPlaceholderText(z))
          : typeof crmZona === "string" && !isPlaceholderText(crmZona)
            ? crmZona.split(",").map((z) => z.trim()).filter((z) => !isPlaceholderText(z))
            : lead.zone && !isPlaceholderText(lead.zone)
              ? lead.zone.split(",").map((z) => z.trim()).filter((z) => !isPlaceholderText(z))
              : [];

  const selectedRooms =
    Array.isArray(cf?.selectedRooms) && cf.selectedRooms.length > 0
      ? cf.selectedRooms
      : Array.isArray(lead.selectedRooms) && lead.selectedRooms.length > 0
        ? lead.selectedRooms
        : parseRoomsToOptions(
            savedPresentation?.configuratie?.["Camere"] ||
              savedPresentation?.configuratie?.["Număr camere"] ||
              lead.rooms ||
              detalii?.camere
          );

  const selectedBaths =
    Array.isArray(cf?.selectedBaths) && cf.selectedBaths.length > 0
      ? cf.selectedBaths
      : Array.isArray(lead.selectedBaths) && lead.selectedBaths.length > 0
        ? lead.selectedBaths
        : parseBathsToOptions(
            savedPresentation?.configuratie?.["Băi"] ||
              savedPresentation?.configuratie?.["Număr băi"] ||
              lead.baths ||
              detalii?.bai
          );

  const selectedFloors =
    Array.isArray(cf?.selectedFloors) && cf.selectedFloors.length > 0
      ? cf.selectedFloors
      : Array.isArray(lead.selectedFloors) && lead.selectedFloors.length > 0
        ? lead.selectedFloors
        : parseFloorsToOptions(
            savedPresentation?.configuratie?.["Etaj"] ||
              savedPresentation?.configuratie?.["Etaj apartament"] ||
              lead.floor ||
              detalii?.etaj
          );

  const totalFloors = cleanVal(
    cf?.totalFloors ??
      lead.totalFloors ??
      savedPresentation?.configuratie?.["Etaje bloc"] ??
      savedPresentation?.configuratie?.["Etaje total bloc"] ??
      detalii?.totalEtaje ??
      alteDetalii?.niveluriConstructie ??
      ""
  );

  const rawMobilare =
    cf?.mobilare ||
    lead.mobilare ||
    savedPresentation?.configuratie?.["Mobilare"] ||
    (Array.isArray(dotariCrm?.mobilat) ? dotariCrm.mobilat[0] : dotariCrm?.mobilat) ||
    "";
  let mobilare = matchOptionInsensitive(rawMobilare, MOBILARE_UTILARE_OPTIONS);
  if (!mobilare && rawMobilare && !isPlaceholderText(rawMobilare)) {
    const low = String(rawMobilare).toLowerCase();
    if (low.includes("complet") || low.includes("lux") || low.includes("modern"))
      mobilare = "Completă";
    else if (low.includes("partial") || low.includes("parțial")) mobilare = "Parțială";
    else if (low.includes("nemobilat") || low.includes("fara") || low.includes("fără"))
      mobilare = "Fără";
  }

  const utilare = matchOptionInsensitive(
    cf?.utilare ||
      lead.utilare ||
      savedPresentation?.configuratie?.["Utilare"] ||
      dotariCrm?.utilare ||
      "",
    MOBILARE_UTILARE_OPTIONS
  );

  const tipParcare = matchOptionInsensitive(
    cf?.tipParcare ||
      lead.tipParcare ||
      savedPresentation?.configuratie?.["Tip parcare"] ||
      dotariCrm?.tipParcare,
    TIP_PARCARE_OPTIONS
  );

  let numarLocuriParcare = matchOptionInsensitive(
    cf?.numarLocuriParcare ||
      lead.numarLocuriParcare ||
      savedPresentation?.configuratie?.["Locuri parcare"] ||
      savedPresentation?.configuratie?.["Număr locuri parcare"] ||
      dotariCrm?.numarLocuriParcare,
    NUMAR_LOCURI_PARCARE_OPTIONS
  );
  if (!numarLocuriParcare) {
    const rawParc = lead.parcare || detalii?.parcari;
    if (rawParc !== undefined && rawParc !== null && !isPlaceholderText(rawParc)) {
      const m = String(rawParc).match(/(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        numarLocuriParcare = n === 0 ? "Fără" : n === 1 ? "1 loc" : `${Math.min(5, n)} locuri`;
      } else {
        numarLocuriParcare = matchOptionInsensitive(rawParc, NUMAR_LOCURI_PARCARE_OPTIONS);
      }
    }
  }

  const localizareCrm = (crm?.detaliiGenerale?.localizare || {}) as any;
  const [fallbackAnMin, fallbackAnMax] = parseRangePair(
    lead.constructionYear || detalii?.anConstructie || alteDetalii?.anConstructie
  );
  const [fallbackUtilaMin, fallbackUtilaMax] = parseRangePair(
    suprafete?.utila ?? (lead.usefulArea ? String(lead.usefulArea) : "")
  );
  const [fallbackConstrMin, fallbackConstrMax] = parseRangePair(suprafete?.construita);

  const blocSpatiiList = splitCleanTagList(
    cf?.blocSpatiiList,
    cf?.blocSpatii ?? savedPresentation?.bloc?.["Spații"]
  );
  const blocDotariList = splitCleanTagList(
    cf?.blocDotariList,
    cf?.blocDotari ?? savedPresentation?.bloc?.["Dotări"]
  ).filter((item) => item.trim().toLowerCase() !== "lift");
  const blocServiciiList = splitCleanTagList(
    cf?.blocServiciiList,
    cf?.blocServicii ?? savedPresentation?.bloc?.["Servicii"]
  );

  const pretDetaliiCrm = (crm as any)?.pret?.detalii || {};
  const rawLeadPrice =
    lead.price && !isPlaceholderText(lead.price) && lead.price.trim().toLowerCase() !== "la cerere"
      ? lead.price.trim()
      : "";

  const domainExtras = deriveDomainExtraCriteriaFields(lead);

  return {
    ...base,
    ...entities,
    clientName:
      entities.selectedContacts.length > 0
        ? entities.selectedContacts.map((c) => c.name).join(", ")
        : cleanVal(lead.ownerName),
    clientPhone:
      entities.selectedContacts.length > 0
        ? entities.selectedContacts.map((c) => c.phone).filter(Boolean).join(", ")
        : cleanVal(lead.ownerPhone),
    pret:
      cleanVal(cf?.pret) ||
      rawLeadPrice ||
      cleanVal(savedPresentation?.pret_conditii?.["Preț"]) ||
      cleanVal(pretDetaliiCrm?.pret),
    tva:
      cleanVal(cf?.tva) ||
      cleanVal(savedPresentation?.pret_conditii?.["TVA"]) ||
      cleanVal(pretDetaliiCrm?.tva),
    situatieJuridica:
      cleanVal((cf as any)?.situatieJuridica) ||
      cleanVal(savedPresentation?.pret_conditii?.["Situație juridică"]) ||
      cleanVal(savedPresentation?.acte?.["Situație juridică"]) ||
      base.situatieJuridica,
    modalitateAchizitie:
      cleanVal(cf?.modalitateAchizitie) ||
      cleanVal(savedPresentation?.pret_conditii?.["Finanțare"]),
    disponibilitate:
      cleanVal(cf?.disponibilitate) ||
      cleanVal((lead as any)?.disponibilitate) ||
      cleanVal(savedPresentation?.pret_conditii?.["Disponibilitate"]) ||
      cleanVal(pretDetaliiCrm?.disponibilitate) ||
      cleanVal((crm as any)?.descriere?.disponibilitate),
    avans:
      cleanVal(cf?.avans) ||
      cleanVal(savedPresentation?.pret_conditii?.["Avans"]) ||
      cleanVal(pretDetaliiCrm?.avans),
    garantie:
      cleanVal(cf?.garantie) ||
      cleanVal(savedPresentation?.pret_conditii?.["Garanție"]) ||
      cleanVal(pretDetaliiCrm?.garantie),
    comision:
      cleanVal(cf?.comision) ||
      cleanVal(savedPresentation?.pret_conditii?.["Comision"]) ||
      cleanVal(pretDetaliiCrm?.comision),
    ...domainExtras,
    buildingType,
    compartimentare: matchOptionInsensitive(
      cf?.compartimentare ||
        lead.compartimentare ||
        savedPresentation?.configuratie?.["Compartimentare"] ||
        detalii?.compartimentare,
      COMPARTIMENTARE_OPTIONS
    ),
    selectedRooms,
    selectedBaths,
    selectedFloors,
    totalFloors,
    mobilare,
    utilare,
    tipParcare,
    numarLocuriParcare,
    propertyCountry: "România",
    propertyCity: detectSelectedCity({
      propertyCity: cf?.propertyCity || savedPresentation?.configuratie?.["Oraș"],
      localizareOras: (crm?.detaliiGenerale?.localizare as any)?.oras,
      zoneList: rawZoneList,
      fallbackZone: lead.zone,
    }),
    sector: cleanVal(
      cf?.sector ?? lead.sector ?? localizareCrm?.sector ?? savedPresentation?.configuratie?.["Sector"]
    ),
    strada: cleanVal(
      cf?.strada ?? lead.strada ?? localizareCrm?.strada ?? savedPresentation?.configuratie?.["Strada"]
    ),
    numar: cleanVal(
      cf?.numar ?? lead.numar ?? localizareCrm?.numar ?? savedPresentation?.configuratie?.["Numărul"]
    ),
    bloc: cleanVal(
      cf?.bloc ?? lead.bloc ?? localizareCrm?.bloc ?? savedPresentation?.configuratie?.["Bloc"]
    ),
    scara: cleanVal(
      cf?.scara ?? lead.scara ?? localizareCrm?.scara ?? savedPresentation?.configuratie?.["Scară"]
    ),
    adresaEtaj: cleanVal(
      cf?.adresaEtaj ??
        lead.adresaEtaj ??
        localizareCrm?.etaj ??
        savedPresentation?.configuratie?.["Etaj adresă"]
    ),
    apartament: cleanVal(
      cf?.apartament ??
        lead.apartament ??
        localizareCrm?.apartament ??
        savedPresentation?.configuratie?.["Apartament"]
    ),
    zona: String(cf?.zona ?? lead.zona ?? rawZoneList.join(", ")).trim(),
    zoneList: rawZoneList.length > 0 ? rawZoneList : splitCleanTagList(cf?.zona ?? lead.zona),
    latitude: (() => {
      const rawLat =
        cf?.latitude ??
        lead.latitude ??
        lead.lat ??
        localizareCrm?.lat ??
        localizareCrm?.latitude;
      if (rawLat === null || rawLat === undefined || rawLat === "") return "";
      const num = Number(rawLat);
      return Number.isFinite(num) ? String(num) : "";
    })(),
    longitude: (() => {
      const rawLng =
        cf?.longitude ??
        lead.longitude ??
        lead.lng ??
        localizareCrm?.lng ??
        localizareCrm?.longitude;
      if (rawLng === null || rawLng === undefined || rawLng === "") return "";
      const num = Number(rawLng);
      return Number.isFinite(num) ? String(num) : "";
    })(),
    approxLatitude: (() => {
      const raw = cf?.approxLatitude ?? lead.approxLat ?? localizareCrm?.approxLat;
      if (raw === null || raw === undefined || raw === "") return "";
      const num = Number(raw);
      return Number.isFinite(num) ? String(num) : "";
    })(),
    approxLongitude: (() => {
      const raw = cf?.approxLongitude ?? lead.approxLng ?? localizareCrm?.approxLng;
      if (raw === null || raw === undefined || raw === "") return "";
      const num = Number(raw);
      return Number.isFinite(num) ? String(num) : "";
    })(),
    approxRadius: (() => {
      const raw = cf?.approxRadius ?? lead.approxRadius ?? localizareCrm?.approxRadius;
      if (raw === null || raw === undefined || raw === "") return "";
      const num = Number(raw);
      return Number.isFinite(num) && num > 0 ? String(Math.round(num)) : "";
    })(),
    locationPublishMode: normalizeLocationPublishMode(
      cf?.locationPublishMode ??
        lead.locationPublishMode ??
        localizareCrm?.publicareLocalizare ??
        localizareCrm?.locationPublishMode
    ),
    anulConstructiei: String(
      cf?.anulConstructiei ??
        lead.anulConstructiei ??
        (singleYearCandidate(detalii?.anConstructie) || undefined) ??
        (singleYearCandidate(alteDetalii?.anConstructie) || undefined) ??
        (singleYearCandidate(lead.constructionYear) || undefined) ??
        (singleYearCandidate(savedPresentation?.configuratie?.["Anul construcției"]) || undefined) ??
        ""
    ).trim(),
    anulUltimeiRenovari: String(
      cf?.anulUltimeiRenovari ??
        lead.anulUltimeiRenovari ??
        (singleYearCandidate((detalii as any)?.anRenovare) || undefined) ??
        (singleYearCandidate((alteDetalii as any)?.anRenovare) || undefined) ??
        (singleYearCandidate(savedPresentation?.configuratie?.["Anul ultimei renovări"]) ||
          undefined) ??
        ""
    ).trim(),
    anConstructieMin: String(
      cf?.anConstructieMin ??
        lead.anConstructieMin ??
        (cleanVal(savedPresentation?.configuratie?.["Anul construcției minim"]) || undefined) ??
        fallbackAnMin ??
        ""
    ).trim(),
    anConstructieMax: String(
      cf?.anConstructieMax ??
        lead.anConstructieMax ??
        (cleanVal(savedPresentation?.configuratie?.["Anul construcției maxim"]) || undefined) ??
        fallbackAnMax ??
        ""
    ).trim(),
    suprafataUtila: String(
      cf?.suprafataUtila ??
        lead.suprafataUtila ??
        (lead.usefulArea ? String(lead.usefulArea) : undefined) ??
        (singleMpCandidate(suprafete?.utila) || undefined) ??
        (singleMpCandidate(savedPresentation?.configuratie?.["Suprafață utilă"]) || undefined) ??
        ""
    ).trim(),
    suprafataConstruita: String(
      cf?.suprafataConstruita ??
        lead.suprafataConstruita ??
        (singleMpCandidate(suprafete?.construita) || undefined) ??
        (singleMpCandidate(savedPresentation?.configuratie?.["Suprafață construită"]) ||
          undefined) ??
        ""
    ).trim(),
    suprafataTeren: String(
      cf?.suprafataTeren ??
        lead.suprafataTeren ??
        (singleMpCandidate((suprafete as any)?.teren) || undefined) ??
        (singleMpCandidate((suprafete as any)?.suprafataTeren) || undefined) ??
        (singleMpCandidate(savedPresentation?.configuratie?.["Suprafață teren"]) || undefined) ??
        (singleMpCandidate(savedPresentation?.configuratie?.["Suprafata teren"]) || undefined) ??
        ""
    ).trim(),
    suprafataUtilaMin: String(
      cf?.suprafataUtilaMin ??
        lead.suprafataUtilaMin ??
        (stripMp(savedPresentation?.configuratie?.["Suprafață utilă minimă (mp)"]) || undefined) ??
        fallbackUtilaMin ??
        ""
    ).trim(),
    suprafataUtilaMax: String(
      cf?.suprafataUtilaMax ??
        lead.suprafataUtilaMax ??
        (stripMp(savedPresentation?.configuratie?.["Suprafață utilă maximă (mp)"]) || undefined) ??
        fallbackUtilaMax ??
        ""
    ).trim(),
    suprafataConstruitaMin: String(
      cf?.suprafataConstruitaMin ??
        lead.suprafataConstruitaMin ??
        (stripMp(savedPresentation?.configuratie?.["Suprafață construită minimă (mp)"]) ||
          undefined) ??
        fallbackConstrMin ??
        ""
    ).trim(),
    suprafataConstruitaMax: String(
      cf?.suprafataConstruitaMax ??
        lead.suprafataConstruitaMax ??
        (stripMp(savedPresentation?.configuratie?.["Suprafață construită maximă (mp)"]) ||
          undefined) ??
        fallbackConstrMax ??
        ""
    ).trim(),
    sistemIncalzire: (() => {
      const raw =
        cleanVal(cf?.sistemIncalzire) ||
        cleanVal(lead.sursaIncalzire) ||
        cleanVal(savedPresentation?.configuratie?.["Sursă încălzire"]) ||
        cleanVal(savedPresentation?.configuratie?.["Sistem încălzire"]);
      return matchOptionInsensitive(raw, SISTEM_INCALZIRE_OPTIONS) || raw;
    })(),
    metodaIncalzire: (() => {
      const raw =
        cleanVal(cf?.metodaIncalzire) ||
        cleanVal(lead.modIncalzire) ||
        cleanVal(savedPresentation?.configuratie?.["Metodă încălzire"]);
      return matchOptionInsensitive(raw, METODA_INCALZIRE_OPTIONS) || raw;
    })(),
    sursaRacire: (() => {
      const raw =
        cleanVal(cf?.sursaRacire) ||
        cleanVal(savedPresentation?.configuratie?.["Sursă răcire"]);
      return matchOptionInsensitive(raw, SURSA_RACIRE_OPTIONS) || raw;
    })(),
    metodaRacire: (() => {
      const raw =
        cleanVal(cf?.metodaRacire) ||
        cleanVal(savedPresentation?.configuratie?.["Metodă răcire"]);
      return matchOptionInsensitive(raw, METODA_RACIRE_OPTIONS) || raw;
    })(),
    lift: matchOptionInsensitive(
      cf?.lift || lead.lift || savedPresentation?.bloc?.["Lift"] || alteDetalii?.lift,
      LIFT_OPTIONS
    ),
    rampeDizabilitati: matchOptionInsensitive(
      cf?.rampeDizabilitati ||
        lead.rampeDizabilitati ||
        savedPresentation?.bloc?.["Rampe persoane dizabilități"] ||
        alteDetalii?.rampeDizabilitati,
      RAMPE_DIZABILITATI_OPTIONS
    ),
    blocAcces: cleanVal(cf?.blocAcces ?? savedPresentation?.bloc?.["Acces"]),
    blocSpatii: blocSpatiiList.join(", "),
    blocSpatiiList,
    blocDotari: blocDotariList.join(", "),
    blocDotariList,
    blocServicii: blocServiciiList.join(", "),
    blocServiciiList,
    imprejurimiEducatie: cleanVal(
      cf?.imprejurimiEducatie ?? savedPresentation?.imprejurimi?.["Educație"]
    ),
    imprejurimiComert: cleanVal(
      cf?.imprejurimiComert ?? savedPresentation?.imprejurimi?.["Comerț"]
    ),
    imprejurimiBenzinarii: cleanVal(
      cf?.imprejurimiBenzinarii ?? savedPresentation?.imprejurimi?.["Benzinării"]
    ),
    imprejurimiSanatate: cleanVal(
      cf?.imprejurimiSanatate ?? savedPresentation?.imprejurimi?.["Sănătate"]
    ),
    imprejurimiRelaxare: cleanVal(
      cf?.imprejurimiRelaxare ?? savedPresentation?.imprejurimi?.["Relaxare"]
    ),
    imprejurimiDivertisment: cleanVal(
      cf?.imprejurimiDivertisment ?? savedPresentation?.imprejurimi?.["Divertisment"]
    ),
    imprejurimiObiective: cleanVal(
      cf?.imprejurimiObiective ?? savedPresentation?.imprejurimi?.["Obiective"]
    ),
    transportTramvaie: splitCleanTagList(
      cf?.transportTramvaie,
      savedPresentation?.transport?.["Tramvaie"] ?? savedPresentation?.transport?.["Tramvai"]
    ),
    transportAutobuze: splitCleanTagList(
      cf?.transportAutobuze,
      savedPresentation?.transport?.["Autobuze"] ?? savedPresentation?.transport?.["Autobuz"]
    ),
    transportTroleibuze: splitCleanTagList(
      cf?.transportTroleibuze,
      savedPresentation?.transport?.["Troleibuze"] ?? savedPresentation?.transport?.["Troleibuz"]
    ),
    transportMetrou: splitCleanTagList(
      cf?.transportMetrou,
      savedPresentation?.transport?.["Metrou"]
    ),
  };
}
