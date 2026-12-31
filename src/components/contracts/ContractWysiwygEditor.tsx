import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  ListOrdered,
  Undo2,
  Redo2,
  Plus,
  Minus,
  ChevronDown,
  Check,
  Table2,
  Trash2,
} from "lucide-react";
import {
  BRACKET_TOKEN_REGEX,
  CONTRACT_GLOBAL_PLACEHOLDER_FIELDS,
  formatBracketPlaceholder,
  formatSignaturePlaceholder,
  getPlaceholderFieldsForPersonType,
  parseSingleBracketToken,
  SIGNER_SLOT_COLORS,
  type ContractBlock,
  type ContractBlockRun,
  type ContractPersonType,
  type ContractTableCell,
  type ContractTableRow,
  type SignerSlotIndex,
} from "../../types/contracts";

export interface ContractWysiwygEditorProps {
  blocks: ContractBlock[];
  /** Increment when external blocks replace editor content (DOCX upload, edit template, reset) */
  syncKey: number;
  enabledSigners: SignerSlotIndex[];
  activeSignerSlot: SignerSlotIndex;
  signerPersonTypes: Record<SignerSlotIndex, ContractPersonType>;
  signer1IsCurrentAgent?: boolean;
  signerIsCurrentUser?: Record<SignerSlotIndex, boolean>;
  optionalVariables?: string[];
  onToggleVariableRequired?: (tokenKey: string, isRequired: boolean) => void;
  onToggleSigner1IsCurrentAgent?: (checked: boolean) => void;
  onToggleSignerIsCurrentUser?: (slot: SignerSlotIndex, checked: boolean) => void;
  onSelectSignerSlot: (slot: SignerSlotIndex) => void;
  onAddSignerSlot: () => void;
  onRemoveSignerSlot?: (slot: SignerSlotIndex) => void;
  onChangeSignerPersonType: (slot: SignerSlotIndex, personType: ContractPersonType) => void;
  onChangeBlocks: (blocks: ContractBlock[]) => void;
}

function sanitizeCleanText(str: string): string {
  return String(str || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    // Convert non-breaking & exotic Unicode spaces into normal ASCII spaces
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    // Strip zero-width chars, BOM, bidi controls, soft hyphens, and stray control chars
    .replace(/[\u200B-\u200F\u2028-\u202E\uFEFF\u00AD\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

function escapeHtml(str: string): string {
  return sanitizeCleanText(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\n/g, "<br>");
}

const INLINE_BRACKET_TAG_REGEX = new RegExp(BRACKET_TOKEN_REGEX.source, "g");

function formatTagWithRequiredAsterisk(rawText: string, isRequired: boolean): string {
  const m = rawText.match(/^(\[[a-zA-Z_]+[1-5])\*?(\])$/);
  if (!m) return rawText;
  return isRequired ? `${m[1]}*${m[2]}` : `${m[1]}${m[2]}`;
}

function buildTagSpanHtml(rawToken: string): string {
  const parsed = parseSingleBracketToken(rawToken);
  if (!parsed) return escapeHtml(rawToken);
  const color = SIGNER_SLOT_COLORS[parsed.signerIndex] || SIGNER_SLOT_COLORS[1];
  const safeKey = parsed.tokenKey.replace(/[^a-zA-Z0-9_]/g, "");
  return `<span data-contract-tag="${safeKey}" data-signer-slot="${parsed.signerIndex}" data-is-signature="${
    parsed.isSignature ? "true" : "false"
  }" data-tag-required="${parsed.isRequired ? "true" : "false"}" style="color:${color.hex};border-radius:3px;">${escapeHtml(rawToken)}</span>`;
}

function escapeHtmlWithInlineTags(str: string): string {
  const clean = sanitizeCleanText(str);
  if (!clean) return "";
  INLINE_BRACKET_TAG_REGEX.lastIndex = 0;
  let lastIndex = 0;
  let out = "";
  let match: RegExpExecArray | null;
  while ((match = INLINE_BRACKET_TAG_REGEX.exec(clean)) !== null) {
    if (match.index > lastIndex) {
      out += escapeHtml(clean.slice(lastIndex, match.index));
    }
    out += buildTagSpanHtml(match[0]);
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < clean.length) {
    out += escapeHtml(clean.slice(lastIndex));
  }
  return out;
}

function createTagSpanElement(rawToken: string): HTMLSpanElement | null {
  const parsed = parseSingleBracketToken(rawToken);
  if (!parsed) return null;
  const color = SIGNER_SLOT_COLORS[parsed.signerIndex] || SIGNER_SLOT_COLORS[1];
  const span = document.createElement("span");
  span.setAttribute("data-contract-tag", parsed.tokenKey);
  span.setAttribute("data-signer-slot", String(parsed.signerIndex));
  span.setAttribute("data-is-signature", parsed.isSignature ? "true" : "false");
  span.setAttribute("data-tag-required", parsed.isRequired ? "true" : "false");
  span.style.color = color.hex;
  span.style.borderRadius = "3px";
  span.textContent = rawToken;
  return span;
}

function findEnclosingBlockElement(node: Node | null, root: HTMLElement): HTMLElement {
  const blockTags = new Set(["p", "div", "h1", "h2", "h3", "h4", "li", "td", "th"]);
  let curr: Node | null = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentNode || null;
  while (curr && curr !== root) {
    if (curr.nodeType === Node.ELEMENT_NODE && blockTags.has((curr as HTMLElement).tagName.toLowerCase())) {
      return curr as HTMLElement;
    }
    curr = curr.parentNode;
  }
  return root;
}

function getCharOffsetInContainer(container: HTMLElement, targetNode: Node, targetOffset: number): number {
  const range = document.createRange();
  range.selectNodeContents(container);
  try {
    range.setEnd(targetNode, targetOffset);
    return range.toString().length;
  } catch {
    return 0;
  }
}

function resolveCharOffsetInContainer(
  container: HTMLElement,
  charOffset: number
): { node: Node; offset: number } | null {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let remaining = Math.max(0, charOffset);
  let lastText: Text | null = null;
  let current = walker.nextNode() as Text | null;
  while (current) {
    lastText = current;
    const len = current.data.length;
    if (remaining <= len) {
      return { node: current, offset: remaining };
    }
    remaining -= len;
    current = walker.nextNode() as Text | null;
  }
  if (lastText) {
    return { node: lastText, offset: lastText.data.length };
  }
  return { node: container, offset: container.childNodes.length };
}

function textContainsValidBracketTag(text: string): boolean {
  if (!text.includes("[") || !text.includes("]")) return false;
  INLINE_BRACKET_TAG_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = INLINE_BRACKET_TAG_REGEX.exec(text)) !== null) {
    if (parseSingleBracketToken(match[0])) {
      return true;
    }
  }
  return false;
}

function collectPlainTextNodesToWrap(root: HTMLElement): Text[] {
  const result: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let tNode = walker.nextNode() as Text | null;
  while (tNode) {
    const insideTag = Boolean(tNode.parentElement?.closest("span[data-contract-tag]"));
    if (!insideTag && textContainsValidBracketTag(tNode.data)) {
      result.push(tNode);
    }
    tNode = walker.nextNode() as Text | null;
  }
  return result;
}

function collectFragmentedParentsWithValidTags(root: HTMLElement): Set<Node> {
  const parents = new Set<Node>();
  const inspectContainer = (container: Node) => {
    if (
      container.nodeType === Node.ELEMENT_NODE &&
      (container as HTMLElement).hasAttribute("data-contract-tag")
    ) {
      return;
    }
    let runCount = 0;
    let runText = "";
    const flushRun = () => {
      if (runCount >= 2 && textContainsValidBracketTag(runText)) {
        parents.add(container);
      }
      runCount = 0;
      runText = "";
    };
    const children = Array.from(container.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.TEXT_NODE) {
        runCount += 1;
        runText += child.textContent || "";
      } else {
        flushRun();
        if (child.nodeType === Node.ELEMENT_NODE) {
          inspectContainer(child);
        }
      }
    }
    flushRun();
  };
  inspectContainer(root);
  return parents;
}

function syncInlineTagsInDom(root: HTMLElement): boolean {
  // 1. Check if any existing tag span is invalid/changed, or any plain text (including split sibling text nodes) contains a valid tag
  const existingSpans = Array.from(root.querySelectorAll("span[data-contract-tag]")) as HTMLSpanElement[];
  const invalidOrChangedSpans: HTMLSpanElement[] = [];
  for (const span of existingSpans) {
    const raw = span.textContent || "";
    const parsed = parseSingleBracketToken(raw);
    const prevKey = span.getAttribute("data-contract-tag") || "";
    const prevSlot = span.getAttribute("data-signer-slot") || "";
    const prevSig = span.getAttribute("data-is-signature") || "";
    const prevReq = span.getAttribute("data-tag-required") || "";
    if (
      !parsed ||
      parsed.tokenKey !== prevKey ||
      String(parsed.signerIndex) !== prevSlot ||
      String(parsed.isSignature) !== prevSig ||
      String(Boolean(parsed.isRequired)) !== prevReq ||
      span.children.length > 0
    ) {
      invalidOrChangedSpans.push(span);
    }
  }

  const fragmentedParents = collectFragmentedParentsWithValidTags(root);
  const initialPlainTextNodes = collectPlainTextNodesToWrap(root);

  if (
    invalidOrChangedSpans.length === 0 &&
    fragmentedParents.size === 0 &&
    initialPlainTextNodes.length === 0
  ) {
    return false;
  }

  // Save caret position relative to nearest enclosing block
  const sel = window.getSelection();
  let savedCaret: { block: HTMLElement; start: number; end: number } | null = null;
  if (sel && sel.rangeCount > 0 && root.contains(sel.anchorNode)) {
    const range = sel.getRangeAt(0);
    const block = findEnclosingBlockElement(range.startContainer, root);
    if (block.contains(range.endContainer)) {
      savedCaret = {
        block,
        start: getCharOffsetInContainer(block, range.startContainer, range.startOffset),
        end: getCharOffsetInContainer(block, range.endContainer, range.endOffset),
      };
    }
  }

  // Update valid changed spans in-place; unwrap invalid spans back into plain text
  const parentsToNormalize = new Set<Node>(fragmentedParents);
  for (const span of invalidOrChangedSpans) {
    if (!span.isConnected) continue;
    const raw = span.textContent || "";
    const parsed = parseSingleBracketToken(raw);
    if (parsed && span.children.length === 0) {
      const color = SIGNER_SLOT_COLORS[parsed.signerIndex] || SIGNER_SLOT_COLORS[1];
      span.setAttribute("data-contract-tag", parsed.tokenKey);
      span.setAttribute("data-signer-slot", String(parsed.signerIndex));
      span.setAttribute("data-is-signature", parsed.isSignature ? "true" : "false");
      span.setAttribute("data-tag-required", parsed.isRequired ? "true" : "false");
      span.style.color = color.hex;
    } else {
      const parent = span.parentNode;
      if (parent) {
        const textReplacement = document.createTextNode(raw);
        parent.replaceChild(textReplacement, span);
        parentsToNormalize.add(parent);
      }
    }
  }

  // Merge adjacent sibling plain text nodes so manually completed tags across split nodes are recognized
  for (const parent of parentsToNormalize) {
    if (parent.isConnected) {
      parent.normalize();
    }
  }

  // Wrap valid exact bracket tags inside plain text nodes
  const textNodesToWrap = collectPlainTextNodesToWrap(root);
  for (const textNode of textNodesToWrap) {
    if (!textNode.isConnected) continue;
    const parent = textNode.parentNode;
    if (!parent) continue;

    const text = textNode.data;
    INLINE_BRACKET_TAG_REGEX.lastIndex = 0;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    const frag = document.createDocumentFragment();
    let wrappedAny = false;

    while ((match = INLINE_BRACKET_TAG_REGEX.exec(text)) !== null) {
      const span = createTagSpanElement(match[0]);
      if (!span) continue;
      wrappedAny = true;
      if (match.index > lastIndex) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      frag.appendChild(span);
      lastIndex = match.index + match[0].length;
    }

    if (wrappedAny) {
      if (lastIndex < text.length) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex)));
      }
      parent.replaceChild(frag, textNode);
    }
  }

  // Restore exact caret position
  if (savedCaret && sel && savedCaret.block.isConnected) {
    const startPos = resolveCharOffsetInContainer(savedCaret.block, savedCaret.start);
    const endPos = resolveCharOffsetInContainer(savedCaret.block, savedCaret.end);
    if (startPos && endPos) {
      try {
        const nextRange = document.createRange();
        nextRange.setStart(startPos.node, startPos.offset);
        nextRange.setEnd(endPos.node, endPos.offset);
        sel.removeAllRanges();
        sel.addRange(nextRange);
      } catch {
        // Ignore if DOM shifted unexpectedly
      }
    }
  }

  return true;
}

