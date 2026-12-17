import { doc, setDoc } from "firebase/firestore";
import { createInitialPropertyCriteriaState } from "../core/crm/cfg_property-criteria";
import { normalizeCanonicalLeadForWrite } from "../core/crm/svc_canonical-lead";
import {
  emitCrmCollectionUpdated,
  getActiveCrmTenantId,
} from "../core/crm/svc_crm-client";
import {
  getMatchingScoreBandById,
  type MatchingScoreBandId,
} from "../core/matching/cfg_matching-score-colors";
import type { MatchingScope } from "../core/matching/typ_matching";
import { auth, db } from "../lib/firebase";
import { leadsService, type Lead } from "./leadsService";

export interface CreatedMatchingTestPairResult {
  cerereId: string;
  cerereCode: string;
  propertyId: string;
  propertyCode: string;
  bandId: MatchingScoreBandId;
  bandLabel: string;
}

interface PreferentialPairField {
  applyCerere: (target: Record<string, any>) => void;
  applyPropertyMatch: (target: Record<string, any>) => void;
  applyPropertyMismatch: (target: Record<string, any>) => void;
}

/**
 * 31 preferential attributes shared identically across both `rent` and `sale` catalogs
 * using strictly canonical CRM dropdown values.
 */
const SHARED_PREFERENTIAL_FIELDS: readonly PreferentialPairField[] = [
  {
    applyCerere: (c) => { c.disponibilitate = "Imediat"; },
    applyPropertyMatch: (p) => { p.disponibilitate = "Imediat"; },
    applyPropertyMismatch: (p) => { p.disponibilitate = "La 1 lună"; },
  },
  {
    applyCerere: (c) => { c.compartimentare = "Decomandat"; },
    applyPropertyMatch: (p) => { p.compartimentare = "Decomandat"; },
    applyPropertyMismatch: (p) => { p.compartimentare = "Semidecomandat"; },
  },
  {
    applyCerere: (c) => { c.selectedBaths = ["2 băi"]; },
    applyPropertyMatch: (p) => { p.selectedBaths = ["2 băi"]; },
    applyPropertyMismatch: (p) => { p.selectedBaths = ["1 baie"]; },
  },
  {
    applyCerere: (c) => { c.selectedFloors = ["Etaj 3"]; },
    applyPropertyMatch: (p) => { p.selectedFloors = ["Etaj 3"]; },
    applyPropertyMismatch: (p) => { p.selectedFloors = ["Parter"]; },
  },
  {
    applyCerere: (c) => { c.totalFloors = "4"; },
    applyPropertyMatch: (p) => { p.totalFloors = "4"; },
    applyPropertyMismatch: (p) => { p.totalFloors = "10"; },
  },
  {
    applyCerere: (c) => { c.utilare = "Completă"; },
    applyPropertyMatch: (p) => { p.utilare = "Completă"; },
    applyPropertyMismatch: (p) => { p.utilare = "Parțială"; },
  },
  {
    applyCerere: (c) => { c.tipParcare = "Subterană"; },
    applyPropertyMatch: (p) => { p.tipParcare = "Subterană"; },
    applyPropertyMismatch: (p) => { p.tipParcare = "Stradală"; },
  },
  {
    applyCerere: (c) => { c.numarLocuriParcare = "2 locuri"; },
    applyPropertyMatch: (p) => { p.numarLocuriParcare = "2 locuri"; },
    applyPropertyMismatch: (p) => { p.numarLocuriParcare = "Fără"; },
  },
  {
    applyCerere: (c) => {
      c.anConstructieMin = "2018";
      c.anConstructieMax = "2025";
    },
    applyPropertyMatch: (p) => { p.anulConstructiei = "2022"; },
    applyPropertyMismatch: (p) => { p.anulConstructiei = "1978"; },
  },
  {
    applyCerere: (c) => {
      c.suprafataUtilaMin = "55";
      c.suprafataUtilaMax = "75";
    },
    applyPropertyMatch: (p) => { p.suprafataUtila = "64"; },
    applyPropertyMismatch: (p) => { p.suprafataUtila = "42"; },
  },
  {
    applyCerere: (c) => {
      c.suprafataConstruitaMin = "65";
      c.suprafataConstruitaMax = "90";
    },
    applyPropertyMatch: (p) => { p.suprafataConstruita = "77"; },
    applyPropertyMismatch: (p) => { p.suprafataConstruita = "50"; },
  },
  {
    applyCerere: (c) => { c.sistemIncalzire = "Centrală proprie"; },
    applyPropertyMatch: (p) => { p.sistemIncalzire = "Centrală proprie"; },
    applyPropertyMismatch: (p) => { p.sistemIncalzire = "Termoficare"; },
  },
  {
    applyCerere: (c) => { c.metodaIncalzire = "Pardoseală"; },
    applyPropertyMatch: (p) => { p.metodaIncalzire = "Pardoseală"; },
    applyPropertyMismatch: (p) => { p.metodaIncalzire = "Calorifere"; },
  },
  {
    applyCerere: (c) => { c.sursaRacire = "Aer condiționat"; },
    applyPropertyMatch: (p) => { p.sursaRacire = "Aer condiționat"; },
    applyPropertyMismatch: (p) => { p.sursaRacire = "Fără"; },
  },
  {
    applyCerere: (c) => { c.metodaRacire = "Split / Aparat perete"; },
    applyPropertyMatch: (p) => { p.metodaRacire = "Split / Aparat perete"; },
    applyPropertyMismatch: (p) => { p.metodaRacire = "Tavan"; },
  },
  {
    applyCerere: (c) => { c.lift = "Da"; },
    applyPropertyMatch: (p) => { p.lift = "Da"; },
    applyPropertyMismatch: (p) => { p.lift = "Nu"; },
  },
  {
    applyCerere: (c) => { c.rampeDizabilitati = "Da"; },
    applyPropertyMatch: (p) => { p.rampeDizabilitati = "Da"; },
    applyPropertyMismatch: (p) => { p.rampeDizabilitati = "Nu"; },
  },
  {
    applyCerere: (c) => { c.blocSpatiiList = ["Boxă"]; },
    applyPropertyMatch: (p) => { p.blocSpatiiList = ["Boxă"]; },
    applyPropertyMismatch: (p) => { p.blocSpatiiList = ["Spălătorie"]; },
  },
  {
    applyCerere: (c) => { c.blocDotariList = ["Videointerfon"]; },
    applyPropertyMatch: (p) => { p.blocDotariList = ["Videointerfon"]; },
    applyPropertyMismatch: (p) => { p.blocDotariList = ["Interfon"]; },
  },
  {
    applyCerere: (c) => { c.blocServiciiList = ["Pază 24/7"]; },
    applyPropertyMatch: (p) => { p.blocServiciiList = ["Pază 24/7"]; },
    applyPropertyMismatch: (p) => { p.blocServiciiList = ["Administrație"]; },
  },
  {
    applyCerere: (c) => { c.imprejurimiEducatie = ["Școală"]; },
    applyPropertyMatch: (p) => { p.imprejurimiEducatie = ["Școală"]; },
    applyPropertyMismatch: (p) => { p.imprejurimiEducatie = ["Universitate"]; },
  },
  {
    applyCerere: (c) => { c.imprejurimiComert = ["Supermarket"]; },
    applyPropertyMatch: (p) => { p.imprejurimiComert = ["Supermarket"]; },
    applyPropertyMismatch: (p) => { p.imprejurimiComert = ["Piață"]; },
  },
  {
    applyCerere: (c) => { c.imprejurimiBenzinarii = ["OMV"]; },
    applyPropertyMatch: (p) => { p.imprejurimiBenzinarii = ["OMV"]; },
    applyPropertyMismatch: (p) => { p.imprejurimiBenzinarii = ["Petrom"]; },
  },
  {
    applyCerere: (c) => { c.imprejurimiSanatate = ["Clinică"]; },
    applyPropertyMatch: (p) => { p.imprejurimiSanatate = ["Clinică"]; },
    applyPropertyMismatch: (p) => { p.imprejurimiSanatate = ["Spital"]; },
  },
  {
    applyCerere: (c) => { c.imprejurimiRelaxare = ["Parc"]; },
    applyPropertyMatch: (p) => { p.imprejurimiRelaxare = ["Parc"]; },
    applyPropertyMismatch: (p) => { p.imprejurimiRelaxare = ["Sală fitness"]; },
  },
  {
    applyCerere: (c) => { c.imprejurimiDivertisment = ["Cinema"]; },
    applyPropertyMatch: (p) => { p.imprejurimiDivertisment = ["Cinema"]; },
    applyPropertyMismatch: (p) => { p.imprejurimiDivertisment = ["Teatru"]; },
  },
  {
    applyCerere: (c) => { c.imprejurimiObiective = ["Centru comercial"]; },
    applyPropertyMatch: (p) => { p.imprejurimiObiective = ["Centru comercial"]; },
    applyPropertyMismatch: (p) => { p.imprejurimiObiective = ["Muzeu"]; },
  },
  {
    applyCerere: (c) => { c.transportTramvaie = ["1"]; },
    applyPropertyMatch: (p) => { p.transportTramvaie = ["1"]; },
    applyPropertyMismatch: (p) => { p.transportTramvaie = ["41"]; },
  },
  {
    applyCerere: (c) => { c.transportAutobuze = ["112"]; },
    applyPropertyMatch: (p) => { p.transportAutobuze = ["112"]; },
    applyPropertyMismatch: (p) => { p.transportAutobuze = ["301"]; },
  },
  {
    applyCerere: (c) => { c.transportTroleibuze = ["66"]; },
    applyPropertyMatch: (p) => { p.transportTroleibuze = ["66"]; },
    applyPropertyMismatch: (p) => { p.transportTroleibuze = ["86"]; },
  },
  {
    applyCerere: (c) => { c.transportMetrou = ["Aurel Vlaicu"]; },
    applyPropertyMatch: (p) => { p.transportMetrou = ["Aurel Vlaicu"]; },
    applyPropertyMismatch: (p) => { p.transportMetrou = ["Pipera"]; },
  },
];

