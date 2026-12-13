import { MAX_ACADEMY_CHAPTER_HTML_LEN } from "./typ_academy";

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "h1",
  "h2",
  "h3",
  "h4",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "strike",
  "ul",
  "ol",
  "li",
  "blockquote",
  "hr",
  "a",
  "span",
  "div",
  "sub",
  "sup",
  "pre",
  "code",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
]);

const VOID_TAGS = new Set(["br", "hr"]);

const DROP_WITH_CONTENT_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "svg",
  "math",
  "template",
  "noscript",
  "meta",
  "link",
]);

const SAFE_ALIGN_VALUES = new Set(["left", "center", "right", "justify"]);
const SAFE_COLOR_REGEX =
  /^(#[0-9a-f]{3}|#[0-9a-f]{6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\)|transparent)$/i;

/**
 * Validates that a link href uses strictly http:, https:, or mailto:.
 */
export function sanitizeSafeHref(rawHref: string | null | undefined): string | null {
  const trimmed = String(rawHref || "").trim();
  if (!trimmed || trimmed.length > 2048) return null;
  // Strip hidden control characters that can obfuscate javascript: schemes
  const cleaned = trimmed.replace(/[\u0000-\u001F\u007F\s]+/g, "");
  const lower = cleaned.toLowerCase();
  if (
    lower.startsWith("https://") ||
    lower.startsWith("http://") ||
    lower.startsWith("mailto:")
  ) {
    return trimmed;
  }
  return null;
}

/**
 * Filters inline CSS to strictly allowlisted formatting properties
 * (text-align, color, background-color) with strict value validation.
 */
export function sanitizeSafeInlineStyle(rawStyle: string | null | undefined): string {
  if (!rawStyle) return "";
  const safeDeclarations: string[] = [];
  const parts = String(rawStyle).split(";");
  for (const part of parts) {
    const colonIdx = part.indexOf(":");
    if (colonIdx === -1) continue;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).trim();
    if (!val || /url\s*\(|expression\s*\(|javascript:/i.test(val)) continue;

    if (prop === "text-align" && SAFE_ALIGN_VALUES.has(val.toLowerCase())) {
      safeDeclarations.push(`text-align: ${val.toLowerCase()}`);
    } else if (
      (prop === "color" || prop === "background-color") &&
      SAFE_COLOR_REGEX.test(val)
    ) {
      safeDeclarations.push(`${prop}: ${val}`);
    }
  }
  return safeDeclarations.join("; ");
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function serializeDomNode(node: Node): string {
  if (node.nodeType === 3) {
    return escapeHtmlText(node.nodeValue || "");
  }
  if (node.nodeType !== 1) {
    return "";
  }

  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  if (DROP_WITH_CONTENT_TAGS.has(tag)) {
    return "";
  }

  const childrenHtml = Array.from(el.childNodes)
    .map((child) => serializeDomNode(child))
    .join("");

  if (!ALLOWED_TAGS.has(tag)) {
    return childrenHtml;
  }

  if (VOID_TAGS.has(tag)) {
    return `<${tag}>`;
  }

  const attrs: string[] = [];
  const safeStyle = sanitizeSafeInlineStyle(el.getAttribute("style"));
  if (safeStyle) {
    attrs.push(`style="${escapeHtmlAttr(safeStyle)}"`);
  }

  if (tag === "a") {
    const safeHref = sanitizeSafeHref(el.getAttribute("href"));
    if (safeHref) {
      attrs.push(`href="${escapeHtmlAttr(safeHref)}"`);
      attrs.push('target="_blank"');
      attrs.push('rel="noopener noreferrer"');
    } else {
      // Unwrap invalid/unsafe links while keeping readable text
      return childrenHtml;
    }
  }

  const attrStr = attrs.length > 0 ? ` ${attrs.join(" ")}` : "";
  return `<${tag}${attrStr}>${childrenHtml}</${tag}>`;
}

/**
 * Node.js / SSR fallback allowlist sanitizer (no DOMParser available).
 */
function sanitizeHtmlServerFallback(rawHtml: string): string {
  let html = String(rawHtml || "");
  // Remove HTML comments
  html = html.replace(/<!--[\s\S]*?-->/g, "");
  // Drop dangerous tags together with their contents
  for (const dangerous of DROP_WITH_CONTENT_TAGS) {
    const pairRe = new RegExp(`<${dangerous}\\b[^>]*>[\\s\\S]*?<\\/${dangerous}>`, "gi");
    const selfRe = new RegExp(`<${dangerous}\\b[^>]*\\/?>`, "gi");
    html = html.replace(pairRe, "").replace(selfRe, "");
  }

  // Filter every remaining tag strictly against ALLOWED_TAGS and safe attributes
  return html.replace(/<\/?([a-zA-Z0-9]+)(\s[^>]*)?\/?>/g, (match, rawTag, rawAttrs = "") => {
    const tag = String(rawTag || "").toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return "";
    const isClosing = match.startsWith("</");
    if (isClosing) {
      return VOID_TAGS.has(tag) ? "" : `</${tag}>`;
    }
    if (VOID_TAGS.has(tag)) {
      return `<${tag}>`;
    }

    const attrs: string[] = [];
    const styleMatch = String(rawAttrs).match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const safeStyle = sanitizeSafeInlineStyle(styleMatch ? styleMatch[1] ?? styleMatch[2] : "");
    if (safeStyle) {
      attrs.push(`style="${escapeHtmlAttr(safeStyle)}"`);
    }

    if (tag === "a") {
      const hrefMatch = String(rawAttrs).match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const safeHref = sanitizeSafeHref(hrefMatch ? hrefMatch[1] ?? hrefMatch[2] : "");
      if (safeHref) {
        attrs.push(`href="${escapeHtmlAttr(safeHref)}"`);
        attrs.push('target="_blank"');
        attrs.push('rel="noopener noreferrer"');
      } else {
        return "<span>";
      }
    }

    const attrStr = attrs.length > 0 ? ` ${attrs.join(" ")}` : "";
    return `<${tag}${attrStr}>`;
  });
}

/**
 * Strictly sanitizes rich-text HTML authored in the Academy WYSIWYG editor
 * for safe storage and rendering (blocks scripts, iframes, event handlers, and unsafe URLs).
 */
export function sanitizeAcademyHtml(rawHtml: string | null | undefined): string {
  const input = String(rawHtml || "").slice(0, MAX_ACADEMY_CHAPTER_HTML_LEN);
  if (!input.trim()) return "";

  if (typeof window !== "undefined" && typeof DOMParser !== "undefined") {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(`<div>${input}</div>`, "text/html");
      const root = doc.body.firstElementChild;
      if (!root) return "";
      const serialized = Array.from(root.childNodes)
        .map((child) => serializeDomNode(child))
        .join("");
      return serialized.slice(0, MAX_ACADEMY_CHAPTER_HTML_LEN);
    } catch {
      return sanitizeHtmlServerFallback(input).slice(0, MAX_ACADEMY_CHAPTER_HTML_LEN);
    }
  }

  return sanitizeHtmlServerFallback(input).slice(0, MAX_ACADEMY_CHAPTER_HTML_LEN);
}
