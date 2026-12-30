import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Signature,
  FileSignature,
  Copy,
  Check,
  MessageCircle,
  Download,
  Printer,
  Trash2,
  RefreshCw,
  Loader2,
  Edit3,
  Clock,
  CheckCircle2,
} from "lucide-react";
import toast from "react-hot-toast";
import { copyTextToClipboard } from "../../utils/clipboardUtils";
import { MolPageHeaderBar } from "../../ui/molecules/common/mol_page-header-bar";
import { MolPageSubmenuBar } from "../../ui/molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs } from "../../ui/molecules/common/mol_submenu-tabs";
import { MolEmptyState } from "../../ui/molecules/common/mol_empty-state";
import {
  AtmSortableTh,
  compareTableValues,
  toggleTableSort,
  type TableSortState,
} from "../../ui/atoms/common/atm_sortable-th";
import { AtmLoadMoreButton } from "../../ui/atoms/common/atm_load-more-button";
import {
  contractsService,
  downloadPdfFromBase64,
  getPublicSigningUrl,
  printPdfFromBase64,
} from "../../services/contractsService";
import { useLiveContractStatusSync } from "./useLiveContractStatusSync";
import {
  buildWhatsAppUrl,
  formatRoDateTime,
  getContractSigningProgress,
  type ContractCreatorAudit,
  type ContractSigner,
  type GeneratedContract,
  type GeneratedContractStatus,
} from "../../types/contracts";
import {
  useEntityNavigation,
  isMeaningfulPersonLabel,
} from "../../core/crm/ctx_entity-navigation";

export interface GeneratedContractsTableProps {
  contracts: GeneratedContract[];
  agencyName?: string;
  onResumeDraft?: (contract: GeneratedContract) => void;
  onGoToTemplates?: () => void;
  emptyCompact?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
}

export interface GeneratedContractsViewProps {
  contracts: GeneratedContract[];
  totalCount?: number;
  tabCounts?: Record<string, number> | null;
  agencyName?: string;
  onResumeDraft?: (contract: GeneratedContract) => void;
  onGoToTemplates?: () => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
}

