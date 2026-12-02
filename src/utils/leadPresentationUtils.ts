/**
 * Shared presentation and formatting helpers for Lead and Property summary views.
 *
 * Consolidates cover image selection, specification formatting, contact resolution,
 * phone extraction, and safe link building into a single module reused by both
 * `LeadCard` and `LeadList` (cards & table modes).
 */

import { Lead, getLeadRole, type LeadRole } from "../services/leadsService";
import { Contact } from "../services/contactsService";
import { resolveLeadDisplayArea } from "./zoneResolutionUtils";
import { buildSafeTelHref, sanitizeExternalHttpUrl } from "./urlUtils";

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
 * 1. Direct extracted fields (`ownerPhone`, CRM `contacteAditionale`)
 * 2. Strict-boundary Romanian mobile extraction from original ad text / notes
 * 3. First valid phone number from linked contacts
 */
export function resolveCardPhone(lead: Lead, contacts: Contact[]): string {
  const directCandidates: unknown[] = [
    lead.ownerPhone,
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
  primaryOwnerContact?: Contact;
  ownerDisplayName: string;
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
  matchedContacts: Contact[]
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

  const propertyType =
    lead.extractedData?.crmData?.detaliiGenerale?.categoria || lead.categoria || "";
  const rawLead = lead as unknown as Record<string, unknown>;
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
    primaryOwnerContact,
    ownerDisplayName,
    interestedContacts,
    contactSortLabel,
    extractedPhone,
    telHref,
    whatsappBusinessHref,
    externalAdUrl,
  };
}
