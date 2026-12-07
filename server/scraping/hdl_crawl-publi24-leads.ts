import * as cheerio from "cheerio";
import type { Request, Response } from "express";
import { logger } from "../../src/core/logger/logger";
import { resolveAreaFromAd } from "../../src/utils/zoneResolutionUtils";
import {
  DEFAULT_OLX_LEAD_FILTERS,
  matchesOlxLeadFilter,
  normalizeRoText,
  type OlxLeadFilters,
} from "../../src/utils/olxFilterUtils";
import {
  safeFetchExternal,
  validateSafeExternalUrl,
} from "../security/sec_url-validator";
import {
  extractPhoneFromVisibleText,
  extractValidRoPhone,
} from "../utils/utl_olx-phone-extractor";
import {
  cleanHtmlDescriptionPreservingLines,
  isBotChallengePage,
  parseDomPriceString,
  parseRomanianPostedAtDate,
} from "./svc_listing-parser";

const PUBLI24_CATEGORY_SLUGS: Record<string, string> = {
  Apartament: "apartamente",
  "Casa/Vila": "case",
  Teren: "terenuri",
  "Spatiu Birou": "spatii-comerciale",
  "Spatiu Comercial": "spatii-comerciale",
  "Spatiu Industrial": "spatii-comerciale",
};

function isAllowedPubli24Host(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "publi24.ro" || host === "www.publi24.ro" || host.endsWith(".publi24.ro");
  } catch {
    return false;
  }
}

function normalizePubli24Url(u: string): string {
  try {
    const parsed = new URL(u.trim());
    return `${parsed.origin}${parsed.pathname}`.toLowerCase().replace(/\/+$/, "");
  } catch {
    return String(u || "").split("?")[0].trim().toLowerCase().replace(/\/+$/, "");
  }
}

export function extractPubli24SlugId(u: string): string {
  const m = String(u || "").match(/\/([a-z0-9]{12,40})\.html(?:$|\?)/i);
  return m ? m[1].toLowerCase() : "";
}

function inferPubli24Category(title: string, url: string): string {
  const hay = normalizeRoText(`${title} ${url}`);
  if (hay.includes("/terenuri/") || hay.includes("teren")) return "Teren";
  if (hay.includes("/case/") || hay.includes("casa") || hay.includes("vila")) return "Casa/Vila";
  if (hay.includes("birou") || hay.includes("birouri")) return "Spatiu Birou";
  if (hay.includes("hala") || hay.includes("depozit") || hay.includes("industrial")) return "Spatiu Industrial";
  if (hay.includes("/spatii-comerciale/") || hay.includes("spatiu comercial")) return "Spatiu Comercial";
  return "Apartament";
}

const PUBLI24_ROOM_PATHS: Record<string, string> = {
  "1": "apartamente/garsoniera",
  "2": "apartamente/apartamente-2-camere",
  "3": "apartamente/apartamente-3-camere",
  "4+": "apartamente/apartamente-4-camere",
};

function buildPubli24SearchUrls(filters: OlxLeadFilters, page: number): string[] {
  const txSlugs: string[] =
    filters.transactionType === "Vânzare"
      ? ["de-vanzare"]
      : filters.transactionType === "Închiriere"
        ? ["de-inchiriat"]
        : ["de-inchiriat", "de-vanzare"];

  const selectedCats = (filters.categories || [])
    .map((c) => PUBLI24_CATEGORY_SLUGS[c])
    .filter(Boolean);
  const baseCats = selectedCats.length > 0 ? Array.from(new Set(selectedCats)) : [""];

  const catSlugs: string[] = [];
  for (const cat of baseCats) {
    if (
      (cat === "apartamente" || cat === "") &&
      Array.isArray(filters.rooms) &&
      filters.rooms.length > 0
    ) {
      for (const r of filters.rooms) {
        const roomPath = PUBLI24_ROOM_PATHS[r];
        if (roomPath) catSlugs.push(roomPath);
      }
    } else {
      catSlugs.push(cat);
    }
  }
  const uniqueCatSlugs = catSlugs.length > 0 ? Array.from(new Set(catSlugs)) : [""];

  const urls: string[] = [];
  for (const tx of txSlugs) {
    for (const cat of uniqueCatSlugs) {
      const pathPart = cat ? `${tx}/${cat}/bucuresti` : `${tx}/bucuresti`;
      const qs = new URLSearchParams();
      qs.set("commercial", "false");
      if (page > 1) qs.set("pag", String(page));
      if (filters.searchText.trim()) qs.set("q", filters.searchText.trim());
      const priceMin = parseInt(String(filters.priceMin || "").replace(/[^\d]/g, ""), 10);
      const priceMax = parseInt(String(filters.priceMax || "").replace(/[^\d]/g, ""), 10);
      if (Number.isFinite(priceMin) && priceMin > 0) qs.set("minprice", String(priceMin));
      if (Number.isFinite(priceMax) && priceMax > 0) qs.set("maxprice", String(priceMax));

      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      urls.push(`https://www.publi24.ro/anunturi/imobiliare/${pathPart}/${suffix}`);
    }
  }
  return urls.slice(0, 6);
}

