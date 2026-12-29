import dns from "dns";
import net from "net";
import path from "path";
import type { Request, Response } from "express";
import axios from "axios";
import * as cheerio from "cheerio";
import { convert as htmlToText } from "html-to-text";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import {
  parseSeismicRiskText,
  type SeismicParseResult,
} from "../../src/core/geo/utl_seismic-risk-parser";
import { logger } from "../../src/core/logger/logger";

const MAX_URL_LENGTH = 1024;
const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_UPLOAD_BYTES = 14 * 1024 * 1024; // 14 MB decoded
const MAX_TEXT_CHARS = 8_000_000;
const FETCH_TIMEOUT_MS = 25_000;
const MAX_REDIRECTS = 4;
const MAX_PDF_PAGES = 400;

const ALLOWED_UPLOAD_EXTS = new Set([".pdf", ".csv", ".tsv", ".txt", ".html", ".htm", ".json"]);

interface DiscoveredPdfLink {
  url: string;
  label: string;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // 192.0.0.0/24, 192.0.2.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast + reserved
  return false;
}

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const ipType = net.isIP(ip);
  if (ipType === 4) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (ipType === 6) {
    if (ip === "::" || ip === "::1") return true;
    // IPv4-mapped IPv6 address: ::ffff:a.b.c.d or ::ffff:XXXX:YYYY
    const mappedV4 = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mappedV4) {
      return isPrivateOrReservedIpv4(mappedV4[1]);
    }
    const mappedHex = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      return isPrivateOrReservedIpv4(v4);
    }
    // Unique local (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
    const firstHextet = parseInt(ip.split(":")[0] || "0", 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return true;
    if ((firstHextet & 0xffc0) === 0xfe80) return true;
    if ((firstHextet & 0xff00) === 0xff00) return true;
    return false;
  }
  return true;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) {
    throw new Error("URL-ul sursă este invalid sau depășește limita admisă.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("URL-ul introdus nu are un format valid (ex: https://...).");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Sunt permise doar adrese externe http:// sau https://.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("URL-ul nu poate conține credențiale înglobate.");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new Error("Accesul la adrese interne sau locale este blocat din motive de securitate.");
  }

  const bareHost = host.replace(/^\[|\]$/g, "");
  if (net.isIP(bareHost)) {
    if (isPrivateOrReservedIp(bareHost)) {
      throw new Error("Adresa IP țintă aparține unei rețele private sau rezervate.");
    }
    return parsed;
  }

  let addresses: dns.LookupAddress[];
  try {
    addresses = await dns.promises.lookup(bareHost, { all: true });
  } catch {
    throw new Error(`Domeniul „${bareHost}” nu a putut fi rezolvat DNS.`);
  }

  if (!addresses || addresses.length === 0) {
    throw new Error(`Domeniul „${bareHost}” nu are adrese IP publice disponibile.`);
  }

  for (const addr of addresses) {
    if (isPrivateOrReservedIp(addr.address)) {
      throw new Error("Domeniul țintă se rezolvă către o adresă internă/privată și a fost blocat.");
    }
  }

  return parsed;
}

async function fetchSafeExternalResource(
  initialUrl: string
): Promise<{ buffer: Buffer; contentType: string; finalUrl: string }> {
  let currentUrl = await assertSafeExternalUrl(initialUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await axios.get<ArrayBuffer>(currentUrl.toString(), {
      responseType: "arraybuffer",
      timeout: FETCH_TIMEOUT_MS,
      maxRedirects: 0,
      maxContentLength: MAX_DOWNLOAD_BYTES,
      maxBodyLength: MAX_DOWNLOAD_BYTES,
      validateStatus: (status) => status >= 200 && status < 400,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; BrokrGeoImporter/1.0; +https://brokr.ro) AppleWebKit/537.36",
        Accept: "application/pdf,text/html,text/plain,text/csv,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "ro-RO,ro;q=0.9,en;q=0.5",
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers?.location;
      if (!location || hop === MAX_REDIRECTS) {
        throw new Error("URL-ul a produs prea multe redirecționări sau o redirecționare invalidă.");
      }
      const nextResolved = new URL(String(location), currentUrl).toString();
      currentUrl = await assertSafeExternalUrl(nextResolved);
      continue;
    }

    const buffer = Buffer.from(response.data);
    if (buffer.byteLength === 0) {
      throw new Error("Sursa externă a returnat un conținut gol.");
    }
    if (buffer.byteLength > MAX_DOWNLOAD_BYTES) {
      throw new Error("Fișierul descărcat depășește limita maximă de 15 MB.");
    }

    const contentType = String(response.headers?.["content-type"] || "").toLowerCase();
    return {
      buffer,
      contentType,
      finalUrl: currentUrl.toString(),
    };
  }

  throw new Error("Nu s-a putut descărca resursa externă.");
}

function isPdfBuffer(buffer: Buffer, contentType?: string, fileNameOrUrl?: string): boolean {
  if (buffer.byteLength >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return true;
  }
  if (contentType && contentType.includes("application/pdf")) {
    return true;
  }
  if (fileNameOrUrl) {
    const clean = fileNameOrUrl.split("?")[0].split("#")[0].toLowerCase();
    if (clean.endsWith(".pdf")) return true;
  }
  return false;
}

function looksLikeHtml(text: string, contentType?: string, fileNameOrUrl?: string): boolean {
  if (contentType && (contentType.includes("text/html") || contentType.includes("application/xhtml"))) {
    return true;
  }
  if (fileNameOrUrl) {
    const clean = fileNameOrUrl.split("?")[0].split("#")[0].toLowerCase();
    if (clean.endsWith(".html") || clean.endsWith(".htm")) return true;
  }
  const head = text.trimStart().slice(0, 500).toLowerCase();
  return (
    head.startsWith("<!doctype html") ||
    head.startsWith("<html") ||
    head.includes("<table") ||
    head.includes("<tbody")
  );
}

/**
 * Extracts structured text from a PDF buffer using pdfjs-dist in Node legacy mode,
 * grouping text items by Y coordinate so multi-column PDF tables remain clean tab-separated rows.
 */
async function extractTextFromPdfBuffer(
  buffer: Buffer
): Promise<{ text: string; pagesParsed: number }> {
  const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
  });

  const pdfDoc = await loadingTask.promise;
  const totalPages = Math.min(pdfDoc.numPages || 0, MAX_PDF_PAGES);
  const pageLines: string[] = [];

  try {
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const rawItems: Array<{ str: string; x: number; y: number; width: number }> = [];

      for (const item of textContent.items || []) {
        if (!item || typeof item.str !== "string") continue;
        const str = item.str.replace(/\u00a0/g, " ");
        if (!str.trim()) continue;
        const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
        rawItems.push({
          str,
          x: Number(transform[4]) || 0,
          y: Number(transform[5]) || 0,
          width: Number(item.width) || 0,
        });
      }

      // Group items into horizontal rows using a 2.5pt Y bucket tolerance
      const rows: Array<{ y: number; items: typeof rawItems }> = [];
      for (const it of rawItems) {
        let matchedRow = rows.find((r) => Math.abs(r.y - it.y) <= 2.5);
        if (!matchedRow) {
          matchedRow = { y: it.y, items: [] };
          rows.push(matchedRow);
        }
        matchedRow.items.push(it);
      }

      // Sort rows top-to-bottom (descending PDF Y) and items left-to-right (ascending X)
      rows.sort((a, b) => b.y - a.y);

      for (const row of rows) {
        row.items.sort((a, b) => a.x - b.x);
        let line = "";
        let prevEndX = -Infinity;
        for (const it of row.items) {
          const piece = it.str.trim();
          if (!piece) continue;
          if (!line) {
            line = piece;
          } else {
            const gap = it.x - prevEndX;
            // Noticeable horizontal column gap -> tab delimiter for table parser
            line += gap > 10 ? `\t${piece}` : ` ${piece}`;
          }
          prevEndX = it.x + Math.max(it.width, piece.length * 4);
        }
        if (line.trim()) {
          pageLines.push(line.trim());
        }
      }

      if (typeof page.cleanup === "function") {
        page.cleanup();
      }
    }
  } finally {
    if (typeof pdfDoc.destroy === "function") {
      await pdfDoc.destroy().catch(() => {});
    }
  }

  return {
    text: pageLines.join("\n"),
    pagesParsed: totalPages,
  };
}

