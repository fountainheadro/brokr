import { toDisplayLeadStatus } from "./svc_crm-normalizer";
import type { ModuleId } from "../subscription/typ_subscription";
import { getContractSigningProgress, type GeneratedContract } from "../../types/contracts";
import {
  CERERE_BUY_ID_REGEX,
  CERERE_RENT_ID_REGEX,
  LEAD_BUY_ID_REGEX,
  LEAD_RENT_ID_REGEX,
  PROPERTY_RENT_ID_REGEX,
  isAgencyCerereId,
  isAgencyLeadId,
  isAgencyPropertyId,
  isDailyLeadId,
} from "../../utils/leadIdUtils";

export type TransactionSectionKey = "Inchiriere" | "Vanzare";

export interface WorkspaceDetailedCounts {
  inchirieriLeads: number;
  inchirieriCereri: number;
  inchirieriProprietati: number;
  vanzariLeads: number;
  vanzariCereri: number;
  vanzariProprietati: number;
  contacts: number;
  contractTemplates: number;
  generatedContracts: number;
  propertyStages: {
    Inchiriere: Record<string, number>;
    Vanzare: Record<string, number>;
  };
  cerereStatuses: {
    Inchiriere: Record<string, number>;
    Vanzare: Record<string, number>;
  };
  leadStatuses: {
    Inchiriere: Record<string, number>;
    Vanzare: Record<string, number>;
  };
  contactTabs: {
    Toate: number;
    Locatori: number;
    Vanzatori: number;
    Cumparatori: number;
    Chiriasi: number;
  };
  generatedContractTabs: {
    Toate: number;
    Draft: number;
    Trimis: number;
    "Parțial semnat": number;
    Semnat: number;
  };
  /** Count of active (non-deleted) agency copies imported from the global Property Market pool */
  distributedMarketCount: number;
  /** Distinct identifiers of active agency copies imported from the global pool */
  distributedMarketKeys: string[];
}

export interface CachedLeadTuple {
  kind: "property" | "cerere" | "lead" | "deleted_property" | "deleted_cerere" | "deleted_lead";
  tx: TransactionSectionKey;
  bucket: string;
  agentUid: string;
  agentNameNorm: string;
  agentCodeNorm: string;
  isUnassigned: boolean;
}

export interface WorkspaceCountsRawSnapshot {
  cachedAt: number;
  leadTuples: CachedLeadTuple[];
  contactTabs: WorkspaceDetailedCounts["contactTabs"];
  contactsTotal: number;
  contractTemplatesTotal: number;
  generatedContractsTotal: number;
  generatedContractTabs: WorkspaceDetailedCounts["generatedContractTabs"];
  distributedMarketCount: number;
  distributedMarketKeys: string[];
}

const LEAD_PIPELINE_STATUS_SET = new Set<string>([
  "Nou",
  "InLucru",
  "Calificat",
  "Convertit",
  "Pierdut",
  "Inactiv",
]);

const LEGACY_PROPERTY_PORTFOLIO_STATUSES = new Set<string>([
  "Portofoliu",
  "Activa",
  "Colaborare",
  "Vizionare",
  "Ofertare",
  "Contract",
  "InNegociere",
  "Finalizata",
]);

const LEGACY_PROPERTY_AVAILABLE_STATUSES = new Set<string>(["Disponibile", "Noua"]);
const LEGACY_PROPERTY_ARCHIVED_STATUSES = new Set<string>(["Arhivate", "Arhiva"]);
const LEGACY_REMOVED_CERERE_STATUSES = new Set<string>(["AreInteres", "Calificare", "Matching"]);

const INACTIVE_LEAD_STATUSES = new Set<string>([
  "sterse",
  "sters",
  "pierdut",
  "pierdute",
  "inactiv",
  "inactive",
  "arhivat",
  "arhivate",
  "arhiva",
  "inchiriat",
  "inchiriate",
  "vandut",
  "vandute",
  "tranzactionat",
  "tranzactionate",
  "retrase",
  "retras",
]);

