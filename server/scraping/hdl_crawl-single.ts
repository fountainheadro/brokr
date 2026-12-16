import * as cheerio from "cheerio";
import { convert } from "html-to-text";
import type { NextFunction, Request, Response } from "express";
import { logger } from "../../src/core/logger/logger";
import { QuotaService } from "../../src/core/subscription/svc_quota";
import { resolveAreaFromAd } from "../../src/utils/zoneResolutionUtils";
import {
  fetchPropertyByIdCached,
  resolvePublicShareTenantIdFromHost,
} from "../public-share/svc_public-share-data";
import { sanitizePublicProperty } from "../security/sec_public-sanitizer";
import {
  safeFetchExternal,
  validateSafeExternalUrl,
} from "../security/sec_url-validator";
import {
  extractImobiliareGalleryPhotos,
  extractImobiliareGalleryViaBrowser,
  getImobiliarePhotoKey,
  isImobiliareNonGalleryAsset,
  isImobiliareThumbnailUrl,
  isImobiliareUrl,
  mergeImobiliareGalleryResults,
  parseSrcsetCandidates,
  scoreImobiliareImageResolution,
  upgradeRemainingImobiliareThumbnails,
} from "../utils/utl_imobiliare-photo-extractor";
import {
  extractPhoneFromOlxHtml,
  extractPhoneFromVisibleText,
  extractValidRoPhone,
  revealOlxPhoneByClick,
} from "../utils/utl_olx-phone-extractor";
import {
  extractNextAdDataFromParsed,
  extractStoriaNextDataAndPhotos,
} from "../utils/utl_storia-photo-extractor";
import { HeavyWorkloadOrchestrator } from "../workers/svc_heavy-workload-orchestrator";
import { preCleanCrawlImages } from "../workers/svc_image-worker";
import {
  mirrorExternalImagesToStorage,
  remapCrmDataImages,
} from "../media/svc_media-mirror";
import {
  cleanHtmlDescriptionPreservingLines,
  extractListingDetails,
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

// 12-hour normalized-URL crawl deduplication cache (prevents redundant Puppeteer + extraction on duplicate URLs)
const CRAWL_RESULT_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const CRAWL_RESULT_CACHE_MAX_ENTRIES = 300;
const crawlResultCache = new Map<string, { payload: Record<string, any>; cachedAt: number }>();

const buildCrawlCacheKey = (raw: string): string => {
  const olxSlugMatch = String(raw || "").match(/-ID([A-Za-z0-9]+)\.html/i);
  if (olxSlugMatch?.[1]) return `olx:${olxSlugMatch[1].toLowerCase()}`;
  try {
    const parsed = new URL(raw.trim());
    return `url:${parsed.origin}${parsed.pathname}`.toLowerCase().replace(/\/+$/, "");
  } catch {
    return `url:${String(raw || "").split("?")[0].trim().toLowerCase().replace(/\/+$/, "")}`;
  }
};

const getCachedCrawlResult = (cacheKey: string): Record<string, any> | null => {
  const entry = crawlResultCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > CRAWL_RESULT_CACHE_TTL_MS) {
    crawlResultCache.delete(cacheKey);
    return null;
  }
  return entry.payload;
};

const setCachedCrawlResult = (cacheKey: string, payload: Record<string, any>): void => {
  if (!cacheKey || !payload) return;
  if (crawlResultCache.size >= CRAWL_RESULT_CACHE_MAX_ENTRIES) {
    const oldestKey = crawlResultCache.keys().next().value;
    if (oldestKey) crawlResultCache.delete(oldestKey);
  }
  crawlResultCache.set(cacheKey, { payload, cachedAt: Date.now() });
};

/**
 * Full single-listing crawler (`POST /api/crawl`).
 * Supports CRM share-link fast path, Storia/Imobiliare/OLX structured extraction,
 * OLX Private Seller verification, OLX click-to-reveal phone fallback,
 * image high-res promotion & deduplication, and watermark pre-cleaning.
 */
