import fs from "fs";
import path from "path";
import crypto from "crypto";
import * as cheerio from "cheerio";
import type { PDFFont, PDFPage } from "pdf-lib";
import { loadMammoth, loadPdfLib } from "../utils/utl_lazy-native";
import type {
  ContractBlock,
  ContractBlockRun,
  ContractCreatorAudit,
  ContractSignatureField,
  ContractSigner,
  SignerSlotIndex,
} from "../../src/types/contracts";

// Standard A4 dimensions in PDF points
export const A4_WIDTH = 595.28;
export const A4_HEIGHT = 841.89;
const MARGIN_X = 50;
const MARGIN_TOP = 58;
const MARGIN_BOTTOM = 54;
const CONTENT_WIDTH = A4_WIDTH - MARGIN_X * 2;

type FontWeightKind = "regular" | "bold" | "italic" | "boldItalic";
const cachedFontBytes: Partial<Record<FontWeightKind, Uint8Array>> = {};

function loadUnicodeFontBytes(kind: FontWeightKind): Uint8Array | null {
  if (cachedFontBytes[kind]) return cachedFontBytes[kind]!;

  const candidateMap: Record<FontWeightKind, string[]> = {
    regular: [
      path.resolve(process.cwd(), "public/fonts/LiberationSans-Regular.ttf"),
      "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
      "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ],
    bold: [
      path.resolve(process.cwd(), "public/fonts/LiberationSans-Bold.ttf"),
      "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
      "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ],
    italic: [
      path.resolve(process.cwd(), "public/fonts/LiberationSans-Italic.ttf"),
      "/usr/share/fonts/truetype/liberation/LiberationSans-Italic.ttf",
      "/usr/share/fonts/truetype/dejavu/DejaVuSans-Oblique.ttf",
    ],
    boldItalic: [
      path.resolve(process.cwd(), "public/fonts/LiberationSans-BoldItalic.ttf"),
      "/usr/share/fonts/truetype/liberation/LiberationSans-BoldItalic.ttf",
      "/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf",
    ],
  };

  for (const candidate of candidateMap[kind]) {
    try {
      if (fs.existsSync(candidate)) {
        const bytes = new Uint8Array(fs.readFileSync(candidate));
        cachedFontBytes[kind] = bytes;
        return bytes;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

/**
 * Strips invisible/zero-width/bidi/control characters and normalizes NBSP & exotic Unicode spaces
 * to regular ASCII spaces so editor text and generated PDFs never contain stray glyphs or gaps.
 */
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

/**
 * Fallback ASCII transliteration ONLY used if no Unicode TTF font is available on disk.
 */
function toSafePdfText(text: string, hasUnicodeFont: boolean): string {
  const normalized = sanitizeCleanPdfInput(text);
  if (hasUnicodeFont) return normalized;
  return normalized
    .replace(/[ăâ]/g, "a")
    .replace(/[ĂÂ]/g, "A")
    .replace(/[î]/g, "i")
    .replace(/[Î]/g, "I")
    .replace(/[șş]/g, "s")
    .replace(/[ȘŞ]/g, "S")
    .replace(/[țţ]/g, "t")
    .replace(/[ȚŢ]/g, "T")
    .replace(/[„”«»]/g, '"')
    .replace(/[’‘]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7E\n]/g, " ");
}

/**
 * Safely parses a `.docx` buffer into clean, XSS-free structured `ContractBlock[]`.
 * Preserves all `{{variable}}` placeholders and heading/list hierarchy.
 */
export async function parseDocxBufferToBlocks(buffer: Buffer): Promise<ContractBlock[]> {
  if (!buffer || buffer.length < 4) {
    throw new Error("Fișierul .docx este gol sau invalid.");
  }
  // Verify ZIP magic bytes (PK\x03\x04)
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error("Fișierul încărcat nu este un document .docx valid.");
  }

  const mammoth = await loadMammoth();
  const result = await mammoth.convertToHtml({ buffer });
  const html = result.value || "";
  const $ = cheerio.load(html);
  const blocks: ContractBlock[] = [];

  const cleanDocxLine = (raw: string) =>
    sanitizeCleanPdfInput(raw).replace(/\s+/g, " ").trim();

  $("body")
    .children()
    .each((_idx, el) => {
      const tag = String((el as any).tagName || (el as any).name || "").toLowerCase();
      if (tag === "h1") {
        const text = cleanDocxLine($(el).text());
        if (text) blocks.push({ type: "heading1", text });
      } else if (tag === "h2" || tag === "h3" || tag === "h4") {
        const text = cleanDocxLine($(el).text());
        if (text) blocks.push({ type: "heading2", text });
      } else if (tag === "ul" || tag === "ol") {
        $(el)
          .find("li")
          .each((_liIdx, li) => {
            const text = cleanDocxLine($(li).text());
            if (text) blocks.push({ type: "listItem", text });
          });
      } else if (tag === "table") {
        $(el)
          .find("tr")
          .each((_rIdx, tr) => {
            const cells: string[] = [];
            $(tr)
              .find("th, td")
              .each((_cIdx, cell) => {
                const cellText = cleanDocxLine($(cell).text());
                if (cellText) cells.push(cellText);
              });
            if (cells.length > 0) {
              blocks.push({ type: "paragraph", text: cells.join("  |  ") });
            }
          });
      } else {
        const text = sanitizeCleanPdfInput($(el).text()).trim();
        if (text) {
          blocks.push({ type: "paragraph", text });
        }
      }
    });

  // Fallback to raw text extraction if HTML conversion produced no blocks
  if (blocks.length === 0) {
    const raw = await mammoth.extractRawText({ buffer });
    const lines = sanitizeCleanPdfInput(raw.value || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      blocks.push({
        type: i === 0 ? "heading1" : "paragraph",
        text: lines[i],
      });
    }
  }

  return blocks.slice(0, 1200);
}

function wrapTextLines(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const result: string[] = [];
  const paragraphs = text.split("\n");
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      result.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let currentLine = "";
    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          result.push(currentLine);
          currentLine = "";
        }
        // Handle very long single tokens (e.g. URLs or long hashes)
        if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
          let chunk = "";
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) result.push(chunk);
              chunk = ch;
            }
          }
          currentLine = chunk;
        } else {
          currentLine = word;
        }
      }
    }
    if (currentLine) result.push(currentLine);
  }
  return result;
}

function parseHexColorParts(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [
    Number.isFinite(r) ? r : 0.02,
    Number.isFinite(g) ? g : 0.11,
    Number.isFinite(b) ? b : 0.21,
  ];
}

