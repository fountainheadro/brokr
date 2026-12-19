import { getActiveBrandColors } from "../core/tenancy/svc_brand-theme";

const PRINT_ROOT_ID = "brokr-pdf-print-root";
const PRINT_FALLBACK_MODAL_ID = "brokr-print-fallback-modal";
const BODY_PRINT_CLASS = "brokr-pdf-printing";

function escapeHtmlText(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeFileBaseName(value: string): string {
  const clean = String(value || "document")
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]+/g, "_")
    .replace(/\s+/g, " ")
    .replace(/^\.+/, "")
    .slice(0, 140);
  return clean || "document";
}

async function renderPdfBytesToPngPages(bytes: Uint8Array): Promise<string[]> {
  const pdfjsLib = await import("pdfjs-dist");
  if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url
    ).toString();
  }

  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
  const pdf = await loadingTask.promise;
  const pageImages: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;
    pageImages.push(canvas.toDataURL("image/png"));
  }

  return pageImages;
}

function waitForImageElement(img: HTMLImageElement): Promise<void> {
  if (typeof img.decode === "function") {
    return img.decode().catch(() => undefined);
  }
  if (img.complete) return Promise.resolve();
  return new Promise<void>((resolve) => {
    img.onload = () => resolve();
    img.onerror = () => resolve();
  });
}

function buildStandalonePrintHtml(pageImages: string[], documentTitle: string): string {
  const safeTitle = escapeHtmlText(documentTitle || "Document");
  const pagesMarkup = pageImages
    .filter((src) => src.startsWith("data:image/png;base64,"))
    .map(
      (src, idx) =>
        `<div class="pdf-print-page"><img src="${src}" alt="Pagina ${idx + 1}" /></div>`
    )
    .join("");

  return `<!doctype html>
<html lang="ro">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${safeTitle}</title>
    <style>
      @page { size: A4 portrait; margin: 0; }
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        background: #f3f4f6;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        color: ${getActiveBrandColors().primary};
      }
      .print-toolbar {
        position: sticky;
        top: 0;
        z-index: 20;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 10px 18px;
        background: #ffffff;
        border-bottom: 1px solid #e5e7eb;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
      }
      .print-toolbar-title {
        font-size: 13px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .print-toolbar-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }
      .print-btn {
        height: 32px;
        padding: 0 14px;
        border-radius: 6px;
        border: 1px solid #d1d5db;
        background: #ffffff;
        color: #374151;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
      }
      .print-btn-primary {
        background: ${getActiveBrandColors().primary};
        border-color: ${getActiveBrandColors().primary};
        color: #ffffff;
        font-weight: 600;
      }
      .print-pages-wrap {
        padding: 18px 12px 32px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 16px;
      }
      .pdf-print-page {
        width: min(210mm, calc(100vw - 24px));
        aspect-ratio: 210 / 297;
        background: #ffffff;
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.08);
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }
      .pdf-print-page img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: contain;
      }
      @media print {
        html, body { background: #ffffff !important; }
        .print-toolbar { display: none !important; }
        .print-pages-wrap { padding: 0 !important; gap: 0 !important; display: block !important; }
        .pdf-print-page {
          width: 210mm !important;
          height: 297mm !important;
          aspect-ratio: auto !important;
          margin: 0 !important;
          box-shadow: none !important;
          page-break-after: always;
          break-after: page;
        }
        .pdf-print-page:last-child {
          page-break-after: auto;
          break-after: auto;
        }
      }
    </style>
  </head>
  <body>
    <div class="print-toolbar">
      <div class="print-toolbar-title">${safeTitle}</div>
      <div class="print-toolbar-actions">
        <button type="button" class="print-btn" onclick="window.close()">Închide</button>
        <button type="button" class="print-btn print-btn-primary" onclick="window.print()">Printează</button>
      </div>
    </div>
    <div class="print-pages-wrap">${pagesMarkup}</div>
    <script>
      (function () {
        function triggerPrint() {
          setTimeout(function () {
            try {
              window.focus();
              window.print();
            } catch (e) {}
          }, 160);
        }
        window.addEventListener("load", function () {
          var imgs = Array.prototype.slice.call(document.querySelectorAll("img"));
          var pending = imgs.filter(function (img) { return !img.complete; });
          if (pending.length === 0) {
            triggerPrint();
            return;
          }
          var remaining = pending.length;
          pending.forEach(function (img) {
            var done = function () {
              remaining -= 1;
              if (remaining <= 0) triggerPrint();
            };
            img.addEventListener("load", done, { once: true });
            img.addEventListener("error", done, { once: true });
          });
        });
      })();
    </script>
  </body>
</html>`;
}

