import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  FileSignature,
  Upload,
  Plus,
  Loader2,
  FileText,
  UserPlus,
  X,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  RefreshCw,
  Download,
  Send,
  Users,
} from "lucide-react";
import toast from "react-hot-toast";
import { CmpAgencyAdminLayout } from "../../ui/agency/cmp_agency-admin-layout";
import { MolPageHeaderBar } from "../../ui/molecules/common/mol_page-header-bar";
import { MolPageSubmenuBar } from "../../ui/molecules/common/mol_page-submenu-bar";
import { AtmPrimaryActionButton } from "../../ui/atoms/common/atm_primary-action-button";
import { AtmSwitch } from "../../ui/atoms/common/atm_switch";
import { TagMultiSelect } from "../../components/TagMultiSelect";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import { ALL_USER_ROLES, ROLE_DISPLAY_LABELS } from "../../core/tenancy/svc_rbac";
import type { UserRole } from "../../core/tenancy/typ_tenant-context";
import { useAuth } from "../../core/auth/ctx_auth";
import { contractsService, downloadPdfFromBase64 } from "../../services/contractsService";
import { lazyWithRetry } from "../../utils/lazyWithRetry";

const ContractPdfPreview = lazyWithRetry(() =>
  import("../../components/contracts/ContractPdfPreview").then((m) => ({
    default: m.ContractPdfPreview,
  }))
);
const ContractWysiwygEditor = lazyWithRetry(() =>
  import("../../components/contracts/ContractWysiwygEditor").then((m) => ({
    default: m.ContractWysiwygEditor,
  }))
);
import {
  CONTRACT_DOCUMENT_TYPES,
  detectTemplatePersonsConfig,
  extractVariablesFromBlocks,
  formatSignaturePlaceholder,
  getRequiredSignerSlotsFromTemplate,
  hasSignatureForSlot,
  SIGNER_SLOT_COLORS,
  type ContractBlock,
  type ContractPersonType,
  type ContractSignatureField,
  type ContractTemplate,
  type SignerSlotIndex,
} from "../../types/contracts";

type CreatorStep = 1 | 2 | 3 | 4;

const WIZARD_STEPS: ReadonlyArray<{
  step: CreatorStep;
  label: string;
  description: string;
}> = [
  {
    step: 1,
    label: "Informații",
    description: "Configurează denumirea, categoria și vizibilitatea documentului.",
  },
  {
    step: 2,
    label: "Semnatari",
    description: "Configurează lista semnatarilor documentului.",
  },
  {
    step: 3,
    label: "Conținut",
    description: "Redactează sau importă textul contractului și inserează câmpurile dinamice.",
  },
  {
    step: 4,
    label: "Previzualizare",
    description: "Verifică documentul PDF, plasează casetele de semnătură și publică șablonul.",
  },
];

const ROLE_VISIBILITY_OPTIONS: string[] = ALL_USER_ROLES.map((role) => ROLE_DISPLAY_LABELS[role]);

const DEFAULT_SIGNER_LABELS: Record<SignerSlotIndex, string> = {
  1: "Beneficiar 1",
  2: "Beneficiar 2",
  3: "Locator / Vânzător",
  4: "Agent imobiliar",
  5: "Reprezentant",
};

const DEFAULT_PERSON_TYPES: Record<SignerSlotIndex, ContractPersonType> = {
  1: "fizica",
  2: "fizica",
  3: "fizica",
  4: "fizica",
  5: "fizica",
};

const DEFAULT_SIGNER_CURRENT_USER: Record<SignerSlotIndex, boolean> = {
  1: false,
  2: false,
  3: false,
  4: false,
  5: false,
};

const DEFAULT_EXPANDED_SIGNERS: Record<SignerSlotIndex, boolean> = {
  1: true,
  2: false,
  3: false,
  4: false,
  5: false,
};

const INPUT_CLASS =
  "w-full h-[48px] sm:h-9 px-3 rounded-lg border border-gray-200 bg-gray-50 text-[13px] sm:text-xs text-gray-900 focus:bg-white focus:outline-none focus:border-brand-gold transition-colors";
const SELECT_CLASS =
  "w-full h-[48px] sm:h-9 pl-3 pr-8 rounded-lg border border-gray-200 bg-gray-50 text-[13px] sm:text-xs text-gray-900 focus:bg-white focus:outline-none focus:border-brand-gold appearance-none transition-colors cursor-pointer";

export interface PgAgencyAdminContractsProps {
  embedded?: boolean;
  /** Optional template selected from Administrativ global search to open directly in edit mode */
  initialTemplateToEdit?: { template: ContractTemplate; requestId: number } | null;
  /** Optional wizard step selected from Administrativ global search */
  initialStepRequest?: { step: CreatorStep; requestId: number } | null;
}

