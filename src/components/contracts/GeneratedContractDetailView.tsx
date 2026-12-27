import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileCheck2,
  FileSignature,
  FileWarning,
  Loader2,
  Printer,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import toast from "react-hot-toast";
import { MolDetailHeaderBar } from "../../ui/molecules/common/mol_detail-header-bar";
import type { SelectedGeneratedContractItem } from "../../ui/molecules/common/mol_generated-contracts-picker";
import { ContractPdfPreview } from "./ContractPdfPreview";
import {
  contractsService,
  downloadPdfFromBase64,
  getPublicSigningUrl,
  printPdfFromBase64,
} from "../../services/contractsService";
import {
  formatRoDateTime,
  getContractSigningProgress,
  type ContractCreatorAudit,
  type ContractSigner,
  type GeneratedContract,
  type GeneratedContractStatus,
} from "../../types/contracts";
import { copyTextToClipboard } from "../../utils/clipboardUtils";
import {
  useEntityNavigation,
  isMeaningfulPersonLabel,
} from "../../core/crm/ctx_entity-navigation";

const STATUS_BADGE_STYLES: Record<GeneratedContractStatus, string> = {
  Draft: "bg-gray-100 text-gray-700 border-gray-200",
  Trimis: "bg-amber-50 text-amber-800 border-amber-200",
  "Parțial semnat": "bg-blue-50 text-blue-700 border-blue-200",
  Semnat: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

const CARD_SHELL_CLASS = "bg-white rounded-xl border border-gray-200 shadow-2xs font-sans";
const CARD_HEADER_CLASS =
  "px-5 py-3.5 bg-gray-50/80 border-b border-gray-200 rounded-t-xl flex items-center justify-between gap-2 select-none";
const ICON_BOX_CLASS =
  "w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center shrink-0";

function normalizeCode(raw?: string): string {
  return String(raw || "")
    .trim()
    .replace(/^#+/, "")
    .toUpperCase();
}

function getSignedAtDisplay(contract: GeneratedContract): string | null {
  const progress = getContractSigningProgress(contract);
  if (progress.signedCount === 0 && progress.category !== "Semnat") return null;
  if (progress.category === "Semnat" && contract.signedAt) {
    return contract.signedAt;
  }
  const latestSigned = [...(contract.signers || [])]
    .filter((s) => s.status === "signed" && (s.signedAt || s.signedAtUtc))
    .sort((a, b) => Date.parse(b.signedAtUtc || "") - Date.parse(a.signedAtUtc || ""))[0];
  return latestSigned?.signedAt || contract.signedAt || null;
}

const InfoCell: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="min-w-0">
    <div className="text-[14px] sm:text-[12px] leading-4 font-semibold text-brand-navy mb-1 select-none">
      {label}
    </div>
    <div className="text-[14px] sm:text-[12px] leading-5 text-gray-800 font-normal break-words">{value}</div>
  </div>
);

export interface GeneratedContractDetailViewProps {
  contractRef: SelectedGeneratedContractItem;
  knownContracts?: GeneratedContract[];
  agencyName?: string;
  onBack: () => void;
}

export const GeneratedContractDetailView: React.FC<GeneratedContractDetailViewProps> = ({
  contractRef,
  knownContracts = [],
  agencyName = "",
  onBack,
}) => {
  const entityNav = useEntityNavigation();
  const matchedKnown = useMemo(() => {
    const targetCode = normalizeCode(contractRef.contractCode);
    return (
      knownContracts.find(
        (c) =>
          (contractRef.id && c.id === contractRef.id) ||
          (targetCode && normalizeCode(c.contractCode) === targetCode)
      ) || null
    );
  }, [knownContracts, contractRef.id, contractRef.contractCode]);

  const [fetchedContract, setFetchedContract] = useState<GeneratedContract | null>(null);
  const [isLoadingContract, setIsLoadingContract] = useState<boolean>(!matchedKnown);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState<number>(0);
  const [isRenderingPdf, setIsRenderingPdf] = useState<boolean>(false);
  const [isPrintingPdf, setIsPrintingPdf] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [copiedSignerKey, setCopiedSignerKey] = useState<string | null>(null);

  const contract = matchedKnown || fetchedContract;

  // Hydrate full generated contract if not already present in memory
  useEffect(() => {
    if (matchedKnown) {
      setIsLoadingContract(false);
      setLoadError(null);
      return;
    }

    let cancelled = false;
    setIsLoadingContract(true);
    setLoadError(null);

    const resolveContract = async () => {
      try {
        let found: GeneratedContract | null = null;
        if (contractRef.id) {
          found = await contractsService.getGeneratedContractById(contractRef.id);
        }
        if (!found) {
          const all = await contractsService.listGeneratedContracts();
          const targetCode = normalizeCode(contractRef.contractCode);
          found =
            all.find(
              (c) =>
                (contractRef.id && c.id === contractRef.id) ||
                (targetCode && normalizeCode(c.contractCode) === targetCode)
            ) || null;
        }
        if (!cancelled) {
          if (found) {
            setFetchedContract(found);
          } else {
            setLoadError("Contractul selectat nu a mai fost găsit în secțiunea Documente.");
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          setLoadError(err?.message || "Nu s-au putut încărca detaliile contractului.");
        }
      } finally {
        if (!cancelled) {
          setIsLoadingContract(false);
        }
      }
    };

    void resolveContract();
    return () => {
      cancelled = true;
    };
  }, [matchedKnown, contractRef.id, contractRef.contractCode]);

  const renderContractPdf = useCallback(
    async (target: GeneratedContract) => {
      setIsRenderingPdf(true);
      setPdfError(null);
      try {
        const hasSigned = (target.signers || []).some((s) => s.status === "signed");
        const fallbackCreatorAudit: ContractCreatorAudit = target.creatorAudit || {
          creatorUid: target.agentId,
          creatorName: target.agentName || target.createdBy,
          creatorPhone: target.agentPhone,
          agencyName: target.agencyName || agencyName,
          templateCode: target.templateCode,
          templateName: target.templateName,
          createdAt: target.createdAt ? formatRoDateTime(target.createdAt) : undefined,
          createdAtUtc: typeof target.createdAt === "string" ? target.createdAt : undefined,
        };

        const res = await contractsService.renderPdf({
          title: target.templateName,
          documentType: target.documentType,
          documentCode: target.contractCode,
          agencyName: target.agencyName || agencyName,
          blocks: target.renderedBlocks || [],
          signatureFields: target.signatureFields || [],
          showSignaturePlaceholders: !hasSigned,
          signers: target.signers || [],
          includeAuditAnnex: hasSigned || Boolean(target.creatorAudit),
          documentHash: target.documentHash,
          shortHash: target.shortHash,
          creatorAudit: fallbackCreatorAudit,
        });

        setPdfBase64(res.pdfBase64);
        setPdfPageCount(res.pageCount || target.pageCount || 0);
      } catch (err: any) {
        setPdfError(err?.message || "Nu s-a putut genera previzualizarea PDF.");
      } finally {
        setIsRenderingPdf(false);
      }
    },
    [agencyName]
  );

  useEffect(() => {
    if (!contract) return;
    void renderContractPdf(contract);
  }, [contract, renderContractPdf]);

  const displayCode = normalizeCode(contract?.contractCode || contractRef.contractCode || contractRef.id);
  const displayTitle =
    contract?.templateName || contractRef.templateName || "Contract generat";
  const displayDocType = contract?.documentType || contractRef.documentType || "";
  const progress = useMemo(
    () =>
      contract
        ? getContractSigningProgress(contract)
        : {
            signedCount: 0,
            totalCount: 0,
            category: (contractRef.status as GeneratedContractStatus) || "Trimis",
            displayLabel: contractRef.status || "-",
          },
    [contract, contractRef.status]
  );
  const signedAtDisplay = contract ? getSignedAtDisplay(contract) : null;
  const createdAtDisplay = contract?.createdAt ? formatRoDateTime(contract.createdAt) : "-";
  const signers = contract?.signers || [];

  const handleDownloadPdf = () => {
    if (!pdfBase64) return;
    try {
      downloadPdfFromBase64(pdfBase64, `${displayCode || "contract"}_${displayTitle}.pdf`);
      toast.success("PDF-ul contractului a fost descărcat!");
    } catch (err: any) {
      toast.error(err?.message || "Eroare la descărcarea PDF-ului.");
    }
  };

  const handlePrintPdf = async () => {
    if (!pdfBase64 || isPrintingPdf) return;
    setIsPrintingPdf(true);
    try {
      await printPdfFromBase64(pdfBase64, `${displayCode || "contract"}_${displayTitle}`);
    } catch (err: any) {
      toast.error(err?.message || "Eroare la pregătirea imprimării PDF.");
    } finally {
      setIsPrintingPdf(false);
    }
  };

  const handleCopySignerLink = async (signer: ContractSigner) => {
    if (!signer.token) return;
    const ok = await copyTextToClipboard(getPublicSigningUrl(signer.token));
    if (ok) {
      const key = `${signer.signerIndex}-${signer.token}`;
      setCopiedSignerKey(key);
      setTimeout(() => setCopiedSignerKey(null), 2000);
      toast.success(`Link-ul pentru ${signer.fullName || signer.label} a fost copiat!`);
    } else {
      toast.error("Nu s-a putut copia link-ul.");
    }
  };

  return (
    <div className="w-full h-full bg-gray-50 flex flex-col overflow-hidden font-sans">
      <MolDetailHeaderBar
        sticky={false}
        zClass="z-30"
        onBack={onBack}
        backTitle="Înapoi"
        centerSlot={
          <div className="flex items-center gap-2.5 min-w-0 flex-1 px-4">
            {displayCode && (
              <span className="table-id-badge shrink-0 select-text">
                <FileSignature size={11} className="text-gray-400 shrink-0" />
                <span>{displayCode}</span>
              </span>
            )}
            <h2
              className="font-title text-[15px] sm:text-[13px] font-semibold text-gray-900 truncate tracking-tight leading-tight"
              title={displayTitle}
            >
              {displayTitle}
            </h2>
          </div>
        }
        rightSlot={
          <div className="flex items-center gap-2 px-4 h-full shrink-0">
            <span
              className={`inline-flex items-center px-2 py-1 rounded text-[13px] sm:text-[11px] font-normal border tabular-nums ${
                STATUS_BADGE_STYLES[progress.category] ||
                "bg-gray-100 text-gray-700 border-gray-200"
              }`}
            >
              {progress.displayLabel}
            </span>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={!pdfBase64 || isRenderingPdf}
              className="h-[40px] sm:h-7 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-700 hover:text-brand-navy text-[13px] sm:text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              title="Descarcă PDF"
            >
              <Download size={12} className="text-brand-gold" />
              <span className="hidden sm:inline">Descarcă PDF</span>
            </button>

            <button
              type="button"
              onClick={() => void handlePrintPdf()}
              disabled={!pdfBase64 || isRenderingPdf || isPrintingPdf}
              className="h-[40px] sm:h-7 w-[40px] sm:w-7 rounded-md border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-600 hover:text-brand-navy inline-flex items-center justify-center transition-colors shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              title="Printează PDF"
              aria-label="Printează PDF"
            >
              {isPrintingPdf ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
            </button>
          </div>
        }
      />

      <main className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
        <div className="max-w-6xl mx-auto space-y-4">
          {isLoadingContract ? (
            <div className={`${CARD_SHELL_CLASS} py-16 flex flex-col items-center justify-center gap-2.5 text-gray-500`}>
              <Loader2 size={24} className="animate-spin text-brand-gold" />
              <span className="text-[13px] sm:text-xs font-medium">Se încarcă detaliile contractului...</span>
            </div>
          ) : loadError && !contract ? (
            <div className={`${CARD_SHELL_CLASS} py-14 px-6 flex flex-col items-center justify-center text-center gap-2`}>
              <div className="w-10 h-10 rounded-full bg-red-50 text-red-500 flex items-center justify-center">
                <FileWarning size={18} />
              </div>
              <p className="text-[13px] sm:text-xs font-semibold text-brand-navy">Document indisponibil</p>
              <p className="text-[13px] sm:text-xs text-gray-500 max-w-md">{loadError}</p>
            </div>
          ) : (
            <>
              {/* Row 1: Contract Details & Signers */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                <section className={`${CARD_SHELL_CLASS} h-full flex flex-col`}>
                  <div className={CARD_HEADER_CLASS}>
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={ICON_BOX_CLASS}>
                        <FileCheck2 size={15} />
                      </div>
                      <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                        Detalii document
                      </h3>
                    </div>
                    {contract?.shortHash && (
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[12px] sm:text-[10px] font-mono tabular-nums shrink-0"
                        title={`Amprentă criptografică SHA-256: ${contract.documentHash || contract.shortHash}`}
                      >
                        <ShieldCheck size={11} />
                        <span>{contract.shortHash}</span>
                      </span>
                    )}
                  </div>

                  <div className="p-5 flex-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
                      <InfoCell
                        label="ID contract"
                        value={
                          <span className="table-id-badge">
                            <FileSignature size={11} className="text-gray-400 shrink-0" />
                            <span>{displayCode || "-"}</span>
                          </span>
                        }
                      />
                      <InfoCell label="Tip document" value={displayDocType || "-"} />
                      <InfoCell label="Nume șablon" value={displayTitle || "-"} />
                      <InfoCell
                        label="Status semnare"
                        value={
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[13px] sm:text-[11px] font-normal border tabular-nums ${
                              STATUS_BADGE_STYLES[progress.category] ||
                              "bg-gray-100 text-gray-700 border-gray-200"
                            }`}
                          >
                            {progress.displayLabel}
                          </span>
                        }
                      />
                      <InfoCell
                        label="Data generării"
                        value={<span className="tabular-nums">{createdAtDisplay}</span>}
                      />
                      <InfoCell
                        label="Data semnării"
                        value={
                          signedAtDisplay ? (
                            <span className="tabular-nums">{signedAtDisplay}</span>
                          ) : (
                            <span className="text-gray-400">-</span>
                          )
                        }
                      />
                      {contract?.agentName && (
                        <InfoCell
                          label="Agent responsabil"
                          value={
                            entityNav.isAvailable && isMeaningfulPersonLabel(contract.agentName) ? (
                              <button
                                type="button"
                                onClick={() =>
                                  entityNav.openStaff({
                                    id: contract.agentId,
                                    code: contract.agentDisplayId,
                                    name: contract.agentName,
                                    phone: contract.agentPhone,
                                  })
                                }
                                className="text-left text-gray-800 hover:text-brand-navy hover:underline font-medium cursor-pointer"
                              >
                                {contract.agentName}
                              </button>
                            ) : (
                              contract.agentName
                            )
                          }
                        />
                      )}
                      {contract?.propertyAddress && (
                        <InfoCell label="Adresă imobil" value={contract.propertyAddress} />
                      )}
                    </div>
                  </div>
                </section>

                <section className={`${CARD_SHELL_CLASS} h-full flex flex-col`}>
                  <div className={CARD_HEADER_CLASS}>
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={ICON_BOX_CLASS}>
                        <Users size={15} />
                      </div>
                      <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                        Semnatari ({signers.length})
                      </h3>
                    </div>
                  </div>

                  <div className="p-5 flex-1">
                    {signers.length === 0 ? (
                      <p className="text-[13px] sm:text-xs text-gray-400">
                        Nu există semnatari asociați acestui document.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {signers.map((signer) => {
                          const isSigned = signer.status === "signed";
                          const copyKey = `${signer.signerIndex}-${signer.token}`;
                          return (
                            <div
                              key={copyKey || `signer-${signer.signerIndex}`}
                              className="p-3 rounded-lg border border-gray-200 bg-gray-50/50 flex items-start justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  {entityNav.isAvailable &&
                                  (signer.contactId ||
                                    signer.contactDisplayId ||
                                    signer.agentDisplayId ||
                                    isMeaningfulPersonLabel(signer.fullName)) ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (signer.isCurrentAgent) {
                                          entityNav.openStaff({
                                            id: contract?.agentId,
                                            code: signer.agentDisplayId || contract?.agentDisplayId,
                                            name: signer.fullName || contract?.agentName,
                                            phone: signer.phone || contract?.agentPhone,
                                            email: signer.email,
                                          });
                                        } else {
                                          entityNav.openContact({
                                            id: signer.contactId,
                                            code: signer.contactDisplayId,
                                            name: signer.fullName,
                                            phone: signer.phone,
                                            email: signer.email,
                                          });
                                        }
                                      }}
                                      className="text-[14px] sm:text-[12px] font-semibold text-brand-navy hover:text-brand-gold hover:underline truncate text-left cursor-pointer"
                                    >
                                      {signer.fullName || signer.label || `Semnatar ${signer.signerIndex}`}
                                    </button>
                                  ) : (
                                    <span className="text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                                      {signer.fullName || signer.label || `Semnatar ${signer.signerIndex}`}
                                    </span>
                                  )}
                                  {signer.label && (
                                    <span className="text-[12px] sm:text-[10px] px-1.5 py-0.5 rounded bg-white border border-gray-200 text-gray-600">
                                      {signer.label}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-3 flex-wrap text-[13px] sm:text-[11px] text-gray-500">
                                  {signer.phone && (
                                    <span className="tabular-nums">{signer.phone}</span>
                                  )}
                                  {signer.email && <span className="truncate">{signer.email}</span>}
                                  {isSigned && signer.signedAt && (
                                    <span className="text-emerald-700 tabular-nums">
                                      Semnat la {signer.signedAt}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[13px] sm:text-[11px] border ${
                                    isSigned
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                      : "bg-amber-50 text-amber-700 border-amber-200"
                                  }`}
                                >
                                  {isSigned ? (
                                    <CheckCircle2 size={11} className="shrink-0" />
                                  ) : (
                                    <Clock size={11} className="shrink-0" />
                                  )}
                                  <span>{isSigned ? "Semnat" : "În așteptare"}</span>
                                </span>

                                {!isSigned && signer.token && (
                                  <button
                                    type="button"
                                    onClick={() => void handleCopySignerLink(signer)}
                                    title="Copiază link de semnare"
                                    className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-500 hover:text-brand-navy flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    {copiedSignerKey === copyKey ? (
                                      <Check size={12} className="text-emerald-600" />
                                    ) : (
                                      <Copy size={12} />
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>
              </div>

              {/* Row 2: Signed / Generated PDF Document Preview */}
              <section className={CARD_SHELL_CLASS}>
                <div className={CARD_HEADER_CLASS}>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={ICON_BOX_CLASS}>
                      <FileSignature size={15} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                        Previzualizare document PDF
                      </h3>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {pdfPageCount > 0 && (
                      <span className="text-[13px] sm:text-[11px] text-gray-500 tabular-nums hidden sm:inline">
                        {pdfPageCount} {pdfPageCount === 1 ? "pagină" : "pagini"}
                      </span>
                    )}
                    {contract && (
                      <button
                        type="button"
                        onClick={() => void renderContractPdf(contract)}
                        disabled={isRenderingPdf}
                        className="h-[40px] sm:h-7 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 hover:text-brand-navy text-[13px] sm:text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                        title="Reîncarcă previzualizarea PDF"
                      >
                        <RefreshCw size={11} className={isRenderingPdf ? "animate-spin" : ""} />
                        <span>Reîncarcă</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-4 sm:p-6 bg-gray-100/70 rounded-b-xl">
                  {pdfError ? (
                    <div className="py-12 flex flex-col items-center justify-center text-center gap-2">
                      <div className="w-10 h-10 rounded-full bg-red-50 text-red-500 flex items-center justify-center">
                        <FileWarning size={18} />
                      </div>
                      <p className="text-[13px] sm:text-xs text-gray-600">{pdfError}</p>
                      {contract && (
                        <button
                          type="button"
                          onClick={() => void renderContractPdf(contract)}
                          className="mt-1 h-[44px] sm:h-8 px-3 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-medium cursor-pointer"
                        >
                          Încearcă din nou
                        </button>
                      )}
                    </div>
                  ) : (
                    <ContractPdfPreview
                      pdfBase64={pdfBase64}
                      loading={isRenderingPdf}
                      maxPageWidthClass="max-w-[820px]"
                    />
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
};