function normalizeText(val: unknown): string {
  return String(val || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function normalizePhoneKey(phone?: string | null): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 9) return "";
  if (digits.startsWith("40") && digits.length === 11) return `0${digits.slice(2)}`;
  if (digits.length === 9 && digits.startsWith("7")) return `0${digits}`;
  return digits;
}

function mapStatus(rawStatus: string): string {
  const status = String(rawStatus || "").trim();
  if (status === "Disponibile" || status === "Publicare") return "Disponibile";
  if (status === "Prospectare") return "Prospectare";
  if (status === "Portofoliu") return "Portofoliu";
  if (status === "Antecontract") return "Antecontract";
  if (status === "Convertite") return "Convertite";
  if (status === "Pierdute") return "Pierdute";
  if (status === "Arhivate" || status === "Arhiva" || status === "Sterse") return "Sterse";
  if (status === "Vizionare" || status === "Vizionari" || status === "Vizionări") return "Vizionare";
  if (
    status === "Nou" ||
    status === "Calificat" ||
    status === "InLucru" ||
    status === "Convertit" ||
    status === "Pierdut" ||
    status === "Inactiv"
  ) {
    return status;
  }
  if (
    status === "Lead-uri" ||
    status === "Intrata" ||
    status === "Nevalidate" ||
    status === "Nevalidata" ||
    status === "Listate" ||
    status === "Lista Piata"
  ) {
    return "Noi";
  }
  if (status === "Lista Mea" || status === "ListaMea" || status === "Selectate") {
    return "ListaMea";
  }
  return toDisplayLeadStatus(status) || status;
}

function getLeadRole(lead: Record<string, any>): "Proprietar" | "Chirias" | "Cumparator" {
  const explicit = lead.leadType || lead.role || lead.clientType || lead.tipLead;
  if (explicit) {
    const norm = normalizeText(explicit);
    if (norm.includes("proprietar") || norm === "owner") return "Proprietar";
    if (norm.includes("chirias") || norm === "renter") return "Chirias";
    if (norm.includes("cumparator") || norm === "buyer") return "Cumparator";
  }

  const textCombo = normalizeText(`${lead.title || ""} ${lead.notes || ""}`);
  if (
    textCombo.includes("chirias") ||
    textCombo.includes("caut chirie") ||
    textCombo.includes("caut apartament de inchiriat") ||
    textCombo.includes("chirie client")
  ) {
    return "Chirias";
  }
  if (
    textCombo.includes("cumparator") ||
    textCombo.includes("caut sa cumpar") ||
    textCombo.includes("cumparare client") ||
    textCombo.includes("buget cumparare")
  ) {
    return "Cumparator";
  }

  const code = String(lead.propertyId || "").trim().toUpperCase();
  if (LEAD_RENT_ID_REGEX.test(code) || CERERE_RENT_ID_REGEX.test(code)) return "Chirias";
  if (LEAD_BUY_ID_REGEX.test(code) || CERERE_BUY_ID_REGEX.test(code)) return "Cumparator";
  return "Proprietar";
}

function isRecordDeletedStatus(l: Record<string, any>, status: string): boolean {
  const rawStatus = String(l.status || "").trim();
  return (
    status === "Sterse" ||
    rawStatus === "Sterse" ||
    rawStatus === "deleted" ||
    LEGACY_PROPERTY_ARCHIVED_STATUSES.has(status) ||
    LEGACY_PROPERTY_ARCHIVED_STATUSES.has(rawStatus) ||
    Boolean(l.deletedAt)
  );
}

function isCerereRecord(l: Record<string, any>, status: string): boolean {
  if (isRecordDeletedStatus(l, status) || l.isSharedLead) return false;
  if (l.entityKind === "cerere") return true;
  const code = String(l.propertyId || "").trim().toUpperCase();
  if (isAgencyCerereId(code)) return true;
  if (status && LEGACY_REMOVED_CERERE_STATUSES.has(status)) return true;
  return false;
}

