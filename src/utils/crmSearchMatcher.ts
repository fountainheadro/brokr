import { matchesLeadSearchQuery } from "../core/crm/svc_lead-projection";
import { getContractSigningProgress } from "../types/contracts";
import { resolveContactDisplayCode, resolveStaffDisplayCode } from "./entityIdFormat";

/**
 * Normalizes Romanian diacritics and lowercases text for accent-insensitive search.
 */
export function normalizeSearchText(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/**
 * Extracts normalized search tokens from a raw user query, stripping leading `#`
 * from entity codes (e.g. `#DO12` -> `do12`, `#RP5` -> `rp5`).
 */
export function extractSearchQueryTokens(rawQuery: string): string[] {
  const norm = normalizeSearchText(rawQuery);
  if (!norm) return [];
  return norm
    .split(/\s+/)
    .map((tok) => tok.replace(/^#+/, ""))
    .filter(Boolean);
}

/**
 * Extracts phone digit variants (`07...` and `407...` plus raw digits) so searching
 * formatted or unformatted phone numbers always matches.
 */
export function collectPhoneDigitVariants(rawPhone: unknown): string[] {
  const raw = String(rawPhone ?? "").trim();
  if (!raw) return [];
  const digits = raw.replace(/\D+/g, "");
  if (digits.length < 3) return [];
  const out = new Set<string>([digits]);
  if (digits.startsWith("00") && digits.length > 4) {
    out.add(digits.slice(2));
  }
  if (digits.startsWith("40") && digits.length === 11) {
    out.add(`0${digits.slice(2)}`);
  } else if (digits.startsWith("0") && digits.length === 10) {
    out.add(`40${digits.slice(1)}`);
  }
  return Array.from(out);
}

function pushTextAndPhone(parts: string[], phoneDigits: string[], value: unknown, isPhone = false): void {
  if (value === null || value === undefined) return;
  const str = String(value).trim();
  if (!str) return;
  parts.push(str);
  if (isPhone) {
    for (const variant of collectPhoneDigitVariants(str)) {
      phoneDigits.push(variant);
    }
  }
}

function matchesTokensAgainstParts(
  parts: string[],
  phoneDigits: string[],
  rawQuery: string
): boolean {
  const tokens = extractSearchQueryTokens(rawQuery);
  if (tokens.length === 0) return true;

  const haystack = normalizeSearchText(parts.join(" "));
  const phoneHay = phoneDigits.join(" ");

  const allTokensMatch = tokens.every((tok) => {
    if (haystack.includes(tok)) return true;
    const tokDigits = tok.replace(/\D+/g, "");
    if (tokDigits.length >= 3 && phoneHay.includes(tokDigits)) {
      return true;
    }
    return false;
  });
  if (allTokensMatch) return true;

  // Full phone-number query fallback (e.g. "0722 123 456" split across spaces)
  const fullQueryDigits = String(rawQuery || "").replace(/\D+/g, "");
  if (fullQueryDigits.length >= 3 && phoneHay.includes(fullQueryDigits)) {
    return true;
  }
  if (fullQueryDigits.startsWith("40") && fullQueryDigits.length === 11) {
    if (phoneHay.includes(`0${fullQueryDigits.slice(2)}`)) return true;
  } else if (fullQueryDigits.startsWith("0") && fullQueryDigits.length === 10) {
    if (phoneHay.includes(`40${fullQueryDigits.slice(1)}`)) return true;
  }

  return false;
}

export function matchesContactSearch(
  contact: Record<string, any> | null | undefined,
  rawQuery: string,
  index?: number
): boolean {
  if (!contact) return false;
  const parts: string[] = [];
  const phoneDigits: string[] = [];

  const displayCode = resolveContactDisplayCode(contact.contactId, index);
  const fullName = `${contact.firstName || ""} ${contact.lastName || ""}`.trim();
  const reverseName = `${contact.lastName || ""} ${contact.firstName || ""}`.trim();

  pushTextAndPhone(parts, phoneDigits, contact.id);
  pushTextAndPhone(parts, phoneDigits, contact.contactId);
  pushTextAndPhone(parts, phoneDigits, displayCode);
  pushTextAndPhone(parts, phoneDigits, fullName);
  pushTextAndPhone(parts, phoneDigits, reverseName);
  pushTextAndPhone(parts, phoneDigits, contact.name);
  pushTextAndPhone(parts, phoneDigits, contact.phone, true);
  pushTextAndPhone(parts, phoneDigits, contact.email);
  pushTextAndPhone(parts, phoneDigits, contact.type);
  pushTextAndPhone(parts, phoneDigits, contact.personType);
  pushTextAndPhone(parts, phoneDigits, contact.company);
  pushTextAndPhone(parts, phoneDigits, contact.roleTitle);
  pushTextAndPhone(parts, phoneDigits, contact.source);
  pushTextAndPhone(parts, phoneDigits, contact.responsible);
  pushTextAndPhone(parts, phoneDigits, contact.status);
  pushTextAndPhone(parts, phoneDigits, contact.notes);
  pushTextAndPhone(parts, phoneDigits, contact.advancedNotes);
  pushTextAndPhone(parts, phoneDigits, contact.propertyId);
  pushTextAndPhone(parts, phoneDigits, contact.commissionValue);

  if (contact.advancedContact && typeof contact.advancedContact === "object") {
    pushTextAndPhone(parts, phoneDigits, contact.advancedContact.telefon, true);
    pushTextAndPhone(parts, phoneDigits, contact.advancedContact.email);
  }

  if (contact.identityCard && typeof contact.identityCard === "object") {
    const ci = contact.identityCard;
    pushTextAndPhone(parts, phoneDigits, ci.nume);
    pushTextAndPhone(parts, phoneDigits, ci.prenume);
    pushTextAndPhone(parts, phoneDigits, ci.cnp);
    pushTextAndPhone(parts, phoneDigits, ci.serieCi);
    pushTextAndPhone(parts, phoneDigits, ci.numarCi);
    pushTextAndPhone(parts, phoneDigits, ci.emitent);
    pushTextAndPhone(parts, phoneDigits, ci.cetatenie);
  }

  if (contact.passport && typeof contact.passport === "object") {
    const pp = contact.passport;
    pushTextAndPhone(parts, phoneDigits, pp.nume);
    pushTextAndPhone(parts, phoneDigits, pp.prenume);
    pushTextAndPhone(parts, phoneDigits, pp.numarPasaport);
    pushTextAndPhone(parts, phoneDigits, pp.cetatenie);
    pushTextAndPhone(parts, phoneDigits, pp.taraEmitenta);
  }

  if (contact.address && typeof contact.address === "object") {
    const addr = contact.address;
    pushTextAndPhone(parts, phoneDigits, addr.strada);
    pushTextAndPhone(parts, phoneDigits, addr.numar);
    pushTextAndPhone(parts, phoneDigits, addr.bloc);
    pushTextAndPhone(parts, phoneDigits, addr.localitate);
    pushTextAndPhone(parts, phoneDigits, addr.judetSector);
    pushTextAndPhone(parts, phoneDigits, addr.codPostal);
    pushTextAndPhone(parts, phoneDigits, addr.tara);
  }

  if (contact.companyDetails && typeof contact.companyDetails === "object") {
    const comp = contact.companyDetails;
    pushTextAndPhone(parts, phoneDigits, comp.denumireSocietate);
    pushTextAndPhone(parts, phoneDigits, comp.cuiCif);
    pushTextAndPhone(parts, phoneDigits, comp.nrRegCom);
    pushTextAndPhone(parts, phoneDigits, comp.euid);
    pushTextAndPhone(parts, phoneDigits, comp.telefonCompanie, true);
    pushTextAndPhone(parts, phoneDigits, comp.emailCompanie);
    pushTextAndPhone(parts, phoneDigits, comp.website);
  }

  const reps = [
    ...(contact.legalRepresentative ? [contact.legalRepresentative] : []),
    ...(Array.isArray(contact.legalRepresentatives) ? contact.legalRepresentatives : []),
  ];
  for (const rep of reps) {
    if (!rep || typeof rep !== "object") continue;
    pushTextAndPhone(parts, phoneDigits, rep.nume);
    pushTextAndPhone(parts, phoneDigits, rep.prenume);
    pushTextAndPhone(parts, phoneDigits, rep.functie);
    pushTextAndPhone(parts, phoneDigits, rep.cnp);
    pushTextAndPhone(parts, phoneDigits, rep.telefon, true);
    pushTextAndPhone(parts, phoneDigits, rep.email);
  }

  if (contact.fiscalBanking && typeof contact.fiscalBanking === "object") {
    pushTextAndPhone(parts, phoneDigits, contact.fiscalBanking.codTva);
    pushTextAndPhone(parts, phoneDigits, contact.fiscalBanking.banca);
    pushTextAndPhone(parts, phoneDigits, contact.fiscalBanking.iban);
  }

  return matchesTokensAgainstParts(parts, phoneDigits, rawQuery);
}

export function matchesStaffSearch(
  member: Record<string, any> | null | undefined,
  rawQuery: string,
  index?: number
): boolean {
  if (!member) return false;
  const parts: string[] = [];
  const phoneDigits: string[] = [];

  const displayCode = resolveStaffDisplayCode(member.staffId, member.personalId, index);
  const fullName = `${member.firstName || ""} ${member.lastName || ""}`.trim();

  pushTextAndPhone(parts, phoneDigits, member.id);
  pushTextAndPhone(parts, phoneDigits, member.staffId);
  pushTextAndPhone(parts, phoneDigits, member.personalId);
  pushTextAndPhone(parts, phoneDigits, displayCode);
  pushTextAndPhone(parts, phoneDigits, member.name);
  pushTextAndPhone(parts, phoneDigits, fullName);
  pushTextAndPhone(parts, phoneDigits, member.role);
  pushTextAndPhone(parts, phoneDigits, member.phone, true);
  pushTextAndPhone(parts, phoneDigits, member.email);
  pushTextAndPhone(parts, phoneDigits, member.status);
  pushTextAndPhone(parts, phoneDigits, member.zone);
  pushTextAndPhone(parts, phoneDigits, member.notes);
  pushTextAndPhone(parts, phoneDigits, member.startDate);
  pushTextAndPhone(parts, phoneDigits, member.endDate);

  return matchesTokensAgainstParts(parts, phoneDigits, rawQuery);
}

export function matchesDocumentItemSearch(
  doc: Record<string, any> | null | undefined,
  rawQuery: string
): boolean {
  if (!doc) return false;
  const parts: string[] = [];
  const phoneDigits: string[] = [];

  pushTextAndPhone(parts, phoneDigits, doc.id);
  pushTextAndPhone(parts, phoneDigits, doc.documentId);
  pushTextAndPhone(parts, phoneDigits, doc.title);
  pushTextAndPhone(parts, phoneDigits, doc.type);
  pushTextAndPhone(parts, phoneDigits, doc.propertyId);
  pushTextAndPhone(parts, phoneDigits, doc.clientId);
  pushTextAndPhone(parts, phoneDigits, doc.staffId);
  pushTextAndPhone(parts, phoneDigits, doc.fileName);
  pushTextAndPhone(parts, phoneDigits, doc.fileUrl);
  pushTextAndPhone(parts, phoneDigits, doc.notes);

  return matchesTokensAgainstParts(parts, phoneDigits, rawQuery);
}

export function matchesGeneratedContractSearch(
  contract: Record<string, any> | null | undefined,
  rawQuery: string
): boolean {
  if (!contract) return false;
  const parts: string[] = [];
  const phoneDigits: string[] = [];

  pushTextAndPhone(parts, phoneDigits, contract.id);
  pushTextAndPhone(parts, phoneDigits, contract.contractCode);
  pushTextAndPhone(parts, phoneDigits, contract.templateCode);
  pushTextAndPhone(parts, phoneDigits, contract.templateName);
  pushTextAndPhone(parts, phoneDigits, contract.documentType);
  pushTextAndPhone(parts, phoneDigits, contract.status);

  try {
    const progress = getContractSigningProgress({
      status: contract.status,
      signers: Array.isArray(contract.signers) ? contract.signers : [],
    });
    pushTextAndPhone(parts, phoneDigits, progress.category);
    pushTextAndPhone(parts, phoneDigits, progress.displayLabel);
  } catch {
    // ignore malformed status/signers
  }

  pushTextAndPhone(parts, phoneDigits, contract.price);
  pushTextAndPhone(parts, phoneDigits, contract.propertyAddress);
  pushTextAndPhone(parts, phoneDigits, contract.agentId);
  pushTextAndPhone(parts, phoneDigits, contract.agentDisplayId);
  pushTextAndPhone(parts, phoneDigits, contract.agentName);
  pushTextAndPhone(parts, phoneDigits, contract.agentPhone, true);
  pushTextAndPhone(parts, phoneDigits, contract.agencyName);
  pushTextAndPhone(parts, phoneDigits, contract.createdBy);
  pushTextAndPhone(parts, phoneDigits, contract.shortHash);
  pushTextAndPhone(parts, phoneDigits, contract.documentHash);
  pushTextAndPhone(parts, phoneDigits, contract.signedAt);

  if (contract.creatorAudit && typeof contract.creatorAudit === "object") {
    const ca = contract.creatorAudit;
    pushTextAndPhone(parts, phoneDigits, ca.creatorName);
    pushTextAndPhone(parts, phoneDigits, ca.creatorEmail);
    pushTextAndPhone(parts, phoneDigits, ca.creatorPhone, true);
    pushTextAndPhone(parts, phoneDigits, ca.creatorRole);
    pushTextAndPhone(parts, phoneDigits, ca.agencyName);
    pushTextAndPhone(parts, phoneDigits, ca.templateCode);
    pushTextAndPhone(parts, phoneDigits, ca.templateName);
  }

  if (Array.isArray(contract.signers)) {
    for (const signer of contract.signers) {
      if (!signer || typeof signer !== "object") continue;
      pushTextAndPhone(parts, phoneDigits, signer.label);
      pushTextAndPhone(parts, phoneDigits, signer.fullName);
      pushTextAndPhone(parts, phoneDigits, signer.firstName);
      pushTextAndPhone(parts, phoneDigits, signer.lastName);
      pushTextAndPhone(parts, phoneDigits, signer.phone, true);
      pushTextAndPhone(parts, phoneDigits, signer.email);
      pushTextAndPhone(parts, phoneDigits, signer.cnp);
      pushTextAndPhone(parts, phoneDigits, signer.serieCi);
      pushTextAndPhone(parts, phoneDigits, signer.numarCi);
      pushTextAndPhone(parts, phoneDigits, signer.address);
      pushTextAndPhone(parts, phoneDigits, signer.contactId);
      pushTextAndPhone(parts, phoneDigits, signer.contactDisplayId);
      pushTextAndPhone(parts, phoneDigits, signer.agentDisplayId);
      pushTextAndPhone(parts, phoneDigits, signer.status);

      for (const fieldMap of [signer.prefilledFieldValues, signer.submittedFieldValues]) {
        if (!fieldMap || typeof fieldMap !== "object") continue;
        for (const [k, v] of Object.entries(fieldMap)) {
          if (typeof v !== "string" || !v.trim()) continue;
          const looksLikePhone = k.includes("telefon") || k.includes("phone");
          pushTextAndPhone(parts, phoneDigits, v, looksLikePhone);
        }
      }
    }
  }

  return matchesTokensAgainstParts(parts, phoneDigits, rawQuery);
}

export function matchesContractTemplateSearch(
  template: Record<string, any> | null | undefined,
  rawQuery: string
): boolean {
  if (!template) return false;
  const parts: string[] = [];
  const phoneDigits: string[] = [];

  pushTextAndPhone(parts, phoneDigits, template.id);
  pushTextAndPhone(parts, phoneDigits, template.templateCode);
  pushTextAndPhone(parts, phoneDigits, template.name);
  pushTextAndPhone(parts, phoneDigits, template.documentType);
  pushTextAndPhone(parts, phoneDigits, template.fileName);
  pushTextAndPhone(parts, phoneDigits, template.createdBy);

  if (template.signerLabels && typeof template.signerLabels === "object") {
    for (const label of Object.values(template.signerLabels)) {
      pushTextAndPhone(parts, phoneDigits, label);
    }
  }

  return matchesTokensAgainstParts(parts, phoneDigits, rawQuery);
}

export function matchesActivitySearch(
  activity: Record<string, any> | null | undefined,
  rawQuery: string
): boolean {
  if (!activity) return false;
  const parts: string[] = [];
  const phoneDigits: string[] = [];

  pushTextAndPhone(parts, phoneDigits, activity.id);
  pushTextAndPhone(parts, phoneDigits, activity.activityId);
  pushTextAndPhone(parts, phoneDigits, activity.tourId);
  pushTextAndPhone(parts, phoneDigits, activity.title);
  pushTextAndPhone(parts, phoneDigits, activity.type);
  pushTextAndPhone(parts, phoneDigits, activity.status);
  pushTextAndPhone(parts, phoneDigits, activity.clientName);
  pushTextAndPhone(parts, phoneDigits, activity.clientPhone, true);
  pushTextAndPhone(parts, phoneDigits, activity.clientEmail);
  pushTextAndPhone(parts, phoneDigits, activity.clientId);
  if (Array.isArray(activity.clientIds)) {
    for (const cid of activity.clientIds) pushTextAndPhone(parts, phoneDigits, cid);
  }
  pushTextAndPhone(parts, phoneDigits, activity.propertyId);
  if (Array.isArray(activity.propertyIds)) {
    for (const pid of activity.propertyIds) pushTextAndPhone(parts, phoneDigits, pid);
  }
  pushTextAndPhone(parts, phoneDigits, activity.staffId);
  pushTextAndPhone(parts, phoneDigits, activity.staffName);
  pushTextAndPhone(parts, phoneDigits, activity.createdByName);
  pushTextAndPhone(parts, phoneDigits, activity.date);
  pushTextAndPhone(parts, phoneDigits, activity.hour);
  pushTextAndPhone(parts, phoneDigits, activity.location);
  pushTextAndPhone(parts, phoneDigits, activity.notes);

  if (Array.isArray(activity.contacts)) {
    for (const c of activity.contacts) {
      if (!c || typeof c !== "object") continue;
      pushTextAndPhone(parts, phoneDigits, c.name);
      pushTextAndPhone(parts, phoneDigits, c.code);
      pushTextAndPhone(parts, phoneDigits, c.phone, true);
      pushTextAndPhone(parts, phoneDigits, c.email);
    }
  }

  return matchesTokensAgainstParts(parts, phoneDigits, rawQuery);
}

/**
 * Unified collection-aware search matcher shared between backend `/api/crm/:collection?search=...`
 * and client-side global search filtering.
 */
export function matchesCollectionRecordSearch(
  collectionName: string,
  record: Record<string, any>,
  rawQuery: string
): boolean {
  switch (collectionName) {
    case "leads":
      return matchesLeadSearchQuery(record, rawQuery);
    case "contacts":
      return matchesContactSearch(record, rawQuery);
    case "staff":
    case "personal":
      return matchesStaffSearch(record, rawQuery);
    case "documents":
      return matchesDocumentItemSearch(record, rawQuery);
    case "generated_contracts":
      return matchesGeneratedContractSearch(record, rawQuery);
    case "contract_templates":
      return matchesContractTemplateSearch(record, rawQuery);
    case "activities":
    case "tours":
    case "viewings":
      return matchesActivitySearch(record, rawQuery);
    default: {
      const parts: string[] = [];
      const phoneDigits: string[] = [];
      for (const [k, v] of Object.entries(record || {})) {
        if (typeof v === "string" || typeof v === "number") {
          const looksLikePhone = k.toLowerCase().includes("phone") || k.toLowerCase().includes("telefon");
          pushTextAndPhone(parts, phoneDigits, v, looksLikePhone);
        }
      }
      return matchesTokensAgainstParts(parts, phoneDigits, rawQuery);
    }
  }
}