function isForbiddenPubli24Image(urlStr: string): boolean {
  const low = urlStr.toLowerCase();
  return (
    !low.startsWith("http") ||
    low.includes("logo") ||
    low.includes("avatar") ||
    low.includes("icon") ||
    low.includes("sprite") ||
    low.includes(".svg") ||
    low.includes("placeholder") ||
    low.includes("no-image")
  );
}

function promotePubli24ImageUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  // Upgrade common Publi24 thumbnail segments to full-size when applicable
  return trimmed.replace(/\/(thumb|small|medium)\//i, "/big/");
}

function extractPubli24Specs($: ReturnType<typeof cheerio.load>): {
  camere: string;
  suprafataUtila: string;
  compartimentare: string;
  etaj: string;
  anConstructie: string;
  sellerType: string;
  ownerName: string;
} {
  const specs: Record<string, string> = {};

  $(".attribute-item, .article-attributes li, .detail-info li, table tr").each((_i, el) => {
    const label = normalizeRoText(
      $(el).find(".attribute-label, .label, th, span:first-child").first().text()
    );
    const val = $(el)
      .find(".attribute-value, .value, td:last-child, span:last-child")
      .last()
      .text()
      .replace(/\s+/g, " ")
      .trim();
    if (label && val && label !== normalizeRoText(val)) {
      specs[label] = val;
    }
  });

  const findSpec = (needles: string[]): string => {
    for (const [k, v] of Object.entries(specs)) {
      if (needles.some((n) => k.includes(n))) return v;
    }
    return "";
  };

  const camereRaw = findSpec(["camere", "nr. camere", "numar camere"]);
  const roomsNum = parseInt(camereRaw.replace(/[^\d]/g, ""), 10);
  const camere =
    Number.isFinite(roomsNum) && roomsNum > 0
      ? roomsNum >= 4
        ? "4+"
        : String(roomsNum)
      : "";

  const suprafataRaw = findSpec(["suprafata utila", "suprafata"]);
  const surfMatch = suprafataRaw.match(/(\d+(?:[.,]\d+)?)/);
  const suprafataUtila = surfMatch ? surfMatch[1].replace(",", ".") : "";

  const compartimentare = findSpec(["compartimentare"]);
  const etaj = findSpec(["etaj"]);
  const anRaw = findSpec(["an constructie", "anul constructiei"]);
  const anMatch = anRaw.match(/\b(19\d{2}|20\d{2})\b/);
  const anConstructie = anMatch ? anMatch[1] : "";

  const sellerType = findSpec(["tip vanzator", "vanzator", "oferit de", "tip oferta"]);
  const ownerName =
    $(".userdata .name, .user-name, [itemprop='seller'] [itemprop='name'], .seller-name")
      .first()
      .text()
      .replace(/\s+/g, " ")
      .trim() || "Proprietar Publi24";

  return {
    camere,
    suprafataUtila,
    compartimentare,
    etaj,
    anConstructie,
    sellerType,
    ownerName,
  };
}

