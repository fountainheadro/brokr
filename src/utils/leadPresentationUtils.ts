/**
 * Shared presentation and formatting helpers for Lead and Property summary views.
 *
 * Consolidates cover image selection, specification formatting, contact resolution,
 * phone extraction, and safe link building into a single module reused by both
 * `LeadCard` and `LeadList` (cards & table modes).
 */

import { Lead, getLeadRole, type LeadRole } from "../services/leadsService";
import { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import { resolveLeadDisplayArea } from "./zoneResolutionUtils";
import { buildSafeTelHref, sanitizeExternalHttpUrl } from "./urlUtils";
import { resolveContactDisplayCode, resolveStaffDisplayCode } from "./entityIdFormat";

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
  return directPrice || "Preț la cerere";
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
  if (norm === "spatiu birou" || norm === "birouri") return "Spațiu Birou";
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
): { agentDisplayName: string; agentDisplayCode: string } {
  const cf = lead.criteriiFormular;
  const rawLead = lead as unknown as Record<string, unknown>;

  const candidateId = String(cf?.agentId || rawLead.agentId || lead.agentUid || "").trim();
  const candidateCode = String(cf?.agentCode || rawLead.agentCode || "").trim().replace(/^#/, "");
  const candidateEmail = normalizeLookup(String(cf?.agentEmail || rawLead.agentEmail || ""));
  const candidateName = String(cf?.agentName || lead.agent || "").trim();
  const candidateNameNorm = normalizeLookup(candidateName);

  if (staffMembers.length > 0 && (candidateId || candidateCode || candidateEmail || candidateNameNorm)) {
    const matchedIdx = staffMembers.findIndex((member, idx) => {
      const fullName = normalizeLookup(
        `${member.firstName || ""} ${member.lastName || ""}`.trim() || member.name || ""
      );
      const memberCode = resolveStaffDisplayCode(member.staffId, member.personalId, idx);
      if (candidateId && (member.id === candidateId || member.userId === candidateId)) return true;
      if (candidateCode && normalizeLookup(memberCode) === normalizeLookup(candidateCode)) return true;
      if (candidateEmail && member.email && normalizeLookup(member.email) === candidateEmail) return true;
      if (candidateNameNorm && fullName && (fullName === candidateNameNorm || candidateNameNorm.includes(fullName))) {
        return true;
      }
      return false;
    });

    if (matchedIdx >= 0) {
      const matched = staffMembers[matchedIdx];
      const resolvedName =
        `${matched.firstName || ""} ${matched.lastName || ""}`.trim() ||
        matched.name ||
        candidateName;
      const resolvedCode = resolveStaffDisplayCode(matched.staffId, matched.personalId, matchedIdx);
      return {
        agentDisplayName: resolvedName,
        agentDisplayCode: resolvedCode,
      };
    }
  }

  return {
    agentDisplayName: isMeaningfulLabel(candidateName) ? candidateName : "",
    agentDisplayCode: candidateCode,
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

export interface LeadPresentationData {
  role: LeadRole;
  roleLabel: string;
  internalId: string;
  firstImage: string | null;
  specsLine: string;
  displayZone: string;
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
  interestedContacts: Contact[];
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
  const roleLabel =
    role === "Chirias" ? "Chiriaș" : role === "Cumparator" ? "Cumpărător" : "Proprietar";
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

  // Compact single-row summary: e.g. "Apartament 3 camere, Bucur Obor, Iancului, Ștefan cel Mare"
  const cleanType = normalizePropertyTypeDisplay(propertyType, cf?.comercialCategorie);
  const compactRooms = formatCompactRoomsLabel(lead);
  const skipDuplicateRooms =
    normalizeLookup(cleanType) === "garsoniera" &&
    (normalizeLookup(compactRooms) === "1 camera" || normalizeLookup(compactRooms) === "garsoniera");
  const typeAndRooms = [cleanType, skipDuplicateRooms ? "" : compactRooms]
    .filter(Boolean)
    .join(" ");
  const cleanZones = collectCleanZones(lead, displayZone);
  const compactTypeRoomsZoneLine = [typeAndRooms, ...cleanZones].filter(Boolean).join(", ");

  const clientCategoryLine = buildClientCategoryLine(lead, role);
  const budgetPriceDisplay = formatLeadBudgetRange(lead, role);

  let primaryOwnerContact: Contact | undefined;
  const interestedContacts: Contact[] = [];
  for (const contact of matchedContacts) {
    if (contact.type === "Owner") {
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

  // Role-aware primary contact (Owner for Proprietar, Renter for Chirias, Buyer for Cumparator)
  const expectedContactType =
    role === "Chirias" ? "Renter" : role === "Cumparator" ? "Buyer" : "Owner";
  const primaryContact =
    matchedContacts.find((c) => c.type === expectedContactType) ||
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

  const { agentDisplayName, agentDisplayCode } = resolveLeadAgentInfo(lead, staffMembers);

  const contactSortLabel = [
    ownerDisplayName,
    ...interestedContacts.map(
      (c) => `${c.firstName || ""} ${c.lastName || ""}`.trim() || c.phone || ""
    ),
  ]
    .filter(Boolean)
    .join(", ");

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
    interestedContacts,
    contactSortLabel,
    extractedPhone,
    telHref,
    whatsappBusinessHref,
    externalAdUrl,
  };
}

