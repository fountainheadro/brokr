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
import { extractStoriaNextDataAndPhotos } from "../utils/utl_storia-photo-extractor";
import {
  cleanHtmlDescriptionPreservingLines,
  extractListingDetails,
  isBotChallengePage,
  parseDomPriceString,
  parseRomanianPostedAtDate,
} from "./svc_listing-parser";

const STORIA_CATEGORY_SLUGS: Record<string, string> = {
  Apartament: "apartament",
  "Casa/Vila": "casa",
  Teren: "teren",
  "Spatiu Birou": "spatiu-comercial",
  "Spatiu Comercial": "spatiu-comercial",
  "Spatiu Industrial": "spatiu-comercial",
};

const STORIA_ROOM_TOKENS: Record<string, string[]> = {
  "1": ["ONE"],
  "2": ["TWO"],
  "3": ["THREE"],
  "4+": ["FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", "TEN"],
};

const STORIA_FLOOR_TOKENS: Record<string, string> = {
  demisol: "CELLAR",
  parter: "GROUND",
  fl_1: "FIRST",
  fl_2: "SECOND",
  fl_3: "THIRD",
  fl_4: "FOURTH",
  fl_5: "FIFTH",
  fl_6: "SIXTH",
  fl_7: "SEVENTH",
  fl_8: "EIGHTH",
  fl_9: "NINTH",
  fl_10: "TENTH",
  mansarda: "GARRET",
};

function isAllowedStoriaHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "storia.ro" || host === "www.storia.ro" || host.endsWith(".storia.ro");
  } catch {
    return false;
  }
}

function normalizeStoriaUrl(u: string): string {
  try {
    const parsed = new URL(u.trim());
    return `${parsed.origin}${parsed.pathname}`.toLowerCase().replace(/\/+$/, "");
  } catch {
    return String(u || "").split("?")[0].trim().toLowerCase().replace(/\/+$/, "");
  }
}

export function extractStoriaSlugId(u: string): string {
  const m = String(u || "").match(/-ID([A-Za-z0-9]+)(?:\.html|\/|$|\?)/i);
  return m ? m[1].toLowerCase() : "";
}

function mapStoriaCategoryName(rawName: unknown, title = "", url = ""): string {
  const upper = String(rawName || "").toUpperCase();
  if (upper === "FLAT" || upper === "APARTMENT") return "Apartament";
  if (upper === "HOUSE") return "Casa/Vila";
  if (upper === "TERRAIN" || upper === "PLOT") return "Teren";
  if (upper === "OFFICE") return "Spatiu Birou";
  if (upper === "COMMERCIAL_PROPERTY" || upper === "COMMERCIAL") return "Spatiu Comercial";
  if (upper === "HALL" || upper === "WAREHOUSE") return "Spatiu Industrial";

  const hay = normalizeRoText(`${title} ${url}`);
  if (hay.includes("teren")) return "Teren";
  if (hay.includes("casa") || hay.includes("vila")) return "Casa/Vila";
  if (hay.includes("birou") || hay.includes("birouri")) return "Spatiu Birou";
  if (hay.includes("spatiu comercial") || hay.includes("spatii comerciale")) return "Spatiu Comercial";
  if (hay.includes("hala") || hay.includes("depozit") || hay.includes("industrial")) return "Spatiu Industrial";
  return "Apartament";
}

function mapStoriaRooms(rawRooms: unknown): string {
  const str = String(rawRooms ?? "").trim().toUpperCase();
  if (!str) return "";
  if (str === "ONE" || str === "1") return "1";
  if (str === "TWO" || str === "2") return "2";
  if (str === "THREE" || str === "3") return "3";
  const num = parseInt(str.replace(/[^\d]/g, ""), 10);
  if (Number.isFinite(num) && num >= 4) return "4+";
  if (str === "FOUR" || str === "FIVE" || str === "SIX" || str === "MORE") return "4+";
  return "";
}

