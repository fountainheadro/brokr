import type {
  ContractBlock,
  ContractBlockRun,
  ContractSignatureField,
  ContractTableCell,
  ContractTableRow,
  SignerSlotIndex,
} from "../../types/contracts";

/**
 * Exact real-document A4 layout constants matching `server/contracts/pdfBuilder.ts`.
 * Used to determine the exact text/block boundary of every page in the real A4 PDF
 * so the responsive preview keeps all content of each real page together on that page
 * (extending vertically as long as needed instead of chopping pages for aspect ratio).
 */
const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 50;
const MARGIN_TOP = 58;
const MARGIN_BOTTOM = 54;
const CONTENT_WIDTH = A4_WIDTH - MARGIN_X * 2;
const EMPTY_LINE_HEIGHT = 14;

const INLINE_SIG_TOKEN_REGEX = /\[(?:(?:semnatura|signature)([1-5])|semnatura_agent(1))\]/gi;

const PDF_FONT_FAMILY = "BrokrRealPdfLiberation";
const FALLBACK_FONT_STACK = `"${PDF_FONT_FAMILY}", "Liberation Sans", Arial, Helvetica, sans-serif`;

let fontLoadPromise: Promise<void> | null = null;
let fontsReady = false;

/**
 * Loads the exact LiberationSans TTF binaries used by `server/contracts/pdfBuilder.ts`
 * so Canvas `measureText` produces 1:1 line-wrap widths with the generated A4 PDF.
 */
export function ensureRealPdfFontsLoaded(): Promise<void> {
  if (fontsReady || typeof window === "undefined" || typeof FontFace === "undefined") {
    return Promise.resolve();
  }
  if (fontLoadPromise) return fontLoadPromise;

  fontLoadPromise = (async () => {
    try {
      const regularFace = new FontFace(
        PDF_FONT_FAMILY,
        "url(/fonts/LiberationSans-Regular.ttf)",
        { weight: "400", style: "normal" }
      );
      const boldFace = new FontFace(
        PDF_FONT_FAMILY,
        "url(/fonts/LiberationSans-Bold.ttf)",
        { weight: "700", style: "normal" }
      );
      const loaded = await Promise.allSettled([regularFace.load(), boldFace.load()]);
      for (const res of loaded) {
        if (res.status === "fulfilled") {
          document.fonts.add(res.value);
        }
      }
    } catch {
      // Fallback gracefully to metrically equivalent Arial / Helvetica
    } finally {
      fontsReady = true;
    }
  })();

  return fontLoadPromise;
}

export function areRealPdfFontsLoaded(): boolean {
  return fontsReady;
}

interface InlineSigOccurrence {
  slot: SignerSlotIndex;
  isAgent: boolean;
  rawToken: string;
}

function sanitizeCleanPdfInput(text: string): string {
  return String(text || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\t/g, "    ")
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    .replace(/[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/[\uD800-\uDFFF]/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "");
}

function extractInlineSigOccurrences(text: string): InlineSigOccurrence[] {
  const found: InlineSigOccurrence[] = [];
  INLINE_SIG_TOKEN_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_SIG_TOKEN_REGEX.exec(text)) !== null) {
    const isAgent = Boolean(m[2]);
    const rawSlot = m[1] || m[2];
    const n = rawSlot ? Number(rawSlot) : 0;
    if (n >= 1 && n <= 5) {
      found.push({
        slot: n as SignerSlotIndex,
        isAgent,
        rawToken: m[0] || (isAgent ? "[semnatura_agent1]" : `[semnatura${n}]`),
      });
    }
  }
  return found;
}

interface StyledRunSegment {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  width: number;
}

interface WrappedStyledLine {
  segments: StyledRunSegment[];
  /** True when this line began due to an explicit newline `\n` in the source text */
  hardBreakBefore: boolean;
}

