import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { Request, Response } from "express";
import { DailyQuotaTracker } from "../monitoring/svc_daily-quota-tracker";
import {
  applyPublicImageProtections,
  getPersistedProtectedPublicImage,
  verifyPublicImageToken,
} from "../security/sec_public-media";
import { parseThumbnailWidth, shouldServeWebp } from "../utils/img_thumbnail";
import { CACHE_CONTROL_PUBLIC_IMMUTABLE } from "../media/svc_media-pipeline";
import {
  formatOpenGraphDescription,
  resolvePublicDisplayTitle,
  resolvePublicFirstImageUrl,
} from "../../src/utils/publicContentUtils";
import { isFirestoreQuotaError } from "../../src/core/cache/svc_public-property-cache";
import {
  buildPublicPropertyPayload,
  createPublicShareImageHelpers,
  fetchPropertyByIdCached,
  fetchSimilarPublicPropertiesRaw,
  resolvePublicNeighborhoodCenterIfMissing,
  resolvePublicShareTenantId,
} from "./svc_public-share-data";
import { enrichPublicPropertyMapEditorLayers } from "./svc_public-map-layers";

export interface PublicShareRoutesDeps {
  uploadsDir: string;
  serverDir: string;
  isProduction: boolean;
  ensureVite: () => Promise<any>;
  getEffectiveIndexPath: () => { path: string; isDist: boolean };
  getBaseUrl: (req: Request) => string;
}

/**
 * Creates Express route handlers for public property sharing:
 * - GET /api/public-property/:id
 * - GET /api/public-image
 * - GET /api/og-image/:id(/:version.jpg)
 * - GET /share/:id & /p/:id (OpenGraph SSR + initial payload prefetch)
 */