export async function handleCrawl(req: Request, res: Response, _next: NextFunction) {
  const crawlStartedAt = Date.now();
  const CRAWL_TOTAL_BUDGET_MS = 34_000;
  const rawUrl = req.body?.url;
  const rawHtml = typeof req.body?.html === "string" ? req.body.html.trim() : "";
  const hasManualHtml = rawHtml.length > 0;
  let url = (typeof rawUrl === "string" ? rawUrl : "").trim();
  if (!url && !hasManualHtml) {
    return res.status(400).json({ error: "Introduceți un URL sau lipiți codul sursă HTML al paginii." });
  }
  if (!url && rawHtml.length <= 50) {
    return res.status(400).json({
      error: "Codul sursă HTML lipit este prea scurt sau incomplet. Copiați întreaga sursă a paginii (Ctrl+U → Ctrl+A → Ctrl+C).",
    });
  }

  // If only HTML source was provided, try to extract a canonical/og:url safely for site detection & link preservation
  if (!url && hasManualHtml) {
    try {
      const canonicalMatch =
        rawHtml.match(/<link[^>]+rel=["']canonical["'][^>]+href=["'](https?:\/\/[^"']+)["']/i) ||
        rawHtml.match(/<link[^>]+href=["'](https?:\/\/[^"']+)["'][^>]+rel=["']canonical["']/i) ||
        rawHtml.match(/<meta[^>]+property=["']og:url["'][^>]+content=["'](https?:\/\/[^"']+)["']/i) ||
        rawHtml.match(/<meta[^>]+content=["'](https?:\/\/[^"']+)["'][^>]+property=["']og:url["']/i);
      const extractedCandidate = canonicalMatch?.[1]?.trim() || "";
      if (extractedCandidate) {
        await validateSafeExternalUrl(extractedCandidate);
        url = extractedCandidate;
      }
    } catch {
      url = "";
    }
  }

  if (url) {
    // If user accidentally pasted notes after the URL separated by whitespace, keep only the URL token
    const whitespaceIdx = url.search(/\s/);
    if (whitespaceIdx > 0) {
      url = url.slice(0, whitespaceIdx).trim();
    }
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
      url = "https://" + url;
    }
    // Canonicalize OLX listing URLs by stripping tracking/pasted query strings (?search_reason=...)
    try {
      const parsedIncoming = new URL(url);
      if (
        /(?:^|\.)olx\.ro$/i.test(parsedIncoming.hostname) &&
        /\/d\/oferta\/.+-ID[A-Za-z0-9]+\.html$/i.test(parsedIncoming.pathname)
      ) {
        url = `${parsedIncoming.origin}${parsedIncoming.pathname}`;
      }
    } catch {
      // Let validateSafeExternalUrl reject invalid URLs cleanly
    }

    try {
      await validateSafeExternalUrl(url);
    } catch (ssrfErr: any) {
      return res.status(400).json({ error: ssrfErr?.message || "URL invalid sau blocat de politica SSRF." });
    }
  }

  const crawlTenantId = req.tenantContext!.tenantId;
  const crawlCacheKey = url ? `${crawlTenantId}::${buildCrawlCacheKey(url)}` : "";
  if (!hasManualHtml && crawlCacheKey) {
    const cachedPayload = getCachedCrawlResult(crawlCacheKey);
    if (cachedPayload) {
      return res.json({ ...cachedPayload, cached: true });
    }
  }

  try {
    QuotaService.consumeQuota(req.tenantContext!.tenantId, "ai_requests", 1);
  } catch (quotaErr: any) {
    return res.status(quotaErr?.statusCode || 429).json({ error: quotaErr?.message || "Cota lunară a fost atinsă." });
  }

  // Fast path for CRM share links (/share/:id or /p/:id) backed by our persistent store
  if (url) try {
    const parsedShareUrl = new URL(url);
    const sharePathMatch = parsedShareUrl.pathname.match(/^\/(?:share|p)\/([A-Za-z0-9_-]+)\/?$/i);
    if (sharePathMatch?.[1]) {
      const urlTenantId = resolvePublicShareTenantIdFromHost(parsedShareUrl.hostname);
      const sharedProp = await fetchPropertyByIdCached(sharePathMatch[1], urlTenantId);
      if (sharedProp) {
        const authTenantId = req.tenantContext?.tenantId;
        const isSameTenant = !sharedProp.tenantId || !authTenantId || sharedProp.tenantId === authTenantId;
        const safeProp = isSameTenant ? sharedProp : sanitizePublicProperty(sharedProp);
        const wrapProxy = (u: string) => {
          if (!u || typeof u !== "string") return "";
          const trimmed = u.trim();
          if (trimmed.startsWith("//")) {
            return `/api/proxy-image?url=${encodeURIComponent("https:" + trimmed)}`;
          }
          if (trimmed.startsWith("http") && !trimmed.includes("/api/proxy-image")) {
            return `/api/proxy-image?url=${encodeURIComponent(trimmed)}`;
          }
          return trimmed;
        };

        const rawImgList: string[] = [];
        if (Array.isArray(safeProp.images)) {
          safeProp.images.forEach((im: any) => {
            const s = typeof im === "string" ? im : im?.original;
            if (s) rawImgList.push(s);
          });
        }
        const crmImagini = safeProp.extractedData?.crmData?.imagini;
        if (crmImagini && typeof crmImagini === "object") {
          for (const cat of ["living", "camera", "bucatarie", "baie", "alteSpatii"]) {
            if (Array.isArray(crmImagini[cat])) {
              crmImagini[cat].forEach((im: any) => {
                const s = typeof im === "string" ? im : im?.original;
                if (s) rawImgList.push(s);
              });
            }
          }
        }
        if (safeProp.coverImage) rawImgList.unshift(safeProp.coverImage);

        const proxiedImages = Array.from(new Set(rawImgList.map(wrapProxy).filter(Boolean))).slice(0, 50);
        const clonedCrm = safeProp.extractedData?.crmData ? JSON.parse(JSON.stringify(safeProp.extractedData.crmData)) : undefined;
        if (clonedCrm?.imagini) {
          for (const cat of ["living", "camera", "bucatarie", "baie", "alteSpatii"]) {
            if (Array.isArray(clonedCrm.imagini[cat])) {
              clonedCrm.imagini[cat] = clonedCrm.imagini[cat].map((im: any) =>
                typeof im === "string" ? wrapProxy(im) : (im?.original ? { ...im, original: wrapProxy(im.original) } : im)
              );
            }
          }
        }

        return res.json({
          title: safeProp.title || clonedCrm?.descriere?.titlu || "Proprietate imobiliară",
          price: safeProp.price || clonedCrm?.pret?.detalii?.pret || "N/A",
          zone: safeProp.zone || clonedCrm?.detaliiGenerale?.localizare?.zona?.[0] || "București",
          oras: clonedCrm?.detaliiGenerale?.localizare?.oras || "București",
          ownerName: safeProp.ownerName || clonedCrm?.detaliiGenerale?.proprietar || "Nespecificat",
          ownerPhone: safeProp.ownerPhone || clonedCrm?.detaliiGenerale?.contacteAditionale || "Nespecificat",
          transactionType: safeProp.transactionType || clonedCrm?.detaliiGenerale?.tranzactie || "Vânzare",
          categoria: safeProp.categoria || clonedCrm?.detaliiGenerale?.categoria || "Apartament",
          description: safeProp.extractedData?.originalDescription || safeProp.extractedData?.markdownMarketing || clonedCrm?.descriere?.continut || "",
          images: proxiedImages,
          coverImage: proxiedImages[0] || (safeProp.coverImage ? wrapProxy(safeProp.coverImage) : null),
          crmData: clonedCrm || null,
          presentationSections: safeProp.extractedData?.presentationSections || null,
          text: "",
        });
      }
    }
  } catch (shareErr: any) {
    logger.warn(`Share link fast-path warning: ${shareErr?.message}`, { module: "crawler" });
  }

  try {
    await HeavyWorkloadOrchestrator.runJob(
      {
        pool: "scrape",
        tenantId: req.tenantContext!.tenantId,
        operation: "api_crawl",
      },
      async () => {
        const crawlHeaderProfiles: Array<Record<string, string>> = [
          {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
            "Accept-Language": "ro-RO,ro;q=0.9,en-US;q=0.8,en;q=0.7",
            "Accept-Encoding": "gzip, deflate, br",
            "Cache-Control": "no-cache",
            "Pragma": "no-cache",
            "Referer": "https://www.google.ro/",
            "Upgrade-Insecure-Requests": "1",
            "Sec-Ch-Ua": '"Chromium";v="134", "Not:A-Brand";v="24", "Google Chrome";v="134"',
            "Sec-Ch-Ua-Mobile": "?0",
            "Sec-Ch-Ua-Platform": '"Windows"',
            "Sec-Fetch-Dest": "document",
            "Sec-Fetch-Mode": "navigate",
            "Sec-Fetch-Site": "cross-site",
            "Sec-Fetch-User": "?1",
          },
          {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ro-RO,ro;q=0.9,en-US;q=0.8,en;q=0.7",
            "Accept-Encoding": "gzip, deflate, br",
            "Referer": "https://www.google.com/",
            "Upgrade-Insecure-Requests": "1",
            "Sec-Fetch-Dest": "document",
            "Sec-Fetch-Mode": "navigate",
            "Sec-Fetch-Site": "cross-site",
          },
          {
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Safari/605.1.15",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ro-RO,ro;q=0.9,en-US;q=0.8,en;q=0.7",
            "Accept-Encoding": "gzip, deflate, br",
          },
        ];
        const userAgents = crawlHeaderProfiles.map((profile) => profile["User-Agent"]);

        let lastError: any = null;
        let lastUpstreamStatus: number | null = null;

        const providedHtml =
          typeof req.body?.html === "string" && req.body.html.trim().length > 50
            ? req.body.html.trim()
            : "";
        const maxAttempts = providedHtml ? 1 : crawlHeaderProfiles.length;

        // Fast, resilient crawling with controlled timeouts & HTTP/2 fallback
        for (let i = 0; i < maxAttempts; i++) {
          try {
            let html = providedHtml;
            if (!html) {
              logger.info(`Fetching URL (attempt ${i + 1})`, {
                module: "crawler",
                meta: { attempt: i + 1, host: new URL(url).hostname },
              });
              const response = await safeFetchExternal(url, {
                headers: crawlHeaderProfiles[i],
                timeout: 8000,
                responseType: "text",
              });

              if (
                response.status === 403 ||
                response.status === 429 ||
                response.status === 502 ||
                response.status === 503 ||
                response.status === 504
              ) {
                lastUpstreamStatus = response.status;
                lastError = new Error(`Site returned ${response.status}`);
                logger.warn(`Target site returned ${response.status} on crawl attempt ${i + 1}`, {
                  module: "crawler",
                  meta: { attempt: i + 1, upstreamStatus: response.status, host: new URL(url).hostname },
                });
                if (i < crawlHeaderProfiles.length - 1) {
                  await new Promise((r) => setTimeout(r, 600));
                  continue;
                }
                break;
              }

              if (response.status >= 400) {
                lastUpstreamStatus = response.status;
                lastError = new Error(`HTTP Error ${response.status}`);
                logger.warn(`Target site returned HTTP ${response.status} on crawl attempt ${i + 1}`, {
                  module: "crawler",
                  meta: { attempt: i + 1, upstreamStatus: response.status, host: new URL(url).hostname },
                });
                break;
              }

              html = typeof response.data === "string" ? response.data : String(response.data || "");
              if (isBotChallengePage(html)) {
                lastUpstreamStatus = 403;
                lastError = new Error("Site-ul extern a afișat o pagină de verificare anti-bot / Cookie check.");
                logger.warn(`Target site served bot challenge on attempt ${i + 1}`, {
                  module: "crawler",
                  meta: { attempt: i + 1, host: new URL(url).hostname },
                });
                if (i < crawlHeaderProfiles.length - 1) {
                  await new Promise((r) => setTimeout(r, 600));
                  continue;
                }
                break;
              }
            }

            const $ = cheerio.load(html);

            // Structured states (Storia __NEXT_DATA__ including React Query dehydratedState, OLX __PRERENDERED_STATE__, JSON-LD)
            let nextAdData: any = null;
            $("script#__NEXT_DATA__").each((_, el) => {
              if (nextAdData) return;
              const htmlVal = $(el).html();
              if (htmlVal) {
                try {
                  const parsed = JSON.parse(htmlVal);
                  nextAdData = extractNextAdDataFromParsed(parsed);
                } catch {}
              }
            });

            const olxState = parseOlxPrerenderedState($);
            const olxAd: any = olxState?.ad?.ad || olxState?.ad || null;
            const olxBreadcrumbs: any[] = Array.isArray(olxState?.ad?.breadcrumbs) ? olxState.ad.breadcrumbs : [];

            const olxDomTitle = extractOlxDomTitle($);
            const olxDomOwner = extractOlxDomOwner($);
            const olxDomPostedAt = extractOlxDomPostedAt($);
            const olxDomParams = extractOlxDomParameters($);
            const isOlxPage = url.toLowerCase().includes("olx.ro") || Boolean(olxDomTitle) || olxDomParams.hasContainer;

            // OLX.ro Private Seller Rule:
            // Verify "Persoana fizica" exists inside div[data-testid="ad-parameters-container"];
            // otherwise the ad is published by an agency and must be rejected.
            if (isOlxPage) {
              const isConfirmedAgency = olxDomParams.hasContainer
                ? !olxDomParams.isPrivateSeller
                : olxAd?.business === true || olxAd?.user?.is_business === true;
              if (isConfirmedAgency) {
                res.status(422).json({
                  error: 'Anunțul OLX.ro este publicat de o agenție / firmă (nu conține „Persoana fizica”). Sunt acceptate doar anunțurile de la persoane fizice.',
                  code: "OLX_AGENCY_AD",
                  sellerType: "Agentie",
                });
                return;
              }
            }

            const ogTitle = $('meta[property="og:title"]').attr("content") || $('meta[name="twitter:title"]').attr("content") || "";
            const ogDescription = $('meta[property="og:description"]').attr("content") || $('meta[name="description"]').attr("content") || "";
            const title = String(
              (isOlxPage ? olxDomTitle : "") ||
              nextAdData?.title ||
              olxAd?.title ||
              olxDomTitle ||
              ogTitle ||
              $("title").text() ||
              "No title found"
            ).trim();

            // Extract image URLs strictly for the target property (filtering out logos, layouts, and recommendations)
            const imageExtensions = /\.(jpeg|jpg|gif|png|webp|avif)/i;
            const socialMediaBlocked = ["facebook.com", "linkedin.com", "twitter.com", "instagram.com", "youtube.com", "pinterest.com", "tiktok.com"];
            const adKeywords = ["google-analytics", "ads.", "doubleclick", "/ads/", "/banners/"];

            const isForbiddenGraphic = (urlStr: string): boolean => {
              const lower = urlStr.toLowerCase();
              if (lower.includes("roamcdn.net")) {
                return isImobiliareNonGalleryAsset(urlStr);
              }
              const badPatterns = [
                "logo", "avatar", "watermark-logo", "badge", "icon", "placeholder",
                "sprite", "layout", "banner", "staticmap", "google-map", "/map/", "maps.googleapis",
                "favicon", "button", "arrow", "pin", "pixel", "tracking", "analytics",
                "user", "profile", "agent", "broker", "agentie", "dezvoltator", "developer",
                "sponsor", "promovat", "blank", "default", "spinner", "loader", ".svg",
                "document", "pdf", ".gif", "recommend", "similar", "related",
                "header", "footer", "navbar", "ad-banner",
              ];
              return badPatterns.some((p) => lower.includes(p));
            };

            const promoteToHighRes = (rawUrlStr: string): string => {
              let cleaned = rawUrlStr.trim().replace(/\\/g, "");
              if (cleaned.startsWith("//")) cleaned = "https:" + cleaned;

              if (cleaned.includes("imobiliare.ro") && !cleaned.toLowerCase().includes("roamcdn.net")) {
                cleaned = cleaned
                  .replace(/_(?:75x75|100x100|150x150|160x120|200x150|400x300|640x480)\.jpg/gi, "_1200x900.jpg")
                  .replace(/\/thumb\//gi, "/large/")
                  .replace(/\/small\//gi, "/large/")
                  .replace(/\/medium\//gi, "/large/");
              }

              if (cleaned.includes("publi24") || cleaned.includes("pstatic") || cleaned.includes("pcdnh")) {
                cleaned = cleaned
                  .replace(/\/small\//gi, "/extralarge/")
                  .replace(/\/medium\//gi, "/extralarge/")
                  .replace(/\/thumb\//gi, "/extralarge/")
                  .replace(/\/top\//gi, "/extralarge/");
              }

              if (cleaned.includes(";s=")) {
                cleaned = cleaned.replace(/;s=\d+x\d+/, ";s=1000x700");
              } else if (
                (cleaned.includes("akamaized.net") || cleaned.includes("apollo") || cleaned.includes("storia.ro") || cleaned.includes("olxcdn")) &&
                (cleaned.includes("/files/") || cleaned.includes("/image") || cleaned.includes("/photos/"))
              ) {
                cleaned = cleaned + (cleaned.includes("?") ? "&" : ";") + "s=1000x700";
              }

              cleaned = cleaned.replace(/\/(?:small|thumb|mini)\//gi, "/large/");

              return cleaned;
            };

            const blockedAgencyUrls = [
              nextAdData?.owner?.imageUrl,
              nextAdData?.agency?.imageUrl,
              nextAdData?.agency?.branding?.logoUrl,
              olxAd?.user?.logo_ad_page,
              olxAd?.user?.photo,
            ].filter((x): x is string => typeof x === "string" && x.length > 0);
            const getBaseUrlPath = (u: string) => u.split(/[?;]/)[0].toLowerCase();
            const blockedAgencyPaths = new Set(blockedAgencyUrls.map(getBaseUrlPath));

            // Priority 0A: Dedicated Imobiliare.ro gallery extractor
            const isImobiliarePage =
              isImobiliareUrl(url) ||
              $("#detail-gallery-modal-panel-gallery").length > 0 ||
              $('[role="tabpanel"][aria-labelledby="detail-gallery-modal-tab-gallery"]').length > 0;

            let imobiliareGalleryImages: string[] = [];
            if (isImobiliarePage) {
              let imobiliareExtraction = extractImobiliareGalleryPhotos({
                $,
                html,
                pageUrl: url,
                isForbiddenGraphic,
                blockedAgencyPaths,
                getBaseUrlPath,
              });

              const needsBrowserSweep =
                imobiliareExtraction.images.length <= 1 ||
                imobiliareExtraction.remainingThumbnailsCount > 0;

              if (needsBrowserSweep && isImobiliareUrl(url)) {
                const browserExtraction = await extractImobiliareGalleryViaBrowser(url, {
                  isForbiddenGraphic,
                  blockedAgencyPaths,
                  getBaseUrlPath,
                });
                if (browserExtraction && browserExtraction.images.length > 0) {
                  imobiliareExtraction = mergeImobiliareGalleryResults(
                    imobiliareExtraction,
                    browserExtraction
                  );
                }
              }

              if (imobiliareExtraction.remainingThumbnailsCount > 0) {
                imobiliareGalleryImages = await upgradeRemainingImobiliareThumbnails(
                  imobiliareExtraction.images,
                  {
                    observedHighResPresets: imobiliareExtraction.observedHighResPresets,
                  }
                );
              } else {
                imobiliareGalleryImages = imobiliareExtraction.images;
              }

              logger.info(
                `Imobiliare gallery extracted (${imobiliareExtraction.source}, primaryPanel=${imobiliareExtraction.primaryPanelFound}, folders=${imobiliareExtraction.authoritativeFolders.length}, count=${imobiliareGalleryImages.length}, remainingThumbs=${imobiliareGalleryImages.filter(isImobiliareThumbnailUrl).length})`,
                { module: "crawler" }
              );
            }

            // Priority 0: Dedicated Storia mosaic gallery view
            const mosaicGalleryImages: string[] = [];
            const mosaicSelectors = [
              '[data-cy="mosaic-gallery-main-view"]',
              '[data-cy*="mosaic-gallery"]',
              '[data-sentry-component="BaseMainView"]',
              '[data-sentry-source-file*="MainView"]',
              '[data-cy*="gallery-main-view"]',
            ];
            const $mosaic = $(mosaicSelectors.join(", "));
            if (!isImobiliarePage && $mosaic.length > 0) {
              $mosaic.find("img, source, a, button, div, picture").each((_, el) => {
                const $el = $(el);
                const src = $el.attr("src");
                const dataSrc = $el.attr("data-src") || $el.attr("data-lazy") || $el.attr("data-full");
                const srcset = $el.attr("srcset") || $el.attr("data-srcset");
                const style = $el.attr("style");
                const candidates = [src, dataSrc];
                if (srcset) {
                  const bestSrcset = parseSrcsetCandidates(srcset, url);
                  if (bestSrcset.length > 0) {
                    candidates.push(bestSrcset[0].url);
                  }
                }
                if (style && style.includes("url(")) {
                  const m = style.match(/url\(['"]?([^'"]+)['"]?\)/);
                  if (m) candidates.push(m[1]);
                }
                candidates.forEach((raw) => {
                  if (!raw || typeof raw !== "string") return;
                  let absUrl = raw.trim().replace(/\\/g, "");
                  if (absUrl.startsWith("//")) absUrl = "https:" + absUrl;
                  if (!absUrl.startsWith("http")) return;
                  const promoted = promoteToHighRes(absUrl);
                  if (!isForbiddenGraphic(promoted) && !blockedAgencyPaths.has(getBaseUrlPath(promoted))) {
                    mosaicGalleryImages.push(promoted);
                  }
                });
              });
            }

            // Priority 1: Storia __NEXT_DATA__ gallery
            const storiaExtraction = extractStoriaNextDataAndPhotos({
              $,
              pageUrl: url,
              promoteToHighRes,
              isForbiddenGraphic,
              blockedAgencyPaths,
              getBaseUrlPath,
            });
            if (!nextAdData && storiaExtraction.nextAdData) {
              nextAdData = storiaExtraction.nextAdData;
            }
            const nextDataTargetImages: string[] = storiaExtraction.nextDataTargetImages;
            const isStoriaPage = url.toLowerCase().includes("storia.ro") || url.toLowerCase().includes("otodom.");

            // Priority 1B: OLX window.__PRERENDERED_STATE__ ad.photos
            const olxPhotos: string[] = [];
            if (Array.isArray(olxAd?.photos) && olxAd.photos.length > 0) {
              olxAd.photos.forEach((item: any) => {
                const candidate = typeof item === "string" ? item : (item?.link || item?.url || item?.large || item?.src);
                if (candidate && typeof candidate === "string") {
                  const promoted = promoteToHighRes(candidate);
                  if (!isForbiddenGraphic(promoted) && !blockedAgencyPaths.has(getBaseUrlPath(promoted))) {
                    olxPhotos.push(promoted);
                  }
                }
              });
            }

            // Collect JSON-LD metadata images
            const jsonLdImages: string[] = [];
            let jsonLdData: any = null;
            $("script[type='application/ld+json']").each((_, script) => {
              try {
                const content = $(script).html();
                if (content) {
                  const ld = JSON.parse(content);
                  if (!jsonLdData) jsonLdData = ld;
                  const items = Array.isArray(ld) ? ld : (ld["@graph"] ? ld["@graph"] : [ld]);
                  items.forEach((item: any) => {
                    if (item && item.image) {
                      const imgs = Array.isArray(item.image) ? item.image : [item.image];
                      imgs.forEach((img: any) => {
                        const u = typeof img === "string" ? img : (img?.url || img?.contentUrl);
                        if (u && typeof u === "string") {
                          const promoted = promoteToHighRes(u);
                          if (!isForbiddenGraphic(promoted) && !blockedAgencyPaths.has(getBaseUrlPath(promoted))) {
                            jsonLdImages.push(promoted);
                          }
                        }
                      });
                    }
                  });
                }
              } catch {}
            });

            const hasStructuredGallery =
              isImobiliarePage ||
              mosaicGalleryImages.length > 0 ||
              nextDataTargetImages.length > 0 ||
              olxPhotos.length > 0;

            // Priority 3: DOM Gallery elements
            const domGalleryImages: string[] = [];
            if (!hasStructuredGallery) {
              const unrelatedSelectors = [
                "aside", "footer", "nav", "header",
                ".recommendations", ".featured-offers", ".similar-offers", ".similar-ads",
                ".others-ads", ".suggested-offers", '[data-testid="recommendations"]',
                ".listing-related", ".related-ads", "#ad-recommendations", ".bottom-ads",
                ".other-offers", ".related-offers", ".promoted-offers", ".slider-similar",
                ".agent-card", ".agency-card", ".agency-logo", ".broker-logo", ".developer-logo",
                ".user-card", ".user-profile", ".breadcrumbs", ".search-results",
                '[data-cy="similar-ads"]', '[data-cy="recommended-ads"]',
                ".ad-carousel-similar", ".similar-listings", ".related-properties",
                ".cross-selling", ".cross-sell", ".banner", ".ad-banner", ".header-logo",
                ".site-header", ".site-footer", ".navbar", ".menu", ".sidebar", ".contact-agent-section",
                '[data-testid*="similar"]', '[data-testid*="recommend"]', '[data-testid*="promoted"]',
                '[data-cy*="similar"]', '[data-cy*="recommend"]', '[data-cy*="ad-card"]', '[data-cy*="listing"]',
                '[data-testid*="ad-card"]', '[data-testid*="listing"]',
                ".cards-container", ".slider-cards",
                '[class*="similar"]', '[class*="recommend"]', '[class*="suggested"]',
                'section:has(h2:contains("similare"))', 'section:has(h3:contains("similare"))',
                'section:has(h2:contains("recomand"))', 'section:has(h3:contains("recomand"))',
              ];
              unrelatedSelectors.forEach((selector) => {
                $(selector).remove();
              });

              const galleryContainers = $(
                '#galerie, .galerie, [data-testid="gallery"], [data-testid*="gallery"], [data-testid*="photo"], .gallery-slider, ' +
                '.image-gallery, .swiper-wrapper, .swiper-container, .property-gallery, .offer-photos, #slider-pro, .slider-for, ' +
                '.ad-gallery, [data-cy="ad-photos"], [data-cy*="photo"], .main-slider, #fotoGal, .foto-galerie, #photo-gallery, ' +
                ".slider-galerie, #anunt-galerie"
              );

              const searchScope = galleryContainers.length > 0
                ? galleryContainers.add("article[data-cy='ad-content'], [data-cy='ad-content'], .offer-view, .ad-content, #main-content, main, article")
                : $("article, main, #main-content, .offer-view, [data-cy='ad-content'], body");

              searchScope.find("img, a, picture source, [data-src], [data-lazy], [data-full], [data-lazy-src], [data-original], [data-src-full], [data-zoom], [data-image], [data-gallery-src], [data-url]").each((_, el) => {
                const $el = $(el);
                const src = $el.attr("src");
                const dataSrc = $el.attr("data-src") || $el.attr("data-lazy") || $el.attr("data-full") || $el.attr("data-lazy-src") || $el.attr("data-original") || $el.attr("data-src-full") || $el.attr("data-zoom") || $el.attr("data-image") || $el.attr("data-gallery-src") || $el.attr("data-url");
                const href = ($el.prop("tagName") === "A") ? $el.attr("href") : null;
                const srcset = $el.attr("srcset") || $el.attr("data-srcset");

                let candidates = [dataSrc, src, href];
                if (srcset) {
                  const parsedSrcset = parseSrcsetCandidates(srcset, url || "https://example.invalid");
                  if (parsedSrcset.length > 0) {
                    candidates = [parsedSrcset[0].url, ...candidates];
                  }
                }

                candidates.forEach((raw) => {
                  if (!raw || typeof raw !== "string") return;
                  let absUrl = raw.trim().replace(/\\/g, "");
                  if (absUrl.startsWith("//")) absUrl = "https:" + absUrl;
                  else if (absUrl.startsWith("/") && !absUrl.startsWith("//")) {
                    try {
                      const uObj = new URL(url);
                      absUrl = uObj.origin + absUrl;
                    } catch {}
                  }
                  if (!absUrl.startsWith("http")) return;

                  const promoted = promoteToHighRes(absUrl);
                  if (isForbiddenGraphic(promoted) || blockedAgencyPaths.has(getBaseUrlPath(promoted))) return;
                  if (socialMediaBlocked.some((s) => promoted.toLowerCase().includes(s))) return;
                  if (adKeywords.some((k) => promoted.toLowerCase().includes(k))) return;

                  const isKnownImage = imageExtensions.test(promoted) ||
                    promoted.includes("/files/") || promoted.includes("/image") || promoted.includes("/photos/") || promoted.includes("roamcdn") || promoted.includes("apollo");

                  if (isKnownImage) {
                    domGalleryImages.push(promoted);
                  }
                });
              });
            }

            // Fallback OG image if nothing found above
            const ogImages: string[] = [];
            if (!hasStructuredGallery && domGalleryImages.length === 0 && jsonLdImages.length === 0) {
              const ogImg = $('meta[property="og:image"]').attr("content") || $('meta[name="twitter:image"]').attr("content");
              if (ogImg && typeof ogImg === "string") {
                let absOg = ogImg.trim();
                if (absOg.startsWith("//")) absOg = "https:" + absOg;
                if (absOg.startsWith("http") && !isForbiddenGraphic(absOg)) {
                  ogImages.push(promoteToHighRes(absOg));
                }
              }
            }

            const rawCandidates = isImobiliarePage
              ? imobiliareGalleryImages
              : hasStructuredGallery
                ? [
                    ...nextDataTargetImages,
                    ...mosaicGalleryImages,
                    ...olxPhotos,
                    ...(isStoriaPage && nextDataTargetImages.length + mosaicGalleryImages.length <= 6 ? jsonLdImages : []),
                  ]
                : [...jsonLdImages, ...domGalleryImages, ...ogImages];

            // Deduplicate images and keep highest resolution version
            const deduplicateImages = (urls: string[]) => {
              const map = new Map<string, string>();

              const getCanonical = (u: string) => {
                const base = u.split(/[?;]/)[0];
                const lowerBase = base.toLowerCase();

                if (lowerBase.includes("roamcdn.net") || lowerBase.includes("imobiliare.ro")) {
                  return getImobiliarePhotoKey(u);
                }

                const olxMatch = base.match(/\/v1\/files\/([^/]+)/i);
                if (olxMatch) {
                  const token = olxMatch[1];
                  if (token.includes(".")) {
                    const parts = token.split(".");
                    try {
                      const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
                      if (payload.fn) return `olx-${payload.fn}`;
                    } catch {}
                    return `olx-${parts[1]}`;
                  }
                  return `olx-${token.toLowerCase()}`;
                }

                const segments = base.split("/").filter(Boolean);
                const filename = segments.pop() || base;
                const parentFolder = segments.pop() || "";

                const cleanFilename = filename
                  .replace(/_\d+x\d+(?=\.[a-z]+)/i, "")
                  .replace(/-(?:full|small|medium|thumb|large|mini|1200w|1600w|800w|400w|600w|300w|140w|200w)/gi, "");
                return `${parentFolder}-${cleanFilename}`.toLowerCase();
              };

              const getScore = (u: string) => {
                const lower = u.toLowerCase();
                if (lower.includes("roamcdn.net") || lower.includes("imobiliare.ro")) {
                  return isForbiddenGraphic(u) ? -10000 : scoreImobiliareImageResolution(u);
                }
                let score = 0;
                if (lower.includes("1200w") || lower.includes("1600w")) score += 200;
                if (lower.includes("1000x700") || lower.includes("1280x") || lower.includes("900w")) score += 100;
                if (lower.includes("/extralarge/")) score += 80;
                if (lower.includes("800x600")) score += 50;
                if (lower.includes("/large/") || lower.includes("/galerie/")) score += 40;
                if (lower.includes("/medium/")) score += 20;
                if (lower.includes("/top/")) score += 10;
                if (lower.includes("/small/") || lower.includes("/thumb/") || lower.includes("140w") || lower.includes("200w") || lower.includes("300w")) {
                  score -= 200;
                }
                if (isForbiddenGraphic(u)) score -= 10000;
                return score;
              };

              urls.forEach((u) => {
                if (isForbiddenGraphic(u) || blockedAgencyPaths.has(getBaseUrlPath(u))) return;
                const key = getCanonical(u);
                const existing = map.get(key);
                if (!existing || getScore(u) > getScore(existing)) {
                  map.set(key, u);
                }
              });

              return Array.from(map.values()).filter((u) => !isForbiddenGraphic(u));
            };

            const dedupedImages = deduplicateImages(rawCandidates)
              .filter((u) => typeof u === "string" && !u.trim().toLowerCase().startsWith("data:"))
              .slice(0, 100);
            // Overlap image watermark pre-cleaning with seller/phone extraction (OLX headless click)
            // and cap total sync budget so /api/crawl stays safely below the reverse-proxy gateway timeout.
            const remainingBeforePreCleanMs = Math.max(4000, CRAWL_TOTAL_BUDGET_MS - (Date.now() - crawlStartedAt) - 12_000);
            const preCleanSyncBudgetMs = Math.min(isStoriaPage || isImobiliarePage ? 16_000 : 12_000, remainingBeforePreCleanMs);
            const preCleanPromise = preCleanCrawlImages(dedupedImages, {
              aggressive: isStoriaPage || isOlxPage || isImobiliarePage,
              syncBudgetMs: preCleanSyncBudgetMs,
              tenantId: req.tenantContext!.tenantId,
            }).catch((preCleanErr: any) => {
              logger.warn(`preCleanCrawlImages fallback: ${preCleanErr?.message || preCleanErr}`, {
                module: "crawler",
              });
              return dedupedImages;
            });

            // Extract seller name
            let sellerName = String(
              (isOlxPage ? olxDomOwner : "") ||
              nextAdData?.owner?.name ||
              nextAdData?.contactDetails?.name ||
              olxAd?.contact?.name ||
              olxAd?.user?.name ||
              olxDomOwner ||
              olxAd?.user?.company_name ||
              ""
            ).trim();

            if (!sellerName) {
              const sellerSelectors = [
                'h4[data-testid="user-profile-user-name"]',
                '[data-testid="user-profile-user-name"]',
                '[data-testid="user-profile-link"] h4',
                '[data-testid="user-info"] h4',
                'div[class*="User-profile"] h4',
                '[data-testid*="user"] h4',
                ".css-1wv6n9s",
                '[data-testid="seller-card-name"]',
                '[data-testid="agent-name"]',
                ".css-1l5shf0",
              ];
              for (const selector of sellerSelectors) {
                const found = $(selector).first().text().trim();
                if (found) {
                  sellerName = found;
                  break;
                }
              }
            }

            if (sellerName) {
              const half = Math.floor(sellerName.length / 2);
              const firstHalf = sellerName.substring(0, half);
              const secondHalf = sellerName.substring(half);
              if (firstHalf === secondHalf && half > 1) {
                sellerName = firstHalf;
              }
            }

            // Extract Phone Number (Storia/OLX structured, revealed DOM, API, and OLX click-to-reveal)
            const isOLX = isOlxPage || url.toLowerCase().includes("olx.ro");
            const isOLXOrStoria = isOLX || isStoriaPage || url.toLowerCase().includes("storia.ro");
            const initialStructuredPhone = String(
              nextAdData?.contact?.phone ||
              nextAdData?.owner?.phones?.[0] ||
              olxAd?.contact?.phone ||
              olxAd?.phoneNumber ||
              ""
            ).trim();
            let sellerPhone =
              extractValidRoPhone(initialStructuredPhone) ||
              (isOLX ? extractPhoneFromOlxHtml(html) : null) ||
              "";
            const numericId: any = nextAdData?.id || olxAd?.id || null;

            if (isOLXOrStoria && numericId && !sellerPhone && url) {
              const baseOrigin = (isStoriaPage || url.includes("storia.ro")) ? "https://www.storia.ro" : "https://www.olx.ro";
              const phoneEndpoints = [
                `${baseOrigin}/api/v1/offers/${numericId}/phones/`,
                `${baseOrigin}/api/v1/offers/${numericId}/limited-phones/`,
              ];
              for (const phonesUrl of phoneEndpoints) {
                try {
                  const phoneRes = await safeFetchExternal(phonesUrl, {
                    headers: {
                      "User-Agent": userAgents[i % userAgents.length],
                      "Referer": url,
                      "Accept": "application/json",
                    },
                    timeout: 2500,
                    responseType: "json",
                  });
                  if (phoneRes.status === 200 && phoneRes.data && typeof phoneRes.data === "object") {
                    const dataVal = phoneRes.data.data;
                    let candidatePhone = "";
                    if (dataVal && Array.isArray(dataVal.phones) && dataVal.phones.length > 0) {
                      candidatePhone = String(dataVal.phones[0]).trim();
                    } else if (phoneRes.data.value) {
                      candidatePhone = String(phoneRes.data.value).trim();
                    } else if (Array.isArray(phoneRes.data) && phoneRes.data.length > 0) {
                      candidatePhone = String(phoneRes.data[0]).trim();
                    }
                    const validPhone = extractValidRoPhone(candidatePhone);
                    if (validPhone) {
                      sellerPhone = validPhone;
                      break;
                    }
                  }
                } catch (err: any) {
                  console.log(`Phone lookup (${phonesUrl}) warning: ${err?.message}`);
                }
              }
            }

            // OLX click-to-reveal phone fallback (bounded by remaining crawl budget so gateway never returns 502)
            if (isOLX && url && !extractValidRoPhone(sellerPhone)) {
              const remainingPhoneBudgetMs = CRAWL_TOTAL_BUDGET_MS - (Date.now() - crawlStartedAt) - 10_000;
              if (remainingPhoneBudgetMs >= 4500) {
                const scrapeTenantId =
                  (req as any)?.tenantContext?.tenantId ||
                  (typeof req.headers?.["x-tenant-id"] === "string" ? req.headers["x-tenant-id"] : undefined);
                const revealedByClick = await revealOlxPhoneByClick(url, numericId, {
                  timeoutMs: Math.min(12_000, remainingPhoneBudgetMs),
                  tenantId: scrapeTenantId,
                });
                if (revealedByClick) {
                  sellerPhone = revealedByClick;
                }
              }
            }

            const uniqueImages = await preCleanPromise;
            console.log(`Found ${dedupedImages.length} unique images (${uniqueImages.length} pre-checked & cleaned) for ${url}`);

            const text = convert(html, {
              wordwrap: 130,
              selectors: [
                { selector: "a", options: { ignoreHref: true } },
                { selector: "img", format: "skip" },
                { selector: "nav", format: "skip" },
                { selector: "footer", format: "skip" },
                { selector: "script", format: "skip" },
                { selector: "style", format: "skip" },
              ],
            });

            if (!extractValidRoPhone(sellerPhone)) {
              if (isOLX) {
                const olxDescText = typeof olxAd?.description === "string"
                  ? olxAd.description.replace(/<[^>]+>/g, " ")
                  : "";
                const descPhone = extractPhoneFromVisibleText(olxDescText);
                sellerPhone = descPhone || "";
              } else {
                const phoneCandidates: string[] = [];

                $("[data-telefon], [data-phone], a[href^='tel:']").each((_, el) => {
                  const $el = $(el);
                  const href = $el.attr("href");
                  if (href && href.startsWith("tel:")) {
                    phoneCandidates.push(href.replace("tel:", "").trim());
                  }
                  const attrTel = $el.attr("data-telefon") || $el.attr("data-phone");
                  if (attrTel) {
                    phoneCandidates.push(attrTel.trim());
                  }
                });

                const validFromAttrs = phoneCandidates
                  .map((p) => extractValidRoPhone(p))
                  .find((p): p is string => Boolean(p));

                sellerPhone = validFromAttrs || extractPhoneFromVisibleText(text) || "";
              }
            }

            const storiaChars = Array.isArray(nextAdData?.characteristics) ? nextAdData.characteristics : [];
            const getStoriaChar = (key: string) => storiaChars.find((c: any) => c?.key === key);
            const olxParams = Array.isArray(olxAd?.params) ? olxAd.params : [];
            const getOlxParam = (key: string) => olxParams.find((p: any) => p?.key === key);

            const urlLower = url.toLowerCase();
            const titleLower = title.toLowerCase();
            const urlTitleLower = `${urlLower} ${titleLower}`;
            const lowerCombo = (url + " " + title + " " + text).toLowerCase();

            // 1. Category extraction
            let categoria = "";
            const storiaAdCatName = String(nextAdData?.adCategory?.name || "").toUpperCase();
            if (storiaAdCatName === "FLAT") categoria = "Apartament";
            else if (storiaAdCatName === "HOUSE") categoria = "Casa/Vila";
            else if (storiaAdCatName === "TERRAIN") categoria = "Teren";
            else if (storiaAdCatName === "OFFICE") categoria = "Spatiu Birou";
            else if (storiaAdCatName === "COMMERCIAL_PROPERTY") categoria = "Spatiu Comercial";
            else if (storiaAdCatName === "HALL") categoria = "Spatiu Industrial";

            const olxBreadcrumbText = olxBreadcrumbs.map((b: any) => `${b?.label || ""} ${b?.href || ""}`).join(" ").toLowerCase();
            if (!categoria && olxBreadcrumbText) {
              if (olxBreadcrumbText.includes("apartament") || olxBreadcrumbText.includes("garsoniere")) categoria = "Apartament";
              else if (olxBreadcrumbText.includes("case") || olxBreadcrumbText.includes("vile")) categoria = "Casa/Vila";
              else if (olxBreadcrumbText.includes("teren")) categoria = "Teren";
              else if (olxBreadcrumbText.includes("birouri")) categoria = "Spatiu Birou";
              else if (olxBreadcrumbText.includes("spatii-comerciale") || olxBreadcrumbText.includes("comercial")) categoria = "Spatiu Comercial";
              else if (olxBreadcrumbText.includes("hale") || olxBreadcrumbText.includes("depozit") || olxBreadcrumbText.includes("industrial")) categoria = "Spatiu Industrial";
            }

            if (!categoria) {
              if (urlTitleLower.includes("garsonier") || urlTitleLower.includes("studio") || urlTitleLower.includes("apartament") || /\b\d+\s*camere\b/i.test(urlTitleLower)) {
                categoria = "Apartament";
              } else if (urlTitleLower.includes("casa") || urlTitleLower.includes("vila") || urlTitleLower.includes("duplex")) {
                categoria = "Casa/Vila";
              } else if (urlTitleLower.includes("teren")) {
                categoria = "Teren";
              } else if (urlTitleLower.includes("birou") || urlTitleLower.includes("office")) {
                categoria = "Spatiu Birou";
              } else if (urlTitleLower.includes("comercial") || urlTitleLower.includes("magazin") || urlTitleLower.includes("spatiu comercial")) {
                categoria = "Spatiu Comercial";
              } else if (urlTitleLower.includes("industrial") || urlTitleLower.includes("hala") || urlTitleLower.includes("depozit")) {
                categoria = "Spatiu Industrial";
              } else if (lowerCombo.includes("garsonier") || lowerCombo.includes("studio") || lowerCombo.includes("apartament")) {
                categoria = "Apartament";
              } else if (lowerCombo.includes("casa") || lowerCombo.includes("vila") || lowerCombo.includes("duplex")) {
                categoria = "Casa/Vila";
              } else if (lowerCombo.includes("teren")) {
                categoria = "Teren";
              } else {
                categoria = "Apartament";
              }
            }

            // 2. Price & Currency extraction
            let rawPriceNum = 0;
            let currency = "EUR";

            const storiaPriceChar = getStoriaChar("price");
            if (storiaPriceChar?.value) {
              const parsedVal = parseFloat(String(storiaPriceChar.value).replace(/[^\d.]/g, ""));
              if (!isNaN(parsedVal) && parsedVal > 0) {
                rawPriceNum = parsedVal;
                const cSym = String(storiaPriceChar.currency || "EUR").toUpperCase();
                if (cSym.includes("RON") || cSym.includes("LEI")) currency = "RON";
              }
            }

            const olxDomPrice = extractOlxDomPrice($);
            if (rawPriceNum <= 0 && olxDomPrice) {
              const parsedDomPrice = parseDomPriceString(olxDomPrice);
              if (parsedDomPrice.value > 0) {
                rawPriceNum = parsedDomPrice.value;
                currency = parsedDomPrice.currency;
              }
            }
            if (rawPriceNum <= 0 && olxAd?.price) {
              const disp = String(olxAd.price.displayValue || "");
              const regVal = Number(olxAd.price.regularPrice?.value || 0);
              const regCurr = String(olxAd.price.regularPrice?.currencyCode || olxAd.price.regularPrice?.currencySymbol || "").toUpperCase();
              if (regVal > 0) {
                rawPriceNum = regVal;
                if (regCurr.includes("RON") || regCurr.includes("LEI")) currency = "RON";
              } else if (disp) {
                const parsedDisp = parseDomPriceString(disp);
                if (parsedDisp.value > 0) {
                  rawPriceNum = parsedDisp.value;
                  currency = parsedDisp.currency;
                }
              }
            }

            if (rawPriceNum <= 0) {
              const nextPriceObj = nextAdData?.price || nextAdData?.regularPrice || nextAdData?.ad?.price || nextAdData?.advert?.price;
              if (typeof nextPriceObj === "number" && nextPriceObj > 0) {
                rawPriceNum = nextPriceObj;
              } else if (nextPriceObj && (nextPriceObj.value || nextPriceObj.regularPrice?.value)) {
                const candidate = Number(nextPriceObj.value || nextPriceObj.regularPrice?.value);
                if (!isNaN(candidate) && candidate > 0) {
                  rawPriceNum = candidate;
                  const currSym = String(nextPriceObj.currencySymbol || nextPriceObj.regularPrice?.currencySymbol || "").toUpperCase();
                  if (currSym.includes("LEI") || currSym.includes("RON")) currency = "RON";
                }
              }
            }

            if (rawPriceNum <= 0 && (jsonLdData?.offers?.price || jsonLdData?.price)) {
              const candidate = Number(jsonLdData.offers?.price || jsonLdData.price);
              if (!isNaN(candidate) && candidate > 0) {
                rawPriceNum = candidate;
                const curr = String(jsonLdData.offers?.priceCurrency || jsonLdData.priceCurrency || "").toUpperCase();
                if (curr.includes("LEI") || curr.includes("RON")) currency = "RON";
              }
            }

            if (rawPriceNum <= 0) {
              let domPriceText = "";
              const priceSelectors = [
                'strong[data-cy="adPageHeaderPrice"]',
                '[data-sentry-element="Price"]',
                '[data-testid="ad-price-container"]',
                '[data-testid="ad-price"]',
                '[data-cy="ad-price"]',
                ".price",
                ".offer-price",
                '[class*="price"]',
                '[class*="pret"]',
              ];
              for (const sel of priceSelectors) {
                const found = $(sel).first().text().trim();
                if (found && /\d/.test(found)) {
                  domPriceText = found;
                  break;
                }
              }

              const searchStr = domPriceText || title + " " + text;
              const priceRegex = /(?:pre[t\u021b]|chirie|\b)\s*[:\-–]?\s*(€|eur|euro|ron|lei)?\s*(\d[\d\s.,]{1,9})\s*(€|eur|euro|ron|lei)?\b/i;
              const pMatch = searchStr.match(priceRegex) || title.match(/(\d[\d\s.,]{1,9})\s*(€|eur|euro|ron|lei)?\b/i);
              if (pMatch) {
                const numStr = pMatch[2] || pMatch[1] || "";
                rawPriceNum = parseInt(numStr.replace(/[^0-9]/g, ""), 10) || 0;
                const currStr = (pMatch[1] || pMatch[3] || searchStr || "").toLowerCase();
                if (currStr.includes("ron") || currStr.includes("lei")) {
                  currency = "RON";
                }
              }
            }

            const isRon = currency === "RON" || currency === "LEI";
            const priceInEur = isRon ? Math.round(rawPriceNum / 4.97) : rawPriceNum;
            rawPriceNum = priceInEur;
            currency = "€";

            // 3. Transaction Type Detection (Rent vs Sale)
            const hasPerMonth = /\b(?:pe\s*lun[aă]|\/\s*lun[aă]|\/\s*month|per\s*month|lunar[aă]?)\b/i.test(title + " " + text);
            const urlHasRent = /\b(?:de-inchiriat|inchiriere|inchirieri|inchiriat|chirie|rent)\b/i.test(urlLower);
            const urlHasSale = /\b(?:de-vanzare|vanzare|vanzari|cumparare|sale)\b/i.test(urlLower);
            const titleHasRent = /\b(?:de\s+[îi]nchiriat|spre\s+[îi]nchiriere|ofer\s+spre\s+[îi]nchiriere|[îi]nchiriez|chirie|for\s+rent)\b/i.test(titleLower);
            const titleHasSale = /\b(?:de\s+v[aâ]nzare|spre\s+v[aâ]nzare|v[aâ]nd|v[aâ]nzare|for\s+sale)\b/i.test(titleLower);

            const storiaAdCatType = String(nextAdData?.adCategory?.type || "").toUpperCase();
            const structuredCat = String(nextAdData?.category?.name || "").toLowerCase() + " " + olxBreadcrumbText;
            const structuredTarget = String(nextAdData?.target?.transaction_type || nextAdData?.target?.action || "").toLowerCase();
            const structuredIsRent = storiaAdCatType === "RENT" || structuredCat.includes("inchiri") || structuredTarget.includes("rent");
            const structuredIsSale = storiaAdCatType === "SELL" || structuredCat.includes("vanza") || structuredTarget.includes("sell") || structuredTarget.includes("sale");

            let isRent = false;

            if (priceInEur >= 20000) {
              if (urlHasRent && hasPerMonth && (categoria === "Spatiu Birou" || categoria === "Spatiu Comercial" || categoria === "Spatiu Industrial")) {
                isRent = true;
              } else {
                isRent = false;
              }
            } else if (priceInEur > 0 && priceInEur <= 10000) {
              if ((categoria === "Teren" || lowerCombo.includes("garaj") || lowerCombo.includes("parcare")) && (urlHasSale || titleHasSale || structuredIsSale)) {
                isRent = false;
              } else {
                isRent = true;
              }
            } else if (priceInEur > 10000 && priceInEur < 20000) {
              isRent = urlHasRent || titleHasRent || structuredIsRent || hasPerMonth;
            } else {
              if (urlHasRent || titleHasRent || structuredIsRent || hasPerMonth) {
                isRent = true;
              } else if (urlHasSale || titleHasSale || structuredIsSale) {
                isRent = false;
              } else {
                const rentMentions = (lowerCombo.match(/\b(?:[îi]nchiriere|chirie|garan[t\u021b]ie|depozit)\b/g) || []).length;
                const saleMentions = (lowerCombo.match(/\b(?:v[aâ]nzare|credit\s+ipotecar|noua\s+cas[aă]|cadastru)\b/g) || []).length;
                isRent = rentMentions > saleMentions;
              }
            }

            const transactionType = isRent ? "Închiriere" : "Vânzare";
            console.log(`[Crawler Transaction Detection] Price: ${priceInEur} EUR -> Type: ${transactionType} (URL Rent: ${urlHasRent}, Title Rent: ${titleHasRent})`);

            const formattedPrice = rawPriceNum > 0
              ? `${rawPriceNum.toLocaleString("ro-RO")} €${transactionType === "Închiriere" ? " / lună" : ""}`
              : "N/A";

            // 4. Original Description FIRST
            let rawDescription = "";
            const olxDomDesc = extractOlxDomDescription($);
            if (isOlxPage && olxDomDesc) {
              rawDescription = olxDomDesc;
            } else if (nextAdData?.description) {
              rawDescription = convert(nextAdData.description, { wordwrap: false });
            } else if (olxAd?.description) {
              rawDescription = cleanHtmlDescriptionPreservingLines(String(olxAd.description));
            } else if (olxDomDesc) {
              rawDescription = olxDomDesc;
            } else {
              const descSelectors = [
                "div.text-background-action-primary.whitespace-pre-line",
                'div[class*="text-background-action-primary"][class*="whitespace-pre-line"]',
                '[data-cy="ad_description"]',
                '[data-testid="description-section"]',
                ".offer-description",
                "#descriere",
                ".descriptioncontent",
                ".ad-description",
              ];
              for (const sel of descSelectors) {
                const htmlDesc = $(sel).html();
                if (htmlDesc) {
                  rawDescription = convert(htmlDesc, { wordwrap: false });
                  break;
                }
              }
              if (!rawDescription) {
                rawDescription = ogDescription || "";
              }
            }
            if (rawDescription.length > 25_000) {
              rawDescription = rawDescription.slice(0, 25_000).trim();
            }

            const adOnlyText = [title, rawDescription].filter(Boolean).join("\n");
            const adOnlyLower = adOnlyText.toLowerCase();

            // 5. City & Zone
            let oras = "București";
            let rawStructuredZone = "";

            if (nextAdData?.location?.city?.name) oras = nextAdData.location.city.name;
            if (nextAdData?.location?.district?.name) rawStructuredZone = nextAdData.location.district.name;

            const storiaLocations = Array.isArray(nextAdData?.location?.reverseGeocoding?.locations)
              ? nextAdData.location.reverseGeocoding.locations
              : [];
            for (const loc of storiaLocations) {
              if (loc?.locationLevel === "city" && loc?.name) oras = loc.name;
              if ((loc?.locationLevel === "district" || loc?.locationLevel === "quarter" || loc?.locationLevel === "subdistrict") && loc?.name) {
                rawStructuredZone = loc.name;
              }
            }

            if (olxAd?.location?.cityName) oras = olxAd.location.cityName;
            if (olxAd?.location?.districtName) rawStructuredZone = olxAd.location.districtName;

            const verifiedNeighborhoodZone = resolveAreaFromAd({
              rawZone: rawStructuredZone,
              city: oras,
              title,
              description: rawDescription,
              url,
              fallbackToCity: false,
            });
            const zona = verifiedNeighborhoodZone || oras || "";

            // 6. Specs
            let suprafataUtila = "";
            let camere = "";
            let etaj = "";
            let anConstructie = "";
            let compartimentare = "";
            let sistemIncalzire: string[] = [];
            let climatizare: string[] = [];
            let mobilat = "";

            if (storiaChars.length > 0) {
              const chM = getStoriaChar("m");
              const chRooms = getStoriaChar("rooms_num");
              const chFloor = getStoriaChar("floor_no");
              const chYear = getStoriaChar("build_year");
              const chHeat = getStoriaChar("heating");
              if (chM?.value) suprafataUtila = String(chM.value).replace(/[^\d.,]/g, "").replace(",", ".");
              if (chRooms?.value) camere = String(chRooms.value).replace(/[^\d]/g, "");
              if (chFloor?.localizedValue || chFloor?.value) {
                const fv = String(chFloor.localizedValue || chFloor.value);
                etaj = fv.replace(/^floor_/i, "").replace(/^ground_floor$/i, "Parter");
              }
              if (chYear?.value) anConstructie = String(chYear.value).replace(/[^\d]/g, "");
              if (chHeat?.localizedValue || chHeat?.value) {
                const hv = String(chHeat.localizedValue || chHeat.value).toLowerCase();
                if (hv.includes("urban") || hv.includes("termoficare")) sistemIncalzire = ["Termoficare"];
                else if (hv.includes("bloc") || hv.includes("imobil")) sistemIncalzire = ["Centrala imobil"];
                else if (hv.includes("proprie") || hv.includes("central")) sistemIncalzire = ["Centrala proprie"];
              }
            }

            if (olxDomParams.hasContainer) {
              if (!suprafataUtila && olxDomParams.suprafataUtila) suprafataUtila = olxDomParams.suprafataUtila;
              if (!anConstructie && olxDomParams.anConstructie) anConstructie = olxDomParams.anConstructie;
              if (!etaj && olxDomParams.etaj) etaj = olxDomParams.etaj;
              if (olxDomParams.compartimentare) compartimentare = olxDomParams.compartimentare;
              if (!camere && olxDomParams.camere) camere = olxDomParams.camere;
            }

            if (olxParams.length > 0) {
              const pm = getOlxParam("m");
              const pr = getOlxParam("rooms");
              const pf = getOlxParam("floor") || getOlxParam("floor_select");
              const py = getOlxParam("constructie");
              const pc = getOlxParam("compartimentare");
              const pfu = getOlxParam("furnishing");
              if (!suprafataUtila && pm?.value) suprafataUtila = String(pm.value).replace(/[^\d.,]/g, "").replace(",", ".");
              if (!camere && pr?.value) {
                const rv = String(pr.value).toLowerCase();
                if (rv.includes("garsonier")) camere = "1";
                else camere = rv.replace(/[^\d]/g, "") || camere;
              }
              if (!etaj && pf?.value) {
                const fv = String(pf.value).replace(/^etaj_/i, "").trim();
                etaj = /^\d+$/.test(fv) ? `Etaj ${fv}` : fv;
              }
              if (!anConstructie && py?.value) {
                const rawYearVal = String(py.value).trim();
                if (/1977|1990|2000/.test(rawYearVal)) {
                  anConstructie = rawYearVal;
                } else {
                  const ym = rawYearVal.match(/\d{4}/);
                  if (ym) anConstructie = ym[0];
                }
              }
              if (pc?.value) {
                const cv = String(pc.value).toLowerCase();
                if (cv.includes("semidecomandat")) compartimentare = "Semidecomandat";
                else if (cv.includes("nedecomandat")) compartimentare = "Nedecomandat";
                else if (cv.includes("circular")) compartimentare = "Circular";
                else if (cv.includes("decomandat")) compartimentare = "Decomandat";
              }
              if (pfu?.value) {
                const fv = String(pfu.value).toLowerCase();
                if (fv.includes("nemobilat")) mobilat = "Nemobilat";
                else if (fv.includes("partial")) mobilat = "Partial";
                else if (fv.includes("mobilat")) mobilat = "Complet";
              }
            }

            if (Array.isArray(nextAdData?.parameters)) {
              for (const p of nextAdData.parameters) {
                if (!suprafataUtila && p.key === "m") suprafataUtila = String(p.value || "");
                if (!camere && p.key === "rooms_num") camere = String(p.value || "");
                if (!etaj && p.key === "floor_select") etaj = String(p.value || "");
                if (!anConstructie && p.key === "build_year") anConstructie = String(p.value || "");
                if (!mobilat && p.key === "furniture" && p.value) mobilat = String(p.value);
              }
            }

            if (!suprafataUtila) {
              const sMatch = adOnlyText.match(/(?:suprafa[t\u021b\u0163]?[a\u0103]?\s*util[a\u0103]?|s\s*util[a\u0103]?|utila)\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)\s*(?:mp|m2|m\u00b2)/i);
              if (sMatch) suprafataUtila = sMatch[1].replace(",", ".");
            }
            if (!camere) {
              const cMatch = adOnlyText.match(/(?:num[a\u0103]r\s*camere|nr\.?\s*camere)\s*[:\-–]?\s*(\d+)/i) || adOnlyText.match(/\b(\d+)\s*camere\b/i);
              if (cMatch) camere = cMatch[1];
              else if (adOnlyLower.includes("garsonier") || adOnlyLower.includes("studio")) camere = "1";
            }
            if (!etaj) {
              const eMatch = adOnlyText.match(/(?:etaj|etajul)\s*[:\-–]?\s*(parter|demisol|mansarda|\d+\/\d+|\d+)/i);
              if (eMatch) etaj = eMatch[1];
            }
            if (!anConstructie) {
              const aMatch = adOnlyText.match(/(?:an\s*construc[t\u021b]ie|construit\s*[îi]n|an\s*bloc)\s*[:\-–]?\s*(\d{4})/i);
              if (aMatch) anConstructie = aMatch[1];
            }

            let balcoane = "";
            if (Array.isArray(nextAdData?.parameters)) {
              for (const p of nextAdData.parameters) {
                if (p.key === "balconies_num" || p.key === "balcony" || p.key === "balcoane") balcoane = String(p.value || "");
              }
            }
            if (!balcoane) {
              const bMatch = adOnlyText.match(/(\d+)\s*balco?ane?/i);
              if (bMatch) balcoane = bMatch[1];
            }

            const parsedUtila = parseFloat(suprafataUtila);
            const mult = (categoria === "Apartament" || categoria === "Casa/Vila") ? 1.2 : 1.1;
            const suprafataConstruita = Number.isFinite(parsedUtila) && parsedUtila > 0
              ? Math.round(parsedUtila * mult).toString()
              : "";

            if (sistemIncalzire.length === 0) {
              if (adOnlyLower.includes("centrala proprie") || adOnlyLower.includes("centrală proprie")) {
                sistemIncalzire = ["Centrala proprie"];
              } else if (adOnlyLower.includes("centrala de bloc") || adOnlyLower.includes("centrală de bloc") || adOnlyLower.includes("centrala imobil") || adOnlyLower.includes("centrală imobil")) {
                sistemIncalzire = ["Centrala imobil"];
              } else if (adOnlyLower.includes("termoficare") || adOnlyLower.includes("centralizat") || adOnlyLower.includes("radet")) {
                sistemIncalzire = ["Termoficare"];
              }
            }

            if (adOnlyLower.includes("aer conditionat") || adOnlyLower.includes("aer condiționat") || adOnlyLower.includes("climatizare")) {
              climatizare = ["Aer conditionat"];
            }

            if (!compartimentare) {
              if (adOnlyLower.includes("semidecomandat")) compartimentare = "Semidecomandat";
              else if (adOnlyLower.includes("open space") || adOnlyLower.includes("openspace")) compartimentare = "Open space";
              else if (adOnlyLower.includes("circular")) compartimentare = "Circular";
              else if (adOnlyLower.includes("nedecomandat")) compartimentare = "Nedecomandat";
              else if (adOnlyLower.includes("decomandat")) compartimentare = "Decomandat";
            }

            if (!mobilat) {
              if (adOnlyLower.includes("nemobilat")) mobilat = "Nemobilat";
              else if (adOnlyLower.includes("partial mobilat") || adOnlyLower.includes("parțial mobilat")) mobilat = "Partial";
              else if (adOnlyLower.includes("complet mobilat") || adOnlyLower.includes("mobilat complet") || adOnlyLower.includes("mobilat si utilat") || adOnlyLower.includes("mobilat și utilat")) mobilat = "Complet";
            }

            const automationSource = {
              transactionType,
              categoria,
              camere,
              suprafataUtila,
              suprafataConstruita,
              etaj,
              zona: verifiedNeighborhoodZone,
              oras,
              compartimentare,
              sistemIncalzire: Array.isArray(sistemIncalzire) ? sistemIncalzire.join(", ") : sistemIncalzire,
              mobilat,
              balcoane,
              rawTitle: title,
              rawText: rawDescription,
            };
            const originalTitle = title;
            const originalDescription = rawDescription;

            // 7. Full baseline CRM Data object
            const crmData = {
              detaliiGenerale: {
                stadiu: "Activ - Hot",
                tranzactie: transactionType,
                categoria: categoria,
                proprietar: sellerName || "Nespecificat",
                contacteAditionale: sellerPhone || "Nespecificat",
                ansambluRezidential: "",
                localizare: {
                  oras: oras,
                  zona: verifiedNeighborhoodZone ? [verifiedNeighborhoodZone] : (zona ? [zona] : []),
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
                  compartimentare: compartimentare,
                  confort: "1",
                  destinatie: "Rezidential",
                  camere: String(camere || ""),
                  bucatarii: "1",
                  dormitoare: camere ? String(Math.max(1, parseInt(camere, 10) - 1 || 1)) : "",
                  bai: "1",
                  balcoane: balcoane || "0",
                  terase: "0",
                  etaj: String(etaj || ""),
                  orientare: "",
                  parcari: "0",
                  garaje: "0",
                  checkList: [],
                },
                suprafete: {
                  utila: String(suprafataUtila || ""),
                  amprenta: "",
                  construita: suprafataConstruita,
                  utilaTotala: String(suprafataUtila || ""),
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
                  anConstructie: String(anConstructie || ""),
                  anRenovare: "",
                  inaltime: "",
                },
                energetica: {
                  clasa: "",
                  consumAnual: "",
                  emisiiCO2: "",
                  consumRegenerabile: "",
                },
              },
              utilitati: {
                general: ["Curent", "Apa", "Canalizare", "Gaz"],
                sistemIncalzire: sistemIncalzire,
                climatizare: climatizare,
                finisaje: {
                  stare: ["Buna"],
                  izolatii: ["Exterior"],
                  pereti: ["Vopsea lavabila", "Faianta"],
                  podele: ["Parchet", "Gresie"],
                  ferestre: ["PVC"],
                  jaluzele: [],
                  rulouri: [],
                  usaIntrare: ["Metal"],
                  usiInterior: ["Lemn"],
                  acoperis: [],
                },
                dotari: {
                  mobilat: mobilat,
                  spatiiAditionale: [],
                  bucatarie: ["Mobilata", "Utilata"],
                  contorizare: ["Apometre", "Contor curent electric", "Contor gaz"],
                  electrocasnice: ["Frigider", "Masina de spalat rufe", "Aragaz"],
                  imobil: ["Interfon"],
                  diverse: [],
                  servicii: [],
                  amenajareStrazi: ["Asfaltate", "Iluminat stradal"],
                  priveliste: ["Spre oras"],
                },
              },
              pret: {
                detalii: {
                  pret: formattedPrice,
                  moneda: currency,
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
                contract: {
                  tip: "Intermediere",
                  semnat: "Nu",
                  nr: "",
                  dataSemnare: "",
                  dataExpirare: "",
                },
              },
              descriere: {
                titlu: originalTitle,
                continut: originalDescription,
                disponibilitate: "Imediat",
                video: "",
                turVirtual: "",
              },
              imagini: {
                living: [],
                bucatarie: [],
                camera: [],
                baie: [],
                alteSpatii: uniqueImages.map((img) => ({ original: img })),
              },
            };

            const defaultCommission = transactionType === "Închiriere" ? "50%+TVA" : "";

            const summaryCamere = camere && camere !== "-" ? `${camere} camere` : "";
            const summarySuprafata = suprafataUtila ? `${suprafataUtila} mp utili` : "";
            const summaryComp = compartimentare || "decomandat";
            const summaryEtaj = etaj ? (etaj.toLowerCase().startsWith("etaj") || etaj.toLowerCase() === "parter" || etaj.toLowerCase() === "demisol" ? `la ${etaj.toLowerCase()}` : `la etajul ${etaj}`) : "";
            const summaryAn = anConstructie ? `într-un bloc din ${anConstructie}` : "";
            const summarySpecs = [summaryCamere, summarySuprafata].filter(Boolean).join(", ") || "spațiu generos";
            let summaryText = `Proprietate cu ${summarySpecs}, compartimentată ${summaryComp.toLowerCase()}${summaryEtaj ? `, situată ${summaryEtaj}` : ""}${summaryAn ? ` ${summaryAn}` : ""}, în stare bună, poziționată în zona ${zona || oras}, cu acces facil la mijloace de transport și facilități urbane.`.trim();
            if (summaryText.length > 512) {
              summaryText = summaryText.substring(0, 508).replace(/\s+[^\s]*$/, "") + "...";
            }

            const presentationSections = {
              introducere: {
                summary: summaryText,
              },
              configuratie: {
                "Suprafață utilă": suprafataUtila || "-",
                "Compartimentare": compartimentare || "Decomandat",
                "Etaj": etaj || "-",
                "An construcție": anConstructie || "-",
                "Număr camere": camere ? String(camere) : "-",
                "Număr băi": "1",
                "Balcoane": balcoane || "-",
                "Stare": "Buna",
              },
              finisaje: {
                "Living": "vopsea lavabilă, parchet",
                "Camera 1": "vopsea lavabilă, parchet",
                "Camera 2": "vopsea lavabilă, parchet",
                "Camera 3": "vopsea lavabilă, parchet",
                "Camera 4": "vopsea lavabilă, parchet",
                "Bucătărie": "vopsea lavabilă, faianță și gresie",
                "Baie 1": "faianță și gresie",
                "Baie 2": "faianță și gresie",
                "Baie 3": "faianță și gresie",
                "Baie 4": "faianță și gresie",
                "Hol": "vopsea lavabilă, parchet",
              },
              mobilare: {
                "Living": "canapea, măsuță cafea, comodă",
                "Camera 1": "pat, noptiere, dulap",
                "Camera 2": "pat, noptiere, dulap",
                "Camera 3": "pat, noptiere, dulap",
                "Camera 4": "pat, noptiere, dulap",
                "Bucătărie": "mobilă de bucatarie premium",
                "Baie 1": "obiecte sanitare premium",
                "Baie 2": "obiecte sanitare premium",
                "Baie 3": "obiecte sanitare premium",
                "Baie 4": "obiecte sanitare premium",
                "Hol": "cuier, pantofar",
              },
              dotari: {
                "Living": "aer condiționat, smart TV",
                "Camera 1": "-",
                "Camera 2": "-",
                "Camera 3": "-",
                "Camera 4": "-",
                "Bucătărie": "frigider, plită, cuptor, hotă",
                "Baie 1": "-",
                "Baie 2": "-",
                "Hol": "interfon",
                "Altele": "-",
              },
              bloc: {
                "Acces": "Tag magnetic, interfon",
                "Spații": "-",
                "Dotări": "Lift, supraveghere video",
                "Servicii": "Administrație, curățenie spații comune",
              },
              imprejurimi: {
                "Educație": "Grădinițe de stat și private, școli gimnaziale, licee în apropiere",
                "Comerț": "Numeroase magazine de proximitate.",
                "Benzinării": "Multiple statii de alimentare.",
                "Sănătate": "Diverse farmacii.",
                "Relaxare": "Spatii verzi in apropiere.",
                "Divertisment": "Restaurante, baruri si cafenele in zona.",
                "Obiective": "Diverse puncte de atracie din sector.",
              },
              transport: {
                "Metrou": "Stație de metrou în proximitate",
                "Tramvai": "Linii tramvai în zonă",
                "Troleibuz": "Linii troleibuz în apropiere",
                "Autobuz": "Multiple linii STB în apropiere",
              },
              parcare: {
                "Parcare": "Publica in zona",
              },
              acte: transactionType === "Închiriere" ? {
                "Condiții contractuale": "12 luni",
                "Avans": "1 luna",
                "Garanție": "1 luna",
              } : {
                "Situație juridică": "Fara probleme",
                "Disponibilitate": "Imediată",
                "Finanțare": "Credit bancar / fonduri proprii",
              },
              tranzactie: {
                "Preț": formattedPrice,
                "TVA": "Scutit de TVA / conform legislației în vigoare",
                "Comision": defaultCommission || "-",
              },
            };

            const listingDetails = extractListingDetails(html, url);
            let finalPrice = (formattedPrice && formattedPrice !== "N/A") ? formattedPrice : (listingDetails.price || "N/A");
            if (finalPrice && finalPrice !== "N/A") {
              const fpLower = finalPrice.toLowerCase();
              if (fpLower.includes("ron") || fpLower.includes("lei")) {
                const digits = parseFloat(finalPrice.replace(/[^0-9.,]/g, "").replace(",", "."));
                if (!isNaN(digits) && digits > 0) {
                  const inEur = Math.round(digits / 4.97);
                  const hasLuna = /\/(?:lun[aă]|luni|month)\b/i.test(finalPrice) || transactionType === "Închiriere";
                  finalPrice = `${inEur.toLocaleString("ro-RO")} €${hasLuna ? " / lună" : ""}`;
                }
              }
            }
            crmData.pret.detalii.pret = finalPrice;
            crmData.pret.detalii.moneda = "€";
            presentationSections.tranzactie["Preț"] = finalPrice;
            const finalPhone =
              (sellerPhone && sellerPhone !== "Nespecificat" ? sellerPhone : null) ||
              extractValidRoPhone(listingDetails.phone_number) ||
              "Nespecificat";
            if (finalPhone !== "Nespecificat" && crmData?.detaliiGenerale) {
              crmData.detaliiGenerale.contacteAditionale = finalPhone;
            }
            const finalOwner = (sellerName && sellerName !== "Nespecificat") ? sellerName : (listingDetails.owner_name || "Nespecificat");

            const publishedAtIso =
              olxDomPostedAt.isoDate ||
              olxAd?.createdTime ||
              olxAd?.lastRefreshTime ||
              null;
            const publishedAtLabel = olxDomPostedAt.cleanLabel || "";

            let finalImages: string[] = uniqueImages.map((u: string) =>
              u.startsWith("http") && !u.includes("/api/proxy-image")
                ? `/api/proxy-image?url=${encodeURIComponent(u)}`
                : u
            );
            let originalImageSources: Record<string, string> = {};
            const remainingMirrorBudgetMs = CRAWL_TOTAL_BUDGET_MS - (Date.now() - crawlStartedAt);
            if (req.body?.skipMediaMirror !== true && uniqueImages.length > 0 && remainingMirrorBudgetMs >= 3500) {
              try {
                const mirrored = await mirrorExternalImagesToStorage({
                  urls: uniqueImages,
                  tenantId: crawlTenantId,
                  propertyId:
                    typeof req.body?.propertyId === "string" ? req.body.propertyId : undefined,
                  sourceUrl: url,
                  uploadedByUserId:
                    req.authUser?.uid || req.tenantContext?.userId || "system:crawl-mirror",
                  maxImages: 40,
                  concurrency: 4,
                  timeoutMs: 6500,
                  totalBudgetMs: Math.min(14_000, remainingMirrorBudgetMs),
                });
                if (mirrored.images.length > 0) {
                  finalImages = mirrored.images;
                  originalImageSources = mirrored.reverseExternalUrlMap || {};
                  remapCrmDataImages(crmData, mirrored.urlMap);
                }
              } catch (mirrorErr: any) {
                logger.warn(
                  `Crawl Cloud Storage media mirror skipped: ${mirrorErr?.message || mirrorErr}`,
                  { module: "media" }
                );
              }
            }

            const crawlResponsePayload = {
              sourceUrl: url || "",
              title: originalTitle,
              originalTitle: originalTitle,
              price: finalPrice,
              zone: zona,
              oras: oras,
              ownerName: finalOwner,
              ownerPhone: finalPhone,
              transactionType: transactionType,
              categoria: categoria,
              description: originalDescription,
              publishedAt: publishedAtIso,
              publishedAtLabel: publishedAtLabel,
              sellerType: olxDomParams.sellerType || (isOlxPage ? "Persoana fizica" : ""),
              specs: {
                utila: suprafataUtila || "",
                construita: suprafataConstruita,
                camere: camere,
                etaj: etaj,
                an: anConstructie,
                compartimentare: compartimentare,
                sistemIncalzire: sistemIncalzire,
                mobilat: mobilat,
              },
              images: finalImages,
              coverImage: finalImages.length > 0 ? finalImages[0] : null,
              originalImageSources,
              crmData: crmData,
              presentationSections: presentationSections,
              automationSource: automationSource,
              text: text.substring(0, 8000),
            };
            if (crawlCacheKey) {
              setCachedCrawlResult(crawlCacheKey, crawlResponsePayload);
            }
            res.json(crawlResponsePayload);
            return; // Success!
          } catch (error: any) {
            logger.warn(`Crawl attempt ${i + 1} failed: ${error?.message || "Unknown error"}`, {
              module: "crawler",
              meta: { attempt: i + 1 },
            });
            lastError = error;
          }
        }

        const upstreamMessage =
          lastUpstreamStatus === 403 || lastUpstreamStatus === 429 || lastUpstreamStatus === 503
            ? `Site-ul extern a blocat accesul automat (HTTP ${lastUpstreamStatus} — protecție anti-bot). Verificați link-ul sau reîncercați.`
            : lastUpstreamStatus && lastUpstreamStatus >= 400
            ? `Anunțul nu a putut fi accesat pe site-ul extern (HTTP ${lastUpstreamStatus}).`
            : `Nu s-a putut accesa URL-ul extern: ${lastError?.message || "Eroare de conexiune"}`;

        res.status(422).json({
          error: upstreamMessage,
          code: lastUpstreamStatus ? "UPSTREAM_ACCESS_BLOCKED" : "UPSTREAM_CONNECTION_ERROR",
          upstreamStatus: lastUpstreamStatus,
          details: lastError?.response?.data && typeof lastError.response.data === "string" ? lastError.response.data.substring(0, 500) : null,
        });
      }
    );
  } catch (workerErr: any) {
    if (!res.headersSent) {
      return res.status(workerErr?.statusCode || 503).json({
        error: workerErr?.message || "Worker-ul de scraping este temporar ocupat sau izolat.",
        code: workerErr?.code || "WORKLOAD_ISOLATED",
      });
    }
  }
}

/**
 * Basic crawl for initial lead entry (`POST /api/crawl-basic`).
 */
export async function handleCrawlBasic(req: Request, res: Response, _next: NextFunction) {
  const { url } = req.body;
  if (!url || typeof url !== "string") return res.status(400).json({ error: "URL is required" });

  try {
    await validateSafeExternalUrl(url);
  } catch (ssrfErr: any) {
    return res.status(400).json({ error: ssrfErr?.message || "URL invalid sau blocat de politica SSRF." });
  }

  try {
    QuotaService.consumeQuota(req.tenantContext!.tenantId, "ai_requests", 1);
  } catch (quotaErr: any) {
    return res.status(quotaErr?.statusCode || 429).json({ error: quotaErr?.message || "Cota lunară a fost atinsă." });
  }

  try {
    await HeavyWorkloadOrchestrator.runJob(
      {
        pool: "scrape",
        tenantId: req.tenantContext!.tenantId,
        operation: "api_crawl_basic",
      },
      async () => {
        const userAgents = [
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0",
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Safari/605.1.15",
        ];

        let lastError: any = null;
        let lastUpstreamStatus: number | null = null;
        for (let i = 0; i < userAgents.length; i++) {
          try {
            const response = await safeFetchExternal(url, {
              headers: {
                "User-Agent": userAgents[i % userAgents.length],
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "ro-RO,ro;q=0.9,en-US;q=0.8,en;q=0.7",
                "Referer": "https://www.google.ro/",
              },
              timeout: 8000,
              responseType: "text",
            });

            if (response.status === 403 || response.status === 429 || response.status === 502 || response.status === 503 || response.status === 504) {
              lastUpstreamStatus = response.status;
              lastError = new Error(`Site returned ${response.status}`);
              if (i < userAgents.length - 1) {
                await new Promise((r) => setTimeout(r, 600));
                continue;
              }
              break;
            }

            if (response.status >= 400) {
              lastUpstreamStatus = response.status;
              lastError = new Error(`HTTP Error ${response.status}`);
              break;
            }

            const html = typeof response.data === "string" ? response.data : String(response.data || "");
            if (isBotChallengePage(html)) {
              lastUpstreamStatus = 403;
              lastError = new Error("Pagina returnată este o verificare anti-bot / Cookie check.");
              if (i < userAgents.length - 1) {
                await new Promise((r) => setTimeout(r, 600));
                continue;
              }
              break;
            }
            const $ = cheerio.load(html);
            const title = extractOlxDomTitle($) || $("title").text() || "";
            const text = convert(html, {
              wordwrap: 130,
              selectors: [
                { selector: "a", options: { ignoreHref: true } },
                { selector: "img", format: "skip" },
                { selector: "nav", format: "skip" },
                { selector: "footer", format: "skip" },
                { selector: "script", format: "skip" },
                { selector: "style", format: "skip" },
              ],
            });

            res.json({ title, text: text.substring(0, 10000) });
            return;
          } catch (error: any) {
            logger.warn(`Basic crawl attempt ${i + 1} failed: ${error?.message || "Unknown error"}`, {
              module: "crawler",
              meta: { attempt: i + 1 },
            });
            lastError = error;
          }
        }

        const basicErrMessage =
          lastUpstreamStatus === 403 || lastUpstreamStatus === 429 || lastUpstreamStatus === 503
            ? `Site-ul extern a blocat accesul automat (HTTP ${lastUpstreamStatus} — protecție anti-bot).`
            : lastUpstreamStatus && lastUpstreamStatus >= 400
            ? `Pagina externă a returnat HTTP ${lastUpstreamStatus}.`
            : `Basic crawl failed: ${lastError?.message || "Unknown error"}`;

        res.status(422).json({
          error: basicErrMessage,
          code: lastUpstreamStatus ? "UPSTREAM_ACCESS_BLOCKED" : "UPSTREAM_CONNECTION_ERROR",
          upstreamStatus: lastUpstreamStatus,
        });
      }
    );
  } catch (workerErr: any) {
    if (!res.headersSent) {
      return res.status(workerErr?.statusCode || 503).json({
        error: workerErr?.message || "Worker-ul de scraping este temporar ocupat sau izolat.",
        code: workerErr?.code || "WORKLOAD_ISOLATED",
      });
    }
  }
}