/**
 * Batch discover & crawl newest private-owner listings from Publi24.ro (Super Admin only).
 */
export async function handleCrawlPubli24Leads(req: Request, res: Response) {
  try {
    const rawFilters =
      req.body?.filters && typeof req.body.filters === "object" ? req.body.filters : {};
    const filters: OlxLeadFilters = {
      searchText:
        typeof rawFilters.searchText === "string"
          ? rawFilters.searchText
          : DEFAULT_OLX_LEAD_FILTERS.searchText,
      transactionType:
        rawFilters.transactionType === "Vânzare" || rawFilters.transactionType === "Închiriere"
          ? rawFilters.transactionType
          : "",
      categories: Array.isArray(rawFilters.categories) ? rawFilters.categories.map(String) : [],
      rooms: Array.isArray(rawFilters.rooms) ? rawFilters.rooms.map(String) : [],
      compartimentare: Array.isArray(rawFilters.compartimentare)
        ? rawFilters.compartimentare.map(String)
        : [],
      priceMin:
        typeof rawFilters.priceMin === "string" || typeof rawFilters.priceMin === "number"
          ? String(rawFilters.priceMin)
          : "",
      priceMax:
        typeof rawFilters.priceMax === "string" || typeof rawFilters.priceMax === "number"
          ? String(rawFilters.priceMax)
          : "",
      surfaceMin:
        typeof rawFilters.surfaceMin === "string" || typeof rawFilters.surfaceMin === "number"
          ? String(rawFilters.surfaceMin)
          : "",
      surfaceMax:
        typeof rawFilters.surfaceMax === "string" || typeof rawFilters.surfaceMax === "number"
          ? String(rawFilters.surfaceMax)
          : "",
      constructie: Array.isArray(rawFilters.constructie) ? rawFilters.constructie.map(String) : [],
      floors: Array.isArray(rawFilters.floors) ? rawFilters.floors.map(String) : [],
      zones: Array.isArray(rawFilters.zones) ? rawFilters.zones.map(String) : [],
    };

    const startPage = Math.max(1, Math.min(20, parseInt(String(req.body?.page || 1), 10) || 1));
    let currentPage = startPage;
    const limit = Math.max(1, Math.min(48, parseInt(String(req.body?.limit || 10), 10) || 10));
    const rawMinAgeHours = Number(req.body?.minAgeHours);
    const minAgeHours =
      Number.isFinite(rawMinAgeHours) && rawMinAgeHours > 0
        ? Math.min(8760, Math.max(0, rawMinAgeHours))
        : 0;
    const rawMaxAgeHours = Number(req.body?.maxAgeHours);
    const maxAgeHours =
      Number.isFinite(rawMaxAgeHours) && rawMaxAgeHours > 0
        ? Math.min(8760, Math.max(1, rawMaxAgeHours))
        : null;
    const nowMs = Date.now();
    const cutoffOldestMs = maxAgeHours ? nowMs - maxAgeHours * 3600 * 1000 : null;
    const cutoffNewestMs = minAgeHours > 0 ? nowMs - minAgeHours * 3600 * 1000 : null;
    const existingUrlsRaw: string[] = Array.isArray(req.body?.existingUrls)
      ? req.body.existingUrls.map(String)
      : [];

    const seenUrlKeys = new Set<string>(existingUrlsRaw.map(normalizePubli24Url).filter(Boolean));
    const seenSlugIds = new Set<string>(existingUrlsRaw.map(extractPubli24SlugId).filter(Boolean));

    const crawlHeaders = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      "Accept-Language": "ro-RO,ro;q=0.9,en-US;q=0.8,en;q=0.7",
      "Cache-Control": "no-cache",
      Referer: "https://www.publi24.ro/",
    };

    const hasPostFetchFilters =
      filters.zones.length > 0 ||
      filters.compartimentare.length > 0 ||
      filters.constructie.length > 0 ||
      filters.floors.length > 0 ||
      Boolean(filters.surfaceMin.trim()) ||
      Boolean(filters.surfaceMax.trim()) ||
      Boolean(cutoffOldestMs) ||
      Boolean(cutoffNewestMs);
    const maxPagesToScan = hasPostFetchFilters ? 3 : 2;
    const allDiscovered: any[] = [];
    const upstreamErrors: string[] = [];
    const fetchedSearchUrls: string[] = [];

    for (let pageOffset = 0; pageOffset < maxPagesToScan; pageOffset++) {
      currentPage = startPage + pageOffset;
      const searchUrls = buildPubli24SearchUrls(filters, currentPage);
      let pageFoundAny = false;

      for (const targetUrl of searchUrls) {
        if (!isAllowedPubli24Host(targetUrl)) continue;
        fetchedSearchUrls.push(targetUrl);
        try {
          await validateSafeExternalUrl(targetUrl);
        const response = await safeFetchExternal(targetUrl, {
          headers: crawlHeaders,
          timeout: 12000,
          responseType: "text",
        });
        if (response.status >= 400) {
          upstreamErrors.push(`Publi24.ro a returnat codul HTTP ${response.status}.`);
          continue;
        }
        const html =
          typeof response.data === "string" ? response.data : String(response.data || "");
        if (isBotChallengePage(html)) {
          upstreamErrors.push(
            "Publi24.ro a blocat temporar accesul automat (protecție anti-bot / captcha)."
          );
          continue;
        }

        const $ = cheerio.load(html);
        const txFromUrl: "Vânzare" | "Închiriere" = targetUrl.includes("/de-vanzare/")
          ? "Vânzare"
          : "Închiriere";

        const seenOnPage = new Set<string>();
        const cardSelectors =
          ".listing-data, article.listing-item, .article-item, div[data-articleid]";
        const cards = $(cardSelectors);

        const processCard = (el: any) => {
          const $card = $(el);
          const linkEl = $card
            .find('a[href*="/anunturi/imobiliare/"][href*=".html"]')
            .first();
          const href = linkEl.attr("href") || ($card.is("a") ? $card.attr("href") : "") || "";
          if (!href) return;
          const fullUrl = href.startsWith("http")
            ? href
            : `https://www.publi24.ro${href.startsWith("/") ? href : `/${href}`}`;
          if (!isAllowedPubli24Host(fullUrl)) return;
          const normKey = normalizePubli24Url(fullUrl);
          if (seenOnPage.has(normKey)) return;
          seenOnPage.add(normKey);

          const title =
            $card.find("h2, h3, .article-title").first().text().replace(/\s+/g, " ").trim() ||
            linkEl.attr("title")?.trim() ||
            linkEl.text().replace(/\s+/g, " ").trim() ||
            "Anunț Publi24.ro";

          const rawPrice = $card
            .find(".article-price, .price, strong:contains('EUR'), strong:contains('€')")
            .first()
            .text()
            .replace(/\s+/g, " ")
            .trim();
          const parsedPrice = parseDomPriceString(rawPrice);
          const priceEur =
            parsedPrice.value > 0
              ? parsedPrice.currency === "RON"
                ? Math.round(parsedPrice.value / 4.97)
                : parsedPrice.value
              : 0;
          const priceDisplay =
            priceEur > 0
              ? `${priceEur.toLocaleString("ro-RO")} €`
              : rawPrice || "N/A";

          const rawLocation = $card
            .find(".article-location, .location")
            .first()
            .text()
            .replace(/\s+/g, " ")
            .trim();
          const rawDateText = $card
            .find(".article-date, .date, time")
            .first()
            .text()
            .replace(/\s+/g, " ")
            .trim();
          const publishedIso = rawDateText ? parseRomanianPostedAtDate(rawDateText) : null;

          const imgEl = $card.find("img").first();
          const rawImg =
            imgEl.attr("data-src") || imgEl.attr("data-original") || imgEl.attr("src") || "";
          const promotedImg = promotePubli24ImageUrl(rawImg);
          const images =
            promotedImg && !isForbiddenPubli24Image(promotedImg) ? [promotedImg] : [];

          const inferredTx: "Vânzare" | "Închiriere" = fullUrl.includes("/de-vanzare/")
            ? "Vânzare"
            : fullUrl.includes("/de-inchiriat/")
              ? "Închiriere"
              : txFromUrl;

          let inferredRooms = "";
          if (fullUrl.includes("/garsoniera/") || fullUrl.includes("/apartamente-1-camera/")) inferredRooms = "1";
          else if (fullUrl.includes("/apartamente-2-camere/")) inferredRooms = "2";
          else if (fullUrl.includes("/apartamente-3-camere/")) inferredRooms = "3";
          else if (fullUrl.includes("/apartamente-4-camere/")) inferredRooms = "4+";

          let inferredCat = inferPubli24Category(title, fullUrl);
          if (
            inferredCat === "Spatiu Comercial" &&
            filters.categories.length === 1 &&
            (filters.categories[0] === "Spatiu Birou" ||
              filters.categories[0] === "Spatiu Industrial")
          ) {
            inferredCat = filters.categories[0];
          }

          pageFoundAny = true;
          allDiscovered.push({
            url: fullUrl,
            title,
            price: priceDisplay,
            priceNumeric: priceEur,
            currency: "EUR",
            transactionType: inferredTx,
            categoria: inferredCat,
            rooms: inferredRooms,
            zone: rawLocation || "București",
            city: "București",
            ownerName: "Proprietar Publi24",
            ownerPhone: "Nespecificat",
            leadType: "Proprietar",
            coverImage: images[0] || undefined,
            images,
            publishedAt: publishedIso,
            publishedAtLabel: rawDateText,
            portal: "publi24",
            extractedData: {
              originalTitle: title,
              originalDescription: "",
              crmData: {
                detaliiGenerale: {
                  tranzactie: inferredTx,
                  localizare: { oras: "București", zona: [rawLocation || "București"] },
                },
                caracteristici: {
                  detalii: { camere: inferredRooms },
                },
                pret: { detalii: { pret: priceDisplay } },
                descriere: { titlu: title, continut: "" },
              },
            },
          });
        };

        if (cards.length > 0) {
          cards.each((_i, el) => processCard(el));
        } else {
          $('a[href*="/anunturi/imobiliare/"][href*=".html"]').each((_i, el) => {
            processCard($(el).parent());
          });
        }
      } catch (err: any) {
        upstreamErrors.push(err?.message || "Eroare la conectarea cu Publi24.ro");
      }
      }

      if (!pageFoundAny) break;
      if (!hasPostFetchFilters && allDiscovered.length >= Math.max(limit * 3, 24)) break;
    }

    const dedupedMap = new Map<string, any>();
    for (const item of allDiscovered) {
      const normUrl = normalizePubli24Url(item.url);
      const slugId = extractPubli24SlugId(item.url);
      if (seenUrlKeys.has(normUrl) || (slugId && seenSlugIds.has(slugId))) continue;
      if (dedupedMap.has(normUrl)) continue;
      dedupedMap.set(normUrl, item);
    }

    const preFiltered: any[] = [];
    for (const item of dedupedMap.values()) {
      if (item.publishedAt && (cutoffOldestMs || cutoffNewestMs)) {
        const ms = Date.parse(String(item.publishedAt)) || 0;
        if (ms > 0) {
          if (cutoffOldestMs && ms < cutoffOldestMs) continue;
          if (cutoffNewestMs && ms > cutoffNewestMs) continue;
        }
      }
      const quickFilter: OlxLeadFilters = {
        ...filters,
        searchText: "",
        rooms: [],
        compartimentare: [],
        surfaceMin: "",
        surfaceMax: "",
        constructie: [],
        floors: [],
        zones: [],
      };
      if (!matchesOlxLeadFilter(item, quickFilter)) continue;
      preFiltered.push(item);
    }

    if (filters.zones.length > 0) {
      const zoneOnlyFilter: OlxLeadFilters = {
        ...DEFAULT_OLX_LEAD_FILTERS,
        zones: filters.zones,
      };
      preFiltered.sort((a, b) => {
        const am = matchesOlxLeadFilter(a, zoneOnlyFilter) ? 1 : 0;
        const bm = matchesOlxLeadFilter(b, zoneOnlyFilter) ? 1 : 0;
        return bm - am;
      });
    }

    const poolCap = hasPostFetchFilters ? Math.max(limit * 5, 36) : Math.max(limit * 3, 18);
    const candidatePool = preFiltered.slice(0, Math.min(preFiltered.length, poolCap));

    const enrichCandidate = async (item: any): Promise<any | null> => {
      try {
        if (!isAllowedPubli24Host(item.url)) return null;
        await validateSafeExternalUrl(item.url);
        const detailRes = await safeFetchExternal(item.url, {
          headers: crawlHeaders,
          timeout: 9000,
          responseType: "text",
        });
        if (
          detailRes.status === 200 &&
          typeof detailRes.data === "string" &&
          !isBotChallengePage(detailRes.data)
        ) {
          const $ = cheerio.load(detailRes.data);
          const specs = extractPubli24Specs($);

          // Skip agency/company ads when explicitly flagged as agency
          if (
            specs.sellerType &&
            /agen[țt]ie|firm[ăa]|dezvoltator|companie/i.test(specs.sellerType)
          ) {
            return null;
          }

          const fullTitle =
            $("h1").first().text().replace(/\s+/g, " ").trim() || item.title;
          const descRaw =
            $(".article-description, [itemprop='description'], .detail-description")
              .first()
              .html() || "";
          const fullDesc = cleanHtmlDescriptionPreservingLines(descRaw);

          const detailPriceRaw =
            $(".article-price, [itemprop='price'], .detail-price").first().text().trim() ||
            item.price;
          const parsedDetailPrice = parseDomPriceString(detailPriceRaw);
          const finalPriceEur =
            parsedDetailPrice.value > 0
              ? parsedDetailPrice.currency === "RON"
                ? Math.round(parsedDetailPrice.value / 4.97)
                : parsedDetailPrice.value
              : item.priceNumeric || 0;
          const finalPrice =
            finalPriceEur > 0
              ? `${finalPriceEur.toLocaleString("ro-RO")} €`
              : item.price;

          // Collect high-res gallery images
          const gallerySet = new Set<string>();
          $(
            ".gallery a[href], .article-gallery img, .slick-slide img, a[data-fancybox], img[src*='publi24'], img[data-src*='publi24'], img[src*='pstatic'], img[data-src*='pstatic']"
          ).each((_i, el) => {
            const cand =
              $(el).attr("href") ||
              $(el).attr("data-src") ||
              $(el).attr("data-lazy") ||
              $(el).attr("src") ||
              "";
            const promoted = promotePubli24ImageUrl(cand);
            if (
              promoted &&
              !isForbiddenPubli24Image(promoted) &&
              /\.(jpe?g|png|webp)(?:\?|$)/i.test(promoted)
            ) {
              gallerySet.add(promoted);
            }
          });
          const images =
            gallerySet.size > 0 ? Array.from(gallerySet).slice(0, 40) : item.images;

          // Extract phone from tel: links or description
          const telHref = $('a[href^="tel:"]').first().attr("href") || "";
          const resolvedPhone =
            extractValidRoPhone(telHref.replace(/^tel:/i, "")) ||
            extractPhoneFromVisibleText(fullDesc) ||
            "Nespecificat";

          const detailInfoText = $(".detail-info").text().replace(/\s+/g, " ").trim();
          const valabilMatch = detailInfoText.match(/valabil\s+din\s+(\d{1,2}[./-]\d{1,2}[./-]\d{4}(?:\s+\d{1,2}:\d{2})?)/i);
          const detailDateText =
            (valabilMatch ? valabilMatch[1] : "") ||
            $(".article-date, .detail-date, time").first().text().replace(/\s+/g, " ").trim() ||
            item.publishedAtLabel;
          const postedIso =
            (detailDateText ? parseRomanianPostedAtDate(detailDateText) : null) ||
            item.publishedAt;

          if (postedIso && (cutoffOldestMs || cutoffNewestMs)) {
            const ms = Date.parse(String(postedIso)) || 0;
            if (ms > 0) {
              if (cutoffOldestMs && ms < cutoffOldestMs) return null;
              if (cutoffNewestMs && ms > cutoffNewestMs) return null;
            }
          }

          const resolvedZone = resolveAreaFromAd({
            rawZone: item.zone,
            city: "București",
            title: fullTitle,
            description: fullDesc,
            url: item.url,
          });

          const resolvedRooms = specs.camere || item.rooms || "";

          const enriched = {
            ...item,
            title: fullTitle,
            price: finalPrice,
            priceNumeric: finalPriceEur,
            rooms: resolvedRooms,
            zone: resolvedZone,
            ownerName: specs.ownerName,
            ownerPhone: resolvedPhone,
            coverImage: images[0] || item.coverImage,
            images,
            publishedAt: postedIso || null,
            publishedAtLabel: detailDateText || "",
            extractedData: {
              ...(item.extractedData || {}),
              originalTitle: fullTitle,
              originalDescription: fullDesc,
              markdownMarketing: fullDesc,
              crmData: {
                ...(item.extractedData?.crmData || {}),
                detaliiGenerale: {
                  ...(item.extractedData?.crmData?.detaliiGenerale || {}),
                  tranzactie: item.transactionType,
                  contacteAditionale: resolvedPhone !== "Nespecificat" ? resolvedPhone : "",
                  localizare: {
                    oras: "București",
                    zona: [resolvedZone],
                  },
                },
                caracteristici: {
                  detalii: {
                    camere: resolvedRooms,
                    etaj: specs.etaj,
                    compartimentare: specs.compartimentare,
                  },
                  suprafete: {
                    suprafataUtila: specs.suprafataUtila,
                  },
                  alteDetalii: {
                    anConstructie: specs.anConstructie,
                  },
                },
                pret: {
                  detalii: { pret: finalPrice },
                },
                descriere: {
                  titlu: fullTitle,
                  continut: fullDesc,
                },
              },
            },
          };

          if (!matchesOlxLeadFilter(enriched, filters)) {
            return null;
          }
          return enriched;
        }
      } catch (detailErr: any) {
        logger.warn(`Publi24 detail fetch skipped for ${item.url}: ${detailErr?.message}`, {
          module: "crawler",
        });
      }

      return matchesOlxLeadFilter(item, filters) ? item : null;
    };

    const enrichedItems: any[] = [];
    for (let i = 0; i < candidatePool.length && enrichedItems.length < limit; i += 3) {
      const chunk = candidatePool.slice(i, i + 3);
      const settled = await Promise.allSettled(chunk.map(enrichCandidate));
      settled.forEach((r) => {
        if (enrichedItems.length >= limit) return;
        if (r.status === "fulfilled" && r.value) {
          enrichedItems.push(r.value);
        }
      });
    }

    if (allDiscovered.length === 0 && upstreamErrors.length > 0) {
      return res.status(502).json({
        error: upstreamErrors[0],
        upstreamErrors: Array.from(new Set(upstreamErrors)),
      });
    }

    const emptyReason =
      enrichedItems.length > 0
        ? null
        : allDiscovered.length > 0 && dedupedMap.size === 0
          ? "all_seen"
          : dedupedMap.size > 0 && enrichedItems.length === 0
            ? "no_filter_matches"
            : "no_publi24_results";

    return res.json({
      items: enrichedItems,
      nextPage: preFiltered.length > limit ? currentPage : currentPage + 1,
      hasMore: preFiltered.length > limit || allDiscovered.length >= 20,
      totalDiscovered: preFiltered.length,
      searchedUrls: fetchedSearchUrls,
      emptyReason,
      warning: enrichedItems.length === 0 && upstreamErrors.length > 0 ? upstreamErrors[0] : null,
    });
  } catch (err: any) {
    logger.error(`crawl-publi24-leads error: ${err?.message || "Unknown"}`, { module: "crawler" });
    return res
      .status(500)
      .json({ error: err?.message || "Eroare la preluarea anunțurilor de pe Publi24.ro" });
  }
}