/**
 * Extracts building rows/headings from an HTML document and discovers direct PDF links
 * (useful when an admin enters an official municipality landing page like pmb.ro / amccrs-pmb.ro).
 */
function extractFromHtml(
  html: string,
  baseUrl?: string
): { structuredText: string; fallbackText: string; discoveredPdfUrls: DiscoveredPdfLink[] } {
  const $ = cheerio.load(html);

  // Discover PDF links before stripping chrome
  const seenPdfUrls = new Set<string>();
  const rawPdfLinks: Array<DiscoveredPdfLink & { score: number }> = [];
  $("a[href]").each((_idx, el) => {
    const href = String($(el).attr("href") || "").trim();
    if (!href) return;
    const cleanHref = href.split("?")[0].split("#")[0].toLowerCase();
    if (!cleanHref.endsWith(".pdf")) return;

    let absoluteUrl = href;
    if (baseUrl) {
      try {
        absoluteUrl = new URL(href, baseUrl).toString();
      } catch {
        return;
      }
    } else if (!/^https?:\/\//i.test(href)) {
      return;
    }

    if (seenPdfUrls.has(absoluteUrl)) return;
    seenPdfUrls.add(absoluteUrl);

    const label = $(el).text().replace(/\s+/g, " ").trim() || path.basename(cleanHref);
    const haystack = `${label} ${absoluteUrl}`.toLowerCase();
    let score = 0;
    if (/risc|seismic|consolid|expertiz|amccrs|urgenta|clasa/.test(haystack)) score += 10;
    if (/lista|imobil|cladiri|tabel|anexa/.test(haystack)) score += 5;

    rawPdfLinks.push({
      url: absoluteUrl,
      label: label.slice(0, 120),
      score,
    });
  });

  rawPdfLinks.sort((a, b) => b.score - a.score);
  const discoveredPdfUrls: DiscoveredPdfLink[] = rawPdfLinks
    .slice(0, 5)
    .map(({ url, label }) => ({ url, label }));

  // Remove non-content elements
  $("script, style, noscript, svg, iframe, template, nav, footer").remove();

  const structuredLines: string[] = [];
  $("h1, h2, h3, h4, h5, caption, tr, li").each((_idx, el) => {
    const tag = ((el as any).tagName || "").toLowerCase();
    if (tag === "tr") {
      const cells = $(el)
        .children("th, td")
        .map((_i, cell) => $(cell).text().replace(/\s+/g, " ").trim())
        .get()
        .filter((c) => c.length > 0);
      if (cells.length >= 2) {
        structuredLines.push(cells.join("\t"));
      } else if (cells.length === 1 && cells[0].length >= 6) {
        structuredLines.push(cells[0]);
      }
      return;
    }
    if (tag === "li") {
      // Avoid duplicating nested list containers
      if ($(el).find("li, table").length > 0) return;
      const txt = $(el).text().replace(/\s+/g, " ").trim();
      if (txt.length >= 6) structuredLines.push(txt);
      return;
    }
    const heading = $(el).text().replace(/\s+/g, " ").trim();
    if (heading.length >= 4 && heading.length <= 180) {
      structuredLines.push(heading);
    }
  });

  const fallbackText = htmlToText($.html() || html, {
    wordwrap: false,
    selectors: [
      { selector: "a", options: { ignoreHref: true } },
      { selector: "img", format: "skip" },
    ],
  });

  return {
    structuredText: structuredLines.join("\n"),
    fallbackText,
    discoveredPdfUrls,
  };
}