function createTextWidthMeasurer(): (
  text: string,
  fontSize: number,
  bold: boolean,
  italic: boolean
) => number {
  let ctx: CanvasRenderingContext2D | null = null;
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    ctx = canvas.getContext("2d");
  }

  return (text: string, fontSize: number, bold: boolean, italic: boolean): number => {
    if (!text) return 0;
    if (!ctx) {
      // Conservative fallback approximation if Canvas is unavailable
      return text.length * fontSize * (bold ? 0.56 : 0.52);
    }
    const style = italic ? "italic " : "";
    const weight = bold ? "700 " : "400 ";
    ctx.font = `${style}${weight}${fontSize}px ${FALLBACK_FONT_STACK}`;
    return ctx.measureText(text).width;
  };
}

function wrapStyledRunsLikePdf(
  runs: ContractBlockRun[],
  baseBold: boolean,
  fontSize: number,
  maxWidth: number,
  measureWidth: (text: string, fontSize: number, bold: boolean, italic: boolean) => number
): WrappedStyledLine[] {
  const lines: WrappedStyledLine[] = [];
  let currentLine: StyledRunSegment[] = [];
  let currentWidth = 0;
  let currentHardBreakBefore = false;

  const finalizeLine = (nextHardBreak: boolean) => {
    while (currentLine.length > 0 && !currentLine[currentLine.length - 1].text.trim()) {
      const popped = currentLine.pop()!;
      currentWidth -= popped.width;
    }
    if (currentLine.length > 0) {
      const last = currentLine[currentLine.length - 1];
      const trimmedEnd = last.text.replace(/[ ]+$/, "");
      if (trimmedEnd !== last.text) {
        last.text = trimmedEnd;
        last.width = trimmedEnd
          ? measureWidth(trimmedEnd, fontSize, last.bold, last.italic)
          : 0;
      }
    }
    lines.push({ segments: currentLine, hardBreakBefore: currentHardBreakBefore });
    currentLine = [];
    currentWidth = 0;
    currentHardBreakBefore = nextHardBreak;
  };

  const appendPiece = (
    piece: string,
    bold: boolean,
    italic: boolean,
    underline: boolean
  ) => {
    if (!piece) return;
    const pieceWidth = measureWidth(piece, fontSize, bold, italic);
    const prev = currentLine[currentLine.length - 1];
    if (prev && prev.bold === bold && prev.italic === italic && prev.underline === underline) {
      prev.text += piece;
      prev.width += pieceWidth;
    } else {
      currentLine.push({ text: piece, bold, italic, underline, width: pieceWidth });
    }
    currentWidth += pieceWidth;
  };

  for (const run of runs) {
    const safe = sanitizeCleanPdfInput(run.text || "").replace(INLINE_SIG_TOKEN_REGEX, "");
    if (!safe) continue;
    const bold = baseBold || Boolean(run.bold);
    const italic = Boolean(run.italic);
    const underline = Boolean(run.underline);

    const hardLines = safe.split("\n");
    for (let hl = 0; hl < hardLines.length; hl++) {
      if (hl > 0) {
        finalizeLine(true);
      }
      const chunk = hardLines[hl];
      if (!chunk) continue;

      const tokens = chunk.split(/( +)/);
      for (const token of tokens) {
        if (!token) continue;
        const isSpaces = /^ +$/.test(token);
        if (isSpaces) {
          if (currentLine.length === 0) continue;
          const singleSpace = " ";
          const sw = measureWidth(singleSpace, fontSize, bold, italic);
          if (currentWidth + sw <= maxWidth) {
            appendPiece(singleSpace, bold, italic, underline);
          }
          continue;
        }

        const tokenWidth = measureWidth(token, fontSize, bold, italic);
        if (currentWidth + tokenWidth <= maxWidth) {
          appendPiece(token, bold, italic, underline);
          continue;
        }

        if (currentLine.length > 0) {
          finalizeLine(false);
        }

        if (tokenWidth <= maxWidth) {
          appendPiece(token, bold, italic, underline);
        } else {
          let part = "";
          for (const ch of token) {
            if (measureWidth(part + ch, fontSize, bold, italic) <= maxWidth) {
              part += ch;
            } else {
              if (part) {
                appendPiece(part, bold, italic, underline);
                finalizeLine(false);
              }
              part = ch;
            }
          }
          if (part) {
            appendPiece(part, bold, italic, underline);
          }
        }
      }
    }
  }

  finalizeLine(false);
  return lines;
}

