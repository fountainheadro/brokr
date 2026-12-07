import * as cheerio from "cheerio";
import type { Request, Response } from "express";
import {
  extractPhoneFromOlxHtml,
  extractValidRoPhone,
} from "../utils/utl_olx-phone-extractor";

export function parseOlxPrerenderedState($: any): any | null {
  let parsed: any = null;
  $("script").each((_: any, el: any) => {
    if (parsed) return;
    const raw = $(el).html() || "";
    const marker = "window.__PRERENDERED_STATE__";
    const idx = raw.indexOf(marker);
    if (idx === -1) return;

    let cursor = raw.indexOf("=", idx + marker.length);
    if (cursor === -1) return;
    cursor++;
    while (cursor < raw.length && /\s/.test(raw[cursor])) cursor++;

    const ch = raw[cursor];
    if (ch === '"') {
      let end = cursor + 1;
      let escaped = false;
      while (end < raw.length) {
        const c = raw[end];
        if (escaped) {
          escaped = false;
        } else if (c === "\\") {
          escaped = true;
        } else if (c === '"') {
          break;
        }
        end++;
      }
      if (end < raw.length) {
        try {
          const decodedStr = JSON.parse(raw.slice(cursor, end + 1));
          parsed = typeof decodedStr === "string" ? JSON.parse(decodedStr) : decodedStr;
        } catch {}
      }
    } else if (ch === "{") {
      let depth = 0;
      let inStr = false;
      let escaped = false;
      let end = cursor;
      while (end < raw.length) {
        const c = raw[end];
        if (inStr) {
          if (escaped) escaped = false;
          else if (c === "\\") escaped = true;
          else if (c === '"') inStr = false;
        } else {
          if (c === '"') inStr = true;
          else if (c === "{") depth++;
          else if (c === "}") {
            depth--;
            if (depth === 0) break;
          }
        }
        end++;
      }
      if (depth === 0) {
        try {
          parsed = JSON.parse(raw.slice(cursor, end + 1));
        } catch {}
      }
    }
  });
  return parsed;
}

export function isBotChallengePage(html: string): boolean {
  if (!html || typeof html !== "string") return false;
  if (html.length > 60_000) return false;
  const lower = html.toLowerCase();
  if (
    lower.includes("<title>just a moment") ||
    lower.includes("<title>attention required! | cloudflare") ||
    lower.includes("<title>cookie check</title>") ||
    lower.includes("cf-browser-verification") ||
    lower.includes("enable javascript and cookies to continue") ||
    lower.includes("/__cf_chl_")
  ) {
    return true;
  }
  return false;
}

// Dedicated OLX.ro DOM extraction helpers for exact title, description, price, owner, posted date, and parameters
export function extractOlxDomTitle($: ReturnType<typeof cheerio.load>): string {
  const selectors = [
    'div[data-cy="offer_title"] h4',
    'div[data-testid="offer_title"] h4',
    '[data-cy="offer_title"] h4',
    '[data-testid="offer_title"] h4',
    'div[data-cy="offer_title"] h1',
    'div[data-testid="offer_title"] h1',
    'div[data-cy="offer_title"]',
    'div[data-testid="offer_title"]',
  ];
  for (const sel of selectors) {
    const txt = $(sel).first().text().replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
    if (txt) return txt;
  }
  return "";
}

