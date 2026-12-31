import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Loader2, PenTool } from "lucide-react";
import {
  detectTemplatePersonsConfig,
  SIGNER_SLOT_COLORS,
  type ContractBlock,
  type ContractBlockRun,
  type ContractSignatureField,
  type ContractTableCell,
  type ContractTemplate,
  type SignerSlotIndex,
} from "../../types/contracts";
import {
  areRealPdfFontsLoaded,
  ensureRealPdfFontsLoaded,
  paginateBlocksForRealDocument,
} from "./realPdfPaginator";

export interface ContractResponsivePreviewProps {
  template: ContractTemplate;
  loading?: boolean;
}

interface ExtractedSignatureToken {
  signerIndex: SignerSlotIndex;
  isAgent: boolean;
}

const INLINE_SIG_TOKEN_REGEX = /\[((?:semnatura|signature)([1-5])|semnatura_agent(1))\]/gi;
const DYNAMIC_TOKEN_REGEX = /(\[[a-zA-Z_]+(?:[1-5])?\*?\]|\{\{\s*[a-zA-Z0-9_.-]+\s*\}\})/g;

function extractSignaturesFromText(text: string): {
  cleanedText: string;
  signatures: ExtractedSignatureToken[];
} {
  const signatures: ExtractedSignatureToken[] = [];
  if (!text) return { cleanedText: "", signatures };

  INLINE_SIG_TOKEN_REGEX.lastIndex = 0;
  const cleanedText = text.replace(INLINE_SIG_TOKEN_REGEX, (_match, _full, sigNum, agentNum) => {
    const isAgent = Boolean(agentNum);
    const slotNum = Number(sigNum || agentNum || 1);
    const signerIndex = (slotNum >= 1 && slotNum <= 5 ? slotNum : 1) as SignerSlotIndex;
    signatures.push({ signerIndex, isAgent });
    return "";
  });

  return { cleanedText, signatures };
}

function extractBlockContent(
  text: string,
  runs?: ContractBlockRun[]
): {
  cleanedText: string;
  cleanedRuns: ContractBlockRun[] | null;
  signatures: ExtractedSignatureToken[];
  hasVisibleText: boolean;
} {
  if (Array.isArray(runs) && runs.length > 0) {
    const signatures: ExtractedSignatureToken[] = [];
    const cleanedRuns: ContractBlockRun[] = [];
    for (const run of runs) {
      const { cleanedText, signatures: runSigs } = extractSignaturesFromText(run.text || "");
      signatures.push(...runSigs);
      if (cleanedText.length > 0) {
        cleanedRuns.push({ ...run, text: cleanedText });
      }
    }
    const joined = cleanedRuns.map((r) => r.text).join("");
    return {
      cleanedText: joined,
      cleanedRuns,
      signatures,
      hasVisibleText: joined.trim().length > 0,
    };
  }

  const { cleanedText, signatures } = extractSignaturesFromText(text || "");
  return {
    cleanedText,
    cleanedRuns: null,
    signatures,
    hasVisibleText: cleanedText.trim().length > 0,
  };
}

