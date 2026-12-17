import { doc, setDoc } from "firebase/firestore";
import { createInitialPropertyCriteriaState } from "../core/crm/cfg_property-criteria";
import { normalizeCanonicalLeadForWrite } from "../core/crm/svc_canonical-lead";
import {
  emitCrmCollectionUpdated,
  getActiveCrmTenantId,
} from "../core/crm/svc_crm-client";
import type { MatchingScope } from "../core/matching/typ_matching";
import { auth, db } from "../lib/firebase";
import { leadsService, type Lead } from "./leadsService";

export interface CreatedMatchingTestPairResult {
  cerereId: string;
  cerereCode: string;
  propertyId: string;
  propertyCode: string;
}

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

function buildTestPairPayloads(scope: MatchingScope): {
  cererePayload: Omit<Lead, "id" | "createdAt" | "updatedAt" | "lastMovedAt">;
  propertyPayload: Omit<Lead, "id" | "createdAt" | "updatedAt" | "lastMovedAt">;
} {
  const isRent = scope === "rent";
  const transactionType = isRent ? "Închiriere" : "Vânzare";
  const currentUserName = String(auth.currentUser?.displayName || "").trim();
  const cerereAgentName = currentUserName || "Elena Ionescu";
  const propertyAgentName = currentUserName || "Radu Marinescu";

  const cererePrice = isRent ? "750" : "165000";
  const propertyPrice = isRent ? "690" : "158000";

  // All 6 default required (eliminatory) attributes:
  // Round 1: Preț, Oraș, Zonă
  // Round 2: Categorie, Camere, Mobilare
  // Plus 2 optional (preferential) attributes:
  // Round 2: Suprafață utilă (55–75 mp vs 64 mp)
  // Round 3: Lift (Da vs Da)
  const cerereCriteria = {
    ...createInitialPropertyCriteriaState(),
    casaParter: false,
    buildingType: "Apartament" as const,
    propertyCity: "București",
    zoneList: ["Aviației", "Herăstrău"],
    pret: cererePrice,
    maxBudget: cererePrice,
    selectedRooms: ["2 camere"],
    mobilare: "Completă",
    suprafataUtilaMin: "55",
    suprafataUtilaMax: "75",
    lift: "Da",
    clientName: "Andrei Popescu",
    clientPhone: "0722111222",
    agentName: cerereAgentName,
    propertyTitle: isRent
      ? "Apartament 2 camere Aviației"
      : "Apartament 2 camere Aviației — cumpărare",
  };

  const propertyCriteria = {
    ...createInitialPropertyCriteriaState(),
    casaParter: false,
    buildingType: "Apartament" as const,
    propertyCity: "București",
    zoneList: ["Aviației"],
    latitude: "44.4824",
    longitude: "26.0982",
    locationPublishMode: "exact" as const,
    pret: propertyPrice,
    selectedRooms: ["2 camere"],
    mobilare: "Completă",
    suprafataUtila: "64",
    lift: "Da",
    clientName: "Mihai Dumitrescu",
    clientPhone: "0733444555",
    agentName: propertyAgentName,
    propertyTitle: isRent
      ? "Apartament 2 camere mobilat complet, etaj intermediar cu lift, zona Aviației — Herăstrău"
      : "Apartament 2 camere de vânzare, mobilat complet, bloc cu lift, zona Aviației — Herăstrău",
  };

  const cererePayload: Omit<Lead, "id" | "createdAt" | "updatedAt" | "lastMovedAt"> = {
    url: "",
    title: cerereCriteria.propertyTitle,
    zone: "Aviației, Herăstrău",
    zoneList: ["Aviației", "Herăstrău"],
    city: "București",
    price: cererePrice,
    maxBudget: cererePrice,
    transactionType,
    categoria: "Apartament",
    buildingType: "Apartament",
    rooms: "2 camere",
    selectedRooms: ["2 camere"],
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

  const propertyPayload: Omit<Lead, "id" | "createdAt" | "updatedAt" | "lastMovedAt"> = {
    url: "",
    title: propertyCriteria.propertyTitle,
    zone: "Aviației",
    zoneList: ["Aviației"],
    city: "București",
    price: propertyPrice,
    transactionType,
    categoria: "Apartament",
    buildingType: "Apartament",
    rooms: "2 camere",
    selectedRooms: ["2 camere"],
    usefulArea: 64,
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
 * Creates 1 test Cerere and 1 test Property in the active tenant & scope with all 6 default
 * required (eliminatory) attributes plus 2 optional (preferential) attributes so agents can
 * verify a complete multi-round match end-to-end.
 */
export async function createMatchingTestPair(
  scope: MatchingScope,
  explicitTenantId?: string
): Promise<CreatedMatchingTestPairResult> {
  const tenantId = (explicitTenantId || getActiveCrmTenantId() || "").trim();
  const { cererePayload, propertyPayload } = buildTestPairPayloads(scope);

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
    };
  }
}
