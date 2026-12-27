import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  FileSignature,
  Upload,
  Plus,
  Trash2,
  Loader2,
  Edit3,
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
  Copy,
} from "lucide-react";
import toast from "react-hot-toast";
import { CmpAgencyAdminLayout } from "../../ui/agency/cmp_agency-admin-layout";
import { MolPageSubmenuBar } from "../../ui/molecules/common/mol_page-submenu-bar";
import { MolEmptyState } from "../../ui/molecules/common/mol_empty-state";
import {
  AtmSortableTh,
  compareTableValues,
  toggleTableSort,
  type TableSortState,
} from "../../ui/atoms/common/atm_sortable-th";
import { AtmLoadMoreButton } from "../../ui/atoms/common/atm_load-more-button";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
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
    label: "Semnatari",
    description: "Configurează detaliile șablonului și persoanele semnatare.",
  },
  {
    step: 2,
    label: "Contract",
    description: "Redactează sau importă textul contractului și inserează câmpurile dinamice.",
  },
  {
    step: 3,
    label: "Previzualizare",
    description: "Verifică documentul PDF și plasează opțional casetele de semnătură.",
  },
  {
    step: 4,
    label: "Trimitere",
    description: "Verifică rezumatul final și publică șablonul în secțiunea Documente.",
  },
];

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

const INPUT_CLASS =
  "w-full h-[48px] sm:h-9 px-3 rounded-lg border border-gray-200 bg-gray-50 text-[13px] sm:text-xs text-gray-900 focus:bg-white focus:outline-none focus:border-brand-gold transition-colors";
const SELECT_CLASS =
  "w-full h-[48px] sm:h-9 pl-3 pr-8 rounded-lg border border-gray-200 bg-gray-50 text-[13px] sm:text-xs text-gray-900 focus:bg-white focus:outline-none focus:border-brand-gold appearance-none transition-colors cursor-pointer";

export interface PgAgencyAdminContractsProps {
  embedded?: boolean;
}

