import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  X,
  FileSignature,
  Users,
  UserPlus,
  UserPen,
  Copy,
  Check,
  MessageCircle,
  Loader2,
  CheckCircle2,
  Save,
  Send,
  Download,
  ExternalLink,
} from "lucide-react";
import toast from "react-hot-toast";
import { copyTextToClipboard } from "../../utils/clipboardUtils";
import { contactsService, type Contact } from "../../services/contactsService";
import type { Lead } from "../../services/leadsService";
import {
  ContactTagsPicker,
  DuplicateContactPhoneWarning,
  findExistingContactByPhone,
  type MatchedExistingContact,
  type SelectedContactItem,
} from "../EntityTagPickers";
import { contractsService, downloadPdfFromBase64, getPublicSigningUrl } from "../../services/contractsService";
import {
  applyBracketPlaceholders,
  buildWhatsAppUrl,
  CONTRACT_PROPERTY_PLACEHOLDER_KEYS,
  detectTemplatePersonsConfig,
  getRequestedDataFieldsForSigner,
  getRequestedGlobalFields,
  interpolateContractBlocks,
  type ContractBlock,
  type ContractPersonType,
  type ContractSigner,
  type ContractSignerMode,
  type ContractTemplate,
  type GeneratedContract,
  type RequestedSignerField,
  type SignerSlotIndex,
} from "../../types/contracts";
import {
  areContactCodesEquivalent,
  formatContactCode,
  normalizeContactCode,
  normalizeStaffCode,
} from "../../utils/entityIdFormat";
import { AccordionSection } from "../../ui/molecules/common/mol_criteria-form-controls";

function normalizeStaffDisplayId(raw?: string | null): string {
  return normalizeStaffCode(raw);
}

function normalizeContactDisplayId(raw?: string | null): string {
  return normalizeContactCode(raw);
}

export interface UseContractDrawerProps {
  isOpen: boolean;
  template: ContractTemplate | null;
  initialDraft?: GeneratedContract | null;
  contacts: Contact[];
  leads: Lead[];
  agentName?: string;
  agentFirstName?: string;
  agentLastName?: string;
  agentPhone?: string;
  agentEmail?: string;
  agentUid?: string;
  agentDisplayId?: string;
  agencyName?: string;
  onClose: () => void;
  onCreatedOrUpdated?: (contract: GeneratedContract) => void;
}

interface SignerFormState {
  signerIndex: SignerSlotIndex;
  label: string;
  personType: ContractPersonType;
  mode: ContractSignerMode;
  isCurrentAgent?: boolean;
  agentDisplayId?: string;
  contactId: string;
  contactDisplayId: string;
  selectedContact: SelectedContactItem | null;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  cnp: string;
  serieCi: string;
  numarCi: string;
  address: string;
  extraFieldValues: Record<string, string>;
  /** Exact values keyed by template field tokenKey (e.g. "name1", "emitent1", "mustache_cnp") */
  fieldValues: Record<string, string>;
}

function formatContactAddress(contact: Contact): string {
  const addr = contact.address;
  if (!addr) return "";
  const parts = [
    addr.strada ? `Str. ${addr.strada}` : "",
    addr.numar ? `nr. ${addr.numar}` : "",
    addr.bloc ? `bl. ${addr.bloc}` : "",
    addr.scara ? `sc. ${addr.scara}` : "",
    addr.etaj ? `et. ${addr.etaj}` : "",
    addr.apartament ? `ap. ${addr.apartament}` : "",
    addr.localitate || "",
    addr.judetSector || "",
  ].filter(Boolean);
  return parts.join(", ");
}

function extractBasePlaceholderValuesFromContact(c: Contact): Record<string, string> {
  const out: Record<string, string> = {};
  const set = (key: string, val?: string | null) => {
    const clean = String(val || "").trim();
    if (clean) out[key] = clean;
  };
  const isPj = c.personType === "juridica";
  if (isPj) {
    set("denumire", c.companyDetails?.denumireSocietate);
    set("cif", c.companyDetails?.cuiCif);
    set("telefon", c.phone || c.companyDetails?.telefonCompanie);
    set("email", c.email || c.companyDetails?.emailCompanie);
    set("nr_reg_com", c.companyDetails?.nrRegCom);
    set("euid", c.companyDetails?.euid);
    set("iban", c.fiscalBanking?.iban);
    const rep = (c.legalRepresentatives && c.legalRepresentatives[0]) || c.legalRepresentative;
    if (rep) {
      set("rep_nume", rep.nume);
      set("rep_prenume", rep.prenume);
      set("rep_telefon", rep.telefon);
      set("rep_email", rep.email);
      set("rep_cnp", rep.cnp);
      set("rep_tip_document", rep.tipDocumentIdentitate);
      set("rep_serie", rep.serieDocument);
      set("rep_numar_document", rep.numarDocument);
      set("rep_data_emiterii", rep.dataEmiterii);
      set("rep_data_expirarii", rep.dataExpirarii);
      set("rep_emitent", rep.emitent);
      set("rep_cetatenie", rep.cetatenie);
      set("rep_data_nasterii", rep.dataNasterii);
      set("rep_locul_nasterii", rep.loculNasterii);
    }
  } else {
    set("nume", c.identityCard?.nume || c.lastName);
    set("name", c.identityCard?.nume || c.lastName);
    set("prenume", c.identityCard?.prenume || c.firstName);
    set("telefon", c.phone);
    set("email", c.email);
    set("cnp", c.identityCard?.cnp);
    set("tip_document", c.identityCard?.tipDocument);
    set("serie", c.identityCard?.serieCi);
    set("numar_document", c.identityCard?.numarCi);
    set("data_emiterii", c.identityCard?.dataEmiterii);
    set("data_expirarii", c.identityCard?.dataExpirarii);
    set("emitent", c.identityCard?.emitent);
    set("cetatenie", c.identityCard?.cetatenie);
    set("data_nasterii", c.identityCard?.dataNasterii);
    set("locul_nasterii", c.identityCard?.loculNasterii);
    set("rezidenta", formatContactAddress(c));
    set("tara", c.address?.tara);
    set("judet", c.address?.judetSector);
    set("localitate", c.address?.localitate);
    set("cod_postal", c.address?.codPostal);
    set("strada", c.address?.strada);
    set("numar_strada", c.address?.numar);
    set("bloc", c.address?.bloc);
    set("scara", c.address?.scara);
    set("etaj", c.address?.etaj);
    set("apartament", c.address?.apartament);
  }
  return out;
}

function mapBaseValuesToSlotTokenValues(
  blocks: ContractBlock[],
  signerIndex: SignerSlotIndex,
  baseValues: Record<string, string>,
  existingPrefilled?: Record<string, string>
): Record<string, string> {
  const result: Record<string, string> = {};
  const fields = getRequestedDataFieldsForSigner(blocks, signerIndex, { isCurrentAgent: false });

  for (const field of fields) {
    if (existingPrefilled?.[field.tokenKey]) {
      result[field.tokenKey] = existingPrefilled[field.tokenKey];
      continue;
    }
    if (field.fieldKey === "serie_nr_ci") {
      const combined = `${baseValues["serie"] || ""} ${baseValues["numar_document"] || ""}`.trim();
      if (combined) result[field.tokenKey] = combined;
      continue;
    }
    if (field.tokenKey.startsWith("mustache_") && (field.fieldKey === "nume" || field.fieldKey === "name")) {
      const full = `${baseValues["nume"] || baseValues["name"] || ""} ${baseValues["prenume"] || ""}`.trim() || baseValues["denumire"] || "";
      if (full) result[field.tokenKey] = full;
      continue;
    }
    const val = baseValues[field.fieldKey];
    if (val) {
      result[field.tokenKey] = val;
    }
  }

  if (existingPrefilled) {
    for (const [k, v] of Object.entries(existingPrefilled)) {
      if (v && !result[k]) {
        result[k] = v;
      }
    }
  }

  return result;
}

function splitAgentFullName(fullName: string): { lastName: string; firstName: string } {
  const clean = String(fullName || "").trim();
  if (!clean) return { lastName: "", firstName: "" };
  const withoutEmailDomain = clean.includes("@") ? clean.split("@")[0] : clean;
  const parts = withoutEmailDomain.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) {
    return { lastName: parts[0] || "", firstName: "" };
  }
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(" "),
  };
}

function buildRenderedBlocksWithSigners(
  blocks: ContractBlock[],
  signers: ContractSigner[],
  meta?: {
    contractCode?: string;
    agentName?: string;
    agentPhone?: string;
    agencyName?: string;
    price?: string;
    propertyAddress?: string;
    clearKeys?: string[];
  }
): ContractBlock[] {
  // 1. Interpolate {{mustache}} variables (automatically skips client_fills & current-agent signers)
  let rendered = interpolateContractBlocks(blocks || [], signers, meta);

  // 2. Apply [bracketN] & global [pret_proprietate]/[adresa_proprietate] values
  const agentProvidedValues: Record<string, string> = {};
  if (meta?.price && meta.price.trim()) {
    agentProvidedValues["pret_proprietate"] = meta.price.trim();
    agentProvidedValues["price"] = meta.price.trim();
  }
  if (meta?.propertyAddress && meta.propertyAddress.trim()) {
    agentProvidedValues["adresa_proprietate"] = meta.propertyAddress.trim();
  }
  for (const s of signers) {
    if (s.mode === "client_fills") continue;
    if (s.prefilledFieldValues) {
      Object.assign(agentProvidedValues, s.prefilledFieldValues);
    }
  }
  if (Object.keys(agentProvidedValues).length > 0 || (meta?.clearKeys && meta.clearKeys.length > 0)) {
    rendered = applyBracketPlaceholders(rendered, agentProvidedValues, {
      clearKeys: meta?.clearKeys,
    });
  }
  return rendered;
}