function isPropertyRecord(l: Record<string, any>, status: string): boolean {
  if (isRecordDeletedStatus(l, status) || l.isSharedLead) return false;
  if (isCerereRecord(l, status)) return false;
  if (l.entityKind === "lead") return false;
  if (l.entityKind === "property") return true;

  const explicitType = normalizeText(l.leadType || "");
  if (explicitType.includes("chirias") || explicitType.includes("cumparator")) return false;

  const code = String(l.propertyId || "").trim().toUpperCase();
  if (isAgencyLeadId(code)) return false;
  if (isAgencyPropertyId(code)) return true;

  if (LEAD_PIPELINE_STATUS_SET.has(status)) return false;

  if (
    status === "Disponibile" ||
    status === "Prospectare" ||
    status === "Antecontract" ||
    status === "Convertite" ||
    LEGACY_PROPERTY_PORTFOLIO_STATUSES.has(status) ||
    LEGACY_PROPERTY_AVAILABLE_STATUSES.has(status)
  ) {
    return true;
  }

  if (isDailyLeadId(code)) return false;
  return getLeadRole(l) === "Proprietar";
}

function isDeletedCerereRecord(l: Record<string, any>, status: string): boolean {
  if (l.isSharedLead) return false;
  if (!isRecordDeletedStatus(l, status)) return false;
  if (l.entityKind === "cerere") return true;
  const code = String(l.propertyId || "").trim().toUpperCase();
  return isAgencyCerereId(code);
}

function isDeletedPropertyRecord(l: Record<string, any>, status: string): boolean {
  if (l.isSharedLead) return false;
  if (!isRecordDeletedStatus(l, status)) return false;
  if (isDeletedCerereRecord(l, status)) return false;
  if (l.entityKind === "lead") return false;

  const code = String(l.propertyId || "").trim().toUpperCase();
  if (isAgencyCerereId(code) || isAgencyLeadId(code)) return false;
  if (isAgencyPropertyId(code) || l.entityKind === "property") return true;

  const explicitType = normalizeText(l.leadType || "");
  if (explicitType.includes("chirias") || explicitType.includes("cumparator")) return false;
  if (isDailyLeadId(code)) return false;
  return getLeadRole(l) === "Proprietar";
}

function getRecordTransactionSection(l: Record<string, any>): TransactionSectionKey {
  const role = getLeadRole(l);
  if (role === "Chirias") return "Inchiriere";
  if (role === "Cumparator") return "Vanzare";

  const txRaw = l.transactionType || l.extractedData?.crmData?.detaliiGenerale?.tranzactie || "";
  const txNorm = normalizeText(txRaw);
  if (txNorm.includes("inchir")) return "Inchiriere";
  if (txNorm.includes("vanz") || txNorm.includes("cump")) return "Vanzare";

  const code = String(l.propertyId || "").trim().toUpperCase();
  if (
    LEAD_RENT_ID_REGEX.test(code) ||
    CERERE_RENT_ID_REGEX.test(code) ||
    PROPERTY_RENT_ID_REGEX.test(code)
  ) {
    return "Inchiriere";
  }
  return "Vanzare";
}

function getPropertyStage(status: string): string {
  if (status === "Sterse" || status === "deleted" || LEGACY_PROPERTY_ARCHIVED_STATUSES.has(status)) {
    return "Sterse";
  }
  if (status === "Convertite" || status === "Convertit") return "Convertite";
  if (status === "Pierdute" || status === "Pierdut") return "Pierdute";
  if (status === "Prospectare") return "Prospectare";
  if (status === "Antecontract") return "Antecontract";
  if (LEGACY_PROPERTY_PORTFOLIO_STATUSES.has(status)) return "Portofoliu";
  return "Disponibile";
}

function getLeadPipelineStatus(status: string): string {
  const s = status.trim();
  if (s === "Sterse" || s === "deleted" || s === "Arhiva" || s === "Arhivate") return "Sterse";
  if (s === "Calificat" || s === "Calificata" || s === "Calificate") return "Calificat";
  if (s === "InLucru" || s === "În lucru" || s === "In lucru") return "InLucru";
  if (s === "Convertit" || s === "Convertite") return "Convertit";
  if (s === "Pierdut" || s === "Pierdute") return "Pierdut";
  if (s === "Inactiv" || s === "Inactive") return "Inactiv";
  return "Nou";
}

function getCererePipelineStatus(status: string): string {
  const s = status.trim();
  if (s === "Vizionare" || s === "Vizionari" || s === "Vizionări") return "Vizionare";
  return getLeadPipelineStatus(s);
}