function mapStoriaFloor(rawFloor: unknown): string {
  const s = normalizeRoText(rawFloor);
  if (!s) return "";
  if (s.includes("demisol") || s.includes("cellar") || s.includes("basement")) return "Demisol";
  if (s.includes("parter") || s === "ground" || s === "floor_0" || s === "0") return "Parter";
  if (s.includes("mansard") || s.includes("garret")) return "Mansardă";
  const m = s.match(/(?:floor_)?(\d{1,2})/);
  if (m) return `Etaj ${m[1]}`;
  return String(rawFloor || "").trim();
}

function buildStoriaSearchUrls(filters: OlxLeadFilters, page: number): string[] {
  const txSlugs: string[] =
    filters.transactionType === "Vânzare"
      ? ["vanzare"]
      : filters.transactionType === "Închiriere"
        ? ["inchiriere"]
        : ["inchiriere", "vanzare"];

  const selectedCats = (filters.categories || [])
    .map((c) => STORIA_CATEGORY_SLUGS[c])
    .filter(Boolean);
  const catSlugs =
    selectedCats.length > 0 ? Array.from(new Set(selectedCats)) : ["apartament"];

  const urls: string[] = [];
  for (const tx of txSlugs) {
    for (const cat of catSlugs) {
      const qs = new URLSearchParams();
      qs.set("isPrivateOwner", "true");
      qs.set("by", "LATEST");
      qs.set("direction", "DESC");
      if (page > 1) qs.set("page", String(page));

      if (filters.searchText.trim()) {
        qs.set("description", filters.searchText.trim());
      }

      const priceMin = parseInt(String(filters.priceMin || "").replace(/[^\d]/g, ""), 10);
      const priceMax = parseInt(String(filters.priceMax || "").replace(/[^\d]/g, ""), 10);
      if (Number.isFinite(priceMin) && priceMin > 0) qs.set("priceMin", String(priceMin));
      if (Number.isFinite(priceMax) && priceMax > 0) qs.set("priceMax", String(priceMax));

      const areaMin = parseInt(String(filters.surfaceMin || "").replace(/[^\d]/g, ""), 10);
      const areaMax = parseInt(String(filters.surfaceMax || "").replace(/[^\d]/g, ""), 10);
      if (Number.isFinite(areaMin) && areaMin > 0) qs.set("areaMin", String(areaMin));
      if (Number.isFinite(areaMax) && areaMax > 0) qs.set("areaMax", String(areaMax));

      if (cat === "apartament" && Array.isArray(filters.rooms) && filters.rooms.length > 0) {
        const mapped = filters.rooms.flatMap((r) => STORIA_ROOM_TOKENS[r] || []);
        if (mapped.length > 0) {
          qs.set("roomsNumber", `[${Array.from(new Set(mapped)).join(",")}]`);
        }
      }

      if (cat === "apartament" && Array.isArray(filters.floors) && filters.floors.length > 0) {
        const mappedFloors = filters.floors
          .map((f) => STORIA_FLOOR_TOKENS[f])
          .filter(Boolean);
        if (mappedFloors.length > 0) {
          qs.set("floors", `[${Array.from(new Set(mappedFloors)).join(",")}]`);
        }
      }

      if (Array.isArray(filters.constructie) && filters.constructie.length > 0) {
        const minYears: number[] = [];
        const maxYears: number[] = [];
        for (const bucket of filters.constructie) {
          if (bucket === "inainte-de-1977") maxYears.push(1976);
          else if (bucket === "1977-1990") {
            minYears.push(1977);
            maxYears.push(1990);
          } else if (bucket === "1990-2000") {
            minYears.push(1990);
            maxYears.push(2000);
          } else if (bucket === "dupa-2000") {
            minYears.push(2000);
          }
        }
        const hasOpenStart = filters.constructie.includes("inainte-de-1977");
        const hasOpenEnd = filters.constructie.includes("dupa-2000");
        if (!hasOpenStart && minYears.length > 0) {
          qs.set("buildYearMin", String(Math.min(...minYears)));
        }
        if (!hasOpenEnd && maxYears.length > 0) {
          qs.set("buildYearMax", String(Math.max(...maxYears)));
        }
      }

      urls.push(`https://www.storia.ro/ro/rezultate/${tx}/${cat}/bucuresti?${qs.toString()}`);
    }
  }
  return urls.slice(0, 6);
}

