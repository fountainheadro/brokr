/**
 * Safe cross-environment clipboard utility.
 *
 * Works cleanly inside sandboxed iframes where `navigator.clipboard.writeText`
 * may be unavailable or reject due to Permissions-Policy restrictions, falling back
 * to a temporary off-screen `<textarea>` selection copy.
 */

/**
 * Copies plain text to the user's clipboard without throwing unhandled promise rejections.
 *
 * @param text - The text to place on the clipboard.
 * @returns `true` if the copy succeeded via Clipboard API or execCommand fallback, `false` otherwise.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof text !== "string" || text.length === 0) return false;

  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback (common inside restricted iframes)
    }
  }

  if (typeof document === "undefined" || !document.body) {
    return false;
  }

  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}
