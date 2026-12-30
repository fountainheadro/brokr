import type { UserRole } from "../core/tenancy/typ_tenant-context";
import { normalizeUserRole } from "../core/tenancy/svc_rbac";

export type ContractBlockType = "heading1" | "heading2" | "paragraph" | "listItem" | "table";

export interface ContractBlockRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface ContractTableCell {
  text: string;
  align?: "left" | "center" | "right";
  runs?: ContractBlockRun[];
}

export interface ContractTableRow {
  cells: ContractTableCell[];
}

export interface ContractTableData {
  bordered: boolean;
  rows: ContractTableRow[];
}

export interface ContractBlock {
  type: ContractBlockType;
  text: string;
  align?: "left" | "center" | "right";
  runs?: ContractBlockRun[];
  tableData?: ContractTableData;
}

export type SignerSlotIndex = 1 | 2 | 3 | 4 | 5;

export type ContractPersonType = "fizica" | "juridica";

export type ContractPlaceholderInputType =
  | "text"
  | "tel"
  | "email"
  | "date"
  | "select_doc_type"
  | "select_country"
  | "select_county";

export interface ContractPlaceholderFieldDef {
  key: string;
  label: string;
  group: string;
  personTypes: ContractPersonType[];
  inputType: ContractPlaceholderInputType;
  placeholder?: string;
  aliases?: string[];
  /** Contract-level placeholder without signer slot number, e.g. [pret_proprietate] */
  isGlobal?: boolean;
}

export interface RequestedSignerField {
  /** Exact token key without brackets, e.g. "name1", "cnp1" */
  tokenKey: string;
  /** Canonical base field key, e.g. "name", "cnp" */
  fieldKey: string;
  signerIndex: SignerSlotIndex;
  label: string;
  group: string;
  inputType: ContractPlaceholderInputType;
  placeholder?: string;
  /** True when the field must be filled in before submitting the form (defaults to true) */
  required?: boolean;
}

export interface ParsedBracketPlaceholder {
  rawToken: string;
  tokenKey: string;
  fieldKey: string;
  signerIndex: SignerSlotIndex;
  isSignature: boolean;
  isGlobal?: boolean;
  /** True when the tag includes a trailing '*' inside brackets, e.g. [denumire1*] */
  isRequired?: boolean;
  def?: ContractPlaceholderFieldDef;
}

export const CONTRACT_GLOBAL_PLACEHOLDER_FIELDS: ContractPlaceholderFieldDef[] = [
  {
    key: "pret_proprietate",
    label: "Preț proprietate",
    group: "Date proprietate",
    personTypes: ["fizica", "juridica"],
    inputType: "text",
    placeholder: "ex. 120.000 EUR",
    aliases: ["price", "pret"],
    isGlobal: true,
  },
  {
    key: "adresa_proprietate",
    label: "Adresă proprietate",
    group: "Date proprietate",
    personTypes: ["fizica", "juridica"],
    inputType: "text",
    placeholder: "ex. Str. Exemplu nr. 10, București",
    aliases: ["adresa_imobil"],
    isGlobal: true,
  },
];

export const CONTRACT_PROPERTY_PLACEHOLDER_KEYS = new Set<string>(
  CONTRACT_GLOBAL_PLACEHOLDER_FIELDS.map((f) => f.key)
);

export const CONTRACT_PLACEHOLDER_FIELDS_PF: ContractPlaceholderFieldDef[] = [
  // Informații de bază
  { key: "name", label: "Nume", group: "Date de bază", personTypes: ["fizica"], inputType: "text", placeholder: "ex. Popescu", aliases: ["nume"] },
  { key: "prenume", label: "Prenume", group: "Date de bază", personTypes: ["fizica"], inputType: "text", placeholder: "ex. Andrei", aliases: ["first_name", "firstname"] },
  { key: "telefon", label: "Telefon", group: "Date de bază", personTypes: ["fizica", "juridica"], inputType: "tel", placeholder: "07xx xxx xxx", aliases: ["phone"] },
  { key: "email", label: "Email", group: "Date de bază", personTypes: ["fizica", "juridica"], inputType: "email", placeholder: "ex. nume@exemplu.ro" },
  {
    key: "rezidenta",
    label: "Rezidență",
    group: "Date de bază",
    personTypes: ["fizica"],
    inputType: "text",
    placeholder: "Str., nr., bl., sc., ap., localitate, județ",
    aliases: ["adresa", "domiciliu", "rezidenta_completa"],
  },

  // Document identitate
  { key: "cnp", label: "CNP", group: "Document identitate", personTypes: ["fizica"], inputType: "text", placeholder: "13 cifre" },
  { key: "tip_document", label: "Tip document", group: "Document identitate", personTypes: ["fizica"], inputType: "select_doc_type" },
  { key: "serie", label: "Serie", group: "Document identitate", personTypes: ["fizica"], inputType: "text", placeholder: "ex. RX", aliases: ["serie_ci"] },
  { key: "numar_document", label: "Număr", group: "Document identitate", personTypes: ["fizica"], inputType: "text", placeholder: "ex. 123456", aliases: ["numar", "numar_ci", "nr_ci"] },
  { key: "data_emiterii", label: "Data emiterii", group: "Document identitate", personTypes: ["fizica"], inputType: "date" },
  { key: "data_expirarii", label: "Data expirării", group: "Document identitate", personTypes: ["fizica"], inputType: "date" },
  { key: "emitent", label: "Emitent", group: "Document identitate", personTypes: ["fizica"], inputType: "text", placeholder: "ex. SPCEP Sector 1" },
  { key: "cetatenie", label: "Cetățenie", group: "Document identitate", personTypes: ["fizica"], inputType: "select_country" },
  { key: "data_nasterii", label: "Data naștere", group: "Document identitate", personTypes: ["fizica"], inputType: "date", aliases: ["data_nastere"] },
  { key: "locul_nasterii", label: "Locul nașterii", group: "Document identitate", personTypes: ["fizica"], inputType: "text", placeholder: "ex. București" },
];