export function createPublicShareHandlers(deps: PublicShareRoutesDeps) {
  const {
    uploadsDir,
    serverDir,
    isProduction,
    ensureVite,
    getEffectiveIndexPath,
    getBaseUrl,
  } = deps;

  const {
    resolvePublicImageRawBuffer,
    warmPublicShareMosaicImages,
    getOrBuildOgImageBuffer,
  } = createPublicShareImageHelpers(uploadsDir);

  function serveDefaultOgBanner(res: Response) {
    const defaultPaths = [
      path.resolve("./public/og-default.jpg"),
      path.join(serverDir, "public", "og-default.jpg"),
      path.resolve("./dist/og-default.jpg"),
      path.join(serverDir, "og-default.jpg"),
    ];
    for (const p of defaultPaths) {
      if (fs.existsSync(p)) {
        const buf = fs.readFileSync(p);
        res.setHeader("Content-Type", "image/jpeg");
        res.setHeader("Content-Length", String(buf.length));
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "public, max-age=60, s-maxage=60");
        return res.send(buf);
      }
    }
    return res.status(404).send("Default OG banner not found");
  }

  const handlePublicProperty = async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      if (!id) return res.status(400).json({ error: "Property ID required" });

      const preferredTenantId = resolvePublicShareTenantId(req);
      const bypassCache = req.query.fresh === "1";
      const property = await fetchPropertyByIdCached(id, preferredTenantId, { bypassCache });
      if (!property) {
        return res.status(404).json({ error: "Property not found" });
      }

      const similarRaw = await fetchSimilarPublicPropertiesRaw(property, preferredTenantId || undefined);
      const { payload, propCode, mosaicSources } = buildPublicPropertyPayload(
        property,
        id,
        req,
        preferredTenantId || undefined,
        similarRaw
      );
      await resolvePublicNeighborhoodCenterIfMissing(payload);
      await enrichPublicPropertyMapEditorLayers(payload);
      warmPublicShareMosaicImages(propCode, mosaicSources);

      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
      res.setHeader("X-Robots-Tag", "noindex, noimageindex, noarchive");
      return res.json(payload);
    } catch (e: any) {
      if (isFirestoreQuotaError(e)) {
        return res.status(503).json({
          code: "FIRESTORE_QUOTA_EXCEEDED",
          error:
            e?.message ||
            "Serviciul de date este temporar indisponibil (limită zilnică atinsă). Te rugăm să încerci din nou mai târziu.",
        });
      }
      if (e.response && (e.response.status === 404 || e.response.status === 403)) {
        return res.status(404).json({ error: "Property not found or requires server credentials" });
      }
      console.error("[Server] /api/public-property/:id error:", e.message || e);
      return res.status(500).json({ error: "Failed to fetch public property" });
    }
  };

  const handlePublicImage = async (req: Request, res: Response) => {
    const token = typeof req.query.token === "string" ? req.query.token : "";
    const secFetchSite = String(req.headers["sec-fetch-site"] || "").toLowerCase();
    const secFetchDest = String(req.headers["sec-fetch-dest"] || "").toLowerCase();
    const customPublicHeader = req.headers["x-brokr-public-view"];

    if (
      customPublicHeader !== "1" ||
      secFetchSite === "cross-site" ||
      secFetchDest === "document"
    ) {
      return res.status(403).json({ error: "Acces direct interzis pentru imaginile protejate." });
    }

    const verified = verifyPublicImageToken(token);
    if (!verified.valid && "reason" in verified) {
      return res.status(verified.status).json({ error: verified.reason });
    }
    if (!("payload" in verified)) {
      return res.status(403).json({ error: "Invalid image token" });
    }

    const targetWidth = parseThumbnailWidth(req.query.w);
    const preferWebp = shouldServeWebp(req.headers.accept, req.query.format);

    const cachedProtected = await getPersistedProtectedPublicImage({
      cacheKey: verified.payload.u,
      propertyCode: verified.payload.p || "BROKR",
      maxWidth: targetWidth,
      preferWebp,
    });
    if (cachedProtected) {
      res.setHeader("Content-Type", cachedProtected.mimeType);
      res.setHeader("Content-Length", String(cachedProtected.buffer.length));
      res.setHeader("Vary", "Accept");
      res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
      res.setHeader("X-Robots-Tag", "noindex, noimageindex");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      res.setHeader("X-Media-Storage-Hit", cachedProtected.fromStorage ? "HIT" : "MEM");
      DailyQuotaTracker.recordMediaEgress(cachedProtected.buffer.length);
      return res.send(cachedProtected.buffer);
    }

    try {
      const rawBuffer = await resolvePublicImageRawBuffer(verified.payload.u);
      if (!rawBuffer || rawBuffer.length === 0) {
        return res.status(404).json({ error: "Image not found" });
      }

      const protectedImg = await applyPublicImageProtections(rawBuffer, {
        cacheKey: verified.payload.u,
        propertyCode: verified.payload.p || "BROKR",
        viewerStamp: verified.payload.st || "PUBLIC",
        maxWidth: targetWidth,
        preferWebp,
        skipPersistedLookup: true,
      });

      res.setHeader("Content-Type", protectedImg.mimeType);
      res.setHeader("Content-Length", String(protectedImg.buffer.length));
      res.setHeader("Vary", "Accept");
      res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
      res.setHeader("X-Robots-Tag", "noindex, noimageindex");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      DailyQuotaTracker.recordMediaEgress(protectedImg.buffer.length);
      return res.send(protectedImg.buffer);
    } catch (err: any) {
      console.warn("[Server] /api/public-image error:", err?.message || err);
      const status =
        err?.statusCode === 400 || err?.statusCode === 404 || err?.statusCode === 403
          ? err.statusCode
          : 502;
      return res.status(status).json({
        error:
          status === 404
            ? "Image not found"
            : status === 400
              ? err?.message || "Invalid image URL"
              : "Failed to serve protected public image",
      });
    }
  };

  const handleOgImage = async (req: Request, res: Response) => {
    const id = String(req.params.id || "")
      .replace(/\.(jpg|jpeg|png|webp)$/i, "")
      .trim();
    if (!id) {
      return serveDefaultOgBanner(res);
    }

    const rawVersion =
      (typeof req.params.version === "string" ? req.params.version : "") ||
      (typeof req.query.v === "string" ? req.query.v : "");
    const versionKey = rawVersion
      .replace(/\.(jpg|jpeg|png|webp)$/i, "")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 32);

    const preferredTenantId = resolvePublicShareTenantId(req);
    const result = await getOrBuildOgImageBuffer({
      id,
      preferredTenantId,
      versionKey,
    });

    if (!result || !result.buffer || result.buffer.length === 0) {
      return serveDefaultOgBanner(res);
    }

    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Content-Length", String(result.buffer.length));
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-OG-Storage-Cache", result.fromStorage ? "HIT" : "MISS");
    res.setHeader(
      "Cache-Control",
      versionKey ? CACHE_CONTROL_PUBLIC_IMMUTABLE : "public, max-age=3600, s-maxage=3600"
    );
    return res.send(result.buffer);
  };

  const handleSharePage = async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const indexInfo = getEffectiveIndexPath();

      if (!id) {
        if (!fs.existsSync(indexInfo.path)) {
          return res.status(404).send("Not found");
        }
        return res.sendFile(indexInfo.path);
      }

      const ua = String(req.headers["user-agent"] || "").toLowerCase();
      const isLinkPreviewBot =
        /whatsapp|facebookexternalhit|facebot|telegrambot|twitterbot|linkedinbot|slackbot|discordbot|skypeuripreview|applebot|imessage|viber|pinterest|googlebot|bingbot|crawler|preview/i.test(
          ua
        );

      const preferredTenantId = resolvePublicShareTenantId(req);
      const property = await fetchPropertyByIdCached(id, preferredTenantId, {
        bypassCache: req.query.fresh === "1",
      });

      const title = resolvePublicDisplayTitle(property, "Proprietate Imobiliară • brokr.");
      const description = formatOpenGraphDescription(
        property,
        "Proprietate imobiliară prezentată de brokr."
      );

      const baseUrl = getBaseUrl(req);
      const encodedId = encodeURIComponent(id);
      const shareUrl = `${baseUrl}${req.path}`;
      const firstImageUrl = resolvePublicFirstImageUrl(property);
      const imageVersionSeed = `${firstImageUrl}|${property?.updatedAt || ""}`;
      const imageVersion = property
        ? crypto.createHash("sha256").update(imageVersionSeed).digest("hex").slice(0, 10)
        : "";

      if (property && firstImageUrl) {
        const warmPromise = getOrBuildOgImageBuffer({
          id,
          preferredTenantId,
          versionKey: imageVersion,
          property,
        }).catch(() => null);
        if (isLinkPreviewBot) {
          await Promise.race([
            warmPromise,
            new Promise<void>((resolve) => setTimeout(resolve, 1800)),
          ]);
        }
      }

      let initialPayloadScript = "";
      if (property && !isLinkPreviewBot) {
        const similarRaw = await fetchSimilarPublicPropertiesRaw(
          property,
          preferredTenantId || undefined
        );
        const { payload, propCode, mosaicSources, prefetchUrls } = buildPublicPropertyPayload(
          property,
          id,
          req,
          preferredTenantId || undefined,
          similarRaw
        );
        await resolvePublicNeighborhoodCenterIfMissing(payload);
        await enrichPublicPropertyMapEditorLayers(payload);
        warmPublicShareMosaicImages(propCode, mosaicSources);
        const safeJson = JSON.stringify({ routeId: id, data: payload })
          .replace(/</g, "\\u003c")
          .replace(/>/g, "\\u003e")
          .replace(/&/g, "\\u0026")
          .replace(/\u2028/g, "\\u2028")
          .replace(/\u2029/g, "\\u2029");
        const scripts: string[] = [
          `    <script id="__BROKR_INITIAL_PUBLIC_PROPERTY__" type="application/json">${safeJson}</script>`,
        ];
        if (prefetchUrls.length > 0) {
          const safeUrlsJson = JSON.stringify(prefetchUrls)
            .replace(/</g, "\\u003c")
            .replace(/>/g, "\\u003e")
            .replace(/&/g, "\\u0026");
          scripts.push(
            `    <script>(function(){try{var u=${safeUrlsJson};var m=window.__BROKR_PREFETCHED_PUBLIC_IMAGES__=window.__BROKR_PREFETCHED_PUBLIC_IMAGES__||{};for(var i=0;i<u.length;i++){(function(s){if(m[s])return;var p=fetch(s,{credentials:"same-origin",headers:{"X-Brokr-Public-View":"1","Accept":"image/webp,image/*;q=0.8"},cache:"default"}).then(function(r){if(!r.ok)throw new Error("HTTP "+r.status);return r.blob();});p.catch(function(){delete m[s];});m[s]=p;})(u[i]);}}catch(e){}})();</script>`
          );
        }
        initialPayloadScript = scripts.join("\n");
      }

      const ogImageUrl = imageVersion
        ? `${baseUrl}/api/og-image/${encodedId}/${imageVersion}.jpg`
        : `${baseUrl}/api/og-image/${encodedId}.jpg`;
      const isHttpsOgImage = ogImageUrl.startsWith("https://");

      if (!fs.existsSync(indexInfo.path)) {
        return res.status(404).send("Not found");
      }

      let html = fs.readFileSync(indexInfo.path, "utf8");

      if (!isProduction) {
        try {
          const viteServer = await ensureVite();
          const rootIndexPath = path.join(process.cwd(), "index.html");
          if (fs.existsSync(rootIndexPath)) {
            html = fs.readFileSync(rootIndexPath, "utf8");
          }
          if (viteServer) {
            html = await viteServer.transformIndexHtml(req.originalUrl, html);
          }
        } catch (viteErr: any) {
          console.warn("[Server] vite.transformIndexHtml error:", viteErr.message);
        }
      } else if (html.includes("/src/main.tsx")) {
        const distAssetsDirs = [
          path.join(process.cwd(), "dist", "assets"),
          path.join(serverDir, "assets"),
          path.join(serverDir, "dist", "assets"),
        ];

        let jsAsset = "";
        let cssAsset = "";

        for (const assetsDir of distAssetsDirs) {
          if (fs.existsSync(assetsDir)) {
            try {
              const files = fs.readdirSync(assetsDir);
              const jsFile = files.find((f) => f.startsWith("index-") && f.endsWith(".js"));
              const cssFile = files.find((f) => f.startsWith("index-") && f.endsWith(".css"));
              if (jsFile) jsAsset = `/assets/${jsFile}`;
              if (cssFile) cssAsset = `/assets/${cssFile}`;
              if (jsAsset) break;
            } catch {}
          }
        }

        if (jsAsset) {
          html = html.replace(
            /<script\s+type=["']module["']\s+src=["']\/src\/main\.tsx["']\s*><\/script>/gi,
            `<script type="module" crossorigin src="${jsAsset}"></script>`
          );
          if (cssAsset && !html.includes(cssAsset)) {
            html = html.replace(
              "</head>",
              `<link rel="stylesheet" crossorigin href="${cssAsset}">\n</head>`
            );
          }
        }
      }

      const esc = (s: string) =>
        String(s || "")
          .replace(/&/g, "&amp;")
          .replace(/"/g, "&quot;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");

      const ogTags = [
        `    <meta charset="UTF-8" />`,
        `    <title>${esc(title)}</title>`,
        `    <meta name="description" content="${esc(description)}" />`,
        `    <link rel="canonical" href="${esc(shareUrl)}" />`,
        `    <meta property="og:type" content="website" />`,
        `    <meta property="og:locale" content="ro_RO" />`,
        `    <meta property="og:site_name" content="brokr." />`,
        `    <meta property="og:url" content="${esc(shareUrl)}" />`,
        `    <meta property="og:title" content="${esc(title)}" />`,
        `    <meta property="og:description" content="${esc(description)}" />`,
        `    <meta property="og:image" content="${esc(ogImageUrl)}" />`,
        ...(isHttpsOgImage
          ? [`    <meta property="og:image:secure_url" content="${esc(ogImageUrl)}" />`]
          : []),
        `    <meta property="og:image:type" content="image/jpeg" />`,
        `    <meta property="og:image:width" content="1200" />`,
        `    <meta property="og:image:height" content="630" />`,
        `    <meta property="og:image:alt" content="${esc(title)}" />`,
        `    <meta name="twitter:card" content="summary_large_image" />`,
        `    <meta name="twitter:url" content="${esc(shareUrl)}" />`,
        `    <meta name="twitter:title" content="${esc(title)}" />`,
        `    <meta name="twitter:description" content="${esc(description)}" />`,
        `    <meta name="twitter:image" content="${esc(ogImageUrl)}" />`,
        `    <meta name="twitter:image:alt" content="${esc(title)}" />`,
        ...(initialPayloadScript ? [initialPayloadScript] : []),
      ].join("\n");

      html = html.replace(/<meta\s+charset=["'][^"']+["']\s*\/?>/gi, "");
      html = html.replace(/<title>[\s\S]*?<\/title>/gi, "");
      html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/gi, "");
      html = html.replace(/<meta\s+name=["']description["'][^>]*>/gi, "");
      html = html.replace(/<meta\s+property=["']og:[^"']+["'][^>]*>/gi, "");
      html = html.replace(/<meta\s+name=["']twitter:[^"']+["'][^>]*>/gi, "");

      html = html.replace(/<head[^>]*>/i, (match) => `${match}\n${ogTags}\n`);

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      return res.send(html);
    } catch (err: any) {
      console.warn("[Server] /share/:id OpenGraph error:", err.message);
      const fallbackInfo = getEffectiveIndexPath();
      if (fs.existsSync(fallbackInfo.path)) {
        return res.sendFile(fallbackInfo.path);
      }
      return res.sendFile(path.join(process.cwd(), "index.html"));
    }
  };

  return {
    handlePublicProperty,
    handlePublicImage,
    handleOgImage,
    handleSharePage,
  };
}