function triggerAnchorNavigation(href: string, downloadFileName?: string): void {
  const anchor = document.createElement("a");
  anchor.href = href;
  if (downloadFileName) {
    anchor.download = downloadFileName;
  } else {
    anchor.target = "_blank";
    anchor.rel = "noopener";
  }
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  setTimeout(() => {
    try {
      anchor.remove();
    } catch {
      // Ignore already detached node
    }
  }, 150);
}

/**
 * Attempts native printing directly on the current window using `#brokr-pdf-print-root`
 * and `@media print`. Returns `true` if the native browser print dialog opened, or `false`
 * when the current frame silently blocks `window.print()` (e.g. sandboxed preview iframe
 * without `allow-modals`).
 */
async function tryNativeMainWindowPrint(
  pageImages: string[],
  documentTitle: string
): Promise<boolean> {
  const existing = document.getElementById(PRINT_ROOT_ID);
  if (existing) existing.remove();

  const printRoot = document.createElement("div");
  printRoot.id = PRINT_ROOT_ID;
  printRoot.setAttribute("aria-hidden", "true");

  const imgElements: HTMLImageElement[] = [];
  for (let i = 0; i < pageImages.length; i++) {
    const pageWrap = document.createElement("div");
    pageWrap.className = "brokr-print-page";
    const img = document.createElement("img");
    img.src = pageImages[i];
    img.alt = `Pagina ${i + 1}`;
    pageWrap.appendChild(img);
    printRoot.appendChild(pageWrap);
    imgElements.push(img);
  }

  document.body.appendChild(printRoot);
  await Promise.all(imgElements.map(waitForImageElement));

  const previousTitle = document.title;
  document.title = documentTitle || previousTitle;
  document.body.classList.add(BODY_PRINT_CLASS);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.body.classList.remove(BODY_PRINT_CLASS);
    document.title = previousTitle;
    try {
      printRoot.remove();
    } catch {
      // Ignore already removed node
    }
  };

  let beforePrintFired = false;
  let afterPrintFired = false;

  const onBeforePrint = () => {
    beforePrintFired = true;
  };
  const onAfterPrint = () => {
    afterPrintFired = true;
    window.clearTimeout(fallbackCleanupTimer);
    setTimeout(cleanup, 150);
  };

  const fallbackCleanupTimer = window.setTimeout(cleanup, 120_000);
  window.addEventListener("beforeprint", onBeforePrint, { once: true });
  window.addEventListener("afterprint", onAfterPrint, { once: true });

  const startedAt = Date.now();
  try {
    window.focus();
    window.print();
  } catch {
    window.removeEventListener("beforeprint", onBeforePrint);
    window.removeEventListener("afterprint", onAfterPrint);
    window.clearTimeout(fallbackCleanupTimer);
    cleanup();
    return false;
  }
  const elapsedMs = Date.now() - startedAt;

  // Give async beforeprint listeners a brief frame to fire if non-blocking
  if (!beforePrintFired && elapsedMs < 200) {
    await new Promise((resolve) => setTimeout(resolve, 120));
  }

  const dialogOpened = beforePrintFired || afterPrintFired || elapsedMs >= 200;

  if (!dialogOpened) {
    window.removeEventListener("beforeprint", onBeforePrint);
    window.removeEventListener("afterprint", onAfterPrint);
    window.clearTimeout(fallbackCleanupTimer);
    cleanup();
    return false;
  }

  if (afterPrintFired) {
    cleanup();
  }
  return true;
}

/**
 * Displays a crisp in-app Print Preview Dialog when the hosting iframe sandbox blocks
 * both direct `window.print()` and automatic background tab opening.
 * Clicking the primary button uses a direct synchronous `<a target="_blank">` user gesture,
 * opening an unsandboxed tab that immediately triggers the native OS Print Dialog.
 */