function isOwnerContactType(type?: string): boolean {
  const norm = normalizeText(type || "");
  return (
    norm === "owner" ||
    norm === "proprietar" ||
    norm === "landlord" ||
    norm === "locator" ||
    norm === "seller" ||
    norm === "vanzator"
  );
}

function computeContactTabCounts(
  contacts: Array<Record<string, any>>,
  leads: Array<Record<string, any>>
): WorkspaceDetailedCounts["contactTabs"] {
  const txByKey = new Map<string, TransactionSectionKey>();
  const activeTypeByKey = new Map<
    string,
    { type: "Landlord" | "Seller" | "Renter" | "Buyer"; priority: number }
  >();

  const registerActive = (
    key: string,
    type: "Landlord" | "Seller" | "Renter" | "Buyer",
    priority: number
  ) => {
    if (!key) return;
    const prev = activeTypeByKey.get(key);
    if (!prev || priority > prev.priority) {
      activeTypeByKey.set(key, { type, priority });
    }
  };

  for (const lead of leads) {
    if (!lead || lead.isSharedLead) continue;
    const tx = getRecordTransactionSection(lead);
    const id = String(lead.id || "").trim();
    const propId = String(lead.propertyId || "").trim().replace(/^#/, "");
    const contactId = String(lead.contactId || "").trim();
    const contactCode = String(lead.contactCode || "").trim().replace(/^#/, "").toUpperCase();
    const phoneKey = normalizePhoneKey(lead.ownerPhone);

    if (id) txByKey.set(id, tx);
    if (propId) {
      txByKey.set(propId, tx);
      txByKey.set(propId.toUpperCase(), tx);
    }
    if (contactId) txByKey.set(`contact:${contactId}`, tx);

    const statusNorm = normalizeText(lead.status);
    const isActive = !statusNorm || !INACTIVE_LEAD_STATUSES.has(statusNorm);
    if (!isActive || lead.deletedAt) continue;

    const role = getLeadRole(lead);
    const derived: "Landlord" | "Seller" | "Renter" | "Buyer" =
      role === "Chirias"
        ? "Renter"
        : role === "Cumparator"
        ? "Buyer"
        : tx === "Vanzare"
        ? "Seller"
        : "Landlord";

    const priority =
      lead.entityKind === "property"
        ? 3
        : lead.entityKind === "cerere"
        ? 2
        : lead.entityKind === "lead"
        ? 1
        : /^(RP|SP|P)\d/i.test(propId)
        ? 3
        : /^(RC|SC|RR|SR)\d/i.test(propId)
        ? 2
        : 1;

    if (contactId) registerActive(`contact:${contactId}`, derived, priority);
    if (contactCode) registerActive(`code:${contactCode}`, derived, priority);
    if (id) registerActive(`prop:${id}`, derived, priority);
    if (propId) {
      registerActive(`prop:${propId}`, derived, priority);
      registerActive(`prop:${propId.toUpperCase()}`, derived, priority);
    }
    if (phoneKey) registerActive(`phone:${phoneKey}`, derived, priority);
  }

  const tabs: WorkspaceDetailedCounts["contactTabs"] = {
    Toate: contacts.length,
    Locatori: 0,
    Vanzatori: 0,
    Cumparatori: 0,
    Chiriasi: 0,
  };

  for (const c of contacts) {
    if (!c) continue;
    const rawType = String(c.type || "").trim();
    if (rawType === "Agent") continue;

    let effective: "Landlord" | "Seller" | "Renter" | "Buyer" | null = null;
    const cId = String(c.id || "").trim();
    const cCode = String(c.contactId || "").trim().replace(/^#/, "").toUpperCase();
    const cPropId = String(c.propertyId || "").trim().replace(/^#/, "");
    const cPhone = normalizePhoneKey(c.phone);

    if (cId && activeTypeByKey.has(`contact:${cId}`)) {
      effective = activeTypeByKey.get(`contact:${cId}`)!.type;
    } else if (cCode && activeTypeByKey.has(`code:${cCode}`)) {
      effective = activeTypeByKey.get(`code:${cCode}`)!.type;
    } else if (
      cPropId &&
      (activeTypeByKey.has(`prop:${cPropId}`) ||
        activeTypeByKey.has(`prop:${cPropId.toUpperCase()}`))
    ) {
      effective = (
        activeTypeByKey.get(`prop:${cPropId}`) ||
        activeTypeByKey.get(`prop:${cPropId.toUpperCase()}`)
      )!.type;
    } else if (cPhone && activeTypeByKey.has(`phone:${cPhone}`)) {
      effective = activeTypeByKey.get(`phone:${cPhone}`)!.type;
    }

    if (!effective) {
      if (
        rawType === "Landlord" ||
        rawType === "Seller" ||
        rawType === "Renter" ||
        rawType === "Buyer"
      ) {
        effective = rawType;
      } else {
        let tx: TransactionSectionKey = "Inchiriere";
        if (cPropId && (txByKey.has(cPropId) || txByKey.has(cPropId.toUpperCase()))) {
          tx = txByKey.get(cPropId) || txByKey.get(cPropId.toUpperCase()) || "Inchiriere";
        } else if (cId && txByKey.has(`contact:${cId}`)) {
          tx = txByKey.get(`contact:${cId}`) || "Inchiriere";
        } else if (/^S[PLC]\d/i.test(cPropId)) {
          tx = "Vanzare";
        } else if (/^R[PLC]\d/i.test(cPropId)) {
          tx = "Inchiriere";
        }

        if (isOwnerContactType(rawType)) {
          effective = tx === "Vanzare" ? "Seller" : "Landlord";
        } else {
          effective = tx === "Vanzare" ? "Buyer" : "Renter";
        }
      }
    }

    if (effective === "Landlord") tabs.Locatori++;
    else if (effective === "Seller") tabs.Vanzatori++;
    else if (effective === "Buyer") tabs.Cumparatori++;
    else if (effective === "Renter") tabs.Chiriasi++;
  }

  return tabs;
}

function emptyPropertyStageRecord(): Record<string, number> {
  return {
    Disponibile: 0,
    Prospectare: 0,
    Portofoliu: 0,
    Antecontract: 0,
    Convertite: 0,
    Pierdute: 0,
    Sterse: 0,
  };
}

function emptyCerereStatusRecord(): Record<string, number> {
  return {
    Nou: 0,
    InLucru: 0,
    Calificat: 0,
    Vizionare: 0,
    Convertit: 0,
    Pierdut: 0,
    Inactiv: 0,
    Sterse: 0,
  };
}

function emptyLeadStatusRecord(): Record<string, number> {
  return {
    Nou: 0,
    InLucru: 0,
    Calificat: 0,
    Convertit: 0,
    Pierdut: 0,
    Inactiv: 0,
    Sterse: 0,
  };
}

function matchesAgentTokens(tuple: CachedLeadTuple, rawTokens: string[]): boolean {
  if (rawTokens.length === 0) return true;
  for (const raw of rawTokens) {
    const token = normalizeText(raw);
    if (!token) continue;
    if (token === "__unassigned__" || token === "unassigned" || token === "neasignat") {
      if (tuple.isUnassigned) return true;
      continue;
    }
    if (tuple.agentUid && tuple.agentUid.toLowerCase() === token) return true;
    if (tuple.agentCodeNorm && tuple.agentCodeNorm === token.replace(/^#/, "")) return true;
    if (
      tuple.agentNameNorm &&
      (tuple.agentNameNorm === token ||
        tuple.agentNameNorm.includes(token) ||
        token.includes(tuple.agentNameNorm))
    ) {
      return true;
    }
  }
  return false;
}

export function buildWorkspaceCountsRawSnapshot(params: {
  leads: Array<Record<string, any>>;
  contacts: Array<Record<string, any>>;
  generatedContracts: Array<Record<string, any>>;
  contractTemplates: Array<Record<string, any>>;
}): WorkspaceCountsRawSnapshot {
  const { leads, contacts, generatedContracts, contractTemplates } = params;
  const leadTuples: CachedLeadTuple[] = [];
  const distributedKeysSet = new Set<string>();
  let distributedMarketCount = 0;

  for (const raw of leads) {
    if (!raw || raw.isSharedLead) continue;
    const status = mapStatus(String(raw.status || ""));
    const tx = getRecordTransactionSection(raw);

    const rawAgentName = String(raw.agent || raw.criteriiFormular?.agentName || "").trim();
    const agentNameNorm = normalizeText(rawAgentName);
    const agentUid = String(raw.agentUid || raw.criteriiFormular?.agentUid || "").trim();
    const agentCodeNorm = normalizeText(
      String(raw.agentCode || raw.criteriiFormular?.agentCode || "").replace(/^#/, "")
    );
    const isUnassigned =
      !agentUid &&
      !agentCodeNorm &&
      (!agentNameNorm ||
        agentNameNorm === "nespecificat" ||
        agentNameNorm === "neasignat" ||
        agentNameNorm === "fara agent" ||
        agentNameNorm === "-");

    const isDeleted = isRecordDeletedStatus(raw, status);
    if (!isDeleted) {
      const marketOriginKey =
        String(raw.sourceGlobalId || raw.sharedLeadId || "").trim() ||
        (raw.sourcePropertyId && /^L\d/i.test(String(raw.sourcePropertyId).trim())
          ? String(raw.sourcePropertyId).trim()
          : "");
      if (marketOriginKey) {
        distributedMarketCount++;
        distributedKeysSet.add(marketOriginKey);
        if (raw.sourcePropertyId) distributedKeysSet.add(String(raw.sourcePropertyId).trim());
        if (raw.normalizedSourceUrl) distributedKeysSet.add(String(raw.normalizedSourceUrl).trim());
      }
    }

    if (isDeleted) {
      if (isDeletedCerereRecord(raw, status)) {
        leadTuples.push({
          kind: "deleted_cerere",
          tx,
          bucket: "Sterse",
          agentUid,
          agentNameNorm,
          agentCodeNorm,
          isUnassigned,
        });
      } else if (isDeletedPropertyRecord(raw, status)) {
        leadTuples.push({
          kind: "deleted_property",
          tx,
          bucket: "Sterse",
          agentUid,
          agentNameNorm,
          agentCodeNorm,
          isUnassigned,
        });
      } else {
        leadTuples.push({
          kind: "deleted_lead",
          tx,
          bucket: "Sterse",
          agentUid,
          agentNameNorm,
          agentCodeNorm,
          isUnassigned,
        });
      }
      continue;
    }

    if (isCerereRecord(raw, status)) {
      leadTuples.push({
        kind: "cerere",
        tx,
        bucket: getCererePipelineStatus(status),
        agentUid,
        agentNameNorm,
        agentCodeNorm,
        isUnassigned,
      });
    } else if (isPropertyRecord(raw, status)) {
      leadTuples.push({
        kind: "property",
        tx,
        bucket: getPropertyStage(status),
        agentUid,
        agentNameNorm,
        agentCodeNorm,
        isUnassigned,
      });
    } else {
      leadTuples.push({
        kind: "lead",
        tx,
        bucket: getLeadPipelineStatus(status),
        agentUid,
        agentNameNorm,
        agentCodeNorm,
        isUnassigned,
      });
    }
  }

  const contactTabs = computeContactTabCounts(contacts, leads);

  const generatedContractTabs: WorkspaceDetailedCounts["generatedContractTabs"] = {
    Toate: generatedContracts.length,
    Draft: 0,
    Trimis: 0,
    "Parțial semnat": 0,
    Semnat: 0,
  };
  for (const contract of generatedContracts) {
    const cat = getContractSigningProgress(contract as unknown as GeneratedContract).category;
    if (cat in generatedContractTabs) {
      generatedContractTabs[cat as keyof typeof generatedContractTabs]++;
    }
  }

  return {
    cachedAt: Date.now(),
    leadTuples,
    contactTabs,
    contactsTotal: contacts.length,
    contractTemplatesTotal: contractTemplates.length,
    generatedContractsTotal: generatedContracts.length,
    generatedContractTabs,
    distributedMarketCount,
    distributedMarketKeys: Array.from(distributedKeysSet),
  };
}

export function aggregateWorkspaceDetailedCounts(
  snapshot: WorkspaceCountsRawSnapshot,
  options?: { effectiveModules?: ModuleId[]; agentTokens?: string[] }
): WorkspaceDetailedCounts {
  const modules = options?.effectiveModules;
  const restrictByModules = Array.isArray(modules) && modules.length > 0;
  const allowRentals = !restrictByModules || modules.includes("mod_rentals");
  const allowSales = !restrictByModules || modules.includes("mod_sales");
  const allowContacts = !restrictByModules || modules.includes("mod_contacts");
  const allowContracts = !restrictByModules || modules.includes("mod_documents");

  const agentTokens = (options?.agentTokens || []).map((t) => t.trim()).filter(Boolean);

  const propertyStages = {
    Inchiriere: emptyPropertyStageRecord(),
    Vanzare: emptyPropertyStageRecord(),
  };
  const cerereStatuses = {
    Inchiriere: emptyCerereStatusRecord(),
    Vanzare: emptyCerereStatusRecord(),
  };
  const leadStatuses = {
    Inchiriere: emptyLeadStatusRecord(),
    Vanzare: emptyLeadStatusRecord(),
  };

  let inchirieriLeads = 0;
  let inchirieriCereri = 0;
  let inchirieriProprietati = 0;
  let vanzariLeads = 0;
  let vanzariCereri = 0;
  let vanzariProprietati = 0;

  for (const tuple of snapshot.leadTuples) {
    if (tuple.tx === "Inchiriere" && !allowRentals) continue;
    if (tuple.tx === "Vanzare" && !allowSales) continue;
    if (agentTokens.length > 0 && !matchesAgentTokens(tuple, agentTokens)) continue;

    if (tuple.kind === "deleted_property") {
      propertyStages[tuple.tx].Sterse = (propertyStages[tuple.tx].Sterse || 0) + 1;
      continue;
    }
    if (tuple.kind === "deleted_cerere") {
      cerereStatuses[tuple.tx].Sterse = (cerereStatuses[tuple.tx].Sterse || 0) + 1;
      continue;
    }
    if (tuple.kind === "deleted_lead") {
      leadStatuses[tuple.tx].Sterse = (leadStatuses[tuple.tx].Sterse || 0) + 1;
      continue;
    }

    if (tuple.kind === "property") {
      propertyStages[tuple.tx][tuple.bucket] = (propertyStages[tuple.tx][tuple.bucket] || 0) + 1;
      if (tuple.tx === "Inchiriere") inchirieriProprietati++;
      else vanzariProprietati++;
    } else if (tuple.kind === "cerere") {
      cerereStatuses[tuple.tx][tuple.bucket] = (cerereStatuses[tuple.tx][tuple.bucket] || 0) + 1;
      if (tuple.tx === "Inchiriere") inchirieriCereri++;
      else vanzariCereri++;
    } else {
      leadStatuses[tuple.tx][tuple.bucket] = (leadStatuses[tuple.tx][tuple.bucket] || 0) + 1;
      if (tuple.tx === "Inchiriere") inchirieriLeads++;
      else vanzariLeads++;
    }
  }

  return {
    inchirieriLeads,
    inchirieriCereri,
    inchirieriProprietati,
    vanzariLeads,
    vanzariCereri,
    vanzariProprietati,
    contacts: allowContacts ? snapshot.contactsTotal : 0,
    contractTemplates: allowContracts ? snapshot.contractTemplatesTotal : 0,
    generatedContracts: allowContracts ? snapshot.generatedContractsTotal : 0,
    propertyStages,
    cerereStatuses,
    leadStatuses,
    contactTabs: allowContacts
      ? { ...snapshot.contactTabs }
      : { Toate: 0, Locatori: 0, Vanzatori: 0, Cumparatori: 0, Chiriasi: 0 },
    generatedContractTabs: allowContracts
      ? { ...snapshot.generatedContractTabs }
      : { Toate: 0, Draft: 0, Trimis: 0, "Parțial semnat": 0, Semnat: 0 },
    distributedMarketCount: snapshot.distributedMarketCount,
    distributedMarketKeys: snapshot.distributedMarketKeys,
  };
}