function findStoriaSearchItemsInNextData(parsed: any): { items: any[]; totalCount: number } {
  const directSearch = parsed?.props?.pageProps?.data?.searchAds;
  if (Array.isArray(directSearch?.items)) {
    return {
      items: directSearch.items,
      totalCount: Number(directSearch?.pagination?.totalResults || directSearch.items.length) || 0,
    };
  }

  const visited = new Set<any>();
  const queue: Array<{ node: any; depth: number }> = [{ node: parsed?.props?.pageProps, depth: 0 }];
  while (queue.length > 0) {
    const { node, depth } = queue.shift()!;
    if (!node || typeof node !== "object" || depth > 7 || visited.has(node)) continue;
    visited.add(node);

    if (
      Array.isArray(node.items) &&
      node.items.length > 0 &&
      node.items.some((it: any) => it && typeof it === "object" && (it.slug || it.href) && it.title)
    ) {
      return {
        items: node.items,
        totalCount: Number(node?.pagination?.totalResults || node.totalCount || node.items.length) || 0,
      };
    }

    for (const val of Object.values(node)) {
      if (val && typeof val === "object") {
        queue.push({ node: val, depth: depth + 1 });
      }
    }
  }

  return { items: [], totalCount: 0 };
}

function isForbiddenStoriaImage(urlStr: string): boolean {
  const low = urlStr.toLowerCase();
  return (
    low.includes("logo") ||
    low.includes("avatar") ||
    low.includes("icon") ||
    low.includes("sprite") ||
    low.includes(".svg") ||
    low.includes("agency") ||
    low.includes("placeholder")
  );
}

function promoteStoriaImageUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  return trimmed;
}

function getBaseUrlPath(u: string): string {
  try {
    const p = new URL(u);
    return `${p.origin}${p.pathname}`;
  } catch {
    return u.split("?")[0];
  }
}

/**
 * Batch discover & crawl newest private-owner listings from Storia.ro (Super Admin only).
 */