const SLOT_HEX_MAP: Record<SignerSlotIndex, string> = {
  1: "#051D35",
  2: "#BE9662",
  3: "#059669",
  4: "#4F46E5",
  5: "#E11D48",
};

export interface PdfAuditSignerEntry {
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
}

export function formatSignerNameWithId(
  signer?: Partial<ContractSigner> & { agentDisplayId?: string; contactDisplayId?: string },
  fallbackLabel?: string,
  options?: { includeLabel?: boolean }
): string {
  const includeLabel = options?.includeLabel !== false;
  const rawLabel = String(
    signer?.label || fallbackLabel || (signer?.isCurrentAgent ? "Agent" : "")
  ).trim();
  const rawName = String(signer?.fullName || "").trim();
  const baseName = rawName || rawLabel || "Semnatar";
  // Agents must strictly show their staff ID (S...), while clients show their contact ID (C...)
  const displayId = signer?.isCurrentAgent
    ? String(signer?.agentDisplayId || "").trim()
    : String(signer?.contactDisplayId || "").trim();
  const nameWithId =
    displayId && !baseName.includes(`(${displayId})`)
      ? `${baseName} (${displayId})`
      : baseName;

  if (!includeLabel || !rawLabel || !rawName) {
    return nameWithId;
  }
  if (
    rawName.toLowerCase() === rawLabel.toLowerCase() ||
    rawName.toLowerCase().startsWith(`${rawLabel.toLowerCase()}:`)
  ) {
    return nameWithId;
  }
  return `${rawLabel}: ${nameWithId}`;
}