function renderRunsHtml(block: ContractBlock): string {
  if (Array.isArray(block.runs) && block.runs.length > 0) {
    return block.runs
      .map((run) => {
        let content = escapeHtmlWithInlineTags(run.text || "");
        if (!content) return "";
        if (run.underline) content = `<u>${content}</u>`;
        if (run.italic) content = `<em>${content}</em>`;
        if (run.bold) content = `<strong>${content}</strong>`;
        return content;
      })
      .join("");
  }
  return escapeHtmlWithInlineTags(block.text || "");
}

function renderCellRunsHtml(cell: ContractTableCell): string {
  if (Array.isArray(cell.runs) && cell.runs.length > 0) {
    return cell.runs
      .map((run) => {
        let content = escapeHtmlWithInlineTags(run.text || "");
        if (!content) return "";
        if (run.underline) content = `<u>${content}</u>`;
        if (run.italic) content = `<em>${content}</em>`;
        if (run.bold) content = `<strong>${content}</strong>`;
        return content;
      })
      .join("");
  }
  return escapeHtmlWithInlineTags(cell.text || "");
}

function blocksToEditorHtml(blocks: ContractBlock[]): string {
  if (!blocks || blocks.length === 0) {
    return "<p><br></p>";
  }
  const parts: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      parts.push("</ul>");
      inList = false;
    }
  };

  for (const block of blocks) {
    if (block.type === "table" && block.tableData && Array.isArray(block.tableData.rows)) {
      closeList();
      const borderedAttr = block.tableData.bordered ? "true" : "false";
      const rowsHtml = block.tableData.rows
        .map((row) => {
          const cellsHtml = (row.cells || [])
            .map((cell) => {
              const inner = renderCellRunsHtml(cell) || "<br>";
              const alignAttr =
                cell.align && cell.align !== "left" ? ` style="text-align:${cell.align}"` : "";
              return `<td${alignAttr}>${inner}</td>`;
            })
            .join("");
          return `<tr>${cellsHtml}</tr>`;
        })
        .join("");
      parts.push(`<table data-bordered="${borderedAttr}"><tbody>${rowsHtml}</tbody></table>`);
      continue;
    }

    const inner = renderRunsHtml(block) || "<br>";
    const alignAttr =
      block.align && block.align !== "left" ? ` style="text-align:${block.align}"` : "";

    if (block.type === "listItem") {
      if (!inList) {
        parts.push("<ul>");
        inList = true;
      }
      parts.push(`<li${alignAttr}>${inner}</li>`);
    } else {
      closeList();
      if (block.type === "heading1") {
        parts.push(`<h1${alignAttr}>${inner}</h1>`);
      } else if (block.type === "heading2") {
        parts.push(`<h2${alignAttr}>${inner}</h2>`);
      } else {
        parts.push(`<p${alignAttr}>${inner}</p>`);
      }
    }
  }
  closeList();
  return parts.join("");
}