/**
 * Reconstructs clean fluid text + runs from a subset of real-PDF wrapped lines,
 * joining soft-wrapped lines with a space and preserving explicit `\n` hard breaks
 * so the preview wraps naturally to any container width while ending at the exact
 * word boundary of the real A4 page.
 */
function buildRunsFromWrappedLines(
  wrappedLines: WrappedStyledLine[],
  stripBaseBold = false
): { text: string; runs: ContractBlockRun[] } {
  const merged: ContractBlockRun[] = [];

  const pushRun = (
    text: string,
    bold: boolean,
    italic: boolean,
    underline: boolean
  ) => {
    if (!text) return;
    const effectiveBold = stripBaseBold ? false : bold;
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Boolean(prev.bold) === effectiveBold &&
      Boolean(prev.italic) === italic &&
      Boolean(prev.underline) === underline
    ) {
      prev.text += text;
    } else {
      merged.push({
        text,
        ...(effectiveBold ? { bold: true } : {}),
        ...(italic ? { italic: true } : {}),
        ...(underline ? { underline: true } : {}),
      });
    }
  };

  for (let i = 0; i < wrappedLines.length; i++) {
    const line = wrappedLines[i];
    if (i > 0) {
      const separator = line.hardBreakBefore ? "\n" : " ";
      const prevRun = merged[merged.length - 1];
      if (prevRun && separator === "\n") {
        pushRun("\n", false, false, false);
      } else if (prevRun && !prevRun.text.endsWith(" ") && !prevRun.text.endsWith("\n")) {
        pushRun(" ", false, false, false);
      }
    }

    for (const seg of line.segments) {
      pushRun(seg.text, seg.bold, seg.italic, seg.underline);
    }
  }

  const text = merged.map((r) => r.text).join("");
  return { text, runs: merged };
}

export interface RealDocumentPage {
  pageNumber: number;
  blocks: ContractBlock[];
}

/**
 * Paginates `ContractBlock[]` using the exact A4 layout rules of `server/contracts/pdfBuilder.ts`.
 * Returns one `RealDocumentPage` per actual page of the real-size PDF, with every block/line/table
 * slice assigned to the exact real page it belongs on.
 */