function resolveContractPropertyMeta(
  globalFieldValues: Record<string, string>,
  signers: ContractSigner[]
): { price: string; propertyAddress: string } {
  let price = (globalFieldValues["pret_proprietate"] || "").trim();
  let propertyAddress = (globalFieldValues["adresa_proprietate"] || "").trim();
  if (!price || !propertyAddress) {
    for (const s of signers) {
      const vals = s.prefilledFieldValues;
      if (!vals) continue;
      if (!price) {
        const candidate = (vals[`pret_proprietate${s.signerIndex}`] || "").trim();
        if (candidate) price = candidate;
      }
      if (!propertyAddress) {
        const candidate = (vals[`adresa_proprietate${s.signerIndex}`] || "").trim();
        if (candidate) propertyAddress = candidate;
      }
    }
  }
  return { price, propertyAddress };
}

function preservePropertySlotFields(
  signerIndex: SignerSlotIndex,
  existingFieldValues: Record<string, string> | undefined,
  existingExtraValues: Record<string, string> | undefined
): { fieldValues: Record<string, string>; extraValues: Record<string, string> } {
  const fieldValues: Record<string, string> = {};
  const extraValues: Record<string, string> = {};
  for (const propKey of CONTRACT_PROPERTY_PLACEHOLDER_KEYS) {
    const tokenKey = `${propKey}${signerIndex}`;
    const val = existingFieldValues?.[tokenKey] || existingExtraValues?.[propKey];
    if (val) {
      fieldValues[tokenKey] = val;
      extraValues[propKey] = val;
    }
  }
  return { fieldValues, extraValues };
}