function mergeAdjacentRuns(runs: ContractBlockRun[]): ContractBlockRun[] {
  const merged: ContractBlockRun[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Boolean(prev.bold) === Boolean(run.bold) &&
      Boolean(prev.italic) === Boolean(run.italic) &&
      Boolean(prev.underline) === Boolean(run.underline)
    ) {
      prev.text += run.text;
    } else {
      merged.push({ ...run });
    }
  }
  return merged;
}

function extractRunsFromNode(
  node: Node,
  inherited: { bold?: boolean; italic?: boolean; underline?: boolean } = {}
): ContractBlockRun[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = sanitizeCleanText(node.textContent || "");
    if (!text) return [];
    return [
      {
        text,
        ...(inherited.bold ? { bold: true } : {}),
        ...(inherited.italic ? { italic: true } : {}),
        ...(inherited.underline ? { underline: true } : {}),
      },
    ];
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === "br") return [{ text: "\n" }];

  const style = el.style;
  const nextStyle = {
    bold:
      inherited.bold ||
      tag === "b" ||
      tag === "strong" ||
      style.fontWeight === "bold" ||
      Number(style.fontWeight) >= 600,
    italic: inherited.italic || tag === "i" || tag === "em" || style.fontStyle === "italic",
    underline:
      inherited.underline ||
      tag === "u" ||
      (style.textDecoration && style.textDecoration.includes("underline")),
  };

  const runs: ContractBlockRun[] = [];
  const childList = Array.from(el.childNodes);
  for (let i = 0; i < childList.length; i++) {
    const child = childList[i];
    // Ignore browser sentinel trailing <br> at the end of a block element
    if (
      child.nodeType === Node.ELEMENT_NODE &&
      (child as HTMLElement).tagName.toLowerCase() === "br" &&
      i === childList.length - 1
    ) {
      continue;
    }
    runs.push(...extractRunsFromNode(child, nextStyle));
  }
  return mergeAdjacentRuns(runs);
}

function getAlignFromElement(el: HTMLElement): "left" | "center" | "right" {
  const ta = (el.style?.textAlign || el.getAttribute("align") || "").toLowerCase();
  if (ta === "center") return "center";
  if (ta === "right") return "right";
  return "left";
}

function domToContractBlocks(root: HTMLElement): ContractBlock[] {
  const blocks: ContractBlock[] = [];

  const pushElementBlock = (
    el: HTMLElement,
    type: ContractBlock["type"],
    prefix = ""
  ) => {
    const rawRuns = extractRunsFromNode(el);
    const align = getAlignFromElement(el);
    const rawText = sanitizeCleanText(`${prefix}${rawRuns.map((r) => r.text).join("")}`);

    // Preserve intentional empty lines (e.g. <p><br></p>) as exact 1-line empty blocks
    if (!rawText.replace(/\n/g, "").trim()) {
      blocks.push({ type: "paragraph", text: "", align });
      return;
    }

    const hasInlineStyle = rawRuns.some((r) => r.bold || r.italic || r.underline);
    const normalizedRuns = mergeAdjacentRuns(
      prefix ? [{ text: prefix }, ...rawRuns] : rawRuns
    );

    blocks.push({
      type,
      text: rawText,
      align,
      ...(hasInlineStyle ? { runs: normalizedRuns } : {}),
    });
  };

  const extractCellData = (cellEl: HTMLElement): ContractTableCell => {
    const align = getAlignFromElement(cellEl);
    const childBlocks = Array.from(cellEl.childNodes);
    const cellRuns: ContractBlockRun[] = [];
    const blockTags = new Set(["p", "div", "h1", "h2", "h3", "h4", "li"]);

    let hasEmittedLine = false;
    for (let i = 0; i < childBlocks.length; i++) {
      const node = childBlocks[i];
      if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = (node as HTMLElement).tagName.toLowerCase();
        if (tag === "br" && i === childBlocks.length - 1 && !hasEmittedLine) {
          continue;
        }
        if (blockTags.has(tag)) {
          if (hasEmittedLine) {
            cellRuns.push({ text: "\n" });
          }
          const subRuns = extractRunsFromNode(node);
          cellRuns.push(...subRuns);
          hasEmittedLine = true;
          continue;
        }
      }
      const subRuns = extractRunsFromNode(node);
      if (subRuns.length > 0) {
        cellRuns.push(...subRuns);
        hasEmittedLine = true;
      }
    }

    const normalizedRuns = mergeAdjacentRuns(cellRuns);
    const rawText = sanitizeCleanText(normalizedRuns.map((r) => r.text).join("")).replace(/\n+$/, "");
    const hasInlineStyle = normalizedRuns.some((r) => r.bold || r.italic || r.underline);

    return {
      text: rawText,
      align,
      ...(hasInlineStyle && rawText ? { runs: normalizedRuns } : {}),
    };
  };

  const pushTableBlock = (tableEl: HTMLTableElement) => {
    const bordered = tableEl.getAttribute("data-bordered") !== "false";
    const trList = Array.from(tableEl.querySelectorAll("tr"));
    const rows: ContractTableRow[] = [];
    for (const tr of trList) {
      const tdList = Array.from(tr.children).filter((c) => {
        const t = c.tagName.toLowerCase();
        return t === "td" || t === "th";
      }) as HTMLElement[];
      if (tdList.length === 0) continue;
      rows.push({
        cells: tdList.map((td) => extractCellData(td)),
      });
    }
    if (rows.length === 0) return;

    const combinedText = rows
      .map((r) => r.cells.map((c) => c.text).join(" | "))
      .join("\n");

    blocks.push({
      type: "table",
      text: combinedText,
      align: "left",
      tableData: {
        bordered,
        rows,
      },
    });
  };

  const walk = (parent: HTMLElement) => {
    parent.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = sanitizeCleanText(child.textContent || "");
        if (text.trim()) {
          blocks.push({ type: "paragraph", text, align: "left" });
        }
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;

      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();

      if (tag === "table") {
        pushTableBlock(el as HTMLTableElement);
      } else if (tag === "br") {
        blocks.push({ type: "paragraph", text: "", align: "left" });
      } else if (tag === "h1") {
        pushElementBlock(el, "heading1");
      } else if (tag === "h2" || tag === "h3" || tag === "h4") {
        pushElementBlock(el, "heading2");
      } else if (tag === "ul") {
        el.querySelectorAll(":scope > li").forEach((li) => {
          pushElementBlock(li as HTMLElement, "listItem");
        });
      } else if (tag === "ol") {
        let idx = 1;
        el.querySelectorAll(":scope > li").forEach((li) => {
          pushElementBlock(li as HTMLElement, "paragraph", `${idx}. `);
          idx += 1;
        });
      } else if (tag === "li") {
        pushElementBlock(el, "listItem");
      } else if (tag === "p" || tag === "div" || tag === "blockquote") {
        const hasBlockChild = Array.from(el.children).some((c) =>
          ["p", "div", "h1", "h2", "h3", "ul", "ol", "table"].includes(c.tagName.toLowerCase())
        );
        if (hasBlockChild) {
          walk(el);
        } else {
          pushElementBlock(el, "paragraph");
        }
      } else {
        pushElementBlock(el, "paragraph");
      }
    });
  };

  walk(root);

  // Strip ghost trailing empty blocks (never strip table blocks)
  while (
    blocks.length > 0 &&
    blocks[blocks.length - 1].type !== "table" &&
    blocks[blocks.length - 1].text === ""
  ) {
    blocks.pop();
  }
  return blocks;
}