interface BandTestRecipe {
  /** Whether to populate all 6 default eliminatory fields on Cerere or minimal 2 (City + Zone for 1–9%) */
  fullEliminatory: boolean;
  prefMatchedCount: number;
  prefMismatchedCount: number;
  zone: string;
  lat: string;
  lng: string;
  rentCererePrice: string;
  rentPropertyPrice: string;
  saleCererePrice: string;
  salePropertyPrice: string;
}

/**
 * Deterministic recipes producing an exact, eligible score inside each of the 10 bands:
 * - 90–100%: 6 elim + 4 pref matched / 10 filled = 100%
 * - 80–89%:  6 elim + 11 pref matched + 3 mismatched / 20 filled = 85%
 * - 70–79%:  6 elim + 9 pref matched + 5 mismatched / 20 filled = 75%
 * - 60–69%:  6 elim + 7 pref matched + 7 mismatched / 20 filled = 65%
 * - 50–59%:  6 elim + 5 pref matched + 9 mismatched / 20 filled = 55%
 * - 40–49%:  6 elim + 3 pref matched + 11 mismatched / 20 filled = 45%
 * - 30–39%:  6 elim + 1 pref matched + 13 mismatched / 20 filled = 35%
 * - 20–29%:  6 elim + 0 pref matched + 18 mismatched / 24 filled = 25%
 * - 10–19%:  6 elim + 0 pref matched + 31 mismatched / 37 filled = 16.22%
 * - 1–9%:    2 elim (Oraș + Zonă) + 0 pref matched + 31 mismatched / 33 filled = 6.06%
 */
