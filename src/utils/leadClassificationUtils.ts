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
} from "./leadIdUtils";
import type {
  CererePipelineStatus,
  Lead,
  LeadPipelineStatus,
  PropertyStage,
  TransactionSection,
} from "../services/leadsService";

export type LeadRole = "Proprietar" | "Chirias" | "Cumparator";

export const PROPRIETATI_STATUSES: PropertyStage[] = [
  "Disponibile",
  "Prospectare",
  "Portofoliu",
  "Antecontract",
  "Convertite",
  "Pierdute",
  "Sterse",
];

export const LEAD_PIPELINE_STATUSES: Array<{ id: LeadPipelineStatus; label: string }> = [
  { id: "Nou", label: "Noi" },
  { id: "InLucru", label: "În lucru" },
  { id: "Calificat", label: "Calificate" },
  { id: "Convertit", label: "Convertite" },
  { id: "Pierdut", label: "Pierdute" },
  { id: "Inactiv", label: "Inactive" },
  { id: "Sterse", label: "Șterse" },
];

export const CERERE_PIPELINE_STATUSES: Array<{ id: CererePipelineStatus; label: string }> = [
  { id: "Nou", label: "Noi" },
  { id: "InLucru", label: "În lucru" },
  { id: "Calificat", label: "Calificate" },
  { id: "Vizionare", label: "Vizionări" },
  { id: "Convertit", label: "Convertite" },
  { id: "Pierdut", label: "Pierdute" },
  { id: "Inactiv", label: "Inactive" },
  { id: "Sterse", label: "Șterse" },
];

const LEAD_PIPELINE_STATUS_SET = new Set<string>(
  LEAD_PIPELINE_STATUSES.map((s) => s.id).filter((id) => id !== "Sterse")
);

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

const LEGACY_PROPERTY_AVAILABLE_STATUSES = new Set<string>([
  "Disponibile",
  "Noua",
]);

const LEGACY_PROPERTY_ARCHIVED_STATUSES = new Set<string>([
  "Arhivate",
  "Arhiva",
  "archived_property",
]);

const LEGACY_REMOVED_CERERE_STATUSES = new Set<string>([
  "AreInteres",
  "Calificare",
  "Matching",
]);

export const isRecordInSterseStatus = (l?: Partial<Lead> | null): boolean => {
  if (!l) return false;
  const rawStatus = String(l.status || "").trim();
  return (
    rawStatus === "Sterse" ||
    rawStatus === "deleted" ||
    LEGACY_PROPERTY_ARCHIVED_STATUSES.has(rawStatus) ||
    Boolean(l.deletedAt)
  );
};

export const isCerereRecord = (l?: Partial<Lead> | null): boolean => {
  if (!l) return false;
  if (isRecordInSterseStatus(l) || l.isSharedLead) return false;
  if (l.entityKind === "cerere") return true;
  const code = String(l.propertyId || "").trim().toUpperCase();
  if (isAgencyCerereId(code)) return true;
  if (l.status && LEGACY_REMOVED_CERERE_STATUSES.has(l.status)) return true;
  return false;
};

export const getLeadRole = (lead: Partial<Lead> | null | undefined): LeadRole => {
  if (!lead) return "Proprietar";

  const explicit =
    (lead as any).leadType ||
    (lead as any).role ||
    (lead as any).clientType ||
    (lead as any).tipLead;
  if (explicit) {
    const norm = String(explicit)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (norm.includes("proprietar") || norm === "owner") return "Proprietar";
    if (norm.includes("chirias") || norm === "renter") return "Chirias";
    if (norm.includes("cumparator") || norm === "buyer") return "Cumparator";
  }

  // Check text hints in title or notes
  const textCombo = `${lead.title || ""} ${lead.notes || ""}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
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

  // Infer from permanent Lead/Cerere IDs if legacy records have no explicit leadType
  const code = String(lead.propertyId || "").trim().toUpperCase();
  if (LEAD_RENT_ID_REGEX.test(code) || CERERE_RENT_ID_REGEX.test(code)) {
    return "Chirias";
  }
  if (LEAD_BUY_ID_REGEX.test(code) || CERERE_BUY_ID_REGEX.test(code)) {
    return "Cumparator";
  }

  // Default for property records (scraped ads, owners)
  return "Proprietar";
};

export const isPropertyRecord = (l?: Partial<Lead> | null): boolean => {
  if (!l) return false;
  if (isRecordInSterseStatus(l) || l.isSharedLead) return false;
  if (isCerereRecord(l)) return false;
  if (l.entityKind === "lead") return false;
  if (l.entityKind === "property") return true;

  const explicitType = String(l.leadType || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (explicitType.includes("chirias") || explicitType.includes("cumparator")) {
    return false;
  }

  const code = String(l.propertyId || "").trim().toUpperCase();
  if (isAgencyLeadId(code)) return false;
  if (isAgencyPropertyId(code)) return true;

  const status = String(l.status || "");
  if (LEAD_PIPELINE_STATUS_SET.has(status)) {
    return false;
  }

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
};

export const isClientLeadRecord = (l?: Partial<Lead> | null): boolean => {
  if (!l) return false;
  if (isRecordInSterseStatus(l) || l.isSharedLead) return false;
  if (isCerereRecord(l)) return false;
  return !isPropertyRecord(l);
};

export const getRecordTransactionSection = (l?: Partial<Lead> | null): TransactionSection => {
  if (!l) return "Vanzare";

  const role = getLeadRole(l);
  if (role === "Chirias") return "Inchiriere";
  if (role === "Cumparator") return "Vanzare";

  const txRaw =
    l.transactionType ||
    l.extractedData?.crmData?.detaliiGenerale?.tranzactie ||
    "";
  const txNorm = String(txRaw)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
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
};