export const ContractWysiwygEditor: React.FC<ContractWysiwygEditorProps> = ({
  blocks,
  syncKey,
  enabledSigners,
  activeSignerSlot,
  signerPersonTypes,
  optionalVariables = [],
  onToggleVariableRequired,
  onSelectSignerSlot,
  onAddSignerSlot,
  onRemoveSignerSlot,
  onChangeSignerPersonType,
  onChangeBlocks,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const paperCanvasRef = useRef<HTMLDivElement | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const activeTagElRef = useRef<HTMLSpanElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const activeCellRef = useRef<HTMLTableCellElement | null>(null);
  const tableMenuRef = useRef<HTMLDivElement | null>(null);
  const signerSlotBarRef = useRef<HTMLDivElement | null>(null);

  const [showTableMenu, setShowTableMenu] = useState(false);
  const [openPersonTypeMenuSlot, setOpenPersonTypeMenuSlot] =
    useState<SignerSlotIndex | null>(null);
  const [newTableRows, setNewTableRows] = useState(2);
  const [newTableCols, setNewTableCols] = useState(2);
  const [newTableBordered, setNewTableBordered] = useState(true);
  const [activeTableInfo, setActiveTableInfo] = useState<{
    rows: number;
    cols: number;
    bordered: boolean;
  } | null>(null);
  const [activeTagPopup, setActiveTagPopup] = useState<{
    tokenKey: string;
    signerSlot: SignerSlotIndex;
    isSignature: boolean;
    isRequired: boolean;
    top: number;
    left: number;
  } | null>(null);

  const currentPersonType: ContractPersonType =
    signerPersonTypes[activeSignerSlot] || "fizica";
  const activeSignatureToken = formatSignaturePlaceholder(activeSignerSlot, false);

  const groupedFields = useMemo(() => {
    const defs = [
      ...getPlaceholderFieldsForPersonType(currentPersonType),
      ...CONTRACT_GLOBAL_PLACEHOLDER_FIELDS,
    ];
    const groups: Array<{ group: string; fields: typeof defs }> = [];
    for (const def of defs) {
      let existing = groups.find((g) => g.group === def.group);
      if (!existing) {
        existing = { group: def.group, fields: [] };
        groups.push(existing);
      }
      existing.fields.push(def);
    }
    return groups;
  }, [currentPersonType]);

  const flatFields = useMemo(
    () => groupedFields.flatMap((section) => section.fields),
    [groupedFields]
  );

  useEffect(() => {
    if (openPersonTypeMenuSlot === null) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        signerSlotBarRef.current &&
        !signerSlotBarRef.current.contains(event.target as Node)
      ) {
        setOpenPersonTypeMenuSlot(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenPersonTypeMenuSlot(null);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openPersonTypeMenuSlot]);

  const clearActiveTagHighlight = () => {
    if (activeTagElRef.current) {
      activeTagElRef.current.style.backgroundColor = "";
      activeTagElRef.current.style.boxShadow = "";
      activeTagElRef.current.removeAttribute("data-active-tag");
      activeTagElRef.current = null;
    }
    setActiveTagPopup(null);
  };

  const findAncestorTagSpan = (node: Node | null): HTMLSpanElement | null => {
    if (!node || !editorRef.current) return null;
    let curr: Node | null = node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode;
    while (curr && curr !== editorRef.current) {
      if (
        curr.nodeType === Node.ELEMENT_NODE &&
        (curr as HTMLElement).hasAttribute("data-contract-tag")
      ) {
        return curr as HTMLSpanElement;
      }
      curr = curr.parentNode;
    }
    return null;
  };

  const syncActiveTagFromRange = (range: Range | null) => {
    if (!range || !editorRef.current || !editorRef.current.contains(range.startContainer)) {
      clearActiveTagHighlight();
      return;
    }
    const tagSpan = findAncestorTagSpan(range.startContainer);
    if (!tagSpan) {
      clearActiveTagHighlight();
      return;
    }

    const tokenKey = tagSpan.getAttribute("data-contract-tag") || "";
    const slotNum = Number(tagSpan.getAttribute("data-signer-slot") || "1");
    const signerSlot = (slotNum >= 1 && slotNum <= 5 ? slotNum : 1) as SignerSlotIndex;
    const isSignature = tagSpan.getAttribute("data-is-signature") === "true";
    const parsedLive = parseSingleBracketToken(tagSpan.textContent || "");
    const isRequired = parsedLive
      ? Boolean(parsedLive.isRequired)
      : tagSpan.getAttribute("data-tag-required") === "true";
    const color = SIGNER_SLOT_COLORS[signerSlot] || SIGNER_SLOT_COLORS[1];

    if (activeTagElRef.current && activeTagElRef.current !== tagSpan) {
      activeTagElRef.current.style.backgroundColor = "";
      activeTagElRef.current.style.boxShadow = "";
      activeTagElRef.current.removeAttribute("data-active-tag");
    }

    tagSpan.style.backgroundColor = color.bg15;
    tagSpan.style.boxShadow = `0 0 0 2px ${color.bg15}`;
    tagSpan.setAttribute("data-active-tag", "true");
    activeTagElRef.current = tagSpan;

    const paperEl = paperCanvasRef.current;
    if (paperEl) {
      const tagRect = tagSpan.getBoundingClientRect();
      const paperRect = paperEl.getBoundingClientRect();
      const rawLeft = tagRect.left - paperRect.left + tagRect.width / 2;
      const clampedLeft = Math.max(92, Math.min(paperRect.width - 92, rawLeft));
      const top = tagRect.top - paperRect.top;
      setActiveTagPopup({
        tokenKey,
        signerSlot,
        isSignature,
        isRequired,
        top,
        left: clampedLeft,
      });
    }
  };

  const handleToggleActiveTagRequired = (checked: boolean) => {
    const activeSpan = activeTagElRef.current;
    const popup = activeTagPopup;
    if (!activeSpan || !popup || !editorRef.current || !editorRef.current.contains(activeSpan)) {
      return;
    }

    const matchingSpans = Array.from(
      editorRef.current.querySelectorAll("span[data-contract-tag]")
    ).filter(
      (el) =>
        (el.getAttribute("data-contract-tag") || "").toLowerCase() ===
        popup.tokenKey.toLowerCase()
    ) as HTMLSpanElement[];

    const spansToUpdate = matchingSpans.length > 0 ? matchingSpans : [activeSpan];
    for (const span of spansToUpdate) {
      const nextText = formatTagWithRequiredAsterisk(span.textContent || "", checked);
      if (span.textContent !== nextText) {
        span.textContent = nextText;
      }
      span.setAttribute("data-tag-required", checked ? "true" : "false");
    }

    const paperEl = paperCanvasRef.current;
    if (paperEl) {
      const tagRect = activeSpan.getBoundingClientRect();
      const paperRect = paperEl.getBoundingClientRect();
      const rawLeft = tagRect.left - paperRect.left + tagRect.width / 2;
      const clampedLeft = Math.max(92, Math.min(paperRect.width - 92, rawLeft));
      const top = tagRect.top - paperRect.top;
      setActiveTagPopup({
        ...popup,
        isRequired: checked,
        top,
        left: clampedLeft,
      });
    } else {
      setActiveTagPopup({
        ...popup,
        isRequired: checked,
      });
    }

    const textNode = activeSpan.firstChild;
    if (textNode && textNode.nodeType === Node.TEXT_NODE) {
      const len = (textNode as Text).data.length;
      const r = document.createRange();
      r.setStart(textNode, Math.max(1, len - 1));
      r.collapse(true);
      savedRangeRef.current = r;
    }

    onToggleVariableRequired?.(popup.tokenKey, checked);
    emitBlocksFromEditor();
  };

  // Load blocks into contentEditable ONLY when external syncKey changes
  useEffect(() => {
    if (!editorRef.current) return;
    editorRef.current.innerHTML = blocksToEditorHtml(blocks);
    activeCellRef.current = null;
    setActiveTableInfo(null);
    clearActiveTagHighlight();
  }, [syncKey]);

  // Dismiss active tag highlight & bubble when clicking outside editor + bubble
  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (showTableMenu && tableMenuRef.current && target && !tableMenuRef.current.contains(target)) {
        setShowTableMenu(false);
      }
      if (
        activeTagElRef.current &&
        target &&
        !editorRef.current?.contains(target) &&
        !bubbleRef.current?.contains(target)
      ) {
        clearActiveTagHighlight();
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [showTableMenu]);

  // Keep active tag highlight & bubble synced on arrow-key / programmatic selection changes
  useEffect(() => {
    const onSelectionChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !editorRef.current) return;
      const range = sel.getRangeAt(0);
      if (editorRef.current.contains(range.commonAncestorContainer)) {
        savedRangeRef.current = range.cloneRange();
        syncActiveTagFromRange(range);
      }
    };
    document.addEventListener("selectionchange", onSelectionChange);
    return () => document.removeEventListener("selectionchange", onSelectionChange);
  }, []);

  // Ensure Enter always creates clean <p> elements instead of inconsistent <div>/<br>
  useEffect(() => {
    try {
      document.execCommand("defaultParagraphSeparator", false, "p");
    } catch {
      // Ignore if unsupported
    }
  }, []);

  const emitBlocksFromEditor = () => {
    if (!editorRef.current) return;
    const next = domToContractBlocks(editorRef.current);
    onChangeBlocks(next);
  };

  const findAncestorCell = (node: Node | null): HTMLTableCellElement | null => {
    if (!node || !editorRef.current) return null;
    let curr: Node | null = node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode;
    while (curr && curr !== editorRef.current) {
      if (curr.nodeType === Node.ELEMENT_NODE) {
        const tag = (curr as HTMLElement).tagName.toLowerCase();
        if (tag === "td" || tag === "th") {
          return curr as HTMLTableCellElement;
        }
      }
      curr = curr.parentNode;
    }
    return null;
  };

  const syncActiveTableInfoFromCell = (cell: HTMLTableCellElement | null) => {
    activeCellRef.current = cell;
    if (!cell) {
      setActiveTableInfo(null);
      return;
    }
    const table = cell.closest("table");
    if (!table || !editorRef.current?.contains(table)) {
      activeCellRef.current = null;
      setActiveTableInfo(null);
      return;
    }
    const rowCount = table.rows.length;
    const colCount = table.rows[0]?.cells.length || 0;
    const bordered = table.getAttribute("data-bordered") !== "false";
    setActiveTableInfo({ rows: rowCount, cols: colCount, bordered });
  };

  const focusCell = (cell: HTMLTableCellElement) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    const range = document.createRange();
    range.selectNodeContents(cell);
    range.collapse(true);
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }
    savedRangeRef.current = range.cloneRange();
    syncActiveTableInfoFromCell(cell);
  };

  const saveSelection = () => {
    if (activeTagElRef.current && !activeTagElRef.current.isConnected) {
      clearActiveTagHighlight();
    }
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !editorRef.current) return;
    const range = sel.getRangeAt(0);
    if (editorRef.current.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
      syncActiveTableInfoFromCell(findAncestorCell(range.startContainer));
      syncActiveTagFromRange(range);
    }
  };

  const restoreSelection = () => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    if (savedRangeRef.current) {
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(savedRangeRef.current);
      }
    }
  };

  const runCommand = (command: string, value?: string) => {
    restoreSelection();
    document.execCommand(command, false, value);
    if (editorRef.current) {
      syncInlineTagsInDom(editorRef.current);
    }
    saveSelection();
    emitBlocksFromEditor();
  };

  const handleInsertTable = () => {
    if (!editorRef.current) return;
    const rows = Math.max(1, Math.min(20, newTableRows));
    const cols = Math.max(1, Math.min(8, newTableCols));

    const table = document.createElement("table");
    table.setAttribute("data-bordered", newTableBordered ? "true" : "false");
    const tbody = document.createElement("tbody");
    let firstCell: HTMLTableCellElement | null = null;

    for (let r = 0; r < rows; r++) {
      const tr = document.createElement("tr");
      for (let c = 0; c < cols; c++) {
        const td = document.createElement("td");
        td.innerHTML = "<br>";
        if (!firstCell) firstCell = td;
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    const trailingP = document.createElement("p");
    trailingP.innerHTML = "<br>";

    // Insert cleanly at top-level block boundary right after the current cursor block
    const range = savedRangeRef.current;
    let anchorBlock: ChildNode | null = null;
    if (range && editorRef.current.contains(range.startContainer)) {
      let node: Node | null = range.startContainer;
      while (node && node.parentNode !== editorRef.current) {
        node = node.parentNode;
      }
      if (node && node.parentNode === editorRef.current) {
        anchorBlock = node as ChildNode;
      }
    }

    if (anchorBlock && anchorBlock.nextSibling) {
      editorRef.current.insertBefore(table, anchorBlock.nextSibling);
      editorRef.current.insertBefore(trailingP, table.nextSibling);
    } else {
      editorRef.current.appendChild(table);
      editorRef.current.appendChild(trailingP);
    }

    setShowTableMenu(false);
    if (firstCell) {
      focusCell(firstCell);
    }
    emitBlocksFromEditor();
  };

  const getActiveTableContext = () => {
    const cell = activeCellRef.current;
    if (!cell || !editorRef.current?.contains(cell)) return null;
    const row = cell.closest("tr") as HTMLTableRowElement | null;
    const table = cell.closest("table") as HTMLTableElement | null;
    if (!row || !table || !editorRef.current.contains(table)) return null;
    const rowIndex = Array.from(table.rows).indexOf(row);
    const colIndex = Array.from(row.cells).indexOf(cell);
    return { cell, row, table, rowIndex, colIndex };
  };

  const handleAddTableRow = () => {
    const ctx = getActiveTableContext();
    if (!ctx || ctx.table.rows.length >= 20) return;
    const colCount = Math.max(1, ctx.table.rows[0]?.cells.length || ctx.row.cells.length);
    const newRow = ctx.table.insertRow(ctx.rowIndex + 1);
    for (let c = 0; c < colCount; c++) {
      const td = newRow.insertCell(c);
      td.innerHTML = "<br>";
    }
    const targetCell = newRow.cells[Math.min(ctx.colIndex, colCount - 1)] || newRow.cells[0];
    if (targetCell) focusCell(targetCell);
    emitBlocksFromEditor();
  };

  const handleRemoveTableRow = () => {
    const ctx = getActiveTableContext();
    if (!ctx) return;
    if (ctx.table.rows.length <= 1) {
      ctx.table.remove();
      syncActiveTableInfoFromCell(null);
      emitBlocksFromEditor();
      return;
    }
    ctx.table.deleteRow(ctx.rowIndex);
    const nextRow = ctx.table.rows[Math.min(ctx.rowIndex, ctx.table.rows.length - 1)];
    const nextCell = nextRow?.cells[Math.min(ctx.colIndex, nextRow.cells.length - 1)] || null;
    if (nextCell) focusCell(nextCell);
    else syncActiveTableInfoFromCell(null);
    emitBlocksFromEditor();
  };

  const handleAddTableColumn = () => {
    const ctx = getActiveTableContext();
    if (!ctx) return;
    const currentCols = ctx.table.rows[0]?.cells.length || 1;
    if (currentCols >= 8) return;
    const insertAt = ctx.colIndex + 1;
    let targetCell: HTMLTableCellElement | null = null;
    Array.from(ctx.table.rows).forEach((tr, rIdx) => {
      const td = tr.insertCell(Math.min(insertAt, tr.cells.length));
      td.innerHTML = "<br>";
      if (rIdx === ctx.rowIndex) targetCell = td;
    });
    if (targetCell) focusCell(targetCell);
    emitBlocksFromEditor();
  };

  const handleRemoveTableColumn = () => {
    const ctx = getActiveTableContext();
    if (!ctx) return;
    const currentCols = ctx.table.rows[0]?.cells.length || 1;
    if (currentCols <= 1) {
      ctx.table.remove();
      syncActiveTableInfoFromCell(null);
      emitBlocksFromEditor();
      return;
    }
    Array.from(ctx.table.rows).forEach((tr) => {
      if (ctx.colIndex < tr.cells.length) {
        tr.deleteCell(ctx.colIndex);
      }
    });
    const nextRow = ctx.table.rows[ctx.rowIndex];
    const nextCell =
      nextRow?.cells[Math.min(ctx.colIndex, Math.max(0, nextRow.cells.length - 1))] || null;
    if (nextCell) focusCell(nextCell);
    else syncActiveTableInfoFromCell(null);
    emitBlocksFromEditor();
  };

  const handleToggleTableBorders = () => {
    const ctx = getActiveTableContext();
    if (!ctx) return;
    const nextBordered = ctx.table.getAttribute("data-bordered") === "false";
    ctx.table.setAttribute("data-bordered", nextBordered ? "true" : "false");
    syncActiveTableInfoFromCell(ctx.cell);
    emitBlocksFromEditor();
  };

  const handleDeleteTable = () => {
    const ctx = getActiveTableContext();
    if (!ctx) return;
    ctx.table.remove();
    syncActiveTableInfoFromCell(null);
    emitBlocksFromEditor();
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab") {
      const ctx = getActiveTableContext();
      if (ctx) {
        e.preventDefault();
        const allCells = Array.from(ctx.table.querySelectorAll("td, th")) as HTMLTableCellElement[];
        const idx = allCells.indexOf(ctx.cell);
        if (idx >= 0) {
          const nextIdx = e.shiftKey ? idx - 1 : idx + 1;
          if (nextIdx >= 0 && nextIdx < allCells.length) {
            focusCell(allCells[nextIdx]);
          }
        }
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const raw = e.clipboardData.getData("text/plain") || "";
    const clean = sanitizeCleanText(raw);
    if (!clean) return;

    const lines = clean.split("\n");
    if (lines.length === 1 || activeCellRef.current) {
      document.execCommand("insertText", false, clean);
    } else {
      const html = lines
        .map((line) => (line ? `<p>${escapeHtmlWithInlineTags(line)}</p>` : "<p><br></p>"))
        .join("");
      document.execCommand("insertHTML", false, html);
    }
    if (editorRef.current) {
      syncInlineTagsInDom(editorRef.current);
    }
    saveSelection();
    emitBlocksFromEditor();
  };

  const insertTokenAtCursor = (token: string) => {
    if (!editorRef.current) return;
    restoreSelection();
    const sel = window.getSelection();
    const tagNode: Node = createTagSpanElement(token) || document.createTextNode(token);
    if (sel && sel.rangeCount > 0 && editorRef.current.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      // If cursor is currently inside an existing tag span, insert after that span rather than nesting
      const existingTag = findAncestorTagSpan(range.startContainer);
      if (existingTag && existingTag.parentNode) {
        existingTag.parentNode.insertBefore(tagNode, existingTag.nextSibling);
      } else {
        range.insertNode(tagNode);
      }
      const nextRange = document.createRange();
      nextRange.setStartAfter(tagNode);
      nextRange.setEndAfter(tagNode);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      savedRangeRef.current = nextRange.cloneRange();
      syncActiveTagFromRange(nextRange);
    } else {
      const p = document.createElement("p");
      p.appendChild(tagNode);
      editorRef.current.appendChild(p);
    }
    emitBlocksFromEditor();
  };

  const palette = SIGNER_SLOT_COLORS[activeSignerSlot] || SIGNER_SLOT_COLORS[1];
  const toolbarBtnClass =
    "h-[40px] sm:h-7 px-2 rounded text-gray-600 hover:text-brand-navy hover:bg-gray-200/70 transition-colors flex items-center justify-center gap-1 text-[13px] sm:text-[11px] font-semibold cursor-pointer";

  return (
    <div className="flex flex-col">
      {/* Top WYSIWYG Formatting Toolbar */}
      <div className="px-3 py-2 border-b border-gray-200 bg-gray-50/90 flex flex-wrap items-center gap-1">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("formatBlock", "H1")}
          title="Titlu 1"
          className={toolbarBtnClass}
        >
          H1
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("formatBlock", "H2")}
          title="Titlu 2"
          className={toolbarBtnClass}
        >
          H2
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("formatBlock", "P")}
          title="Paragraf"
          className={toolbarBtnClass}
        >
          P
        </button>

        <span className="w-px h-4 bg-gray-200 mx-1" />

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("bold")}
          title="Bold"
          className={toolbarBtnClass}
        >
          <Bold size={13} />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("italic")}
          title="Italic"
          className={toolbarBtnClass}
        >
          <Italic size={13} />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("underline")}
          title="Subliniat"
          className={toolbarBtnClass}
        >
          <Underline size={13} />
        </button>

        <span className="w-px h-4 bg-gray-200 mx-1" />

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("justifyLeft")}
          title="Aliniere stânga"
          className={toolbarBtnClass}
        >
          <AlignLeft size={13} />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("justifyCenter")}
          title="Centrat"
          className={toolbarBtnClass}
        >
          <AlignCenter size={13} />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("justifyRight")}
          title="Aliniere dreapta"
          className={toolbarBtnClass}
        >
          <AlignRight size={13} />
        </button>

        <span className="w-px h-4 bg-gray-200 mx-1" />

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("insertUnorderedList")}
          title="Listă cu puncte"
          className={toolbarBtnClass}
        >
          <List size={13} />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("insertOrderedList")}
          title="Listă numerotată"
          className={toolbarBtnClass}
        >
          <ListOrdered size={13} />
        </button>

        <span className="w-px h-4 bg-gray-200 mx-1" />

        {/* Insert Table Dropdown */}
        <div ref={tableMenuRef} className="relative">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setShowTableMenu((v) => !v)}
            title="Inserează tabel"
            className={`${toolbarBtnClass} ${
              showTableMenu ? "bg-gray-200/80 text-brand-navy" : ""
            }`}
          >
            <Table2 size={13} />
            <span>Tabel</span>
            <ChevronDown size={11} className="text-gray-400" />
          </button>

          {showTableMenu && (
            <div className="absolute left-0 top-full mt-1.5 z-40 w-64 rounded-lg border border-gray-200 bg-white shadow-lg p-3 space-y-3">
              <div className="text-[13px] sm:text-[11px] font-semibold text-brand-navy">Inserează tabel</div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <span className="block text-[12px] sm:text-[10px] font-medium text-gray-500">Rânduri</span>
                  <div className="flex items-center justify-between h-[40px] sm:h-7 rounded-md border border-gray-200 bg-gray-50 px-1">
                    <button
                      type="button"
                      onClick={() => setNewTableRows((r) => Math.max(1, r - 1))}
                      disabled={newTableRows <= 1}
                      className="w-5 h-5 rounded flex items-center justify-center text-gray-600 hover:bg-gray-200 disabled:opacity-40 cursor-pointer"
                    >
                      <Minus size={11} />
                    </button>
                    <span className="text-[13px] sm:text-xs font-semibold text-gray-900 tabular-nums">
                      {newTableRows}
                    </span>
                    <button
                      type="button"
                      onClick={() => setNewTableRows((r) => Math.min(20, r + 1))}
                      disabled={newTableRows >= 20}
                      className="w-5 h-5 rounded flex items-center justify-center text-gray-600 hover:bg-gray-200 disabled:opacity-40 cursor-pointer"
                    >
                      <Plus size={11} />
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="block text-[12px] sm:text-[10px] font-medium text-gray-500">Coloane</span>
                  <div className="flex items-center justify-between h-[40px] sm:h-7 rounded-md border border-gray-200 bg-gray-50 px-1">
                    <button
                      type="button"
                      onClick={() => setNewTableCols((c) => Math.max(1, c - 1))}
                      disabled={newTableCols <= 1}
                      className="w-5 h-5 rounded flex items-center justify-center text-gray-600 hover:bg-gray-200 disabled:opacity-40 cursor-pointer"
                    >
                      <Minus size={11} />
                    </button>
                    <span className="text-[13px] sm:text-xs font-semibold text-gray-900 tabular-nums">
                      {newTableCols}
                    </span>
                    <button
                      type="button"
                      onClick={() => setNewTableCols((c) => Math.min(8, c + 1))}
                      disabled={newTableCols >= 8}
                      className="w-5 h-5 rounded flex items-center justify-center text-gray-600 hover:bg-gray-200 disabled:opacity-40 cursor-pointer"
                    >
                      <Plus size={11} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <span className="block text-[12px] sm:text-[10px] font-medium text-gray-500">Borduri tabel</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setNewTableBordered(true)}
                    className={`h-[40px] sm:h-7 rounded-md text-[13px] sm:text-[11px] font-medium border transition-colors cursor-pointer ${
                      newTableBordered
                        ? "bg-brand-navy text-white border-brand-navy"
                        : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    Cu borduri
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewTableBordered(false)}
                    className={`h-[40px] sm:h-7 rounded-md text-[13px] sm:text-[11px] font-medium border transition-colors cursor-pointer ${
                      !newTableBordered
                        ? "bg-brand-navy text-white border-brand-navy"
                        : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    Fără borduri
                  </button>
                </div>
              </div>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleInsertTable}
                className="w-full h-[44px] sm:h-8 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus size={13} className="text-brand-gold" />
                <span>Inserează tabel</span>
              </button>
            </div>
          )}
        </div>

        {/* Contextual Controls when cursor is inside a Table */}
        {activeTableInfo && (
          <>
            <span className="w-px h-4 bg-gray-200 mx-1" />
            <div className="flex flex-wrap items-center gap-1 px-1.5 py-0.5 rounded-md bg-brand-navy/5 border border-brand-navy/15">
              <span className="text-[12px] sm:text-[10px] font-semibold text-brand-navy px-1 tabular-nums">
                {activeTableInfo.rows}×{activeTableInfo.cols}
              </span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleAddTableRow}
                disabled={activeTableInfo.rows >= 20}
                title="Adaugă rând"
                className="h-6 px-1.5 rounded text-[12px] sm:text-[10px] font-semibold text-brand-navy hover:bg-white disabled:opacity-40 transition-colors cursor-pointer"
              >
                + Rând
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleRemoveTableRow}
                title="Elimină rândul curent"
                className="h-6 px-1.5 rounded text-[12px] sm:text-[10px] font-semibold text-gray-600 hover:text-red-600 hover:bg-white transition-colors cursor-pointer"
              >
                − Rând
              </button>
              <span className="w-px h-3.5 bg-gray-300/80" />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleAddTableColumn}
                disabled={activeTableInfo.cols >= 8}
                title="Adaugă coloană"
                className="h-6 px-1.5 rounded text-[12px] sm:text-[10px] font-semibold text-brand-navy hover:bg-white disabled:opacity-40 transition-colors cursor-pointer"
              >
                + Col
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleRemoveTableColumn}
                title="Elimină coloana curentă"
                className="h-6 px-1.5 rounded text-[12px] sm:text-[10px] font-semibold text-gray-600 hover:text-red-600 hover:bg-white transition-colors cursor-pointer"
              >
                − Col
              </button>
              <span className="w-px h-3.5 bg-gray-300/80" />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleToggleTableBorders}
                title="Comută bordurile tabelului"
                className="h-6 px-1.5 rounded text-[12px] sm:text-[10px] font-semibold text-[#8B6B3F] hover:bg-white transition-colors cursor-pointer"
              >
                {activeTableInfo.bordered ? "Cu borduri" : "Fără borduri"}
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleDeleteTable}
                title="Șterge tabelul"
                className="h-6 w-6 rounded flex items-center justify-center text-gray-500 hover:text-red-600 hover:bg-white transition-colors cursor-pointer"
              >
                <Trash2 size={11} />
              </button>
            </div>
          </>
        )}

        <span className="w-px h-4 bg-gray-200 mx-1" />

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("undo")}
          title="Anulează"
          className={toolbarBtnClass}
        >
          <Undo2 size={13} />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("redo")}
          title="Refă"
          className={toolbarBtnClass}
        >
          <Redo2 size={13} />
        </button>
      </div>

      {/* Placeholders Bar: Person Slot Split Buttons + Tags Paragraph */}
      <div className="px-3.5 py-2.5 border-b border-gray-200 bg-white space-y-2.5">
        <div
          ref={signerSlotBarRef}
          className="flex flex-wrap items-center gap-1.5"
        >
          {enabledSigners.map((slot) => {
            const p = SIGNER_SLOT_COLORS[slot];
            const active = slot === activeSignerSlot;
            const slotPersonType: ContractPersonType =
              signerPersonTypes[slot] || "fizica";
            const isMenuOpen = openPersonTypeMenuSlot === slot;
            const slotButtonTitle =
              slotPersonType === "juridica"
                ? `Persoană juridică ${slot}`
                : `Persoană fizică ${slot}`;
            const canRemoveSlot = slot > 1 && Boolean(onRemoveSignerSlot);

            return (
              <div key={slot} className="relative inline-flex items-stretch">
                <button
                  type="button"
                  onClick={() => {
                    onSelectSignerSlot(slot);
                    setOpenPersonTypeMenuSlot(null);
                  }}
                  className={`h-[40px] sm:h-7 px-2.5 rounded-l-md text-[13px] sm:text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? p.badge
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  {slotButtonTitle}
                </button>
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={isMenuOpen}
                  aria-label={`Opțiuni pentru ${slotButtonTitle}`}
                  title={slotButtonTitle}
                  onClick={() => {
                    setOpenPersonTypeMenuSlot((prev) =>
                      prev === slot ? null : slot
                    );
                  }}
                  className={`h-[40px] sm:h-7 px-1.5 rounded-r-md border-l flex items-center justify-center transition-colors cursor-pointer ${
                    active
                      ? `${p.badge} border-white/25 hover:opacity-90`
                      : "bg-gray-100 text-gray-600 border-gray-300/80 hover:bg-gray-200"
                  }`}
                >
                  <ChevronDown
                    size={12}
                    className={`transition-transform ${
                      isMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {isMenuOpen && (
                  <div
                    role="menu"
                    aria-label={`Selectează tip persoană pentru ${slotButtonTitle}`}
                    className="absolute left-0 top-full mt-1 z-40 min-w-[176px] rounded-md border border-gray-200 bg-white py-1 shadow-lg"
                  >
                    {(
                      [
                        { value: "fizica", label: "Persoană fizică" },
                        { value: "juridica", label: "Persoană juridică" },
                      ] as const
                    ).map((option) => {
                      const isSelected = slotPersonType === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSelected}
                          onClick={() => {
                            onChangeSignerPersonType(slot, option.value);
                            onSelectSignerSlot(slot);
                            setOpenPersonTypeMenuSlot(null);
                          }}
                          className={`w-full px-2.5 py-1.5 text-left text-[13px] sm:text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-brand-gold/10 text-brand-navy font-medium"
                              : "text-gray-700 hover:bg-gray-50"
                          }`}
                        >
                          <span>{option.label}</span>
                          {isSelected && (
                            <Check size={12} className="text-brand-navy shrink-0" />
                          )}
                        </button>
                      );
                    })}

                    <div className="my-1 border-t border-gray-200" role="separator" />

                    <button
                      type="button"
                      role="menuitem"
                      disabled={!canRemoveSlot}
                      title={
                        slot === 1
                          ? "Persoana 1 nu poate fi ștearsă"
                          : "Șterge persoana"
                      }
                      onClick={() => {
                        if (!canRemoveSlot) return;
                        setOpenPersonTypeMenuSlot(null);
                        onRemoveSignerSlot?.(slot);
                      }}
                      className={`w-full px-2.5 py-1.5 text-left text-[13px] sm:text-[12px] flex items-center gap-2 transition-colors ${
                        canRemoveSlot
                          ? "text-red-600 hover:bg-red-50 cursor-pointer"
                          : "text-gray-300 cursor-not-allowed"
                      }`}
                    >
                      <Trash2 size={12} className="shrink-0" />
                      <span>Șterge persoana</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {enabledSigners.length < 5 && (
            <button
              type="button"
              onClick={onAddSignerSlot}
              title="Adaugă persoană"
              className="h-[40px] sm:h-7 px-2 rounded-md border border-dashed border-gray-300 hover:border-brand-gold text-gray-500 hover:text-brand-navy text-[13px] sm:text-[11px] font-medium flex items-center gap-0.5 transition-colors cursor-pointer"
            >
              <Plus size={12} />
            </button>
          )}
        </div>

        {/* Available contact, property, and signature tags in one continuous paragraph */}
        <div className="flex flex-wrap items-center gap-1">
          {flatFields.map((field) => {
            const token = formatBracketPlaceholder(field.key, activeSignerSlot);
            return (
              <button
                key={token}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertTokenAtCursor(token)}
                title={`Inserează ${token} (${field.label})`}
                className={`px-2 py-0.5 rounded border font-sans font-normal text-[14px] sm:text-[12px] transition-colors cursor-pointer flex items-center bg-gray-50 hover:bg-brand-gold/10 border-gray-200 hover:border-brand-gold/60 ${palette.text}`}
              >
                {token}
              </button>
            );
          })}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insertTokenAtCursor(activeSignatureToken)}
            title={`Inserează ${activeSignatureToken} (Semnătură Persoana ${activeSignerSlot})`}
            className={`px-2 py-0.5 rounded border font-sans font-normal text-[14px] sm:text-[12px] transition-colors cursor-pointer flex items-center bg-gray-50 hover:bg-brand-gold/10 border-gray-200 hover:border-brand-gold/60 ${palette.text}`}
          >
            {activeSignatureToken}
          </button>
        </div>
      </div>

      {/* Editable A4 Paper Canvas — matched 1:1 to A4 PDF proportions (1pt = 1.3333px) */}
      <div className="p-5 bg-gray-100/70 min-h-[500px] max-h-[720px] overflow-y-auto">
        <div
          ref={paperCanvasRef}
          className="relative max-w-[794px] mx-auto bg-white border border-gray-200 rounded-lg shadow-xs px-[67px] py-[64px] min-h-[520px]"
        >
          {/* Floating Top Bubble when cursor is inside a fillable placeholder tag */}
          {activeTagPopup && !activeTagPopup.isSignature && (
            <div
              ref={bubbleRef}
              onMouseDown={(e) => e.stopPropagation()}
              style={{
                top: activeTagPopup.top,
                left: activeTagPopup.left,
                transform: "translate(-50%, calc(-100% - 8px))",
              }}
              className="absolute z-30 bg-white border border-gray-200 shadow-lg rounded-lg px-3 py-1.5 flex items-center"
            >
              <label className="flex items-center gap-2 text-[13px] sm:text-xs font-medium text-brand-navy cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={activeTagPopup.isRequired}
                  onChange={(e) => {
                    handleToggleActiveTagRequired(e.target.checked);
                  }}
                  style={{
                    accentColor: (
                      SIGNER_SLOT_COLORS[activeTagPopup.signerSlot] || SIGNER_SLOT_COLORS[1]
                    ).hex,
                  }}
                  className="h-3.5 w-3.5 rounded border-gray-300 cursor-pointer"
                />
                <span>Câmp obligatoriu</span>
              </label>
              <span
                aria-hidden="true"
                className="absolute left-1/2 -bottom-[5px] -translate-x-1/2 w-2.5 h-2.5 bg-white border-r border-b border-gray-200 rotate-45"
              />
            </div>
          )}

          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onFocus={() => {
              try {
                document.execCommand("defaultParagraphSeparator", false, "p");
              } catch {
                // Ignore
              }
            }}
            onPaste={handlePaste}
            onKeyDown={handleEditorKeyDown}
            onInput={() => {
              if (editorRef.current) {
                syncInlineTagsInDom(editorRef.current);
              }
              saveSelection();
              emitBlocksFromEditor();
            }}
            onKeyUp={saveSelection}
            onMouseUp={saveSelection}
            onClick={saveSelection}
            onBlur={(e) => {
              const nextTarget = e.relatedTarget as Node | null;
              if (nextTarget && bubbleRef.current?.contains(nextTarget)) {
                emitBlocksFromEditor();
                return;
              }
              saveSelection();
              emitBlocksFromEditor();
            }}
            data-placeholder="Scrie sau editează textul contractului aici..."
            className="outline-none font-sans text-[15px] sm:text-[13.333px] leading-[18.667px] text-[#181C24] break-words [&_p]:m-0 [&_p]:p-0 [&_p]:min-h-[18.667px] [&_div]:m-0 [&_div]:p-0 [&_div]:min-h-[18.667px] [&_h1]:m-0 [&_h1]:p-0 [&_h1]:text-[18.667px] [&_h1]:leading-[26.133px] [&_h1]:font-bold [&_h1]:text-brand-navy [&_h2]:m-0 [&_h2]:p-0 [&_h2]:text-[15.333px] [&_h2]:leading-[21.467px] [&_h2]:font-bold [&_h2]:text-brand-navy [&_ul]:m-0 [&_ul]:p-0 [&_ul]:list-disc [&_ul]:pl-[19px] [&_ol]:m-0 [&_ol]:p-0 [&_ol]:list-decimal [&_ol]:pl-[19px] [&_li]:m-0 [&_li]:p-0 [&_li]:leading-[18.667px] [&_table]:w-full [&_table]:table-fixed [&_table]:border-collapse [&_table]:my-1.5 [&_td]:align-top [&_td]:px-2 [&_td]:py-1.5 [&_td]:min-h-[26px] [&_td]:break-words [&_table[data-bordered='true']_td]:border [&_table[data-bordered='true']_td]:border-slate-300 [&_table[data-bordered='false']_td]:border [&_table[data-bordered='false']_td]:border-dashed [&_table[data-bordered='false']_td]:border-slate-200/90 empty:before:content-[attr(data-placeholder)] empty:before:text-gray-300"
          />
        </div>
      </div>
    </div>
  );
};