/** Legacy individual address tags retained strictly for backwards-compatible parsing of older saved templates (never shown in editor UI) */
const LEGACY_ADDRESS_PLACEHOLDER_FIELDS: ContractPlaceholderFieldDef[] = [
  { key: "tara", label: "Țară", group: "Date de bază", personTypes: ["fizica"], inputType: "select_country" },
  { key: "judet", label: "Județ", group: "Date de bază", personTypes: ["fizica"], inputType: "select_county" },
  { key: "localitate", label: "Localitate", group: "Date de bază", personTypes: ["fizica"], inputType: "text", placeholder: "ex. București" },
  { key: "cod_postal", label: "Cod poștal", group: "Date de bază", personTypes: ["fizica"], inputType: "text", placeholder: "ex. 010101" },
  { key: "strada", label: "Stradă", group: "Date de bază", personTypes: ["fizica"], inputType: "text", placeholder: "ex. Bd. Unirii" },
  { key: "numar_strada", label: "Număr stradă", group: "Date de bază", personTypes: ["fizica"], inputType: "text", placeholder: "ex. 10" },
  { key: "bloc", label: "Bloc", group: "Date de bază", personTypes: ["fizica"], inputType: "text", placeholder: "ex. B2" },
  { key: "scara", label: "Scară", group: "Date de bază", personTypes: ["fizica"], inputType: "text", placeholder: "ex. A" },
  { key: "etaj", label: "Etaj", group: "Date de bază", personTypes: ["fizica"], inputType: "text", placeholder: "ex. 3" },
  { key: "apartament", label: "Apartament", group: "Date de bază", personTypes: ["fizica"], inputType: "text", placeholder: "ex. 14" },
];

export const CONTRACT_PLACEHOLDER_FIELDS_PJ: ContractPlaceholderFieldDef[] = [
  // Firmă
  { key: "denumire", label: "Denumire", group: "Firmă", personTypes: ["juridica"], inputType: "text", placeholder: "ex. SC Exemplu SRL", aliases: ["firma", "companie"] },
  { key: "cif", label: "CIF", group: "Firmă", personTypes: ["juridica"], inputType: "text", placeholder: "ex. RO12345678", aliases: ["cui"] },
  { key: "telefon", label: "Telefon", group: "Firmă", personTypes: ["fizica", "juridica"], inputType: "tel", placeholder: "07xx xxx xxx", aliases: ["phone"] },
  { key: "email", label: "Email", group: "Firmă", personTypes: ["fizica", "juridica"], inputType: "email", placeholder: "ex. office@firma.ro" },

  // PJ avansate
  { key: "nr_reg_com", label: "Nr.reg com.", group: "PJ avansate", personTypes: ["juridica"], inputType: "text", placeholder: "ex. J40/1234/2020" },
  { key: "euid", label: "EUID", group: "PJ avansate", personTypes: ["juridica"], inputType: "text", placeholder: "ex. ROONRC.J40/1234/2020" },
  { key: "iban", label: "IBAN", group: "PJ avansate", personTypes: ["juridica"], inputType: "text", placeholder: "ex. RO49 AAAA ..." },

  // Reprezentant
  { key: "rep_nume", label: "Nume reprezentant", group: "Reprezentant", personTypes: ["juridica"], inputType: "text", placeholder: "ex. Popescu" },
  { key: "rep_prenume", label: "Prenume reprezentant", group: "Reprezentant", personTypes: ["juridica"], inputType: "text", placeholder: "ex. Andrei" },
  { key: "rep_telefon", label: "Telefon reprezentant", group: "Reprezentant", personTypes: ["juridica"], inputType: "tel", placeholder: "07xx xxx xxx" },
  { key: "rep_email", label: "Email reprezentant", group: "Reprezentant", personTypes: ["juridica"], inputType: "email", placeholder: "ex. nume@exemplu.ro" },
  { key: "rep_cnp", label: "CNP reprezentant", group: "Reprezentant", personTypes: ["juridica"], inputType: "text", placeholder: "13 cifre" },
  { key: "rep_tip_document", label: "Tip document reprezentant", group: "Reprezentant", personTypes: ["juridica"], inputType: "select_doc_type" },
  { key: "rep_serie", label: "Serie reprezentant", group: "Reprezentant", personTypes: ["juridica"], inputType: "text", placeholder: "ex. RX" },
  { key: "rep_numar_document", label: "Număr reprezentant", group: "Reprezentant", personTypes: ["juridica"], inputType: "text", placeholder: "ex. 123456", aliases: ["rep_numar"] },
  { key: "rep_data_emiterii", label: "Data emiterii reprezentant", group: "Reprezentant", personTypes: ["juridica"], inputType: "date" },
  { key: "rep_data_expirarii", label: "Data expirării reprezentant", group: "Reprezentant", personTypes: ["juridica"], inputType: "date" },
  { key: "rep_emitent", label: "Emitent reprezentant", group: "Reprezentant", personTypes: ["juridica"], inputType: "text", placeholder: "ex. SPCEP Sector 1" },
  { key: "rep_cetatenie", label: "Cetățenie reprezentant", group: "Reprezentant", personTypes: ["juridica"], inputType: "select_country" },
  { key: "rep_data_nasterii", label: "Data naștere reprezentant", group: "Reprezentant", personTypes: ["juridica"], inputType: "date", aliases: ["rep_data_nastere"] },
  { key: "rep_locul_nasterii", label: "Locul nașterii reprezentant", group: "Reprezentant", personTypes: ["juridica"], inputType: "text", placeholder: "ex. București" },
];

export const ALL_CONTRACT_PLACEHOLDER_FIELDS: ContractPlaceholderFieldDef[] = (() => {
  const byKey = new Map<string, ContractPlaceholderFieldDef>();
  for (const def of [
    ...CONTRACT_GLOBAL_PLACEHOLDER_FIELDS,
    ...CONTRACT_PLACEHOLDER_FIELDS_PF,
    ...CONTRACT_PLACEHOLDER_FIELDS_PJ,
  ]) {
    if (!byKey.has(def.key)) {
      byKey.set(def.key, def);
    }
  }
  return Array.from(byKey.values());
})();

const CANONICAL_BRACKET_FIELD_MAP: Map<string, ContractPlaceholderFieldDef> = (() => {
  const map = new Map<string, ContractPlaceholderFieldDef>();
  for (const def of ALL_CONTRACT_PLACEHOLDER_FIELDS) {
    map.set(def.key.toLowerCase(), def);
  }
  return map;
})();

const FIELD_LOOKUP_MAP: Map<string, ContractPlaceholderFieldDef> = (() => {
  const map = new Map<string, ContractPlaceholderFieldDef>();
  for (const def of [...ALL_CONTRACT_PLACEHOLDER_FIELDS, ...LEGACY_ADDRESS_PLACEHOLDER_FIELDS]) {
    map.set(def.key, def);
    for (const alias of def.aliases || []) {
      map.set(alias, def);
    }
  }
  return map;
})();

export function getPlaceholderFieldsForPersonType(
  personType: ContractPersonType
): ContractPlaceholderFieldDef[] {
  return personType === "juridica"
    ? CONTRACT_PLACEHOLDER_FIELDS_PJ
    : CONTRACT_PLACEHOLDER_FIELDS_PF;
}

export function formatSignaturePlaceholder(
  signerIndex: SignerSlotIndex,
  isCurrentAgent?: boolean
): string {
  if (signerIndex === 1 && isCurrentAgent) {
    return "[semnatura_agent1]";
  }
  return `[signature${signerIndex}]`;
}

