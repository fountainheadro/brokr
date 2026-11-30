import React, { useEffect, useState } from "react";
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
} from "lucide-react";
import toast from "react-hot-toast";
import type { Contact } from "../../services/contactsService";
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
  getRequestedDataFieldsForSigner,
  getRequiredSignerSlotsFromTemplate,
  interpolateContractBlocks,
  type ContractBlock,
  type ContractPersonType,
  type ContractSigner,
  type ContractSignerMode,
  type ContractTemplate,
  type GeneratedContract,
  type SignerSlotIndex,
} from "../../types/contracts";

export interface UseContractDrawerProps {
  isOpen: boolean;
  template: ContractTemplate | null;
  initialDraft?: GeneratedContract | null;
  contacts: Contact[];
  leads: Lead[];
  agentName?: string;
  agentPhone?: string;
  agencyName?: string;
  onClose: () => void;
  onCreatedOrUpdated?: (contract: GeneratedContract) => void;
}

interface SignerFormState {
  signerIndex: SignerSlotIndex;
  label: string;
  personType: ContractPersonType;
  mode: ContractSignerMode;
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

function buildRenderedBlocksWithSigners(
  blocks: ContractBlock[],
  signers: ContractSigner[],
  meta?: {
    contractCode?: string;
    agentName?: string;
    agentPhone?: string;
    agencyName?: string;
  }
): ContractBlock[] {
  // 1. Interpolate {{mustache}} variables (automatically skips client_fills signers)
  let rendered = interpolateContractBlocks(blocks || [], signers, meta);

  // 2. Apply [bracketN] values ONLY for signers whose data was provided by agent (contact / manual)
  const agentProvidedValues: Record<string, string> = {};
  for (const s of signers) {
    if (s.mode === "client_fills") continue;
    if (s.prefilledFieldValues) {
      Object.assign(agentProvidedValues, s.prefilledFieldValues);
    }
  }
  if (Object.keys(agentProvidedValues).length > 0) {
    rendered = applyBracketPlaceholders(rendered, agentProvidedValues);
  }
  return rendered;
}

export const UseContractDrawer: React.FC<UseContractDrawerProps> = ({
  isOpen,
  template,
  initialDraft = null,
  contacts,
  agentName = "",
  agentPhone = "",
  agencyName = "",
  onClose,
  onCreatedOrUpdated,
}) => {
  const [signersForm, setSignersForm] = useState<SignerFormState[]>([]);
  const [submitting, setSubmitting] = useState<"draft" | "generate" | null>(null);
  const [generatedResult, setGeneratedResult] = useState<GeneratedContract | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pendingAutoEditBySlot, setPendingAutoEditBySlot] = useState<Record<number, string>>({});

  // Initialize form whenever drawer opens with a template (or draft)
  useEffect(() => {
    if (!isOpen || !template) return;
    setGeneratedResult(null);
    setSubmitting(null);
    setPendingAutoEditBySlot({});

    if (initialDraft && Array.isArray(initialDraft.signers) && initialDraft.signers.length > 0) {
      setSignersForm(
        initialDraft.signers.map((s) => {
          const matchedContact = s.contactId
            ? contacts.find((c) => c.id === s.contactId || c.contactId === s.contactDisplayId)
            : undefined;
          const selectedContact: SelectedContactItem | null =
            s.mode === "contact" && (s.contactId || s.fullName)
              ? {
                  id: matchedContact?.id || s.contactId || "",
                  code: matchedContact?.contactId || s.contactDisplayId || "",
                  name: s.fullName || `${s.lastName} ${s.firstName}`.trim(),
                  phone: s.phone || "",
                }
              : null;

          return {
            signerIndex: s.signerIndex,
            label: s.label || `Semnatar ${s.signerIndex}`,
            personType:
              s.personType ||
              template.signerPersonTypes?.[s.signerIndex] ||
              "fizica",
            mode: s.mode || "manual",
            contactId: s.contactId || "",
            contactDisplayId: s.contactDisplayId || "",
            selectedContact,
            firstName: s.firstName || "",
            lastName: s.lastName || "",
            phone: s.phone || "",
            email: s.email || "",
            cnp: s.cnp || "",
            serieCi: s.serieCi || "",
            numarCi: s.numarCi || "",
            address: s.address || "",
            extraFieldValues: matchedContact
              ? extractBasePlaceholderValuesFromContact(matchedContact)
              : {},
          };
        })
      );
      return;
    }

    // Derive unique signers ordered by signerIndex from BOTH signatureFields and inline [placeholderN] tokens
    const slotLabels = new Map<SignerSlotIndex, string>();
    for (const f of template.signatureFields || []) {
      if (!slotLabels.has(f.signerIndex)) {
        slotLabels.set(f.signerIndex, f.label || `Semnatar ${f.signerIndex}`);
      }
    }
    const orderedSlots = getRequiredSignerSlotsFromTemplate(
      template.blocks || [],
      template.signatureFields
    );

    setSignersForm(
      orderedSlots.map((signerIndex) => ({
        signerIndex,
        label: slotLabels.get(signerIndex) || `Persoana ${signerIndex}`,
        personType: template.signerPersonTypes?.[signerIndex] || "fizica",
        mode: "contact",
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
      }))
    );
  }, [isOpen, template, initialDraft, contacts]);

