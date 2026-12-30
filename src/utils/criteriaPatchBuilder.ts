import type { Lead } from "../services/leadsService";
import type { PropertyCriteriaFormState } from "../core/crm/cfg_property-criteria";
import { isNegativePropertyValue } from "./titleAutomationEngine";
import { formatRange } from "./criteriaValueParsers";

export function buildLeadUpdatePatch(params: {
  lead: Lead;
  state: PropertyCriteriaFormState;
  mode: "lead" | "property";
  isOwnerVariant?: boolean;
}): Partial<Lead> {
  const { lead, state, mode, isOwnerVariant: ownerVariantFlag } = params;
  const isProperty = mode === "property";
  const isOwnerRecord = ownerVariantFlag ?? isProperty;

  const categoryDisplay =
    state.buildingType === "Casa/Vila"
      ? "Casă / Vilă"
      : state.buildingType === "Spatiu Comercial"
        ? "Spațiu Comercial"
        : state.buildingType;

  const realZoneStr = (state.zona || "").trim() || state.zoneList.join(", ");
  const zoneStr = realZoneStr || lead.zone || "București";
  const roomsStr = state.selectedRooms.join(", ");
  const bathsStr = state.selectedBaths.join(", ");
  const floorStr = state.selectedFloors.join(", ");
  const isNegativeParcare =
    isNegativePropertyValue(state.tipParcare) ||
    isNegativePropertyValue(state.numarLocuriParcare);
  const parcareSummary = isNegativeParcare
    ? state.tipParcare || "Fără"
    : [state.tipParcare, state.numarLocuriParcare].filter(Boolean).join(" • ");

  const sectorVal = state.sector.trim();
  const stradaVal = state.strada.trim();
  const numarVal = state.numar.trim();
  const blocVal = state.bloc.trim();
  const scaraVal = state.scara.trim();
  const adresaEtajVal = state.adresaEtaj.trim();
  const apartamentVal = state.apartament.trim();
  const parsedLat = state.latitude.trim() !== "" ? Number(state.latitude.trim()) : NaN;
  const parsedLng = state.longitude.trim() !== "" ? Number(state.longitude.trim()) : NaN;
  const hasValidCoords = Number.isFinite(parsedLat) && Number.isFinite(parsedLng);
  const latNum = hasValidCoords ? Number(parsedLat.toFixed(6)) : null;
  const lngNum = hasValidCoords ? Number(parsedLng.toFixed(6)) : null;
  const parsedApproxLat = state.approxLatitude.trim() !== "" ? Number(state.approxLatitude.trim()) : NaN;
  const parsedApproxLng = state.approxLongitude.trim() !== "" ? Number(state.approxLongitude.trim()) : NaN;
  const hasValidApproxCoords = Number.isFinite(parsedApproxLat) && Number.isFinite(parsedApproxLng);
  const approxLatNum = hasValidApproxCoords ? Number(parsedApproxLat.toFixed(6)) : null;
  const approxLngNum = hasValidApproxCoords ? Number(parsedApproxLng.toFixed(6)) : null;
  const parsedApproxRadius = state.approxRadius.trim() !== "" ? Number(state.approxRadius.trim()) : NaN;
  const approxRadiusNum =
    Number.isFinite(parsedApproxRadius) && parsedApproxRadius > 0
      ? Math.round(parsedApproxRadius)
      : null;

  const anulConstructiei = state.anulConstructiei.trim();
  const anulUltimeiRenovari = state.anulUltimeiRenovari.trim();
  const suprafataUtilaVal = state.suprafataUtila.trim();
  const suprafataConstruitaVal = state.suprafataConstruita.trim();
  const suprafataTerenVal = state.suprafataTeren.trim();

  const anMin = isOwnerRecord ? "" : state.anConstructieMin.trim();
  const anMax = isOwnerRecord ? "" : state.anConstructieMax.trim();
  const utilaMin = isOwnerRecord ? "" : state.suprafataUtilaMin.trim();
  const utilaMax = isOwnerRecord ? "" : state.suprafataUtilaMax.trim();
  const constrMin = isOwnerRecord ? "" : state.suprafataConstruitaMin.trim();
  const constrMax = isOwnerRecord ? "" : state.suprafataConstruitaMax.trim();

  const anConstructieValue = isOwnerRecord ? anulConstructiei : formatRange(anMin, anMax);
  const utilaRange = isOwnerRecord
    ? suprafataUtilaVal
      ? `${suprafataUtilaVal} mp`
      : ""
    : formatRange(utilaMin, utilaMax, " mp");
  const constrRange = isOwnerRecord
    ? suprafataConstruitaVal
      ? `${suprafataConstruitaVal} mp`
      : ""
    : formatRange(constrMin, constrMax, " mp");
  const terenRange = isOwnerRecord && suprafataTerenVal ? `${suprafataTerenVal} mp` : "";
  const parsedUsefulArea = parseFloat(isOwnerRecord ? suprafataUtilaVal : utilaMin || utilaMax);

  const cleanBlocDotariList = state.blocDotariList.filter(
    (item) => item.trim().toLowerCase() !== "lift"
  );
  const blocSpatiiStr = state.blocSpatiiList.join(", ");
  const blocDotariStr = cleanBlocDotariList.join(", ");
  const blocServiciiStr = state.blocServiciiList.join(", ");

  const agentDisplay = state.selectedAgent
    ? [state.selectedAgent.code ? `#${state.selectedAgent.code}` : "", state.selectedAgent.name]
        .filter(Boolean)
        .join(" ")
    : "";

  const ownerName =
    state.selectedContacts.length > 0 ? state.selectedContacts.map((c) => c.name).join(", ") : "";
  const ownerPhone =
    state.selectedContacts.length > 0
      ? state.selectedContacts.map((c) => c.phone).filter(Boolean).join(", ")
      : "";

  const existingCf = lead.criteriiFormular;
  const criteriiFormular = {
    minBudget: existingCf?.minBudget ?? "",
    maxBudget: existingCf?.maxBudget ?? "",
    cetatenie: existingCf?.cetatenie ?? "",
    animal: existingCf?.animal ?? "",
    terenCategorie: existingCf?.terenCategorie ?? "Construcții",
    terenClasificare: existingCf?.terenClasificare ?? "Intravilan",
    comercialCategorie: existingCf?.comercialCategorie ?? "Comercial",
    casaSubsol: existingCf?.casaSubsol ?? false,
    casaDemisol: existingCf?.casaDemisol ?? false,
    casaParter: existingCf?.casaParter ?? true,
    casaEtajePesteParter: existingCf?.casaEtajePesteParter ?? "",
    propertyTitle: existingCf?.propertyTitle ?? "",
    requirements: existingCf?.requirements ?? "",
    suprafataCurteMin: existingCf?.suprafataCurteMin ?? "",
    suprafataCurteMax: existingCf?.suprafataCurteMax ?? "",
    suprafataTerenMin: existingCf?.suprafataTerenMin ?? "",
    suprafataTerenMax: existingCf?.suprafataTerenMax ?? "",
    frontStradal: existingCf?.frontStradal ?? "",
    stareInterior: existingCf?.stareInterior ?? "",
    gradina: existingCf?.gradina ?? "",
    balcoaneTeraseLogii: existingCf?.balcoaneTeraseLogii ?? [],
    utilitati: existingCf?.utilitati ?? [],
    serviciiImobil: existingCf?.serviciiImobil ?? [],
    ...(existingCf || {}),
    buildingType: state.buildingType,
    pret: state.pret.trim(),
    tva: state.tva.trim(),
    situatieJuridica: state.situatieJuridica.trim(),
    modalitateAchizitie: state.modalitateAchizitie.trim(),
    disponibilitate: state.disponibilitate.trim(),
    avans: state.avans.trim(),
    garantie: state.garantie.trim(),
    comision: state.comision.trim(),
    notes: state.notes.trim(),
    intermediereTip: state.intermediereTip.trim(),
    intermediereComision: state.intermediereComision.trim(),
    intermediereContract: state.intermediereContract.trim(),
    intermediereContractFileUrl: state.intermediereContractFileUrl.trim(),
    intermediereContractFileKey: state.intermediereContractFileKey.trim(),
    intermediereContractFileName: state.intermediereContractFileName.trim(),
    intermediereContractIds: [...state.intermediereContractIds],
    intermediereObservatii: state.intermediereObservatii.trim(),
    chiriasDoritProfil: [...state.chiriasDoritProfil],
    chiriasDoritCategoriiEvitat: [...state.chiriasDoritCategoriiEvitat],
    chiriasDoritAnimale: state.chiriasDoritAnimale.trim(),
    chiriasDoritFumatori: state.chiriasDoritFumatori.trim(),
    chiriasDoritDurataMinima: state.chiriasDoritDurataMinima.trim(),
    contractDurata: state.chiriasDoritDurataMinima.trim() || state.contractDurata.trim(),
    chiriasDoritObservatii: state.chiriasDoritObservatii.trim(),
    locatorProfilCategorie: state.locatorProfilCategorie.trim(),
    locatorProfilImplicare: state.locatorProfilImplicare.trim(),
    locatorProfilFlexibilitateNegociere: state.locatorProfilFlexibilitateNegociere.trim(),
    locatorProfilObservatii: state.locatorProfilObservatii.trim(),
    ...(!isOwnerRecord
      ? { profil: [...state.chiriasDoritProfil], animal: state.chiriasDoritAnimale.trim() }
      : {}),
    cumparatorDoritTipFinantare: [...state.cumparatorDoritTipFinantare],
    cumparatorDoritSumaCash: state.cumparatorDoritSumaCash.trim(),
    cumparatorDoritSumaCredit: state.cumparatorDoritSumaCredit.trim(),
    cumparatorDoritStadiuFinantare: state.cumparatorDoritStadiuFinantare.trim(),
    cumparatorDoritPlata:
      state.cumparatorDoritTipFinantare.length > 0
        ? [...state.cumparatorDoritTipFinantare]
        : [...state.cumparatorDoritPlata],
    cumparatorDoritTip: state.cumparatorDoritTip.trim(),
    cumparatorDoritTermenEliberare: state.cumparatorDoritTermenEliberare.trim(),
    cumparatorDoritObservatii: state.cumparatorDoritObservatii.trim(),
    acteTipProprietate: state.acteTipProprietate.trim(),
    acteCadastruIntabulare: state.acteCadastruIntabulare.trim(),
    acteCertificatEnergetic: state.acteCertificatEnergetic.trim(),
    acteSarciniIpoteci: state.acteSarciniIpoteci.trim(),
    acteObservatii: state.acteObservatii.trim(),
    compartimentare: state.compartimentare,
    selectedRooms: [...state.selectedRooms],
    selectedBaths: [...state.selectedBaths],
    selectedFloors: [...state.selectedFloors],
    totalFloors: state.totalFloors.trim(),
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
    latitude: hasValidCoords ? String(latNum) : "",
    longitude: hasValidCoords ? String(lngNum) : "",
    approxLatitude: approxLatNum !== null ? String(approxLatNum) : "",
    approxLongitude: approxLngNum !== null ? String(approxLngNum) : "",
    approxRadius: approxRadiusNum !== null ? String(approxRadiusNum) : "",
    locationPublishMode: state.locationPublishMode || "approximate",
    anulConstructiei,
    anulUltimeiRenovari,
    anConstructieMin: anMin,
    anConstructieMax: anMax,
    suprafataUtila: suprafataUtilaVal,
    suprafataConstruita: suprafataConstruitaVal,
    suprafataTeren: suprafataTerenVal,
    suprafataUtilaMin: utilaMin,
    suprafataUtilaMax: utilaMax,
    suprafataConstruitaMin: constrMin,
    suprafataConstruitaMax: constrMax,
    sistemIncalzire: state.sistemIncalzire,
    metodaIncalzire: state.metodaIncalzire,
    sursaRacire: state.sursaRacire,
    metodaRacire: state.metodaRacire,
    lift: state.lift,
    rampeDizabilitati: state.rampeDizabilitati,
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
    blocDotariList: [...cleanBlocDotariList],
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
  };

  const existingExtracted = (lead.extractedData || {}) as any;
  const existingCrm = (existingExtracted.crmData || {}) as any;
  const existingPresentation = (existingExtracted.presentationSections || {}) as Record<
    string,
    Record<string, string>
  >;

  const nextPresentationSections = {
    ...existingPresentation,
    pret_conditii: {
      ...(existingPresentation.pret_conditii || {}),
      "Disponibilitate": state.disponibilitate.trim() || "",
    },
    agent: { ...(existingPresentation.agent || {}), "ID și nume agent": agentDisplay },
    intermediere: {
      ...(existingPresentation.intermediere || {}),
      "Tip intermediere": state.intermediereTip.trim() || "",
      "Comision intermediere": state.intermediereComision.trim() || "",
      "Contract reprezentare": state.intermediereContract.trim() || "",
      "Observații intermediere": state.intermediereObservatii.trim() || "",
    },
    configuratie: {
      ...(existingPresentation.configuratie || {}),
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
      "Sursă încălzire": state.sistemIncalzire || "",
      "Sistem încălzire": state.sistemIncalzire || "",
      "Metodă încălzire": state.metodaIncalzire || "",
      "Sursă răcire": state.sursaRacire || "",
      "Metodă răcire": state.metodaRacire || "",
      ...(isOwnerRecord
        ? {
            "Anul construcției": anulConstructiei || "",
            "Anul ultimei renovări": anulUltimeiRenovari || "",
            "An construcție": anulConstructiei || "",
            "Suprafață utilă": utilaRange || "",
            "Suprafață construită": constrRange || "",
            ...(state.buildingType === "Casa/Vila"
              ? { "Suprafață teren": terenRange || "" }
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
            "Suprafață utilă": utilaRange || "",
            "Suprafață construită minimă (mp)": constrMin ? `${constrMin} mp` : "",
            "Suprafață construită maximă (mp)": constrMax ? `${constrMax} mp` : "",
            "Suprafață construită": constrRange || "",
          }),
    },
    bloc: {
      ...(existingPresentation.bloc || {}),
      "Lift": state.lift || "",
      "Rampe persoane dizabilități": state.rampeDizabilitati || "",
      "Acces": state.blocAcces.trim() || "",
      "Spații": blocSpatiiStr || "",
      "Dotări": blocDotariStr || "",
      "Servicii": blocServiciiStr || "",
    },
    imprejurimi: {
      ...(existingPresentation.imprejurimi || {}),
      "Educație": state.imprejurimiEducatie.trim() || "",
      "Comerț": state.imprejurimiComert.trim() || "",
      "Benzinării": state.imprejurimiBenzinarii.trim() || "",
      "Sănătate": state.imprejurimiSanatate.trim() || "",
      "Relaxare": state.imprejurimiRelaxare.trim() || "",
      "Divertisment": state.imprejurimiDivertisment.trim() || "",
      "Obiective": state.imprejurimiObiective.trim() || "",
    },
    parcare: { ...(existingPresentation.parcare || {}), "Parcare": parcareSummary || "" },
    transport: {
      ...(existingPresentation.transport || {}),
      "Tramvaie": state.transportTramvaie.join(", "),
      "Tramvai": state.transportTramvaie.join(", "),
      "Autobuze": state.transportAutobuze.join(", "),
      "Autobuz": state.transportAutobuze.join(", "),
      "Troleibuze": state.transportTroleibuze.join(", "),
      "Troleibuz": state.transportTroleibuze.join(", "),
      "Metrou": state.transportMetrou.join(", "),
    },
  };

  const nextExtractedData = {
    ...existingExtracted,
    crmData: {
      ...existingCrm,
      detaliiGenerale: {
        ...(existingCrm.detaliiGenerale || {}),
        categoria: state.buildingType,
        localizare: {
          ...(existingCrm.detaliiGenerale?.localizare || {}),
          tara: "România",
          ...(state.propertyCity ? { oras: state.propertyCity } : { oras: "" }),
          sector: sectorVal,
          strada: stradaVal,
          numar: numarVal,
          bloc: blocVal,
          scara: scaraVal,
          etaj: adresaEtajVal,
          apartament: apartamentVal,
          zona: [...state.zoneList],
          lat: latNum,
          lng: lngNum,
          latitude: latNum,
          longitude: lngNum,
          approxLat: approxLatNum,
          approxLng: approxLngNum,
          approxRadius: approxRadiusNum,
          publicareLocalizare: state.locationPublishMode || "approximate",
          locationPublishMode: state.locationPublishMode || "approximate",
        },
      },
      caracteristici: {
        ...(existingCrm.caracteristici || {}),
        detalii: {
          ...(existingCrm.caracteristici?.detalii || {}),
          camere: roomsStr,
          bai: bathsStr,
          etaj: floorStr,
          totalEtaje: state.totalFloors.trim(),
          compartimentare: state.compartimentare,
          anConstructie: anConstructieValue,
          anRenovare: anulUltimeiRenovari,
        },
        suprafete: {
          ...(existingCrm.caracteristici?.suprafete || {}),
          utila: isOwnerRecord ? suprafataUtilaVal : formatRange(utilaMin, utilaMax),
          construita: isOwnerRecord ? suprafataConstruitaVal : formatRange(constrMin, constrMax),
          ...(isOwnerRecord ? { teren: suprafataTerenVal } : {}),
        },
        alteDetalii: {
          ...(existingCrm.caracteristici?.alteDetalii || {}),
          anConstructie: anConstructieValue,
          anRenovare: anulUltimeiRenovari,
          lift: state.lift,
          rampeDizabilitati: state.rampeDizabilitati,
        },
      },
      dotari: {
        ...(existingCrm.dotari || {}),
        mobilat: state.mobilare ? [state.mobilare] : [],
        utilare: state.utilare || "",
        parcare: parcareSummary,
        tipParcare: state.tipParcare || "",
        numarLocuriParcare: state.numarLocuriParcare || "",
      },
      descriere: {
        ...(existingCrm.descriere || {}),
        disponibilitate: state.disponibilitate.trim(),
      },
      criteriiFormular: { ...criteriiFormular },
    },
    presentationSections: nextPresentationSections,
    ...(state.mapEditorPublicData?.imported
      ? { mapEditorPublicData: state.mapEditorPublicData }
      : {}),
  };

  return {
    ownerName,
    ownerPhone,
    contactId: state.selectedContacts[0]?.code || state.selectedContacts[0]?.id || "",
    contactIds: state.selectedContacts.map((c) => c.code || c.id).filter(Boolean),
    agent: state.selectedAgent?.name || "",
    agentId: state.selectedAgent?.id || "",
    agentCode: state.selectedAgent?.code || "",
    agentEmail: state.selectedAgent?.email || "",
    ...(isProperty
      ? {
          interesatiContactIds: state.interesatiContacts
            .map((c) => c.code || c.id)
            .filter(Boolean),
          propuseContactIds: state.propuseContacts.map((c) => c.code || c.id).filter(Boolean),
        }
      : {
          interesatDePropertyIds: state.interesatDeProperties
            .map((p) => p.code || p.id)
            .filter(Boolean),
          propusePropertyIds: state.propuseProperties.map((p) => p.code || p.id).filter(Boolean),
        }),
    city: state.propertyCity,
    propertyCity: state.propertyCity,
    zone: zoneStr,
    zona: realZoneStr,
    zoneList: [...state.zoneList],
    sector: sectorVal,
    strada: stradaVal,
    numar: numarVal,
    bloc: blocVal,
    scara: scaraVal,
    adresaEtaj: adresaEtajVal,
    apartament: apartamentVal,
    lat: latNum,
    lng: lngNum,
    latitude: latNum,
    longitude: lngNum,
    approxLat: approxLatNum,
    approxLng: approxLngNum,
    approxRadius: approxRadiusNum,
    locationPublishMode: state.locationPublishMode || "approximate",
    categoria: state.buildingType,
    buildingType: state.buildingType,
    compartimentare: state.compartimentare,
    rooms: roomsStr,
    baths: bathsStr,
    selectedRooms: [...state.selectedRooms],
    selectedBaths: [...state.selectedBaths],
    floor: floorStr,
    selectedFloors: [...state.selectedFloors],
    totalFloors: state.totalFloors.trim(),
    mobilare: state.mobilare,
    utilare: state.utilare,
    tipParcare: state.tipParcare,
    numarLocuriParcare: state.numarLocuriParcare,
    parcare: parcareSummary,
    anulConstructiei,
    anulUltimeiRenovari,
    anConstructieMin: anMin,
    anConstructieMax: anMax,
    constructionYear: anConstructieValue,
    suprafataUtila: suprafataUtilaVal,
    suprafataConstruita: suprafataConstruitaVal,
    suprafataTeren: suprafataTerenVal,
    suprafataUtilaMin: utilaMin,
    suprafataUtilaMax: utilaMax,
    ...(Number.isFinite(parsedUsefulArea) && parsedUsefulArea > 0
      ? { usefulArea: parsedUsefulArea }
      : {}),
    suprafataConstruitaMin: constrMin,
    suprafataConstruitaMax: constrMax,
    sursaIncalzire: state.sistemIncalzire,
    modIncalzire: state.metodaIncalzire,
    notes: state.notes.trim(),
    ...(!isProperty
      ? (() => {
          const trimmedPret = state.pret.trim();
          const parsedPretNum = parseFloat(trimmedPret.replace(/[^\d.]/g, ""));
          return trimmedPret
            ? {
                price: trimmedPret,
                ...(Number.isFinite(parsedPretNum) && parsedPretNum > 0
                  ? { priceNumeric: parsedPretNum }
                  : {}),
              }
            : {};
        })()
      : {}),
    lift: state.lift,
    rampeDizabilitati: state.rampeDizabilitati,
    disponibilitate: state.disponibilitate.trim(),
    criteriiFormular,
    extractedData: nextExtractedData,
  };
}