export const PgAgencyAdminContracts: React.FC<PgAgencyAdminContractsProps> = ({
  embedded = false,
}) => {
  const { tenant, membership, tenantContext } = useTenantContext();
  const { user } = useAuth();

  const [liveTemplates, setLiveTemplates] = useState<ContractTemplate[]>([]);
  const [olderTemplates, setOlderTemplates] = useState<ContractTemplate[]>([]);
  const [templatesHeadCursor, setTemplatesHeadCursor] = useState<unknown | null>(null);
  const [templatesHeadHasMore, setTemplatesHeadHasMore] = useState<boolean>(false);
  const [templatesExtraCursor, setTemplatesExtraCursor] = useState<unknown | null>(null);
  const [templatesExtraHasMore, setTemplatesExtraHasMore] = useState<boolean | null>(null);
  const [isLoadingMoreTemplates, setIsLoadingMoreTemplates] = useState<boolean>(false);
  const [loadingList, setLoadingList] = useState(true);

  const templates = useMemo(() => {
    if (olderTemplates.length === 0) return liveTemplates;
    const seen = new Set<string>();
    const merged: ContractTemplate[] = [];
    for (const item of liveTemplates) {
      if (item.id) seen.add(item.id);
      merged.push(item);
    }
    for (const item of olderTemplates) {
      if (item.id && seen.has(item.id)) continue;
      if (item.id) seen.add(item.id);
      merged.push(item);
    }
    return merged;
  }, [liveTemplates, olderTemplates]);

  const hasMoreTemplates = templatesExtraHasMore !== null ? templatesExtraHasMore : templatesHeadHasMore;
  const activeTemplatesCursor = templatesExtraHasMore !== null ? templatesExtraCursor : templatesHeadCursor;

  const handleLoadMoreTemplates = async () => {
    if (!hasMoreTemplates || !activeTemplatesCursor || isLoadingMoreTemplates) return;
    setIsLoadingMoreTemplates(true);
    try {
      const page = await contractsService.fetchTemplatesPage({
        pageSize: 9,
        cursor: activeTemplatesCursor,
      });
      setOlderTemplates((prev) => {
        if (page.items.length === 0) return prev;
        const seen = new Set(prev.map((item) => item.id).filter(Boolean));
        const next = [...prev];
        for (const item of page.items) {
          if (item.id && seen.has(item.id)) continue;
          if (item.id) seen.add(item.id);
          next.push(item);
        }
        return next;
      });
      setTemplatesExtraCursor(page.nextCursor);
      setTemplatesExtraHasMore(page.hasMore);
    } catch (err) {
      console.error("[PgAgencyAdminContracts] Failed loading next templates page:", err);
      toast.error("Nu s-au putut încărca următoarele șabloane.");
    } finally {
      setIsLoadingMoreTemplates(false);
    }
  };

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
  const [activeSignerSlot, setActiveSignerSlot] = useState<SignerSlotIndex>(1);
  const [signatureFields, setSignatureFields] = useState<ContractSignatureField[]>([]);
  const [optionalVariables, setOptionalVariables] = useState<string[]>([]);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [cloningTemplateId, setCloningTemplateId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sortState, setSortState] = useState<
    TableSortState<"id" | "name" | "type" | "signers" | "pages"> | null
  >(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const wizardTopRef = useRef<HTMLDivElement | null>(null);
  const savedTableRef = useRef<HTMLDivElement | null>(null);

  const sortedTemplates = useMemo(() => {
    if (!sortState) return templates;
    const { key, direction } = sortState;
    return [...templates].sort((a, b) => {
      switch (key) {
        case "id":
          return compareTableValues(a.templateCode, b.templateCode, direction);
        case "name":
          return compareTableValues(a.name, b.name, direction);
        case "type":
          return compareTableValues(a.documentType, b.documentType, direction);
        case "signers": {
          const aCount = getRequiredSignerSlotsFromTemplate(a.blocks || [], a.signatureFields).length;
          const bCount = getRequiredSignerSlotsFromTemplate(b.blocks || [], b.signatureFields).length;
          return compareTableValues(aCount, bCount, direction);
        }
        case "pages":
          return compareTableValues(a.pageCount || 1, b.pageCount || 1, direction);
        default:
          return 0;
      }
    });
  }, [templates, sortState]);

  const handleSort = (key: "id" | "name" | "type" | "signers" | "pages") => {
    setSortState((prev) => toggleTableSort(prev, key));
  };

  useEffect(() => {
    setLoadingList(true);
    setOlderTemplates([]);
    setTemplatesExtraCursor(null);
    setTemplatesExtraHasMore(null);
    setTemplatesHeadCursor(null);
    setTemplatesHeadHasMore(false);
    const unsub = contractsService.subscribeTemplates(
      (list) => {
        setLiveTemplates(list);
        setLoadingList(false);
      },
      {
        limit: 9,
        onPageMeta: (meta) => {
          setTemplatesHeadCursor(meta.tailCursor);
          setTemplatesHeadHasMore(meta.hasMore);
        },
      }
    );
    return () => unsub();
  }, [tenant?.id]);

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
  const step2Complete = blocks.length > 0;
  const step3Complete = blocks.length > 0 && hasSigner1Signature;
  const canPublish = step1Complete && step2Complete && hasSigner1Signature;

  const isStepCompleted = (step: CreatorStep): boolean => {
    if (step === 1) return step1Complete;
    if (step === 2) return step2Complete;
    if (step === 3) return step3Complete && currentStep > 3;
    return Boolean(savedResult);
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
    if ((nextStep === 3 || nextStep === 4) && blocks.length > 0 && (pdfDirty || !pdfBase64)) {
      await renderLivePdfPreview(blocks);
    }
  };

  const handleContinueFromStep1 = () => {
    void handleGoToStep(2);
  };

  const handleContinueFromStep2 = () => {
    if (blocks.length === 0) {
      toast.error("Adaugă conținut în document sau încarcă un fișier .docx.");
    }
    void handleGoToStep(3);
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
    setActiveSignerSlot(1);
    setSignatureFields([]);
    setOptionalVariables([]);
    setSelectedFieldId(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleLoadTemplateForEdit = async (tpl: ContractTemplate) => {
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
      },
      DEFAULT_SIGNER_LABELS
    );
    setEnabledSigners(detected.enabledSigners);
    setActiveSignerSlot(detected.enabledSigners[0] || 1);
    setSignerLabels(detected.signerLabels);
    setSignerPersonTypes(detected.signerPersonTypes);
    setSigner1IsCurrentAgent(detected.signer1IsCurrentAgent);
    wizardTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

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
    setActiveSignerSlot(nextSlot);
  };

  const handleRemoveSignerSlot = (slot: SignerSlotIndex) => {
    if (slot === 1) return;
    setEnabledSigners((prev) => prev.filter((s) => s !== slot));
    setSignatureFields((prev) => prev.filter((f) => f.signerIndex !== slot));
    if (activeSignerSlot === slot) setActiveSignerSlot(1);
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

  const handleToggleSigner1IsCurrentAgent = (checked: boolean) => {
    setSigner1IsCurrentAgent(checked);
    setSignerLabels((prev) => {
      if (checked && (!prev[1] || prev[1] === DEFAULT_SIGNER_LABELS[1])) {
        return { ...prev, 1: "Agent" };
      }
      if (!checked && (prev[1] === "Agent" || prev[1] === "Agent imobiliar")) {
        return { ...prev, 1: DEFAULT_SIGNER_LABELS[1] };
      }
      return prev;
    });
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
      toast.error("Selectează tipul documentului.");
      void handleGoToStep(1);
      return;
    }
    if (blocks.length === 0) {
      toast.error("Adaugă conținut în document sau încarcă un fișier .docx.");
      void handleGoToStep(2);
      return;
    }
    if (!hasSigner1Signature) {
      toast.error(
        `Inserează ${signer1SigToken} în document sau plasează o casetă de semnătură pentru Persoana 1.`
      );
      void handleGoToStep(3);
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
      for (const slot of enabledSigners) {
        persistedPersonTypes[slot] = signerPersonTypes[slot] || "fizica";
        const lbl = signerLabels[slot]?.trim();
        if (lbl) {
          persistedSignerLabels[slot] = lbl;
        }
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
        fileName: fileName || `${trimmedName}.docx`,
        blocks,
        detectedVariables,
        optionalVariables: cleanedOptionalVariables,
        signatureFields,
        signerPersonTypes: persistedPersonTypes,
        signerLabels: persistedSignerLabels,
        signer1IsCurrentAgent,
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

  const handleDeleteTemplate = async (id: string) => {
    try {
      await contractsService.deleteTemplate(id);
      if (editingTemplateId === id) resetForm();
      setConfirmDeleteId(null);
      toast.success("Șablon șters.");
    } catch (err: any) {
      toast.error(err?.message || "Eroare la ștergerea șablonului.");
    }
  };

  const handleCloneTemplate = async (tpl: ContractTemplate) => {
    const sourceKey = tpl.id || tpl.templateCode;
    if (cloningTemplateId) return;
    setCloningTemplateId(sourceKey);
    try {
      let allExistingNames = templates.map((item) => item.name || "");
      if (hasMoreTemplates) {
        try {
          const allTemplates = await contractsService.listTemplates();
          allExistingNames = Array.from(
            new Set([...allExistingNames, ...allTemplates.map((item) => item.name || "")])
          );
        } catch {
          // Fallback to currently loaded template names
        }
      }

      const rawName = (tpl.name || "Șablon").trim();
      const baseName = rawName.replace(/\s*clona\d+$/i, "").trim() || rawName;
      const existingLower = new Set(allExistingNames.map((n) => n.trim().toLowerCase()));
      let cloneIndex = 1;
      while (existingLower.has(`${baseName} clona${cloneIndex}`.toLowerCase())) {
        cloneIndex += 1;
      }
      const clonedName = `${baseName} clona${cloneIndex}`;

      const clonedBlocks: ContractBlock[] = JSON.parse(JSON.stringify(tpl.blocks || []));
      const clonedSignatureFields: ContractSignatureField[] = (tpl.signatureFields || []).map(
        (field, idx) => ({
          ...field,
          id: `sig_${Date.now()}_${idx}`,
        })
      );

      await contractsService.createTemplate({
        name: clonedName,
        documentType: tpl.documentType,
        fileName: `${clonedName}.docx`,
        blocks: clonedBlocks,
        detectedVariables: [...(tpl.detectedVariables || [])],
        ...(Array.isArray(tpl.optionalVariables) && tpl.optionalVariables.length > 0
          ? { optionalVariables: [...tpl.optionalVariables] }
          : {}),
        signatureFields: clonedSignatureFields,
        ...(tpl.signerPersonTypes ? { signerPersonTypes: { ...tpl.signerPersonTypes } } : {}),
        ...(tpl.signerLabels ? { signerLabels: { ...tpl.signerLabels } } : {}),
        ...(tpl.signer1IsCurrentAgent !== undefined
          ? { signer1IsCurrentAgent: tpl.signer1IsCurrentAgent }
          : {}),
        pageCount: tpl.pageCount || 1,
        createdBy:
          membership?.name ||
          tenantContext?.userName ||
          user?.displayName ||
          tenantContext?.userEmail ||
          user?.email ||
          "Administrator",
      });

      toast.success(`Șablon clonat ca „${clonedName}”.`);
    } catch (err: any) {
      toast.error(err?.message || "Eroare la clonarea șablonului.");
    } finally {
      setCloningTemplateId(null);
    }
  };

  const activeStepMeta = WIZARD_STEPS.find((s) => s.step === currentStep) || WIZARD_STEPS[0];

  const stepsSubHeader = (
    <MolPageSubmenuBar
      surface="white"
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
                  className={`h-[40px] sm:h-7 px-3 flex items-center gap-2 text-[13px] sm:text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? "bg-brand-navy text-white font-semibold shadow-xs"
                      : "text-gray-600 hover:text-brand-navy hover:bg-gray-100 font-medium"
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
          {editingTemplateCode && (
            <span className="text-[13px] sm:text-[11px] font-medium text-gray-500 tabular-nums whitespace-nowrap hidden md:inline">
              Editare <strong className="font-semibold text-brand-navy">#{editingTemplateCode}</strong>
            </span>
          )}
          {(editingTemplateId || savedResult) && (
            <button
              type="button"
              onClick={resetForm}
              className="h-[40px] sm:h-7 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus size={12} />
              <span>Șablon nou</span>
            </button>
          )}
          {templates.length > 0 && (
            <button
              type="button"
              onClick={() =>
                savedTableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              className="h-[40px] sm:h-7 px-2.5 rounded-md text-[13px] sm:text-[11px] font-medium text-gray-600 hover:text-brand-navy hover:bg-gray-100 transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer"
            >
              Șabloane salvate ({templates.length})
            </button>
          )}
        </div>
      }
    />
  );

  const bodyContent = (
    <div ref={wizardTopRef} className="max-w-[1440px] mx-auto space-y-6">
        {/* Hidden shared DOCX file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={handleDocxUpload}
          className="hidden"
        />

        {/* Active Step Container */}
        <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
          {/* Step Header Strip */}
          <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-navy text-brand-gold flex items-center justify-center shrink-0">
                <FileSignature size={16} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[13px] sm:text-xs">
                  <h1 className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy truncate">
                    Pasul {activeStepMeta.step}. {activeStepMeta.label}
                  </h1>
                  <span className="text-gray-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[13px] sm:text-[11px] text-gray-500 tabular-nums shrink-0">
                    {currentStep} din 4
                  </span>
                </div>
                <p className="text-[13px] sm:text-xs text-gray-500 mt-0.5">{activeStepMeta.description}</p>
              </div>
            </div>

            {/* Contextual step right action */}
            <div className="flex items-center gap-2 shrink-0">
              {currentStep === 1 && enabledSigners.length < 5 && (
                <button
                  type="button"
                  onClick={handleAddSignerSlot}
                  className="h-[44px] sm:h-8 px-3 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                >
                  <UserPlus size={13} className="text-brand-gold" />
                  <span>Adaugă semnatar</span>
                </button>
              )}

              {currentStep === 2 && (
                <>
                  {detectedVariables.length > 0 && (
                    <span className="text-[13px] sm:text-[11px] text-gray-500 tabular-nums whitespace-nowrap hidden sm:inline mr-1">
                      {detectedVariables.length}{" "}
                      {detectedVariables.length === 1 ? "câmp activ" : "câmpuri active"}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={loadingPdf}
                    className="h-[44px] sm:h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 hover:border-brand-gold text-[13px] sm:text-xs font-medium text-gray-700 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {loadingPdf ? (
                      <Loader2 size={13} className="animate-spin text-brand-gold" />
                    ) : (
                      <Upload size={13} className="text-brand-gold" />
                    )}
                    <span className="max-w-[180px] truncate">
                      {fileName || "Importă .docx"}
                    </span>
                  </button>
                </>
              )}

              {currentStep === 3 && blocks.length > 0 && (
                <button
                  type="button"
                  onClick={() => void renderLivePdfPreview(blocks)}
                  disabled={loadingPdf}
                  className="h-[44px] sm:h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-xs font-medium text-gray-700 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw size={13} className={loadingPdf ? "animate-spin text-brand-gold" : ""} />
                  <span>Actualizează PDF</span>
                </button>
              )}

              {currentStep === 4 && !savedResult && blocks.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleDownloadPreviewPdf()}
                  className="h-[44px] sm:h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-xs font-medium text-gray-700 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download size={13} />
                  <span>Descarcă PDF</span>
                </button>
              )}
            </div>
          </div>

          {/* ================= STEP 1: SEMNATARI ================= */}
          {currentStep === 1 && (
            <div className="p-6 space-y-6">
              {/* Detalii generale document */}
              <div className="space-y-4">
                <div>
                  <h2 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                    Document
                  </h2>
                  <p className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
                    Definește denumirea și categoria șablonului de contract.
                  </p>
                </div>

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
                        Tip document <span className="text-red-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setUseCustomType((v) => !v);
                          setPdfDirty(true);
                        }}
                        className="text-[13px] sm:text-[11px] font-medium text-brand-gold hover:text-[#8B6B3F] cursor-pointer"
                      >
                        {useCustomType ? "Selectează din listă" : "Alt tip document"}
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
                        placeholder="Introdu tipul documentului"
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
              </div>

              {/* Semnatari list */}
              <div className="pt-6 border-t border-gray-100 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy flex items-center gap-2">
                      <Users size={14} className="text-brand-gold" />
                      <span>Semnatari configurați ({enabledSigners.length} din 5)</span>
                    </h2>
                    <p className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
                      Setează rolul și tipul fiecărui semnatar. Pentru Persoana 1 poți activa
                      completarea automată cu datele agentului curent.
                    </p>
                  </div>
                </div>

                <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 overflow-hidden">
                  {enabledSigners.map((slot) => {
                    const palette = SIGNER_SLOT_COLORS[slot];
                    const personType = signerPersonTypes[slot] || "fizica";

                    return (
                      <div
                        key={slot}
                        className="px-4 py-3.5 bg-white hover:bg-gray-50/50 transition-colors flex flex-col lg:flex-row lg:items-center gap-3"
                      >
                        {/* Slot identity + Agent curent checkbox for Persoana 1 */}
                        <div className="flex items-center gap-3 lg:w-[230px] shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded text-[13px] sm:text-[11px] font-semibold whitespace-nowrap shrink-0 ${palette.badge}`}
                          >
                            Persoana {slot}
                          </span>

                          {slot === 1 && (
                            <label
                              className="flex items-center gap-1.5 text-[13px] sm:text-xs font-medium text-gray-700 cursor-pointer select-none whitespace-nowrap"
                              title="Folosește datele agentului curent și generează un link separat de semnare pentru agent"
                            >
                              <input
                                type="checkbox"
                                checked={signer1IsCurrentAgent}
                                onChange={(e) =>
                                  handleToggleSigner1IsCurrentAgent(e.target.checked)
                                }
                                className="h-3.5 w-3.5 rounded border-gray-300 accent-brand-navy cursor-pointer"
                              />
                              <span>Agent curent</span>
                            </label>
                          )}
                        </div>

                        {/* Label + Person Type inputs */}
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[13px] sm:text-[11px] font-medium text-gray-500 mb-1">
                              Rol / Etichetă semnatar
                            </label>
                            <input
                              type="text"
                              value={signerLabels[slot] || ""}
                              onChange={(e) => handleSignerLabelChange(slot, e.target.value)}
                              placeholder={`Etichetă Persoana ${slot}`}
                              className={INPUT_CLASS}
                            />
                          </div>

                          <div>
                            <label className="block text-[13px] sm:text-[11px] font-medium text-gray-500 mb-1">
                              {slot === 1 && signer1IsCurrentAgent ? "Tag disponibil" : "Tip persoană"}
                            </label>
                            {slot === 1 && signer1IsCurrentAgent ? (
                              <div className="h-[48px] sm:h-9 px-3 rounded-lg border border-gray-200 bg-gray-100/80 text-[13px] sm:text-xs font-mono text-brand-navy flex items-center">
                                [semnatura_agent1]
                              </div>
                            ) : (
                              <div className="relative">
                                <select
                                  value={personType}
                                  onChange={(e) =>
                                    handleSignerPersonTypeChange(
                                      slot,
                                      e.target.value as ContractPersonType
                                    )
                                  }
                                  className={SELECT_CLASS}
                                >
                                  <option value="fizica">Persoană fizică</option>
                                  <option value="juridica">Persoană juridică</option>
                                </select>
                                <ChevronDown
                                  size={13}
                                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
                                />
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Remove button for slots 2..5 */}
                        <div className="flex items-center justify-end lg:w-9 shrink-0">
                          {slot > 1 ? (
                            <button
                              type="button"
                              onClick={() => handleRemoveSignerSlot(slot)}
                              title="Elimină semnatar"
                              className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                            >
                              <X size={14} />
                            </button>
                          ) : (
                            <span className="text-[13px] sm:text-[11px] text-gray-400 whitespace-nowrap lg:hidden">
                              Obligatoriu
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {signer1IsCurrentAgent && (
                  <p className="text-[13px] sm:text-[11px] text-gray-600">
                    Pentru <strong>Persoana 1 (Agent curent)</strong> sunt disponibile tag-urile{" "}
                    <code className="font-mono text-brand-navy">[semnatura_agent1]</code>,{" "}
                    <code className="font-mono text-brand-navy">[pret_proprietate1]</code> și{" "}
                    <code className="font-mono text-brand-navy">[adresa_proprietate1]</code>. La generarea
                    contractului se creează automat un link separat de semnare pentru agent.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ================= STEP 2: CONTRACT ================= */}
          {currentStep === 2 && (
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
                  optionalVariables={optionalVariables}
                  onToggleVariableRequired={handleToggleVariableRequired}
                  onToggleSigner1IsCurrentAgent={handleToggleSigner1IsCurrentAgent}
                  onSelectSignerSlot={setActiveSignerSlot}
                  onAddSignerSlot={handleAddSignerSlot}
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

          {/* ================= STEP 3: PREVIZUALIZARE ================= */}
          {currentStep === 3 && (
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
                              {slot === 1 && signer1IsCurrentAgent && (
                                <span className="text-[12px] sm:text-[10px] text-gray-500">Agent</span>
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
                      Plasează o casetă de semnătură pentru Persoana 1 sau revino la Pasul 2 și
                      inserează <code className="font-mono">{signer1SigToken}</code>.
                    </span>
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
                      fișier .docx în pasul anterior.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleGoToStep(2)}
                      className="h-[44px] sm:h-8 px-3 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ArrowLeft size={13} />
                      <span>Mergi la Contract</span>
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
          )}

          {/* ================= STEP 4: TRIMITERE ================= */}
          {currentStep === 4 && (
            <div className="p-6">
              {savedResult ? (
                <div className="max-w-xl mx-auto py-8 text-center space-y-5">
                  <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                    <CheckCircle2 size={24} />
                  </div>
                  <div className="space-y-1">
                    <h2 className="font-title text-[16px] sm:text-base font-semibold text-brand-navy">
                      {savedResult.isUpdate
                        ? "Șablon actualizat cu succes"
                        : "Șablon publicat și pregătit pentru trimitere"}
                    </h2>
                    <p className="text-[13px] sm:text-xs text-gray-500">
                      <strong className="font-semibold text-gray-800">{savedResult.name}</strong>
                      <span className="mx-1.5 text-gray-300">·</span>
                      <span>{savedResult.documentType}</span>
                    </p>
                    <p className="text-[13px] sm:text-xs text-gray-500 pt-1">
                      Șablonul este disponibil acum în secțiunea Documente pentru generare și
                      trimitere către semnatari.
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
                    <button
                      type="button"
                      onClick={() =>
                        savedTableRef.current?.scrollIntoView({
                          behavior: "smooth",
                          block: "start",
                        })
                      }
                      className="h-[48px] sm:h-9 px-4 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-medium transition-colors cursor-pointer"
                    >
                      Vezi șabloane salvate
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left: Summary & Signers */}
                  <div className="lg:col-span-7 space-y-6">
                    <div className="space-y-3">
                      <h2 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                        Rezumat șablon
                      </h2>
                      <dl className="divide-y divide-gray-100 border-t border-b border-gray-100 text-[13px] sm:text-xs">
                        <div className="py-2.5 flex items-center justify-between gap-4">
                          <dt className="text-gray-500">Denumire document</dt>
                          <dd className="font-medium text-gray-900 text-right">
                            {name.trim() || <span className="text-amber-600">Necompletat</span>}
                          </dd>
                        </div>
                        <div className="py-2.5 flex items-center justify-between gap-4">
                          <dt className="text-gray-500">Tip document</dt>
                          <dd className="font-medium text-gray-900 text-right">
                            {effectiveDocumentType || (
                              <span className="text-amber-600">Neselectat</span>
                            )}
                          </dd>
                        </div>
                        <div className="py-2.5 flex items-center justify-between gap-4">
                          <dt className="text-gray-500">Pagini estimate PDF</dt>
                          <dd className="font-medium text-gray-900 tabular-nums text-right">
                            {pageCount} {pageCount === 1 ? "pagină" : "pagini"}
                          </dd>
                        </div>
                        <div className="py-2.5 flex items-center justify-between gap-4">
                          <dt className="text-gray-500">Sursă text</dt>
                          <dd className="font-medium text-gray-900 text-right truncate max-w-[320px]">
                            {fileName || "Redactat direct în editor"}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="space-y-3">
                      <h2 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                        Semnatari ({enabledSigners.length})
                      </h2>
                      <div className="divide-y divide-gray-100 border-t border-b border-gray-100">
                        {enabledSigners.map((slot) => {
                          const palette = SIGNER_SLOT_COLORS[slot];
                          const slotHasSig = hasSignatureForSlot(blocks, signatureFields, slot, {
                            signer1IsCurrentAgent,
                          });
                          const personLabel =
                            (signerPersonTypes[slot] || "fizica") === "juridica"
                              ? "Persoană juridică"
                              : "Persoană fizică";
                          return (
                            <div
                              key={slot}
                              className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px] sm:text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`px-2 py-0.5 rounded text-[12px] sm:text-[10px] font-semibold shrink-0 ${palette.badge}`}
                                >
                                  Persoana {slot}
                                </span>
                                <span className="font-medium text-gray-900 truncate">
                                  {signerLabels[slot] || `Semnatar ${slot}`}
                                </span>
                                <span className="text-gray-300" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-gray-500 text-[13px] sm:text-[11px]">{personLabel}</span>
                                {slot === 1 && signer1IsCurrentAgent && (
                                  <>
                                    <span className="text-gray-300" aria-hidden="true">
                                      ·
                                    </span>
                                    <span className="text-[13px] sm:text-[11px] font-medium text-[#8B6B3F]">
                                      Agent curent (link separat)
                                    </span>
                                  </>
                                )}
                              </div>

                              <span
                                className={`text-[13px] sm:text-[11px] font-medium ${
                                  slotHasSig ? "text-emerald-700" : "text-gray-400"
                                }`}
                              >
                                {slotHasSig ? "Semnătură activă" : "Fără semnătură"}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {detectedVariables.length > 0 && (
                      <div className="space-y-2">
                        <h2 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                          Câmpuri dinamice detectate ({detectedVariables.length})
                        </h2>
                        <div className="flex flex-wrap gap-1.5">
                          {detectedVariables.map((token) => (
                            <code
                              key={token}
                              className="px-2 py-0.5 rounded border border-gray-200 bg-gray-50 text-[13px] sm:text-[11px] font-mono text-gray-700"
                            >
                              [{token}]
                            </code>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right: Readiness Checklist & Publish */}
                  <div className="lg:col-span-5 lg:pl-6 lg:border-l border-gray-100 space-y-5">
                    <div className="space-y-3">
                      <h2 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                        Verificare înainte de publicare
                      </h2>

                      <ul className="space-y-2.5 text-[13px] sm:text-xs">
                        <li className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 text-gray-700">
                            {step1Complete ? (
                              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                            ) : (
                              <AlertCircle size={15} className="text-amber-500 shrink-0" />
                            )}
                            <span>Denumire și tip document completate</span>
                          </span>
                          {!step1Complete && (
                            <button
                              type="button"
                              onClick={() => void handleGoToStep(1, { focusName: true })}
                              className="text-[13px] sm:text-[11px] font-semibold text-brand-gold hover:text-[#8B6B3F] whitespace-nowrap cursor-pointer"
                            >
                              Completează
                            </button>
                          )}
                        </li>

                        <li className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 text-gray-700">
                            {step2Complete ? (
                              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                            ) : (
                              <AlertCircle size={15} className="text-amber-500 shrink-0" />
                            )}
                            <span>Conținut contract adăugat</span>
                          </span>
                          {!step2Complete && (
                            <button
                              type="button"
                              onClick={() => void handleGoToStep(2)}
                              className="text-[13px] sm:text-[11px] font-semibold text-brand-gold hover:text-[#8B6B3F] whitespace-nowrap cursor-pointer"
                            >
                              Editează
                            </button>
                          )}
                        </li>

                        <li className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 text-gray-700">
                            {hasSigner1Signature ? (
                              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                            ) : (
                              <AlertCircle size={15} className="text-amber-500 shrink-0" />
                            )}
                            <span>Semnătură definită pentru Persoana 1</span>
                          </span>
                          {!hasSigner1Signature && (
                            <button
                              type="button"
                              onClick={() => void handleGoToStep(3)}
                              className="text-[13px] sm:text-[11px] font-semibold text-brand-gold hover:text-[#8B6B3F] whitespace-nowrap cursor-pointer"
                            >
                              Configurează
                            </button>
                          )}
                        </li>
                      </ul>
                    </div>

                    <div className="pt-4 border-t border-gray-100 space-y-3">
                      <p className="text-[13px] sm:text-xs text-gray-500 leading-relaxed">
                        După publicare, șablonul va fi disponibil imediat pentru toți agenții
                        agenției în secțiunea <strong className="text-gray-800">Documente</strong>{" "}
                        pentru completare și trimitere la semnare electronică.
                      </p>

                      {!canPublish && (
                        <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[13px] sm:text-[11px]">
                          <AlertCircle size={14} className="shrink-0 mt-0.5" />
                          <span>
                            Completează elementele marcate mai sus înainte de publicare.
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={handleSaveTemplate}
                        disabled={saving}
                        className="w-full h-[48px] sm:h-10 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 text-white text-[13px] sm:text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
                      >
                        {saving ? (
                          <Loader2 size={14} className="animate-spin text-brand-gold" />
                        ) : (
                          <Send size={14} className="text-brand-gold" />
                        )}
                        <span>
                          {editingTemplateId
                            ? "Actualizează și publică șablonul"
                            : "Publică șablonul pentru trimitere"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Standardized Wizard Footer Navigation */}
          {!savedResult && (
            <div className="px-6 py-3.5 border-t border-gray-200 bg-gray-50/70 flex items-center justify-between gap-3">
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
                    {enabledSigners.length}{" "}
                    {enabledSigners.length === 1 ? "semnatar" : "semnatari"} configurați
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
                    <span>Continuă la Contract</span>
                    <ArrowRight size={13} className="text-brand-gold" />
                  </button>
                )}

                {currentStep === 2 && (
                  <button
                    type="button"
                    onClick={handleContinueFromStep2}
                    className="h-[44px] sm:h-8 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                  >
                    <span>Continuă la Previzualizare</span>
                    <ArrowRight size={13} className="text-brand-gold" />
                  </button>
                )}

                {currentStep === 3 && (
                  <button
                    type="button"
                    onClick={() => void handleGoToStep(4)}
                    className="h-[44px] sm:h-8 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                  >
                    <span>Continuă la Trimitere</span>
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

        {/* Saved Templates Table (Main-app Contacts table look & feel) */}
        <div
          ref={savedTableRef}
          className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden"
        >
          <div className="px-6 py-3.5 border-b border-gray-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                Șabloane salvate
              </h2>
              <span className="text-[13px] sm:text-[11px] font-normal text-gray-500 tabular-nums">
                · {templates.length} {templates.length === 1 ? "model" : "modele"}
              </span>
            </div>
          </div>

          {loadingList ? (
            <div className="py-10 flex items-center justify-center text-gray-400 gap-2 text-[13px] sm:text-xs">
              <Loader2 size={15} className="animate-spin text-brand-gold" />
              <span>Se încarcă...</span>
            </div>
          ) : templates.length === 0 ? (
            <MolEmptyState
              icon={<FileSignature size={20} />}
              title="Niciun șablon salvat momentan"
              description="Completează pașii de mai sus pentru a publica primul șablon de contract."
              compact
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full table-auto text-left border-collapse text-[13px] sm:text-xs">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                    <AtmSortableTh
                      label="ID Șablon"
                      sortKey="id"
                      activeSort={sortState}
                      onSort={handleSort}
                      compact
                    />
                    <AtmSortableTh
                      label="Denumire Document"
                      sortKey="name"
                      activeSort={sortState}
                      onSort={handleSort}
                    />
                    <AtmSortableTh
                      label="Tip Document"
                      sortKey="type"
                      activeSort={sortState}
                      onSort={handleSort}
                      compact
                    />
                    <AtmSortableTh
                      label="Semnatari"
                      sortKey="signers"
                      activeSort={sortState}
                      onSort={handleSort}
                      compact
                    />
                    <AtmSortableTh
                      label="Pagini"
                      sortKey="pages"
                      activeSort={sortState}
                      onSort={handleSort}
                      compact
                    />
                    <th className="py-3 px-4 text-right whitespace-nowrap w-[1%]">Acțiuni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {sortedTemplates.map((tpl) => {
                    const uniqueSigners = getRequiredSignerSlotsFromTemplate(
                      tpl.blocks || [],
                      tpl.signatureFields
                    ).length;
                    const isDeleting = confirmDeleteId === tpl.id;
                    return (
                      <tr key={tpl.id} className="hover:bg-gray-50/70 transition-colors">
                        <td className="py-3 px-4 font-normal text-gray-900 tabular-nums whitespace-nowrap w-[1%]">
                          <span className="table-id-badge">
                            <FileSignature size={11} className="text-gray-400 shrink-0" />
                            <span>{tpl.templateCode.replace(/^#+/, "")}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 font-normal text-gray-900">
                          <div className="table-cell-clamp max-w-[280px]" title={tpl.name}>
                            {tpl.name}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-normal text-gray-700 whitespace-nowrap w-[1%]">
                          {tpl.documentType}
                        </td>
                        <td className="py-3 px-4 font-normal text-gray-700 tabular-nums whitespace-nowrap w-[1%]">
                          {uniqueSigners} {uniqueSigners === 1 ? "semnatar" : "semnatari"}
                        </td>
                        <td className="py-3 px-4 font-normal text-gray-700 tabular-nums whitespace-nowrap w-[1%]">
                          {tpl.pageCount || 1}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap w-[1%] table-cell-actions">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => void handleCloneTemplate(tpl)}
                              disabled={cloningTemplateId !== null}
                              className="h-[40px] sm:h-7 px-2 inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-medium text-gray-600 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                              title="Clonează șablon"
                            >
                              {cloningTemplateId === (tpl.id || tpl.templateCode) ? (
                                <Loader2 size={12} className="animate-spin text-brand-gold" />
                              ) : (
                                <Copy size={12} />
                              )}
                              <span>Clonează</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLoadTemplateForEdit(tpl)}
                              className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                              title="Editează"
                            >
                              <Edit3 size={13} />
                            </button>
                            {tpl.id &&
                              (isDeleting ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTemplate(tpl.id!)}
                                    className="px-2 py-1 bg-red-600 text-white text-[12px] sm:text-[10px] font-semibold rounded hover:bg-red-700 cursor-pointer"
                                  >
                                    Șterge
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 bg-gray-200 text-gray-700 text-[12px] sm:text-[10px] rounded hover:bg-gray-300 cursor-pointer"
                                  >
                                    Nu
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(tpl.id!)}
                                  className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                                  title="Șterge"
                                >
                                  <Trash2 size={13} />
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <AtmLoadMoreButton
                hasMore={hasMoreTemplates}
                isLoading={isLoadingMoreTemplates}
                onLoadMore={() => void handleLoadMoreTemplates()}
              />
            </div>
          )}
        </div>
      </div>
  );

  if (embedded) {
    return (
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-gray-50">
        {stepsSubHeader}
        <main className="flex-1 overflow-y-auto p-6 custom-scrollbar bg-gray-50">
          {bodyContent}
        </main>
      </div>
    );
  }

  return (
    <CmpAgencyAdminLayout title="Documente" subHeader={stepsSubHeader}>
      {bodyContent}
    </CmpAgencyAdminLayout>
  );
};