export function extractOlxDomDescription($: ReturnType<typeof cheerio.load>): string {
  const selectors = [
    'div[data-cy="ad_description"] div.text-background-action-primary.leading-body-base.whitespace-pre-line',
    'div[data-testid="ad_description"] div.text-background-action-primary.leading-body-base.whitespace-pre-line',
    'div[data-cy="ad_description"] div.text-background-action-primary.whitespace-pre-line',
    'div[data-testid="ad_description"] div.text-background-action-primary.whitespace-pre-line',
    '[data-cy="ad_description"] div[class*="text-background-action-primary"][class*="whitespace-pre-line"]',
    '[data-testid="ad_description"] div[class*="text-background-action-primary"][class*="whitespace-pre-line"]',
    '[data-cy="ad_description"] div[class*="whitespace-pre-line"]',
    '[data-testid="ad_description"] div[class*="whitespace-pre-line"]',
    'div.text-background-action-primary.leading-body-base.whitespace-pre-line',
    'div.text-background-action-primary.whitespace-pre-line',
    'div[class*="text-background-action-primary"][class*="whitespace-pre-line"]',
    'div[data-cy="ad_description"]',
    'div[data-testid="ad_description"]',
  ];
  for (const sel of selectors) {
    const el = $(sel).first();
    if (!el.length) continue;
    const $clone = el.clone();
    $clone.find("script, style, button").remove();
    // If falling back to the outer ad_description container, strip the "Descriere" heading wrapper
    if (sel.endsWith('[data-cy="ad_description"]') || sel.endsWith('[data-testid="ad_description"]')) {
      $clone.find("h2, h3, [data-nx-name='NexusHeading']").each((_, heading) => {
        const hTxt = $(heading).text().trim().toLowerCase();
        if (hTxt === "descriere") {
          $(heading).remove();
        }
      });
    }
    $clone.find("br").replaceWith("\n");
    const cleaned = $clone
      .text()
      .replace(/\r\n/g, "\n")
      .replace(/\u00A0/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (cleaned && cleaned.toLowerCase() !== "descriere") {
      return cleaned;
    }
  }
  return "";
}

export function extractOlxDomPrice($: ReturnType<typeof cheerio.load>): string {
  const selectors = [
    'div[data-testid="ad-price-container"] h3',
    '[data-testid="ad-price-container"] h3',
    'div[data-testid="ad-price-container"]',
    '[data-testid="ad-price-container"]',
  ];
  for (const sel of selectors) {
    const txt = $(sel).first().text().replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
    if (txt && /\d/.test(txt)) return txt;
  }
  return "";
}

export function extractOlxDomOwner($: ReturnType<typeof cheerio.load>): string {
  const selectors = [
    'h4[data-testid="user-profile-user-name"]',
    '[data-testid="user-profile-user-name"]',
  ];
  for (const sel of selectors) {
    const txt = $(sel).first().text().replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
    if (txt) return txt;
  }
  return "";
}

export function parseRomanianPostedAtDate(rawText: string): string | null {
  const cleaned = String(rawText || "")
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;

  const norm = cleaned
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  const now = new Date();
  const timeMatch = norm.match(/\b(\d{1,2}):(\d{2})\b/);
  const hh = timeMatch ? Math.min(23, parseInt(timeMatch[1], 10)) : 0;
  const mm = timeMatch ? Math.min(59, parseInt(timeMatch[2], 10)) : 0;

  if (/\b(azi|astazi)\b/.test(norm)) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hh, mm, 0));
    return d.toISOString();
  }
  if (/\bieri\b/.test(norm)) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1, hh, mm, 0));
    return d.toISOString();
  }

  const months: Record<string, number> = {
    ianuarie: 0, ian: 0,
    februarie: 1, feb: 1,
    martie: 2, mar: 2,
    aprilie: 3, apr: 3,
    mai: 4,
    iunie: 5, iun: 5,
    iulie: 6, iul: 6,
    august: 7, aug: 7,
    septembrie: 8, sep: 8, sept: 8,
    octombrie: 9, oct: 9,
    noiembrie: 10, noi: 10, nov: 10,
    decembrie: 11, dec: 11,
  };

  const relMatch = norm.match(/\bacum\s+(\d+)\s+(minut|minute|ora|ore|zi|zile)\b/);
  if (relMatch) {
    const qty = parseInt(relMatch[1], 10);
    const unit = relMatch[2];
    if (Number.isFinite(qty) && qty >= 0) {
      const deltaMs = unit.startsWith("minut")
        ? qty * 60 * 1000
        : unit.startsWith("or")
          ? qty * 3600 * 1000
          : qty * 86400 * 1000;
      return new Date(now.getTime() - deltaMs).toISOString();
    }
  }

  const roDateMatch = norm.match(/\b(\d{1,2})\s+([a-z]+)\s+(\d{4})\b/);
  if (roDateMatch) {
    const day = parseInt(roDateMatch[1], 10);
    const monthIdx = months[roDateMatch[2]];
    const year = parseInt(roDateMatch[3], 10);
    if (monthIdx !== undefined && day >= 1 && day <= 31 && year >= 2000 && year <= 2100) {
      return new Date(Date.UTC(year, monthIdx, day, hh, mm, 0)).toISOString();
    }
  }

  const roShortDateMatch = norm.match(/\b(\d{1,2})\s+([a-z]{3,12})\b/);
  if (roShortDateMatch) {
    const day = parseInt(roShortDateMatch[1], 10);
    const monthIdx = months[roShortDateMatch[2]];
    if (monthIdx !== undefined && day >= 1 && day <= 31) {
      let year = now.getUTCFullYear();
      let candidate = new Date(Date.UTC(year, monthIdx, day, hh, mm, 0));
      if (candidate.getTime() - now.getTime() > 7 * 86400 * 1000) {
        year -= 1;
        candidate = new Date(Date.UTC(year, monthIdx, day, hh, mm, 0));
      }
      return candidate.toISOString();
    }
  }

  const dotDateMatch = norm.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/);
  if (dotDateMatch) {
    const day = parseInt(dotDateMatch[1], 10);
    const month = parseInt(dotDateMatch[2], 10) - 1;
    const year = parseInt(dotDateMatch[3], 10);
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31 && year >= 2000 && year <= 2100) {
      return new Date(Date.UTC(year, month, day, hh, mm, 0)).toISOString();
    }
  }

  return null;
}