export const PgAgencyAdminContracts: React.FC<PgAgencyAdminContractsProps> = ({
  embedded = false,
  initialTemplateToEdit = null,
  initialStepRequest = null,
}) => {
  const { tenant, membership, tenantContext } = useTenantContext();
  const { user } = useAuth();

  // 4-step wizard state
  const [currentStep, setCurrentStep] = useState<CreatorStep>(1);
  const [savedResult, setSavedResult] = useState<{
    name: string;
    documentType: string;
    isUpdate: boolean;
  } | null>(null);

  // Template editor state
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingTemplateCode, setEditingTemplateCode] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [documentType, setDocumentType] = useState<string>(CONTRACT_DOCUMENT_TYPES[0]);
  const [customDocType, setCustomDocType] = useState("");
  const [useCustomType, setUseCustomType] = useState(false);
  const [visibleRoles, setVisibleRoles] = useState<UserRole[]>([...ALL_USER_ROLES]);
  const [fileName, setFileName] = useState("");
  const [blocks, setBlocks] = useState<ContractBlock[]>([]);
  const [editorSyncKey, setEditorSyncKey] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [pdfDirty, setPdfDirty] = useState(false);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [pdfPreviewError, setPdfPreviewError] = useState<string | null>(null);

  // Signer slots (1 mandatory + up to 4 optional -> max 5)
  const [enabledSigners, setEnabledSigners] = useState<SignerSlotIndex[]>([1]);
  const [signerLabels, setSignerLabels] = useState<Record<SignerSlotIndex, string>>({
    ...DEFAULT_SIGNER_LABELS,
  });
  const [signerPersonTypes, setSignerPersonTypes] = useState<
    Record<SignerSlotIndex, ContractPersonType>
  >({ ...DEFAULT_PERSON_TYPES });
  const [signer1IsCurrentAgent, setSigner1IsCurrentAgent] = useState(false);
  const [signerIsCurrentUser, setSignerIsCurrentUser] = useState<Record<SignerSlotIndex, boolean>>({
    ...DEFAULT_SIGNER_CURRENT_USER,
  });
  const [expandedSignerSlots, setExpandedSignerSlots] = useState<Record<SignerSlotIndex, boolean>>({
    ...DEFAULT_EXPANDED_SIGNERS,
  });
  const [activeSignerSlot, setActiveSignerSlot] = useState<SignerSlotIndex>(1);
  const [signatureFields, setSignatureFields] = useState<ContractSignatureField[]>([]);
  const [optionalVariables, setOptionalVariables] = useState<string[]>([]);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const wizardTopRef = useRef<HTMLDivElement | null>(null);

  const effectiveDocumentType = useMemo(() => {
    return useCustomType ? customDocType.trim() : documentType.trim();
  }, [useCustomType, customDocType, documentType]);

  const detectedVariables = useMemo(
    () => extractVariablesFromBlocks(blocks, { signer1IsCurrentAgent }),
    [blocks, signer1IsCurrentAgent]
  );

  const signer1SigToken = formatSignaturePlaceholder(1, signer1IsCurrentAgent);

  const hasSigner1Signature = useMemo(
    () => hasSignatureForSlot(blocks, signatureFields, 1, { signer1IsCurrentAgent }),
    [blocks, signatureFields, signer1IsCurrentAgent]
  );

  const selectedField = useMemo(
    () => signatureFields.find((f) => f.id === selectedFieldId) || null,
    [signatureFields, selectedFieldId]
  );

  const step1Complete = Boolean(name.trim() && effectiveDocumentType);
  const step2Complete = enabledSigners.length > 0;
  const step3Complete = blocks.length > 0;
  const canPublish = step1Complete && step3Complete && hasSigner1Signature;

  const isStepCompleted = (step: CreatorStep): boolean => {
    if (step === 1) return step1Complete;
    if (step === 2) return step2Complete && currentStep > 2;
    if (step === 3) return step3Complete;
    return Boolean(savedResult);
  };

  const selectedVisibilityLabels = useMemo(
    () => visibleRoles.map((role) => ROLE_DISPLAY_LABELS[role]),
    [visibleRoles]
  );

  const handleVisibleRolesChange = (nextLabels: string[]) => {
    const labelSet = new Set(nextLabels);
    const nextRoles = ALL_USER_ROLES.filter((role) => labelSet.has(ROLE_DISPLAY_LABELS[role]));
    setVisibleRoles(nextRoles);
  };

  const renderLivePdfPreview = async (
    currentBlocks: ContractBlock[],
    meta?: { title?: string; docType?: string; code?: string | null }
  ) => {
    if (currentBlocks.length === 0) {
      setPdfBase64(null);
      setPageCount(1);
      setPdfDirty(false);
      setPdfPreviewError(null);
      return 1;
    }
    setLoadingPdf(true);
    setPdfPreviewError(null);
    try {
      const rendered = await contractsService.renderPdf({
        title: (meta?.title ?? name).trim() || "Contract",
        documentType: meta?.docType ?? effectiveDocumentType,
        documentCode: meta?.code ?? editingTemplateCode ?? undefined,
        agencyName: tenant?.name,
        blocks: currentBlocks,
        signatureFields: [],
        showSignaturePlaceholders: false,
      });
      setPdfBase64(rendered.pdfBase64);
      setPageCount(rendered.contentPageCount);
      setPdfDirty(false);
      return rendered.contentPageCount;
    } catch (err: any) {
      const msg = err?.message || "Nu s-a putut genera previzualizarea PDF.";
      setPdfPreviewError(msg);
      toast.error(msg);
      return pageCount;
    } finally {
      setLoadingPdf(false);
    }
  };

  const handleGoToStep = async (nextStep: CreatorStep, options?: { focusName?: boolean }) => {
    if (savedResult) {
      resetForm();
      if (nextStep !== 1) {
        setCurrentStep(nextStep);
      }
      wizardTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    setCurrentStep(nextStep);
    wizardTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (options?.focusName && nextStep === 1) {
      setTimeout(() => nameInputRef.current?.focus(), 60);
    }
    if (nextStep === 4 && blocks.length > 0 && (pdfDirty || !pdfBase64)) {
      await renderLivePdfPreview(blocks);
    }
  };

  const handleContinueFromStep1 = () => {
    void handleGoToStep(2);
  };

  const handleContinueFromStep2 = () => {
    void handleGoToStep(3);
  };

  const handleContinueFromStep3 = () => {
    if (blocks.length === 0) {
      toast.error("Adaugă conținut în document sau încarcă un fișier .docx.");
    }
    void handleGoToStep(4);
  };

  const handleBlocksChange = (nextBlocks: ContractBlock[]) => {
    setBlocks(nextBlocks);
    setPdfDirty(true);
    const referencedSlots = getRequiredSignerSlotsFromTemplate(nextBlocks, signatureFields);
    setEnabledSigners((prev) => {
      const merged = Array.from(new Set<SignerSlotIndex>([1, ...prev, ...referencedSlots])).sort(
        (a, b) => a - b
      ) as SignerSlotIndex[];
      return merged.length === prev.length ? prev : merged;
    });
  };

  const handleToggleVariableRequired = (tokenKey: string, isRequired: boolean) => {
    const clean = tokenKey.trim();
    if (!clean) return;
    setOptionalVariables((prev) => {
      const lower = clean.toLowerCase();
      const filtered = prev.filter((k) => k.toLowerCase() !== lower);
      return isRequired ? filtered : [...filtered, clean];
    });
  };

  const resetForm = () => {
    setEditingTemplateId(null);
    setEditingTemplateCode(null);
    setName("");
    setDocumentType(CONTRACT_DOCUMENT_TYPES[0]);
    setCustomDocType("");
    setUseCustomType(false);
    setVisibleRoles([...ALL_USER_ROLES]);
    setFileName("");
    setBlocks([]);
    setEditorSyncKey((k) => k + 1);
    setCurrentStep(1);
    setSavedResult(null);
    setPageCount(1);
    setPdfBase64(null);
    setPdfDirty(false);
    setPdfPreviewError(null);
    setEnabledSigners([1]);
    setSignerLabels({ ...DEFAULT_SIGNER_LABELS });
    setSignerPersonTypes({ ...DEFAULT_PERSON_TYPES });
    setSigner1IsCurrentAgent(false);
    setSignerIsCurrentUser({ ...DEFAULT_SIGNER_CURRENT_USER });
    setExpandedSignerSlots({ ...DEFAULT_EXPANDED_SIGNERS });
    setActiveSignerSlot(1);
    setSignatureFields([]);
    setOptionalVariables([]);
    setSelectedFieldId(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  useEffect(() => {
    const tpl = initialTemplateToEdit?.template;
    if (!tpl) return;

    setSavedResult(null);
    setEditingTemplateId(tpl.id || null);
    setEditingTemplateCode(tpl.templateCode || null);
    setName(tpl.name || "");
    const isPreset = (CONTRACT_DOCUMENT_TYPES as readonly string[]).includes(tpl.documentType);
    if (isPreset) {
      setUseCustomType(false);
      setDocumentType(tpl.documentType);
      setCustomDocType("");
    } else {
      setUseCustomType(true);
      setCustomDocType(tpl.documentType || "");
    }
    const validRoles = Array.isArray(tpl.visibleRoles)
      ? tpl.visibleRoles.filter((role): role is UserRole =>
          (ALL_USER_ROLES as readonly string[]).includes(role)
        )
      : [];
    setVisibleRoles(validRoles.length > 0 ? validRoles : [...ALL_USER_ROLES]);
    setFileName(tpl.fileName || "document.docx");
    const nextBlocks = tpl.blocks || [];
    setBlocks(nextBlocks);
    setEditorSyncKey((k) => k + 1);
    setCurrentStep(1);
    setPageCount(tpl.pageCount || 1);
    setSignatureFields(tpl.signatureFields || []);
    setOptionalVariables(Array.isArray(tpl.optionalVariables) ? tpl.optionalVariables : []);
    setSelectedFieldId(tpl.signatureFields?.[0]?.id || null);
    setPdfBase64(null);
    setPdfDirty(true);

    const detected = detectTemplatePersonsConfig(
      {
        blocks: nextBlocks,
        signatureFields: tpl.signatureFields || [],
        signerPersonTypes: tpl.signerPersonTypes,
        signerLabels: tpl.signerLabels,
        signer1IsCurrentAgent: tpl.signer1IsCurrentAgent,
        signerIsCurrentUser: tpl.signerIsCurrentUser,
      },
      DEFAULT_SIGNER_LABELS
    );
    setEnabledSigners(detected.enabledSigners);
    setActiveSignerSlot(detected.enabledSigners[0] || 1);
    setSignerLabels(detected.signerLabels);
    setSignerPersonTypes(detected.signerPersonTypes);
    const nextCurrentUser: Record<SignerSlotIndex, boolean> = {
      ...DEFAULT_SIGNER_CURRENT_USER,
    };
    ([1, 2, 3, 4, 5] as SignerSlotIndex[]).forEach((slot) => {
      if (tpl.signerIsCurrentUser && typeof tpl.signerIsCurrentUser[slot] === "boolean") {
        nextCurrentUser[slot] = tpl.signerIsCurrentUser[slot];
      }
    });
    if (detected.signer1IsCurrentAgent) {
      nextCurrentUser[1] = true;
    }
    setSignerIsCurrentUser(nextCurrentUser);
    setSigner1IsCurrentAgent(Boolean(nextCurrentUser[1]));
    setExpandedSignerSlots({ ...DEFAULT_EXPANDED_SIGNERS });
    wizardTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [initialTemplateToEdit]);

  useEffect(() => {
    if (!initialStepRequest) return;
    setSavedResult(null);
    setCurrentStep(initialStepRequest.step);
    wizardTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [initialStepRequest]);

  const handleDocxUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".docx")) {
      toast.error("Sunt acceptate doar fișiere .docx.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error("Fișierul depășește limita de 8 MB.");
      return;
    }

    setLoadingPdf(true);
    try {
      const parsed = await contractsService.parseDocxFile(file, {
        title: name.trim() || file.name.replace(/\.docx$/i, ""),
        documentType: effectiveDocumentType,
      });
      setFileName(parsed.fileName);
      setBlocks(parsed.blocks);
      setEditorSyncKey((k) => k + 1);
      setPageCount(parsed.pageCount);
      setPdfBase64(parsed.pdfBase64);
      setPdfDirty(false);
      if (!name.trim()) {
        setName(parsed.fileName.replace(/\.docx$/i, ""));
      }
      setSignatureFields((prev) =>
        prev.map((f) => ({
          ...f,
          pageNumber: Math.min(f.pageNumber, parsed.pageCount),
        }))
      );
      const detectedFromDocx = detectTemplatePersonsConfig(
        {
          blocks: parsed.blocks,
          signatureFields,
          signerPersonTypes,
          signerLabels,
          signer1IsCurrentAgent,
        },
        DEFAULT_SIGNER_LABELS
      );
      const mergedSlots = Array.from(
        new Set<SignerSlotIndex>([...enabledSigners, ...detectedFromDocx.enabledSigners])
      ).sort((a, b) => a - b);
      setEnabledSigners(mergedSlots);
      setSigner1IsCurrentAgent(detectedFromDocx.signer1IsCurrentAgent);
      setSignerIsCurrentUser((prev) => ({
        ...prev,
        1: detectedFromDocx.signer1IsCurrentAgent,
      }));
      setSignerPersonTypes(detectedFromDocx.signerPersonTypes);
      setSignerLabels(detectedFromDocx.signerLabels);
      toast.success(
        `Document încărcat (${parsed.pageCount} ${parsed.pageCount === 1 ? "pagină" : "pagini"}).`
      );
    } catch (err: any) {
      toast.error(err?.message || "Eroare la procesarea fișierului .docx.");
    } finally {
      setLoadingPdf(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleAddSignerSlot = () => {
    if (enabledSigners.length >= 5) {
      toast.error("Maxim 5 persoane per șablon.");
      return;
    }
    const nextSlot = ([1, 2, 3, 4, 5] as SignerSlotIndex[]).find(
      (slot) => !enabledSigners.includes(slot)
    );
    if (!nextSlot) return;
    setEnabledSigners((prev) => [...prev, nextSlot].sort((a, b) => a - b));
    setExpandedSignerSlots((prev) => ({ ...prev, [nextSlot]: true }));
    setActiveSignerSlot(nextSlot);
  };

  const handleRemoveSignerSlot = (slot: SignerSlotIndex) => {
    if (slot === 1) return;
    setEnabledSigners((prev) => prev.filter((s) => s !== slot));
    setSignatureFields((prev) => prev.filter((f) => f.signerIndex !== slot));
    setSignerPersonTypes((prev) => ({ ...prev, [slot]: "fizica" }));
    setSignerIsCurrentUser((prev) => ({ ...prev, [slot]: false }));
    setExpandedSignerSlots((prev) => ({ ...prev, [slot]: false }));
    if (activeSignerSlot === slot) setActiveSignerSlot(1);
  };

  const handleToggleSignerAccordion = (slot: SignerSlotIndex) => {
    setExpandedSignerSlots((prev) => ({ ...prev, [slot]: !prev[slot] }));
  };

  const handleSignerLabelChange = (slot: SignerSlotIndex, nextLabel: string) => {
    setSignerLabels((prev) => ({ ...prev, [slot]: nextLabel }));
    setSignatureFields((prev) =>
      prev.map((f) => (f.signerIndex === slot ? { ...f, label: nextLabel } : f))
    );
  };

  const handleSignerPersonTypeChange = (
    slot: SignerSlotIndex,
    personType: ContractPersonType
  ) => {
    setSignerPersonTypes((prev) => ({ ...prev, [slot]: personType }));
  };

  const handleToggleSignerIsCurrentUser = (slot: SignerSlotIndex, checked: boolean) => {
    setSignerIsCurrentUser((prev) => ({ ...prev, [slot]: checked }));
    if (slot === 1) {
      setSigner1IsCurrentAgent(checked);
    }
    setSignerLabels((prev) => {
      if (checked && (!prev[slot] || prev[slot] === DEFAULT_SIGNER_LABELS[slot])) {
        return { ...prev, [slot]: "Agent curent" };
      }
      if (
        !checked &&
        (prev[slot] === "Agent" ||
          prev[slot] === "Agent curent" ||
          prev[slot] === "Agent imobiliar")
      ) {
        return { ...prev, [slot]: DEFAULT_SIGNER_LABELS[slot] };
      }
      return prev;
    });
  };

  const handleToggleSigner1IsCurrentAgent = (checked: boolean) => {
    handleToggleSignerIsCurrentUser(1, checked);
  };

  const handleQuickAddBoxForActiveSlot = () => {
    const newField: ContractSignatureField = {
      id: `sig-${activeSignerSlot}-${Date.now()}`,
      signerIndex: activeSignerSlot,
      label: signerLabels[activeSignerSlot]?.trim() || `Semnatar ${activeSignerSlot}`,
      pageNumber: pageCount,
      xPct: activeSignerSlot % 2 === 1 ? 0.09 : 0.56,
      yPct: Math.min(0.82, 0.72 + Math.floor((activeSignerSlot - 1) / 2) * 0.08),
      widthPct: 0.3,
      heightPct: 0.085,
    };
    setSignatureFields((prev) => [...prev, newField]);
    setSelectedFieldId(newField.id);
  };

  const handleDownloadPreviewPdf = async () => {
    if (blocks.length === 0) return;
    try {
      const rendered = await contractsService.renderPdf({
        title: name.trim() || "Contract",
        documentType: effectiveDocumentType,
        documentCode: editingTemplateCode ?? undefined,
        agencyName: tenant?.name,
        blocks,
        signatureFields,
        showSignaturePlaceholders: true,
      });
      downloadPdfFromBase64(rendered.pdfBase64, `${name.trim() || "sablon_contract"}.pdf`);
      toast.success("Previzualizarea PDF a fost descărcată.");
    } catch (err: any) {
      toast.error(err?.message || "Nu s-a putut descărca PDF-ul.");
    }
  };

  const handleSaveTemplate = async () => {
    if (!name.trim()) {
      toast.error("Completează denumirea documentului.");
      void handleGoToStep(1, { focusName: true });
      return;
    }
    if (!effectiveDocumentType) {
      toast.error("Selectează categoria documentului.");
      void handleGoToStep(1);
      return;
    }
    if (blocks.length === 0) {
      toast.error("Adaugă conținut în document sau încarcă un fișier .docx.");
      void handleGoToStep(3);
      return;
    }
    if (!hasSigner1Signature) {
      toast.error(
        `Inserează ${signer1SigToken} în document sau plasează o casetă de semnătură pentru Persoana 1.`
      );
      void handleGoToStep(4);
      return;
    }

    setSaving(true);
    try {
      let finalPageCount = pageCount;
      if (pdfDirty) {
        finalPageCount = await renderLivePdfPreview(blocks);
      }

      const persistedPersonTypes: Record<number, ContractPersonType> = {};
      const persistedSignerLabels: Record<number, string> = {};
      const persistedSignerIsCurrentUser: Record<number, boolean> = {};
      for (const slot of enabledSigners) {
        persistedPersonTypes[slot] = signerPersonTypes[slot] || "fizica";
        const lbl = signerLabels[slot]?.trim();
        if (lbl) {
          persistedSignerLabels[slot] = lbl;
        }
        persistedSignerIsCurrentUser[slot] = Boolean(signerIsCurrentUser[slot]);
      }

      const trimmedName = name.trim();
      const cleanedOptionalVariables = Array.from(
        new Map(
          optionalVariables
            .map((k) => String(k || "").trim())
            .filter(Boolean)
            .map((k) => [k.toLowerCase(), k] as const)
        ).values()
      );
      const payload = {
        name: trimmedName,
        documentType: effectiveDocumentType,
        visibleRoles: visibleRoles.length > 0 ? visibleRoles : [...ALL_USER_ROLES],
        fileName: fileName || `${trimmedName}.docx`,
        blocks,
        detectedVariables,
        optionalVariables: cleanedOptionalVariables,
        signatureFields,
        signerPersonTypes: persistedPersonTypes,
        signerLabels: persistedSignerLabels,
        signer1IsCurrentAgent: Boolean(persistedSignerIsCurrentUser[1]),
        signerIsCurrentUser: persistedSignerIsCurrentUser,
        pageCount: finalPageCount,
        createdBy:
          membership?.name ||
          tenantContext?.userName ||
          user?.displayName ||
          tenantContext?.userEmail ||
          user?.email ||
          "Administrator",
      };

      const wasUpdate = Boolean(editingTemplateId);
      if (editingTemplateId) {
        await contractsService.updateTemplate(editingTemplateId, payload);
        toast.success("Șablon actualizat.");
      } else {
        await contractsService.createTemplate(payload);
        toast.success("Șablon salvat și publicat.");
      }

      setEditingTemplateId(null);
      setEditingTemplateCode(null);
      setSavedResult({
        name: trimmedName,
        documentType: effectiveDocumentType,
        isUpdate: wasUpdate,
      });
    } catch (err: any) {
      toast.error(err?.message || "Eroare la salvarea șablonului.");
    } finally {
      setSaving(false);
    }
  };

  const pageHeaderActions = (
    <div className="flex items-center gap-2 shrink-0">
      {currentStep === 2 && enabledSigners.length < 5 && (
        <AtmPrimaryActionButton
          label="Adaugă semnatar"
          icon={<UserPlus size={14} className="text-brand-gold" />}
          onClick={handleAddSignerSlot}
        />
      )}

      {currentStep === 3 && (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={loadingPdf}
          className="h-[40px] sm:h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 hover:border-brand-gold text-[13px] sm:text-xs font-medium text-gray-700 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loadingPdf ? (
            <Loader2 size={13} className="animate-spin text-brand-gold" />
          ) : (
            <Upload size={13} className="text-brand-gold" />
          )}
          <span className="max-w-[180px] truncate">{fileName || "Importă .docx"}</span>
        </button>
      )}

      {currentStep === 4 && !savedResult && blocks.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => void renderLivePdfPreview(blocks)}
            disabled={loadingPdf}
            className="h-[40px] sm:h-8 px-2.5 sm:px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-xs font-medium text-gray-700 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Actualizează PDF"
          >
            <RefreshCw size={13} className={loadingPdf ? "animate-spin text-brand-gold" : ""} />
            <span className="hidden md:inline">Actualizează PDF</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadPreviewPdf()}
            className="h-[40px] sm:h-8 px-2.5 sm:px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-xs font-medium text-gray-700 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Descarcă PDF"
          >
            <Download size={13} />
            <span className="hidden md:inline">Descarcă PDF</span>
          </button>
        </>
      )}

      {currentStep === 4 && !savedResult && (
        <AtmPrimaryActionButton
          label={editingTemplateId ? "Actualizează șablon" : "Publică șablon"}
          icon={
            saving ? (
              <Loader2 size={14} className="animate-spin text-brand-gold" />
            ) : (
              <Send size={14} className="text-brand-gold" />
            )
          }
          onClick={() => {
            if (!saving) void handleSaveTemplate();
          }}
        />
      )}

      {savedResult && <AtmPrimaryActionButton label="Șablon nou" onClick={resetForm} />}
    </div>
  );

  const stepsSubHeader = (
    <MolPageSubmenuBar
      surface="transparent"
      leftSlot={
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {WIZARD_STEPS.map((item, idx) => {
            const isActive = currentStep === item.step;
            const completed = isStepCompleted(item.step);
            return (
              <React.Fragment key={item.step}>
                <button
                  type="button"
                  onClick={() => void handleGoToStep(item.step)}
                  className={`h-[32px] sm:h-8 px-3 flex items-center gap-2 text-[13px] sm:text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? "bg-brand-navy text-white font-semibold shadow-xs"
                      : "text-gray-600 hover:text-brand-navy hover:bg-white/80 font-medium"
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded text-[12px] sm:text-[10px] font-semibold flex items-center justify-center tabular-nums shrink-0 ${
                      isActive
                        ? "bg-white/20 text-brand-gold"
                        : completed
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-gray-200/80 text-gray-600"
                    }`}
                  >
                    {completed && !isActive ? <Check size={10} /> : item.step}
                  </span>
                  <span>{item.label}</span>
                </button>
                {idx < WIZARD_STEPS.length - 1 && (
                  <ChevronRight size={13} className="text-gray-300 shrink-0" />
                )}
              </React.Fragment>
            );
          })}
        </div>
      }
      rightSlot={
        <div className="flex items-center gap-2 shrink-0">
          {currentStep === 3 && detectedVariables.length > 0 && (
            <span className="text-[13px] sm:text-[11px] text-gray-500 tabular-nums whitespace-nowrap hidden md:inline">
              {detectedVariables.length}{" "}
              {detectedVariables.length === 1 ? "câmp activ" : "câmpuri active"}
            </span>
          )}
          {editingTemplateCode && (
            <span className="text-[13px] sm:text-[11px] font-medium text-gray-500 tabular-nums whitespace-nowrap hidden md:inline">
              Editare <strong className="font-semibold text-brand-navy">#{editingTemplateCode}</strong>
            </span>
          )}
          {editingTemplateId && !savedResult && (
            <button
              type="button"
              onClick={resetForm}
              className="h-[32px] sm:h-7 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus size={12} />
              <span>Șablon nou</span>
            </button>
          )}
        </div>
      }
    />
  );

  const bodyContent = (
    <div ref={wizardTopRef} className="max-w-[1440px] mx-auto">
      {/* Hidden shared DOCX file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={handleDocxUpload}
        className="hidden"
      />

      {/* Active Step Container */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-visible">

          {/* ================= STEP 1: INFORMAȚII ================= */}
          {currentStep === 1 && (
            <div className="p-6 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[13px] sm:text-xs font-semibold text-gray-700">
                    Denumire document <span className="text-red-500">*</span>
                  </label>
                  <input
                    ref={nameInputRef}
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setPdfDirty(true);
                    }}
                    placeholder="ex: Contract de intermediere închiriere"
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[13px] sm:text-xs font-semibold text-gray-700">
                      Categorie <span className="text-red-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setUseCustomType((v) => !v);
                        setPdfDirty(true);
                      }}
                      className="text-[13px] sm:text-[11px] font-medium text-brand-gold hover:text-[#8B6B3F] cursor-pointer"
                    >
                      {useCustomType ? "Selectează din listă" : "Altă categorie"}
                    </button>
                  </div>
                  {useCustomType ? (
                    <input
                      type="text"
                      value={customDocType}
                      onChange={(e) => {
                        setCustomDocType(e.target.value);
                        setPdfDirty(true);
                      }}
                      placeholder="Introdu categoria documentului"
                      className={INPUT_CLASS}
                    />
                  ) : (
                    <div className="relative">
                      <select
                        value={documentType}
                        onChange={(e) => {
                          setDocumentType(e.target.value);
                          setPdfDirty(true);
                        }}
                        className={SELECT_CLASS}
                      >
                        {CONTRACT_DOCUMENT_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        size={13}
                        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <TagMultiSelect
                  label="Vizibilitate"
                  options={ROLE_VISIBILITY_OPTIONS}
                  selected={selectedVisibilityLabels}
                  onChange={handleVisibleRolesChange}
                  placeholder="Selectează rolurile care văd șablonul..."
                  size="md"
                  labelClassName="block text-[13px] sm:text-xs font-semibold text-gray-700 mb-1.5 select-none"
                />
                <p className="text-[13px] sm:text-[11px] text-gray-500">
                  Rolurile selectate vor putea vedea și utiliza acest document în Operațional &gt; Documente &gt; Șabloane.
                </p>
              </div>
            </div>
          )}

          {/* ================= STEP 2: SEMNATARI ================= */}
          {currentStep === 2 && (
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy flex items-center gap-2">
                  <Users size={14} className="text-brand-gold" />
                  <span>Semnatari ({enabledSigners.length} din 5)</span>
                </h2>
              </div>

              <div className="space-y-2.5">
                {enabledSigners.map((slot) => {
                  const palette = SIGNER_SLOT_COLORS[slot];
                  const isExpanded = Boolean(expandedSignerSlots[slot]);
                  const isCurrentUser = Boolean(signerIsCurrentUser[slot]);
                  const displayTitle = signerLabels[slot]?.trim() || `Semnatar ${slot}`;

                  return (
                    <div
                      key={slot}
                      className="border border-gray-200 rounded-lg bg-white overflow-hidden transition-colors"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        onClick={() => handleToggleSignerAccordion(slot)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleToggleSignerAccordion(slot);
                          }
                        }}
                        className="w-full px-4 py-3 flex items-center justify-between gap-3 bg-gray-50/60 hover:bg-gray-100/70 transition-colors cursor-pointer select-none"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`px-2 py-0.5 rounded text-[13px] sm:text-[11px] font-semibold whitespace-nowrap shrink-0 ${palette.badge}`}
                          >
                            Persoana {slot}
                          </span>
                          <span className="text-[13px] sm:text-xs font-semibold text-gray-900 truncate">
                            {displayTitle}
                          </span>
                          {isCurrentUser && (
                            <span className="px-2 py-0.5 rounded border border-brand-gold/30 bg-brand-gold/10 text-[12px] sm:text-[10px] font-medium text-[#8B6B3F] whitespace-nowrap shrink-0">
                              Utilizator curent
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {slot > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveSignerSlot(slot);
                              }}
                              title="Elimină semnatar"
                              className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                            >
                              <X size={14} />
                            </button>
                          )}
                          <ChevronDown
                            size={15}
                            className={`text-gray-400 transition-transform duration-200 ${
                              isExpanded ? "rotate-180" : ""
                            }`}
                          />
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="px-4 py-4 border-t border-gray-100 bg-white flex flex-col sm:flex-row sm:items-end gap-4">
                          <div className="flex-1 space-y-1.5">
                            <label className="block text-[13px] sm:text-xs font-semibold text-gray-700">
                              Titlu
                            </label>
                            <input
                              type="text"
                              value={signerLabels[slot] || ""}
                              onChange={(e) => handleSignerLabelChange(slot, e.target.value)}
                              placeholder={`Titlu semnatar ${slot}`}
                              className={INPUT_CLASS}
                            />
                          </div>

                          <div className="sm:pb-2 shrink-0">
                            <AtmSwitch
                              checked={isCurrentUser}
                              onChange={(checked) => handleToggleSignerIsCurrentUser(slot, checked)}
                              label="Utilizator curent"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================= STEP 3: CREARE ================= */}
          {currentStep === 3 && (
            <div>
              <Suspense
                fallback={
                  <div className="flex items-center justify-center h-[360px] text-[13px] sm:text-xs text-gray-500 gap-2">
                    <Loader2 size={16} className="animate-spin text-brand-gold" />
                    <span>Se încarcă editorul de contract...</span>
                  </div>
                }
              >
                <ContractWysiwygEditor
                  blocks={blocks}
                  syncKey={editorSyncKey}
                  enabledSigners={enabledSigners}
                  activeSignerSlot={activeSignerSlot}
                  signerPersonTypes={signerPersonTypes}
                  signer1IsCurrentAgent={signer1IsCurrentAgent}
                  signerIsCurrentUser={signerIsCurrentUser}
                  optionalVariables={optionalVariables}
                  onToggleVariableRequired={handleToggleVariableRequired}
                  onToggleSigner1IsCurrentAgent={handleToggleSigner1IsCurrentAgent}
                  onToggleSignerIsCurrentUser={handleToggleSignerIsCurrentUser}
                  onSelectSignerSlot={setActiveSignerSlot}
                  onAddSignerSlot={handleAddSignerSlot}
                  onRemoveSignerSlot={handleRemoveSignerSlot}
                  onChangeSignerPersonType={handleSignerPersonTypeChange}
                  onChangeBlocks={handleBlocksChange}
                />
              </Suspense>

              {!hasSigner1Signature && blocks.length > 0 && (
                <div className="px-6 py-3 border-t border-amber-200 bg-amber-50/70 flex items-center gap-2 text-amber-800 text-[13px] sm:text-xs">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>
                    Inserează <code className="font-mono">{signer1SigToken}</code> în text sau plasează o
                    casetă de semnătură în pasul următor (Previzualizare).
                  </span>
                </div>
              )}
            </div>
          )}

          {/* ================= STEP 4: PREVIZUALIZARE ================= */}
          {currentStep === 4 && (
            savedResult ? (
              <div className="p-6">
                <div className="max-w-xl mx-auto py-8 text-center space-y-5">
                  <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                    <CheckCircle2 size={24} />
                  </div>
                  <div className="space-y-1">
                    <h2 className="font-title text-[16px] sm:text-base font-semibold text-brand-navy">
                      {savedResult.isUpdate
                        ? "Șablon actualizat cu succes"
                        : "Șablon publicat cu succes"}
                    </h2>
                    <p className="text-[13px] sm:text-xs text-gray-500">
                      <strong className="font-semibold text-gray-800">{savedResult.name}</strong>
                      <span className="mx-1.5 text-gray-300">·</span>
                      <span>{savedResult.documentType}</span>
                    </p>
                    <p className="text-[13px] sm:text-xs text-gray-500 pt-1">
                      Șablonul este disponibil acum în Operațional &gt; Documente &gt; Șabloane pentru
                      rolurile selectate.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={resetForm}
                      className="h-[48px] sm:h-9 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Plus size={14} className="text-brand-gold" />
                      <span>Creează alt șablon</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-12">
                {/* Left Tools Column */}
                <div className="xl:col-span-3 p-5 border-b xl:border-b-0 xl:border-r border-gray-200 space-y-5 bg-white">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h2 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                        Semnatari pe PDF
                      </h2>
                      <span className="text-[13px] sm:text-[11px] text-gray-500 tabular-nums">
                        {pageCount} {pageCount === 1 ? "pagină" : "pagini"}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {enabledSigners.map((slot) => {
                        const palette = SIGNER_SLOT_COLORS[slot];
                        const isActive = activeSignerSlot === slot;
                        const slotHasSig = hasSignatureForSlot(blocks, signatureFields, slot, {
                          signer1IsCurrentAgent,
                        });
                        return (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => setActiveSignerSlot(slot)}
                            className={`w-full px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                              isActive
                                ? `${palette.border} ${palette.bg}`
                                : "border-gray-200 bg-white hover:bg-gray-50"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[12px] sm:text-[10px] font-semibold ${palette.badge}`}
                                >
                                  Persoana {slot}
                                </span>
                                {signerIsCurrentUser[slot] && (
                                  <span className="text-[12px] sm:text-[10px] text-gray-500">
                                    Utilizator curent
                                  </span>
                                )}
                              </div>
                              <div className="text-[13px] sm:text-xs text-gray-800 font-medium truncate mt-1">
                                {signerLabels[slot] || `Semnatar ${slot}`}
                              </div>
                            </div>
                            {slotHasSig && (
                              <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {pdfBase64 && (
                    <button
                      type="button"
                      onClick={handleQuickAddBoxForActiveSlot}
                      className="w-full h-[48px] sm:h-9 px-3 rounded-md border border-brand-navy/20 bg-brand-navy/5 hover:bg-brand-navy/10 text-brand-navy text-[13px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Plus size={13} />
                      <span>Casetă semnătură Persoana {activeSignerSlot}</span>
                    </button>
                  )}

                  {selectedField && (
                    <div className="pt-4 border-t border-gray-100 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] sm:text-xs font-semibold text-gray-700 tabular-nums">
                          Casetă selectată (Pag. {selectedField.pageNumber})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSignatureFields((prev) =>
                              prev.filter((f) => f.id !== selectedField.id)
                            );
                            setSelectedFieldId(null);
                          }}
                          className="text-[13px] sm:text-[11px] font-medium text-red-600 hover:underline cursor-pointer"
                        >
                          Șterge
                        </button>
                      </div>
                      <input
                        type="text"
                        value={selectedField.label}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSignatureFields((prev) =>
                            prev.map((f) => (f.id === selectedField.id ? { ...f, label: val } : f))
                          );
                        }}
                        className={INPUT_CLASS}
                      />
                    </div>
                  )}

                  {!hasSigner1Signature && blocks.length > 0 && (
                    <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[13px] sm:text-[11px]">
                      <AlertCircle size={14} className="shrink-0 mt-0.5" />
                      <span>
                        Plasează o casetă de semnătură pentru Persoana 1 sau revino la Pasul 3 (Conținut)
                        și inserează <code className="font-mono">{signer1SigToken}</code>.
                      </span>
                    </div>
                  )}

                  {!canPublish && (
                    <div className="pt-4 border-t border-gray-100 space-y-2 text-[13px] sm:text-[11px]">
                      {!step1Complete && (
                        <div className="flex items-center justify-between gap-2 text-amber-700">
                          <span>Completează informațiile documentului</span>
                          <button
                            type="button"
                            onClick={() => void handleGoToStep(1, { focusName: true })}
                            className="font-semibold text-brand-gold hover:text-[#8B6B3F] cursor-pointer"
                          >
                            Pasul 1
                          </button>
                        </div>
                      )}
                      {!step3Complete && (
                        <div className="flex items-center justify-between gap-2 text-amber-700">
                          <span>Adaugă conținutul contractului</span>
                          <button
                            type="button"
                            onClick={() => void handleGoToStep(3)}
                            className="font-semibold text-brand-gold hover:text-[#8B6B3F] cursor-pointer"
                          >
                            Pasul 3
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Right PDF Canvas */}
                <div className="xl:col-span-9 p-6 bg-gray-100/70 min-h-[560px] max-h-[820px] overflow-y-auto">
                  {blocks.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-[420px] text-center space-y-3">
                      <FileText size={28} className="text-gray-300" />
                      <p className="text-[13px] sm:text-xs text-gray-500">
                        Nu există conținut pentru previzualizare. Redactează contractul sau încarcă un
                        fișier .docx în pasul Conținut.
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleGoToStep(3)}
                        className="h-[44px] sm:h-8 px-3 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <ArrowLeft size={13} />
                        <span>Mergi la Conținut</span>
                      </button>
                    </div>
                  ) : pdfPreviewError && !pdfBase64 && !loadingPdf ? (
                    <div className="flex flex-col items-center justify-center h-[420px] text-center space-y-3">
                      <AlertCircle size={26} className="text-amber-500" />
                      <p className="text-[13px] sm:text-xs text-gray-600 max-w-sm">{pdfPreviewError}</p>
                      <button
                        type="button"
                        onClick={() => void renderLivePdfPreview(blocks)}
                        className="h-[44px] sm:h-8 px-3.5 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <RefreshCw size={13} className="text-brand-gold" />
                        <span>Reîncearcă generarea PDF</span>
                      </button>
                    </div>
                  ) : (
                    <Suspense
                      fallback={
                        <div className="flex items-center justify-center h-[420px] text-[13px] sm:text-xs text-gray-500 gap-2">
                          <Loader2 size={16} className="animate-spin text-brand-gold" />
                          <span>Se încarcă previzualizarea PDF...</span>
                        </div>
                      }
                    >
                      <ContractPdfPreview
                        pdfBase64={pdfBase64}
                        loading={loadingPdf}
                        editable
                        signatureFields={signatureFields}
                        activeSignerSlot={activeSignerSlot}
                        activeSignerLabel={signerLabels[activeSignerSlot]}
                        selectedFieldId={selectedFieldId}
                        onSelectField={setSelectedFieldId}
                        onChangeFields={setSignatureFields}
                      />
                    </Suspense>
                  )}
                </div>
              </div>
            )
          )}

          {/* Standardized Wizard Footer Navigation */}
          {!savedResult && (
            <div className="px-6 py-3.5 border-t border-gray-200 bg-gray-50/70 rounded-b-xl flex items-center justify-between gap-3">
              <div>
                {currentStep > 1 ? (
                  <button
                    type="button"
                    onClick={() => void handleGoToStep((currentStep - 1) as CreatorStep)}
                    className="h-[44px] sm:h-8 px-3.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ArrowLeft size={13} />
                    <span>
                      Înapoi la {WIZARD_STEPS[currentStep - 2].label}
                    </span>
                  </button>
                ) : (
                  <span className="text-[13px] sm:text-[11px] text-gray-500 hidden sm:inline">
                    {visibleRoles.length}{" "}
                    {visibleRoles.length === 1 ? "rol selectat" : "roluri selectate"}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {currentStep === 1 && (
                  <button
                    type="button"
                    onClick={handleContinueFromStep1}
                    className="h-[44px] sm:h-8 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                  >
                    <span>Continuă la Semnatari</span>
                    <ArrowRight size={13} className="text-brand-gold" />
                  </button>
                )}

                {currentStep === 2 && (
                  <button
                    type="button"
                    onClick={handleContinueFromStep2}
                    className="h-[44px] sm:h-8 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                  >
                    <span>Continuă la Conținut</span>
                    <ArrowRight size={13} className="text-brand-gold" />
                  </button>
                )}

                {currentStep === 3 && (
                  <button
                    type="button"
                    onClick={handleContinueFromStep3}
                    className="h-[44px] sm:h-8 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                  >
                    <span>Continuă la Previzualizare</span>
                    <ArrowRight size={13} className="text-brand-gold" />
                  </button>
                )}

                {currentStep === 4 && (
                  <button
                    type="button"
                    onClick={handleSaveTemplate}
                    disabled={saving}
                    className="h-[44px] sm:h-8 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 text-white text-[13px] sm:text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                  >
                    {saving ? (
                      <Loader2 size={13} className="animate-spin text-brand-gold" />
                    ) : (
                      <Send size={13} className="text-brand-gold" />
                    )}
                    <span>{editingTemplateId ? "Actualizează șablon" : "Publică șablon"}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
  );

  if (embedded) {
    return (
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-gray-50">
        <MolPageHeaderBar
          icon={<FileSignature size={16} className="text-brand-gold shrink-0" />}
          title="Documente"
          titleClassName="text-gray-900"
          rightSlot={pageHeaderActions}
        />
        {stepsSubHeader}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar bg-gray-50">
          {bodyContent}
        </main>
      </div>
    );
  }

  return (
    <CmpAgencyAdminLayout
      title="Documente"
      rightActions={pageHeaderActions}
      subHeader={stepsSubHeader}
    >
      {bodyContent}
    </CmpAgencyAdminLayout>
  );
};
