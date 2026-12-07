import * as cheerio from "cheerio";
import type { Request, Response } from "express";
import { logger } from "../../src/core/logger/logger";
import { resolveAreaFromAd } from "../../src/utils/zoneResolutionUtils";
import {
  buildOlxSearchUrls,
  DEFAULT_OLX_LEAD_FILTERS,
  matchesOlxLeadFilter,
  type OlxLeadFilters,
} from "../../src/utils/olxFilterUtils";
import {
  safeFetchExternal,
  validateSafeExternalUrl,
} from "../security/sec_url-validator";
import {
  extractPhoneFromVisibleText,
  extractValidRoPhone,
  revealOlxPhoneByClick,
} from "../utils/utl_olx-phone-extractor";
import {
  cleanHtmlDescriptionPreservingLines,
  extractOlxDomDescription,
  extractOlxDomOwner,
  extractOlxDomParameters,
  extractOlxDomPostedAt,
  extractOlxDomPrice,
  extractOlxDomTitle,
  isBotChallengePage,
  parseDomPriceString,
  parseOlxPrerenderedState,
} from "./svc_listing-parser";

/**
 * Batch discover & crawl newest listings from OLX.ro (Super Admin only).
 * Preserves private-seller DOM validation and click-to-reveal phone fallback.
 */