export const UseContractDrawer: React.FC<UseContractDrawerProps> = ({
  isOpen,
  template,
  initialDraft = null,
  contacts,
  agentName = "",
  agentFirstName = "",
  agentLastName = "",
  agentPhone = "",
  agentEmail = "",
  agentUid = "",
  agentDisplayId = "",
  agencyName = "",
  onClose,
  onCreatedOrUpdated,
}) => {
  const [signersForm, setSignersForm] = useState<SignerFormState[]>([]);
  const [globalFieldValues, setGlobalFieldValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState<"draft" | "generate" | null>(null);
  const [generatedResult, setGeneratedResult] = useState<GeneratedContract | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pendingAutoEditBySlot, setPendingAutoEditBySlot] = useState<Record<number, string>>({});
  const [openAccordionKey, setOpenAccordionKey] = useState<string | null>(null);

  const toggleAccordion = (key: string) => {
    setOpenAccordionKey((prev) => (prev === key ? null : key));
  };

  const normalizedAgentDisplayId = normalizeStaffDisplayId(agentDisplayId);
  const requestedGlobalFields = template ? getRequestedGlobalFields(template.blocks || []) : [];

  // Initialize form whenever drawer opens with a template (or draft)
  useEffect(() => {
    if (!isOpen || !template) return;
    setGeneratedResult(null);
    setSubmitting(null);
    setPendingAutoEditBySlot({});
    setGlobalFieldValues({
      ...(initialDraft?.price ? { pret_proprietate: initialDraft.price } : {}),
      ...(initialDraft?.propertyAddress ? { adresa_proprietate: initialDraft.propertyAddress } : {}),
    });

    const buildCurrentAgentBaseValues = (): {
      firstName: string;
      lastName: string;
      phone: string;
      email: string;
      baseValues: Record<string, string>;
    } => {
      const nameParts = splitAgentFullName(agentName);
      const resolvedFirstName = (agentFirstName || nameParts.firstName || "").trim();
      const resolvedLastName = (agentLastName || nameParts.lastName || "").trim();
      const resolvedPhone = (agentPhone || "").trim();
      const resolvedEmail = (agentEmail || "").trim();
      const baseValues: Record<string, string> = {};
      if (resolvedLastName) {
        baseValues["nume"] = resolvedLastName;
        baseValues["name"] = resolvedLastName;
      }
      if (resolvedFirstName) {
        baseValues["prenume"] = resolvedFirstName;
      }
      if (resolvedPhone) {
        baseValues["telefon"] = resolvedPhone;
      }
      if (resolvedEmail) {
        baseValues["email"] = resolvedEmail;
      }
      return {
        firstName: resolvedFirstName,
        lastName: resolvedLastName,
        phone: resolvedPhone,
        email: resolvedEmail,
        baseValues,
      };
    };

    const buildCurrentAgentSignerState = (
      signerIndex: SignerSlotIndex,
      label: string
    ): SignerFormState => {
      const staffData = buildCurrentAgentBaseValues();
      const prefilledSlotValues = mapBaseValuesToSlotTokenValues(
        template.blocks || [],
        signerIndex,
        staffData.baseValues
      );
      return {
        signerIndex,
        label: label || "Agent curent",
        personType: template.signerPersonTypes?.[signerIndex] || "fizica",
        mode: "manual",
        isCurrentAgent: true,
        agentDisplayId: normalizedAgentDisplayId,
        contactId: "",
        contactDisplayId: "",
        selectedContact: null,
        firstName: staffData.firstName,
        lastName: staffData.lastName,
        phone: staffData.phone,
        email: staffData.email,
        cnp: "",
        serieCi: "",
        numarCi: "",
        address: "",
        extraFieldValues: staffData.baseValues,
        fieldValues: prefilledSlotValues,
      };
    };

    const computeDefaultAccordionKey = (signersList: SignerFormState[]): string | null => {
      if (getRequestedGlobalFields(template.blocks || []).length > 0) {
        return "global";
      }
      const firstAgentWithFields = signersList.find(
        (s) =>
          s.isCurrentAgent &&
          getRequestedDataFieldsForSigner(template.blocks || [], s.signerIndex, {
            isCurrentAgent: true,
            optionalVariables: template.optionalVariables,
          }).length > 0
      );
      if (firstAgentWithFields) {
        return `agent-${firstAgentWithFields.signerIndex}`;
      }
      const firstVisibleSigner = signersList.find((s) => !s.isCurrentAgent);
      return firstVisibleSigner ? `signer-${firstVisibleSigner.signerIndex}` : null;
    };

    if (initialDraft && Array.isArray(initialDraft.signers) && initialDraft.signers.length > 0) {
      const staffData = buildCurrentAgentBaseValues();
      const nextDraftSigners: SignerFormState[] = initialDraft.signers.map((s) => {
          const matchedContactIdx = s.contactId || s.contactDisplayId
            ? contacts.findIndex(
                (c) =>
                  (s.contactId && c.id === s.contactId) ||
                  (s.contactDisplayId && areContactCodesEquivalent(c.contactId, s.contactDisplayId))
              )
            : -1;
          const matchedContact = matchedContactIdx >= 0 ? contacts[matchedContactIdx] : undefined;
          const resolvedContactDisplayId =
            normalizeContactDisplayId(matchedContact?.contactId) ||
            normalizeContactDisplayId(s.contactDisplayId) ||
            (matchedContactIdx >= 0 ? formatContactCode(matchedContactIdx + 1) : "");
          const isAgentSlot = Boolean(
            s.isCurrentAgent ||
              template.signerIsCurrentUser?.[s.signerIndex] ||
              (s.signerIndex === 1 && template.signer1IsCurrentAgent)
          );
          const selectedContact: SelectedContactItem | null =
            s.mode === "contact" && (s.contactId || s.fullName)
              ? {
                  id: matchedContact?.id || s.contactId || "",
                  code: resolvedContactDisplayId,
                  name: s.fullName || `${s.lastName} ${s.firstName}`.trim(),
                  phone: s.phone || "",
                }
              : null;
          const contactBaseValues = isAgentSlot
            ? staffData.baseValues
            : matchedContact
              ? extractBasePlaceholderValuesFromContact(matchedContact)
              : {};
          const slotFieldValues = mapBaseValuesToSlotTokenValues(
            template.blocks || [],
            s.signerIndex,
            contactBaseValues,
            s.prefilledFieldValues
          );

          return {
            signerIndex: s.signerIndex,
            label: s.label || `Semnatar ${s.signerIndex}`,
            personType:
              s.personType ||
              template.signerPersonTypes?.[s.signerIndex] ||
              "fizica",
            mode: isAgentSlot ? "manual" : s.mode || "manual",
            isCurrentAgent: isAgentSlot,
            agentDisplayId: isAgentSlot
              ? normalizeStaffDisplayId(s.agentDisplayId) || normalizedAgentDisplayId
              : "",
            contactId: isAgentSlot ? "" : s.contactId || "",
            contactDisplayId: isAgentSlot ? "" : resolvedContactDisplayId,
            selectedContact: isAgentSlot ? null : selectedContact,
            firstName: s.firstName || (isAgentSlot ? staffData.firstName : ""),
            lastName: s.lastName || (isAgentSlot ? staffData.lastName : ""),
            phone: s.phone || (isAgentSlot ? staffData.phone : ""),
            email: s.email || (isAgentSlot ? staffData.email : ""),
            cnp: s.cnp || "",
            serieCi: s.serieCi || "",
            numarCi: s.numarCi || "",
            address: s.address || "",
            extraFieldValues: contactBaseValues,
            fieldValues: slotFieldValues,
          };
        });
      setSignersForm(nextDraftSigners);
      setOpenAccordionKey(computeDefaultAccordionKey(nextDraftSigners));
      return;
    }

    // Derive unique signers, labels (eticheta semnatar), person types, and agent slot from template
    const detected = detectTemplatePersonsConfig(template);
    const orderedSlots = detected.enabledSigners;

    const nextFreshSigners: SignerFormState[] = orderedSlots.map((signerIndex) => {
        const isAgentSlot = Boolean(
          detected.signerIsCurrentUser[signerIndex] ||
            (signerIndex === 1 && detected.signer1IsCurrentAgent)
        );
        const resolvedLabel =
          detected.signerLabels[signerIndex] ||
          (isAgentSlot ? "Agent curent" : `Persoana ${signerIndex}`);
        if (isAgentSlot) {
          return buildCurrentAgentSignerState(signerIndex, resolvedLabel);
        }
        return {
          signerIndex,
          label: resolvedLabel,
          personType: detected.signerPersonTypes[signerIndex] || "fizica",
          mode: "contact",
          isCurrentAgent: false,
          contactId: "",
          contactDisplayId: "",
          selectedContact: null,
          firstName: "",
          lastName: "",
          phone: "",
          email: "",
          cnp: "",
          serieCi: "",
          numarCi: "",
          address: "",
          extraFieldValues: {},
          fieldValues: {},
        };
      });
    setSignersForm(nextFreshSigners);
    setOpenAccordionKey(computeDefaultAccordionKey(nextFreshSigners));
  }, [isOpen, template, initialDraft, contacts, agentName, agentFirstName, agentLastName, agentPhone, agentEmail, normalizedAgentDisplayId]);

  if (!isOpen || !template) return null;

  const updateSigner = (index: number, patch: Partial<SignerFormState>) => {
    setSignersForm((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };

  const updateSignerFieldValue = (
    index: number,
    tokenKey: string,
    fieldKey: string,
    value: string
  ) => {
    setSignersForm((prev) =>
      prev.map((s, i) => {
        if (i !== index) return s;
        const nextFieldValues = { ...s.fieldValues, [tokenKey]: value };
        const nextExtra = { ...s.extraFieldValues, [fieldKey]: value };
        const patch: Partial<SignerFormState> = {
          fieldValues: nextFieldValues,
          extraFieldValues: nextExtra,
        };
        if (fieldKey === "nume" || fieldKey === "name" || fieldKey === "denumire") patch.lastName = value;
        if (fieldKey === "prenume") patch.firstName = value;
        if (fieldKey === "telefon") patch.phone = value;
        if (fieldKey === "email") patch.email = value;
        if (fieldKey === "cnp") patch.cnp = value;
        if (fieldKey === "serie") patch.serieCi = value;
        if (fieldKey === "numar_document") patch.numarCi = value;
        if (fieldKey === "rezidenta") patch.address = value;
        return { ...s, ...patch };
      })
    );
  };

  const handleContactPickerChange = (index: number, nextList: SelectedContactItem[]) => {
    const picked = nextList[nextList.length - 1] || null;
    const currentSigner = signersForm[index];
    const slotIndex = (currentSigner?.signerIndex || 1) as SignerSlotIndex;
    const preservedProps = preservePropertySlotFields(
      slotIndex,
      currentSigner?.fieldValues,
      currentSigner?.extraFieldValues
    );
    if (!picked) {
      updateSigner(index, {
        selectedContact: null,
        contactId: "",
        contactDisplayId: "",
        firstName: "",
        lastName: "",
        phone: "",
        email: "",
        cnp: "",
        serieCi: "",
        numarCi: "",
        address: "",
        extraFieldValues: preservedProps.extraValues,
        fieldValues: preservedProps.fieldValues,
      });
      return;
    }

    const matchedIdx = contacts.findIndex(
      (c) => (picked.id && c.id === picked.id) || (picked.code && c.contactId === picked.code)
    );
    const matched = matchedIdx >= 0 ? contacts[matchedIdx] : undefined;

    if (matched) {
      const isJuridica = matched.personType === "juridica";
      const companyName = matched.companyDetails?.denumireSocietate?.trim() || "";
      const pickedParts = picked.name.trim().split(/\s+/);
      const matchedName = isJuridica
        ? companyName
        : `${matched.firstName || ""} ${matched.lastName || ""}`.trim();
      const nameEdited = Boolean(picked.name.trim() && matchedName && picked.name.trim() !== matchedName);
      const baseValues = extractBasePlaceholderValuesFromContact(matched);
      if (isJuridica && picked.name.trim()) {
        baseValues["denumire"] = picked.name.trim();
      } else if (nameEdited) {
        if (pickedParts[0]) baseValues["prenume"] = pickedParts[0];
        if (pickedParts.slice(1).join(" ")) {
          baseValues["nume"] = pickedParts.slice(1).join(" ");
          baseValues["name"] = pickedParts.slice(1).join(" ");
        }
      }
      if (picked.phone) baseValues["telefon"] = picked.phone;

      const mappedFieldValues = {
        ...preservedProps.fieldValues,
        ...mapBaseValuesToSlotTokenValues(
          template.blocks || [],
          slotIndex,
          baseValues
        ),
      };
      const resolvedContactCode =
        normalizeContactDisplayId(matched.contactId) ||
        normalizeContactDisplayId(picked.code) ||
        formatContactCode(matchedIdx + 1);

      updateSigner(index, {
        selectedContact: picked,
        contactId: matched.id || picked.id,
        contactDisplayId: resolvedContactCode,
        personType: isJuridica ? "juridica" : "fizica",
        firstName: isJuridica
          ? ""
          : nameEdited
          ? pickedParts[0] || ""
          : matched.identityCard?.prenume || matched.firstName || "",
        lastName: isJuridica
          ? picked.name.trim() || companyName
          : nameEdited
          ? pickedParts.slice(1).join(" ") || pickedParts[0] || ""
          : matched.identityCard?.nume || matched.lastName || "",
        phone: picked.phone || matched.phone || matched.companyDetails?.telefonCompanie || "",
        email: matched.email || matched.companyDetails?.emailCompanie || "",
        cnp: matched.identityCard?.cnp || matched.legalRepresentative?.cnp || "",
        serieCi: matched.identityCard?.serieCi || matched.legalRepresentative?.serieDocument || "",
        numarCi: matched.identityCard?.numarCi || matched.legalRepresentative?.numarDocument || "",
        address: formatContactAddress(matched),
        extraFieldValues: { ...preservedProps.extraValues, ...baseValues },
        fieldValues: mappedFieldValues,
      });
    } else {
      const parts = picked.name.trim().split(/\s+/);
      const baseValues: Record<string, string> = {};
      if (parts[0]) {
        baseValues["nume"] = parts[0];
        baseValues["name"] = parts[0];
      }
      if (parts.slice(1).join(" ")) baseValues["prenume"] = parts.slice(1).join(" ");
      if (picked.phone) baseValues["telefon"] = picked.phone;

      updateSigner(index, {
        selectedContact: picked,
        contactId: picked.id,
        contactDisplayId: normalizeContactDisplayId(picked.code),
        lastName: parts[0] || "",
        firstName: parts.slice(1).join(" "),
        phone: picked.phone || "",
        extraFieldValues: { ...preservedProps.extraValues, ...baseValues },
        fieldValues: {
          ...preservedProps.fieldValues,
          ...mapBaseValuesToSlotTokenValues(template.blocks || [], slotIndex, baseValues),
        },
      });
    }
  };

  const handleResolveDuplicateContact = (
    index: number,
    signerSlot: number,
    matched: MatchedExistingContact,
    openEdit: boolean
  ) => {
    const contact = matched.contact;
    const picked = matched.item;
    const isJuridica = contact.personType === "juridica";
    const companyName = contact.companyDetails?.denumireSocietate?.trim() || "";
    const baseValues = extractBasePlaceholderValuesFromContact(contact);
    const matchedIdx = contacts.findIndex((c) => c.id === contact.id);
    const resolvedContactCode =
      normalizeContactDisplayId(contact.contactId) ||
      normalizeContactDisplayId(picked.code) ||
      (matchedIdx >= 0 ? formatContactCode(matchedIdx + 1) : "");

    updateSigner(index, {
      mode: "contact",
      selectedContact: picked,
      contactId: contact.id || picked.id,
      contactDisplayId: resolvedContactCode,
      personType: isJuridica ? "juridica" : "fizica",
      firstName: isJuridica ? "" : contact.identityCard?.prenume || contact.firstName || "",
      lastName: isJuridica
        ? picked.name.trim() || companyName
        : contact.identityCard?.nume || contact.lastName || "",
      phone: picked.phone || contact.phone || contact.companyDetails?.telefonCompanie || "",
      email: contact.email || contact.companyDetails?.emailCompanie || "",
      cnp: contact.identityCard?.cnp || contact.legalRepresentative?.cnp || "",
      serieCi: contact.identityCard?.serieCi || contact.legalRepresentative?.serieDocument || "",
      numarCi: contact.identityCard?.numarCi || contact.legalRepresentative?.numarDocument || "",
      address: formatContactAddress(contact),
      extraFieldValues: {
        ...preservePropertySlotFields(
          signerSlot as SignerSlotIndex,
          signersForm[index]?.fieldValues,
          signersForm[index]?.extraFieldValues
        ).extraValues,
        ...baseValues,
      },
      fieldValues: {
        ...preservePropertySlotFields(
          signerSlot as SignerSlotIndex,
          signersForm[index]?.fieldValues,
          signersForm[index]?.extraFieldValues
        ).fieldValues,
        ...mapBaseValuesToSlotTokenValues(
          template.blocks || [],
          signerSlot as SignerSlotIndex,
          baseValues
        ),
      },
    });
    setPendingAutoEditBySlot((prev) => {
      const next = { ...prev };
      if (openEdit) {
        next[signerSlot] = picked.id || picked.code;
      } else {
        delete next[signerSlot];
      }
      return next;
    });
  };

  /**
   * Automatically persists any manual signer who does not yet exist in the CRM contacts collection
   * so they receive a permanent C... contact ID (e.g. C123) saved in DB and printed on the PDF.
   */
  const ensureManualSignersSavedAsContacts = async (
    sourceSigners: SignerFormState[]
  ): Promise<SignerFormState[]> => {
    const updatedList: SignerFormState[] = [];
    let anyCreated = false;

    for (const s of sourceSigners) {
      if (s.isCurrentAgent || s.mode !== "manual" || (s.contactId && s.contactDisplayId)) {
        updatedList.push(s);
        continue;
      }

      const idx = s.signerIndex;
      const getVal = (baseKey: string): string =>
        String(
          s.fieldValues[`${baseKey}${idx}`] ||
            s.extraFieldValues[baseKey] ||
            ""
        ).trim();

      const companyName = getVal("denumire") || (s.personType === "juridica" ? s.lastName.trim() : "");
      const resolvedLastName =
        s.personType === "juridica"
          ? companyName
          : s.lastName.trim() || getVal("nume") || getVal("name");
      const resolvedFirstName =
        s.personType === "juridica" ? "" : s.firstName.trim() || getVal("prenume");
      const resolvedPhone = s.phone.trim() || getVal("telefon");
      const resolvedEmail = s.email.trim() || getVal("email");

      if (!resolvedLastName && !resolvedFirstName && !resolvedPhone) {
        updatedList.push(s);
        continue;
      }

      // Avoid duplicating if a contact with the exact same phone already exists (e.g. on Save Draft)
      const existingByPhone = resolvedPhone ? findExistingContactByPhone(contacts, resolvedPhone) : null;
      if (existingByPhone) {
        const existingCode =
          normalizeContactDisplayId(existingByPhone.contact.contactId) ||
          normalizeContactDisplayId(existingByPhone.item.code);
        updatedList.push({
          ...s,
          contactId: existingByPhone.contact.id || existingByPhone.item.id,
          contactDisplayId: existingCode || s.contactDisplayId,
        });
        continue;
      }

      const resolvedCnp = s.cnp.trim() || getVal("cnp");
      const resolvedSerie = s.serieCi.trim() || getVal("serie");
      const resolvedNumar = s.numarCi.trim() || getVal("numar_document");
      const resolvedAddress = s.address.trim() || getVal("rezidenta");

      const contactPayload: Omit<Contact, "id" | "createdAt" | "updatedAt"> = {
        personType: s.personType,
        firstName: resolvedFirstName || (s.personType === "juridica" ? companyName : ""),
        lastName: resolvedLastName || resolvedFirstName || "Contact",
        type: "Buyer",
        phone: resolvedPhone,
        email: resolvedEmail || "",
        company: s.personType === "juridica" ? companyName : "",
        source: "Contract",
        responsible: agentName || agentEmail || "",
        status: "Noi",
        addedDate: new Date().toLocaleDateString("ro-RO"),
        propertyId: "",
        ...(s.personType === "juridica"
          ? {
              companyDetails: {
                denumireSocietate: companyName,
                cuiCif: getVal("cif"),
                nrRegCom: getVal("nr_reg_com"),
                euid: getVal("euid"),
                tipSocietate: "",
                taraInregistrare: "România",
                telefonCompanie: resolvedPhone,
                emailCompanie: resolvedEmail,
                website: "",
                dataInfiintarii: "",
                codCaenPrincipal: "",
              },
              fiscalBanking: {
                platitorTva: "",
                codTva: "",
                banca: "",
                iban: getVal("iban"),
              },
              ...(getVal("rep_nume") || getVal("rep_prenume") || getVal("rep_cnp")
                ? {
                    legalRepresentative: {
                      nume: getVal("rep_nume"),
                      prenume: getVal("rep_prenume"),
                      functie: "",
                      calitate: "",
                      tipDocumentIdentitate: getVal("rep_tip_document") || "CI",
                      serieDocument: getVal("rep_serie"),
                      numarDocument: getVal("rep_numar_document"),
                      serieNumarDocument: `${getVal("rep_serie")} ${getVal("rep_numar_document")}`.trim(),
                      dataEmiterii: getVal("rep_data_emiterii"),
                      dataExpirarii: getVal("rep_data_expirarii"),
                      emitent: getVal("rep_emitent"),
                      cetatenie: getVal("rep_cetatenie"),
                      dataNasterii: getVal("rep_data_nasterii"),
                      loculNasterii: getVal("rep_locul_nasterii"),
                      cnp: getVal("rep_cnp"),
                      telefon: getVal("rep_telefon"),
                      email: getVal("rep_email"),
                    },
                  }
                : {}),
            }
          : {
              identityCard: {
                nume: resolvedLastName,
                prenume: resolvedFirstName,
                cnp: resolvedCnp,
                tipDocument: getVal("tip_document") || "CI",
                serieCi: resolvedSerie,
                numarCi: resolvedNumar,
                dataEmiterii: getVal("data_emiterii"),
                dataExpirarii: getVal("data_expirarii"),
                emitent: getVal("emitent"),
                cetatenie: getVal("cetatenie"),
                dataNasterii: getVal("data_nasterii"),
                loculNasterii: getVal("locul_nasterii"),
              },
              address: {
                strada: getVal("strada") || resolvedAddress,
                numar: getVal("numar_strada"),
                bloc: getVal("bloc"),
                scara: getVal("scara"),
                etaj: getVal("etaj"),
                apartament: getVal("apartament"),
                localitate: getVal("localitate"),
                judetSector: getVal("judet"),
                codPostal: getVal("cod_postal"),
                tara: getVal("tara") || "România",
              },
            }),
      };

      const created = await contactsService.addContact(contactPayload);
      const assignedCode = normalizeContactDisplayId(created.contactId) || created.contactId || "";
      anyCreated = true;
      updatedList.push({
        ...s,
        contactId: created.id || "",
        contactDisplayId: assignedCode,
      });
    }

    if (anyCreated) {
      setSignersForm(updatedList);
    }
    return updatedList;
  };

  const buildSignerRecords = (sourceSigners: SignerFormState[] = signersForm): ContractSigner[] => {
    return sourceSigners.map((s) => {
      if (s.mode === "client_fills") {
        return {
          signerIndex: s.signerIndex,
          label: s.label,
          personType: s.personType,
          mode: "client_fills",
          firstName: "",
          lastName: "",
          fullName: s.label || `Semnatar ${s.signerIndex}`,
          phone: s.phone.trim(),
          prefilledFieldValues: {},
          token: "",
          status: "pending",
        };
      }

      const fullName = s.isCurrentAgent
        ? agentName.trim() ||
          `${s.lastName.trim()} ${s.firstName.trim()}`.trim() ||
          agentEmail.trim() ||
          s.label ||
          "Agent imobiliar"
        : `${s.lastName.trim()} ${s.firstName.trim()}`.trim() || s.label;
      const resolvedAgentCode = s.isCurrentAgent
        ? normalizeStaffDisplayId(s.agentDisplayId) || normalizedAgentDisplayId
        : "";
      const resolvedContactCode = s.isCurrentAgent
        ? ""
        : normalizeContactDisplayId(s.contactDisplayId) || s.contactDisplayId || "";
      const idx = s.signerIndex;
      const prefilledFieldValues: Record<string, string> = {};
      if (s.isCurrentAgent) {
        for (const [baseKey, val] of Object.entries(s.extraFieldValues || {})) {
          if (val && val.trim()) {
            prefilledFieldValues[`${baseKey}${idx}`] = val.trim();
          }
        }
        for (const [tokenKey, val] of Object.entries(s.fieldValues || {})) {
          if (val && val.trim()) {
            prefilledFieldValues[tokenKey] = val.trim();
          }
        }
        if (s.lastName.trim()) {
          if (!prefilledFieldValues[`nume${idx}`]) {
            prefilledFieldValues[`nume${idx}`] = s.lastName.trim();
          }
          if (!prefilledFieldValues[`name${idx}`]) {
            prefilledFieldValues[`name${idx}`] = s.lastName.trim();
          }
        }
        if (s.firstName.trim() && !prefilledFieldValues[`prenume${idx}`]) {
          prefilledFieldValues[`prenume${idx}`] = s.firstName.trim();
        }
        if (s.phone.trim() && !prefilledFieldValues[`telefon${idx}`]) {
          prefilledFieldValues[`telefon${idx}`] = s.phone.trim();
        }
        if (s.email.trim() && !prefilledFieldValues[`email${idx}`]) {
          prefilledFieldValues[`email${idx}`] = s.email.trim();
        }
      } else {
        // 1. Base contact values
        for (const [baseKey, val] of Object.entries(s.extraFieldValues || {})) {
          if (val && val.trim()) {
            prefilledFieldValues[`${baseKey}${idx}`] = val.trim();
          }
        }
        // 2. Explicit per-tag values entered/edited in the fill-in fields
        for (const [tokenKey, val] of Object.entries(s.fieldValues || {})) {
          if (val && val.trim()) {
            prefilledFieldValues[tokenKey] = val.trim();
          }
        }
        // 3. Core form fields fallback/override
        if (s.personType === "juridica") {
          if (s.lastName.trim() && !prefilledFieldValues[`denumire${idx}`]) {
            prefilledFieldValues[`denumire${idx}`] = s.lastName.trim();
          }
        } else {
          if (s.lastName.trim() && !prefilledFieldValues[`nume${idx}`]) {
            prefilledFieldValues[`nume${idx}`] = s.lastName.trim();
          }
          if (s.lastName.trim() && !prefilledFieldValues[`name${idx}`]) {
            prefilledFieldValues[`name${idx}`] = s.lastName.trim();
          }
          if (s.firstName.trim() && !prefilledFieldValues[`prenume${idx}`]) {
            prefilledFieldValues[`prenume${idx}`] = s.firstName.trim();
          }
        }
        if (s.phone.trim() && !prefilledFieldValues[`telefon${idx}`]) {
          prefilledFieldValues[`telefon${idx}`] = s.phone.trim();
        }
        if (s.email.trim() && !prefilledFieldValues[`email${idx}`]) {
          prefilledFieldValues[`email${idx}`] = s.email.trim();
        }
        if (s.cnp.trim() && !prefilledFieldValues[`cnp${idx}`]) {
          prefilledFieldValues[`cnp${idx}`] = s.cnp.trim();
        }
        if (s.serieCi.trim() && !prefilledFieldValues[`serie${idx}`]) {
          prefilledFieldValues[`serie${idx}`] = s.serieCi.trim();
        }
        if (s.numarCi.trim() && !prefilledFieldValues[`numar_document${idx}`]) {
          prefilledFieldValues[`numar_document${idx}`] = s.numarCi.trim();
        }
        if (s.address.trim() && !prefilledFieldValues[`rezidenta${idx}`]) {
          prefilledFieldValues[`rezidenta${idx}`] = s.address.trim();
        }
      }

      return {
        signerIndex: s.signerIndex,
        label: s.label,
        personType: s.personType,
        mode: s.mode,
        ...(s.isCurrentAgent ? { isCurrentAgent: true } : {}),
        ...(resolvedAgentCode ? { agentDisplayId: resolvedAgentCode } : {}),
        contactId: s.isCurrentAgent ? undefined : s.contactId || undefined,
        contactDisplayId: resolvedContactCode || undefined,
        firstName: s.firstName.trim(),
        lastName: s.lastName.trim(),
        fullName,
        phone: s.phone.trim(),
        email: s.email.trim() || undefined,
        cnp: s.cnp.trim() || undefined,
        serieCi: s.serieCi.trim() || undefined,
        numarCi: s.numarCi.trim() || undefined,
        address: s.address.trim() || undefined,
        prefilledFieldValues,
        token: "",
        status: "pending",
      };
    });
  };

  const handleSaveDraft = async () => {
    setSubmitting("draft");
    try {
      const persistedSignersForm = await ensureManualSignersSavedAsContacts(signersForm);
      const signers = buildSignerRecords(persistedSignersForm);
      const { price: trimmedPrice, propertyAddress: trimmedAddress } = resolveContractPropertyMeta(
        globalFieldValues,
        signers
      );
      const optionalGlobalClearKeys = requestedGlobalFields
        .filter((gf) => !gf.required)
        .map((gf) => gf.key);
      const renderedBlocks = buildRenderedBlocksWithSigners(template.blocks || [], signers, {
        contractCode: initialDraft?.contractCode,
        agentName,
        agentPhone,
        agencyName,
        price: trimmedPrice || undefined,
        propertyAddress: trimmedAddress || undefined,
        clearKeys: optionalGlobalClearKeys,
      });

      let saved: GeneratedContract;
      if (initialDraft?.id) {
        saved = await contractsService.updateGeneratedContract(initialDraft.id, {
          status: "Draft",
          signers,
          renderedBlocks,
          signatureFields: template.signatureFields || [],
          ...(template.optionalVariables && template.optionalVariables.length > 0
            ? { optionalVariables: template.optionalVariables }
            : {}),
          pageCount: template.pageCount || 1,
          ...(trimmedPrice ? { price: trimmedPrice } : {}),
          ...(trimmedAddress ? { propertyAddress: trimmedAddress } : {}),
          agentId: agentUid || undefined,
          ...(normalizedAgentDisplayId ? { agentDisplayId: normalizedAgentDisplayId } : {}),
          agentName,
          agentPhone,
          agencyName,
          createdBy: agentName || agentEmail || undefined,
        });
      } else {
        saved = await contractsService.createGeneratedContract({
          templateId: template.id || template.templateCode,
          templateCode: template.templateCode,
          templateName: template.name,
          documentType: template.documentType,
          status: "Draft",
          signers,
          renderedBlocks,
          signatureFields: template.signatureFields || [],
          ...(template.optionalVariables && template.optionalVariables.length > 0
            ? { optionalVariables: template.optionalVariables }
            : {}),
          pageCount: template.pageCount || 1,
          ...(trimmedPrice ? { price: trimmedPrice } : {}),
          ...(trimmedAddress ? { propertyAddress: trimmedAddress } : {}),
          agentId: agentUid || undefined,
          ...(normalizedAgentDisplayId ? { agentDisplayId: normalizedAgentDisplayId } : {}),
          agentName,
          agentPhone,
          agencyName,
          createdBy: agentName || agentEmail || undefined,
        });
      }

      toast.success("Contractul a fost salvat ca ciornă (Draft).");
      onCreatedOrUpdated?.(saved);
      onClose();
    } catch (err: any) {
      toast.error(err?.message || "Eroare la salvarea ciornei.");
    } finally {
      setSubmitting(null);
    }
  };

  const handleGenerate = async () => {
    for (const gf of requestedGlobalFields) {
      if (gf.required && !String(globalFieldValues[gf.key] || "").trim()) {
        setOpenAccordionKey("global");
        toast.error(`Te rugăm să completezi câmpul obligatoriu „${gf.label}”.`);
        return;
      }
    }

    for (const s of signersForm) {
      if (s.mode === "client_fills") {
        continue;
      }
      if (s.isCurrentAgent) {
        continue;
      }
      if (s.mode === "contact") {
        if (!s.selectedContact && !s.contactId) {
          setOpenAccordionKey(`signer-${s.signerIndex}`);
          toast.error("Te rugăm să selectezi un contact existent.");
          return;
        }
        continue;
      }

      const templateFieldsForSlot = getRequestedDataFieldsForSigner(
        template.blocks || [],
        s.signerIndex,
        {
          isCurrentAgent: false,
          optionalVariables: template.optionalVariables,
        }
      );
      const isPj = s.personType === "juridica";
      const nameTokenKey = isPj ? `denumire${s.signerIndex}` : `name${s.signerIndex}`;
      const prenumeTokenKey = `prenume${s.signerIndex}`;
      const phoneTokenKey = `telefon${s.signerIndex}`;
      const nameField = templateFieldsForSlot.find(
        (f) => f.tokenKey.toLowerCase() === nameTokenKey.toLowerCase()
      );
      const phoneField = templateFieldsForSlot.find(
        (f) => f.tokenKey.toLowerCase() === phoneTokenKey.toLowerCase()
      );
      const prenumeField = templateFieldsForSlot.find(
        (f) => f.tokenKey.toLowerCase() === prenumeTokenKey.toLowerCase()
      );
      const isNameRequired = nameField ? nameField.required !== false : true;
      const isPhoneRequired = phoneField ? phoneField.required !== false : true;

      const hasName = Boolean(s.firstName.trim() || s.lastName.trim());
      if (isNameRequired && !hasName) {
        setOpenAccordionKey(`signer-${s.signerIndex}`);
        toast.error(
          isPj
            ? "Te rugăm să completezi denumirea societății."
            : "Te rugăm să completezi numele."
        );
        return;
      }
      if (!isPj && prenumeField && prenumeField.required !== false && !s.firstName.trim()) {
        setOpenAccordionKey(`signer-${s.signerIndex}`);
        toast.error(`Te rugăm să completezi câmpul obligatoriu „${prenumeField.label}”.`);
        return;
      }
      if (isPhoneRequired && !s.phone.trim()) {
        setOpenAccordionKey(`signer-${s.signerIndex}`);
        toast.error("Te rugăm să completezi numărul de telefon.");
        return;
      }
      if (s.phone.trim()) {
        const existingMatch = findExistingContactByPhone(contacts, s.phone);
        if (existingMatch && existingMatch.contact.id !== s.contactId) {
          setOpenAccordionKey(`signer-${s.signerIndex}`);
          toast.error(
            `Există deja un contact cu acest număr de telefon (${existingMatch.item.name}). Folosește sau editează contactul existent.`
          );
          return;
        }
      }

      const essentialFieldKeys = isPj
        ? new Set(["denumire", "telefon"])
        : new Set(["nume", "name", "prenume", "telefon"]);
      for (const field of templateFieldsForSlot) {
        if (essentialFieldKeys.has(field.fieldKey) && !field.tokenKey.startsWith("mustache_")) {
          continue;
        }
        if (field.required === false) {
          continue;
        }
        if (!String(s.fieldValues[field.tokenKey] || "").trim()) {
          setOpenAccordionKey(`signer-${s.signerIndex}`);
          toast.error(`Te rugăm să completezi câmpul obligatoriu „${field.label}”.`);
          return;
        }
      }
    }

    setSubmitting("generate");
    try {
      // Auto-create CRM contacts for manual signers so they get permanent C... IDs in DB & PDF
      const persistedSignersForm = await ensureManualSignersSavedAsContacts(signersForm);
      const baseSigners = buildSignerRecords(persistedSignersForm);
      const { price: trimmedPrice, propertyAddress: trimmedAddress } = resolveContractPropertyMeta(
        globalFieldValues,
        baseSigners
      );
      const optionalGlobalClearKeys = requestedGlobalFields
        .filter((gf) => !gf.required)
        .map((gf) => gf.key);
      const tempBlocks = buildRenderedBlocksWithSigners(template.blocks || [], baseSigners, {
        contractCode: initialDraft?.contractCode,
        agentName,
        agentPhone,
        agencyName,
        price: trimmedPrice || undefined,
        propertyAddress: trimmedAddress || undefined,
        clearKeys: optionalGlobalClearKeys,
      });

      // 1. Create or update the generated_contracts record first so we have a permanent contractId & contractCode
      let contractDoc: GeneratedContract;
      if (initialDraft?.id) {
        contractDoc = await contractsService.updateGeneratedContract(initialDraft.id, {
          status: "Trimis",
          signers: baseSigners,
          renderedBlocks: tempBlocks,
          signatureFields: template.signatureFields || [],
          ...(template.optionalVariables && template.optionalVariables.length > 0
            ? { optionalVariables: template.optionalVariables }
            : {}),
          pageCount: template.pageCount || 1,
          ...(trimmedPrice ? { price: trimmedPrice } : {}),
          ...(trimmedAddress ? { propertyAddress: trimmedAddress } : {}),
          agentId: agentUid || undefined,
          ...(normalizedAgentDisplayId ? { agentDisplayId: normalizedAgentDisplayId } : {}),
          agentName,
          agentPhone,
          agencyName,
          createdBy: agentName || agentEmail || undefined,
        });
      } else {
        contractDoc = await contractsService.createGeneratedContract({
          templateId: template.id || template.templateCode,
          templateCode: template.templateCode,
          templateName: template.name,
          documentType: template.documentType,
          status: "Trimis",
          signers: baseSigners,
          renderedBlocks: tempBlocks,
          signatureFields: template.signatureFields || [],
          ...(template.optionalVariables && template.optionalVariables.length > 0
            ? { optionalVariables: template.optionalVariables }
            : {}),
          pageCount: template.pageCount || 1,
          ...(trimmedPrice ? { price: trimmedPrice } : {}),
          ...(trimmedAddress ? { propertyAddress: trimmedAddress } : {}),
          agentId: agentUid || undefined,
          ...(normalizedAgentDisplayId ? { agentDisplayId: normalizedAgentDisplayId } : {}),
          agentName,
          agentPhone,
          agencyName,
          createdBy: agentName || agentEmail || undefined,
        });
      }

      // Re-interpolate with the final assigned contractCode
      const finalRenderedBlocks = buildRenderedBlocksWithSigners(template.blocks || [], baseSigners, {
        contractCode: contractDoc.contractCode,
        agentName,
        agentPhone,
        agencyName,
        price: trimmedPrice || undefined,
        propertyAddress: trimmedAddress || undefined,
        clearKeys: optionalGlobalClearKeys,
      });

      // 2. Register cryptographic signing sessions on the backend (returns signers populated with unique tokens + server-verified creatorAudit)
      const { signers: signersWithTokens, creatorAudit } =
        await contractsService.registerSigningSessions({
          contractId: contractDoc.id || contractDoc.contractCode,
          contractCode: contractDoc.contractCode,
          templateCode: template.templateCode,
          templateName: template.name,
          documentType: template.documentType,
          renderedBlocks: finalRenderedBlocks,
          signatureFields: template.signatureFields || [],
          ...(template.optionalVariables && template.optionalVariables.length > 0
            ? { optionalVariables: template.optionalVariables }
            : {}),
          pageCount: template.pageCount || 1,
          agentDisplayId: normalizedAgentDisplayId || undefined,
          agentName,
          agentPhone,
          agencyName,
          signers: baseSigners,
        });

      // 3. Persist tokens, finalized renderedBlocks & creatorAudit back into generated_contracts
      const finalized = contractDoc.id
        ? await contractsService.updateGeneratedContract(contractDoc.id, {
            status: "Trimis",
            signers: signersWithTokens,
            renderedBlocks: finalRenderedBlocks,
            ...(creatorAudit ? { creatorAudit } : {}),
          })
        : {
            ...contractDoc,
            signers: signersWithTokens,
            renderedBlocks: finalRenderedBlocks,
            ...(creatorAudit ? { creatorAudit } : {}),
          };

      setGeneratedResult(finalized);
      setOpenAccordionKey(
        finalized.signers?.[0] ? `generated-${finalized.signers[0].signerIndex}` : null
      );
      onCreatedOrUpdated?.(finalized);
      toast.success("Contractul a fost generat! Link-urile de semnare sunt pregătite.");
    } catch (err: any) {
      toast.error(err?.message || "Eroare la generarea contractului.");
    } finally {
      setSubmitting(null);
    }
  };

  const handleCopyLink = async (token: string) => {
    const url = getPublicSigningUrl(token);
    const copiedOk = await copyTextToClipboard(url);
    if (copiedOk) {
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(null), 2000);
      toast.success("Link-ul de semnare a fost copiat!");
    } else {
      toast.error("Nu s-a putut copia link-ul.");
    }
  };

  const handleDownloadGeneratedPdf = async () => {
    if (!generatedResult) return;
    setDownloadingPdf(true);
    try {
      const pdf = await contractsService.renderPdf({
        title: generatedResult.templateName,
        documentType: generatedResult.documentType,
        documentCode: generatedResult.contractCode,
        agencyName: generatedResult.agencyName || agencyName,
        blocks: generatedResult.renderedBlocks || [],
        signatureFields: generatedResult.signatureFields || [],
        showSignaturePlaceholders: true,
        signers: generatedResult.signers,
        includeAuditAnnex: Boolean(generatedResult.creatorAudit),
        creatorAudit: generatedResult.creatorAudit,
      });
      downloadPdfFromBase64(pdf.pdfBase64, `${generatedResult.contractCode}_${generatedResult.templateName}.pdf`);
    } catch (err: any) {
      toast.error(err?.message || "Eroare la descărcarea PDF-ului.");
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[300]">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/30 backdrop-blur-xs"
      />

      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
        className="fixed inset-y-0 right-0 z-[301] w-[calc(100vw-3.5rem)] md:w-[30%] md:min-w-[320px] md:max-w-[30%] bg-white shadow-2xl border-l border-gray-200 flex flex-col font-sans"
      >
        {/* Drawer Header */}
        <div className="h-[64px] sm:h-14 px-4 sm:px-5 border-b border-gray-200 flex items-center justify-between gap-2 shrink-0 bg-white select-none">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 sm:w-7 sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/15 flex items-center justify-center text-brand-navy shrink-0">
              <FileSignature size={14} />
            </span>
            <h3 className="text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
              {generatedResult ? "Contract generat" : "Folosește contract"}
            </h3>
            <span className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-normal px-2 py-0.5 rounded bg-brand-navy/10 text-brand-navy tabular-nums shrink-0">
              <FileSignature size={11} className="text-brand-navy/60 shrink-0" />
              <span>{(generatedResult?.contractCode || template.templateCode).replace(/^#+/, "")}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer shrink-0 focus:outline-none"
            title="Închide meniul"
            aria-label="Închide meniul"
          >
            <X size={15} />
          </button>
        </div>

        {/* Template subtitle sub-bar */}
        <div className="px-5 py-2 border-b border-gray-100 bg-gray-50/50 text-[13px] sm:text-[11px] text-gray-500 truncate shrink-0">
          {template.name} • {template.documentType}
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-6 bg-gray-50/60">
          {generatedResult ? (
            /* POST-GENERATE STATE */
            <div className="space-y-5">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3">
                <CheckCircle2 size={20} className="text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-[13px] sm:text-xs font-semibold text-emerald-900">
                    Contractul #{generatedResult.contractCode} a fost generat cu succes!
                  </h3>
                  <p className="text-[13px] sm:text-[11px] text-emerald-800/80 mt-0.5 leading-relaxed">
                    Statusul contractului este <strong>Trimis</strong>. Trimite fiecărui semnatar link-ul
                    unic de mai jos prin WhatsApp sau copiază-l direct.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {generatedResult.signers.map((signer) => {
                  const signUrl = getPublicSigningUrl(signer.token);
                  const greetingName =
                    signer.mode === "client_fills" ? "" : signer.fullName ? `, ${signer.fullName}` : "";
                  const waMessage = `Bună ziua${greetingName}! Vă transmitem spre semnare electronică documentul „${generatedResult.templateName}” (${generatedResult.contractCode}). Puteți vizualiza și semna contractul accesând link-ul securizat: ${signUrl}`;
                  const waUrl = buildWhatsAppUrl(signer.phone, waMessage);
                  const genKey = `generated-${signer.signerIndex}`;
                  const genTitle = `${
                    signer.mode === "client_fills"
                      ? "Clientul completează"
                      : signer.fullName || `Persoana ${signer.signerIndex}`
                  }${signer.isCurrentAgent ? " (Agent curent)" : ""} — Persoana ${signer.signerIndex}`;

                  return (
                    <AccordionSection
                      key={signer.token || signer.signerIndex}
                      title={genTitle}
                      isOpen={openAccordionKey === genKey}
                      onToggle={() => toggleAccordion(genKey)}
                    >
                      {signer.phone && (
                        <div className="text-[13px] sm:text-[11px] text-gray-500">
                          Telefon: <strong className="text-gray-700 tabular-nums">{signer.phone}</strong>
                        </div>
                      )}

                      {/* Read-only link + Copy button */}
                      <div>
                        <label className="block text-[12px] sm:text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">
                          {signer.isCurrentAgent
                            ? "Link separat de semnare (Agent)"
                            : "Link unic de semnare"}
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            readOnly
                            value={signUrl}
                            onFocus={(e) => e.currentTarget.select()}
                            className="flex-1 h-[48px] sm:h-9 px-3 rounded-md border border-gray-200 bg-gray-50 text-[13px] sm:text-[11px] font-mono text-gray-700 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleCopyLink(signer.token)}
                            className="h-[48px] sm:h-9 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                          >
                            {copiedToken === signer.token ? (
                              <>
                                <Check size={13} className="text-emerald-600" />
                                <span className="text-emerald-700">Copiat</span>
                              </>
                            ) : (
                              <>
                                <Copy size={13} />
                                <span>Copiază link</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {signer.isCurrentAgent ? (
                        <a
                          href={signUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full h-[48px] sm:h-9 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-xs"
                        >
                          <ExternalLink size={14} className="text-brand-gold" />
                          <span>Deschide și semnează ca agent</span>
                        </a>
                      ) : (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full h-[48px] sm:h-9 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] sm:text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-xs"
                        >
                          <MessageCircle size={15} />
                          <span>Trimite pe WhatsApp</span>
                        </a>
                      )}
                    </AccordionSection>
                  );
                })}
              </div>
            </div>
          ) : (
            /* SIGNER INPUT FORM */
            <div className="space-y-3">
              {requestedGlobalFields.length > 0 && (
                <AccordionSection
                  title="Detalii contract"
                  isOpen={openAccordionKey === "global"}
                  onToggle={() => toggleAccordion("global")}
                >
                  {requestedGlobalFields.map((gf) => {
                    const isGlobalOptional = !gf.required;
                    return (
                      <div key={gf.key} className="space-y-1.5">
                        <label className="block text-[13px] sm:text-xs font-semibold text-brand-navy">
                          {gf.label}
                          {isGlobalOptional ? (
                            <span className="text-gray-400 font-normal ml-1">(opțional)</span>
                          ) : (
                            <span className="text-red-500 ml-0.5">*</span>
                          )}
                        </label>
                        <input
                          type={gf.inputType === "date" ? "date" : "text"}
                          value={globalFieldValues[gf.key] || ""}
                          onChange={(e) =>
                            setGlobalFieldValues((prev) => ({ ...prev, [gf.key]: e.target.value }))
                          }
                          placeholder={gf.placeholder || ""}
                          className="w-full h-[48px] sm:h-9 px-3 rounded-md border border-gray-200 bg-white text-[13px] sm:text-xs text-gray-900 focus:outline-none focus:border-brand-gold"
                        />
                      </div>
                    );
                  })}
                </AccordionSection>
              )}

              {(() => {
                const agentSignersWithFields = signersForm
                  .map((signer, idx) => ({
                    signer,
                    idx,
                    fields: signer.isCurrentAgent
                      ? getRequestedDataFieldsForSigner(
                          template.blocks || [],
                          signer.signerIndex,
                          {
                            isCurrentAgent: true,
                            optionalVariables: template.optionalVariables,
                          }
                        )
                      : [],
                  }))
                  .filter((entry) => entry.signer.isCurrentAgent && entry.fields.length > 0);

                const visibleSigners = signersForm
                  .map((signer, idx) => ({ signer, idx }))
                  .filter(({ signer }) => !signer.isCurrentAgent);

                const renderDynamicTemplateFieldInput = (
                  idx: number,
                  signer: SignerFormState,
                  field: RequestedSignerField
                ) => {
                  const val = signer.fieldValues[field.tokenKey] ?? "";
                  const isOptional = field.required === false;

                  return (
                    <div key={field.tokenKey}>
                      <label className="block text-[13px] sm:text-[11px] font-medium text-gray-600 truncate mb-1">
                        {field.label}
                        {isOptional ? (
                          <span className="text-gray-400 font-normal ml-1">(opțional)</span>
                        ) : !signer.isCurrentAgent ? (
                          <span className="text-red-500 ml-0.5">*</span>
                        ) : null}
                      </label>
                      {field.inputType === "select_doc_type" ? (
                        <select
                          value={val}
                          onChange={(e) =>
                            updateSignerFieldValue(idx, field.tokenKey, field.fieldKey, e.target.value)
                          }
                          className="w-full h-[44px] sm:h-8 px-2 rounded-md border border-gray-200 bg-white text-[13px] sm:text-xs text-gray-900 focus:outline-none focus:border-brand-gold"
                        >
                          <option value="">Selectează...</option>
                          <option value="CI">Carte de identitate (CI)</option>
                          <option value="BI">Buletin de identitate (BI)</option>
                          <option value="Pașaport">Pașaport</option>
                          <option value="Permis ședere">Permis de ședere</option>
                        </select>
                      ) : (
                        <input
                          type={
                            field.inputType === "date"
                              ? "date"
                              : field.inputType === "email"
                              ? "email"
                              : field.inputType === "tel"
                              ? "tel"
                              : "text"
                          }
                          value={val}
                          onChange={(e) =>
                            updateSignerFieldValue(idx, field.tokenKey, field.fieldKey, e.target.value)
                          }
                          placeholder={field.placeholder || ""}
                          className="w-full h-[44px] sm:h-8 px-2.5 rounded-md border border-gray-200 bg-white text-[13px] sm:text-xs text-gray-900 focus:outline-none focus:border-brand-gold"
                        />
                      )}
                    </div>
                  );
                };

                return (
                  <>
                    {agentSignersWithFields.map(({ signer, idx, fields }) => {
                      const agentKey = `agent-${signer.signerIndex}`;
                      return (
                        <AccordionSection
                          key={agentKey}
                          title={`Persoana ${signer.signerIndex} — ${signer.label} (Agent curent)`}
                          isOpen={openAccordionKey === agentKey}
                          onToggle={() => toggleAccordion(agentKey)}
                        >
                          <p className="text-[13px] sm:text-[11px] text-gray-400">
                            Opțional acum sau la semnare
                          </p>
                          <div className="grid grid-cols-1 gap-3">
                            {fields.map((field) => renderDynamicTemplateFieldInput(idx, signer, field))}
                          </div>
                        </AccordionSection>
                      );
                    })}

                    {visibleSigners.map(({ signer, idx }) => {
                  const templateFieldsForSlot = getRequestedDataFieldsForSigner(
                    template.blocks || [],
                    signer.signerIndex,
                    {
                      isCurrentAgent: false,
                      optionalVariables: template.optionalVariables,
                    }
                  );
                  const isPj = signer.personType === "juridica";
                  const essentialFieldKeys = isPj
                    ? new Set(["denumire", "telefon"])
                    : new Set(["nume", "name", "prenume", "telefon"]);
                  const extraTemplateFieldsForManual = templateFieldsForSlot.filter(
                    (f) => !essentialFieldKeys.has(f.fieldKey) || f.tokenKey.startsWith("mustache_")
                  );
                  const propertyFieldsForContact = templateFieldsForSlot.filter((f) =>
                    CONTRACT_PROPERTY_PLACEHOLDER_KEYS.has(f.fieldKey)
                  );
                  const signerKey = `signer-${signer.signerIndex}`;

                  return (
                    <AccordionSection
                      key={signerKey}
                      title={`Persoana ${signer.signerIndex} — ${signer.label}`}
                      isOpen={openAccordionKey === signerKey}
                      onToggle={() => toggleAccordion(signerKey)}
                    >
                      <>
                        {/* 3-Option Mode Toggle (same segmented style as Adaugă lead) */}
                        <div className="grid grid-cols-3 gap-1 bg-gray-100 p-1 rounded-lg">
                          <button
                            type="button"
                            onClick={() => updateSigner(idx, { mode: "contact" })}
                            className={`h-[40px] sm:h-7 px-2 text-[13px] sm:text-[11px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                              signer.mode === "contact"
                                ? "bg-white text-brand-navy shadow-xs"
                                : "text-gray-600 hover:text-brand-navy"
                            }`}
                          >
                            <Users size={12} />
                            <span className="truncate">Contact existent</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateSigner(idx, {
                                mode: "manual",
                                contactId: "",
                                contactDisplayId: "",
                                selectedContact: null,
                              })
                            }
                            className={`h-[40px] sm:h-7 px-2 text-[13px] sm:text-[11px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                              signer.mode === "manual"
                                ? "bg-white text-brand-navy shadow-xs"
                                : "text-gray-600 hover:text-brand-navy"
                            }`}
                          >
                            <UserPlus size={12} />
                            <span className="truncate">Manual</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateSigner(idx, {
                                mode: "client_fills",
                                contactId: "",
                                contactDisplayId: "",
                                selectedContact: null,
                              })
                            }
                            className={`h-[40px] sm:h-7 px-2 text-[13px] sm:text-[11px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                              signer.mode === "client_fills"
                                ? "bg-white text-brand-navy shadow-xs"
                                : "text-gray-600 hover:text-brand-navy"
                            }`}
                          >
                            <UserPen size={12} />
                            <span className="truncate">Clientul completează</span>
                          </button>
                        </div>

                        {/* Mode 1: Contact existent */}
                        {signer.mode === "contact" && (
                          <div className="space-y-3">
                            <ContactTagsPicker
                              label="Contact"
                              placeholder={`Caută ${(signer.label || "contact").split("/")[0].trim().toLowerCase()}...`}
                              entityLabel={(signer.label || "Contact").split("/")[0].trim()}
                              contacts={contacts}
                              selected={signer.selectedContact ? [signer.selectedContact] : []}
                              onChange={(nextList) => handleContactPickerChange(idx, nextList)}
                              singleSelect
                              singleColumn
                              allowInlineEdit
                              autoEditContactKey={pendingAutoEditBySlot[signer.signerIndex] || null}
                              onAutoEditHandled={() =>
                                setPendingAutoEditBySlot((prev) => {
                                  if (!(signer.signerIndex in prev)) return prev;
                                  const next = { ...prev };
                                  delete next[signer.signerIndex];
                                  return next;
                                })
                              }
                              onSwitchToManual={(pending) => {
                                const parts = pending.trim().split(/\s+/);
                                updateSigner(idx, {
                                  mode: "manual",
                                  contactId: "",
                                  contactDisplayId: "",
                                  selectedContact: null,
                                  lastName: parts[0] || "",
                                  firstName: parts.slice(1).join(" "),
                                });
                              }}
                            />
                            {propertyFieldsForContact.length > 0 && (
                              <div className="grid grid-cols-1 gap-3 pt-1">
                                {propertyFieldsForContact.map((field) =>
                                  renderDynamicTemplateFieldInput(idx, signer, field)
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Mode 2: Manual — core contact fields + ALL template fields (auto-saves as C... contact on submit) */}
                        {signer.mode === "manual" && (
                          <div className="grid grid-cols-1 gap-3">
                            <div>
                              <label className="block text-[13px] sm:text-[11px] font-medium text-gray-600 mb-1">
                                {isPj ? "Denumire societate" : "Nume"}{" "}
                                {(() => {
                                  const nameField = templateFieldsForSlot.find(
                                    (f) =>
                                      f.tokenKey.toLowerCase() ===
                                        `${isPj ? "denumire" : "nume"}${signer.signerIndex}` ||
                                      (!isPj && f.tokenKey.toLowerCase() === `name${signer.signerIndex}`)
                                  );
                                  const required = nameField ? nameField.required !== false : true;
                                  return required ? (
                                    <span className="text-red-500">*</span>
                                  ) : (
                                    <span className="text-gray-400 font-normal">(opțional)</span>
                                  );
                                })()}
                              </label>
                              <input
                                type="text"
                                value={signer.lastName}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  const key = isPj ? "denumire" : "nume";
                                  updateSignerFieldValue(idx, `${key}${signer.signerIndex}`, key, v);
                                }}
                                placeholder={isPj ? "ex: SC Exemplu SRL" : "ex: Popescu"}
                                className="w-full h-[44px] sm:h-8 px-2.5 rounded-md border border-gray-200 bg-white text-[13px] sm:text-xs text-gray-900 focus:outline-none focus:border-brand-gold"
                              />
                            </div>

                            {!isPj && (
                              <div>
                                <label className="block text-[13px] sm:text-[11px] font-medium text-gray-600 mb-1">
                                  Prenume{" "}
                                  {templateFieldsForSlot.some(
                                    (f) =>
                                      f.tokenKey.toLowerCase() === `prenume${signer.signerIndex}` &&
                                      f.required !== false
                                  ) ? (
                                    <span className="text-red-500">*</span>
                                  ) : (
                                    <span className="text-gray-400 font-normal">(opțional)</span>
                                  )}
                                </label>
                                <input
                                  type="text"
                                  value={signer.firstName}
                                  onChange={(e) =>
                                    updateSignerFieldValue(
                                      idx,
                                      `prenume${signer.signerIndex}`,
                                      "prenume",
                                      e.target.value
                                    )
                                  }
                                  placeholder="ex: Andrei"
                                  className="w-full h-[44px] sm:h-8 px-2.5 rounded-md border border-gray-200 bg-white text-[13px] sm:text-xs text-gray-900 focus:outline-none focus:border-brand-gold"
                                />
                              </div>
                            )}

                            <div>
                              <label className="block text-[13px] sm:text-[11px] font-medium text-gray-600 mb-1">
                                Telefon{" "}
                                {(() => {
                                  const phoneField = templateFieldsForSlot.find(
                                    (f) => f.tokenKey.toLowerCase() === `telefon${signer.signerIndex}`
                                  );
                                  const required = phoneField ? phoneField.required !== false : true;
                                  return required ? (
                                    <span className="text-red-500">*</span>
                                  ) : (
                                    <span className="text-gray-400 font-normal">(opțional)</span>
                                  );
                                })()}
                              </label>
                              <input
                                type="tel"
                                value={signer.phone}
                                onChange={(e) =>
                                  updateSignerFieldValue(
                                    idx,
                                    `telefon${signer.signerIndex}`,
                                    "telefon",
                                    e.target.value
                                  )
                                }
                                placeholder="ex: 0722 123 456"
                                className="w-full h-[44px] sm:h-8 px-2.5 rounded-md border border-gray-200 bg-white text-[13px] sm:text-xs text-gray-900 focus:outline-none focus:border-brand-gold"
                              />
                            </div>

                            {(() => {
                              const duplicateMatch = findExistingContactByPhone(contacts, signer.phone);
                              if (!duplicateMatch) return null;
                              return (
                                <div>
                                  <DuplicateContactPhoneWarning
                                    matched={duplicateMatch}
                                    onUse={(m) =>
                                      handleResolveDuplicateContact(idx, signer.signerIndex, m, false)
                                    }
                                    onEdit={(m) =>
                                      handleResolveDuplicateContact(idx, signer.signerIndex, m, true)
                                    }
                                  />
                                </div>
                              );
                            })()}

                            {extraTemplateFieldsForManual.map((field) =>
                              renderDynamicTemplateFieldInput(idx, signer, field)
                            )}
                          </div>
                        )}

                        {/* Mode 3: Clientul completează */}
                        {signer.mode === "client_fills" && (
                          <div className="space-y-3">
                            <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-3 space-y-2">
                              {templateFieldsForSlot.length > 0 ? (
                                <>
                                  <p className="text-[13px] sm:text-[11px] font-medium text-gray-700">
                                    Clientul va completa înainte de semnare:
                                  </p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {templateFieldsForSlot.map((field) => (
                                      <span
                                        key={field.tokenKey}
                                        className="px-2 py-0.5 rounded bg-white border border-gray-200 text-[13px] sm:text-[11px] text-gray-700"
                                      >
                                        {field.label}
                                        {field.required === false && (
                                          <span className="text-gray-400 ml-1">(opțional)</span>
                                        )}
                                      </span>
                                    ))}
                                  </div>
                                </>
                              ) : (
                                <p className="text-[13px] sm:text-[11px] text-gray-600">
                                  Șablonul nu solicită câmpuri suplimentare pentru acest semnatar — clientul va citi și semna direct.
                                </p>
                              )}
                            </div>

                            <div>
                              <label className="block text-[13px] sm:text-[11px] font-medium text-gray-600 mb-1">
                                Telefon <span className="text-gray-400 font-normal">(opțional — pentru trimitere WhatsApp)</span>
                              </label>
                              <input
                                type="tel"
                                value={signer.phone}
                                onChange={(e) => updateSigner(idx, { phone: e.target.value })}
                                placeholder="ex: 0722 123 456"
                                className="w-full h-[44px] sm:h-8 px-2.5 rounded-md border border-gray-200 bg-white text-[13px] sm:text-xs text-gray-900 focus:outline-none focus:border-brand-gold"
                              />
                            </div>
                          </div>
                        )}
                      </>
                    </AccordionSection>
                  );
                })}
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {/* Drawer Footer */}
        <div className="p-4 border-t border-gray-200 bg-gray-50/80 shrink-0 flex items-center justify-end gap-2">
          {generatedResult ? (
            <>
              <button
                type="button"
                onClick={handleDownloadGeneratedPdf}
                disabled={downloadingPdf}
                className="h-[44px] sm:h-8 px-3 text-[14px] sm:text-[12px] font-normal text-gray-600 hover:text-brand-navy bg-white border border-gray-200 hover:bg-gray-100 rounded-md transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
              >
                {downloadingPdf ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                <span>Descarcă PDF</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-[44px] sm:h-8 px-4 text-[14px] sm:text-[12px] font-semibold bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md transition-colors cursor-pointer shadow-xs"
              >
                Închide
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={submitting !== null}
                className="h-[44px] sm:h-8 px-3 text-[14px] sm:text-[12px] font-normal text-gray-600 hover:text-brand-navy bg-white border border-gray-200 hover:bg-gray-100 rounded-md transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
              >
                {submitting === "draft" ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Save size={13} />
                )}
                <span>Salvează ca ciornă</span>
              </button>

              <button
                type="button"
                onClick={handleGenerate}
                disabled={submitting !== null}
                className="h-[44px] sm:h-8 px-4 text-[14px] sm:text-[12px] font-semibold bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md transition-colors flex items-center gap-2 disabled:opacity-50 cursor-pointer shadow-xs"
              >
                {submitting === "generate" ? (
                  <Loader2 size={13} className="animate-spin text-brand-gold" />
                ) : (
                  <Send size={14} className="text-brand-gold" />
                )}
                <span>Generează</span>
              </button>
            </>
          )}
        </div>
      </motion.aside>
    </div>
  );
};
