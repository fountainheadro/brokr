import React, { useEffect, useMemo, useRef } from "react";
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
  ChevronDown,
} from "lucide-react";
import {
  formatBracketPlaceholder,
  getPlaceholderFieldsForPersonType,
  SIGNER_SLOT_COLORS,
  type ContractBlock,
  type ContractBlockRun,
  type ContractPersonType,
  type SignerSlotIndex,
} from "../../types/contracts";

export interface ContractWysiwygEditorProps {
  blocks: ContractBlock[];
  /** Increment when external blocks replace editor content (DOCX upload, edit template, reset) */
  syncKey: number;
  enabledSigners: SignerSlotIndex[];
  activeSignerSlot: SignerSlotIndex;
  signerPersonTypes: Record<SignerSlotIndex, ContractPersonType>;
  onSelectSignerSlot: (slot: SignerSlotIndex) => void;
  onAddSignerSlot: () => void;
  onChangeSignerPersonType: (slot: SignerSlotIndex, personType: ContractPersonType) => void;
  onChangeBlocks: (blocks: ContractBlock[]) => void;
}

function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderRunsHtml(block: ContractBlock): string {
  if (Array.isArray(block.runs) && block.runs.length > 0) {
    return block.runs
      .map((run) => {
        let content = escapeHtml(run.text || "");
        if (run.underline) content = `<u>${content}</u>`;
        if (run.italic) content = `<em>${content}</em>`;
        if (run.bold) content = `<strong>${content}</strong>`;
        return content;
      })
      .join("");
  }
  return escapeHtml(block.text || "");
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

function extractRunsFromNode(
  node: Node,
  inherited: { bold?: boolean; italic?: boolean; underline?: boolean } = {}
): ContractBlockRun[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = (node.textContent || "").replace(/\u00A0/g, " ");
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
  el.childNodes.forEach((child) => {
    runs.push(...extractRunsFromNode(child, nextStyle));
  });
  return runs;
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
    const runs = extractRunsFromNode(el);
    const fullText = `${prefix}${runs.map((r) => r.text).join("")}`.replace(/\s+\n/g, "\n").trim();
    if (!fullText) return;

    const hasInlineStyle = runs.some((r) => r.bold || r.italic || r.underline);
    const align = getAlignFromElement(el);
    const normalizedRuns = prefix
      ? [{ text: prefix }, ...runs]
      : runs;

    blocks.push({
      type,
      text: fullText,
      align,
      ...(hasInlineStyle ? { runs: normalizedRuns } : {}),
    });
  };

  const walk = (parent: HTMLElement) => {
    parent.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = (child.textContent || "").replace(/\u00A0/g, " ").trim();
        if (text) {
          blocks.push({ type: "paragraph", text, align: "left" });
        }
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;

      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();

      if (tag === "h1") {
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
        // If wrapper div contains nested block children, recurse cleanly
        const hasBlockChild = Array.from(el.children).some((c) =>
          ["p", "div", "h1", "h2", "h3", "ul", "ol"].includes(c.tagName.toLowerCase())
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
  return blocks;
}

export const ContractWysiwygEditor: React.FC<ContractWysiwygEditorProps> = ({
  blocks,
  syncKey,
  enabledSigners,
  activeSignerSlot,
  signerPersonTypes,
  onSelectSignerSlot,
  onAddSignerSlot,
  onChangeSignerPersonType,
  onChangeBlocks,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);

  const currentPersonType: ContractPersonType =
    signerPersonTypes[activeSignerSlot] || "fizica";

  const groupedFields = useMemo(() => {
    const defs = getPlaceholderFieldsForPersonType(currentPersonType);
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

  // Load blocks into contentEditable ONLY when external syncKey changes
  useEffect(() => {
    if (!editorRef.current) return;
    editorRef.current.innerHTML = blocksToEditorHtml(blocks);
  }, [syncKey]);

  const emitBlocksFromEditor = () => {
    if (!editorRef.current) return;
    const next = domToContractBlocks(editorRef.current);
    onChangeBlocks(next);
  };

  const saveSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !editorRef.current) return;
    const range = sel.getRangeAt(0);
    if (editorRef.current.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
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

  const insertTokenAtCursor = (token: string) => {
    if (!editorRef.current) return;
    restoreSelection();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      const textNode = document.createTextNode(`${token} `);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.setEndAfter(textNode);
      sel.removeAllRanges();
      sel.addRange(range);
      savedRangeRef.current = range.cloneRange();
    } else {
      // Append cleanly to the end of the last block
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

          {/* Person type select (Persoană fizică / Persoană juridică) */}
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

          {/* Signature placeholder button */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              insertTokenAtCursor(formatBracketPlaceholder("signature", activeSignerSlot))
            }
            className="ml-auto h-7 px-2.5 rounded-md bg-[#051D35] hover:bg-[#0a2b4a] text-white text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <PenTool size={11} className="text-[#BE9662]" />
            <span>{`[signature${activeSignerSlot}]`}</span>
          </button>
        </div>

        {/* Available contact data fields for selected person type */}
        <div className="space-y-1.5">
          {groupedFields.map((section) => (
            <div key={section.group} className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mr-1 min-w-[104px]">
                {section.group}
              </span>
              {section.fields.map((field) => {
                const token = formatBracketPlaceholder(field.key, activeSignerSlot);
                return (
                  <button
                    key={token}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertTokenAtCursor(token)}
                    title={`Inserează ${token}`}
                    className={`px-2 py-0.5 rounded border text-[11px] transition-colors cursor-pointer flex items-center gap-1 bg-gray-50 hover:bg-[#BE9662]/10 border-gray-200 hover:border-[#BE9662]/60 text-gray-700`}
                  >
                    <span>{field.label}</span>
                    <span className={`font-mono text-[10px] ${palette.text} opacity-75`}>
                      {token}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Editable A4 Paper Canvas */}
      <div className="p-5 bg-gray-100/70 min-h-[500px] max-h-[720px] overflow-y-auto">
        <div className="max-w-[740px] mx-auto bg-white border border-gray-200 rounded-lg shadow-xs px-9 py-8 min-h-[520px]">
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={() => {
              saveSelection();
              emitBlocksFromEditor();
            }}
            onKeyUp={saveSelection}
            onMouseUp={saveSelection}
            onBlur={saveSelection}
            data-placeholder="Scrie sau editează textul contractului aici..."
            className="outline-none text-[13px] leading-relaxed text-gray-800 space-y-2.5 [&_h1]:text-lg [&_h1]:font-bold [&_h1]:text-[#051D35] [&_h1]:mb-2 [&_h2]:text-sm [&_h2]:font-bold [&_h2]:text-[#051D35] [&_h2]:mt-3 [&_h2]:mb-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5 empty:before:content-[attr(data-placeholder)] empty:before:text-gray-300"
          />
        </div>
      </div>
    </div>
  );
};