export function formatBracketPlaceholder(
  fieldKey: string,
  signerIndex: SignerSlotIndex,
  isGlobal?: boolean
): string {
  if (isGlobal) {
    return `[${fieldKey}]`;
  }
  return `[${fieldKey}${signerIndex}]`;
}

export interface ContractSignatureField {
  id: string;
  signerIndex: SignerSlotIndex;
  label: string;
  /** 1-based page number */
  pageNumber: number;
  /** Normalized 0..1 coordinates relative to A4 page width/height */
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
}

export interface ContractCreatorAudit {
  creatorUid?: string;
  creatorName?: string;
  creatorEmail?: string;
  creatorPhone?: string;
  creatorRole?: string;
  agencyName?: string;
  templateCode?: string;
  templateName?: string;
  createdAt?: string;
  createdAtUtc?: string;
  ipAddress?: string;
  userAgent?: string;
  platform?: string;
  systemHost?: string;
}

export interface ContractTemplate {
  id?: string;
  tenantId?: string;
  templateCode: string;
  name: string;
  documentType: string;
  fileName: string;
  blocks: ContractBlock[];
  detectedVariables: string[];
  signatureFields: ContractSignatureField[];
  signerPersonTypes?: Record<number, ContractPersonType>;
  /** Saved human-readable signer role labels (eticheta semnatar) per slot 1..5 */
  signerLabels?: Record<number, string>;
  /** When true, Persoana 1 uses the current logged-in agent's information and gets a separate signing link */
  signer1IsCurrentAgent?: boolean;
  /** Per-signer flag indicating whether that signatory slot uses the current logged-in user */
  signerIsCurrentUser?: Record<number, boolean>;
  /** Agency roles allowed to see this template in Operational > Documente > Șabloane. Empty/undefined means visible to all roles. */
  visibleRoles?: UserRole[];
  /** Token keys (without brackets, e.g. "denumire1") explicitly marked optional by the template creator */
  optionalVariables?: string[];
  pageCount: number;
  createdBy?: string;
  createdAt?: any;
  updatedAt?: any;
}

export function isContractTemplateVisibleToRole(
  template: Pick<ContractTemplate, "visibleRoles">,
  role?: string | null
): boolean {
  if (!Array.isArray(template.visibleRoles) || template.visibleRoles.length === 0) {
    return true;
  }
  const normalizedRole = normalizeUserRole(role);
  return template.visibleRoles.includes(normalizedRole);
}

export type GeneratedContractStatus = "Draft" | "Trimis" | "Parțial semnat" | "Semnat";

export function getContractSigningProgress(
  contract: Pick<GeneratedContract, "status" | "signers">
): {
  signedCount: number;
  totalCount: number;
  category: GeneratedContractStatus;
  displayLabel: string;
} {
  const signers = Array.isArray(contract.signers) ? contract.signers : [];
  const totalCount = signers.length;

  if (contract.status === "Draft") {
    return {
      signedCount: 0,
      totalCount,
      category: "Draft",
      displayLabel: "Draft",
    };
  }

  const rawSignedCount = signers.filter((s) => s.status === "signed").length;
  const signedCount =
    rawSignedCount > 0
      ? rawSignedCount
      : contract.status === "Semnat" && totalCount > 0
      ? totalCount
      : 0;

  if (totalCount === 0) {
    const category: GeneratedContractStatus =
      contract.status === "Semnat" ? "Semnat" : "Trimis";
    return {
      signedCount: 0,
      totalCount: 0,
      category,
      displayLabel: category,
    };
  }

  if (signedCount === 0) {
    return {
      signedCount: 0,
      totalCount,
      category: "Trimis",
      displayLabel: "Trimis",
    };
  }

  if (signedCount >= totalCount) {
    return {
      signedCount: totalCount,
      totalCount,
      category: "Semnat",
      displayLabel: `Semnat ${totalCount}/${totalCount}`,
    };
  }

  return {
    signedCount,
    totalCount,
    category: "Parțial semnat",
    displayLabel: `Semnat ${signedCount}/${totalCount}`,
  };
}

export type ContractSignerMode = "contact" | "manual" | "client_fills";

export interface ContractSigner {
  signerIndex: SignerSlotIndex;
  label: string;
  personType?: ContractPersonType;
  mode: ContractSignerMode;
  isCurrentAgent?: boolean;
  agentDisplayId?: string;
  contactId?: string;
  contactDisplayId?: string;
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string;
  email?: string;
  cnp?: string;
  serieCi?: string;
  numarCi?: string;
  address?: string;
  prefilledFieldValues?: Record<string, string>;
  submittedFieldValues?: Record<string, string>;
  token: string;
  status: "pending" | "signed";
  signedAt?: string;
  signedAtUtc?: string;
  ipAddress?: string;
  userAgent?: string;
  documentHash?: string;
  shortHash?: string;
  signatureDataUrl?: string;
  acceptedTerms?: boolean;
}