function openPrintFallbackModal(params: {
  title: string;
  pageImages: string[];
  printTabUrl: string;
  pdfBlobUrl: string;
  onCleanupUrls: () => void;
}): void {
  const existing = document.getElementById(PRINT_FALLBACK_MODAL_ID);
  if (existing) existing.remove();

  const overlay = document.createElement("div");
  overlay.id = PRINT_FALLBACK_MODAL_ID;
  overlay.className =
    "fixed inset-0 z-[2000] flex items-center justify-center bg-black/45 backdrop-blur-xs p-4";

  const dialog = document.createElement("div");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.className =
    "bg-white w-full max-w-[760px] max-h-[90vh] rounded-xl border border-gray-200 shadow-2xl flex flex-col overflow-hidden";

  let closed = false;
  const closeModal = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    try {
      overlay.remove();
    } catch {
      // ignore
    }
    // Keep blob URLs alive briefly in case the user just clicked Print in a new tab
    window.setTimeout(params.onCleanupUrls, 300_000);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") closeModal();
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      closeModal();
    }
  };

  window.addEventListener("keydown", onKeyDown);
  document.addEventListener("visibilitychange", onVisibilityChange);

  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closeModal();
  });

  // Header
  const header = document.createElement("div");
  header.className =
    "px-4 py-3 border-b border-gray-200 bg-white flex items-center justify-between gap-3 shrink-0";

  const titleWrap = document.createElement("div");
  titleWrap.className = "min-w-0";

  const titleEl = document.createElement("h3");
  titleEl.className = "font-title text-[13px] font-semibold text-brand-navy truncate";
  titleEl.textContent = `Printare document — ${params.title}`;

  const subtitleEl = document.createElement("p");
  subtitleEl.className = "text-[11px] text-gray-500 font-normal";
  subtitleEl.textContent = `${params.pageImages.length} ${
    params.pageImages.length === 1 ? "pagină A4" : "pagini A4"
  } gata pentru printare`;

  titleWrap.appendChild(titleEl);
  titleWrap.appendChild(subtitleEl);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className =
    "h-8 w-8 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center text-base leading-none cursor-pointer shrink-0";
  closeBtn.setAttribute("aria-label", "Închide");
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", closeModal);

  header.appendChild(titleWrap);
  header.appendChild(closeBtn);

  // Body (rendered A4 page previews)
  const body = document.createElement("div");
  body.className =
    "flex-1 min-h-0 overflow-y-auto p-4 bg-gray-100/80 flex flex-col items-center gap-4 custom-scrollbar";

  if (params.pageImages.length > 0) {
    for (let i = 0; i < params.pageImages.length; i++) {
      const pageCard = document.createElement("div");
      pageCard.className =
        "w-full max-w-[560px] bg-white rounded-lg border border-gray-200 shadow-xs overflow-hidden";
      const img = document.createElement("img");
      img.src = params.pageImages[i];
      img.alt = `Pagina ${i + 1}`;
      img.className = "w-full h-auto block";
      pageCard.appendChild(img);
      body.appendChild(pageCard);
    }
  } else {
    const emptyMsg = document.createElement("p");
    emptyMsg.className = "text-xs text-gray-600 py-10 text-center";
    emptyMsg.textContent =
      "Documentul PDF este pregătit. Apasă butonul de mai jos pentru a deschide fereastra de printare.";
    body.appendChild(emptyMsg);
  }

  // Footer actions
  const footer = document.createElement("div");
  footer.className =
    "px-4 py-3 border-t border-gray-200 bg-gray-50/80 flex items-center justify-end gap-2 shrink-0 flex-wrap";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className =
    "h-8 px-3 text-[12px] font-normal text-gray-600 hover:text-brand-navy bg-white border border-gray-200 hover:bg-gray-100 rounded-md transition-colors cursor-pointer";
  cancelBtn.textContent = "Închide";
  cancelBtn.addEventListener("click", closeModal);

  const downloadLink = document.createElement("a");
  downloadLink.href = params.pdfBlobUrl;
  downloadLink.download = `${sanitizeFileBaseName(params.title)}.pdf`;
  downloadLink.className =
    "h-8 px-3 text-[12px] font-medium text-brand-navy bg-white border border-gray-200 hover:bg-gray-100 rounded-md transition-colors inline-flex items-center gap-1.5 cursor-pointer no-underline";
  downloadLink.textContent = "Descarcă PDF";

  const printLink = document.createElement("a");
  printLink.href = params.printTabUrl;
  printLink.target = "_blank";
  printLink.rel = "noopener";
  printLink.className =
    "h-8 px-4 text-[12px] font-semibold bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md transition-colors inline-flex items-center gap-1.5 shadow-xs cursor-pointer no-underline";
  printLink.textContent = "Deschide fereastra de printare";
  printLink.addEventListener("click", () => {
    window.setTimeout(closeModal, 300);
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(downloadLink);
  footer.appendChild(printLink);

  dialog.appendChild(header);
  dialog.appendChild(body);
  dialog.appendChild(footer);
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);
}

/**
 * Reliably prints a PDF (from raw bytes) across normal browser tabs and sandboxed preview iframes:
 * 1. Renders crisp 2x A4 pages via pdfjs-dist into the main window's `@media print` layer and
 *    calls `window.print()` directly (zero hidden child iframe restrictions).
 * 2. If `window.print()` is silently blocked by an outer iframe sandbox (detected when `beforeprint`
 *    never fires), automatically opens a clean unsandboxed self-printing tab via `<a target="_blank">`.
 * 3. If popup blockers suppress the automatic tab opening, presents an immediate in-app Print
 *    Dialog modal whose primary button uses a direct synchronous `<a target="_blank">` click to
 *    open the native browser Print Dialog.
 */
