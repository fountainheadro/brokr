import type { Lead, LeadStatus } from "../services/leadsService";
import { automationSettingsService } from "../services/automationSettingsService";
import { buildTitleFromAutomationRule } from "./titleAutomationEngine";
import type { PropertyCriteriaFormState } from "../core/crm/cfg_property-criteria";
import { buildPresentationSectionsFromCriteria } from "./criteriaPresentationBuilder";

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
  const displayBudget = rawPret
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
  const suprafataTerenVal = state.suprafataTeren.trim();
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

  const title = isProperty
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

  const cleanBlocDotariList = state.blocDotariList.filter(
    (item) => item.trim().toLowerCase() !== "lift"
  );
  const blocSpatiiStr = state.blocSpatiiList.join(", ") || state.blocSpatii.trim();
  const blocDotariStr =
    cleanBlocDotariList.join(", ") ||
    state.blocDotari
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && s.toLowerCase() !== "lift")
      .join(", ");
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
  const terenDisplay = isProperty && suprafataTerenVal ? `${suprafataTerenVal} mp` : "";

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
    animal: state.chiriasDoritAnimale.trim() || state.animal.join(", "),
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
    latitude: hasValidCoords ? String(latNum) : "",
    longitude: hasValidCoords ? String(lngNum) : "",
    approxLatitude:
      state.approxLatitude.trim() !== "" && Number.isFinite(Number(state.approxLatitude.trim()))
        ? String(Number(Number(state.approxLatitude.trim()).toFixed(6)))
        : "",
    approxLongitude:
      state.approxLongitude.trim() !== "" && Number.isFinite(Number(state.approxLongitude.trim()))
        ? String(Number(Number(state.approxLongitude.trim()).toFixed(6)))
        : "",
    approxRadius:
      state.approxRadius.trim() !== "" && Number.isFinite(Number(state.approxRadius.trim())) && Number(state.approxRadius.trim()) > 0
        ? String(Math.round(Number(state.approxRadius.trim())))
        : "",
    locationPublishMode: state.locationPublishMode || "approximate",
    propertyTitle: state.propertyTitle.trim(),
    requirements: state.requirements.trim(),
    notes: state.notes.trim(),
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
    tva: state.tva.trim(),
    situatieJuridica: state.situatieJuridica.trim(),
    intermediereTip: state.intermediereTip,
    intermediereComision: state.intermediereComision.trim(),
    intermediereContract: state.intermediereContract,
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
    ...(!isProperty && role === "Chirias" ? { profil: [...state.chiriasDoritProfil] } : {}),
    cumparatorDoritTipFinantare: [...state.cumparatorDoritTipFinantare],
    cumparatorDoritSumaCash: state.cumparatorDoritSumaCash.trim(),
    cumparatorDoritSumaCredit: state.cumparatorDoritSumaCredit.trim(),
    cumparatorDoritStadiuFinantare: state.cumparatorDoritStadiuFinantare,
    cumparatorDoritPlata:
      state.cumparatorDoritTipFinantare.length > 0
        ? [...state.cumparatorDoritTipFinantare]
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

  const presentationSections = buildPresentationSectionsFromCriteria({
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
  });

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
    ...(hasValidCoords ? { lat: latNum, lng: lngNum, latitude: latNum, longitude: lngNum } : {}),
    ...(criteriiFormular.approxLatitude && criteriiFormular.approxLongitude
      ? {
          approxLat: Number(criteriiFormular.approxLatitude),
          approxLng: Number(criteriiFormular.approxLongitude),
        }
      : {}),
    ...(criteriiFormular.approxRadius ? { approxRadius: Number(criteriiFormular.approxRadius) } : {}),
    locationPublishMode: state.locationPublishMode || "approximate",
    price: displayBudget,
    ...(Number.isFinite(numericPrice) && numericPrice > 0 ? { priceNumeric: numericPrice } : {}),
    ownerName:
      state.selectedContacts.length > 0
        ? state.selectedContacts.map((c) => c.name).join(", ")
        : state.clientName.trim(),
    ownerPhone:
      state.selectedContacts.length > 0
        ? state.selectedContacts.map((c) => c.phone).filter(Boolean).join(", ") ||
          state.clientPhone.trim()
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
    ...(suprafataTerenVal ? { suprafataTeren: suprafataTerenVal } : {}),
    ...(utilaMin ? { suprafataUtilaMin: utilaMin } : {}),
    ...(utilaMax ? { suprafataUtilaMax: utilaMax } : {}),
    ...(constrMin ? { suprafataConstruitaMin: constrMin } : {}),
    ...(constrMax ? { suprafataConstruitaMax: constrMax } : {}),
    ...(state.sistemIncalzire ? { sursaIncalzire: state.sistemIncalzire } : {}),
    ...(state.metodaIncalzire ? { modIncalzire: state.metodaIncalzire } : {}),
    ...(state.lift ? { lift: state.lift } : {}),
    ...(state.rampeDizabilitati ? { rampeDizabilitati: state.rampeDizabilitati } : {}),
    ...(state.disponibilitate.trim() ? { disponibilitate: state.disponibilitate.trim() } : {}),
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
            ...(hasValidCoords ? { lat: latNum, lng: lngNum, latitude: latNum, longitude: lngNum } : {}),
            ...(criteriiFormular.approxLatitude && criteriiFormular.approxLongitude
              ? {
                  approxLat: Number(criteriiFormular.approxLatitude),
                  approxLng: Number(criteriiFormular.approxLongitude),
                }
              : {}),
            ...(criteriiFormular.approxRadius
              ? { approxRadius: Number(criteriiFormular.approxRadius) }
              : {}),
            publicareLocalizare: state.locationPublishMode || "approximate",
            locationPublishMode: state.locationPublishMode || "approximate",
            zona: [...state.zoneList],
          },
        },
        descriere: {
          titlu: title,
          continut: state.requirements.trim(),
          ...(state.disponibilitate.trim() ? { disponibilitate: state.disponibilitate.trim() } : {}),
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
            ...(isProperty && suprafataTerenVal ? { teren: suprafataTerenVal } : {}),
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
      ...(state.mapEditorPublicData?.imported
        ? { mapEditorPublicData: state.mapEditorPublicData }
        : {}),
    } as any,
    ...(state.publishingPortalOptions &&
    Object.keys(state.publishingPortalOptions).length > 0
      ? { portalExtensions: state.publishingPortalOptions }
      : {}),
  };
}