export function extractOlxDomPostedAt($: ReturnType<typeof cheerio.load>): {
  rawText: string;
  cleanLabel: string;
  isoDate: string | null;
} {
  const selectors = [
    'span[data-cy="ad-posted-at"]',
    'span[data-testid="ad-posted-at"]',
    '[data-cy="ad-posted-at"]',
    '[data-testid="ad-posted-at"]',
  ];
  for (const sel of selectors) {
    const el = $(sel).first();
    if (!el.length) continue;
    const rawText = el.text().replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
    if (!rawText) continue;
    const cleanLabel = rawText.replace(/^postat\s*:?\s*/i, "").trim() || rawText;
    const isoDate = parseRomanianPostedAtDate(rawText);
    return { rawText, cleanLabel, isoDate };
  }
  return { rawText: "", cleanLabel: "", isoDate: null };
}

export interface OlxDomParametersResult {
  hasContainer: boolean;
  isPrivateSeller: boolean;
  isAgency: boolean;
  sellerType: "Persoana fizica" | "Agentie" | "";
  suprafataUtila: string;
  anConstructie: string;
  etaj: string;
  compartimentare: string;
  camere: string;
  rawItems: string[];
}

export function extractOlxDomParameters($: ReturnType<typeof cheerio.load>): OlxDomParametersResult {
  const result: OlxDomParametersResult = {
    hasContainer: false,
    isPrivateSeller: false,
    isAgency: false,
    sellerType: "",
    suprafataUtila: "",
    anConstructie: "",
    etaj: "",
    compartimentare: "",
    camere: "",
    rawItems: [],
  };

  const $container = $(
    'div[data-testid="ad-parameters-container"], [data-testid="ad-parameters-container"]'
  ).first();
  if (!$container.length) {
    return result;
  }

  result.hasContainer = true;
  const $items = $container.find("p");
  const elements = $items.length > 0 ? $items : $container.children();

  elements.each((_, el) => {
    const txt = $(el).text().replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
    if (!txt) return;
    result.rawItems.push(txt);

    const norm = txt
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

    if (/\bpersoana\s+fizica\b/.test(norm)) {
      result.isPrivateSeller = true;
      result.sellerType = "Persoana fizica";
    }

    const surfMatch = txt.match(/suprafa[tțţ][aă]?\s*util[aă]?\s*:\s*([\d.,]+)/i);
    if (surfMatch && !result.suprafataUtila) {
      result.suprafataUtila = surfMatch[1].replace(",", ".");
    }

    const yearMatch = txt.match(/an\s+construc[tțţ]ie\s*:\s*(.+)$/i);
    if (yearMatch && !result.anConstructie) {
      result.anConstructie = yearMatch[1].trim();
    }

    const floorMatch = txt.match(/etaj\s*:\s*(.+)$/i);
    if (floorMatch && !result.etaj) {
      const fv = floorMatch[1].trim();
      result.etaj = /^\d+$/.test(fv) ? `Etaj ${fv}` : fv;
    }

    const compMatch = txt.match(/compartimentare\s*:\s*(.+)$/i);
    if (compMatch && !result.compartimentare) {
      const cv = compMatch[1].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (cv.includes("semidecomandat")) result.compartimentare = "Semidecomandat";
      else if (cv.includes("nedecomandat")) result.compartimentare = "Nedecomandat";
      else if (cv.includes("circular")) result.compartimentare = "Circular";
      else if (cv.includes("decomandat")) result.compartimentare = "Decomandat";
    }

    const roomsMatch = txt.match(/(?:num[aă]r\s+camere|camere)\s*:\s*(.+)$/i);
    if (roomsMatch && !result.camere) {
      const rv = roomsMatch[1].toLowerCase();
      if (rv.includes("garsonier")) result.camere = "1";
      else {
        const digits = rv.match(/\d+/);
        if (digits) result.camere = digits[0];
      }
    }
  });

  if (result.rawItems.length > 0 && !result.isPrivateSeller) {
    result.isAgency = true;
    result.sellerType = "Agentie";
  }

  return result;
}