/**
 * POST /api/platform/geo-grid/seismic-risk/parse
 * Super Admin endpoint: fetches/extracts and parses Romanian seismic risk building lists
 * from (1) external URL (web page or PDF), (2) uploaded file (PDF/CSV/TSV/TXT/HTML/JSON),
 * or (3) pasted text.
 */
export async function handleSeismicRiskParse(req: Request, res: Response): Promise<void> {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const mode = String(body.mode || "").trim();

    if (mode !== "url" && mode !== "file" && mode !== "text") {
      res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Metoda de import invalidă. Valorile permise sunt: url, file, text."
          )
        );
      return;
    }

    let extractedText = "";
    let fallbackText = "";
    let sourceKind: "url_html" | "url_pdf" | "file_pdf" | "file_text" | "paste_text" = "paste_text";
    let sourceLabel = "Text lipit manual";
    let sourceUrl: string | undefined;
    let pagesParsed: number | undefined;
    let discoveredPdfUrls: DiscoveredPdfLink[] = [];

    if (mode === "url") {
      const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
      if (!rawUrl) {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Introdu un URL extern valid."));
        return;
      }

      const fetched = await fetchSafeExternalResource(rawUrl);
      sourceUrl = fetched.finalUrl;
      sourceLabel = fetched.finalUrl;

      if (isPdfBuffer(fetched.buffer, fetched.contentType, fetched.finalUrl)) {
        sourceKind = "url_pdf";
        const pdfResult = await extractTextFromPdfBuffer(fetched.buffer);
        extractedText = pdfResult.text;
        pagesParsed = pdfResult.pagesParsed;
      } else {
        const rawDecoded = fetched.buffer.toString("utf8");
        if (looksLikeHtml(rawDecoded, fetched.contentType, fetched.finalUrl)) {
          sourceKind = "url_html";
          const htmlRes = extractFromHtml(rawDecoded, fetched.finalUrl);
          extractedText = htmlRes.structuredText;
          fallbackText = htmlRes.fallbackText;
          discoveredPdfUrls = htmlRes.discoveredPdfUrls;
        } else {
          sourceKind = "url_html";
          extractedText = rawDecoded;
        }
      }
    } else if (mode === "file") {
      const fileName =
        typeof body.fileName === "string" && body.fileName.trim()
          ? path.basename(body.fileName.trim()).slice(0, 140)
          : "fisier_risc_seismic";
      const mimeType = typeof body.mimeType === "string" ? body.mimeType.toLowerCase() : "";
      const fileBase64 = typeof body.fileBase64 === "string" ? body.fileBase64.trim() : "";

      if (!fileBase64) {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Fișierul încărcat lipsește sau este gol."));
        return;
      }

      const ext = path.extname(fileName).toLowerCase();
      if (ext && !ALLOWED_UPLOAD_EXTS.has(ext)) {
        res
          .status(400)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Tip de fișier neacceptat. Folosește PDF, CSV, TSV, TXT, HTML sau JSON."
            )
          );
        return;
      }

      const cleanedBase64 = fileBase64.includes(",")
        ? fileBase64.slice(fileBase64.indexOf(",") + 1)
        : fileBase64;
      const buffer = Buffer.from(cleanedBase64, "base64");
      if (buffer.byteLength === 0) {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Fișierul încărcat nu conține date."));
        return;
      }
      if (buffer.byteLength > MAX_UPLOAD_BYTES) {
        res
          .status(413)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Fișierul depășește limita maximă admisă de 14 MB."
            )
          );
        return;
      }

      sourceLabel = fileName;
      if (isPdfBuffer(buffer, mimeType, fileName)) {
        sourceKind = "file_pdf";
        const pdfResult = await extractTextFromPdfBuffer(buffer);
        extractedText = pdfResult.text;
        pagesParsed = pdfResult.pagesParsed;
      } else {
        sourceKind = "file_text";
        const rawDecoded = buffer.toString("utf8");
        if (looksLikeHtml(rawDecoded, mimeType, fileName)) {
          const htmlRes = extractFromHtml(rawDecoded);
          extractedText = htmlRes.structuredText;
          fallbackText = htmlRes.fallbackText;
          discoveredPdfUrls = htmlRes.discoveredPdfUrls;
        } else {
          extractedText = rawDecoded;
        }
      }
    } else {
      const rawText = typeof body.text === "string" ? body.text : "";
      if (!rawText.trim()) {
        res
          .status(400)
          .json(createErrorResponse("VALIDATION_ERROR", "Lipește textul sau tabelul de procesat."));
        return;
      }
      if (rawText.length > MAX_TEXT_CHARS) {
        res
          .status(413)
          .json(
            createErrorResponse(
              "VALIDATION_ERROR",
              "Textul lipit depășește limita maximă de 8 milioane de caractere."
            )
          );
        return;
      }
      sourceKind = "paste_text";
      sourceLabel = "Text lipit manual";
      if (looksLikeHtml(rawText)) {
        const htmlRes = extractFromHtml(rawText);
        extractedText = htmlRes.structuredText;
        fallbackText = htmlRes.fallbackText;
        discoveredPdfUrls = htmlRes.discoveredPdfUrls;
      } else {
        extractedText = rawText;
      }
    }

    let parsed: SeismicParseResult = parseSeismicRiskText(extractedText);
    if (parsed.items.length === 0 && fallbackText.trim()) {
      const fallbackParsed = parseSeismicRiskText(fallbackText);
      if (fallbackParsed.items.length > 0) {
        parsed = fallbackParsed;
        extractedText = fallbackText;
      }
    }

    res.json(
      createSuccessResponse({
        items: parsed.items,
        detectedFormat: parsed.detectedFormat,
        sourceKind,
        sourceLabel,
        ...(sourceUrl ? { sourceUrl } : {}),
        totalLinesScanned: parsed.totalLinesScanned,
        skippedLines: parsed.skippedLines,
        categoryBreakdown: parsed.categoryBreakdown,
        extractedChars: extractedText.length,
        ...(typeof pagesParsed === "number" ? { pagesParsed } : {}),
        ...(discoveredPdfUrls.length > 0 ? { discoveredPdfUrls } : {}),
      })
    );
  } catch (err: any) {
    const message = err?.message || "Nu s-a putut procesa sursa pentru stratul Risc seismic.";
    const isClientError =
      err?.code === "ENOTFOUND" ||
      err?.code === "ECONNREFUSED" ||
      err?.code === "ETIMEDOUT" ||
      /invalid|permise|blocat|rezolvat|privat|gol|depășește|format/i.test(message);

    logger.warn("Seismic risk parse error", { message, code: err?.code });
    res
      .status(isClientError ? 400 : 500)
      .json(createErrorResponse(isClientError ? "VALIDATION_ERROR" : "INTERNAL_ERROR", message));
  }
}
