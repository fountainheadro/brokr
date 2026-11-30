import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FileSignature,
  Upload,
  Plus,
  Trash2,
  Save,
  Loader2,
  Edit3,
  FileText,
  UserPlus,
  X,
  AlertCircle,
  Eye,
  ChevronDown,
} from "lucide-react";
import toast from "react-hot-toast";
import { CmpAgencyAdminLayout } from "../../ui/agency/cmp_agency-admin-layout";
import {
  AtmSortableTh,
  compareTableValues,
  toggleTableSort,
  type TableSortState,
} from "../../ui/atoms/common/atm_sortable-th";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import { useAuth } from "../../core/auth/ctx_auth";
import { contractsService } from "../../services/contractsService";
import { ContractPdfPreview } from "../../components/contracts/ContractPdfPreview";
import { ContractWysiwygEditor } from "../../components/contracts/ContractWysiwygEditor";
import {
  CONTRACT_DOCUMENT_TYPES,
  extractVariablesFromBlocks,
  getRequiredSignerSlotsFromTemplate,
  hasSignatureForSlot,
  SIGNER_SLOT_COLORS,
  type ContractBlock,
  type ContractPersonType,
  type ContractSignatureField,
  type ContractTemplate,
  type SignerSlotIndex,
} from "../../types/contracts";