  if (!isOpen || !template) return null;

  const updateSigner = (index: number, patch: Partial<SignerFormState>) => {
    setSignersForm((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };

  const handleContactPickerChange = (index: number, nextList: SelectedContactItem[]) => {
    const picked = nextList[nextList.length - 1] || null;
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
        extraFieldValues: {},
      });
      return;
    }

    const matched = contacts.find(
      (c) => (picked.id && c.id === picked.id) || (picked.code && c.contactId === picked.code)
    );

    if (matched) {
      const isJuridica = matched.personType === "juridica";
      const companyName = matched.companyDetails?.denumireSocietate?.trim() || "";
      const pickedParts = picked.name.trim().split(/\s+/);
      const matchedName = isJuridica
        ? companyName
        : `${matched.firstName || ""} ${matched.lastName || ""}`.trim();
      const nameEdited = Boolean(picked.name.trim() && matchedName && picked.name.trim() !== matchedName);
      updateSigner(index, {
        selectedContact: picked,
        contactId: matched.id || picked.id,
        contactDisplayId: matched.contactId || picked.code,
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
        extraFieldValues: extractBasePlaceholderValuesFromContact(matched),
      });
    } else {
      const parts = picked.name.trim().split(/\s+/);
      updateSigner(index, {
        selectedContact: picked,
        contactId: picked.id,
        contactDisplayId: picked.code,
        lastName: parts[0] || "",
        firstName: parts.slice(1).join(" "),
        phone: picked.phone || "",
        extraFieldValues: {},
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
    updateSigner(index, {
      mode: "contact",
      selectedContact: picked,
      contactId: contact.id || picked.id,
      contactDisplayId: contact.contactId || picked.code,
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
      extraFieldValues: extractBasePlaceholderValuesFromContact(contact),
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

  const buildSignerRecords = (): ContractSigner[] => {
    return signersForm.map((s) => {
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

      const fullName = `${s.lastName.trim()} ${s.firstName.trim()}`.trim() || s.label;
      const idx = s.signerIndex;
      const prefilledFieldValues: Record<string, string> = {};
      for (const [baseKey, val] of Object.entries(s.extraFieldValues || {})) {
        if (val && val.trim()) {
          prefilledFieldValues[`${baseKey}${idx}`] = val.trim();
        }
      }
      if (s.personType === "juridica") {
        if (s.lastName.trim() && !prefilledFieldValues[`denumire${idx}`]) {
          prefilledFieldValues[`denumire${idx}`] = s.lastName.trim();
        }
      } else {
        if (s.lastName.trim()) prefilledFieldValues[`name${idx}`] = s.lastName.trim();
        if (s.firstName.trim()) prefilledFieldValues[`prenume${idx}`] = s.firstName.trim();
      }
      if (s.phone.trim()) prefilledFieldValues[`telefon${idx}`] = s.phone.trim();
      if (s.email.trim()) prefilledFieldValues[`email${idx}`] = s.email.trim();
      if (s.cnp.trim()) prefilledFieldValues[`cnp${idx}`] = s.cnp.trim();
      if (s.serieCi.trim()) prefilledFieldValues[`serie${idx}`] = s.serieCi.trim();
      if (s.numarCi.trim()) prefilledFieldValues[`numar_document${idx}`] = s.numarCi.trim();

      return {
        signerIndex: s.signerIndex,
        label: s.label,
        personType: s.personType,
        mode: s.mode,
        contactId: s.contactId || undefined,
        contactDisplayId: s.contactDisplayId || undefined,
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
      const signers = buildSignerRecords();
      const renderedBlocks = buildRenderedBlocksWithSigners(template.blocks || [], signers, {
        contractCode: initialDraft?.contractCode,
        agentName,
        agentPhone,
        agencyName,
      });

      let saved: GeneratedContract;
      if (initialDraft?.id) {
        saved = await contractsService.updateGeneratedContract(initialDraft.id, {
          status: "Draft",
          signers,
          renderedBlocks,
          signatureFields: template.signatureFields || [],
          pageCount: template.pageCount || 1,
          agentName,
          agentPhone,
          agencyName,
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
          pageCount: template.pageCount || 1,
          agentName,
          agentPhone,
          agencyName,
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
    for (const s of signersForm) {
      if (s.mode === "client_fills") {
        continue;
      }
      if (s.mode === "contact") {
        if (!s.selectedContact && !s.contactId) {
          toast.error("Te rugăm să selectezi un contact existent.");
          return;
        }
        continue;
      }
      const hasName = Boolean(s.firstName.trim() || s.lastName.trim());
      if (!hasName) {
        toast.error("Te rugăm să completezi numele.");
        return;
      }
      if (!s.phone.trim()) {
        toast.error("Te rugăm să completezi numărul de telefon.");
        return;
      }
      const existingMatch = findExistingContactByPhone(contacts, s.phone);
      if (existingMatch) {
        toast.error(
          `Există deja un contact cu acest număr de telefon (${existingMatch.item.name}). Folosește sau editează contactul existent.`
        );
        return;
      }
    }

    setSubmitting("generate");
    try {
      const baseSigners = buildSignerRecords();
      const tempBlocks = buildRenderedBlocksWithSigners(template.blocks || [], baseSigners, {
        contractCode: initialDraft?.contractCode,
        agentName,
        agentPhone,
        agencyName,
      });

      // 1. Create or update the generated_contracts record first so we have a permanent contractId & contractCode
      let contractDoc: GeneratedContract;
      if (initialDraft?.id) {
        contractDoc = await contractsService.updateGeneratedContract(initialDraft.id, {
          status: "Trimis",
          signers: baseSigners,
          renderedBlocks: tempBlocks,
          signatureFields: template.signatureFields || [],
          pageCount: template.pageCount || 1,
          agentName,
          agentPhone,
          agencyName,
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
          pageCount: template.pageCount || 1,
          agentName,
          agentPhone,
          agencyName,
        });
      }

      // Re-interpolate with the final assigned contractCode
      const finalRenderedBlocks = buildRenderedBlocksWithSigners(template.blocks || [], baseSigners, {
        contractCode: contractDoc.contractCode,
        agentName,
        agentPhone,
        agencyName,
      });

      // 2. Register cryptographic signing sessions on the backend (returns signers populated with unique tokens)
      const signersWithTokens = await contractsService.registerSigningSessions({
        contractId: contractDoc.id || contractDoc.contractCode,
        contractCode: contractDoc.contractCode,
        templateName: template.name,
        documentType: template.documentType,
        renderedBlocks: finalRenderedBlocks,
        signatureFields: template.signatureFields || [],
        pageCount: template.pageCount || 1,
        agentName,
        agentPhone,
        agencyName,
        signers: baseSigners,
      });

      // 3. Persist tokens & finalized renderedBlocks back into generated_contracts
      const finalized = contractDoc.id
        ? await contractsService.updateGeneratedContract(contractDoc.id, {
            status: "Trimis",
            signers: signersWithTokens,
            renderedBlocks: finalRenderedBlocks,
          })
        : { ...contractDoc, signers: signersWithTokens, renderedBlocks: finalRenderedBlocks };

      setGeneratedResult(finalized);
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
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(null), 2000);
      toast.success("Link-ul de semnare a fost copiat!");
    } catch {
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
      });
      downloadPdfFromBase64(pdf.pdfBase64, `${generatedResult.contractCode}_${generatedResult.templateName}.pdf`);
    } catch (err: any) {
      toast.error(err?.message || "Eroare la descărcarea PDF-ului.");
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[300] flex justify-end bg-[#051D35]/40 backdrop-blur-[1px]">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-[600px] bg-white h-full shadow-2xl border-l border-gray-200 flex flex-col">
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-gray-200 bg-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#051D35] text-[#BE9662] flex items-center justify-center shrink-0">
              <FileSignature size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-title text-sm font-semibold text-gray-900 truncate">
                  {generatedResult ? "Contract generat • Link-uri semnare" : "Folosește contract"}
                </h2>
                <span className="px-2 py-0.5 rounded bg-[#BE9662]/15 text-[#8B6B3F] text-[10px] font-semibold shrink-0">
                  #{generatedResult?.contractCode || template.templateCode}
                </span>
              </div>
              <p className="text-[11px] text-gray-500 truncate mt-0.5">
                {template.name} • {template.documentType}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-6 bg-gray-50/60">
          {generatedResult ? (
            /* POST-GENERATE STATE */
            <div className="space-y-5">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3">
                <CheckCircle2 size={20} className="text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-xs font-semibold text-emerald-900">
                    Contractul #{generatedResult.contractCode} a fost generat cu succes!
                  </h3>
                  <p className="text-[11px] text-emerald-800/80 mt-0.5 leading-relaxed">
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

                  return (
                    <div
                      key={signer.token || signer.signerIndex}
                      className="bg-white border border-gray-200 rounded-xl p-4 space-y-3 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-gray-900 truncate">
                          {signer.mode === "client_fills" ? "Clientul completează" : signer.fullName}
                        </span>
                      </div>

                      {signer.phone && (
                        <div className="text-[11px] text-gray-500">
                          Telefon: <strong className="text-gray-700 tabular-nums">{signer.phone}</strong>
                        </div>
                      )}

                      {/* Read-only link + Copy button */}
                      <div>
                        <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">
                          Link unic de semnare
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            readOnly
                            value={signUrl}
                            onFocus={(e) => e.currentTarget.select()}
                            className="flex-1 h-9 px-3 rounded-md border border-gray-200 bg-gray-50 text-[11px] font-mono text-gray-700 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleCopyLink(signer.token)}
                            className="h-9 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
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

                      {/* Primary WhatsApp Button */}
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full h-9 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-xs"
                      >
                        <MessageCircle size={15} />
                        <span>Trimite pe WhatsApp</span>
                      </a>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* SIGNER INPUT FORM */
            <div className="space-y-4">
              {signersForm.map((signer, idx) => {
                const templateFieldsForSlot = getRequestedDataFieldsForSigner(
                  template.blocks || [],
                  signer.signerIndex
                );

                return (
                  <div
                    key={signer.signerIndex}
                    className="bg-white border border-gray-200 rounded-xl p-4 space-y-3.5 shadow-xs"
                  >
                    {/* 3-Option Mode Toggle (same segmented style as Adaugă lead) */}
                    <div className="grid grid-cols-3 gap-1 bg-gray-100 p-1 rounded-lg">
                      <button
                        type="button"
                        onClick={() => updateSigner(idx, { mode: "contact" })}
                        className={`h-7 px-2 text-[11px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          signer.mode === "contact"
                            ? "bg-white text-[#051D35] shadow-xs"
                            : "text-gray-600 hover:text-[#051D35]"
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
                        className={`h-7 px-2 text-[11px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          signer.mode === "manual"
                            ? "bg-white text-[#051D35] shadow-xs"
                            : "text-gray-600 hover:text-[#051D35]"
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
                        className={`h-7 px-2 text-[11px] font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          signer.mode === "client_fills"
                            ? "bg-white text-[#051D35] shadow-xs"
                            : "text-gray-600 hover:text-[#051D35]"
                        }`}
                      >
                        <UserPen size={12} />
                        <span className="truncate">Clientul completează</span>
                      </button>
                    </div>

                    {/* Mode 1: Contact existent — ONLY the search box, identical look & feel to Adaugă lead */}
                    {signer.mode === "contact" && (
                      <ContactTagsPicker
                        label="Contact"
                        contacts={contacts}
                        selected={signer.selectedContact ? [signer.selectedContact] : []}
                        onChange={(nextList) => handleContactPickerChange(idx, nextList)}
                        singleSelect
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
                    )}

                    {/* Mode 2: Manual */}
                    {signer.mode === "manual" && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 mb-1">
                            Nume <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            value={signer.lastName}
                            onChange={(e) => updateSigner(idx, { lastName: e.target.value })}
                            placeholder="ex: Popescu"
                            className="w-full h-8 px-2.5 rounded-md border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#BE9662]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 mb-1">
                            Prenume
                          </label>
                          <input
                            type="text"
                            value={signer.firstName}
                            onChange={(e) => updateSigner(idx, { firstName: e.target.value })}
                            placeholder="ex: Andrei"
                            className="w-full h-8 px-2.5 rounded-md border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#BE9662]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 mb-1">
                            Telefon <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="tel"
                            value={signer.phone}
                            onChange={(e) => updateSigner(idx, { phone: e.target.value })}
                            placeholder="ex: 0722 123 456"
                            className="w-full h-8 px-2.5 rounded-md border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#BE9662]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 mb-1">
                            CNP
                          </label>
                          <input
                            type="text"
                            value={signer.cnp}
                            onChange={(e) => updateSigner(idx, { cnp: e.target.value })}
                            placeholder="13 cifre"
                            className="w-full h-8 px-2.5 rounded-md border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#BE9662]"
                          />
                        </div>
                        {(() => {
                          const duplicateMatch = findExistingContactByPhone(contacts, signer.phone);
                          if (!duplicateMatch) return null;
                          return (
                            <div className="col-span-2">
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
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 mb-1">
                            Serie CI
                          </label>
                          <input
                            type="text"
                            value={signer.serieCi}
                            onChange={(e) => updateSigner(idx, { serieCi: e.target.value })}
                            placeholder="ex: RX"
                            className="w-full h-8 px-2.5 rounded-md border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#BE9662]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 mb-1">
                            Număr CI
                          </label>
                          <input
                            type="text"
                            value={signer.numarCi}
                            onChange={(e) => updateSigner(idx, { numarCi: e.target.value })}
                            placeholder="ex: 123456"
                            className="w-full h-8 px-2.5 rounded-md border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#BE9662]"
                          />
                        </div>
                        <div className="col-span-2">
                          <label className="block text-[11px] font-medium text-gray-600 mb-1">
                            Adresă domiciliu
                          </label>
                          <input
                            type="text"
                            value={signer.address}
                            onChange={(e) => updateSigner(idx, { address: e.target.value })}
                            placeholder="Str., nr., bl., sc., ap., localitate, județ"
                            className="w-full h-8 px-2.5 rounded-md border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#BE9662]"
                          />
                        </div>
                      </div>
                    )}

                    {/* Mode 3: Clientul completează */}
                    {signer.mode === "client_fills" && (
                      <div className="space-y-3">
                        <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-3 space-y-2">
                          {templateFieldsForSlot.length > 0 ? (
                            <>
                              <p className="text-[11px] font-medium text-gray-700">
                                Clientul va completa înainte de semnare:
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {templateFieldsForSlot.map((field) => (
                                  <span
                                    key={field.tokenKey}
                                    className="px-2 py-0.5 rounded bg-white border border-gray-200 text-[11px] text-gray-700"
                                  >
                                    {field.label}
                                  </span>
                                ))}
                              </div>
                            </>
                          ) : (
                            <p className="text-[11px] text-gray-600">
                              Șablonul nu solicită câmpuri suplimentare pentru acest semnatar — clientul va citi și semna direct.
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-gray-600 mb-1">
                            Telefon <span className="text-gray-400 font-normal">(opțional — pentru trimitere WhatsApp)</span>
                          </label>
                          <input
                            type="tel"
                            value={signer.phone}
                            onChange={(e) => updateSigner(idx, { phone: e.target.value })}
                            placeholder="ex: 0722 123 456"
                            className="w-full h-8 px-2.5 rounded-md border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#BE9662]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Drawer Footer */}
        <div className="px-6 py-4 border-t border-gray-200 bg-white flex items-center justify-between gap-3 shrink-0">
          {generatedResult ? (
            <>
              <button
                type="button"
                onClick={handleDownloadGeneratedPdf}
                disabled={downloadingPdf}
                className="h-9 px-3.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {downloadingPdf ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                <span>Descarcă PDF</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-5 rounded-md bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold transition-colors cursor-pointer"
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
                className="h-9 px-4 rounded-md border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-50 text-gray-700 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {submitting === "draft" ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Save size={14} className="text-gray-500" />
                )}
                <span>Salvează ca ciornă</span>
              </button>

              <button
                type="button"
                onClick={handleGenerate}
                disabled={submitting !== null}
                className="h-9 px-5 rounded-md bg-[#051D35] hover:bg-[#0a2b4a] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
              >
                {submitting === "generate" ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Send size={14} className="text-[#BE9662]" />
                )}
                <span>Generează</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