export interface GeneratedContract {
  id?: string;
  tenantId?: string;
  contractCode: string;
  templateId: string;
  templateCode: string;
  templateName: string;
  documentType: string;
  status: GeneratedContractStatus;
  signers: ContractSigner[];
  renderedBlocks: ContractBlock[];
  signatureFields: ContractSignatureField[];
  optionalVariables?: string[];
  pageCount: number;
  price?: string;
  propertyAddress?: string;
  agentId?: string;
  agentDisplayId?: string;
  agentName?: string;
  agentPhone?: string;
  agencyName?: string;
  creatorAudit?: ContractCreatorAudit;
  documentHash?: string;
  shortHash?: string;
  signedAt?: string;
  signedAtUtc?: string;
  createdBy?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface PublicSigningSession {
  token: string;
  tenantId: string;
  contractId: string;
  contractCode: string;
  templateName: string;
  documentType: string;
  signerIndex: SignerSlotIndex;
  signerLabel: string;
  signerName: string;
  signerPhone?: string;
  signerPersonType?: ContractPersonType;
  signerMode?: ContractSignerMode;
  isCurrentAgent?: boolean;
  agentDisplayId?: string;
  contactDisplayId?: string;
  prefilledFieldValues?: Record<string, string>;
  submittedFieldValues?: Record<string, string>;
  agentName?: string;
  agentPhone?: string;
  agencyName?: string;
  agencyPrimaryColor?: string;
  agencyAccentColor?: string;
  creatorAudit?: ContractCreatorAudit;
  status: "pending" | "signed";
  renderedBlocks: ContractBlock[];
  signatureFields: ContractSignatureField[];
  optionalVariables?: string[];
  allSignersSummary: Array<{
    signerIndex: SignerSlotIndex;
    label: string;
    fullName: string;
    isCurrentAgent?: boolean;
    agentDisplayId?: string;
    contactDisplayId?: string;
    status: "pending" | "signed";
    signedAt?: string;
    signedAtUtc?: string;
    ipAddress?: string;
    userAgent?: string;
    signatureDataUrl?: string;
  }>;
  pageCount: number;
  signedAt?: string;
  signedAtUtc?: string;
  ipAddress?: string;
  userAgent?: string;
  documentHash?: string;
  shortHash?: string;
  signatureDataUrl?: string;
  acceptedTerms?: boolean;
  createdAt: string;
  updatedAt: string;
}

export const CONTRACT_DOCUMENT_TYPES = [
  "Acord",
  "Act adițional",
  "Anexă",
  "Angajament",
  "Antecontract",
  "Confirmare",
  "Contract",
  "Convenție",
  "Declarație",
  "Notificare",
  "Ofertă",
  "Proces-verbal",
] as const;

export const SIGNER_SLOT_COLORS: Record<
  SignerSlotIndex,
  { border: string; bg: string; badge: string; text: string; hex: string; bg15: string }
> = {
  1: {
    border: "border-[#15803D]",
    bg: "bg-[#15803D]/15",
    badge: "bg-[#15803D] text-white",
    text: "text-[#15803D]",
    hex: "#15803D",
    bg15: "rgba(21, 128, 61, 0.15)",
  },
  2: {
    border: "border-[#C2410C]",
    bg: "bg-[#C2410C]/15",
    badge: "bg-[#C2410C] text-white",
    text: "text-[#C2410C]",
    hex: "#C2410C",
    bg15: "rgba(194, 65, 12, 0.15)",
  },
  3: {
    border: "border-[#7E22CE]",
    bg: "bg-[#7E22CE]/15",
    badge: "bg-[#7E22CE] text-white",
    text: "text-[#7E22CE]",
    hex: "#7E22CE",
    bg15: "rgba(126, 34, 206, 0.15)",
  },
  4: {
    border: "border-[#A21CAF]",
    bg: "bg-[#A21CAF]/15",
    badge: "bg-[#A21CAF] text-white",
    text: "text-[#A21CAF]",
    hex: "#A21CAF",
    bg15: "rgba(162, 28, 175, 0.15)",
  },
  5: {
    border: "border-[#0F766E]",
    bg: "bg-[#0F766E]/15",
    badge: "bg-[#0F766E] text-white",
    text: "text-[#0F766E]",
    hex: "#0F766E",
    bg15: "rgba(15, 118, 110, 0.15)",
  },
};

function normalizeKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export const BRACKET_TOKEN_REGEX = /\[([a-zA-Z_]+)([1-5])(\*)?\]/g;

export function parseSingleBracketToken(rawToken: string): ParsedBracketPlaceholder | null {
  const m = rawToken.match(/^\[([a-zA-Z_]+)([1-5])(\*)?\]$/);
  if (!m) return null;

  const rawBase = m[1].toLowerCase();
  const signerIndex = Number(m[2]) as SignerSlotIndex;
  const isRequired = Boolean(m[3]);

  if (rawBase === "signature") {
    if (isRequired) return null;
    return {
      rawToken,
      tokenKey: `signature${signerIndex}`,
      fieldKey: "signature",
      signerIndex,
      isSignature: true,
    };
  }

  if (rawBase === "semnatura_agent") {
    if (isRequired || signerIndex !== 1) return null;
    return {
      rawToken,
      tokenKey: "semnatura_agent1",
      fieldKey: "signature",
      signerIndex: 1,
      isSignature: true,
    };
  }

  const def = CANONICAL_BRACKET_FIELD_MAP.get(rawBase);
  if (!def) return null;

  return {
    rawToken,
    tokenKey: `${def.key}${signerIndex}`,
    fieldKey: def.key,
    signerIndex,
    isSignature: false,
    isRequired,
    def,
  };
}

export function parseBracketPlaceholders(blocks: ContractBlock[]): ParsedBracketPlaceholder[] {
  const found: ParsedBracketPlaceholder[] = [];
  for (const block of blocks || []) {
    const text = block.text || "";
    let match: RegExpExecArray | null;
    BRACKET_TOKEN_REGEX.lastIndex = 0;
    while ((match = BRACKET_TOKEN_REGEX.exec(text)) !== null) {
      const parsed = parseSingleBracketToken(match[0]);
      if (parsed) {
        found.push(parsed);
      }
    }
  }
  return found;
}

const MUSTACHE_TOKEN_REGEX = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

const MUSTACHE_SYSTEM_KEYS = new Set([
  "data",
  "data_contract",
  "data_curenta",
  "id",
  "nr_contract",
  "numar_contract",
  "agent",
  "nume_agent",
  "telefon_agent",
  "agentie",
  "nume_agentie",
]);

interface ParsedMustacheField {
  rawKey: string;
  normalizedKey: string;
  tokenKey: string;
  fieldKey: string;
  signerIndex: SignerSlotIndex;
  label: string;
  group: string;
  inputType: ContractPlaceholderInputType;
  placeholder?: string;
}

const MUSTACHE_FIELD_DEFINITIONS: Record<
  string,
  { fieldKey: string; label: string; group: string; inputType: ContractPlaceholderInputType; placeholder?: string }
> = {
  nume: { fieldKey: "name", label: "Nume complet", group: "Date de bază", inputType: "text", placeholder: "ex. Popescu Andrei" },
  nume_familie: { fieldKey: "name", label: "Nume", group: "Date de bază", inputType: "text", placeholder: "ex. Popescu" },
  prenume: { fieldKey: "prenume", label: "Prenume", group: "Date de bază", inputType: "text", placeholder: "ex. Andrei" },
  nume_complet: { fieldKey: "name", label: "Nume complet", group: "Date de bază", inputType: "text", placeholder: "ex. Popescu Andrei" },
  nume_prenume: { fieldKey: "name", label: "Nume și prenume", group: "Date de bază", inputType: "text", placeholder: "ex. Popescu Andrei" },
  beneficiar: { fieldKey: "name", label: "Nume beneficiar", group: "Date de bază", inputType: "text", placeholder: "ex. Popescu Andrei" },
  client: { fieldKey: "name", label: "Nume client", group: "Date de bază", inputType: "text", placeholder: "ex. Popescu Andrei" },
  semnatar: { fieldKey: "name", label: "Nume semnatar", group: "Date de bază", inputType: "text", placeholder: "ex. Popescu Andrei" },
  telefon: { fieldKey: "telefon", label: "Telefon", group: "Date de bază", inputType: "tel", placeholder: "07xx xxx xxx" },
  email: { fieldKey: "email", label: "Email", group: "Date de bază", inputType: "email", placeholder: "ex. nume@exemplu.ro" },
  cnp: { fieldKey: "cnp", label: "CNP", group: "Document identitate", inputType: "text", placeholder: "13 cifre" },
  serie: { fieldKey: "serie", label: "Serie CI", group: "Document identitate", inputType: "text", placeholder: "ex. RX" },
  serie_ci: { fieldKey: "serie", label: "Serie CI", group: "Document identitate", inputType: "text", placeholder: "ex. RX" },
  numar_ci: { fieldKey: "numar_document", label: "Număr CI", group: "Document identitate", inputType: "text", placeholder: "ex. 123456" },
  nr_ci: { fieldKey: "numar_document", label: "Număr CI", group: "Document identitate", inputType: "text", placeholder: "ex. 123456" },
  serie_nr_ci: { fieldKey: "serie_nr_ci", label: "Serie și număr CI", group: "Document identitate", inputType: "text", placeholder: "ex. RX 123456" },
  ci: { fieldKey: "serie_nr_ci", label: "Serie și număr CI", group: "Document identitate", inputType: "text", placeholder: "ex. RX 123456" },
  adresa: { fieldKey: "rezidenta", label: "Rezidență", group: "Date de bază", inputType: "text", placeholder: "Str., nr., bl., sc., ap., localitate, județ" },
  domiciliu: { fieldKey: "rezidenta", label: "Rezidență", group: "Date de bază", inputType: "text", placeholder: "Str., nr., bl., sc., ap., localitate, județ" },
};

function parseMustacheKey(rawKey: string): ParsedMustacheField | null {
  const norm = normalizeKey(rawKey).replace(/[^a-z0-9_]/g, "_");
  if (!norm || MUSTACHE_SYSTEM_KEYS.has(norm)) return null;

  let base = norm;
  let signerNum = 1;
  const indexedMatch = norm.match(/^(.+?)_([1-5])$/);
  if (indexedMatch) {
    base = indexedMatch[1];
    signerNum = Number(indexedMatch[2]);
  }
  const signerIndex = signerNum as SignerSlotIndex;

  const known = MUSTACHE_FIELD_DEFINITIONS[base];
  if (known) {
    return {
      rawKey,
      normalizedKey: norm,
      tokenKey: `mustache_${norm}`,
      fieldKey: known.fieldKey,
      signerIndex,
      label: known.label,
      group: known.group,
      inputType: known.inputType,
      placeholder: known.placeholder,
    };
  }

  const fromFieldMap = FIELD_LOOKUP_MAP.get(base);
  if (fromFieldMap) {
    return {
      rawKey,
      normalizedKey: norm,
      tokenKey: `mustache_${norm}`,
      fieldKey: fromFieldMap.key,
      signerIndex,
      label: fromFieldMap.label,
      group: fromFieldMap.group,
      inputType: fromFieldMap.inputType,
      placeholder: fromFieldMap.placeholder,
    };
  }

  const prettyLabel = base
    .replace(/[_.-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());

  return {
    rawKey,
    normalizedKey: norm,
    tokenKey: `mustache_${norm}`,
    fieldKey: base,
    signerIndex,
    label: prettyLabel,
    group: "Date contract",
    inputType: "text",
  };
}

export function getRequestedDataFieldsForSigner(
  blocks: ContractBlock[],
  signerIndex: SignerSlotIndex,
  options?: { isCurrentAgent?: boolean; optionalVariables?: string[] }
): RequestedSignerField[] {
  // When Persoana 1 is the current agent, only property data fields (pret_proprietate1, adresa_proprietate1)
  // are usable as data fields for slot 1 (in addition to [semnatura_agent1])
  const isCurrentAgentSlot = signerIndex === 1 && Boolean(options?.isCurrentAgent);
  const optionalSet = new Set(
    (options?.optionalVariables || []).map((k) => String(k || "").trim().toLowerCase())
  );
  const parsed = parseBracketPlaceholders(blocks);
  const requiredByAsterisk = new Set<string>();
  for (const item of parsed) {
    if (!item.isSignature && !item.isGlobal && item.signerIndex === signerIndex && item.isRequired) {
      requiredByAsterisk.add(item.tokenKey.toLowerCase());
    }
  }
  const seen = new Set<string>();
  const out: RequestedSignerField[] = [];
  for (const item of parsed) {
    if (item.isSignature || item.isGlobal || !item.def) continue;
    if (item.signerIndex !== signerIndex) continue;
    if (isCurrentAgentSlot && !CONTRACT_PROPERTY_PLACEHOLDER_KEYS.has(item.fieldKey)) continue;
    if (seen.has(item.tokenKey)) continue;
    seen.add(item.tokenKey);
    out.push({
      tokenKey: item.tokenKey,
      fieldKey: item.fieldKey,
      signerIndex: item.signerIndex,
      label: item.def.label,
      group: item.def.group,
      inputType: item.def.inputType,
      placeholder: item.def.placeholder,
      required: requiredByAsterisk.has(item.tokenKey.toLowerCase()),
    });
  }

  // Also detect any remaining {{mustache}} data tags for this signer
  for (const block of blocks || []) {
    const text = block.text || "";
    let match: RegExpExecArray | null;
    MUSTACHE_TOKEN_REGEX.lastIndex = 0;
    while ((match = MUSTACHE_TOKEN_REGEX.exec(text)) !== null) {
      if (!match[1]) continue;
      const mField = parseMustacheKey(match[1]);
      if (!mField || mField.signerIndex !== signerIndex) continue;
      if (isCurrentAgentSlot && !CONTRACT_PROPERTY_PLACEHOLDER_KEYS.has(mField.fieldKey)) continue;
      if (seen.has(mField.tokenKey)) continue;
      seen.add(mField.tokenKey);
      out.push({
        tokenKey: mField.tokenKey,
        fieldKey: mField.fieldKey,
        signerIndex: mField.signerIndex,
        label: mField.label,
        group: mField.group,
        inputType: mField.inputType,
        placeholder: mField.placeholder,
        required: !optionalSet.has(mField.tokenKey.toLowerCase()),
      });
    }
  }

  return out;
}

export function deriveSignerNameFromFieldValues(
  values: Record<string, string> | undefined,
  signerIndex: SignerSlotIndex,
  fallback: string
): string {
  if (!values) return fallback;
  const company = values[`denumire${signerIndex}`]?.trim() || values[`mustache_denumire_${signerIndex}`]?.trim();
  if (company) return company;

  const lastName = values[`name${signerIndex}`]?.trim() || "";
  const firstName = values[`prenume${signerIndex}`]?.trim() || "";
  if (lastName || firstName) {
    return `${lastName} ${firstName}`.trim();
  }

  const mustacheCandidates =
    signerIndex === 1
      ? [
          values["mustache_nume_complet"],
          values["mustache_nume_prenume"],
          values["mustache_nume"],
          values["mustache_beneficiar"],
          values["mustache_client"],
        ]
      : [
          values[`mustache_nume_complet_${signerIndex}`],
          values[`mustache_nume_${signerIndex}`],
          values[`mustache_semnatar_${signerIndex}`],
        ];
  for (const c of mustacheCandidates) {
    if (c && c.trim()) return c.trim();
  }
  return fallback;
}

export function hasSignatureForSlot(
  blocks: ContractBlock[],
  signatureFields: ContractSignatureField[] | undefined,
  slot: SignerSlotIndex,
  options?: { signer1IsCurrentAgent?: boolean }
): boolean {
  if ((signatureFields || []).some((f) => f.signerIndex === slot)) {
    return true;
  }
  return parseBracketPlaceholders(blocks).some((p) => {
    if (!p.isSignature || p.signerIndex !== slot) return false;
    if (slot === 1 && options?.signer1IsCurrentAgent) {
      return p.tokenKey === "semnatura_agent1";
    }
    return true;
  });
}

export function getRequiredSignerSlotsFromTemplate(
  blocks: ContractBlock[],
  signatureFields: ContractSignatureField[] | undefined
): SignerSlotIndex[] {
  const slots = new Set<SignerSlotIndex>();
  for (const f of signatureFields || []) {
    if (f.signerIndex >= 1 && f.signerIndex <= 5) {
      slots.add(f.signerIndex);
    }
  }
  for (const p of parseBracketPlaceholders(blocks)) {
    if (p.isGlobal) continue;
    slots.add(p.signerIndex);
  }
  for (const block of blocks || []) {
    const text = block.text || "";
    let match: RegExpExecArray | null;
    MUSTACHE_TOKEN_REGEX.lastIndex = 0;
    while ((match = MUSTACHE_TOKEN_REGEX.exec(text)) !== null) {
      if (!match[1]) continue;
      const mField = parseMustacheKey(match[1]);
      if (mField) {
        slots.add(mField.signerIndex);
      }
    }
  }
  if (slots.size === 0) {
    slots.add(1);
  }
  return Array.from(slots).sort((a, b) => a - b);
}

const PJ_ONLY_FIELD_KEYS = new Set<string>(
  CONTRACT_PLACEHOLDER_FIELDS_PJ.filter(
    (f) => f.personTypes.length === 1 && f.personTypes[0] === "juridica"
  ).map((f) => f.key)
);

export interface DetectedTemplatePersonsConfig {
  enabledSigners: SignerSlotIndex[];
  signer1IsCurrentAgent: boolean;
  signerPersonTypes: Record<SignerSlotIndex, ContractPersonType>;
  signerLabels: Record<SignerSlotIndex, string>;
}

/**
 * Inspects a template's content blocks, signature fields, and persisted signer metadata
 * to auto-detect and populate every person present in the contract (including current agent
 * and other persons, their PF/PJ type, and their signer label).
 */
export function detectTemplatePersonsConfig(
  template: Pick<
    ContractTemplate,
    "blocks" | "signatureFields" | "signerPersonTypes" | "signerLabels" | "signer1IsCurrentAgent"
  >,
  defaultLabels?: Partial<Record<SignerSlotIndex, string>>
): DetectedTemplatePersonsConfig {
  const blocks = template.blocks || [];
  const signatureFields = template.signatureFields || [];
  const parsedBracket = parseBracketPlaceholders(blocks);

  const slots = new Set<SignerSlotIndex>();
  for (const slot of getRequiredSignerSlotsFromTemplate(blocks, signatureFields)) {
    slots.add(slot);
  }

  for (const rawKey of Object.keys(template.signerPersonTypes || {})) {
    const num = Number(rawKey);
    if (num >= 1 && num <= 5) {
      slots.add(num as SignerSlotIndex);
    }
  }
  for (const rawKey of Object.keys(template.signerLabels || {})) {
    const num = Number(rawKey);
    const val = template.signerLabels?.[num];
    if (num >= 1 && num <= 5 && typeof val === "string" && val.trim() !== "") {
      slots.add(num as SignerSlotIndex);
    }
  }

  const hasAgentSignatureToken = parsedBracket.some(
    (p) => p.isSignature && p.tokenKey === "semnatura_agent1"
  );
  const slot1LabelHint =
    template.signerLabels?.[1] ||
    signatureFields.find((f) => f.signerIndex === 1)?.label ||
    "";
  const hasSlot1NonSigDataTokens = parsedBracket.some(
    (p) =>
      !p.isGlobal &&
      !p.isSignature &&
      p.signerIndex === 1 &&
      !CONTRACT_PROPERTY_PLACEHOLDER_KEYS.has(p.fieldKey)
  );
  const labelIndicatesAgent =
    !hasSlot1NonSigDataTokens && /\bagent\b/i.test(slot1LabelHint);

  const signer1IsCurrentAgent = Boolean(
    template.signer1IsCurrentAgent || hasAgentSignatureToken || labelIndicatesAgent
  );
  if (signer1IsCurrentAgent) {
    slots.add(1);
  }

  if (slots.size === 0) {
    slots.add(1);
  }
  const enabledSigners = Array.from(slots).sort((a, b) => a - b);

  const signerPersonTypes: Record<SignerSlotIndex, ContractPersonType> = {
    1: "fizica",
    2: "fizica",
    3: "fizica",
    4: "fizica",
    5: "fizica",
  };
  for (const slot of [1, 2, 3, 4, 5] as SignerSlotIndex[]) {
    const savedType = template.signerPersonTypes?.[slot];
    if (savedType === "fizica" || savedType === "juridica") {
      signerPersonTypes[slot] = savedType;
    } else if (
      parsedBracket.some(
        (p) => !p.isGlobal && !p.isSignature && p.signerIndex === slot && PJ_ONLY_FIELD_KEYS.has(p.fieldKey)
      )
    ) {
      signerPersonTypes[slot] = "juridica";
    }
  }

  const fallbackDefaults: Record<SignerSlotIndex, string> = {
    1: defaultLabels?.[1] || "Beneficiar 1",
    2: defaultLabels?.[2] || "Beneficiar 2",
    3: defaultLabels?.[3] || "Semnatar 3",
    4: defaultLabels?.[4] || "Semnatar 4",
    5: defaultLabels?.[5] || "Semnatar 5",
  };

  const signerLabels: Record<SignerSlotIndex, string> = { ...fallbackDefaults };
  for (const f of signatureFields) {
    if (f.signerIndex >= 1 && f.signerIndex <= 5 && f.label?.trim()) {
      signerLabels[f.signerIndex] = f.label.trim();
    }
  }
  for (const slot of [1, 2, 3, 4, 5] as SignerSlotIndex[]) {
    const savedLabel = template.signerLabels?.[slot];
    if (typeof savedLabel === "string" && savedLabel.trim() !== "") {
      signerLabels[slot] = savedLabel.trim();
    }
  }
  if (signer1IsCurrentAgent && (!signerLabels[1] || signerLabels[1] === fallbackDefaults[1])) {
    signerLabels[1] = "Agent";
  }

  return {
    enabledSigners,
    signer1IsCurrentAgent,
    signerPersonTypes,
    signerLabels,
  };
}

export function templateUsesGlobalField(
  blocks: ContractBlock[],
  fieldKey: string
): boolean {
  const rawTarget = normalizeKey(fieldKey);
  const resolvedDef = FIELD_LOOKUP_MAP.get(rawTarget);
  const canonicalKey = resolvedDef?.key || rawTarget;
  const acceptedKeys = new Set<string>([
    canonicalKey,
    rawTarget,
    ...(resolvedDef?.aliases || []).map((a) => normalizeKey(a)),
  ]);

  if (
    parseBracketPlaceholders(blocks).some(
      (p) => p.isGlobal && (p.fieldKey === canonicalKey || acceptedKeys.has(normalizeKey(p.fieldKey)))
    )
  ) {
    return true;
  }
  const mustacheRegex = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
  for (const block of blocks || []) {
    let m: RegExpExecArray | null;
    mustacheRegex.lastIndex = 0;
    while ((m = mustacheRegex.exec(block.text || "")) !== null) {
      const norm = normalizeKey(m[1] || "");
      if (acceptedKeys.has(norm)) {
        return true;
      }
    }
  }
  return false;
}

export function getRequestedGlobalFields(
  blocks: ContractBlock[]
): Array<ContractPlaceholderFieldDef & { required: boolean }> {
  const parsed = parseBracketPlaceholders(blocks);
  return CONTRACT_GLOBAL_PLACEHOLDER_FIELDS.filter((def) =>
    templateUsesGlobalField(blocks, def.key)
  ).map((def) => {
    const acceptedKeys = new Set<string>([
      def.key,
      ...(def.aliases || []).map((a) => normalizeKey(a)),
    ]);
    const hasAsterisk = parsed.some(
      (p) =>
        p.isGlobal &&
        p.isRequired === true &&
        (p.fieldKey === def.key || acceptedKeys.has(normalizeKey(p.fieldKey)))
    );
    return {
      ...def,
      required: hasAsterisk,
    };
  });
}

export function applyBracketPlaceholders(
  blocks: ContractBlock[],
  values: Record<string, string> | undefined,
  options?: { clearKeys?: Iterable<string> }
): ContractBlock[] {
  const clearSet = new Set<string>();
  if (options?.clearKeys) {
    for (const key of options.clearKeys) {
      const clean = String(key || "").trim().toLowerCase();
      if (clean) clearSet.add(clean);
    }
  }
  if ((!values || Object.keys(values).length === 0) && clearSet.size === 0) return blocks;

  const replaceInText = (input: string): string => {
    let result = input.replace(BRACKET_TOKEN_REGEX, (raw) => {
      const parsed = parseSingleBracketToken(raw);
      if (!parsed || parsed.isSignature) return raw;
      const val = values?.[parsed.tokenKey];
      if (typeof val === "string" && val.trim() !== "") {
        return val.trim();
      }
      if (clearSet.has(parsed.tokenKey.toLowerCase())) {
        return "";
      }
      return raw;
    });

    result = result.replace(MUSTACHE_TOKEN_REGEX, (raw, key: string) => {
      const norm = normalizeKey(key).replace(/[^a-z0-9_]/g, "_");
      const tokenKey = `mustache_${norm}`;
      const val = values?.[tokenKey];
      if (typeof val === "string" && val.trim() !== "") {
        return val.trim();
      }
      if (clearSet.has(tokenKey.toLowerCase())) {
        return "";
      }
      return raw;
    });

    return result;
  };

  return (blocks || []).map((block) => {
    if (block.type === "table" && block.tableData && Array.isArray(block.tableData.rows)) {
      const nextRows = block.tableData.rows.map((row) => ({
        cells: (row.cells || []).map((cell) => ({
          ...cell,
          text: replaceInText(cell.text || ""),
          ...(Array.isArray(cell.runs) && cell.runs.length > 0
            ? {
                runs: cell.runs.map((r) => ({
                  ...r,
                  text: replaceInText(r.text || ""),
                })),
              }
            : {}),
        })),
      }));
      const combinedText = nextRows
        .map((r) => r.cells.map((c) => c.text).join(" | "))
        .join("\n");
      return {
        ...block,
        text: combinedText,
        tableData: {
          bordered: Boolean(block.tableData.bordered),
          rows: nextRows,
        },
      };
    }

    return {
      ...block,
      text: replaceInText(block.text || ""),
      ...(Array.isArray(block.runs) && block.runs.length > 0
        ? {
            runs: block.runs.map((r) => ({
              ...r,
              text: replaceInText(r.text || ""),
            })),
          }
        : {}),
    };
  });
}

export function extractVariablesFromBlocks(
  blocks: ContractBlock[],
  options?: { signer1IsCurrentAgent?: boolean }
): string[] {
  const found = new Set<string>();
  const mustacheRegex = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
  for (const block of blocks || []) {
    let match: RegExpExecArray | null;
    while ((match = mustacheRegex.exec(block.text || "")) !== null) {
      if (match[1]) {
        found.add(match[1].trim());
      }
    }
  }
  for (const p of parseBracketPlaceholders(blocks)) {
    if (options?.signer1IsCurrentAgent && !p.isGlobal && p.signerIndex === 1) {
      if (p.tokenKey !== "semnatura_agent1" && !CONTRACT_PROPERTY_PLACEHOLDER_KEYS.has(p.fieldKey)) {
        continue;
      }
    }
    found.add(`[${p.tokenKey}]`);
  }
  return Array.from(found);
}

export interface TemplateDynamicFieldSummary {
  tokenKey: string;
  displayToken: string;
  label: string;
  signerIndex?: SignerSlotIndex;
  isGlobal?: boolean;
}

/**
 * Computes the exact list of unique dynamic data fields used in a template's blocks
 * (global fields + per-signer data fields, excluding signature boxes and non-signature
 * tags for slot 1 when Persoana 1 is the current agent).
 */
export function getTemplateDynamicFields(
  template: Pick<ContractTemplate, "blocks" | "signatureFields" | "signer1IsCurrentAgent">
): TemplateDynamicFieldSummary[] {
  const blocks = template.blocks || [];
  const seen = new Set<string>();
  const out: TemplateDynamicFieldSummary[] = [];

  for (const gf of getRequestedGlobalFields(blocks)) {
    const key = `global:${gf.key}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      tokenKey: gf.key,
      displayToken: `[${gf.key}]`,
      label: gf.label,
      isGlobal: true,
    });
  }

  const slots = getRequiredSignerSlotsFromTemplate(blocks, template.signatureFields);
  for (const slot of slots) {
    const isCurrentAgent = slot === 1 && Boolean(template.signer1IsCurrentAgent);
    const fields = getRequestedDataFieldsForSigner(blocks, slot, { isCurrentAgent });
    for (const f of fields) {
      if (seen.has(f.tokenKey)) continue;
      seen.add(f.tokenKey);
      const displayToken = f.tokenKey.startsWith("mustache_")
        ? `{{${f.tokenKey.slice("mustache_".length)}}}`
        : `[${f.tokenKey}]`;
      out.push({
        tokenKey: f.tokenKey,
        displayToken,
        label: f.label,
        signerIndex: slot,
      });
    }
  }

  return out;
}

export function formatRoDateTime(dateInput?: string | Date | number | null): string {
  if (!dateInput) return "-";
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "-";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatRoDateOnly(dateInput?: string | Date | number | null): string {
  const d = dateInput ? (dateInput instanceof Date ? dateInput : new Date(dateInput)) : new Date();
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

export function buildVariableMap(
  signers: ContractSigner[],
  meta?: {
    contractCode?: string;
    agentName?: string;
    agentPhone?: string;
    agencyName?: string;
    price?: string;
    propertyAddress?: string;
  }
): Record<string, string> {
  const map: Record<string, string> = {};
  const today = formatRoDateOnly(new Date());
  map["data"] = today;
  map["data_contract"] = today;
  map["data_curenta"] = today;
  if (meta?.contractCode) {
    map["id"] = meta.contractCode;
    map["nr_contract"] = meta.contractCode;
    map["numar_contract"] = meta.contractCode;
  }
  if (meta?.agentName) {
    map["agent"] = meta.agentName;
    map["nume_agent"] = meta.agentName;
  }
  if (meta?.agentPhone) {
    map["telefon_agent"] = meta.agentPhone;
  }
  if (meta?.agencyName) {
    map["agentie"] = meta.agencyName;
    map["nume_agentie"] = meta.agencyName;
  }
  if (meta?.price) {
    map["pret_proprietate"] = meta.price;
    map["price"] = meta.price;
    map["pret"] = meta.price;
  }
  if (meta?.propertyAddress) {
    map["adresa_proprietate"] = meta.propertyAddress;
    map["adresa_imobil"] = meta.propertyAddress;
  }

  const primary = signers[0];
  if (primary && primary.mode !== "client_fills" && !primary.isCurrentAgent) {
    const fullName = primary.fullName || `${primary.lastName} ${primary.firstName}`.trim();
    const serieNr = [primary.serieCi, primary.numarCi].filter(Boolean).join(" ").trim();
    map["nume"] = fullName || primary.lastName || "";
    map["nume_familie"] = primary.lastName || "";
    map["prenume"] = primary.firstName || "";
    map["nume_complet"] = fullName;
    map["nume_prenume"] = fullName;
    map["beneficiar"] = fullName;
    map["client"] = fullName;
    map["telefon"] = primary.phone || "";
    map["email"] = primary.email || "";
    map["cnp"] = primary.cnp || "";
    map["serie"] = primary.serieCi || "";
    map["serie_ci"] = primary.serieCi || "";
    map["numar_ci"] = primary.numarCi || "";
    map["nr_ci"] = primary.numarCi || "";
    map["serie_nr_ci"] = serieNr;
    map["ci"] = serieNr;
    map["adresa"] = primary.address || "";
    map["domiciliu"] = primary.address || "";
  }

  for (const s of signers) {
    if (s.mode === "client_fills" || s.isCurrentAgent) continue;
    const idx = s.signerIndex;
    const fullName = s.fullName || `${s.lastName} ${s.firstName}`.trim();
    const serieNr = [s.serieCi, s.numarCi].filter(Boolean).join(" ").trim();
    map[`nume_${idx}`] = fullName || s.lastName || "";
    map[`prenume_${idx}`] = s.firstName || "";
    map[`nume_complet_${idx}`] = fullName;
    map[`semnatar_${idx}`] = fullName;
    map[`telefon_${idx}`] = s.phone || "";
    map[`email_${idx}`] = s.email || "";
    map[`cnp_${idx}`] = s.cnp || "";
    map[`serie_ci_${idx}`] = s.serieCi || "";
    map[`numar_ci_${idx}`] = s.numarCi || "";
    map[`serie_nr_ci_${idx}`] = serieNr;
    map[`adresa_${idx}`] = s.address || "";
  }

  return map;
}

export function interpolateContractBlocks(
  blocks: ContractBlock[],
  signers: ContractSigner[],
  meta?: {
    contractCode?: string;
    agentName?: string;
    agentPhone?: string;
    agencyName?: string;
    price?: string;
    propertyAddress?: string;
  }
): ContractBlock[] {
  const vars = buildVariableMap(signers, meta);
  const replaceMustache = (text: string) =>
    (text || "").replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (raw, key: string) => {
      const norm = normalizeKey(key);
      if (vars[norm] !== undefined && vars[norm] !== "") {
        return vars[norm];
      }
      return raw;
    });

  return (blocks || []).map((block) => {
    if (block.type === "table" && block.tableData && Array.isArray(block.tableData.rows)) {
      const nextRows = block.tableData.rows.map((row) => ({
        cells: (row.cells || []).map((cell) => ({
          ...cell,
          text: replaceMustache(cell.text || ""),
          ...(Array.isArray(cell.runs) && cell.runs.length > 0
            ? {
                runs: cell.runs.map((r) => ({
                  ...r,
                  text: replaceMustache(r.text || ""),
                })),
              }
            : {}),
        })),
      }));
      const combinedText = nextRows
        .map((r) => r.cells.map((c) => c.text).join(" | "))
        .join("\n");
      return {
        ...block,
        text: combinedText,
        tableData: {
          bordered: Boolean(block.tableData.bordered),
          rows: nextRows,
        },
      };
    }

    return {
      ...block,
      text: replaceMustache(block.text || ""),
      ...(Array.isArray(block.runs) && block.runs.length > 0
        ? {
            runs: block.runs.map((r) => ({
              ...r,
              text: replaceMustache(r.text || ""),
            })),
          }
        : {}),
    };
  });
}

export function normalizeWhatsAppPhone(phone?: string): string {
  const digits = String(phone || "").replace(/\D+/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0") && digits.length === 10) return `4${digits}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string | undefined, message: string): string {
  const cleanPhone = normalizeWhatsAppPhone(phone);
  const encodedText = encodeURIComponent(message);
  if (cleanPhone) {
    return `https://wa.me/${cleanPhone}?text=${encodedText}`;
  }
  return `https://wa.me/?text=${encodedText}`;
}
