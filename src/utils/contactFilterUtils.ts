import {
  CONTACT_CATEGORY_OPTIONS,
  normalizeContactCategory,
  type Contact,
  type ContactCategory,
  type ContactPersonType,
  type ContactType,
} from "../services/contactsService";
import type { TransactionSection } from "../services/leadsService";
import { normalizeRoText } from "./olxFilterUtils";
import { resolveContactDisplayCode } from "./entityIdFormat";
import {
  getContactTypeDisplayLabel,
  resolveEffectiveContactType,
} from "./leadPresentationUtils";

export type ContactBooleanFilter = "" | "yes" | "no";

export interface ContactFilters {
  searchText: string;
  personType: "" | ContactPersonType;
  contactTypes: ContactType[];
  categories: ContactCategory[];
  statuses: string[];
  sources: string[];
  responsibles: string[];
  dateFrom: string;
  dateTo: string;
  hasProperty: ContactBooleanFilter;
  hasCommission: ContactBooleanFilter;
  companyTypes: string[];
  vatPayer: "" | "Da" | "Nu";
  legalRepQualities: string[];
  hasDocuments: ContactBooleanFilter;
  identityDocs: Array<"ci" | "passport" | "cnp">;
  locality: string;
  countySector: string;
  country: string;
  citizenship: string;
}

export const DEFAULT_CONTACT_FILTERS: ContactFilters = {
  searchText: "",
  personType: "",
  contactTypes: [],
  categories: [],
  statuses: [],
  sources: [],
  responsibles: [],
  dateFrom: "",
  dateTo: "",
  hasProperty: "",
  hasCommission: "",
  companyTypes: [],
  vatPayer: "",
  legalRepQualities: [],
  hasDocuments: "",
  identityDocs: [],
  locality: "",
  countySector: "",
  country: "",
  citizenship: "",
};

export const CONTACT_TYPE_FILTER_OPTIONS: Array<{ value: ContactType; label: string }> = [
  { value: "Landlord", label: "Locator" },
  { value: "Seller", label: "Vânzător" },
  { value: "Buyer", label: "Cumpărător" },
  { value: "Renter", label: "Chiriaș" },
];

export const CONTACT_CATEGORY_FILTER_OPTIONS: Array<{ value: ContactCategory; label: string }> =
  CONTACT_CATEGORY_OPTIONS;

export const CONTACT_STATUS_FILTER_OPTIONS = [
  "Noi",
  "Calificate",
  "În lucru",
  "Disponibile",
  "Prospectare",
  "Portofoliu",
  "Convertite",
  "Pierdute",
  "Inactive",
  "Arhivate",
].map((v) => ({ value: v, label: v }));

export const CONTACT_SOURCE_FILTER_OPTIONS = [
  "Website",
  "Telefon",
  "Recomandare",
  "Email",
  "Direct / Birou",
  "imobiliare.ro",
  "storia.ro",
  "olx.ro",
  "publi24.ro",
  "romimo.ro",
  "anuntul.ro",
  "homezz.ro",
  "lajumate.ro",
  "Facebook",
  "Instagram",
  "TikTok",
  "Altele",
].map((v) => ({ value: v, label: v }));

export const CONTACT_COMPANY_TYPE_FILTER_OPTIONS = [
  "SRL",
  "SA",
  "PFA",
  "II",
  "IF",
  "SNC",
  "ONG",
  "Altul",
].map((v) => ({ value: v, label: v }));

export const CONTACT_LEGAL_REP_QUALITY_FILTER_OPTIONS = [
  "Administrator",
  "Împuternicit",
  "Asociat",
  "Director General",
  "Reprezentant legal",
].map((v) => ({ value: v, label: v }));

export const CONTACT_IDENTITY_DOC_FILTER_OPTIONS: Array<{
  value: "ci" | "passport" | "cnp";
  label: string;
}> = [
  { value: "ci", label: "Are CI" },
  { value: "passport", label: "Are Pașaport" },
  { value: "cnp", label: "Are CNP" },
];