const STATUS_BADGE_STYLES: Record<GeneratedContractStatus, string> = {
  Draft: "bg-gray-100 text-gray-700 border-gray-200",
  Trimis: "bg-amber-50 text-amber-800 border-amber-200",
  "Parțial semnat": "bg-blue-50 text-blue-700 border-blue-200",
  Semnat: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

const STATUS_TABS = [
  { id: "Toate", label: "Toate" },
  { id: "Draft", label: "Draft" },
  { id: "Trimis", label: "Trimis" },
  { id: "Parțial semnat", label: "Parțial semnat" },
  { id: "Semnat", label: "Semnat" },
];

type ContractTableSortKey = "id" | "name" | "type" | "contact" | "status" | "signedAt";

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

function getSignedAtTimestamp(contract: GeneratedContract): number {
  const progress = getContractSigningProgress(contract);
  if (progress.signedCount === 0 && progress.category !== "Semnat") return 0;
  if (contract.signedAtUtc) {
    const ms = Date.parse(contract.signedAtUtc);
    if (!Number.isNaN(ms)) return ms;
  }
  const latestSigned = [...(contract.signers || [])]
    .filter((s) => s.status === "signed" && s.signedAtUtc)
    .sort((a, b) => Date.parse(b.signedAtUtc || "") - Date.parse(a.signedAtUtc || ""))[0];
  if (latestSigned?.signedAtUtc) {
    const ms = Date.parse(latestSigned.signedAtUtc);
    if (!Number.isNaN(ms)) return ms;
  }
  if (contract.signedAt) {
    const ms = Date.parse(contract.signedAt);
    if (!Number.isNaN(ms)) return ms;
  }
  return 0;
}

export const GeneratedContractsTable: React.FC<GeneratedContractsTableProps> = ({
  contracts,
  agencyName = "",
  onResumeDraft,
  onGoToTemplates,
  emptyCompact = false,
  emptyTitle = "Niciun document generat momentan",
  emptyDescription = "Alege un șablon din secțiunea Șabloane și apasă „Folosește” pentru a genera primul document.",
}) => {
  const entityNav = useEntityNavigation();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sortState, setSortState] = useState<TableSortState<ContractTableSortKey> | null>(null);
  const [openPopover, setOpenPopover] = useState<{
    contractId: string;
    action: "copy" | "whatsapp";
  } | null>(null);
  const popoverContainerRef = useRef<HTMLDivElement | null>(null);

  const sortedContracts = useMemo(() => {
    if (!sortState) return contracts;
    const { key, direction } = sortState;
    return [...contracts].sort((a, b) => {
      switch (key) {
        case "id":
          return compareTableValues(a.contractCode, b.contractCode, direction);
        case "name":
          return compareTableValues(a.templateName, b.templateName, direction);
        case "type":
          return compareTableValues(a.documentType, b.documentType, direction);
        case "contact": {
          const aNames = (a.signers || []).map((s) => s.fullName).join(", ");
          const bNames = (b.signers || []).map((s) => s.fullName).join(", ");
          return compareTableValues(aNames, bNames, direction);
        }
        case "status":
          return compareTableValues(
            getContractSigningProgress(a).displayLabel,
            getContractSigningProgress(b).displayLabel,
            direction
          );
        case "signedAt": {
          const aTs = getSignedAtTimestamp(a);
          const bTs = getSignedAtTimestamp(b);
          if (aTs === 0 && bTs === 0) {
            return compareTableValues(a.signedAt, b.signedAt, direction);
          }
          return compareTableValues(aTs || null, bTs || null, direction);
        }
        default:
          return 0;
      }
    });
  }, [contracts, sortState]);

  const handleSort = (key: ContractTableSortKey) => {
    setSortState((prev) => toggleTableSort(prev, key));
  };

  // Close signer popover on outside click
  useEffect(() => {
    if (!openPopover) return;
    const onDocClick = (e: MouseEvent) => {
      if (
        popoverContainerRef.current &&
        !popoverContainerRef.current.contains(e.target as Node)
      ) {
        setOpenPopover(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [openPopover]);

  const copySignerLink = async (signer: ContractSigner, key: string) => {
    if (!signer.token) {
      toast.error("Acest contract nu are încă un link generat.");
      return;
    }
    const copiedOk = await copyTextToClipboard(getPublicSigningUrl(signer.token));
    if (copiedOk) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
      setOpenPopover(null);
      toast.success(`Link-ul pentru ${signer.fullName} a fost copiat!`);
    } else {
      toast.error("Nu s-a putut copia link-ul.");
    }
  };

  const buildSignerWhatsAppHref = (contract: GeneratedContract, signer: ContractSigner): string => {
    const url = getPublicSigningUrl(signer.token);
    const msg = `Bună ziua${
      signer.fullName ? `, ${signer.fullName}` : ""
    }! Vă transmitem spre semnare electronică documentul „${
      contract.templateName
    }” (${contract.contractCode}). Puteți vizualiza și semna contractul accesând link-ul securizat: ${url}`;
    return buildWhatsAppUrl(signer.phone, msg);
  };

  const handleRenderContractPdf = async (
    contract: GeneratedContract,
    mode: "download" | "print"
  ) => {
    const key = `${mode}-${contract.id || contract.contractCode}`;
    setBusyKey(key);
    try {
      const fullContract =
        Array.isArray(contract.renderedBlocks) && contract.renderedBlocks.length > 0
          ? contract
          : contract.id
          ? (await contractsService.getGeneratedContractById(contract.id)) || contract
          : contract;

      const hasSigned = (fullContract.signers || []).some((s) => s.status === "signed");
      const fallbackCreatorAudit: ContractCreatorAudit = fullContract.creatorAudit || {
        creatorUid: fullContract.agentId,
        creatorName: fullContract.agentName || fullContract.createdBy,
        creatorPhone: fullContract.agentPhone,
        agencyName: fullContract.agencyName || agencyName,
        templateCode: fullContract.templateCode,
        templateName: fullContract.templateName,
        createdAt: fullContract.createdAt ? formatRoDateTime(fullContract.createdAt) : undefined,
        createdAtUtc:
          typeof fullContract.createdAt === "string" ? fullContract.createdAt : undefined,
      };
      const res = await contractsService.renderPdf({
        title: fullContract.templateName,
        documentType: fullContract.documentType,
        documentCode: fullContract.contractCode,
        agencyName: fullContract.agencyName || agencyName,
        blocks: fullContract.renderedBlocks || [],
        signatureFields: fullContract.signatureFields || [],
        showSignaturePlaceholders: !hasSigned,
        signers: fullContract.signers || [],
        includeAuditAnnex: hasSigned || Boolean(fullContract.creatorAudit),
        documentHash: fullContract.documentHash,
        shortHash: fullContract.shortHash,
        creatorAudit: fallbackCreatorAudit,
      });

      if (mode === "download") {
        downloadPdfFromBase64(
          res.pdfBase64,
          `${fullContract.contractCode}_${fullContract.templateName}.pdf`
        );
        toast.success("PDF-ul contractului a fost descărcat!");
      } else {
        await printPdfFromBase64(
          res.pdfBase64,
          `${fullContract.contractCode}_${fullContract.templateName}`
        );
      }
    } catch (err: any) {
      toast.error(err?.message || "Eroare la generarea PDF-ului.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await contractsService.deleteGeneratedContract(id);
      setConfirmDeleteId(null);
      toast.success("Contractul a fost șters.");
    } catch (err: any) {
      toast.error(err?.message || "Eroare la ștergerea contractului.");
    }
  };

  if (contracts.length === 0) {
    return (
      <MolEmptyState
        icon={<Signature size={20} />}
        title={emptyTitle}
        description={emptyDescription}
        compact={emptyCompact}
        actions={
          onGoToTemplates ? (
            <button
              type="button"
              onClick={onGoToTemplates}
              className="h-[44px] sm:h-8 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-medium transition-colors cursor-pointer"
            >
              Mergi la Șabloane
            </button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-visible shadow-xs">
      <table className="w-full table-auto text-left border-collapse text-[13px] sm:text-xs">
        <thead>
          <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
            <AtmSortableTh
              label="ID"
              sortKey="id"
              activeSort={sortState}
              onSort={handleSort}
              compact
            />
            <AtmSortableTh
              label="Nume Contract"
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
              label="Contact"
              sortKey="contact"
              activeSort={sortState}
              onSort={handleSort}
            />
            <AtmSortableTh
              label="Status"
              sortKey="status"
              activeSort={sortState}
              onSort={handleSort}
              compact
            />
            <AtmSortableTh
              label="Data și Ora Semnării"
              sortKey="signedAt"
              activeSort={sortState}
              onSort={handleSort}
              compact
            />
            <th className="py-3 px-4 text-right whitespace-nowrap w-[1%]">Acțiuni</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {sortedContracts.map((contract) => {
            const rowId = contract.id || contract.contractCode;
            const signers = contract.signers || [];
            const progress = getContractSigningProgress(contract);
            const activeLinkSigners = signers.filter((s) => Boolean(s.token));
            const isDraft = progress.category === "Draft";
            const signedAtDisplay = getSignedAtDisplay(contract);
            const isConfirmingDelete = confirmDeleteId === contract.id;
            const isDownloading = busyKey === `download-${rowId}`;
            const isPrinting = busyKey === `print-${rowId}`;

            const isCopyPopoverOpen =
              openPopover?.contractId === rowId && openPopover.action === "copy";
            const isWaPopoverOpen =
              openPopover?.contractId === rowId && openPopover.action === "whatsapp";

            return (
              <tr key={rowId} className="hover:bg-gray-50/70 transition-colors group">
                {/* ID */}
                <td className="py-3 px-4 font-normal text-gray-900 tabular-nums whitespace-nowrap w-[1%]">
                  <span className="table-id-badge">
                    <FileSignature size={11} className="text-gray-400 shrink-0" />
                    <span>{contract.contractCode.replace(/^#+/, "")}</span>
                  </span>
                </td>

                {/* Nume Contract */}
                <td className="py-3 px-4 font-normal text-gray-900">
                  <div className="table-cell-clamp max-w-[260px]" title={contract.templateName}>
                    {contract.templateName}
                  </div>
                </td>

                {/* Tip Document */}
                <td className="py-3 px-4 font-normal text-gray-700 whitespace-nowrap w-[1%]">
                  {contract.documentType}
                </td>

                {/* Contact (clickable tags) */}
                <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                  <div className="flex flex-wrap items-center gap-1.5 max-w-[240px]">
                    {signers.length === 0 ? (
                      <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                    ) : (
                      signers.slice(0, 2).map((s) => {
                        const canNavigate =
                          entityNav.isAvailable &&
                          Boolean(
                            s.contactId ||
                              s.contactDisplayId ||
                              s.agentDisplayId ||
                              isMeaningfulPersonLabel(s.fullName)
                          );
                        const chipClass = `inline-flex items-center gap-1 px-2 py-1 rounded text-[13px] sm:text-[11px] font-normal border max-w-[200px] ${
                          s.status === "signed"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : "bg-gray-50 text-gray-700 border-gray-200"
                        }`;
                        const inner = (
                          <>
                            {s.status === "signed" ? (
                              <CheckCircle2 size={11} className="text-emerald-600 shrink-0" />
                            ) : (
                              <Clock size={10} className="text-gray-400 shrink-0" />
                            )}
                            <span className="truncate">{s.fullName}</span>
                          </>
                        );
                        return canNavigate ? (
                          <button
                            key={`${rowId}-s-${s.signerIndex}`}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (s.isCurrentAgent) {
                                entityNav.openStaff({
                                  id: contract.agentId,
                                  code: s.agentDisplayId || contract.agentDisplayId,
                                  name: s.fullName || contract.agentName,
                                  phone: s.phone || contract.agentPhone,
                                  email: s.email,
                                });
                              } else {
                                entityNav.openContact({
                                  id: s.contactId,
                                  code: s.contactDisplayId,
                                  name: s.fullName,
                                  phone: s.phone,
                                  email: s.email,
                                });
                              }
                            }}
                            title={`${s.label}${s.phone ? ` • ${s.phone}` : ""} (${
                              s.status === "signed" ? "Semnat" : "În așteptare"
                            })`}
                            className={`${chipClass} cursor-pointer hover:border-brand-navy/40 hover:text-brand-navy hover:underline transition-colors`}
                          >
                            {inner}
                          </button>
                        ) : (
                          <span
                            key={`${rowId}-s-${s.signerIndex}`}
                            title={`${s.label}${s.phone ? ` • ${s.phone}` : ""} (${
                              s.status === "signed" ? "Semnat" : "În așteptare"
                            })`}
                            className={chipClass}
                          >
                            {inner}
                          </span>
                        );
                      })
                    )}
                    {signers.length > 2 && (
                      <span className="text-[13px] sm:text-[11px] text-gray-400 font-normal">
                        +{signers.length - 2}
                      </span>
                    )}
                  </div>
                </td>

                {/* Status badge */}
                <td className="py-3 px-4 whitespace-nowrap w-[1%]">
                  <span
                    className={`inline-flex items-center px-2 py-1 rounded text-[13px] sm:text-[11px] font-normal border tabular-nums ${
                      STATUS_BADGE_STYLES[progress.category] ||
                      "bg-gray-100 text-gray-700 border-gray-200"
                    }`}
                  >
                    {progress.displayLabel}
                  </span>
                </td>

                {/* Data și ora semnării */}
                <td className="py-3 px-4 font-normal tabular-nums text-gray-700 whitespace-nowrap w-[1%]">
                  {signedAtDisplay ? (
                    <span>{signedAtDisplay}</span>
                  ) : (
                    <span className="text-gray-400 italic text-[13px] sm:text-[11px]">-</span>
                  )}
                </td>

                {/* Acțiuni */}
                <td className="py-3 px-4 text-right relative whitespace-nowrap w-[1%] table-cell-actions">
                  <div className="flex items-center justify-end gap-1">
                    {/* Resume Draft button */}
                    {isDraft && onResumeDraft && (
                      <button
                        type="button"
                        onClick={() => onResumeDraft(contract)}
                        className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                        title="Continuă și generează contractul"
                      >
                        <Edit3 size={13} />
                      </button>
                    )}

                    {/* Copiază link */}
                    {!isDraft && activeLinkSigners.length > 0 && (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            if (activeLinkSigners.length === 1) {
                              copySignerLink(activeLinkSigners[0], `${rowId}-copy`);
                            } else {
                              setOpenPopover(
                                isCopyPopoverOpen
                                  ? null
                                  : { contractId: rowId, action: "copy" }
                              );
                            }
                          }}
                          className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                          title="Copiază link de semnare"
                        >
                          {copiedKey === `${rowId}-copy` ? (
                            <Check size={13} className="text-brand-gold" />
                          ) : (
                            <Copy size={13} />
                          )}
                        </button>

                        {isCopyPopoverOpen && (
                          <div
                            ref={popoverContainerRef}
                            className="absolute right-0 mt-1 w-60 bg-white border border-gray-200 rounded-lg shadow-xl z-30 p-1.5 text-left"
                          >
                            <div className="px-2 py-1 text-[12px] sm:text-[10px] font-semibold text-gray-500 uppercase">
                              Alege semnatarul
                            </div>
                            {activeLinkSigners.map((s) => (
                              <button
                                key={s.token}
                                type="button"
                                onClick={() => copySignerLink(s, `${rowId}-copy-${s.signerIndex}`)}
                                className="w-full px-2.5 py-1.5 rounded hover:bg-gray-50 flex items-center justify-between gap-2 text-[13px] sm:text-xs text-gray-800 cursor-pointer"
                              >
                                <span className="truncate">
                                  S{s.signerIndex}: {s.fullName}
                                  {s.isCurrentAgent ? " (Agent)" : ""}
                                </span>
                                <Copy size={12} className="text-gray-400 shrink-0" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Trimite pe WhatsApp */}
                    {!isDraft && activeLinkSigners.length > 0 && (
                      <div className="relative">
                        {activeLinkSigners.length === 1 ? (
                          <a
                            href={buildSignerWhatsAppHref(contract, activeLinkSigners[0])}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 inline-flex text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors"
                            title="Trimite pe WhatsApp"
                          >
                            <MessageCircle size={13} />
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setOpenPopover(
                                isWaPopoverOpen
                                  ? null
                                  : { contractId: rowId, action: "whatsapp" }
                              )
                            }
                            className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                            title="Trimite pe WhatsApp"
                          >
                            <MessageCircle size={13} />
                          </button>
                        )}

                        {isWaPopoverOpen && (
                          <div
                            ref={popoverContainerRef}
                            className="absolute right-0 mt-1 w-64 bg-white border border-gray-200 rounded-lg shadow-xl z-30 p-1.5 text-left"
                          >
                            <div className="px-2 py-1 text-[12px] sm:text-[10px] font-semibold text-gray-500 uppercase">
                              Trimite pe WhatsApp către
                            </div>
                            {activeLinkSigners.map((s) => (
                              <a
                                key={s.token}
                                href={buildSignerWhatsAppHref(contract, s)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setOpenPopover(null)}
                                className="w-full px-2.5 py-1.5 rounded hover:bg-gray-50 flex items-center justify-between gap-2 text-[13px] sm:text-xs text-gray-800"
                              >
                                <span className="truncate">
                                  S{s.signerIndex}: {s.fullName}
                                </span>
                                <MessageCircle size={12} className="text-gray-400 shrink-0" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Descarcă PDF */}
                    <button
                      type="button"
                      onClick={() => handleRenderContractPdf(contract, "download")}
                      disabled={busyKey !== null}
                      className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                      title="Descarcă PDF"
                    >
                      {isDownloading ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Download size={13} />
                      )}
                    </button>

                    {/* Printează PDF */}
                    <button
                      type="button"
                      onClick={() => handleRenderContractPdf(contract, "print")}
                      disabled={busyKey !== null}
                      className="p-2 text-gray-400 hover:text-brand-navy hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                      title="Printează PDF"
                    >
                      {isPrinting ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Printer size={13} />
                      )}
                    </button>

                    {/* Delete */}
                    {contract.id &&
                      (isConfirmingDelete ? (
                        <div className="flex items-center gap-1 ml-1">
                          <button
                            type="button"
                            onClick={() => handleDelete(contract.id!)}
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
                          onClick={() => setConfirmDeleteId(contract.id!)}
                          className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          title="Șterge contractul"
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
  );
};

export const GeneratedContractsView: React.FC<GeneratedContractsViewProps> = ({
  contracts,
  totalCount,
  tabCounts,
  agencyName = "",
  onResumeDraft,
  onGoToTemplates,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
}) => {
  const [selectedStatus, setSelectedStatus] = useState<string>("Toate");
  const { syncing, syncNow } = useLiveContractStatusSync(contracts);

  const handleSync = (silent = false) => {
    void syncNow(silent);
  };

  const tabItems = useMemo(() => {
    if (tabCounts) {
      return STATUS_TABS.map((t) => ({
        id: t.id,
        label: t.label,
        count: tabCounts[t.id] ?? 0,
      }));
    }
    const counts: Record<string, number> = {
      Toate: totalCount ?? contracts.length,
      Draft: 0,
      Trimis: 0,
      "Parțial semnat": 0,
      Semnat: 0,
    };
    for (const c of contracts) {
      const cat = getContractSigningProgress(c).category;
      if (counts[cat] !== undefined) counts[cat]++;
    }
    return STATUS_TABS.map((t) => ({
      id: t.id,
      label: t.label,
      count: counts[t.id] ?? 0,
    }));
  }, [contracts, tabCounts, totalCount]);

  const filteredContracts = useMemo(() => {
    if (selectedStatus === "Toate") return contracts;
    return contracts.filter((c) => getContractSigningProgress(c).category === selectedStatus);
  }, [contracts, selectedStatus]);

  return (
    <div className="flex-1 flex flex-col h-full bg-gray-50 overflow-hidden">
      {/* Top Header Bar matching ContactsView */}
      <MolPageHeaderBar
        icon={<Signature size={16} className="text-brand-gold shrink-0" />}
        title="Generate"
        titleClassName="text-gray-900"
        totalCount={totalCount ?? contracts.length}
        rightSlot={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSync(false)}
              disabled={syncing}
              className="h-[40px] sm:h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw
                size={13}
                className={syncing ? "animate-spin text-brand-gold" : "text-gray-500"}
              />
              <span>Actualizează statusuri</span>
            </button>
          </div>
        }
      />

      {/* Submenu status filter tabs matching ContactsView */}
      <MolPageSubmenuBar surface="transparent">
        <MolSubmenuTabs
          tabs={tabItems}
          activeId={selectedStatus}
          onSelect={setSelectedStatus}
          weight="medium"
          className="flex items-center gap-2"
          mobileDropdown
          mobileAriaLabel="Filtrează contractele după status"
        />
      </MolPageSubmenuBar>

      {/* Table Container matching ContactsView */}
      <div
        className={`flex-1 overflow-y-auto ${filteredContracts.length === 0 ? "flex flex-col items-center justify-center" : "p-6"}`}
      >
        {(() => {
          const emptyByStatus: Record<string, { title: string; description: string }> = {
            Toate: {
              title: "Niciun document generat momentan",
              description:
                "Alege un șablon din secțiunea Șabloane și apasă „Folosește” pentru a genera primul document.",
            },
            Draft: {
              title: "Niciun document în draft",
              description: "Contractele salvate ca draft și nefinalizate vor apărea în această secțiune.",
            },
            Trimis: {
              title: "Niciun document trimis",
              description: "Contractele trimise către semnatari vor apărea în această secțiune.",
            },
            "Parțial semnat": {
              title: "Niciun document semnat parțial",
              description: "Contractele semnate doar de o parte dintre semnatari vor apărea aici.",
            },
            Semnat: {
              title: "Niciun document semnat",
              description: "Contractele semnate complet de toate părțile vor apărea în această secțiune.",
            },
          };
          const meta = emptyByStatus[selectedStatus] || emptyByStatus.Toate;
          return (
            <GeneratedContractsTable
              contracts={filteredContracts}
              agencyName={agencyName}
              onResumeDraft={onResumeDraft}
              onGoToTemplates={onGoToTemplates}
              emptyTitle={meta.title}
              emptyDescription={meta.description}
            />
          );
        })()}
        {onLoadMore && (
          <AtmLoadMoreButton
            hasMore={hasMore}
            isLoading={isLoadingMore}
            onLoadMore={onLoadMore}
          />
        )}
      </div>
    </div>
  );
};