const BAND_RECIPES: Record<MatchingScoreBandId, BandTestRecipe> = {
  "90-100": {
    fullEliminatory: true,
    prefMatchedCount: 4,
    prefMismatchedCount: 0,
    zone: "Aviației",
    lat: "44.4824",
    lng: "26.0982",
    rentCererePrice: "750",
    rentPropertyPrice: "690",
    saleCererePrice: "165000",
    salePropertyPrice: "158000",
  },
  "80-89": {
    fullEliminatory: true,
    prefMatchedCount: 11,
    prefMismatchedCount: 3,
    zone: "Floreasca",
    lat: "44.4648",
    lng: "26.0986",
    rentCererePrice: "850",
    rentPropertyPrice: "800",
    saleCererePrice: "185000",
    salePropertyPrice: "178000",
  },
  "70-79": {
    fullEliminatory: true,
    prefMatchedCount: 9,
    prefMismatchedCount: 5,
    zone: "Dorobanți",
    lat: "44.4585",
    lng: "26.0942",
    rentCererePrice: "950",
    rentPropertyPrice: "900",
    saleCererePrice: "210000",
    salePropertyPrice: "202000",
  },
  "60-69": {
    fullEliminatory: true,
    prefMatchedCount: 7,
    prefMismatchedCount: 7,
    zone: "Herăstrău",
    lat: "44.4766",
    lng: "26.0853",
    rentCererePrice: "1050",
    rentPropertyPrice: "990",
    saleCererePrice: "235000",
    salePropertyPrice: "225000",
  },
  "50-59": {
    fullEliminatory: true,
    prefMatchedCount: 5,
    prefMismatchedCount: 9,
    zone: "Cotroceni",
    lat: "44.4328",
    lng: "26.0685",
    rentCererePrice: "780",
    rentPropertyPrice: "740",
    saleCererePrice: "175000",
    salePropertyPrice: "169000",
  },
  "40-49": {
    fullEliminatory: true,
    prefMatchedCount: 3,
    prefMismatchedCount: 11,
    zone: "Tineretului",
    lat: "44.4138",
    lng: "26.1052",
    rentCererePrice: "680",
    rentPropertyPrice: "650",
    saleCererePrice: "145000",
    salePropertyPrice: "139000",
  },
  "30-39": {
    fullEliminatory: true,
    prefMatchedCount: 1,
    prefMismatchedCount: 13,
    zone: "Domenii",
    lat: "44.4665",
    lng: "26.0642",
    rentCererePrice: "720",
    rentPropertyPrice: "680",
    saleCererePrice: "155000",
    salePropertyPrice: "149000",
  },
  "20-29": {
    fullEliminatory: true,
    prefMatchedCount: 0,
    prefMismatchedCount: 18,
    zone: "Decebal",
    lat: "44.4302",
    lng: "26.1322",
    rentCererePrice: "700",
    rentPropertyPrice: "670",
    saleCererePrice: "150000",
    salePropertyPrice: "145000",
  },
  "10-19": {
    fullEliminatory: true,
    prefMatchedCount: 0,
    prefMismatchedCount: 31,
    zone: "Titan",
    lat: "44.4242",
    lng: "26.1618",
    rentCererePrice: "600",
    rentPropertyPrice: "570",
    saleCererePrice: "125000",
    salePropertyPrice: "119000",
  },
  "1-9": {
    fullEliminatory: false,
    prefMatchedCount: 0,
    prefMismatchedCount: 31,
    zone: "Pipera",
    lat: "44.4985",
    lng: "26.1268",
    rentCererePrice: "650",
    rentPropertyPrice: "620",
    saleCererePrice: "140000",
    salePropertyPrice: "135000",
  },
};

function isFirestoreRestPermissionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || "");
  return (
    msg.includes("Firestore: acces refuzat de regulile de securitate") ||
    msg.includes("HTTP 403") ||
    msg.includes("Permission Denied")
  );
}

function buildFallbackAgencyCode(prefix: "RR" | "RP" | "SR" | "SP"): string {
  const numericSuffix = String(Date.now()).slice(-5);
  return `${prefix}${numericSuffix}`;
}

export function buildTestPairPayloads(
  scope: MatchingScope,
  bandId: MatchingScoreBandId = "90-100"
): {
  cererePayload: Omit<Lead, "id" | "createdAt" | "updatedAt" | "lastMovedAt">;
  propertyPayload: Omit<Lead, "id" | "createdAt" | "updatedAt" | "lastMovedAt">;
} {
  const isRent = scope === "rent";
  const transactionType = isRent ? "Închiriere" : "Vânzare";
  const recipe = BAND_RECIPES[bandId] || BAND_RECIPES["90-100"];
  const bandMeta = getMatchingScoreBandById(bandId);

  const currentUserName = String(auth?.currentUser?.displayName || "").trim();
  const cerereAgentName = currentUserName || "Elena Ionescu";
  const propertyAgentName = currentUserName || "Radu Marinescu";

  const cererePrice = isRent ? recipe.rentCererePrice : recipe.saleCererePrice;
  const propertyPrice = isRent ? recipe.rentPropertyPrice : recipe.salePropertyPrice;

  const cerereCriteria: Record<string, any> = {
    ...createInitialPropertyCriteriaState(),
    casaParter: false,
    buildingType: recipe.fullEliminatory ? "Apartament" : "",
    propertyCity: "București",
    zoneList: [recipe.zone],
    pret: recipe.fullEliminatory ? cererePrice : "",
    maxBudget: recipe.fullEliminatory ? cererePrice : "",
    selectedRooms: recipe.fullEliminatory ? ["2 camere"] : [],
    mobilare: recipe.fullEliminatory ? "Completă" : "",
    clientName: "Andrei Popescu",
    clientPhone: "0722111222",
    agentName: cerereAgentName,
    propertyTitle: isRent
      ? `Cerere ${recipe.zone} (${bandMeta.label})`
      : `Cerere cumpărare ${recipe.zone} (${bandMeta.label})`,
  };

  const propertyCriteria: Record<string, any> = {
    ...createInitialPropertyCriteriaState(),
    casaParter: false,
    buildingType: "Apartament",
    propertyCity: "București",
    zoneList: [recipe.zone],
    latitude: recipe.lat,
    longitude: recipe.lng,
    locationPublishMode: "exact",
    pret: propertyPrice,
    selectedRooms: ["2 camere"],
    mobilare: "Completă",
    clientName: "Mihai Dumitrescu",
    clientPhone: "0733444555",
    agentName: propertyAgentName,
    propertyTitle: isRent
      ? `Apartament 2 camere, zona ${recipe.zone} (test ${bandMeta.label})`
      : `Apartament 2 camere de vânzare, zona ${recipe.zone} (test ${bandMeta.label})`,
  };

  // Apply deterministic matched & mismatched preferential attributes
  let cursor = 0;
  for (let i = 0; i < recipe.prefMatchedCount && cursor < SHARED_PREFERENTIAL_FIELDS.length; i += 1) {
    const field = SHARED_PREFERENTIAL_FIELDS[cursor++];
    field.applyCerere(cerereCriteria);
    field.applyPropertyMatch(propertyCriteria);
  }
  for (
    let i = 0;
    i < recipe.prefMismatchedCount && cursor < SHARED_PREFERENTIAL_FIELDS.length;
    i += 1
  ) {
    const field = SHARED_PREFERENTIAL_FIELDS[cursor++];
    field.applyCerere(cerereCriteria);
    field.applyPropertyMismatch(propertyCriteria);
  }

  const cererePayload: Omit<Lead, "id" | "createdAt" | "updatedAt" | "lastMovedAt"> = {
    url: "",
    title: cerereCriteria.propertyTitle,
    zone: recipe.zone,
    zoneList: [recipe.zone],
    city: "București",
    price: recipe.fullEliminatory ? cererePrice : "",
    ...(recipe.fullEliminatory ? { maxBudget: cererePrice } : {}),
    transactionType,
    categoria: recipe.fullEliminatory ? "Apartament" : "",
    ...(recipe.fullEliminatory
      ? {
          buildingType: "Apartament",
          rooms: "2 camere",
          selectedRooms: ["2 camere"],
        }
      : {}),
    ownerName: "Andrei Popescu",
    ownerPhone: "0722111222",
    agent: cerereAgentName,
    author: cerereAgentName,
    status: "Nou",
    entityKind: "cerere",
    leadType: "Cerere",
    source: "Test Matching",
    isSharedLead: false,
    criteriiFormular: cerereCriteria as unknown as Lead["criteriiFormular"],
    extractedData: {
      originalTitle: cerereCriteria.propertyTitle,
      titleManuallyEdited: true,
    } as any,
  };

  const propUsefulAreaNum = Number(propertyCriteria.suprafataUtila) || 64;

  const propertyPayload: Omit<Lead, "id" | "createdAt" | "updatedAt" | "lastMovedAt"> = {
    url: "",
    title: propertyCriteria.propertyTitle,
    zone: recipe.zone,
    zoneList: [recipe.zone],
    city: "București",
    price: propertyPrice,
    transactionType,
    categoria: "Apartament",
    buildingType: "Apartament",
    rooms: "2 camere",
    selectedRooms: ["2 camere"],
    usefulArea: propUsefulAreaNum,
    ownerName: "Mihai Dumitrescu",
    ownerPhone: "0733444555",
    agent: propertyAgentName,
    author: propertyAgentName,
    status: "Disponibile",
    entityKind: "property",
    leadType: "Proprietate",
    source: "Test Matching",
    isSharedLead: false,
    criteriiFormular: propertyCriteria as unknown as Lead["criteriiFormular"],
    extractedData: {
      originalTitle: propertyCriteria.propertyTitle,
      titleManuallyEdited: true,
    } as any,
  };

  return { cererePayload, propertyPayload };
}