export interface ContactActiveFilterTag {
  id: string;
  label: string;
  remove: (prev: ContactFilters) => ContactFilters;
}

const CONTACT_TYPE_LABELS: Record<ContactType, string> = {
  Landlord: "Locator",
  Seller: "Vânzător",
  Owner: "Locator",
  Buyer: "Cumpărător",
  Renter: "Chiriaș",
  Agent: "Agent",
};

/** Extract YYYY-MM-DD comparable string from addedDate or createdAt */
function resolveContactDateIso(contact: Contact): string {
  if (contact.addedDate && /^\d{4}-\d{2}-\d{2}/.test(contact.addedDate)) {
    return contact.addedDate.slice(0, 10);
  }
  const raw = contact.createdAt;
  if (!raw) return "";
  try {
    let d: Date | null = null;
    if (typeof raw === "object" && typeof raw.toDate === "function") {
      d = raw.toDate();
    } else if (typeof raw === "object" && typeof raw.seconds === "number") {
      d = new Date(raw.seconds * 1000);
    } else if (typeof raw === "string" || typeof raw === "number") {
      d = new Date(raw);
    }
    if (d && !Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }
  } catch {
    return "";
  }
  return "";
}

/** Build full searchable haystack across every contact parameter (basic + advanced PF/PJ) */
export function buildContactSearchHaystack(
  contact: Contact,
  fallbackIdx = 0,
  leadTransactionByKey?: Map<string, TransactionSection>
): string {
  const formattedId = resolveContactDisplayCode(contact.contactId, fallbackIdx);
  const resolvedLabel = getContactTypeDisplayLabel(contact, leadTransactionByKey);
  const parts: Array<string | undefined> = [
    formattedId,
    `#${formattedId}`,
    contact.firstName,
    contact.lastName,
    resolvedLabel,
    CONTACT_TYPE_LABELS[contact.type] || contact.type,
    contact.type,
    contact.personType === "juridica" ? "persoana juridica firma companie" : "persoana fizica",
    contact.phone,
    contact.email,
    contact.company,
    contact.roleTitle,
    contact.source,
    contact.responsible,
    contact.status,
    normalizeContactCategory(contact.category),
    contact.addedDate,
    contact.notes,
    contact.advancedNotes,
    contact.propertyId,
    contact.commissionValue,
    // CI
    contact.identityCard?.nume,
    contact.identityCard?.prenume,
    contact.identityCard?.cnp,
    contact.identityCard?.serieCi,
    contact.identityCard?.numarCi,
    contact.identityCard?.emitent,
    // Passport
    contact.passport?.nume,
    contact.passport?.prenume,
    contact.passport?.cetatenie,
    contact.passport?.taraEmitenta,
    contact.passport?.numarPasaport,
    contact.passport?.autoritateEmitenta,
    contact.passport?.loculNasterii,
    // Address
    contact.address?.strada,
    contact.address?.numar,
    contact.address?.bloc,
    contact.address?.localitate,
    contact.address?.judetSector,
    contact.address?.codPostal,
    contact.address?.tara,
    // Advanced Contact
    contact.advancedContact?.telefon,
    contact.advancedContact?.email,
    // Company Details
    contact.companyDetails?.denumireSocietate,
    contact.companyDetails?.cuiCif,
    contact.companyDetails?.nrRegCom,
    contact.companyDetails?.tipSocietate,
    contact.companyDetails?.taraInregistrare,
    contact.companyDetails?.telefonCompanie,
    contact.companyDetails?.emailCompanie,
    contact.companyDetails?.website,
    contact.companyDetails?.codCaenPrincipal,
    // Legal Representative
    contact.legalRepresentative?.nume,
    contact.legalRepresentative?.prenume,
    contact.legalRepresentative?.functie,
    contact.legalRepresentative?.calitate,
    contact.legalRepresentative?.tipDocumentIdentitate,
    contact.legalRepresentative?.serieNumarDocument,
    contact.legalRepresentative?.cnp,
    contact.legalRepresentative?.telefon,
    contact.legalRepresentative?.email,
    // Fiscal / Banking
    contact.fiscalBanking?.codTva,
    contact.fiscalBanking?.banca,
    contact.fiscalBanking?.iban,
    // Documents
    ...(contact.attachedDocuments || []).map((d) => d.name),
  ];

  return normalizeRoText(parts.filter(Boolean).join(" "));
}