export async function handleCrawlOlxLeads(req: Request, res: Response) {
  try {
    const rawFilters = req.body?.filters && typeof req.body.filters === "object" ? req.body.filters : {};
    const filters: OlxLeadFilters = {
      searchText: typeof rawFilters.searchText === "string" ? rawFilters.searchText : DEFAULT_OLX_LEAD_FILTERS.searchText,
      transactionType:
        rawFilters.transactionType === "Vânzare" || rawFilters.transactionType === "Închiriere"
          ? rawFilters.transactionType
          : "",
      categories: Array.isArray(rawFilters.categories) ? rawFilters.categories.map(String) : [],
      rooms: Array.isArray(rawFilters.rooms) ? rawFilters.rooms.map(String) : [],
      compartimentare: Array.isArray(rawFilters.compartimentare) ? rawFilters.compartimentare.map(String) : [],
      priceMin: typeof rawFilters.priceMin === "string" || typeof rawFilters.priceMin === "number" ? String(rawFilters.priceMin) : "",
      priceMax: typeof rawFilters.priceMax === "string" || typeof rawFilters.priceMax === "number" ? String(rawFilters.priceMax) : "",
      surfaceMin: typeof rawFilters.surfaceMin === "string" || typeof rawFilters.surfaceMin === "number" ? String(rawFilters.surfaceMin) : "",
      surfaceMax: typeof rawFilters.surfaceMax === "string" || typeof rawFilters.surfaceMax === "number" ? String(rawFilters.surfaceMax) : "",
      constructie: Array.isArray(rawFilters.constructie) ? rawFilters.constructie.map(String) : [],
      floors: Array.isArray(rawFilters.floors) ? rawFilters.floors.map(String) : [],
      zones: Array.isArray(rawFilters.zones) ? rawFilters.zones.map(String) : [],
    };

    const startPage = Math.max(1, Math.min(20, parseInt(String(req.body?.page || 1), 10) || 1));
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
    const existingUrlsRaw: string[] = Array.isArray(req.body?.existingUrls) ? req.body.existingUrls.map(String) : [];

    const normalizeAdUrl = (u: string): string => {
      try {
        const parsed = new URL(u.trim());
        return `${parsed.origin}${parsed.pathname}`.toLowerCase().replace(/\/+$/, "");
      } catch {
        return String(u || "").split("?")[0].trim().toLowerCase().replace(/\/+$/, "");
      }
    };

    const extractOlxSlugId = (u: string): string => {
      const m = String(u || "").match(/-ID([A-Za-z0-9]+)\.html/i);
      return m ? m[1].toLowerCase() : "";
    };

    const seenUrlKeys = new Set<string>(existingUrlsRaw.map(normalizeAdUrl).filter(Boolean));
    const seenSlugIds = new Set<string>(existingUrlsRaw.map(extractOlxSlugId).filter(Boolean));

    const crawlHeaders = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      "Accept-Language": "ro-RO,ro;q=0.9,en-US;q=0.8,en;q=0.7",
      "Cache-Control": "no-cache",
      "Referer": "https://www.olx.ro/",
    };

    const allRawAds: any[] = [];
    const upstreamErrors: string[] = [];
    const fetchedSearchUrls: string[] = [];
    let totalElementsEstimate = 0;

    const fetchSearchUrl = async (targetUrl: string) => {
      try {
        await validateSafeExternalUrl(targetUrl);
        const response = await safeFetchExternal(targetUrl, {
          headers: crawlHeaders,
          timeout: 10000,
          responseType: "text",
        });
        if (response.status >= 400) {
          upstreamErrors.push(`OLX.ro a returnat codul HTTP ${response.status}.`);
          return [];
        }
        const html = typeof response.data === "string" ? response.data : String(response.data || "");
        if (isBotChallengePage(html)) {
          upstreamErrors.push("OLX.ro a blocat temporar accesul automat (protecție anti-bot / captcha).");
          return [];
        }
        const $ = cheerio.load(html);
        const state = parseOlxPrerenderedState($);
        const listingNode = state?.listing?.listing;
        if (!state || !listingNode) {
          upstreamErrors.push("Structura paginii OLX.ro nu a putut fi citită (__PRERENDERED_STATE__ lipsă).");
          return [];
        }
        if (listingNode?.totalElements) {
          totalElementsEstimate = Math.max(totalElementsEstimate, Number(listingNode.totalElements) || 0);
        }
        const ads = Array.isArray(listingNode?.ads) ? listingNode.ads : [];
        return ads;
      } catch (err: any) {
        logger.warn(`OLX search crawl failed for ${targetUrl}: ${err?.message}`, { module: "crawler" });
        upstreamErrors.push(`Eroare de conexiune / timeout la accesarea OLX.ro: ${err?.message || "necunoscută"}`);
        return [];
      }
    };

    // Map each OLX ad into full CRM-compatible Lead shape
    const mapOlxAdToLeadCandidate = (ad: any) => {
      const adUrl = String(ad.url || "").trim();
      const rawTitle = String(ad.title || "Anunț imobiliar OLX").trim();
      const rawDesc = cleanHtmlDescriptionPreservingLines(String(ad.description || ""));
      const params: any[] = Array.isArray(ad.params) ? ad.params : [];
      const getParam = (key: string) => params.find((p) => p?.key === key);

      const catId = Number(ad?.category?.id || 0);
      let categoria = "Apartament";
      if (catId === 911 || catId === 913) categoria = "Casa/Vila";
      else if (catId === 709) categoria = "Teren";
      else if (catId === 2663 || catId === 2664 || catId === 2665) categoria = "Spatiu Industrial";
      else if (catId === 745) categoria = "Alte proprietati";
      else if (catId === 710) {
        const combo = `${rawTitle} ${rawDesc}`.toLowerCase();
        categoria = combo.includes("birou") || combo.includes("office") ? "Spatiu Birou" : "Spatiu Comercial";
      } else if (filters.categories.length === 1) {
        categoria = filters.categories[0];
      }

      // Price in EUR
      let priceNum = Number(ad?.price?.regularPrice?.value || 0);
      const currCode = String(ad?.price?.regularPrice?.currencyCode || ad?.price?.regularPrice?.currencySymbol || "EUR").toUpperCase();
      if (!priceNum && ad?.price?.displayValue) {
        priceNum = parseInt(String(ad.price.displayValue).replace(/[^0-9]/g, ""), 10) || 0;
      }
      if (priceNum > 0 && (currCode.includes("RON") || currCode.includes("LEI") || String(ad?.price?.displayValue || "").toLowerCase().includes("lei"))) {
        priceNum = Math.round(priceNum / 4.97);
      }

      // Transaction Type
      const alegeParam = getParam("alege");
      const alegeNorm = String(alegeParam?.normalizedValue || alegeParam?.value || "").toLowerCase();
      const urlLower = adUrl.toLowerCase();
      let transactionType: "Vânzare" | "Închiriere" = "Închiriere";
      if (catId === 907 || catId === 911 || catId === 1163 || catId === 1165 || catId === 1167 || catId === 1169 || catId === 2664 || alegeNorm.includes("vanz")) {
        transactionType = "Vânzare";
      } else if (catId === 909 || catId === 913 || catId === 1155 || catId === 1157 || catId === 1159 || catId === 1161 || catId === 2665 || alegeNorm.includes("inchir")) {
        transactionType = "Închiriere";
      } else if (filters.transactionType === "Vânzare" || (filters.transactionType as string) === "Cumpărare") {
        transactionType = "Vânzare";
      } else if (filters.transactionType === "Închiriere") {
        transactionType = "Închiriere";
      } else if (urlLower.includes("vanzare") || /\bv[aâ]nd\b|v[aâ]nzare/i.test(rawTitle)) {
        transactionType = "Vânzare";
      } else if (priceNum >= 20000) {
        transactionType = "Vânzare";
      }

      const formattedPrice =
        priceNum > 0
          ? `${priceNum.toLocaleString("ro-RO")} €${transactionType === "Închiriere" ? " / lună" : ""}`
          : String(ad?.price?.displayValue || "N/A");

      // Rooms
      let camere = "";
      if (catId === 1155 || catId === 1163) camere = "1";
      else if (catId === 1157 || catId === 1165) camere = "2";
      else if (catId === 1159 || catId === 1167) camere = "3";
      else if (catId === 1161 || catId === 1169) camere = "4";
      else {
        const roomMatch = `${rawTitle} ${rawDesc}`.match(/(\d+)\s*camere/i);
        if (roomMatch) camere = roomMatch[1];
        else if (/garsonier|studio/i.test(rawTitle)) camere = "1";
        else if (filters.rooms.length === 1) camere = filters.rooms[0].replace("+", "");
      }

      // Surface
      const mParam = getParam("m");
      const suprafataUtila = mParam?.normalizedValue
        ? String(mParam.normalizedValue).replace(/[^\d.,]/g, "").replace(",", ".")
        : (mParam?.value ? String(mParam.value).replace(/[^\d.,]/g, "").replace(",", ".") : "");
      const numUtila = parseFloat(suprafataUtila) || 0;
      const mult = categoria === "Apartament" || categoria === "Casa/Vila" ? 1.2 : 1.1;
      const suprafataConstruita = numUtila > 0 ? String(Math.round(numUtila * mult)) : "";

      // Compartimentare
      const compParam = getParam("compartimentare");
      let compartimentare = "";
      const compVal = String(compParam?.value || compParam?.normalizedValue || "").toLowerCase();
      if (compVal.includes("semidecomandat")) compartimentare = "Semidecomandat";
      else if (compVal.includes("nedecomandat")) compartimentare = "Nedecomandat";
      else if (compVal.includes("circular")) compartimentare = "Circular";
      else if (compVal.includes("decomandat")) compartimentare = "Decomandat";

      // An constructie
      const constParam = getParam("constructie");
      const constructieRaw = String(constParam?.value || "").trim();
      const constructieNorm = String(constParam?.normalizedValue || "").trim();

      // Floor
      const floorParam = getParam("floor") || getParam("floor_select");
      const floorNorm = String(floorParam?.normalizedValue || "").trim();
      let etaj = "";
      if (floorParam?.value) {
        const fv = String(floorParam.value).trim();
        etaj = /^\d+$/.test(fv) ? `Etaj ${fv}` : fv;
      }

      // Location — never use a Sector ("Sector 1".."Sector 6") as area; match against areas database
      const oras = String(ad?.location?.cityName || "București").trim();
      const verifiedOlxNeighborhood = resolveAreaFromAd({
        rawZone: ad?.location?.districtName,
        city: oras,
        title: rawTitle,
        description: rawDesc,
        url: adUrl,
        fallbackToCity: false,
      });
      const zona = verifiedOlxNeighborhood || oras;

      // Photos (promoted to 1000x700 and proxied)
      const rawPhotos: string[] = Array.isArray(ad?.photos)
        ? ad.photos
            .map((p: any) => (typeof p === "string" ? p : p?.link || p?.url || ""))
            .filter(Boolean)
            .map((u: string) =>
              u.includes(";s=") ? u.replace(/;s=\d+x\d+/, ";s=1000x700") : u
            )
            .slice(0, 15)
        : [];
      const proxiedImages = rawPhotos.map((u) =>
        u.startsWith("http") && !u.includes("/api/proxy-image")
          ? `/api/proxy-image?url=${encodeURIComponent(u)}`
          : u
      );

      // Extract phone from seller description ONLY if strictly boundary-delimited and non-placeholder
      const descPhone = extractPhoneFromVisibleText(rawDesc) || "";
      const ownerName = String(ad?.user?.name || "Proprietar OLX").trim() || "Proprietar OLX";

      const olxAutomationSource = {
        transactionType,
        categoria,
        camere,
        suprafataUtila: suprafataUtila || "",
        suprafataConstruita,
        etaj,
        zona: verifiedOlxNeighborhood,
        oras,
        compartimentare,
        sistemIncalzire: "",
        mobilat: "",
        balcoane: "",
        rawTitle,
        rawText: rawDesc,
      };

      const crmData = {
        detaliiGenerale: {
          stadiu: "Activ - Hot",
          tranzactie: transactionType,
          categoria,
          proprietar: ownerName,
          contacteAditionale: descPhone || "Nespecificat",
          ansambluRezidential: "",
          localizare: {
            oras,
            zona: [zona],
            strada: "",
            numar: "",
            bloc: "",
            scara: "",
            apartament: "",
            puncteInteres: [],
            imprejurimi: [],
          },
          memoPrivat: "",
        },
        caracteristici: {
          detalii: {
            tipCasa: "",
            tipApartament: categoria === "Apartament" ? "Standard" : "",
            compartimentare: compartimentare || "",
            confort: "1",
            destinatie: "Rezidential",
            camere: String(camere || ""),
            bucatarii: "1",
            dormitoare: camere ? String(Math.max(1, parseInt(camere, 10) - 1 || 1)) : "",
            bai: "1",
            balcoane: "0",
            terase: "0",
            etaj,
            orientare: "",
            parcari: "0",
            garaje: "0",
            checkList: [],
          },
          suprafete: {
            utila: suprafataUtila || "",
            amprenta: "",
            construita: suprafataConstruita,
            utilaTotala: suprafataUtila || "",
            balcoane: "0",
            terase: "0",
            gradina: "0",
            teren: "0",
            terenLiber: "0",
            frontStradal: "",
            vitrina: "",
            numarFronturi: "",
            numarTerase: "0",
            numarBalcoane: "0",
          },
          alteDetalii: {
            stadiuConstructie: "Finalizata",
            structura: "Beton",
            tipImobil: categoria === "Casa/Vila" ? "Casa/Vila" : "Bloc",
            riscSeismic: "",
            anConstructie: constructieRaw || constructieNorm || "",
            anRenovare: "",
            inaltime: "",
          },
          energetica: { clasa: "", consumAnual: "", emisiiCO2: "", consumRegenerabile: "" },
        },
        utilitati: {
          general: ["Curent", "Apa", "Canalizare", "Gaz"],
          sistemIncalzire: [],
          climatizare: [],
          finisaje: {
            stare: ["Buna"],
            izolatii: [],
            pereti: ["Vopsea lavabila"],
            podele: ["Parchet", "Gresie"],
            ferestre: ["PVC"],
            jaluzele: [],
            rulouri: [],
            usaIntrare: ["Metal"],
            usiInterior: ["Lemn"],
            acoperis: [],
          },
          dotari: {
            mobilat: "Complet",
            spatiiAditionale: [],
            bucatarie: [],
            contorizare: [],
            electrocasnice: [],
            imobil: [],
            diverse: [],
            servicii: [],
            amenajareStrazi: ["Asfaltate", "Iluminat stradal"],
            priveliste: ["Spre oras"],
          },
        },
        pret: {
          detalii: {
            pret: formattedPrice,
            moneda: "€",
            pretMp: "",
            ultimPret: "",
            checkList: [],
            plataAcceptata: "Cash sau Credit",
            pretGaraj: "",
            pretParcare: "",
            avans: transactionType === "Închiriere" ? "1 lună avans" : "",
            garantie: transactionType === "Închiriere" ? "1 lună garanție" : "",
            tvaIncluded: false,
            notePrivate: "",
          },
          comisioane: {
            comisionCumparatorProcent: transactionType === "Închiriere" ? "50%" : "",
            comisionCumparatorValoare: transactionType === "Închiriere" ? "50%+TVA" : "",
            comisionProprietarProcent: transactionType === "Închiriere" ? "50%" : "",
            comisionProprietarValoare: transactionType === "Închiriere" ? "50%+TVA" : "",
            colaborare: false,
          },
          contract: { tip: "Intermediere", semnat: "Nu", nr: "", dataSemnare: "", dataExpirare: "" },
        },
        descriere: {
          titlu: rawTitle,
          continut: rawDesc,
          disponibilitate: "Imediat",
          video: "",
          turVirtual: "",
        },
        imagini: {
          living: [],
          bucatarie: [],
          camera: [],
          baie: [],
          alteSpatii: proxiedImages.map((img) => ({ original: img })),
        },
      };

      return {
        olxAdId: ad.id,
        createdTime: ad.createdTime || ad.lastRefreshTime || null,
        url: adUrl,
        title: rawTitle,
        zone: zona,
        price: formattedPrice,
        ownerName,
        ownerPhone: descPhone || "Nespecificat",
        transactionType,
        categoria,
        leadType: "Proprietar",
        coverImage: proxiedImages[0] || undefined,
        images: proxiedImages,
        notes: "",
        extractedData: {
          crmData,
          originalTitle: rawTitle,
          originalDescription: rawDesc,
          markdownMarketing: rawDesc,
          automationSource: olxAutomationSource,
          olxMeta: {
            adId: ad.id,
            originalTitle: rawTitle,
            categoryId: catId,
            priceEur: priceNum,
            surface: numUtila || undefined,
            rooms: camere || undefined,
            compartimentare: compParam?.normalizedValue || compartimentare || undefined,
            constructie: constructieNorm || constructieRaw || undefined,
            floor: floorNorm || etaj || undefined,
            createdTime: ad.createdTime || null,
            lastRefreshTime: ad.lastRefreshTime || null,
          },
        },
      };
    };

    const getEffectivePostedMs = (ad: any): number => {
      const createdMs = Date.parse(ad?.createdTime || "") || 0;
      const refreshMs = Date.parse(ad?.lastRefreshTime || "") || 0;
      return Math.max(createdMs, refreshMs);
    };

    const passesAgeWindow = (ad: any) => {
      if (!cutoffOldestMs && !cutoffNewestMs) return true;
      const postedMs = getEffectivePostedMs(ad);
      if (!postedMs) return true;
      if (cutoffOldestMs && postedMs < cutoffOldestMs) return false;
      if (cutoffNewestMs && postedMs > cutoffNewestMs) return false;
      return true;
    };

    const dedupedAdsMap = new Map<string, any>();
    let currentPage = startPage;
    const hasPostFetchFilters =
      filters.zones.length > 0 || Boolean(cutoffOldestMs) || Boolean(cutoffNewestMs);
    const maxPagesToScan = hasPostFetchFilters ? 5 : 3;

    for (let pageOffset = 0; pageOffset < maxPagesToScan; pageOffset++) {
      currentPage = startPage + pageOffset;
      const pageUrls = buildOlxSearchUrls(filters, currentPage).slice(0, 6);
      let pageReturnedAnyAds = false;

      for (const sUrl of pageUrls) {
        fetchedSearchUrls.push(sUrl);
        const ads = await fetchSearchUrl(sUrl);
        if (ads.length > 0) pageReturnedAnyAds = true;
        allRawAds.push(...ads);
      }

      for (const ad of allRawAds) {
        if (!ad || !ad.url) continue;
        // Pre-filter out ads flagged as business/agency in OLX search listing state
        if (ad.business === true || ad.user?.is_business === true) continue;
        const normUrl = normalizeAdUrl(ad.url);
        const slugId = extractOlxSlugId(ad.url);
        const numericKey = ad.id ? String(ad.id) : "";
        if (seenUrlKeys.has(normUrl) || (slugId && seenSlugIds.has(slugId))) continue;
        const uniqueKey = slugId || numericKey || normUrl;
        if (!dedupedAdsMap.has(uniqueKey)) {
          dedupedAdsMap.set(uniqueKey, ad);
        }
      }

      if (!pageReturnedAnyAds) {
        break;
      }

      if (hasPostFetchFilters) {
        const matchedSoFar = Array.from(dedupedAdsMap.values()).filter(
          (ad) => passesAgeWindow(ad) && matchesOlxLeadFilter(mapOlxAdToLeadCandidate(ad), filters)
        ).length;
        if (matchedSoFar >= limit) {
          break;
        }
      } else if (dedupedAdsMap.size >= limit) {
        break;
      }
    }

    // Sort strictly by newest/fresh published/refreshed first
    const sortedFreshAds = Array.from(dedupedAdsMap.values())
      .filter(passesAgeWindow)
      .sort((a, b) => {
        const effA = getEffectivePostedMs(a);
        const effB = getEffectivePostedMs(b);
        return effB - effA;
      });

    const matchedCandidates = sortedFreshAds
      .map(mapOlxAdToLeadCandidate)
      .filter((candidate) => matchesOlxLeadFilter(candidate, filters));

    // Take a slightly wider candidate pool so if some listings turn out to be agencies
    // upon inspecting div[data-testid="ad-parameters-container"] ("Persoana fizica"),
    // we can still satisfy up to `limit` verified private-owner listings.
    const candidatePool = matchedCandidates.slice(0, Math.min(matchedCandidates.length, Math.max(limit * 2, limit + 4)));

    const BATCH_PHONE_REVEAL_BUDGET_MS = 12_000;
    const enrichStartedAt = Date.now();

    // Enrich each candidate from its actual OLX.ro ad detail HTML page using the exact DOM rules
    const enrichCandidateWithDomAndPhone = async (
      item: ReturnType<typeof mapOlxAdToLeadCandidate>
    ): Promise<ReturnType<typeof mapOlxAdToLeadCandidate> | null> => {
      if (item.url && item.url.toLowerCase().includes("olx.ro")) {
        try {
          await validateSafeExternalUrl(item.url);
          const detailRes = await safeFetchExternal(item.url, {
            headers: crawlHeaders,
            timeout: 7500,
            responseType: "text",
          });
          if (detailRes.status === 200 && typeof detailRes.data === "string" && !isBotChallengePage(detailRes.data)) {
            const $detail = cheerio.load(detailRes.data);
            const detailState = parseOlxPrerenderedState($detail);
            const detailOlxAd: any = detailState?.ad?.ad || detailState?.ad || null;

            const domParams = extractOlxDomParameters($detail);
            const isConfirmedAgency = domParams.hasContainer
              ? !domParams.isPrivateSeller
              : detailOlxAd?.business === true || detailOlxAd?.user?.is_business === true;
            if (isConfirmedAgency) {
              logger.info(`Skipping OLX agency ad (missing "Persoana fizica"): ${item.url}`, { module: "crawler" });
              return null;
            }

            const domTitle = extractOlxDomTitle($detail);
            if (domTitle) {
              item.title = domTitle;
              if (item.extractedData) {
                item.extractedData.originalTitle = domTitle;
                if (item.extractedData.crmData?.descriere) {
                  item.extractedData.crmData.descriere.titlu = domTitle;
                }
                if (item.extractedData.olxMeta) {
                  item.extractedData.olxMeta.originalTitle = domTitle;
                }
                if (item.extractedData.automationSource) {
                  item.extractedData.automationSource.rawTitle = domTitle;
                }
              }
            }

            const domDesc = extractOlxDomDescription($detail);
            if (domDesc) {
              item.notes = domDesc;
              if (item.extractedData) {
                item.extractedData.originalDescription = domDesc;
                item.extractedData.markdownMarketing = domDesc;
                if (item.extractedData.crmData?.descriere) {
                  item.extractedData.crmData.descriere.continut = domDesc;
                }
                if (item.extractedData.automationSource) {
                  item.extractedData.automationSource.rawText = `${item.title}\n${domDesc}`;
                }
              }
              if (!item.ownerPhone || item.ownerPhone === "Nespecificat") {
                const descPhone = extractPhoneFromVisibleText(domDesc);
                if (descPhone) {
                  item.ownerPhone = descPhone;
                  if (item.extractedData?.crmData?.detaliiGenerale) {
                    item.extractedData.crmData.detaliiGenerale.contacteAditionale = descPhone;
                  }
                }
              }
            }

            const domPrice = extractOlxDomPrice($detail);
            if (domPrice) {
              const parsed = parseDomPriceString(domPrice);
              if (parsed.value > 0) {
                const eurVal = parsed.currency === "RON" ? Math.round(parsed.value / 4.97) : parsed.value;
                const formatted = `${eurVal.toLocaleString("ro-RO")} €${item.transactionType === "Închiriere" ? " / lună" : ""}`;
                item.price = formatted;
                if (item.extractedData?.crmData?.pret?.detalii) {
                  item.extractedData.crmData.pret.detalii.pret = formatted;
                }
                if (item.extractedData?.olxMeta) {
                  item.extractedData.olxMeta.priceEur = eurVal;
                }
              }
            }

            const domOwner = extractOlxDomOwner($detail);
            if (domOwner) {
              item.ownerName = domOwner;
              if (item.extractedData?.crmData?.detaliiGenerale) {
                item.extractedData.crmData.detaliiGenerale.proprietar = domOwner;
              }
            }

            const domPostedAt = extractOlxDomPostedAt($detail);
            if (domPostedAt.rawText || domPostedAt.isoDate) {
              if (domPostedAt.isoDate) {
                item.createdTime = domPostedAt.isoDate;
              }
              if (item.extractedData?.olxMeta) {
                (item.extractedData.olxMeta as any).publishedAt = domPostedAt.isoDate || item.extractedData.olxMeta.createdTime || null;
                (item.extractedData.olxMeta as any).publishedAtLabel = domPostedAt.cleanLabel || "";
                if (domPostedAt.isoDate) {
                  item.extractedData.olxMeta.createdTime = domPostedAt.isoDate;
                }
              }
            }

            if (domParams.hasContainer) {
              if (item.extractedData?.olxMeta) {
                (item.extractedData.olxMeta as any).sellerType = domParams.sellerType || "Persoana fizica";
              }
              if (domParams.suprafataUtila) {
                const numU = parseFloat(domParams.suprafataUtila) || 0;
                const mult = item.categoria === "Apartament" || item.categoria === "Casa/Vila" ? 1.2 : 1.1;
                const constr = numU > 0 ? String(Math.round(numU * mult)) : "";
                if (item.extractedData?.crmData?.caracteristici?.suprafete) {
                  item.extractedData.crmData.caracteristici.suprafete.utila = domParams.suprafataUtila;
                  item.extractedData.crmData.caracteristici.suprafete.utilaTotala = domParams.suprafataUtila;
                  if (constr) item.extractedData.crmData.caracteristici.suprafete.construita = constr;
                }
                if (item.extractedData?.automationSource) {
                  item.extractedData.automationSource.suprafataUtila = domParams.suprafataUtila;
                  if (constr) item.extractedData.automationSource.suprafataConstruita = constr;
                }
                if (item.extractedData?.olxMeta && numU > 0) {
                  item.extractedData.olxMeta.surface = numU;
                }
              }
              if (domParams.anConstructie) {
                if (item.extractedData?.crmData?.caracteristici?.alteDetalii) {
                  item.extractedData.crmData.caracteristici.alteDetalii.anConstructie = domParams.anConstructie;
                }
                if (item.extractedData?.olxMeta) {
                  item.extractedData.olxMeta.constructie = domParams.anConstructie;
                }
              }
              if (domParams.etaj) {
                if (item.extractedData?.crmData?.caracteristici?.detalii) {
                  item.extractedData.crmData.caracteristici.detalii.etaj = domParams.etaj;
                }
                if (item.extractedData?.automationSource) {
                  item.extractedData.automationSource.etaj = domParams.etaj;
                }
                if (item.extractedData?.olxMeta) {
                  item.extractedData.olxMeta.floor = domParams.etaj;
                }
              }
              if (domParams.compartimentare) {
                if (item.extractedData?.crmData?.caracteristici?.detalii) {
                  item.extractedData.crmData.caracteristici.detalii.compartimentare = domParams.compartimentare;
                }
                if (item.extractedData?.automationSource) {
                  item.extractedData.automationSource.compartimentare = domParams.compartimentare;
                }
                if (item.extractedData?.olxMeta) {
                  item.extractedData.olxMeta.compartimentare = domParams.compartimentare;
                }
              }
              if (domParams.camere) {
                if (item.extractedData?.crmData?.caracteristici?.detalii) {
                  item.extractedData.crmData.caracteristici.detalii.camere = domParams.camere;
                }
                if (item.extractedData?.automationSource) {
                  item.extractedData.automationSource.camere = domParams.camere;
                }
                if (item.extractedData?.olxMeta) {
                  item.extractedData.olxMeta.rooms = domParams.camere;
                }
              }
            }

            // Re-check age window only when search state lacked a timezone-accurate ISO timestamp
            if (!item.createdTime && domPostedAt.isoDate && (cutoffOldestMs || cutoffNewestMs)) {
              const detailPostedMs = Date.parse(domPostedAt.isoDate) || 0;
              if (detailPostedMs) {
                if (cutoffOldestMs && detailPostedMs < cutoffOldestMs) return null;
                if (cutoffNewestMs && detailPostedMs > cutoffNewestMs) return null;
              }
            }
          }
        } catch (detailErr: any) {
          logger.warn(`OLX detail DOM fetch skipped for ${item.url}: ${detailErr?.message}`, { module: "crawler" });
        }
      }

      if (item.ownerPhone && item.ownerPhone !== "Nespecificat" && extractValidRoPhone(item.ownerPhone)) {
        return item;
      }
      if (item.olxAdId) {
        for (const ep of [
          `https://www.olx.ro/api/v1/offers/${item.olxAdId}/phones/`,
          `https://www.olx.ro/api/v1/offers/${item.olxAdId}/limited-phones/`,
        ]) {
          try {
            const pRes = await safeFetchExternal(ep, {
              headers: {
                "User-Agent": crawlHeaders["User-Agent"],
                "Referer": item.url,
                "Accept": "application/json",
              },
              timeout: 1800,
              responseType: "json",
            });
            if (pRes.status === 200 && pRes.data && typeof pRes.data === "object") {
              const d = pRes.data.data;
              const found =
                (Array.isArray(d?.phones) && d.phones[0]) ||
                pRes.data.value ||
                (Array.isArray(pRes.data) && pRes.data[0]);
              const validPhone = extractValidRoPhone(found);
              if (validPhone) {
                item.ownerPhone = validPhone;
                if (item.extractedData?.crmData?.detaliiGenerale) {
                  item.extractedData.crmData.detaliiGenerale.contacteAditionale = validPhone;
                }
                return item;
              }
            }
          } catch {
            // Optional fast-path lookup - continue to click-to-reveal
          }
        }
      }

      // Click-to-reveal fallback: bounded by batch time budget so crawling multiple ads stays fast
      if (
        item.url &&
        item.url.toLowerCase().includes("olx.ro") &&
        Date.now() - enrichStartedAt < BATCH_PHONE_REVEAL_BUDGET_MS
      ) {
        const revealedPhone = await revealOlxPhoneByClick(item.url, item.olxAdId, { timeoutMs: 7000 });
        if (revealedPhone) {
          item.ownerPhone = revealedPhone;
          if (item.extractedData?.crmData?.detaliiGenerale) {
            item.extractedData.crmData.detaliiGenerale.contacteAditionale = revealedPhone;
          }
        }
      }
      return item;
    };

    const enrichedItems: any[] = [];
    for (let i = 0; i < candidatePool.length && enrichedItems.length < limit; i += 3) {
      const chunk = candidatePool.slice(i, i + 3);
      const settled = await Promise.allSettled(chunk.map(enrichCandidateWithDomAndPhone));
      settled.forEach((r, idx) => {
        if (enrichedItems.length >= limit) return;
        const item = r.status === "fulfilled" ? r.value : chunk[idx];
        if (!item) return; // Filtered out as agency or outside age window
        const { olxAdId, createdTime, ...cleanItem } = item;
        enrichedItems.push({
          ...cleanItem,
          publishedAt: (item.extractedData?.olxMeta as any)?.publishedAt || createdTime || null,
          publishedAtLabel: (item.extractedData?.olxMeta as any)?.publishedAtLabel || "",
        });
      });
    }

    if (allRawAds.length === 0 && upstreamErrors.length > 0) {
      return res.status(502).json({
        error: upstreamErrors[0],
        upstreamErrors: Array.from(new Set(upstreamErrors)),
      });
    }

    const emptyReason =
      enrichedItems.length > 0
        ? null
        : allRawAds.length > 0 && dedupedAdsMap.size === 0
          ? "all_seen"
          : dedupedAdsMap.size > 0 && matchedCandidates.length === 0
            ? "no_filter_matches"
            : "no_olx_results";

    return res.json({
      items: enrichedItems,
      nextPage: matchedCandidates.length > limit ? currentPage : currentPage + 1,
      hasMore: matchedCandidates.length > limit || totalElementsEstimate > currentPage * 40,
      totalDiscovered: matchedCandidates.length,
      searchedUrls: fetchedSearchUrls,
      emptyReason,
      warning: enrichedItems.length === 0 && upstreamErrors.length > 0 ? upstreamErrors[0] : null,
    });
  } catch (err: any) {
    logger.error(`crawl-olx-leads error: ${err?.message || "Unknown"}`, { module: "crawler" });
    return res.status(500).json({ error: err?.message || "Eroare la preluarea anunțurilor de pe OLX.ro" });
  }
}