const DEFAULT_SIGNER_LABELS: Record<SignerSlotIndex, string> = {
  1: "Beneficiar 1",
  2: "Beneficiar 2",
  3: "Proprietar / Vânzător",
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
  "w-full h-9 px-3 rounded-md border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#BE9662]";
const SELECT_CLASS =
  "w-full h-9 pl-3 pr-8 rounded-md border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#BE9662] appearance-none";

export const PgAgencyAdminContracts: React.FC = () => {
  const { tenant } = useTenantContext();
  const { user } = useAuth();

  const [templates, setTemplates] = useState<ContractTemplate[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  // Editor state
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingTemplateCode, setEditingTemplateCode] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [documentType, setDocumentType] = useState<string>(CONTRACT_DOCUMENT_TYPES[0]);
  const [customDocType, setCustomDocType] = useState("");
  const [useCustomType, setUseCustomType] = useState(false);
  const [fileName, setFileName] = useState("");
  const [blocks, setBlocks] = useState<ContractBlock[]>([]);
  const [editorSyncKey, setEditorSyncKey] = useState(0);
  const [editorTab, setEditorTab] = useState<"edit" | "preview">("edit");
  const [pageCount, setPageCount] = useState(1);
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [pdfDirty, setPdfDirty] = useState(false);
  const [loadingPdf, setLoadingPdf] = useState(false);

  // Signer slots (1 mandatory + up to 4 optional -> max 5)
  const [enabledSigners, setEnabledSigners] = useState<SignerSlotIndex[]>([1]);
  const [signerLabels, setSignerLabels] = useState<Record<SignerSlotIndex, string>>({
    ...DEFAULT_SIGNER_LABELS,
  });
  const [signerPersonTypes, setSignerPersonTypes] = useState<
    Record<SignerSlotIndex, ContractPersonType>
  >({ ...DEFAULT_PERSON_TYPES });
  const [activeSignerSlot, setActiveSignerSlot] = useState<SignerSlotIndex>(1);
  const [signatureFields, setSignatureFields] = useState<ContractSignatureField[]>([]);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sortState, setSortState] = useState<
    TableSortState<"id" | "name" | "type" | "signers" | "pages"> | null
  >(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
    const unsub = contractsService.subscribeTemplates((list) => {
      setTemplates(list);
      setLoadingList(false);
    });
    return () => unsub();
  }, []);

  const effectiveDocumentType = useMemo(() => {
    return useCustomType ? customDocType.trim() : documentType.trim();
  }, [useCustomType, customDocType, documentType]);

  const detectedVariables = useMemo(() => extractVariablesFromBlocks(blocks), [blocks]);

  const hasSigner1Signature = useMemo(
    () => hasSignatureForSlot(blocks, signatureFields, 1),
    [blocks, signatureFields]
  );

  const selectedField = useMemo(
    () => signatureFields.find((f) => f.id === selectedFieldId) || null,
    [signatureFields, selectedFieldId]
  );

  const renderLivePdfPreview = async (
    currentBlocks: ContractBlock[],
    meta?: { title?: string; docType?: string; code?: string | null }
  ) => {
    if (currentBlocks.length === 0) {
      setPdfBase64(null);
      setPageCount(1);
      setPdfDirty(false);
      return 1;
    }
    setLoadingPdf(true);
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
      toast.error(err?.message || "Nu s-a putut genera previzualizarea PDF.");
      return pageCount;
    } finally {
      setLoadingPdf(false);
    }
  };

  const handleSwitchTab = async (nextTab: "edit" | "preview") => {
    setEditorTab(nextTab);
    if (nextTab === "preview" && blocks.length > 0 && (pdfDirty || !pdfBase64)) {
      await renderLivePdfPreview(blocks);
    }
  };

  const handleBlocksChange = (nextBlocks: ContractBlock[]) => {
    setBlocks(nextBlocks);
    setPdfDirty(true);
    // Automatically enable any signer slots referenced via [name2], [signature2], etc.
    const referencedSlots = getRequiredSignerSlotsFromTemplate(nextBlocks, signatureFields);
    setEnabledSigners((prev) => {
      const merged = Array.from(new Set<SignerSlotIndex>([1, ...prev, ...referencedSlots])).sort(
        (a, b) => a - b
      ) as SignerSlotIndex[];
      return merged.length === prev.length ? prev : merged;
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
    setEditorTab("edit");
    setPageCount(1);
    setPdfBase64(null);
    setPdfDirty(false);
    setEnabledSigners([1]);
    setSignerLabels({ ...DEFAULT_SIGNER_LABELS });
    setSignerPersonTypes({ ...DEFAULT_PERSON_TYPES });
    setActiveSignerSlot(1);
    setSignatureFields([]);
    setSelectedFieldId(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleLoadTemplateForEdit = async (tpl: ContractTemplate) => {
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
    setEditorTab("edit");
    setPageCount(tpl.pageCount || 1);
    setSignatureFields(tpl.signatureFields || []);
    setSelectedFieldId(tpl.signatureFields?.[0]?.id || null);
    setPdfBase64(null);
    setPdfDirty(true);

    const usedSlots = getRequiredSignerSlotsFromTemplate(nextBlocks, tpl.signatureFields);
    setEnabledSigners(usedSlots);
    setActiveSignerSlot(1);

    const nextLabels = { ...DEFAULT_SIGNER_LABELS };
    for (const f of tpl.signatureFields || []) {
      if (f.label) nextLabels[f.signerIndex] = f.label;
    }
    setSignerLabels(nextLabels);

    const nextPersonTypes = { ...DEFAULT_PERSON_TYPES };
    if (tpl.signerPersonTypes) {
      for (const slot of [1, 2, 3, 4, 5] as SignerSlotIndex[]) {
        const pt = tpl.signerPersonTypes[slot];
        if (pt === "fizica" || pt === "juridica") {
          nextPersonTypes[slot] = pt;
        }
      }
    }
    setSignerPersonTypes(nextPersonTypes);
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
      toast.success(`Document încărcat (${parsed.pageCount} ${parsed.pageCount === 1 ? "pagină" : "pagini"}).`);
    } catch (err: any) {
      toast.error(err?.message || "Eroare la procesarea fișierului .docx.");
    } finally {
      setLoadingPdf(false);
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

  const handleSaveTemplate = async () => {
    if (!name.trim()) {
      toast.error("Completează denumirea documentului.");
      return;
    }
    if (!effectiveDocumentType) {
      toast.error("Selectează tipul documentului.");
      return;
    }
    if (blocks.length === 0) {
      toast.error("Adaugă conținut în document sau încarcă un fișier .docx.");
      return;
    }
    if (!hasSigner1Signature) {
      toast.error("Inserează [signature1] în document sau plasează o casetă de semnătură pentru Persoana 1.");
      return;
    }

    setSaving(true);
    try {
      let finalPageCount = pageCount;
      if (pdfDirty) {
        finalPageCount = await renderLivePdfPreview(blocks);
      }

      const persistedPersonTypes: Record<number, ContractPersonType> = {};
      for (const slot of enabledSigners) {
        persistedPersonTypes[slot] = signerPersonTypes[slot] || "fizica";
      }

      const payload = {
        name: name.trim(),
        documentType: effectiveDocumentType,
        fileName: fileName || `${name.trim()}.docx`,
        blocks,
        detectedVariables,
        signatureFields,
        signerPersonTypes: persistedPersonTypes,
        pageCount: finalPageCount,
        createdBy: user?.displayName || user?.email || "Administrator",
      };

      if (editingTemplateId) {
        await contractsService.updateTemplate(editingTemplateId, payload);
        toast.success("Șablon actualizat.");
      } else {
        await contractsService.createTemplate(payload);
        toast.success("Șablon salvat.");
      }
      resetForm();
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

  return (
    <CmpAgencyAdminLayout title="Contracte electronice">
      <div className="max-w-[1440px] mx-auto space-y-5">
        {/* Top Action Bar */}
        <div className="bg-white border border-gray-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#051D35] text-[#BE9662] flex items-center justify-center shrink-0">
              <FileSignature size={18} />
            </div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-title text-sm font-semibold text-gray-900">
                Șabloane contracte
              </h1>
              {editingTemplateCode && (
                <span className="px-2 py-0.5 rounded bg-[#BE9662]/15 text-[#8B6B3F] text-[11px] font-semibold">
                  #{editingTemplateCode}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {editingTemplateId && (
              <button
                type="button"
                onClick={resetForm}
                className="h-9 px-3.5 rounded-md border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus size={14} />
                <span>Șablon nou</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveTemplate}
              disabled={saving || blocks.length === 0}
              className="h-9 px-4 rounded-md bg-[#051D35] hover:bg-[#0a2b4a] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              {saving ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Save size={14} className="text-[#BE9662]" />
              )}
              <span>{editingTemplateId ? "Actualizează" : "Salvează șablon"}</span>
            </button>
          </div>
        </div>

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left Panel: Details & Signers */}
          <div className="xl:col-span-4 space-y-4">
            {/* Detalii șablon */}
            <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3.5 shadow-xs">
              <h2 className="font-title text-xs font-semibold text-[#051D35] uppercase tracking-wide">
                Detalii șablon
              </h2>

              <div>
                <label className="block text-[11px] font-medium text-gray-600 mb-1">
                  Denumire document <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="ex: Contract intermediere"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-gray-600">
                    Tip document <span className="text-red-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setUseCustomType((v) => !v)}
                    className="text-[11px] font-medium text-[#BE9662] hover:text-[#8B6B3F] cursor-pointer"
                  >
                    {useCustomType ? "Din listă" : "Alt tip"}
                  </button>
                </div>
                {useCustomType ? (
                  <input
                    type="text"
                    value={customDocType}
                    onChange={(e) => setCustomDocType(e.target.value)}
                    placeholder="Tip document"
                    className={INPUT_CLASS}
                  />
                ) : (
                  <div className="relative">
                    <select
                      value={documentType}
                      onChange={(e) => setDocumentType(e.target.value)}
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

              <div>
                <label className="block text-[11px] font-medium text-gray-600 mb-1">
                  Import .docx (opțional)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={handleDocxUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={loadingPdf}
                  className="w-full h-9 px-3 rounded-md border border-dashed border-gray-300 hover:border-[#BE9662] bg-gray-50/60 hover:bg-[#BE9662]/5 flex items-center justify-center gap-2 text-xs font-medium text-gray-700 transition-colors cursor-pointer"
                >
                  {loadingPdf ? (
                    <Loader2 size={14} className="animate-spin text-[#BE9662]" />
                  ) : (
                    <Upload size={14} className="text-[#BE9662]" />
                  )}
                  <span className="truncate">
                    {fileName || "Încarcă fișier .docx"}
                  </span>
                </button>
              </div>
            </div>

            {/* Persoane / Semnatari */}
            <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="font-title text-xs font-semibold text-[#051D35] uppercase tracking-wide">
                  Persoane ({enabledSigners.length}/5)
                </h2>
                {enabledSigners.length < 5 && (
                  <button
                    type="button"
                    onClick={handleAddSignerSlot}
                    className="h-7 px-2.5 rounded-md bg-[#BE9662]/15 hover:bg-[#BE9662]/25 text-[#8B6B3F] text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <UserPlus size={12} />
                    <span>Adaugă</span>
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {enabledSigners.map((slot) => {
                  const palette = SIGNER_SLOT_COLORS[slot];
                  const isActive = activeSignerSlot === slot;
                  const personType = signerPersonTypes[slot] || "fizica";

                  return (
                    <div
                      key={slot}
                      onClick={() => setActiveSignerSlot(slot)}
                      className={`p-2.5 rounded-lg border transition-all cursor-pointer space-y-2 ${
                        isActive
                          ? `${palette.border} ${palette.bg}`
                          : "border-gray-200 bg-white hover:border-gray-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${palette.badge}`}>
                          Persoana {slot}
                        </span>
                        {slot > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveSignerSlot(slot);
                            }}
                            title="Elimină"
                            className="p-0.5 text-gray-400 hover:text-red-600 rounded cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          value={signerLabels[slot] || ""}
                          onChange={(e) => handleSignerLabelChange(slot, e.target.value)}
                          placeholder={`Etichetă ${slot}`}
                          className="h-8 px-2.5 rounded border border-gray-200 bg-white text-xs text-gray-800 focus:outline-none focus:border-[#BE9662]"
                        />
                        <div className="relative">
                          <select
                            value={personType}
                            onChange={(e) =>
                              handleSignerPersonTypeChange(
                                slot,
                                e.target.value as ContractPersonType
                              )
                            }
                            className="w-full h-8 pl-2 pr-6 rounded border border-gray-200 bg-white text-[11px] text-gray-800 focus:outline-none focus:border-[#BE9662] appearance-none"
                          >
                            <option value="fizica">Pers. fizică</option>
                            <option value="juridica">Pers. juridică</option>
                          </select>
                          <ChevronDown
                            size={12}
                            className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-gray-400"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {editorTab === "preview" && pdfBase64 && (
                <button
                  type="button"
                  onClick={handleQuickAddBoxForActiveSlot}
                  className="w-full h-8 rounded-md border border-[#051D35]/20 bg-[#051D35]/5 hover:bg-[#051D35]/10 text-[#051D35] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus size={13} />
                  <span>Casetă semnătură Persoana {activeSignerSlot}</span>
                </button>
              )}

              {!hasSigner1Signature && blocks.length > 0 && (
                <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px]">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>
                    Adaugă <code className="font-mono">[signature1]</code> în document sau plasează o casetă în Previzualizare PDF.
                  </span>
                </div>
              )}

              {editorTab === "preview" && selectedField && (
                <div className="pt-2.5 border-t border-gray-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-gray-700">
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
                      className="text-[11px] text-red-600 hover:underline cursor-pointer"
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
                    className="w-full h-8 px-2.5 rounded border border-gray-200 text-xs text-gray-800 focus:outline-none focus:border-[#BE9662]"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Right Panel: WYSIWYG Document Editor & PDF Preview */}
          <div className="xl:col-span-8 bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
            {/* Tab Bar */}
            <div className="px-4 py-2.5 border-b border-gray-200 bg-gray-50/70 flex items-center justify-between gap-2">
              <div className="inline-flex rounded-lg bg-gray-200/70 p-0.5">
                <button
                  type="button"
                  onClick={() => handleSwitchTab("edit")}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    editorTab === "edit"
                      ? "bg-white text-[#051D35] shadow-2xs"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <FileText size={13} className={editorTab === "edit" ? "text-[#BE9662]" : ""} />
                  <span>Editare document</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchTab("preview")}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    editorTab === "preview"
                      ? "bg-white text-[#051D35] shadow-2xs"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <Eye size={13} className={editorTab === "preview" ? "text-[#BE9662]" : ""} />
                  <span>Previzualizare PDF</span>
                </button>
              </div>

              {detectedVariables.length > 0 && (
                <span className="text-[11px] text-gray-500 tabular-nums">
                  {detectedVariables.length} câmpuri active
                </span>
              )}
            </div>

            {editorTab === "edit" ? (
              <ContractWysiwygEditor
                blocks={blocks}
                syncKey={editorSyncKey}
                enabledSigners={enabledSigners}
                activeSignerSlot={activeSignerSlot}
                signerPersonTypes={signerPersonTypes}
                onSelectSignerSlot={setActiveSignerSlot}
                onAddSignerSlot={handleAddSignerSlot}
                onChangeSignerPersonType={handleSignerPersonTypeChange}
                onChangeBlocks={handleBlocksChange}
              />
            ) : (
              <div className="p-6 bg-gray-100/70 min-h-[540px] max-h-[820px] overflow-y-auto">
                {!pdfBase64 && !loadingPdf ? (
                  <div className="flex flex-col items-center justify-center h-[420px] text-center">
                    <p className="text-xs text-gray-500">
                      Adaugă conținut în tab-ul „Editare document” sau încarcă un fișier .docx.
                    </p>
                  </div>
                ) : (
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
                )}
              </div>
            )}
          </div>
        </div>

        {/* Saved Templates Table */}
        <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-200 flex items-center justify-between">
            <h2 className="font-title text-xs font-semibold text-gray-900 uppercase tracking-wide">
              Șabloane salvate ({templates.length})
            </h2>
          </div>

          {loadingList ? (
            <div className="py-10 flex items-center justify-center text-gray-400 gap-2 text-xs">
              <Loader2 size={15} className="animate-spin text-[#BE9662]" />
              <span>Se încarcă...</span>
            </div>
          ) : templates.length === 0 ? (
            <div className="py-10 text-center text-xs text-gray-400">
              Nu există șabloane salvate.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full table-auto text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-200 text-[11px] font-semibold text-gray-500">
                    <AtmSortableTh label="ID Șablon" sortKey="id" activeSort={sortState} onSort={handleSort} compact />
                    <AtmSortableTh label="Denumire Document" sortKey="name" activeSort={sortState} onSort={handleSort} />
                    <AtmSortableTh label="Tip Document" sortKey="type" activeSort={sortState} onSort={handleSort} compact />
                    <AtmSortableTh label="Semnatari" sortKey="signers" activeSort={sortState} onSort={handleSort} compact />
                    <AtmSortableTh label="Pagini" sortKey="pages" activeSort={sortState} onSort={handleSort} compact />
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
                            #{tpl.templateCode}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-normal text-gray-900">
                          <div className="table-cell-clamp max-w-[260px]" title={tpl.name}>
                            {tpl.name}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                          <span className="inline-flex items-center px-2 py-1 rounded text-[11px] font-normal bg-[#BE9662]/10 text-[#051D35] border border-[#BE9662]/30">
                            {tpl.documentType}
                          </span>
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
                              onClick={() => handleLoadTemplateForEdit(tpl)}
                              className="p-2 text-gray-400 hover:text-[#051D35] hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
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
                                    className="px-2 py-1 bg-red-600 text-white text-[10px] font-semibold rounded hover:bg-red-700 cursor-pointer"
                                  >
                                    Șterge
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 bg-gray-200 text-gray-700 text-[10px] rounded hover:bg-gray-300 cursor-pointer"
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
            </div>
          )}
        </div>
      </div>
    </CmpAgencyAdminLayout>
  );
};