export function matchesContactFilters(
  contact: Contact,
  filters: ContactFilters,
  fallbackIdx = 0,
  leadTransactionByKey?: Map<string, TransactionSection>
): boolean {
  // 1. Free-text multi-token search across all parameters
  const q = normalizeRoText(filters.searchText);
  if (q) {
    const tokens = q.split(" ").filter(Boolean);
    const haystack = buildContactSearchHaystack(contact, fallbackIdx, leadTransactionByKey);
    if (!tokens.every((t) => haystack.includes(t))) {
      return false;
    }
  }

  // 2. Tip persoană (legacy contacts without personType default to 'fizica')
  if (filters.personType) {
    const effectivePersonType: ContactPersonType = contact.personType || "fizica";
    if (effectivePersonType !== filters.personType) return false;
  }

  // 3. Tip contact
  if (filters.contactTypes.length > 0) {
    const effectiveType = resolveEffectiveContactType(contact, leadTransactionByKey).toLowerCase();
    const rawType = String(contact.type || "").toLowerCase();
    const matched = filters.contactTypes.some((t) => {
      const target = t.toLowerCase();
      return target === effectiveType || target === rawType;
    });
    if (!matched) return false;
  }

  // 3b. Categorie contact (legacy contacts without category default to 'Normal')
  if (filters.categories.length > 0) {
    const effectiveCategory = normalizeContactCategory(contact.category);
    if (!filters.categories.includes(effectiveCategory)) return false;
  }

  // 4. Status contact
  if (filters.statuses.length > 0) {
    const cStatus = normalizeRoText(contact.status || "");
    if (!cStatus || !filters.statuses.some((s) => normalizeRoText(s) === cStatus)) {
      return false;
    }
  }

  // 5. Sursă contact
  if (filters.sources.length > 0) {
    const cSource = normalizeRoText(contact.source || "");
    if (!cSource || !filters.sources.some((s) => normalizeRoText(s) === cSource)) {
      return false;
    }
  }

  // 6. Responsabil contact
  if (filters.responsibles.length > 0) {
    const cResp = normalizeRoText(contact.responsible || "");
    if (!cResp || !filters.responsibles.some((r) => normalizeRoText(r) === cResp)) {
      return false;
    }
  }

  // 7. Data adăugării interval
  if (filters.dateFrom || filters.dateTo) {
    const cDate = resolveContactDateIso(contact);
    if (!cDate) return false;
    if (filters.dateFrom && cDate < filters.dateFrom) return false;
    if (filters.dateTo && cDate > filters.dateTo) return false;
  }

  // 8. Proprietate asociată
  if (filters.hasProperty === "yes" && !contact.propertyId?.trim()) return false;
  if (filters.hasProperty === "no" && Boolean(contact.propertyId?.trim())) return false;

  // 9. Comision
  if (filters.hasCommission === "yes" && !contact.commissionValue?.trim()) return false;
  if (filters.hasCommission === "no" && Boolean(contact.commissionValue?.trim())) return false;

  // 10. Tip societate
  if (filters.companyTypes.length > 0) {
    const cTipSoc = normalizeRoText(contact.companyDetails?.tipSocietate || "");
    if (!cTipSoc || !filters.companyTypes.some((t) => normalizeRoText(t) === cTipSoc)) {
      return false;
    }
  }

  // 11. Plătitor TVA
  if (filters.vatPayer) {
    const cVat = contact.fiscalBanking?.platitorTva || "";
    if (cVat !== filters.vatPayer) return false;
  }

  // 12. Calitate reprezentant legal
  if (filters.legalRepQualities.length > 0) {
    const cCal = normalizeRoText(contact.legalRepresentative?.calitate || "");
    if (!cCal || !filters.legalRepQualities.some((qVal) => normalizeRoText(qVal) === cCal)) {
      return false;
    }
  }

  // 13. Documente atașate
  const docCount = contact.attachedDocuments?.length || 0;
  if (filters.hasDocuments === "yes" && docCount === 0) return false;
  if (filters.hasDocuments === "no" && docCount > 0) return false;

  // 14. Acte identitate (CI / Pașaport / CNP)
  if (filters.identityDocs.length > 0) {
    for (const reqDoc of filters.identityDocs) {
      if (reqDoc === "ci") {
        const hasCi = Boolean(
          contact.identityCard?.serieCi?.trim() ||
            contact.identityCard?.numarCi?.trim() ||
            contact.identityCard?.cnp?.trim()
        );
        if (!hasCi) return false;
      } else if (reqDoc === "passport") {
        const hasPassport = Boolean(contact.passport?.numarPasaport?.trim());
        if (!hasPassport) return false;
      } else if (reqDoc === "cnp") {
        const hasCnp = Boolean(
          contact.identityCard?.cnp?.trim() || contact.legalRepresentative?.cnp?.trim()
        );
        if (!hasCnp) return false;
      }
    }
  }

  // 15. Localitate
  if (filters.locality.trim()) {
    const target = normalizeRoText(filters.locality);
    const val = normalizeRoText(contact.address?.localitate || "");
    if (!val.includes(target)) return false;
  }

  // 16. Județ / Sector
  if (filters.countySector.trim()) {
    const target = normalizeRoText(filters.countySector);
    const val = normalizeRoText(contact.address?.judetSector || "");
    if (!val.includes(target)) return false;
  }

  // 17. Țară (adresă sau țara de înregistrare / țara emitentă pașaport)
  if (filters.country.trim()) {
    const target = normalizeRoText(filters.country);
    const hay = normalizeRoText(
      [
        contact.address?.tara,
        contact.companyDetails?.taraInregistrare,
        contact.passport?.taraEmitenta,
      ]
        .filter(Boolean)
        .join(" ")
    );
    if (!hay.includes(target)) return false;
  }

  // 18. Cetățenie
  if (filters.citizenship.trim()) {
    const target = normalizeRoText(filters.citizenship);
    const val = normalizeRoText(contact.passport?.cetatenie || "");
    if (!val.includes(target)) return false;
  }

  return true;
}

