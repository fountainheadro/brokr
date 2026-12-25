/**
 * Shared presentation and formatting helpers for Lead and Property summary views.
 *
 * Consolidates cover image selection, specification formatting, contact resolution,
 * phone extraction, and safe link building into a single module reused by both
 * `LeadCard` and `LeadList` (cards & table modes).
 */

import {
  Lead,
  getLeadRole,
  getRecordTransactionSection,
  type LeadRole,
  type TransactionSection,
} from "../services/leadsService";
import { Contact, isOwnerContactType } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import { resolveLeadDisplayArea } from "./zoneResolutionUtils";
import { buildSafeTelHref, sanitizeExternalHttpUrl } from "./urlUtils";
import {
  normalizeSequentialEntityCode,
  resolveContactDisplayCode,
  resolveStaffDisplayCode,
} from "./entityIdFormat";

export function getLeadRoleDisplayLabel(
  role: LeadRole | string,
  transactionSection: TransactionSection
): string {
  if (role === "Chirias" || role === "Renter") return "Chiriaș";
  if (role === "Cumparator" || role === "Buyer") return "Cumpărător";
  return transactionSection === "Inchiriere" ? "Locator" : "Proprietar";
}

export function getRoleTagClasses(
  role: LeadRole | string,
  transactionSection: TransactionSection
): string {
  const normalized = String(role || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  const isExplicitSale =
    normalized === "cumparator" ||
    normalized === "buyer" ||
    normalized === "seller" ||
    normalized === "vanzator";
  const isExplicitRent =
    normalized === "chirias" ||
    normalized === "renter" ||
    normalized === "landlord" ||
    normalized === "locator";
  const isSale = isExplicitSale || (!isExplicitRent && transactionSection === "Vanzare");
  const isOwner =
    normalized === "proprietar" ||
    normalized === "owner" ||
    normalized === "landlord" ||
    normalized === "locator" ||
    normalized === "seller" ||
    normalized === "vanzator";

  if (isSale) {
    return isOwner
      ? "bg-brand-navy/25 text-[#364153] border-brand-navy/45 font-normal"
      : "bg-brand-navy/10 text-[#364153] border-brand-navy/30 font-normal";
  }

  return isOwner
    ? "bg-brand-gold/30 text-[#364153] border-brand-gold/50 font-normal"
    : "bg-brand-gold/10 text-[#364153] border-brand-gold/30 font-normal";
}

export function resolveContactTransactionSection(
  contact: Pick<Contact, "id" | "type" | "propertyId">,
  leadTransactionByKey?: Map<string, TransactionSection>
): TransactionSection {
  if (contact.type === "Buyer" || contact.type === "Seller") return "Vanzare";
  if (contact.type === "Renter" || contact.type === "Landlord") return "Inchiriere";

  const cleanPropId = String(contact.propertyId || "").trim().replace(/^#/, "");
  if (leadTransactionByKey) {
    if (cleanPropId) {
      const fromProp =
        leadTransactionByKey.get(cleanPropId) ||
        leadTransactionByKey.get(cleanPropId.toUpperCase());
      if (fromProp) return fromProp;
    }
    if (contact.id) {
      const fromContact = leadTransactionByKey.get(`contact:${contact.id}`);
      if (fromContact) return fromContact;
    }
  }

  if (/^S[PLC]\d/i.test(cleanPropId)) return "Vanzare";
  if (/^R[PLC]\d/i.test(cleanPropId)) return "Inchiriere";
  return "Inchiriere";
}

export type EffectiveContactType = "Landlord" | "Seller" | "Renter" | "Buyer" | "Agent";

const INACTIVE_LEAD_STATUSES = new Set([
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

const ACTIVE_CONTACT_TYPES_BY_LOOKUP = new WeakMap<
  Map<string, TransactionSection>,
  Map<string, EffectiveContactType>
>();

function normalizePhoneLookupKey(phone?: string | null): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 9) return "";
  if (digits.startsWith("40") && digits.length === 11) return `0${digits.slice(2)}`;
  if (digits.length === 9 && digits.startsWith("7")) return `0${digits}`;
  return digits;
}

export function isLeadRecordActive(lead: Lead): boolean {
  if (!lead || lead.isSharedLead) return false;
  const normalizedStatus = normalizeLookup(lead.status);
  if (normalizedStatus && INACTIVE_LEAD_STATUSES.has(normalizedStatus)) return false;
  return true;
}

export function deriveContactTypeFromLead(lead: Lead): EffectiveContactType {
  const role = getLeadRole(lead);
  const section = getRecordTransactionSection(lead);
  if (role === "Chirias") return "Renter";
  if (role === "Cumparator") return "Buyer";
  return section === "Vanzare" ? "Seller" : "Landlord";
}

function getLeadActivePriority(lead: Lead): number {
  if (lead.entityKind === "property") return 3;
  if (lead.entityKind === "cerere") return 2;
  if (lead.entityKind === "lead") return 1;
  const code = String(lead.propertyId || "").trim().replace(/^#/, "").toUpperCase();
  if (/^(RP|SP|P)\d/.test(code)) return 3;
  if (/^(RC|SC)\d/.test(code)) return 2;
  return 1;
}

export function resolveEffectiveContactType(
  contact: Pick<Contact, "id" | "type" | "propertyId"> & {
    contactId?: string;
    phone?: string;
  },
  leadTransactionByKey?: Map<string, TransactionSection>
): EffectiveContactType {
  if (contact.type === "Agent") return "Agent";

  const activeTypes = leadTransactionByKey
    ? ACTIVE_CONTACT_TYPES_BY_LOOKUP.get(leadTransactionByKey)
    : undefined;
  if (activeTypes) {
    if (contact.id) {
      const byContactId = activeTypes.get(`contact:${contact.id}`);
      if (byContactId) return byContactId;
    }
    const cleanCode = String(contact.contactId || "")
      .trim()
      .replace(/^#/, "")
      .toUpperCase();
    if (cleanCode) {
      const byCode = activeTypes.get(`code:${cleanCode}`);
      if (byCode) return byCode;
    }
    const cleanPropId = String(contact.propertyId || "").trim().replace(/^#/, "");
    if (cleanPropId) {
      const byProp =
        activeTypes.get(`prop:${cleanPropId}`) ||
        activeTypes.get(`prop:${cleanPropId.toUpperCase()}`);
      if (byProp) return byProp;
    }
    const phoneKey = normalizePhoneLookupKey(contact.phone);
    if (phoneKey) {
      const byPhone = activeTypes.get(`phone:${phoneKey}`);
      if (byPhone) return byPhone;
    }
  }

  if (contact.type === "Landlord") return "Landlord";
  if (contact.type === "Seller") return "Seller";
  if (contact.type === "Buyer") return "Buyer";
  if (contact.type === "Renter") return "Renter";
  const tx = resolveContactTransactionSection(contact, leadTransactionByKey);
  return tx === "Vanzare" ? "Seller" : "Landlord";
}

export function getContactTypeDisplayLabel(
  contact: Pick<Contact, "id" | "type" | "propertyId"> & {
    contactId?: string;
    phone?: string;
  },
  leadTransactionByKey?: Map<string, TransactionSection>
): string {
  const effective = resolveEffectiveContactType(contact, leadTransactionByKey);
  switch (effective) {
    case "Landlord":
      return "Locator";
    case "Seller":
      return "Vânzător";
    case "Buyer":
      return "Cumpărător";
    case "Renter":
      return "Chiriaș";
    case "Agent":
      return "Agent";
    default:
      return String(contact.type || "");
  }
}

export function buildLeadTransactionLookup(leads: Lead[] = []): Map<string, TransactionSection> {
  const map = new Map<string, TransactionSection>();
  const activeTypes = new Map<string, EffectiveContactType>();
  const activePriority = new Map<string, number>();

  const setActiveType = (key: string, nextType: EffectiveContactType, priority: number) => {
    const prevPriority = activePriority.get(key) ?? -1;
    if (priority >= prevPriority) {
      activeTypes.set(key, nextType);
      activePriority.set(key, priority);
    }
  };

  for (const lead of leads) {
    const section = getRecordTransactionSection(lead);
    const active = isLeadRecordActive(lead);
    const derivedType = active ? deriveContactTypeFromLead(lead) : null;
    const priority = active ? getLeadActivePriority(lead) : -1;

    if (lead.id) {
      map.set(lead.id, section);
      if (derivedType) setActiveType(`prop:${lead.id}`, derivedType, priority);
    }
    if (lead.propertyId) {
      const clean = lead.propertyId.trim().replace(/^#/, "");
      if (clean) {
        map.set(clean, section);
        map.set(clean.toUpperCase(), section);
        if (derivedType) {
          setActiveType(`prop:${clean}`, derivedType, priority);
          setActiveType(`prop:${clean.toUpperCase()}`, derivedType, priority);
        }
      }
    }
    const selectedContacts = lead.criteriiFormular?.selectedContacts;
    if (Array.isArray(selectedContacts)) {
      for (const sc of selectedContacts) {
        if (sc?.id && !map.has(`contact:${sc.id}`)) {
          map.set(`contact:${sc.id}`, section);
        }
        if (derivedType) {
          if (sc?.id) setActiveType(`contact:${sc.id}`, derivedType, priority);
          const cleanCode = String(sc?.code || "")
            .trim()
            .replace(/^#/, "")
            .toUpperCase();
          if (cleanCode) setActiveType(`code:${cleanCode}`, derivedType, priority);
          const scPhone = normalizePhoneLookupKey(sc?.phone);
          if (scPhone && !PLACEHOLDER_CARD_PHONES.has(scPhone)) {
            setActiveType(`phone:${scPhone}`, derivedType, priority);
          }
        }
      }
    }
    if (derivedType) {
      const ownerPhoneKey = normalizePhoneLookupKey(lead.ownerPhone);
      if (ownerPhoneKey && !PLACEHOLDER_CARD_PHONES.has(ownerPhoneKey)) {
        setActiveType(`phone:${ownerPhoneKey}`, derivedType, priority);
      }
    }
  }

  ACTIVE_CONTACT_TYPES_BY_LOOKUP.set(map, activeTypes);
  return map;
}

const PLACEHOLDER_CARD_PHONES = new Set([
  "0722123456",
  "0712345678",
  "0700000000",
  "0722000000",
  "0700123456",
  "0722111222",
  "0733444555",
  "0700000001",
]);

const RO_MOBILE_PHONE_REGEX =
  /(?<![0-9A-Za-z])(?:\+?40|0)[\s.-]*7\d{2}[\s.-]?\d{3}[\s.-]?\d{3}(?![0-9A-Za-z])/;

const COMMERCIAL_CATEGORY_KEYWORDS = [
  "comercial",
  "spatiu",
  "depozit",
  "hala",
  "industrial",
  "birou",
] as const;

export const EMPTY_CONTACTS: Contact[] = [];
export const EMPTY_STAFF: StaffMember[] = [];

function normalizeLookup(val?: string | null): string {
  return String(val || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function isMeaningfulLabel(val?: string | null): boolean {
  const norm = normalizeLookup(val);
  return Boolean(
    norm &&
      norm !== "-" &&
      norm !== "nespecificat" &&
      norm !== "nespecificata" &&
      norm !== "zona nespecificata" &&
      norm !== "n/a" &&
      norm !== "none"
  );
}

function formatBudgetAmount(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const hasEuro = /€|eur/i.test(trimmed);
  const cleanNumStr = trimmed.replace(/[€\s]/g, "").replace(/eur/gi, "").replace(/,/g, ".");
  const parsed = Number(cleanNumStr.replace(/\.(?=\d{3}(?:\D|$))/g, ""));
  if (Number.isFinite(parsed) && parsed > 0 && /^[\d.,\s€eur]+$/i.test(trimmed)) {
    const formatted =
      parsed >= 10000
        ? Math.round(parsed).toLocaleString("ro-RO")
        : String(Math.round(parsed));
    return hasEuro ? `${formatted} €` : formatted;
  }
  return trimmed;
}

export function formatCardPriceWithEuro(
  rawPrice?: string | null,
  fallback = "Preț la cerere"
): string {
  const trimmed = String(rawPrice || "").trim();
  if (!trimmed) return fallback;
  if (!/\d/.test(trimmed)) return trimmed;
  if (trimmed.includes("€")) return trimmed;
  if (/\b(?:eur|euro)\b/i.test(trimmed)) {
    return trimmed
      .replace(/\s*\b(?:eur|euro)\b/gi, " €")
      .replace(/\s{2,}/g, " ")
      .trim();
  }
  if (/\b(?:ron|lei|usd|gbp|chf)\b|\$|£/i.test(trimmed)) {
    return trimmed;
  }
  if (/\s*\/\s*/.test(trimmed)) {
    return trimmed.replace(/\s*(\/\s*)/, " € $1").replace(/\s{2,}/g, " ").trim();
  }
  if (/\s*\+\s*tva\b/i.test(trimmed)) {
    return trimmed.replace(/\s*(\+\s*tva\b)/i, " € $1").replace(/\s{2,}/g, " ").trim();
  }
  return `${trimmed} €`;
}

function formatLeadBudgetRange(lead: Lead, role: LeadRole): string {
  const cf = lead.criteriiFormular;
  const rawLead = lead as unknown as Record<string, unknown>;
  const rawMin = String(cf?.minBudget || rawLead.minBudget || "").trim();
  const rawMax = String(cf?.maxBudget || rawLead.maxBudget || "").trim();

  if (role === "Chirias" || role === "Cumparator") {
    if (rawMin && rawMax) {
      const fMin = formatBudgetAmount(rawMin).replace(/\s*€\s*$/, "");
      const fMax = formatBudgetAmount(rawMax).replace(/\s*€\s*$/, "");
      return `${fMin} - ${fMax} €`;
    }
    if (rawMin && !rawMax) {
      const fMin = formatBudgetAmount(rawMin).replace(/\s*€\s*$/, "");
      return `de la ${fMin} €`;
    }
    if (!rawMin && rawMax) {
      const fMax = formatBudgetAmount(rawMax).replace(/\s*€\s*$/, "");
      return `până la ${fMax} €`;
    }
  }

  const directPrice = String(lead.price || cf?.pret || "").trim();
  return formatCardPriceWithEuro(directPrice, "Preț la cerere");
}

function normalizePropertyTypeDisplay(rawType: string, comercialSub?: string): string {
  const trimmed = rawType.trim();
  if (!trimmed) return "";
  const norm = normalizeLookup(trimmed);
  if (norm === "apartamente" || norm === "apartament") return "Apartament";
  if (norm === "garsoniere" || norm === "garsoniera") return "Garsonieră";
  if (norm === "case / vile" || norm === "casa/vila" || norm === "case/vile" || norm === "casa / vila") {
    return "Casă / Vilă";
  }
  if (norm === "spatiu comercial" || norm === "spatii comerciale") {
    return comercialSub?.trim() || "Spațiu Comercial";
  }
  if (norm === "spatiu birou" || norm === "birouri") return "Birouri";
  if (norm === "spatiu industrial" || norm === "spatii industriale") return "Spațiu Industrial";
  if (norm === "terenuri" || norm === "teren") return "Teren";
  return trimmed;
}

function formatCompactRoomsLabel(lead: Lead): string {
  const cf = lead.criteriiFormular;
  const rawLead = lead as unknown as Record<string, unknown>;
  const selectedRooms = Array.isArray(cf?.selectedRooms)
    ? cf.selectedRooms.map((r) => String(r).trim()).filter(Boolean)
    : Array.isArray(rawLead.selectedRooms)
      ? (rawLead.selectedRooms as unknown[]).map((r) => String(r).trim()).filter(Boolean)
      : [];

  if (selectedRooms.length > 0) {
    const parsedNums: number[] = [];
    let allSimpleRooms = true;
    for (const r of selectedRooms) {
      const match = r.match(/^(\d+)(?:\s*camer[ăae])?$/i);
      if (match) {
        parsedNums.push(Number(match[1]));
      } else {
        allSimpleRooms = false;
        break;
      }
    }
    if (allSimpleRooms && parsedNums.length > 0) {
      const uniqueNums = Array.from(new Set(parsedNums)).sort((a, b) => a - b);
      if (uniqueNums.length === 1) {
        return `${uniqueNums[0]} ${uniqueNums[0] === 1 ? "cameră" : "camere"}`;
      }
      return `${uniqueNums.join("-")} camere`;
    }
    return selectedRooms.join(", ");
  }

  const rooms =
    lead.extractedData?.crmData?.caracteristici?.detalii?.camere ||
    rawLead.rooms ||
    rawLead.camere;
  const roomsStr = rooms !== undefined && rooms !== null ? String(rooms).trim() : "";
  if (!roomsStr || roomsStr === "-") return "";
  if (roomsStr.toLowerCase().includes("camer") || roomsStr.toLowerCase().includes("garsonier")) {
    return roomsStr;
  }
  return `${roomsStr} ${Number(roomsStr) === 1 ? "cameră" : "camere"}`;
}

function collectCleanZones(lead: Lead, displayZone: string): string[] {
  const cf = lead.criteriiFormular;
  const rawLead = lead as unknown as Record<string, unknown>;
  const crmZona = lead.extractedData?.crmData?.detaliiGenerale?.localizare?.zona;

  const rawItems: string[] = [];
  const pushList = (val: unknown) => {
    if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === "string") {
          item.split(",").forEach((part) => rawItems.push(part.trim()));
        }
      }
    } else if (typeof val === "string") {
      val.split(",").forEach((part) => rawItems.push(part.trim()));
    }
  };

  pushList(cf?.zoneList);
  pushList(rawLead.zoneList);
  pushList(crmZona);
  pushList(cf?.zona);
  pushList(rawLead.zona);
  if (rawItems.length === 0) {
    pushList(displayZone);
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of rawItems) {
    if (!isMeaningfulLabel(item)) continue;
    const key = normalizeLookup(item);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

function buildClientCategoryLine(lead: Lead, role: LeadRole): string {
  const cf = lead.criteriiFormular;
  const rawLead = lead as unknown as Record<string, unknown>;
  const summaryProfile =
    typeof rawLead.clientProfile === "string" ? rawLead.clientProfile.trim() : "";
  if (!cf) {
    return role === "Chirias" || role === "Cumparator" ? summaryProfile : "";
  }

  const rawItems: string[] = [];
  const pushItem = (val?: string | string[] | null) => {
    if (!val) return;
    if (Array.isArray(val)) {
      val.forEach((v) => pushItem(v));
      return;
    }
    String(val)
      .split(",")
      .map((s) => s.trim())
      .filter((s) => isMeaningfulLabel(s))
      .forEach((s) => rawItems.push(s));
  };

  if (role === "Chirias") {
    if (Array.isArray(cf.chiriasDoritProfil)) {
      pushItem(cf.chiriasDoritProfil);
    } else {
      pushItem(cf.profil);
      pushItem(cf.cetatenieList);
      pushItem(cf.cetatenie);
    }

    const animaleRaw = String(cf.chiriasDoritAnimale || cf.animal || "").trim();
    const animaleNorm = normalizeLookup(animaleRaw);
    if (
      animaleRaw &&
      isMeaningfulLabel(animaleRaw) &&
      animaleNorm !== "fara" &&
      animaleNorm !== "nu" &&
      animaleNorm !== "nu accept" &&
      animaleNorm !== "neacceptate"
    ) {
      rawItems.push(`Animale: ${animaleRaw}`);
    }

    const fumatoriRaw = String(cf.chiriasDoritFumatori || "").trim();
    const fumatoriNorm = normalizeLookup(fumatoriRaw);
    if (fumatoriNorm === "da" || fumatoriNorm === "acceptati") {
      rawItems.push("Fumător");
    } else if (fumatoriNorm === "doar pe balcon") {
      rawItems.push("Fumător (balcon)");
    }
  } else if (role === "Cumparator") {
    pushItem(cf.cumparatorDoritTipFinantare);
    pushItem(cf.cumparatorDoritStadiuFinantare);
    pushItem(cf.cumparatorDoritTip);
    pushItem(cf.cumparatorDoritPlata);
    pushItem(cf.modalitateAchizitie);
    pushItem(cf.tipAchizitieAcceptat);
    pushItem(cf.profil);
  } else {
    return "";
  }

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const item of rawItems) {
    const key = normalizeLookup(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique.join(", ") || summaryProfile;
}

function resolveLeadAgentInfo(
  lead: Lead,
  staffMembers: StaffMember[]
): { agentDisplayName: string; agentDisplayCode: string; agentMember?: StaffMember } {
  const cf = lead.criteriiFormular;
  const rawLead = lead as unknown as Record<string, unknown>;

  const candidateId = String(cf?.agentId || rawLead.agentId || lead.agentUid || "").trim();
  const candidateCode = String(cf?.agentCode || rawLead.agentCode || "").trim().replace(/^#/, "");
  const candidateEmail = normalizeLookup(String(cf?.agentEmail || rawLead.agentEmail || ""));
  const candidateName = String(
    cf?.agentName || rawLead.agentName || lead.agent || rawLead.assignedAgent || ""
  ).trim();
  const candidateNameClean = candidateName
    .replace(/\s*\(\s*#?st\d+\s*\)\s*$/i, "")
    .trim();
  const candidateNameNorm = normalizeLookup(candidateNameClean);

  if (staffMembers.length > 0 && (candidateId || candidateCode || candidateEmail || candidateNameNorm)) {
    const matchedIdx = staffMembers.findIndex((member, idx) => {
      const firstLast = normalizeLookup(`${member.firstName || ""} ${member.lastName || ""}`.trim());
      const lastFirst = normalizeLookup(`${member.lastName || ""} ${member.firstName || ""}`.trim());
      const memberName = normalizeLookup(member.name || "");
      const memberCode = resolveStaffDisplayCode(member.staffId, member.personalId, idx);
      if (candidateId && (member.id === candidateId || member.userId === candidateId)) return true;
      if (candidateCode && normalizeLookup(memberCode) === normalizeLookup(candidateCode)) return true;
      if (candidateEmail && member.email && normalizeLookup(member.email) === candidateEmail) return true;
      if (candidateNameNorm) {
        if (firstLast && (firstLast === candidateNameNorm || candidateNameNorm.includes(firstLast))) return true;
        if (lastFirst && lastFirst === candidateNameNorm) return true;
        if (memberName && (memberName === candidateNameNorm || candidateNameNorm.includes(memberName))) return true;
      }
      return false;
    });

    if (matchedIdx >= 0) {
      const matched = staffMembers[matchedIdx];
      const resolvedName =
        `${matched.firstName || ""} ${matched.lastName || ""}`.trim() ||
        matched.name ||
        candidateNameClean;
      const resolvedCode = resolveStaffDisplayCode(matched.staffId, matched.personalId, matchedIdx);
      return {
        agentDisplayName: resolvedName,
        agentDisplayCode: resolvedCode,
        agentMember: matched,
      };
    }
  }

  return {
    agentDisplayName: isMeaningfulLabel(candidateNameClean) ? candidateNameClean : "",
    agentDisplayCode: candidateCode,
    agentMember: undefined,
  };
}

/**
 * Validates and cleans a candidate phone string, rejecting known placeholders
 * and strings with fewer than 9 digits.
 */
function extractCleanPhoneCandidate(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const lower = trimmed.toLowerCase();
  if (lower === "nespecificat" || lower === "n/a" || lower === "-") return "";
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 9) return "";
  const normalizedRo =
    digits.startsWith("40") && digits.length === 11 ? `0${digits.slice(2)}` : digits;
  if (PLACEHOLDER_CARD_PHONES.has(normalizedRo) || /^070{8}$/.test(normalizedRo)) return "";
  return trimmed;
}

/**
 * Resolves the best callable phone number for a lead/property using a 3-tier fallback:
 * 1. Direct extracted fields (`ownerPhone`, CRM `contacteAditionale`, `criteriiFormular.selectedContacts`)
 * 2. Strict-boundary Romanian mobile extraction from original ad text / notes
 * 3. First valid phone number from linked contacts
 */
export function resolveCardPhone(lead: Lead, contacts: Contact[]): string {
  const selectedContactPhones = Array.isArray(lead.criteriiFormular?.selectedContacts)
    ? lead.criteriiFormular!.selectedContacts.map((c) => c?.phone)
    : [];

  const directCandidates: unknown[] = [
    lead.ownerPhone,
    ...selectedContactPhones,
    lead.extractedData?.crmData?.detaliiGenerale?.contacteAditionale,
    (lead.extractedData as { ownerPhone?: unknown } | undefined)?.ownerPhone,
  ];
  for (const cand of directCandidates) {
    const valid = extractCleanPhoneCandidate(cand);
    if (valid) return valid;
  }

  const textPool = [
    lead.extractedData?.originalDescription,
    lead.extractedData?.crmData?.descriere?.continut,
    lead.notes,
  ]
    .filter((v): v is string => typeof v === "string" && v.length > 0)
    .join("\n");

  if (textPool) {
    const phoneMatch = textPool.match(RO_MOBILE_PHONE_REGEX);
    if (phoneMatch) {
      const valid = extractCleanPhoneCandidate(phoneMatch[0]);
      if (valid) return valid;
    }
  }

  for (const contact of contacts) {
    const valid = extractCleanPhoneCandidate(contact.phone);
    if (valid) return valid;
  }

  return "";
}

/**
 * Builds a sanitized `tel:` link from a phone number string.
 */
export function buildTelHref(phone: string): string {
  return buildSafeTelHref(phone);
}

/**
 * Builds a `https://wa.me/<digits>` link normalizing Romanian local numbers (`07xx...`)
 * into international E.164 digit format (`407xx...`).
 */
export function buildWhatsAppBusinessHref(phone: string): string {
  let digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0") && digits.length === 10) {
    digits = `40${digits.slice(1)}`;
  } else if (digits.length === 9 && digits.startsWith("7")) {
    digits = `40${digits}`;
  }
  return `https://wa.me/${digits}`;
}

/**
 * Extracts a numeric price value for sorting from formatted price strings (e.g. `"125.000 €"` -> `125000`).
 */
export function parseNumericPrice(priceStr?: string): number {
  if (!priceStr) return 0;
  const cleaned = String(priceStr).replace(/[^0-9]/g, "");
  return parseInt(cleaned, 10) || 0;
}

export interface InterestedPropertySummary {
  id: string;
  code: string;
  title: string;
}

export interface LeadPresentationData {
  role: LeadRole;
  roleLabel: string;
  internalId: string;
  firstImage: string | null;
  specsLine: string;
  displayZone: string;
  zones: string[];
  zonesLine: string;
  typeAndRoomsTitle: string;
  compactTypeRoomsZoneLine: string;
  clientCategoryLine: string;
  budgetPriceDisplay: string;
  primaryOwnerContact?: Contact;
  ownerDisplayName: string;
  primaryContact?: Contact;
  primaryContactDisplayName: string;
  primaryContactCode: string;
  agentDisplayName: string;
  agentDisplayCode: string;
  agentMember?: StaffMember;
  interestedContacts: Contact[];
  interestedProperties: InterestedPropertySummary[];
  associatedProperties: InterestedPropertySummary[];
  contactSortLabel: string;
  extractedPhone: string;
  telHref: string;
  whatsappBusinessHref: string;
  externalAdUrl: string;
}

/**
 * Computes all derived display metadata for a Lead/Property card or table row.
 * Designed to be memoized inside cards and computed lazily for table view only.
 */
export function extractLeadPresentation(
  lead: Lead,
  matchedContacts: Contact[],
  staffMembers: StaffMember[] = EMPTY_STAFF
): LeadPresentationData {
  const role = getLeadRole(lead);
  const roleLabel = getLeadRoleDisplayLabel(role, getRecordTransactionSection(lead));
  const internalId = lead.propertyId || (lead.id ? lead.id.slice(0, 5) : "");

  const images = lead.extractedData?.crmData?.imagini;
  const categoria = String(
    lead.extractedData?.crmData?.detaliiGenerale?.categoria || ""
  ).toLowerCase();
  const isResidential = !COMMERCIAL_CATEGORY_KEYWORDS.some((kw) => categoria.includes(kw));

  const rawFirstImage =
    images && typeof images === "object"
      ? isResidential
        ? images?.living?.[0] ||
          images?.camera?.[0] ||
          images?.bucatarie?.[0] ||
          images?.baie?.[0] ||
          images?.alteSpatii?.[0]
        : images?.alteSpatii?.[0] ||
          images?.living?.[0] ||
          images?.camera?.[0] ||
          images?.bucatarie?.[0] ||
          images?.baie?.[0]
      : null;

  const firstImage =
    typeof rawFirstImage === "object" && rawFirstImage !== null
      ? rawFirstImage.original
      : typeof rawFirstImage === "string"
        ? rawFirstImage
        : lead.coverImage || null;

  const cf = lead.criteriiFormular;
  const rawLead = lead as unknown as Record<string, unknown>;
  const propertyType =
    lead.extractedData?.crmData?.detaliiGenerale?.categoria ||
    lead.categoria ||
    String(cf?.buildingType || rawLead.buildingType || "");
  const rooms =
    lead.extractedData?.crmData?.caracteristici?.detalii?.camere ||
    rawLead.rooms ||
    rawLead.camere;
  const surfaceRaw =
    lead.extractedData?.crmData?.caracteristici?.suprafete?.utila ||
    rawLead.suprafataUtila ||
    rawLead.surface ||
    rawLead.suprafata ||
    rawLead.area;

  const roomsStr = rooms !== undefined && rooms !== null ? String(rooms).trim() : "";
  const roomsLabel =
    roomsStr !== "" && roomsStr !== "-"
      ? roomsStr.toLowerCase().includes("camer")
        ? roomsStr
        : `${roomsStr} ${Number(roomsStr) === 1 ? "cameră" : "camere"}`
      : "";

  const surfaceStr =
    surfaceRaw !== undefined && surfaceRaw !== null ? String(surfaceRaw).trim() : "";
  const surfaceLower = surfaceStr.toLowerCase();
  const surfaceLabel =
    surfaceStr !== "" && surfaceStr !== "-"
      ? surfaceLower.includes("mp") || surfaceLower.includes("m2")
        ? surfaceStr
        : `${surfaceStr} mp`
      : "";

  const specsLine = [propertyType, roomsLabel, surfaceLabel].filter(Boolean).join(", ");
  const displayZone = resolveLeadDisplayArea(lead);

  // Compact single-row summary: e.g. "Apartament 3 camere" (without areas)
  const comercialSub = String(cf?.comercialCategorie || rawLead.comercialCategorie || "").trim();
  const cleanType = normalizePropertyTypeDisplay(propertyType, comercialSub);
  const compactRooms = formatCompactRoomsLabel(lead);
  const skipDuplicateRooms =
    normalizeLookup(cleanType) === "garsoniera" &&
    (normalizeLookup(compactRooms) === "1 camera" || normalizeLookup(compactRooms) === "garsoniera");
  const typeAndRoomsTitle = [cleanType, skipDuplicateRooms ? "" : compactRooms]
    .filter(Boolean)
    .join(" ");
  const cleanZones = collectCleanZones(lead, displayZone);
  const zonesLine = cleanZones.join(", ");
  const compactTypeRoomsZoneLine = [typeAndRoomsTitle, ...cleanZones].filter(Boolean).join(", ");

  const clientCategoryLine = buildClientCategoryLine(lead, role);
  const budgetPriceDisplay = formatLeadBudgetRange(lead, role);

  let primaryOwnerContact: Contact | undefined;
  const interestedContacts: Contact[] = [];
  for (const contact of matchedContacts) {
    if (isOwnerContactType(contact.type)) {
      if (!primaryOwnerContact) primaryOwnerContact = contact;
    } else if (contact.type === "Renter" || contact.type === "Buyer") {
      interestedContacts.push(contact);
    }
  }

  const fallbackOwnerName =
    lead.ownerName && lead.ownerName !== "Nespecificat" ? lead.ownerName : "";
  const ownerDisplayName = primaryOwnerContact
    ? `${primaryOwnerContact.firstName || ""} ${primaryOwnerContact.lastName || ""}`.trim() ||
      fallbackOwnerName
    : fallbackOwnerName;

  // Role-aware primary contact (Owner/Landlord/Seller for Proprietar, Renter for Chirias, Buyer for Cumparator)
  const primaryContact =
    (role === "Chirias"
      ? matchedContacts.find((c) => c.type === "Renter")
      : role === "Cumparator"
        ? matchedContacts.find((c) => c.type === "Buyer")
        : matchedContacts.find((c) => isOwnerContactType(c.type))) ||
    primaryOwnerContact ||
    interestedContacts[0] ||
    matchedContacts[0];
  const firstFormContact = Array.isArray(cf?.selectedContacts) ? cf.selectedContacts[0] : undefined;
  const primaryContactDisplayName =
    (primaryContact
      ? `${primaryContact.firstName || ""} ${primaryContact.lastName || ""}`.trim() ||
        primaryContact.companyDetails?.denumireSocietate?.trim() ||
        primaryContact.phone ||
        ""
      : "") ||
    firstFormContact?.name?.trim() ||
    fallbackOwnerName;
  const primaryContactCode = primaryContact?.contactId
    ? resolveContactDisplayCode(primaryContact.contactId)
    : firstFormContact?.code?.trim().replace(/^#/, "") ||
      String(rawLead.contactCode || "").trim().replace(/^#/, "");

  const { agentDisplayName, agentDisplayCode, agentMember } = resolveLeadAgentInfo(
    lead,
    staffMembers
  );

  const contactSortLabel = [
    ownerDisplayName || primaryContactDisplayName,
    ...interestedContacts.map(
      (c) => `${c.firstName || ""} ${c.lastName || ""}`.trim() || c.phone || ""
    ),
  ]
    .filter(Boolean)
    .join(", ");

  const collectPropertySummaries = (
    sources: Array<{
      objects?: Array<{ id?: string; code?: string; title?: string }>;
      ids?: string[];
    }>
  ): InterestedPropertySummary[] => {
    const seen = new Set<string>();
    const out: InterestedPropertySummary[] = [];

    for (const source of sources) {
      const rawObjects = Array.isArray(source.objects) ? source.objects : [];
      for (const raw of rawObjects) {
        if (!raw || typeof raw !== "object") continue;
        const id = String(raw.id || "").trim();
        const rawCode = String(raw.code || "").trim().replace(/^#/, "");
        const code = rawCode ? normalizeSequentialEntityCode(rawCode) || rawCode : "";
        const title = String(raw.title || "").trim() || (code ? `Proprietate #${code}` : "");
        if (!id && !code && !title) continue;
        const idKey = id ? `id:${id.toLowerCase()}` : "";
        const codeKey = code ? `code:${code.toLowerCase()}` : "";
        const fallbackKey = !idKey && !codeKey ? `title:${title.toLowerCase()}` : "";
        if (
          (idKey && seen.has(idKey)) ||
          (codeKey && seen.has(codeKey)) ||
          (fallbackKey && seen.has(fallbackKey))
        ) {
          continue;
        }
        if (idKey) seen.add(idKey);
        if (codeKey) seen.add(codeKey);
        if (fallbackKey) seen.add(fallbackKey);
        out.push({ id, code, title });
      }

      if (rawObjects.length === 0 && Array.isArray(source.ids)) {
        for (const rawId of source.ids) {
          const clean = String(rawId || "").trim();
          if (!clean) continue;
          const cleanNoHash = clean.replace(/^#/, "");
          const normalizedCode = normalizeSequentialEntityCode(cleanNoHash);
          const looksLikeCode = /^(RP|SP|P)\d+$/i.test(normalizedCode);
          const id = looksLikeCode ? "" : clean;
          const code = looksLikeCode ? normalizedCode : "";
          const idKey = id ? `id:${id.toLowerCase()}` : "";
          const codeKey = code ? `code:${code.toLowerCase()}` : "";
          const rawKey = `raw:${cleanNoHash.toLowerCase()}`;
          if (
            (idKey && seen.has(idKey)) ||
            (codeKey && seen.has(codeKey)) ||
            seen.has(rawKey)
          ) {
            continue;
          }
          if (idKey) seen.add(idKey);
          if (codeKey) seen.add(codeKey);
          seen.add(rawKey);
          out.push({
            id,
            code,
            title: looksLikeCode ? `Proprietate #${normalizedCode}` : clean,
          });
        }
      }
    }

    return out;
  };

  const interestedPropertySource = {
    objects:
      Array.isArray(cf?.interesatDeProperties) && cf.interesatDeProperties.length > 0
        ? cf.interesatDeProperties
        : Array.isArray(rawLead.interesatDeProperties) &&
            (rawLead.interesatDeProperties as unknown[]).length > 0
          ? (rawLead.interesatDeProperties as Array<{ id?: string; code?: string; title?: string }>)
          : [],
    ids: lead.interesatDePropertyIds,
  };

  const proposedPropertySource = {
    objects:
      Array.isArray(cf?.propuseProperties) && cf.propuseProperties.length > 0
        ? cf.propuseProperties
        : Array.isArray(rawLead.propuseProperties) &&
            (rawLead.propuseProperties as unknown[]).length > 0
          ? (rawLead.propuseProperties as Array<{ id?: string; code?: string; title?: string }>)
          : [],
    ids: lead.propusePropertyIds,
  };

  const interestedProperties = collectPropertySummaries([interestedPropertySource]);
  const associatedProperties = collectPropertySummaries([
    interestedPropertySource,
    proposedPropertySource,
  ]);

  const extractedPhone = resolveCardPhone(lead, matchedContacts);
  const telHref = extractedPhone ? buildTelHref(extractedPhone) : "";
  const whatsappBusinessHref = extractedPhone ? buildWhatsAppBusinessHref(extractedPhone) : "";
  const externalAdUrl = sanitizeExternalHttpUrl(lead.url) || "";

  return {
    role,
    roleLabel,
    internalId,
    firstImage,
    specsLine,
    displayZone,
    zones: cleanZones,
    zonesLine,
    typeAndRoomsTitle,
    compactTypeRoomsZoneLine,
    clientCategoryLine,
    budgetPriceDisplay,
    primaryOwnerContact,
    ownerDisplayName,
    primaryContact,
    primaryContactDisplayName,
    primaryContactCode,
    agentDisplayName,
    agentDisplayCode,
    agentMember,
    interestedContacts,
    interestedProperties,
    associatedProperties,
    contactSortLabel,
    extractedPhone,
    telHref,
    whatsappBusinessHref,
    externalAdUrl,
  };
}