function renderFormattedFragment(text: string, keyPrefix: string): React.ReactNode {
  if (!text) return null;
  const parts = text.split(DYNAMIC_TOKEN_REGEX);
  if (parts.length <= 1) return text;

  return parts.map((part, idx) => {
    if (!part) return null;
    DYNAMIC_TOKEN_REGEX.lastIndex = 0;
    if (DYNAMIC_TOKEN_REGEX.test(part)) {
      return (
        <span
          key={`${keyPrefix}-tok-${idx}`}
          className="inline px-1 rounded bg-brand-gold/15 text-[#8B6B3F] font-normal break-words [overflow-wrap:anywhere]"
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={`${keyPrefix}-txt-${idx}`}>{part}</React.Fragment>;
  });
}

function renderRunsOrText(
  cleanedText: string,
  cleanedRuns: ContractBlockRun[] | null,
  keyPrefix: string
): React.ReactNode {
  if (cleanedRuns && cleanedRuns.length > 0) {
    return cleanedRuns.map((run, idx) => {
      const cls = [
        run.bold ? "font-semibold text-gray-900" : "",
        run.italic ? "italic" : "",
        run.underline ? "underline underline-offset-2" : "",
      ]
        .filter(Boolean)
        .join(" ");

      return (
        <span key={`${keyPrefix}-r-${idx}`} className={cls || undefined}>
          {renderFormattedFragment(run.text, `${keyPrefix}-r-${idx}`)}
        </span>
      );
    });
  }

  return renderFormattedFragment(cleanedText, keyPrefix);
}

function getAlignClass(align?: "left" | "center" | "right"): string {
  if (align === "center") return "text-center";
  if (align === "right") return "text-right";
  return "text-left";
}

function blockHasAnyInlineSignature(block: ContractBlock): boolean {
  if (block.type === "table" && block.tableData?.rows) {
    return block.tableData.rows.some((row) =>
      (row.cells || []).some((cell) => {
        INLINE_SIG_TOKEN_REGEX.lastIndex = 0;
        return INLINE_SIG_TOKEN_REGEX.test(cell.text || "");
      })
    );
  }
  INLINE_SIG_TOKEN_REGEX.lastIndex = 0;
  return INLINE_SIG_TOKEN_REGEX.test(block.text || "");
}

function isEmptySpacerBlock(block: ContractBlock): boolean {
  if (block.type === "table") {
    return !block.tableData?.rows?.length;
  }
  return !(block.text || "").trim();
}

interface SignatureSpotCardProps {
  signerIndex: SignerSlotIndex;
  label: string;
  isAgent?: boolean;
}

const SignatureSpotCard: React.FC<SignatureSpotCardProps> = ({
  signerIndex,
  label,
  isAgent = false,
}) => {
  const palette = SIGNER_SLOT_COLORS[signerIndex] || SIGNER_SLOT_COLORS[1];

  return (
    <div
      className={`flex-[1_1_165px] min-w-[min(165px,100%)] max-w-full rounded-md border border-dashed ${palette.border} ${palette.bg} px-2.5 py-2 flex flex-col justify-between gap-2`}
    >
      <div className="flex items-center justify-between gap-1.5 min-w-0">
        <span
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[13px] sm:text-[11px] font-semibold truncate max-w-full ${palette.badge}`}
        >
          <PenTool size={10} className="shrink-0" />
          <span className="truncate">
            {isAgent ? `S1: ${label || "Agent"}` : `S${signerIndex}: ${label}`}
          </span>
        </span>
      </div>

      <div className="pt-2 border-t border-dashed border-gray-300/80 flex items-center justify-between gap-2">
        <span className={`text-[13px] sm:text-[11px] font-normal leading-none ${palette.text}`}>
          Semnătură electronică
        </span>
      </div>
    </div>
  );
};

interface CellRenderProps {
  cell: ContractTableCell;
  signerLabels: Record<SignerSlotIndex, string>;
  keyPrefix: string;
}

const ResponsiveCellContent: React.FC<CellRenderProps> = ({
  cell,
  signerLabels,
  keyPrefix,
}) => {
  const { cleanedText, cleanedRuns, signatures, hasVisibleText } = extractBlockContent(
    cell.text || "",
    cell.runs
  );

  if (!hasVisibleText && signatures.length === 0) return null;

  return (
    <div className={`space-y-1.5 ${getAlignClass(cell.align)}`}>
      {hasVisibleText && (
        <div className="text-[13px] sm:text-[11px] font-normal text-gray-700 leading-[1.55] break-words [overflow-wrap:anywhere] whitespace-pre-wrap">
          {renderRunsOrText(cleanedText, cleanedRuns, keyPrefix)}
        </div>
      )}
      {signatures.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {signatures.map((sig, sIdx) => (
            <SignatureSpotCard
              key={`${keyPrefix}-sig-${sIdx}`}
              signerIndex={sig.signerIndex}
              label={signerLabels[sig.signerIndex] || `Semnatar ${sig.signerIndex}`}
              isAgent={sig.isAgent}
            />
          ))}
        </div>
      )}
    </div>
  );
};

interface BlockRendererProps {
  block: ContractBlock;
  blockIndex: number;
  signerLabels: Record<SignerSlotIndex, string>;
  innerWidth: number;
}

const ContractBlockView: React.FC<BlockRendererProps> = ({
  block,
  blockIndex,
  signerLabels,
  innerWidth,
}) => {
  if (block.type === "table" && block.tableData && Array.isArray(block.tableData.rows)) {
    const rows = block.tableData.rows.filter((r) => Array.isArray(r.cells) && r.cells.length > 0);
    if (rows.length === 0) return null;

    const colCount = Math.max(...rows.map((r) => r.cells.length), 1);
    const hasSignatures = blockHasAnyInlineSignature(block);
    const isBorderless = !block.tableData.bordered;

    // Signature block tables: group cells by column so each signer's header/name stays attached
    // to their signature spot when narrow viewports stack signers one after the other.
    if (hasSignatures && colCount >= 2 && rows.length <= 6) {
      const sigCountByCol = Array.from({ length: colCount }, () => 0);
      for (const row of rows) {
        row.cells.forEach((cell, cIdx) => {
          const { signatures } = extractSignaturesFromText(cell.text || "");
          sigCountByCol[cIdx] += signatures.length;
        });
      }
      const isSingleSignaturePerColumn = sigCountByCol.every((cnt) => cnt <= 1);

      if (isSingleSignaturePerColumn) {
        const columns = Array.from({ length: colCount }, (_, cIdx) =>
          rows
            .map((row, rIdx) => ({ cell: row.cells[cIdx], rIdx }))
            .filter(
              (entry): entry is { cell: ContractTableCell; rIdx: number } =>
                Boolean(entry.cell) &&
                Boolean((entry.cell.text || "").trim())
            )
        ).filter((colCells) => colCells.length > 0);

        return (
          <div className="my-2 flex flex-wrap gap-2.5">
            {columns.map((colCells, cIdx) => (
              <div
                key={`b-${blockIndex}-scol-${cIdx}`}
                className="flex-[1_1_165px] min-w-[min(165px,100%)] max-w-full space-y-1.5"
              >
                {colCells.map(({ cell, rIdx }) => (
                  <ResponsiveCellContent
                    key={`b-${blockIndex}-scol-${cIdx}-r-${rIdx}`}
                    cell={cell}
                    signerLabels={signerLabels}
                    keyPrefix={`b-${blockIndex}-scol-${cIdx}-r-${rIdx}`}
                  />
                ))}
              </div>
            ))}
          </div>
        );
      }
    }

    // Borderless tables or multi-row signature tables: fluid wrapping flex rows
    if (isBorderless || hasSignatures) {
      return (
        <div className="my-2 space-y-2">
          {rows.map((row, rIdx) => {
            const nonEmptyCells = row.cells.filter((c) => (c.text || "").trim().length > 0);
            if (nonEmptyCells.length === 0) return null;
            return (
              <div key={`b-${blockIndex}-flrow-${rIdx}`} className="flex flex-wrap gap-2.5">
                {nonEmptyCells.map((cell, cIdx) => (
                  <div
                    key={`b-${blockIndex}-flcell-${rIdx}-${cIdx}`}
                    className={`flex-[1_1_165px] min-w-[min(165px,100%)] max-w-full ${
                      block.tableData?.bordered
                        ? "rounded border border-gray-200 p-2 bg-gray-50/40"
                        : ""
                    }`}
                  >
                    <ResponsiveCellContent
                      cell={cell}
                      signerLabels={signerLabels}
                      keyPrefix={`b-${blockIndex}-fl-${rIdx}-${cIdx}`}
                    />
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      );
    }

    // Bordered data tables: adapt into stacked row cards if columns would become too cramped
    const useStackedCards = colCount >= 3 && innerWidth > 0 && innerWidth / colCount < 95;
    if (useStackedCards) {
      const hasHeaderRow = rows.length > 1;
      const headerLabels = hasHeaderRow
        ? rows[0].cells.map((c) => (c.text || "").trim())
        : [];
      const dataRows = hasHeaderRow ? rows.slice(1) : rows;

      return (
        <div className="my-2 space-y-2">
          {dataRows.map((row, rIdx) => (
            <div
              key={`b-${blockIndex}-stack-${rIdx}`}
              className="rounded-md border border-gray-200 bg-gray-50/40 p-2 space-y-1"
            >
              {row.cells.map((cell, cIdx) => {
                const { cleanedText, cleanedRuns, hasVisibleText } = extractBlockContent(
                  cell.text || "",
                  cell.runs
                );
                if (!hasVisibleText) return null;
                const label = headerLabels[cIdx];
                return (
                  <div
                    key={`b-${blockIndex}-stack-${rIdx}-${cIdx}`}
                    className="text-[13px] sm:text-[11px] font-normal text-gray-700 leading-[1.5] break-words [overflow-wrap:anywhere]"
                  >
                    {label && (
                      <span className="font-semibold text-brand-navy mr-1">{label}:</span>
                    )}
                    <span>
                      {renderRunsOrText(cleanedText, cleanedRuns, `b-${blockIndex}-s-${rIdx}-${cIdx}`)}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      );
    }

    return (
      <div className="my-2 w-full">
        <table className="w-full border-collapse table-fixed text-[13px] sm:text-[11px]">
          <tbody>
            {rows.map((row, rIdx) => (
              <tr key={`b-${blockIndex}-tr-${rIdx}`} className={rIdx === 0 ? "bg-gray-50/80" : ""}>
                {row.cells.map((cell, cIdx) => {
                  const { cleanedText, cleanedRuns } = extractBlockContent(
                    cell.text || "",
                    cell.runs
                  );
                  return (
                    <td
                      key={`b-${blockIndex}-td-${rIdx}-${cIdx}`}
                      className={`border border-gray-200 px-2 py-1.5 align-top text-[13px] sm:text-[11px] font-normal text-gray-700 leading-[1.45] break-words [overflow-wrap:anywhere] whitespace-pre-wrap ${getAlignClass(
                        cell.align
                      )}`}
                    >
                      {renderRunsOrText(
                        cleanedText,
                        cleanedRuns,
                        `b-${blockIndex}-td-${rIdx}-${cIdx}`
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (isEmptySpacerBlock(block)) {
    return <div className="h-2" aria-hidden="true" />;
  }

  const { cleanedText, cleanedRuns, signatures, hasVisibleText } = extractBlockContent(
    block.text || "",
    block.runs
  );
  const alignClass = getAlignClass(block.align);

  if (block.type === "heading1" || block.type === "heading2") {
    return (
      <div className="pt-1.5 pb-0.5 space-y-1.5">
        {hasVisibleText && (
          <h4
            className={`font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy leading-snug break-words [overflow-wrap:anywhere] whitespace-pre-wrap ${alignClass}`}
          >
            {renderRunsOrText(cleanedText, cleanedRuns, `b-${blockIndex}`)}
          </h4>
        )}
        {signatures.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {signatures.map((sig, sIdx) => (
              <SignatureSpotCard
                key={`b-${blockIndex}-hsig-${sIdx}`}
                signerIndex={sig.signerIndex}
                label={signerLabels[sig.signerIndex] || `Semnatar ${sig.signerIndex}`}
                isAgent={sig.isAgent}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (block.type === "listItem") {
    return (
      <div className="py-0.5 space-y-1.5">
        {hasVisibleText && (
          <div
            className={`flex items-start gap-1.5 text-[13px] sm:text-[11px] font-normal text-gray-700 leading-[1.55] ${alignClass}`}
          >
            <span className="text-brand-gold font-semibold shrink-0 select-none leading-[1.55]">
              •
            </span>
            <div className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] whitespace-pre-wrap">
              {renderRunsOrText(cleanedText, cleanedRuns, `b-${blockIndex}`)}
            </div>
          </div>
        )}
        {signatures.length > 0 && (
          <div className="flex flex-wrap gap-2 pl-3">
            {signatures.map((sig, sIdx) => (
              <SignatureSpotCard
                key={`b-${blockIndex}-lsig-${sIdx}`}
                signerIndex={sig.signerIndex}
                label={signerLabels[sig.signerIndex] || `Semnatar ${sig.signerIndex}`}
                isAgent={sig.isAgent}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="py-0.5 space-y-1.5">
      {hasVisibleText && (
        <p
          className={`text-[13px] sm:text-[11px] font-normal text-gray-700 leading-[1.55] break-words [overflow-wrap:anywhere] whitespace-pre-wrap ${alignClass}`}
        >
          {renderRunsOrText(cleanedText, cleanedRuns, `b-${blockIndex}`)}
        </p>
      )}
      {signatures.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {signatures.map((sig, sIdx) => (
            <SignatureSpotCard
              key={`b-${blockIndex}-psig-${sIdx}`}
              signerIndex={sig.signerIndex}
              label={signerLabels[sig.signerIndex] || `Semnatar ${sig.signerIndex}`}
              isAgent={sig.isAgent}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const ContractResponsivePreview: React.FC<ContractResponsivePreviewProps> = ({
  template,
  loading = false,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(300);
  const [fontsVersion, setFontsVersion] = useState<number>(() =>
    areRealPdfFontsLoaded() ? 1 : 0
  );

  const blocks = useMemo(() => template.blocks || [], [template.blocks]);

  const personsConfig = useMemo(
    () => detectTemplatePersonsConfig(template),
    [template]
  );

  const hasInlineSignatures = useMemo(
    () => blocks.some((b) => blockHasAnyInlineSignature(b)),
    [blocks]
  );

  // Page card horizontal padding is p-4 (16px left + 16px right) + 2px border = 34px
  const pageInnerWidth = Math.max(160, containerWidth - 34);

  // Load the exact LiberationSans TTF binaries used by the PDF builder so page boundaries match 1:1
  useEffect(() => {
    if (areRealPdfFontsLoaded()) return;
    let active = true;
    void ensureRealPdfFontsLoaded().then(() => {
      if (active) {
        setFontsVersion((v) => v + 1);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Track container width via ResizeObserver so wide tables adapt cleanly on narrow viewports
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.floor(el.clientWidth);
      if (next > 0) {
        setContainerWidth((prev) => (Math.abs(prev - next) >= 2 ? next : prev));
      }
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Split blocks strictly along the real-size A4 document's page breaks;
  // each preview page then grows as tall as needed to display all text of that real page.
  const realPages = useMemo(() => {
    void fontsVersion;
    if (blocks.length === 0) return [];
    return paginateBlocksForRealDocument(blocks, template.signatureFields, template.name);
  }, [blocks, template.signatureFields, template.name, fontsVersion]);

  // Group legacy positioned signature fields per real page when template does not use inline tokens
  const legacySignaturesByPage = useMemo(() => {
    const map = new Map<number, ContractSignatureField[]>();
    if (hasInlineSignatures) return map;
    const fields = template.signatureFields || [];
    if (fields.length === 0) return map;

    const totalPages = Math.max(1, realPages.length);
    for (const field of fields) {
      const targetPage = Math.max(1, Math.min(totalPages, field.pageNumber || totalPages));
      const existing = map.get(targetPage) || [];
      existing.push(field);
      map.set(targetPage, existing);
    }
    return map;
  }, [hasInlineSignatures, template.signatureFields, realPages.length]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-gray-500 gap-2.5">
        <Loader2 size={22} className="animate-spin text-brand-gold" />
        <span className="text-[13px] sm:text-[11px] font-normal text-center">
          Se încarcă previzualizarea documentului...
        </span>
      </div>
    );
  }

  if (blocks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-center text-gray-400">
        <p className="text-[13px] sm:text-[11px] font-normal">
          Nu există conținut disponibil pentru previzualizare.
        </p>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="relative w-full min-w-0">
      {/* Rendered pages matching exact real-document page breaks (no aspect-ratio truncation, no header) */}
      <div className="flex flex-col gap-3 w-full min-w-0">
        {realPages.map((realPage) => {
          const pageNumber = realPage.pageNumber;
          const legacyFields = legacySignaturesByPage.get(pageNumber) || [];

          return (
            <article
              key={`page-${pageNumber}`}
              className="w-full min-w-0 bg-white rounded-lg border border-gray-200 shadow-xs p-4 flex flex-col justify-between"
            >
              <div className="space-y-1 min-w-0">
                {realPage.blocks.map((block, bIdx) => (
                  <ContractBlockView
                    key={`p-${pageNumber}-b-${bIdx}`}
                    block={block}
                    blockIndex={bIdx}
                    signerLabels={personsConfig.signerLabels}
                    innerWidth={pageInnerWidth}
                  />
                ))}

                {legacyFields.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-gray-100 flex flex-wrap gap-2.5">
                    {legacyFields.map((field) => (
                      <SignatureSpotCard
                        key={field.id}
                        signerIndex={field.signerIndex}
                        label={
                          field.label ||
                          personsConfig.signerLabels[field.signerIndex] ||
                          `Semnatar ${field.signerIndex}`
                        }
                        isAgent={field.signerIndex === 1 && personsConfig.signer1IsCurrentAgent}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Pagination footer — exact same 11px font size as normal document body text */}
              <div className="mt-4 pt-2 border-t border-gray-100 flex items-center justify-end">
                <span className="text-[13px] sm:text-[11px] font-normal text-gray-500 tabular-nums">
                  Pagina {pageNumber} din {realPages.length}
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
