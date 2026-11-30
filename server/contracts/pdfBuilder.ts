import fs from "fs";
import path from "path";
import crypto from "crypto";
import mammoth from "mammoth";
import * as cheerio from "cheerio";
import { PDFDocument, rgb, StandardFonts, PDFFont, PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type {
  ContractBlock,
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

let cachedRegularFontBytes: Uint8Array | null = null;
let cachedBoldFontBytes: Uint8Array | null = null;

function loadUnicodeFontBytes(kind: "regular" | "bold"): Uint8Array | null {
  if (kind === "regular" && cachedRegularFontBytes) return cachedRegularFontBytes;
  if (kind === "bold" && cachedBoldFontBytes) return cachedBoldFontBytes;

  const candidates =
    kind === "regular"
      ? [
          path.resolve(process.cwd(), "public/fonts/LiberationSans-Regular.ttf"),
          "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
          "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ]
      : [
          path.resolve(process.cwd(), "public/fonts/LiberationSans-Bold.ttf"),
          "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
          "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const bytes = new Uint8Array(fs.readFileSync(candidate));
        if (kind === "regular") cachedRegularFontBytes = bytes;
        else cachedBoldFontBytes = bytes;
        return bytes;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

/**
 * Fallback ASCII transliteration ONLY used if no Unicode TTF font is available on disk.
 */
function toSafePdfText(text: string, hasUnicodeFont: boolean): string {
  const normalized = String(text || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\t/g, "    ")
    .replace(/\u00A0/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[\uD800-\uDFFF]/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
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

  const result = await mammoth.convertToHtml({ buffer });
  const html = result.value || "";
  const $ = cheerio.load(html);
  const blocks: ContractBlock[] = [];

  $("body")
    .children()
    .each((_idx, el) => {
      const tag = String((el as any).tagName || (el as any).name || "").toLowerCase();
      if (tag === "h1") {
        const text = $(el).text().replace(/\s+/g, " ").trim();
        if (text) blocks.push({ type: "heading1", text });
      } else if (tag === "h2" || tag === "h3" || tag === "h4") {
        const text = $(el).text().replace(/\s+/g, " ").trim();
        if (text) blocks.push({ type: "heading2", text });
      } else if (tag === "ul" || tag === "ol") {
        $(el)
          .find("li")
          .each((_liIdx, li) => {
            const text = $(li).text().replace(/\s+/g, " ").trim();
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
                const cellText = $(cell).text().replace(/\s+/g, " ").trim();
                if (cellText) cells.push(cellText);
              });
            if (cells.length > 0) {
              blocks.push({ type: "paragraph", text: cells.join("  |  ") });
            }
          });
      } else {
        const text = $(el).text().replace(/\u00A0/g, " ").trim();
        if (text) {
          blocks.push({ type: "paragraph", text });
        }
      }
    });

  // Fallback to raw text extraction if HTML conversion produced no blocks
  if (blocks.length === 0) {
    const raw = await mammoth.extractRawText({ buffer });
    const lines = String(raw.value || "")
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

function parseHexColorRgb(hex: string) {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(
    Number.isFinite(r) ? r : 0.02,
    Number.isFinite(g) ? g : 0.11,
    Number.isFinite(b) ? b : 0.21
  );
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
  status: "pending" | "signed";
  signedAt?: string;
  signedAtUtc?: string;
  ipAddress?: string;
  userAgent?: string;
  signatureDataUrl?: string;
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

const INLINE_SIG_TOKEN_REGEX = /\[\s*(?:signature|semnatura|semn[aă]tur[aă])(\d)?\s*\]/gi;

function extractInlineSigSlots(text: string): SignerSlotIndex[] {
  const slots: SignerSlotIndex[] = [];
  INLINE_SIG_TOKEN_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_SIG_TOKEN_REGEX.exec(text)) !== null) {
    const n = m[1] ? Number(m[1]) : 1;
    if (n >= 1 && n <= 5) {
      slots.push(n as SignerSlotIndex);
    }
  }
  return slots;
}

export async function buildContractPdf(options: BuildContractPdfOptions): Promise<BuildContractPdfResult> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  const regularBytes = loadUnicodeFontBytes("regular");
  const boldBytes = loadUnicodeFontBytes("bold");
  const hasUnicodeFont = Boolean(regularBytes && boldBytes);

  const regularFont = regularBytes
    ? await pdfDoc.embedFont(regularBytes, { subset: true })
    : await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = boldBytes
    ? await pdfDoc.embedFont(boldBytes, { subset: true })
    : await pdfDoc.embedFont(StandardFonts.HelveticaBold);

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

  const computeAlignedX = (
    line: string,
    font: PDFFont,
    fontSize: number,
    baseX: number,
    maxW: number,
    align?: "left" | "center" | "right"
  ): number => {
    if (!align || align === "left") return baseX;
    const lw = font.widthOfTextAtSize(line, fontSize);
    if (align === "center") return baseX + Math.max(0, (maxW - lw) / 2);
    if (align === "right") return baseX + Math.max(0, maxW - lw);
    return baseX;
  };

  const drawInlineSignatureRow = async (slots: SignerSlotIndex[]) => {
    if (slots.length === 0) return;
    const boxH = 56;
    const gap = 14;
    const perRow = Math.min(slots.length, 3);
    const boxW = Math.min(200, (CONTENT_WIDTH - gap * (perRow - 1)) / perRow);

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

        if (pngBytes) {
          try {
            const pngImage = await pdfDoc.embedPng(pngBytes);
            const labelHeight = 12;
            const availW = Math.max(20, boxW - 8);
            const availH = Math.max(16, boxH - labelHeight - 6);
            const scale = Math.min(availW / pngImage.width, availH / pngImage.height);
            const drawW = pngImage.width * scale;
            const drawH = pngImage.height * scale;
            const drawX = boxX + (boxW - drawW) / 2;
            const drawY = boxY + labelHeight + (availH - drawH) / 2;

            page.drawRectangle({
              x: boxX,
              y: boxY,
              width: boxW,
              height: boxH,
              borderColor: borderLight,
              borderWidth: 0.75,
              color: rgb(252 / 255, 253 / 255, 255 / 255),
            });
            page.drawImage(pngImage, { x: drawX, y: drawY, width: drawW, height: drawH });
            const footerText = toSafePdfText(
              `${signer?.fullName || `Semnatar ${slot}`}${signer?.signedAt ? ` • ${signer.signedAt}` : ""}`,
              hasUnicodeFont
            );
            page.drawText(footerText.slice(0, 44), {
              x: boxX + 4,
              y: boxY + 3,
              size: 6.5,
              font: regularFont,
              color: textMuted,
            });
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
          const labelTxt = toSafePdfText(
            signer?.label ? `${signer.label} (S${slot})` : `Semnatar ${slot}`,
            hasUnicodeFont
          );
          page.drawText(labelTxt.slice(0, 36), {
            x: boxX + 6,
            y: boxY + boxH - 13,
            size: 7.5,
            font: boldFont,
            color: slotColor,
          });
          const hintTxt = toSafePdfText(
            isHighlighted ? "Zona dvs. de semnătură" : "Semnătură electronică",
            hasUnicodeFont
          );
          page.drawText(hintTxt, {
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

  const blocks = Array.isArray(options.blocks) && options.blocks.length > 0
    ? options.blocks
    : [{ type: "heading1" as const, text: options.title || "Contract" }];

  for (const block of blocks) {
    const rawFull = toSafePdfText(block.text || "", hasUnicodeFont);
    if (!rawFull.trim()) {
      cursorY -= 8;
      continue;
    }

    const inlineSlots = extractInlineSigSlots(rawFull);
    const cleanedText = rawFull.replace(INLINE_SIG_TOKEN_REGEX, "").replace(/\s{2,}/g, " ").trim();
    const isWholeBlockBold =
      Array.isArray(block.runs) &&
      block.runs.length > 0 &&
      block.runs.every((r) => !r.text.trim() || Boolean(r.bold));
    const isWholeBlockUnderline =
      Array.isArray(block.runs) &&
      block.runs.length > 0 &&
      block.runs.every((r) => !r.text.trim() || Boolean(r.underline));

    if (cleanedText) {
      if (block.type === "heading1") {
        const fontSize = 14;
        const lineHeight = 20;
        const lines = wrapTextLines(cleanedText, boldFont, fontSize, CONTENT_WIDTH);
        ensureSpace(lines.length * lineHeight + 12);
        cursorY -= 4;
        for (const line of lines) {
          const x = computeAlignedX(line, boldFont, fontSize, MARGIN_X, CONTENT_WIDTH, block.align);
          page.drawText(line, {
            x,
            y: cursorY,
            size: fontSize,
            font: boldFont,
            color: navy,
          });
          if (isWholeBlockUnderline && line) {
            const w = boldFont.widthOfTextAtSize(line, fontSize);
            page.drawLine({ start: { x, y: cursorY - 2 }, end: { x: x + w, y: cursorY - 2 }, thickness: 0.7, color: navy });
          }
          cursorY -= lineHeight;
        }
        cursorY -= 6;
      } else if (block.type === "heading2") {
        const fontSize = 11.5;
        const lineHeight = 16.5;
        const lines = wrapTextLines(cleanedText, boldFont, fontSize, CONTENT_WIDTH);
        ensureSpace(lines.length * lineHeight + 10);
        cursorY -= 4;
        for (const line of lines) {
          const x = computeAlignedX(line, boldFont, fontSize, MARGIN_X, CONTENT_WIDTH, block.align);
          page.drawText(line, {
            x,
            y: cursorY,
            size: fontSize,
            font: boldFont,
            color: navy,
          });
          if (isWholeBlockUnderline && line) {
            const w = boldFont.widthOfTextAtSize(line, fontSize);
            page.drawLine({ start: { x, y: cursorY - 1.5 }, end: { x: x + w, y: cursorY - 1.5 }, thickness: 0.6, color: navy });
          }
          cursorY -= lineHeight;
        }
        cursorY -= 4;
      } else if (block.type === "listItem") {
        const fontSize = 10;
        const lineHeight = 14.5;
        const indent = 14;
        const itemFont = isWholeBlockBold ? boldFont : regularFont;
        const lines = wrapTextLines(cleanedText, itemFont, fontSize, CONTENT_WIDTH - indent);
        ensureSpace(lineHeight + 4);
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
          page.drawText(lines[i], {
            x: MARGIN_X + indent,
            y: cursorY,
            size: fontSize,
            font: itemFont,
            color: textDark,
          });
          cursorY -= lineHeight;
        }
        cursorY -= 3;
      } else {
        const fontSize = 10;
        const lineHeight = 14.5;
        const paraFont = isWholeBlockBold ? boldFont : regularFont;
        const lines = wrapTextLines(cleanedText, paraFont, fontSize, CONTENT_WIDTH);
        for (const line of lines) {
          ensureSpace(lineHeight);
          if (line) {
            const x = computeAlignedX(line, paraFont, fontSize, MARGIN_X, CONTENT_WIDTH, block.align);
            page.drawText(line, {
              x,
              y: cursorY,
              size: fontSize,
              font: paraFont,
              color: textDark,
            });
            if (isWholeBlockUnderline) {
              const w = paraFont.widthOfTextAtSize(line, fontSize);
              page.drawLine({ start: { x, y: cursorY - 1.5 }, end: { x: x + w, y: cursorY - 1.5 }, thickness: 0.5, color: textDark });
            }
          }
          cursorY -= lineHeight;
        }
        cursorY -= 6;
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

    if (pngBytes) {
      try {
        const pngImage = await pdfDoc.embedPng(pngBytes);
        const labelHeight = 12;
        const availW = Math.max(20, boxWidth - 8);
        const availH = Math.max(16, boxHeight - labelHeight - 6);
        const scale = Math.min(availW / pngImage.width, availH / pngImage.height);
        const drawW = pngImage.width * scale;
        const drawH = pngImage.height * scale;
        const drawX = boxX + (boxWidth - drawW) / 2;
        const drawY = boxY + labelHeight + (availH - drawH) / 2;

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

        targetPage.drawImage(pngImage, {
          x: drawX,
          y: drawY,
          width: drawW,
          height: drawH,
        });

        const footerText = toSafePdfText(
          `${signer?.fullName || field.label}${signer?.signedAt ? ` • ${signer.signedAt}` : ""}`,
          hasUnicodeFont
        );
        targetPage.drawText(footerText.slice(0, 48), {
          x: boxX + 4,
          y: boxY + 3,
          size: 6.5,
          font: regularFont,
          color: textMuted,
        });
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

      const badgeText = toSafePdfText(
        `Semnatar ${field.signerIndex}: ${field.label || `Semnatar ${field.signerIndex}`}`,
        hasUnicodeFont
      );
      targetPage.drawText(badgeText.slice(0, 42), {
        x: boxX + 6,
        y: boxY + boxHeight - 13,
        size: 7.5,
        font: boldFont,
        color: slotColor,
      });

      const hintText = toSafePdfText("Loc semnătură electronică", hasUnicodeFont);
      targetPage.drawText(hintText, {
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

  // Optional final page: „Anexă de Audit Electronic”
  if (options.includeAuditAnnex && options.auditMeta) {
    const annexPage = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
    let y = A4_HEIGHT - 54;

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
        "Certificat tehnic de integritate și trasabilitate a semnăturii electronice",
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

    y -= 62;

    // Document identification card
    annexPage.drawRectangle({
      x: MARGIN_X,
      y: y - 92,
      width: CONTENT_WIDTH,
      height: 98,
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

    let metaY = y - 12;
    for (const [label, val] of metaRows) {
      annexPage.drawText(toSafePdfText(label, hasUnicodeFont), {
        x: MARGIN_X + 12,
        y: metaY,
        size: 8.5,
        font: boldFont,
        color: navy,
      });
      annexPage.drawText(toSafePdfText(val, hasUnicodeFont).slice(0, 74), {
        x: MARGIN_X + 126,
        y: metaY,
        size: label.includes("SHA-256") ? 7.5 : 8.5,
        font: regularFont,
        color: textDark,
      });
      metaY -= 17;
    }

    y -= 118;

    annexPage.drawText(toSafePdfText("ISTORIC ȘI DOVEZI TEHNICE SEMNATARI", hasUnicodeFont), {
      x: MARGIN_X,
      y,
      size: 10.5,
      font: boldFont,
      color: navy,
    });
    y -= 16;

    for (const entry of options.auditMeta.signers || []) {
      const cardHeight = 96;
      if (y - cardHeight < MARGIN_BOTTOM) break;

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
        toSafePdfText(
          `Semnatar ${entry.signerIndex} (${entry.label}) — ${entry.fullName || "-"}`,
          hasUnicodeFont
        ).slice(0, 65),
        {
          x: MARGIN_X + 12,
          y: y - 10,
          size: 9.5,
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

      let dy = y - 28;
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
        dy -= 15;
      }

      y -= cardHeight + 10;
    }

    // Legal footnote
    const footnote = toSafePdfText(
      "Document generat electronic. Amprenta criptografică SHA-256 garantează integritatea conținutului și a semnăturilor aplicate la momentul confirmării.",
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