export function getActiveContactFilterTags(
  filters: ContactFilters
): ContactActiveFilterTag[] {
  const tags: ContactActiveFilterTag[] = [];

  if (filters.searchText.trim()) {
    tags.push({
      id: "searchText",
      label: `"${filters.searchText.trim()}"`,
      remove: (prev) => ({ ...prev, searchText: "" }),
    });
  }

  if (filters.personType) {
    tags.push({
      id: "personType",
      label: filters.personType === "fizica" ? "Persoană fizică" : "Persoană juridică",
      remove: (prev) => ({ ...prev, personType: "" }),
    });
  }

  filters.contactTypes.forEach((ct) => {
    tags.push({
      id: `contactType:${ct}`,
      label: CONTACT_TYPE_LABELS[ct] || ct,
      remove: (prev) => ({
        ...prev,
        contactTypes: prev.contactTypes.filter((v) => v !== ct),
      }),
    });
  });

  filters.categories.forEach((cat) => {
    tags.push({
      id: `category:${cat}`,
      label: `Categorie: ${cat}`,
      remove: (prev) => ({
        ...prev,
        categories: prev.categories.filter((v) => v !== cat),
      }),
    });
  });

  filters.statuses.forEach((st) => {
    tags.push({
      id: `status:${st}`,
      label: `Status: ${st}`,
      remove: (prev) => ({
        ...prev,
        statuses: prev.statuses.filter((v) => v !== st),
      }),
    });
  });

  filters.sources.forEach((src) => {
    tags.push({
      id: `source:${src}`,
      label: `Sursă: ${src}`,
      remove: (prev) => ({
        ...prev,
        sources: prev.sources.filter((v) => v !== src),
      }),
    });
  });

  filters.responsibles.forEach((resp) => {
    tags.push({
      id: `responsible:${resp}`,
      label: `Adăugat de: ${resp}`,
      remove: (prev) => ({
        ...prev,
        responsibles: prev.responsibles.filter((v) => v !== resp),
      }),
    });
  });

  if (filters.dateFrom || filters.dateTo) {
    const rangeLabel =
      filters.dateFrom && filters.dateTo
        ? `${filters.dateFrom} – ${filters.dateTo}`
        : filters.dateFrom
          ? `De la ${filters.dateFrom}`
          : `Până la ${filters.dateTo}`;
    tags.push({
      id: "dateRange",
      label: rangeLabel,
      remove: (prev) => ({ ...prev, dateFrom: "", dateTo: "" }),
    });
  }

  if (filters.hasProperty) {
    tags.push({
      id: "hasProperty",
      label: filters.hasProperty === "yes" ? "Cu proprietate" : "Fără proprietate",
      remove: (prev) => ({ ...prev, hasProperty: "" }),
    });
  }

  if (filters.hasCommission) {
    tags.push({
      id: "hasCommission",
      label: filters.hasCommission === "yes" ? "Cu comision" : "Fără comision",
      remove: (prev) => ({ ...prev, hasCommission: "" }),
    });
  }

  filters.companyTypes.forEach((t) => {
    tags.push({
      id: `companyType:${t}`,
      label: t,
      remove: (prev) => ({
        ...prev,
        companyTypes: prev.companyTypes.filter((v) => v !== t),
      }),
    });
  });

  if (filters.vatPayer) {
    tags.push({
      id: "vatPayer",
      label: `Plătitor TVA: ${filters.vatPayer}`,
      remove: (prev) => ({ ...prev, vatPayer: "" }),
    });
  }

  filters.legalRepQualities.forEach((q) => {
    tags.push({
      id: `repQuality:${q}`,
      label: q,
      remove: (prev) => ({
        ...prev,
        legalRepQualities: prev.legalRepQualities.filter((v) => v !== q),
      }),
    });
  });

  if (filters.hasDocuments) {
    tags.push({
      id: "hasDocuments",
      label: filters.hasDocuments === "yes" ? "Cu documente" : "Fără documente",
      remove: (prev) => ({ ...prev, hasDocuments: "" }),
    });
  }

  filters.identityDocs.forEach((doc) => {
    const lbl =
      CONTACT_IDENTITY_DOC_FILTER_OPTIONS.find((o) => o.value === doc)?.label || doc;
    tags.push({
      id: `idDoc:${doc}`,
      label: lbl,
      remove: (prev) => ({
        ...prev,
        identityDocs: prev.identityDocs.filter((v) => v !== doc),
      }),
    });
  });

  if (filters.locality.trim()) {
    tags.push({
      id: "locality",
      label: `Localitate: ${filters.locality.trim()}`,
      remove: (prev) => ({ ...prev, locality: "" }),
    });
  }

  if (filters.countySector.trim()) {
    tags.push({
      id: "countySector",
      label: `Județ/Sector: ${filters.countySector.trim()}`,
      remove: (prev) => ({ ...prev, countySector: "" }),
    });
  }

  if (filters.country.trim()) {
    tags.push({
      id: "country",
      label: `Țară: ${filters.country.trim()}`,
      remove: (prev) => ({ ...prev, country: "" }),
    });
  }

  if (filters.citizenship.trim()) {
    tags.push({
      id: "citizenship",
      label: `Cetățenie: ${filters.citizenship.trim()}`,
      remove: (prev) => ({ ...prev, citizenship: "" }),
    });
  }

  return tags;
}

export function countActiveContactFilters(filters: ContactFilters): number {
  return getActiveContactFilterTags(filters).length;
}