export function paginateBlocksForRealDocument(
  inputBlocks: ContractBlock[],
  signatureFields?: ContractSignatureField[],
  fallbackTitle?: string
): RealDocumentPage[] {
  const sourceBlocks =
    Array.isArray(inputBlocks) && inputBlocks.length > 0
      ? inputBlocks
      : [{ type: "heading1" as const, text: fallbackTitle || "Contract" }];

  const measureWidth = createTextWidthMeasurer();

  interface PageBucket {
    pageNumber: number;
    blocks: ContractBlock[];
    /** Tracks the last table block's source index so consecutive rows merge into one table per page */
    activeTableSourceIdx: number | null;
  }

  const pages: PageBucket[] = [];

  const createPage = (): { bucket: PageBucket; cursorY: number } => {
    const bucket: PageBucket = {
      pageNumber: pages.length + 1,
      blocks: [],
      activeTableSourceIdx: null,
    };
    pages.push(bucket);
    return { bucket, cursorY: A4_HEIGHT - MARGIN_TOP };
  };

  let { bucket: currentPage, cursorY } = createPage();

  const ensureSpace = (neededHeight: number) => {
    if (cursorY - neededHeight < MARGIN_BOTTOM) {
      const next = createPage();
      currentPage = next.bucket;
      cursorY = next.cursorY;
    }
  };

  const pushBlockToPage = (target: PageBucket, block: ContractBlock) => {
    target.activeTableSourceIdx = null;
    target.blocks.push(block);
  };

  const pushTableRowToPage = (
    target: PageBucket,
    sourceBlockIdx: number,
    bordered: boolean,
    row: ContractTableRow
  ) => {
    const lastBlock = target.blocks[target.blocks.length - 1];
    if (
      target.activeTableSourceIdx === sourceBlockIdx &&
      lastBlock &&
      lastBlock.type === "table" &&
      lastBlock.tableData
    ) {
      lastBlock.tableData.rows.push(row);
      return;
    }

    const newTableBlock: ContractBlock = {
      type: "table",
      text: "",
      tableData: {
        bordered,
        rows: [row],
      },
    };
    target.blocks.push(newTableBlock);
    target.activeTableSourceIdx = sourceBlockIdx;
  };

  type TableCellItem =
    | { kind: "line"; line: WrappedStyledLine }
    | { kind: "sig"; sig: InlineSigOccurrence };

  for (let bIdx = 0; bIdx < sourceBlocks.length; bIdx++) {
    const block = sourceBlocks[bIdx];

    if (
      block.type === "table" &&
      block.tableData &&
      Array.isArray(block.tableData.rows) &&
      block.tableData.rows.length > 0
    ) {
      const tableRows = block.tableData.rows;
      const bordered = Boolean(block.tableData.bordered);
      const colCount = Math.max(
        1,
        ...tableRows.map((r) => (Array.isArray(r.cells) ? r.cells.length : 0))
      );
      const colW = CONTENT_WIDTH / colCount;
      const padX = 6;
      const padY = 5;
      const cellFontSize = 10;
      const cellLineHeight = 14;
      const sigBoxH = 54;

      for (const row of tableRows) {
        const cells = Array.isArray(row.cells) ? row.cells : [];
        const preparedCells = Array.from({ length: colCount }, (_, colIdx) => {
          const cell = cells[colIdx] || { text: "", align: "left" as const };
          const rawCellText = sanitizeCleanPdfInput(cell.text || "");
          const cellSigSlots = extractInlineSigOccurrences(rawCellText);
          const cleanedCellPlain = rawCellText.replace(INLINE_SIG_TOKEN_REGEX, "").trim();
          const effectiveCellRuns: ContractBlockRun[] =
            Array.isArray(cell.runs) && cell.runs.length > 0
              ? cell.runs
              : [{ text: cell.text || "" }];
          const wrappedLines = cleanedCellPlain
            ? wrapStyledRunsLikePdf(
                effectiveCellRuns,
                false,
                cellFontSize,
                Math.max(20, colW - padX * 2),
                measureWidth
              )
            : [];

          const items: TableCellItem[] = [
            ...wrappedLines.map((line): TableCellItem => ({ kind: "line", line })),
            ...cellSigSlots.map((sig): TableCellItem => ({ kind: "sig", sig })),
          ];
          return {
            align: cell.align || "left",
            items,
          };
        });

        const rowHasAnyItems = preparedCells.some((c) => c.items.length > 0);
        if (!rowHasAnyItems) {
          const emptyRowH = cellLineHeight + padY * 2;
          if (cursorY + 10 - emptyRowH < MARGIN_BOTTOM) {
            const next = createPage();
            currentPage = next.bucket;
            cursorY = next.cursorY;
          }
          const rowTopY = cursorY + 10;
          const rowBottomY = rowTopY - emptyRowH;
          if (bordered) {
            pushTableRowToPage(currentPage, bIdx, bordered, {
              cells: Array.from({ length: colCount }, () => ({ text: "", align: "left" })),
            });
          }
          cursorY = rowBottomY - 10;
          continue;
        }

        const colCursors = new Array<number>(colCount).fill(0);

        while (preparedCells.some((c, i) => colCursors[i] < c.items.length)) {
          const rowTopY = cursorY + 10;
          const availHeight = rowTopY - MARGIN_BOTTOM;
          const maxSliceContentH = availHeight - padY * 2;

          const sliceTaken: Array<TableCellItem[]> = [];
          const sliceUsedH: number[] = [];

          for (let colIdx = 0; colIdx < colCount; colIdx++) {
            const items = preparedCells[colIdx].items;
            let idx = colCursors[colIdx];
            let usedH = 0;
            const taken: TableCellItem[] = [];

            while (idx < items.length) {
              const item = items[idx];
              if (item.kind === "line") {
                const needed = cellLineHeight;
                if (usedH + needed <= maxSliceContentH) {
                  taken.push(item);
                  usedH += needed;
                  idx++;
                } else {
                  break;
                }
              } else {
                const topGap =
                  taken.length === 0
                    ? 0
                    : taken[taken.length - 1].kind === "line"
                    ? 4
                    : 6;
                const needed = topGap + sigBoxH;
                if (usedH + needed <= maxSliceContentH) {
                  taken.push(item);
                  usedH += needed;
                  idx++;
                } else {
                  break;
                }
              }
            }

            sliceTaken.push(taken);
            sliceUsedH.push(usedH);
          }

          let totalTaken = sliceTaken.reduce((sum, list) => sum + list.length, 0);
          if (totalTaken === 0) {
            const isAtTopOfFreshPage = cursorY >= A4_HEIGHT - MARGIN_TOP - 1;
            if (!isAtTopOfFreshPage) {
              const next = createPage();
              currentPage = next.bucket;
              cursorY = next.cursorY;
              continue;
            }
            for (let colIdx = 0; colIdx < colCount; colIdx++) {
              const idx = colCursors[colIdx];
              if (idx < preparedCells[colIdx].items.length) {
                const item = preparedCells[colIdx].items[idx];
                const h = item.kind === "line" ? cellLineHeight : sigBoxH;
                sliceTaken[colIdx].push(item);
                sliceUsedH[colIdx] = h;
                totalTaken = 1;
                break;
              }
            }
          }

          const sliceContentH = Math.max(cellLineHeight, ...sliceUsedH);
          const sliceH = sliceContentH + padY * 2;
          const rowBottomY = rowTopY - sliceH;

          const rowCells: ContractTableCell[] = [];
          for (let colIdx = 0; colIdx < colCount; colIdx++) {
            const taken = sliceTaken[colIdx];
            const cellLines = taken
              .filter((t): t is { kind: "line"; line: WrappedStyledLine } => t.kind === "line")
              .map((t) => t.line);
            const cellSigs = taken
              .filter((t): t is { kind: "sig"; sig: InlineSigOccurrence } => t.kind === "sig")
              .map((t) => t.sig);

            const { text: rebuiltText, runs: rebuiltRuns } = buildRunsFromWrappedLines(cellLines);
            const sigSuffix = cellSigs.map((s) => s.rawToken).join(" ");
            const finalText = [rebuiltText, sigSuffix].filter(Boolean).join("\n");
            const finalRuns: ContractBlockRun[] | undefined =
              rebuiltRuns.length > 0 || cellSigs.length > 0
                ? [
                    ...rebuiltRuns,
                    ...(cellSigs.length > 0
                      ? [
                          {
                            text: `${rebuiltRuns.length > 0 ? "\n" : ""}${sigSuffix}`,
                          },
                        ]
                      : []),
                  ]
                : undefined;

            rowCells.push({
              text: finalText,
              align: preparedCells[colIdx].align,
              ...(finalRuns ? { runs: finalRuns } : {}),
            });

            colCursors[colIdx] += taken.length;
          }

          pushTableRowToPage(currentPage, bIdx, bordered, { cells: rowCells });
          cursorY = rowBottomY - 10;

          const hasMoreInRow = preparedCells.some((c, i) => colCursors[i] < c.items.length);
          if (hasMoreInRow) {
            const next = createPage();
            currentPage = next.bucket;
            cursorY = next.cursorY;
          }
        }
      }

      cursorY -= 4;
      continue;
    }

    const rawFull = sanitizeCleanPdfInput(block.text || "");
    if (!rawFull.trim()) {
      ensureSpace(EMPTY_LINE_HEIGHT);
      cursorY -= EMPTY_LINE_HEIGHT;
      pushBlockToPage(currentPage, { type: "paragraph", text: "" });
      continue;
    }

    const inlineSlots = extractInlineSigOccurrences(rawFull);
    const cleanedPlain = rawFull.replace(INLINE_SIG_TOKEN_REGEX, "").trim();

    if (cleanedPlain) {
      const effectiveRuns: ContractBlockRun[] =
        Array.isArray(block.runs) && block.runs.length > 0
          ? block.runs
          : [{ text: block.text || "" }];

      const isHeading1 = block.type === "heading1";
      const isHeading2 = block.type === "heading2";
      const isListItem = block.type === "listItem";

      const fontSize = isHeading1 ? 14 : isHeading2 ? 11.5 : 10;
      const lineHeight = isHeading1 ? 19.6 : isHeading2 ? 16.1 : 14;
      const maxWidth = isListItem ? CONTENT_WIDTH - 14 : CONTENT_WIDTH;
      const baseBold = isHeading1 || isHeading2;

      const wrappedLines = wrapStyledRunsLikePdf(
        effectiveRuns,
        baseBold,
        fontSize,
        maxWidth,
        measureWidth
      );

      // Group consecutive lines that land on the same real page into one block slice
      let slicePage: PageBucket | null = null;
      let sliceLines: WrappedStyledLine[] = [];
      let sliceStartsAtLineZero = true;

      const flushTextSlice = () => {
        if (!slicePage || sliceLines.length === 0) return;
        const { text, runs } = buildRunsFromWrappedLines(sliceLines, baseBold);
        const sliceType: ContractBlock["type"] =
          isListItem && !sliceStartsAtLineZero ? "paragraph" : block.type;
        pushBlockToPage(slicePage, {
          type: sliceType,
          text,
          ...(block.align ? { align: block.align } : {}),
          ...(runs.length > 0 ? { runs } : {}),
        });
        sliceLines = [];
      };

      for (let i = 0; i < wrappedLines.length; i++) {
        ensureSpace(lineHeight);
        if (slicePage !== currentPage) {
          flushTextSlice();
          slicePage = currentPage;
          sliceStartsAtLineZero = i === 0;
        }
        sliceLines.push(wrappedLines[i]);
        cursorY -= lineHeight;
      }
      flushTextSlice();
    }

    if (inlineSlots.length > 0) {
      const boxH = 62;
      const perRow = Math.min(inlineSlots.length, 3);
      for (let start = 0; start < inlineSlots.length; start += perRow) {
        const rowSlots = inlineSlots.slice(start, start + perRow);
        ensureSpace(boxH + 14);
        pushBlockToPage(currentPage, {
          type: "paragraph",
          text: rowSlots.map((s) => s.rawToken).join(" "),
        });
        cursorY -= boxH + 12;
      }
    }
  }

  // Ensure enough pages exist if positioned signature boxes target a higher page number
  const maxFieldPage = (signatureFields || []).reduce(
    (max, f) => Math.max(max, Math.max(1, Math.min(50, Math.round(f.pageNumber || 1)))),
    1
  );
  while (pages.length < maxFieldPage) {
    createPage();
  }

  // Trim leading and trailing blank spacer blocks on each page so page cards start/end tightly on real content
  return pages.map((bucket) => {
    const trimmed = [...bucket.blocks];
    while (
      trimmed.length > 0 &&
      trimmed[0].type !== "table" &&
      !(trimmed[0].text || "").trim()
    ) {
      trimmed.shift();
    }
    while (
      trimmed.length > 0 &&
      trimmed[trimmed.length - 1].type !== "table" &&
      !(trimmed[trimmed.length - 1].text || "").trim()
    ) {
      trimmed.pop();
    }
    return {
      pageNumber: bucket.pageNumber,
      blocks: trimmed,
    };
  });
}