export async function printPdfBytesReliably(
  bytes: Uint8Array,
  documentTitle = "Document"
): Promise<void> {
  const safeTitle = String(documentTitle || "Document").trim() || "Document";
  let pageImages: string[] = [];

  try {
    pageImages = await renderPdfBytesToPngPages(bytes);
  } catch (err) {
    console.warn("[pdfPrintHelper] pdfjs page rendering failed, using PDF blob fallback:", err);
  }

  // Tier 1: Direct main-window @media print (works immediately in all standard tabs & allow-modals frames)
  if (pageImages.length > 0) {
    const openedNativeDialog = await tryNativeMainWindowPrint(pageImages, safeTitle);
    if (openedNativeDialog) {
      return;
    }
  }

  // Tier 2: Sandboxed iframe escape — open a clean unsandboxed print tab that auto-calls window.print()
  const pdfBlobUrl = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const printTabUrl =
    pageImages.length > 0
      ? URL.createObjectURL(
          new Blob([buildStandalonePrintHtml(pageImages, safeTitle)], {
            type: "text/html;charset=utf-8",
          })
        )
      : pdfBlobUrl;

  const revokeUrls = () => {
    try {
      URL.revokeObjectURL(pdfBlobUrl);
    } catch {
      // ignore
    }
    if (printTabUrl !== pdfBlobUrl) {
      try {
        URL.revokeObjectURL(printTabUrl);
      } catch {
        // ignore
      }
    }
  };

  triggerAnchorNavigation(printTabUrl);

  // Briefly check if the new print tab took focus; if blocked by popup blocker, show the print dialog modal
  await new Promise((resolve) => setTimeout(resolve, 260));
  const newTabTookFocus = document.hidden || !document.hasFocus();
  if (newTabTookFocus) {
    window.setTimeout(revokeUrls, 300_000);
    return;
  }

  openPrintFallbackModal({
    title: safeTitle,
    pageImages,
    printTabUrl,
    pdfBlobUrl,
    onCleanupUrls: revokeUrls,
  });
}

/**
 * Safely prints the current application page (used by Property Detail View),
 * falling back cleanly to a standalone print tab if the host iframe blocks `window.print()`.
 */
export async function printCurrentDocumentPage(title?: string): Promise<void> {
  let beforePrintFired = false;
  const onBeforePrint = () => {
    beforePrintFired = true;
  };
  window.addEventListener("beforeprint", onBeforePrint, { once: true });

  const startedAt = Date.now();
  try {
    window.focus();
    window.print();
  } catch {
    // Fall through to sandbox escape below
  }
  const elapsedMs = Date.now() - startedAt;

  if (!beforePrintFired && elapsedMs < 200) {
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  window.removeEventListener("beforeprint", onBeforePrint);

  if (beforePrintFired || elapsedMs >= 200) {
    return;
  }

  // Fallback for sandboxed iframe without allow-modals: open printable snapshot in a new unsandboxed tab
  const safeTitle = escapeHtmlText(title || document.title || "Document");
  const styleNodes = Array.from(
    document.querySelectorAll('link[rel="stylesheet"], style')
  )
    .map((node) => node.outerHTML)
    .join("\n");
  const rootEl = document.getElementById("root");
  const bodyContent = rootEl ? rootEl.innerHTML : document.body.innerHTML;
  const snapshotHtml = `<!doctype html>
<html lang="ro">
  <head>
    <meta charset="utf-8" />
    <base href="${escapeHtmlText(window.location.origin)}/" />
    <title>${safeTitle}</title>
    ${styleNodes}
    <style>
      html, body, #root { height: auto !important; overflow: visible !important; background: #ffffff !important; }
    </style>
  </head>
  <body>
    <div id="root">${bodyContent}</div>
    <script>
      window.addEventListener("load", function () {
        setTimeout(function () {
          try { window.focus(); window.print(); } catch (e) {}
        }, 250);
      });
    </script>
  </body>
</html>`;

  const snapshotUrl = URL.createObjectURL(
    new Blob([snapshotHtml], { type: "text/html;charset=utf-8" })
  );
  triggerAnchorNavigation(snapshotUrl);
  window.setTimeout(() => {
    try {
      URL.revokeObjectURL(snapshotUrl);
    } catch {
      // ignore
    }
  }, 300_000);
}