function fitSingleLineText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string {
  if (!text) return "";
  if (font.widthOfTextAtSize(text, fontSize) <= maxWidth) return text;
  const ellipsis = "...";
  let trimmed = text;
  while (trimmed.length > 1 && font.widthOfTextAtSize(`${trimmed}${ellipsis}`, fontSize) > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed.trimEnd()}${ellipsis}`;
}

export interface BuildContractPdfOptions {
  title: string;
  documentType?: string;
  documentCode?: string;
  agencyName?: string;
  blocks: ContractBlock[];
  signatureFields?: ContractSignatureField[];
  /** Draw dashed signer placeholders on the PDF (for Template Preview / Admin / Modele) */
  showSignaturePlaceholders?: boolean;
  /** Highlight a specific signer slot's inline signature box (Public Signing Page) */
  highlightSignerIndex?: SignerSlotIndex | null;
  /** Signed PNG images & metadata keyed by signerIndex */
  signers?: Array<Partial<ContractSigner> & { signerIndex: SignerSlotIndex }>;
  /** Append the electronic audit annex page */
  includeAuditAnnex?: boolean;
  auditMeta?: {
    contractCode?: string;
    documentHash?: string;
    shortHash?: string;
    generatedAt?: string;
    creatorAudit?: ContractCreatorAudit;
    signers: PdfAuditSignerEntry[];
  };
}

export interface BuildContractPdfResult {
  pdfBytes: Uint8Array;
  pageCount: number;
  contentPageCount: number;
  sha256: string;
  shortHash: string;
}

function extractPngBytesFromDataUrl(dataUrl?: string): Uint8Array | null {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const match = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const buf = Buffer.from(match[1].replace(/\s+/g, ""), "base64");
  // Verify PNG magic signature: 89 50 4E 47 0D 0A 1A 0A
  if (buf.length < 24 || buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
    return null;
  }
  return new Uint8Array(buf);
}

const INLINE_SIG_TOKEN_REGEX = /\[(?:(?:semnatura|signature)([1-5])|semnatura_agent(1))\]/gi;

function extractInlineSigSlots(text: string): SignerSlotIndex[] {
  const slots: SignerSlotIndex[] = [];
  INLINE_SIG_TOKEN_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_SIG_TOKEN_REGEX.exec(text)) !== null) {
    const rawSlot = m[1] || m[2];
    const n = rawSlot ? Number(rawSlot) : 0;
    if (n >= 1 && n <= 5) {
      slots.push(n as SignerSlotIndex);
    }
  }
  return slots;
}

export async function buildContractPdf(options: BuildContractPdfOptions): Promise<BuildContractPdfResult> {
  const { pdfLib, fontkit } = await loadPdfLib();
  const { PDFDocument, rgb, StandardFonts } = pdfLib;
  const parseHexColorRgb = (hex: string) => {
    const [r, g, b] = parseHexColorParts(hex);
    return rgb(r, g, b);
  };

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  const regularBytes = loadUnicodeFontBytes("regular");
  const boldBytes = loadUnicodeFontBytes("bold");
  const italicBytes = loadUnicodeFontBytes("italic");
  const boldItalicBytes = loadUnicodeFontBytes("boldItalic");
  const hasUnicodeFont = Boolean(regularBytes && boldBytes);

  const regularFont = regularBytes
    ? await pdfDoc.embedFont(regularBytes, { subset: true })
    : await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = boldBytes
    ? await pdfDoc.embedFont(boldBytes, { subset: true })
    : await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const italicFont = italicBytes
    ? await pdfDoc.embedFont(italicBytes, { subset: true })
    : regularBytes
    ? regularFont
    : await pdfDoc.embedFont(StandardFonts.HelveticaOblique);
  const boldItalicFont = boldItalicBytes
    ? await pdfDoc.embedFont(boldItalicBytes, { subset: true })
    : boldBytes
    ? boldFont
    : await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique);

  const pickRunFont = (bold?: boolean, italic?: boolean): PDFFont => {
    if (bold && italic) return boldItalicFont;
    if (bold) return boldFont;
    if (italic) return italicFont;
    return regularFont;
  };

  const navy = rgb(5 / 255, 29 / 255, 53 / 255);
  const gold = rgb(190 / 255, 150 / 255, 98 / 255);
  const textDark = rgb(24 / 255, 28 / 255, 36 / 255);
  const textMuted = rgb(100 / 255, 110 / 255, 125 / 255);
  const borderLight = rgb(222 / 255, 226 / 255, 232 / 255);

  const contentPages: PDFPage[] = [];

  // Map signers by slot up front so inline [signatureN] boxes can render PNG signatures directly
  const signerBySlot = new Map<number, Partial<ContractSigner>>();
  for (const s of options.signers || []) {
    if (s && s.signerIndex) {
      signerBySlot.set(s.signerIndex, s);
    }
  }

  const createContentPage = (): { page: PDFPage; cursorY: number } => {
    const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
    contentPages.push(page);
    // Subtle top accent line
    page.drawRectangle({
      x: MARGIN_X,
      y: A4_HEIGHT - 36,
      width: CONTENT_WIDTH,
      height: 1.5,
      color: gold,
    });
    if (options.documentCode || options.agencyName) {
      const headerLeft = toSafePdfText(
        [options.agencyName, options.documentType].filter(Boolean).join(" • "),
        hasUnicodeFont
      );
      if (headerLeft) {
        page.drawText(headerLeft.slice(0, 75), {
          x: MARGIN_X,
          y: A4_HEIGHT - 30,
          size: 8,
          font: regularFont,
          color: textMuted,
        });
      }
      if (options.documentCode) {
        const codeTxt = toSafePdfText(`ID: ${options.documentCode}`, hasUnicodeFont);
        const w = boldFont.widthOfTextAtSize(codeTxt, 8);
        page.drawText(codeTxt, {
          x: A4_WIDTH - MARGIN_X - w,
          y: A4_HEIGHT - 30,
          size: 8,
          font: boldFont,
          color: navy,
        });
      }
    }
    return { page, cursorY: A4_HEIGHT - MARGIN_TOP };
  };

  let { page, cursorY } = createContentPage();

  const ensureSpace = (neededHeight: number) => {
    if (cursorY - neededHeight < MARGIN_BOTTOM) {
      const next = createContentPage();
      page = next.page;
      cursorY = next.cursorY;
    }
  };

  const drawInlineSignatureRow = async (slots: SignerSlotIndex[]) => {
    if (slots.length === 0) return;
    const boxH = 62;
    const gap = 14;
    const perRow = Math.min(slots.length, 3);
    const boxW = Math.min(230, (CONTENT_WIDTH - gap * (perRow - 1)) / perRow);

    for (let start = 0; start < slots.length; start += perRow) {
      const rowSlots = slots.slice(start, start + perRow);
      ensureSpace(boxH + 14);
      const boxY = cursorY - boxH;

      for (let col = 0; col < rowSlots.length; col++) {
        const slot = rowSlots[col];
        const boxX = MARGIN_X + col * (boxW + gap);
        const signer = signerBySlot.get(slot);
        const pngBytes = extractPngBytesFromDataUrl(signer?.signatureDataUrl);
        const isHighlighted = options.highlightSignerIndex === slot;
        const slotColor = isHighlighted ? gold : parseHexColorRgb(SLOT_HEX_MAP[slot] || "#051D35");
        const signerHeading = toSafePdfText(
          signer ? formatSignerNameWithId(signer, `Semnatar ${slot}`) : `Semnatar ${slot}`,
          hasUnicodeFont
        );

        if (pngBytes) {
          try {
            const pngImage = await pdfDoc.embedPng(pngBytes);
            const headerHeight = 14;
            const footerHeight = signer?.signedAt ? 10 : 4;
            const availW = Math.max(20, boxW - 10);
            const availH = Math.max(16, boxH - headerHeight - footerHeight - 4);
            const scale = Math.min(availW / pngImage.width, availH / pngImage.height);
            const drawW = pngImage.width * scale;
            const drawH = pngImage.height * scale;
            const drawX = boxX + (boxW - drawW) / 2;
            const drawY = boxY + footerHeight + (availH - drawH) / 2;

            page.drawRectangle({
              x: boxX,
              y: boxY,
              width: boxW,
              height: boxH,
              borderColor: borderLight,
              borderWidth: 0.75,
              color: rgb(252 / 255, 253 / 255, 255 / 255),
            });
            page.drawText(fitSingleLineText(signerHeading, boldFont, 7.5, boxW - 10), {
              x: boxX + 5,
              y: boxY + boxH - 11,
              size: 7.5,
              font: boldFont,
              color: navy,
            });
            page.drawImage(pngImage, { x: drawX, y: drawY, width: drawW, height: drawH });
            if (signer?.signedAt) {
              const footerText = toSafePdfText(`Semnat: ${signer.signedAt}`, hasUnicodeFont);
              page.drawText(fitSingleLineText(footerText, regularFont, 6, boxW - 10), {
                x: boxX + 5,
                y: boxY + 3,
                size: 6,
                font: regularFont,
                color: textMuted,
              });
            }
          } catch {
            // Fallback below if PNG decode fails
          }
        } else {
          page.drawRectangle({
            x: boxX,
            y: boxY,
            width: boxW,
            height: boxH,
            borderColor: slotColor,
            borderWidth: isHighlighted ? 1.5 : 1,
            borderDashArray: [4, 3],
            color: slotColor,
            opacity: isHighlighted ? 0.1 : 0.05,
          });
          page.drawText(fitSingleLineText(signerHeading, boldFont, 7.5, boxW - 12), {
            x: boxX + 6,
            y: boxY + boxH - 13,
            size: 7.5,
            font: boldFont,
            color: slotColor,
          });
          const hintTxt = toSafePdfText(
            isHighlighted
              ? "Zona dvs. de semnătură"
              : signer?.isCurrentAgent
              ? "Semnătură agent"
              : "Semnătură electronică",
            hasUnicodeFont
          );
          page.drawText(fitSingleLineText(hintTxt, regularFont, 6.5, boxW - 12), {
            x: boxX + 6,
            y: boxY + 6,
            size: 6.5,
            font: regularFont,
            color: textMuted,
          });
        }
      }

      cursorY -= boxH + 12;
    }
  };

  interface StyledSegment {
    text: string;
    font: PDFFont;
    underline: boolean;
    width: number;
  }

  const wrapStyledRuns = (
    runs: ContractBlockRun[],
    baseBold: boolean,
    fontSize: number,
    maxWidth: number
  ): StyledSegment[][] => {
    const lines: StyledSegment[][] = [];
    let currentLine: StyledSegment[] = [];
    let currentWidth = 0;

    const finalizeLine = () => {
      // Strip trailing whitespace segments so center/right alignment matches browser layout
      while (currentLine.length > 0 && !currentLine[currentLine.length - 1].text.trim()) {
        const popped = currentLine.pop()!;
        currentWidth -= popped.width;
      }
      if (currentLine.length > 0) {
        const last = currentLine[currentLine.length - 1];
        const trimmedEnd = last.text.replace(/[ ]+$/, "");
        if (trimmedEnd !== last.text) {
          last.text = trimmedEnd;
          last.width = trimmedEnd ? last.font.widthOfTextAtSize(trimmedEnd, fontSize) : 0;
        }
      }
      lines.push(currentLine);
      currentLine = [];
      currentWidth = 0;
    };

    const appendPiece = (piece: string, font: PDFFont, underline: boolean) => {
      if (!piece) return;
      const pieceWidth = font.widthOfTextAtSize(piece, fontSize);
      const prev = currentLine[currentLine.length - 1];
      if (prev && prev.font === font && prev.underline === underline) {
        prev.text += piece;
        prev.width += pieceWidth;
      } else {
        currentLine.push({ text: piece, font, underline, width: pieceWidth });
      }
      currentWidth += pieceWidth;
    };

    for (const run of runs) {
      const safe = toSafePdfText(run.text || "", hasUnicodeFont).replace(INLINE_SIG_TOKEN_REGEX, "");
      if (!safe) continue;
      const font = pickRunFont(baseBold || Boolean(run.bold), Boolean(run.italic));
      const underline = Boolean(run.underline);

      const hardLines = safe.split("\n");
      for (let hl = 0; hl < hardLines.length; hl++) {
        if (hl > 0) {
          finalizeLine();
        }
        const chunk = hardLines[hl];
        if (!chunk) continue;

        const tokens = chunk.split(/( +)/);
        for (const token of tokens) {
          if (!token) continue;
          const isSpaces = /^ +$/.test(token);
          if (isSpaces) {
            if (currentLine.length === 0) continue; // Ignore leading spaces on wrapped line
            const singleSpace = " ";
            const sw = font.widthOfTextAtSize(singleSpace, fontSize);
            if (currentWidth + sw <= maxWidth) {
              appendPiece(singleSpace, font, underline);
            }
            continue;
          }

          const tokenWidth = font.widthOfTextAtSize(token, fontSize);
          if (currentWidth + tokenWidth <= maxWidth) {
            appendPiece(token, font, underline);
            continue;
          }

          if (currentLine.length > 0) {
            finalizeLine();
          }

          if (tokenWidth <= maxWidth) {
            appendPiece(token, font, underline);
          } else {
            // Break overly long token character-by-character
            let part = "";
            for (const ch of token) {
              if (font.widthOfTextAtSize(part + ch, fontSize) <= maxWidth) {
                part += ch;
              } else {
                if (part) {
                  appendPiece(part, font, underline);
                  finalizeLine();
                }
                part = ch;
              }
            }
            if (part) {
              appendPiece(part, font, underline);
            }
          }
        }
      }
    }

    finalizeLine();
    return lines;
  };

  const drawStyledLine = (
    segments: StyledSegment[],
    baseX: number,
    maxW: number,
    fontSize: number,
    color: ReturnType<typeof rgb>,
    align?: "left" | "center" | "right",
    underlineOffset = 1.5,
    underlineThickness = 0.55
  ) => {
    const totalW = segments.reduce((sum, seg) => sum + seg.width, 0);
    let x = baseX;
    if (align === "center") {
      x = baseX + Math.max(0, (maxW - totalW) / 2);
    } else if (align === "right") {
      x = baseX + Math.max(0, maxW - totalW);
    }

    for (const seg of segments) {
      if (!seg.text) continue;
      page.drawText(seg.text, {
        x,
        y: cursorY,
        size: fontSize,
        font: seg.font,
        color,
      });
      if (seg.underline && seg.text.trim()) {
        page.drawLine({
          start: { x, y: cursorY - underlineOffset },
          end: { x: x + seg.width, y: cursorY - underlineOffset },
          thickness: underlineThickness,
          color,
        });
      }
      x += seg.width;
    }
  };

  const blocks =
    Array.isArray(options.blocks) && options.blocks.length > 0
      ? options.blocks
      : [{ type: "heading1" as const, text: options.title || "Contract" }];

  // Exact 1:1 line heights matching ContractWysiwygEditor (ratio 1.4x, zero extra block margins)
  const EMPTY_LINE_HEIGHT = 14;

  const drawSingleSignatureBoxAt = async (
    slot: SignerSlotIndex,
    boxX: number,
    boxY: number,
    boxW: number,
    boxH: number
  ) => {
    const signer = signerBySlot.get(slot);
    const pngBytes = extractPngBytesFromDataUrl(signer?.signatureDataUrl);
    const isHighlighted = options.highlightSignerIndex === slot;
    const slotColor = isHighlighted ? gold : parseHexColorRgb(SLOT_HEX_MAP[slot] || "#051D35");
    const signerHeading = toSafePdfText(
      signer ? formatSignerNameWithId(signer, `Semnatar ${slot}`) : `Semnatar ${slot}`,
      hasUnicodeFont
    );

    if (pngBytes) {
      try {
        const pngImage = await pdfDoc.embedPng(pngBytes);
        const headerHeight = 14;
        const footerHeight = signer?.signedAt ? 10 : 4;
        const availW = Math.max(20, boxW - 10);
        const availH = Math.max(16, boxH - headerHeight - footerHeight - 4);
        const scale = Math.min(availW / pngImage.width, availH / pngImage.height);
        const drawW = pngImage.width * scale;
        const drawH = pngImage.height * scale;
        const drawX = boxX + (boxW - drawW) / 2;
        const drawY = boxY + footerHeight + (availH - drawH) / 2;

        page.drawRectangle({
          x: boxX,
          y: boxY,
          width: boxW,
          height: boxH,
          borderColor: borderLight,
          borderWidth: 0.75,
          color: rgb(252 / 255, 253 / 255, 255 / 255),
        });
        page.drawText(fitSingleLineText(signerHeading, boldFont, 7.5, boxW - 10), {
          x: boxX + 5,
          y: boxY + boxH - 11,
          size: 7.5,
          font: boldFont,
          color: navy,
        });
        page.drawImage(pngImage, {
          x: drawX,
          y: drawY,
          width: drawW,
          height: drawH,
        });
        if (signer?.signedAt) {
          page.drawText(
            fitSingleLineText(
              toSafePdfText(`Semnat electronic • ${signer.signedAt}`, hasUnicodeFont),
              regularFont,
              6.3,
              boxW - 10
            ),
            {
              x: boxX + 5,
              y: boxY + 3,
              size: 6.3,
              font: regularFont,
              color: textMuted,
            }
          );
        }
        return;
      } catch {
        // Fallback to placeholder below
      }
    }

    if (options.showSignaturePlaceholders || signer) {
      page.drawRectangle({
        x: boxX,
        y: boxY,
        width: boxW,
        height: boxH,
        borderColor: slotColor,
        borderWidth: isHighlighted ? 1.5 : 0.9,
        borderDashArray: [4, 3],
        color: slotColor,
        opacity: isHighlighted ? 0.1 : 0.05,
      });
      page.drawText(fitSingleLineText(signerHeading, boldFont, 7.5, boxW - 12), {
        x: boxX + 6,
        y: boxY + boxH - 13,
        size: 7.5,
        font: boldFont,
        color: slotColor,
      });
      const hintTxt = toSafePdfText(
        isHighlighted
          ? "Zona dvs. de semnătură"
          : signer?.isCurrentAgent
          ? "Semnătură agent"
          : "Semnătură electronică",
        hasUnicodeFont
      );
      page.drawText(fitSingleLineText(hintTxt, regularFont, 6.5, boxW - 12), {
        x: boxX + 6,
        y: boxY + 6,
        size: 6.5,
        font: regularFont,
        color: textMuted,
      });
    }
  };

  for (const block of blocks) {
    if (block.type === "table" && block.tableData && Array.isArray(block.tableData.rows) && block.tableData.rows.length > 0) {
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
      const tableBorderColor = rgb(203 / 255, 213 / 255, 225 / 255);

      type TableCellItem =
        | { kind: "line"; segments: StyledSegment[] }
        | { kind: "sig"; slot: SignerSlotIndex };

      for (const row of tableRows) {
        const cells = Array.isArray(row.cells) ? row.cells : [];
        const preparedCells = Array.from({ length: colCount }, (_, colIdx) => {
          const cell = cells[colIdx] || { text: "", align: "left" as const };
          const rawCellText = toSafePdfText(cell.text || "", hasUnicodeFont);
          const cellSigSlots = extractInlineSigSlots(rawCellText);
          const cleanedCellPlain = rawCellText.replace(INLINE_SIG_TOKEN_REGEX, "").trim();
          const effectiveCellRuns: ContractBlockRun[] =
            Array.isArray(cell.runs) && cell.runs.length > 0
              ? cell.runs
              : [{ text: cell.text || "" }];
          const lines = cleanedCellPlain
            ? wrapStyledRuns(effectiveCellRuns, false, cellFontSize, Math.max(20, colW - padX * 2))
            : [];
          const items: TableCellItem[] = [
            ...lines.map((segments): TableCellItem => ({ kind: "line", segments })),
            ...cellSigSlots.map((slot): TableCellItem => ({ kind: "sig", slot })),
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
            const next = createContentPage();
            page = next.page;
            cursorY = next.cursorY;
          }
          const rowTopY = cursorY + 10;
          const rowBottomY = rowTopY - emptyRowH;
          if (bordered) {
            for (let colIdx = 0; colIdx < colCount; colIdx++) {
              const cellX = MARGIN_X + colIdx * colW;
              page.drawRectangle({
                x: cellX,
                y: rowBottomY,
                width: colW,
                height: emptyRowH,
                borderColor: tableBorderColor,
                borderWidth: 0.75,
              });
            }
          }
          cursorY = rowBottomY - 10;
          continue;
        }

        const colCursors = new Array<number>(colCount).fill(0);

        while (preparedCells.some((c, i) => colCursors[i] < c.items.length)) {
          const rowTopY = cursorY + 10; // Align visually with text baseline / previous row bottom
          const availHeight = rowTopY - MARGIN_BOTTOM;
          const maxSliceContentH = availHeight - padY * 2;

          const sliceTaken: Array<Array<{ item: TableCellItem; yOffset: number }>> = [];
          const sliceUsedH: number[] = [];

          for (let colIdx = 0; colIdx < colCount; colIdx++) {
            const items = preparedCells[colIdx].items;
            let idx = colCursors[colIdx];
            let usedH = 0;
            const taken: Array<{ item: TableCellItem; yOffset: number }> = [];

            while (idx < items.length) {
              const item = items[idx];
              if (item.kind === "line") {
                const needed = cellLineHeight;
                if (usedH + needed <= maxSliceContentH) {
                  taken.push({ item, yOffset: usedH });
                  usedH += needed;
                  idx++;
                } else {
                  break;
                }
              } else {
                const topGap =
                  taken.length === 0
                    ? 0
                    : taken[taken.length - 1].item.kind === "line"
                    ? 4
                    : 6;
                const needed = topGap + sigBoxH;
                if (usedH + needed <= maxSliceContentH) {
                  taken.push({ item, yOffset: usedH + topGap });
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
              const next = createContentPage();
              page = next.page;
              cursorY = next.cursorY;
              continue;
            }
            // Defensive guard: force-consume one item on a fresh page so loop always progresses
            for (let colIdx = 0; colIdx < colCount; colIdx++) {
              const idx = colCursors[colIdx];
              if (idx < preparedCells[colIdx].items.length) {
                const item = preparedCells[colIdx].items[idx];
                const h = item.kind === "line" ? cellLineHeight : sigBoxH;
                sliceTaken[colIdx].push({ item, yOffset: 0 });
                sliceUsedH[colIdx] = h;
                totalTaken = 1;
                break;
              }
            }
          }

          const sliceContentH = Math.max(cellLineHeight, ...sliceUsedH);
          const sliceH = sliceContentH + padY * 2;
          const rowBottomY = rowTopY - sliceH;

          for (let colIdx = 0; colIdx < colCount; colIdx++) {
            const cellX = MARGIN_X + colIdx * colW;
            const prepared = preparedCells[colIdx];

            if (bordered) {
              page.drawRectangle({
                x: cellX,
                y: rowBottomY,
                width: colW,
                height: sliceH,
                borderColor: tableBorderColor,
                borderWidth: 0.75,
              });
            }

            for (const entry of sliceTaken[colIdx]) {
              if (entry.item.kind === "line") {
                if (entry.item.segments.length > 0) {
                  const savedCursorY = cursorY;
                  cursorY = rowTopY - padY - 10 - entry.yOffset;
                  drawStyledLine(
                    entry.item.segments,
                    cellX + padX,
                    Math.max(20, colW - padX * 2),
                    cellFontSize,
                    textDark,
                    prepared.align,
                    1.5,
                    0.5
                  );
                  cursorY = savedCursorY;
                }
              } else {
                const sigY = rowTopY - padY - entry.yOffset - sigBoxH;
                await drawSingleSignatureBoxAt(
                  entry.item.slot,
                  cellX + padX,
                  sigY,
                  Math.max(40, colW - padX * 2),
                  sigBoxH
                );
              }
            }

            colCursors[colIdx] += sliceTaken[colIdx].length;
          }

          cursorY = rowBottomY - 10;

          const hasMoreInRow = preparedCells.some((c, i) => colCursors[i] < c.items.length);
          if (hasMoreInRow) {
            const next = createContentPage();
            page = next.page;
            cursorY = next.cursorY;
          }
        }
      }

      cursorY -= 4;
      continue;
    }

    const rawFull = toSafePdfText(block.text || "", hasUnicodeFont);
    if (!rawFull.trim()) {
      ensureSpace(EMPTY_LINE_HEIGHT);
      cursorY -= EMPTY_LINE_HEIGHT;
      continue;
    }

    const inlineSlots = extractInlineSigSlots(rawFull);
    const cleanedPlain = rawFull.replace(INLINE_SIG_TOKEN_REGEX, "").trim();

    if (cleanedPlain) {
      const effectiveRuns: ContractBlockRun[] =
        Array.isArray(block.runs) && block.runs.length > 0
          ? block.runs
          : [{ text: block.text || "" }];

      if (block.type === "heading1") {
        const fontSize = 14;
        const lineHeight = 19.6;
        const lines = wrapStyledRuns(effectiveRuns, true, fontSize, CONTENT_WIDTH);
        for (const segments of lines) {
          ensureSpace(lineHeight);
          if (segments.length > 0) {
            drawStyledLine(segments, MARGIN_X, CONTENT_WIDTH, fontSize, navy, block.align, 2, 0.7);
          }
          cursorY -= lineHeight;
        }
      } else if (block.type === "heading2") {
        const fontSize = 11.5;
        const lineHeight = 16.1;
        const lines = wrapStyledRuns(effectiveRuns, true, fontSize, CONTENT_WIDTH);
        for (const segments of lines) {
          ensureSpace(lineHeight);
          if (segments.length > 0) {
            drawStyledLine(segments, MARGIN_X, CONTENT_WIDTH, fontSize, navy, block.align, 1.5, 0.6);
          }
          cursorY -= lineHeight;
        }
      } else if (block.type === "listItem") {
        const fontSize = 10;
        const lineHeight = 14;
        const indent = 14;
        const lines = wrapStyledRuns(effectiveRuns, false, fontSize, CONTENT_WIDTH - indent);
        for (let i = 0; i < lines.length; i++) {
          ensureSpace(lineHeight);
          if (i === 0) {
            page.drawText("•", {
              x: MARGIN_X + 3,
              y: cursorY,
              size: fontSize,
              font: boldFont,
              color: gold,
            });
          }
          if (lines[i].length > 0) {
            drawStyledLine(
              lines[i],
              MARGIN_X + indent,
              CONTENT_WIDTH - indent,
              fontSize,
              textDark,
              block.align,
              1.5,
              0.5
            );
          }
          cursorY -= lineHeight;
        }
      } else {
        const fontSize = 10;
        const lineHeight = 14;
        const lines = wrapStyledRuns(effectiveRuns, false, fontSize, CONTENT_WIDTH);
        for (const segments of lines) {
          ensureSpace(lineHeight);
          if (segments.length > 0) {
            drawStyledLine(segments, MARGIN_X, CONTENT_WIDTH, fontSize, textDark, block.align, 1.5, 0.5);
          }
          cursorY -= lineHeight;
        }
      }
    }

    if (inlineSlots.length > 0) {
      await drawInlineSignatureRow(inlineSlots);
    }
  }

  // Ensure enough pages exist if signature boxes target a higher page number
  const maxFieldPage = (options.signatureFields || []).reduce(
    (max, f) => Math.max(max, Math.max(1, Math.min(50, Math.round(f.pageNumber || 1)))),
    1
  );
  while (contentPages.length < maxFieldPage) {
    createContentPage();
  }

  const contentPageCount = contentPages.length;

  // Render signature placeholders and/or embedded PNG signatures at exact normalized coordinates
  for (const field of options.signatureFields || []) {
    const pageIdx = Math.max(0, Math.min(contentPages.length - 1, (field.pageNumber || 1) - 1));
    const targetPage = contentPages[pageIdx];
    const xPct = Math.max(0, Math.min(0.95, Number(field.xPct) || 0));
    const yPct = Math.max(0, Math.min(0.95, Number(field.yPct) || 0));
    const widthPct = Math.max(0.08, Math.min(0.8, Number(field.widthPct) || 0.25));
    const heightPct = Math.max(0.03, Math.min(0.3, Number(field.heightPct) || 0.08));

    const boxWidth = widthPct * A4_WIDTH;
    const boxHeight = heightPct * A4_HEIGHT;
    const boxX = xPct * A4_WIDTH;
    // PDF origin is bottom-left; UI origin is top-left
    const boxY = A4_HEIGHT - (yPct * A4_HEIGHT) - boxHeight;

    const signer = signerBySlot.get(field.signerIndex);
    const pngBytes = extractPngBytesFromDataUrl(signer?.signatureDataUrl);
    const slotColor = parseHexColorRgb(SLOT_HEX_MAP[field.signerIndex] || "#051D35");
    const positionedHeading = toSafePdfText(
      signer
        ? formatSignerNameWithId(signer, field.label || `Semnatar ${field.signerIndex}`)
        : `Semnatar ${field.signerIndex}: ${field.label || `Semnatar ${field.signerIndex}`}`,
      hasUnicodeFont
    );

    if (pngBytes) {
      try {
        const pngImage = await pdfDoc.embedPng(pngBytes);
        const headerHeight = 14;
        const footerHeight = signer?.signedAt ? 10 : 4;
        const availW = Math.max(20, boxWidth - 10);
        const availH = Math.max(16, boxHeight - headerHeight - footerHeight - 4);
        const scale = Math.min(availW / pngImage.width, availH / pngImage.height);
        const drawW = pngImage.width * scale;
        const drawH = pngImage.height * scale;
        const drawX = boxX + (boxWidth - drawW) / 2;
        const drawY = boxY + footerHeight + (availH - drawH) / 2;

        targetPage.drawRectangle({
          x: boxX,
          y: boxY,
          width: boxWidth,
          height: boxHeight,
          borderColor: borderLight,
          borderWidth: 0.75,
          color: rgb(252 / 255, 253 / 255, 255 / 255),
          opacity: 0.85,
        });

        targetPage.drawText(fitSingleLineText(positionedHeading, boldFont, 7.5, boxWidth - 10), {
          x: boxX + 5,
          y: boxY + boxHeight - 11,
          size: 7.5,
          font: boldFont,
          color: navy,
        });

        targetPage.drawImage(pngImage, {
          x: drawX,
          y: drawY,
          width: drawW,
          height: drawH,
        });

        if (signer?.signedAt) {
          const footerText = toSafePdfText(`Semnat: ${signer.signedAt}`, hasUnicodeFont);
          targetPage.drawText(fitSingleLineText(footerText, regularFont, 6, boxWidth - 10), {
            x: boxX + 5,
            y: boxY + 3,
            size: 6,
            font: regularFont,
            color: textMuted,
          });
        }
      } catch {
        // Fallback label if PNG fails to decode
      }
    } else if (options.showSignaturePlaceholders) {
      targetPage.drawRectangle({
        x: boxX,
        y: boxY,
        width: boxWidth,
        height: boxHeight,
        borderColor: slotColor,
        borderWidth: 1.2,
        borderDashArray: [4, 3],
        color: slotColor,
        opacity: 0.06,
      });

      targetPage.drawText(fitSingleLineText(positionedHeading, boldFont, 7.5, boxWidth - 12), {
        x: boxX + 6,
        y: boxY + boxHeight - 13,
        size: 7.5,
        font: boldFont,
        color: slotColor,
      });

      const hintText = toSafePdfText(
        signer?.isCurrentAgent ? "Semnătură agent" : "Loc semnătură electronică",
        hasUnicodeFont
      );
      targetPage.drawText(fitSingleLineText(hintText, regularFont, 6.5, boxWidth - 12), {
        x: boxX + 6,
        y: boxY + 6,
        size: 6.5,
        font: regularFont,
        color: textMuted,
      });
    }
  }

  // Compute deterministic SHA-256 integrity hash over canonical document content + signatures
  // (avoids calling pdfDoc.save() twice on subsetted Unicode fonts, which crashes CustomFontSubsetEmbedder)
  let computedHash = options.auditMeta?.documentHash || "";
  if (!computedHash) {
    const canonicalPayload = JSON.stringify({
      title: options.title || "",
      documentType: options.documentType || "",
      documentCode: options.documentCode || "",
      agencyName: options.agencyName || "",
      blocks,
      signatureFields: options.signatureFields || [],
      signers: (options.signers || []).map((s) => ({
        signerIndex: s.signerIndex,
        fullName: s.fullName || "",
        status: s.status || "pending",
        signedAt: s.signedAt || "",
        signedAtUtc: s.signedAtUtc || "",
        signatureDataUrl: s.signatureDataUrl || "",
      })),
    });
    computedHash = crypto.createHash("sha256").update(canonicalPayload, "utf8").digest("hex");
  }
  const shortHash = options.auditMeta?.shortHash || computedHash.slice(0, 12).toUpperCase();

  // Optional final page(s): „Anexă de Audit Electronic”
  if (options.includeAuditAnnex && options.auditMeta) {
    let annexPage = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
    let y = A4_HEIGHT - 54;

    const addAnnexContinuationPage = () => {
      annexPage = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
      y = A4_HEIGHT - 54;
      annexPage.drawRectangle({
        x: MARGIN_X,
        y: y - 18,
        width: CONTENT_WIDTH,
        height: 26,
        color: navy,
      });
      annexPage.drawRectangle({
        x: MARGIN_X,
        y: y - 20,
        width: CONTENT_WIDTH,
        height: 2,
        color: gold,
      });
      annexPage.drawText(
        toSafePdfText(
          `ANEXĂ DE AUDIT ELECTRONIC (CONTINUARE) — ${options.auditMeta?.contractCode || options.documentCode || ""}`,
          hasUnicodeFont
        ).slice(0, 82),
        {
          x: MARGIN_X + 12,
          y: y - 9,
          size: 9.5,
          font: boldFont,
          color: rgb(1, 1, 1),
        }
      );
      y -= 36;
    };

    const ensureAnnexSpace = (needed: number) => {
      if (y - needed < MARGIN_BOTTOM + 24) {
        addAnnexContinuationPage();
      }
    };

    // Header band
    annexPage.drawRectangle({
      x: MARGIN_X,
      y: y - 34,
      width: CONTENT_WIDTH,
      height: 44,
      color: navy,
    });
    annexPage.drawRectangle({
      x: MARGIN_X,
      y: y - 36,
      width: CONTENT_WIDTH,
      height: 2,
      color: gold,
    });

    annexPage.drawText(toSafePdfText("ANEXĂ DE AUDIT ELECTRONIC", hasUnicodeFont), {
      x: MARGIN_X + 14,
      y: y - 13,
      size: 13,
      font: boldFont,
      color: rgb(1, 1, 1),
    });
    annexPage.drawText(
      toSafePdfText(
        "Certificat tehnic de integritate, creare și trasabilitate a semnăturii electronice",
        hasUnicodeFont
      ),
      {
        x: MARGIN_X + 14,
        y: y - 27,
        size: 8.5,
        font: regularFont,
        color: rgb(226 / 255, 206 / 255, 178 / 255),
      }
    );

    y -= 56;

    // Document identification card
    const docCardHeight = 96;
    annexPage.drawRectangle({
      x: MARGIN_X,
      y: y - docCardHeight + 6,
      width: CONTENT_WIDTH,
      height: docCardHeight,
      borderColor: borderLight,
      borderWidth: 1,
      color: rgb(249 / 255, 250 / 255, 252 / 255),
    });

    const metaRows: Array<[string, string]> = [
      ["ID Contract:", options.auditMeta.contractCode || options.documentCode || "-"],
      ["Denumire Document:", options.title || "-"],
      ["Tip Document:", options.documentType || "-"],
      ["Cod Verificare:", shortHash],
      ["Amprentă SHA-256:", computedHash],
    ];

    let metaY = y - 11;
    for (const [label, val] of metaRows) {
      annexPage.drawText(toSafePdfText(label, hasUnicodeFont), {
        x: MARGIN_X + 12,
        y: metaY,
        size: 8,
        font: boldFont,
        color: navy,
      });
      annexPage.drawText(toSafePdfText(val, hasUnicodeFont).slice(0, 76), {
        x: MARGIN_X + 126,
        y: metaY,
        size: label.includes("SHA-256") ? 7.2 : 8,
        font: regularFont,
        color: textDark,
      });
      metaY -= 16.5;
    }

    y -= docCardHeight + 14;

    // Contract creation & system audit section
    const creator = options.auditMeta.creatorAudit;
    const creatorIdentityParts = [
      creator?.creatorName || "",
      creator?.creatorEmail ? `<${creator.creatorEmail}>` : "",
      creator?.creatorPhone ? `Tel: ${creator.creatorPhone}` : "",
    ].filter(Boolean);
    const creatorRoleAgencyParts = [
      creator?.creatorRole ? `Rol: ${creator.creatorRole}` : "",
      creator?.creatorUid ? `UID: ${creator.creatorUid}` : "",
      creator?.agencyName || options.agencyName ? `Agenție: ${creator?.agencyName || options.agencyName}` : "",
    ].filter(Boolean);
    const templateOriginText = [
      creator?.templateName || options.title || "",
      creator?.templateCode ? `(#${creator.templateCode})` : "",
    ]
      .filter(Boolean)
      .join(" ");
    const createdTimeText = creator?.createdAt || creator?.createdAtUtc
      ? `${creator?.createdAt || "-"} (Europe/Bucharest)  |  UTC: ${creator?.createdAtUtc || "-"}`
      : options.auditMeta.generatedAt || "-";
    const systemClientText = [creator?.platform, creator?.userAgent]
      .filter(Boolean)
      .join(" — ") || "Indisponibil";

    const creatorRows: Array<[string, string]> = [
      ["Creat de:", creatorIdentityParts.join("  |  ") || "Utilizator CRM"],
      ["Rol / ID / Agenție:", creatorRoleAgencyParts.join("  |  ") || options.agencyName || "-"],
      ["Șablon sursă:", templateOriginText || "-"],
      ["Data și ora creării:", createdTimeText],
      ["Adresă IP creare:", creator?.ipAddress || "Indisponibil"],
      ["Sistem / Browser:", systemClientText],
      ["Mediu sistem:", creator?.systemHost || "brokr. CRM"],
    ];

    annexPage.drawText(toSafePdfText("DATE CREARE CONTRACT ȘI INFORMAȚII SISTEM", hasUnicodeFont), {
      x: MARGIN_X,
      y,
      size: 10,
      font: boldFont,
      color: navy,
    });
    y -= 14;

    const creatorRowStep = 14.5;
    const creatorCardHeight = creatorRows.length * creatorRowStep + 14;
    ensureAnnexSpace(creatorCardHeight + 10);

    annexPage.drawRectangle({
      x: MARGIN_X,
      y: y - creatorCardHeight + 6,
      width: CONTENT_WIDTH,
      height: creatorCardHeight,
      borderColor: borderLight,
      borderWidth: 1,
      color: rgb(249 / 255, 250 / 255, 252 / 255),
    });

    let cy = y - 10;
    for (const [label, val] of creatorRows) {
      annexPage.drawText(toSafePdfText(label, hasUnicodeFont), {
        x: MARGIN_X + 12,
        y: cy,
        size: 7.5,
        font: boldFont,
        color: textMuted,
      });
      annexPage.drawText(toSafePdfText(val, hasUnicodeFont).slice(0, 78), {
        x: MARGIN_X + 134,
        y: cy,
        size: 7.5,
        font: regularFont,
        color: textDark,
      });
      cy -= creatorRowStep;
    }

    y -= creatorCardHeight + 16;

    ensureAnnexSpace(36);
    annexPage.drawText(toSafePdfText("ISTORIC ȘI DOVEZI TEHNICE SEMNATARI", hasUnicodeFont), {
      x: MARGIN_X,
      y,
      size: 10,
      font: boldFont,
      color: navy,
    });
    y -= 16;

    for (const entry of options.auditMeta.signers || []) {
      const cardHeight = 92;
      ensureAnnexSpace(cardHeight + 12);

      annexPage.drawRectangle({
        x: MARGIN_X,
        y: y - cardHeight + 8,
        width: CONTENT_WIDTH,
        height: cardHeight,
        borderColor: borderLight,
        borderWidth: 1,
        color: rgb(1, 1, 1),
      });

      const isSigned = entry.status === "signed";
      const statusBadgeColor = isSigned
        ? rgb(16 / 255, 130 / 255, 85 / 255)
        : rgb(180 / 255, 120 / 255, 20 / 255);

      annexPage.drawText(
        fitSingleLineText(
          toSafePdfText(
            `Semnatar ${entry.signerIndex} (${entry.label}) — ${formatSignerNameWithId(entry, "-", { includeLabel: false })}`,
            hasUnicodeFont
          ),
          boldFont,
          9.2,
          CONTENT_WIDTH - 104
        ),
        {
          x: MARGIN_X + 12,
          y: y - 10,
          size: 9.2,
          font: boldFont,
          color: navy,
        }
      );

      const statusText = toSafePdfText(isSigned ? "SEMNAT" : "ÎN AȘTEPTARE", hasUnicodeFont);
      const sw = boldFont.widthOfTextAtSize(statusText, 8);
      annexPage.drawText(statusText, {
        x: A4_WIDTH - MARGIN_X - 12 - sw,
        y: y - 10,
        size: 8,
        font: boldFont,
        color: statusBadgeColor,
      });

      const details: Array<[string, string]> = [
        [
          "Dată și oră (Local / UTC):",
          isSigned
            ? `${entry.signedAt || "-"}  |  UTC: ${entry.signedAtUtc || "-"}`
            : "Nesemnat încă",
        ],
        ["Adresă IP client:", isSigned ? entry.ipAddress || "Indisponibil" : "-"],
        ["Dispozitiv / User-Agent:", isSigned ? (entry.userAgent || "-").slice(0, 74) : "-"],
        [
          "Consimțământ legal:",
          isSigned
            ? "Confirmat: Am citit și sunt de acord cu termenii acestui contract"
            : "Neconfirmat",
        ],
      ];

      let dy = y - 27;
      for (const [k, v] of details) {
        annexPage.drawText(toSafePdfText(k, hasUnicodeFont), {
          x: MARGIN_X + 12,
          y: dy,
          size: 7.5,
          font: boldFont,
          color: textMuted,
        });
        annexPage.drawText(toSafePdfText(v, hasUnicodeFont), {
          x: MARGIN_X + 148,
          y: dy,
          size: 7.5,
          font: regularFont,
          color: textDark,
        });
        dy -= 14.5;
      }

      y -= cardHeight + 10;
    }

    // Legal footnote
    const footnote = toSafePdfText(
      "Document generat electronic. Amprenta criptografică SHA-256 garantează integritatea conținutului, a metadatelor de creare și a semnăturilor aplicate la momentul confirmării.",
      hasUnicodeFont
    );
    const footLines = wrapTextLines(footnote, regularFont, 7.5, CONTENT_WIDTH);
    let fy = 44;
    for (const fl of footLines) {
      annexPage.drawText(fl, {
        x: MARGIN_X,
        y: fy,
        size: 7.5,
        font: regularFont,
        color: textMuted,
      });
      fy -= 10;
    }
  }

  // Page numbering footer on all pages
  const allPages = pdfDoc.getPages();
  const totalPages = allPages.length;
  for (let i = 0; i < totalPages; i++) {
    const p = allPages[i];
    const pageLabel = toSafePdfText(`Pagina ${i + 1} din ${totalPages}`, hasUnicodeFont);
    const w = regularFont.widthOfTextAtSize(pageLabel, 8);
    p.drawText(pageLabel, {
      x: A4_WIDTH - MARGIN_X - w,
      y: 22,
      size: 8,
      font: regularFont,
      color: textMuted,
    });
  }

  const finalBytes = await pdfDoc.save();
  return {
    pdfBytes: finalBytes,
    pageCount: totalPages,
    contentPageCount,
    sha256: computedHash,
    shortHash,
  };
}
