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
  PenTool,
  Plus,
  Minus,
  ChevronDown,
  Table2,
  Trash2,
} from "lucide-react";
import {
  CONTRACT_GLOBAL_PLACEHOLDER_FIELDS,
  formatBracketPlaceholder,
  formatSignaturePlaceholder,
  getPlaceholderFieldsForPersonType,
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
  onToggleSigner1IsCurrentAgent?: (checked: boolean) => void;
  onSelectSignerSlot: (slot: SignerSlotIndex) => void;
  onAddSignerSlot: () => void;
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

function renderRunsHtml(block: ContractBlock): string {
  if (Array.isArray(block.runs) && block.runs.length > 0) {
    return block.runs
      .map((run) => {
        let content = escapeHtml(run.text || "");
        if (!content) return "";
        if (run.underline) content = `<u>${content}</u>`;
        if (run.italic) content = `<em>${content}</em>`;
        if (run.bold) content = `<strong>${content}</strong>`;
        return content;
      })
      .join("");
  }
  return escapeHtml(block.text || "");
}

function renderCellRunsHtml(cell: ContractTableCell): string {
  if (Array.isArray(cell.runs) && cell.runs.length > 0) {
    return cell.runs
      .map((run) => {
        let content = escapeHtml(run.text || "");
        if (!content) return "";
        if (run.underline) content = `<u>${content}</u>`;
        if (run.italic) content = `<em>${content}</em>`;
        if (run.bold) content = `<strong>${content}</strong>`;
        return content;
      })
      .join("");
  }
  return escapeHtml(cell.text || "");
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
  signer1IsCurrentAgent = false,
  onToggleSigner1IsCurrentAgent,
  onSelectSignerSlot,
  onAddSignerSlot,
  onChangeSignerPersonType,
  onChangeBlocks,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const activeCellRef = useRef<HTMLTableCellElement | null>(null);
  const tableMenuRef = useRef<HTMLDivElement | null>(null);

  const [showTableMenu, setShowTableMenu] = useState(false);
  const [newTableRows, setNewTableRows] = useState(2);
  const [newTableCols, setNewTableCols] = useState(2);
  const [newTableBordered, setNewTableBordered] = useState(true);
  const [activeTableInfo, setActiveTableInfo] = useState<{
    rows: number;
    cols: number;
    bordered: boolean;
  } | null>(null);

  const currentPersonType: ContractPersonType =
    signerPersonTypes[activeSignerSlot] || "fizica";
  const isActiveCurrentAgent = activeSignerSlot === 1 && signer1IsCurrentAgent;
  const activeSignatureToken = formatSignaturePlaceholder(
    activeSignerSlot,
    isActiveCurrentAgent
  );

  const groupedFields = useMemo(() => {
    const defs = isActiveCurrentAgent
      ? [...CONTRACT_GLOBAL_PLACEHOLDER_FIELDS]
      : [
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
  }, [currentPersonType, isActiveCurrentAgent]);

  // Load blocks into contentEditable ONLY when external syncKey changes
  useEffect(() => {
    if (!editorRef.current) return;
    editorRef.current.innerHTML = blocksToEditorHtml(blocks);
    activeCellRef.current = null;
    setActiveTableInfo(null);
  }, [syncKey]);

  // Close insert-table popover on outside click
  useEffect(() => {
    if (!showTableMenu) return;
    const onDocMouseDown = (e: MouseEvent) => {
      if (tableMenuRef.current && !tableMenuRef.current.contains(e.target as Node)) {
        setShowTableMenu(false);
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [showTableMenu]);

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
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !editorRef.current) return;
    const range = sel.getRangeAt(0);
    if (editorRef.current.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
      syncActiveTableInfoFromCell(findAncestorCell(range.startContainer));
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
        .map((line) => (line ? `<p>${escapeHtml(line)}</p>` : "<p><br></p>"))
        .join("");
      document.execCommand("insertHTML", false, html);
    }
    saveSelection();
    emitBlocksFromEditor();
  };

  const insertTokenAtCursor = (token: string) => {
    if (!editorRef.current) return;
    restoreSelection();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      const textNode = document.createTextNode(token);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.setEndAfter(textNode);
      sel.removeAllRanges();
      sel.addRange(range);
      savedRangeRef.current = range.cloneRange();
    } else {
      const p = document.createElement("p");
      p.textContent = token;
      editorRef.current.appendChild(p);
    }
    emitBlocksFromEditor();
  };

  const palette = SIGNER_SLOT_COLORS[activeSignerSlot] || SIGNER_SLOT_COLORS[1];
  const toolbarBtnClass =
    "h-7 px-2 rounded text-gray-600 hover:text-[#051D35] hover:bg-gray-200/70 transition-colors flex items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer";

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
              showTableMenu ? "bg-gray-200/80 text-[#051D35]" : ""
            }`}
          >
            <Table2 size={13} />
            <span>Tabel</span>
            <ChevronDown size={11} className="text-gray-400" />
          </button>

          {showTableMenu && (
            <div className="absolute left-0 top-full mt-1.5 z-40 w-64 rounded-lg border border-gray-200 bg-white shadow-lg p-3 space-y-3">
              <div className="text-[11px] font-semibold text-[#051D35]">Inserează tabel</div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <span className="block text-[10px] font-medium text-gray-500">Rânduri</span>
                  <div className="flex items-center justify-between h-7 rounded-md border border-gray-200 bg-gray-50 px-1">
                    <button
                      type="button"
                      onClick={() => setNewTableRows((r) => Math.max(1, r - 1))}
                      disabled={newTableRows <= 1}
                      className="w-5 h-5 rounded flex items-center justify-center text-gray-600 hover:bg-gray-200 disabled:opacity-40 cursor-pointer"
                    >
                      <Minus size={11} />
                    </button>
                    <span className="text-xs font-semibold text-gray-900 tabular-nums">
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
                  <span className="block text-[10px] font-medium text-gray-500">Coloane</span>
                  <div className="flex items-center justify-between h-7 rounded-md border border-gray-200 bg-gray-50 px-1">
                    <button
                      type="button"
                      onClick={() => setNewTableCols((c) => Math.max(1, c - 1))}
                      disabled={newTableCols <= 1}
                      className="w-5 h-5 rounded flex items-center justify-center text-gray-600 hover:bg-gray-200 disabled:opacity-40 cursor-pointer"
                    >
                      <Minus size={11} />
                    </button>
                    <span className="text-xs font-semibold text-gray-900 tabular-nums">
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
                <span className="block text-[10px] font-medium text-gray-500">Borduri tabel</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setNewTableBordered(true)}
                    className={`h-7 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                      newTableBordered
                        ? "bg-[#051D35] text-white border-[#051D35]"
                        : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    Cu borduri
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewTableBordered(false)}
                    className={`h-7 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                      !newTableBordered
                        ? "bg-[#051D35] text-white border-[#051D35]"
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
                className="w-full h-8 rounded-md bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus size={13} className="text-[#BE9662]" />
                <span>Inserează tabel</span>
              </button>
            </div>
          )}
        </div>

        {/* Contextual Controls when cursor is inside a Table */}
        {activeTableInfo && (
          <>
            <span className="w-px h-4 bg-gray-200 mx-1" />
            <div className="flex flex-wrap items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#051D35]/5 border border-[#051D35]/15">
              <span className="text-[10px] font-semibold text-[#051D35] px-1 tabular-nums">
                {activeTableInfo.rows}×{activeTableInfo.cols}
              </span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleAddTableRow}
                disabled={activeTableInfo.rows >= 20}
                title="Adaugă rând"
                className="h-6 px-1.5 rounded text-[10px] font-semibold text-[#051D35] hover:bg-white disabled:opacity-40 transition-colors cursor-pointer"
              >
                + Rând
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleRemoveTableRow}
                title="Elimină rândul curent"
                className="h-6 px-1.5 rounded text-[10px] font-semibold text-gray-600 hover:text-red-600 hover:bg-white transition-colors cursor-pointer"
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
                className="h-6 px-1.5 rounded text-[10px] font-semibold text-[#051D35] hover:bg-white disabled:opacity-40 transition-colors cursor-pointer"
              >
                + Col
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleRemoveTableColumn}
                title="Elimină coloana curentă"
                className="h-6 px-1.5 rounded text-[10px] font-semibold text-gray-600 hover:text-red-600 hover:bg-white transition-colors cursor-pointer"
              >
                − Col
              </button>
              <span className="w-px h-3.5 bg-gray-300/80" />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleToggleTableBorders}
                title="Comută bordurile tabelului"
                className="h-6 px-1.5 rounded text-[10px] font-semibold text-[#8B6B3F] hover:bg-white transition-colors cursor-pointer"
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

      {/* Placeholders Bar: Person Slot + Person Type + Signature + Contact Fields */}
      <div className="px-3.5 py-2.5 border-b border-gray-200 bg-white space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Person index selector */}
          <div className="flex items-center gap-1">
            {enabledSigners.map((slot) => {
              const p = SIGNER_SLOT_COLORS[slot];
              const active = slot === activeSignerSlot;
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => onSelectSignerSlot(slot)}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? p.badge
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  Persoana {slot}
                </button>
              );
            })}
            {enabledSigners.length < 5 && (
              <button
                type="button"
                onClick={onAddSignerSlot}
                title="Adaugă persoană"
                className="h-7 px-2 rounded-md border border-dashed border-gray-300 hover:border-[#BE9662] text-gray-500 hover:text-[#051D35] text-[11px] font-medium flex items-center gap-0.5 transition-colors cursor-pointer"
              >
                <Plus size={12} />
              </button>
            )}
          </div>

          {/* Person type select (hidden for Persoana 1 when Agent curent is active) */}
          {!isActiveCurrentAgent && (
            <div className="relative">
              <select
                value={currentPersonType}
                onChange={(e) =>
                  onChangeSignerPersonType(
                    activeSignerSlot,
                    e.target.value as ContractPersonType
                  )
                }
                aria-label="Tip persoană"
                className="h-7 pl-2.5 pr-7 rounded-md border border-gray-200 bg-white text-[11px] font-medium text-gray-800 focus:outline-none focus:border-[#BE9662] appearance-none cursor-pointer"
              >
                <option value="fizica">Persoană fizică</option>
                <option value="juridica">Persoană juridică</option>
              </select>
              <ChevronDown
                size={12}
                className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-gray-400"
              />
            </div>
          )}

          {/* Current Agent checkbox right next to Persoana 1 select control */}
          {activeSignerSlot === 1 && onToggleSigner1IsCurrentAgent && (
            <label
              className="h-7 px-2.5 rounded-md border border-gray-200 bg-gray-50/80 hover:border-[#BE9662]/60 flex items-center gap-1.5 text-[11px] font-medium text-gray-700 cursor-pointer select-none transition-colors"
              title="Folosește automat datele agentului curent și generează un link separat de semnare pentru agent"
            >
              <input
                type="checkbox"
                checked={signer1IsCurrentAgent}
                onChange={(e) => onToggleSigner1IsCurrentAgent(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-gray-300 accent-[#051D35] cursor-pointer"
              />
              <span>Agent curent</span>
            </label>
          )}

          {/* Signature placeholder button */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insertTokenAtCursor(activeSignatureToken)}
            className="ml-auto h-7 px-2.5 rounded-md bg-[#051D35] hover:bg-[#0a2b4a] text-white text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <PenTool size={11} className="text-[#BE9662]" />
            <span>{activeSignatureToken}</span>
          </button>
        </div>

        {/* Available contact & property data fields (brackets & token only) */}
        <div className="space-y-1.5">
          {isActiveCurrentAgent && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mr-1 min-w-[104px]">
                Agent curent
              </span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertTokenAtCursor("[semnatura_agent1]")}
                title="Inserează [semnatura_agent1] (Semnătură agent curent)"
                className={`px-2 py-0.5 rounded border text-[11px] font-mono transition-colors cursor-pointer flex items-center bg-gray-50 hover:bg-[#BE9662]/10 border-gray-200 hover:border-[#BE9662]/60 ${palette.text}`}
              >
                [semnatura_agent1]
              </button>
            </div>
          )}

          {groupedFields.map((section) => (
            <div key={section.group} className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mr-1 min-w-[104px]">
                {section.group}
              </span>
              {section.fields.map((field) => {
                const token = formatBracketPlaceholder(field.key, activeSignerSlot, field.isGlobal);
                return (
                  <button
                    key={token}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertTokenAtCursor(token)}
                    title={`Inserează ${token} (${field.label})`}
                    className={`px-2 py-0.5 rounded border text-[11px] font-mono transition-colors cursor-pointer flex items-center bg-gray-50 hover:bg-[#BE9662]/10 border-gray-200 hover:border-[#BE9662]/60 ${
                      field.isGlobal ? "text-[#8B6B3F]" : palette.text
                    }`}
                  >
                    {token}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Editable A4 Paper Canvas — matched 1:1 to A4 PDF proportions (1pt = 1.3333px) */}
      <div className="p-5 bg-gray-100/70 min-h-[500px] max-h-[720px] overflow-y-auto">
        <div className="max-w-[794px] mx-auto bg-white border border-gray-200 rounded-lg shadow-xs px-[67px] py-[64px] min-h-[520px]">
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
              saveSelection();
              emitBlocksFromEditor();
            }}
            onKeyUp={saveSelection}
            onMouseUp={saveSelection}
            onClick={saveSelection}
            onBlur={() => {
              saveSelection();
              emitBlocksFromEditor();
            }}
            data-placeholder="Scrie sau editează textul contractului aici..."
            className="outline-none font-sans text-[13.333px] leading-[18.667px] text-[#181C24] break-words [&_p]:m-0 [&_p]:p-0 [&_p]:min-h-[18.667px] [&_div]:m-0 [&_div]:p-0 [&_div]:min-h-[18.667px] [&_h1]:m-0 [&_h1]:p-0 [&_h1]:text-[18.667px] [&_h1]:leading-[26.133px] [&_h1]:font-bold [&_h1]:text-[#051D35] [&_h2]:m-0 [&_h2]:p-0 [&_h2]:text-[15.333px] [&_h2]:leading-[21.467px] [&_h2]:font-bold [&_h2]:text-[#051D35] [&_ul]:m-0 [&_ul]:p-0 [&_ul]:list-disc [&_ul]:pl-[19px] [&_ol]:m-0 [&_ol]:p-0 [&_ol]:list-decimal [&_ol]:pl-[19px] [&_li]:m-0 [&_li]:p-0 [&_li]:leading-[18.667px] [&_table]:w-full [&_table]:table-fixed [&_table]:border-collapse [&_table]:my-1.5 [&_td]:align-top [&_td]:px-2 [&_td]:py-1.5 [&_td]:min-h-[26px] [&_td]:break-words [&_table[data-bordered='true']_td]:border [&_table[data-bordered='true']_td]:border-slate-300 [&_table[data-bordered='false']_td]:border [&_table[data-bordered='false']_td]:border-dashed [&_table[data-bordered='false']_td]:border-slate-200/90 empty:before:content-[attr(data-placeholder)] empty:before:text-gray-300"
          />
        </div>
      </div>
    </div>
  );
};