async function writeLeadViaClientFirestoreFallback(
  tenantId: string,
  code: string,
  payload: Omit<Lead, "id" | "createdAt" | "updatedAt" | "lastMovedAt">
): Promise<{ id: string; code: string }> {
  const now = new Date().toISOString();
  const docId = `test_match_${code.toLowerCase()}_${Date.now().toString(36)}`;
  const normalized = normalizeCanonicalLeadForWrite(
    {
      ...payload,
      id: docId,
      tenantId,
      propertyId: code,
      isSharedLead: false,
      isDetached: true,
      origin: "agency_manual",
      createdAt: now,
      updatedAt: now,
      lastMovedAt: now,
    } as Record<string, any>,
    { isGlobalPool: false, preservePointerMode: false }
  );

  await setDoc(doc(db, "tenants", tenantId, "leads", docId), {
    ...normalized,
    id: docId,
    tenantId,
    propertyId: code,
    createdAt: now,
    updatedAt: now,
    lastMovedAt: now,
  });

  return { id: docId, code };
}

/**
 * Creates 1 test Cerere and 1 test Property in the active tenant & scope calibrated to
 * land deterministically inside the chosen score threshold band (90–100% down to 1–9%).
 */
export async function createMatchingTestPair(
  scope: MatchingScope,
  explicitTenantId?: string,
  bandId: MatchingScoreBandId = "90-100"
): Promise<CreatedMatchingTestPairResult> {
  const tenantId = (explicitTenantId || getActiveCrmTenantId() || "").trim();
  const bandMeta = getMatchingScoreBandById(bandId);
  const { cererePayload, propertyPayload } = buildTestPairPayloads(scope, bandId);

  try {
    const [createdCerere, createdProperty] = await Promise.all([
      leadsService.addLead(cererePayload),
      leadsService.addLead(propertyPayload),
    ]);
    return {
      cerereId: String(createdCerere.id || ""),
      cerereCode: String(createdCerere.propertyId || createdCerere.id || ""),
      propertyId: String(createdProperty.id || ""),
      propertyCode: String(createdProperty.propertyId || createdProperty.id || ""),
      bandId,
      bandLabel: bandMeta.label,
    };
  } catch (err) {
    if (!isFirestoreRestPermissionError(err) || !tenantId || !auth.currentUser) {
      throw err;
    }

    const cerereCode = buildFallbackAgencyCode(scope === "rent" ? "RR" : "SR");
    const propertyCode = buildFallbackAgencyCode(scope === "rent" ? "RP" : "SP");

    const [createdCerere, createdProperty] = await Promise.all([
      writeLeadViaClientFirestoreFallback(tenantId, cerereCode, cererePayload),
      writeLeadViaClientFirestoreFallback(tenantId, propertyCode, propertyPayload),
    ]);

    emitCrmCollectionUpdated("leads");

    return {
      cerereId: createdCerere.id,
      cerereCode: createdCerere.code,
      propertyId: createdProperty.id,
      propertyCode: createdProperty.code,
      bandId,
      bandLabel: bandMeta.label,
    };
  }
}