export async function handleCrawlStoriaLeads(req: Request, res: Response) {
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

    const seenUrlKeys = new Set<string>(existingUrlsRaw.map(normalizeStoriaUrl).filter(Boolean));
    const seenSlugIds = new Set<string>(existingUrlsRaw.map(extractStoriaSlugId).filter(Boolean));

    const crawlHeaders = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      "Accept-Language": "ro-RO,ro;q=0.9,en-US;q=0.8,en;q=0.7",
      "Cache-Control": "no-cache",
      Referer: "https://www.storia.ro/",
    };

    const hasPostFetchFilters =
      filters.zones.length > 0 ||
      filters.compartimentare.length > 0 ||
      filters.constructie.length > 0 ||
      filters.floors.length > 0 ||
      Boolean(cutoffOldestMs) ||
      Boolean(cutoffNewestMs);
    const maxPagesToScan = hasPostFetchFilters ? 3 : 2;
    const allDiscovered: any[] = [];
    const upstreamErrors: string[] = [];
    const fetchedSearchUrls: string[] = [];
    let totalElementsEstimate = 0;

    for (let pageOffset = 0; pageOffset < maxPagesToScan; pageOffset++) {
      currentPage = startPage + pageOffset;
      const searchUrls = buildStoriaSearchUrls(filters, currentPage);
      let pageFoundAny = false;

      for (const targetUrl of searchUrls) {
        if (!isAllowedStoriaHost(targetUrl)) continue;
        fetchedSearchUrls.push(targetUrl);
        try {
          await validateSafeExternalUrl(targetUrl);
          const response = await safeFetchExternal(targetUrl, {
            headers: crawlHeaders,
            timeout: 12000,
            responseType: "text",
          });
        if (response.status >= 400) {
          upstreamErrors.push(`Storia.ro a returnat codul HTTP ${response.status}.`);
          continue;
        }
        const html =
          typeof response.data === "string" ? response.data : String(response.data || "");
        if (isBotChallengePage(html)) {
          upstreamErrors.push(
            "Storia.ro a blocat temporar accesul automat (protecție anti-bot / CloudFront)."
          );
          continue;
        }

        const $ = cheerio.load(html);
        const txFromUrl = targetUrl.includes("/vanzare/") ? "Vânzare" : "Închiriere";
        const nextDataRaw = $("#__NEXT_DATA__").html();
        let foundViaNextData = false;

        if (nextDataRaw) {
          try {
            const parsed = JSON.parse(nextDataRaw);
            const { items, totalCount } = findStoriaSearchItemsInNextData(parsed);
            if (totalCount > totalElementsEstimate) totalElementsEstimate = totalCount;
            if (items.length > 0) {
              foundViaNextData = true;
              for (const rawAd of items) {
                // Keep private owners when seller info is explicitly present
                if (rawAd?.isPrivateOwner === false) continue;
                if (rawAd?.agency && rawAd?.isPrivateOwner !== true) continue;

                const slug = String(rawAd?.slug || "").trim();
                const rawHref = String(rawAd?.href || "").trim();
                const fullUrl = slug
                  ? `https://www.storia.ro/ro/oferta/${slug.replace(/^\/+/, "")}`
                  : rawHref.startsWith("http")
                    ? rawHref
                    : rawHref
                      ? `https://www.storia.ro${rawHref.startsWith("/") ? rawHref : `/${rawHref}`}`
                      : "";
                if (!fullUrl || !isAllowedStoriaHost(fullUrl)) continue;

                const priceVal = Number(
                  rawAd?.totalPrice?.value ?? rawAd?.price?.value ?? 0
                );
                const currencyRaw = String(
                  rawAd?.totalPrice?.currency || rawAd?.price?.currency || "EUR"
                ).toUpperCase();
                const currency: "EUR" | "RON" =
                  currencyRaw === "RON" || currencyRaw === "LEI" ? "RON" : "EUR";
                const priceEur =
                  priceVal > 0
                    ? currency === "RON"
                      ? Math.round(priceVal / 4.97)
                      : Math.round(priceVal)
                    : 0;
                const priceDisplay =
                  priceEur > 0
                    ? `${priceEur.toLocaleString("ro-RO")} €`
                    : "N/A";

                const txRaw = String(rawAd?.transaction || "").toUpperCase();
                const transactionType: "Vânzare" | "Închiriere" =
                  txRaw === "SELL" || txRaw === "SALE"
                    ? "Vânzare"
                    : txRaw === "RENT"
                      ? "Închiriere"
                      : txFromUrl;

                const title = String(rawAd?.title || "").trim() || "Anunț Storia.ro";
                let categoria = mapStoriaCategoryName(
                  rawAd?.estate || rawAd?.adCategory?.name,
                  title,
                  fullUrl
                );
                if (
                  categoria === "Spatiu Comercial" &&
                  filters.categories.length === 1 &&
                  (filters.categories[0] === "Spatiu Birou" ||
                    filters.categories[0] === "Spatiu Industrial")
                ) {
                  categoria = filters.categories[0];
                }
                const images: string[] = [];
                if (Array.isArray(rawAd?.images)) {
                  for (const img of rawAd.images) {
                    const imgUrl =
                      typeof img === "string"
                        ? img
                        : img?.large || img?.medium || img?.small || img?.url || "";
                    if (imgUrl && !isForbiddenStoriaImage(imgUrl)) {
                      images.push(promoteStoriaImageUrl(imgUrl));
                    }
                  }
                }

                const addr = rawAd?.location?.address;
                const reverseLocs = Array.isArray(rawAd?.location?.reverseGeocoding?.locations)
                  ? rawAd.location.reverseGeocoding.locations
                  : [];
                const rawZone =
                  addr?.district?.name ||
                  addr?.subdistrict?.name ||
                  addr?.street?.name ||
                  reverseLocs.map((l: any) => l?.name).filter(Boolean).join(", ") ||
                  rawAd?.locationLabel?.value ||
                  "București";

                const createdIso =
                  rawAd?.dateCreated || rawAd?.dateCreatedFirst || rawAd?.pushedUpAt || null;
                const rooms = mapStoriaRooms(rawAd?.roomsNumber);
                const usefulArea = Number(rawAd?.areaInSquareMeters || 0) || 0;
                const floor = mapStoriaFloor(rawAd?.floorNumber);

                pageFoundAny = true;
                allDiscovered.push({
                  url: fullUrl,
                  title,
                  price: priceDisplay,
                  priceNumeric: priceEur,
                  currency: "EUR",
                  transactionType,
                  categoria,
                  zone: rawZone,
                  city: addr?.city?.name || "București",
                  rooms,
                  usefulArea,
                  floor,
                  ownerName: "Proprietar Storia",
                  ownerPhone: "Nespecificat",
                  leadType: "Proprietar",
                  coverImage: images[0] || undefined,
                  images,
                  publishedAt: createdIso,
                  publishedAtLabel: "",
                  portal: "storia",
                  extractedData: {
                    originalTitle: title,
                    originalDescription: "",
                    crmData: {
                      detaliiGenerale: {
                        tranzactie: transactionType,
                        localizare: {
                          oras: addr?.city?.name || "București",
                          zona: [rawZone],
                        },
                      },
                      caracteristici: {
                        detalii: {
                          camere: rooms,
                          etaj: floor,
                        },
                        suprafete: {
                          suprafataUtila: usefulArea ? String(usefulArea) : "",
                        },
                      },
                      pret: {
                        detalii: { pret: priceDisplay },
                      },
                      descriere: {
                        titlu: title,
                        continut: "",
                      },
                    },
                  },
                });
              }
            }
          } catch (parseErr: any) {
            logger.warn(`Storia __NEXT_DATA__ parse error: ${parseErr?.message}`, {
              module: "crawler",
            });
          }
        }

        // DOM fallback if __NEXT_DATA__ was absent or empty
        if (!foundViaNextData) {
          $('a[href*="/ro/oferta/"]').each((_idx, el) => {
            const href = $(el).attr("href") || "";
            const fullUrl = href.startsWith("http")
              ? href
              : `https://www.storia.ro${href.startsWith("/") ? href : `/${href}`}`;
            if (!isAllowedStoriaHost(fullUrl)) return;
            const card = $(el).closest("article, li, [data-cy='listing-item']");
            const cardText = card.text().replace(/\s+/g, " ").trim();
            if (/agen[țt]ie|imobiliar[ăa]\s+srl/i.test(cardText)) return;
            const title =
              card.find("[data-cy='listing-item-title'], h2, h3").first().text().trim() ||
              $(el).text().trim() ||
              "Anunț Storia.ro";
            const rawPrice = card
              .find("[data-cy='listing-item-price'], span:contains('€'), span:contains('EUR')")
              .first()
              .text()
              .trim();
            const parsedPrice = parseDomPriceString(rawPrice);
            const thumb = card.find("img").first().attr("src") || "";
            const images =
              thumb && !isForbiddenStoriaImage(thumb) ? [promoteStoriaImageUrl(thumb)] : [];

            const domPriceEur =
              parsedPrice.value > 0
                ? parsedPrice.currency === "RON"
                  ? Math.round(parsedPrice.value / 4.97)
                  : parsedPrice.value
                : 0;
            pageFoundAny = true;
            allDiscovered.push({
              url: fullUrl,
              title,
              price:
                domPriceEur > 0
                  ? `${domPriceEur.toLocaleString("ro-RO")} €`
                  : rawPrice || "N/A",
              priceNumeric: domPriceEur,
              currency: "EUR",
              transactionType: txFromUrl,
              categoria: mapStoriaCategoryName("", title, fullUrl),
              zone: "București",
              city: "București",
              ownerName: "Proprietar Storia",
              ownerPhone: "Nespecificat",
              leadType: "Proprietar",
              coverImage: images[0] || undefined,
              images,
              publishedAt: null,
              publishedAtLabel: "",
              portal: "storia",
              extractedData: {
                originalTitle: title,
                originalDescription: "",
                crmData: {
                  detaliiGenerale: {
                    tranzactie: txFromUrl,
                    localizare: { oras: "București", zona: ["București"] },
                  },
                  descriere: { titlu: title, continut: "" },
                },
              },
            });
          });
        }
      } catch (err: any) {
        upstreamErrors.push(err?.message || "Eroare la conectarea cu Storia.ro");
      }
      }

      if (!pageFoundAny) break;
      if (!hasPostFetchFilters && allDiscovered.length >= Math.max(limit * 3, 24)) break;
    }

    // Deduplicate discovered listings
    const dedupedMap = new Map<string, any>();
    for (const item of allDiscovered) {
      const normUrl = normalizeStoriaUrl(item.url);
      const slugId = extractStoriaSlugId(item.url);
      if (seenUrlKeys.has(normUrl) || (slugId && seenSlugIds.has(slugId))) continue;
      if (dedupedMap.has(normUrl)) continue;
      dedupedMap.set(normUrl, item);
    }

    // Filter by age window and user filters (note: zone/description may refine on detail fetch)
    const preFiltered: any[] = [];
    for (const item of dedupedMap.values()) {
      if (item.publishedAt && (cutoffOldestMs || cutoffNewestMs)) {
        const ms = Date.parse(String(item.publishedAt)) || 0;
        if (ms > 0) {
          if (cutoffOldestMs && ms < cutoffOldestMs) continue;
          if (cutoffNewestMs && ms > cutoffNewestMs) continue;
        }
      }
      // Apply quick filter check on price / transaction / category / rooms before fetching detail pages
      const quickFilter: OlxLeadFilters = {
        ...filters,
        searchText: "",
        compartimentare: [],
        constructie: [],
        floors: [],
        zones: [],
      };
      if (!matchesOlxLeadFilter(item, quickFilter)) continue;
      preFiltered.push(item);
    }

    // Prioritize items whose search-card zone/title already matches selected zones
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
        if (!isAllowedStoriaHost(item.url)) return null;
        await validateSafeExternalUrl(item.url);
        const detailRes = await safeFetchExternal(item.url, {
          headers: crawlHeaders,
          timeout: 9000,
          responseType: "text",
        });
        if (detailRes.status === 200 && typeof detailRes.data === "string" && !isBotChallengePage(detailRes.data)) {
          const detailHtml = detailRes.data;
          const $ = cheerio.load(detailHtml);
          const blockedAgencyPaths = new Set<string>();
          const storiaExt = extractStoriaNextDataAndPhotos({
            $,
            pageUrl: item.url,
            promoteToHighRes: promoteStoriaImageUrl,
            isForbiddenGraphic: isForbiddenStoriaImage,
            blockedAgencyPaths,
            getBaseUrlPath,
          });
          const adData = storiaExt.nextAdData;
          const parsedMeta = extractListingDetails(detailHtml, item.url);

          // Skip agency listings detected on detail page
          if (
            adData?.advertiserType === "agency" ||
            adData?.advertiserType === "developer" ||
            parsedMeta.is_agency
          ) {
            return null;
          }

          const fullTitle = String(adData?.title || parsedMeta.title || item.title || "").trim();
          const rawDesc = adData?.description || parsedMeta.description || "";
          const fullDesc = cleanHtmlDescriptionPreservingLines(rawDesc);

          const chars = Array.isArray(adData?.characteristics) ? adData.characteristics : [];
          const getChar = (k: string) => chars.find((c: any) => c?.key === k);

          const areaChar = getChar("m");
          const roomsChar = getChar("rooms_num");
          const floorChar = getChar("floor_no");
          const buildYearChar = getChar("build_year");
          const compChar = getChar("partitioning") || getChar("flat_type");

          const usefulArea =
            parseFloat(String(areaChar?.value || item.usefulArea || "").replace(",", ".")) || 0;
          const rooms = mapStoriaRooms(roomsChar?.value || item.rooms);
          const floor = mapStoriaFloor(floorChar?.localizedValue || floorChar?.value || item.floor);
          const anConstructie = String(buildYearChar?.value || "").replace(/[^\d]/g, "").slice(0, 4);
          let compartimentare = String(compChar?.localizedValue || compChar?.value || "").trim();
          if (!compartimentare || !/decomandat|circular/i.test(compartimentare)) {
            const hay = normalizeRoText(`${fullTitle} ${fullDesc}`);
            if (hay.includes("semidecomandat")) compartimentare = "Semidecomandat";
            else if (hay.includes("nedecomandat")) compartimentare = "Nedecomandat";
            else if (hay.includes("circular")) compartimentare = "Circular";
            else if (hay.includes("decomandat")) compartimentare = "Decomandat";
            else compartimentare = "";
          }

          const images =
            storiaExt.nextDataTargetImages.length > 0
              ? Array.from(new Set(storiaExt.nextDataTargetImages)).slice(0, 40)
              : item.images;

          const ownerName =
            String(
              adData?.owner?.name ||
                adData?.contactDetails?.name ||
                parsedMeta.owner_name ||
                item.ownerName ||
                "Proprietar Storia"
            ).trim();

          const phoneCandidates: Array<unknown> = [
            ...(Array.isArray(adData?.owner?.phones) ? adData.owner.phones : []),
            ...(Array.isArray(adData?.contactDetails?.phones) ? adData.contactDetails.phones : []),
            adData?.owner?.phone,
            parsedMeta.phone_number,
            extractPhoneFromVisibleText(fullDesc),
          ];
          let resolvedPhone = "Nespecificat";
          for (const cand of phoneCandidates) {
            const valid = extractValidRoPhone(cand);
            if (valid) {
              resolvedPhone = valid;
              break;
            }
          }

          const postedIso =
            adData?.createdAt ||
            adData?.dateCreatedFirst ||
            parsedMeta.posted_at_iso ||
            (parsedMeta.posted_at ? parseRomanianPostedAtDate(parsedMeta.posted_at) : null) ||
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
            city: item.city || "București",
            title: fullTitle,
            description: fullDesc,
            url: item.url,
          });

          const enriched = {
            ...item,
            title: fullTitle || item.title,
            zone: resolvedZone,
            ownerName,
            ownerPhone: resolvedPhone,
            coverImage: images[0] || item.coverImage,
            images,
            publishedAt: postedIso || null,
            publishedAtLabel: parsedMeta.posted_at || "",
            extractedData: {
              ...(item.extractedData || {}),
              originalTitle: fullTitle || item.title,
              originalDescription: fullDesc,
              markdownMarketing: fullDesc,
              crmData: {
                ...(item.extractedData?.crmData || {}),
                detaliiGenerale: {
                  ...(item.extractedData?.crmData?.detaliiGenerale || {}),
                  tranzactie: item.transactionType,
                  contacteAditionale: resolvedPhone !== "Nespecificat" ? resolvedPhone : "",
                  localizare: {
                    oras: item.city || "București",
                    zona: [resolvedZone],
                  },
                },
                caracteristici: {
                  detalii: {
                    camere: rooms,
                    etaj: floor,
                    compartimentare,
                  },
                  suprafete: {
                    suprafataUtila: usefulArea ? String(usefulArea) : "",
                  },
                  alteDetalii: {
                    anConstructie,
                  },
                },
                pret: {
                  detalii: { pret: item.price },
                },
                descriere: {
                  titlu: fullTitle || item.title,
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
        logger.warn(`Storia detail fetch skipped for ${item.url}: ${detailErr?.message}`, {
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
            : "no_storia_results";

    return res.json({
      items: enrichedItems,
      nextPage: preFiltered.length > limit ? currentPage : currentPage + 1,
      hasMore: preFiltered.length > limit || totalElementsEstimate > currentPage * 36,
      totalDiscovered: preFiltered.length,
      searchedUrls: fetchedSearchUrls,
      emptyReason,
      warning: enrichedItems.length === 0 && upstreamErrors.length > 0 ? upstreamErrors[0] : null,
    });
  } catch (err: any) {
    logger.error(`crawl-storia-leads error: ${err?.message || "Unknown"}`, { module: "crawler" });
    return res
      .status(500)
      .json({ error: err?.message || "Eroare la preluarea anunțurilor de pe Storia.ro" });
  }
}