export function parseDomPriceString(priceStr: string): { value: number; currency: "EUR" | "RON" } {
  const cleaned = String(priceStr || "").replace(/\u00A0/g, " ").trim();
  const lower = cleaned.toLowerCase();
  const currency: "EUR" | "RON" = lower.includes("ron") || lower.includes("lei") ? "RON" : "EUR";
  const m = cleaned.match(/(\d[\d\s.,]*)/);
  if (!m) return { value: 0, currency };
  const withoutDecimals = m[1].trim().replace(/[.,]\d{1,2}$/, "");
  const value = parseInt(withoutDecimals.replace(/[^0-9]/g, ""), 10) || 0;
  return { value, currency };
}

export function cleanHtmlDescriptionPreservingLines(raw: string): string {
  return String(raw || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\u00A0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Extracts price, phone number, owner name, title, description, posted date,
 * and seller type from storia.ro or olx.ro HTML snippets.
 */
export function extractListingDetails(html: string, url: string = "") {
  const $ = cheerio.load(html || "");

  let source: "storia" | "olx" | null = null;
  if (url.includes("storia.ro") || $('[data-cy*="storia"]').length > 0 || $('[data-sentry-component]').length > 0) {
    source = "storia";
  } else if (
    url.includes("olx.ro") ||
    $('[data-cy="offer_title"], [data-testid="offer_title"], [data-testid="ad-price-container"], [data-testid="ad-parameters-container"]').length > 0 ||
    $('[data-testid*="ad"]').length > 0 ||
    $('[data-nx-name]').length > 0
  ) {
    source = "olx";
  }

  if (!source) {
    if ($('strong[data-cy="adPageHeaderPrice"], [data-sentry-element="Price"], div[data-sentry-component="MainPriceWrapper"]').length > 0) {
      source = "storia";
    } else if ($('div[data-testid="ad-price-container"], h3[data-nx-name="H3"]').length > 0) {
      source = "olx";
    }
  }

  let rawPrice: string | null = null;
  let rawPhone: string | null = null;
  let rawOwner: string | null = null;
  let rawTitle: string | null = null;
  let rawDescription: string | null = null;
  let postedAtRaw: string | null = null;
  let postedAtIso: string | null = null;
  let isPrivateSeller: boolean | null = null;
  let isAgency: boolean | null = null;
  let olxParameters: OlxDomParametersResult | null = null;

  const normalizeText = (text: string | null | undefined): string | null => {
    if (!text) return null;
    const cleaned = text.replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
    return cleaned || null;
  };

  const cleanPrice = (text: string | null | undefined): string | null => {
    if (!text) return null;
    let cleaned = text.replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
    const lower = cleaned.toLowerCase();
    const hasLuna = /\/(?:lun[aă]|luni|month)\b/i.test(cleaned);

    if (lower.includes("ron") || lower.includes("lei")) {
      const digits = parseFloat(cleaned.replace(/[^0-9.,]/g, "").replace(",", "."));
      if (!isNaN(digits) && digits > 0) {
        const eurVal = Math.round(digits / 5.0);
        cleaned = `${eurVal} €${hasLuna ? " / lună" : ""}`;
      }
    }
    return cleaned || null;
  };

  if (source === "storia") {
    const priceEl = $('strong[data-cy="adPageHeaderPrice"]').first()
      .add('[data-sentry-element="Price"]').first()
      .add('div[data-sentry-component="MainPriceWrapper"] strong').first();
    if (priceEl.length) rawPrice = priceEl.text();

    const phoneEl = $('a[data-cy="phone-number.number-button"]').first()
      .add('div[data-sentry-component="PhoneNumber"] a[href^="tel:"]').first();
    if (phoneEl.length) {
      rawPhone = phoneEl.attr("href")?.replace("tel:", "") || phoneEl.text();
    } else {
      const telHref = $('a[href^="tel:"]').first().attr("href");
      if (telHref) rawPhone = telHref.replace("tel:", "");
    }

    const ownerEl = $('p.truncate.font-bold').first()
      .add('p[class*="truncate"][class*="font-bold"]').first();
    if (ownerEl.length) rawOwner = ownerEl.text();
  } else if (source === "olx") {
    const olxPrice = extractOlxDomPrice($);
    if (olxPrice) {
      rawPrice = olxPrice;
    } else {
      const priceEl = $('h3[data-nx-name="H3"]').first();
      if (priceEl.length) rawPrice = priceEl.text();
    }

    const olxTitle = extractOlxDomTitle($);
    if (olxTitle) rawTitle = olxTitle;

    const olxDesc = extractOlxDomDescription($);
    if (olxDesc) rawDescription = olxDesc;

    const revealedOlxPhone = extractPhoneFromOlxHtml(html);
    if (revealedOlxPhone) {
      rawPhone = revealedOlxPhone;
    }

    const olxOwner = extractOlxDomOwner($);
    if (olxOwner) rawOwner = olxOwner;

    const olxPostedAt = extractOlxDomPostedAt($);
    if (olxPostedAt.rawText) {
      postedAtRaw = olxPostedAt.cleanLabel;
      postedAtIso = olxPostedAt.isoDate;
    }

    const params = extractOlxDomParameters($);
    olxParameters = params;
    if (params.hasContainer) {
      isPrivateSeller = params.isPrivateSeller;
      isAgency = params.isAgency;
    }
  }

  if (!rawPrice) {
    const fallbackPrice = $('strong[data-cy="adPageHeaderPrice"], div[data-testid="ad-price-container"] h3, [data-sentry-element="Price"]').first();
    if (fallbackPrice.length) rawPrice = fallbackPrice.text();
  }
  if (!rawPhone && source !== "olx") {
    const fallbackPhone = $('a[data-cy="phone-number.number-button"], a[data-testid="contact-phone"], a[href^="tel:"]').first();
    if (fallbackPhone.length) {
      const candidate = fallbackPhone.attr("href")?.replace("tel:", "") || fallbackPhone.text();
      rawPhone = extractValidRoPhone(candidate);
    }
  }
  if (!rawOwner) {
    const fallbackOwner = $('p.truncate.font-bold, h4[data-testid="user-profile-user-name"]').first();
    if (fallbackOwner.length) rawOwner = fallbackOwner.text();
  }

  return {
    source: source || null,
    title: normalizeText(rawTitle),
    description: rawDescription,
    price: cleanPrice(rawPrice),
    phone_number: normalizeText(rawPhone),
    owner_name: normalizeText(rawOwner),
    posted_at: postedAtRaw,
    posted_at_iso: postedAtIso,
    is_private_seller: isPrivateSeller,
    is_agency: isAgency,
    parameters: olxParameters,
  };
}

export function handleParseListingHtml(req: Request, res: Response) {
  try {
    const { html, url } = req.body;
    const result = extractListingDetails(html || "", url || "");
    res.json(result);
  } catch {
    res.status(500).json({ source: null, price: null, phone_number: null, owner_name: null });
  }
}
